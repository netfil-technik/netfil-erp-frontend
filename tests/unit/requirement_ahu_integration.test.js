import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";

import * as reqConstants from "../../src/pages/requirements/components/requirementFormConstants.js";
import * as ahuConstants from "../../src/pages/ahu/ahuConstants.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_ROOT = path.resolve(__dirname, "../..");

function createHooks() {
  const states = [];
  const effectDeps = [];
  const refs = [];
  let idx = 0;

  const React = {
    Fragment: Symbol.for("react.fragment"),
    createElement(type, props, ...children) {
      const flat = children.length <= 1 ? children[0] : children;
      const merged = { ...(props || {}), children: flat };
      return typeof type === "function" ? type(merged) : { type, props: merged };
    },
    useState: (init) => {
      const i = idx++;
      if (!(i in states)) states[i] = typeof init === "function" ? init() : init;
      return [
        states[i],
        (next) => {
          states[i] = typeof next === "function" ? next(states[i]) : next;
        },
      ];
    },
    useEffect: (fn, deps = []) => {
      const i = idx++;
      const key = JSON.stringify(
        deps.map((d) => (d && typeof d === "object" ? JSON.stringify(d) : d))
      );
      if (effectDeps[i] !== key) {
        effectDeps[i] = key;
        const cleanup = fn();
        if (typeof cleanup === "function") cleanup();
      }
    },
    useMemo: (fn) => fn(),
    useCallback: (fn) => fn,
    useRef: (init) => {
      const i = idx++;
      if (!(i in refs)) refs[i] = { current: init };
      return refs[i];
    },
  };

  return { React, reset: () => { idx = 0; } };
}

function collectNodes(node, pred, out = []) {
  if (!node) return out;
  if (Array.isArray(node)) {
    node.forEach((c) => collectNodes(c, pred, out));
    return out;
  }
  if (typeof node === "object") {
    if (pred(node)) out.push(node);
    if (node.props?.children !== undefined) collectNodes(node.props.children, pred, out);
    if (node.props?.footer !== undefined) collectNodes(node.props.footer, pred, out);
    if (node.props?.label !== undefined && typeof node.props.label === "object") {
      collectNodes(node.props.label, pred, out);
    }
  }
  return out;
}

function textContent(node) {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textContent).join(" ").replace(/\s+/g, " ").trim();
  if (typeof node === "object" && node.props) {
    return [
      textContent(node.props.children),
      textContent(node.props.footer),
      node.props.message || "",
      node.props.title || "",
      node.props.error || "",
    ]
      .filter(Boolean)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
  }
  return "";
}

async function loadJsxModule(relPath, extraRequire) {
  const src = fs.readFileSync(path.join(FRONTEND_ROOT, relPath), "utf8");
  const { code } = await transform(src, {
    loader: "jsx",
    format: "cjs",
    jsx: "transform",
    jsxFactory: "React.createElement",
    jsxFragment: "React.Fragment",
  });
  const mod = { exports: {} };
  vm.runInNewContext(code, {
    module: mod,
    exports: mod.exports,
    require: extraRequire,
  });
  return mod.exports;
}

function createMockUi(React) {
  return {
    Modal: ({ isOpen, children, footer }) => (isOpen ? React.createElement("div", { "data-modal": "true" }, children, footer) : null),
    Button: ({ children, ...p }) => React.createElement("button", p, children),
    Alert: ({ type, message }) => React.createElement("div", { "data-alert": type }, message),
    StatusBadge: ({ status }) => React.createElement("span", { "data-status": status }, status),
    FormField: ({ label, helperText, error, children }) =>
      React.createElement("div", { "data-field": typeof label === "string" ? label : "complex-label", error }, label, children, helperText, error),
    Input: (p) => React.createElement("input", p),
    Select: ({ children, ...p }) => React.createElement("select", p, children),
    Textarea: (p) => React.createElement("textarea", p),
  };
}

describe("Requirement AHU integration", () => {
  test("validateAirflowValue validates numbers cleanly without CMH/CFM conversion", () => {
    assert.equal("convertAirflow" in reqConstants, false);
    assert.equal("CMH_TO_CFM_FACTOR" in reqConstants, false);

    const validFlow = reqConstants.validateAirflowValue("1000");
    assert.equal(validFlow.isValid, true);
    assert.equal(validFlow.value, "1000");

    const zeroFlow = reqConstants.validateAirflowValue("0");
    assert.equal(zeroFlow.isValid, true);
    assert.equal(zeroFlow.value, "0");

    const negativeFlow = reqConstants.validateAirflowValue("-10");
    assert.equal(negativeFlow.isValid, false);
    assert.match(negativeFlow.error, /non-negative/i);

    const emptyFlow = reqConstants.validateAirflowValue("");
    assert.equal(emptyFlow.isValid, true);
    assert.equal(emptyFlow.isEmpty, true);
    assert.equal(emptyFlow.value, "");
  });

  test("isAhuItemCategory strictly identifies AHU category without false-positives on multi-type groups", () => {
    assert.equal(reqConstants.isAhuItemCategory({ categoryCode: "AHU", categoryName: "AHU" }), true);
    assert.equal(
      reqConstants.isAhuItemCategory({
        categoryCode: "CUSTOM",
        categoryName: "Custom AHU",
        itemGroup: { applicableProductTypes: ["AHU"] },
      }),
      true
    );
    // Air Filter category shares FIN_GOOD group which lists FILTER, COIL, AHU -> must NOT match AHU
    assert.equal(
      reqConstants.isAhuItemCategory({
        categoryCode: "CAT_AIR_FILTER",
        categoryName: "Air Filter",
        itemGroup: { applicableProductTypes: ["FILTER", "COIL", "AHU"] },
      }),
      false
    );
    assert.equal(reqConstants.isAhuItemCategory({ categoryCode: "RAW", categoryName: "Raw Material" }), false);
    assert.equal(reqConstants.isAhuItemCategory({ categoryCode: "COIL", categoryName: "Coil" }), false);
  });

  test("AhuEnquirySection displays only assigned components & coils, blocks stale AHU data, and handles missing coilAssignments cleanly", async () => {
    const hooks = createHooks();
    const ui = createMockUi(hooks.React);
    const icons = new Proxy({}, { get: (_t, p) => (pProps) => hooks.React.createElement("svg", { "data-icon": p, ...pProps }) });

    let queryState = { data: null, isFetching: false, isError: false, error: null };
    const AhuSectionMod = await loadJsxModule("src/pages/requirements/components/AhuEnquirySection.jsx", (id) => {
      if (id === "react") return { ...hooks.React, default: hooks.React };
      if (id === "lucide-react") return icons;
      if (id === "../../../features/ahu/ahuApi") {
        return { useGetAhuByIdQuery: () => queryState };
      }
      if (id === "../../../components/ui/FormField") return ui;
      if (id === "../../../components/ui/Alert") return ui.Alert;
      if (id === "../../ahu/ahuConstants") return ahuConstants;
      if (id === "./requirementFormConstants") return reqConstants;
      throw new Error(`Unexpected import: ${id}`);
    });

    const AhuEnquirySection = AhuSectionMod.default;
    assert.equal("AhuEnquiryFilterBar" in AhuSectionMod, false);

    // 1. Stale detail guard: selected ahu-2 while data still belongs to ahu-1 and isFetching is true
    queryState = {
      data: { ahu: { _id: "ahu-1", name: "Old Stale AHU", componentAssignments: [{ component: { componentCode: "MOTOR", componentName: "Old Motor" } }] } },
      isFetching: true,
      isError: false,
      error: null,
    };
    hooks.reset();
    const staleTree = AhuEnquirySection({ ahuId: "ahu-2", requiredCmh: "", requiredCfm: "" });
    const staleTxt = textContent(staleTree);
    assert.match(staleTxt, /Loading AHU specifications/i);
    assert.equal(staleTxt.includes("Old Stale AHU"), false);
    assert.equal(staleTxt.includes("Old Motor"), false);

    // 2. Full AHU-1 loaded with partial component assignments (2 active + 1 inactive) & 2 coils
    const ahuOneMaster = {
      _id: "ahu-1",
      name: "Cleanroom Process AHU 5000",
      ahuType: "PROCESS_AHU",
      constructionType: "DOUBLE_SKIN",
      insulationType: "ROCKWOOL",
      outerSkinSpecification: { label: "0.8 mm GI PP" },
      innerSkinSpecification: { label: "0.8 mm SS 304" },
      cfm: 2942.89,
      cmh: 5000,
      staticPressure: 45,
      uom: { _id: "uom-nos", uomCode: "NOS", uomName: "Numbers" },
      componentAssignments: [
        {
          _id: "ca-1",
          status: "active",
          component: { _id: "c-motor", componentCode: "MOTOR", componentName: "Motor" },
          technicalDetail: { _id: "d-1", detailKind: "MOTOR_DETAIL", make: "ABB", type: "IE3", ratedOutput: "7.5 HP", rpm: "1440", supplySize: "415V" },
        },
        {
          _id: "ca-2",
          status: "active",
          component: { _id: "c-pref", componentCode: "PRE_FILTER", componentName: "Pre Filter" },
          technicalDetail: {
            _id: "d-2",
            detailKind: "FILTER_DETAIL",
            filterCategory: "PRE_FILTER",
            catalogItem: {
              _id: "itm-f1",
              itemCode: "FLT-01",
              itemName: "Box Pre Filter G4",
              filterGrade: { filterGrade: "G4", eurovent: "EU4", iso: "ISO Coarse 60%" },
              moc: "Aluminium",
              micronRating: "10 Micron",
            },
          },
        },
        {
          _id: "ca-3",
          status: "inactive",
          component: { _id: "c-heater", componentCode: "ELECTRIC_HEATER", componentName: "Electric Heater" },
          technicalDetail: { _id: "d-3", make: "Inactive Heater Brand" },
        },
      ],
      coilAssignments: [
        {
          _id: "coil-1",
          status: "active",
          coilType: { _id: "ct-chw", code: "CHW", name: "CHW Coil" },
          coilTypeLabel: "CHW Coil",
          technicalDetail: {
            _id: "cd-1",
            type: "CHILLED WATER COIL",
            make: "NETFIL TECHNIK PVT. LTD.",
            coilSizeInch: "24x36",
            coilSizeMm: "610x914",
            noOfFin: "12 FPI",
            tubeExpansion: "HYDRAULIC BULLET EXPAND",
            tubeMaterial: "COPPER",
            finMaterial: "ALUMINIUM",
            tubeDia: '1/2" OD',
            coilTesting: "145 PSI",
          },
        },
        {
          _id: "coil-2",
          status: "active",
          coilType: {
            _id: "ct-wws",
            code: "WIRE_WOUND_STEAM",
            name: "Wire Wound Steam Coil",
            parentType: { _id: "ct-stm", code: "STEAM", name: "Steam Coil" },
          },
          coilTypeLabel: "Wire Wound Steam Coil",
          technicalDetail: { _id: "cd-2", type: "WIRE WOUND STEAM COIL", make: "NETFIL STEAM" },
        },
      ],
    };

    queryState = { data: { ahu: ahuOneMaster }, isFetching: false, isError: false, error: null };
    let lastFlowUpdate = null;
    hooks.reset();
    const detailTree = AhuEnquirySection({
      ahuId: "ahu-1",
      requiredCmh: "5000",
      requiredCfm: "2942.89",
      onAirflowChange: (flow) => { lastFlowUpdate = flow; },
    });
    const detailTxt = textContent(detailTree);

    // Master AHU specs present and conversion UI buttons / text removed
    assert.match(detailTxt, /Airflow Requirement/);
    assert.equal(detailTxt.includes("CFM / CMH Conversion"), false);
    assert.equal(detailTxt.includes("Converted (CFM)"), false);
    assert.equal(detailTxt.includes("Use AHU"), false);
    assert.match(detailTxt, /Required Airflow \(CMH\)/);
    assert.match(detailTxt, /Required Airflow \(CFM\)/);
    assert.match(detailTxt, /Cleanroom Process AHU 5000/);
    assert.match(detailTxt, /Process AHU/);
    assert.match(detailTxt, /Double Skin/);
    assert.match(detailTxt, /0\.8 mm GI PP/);
    assert.match(detailTxt, /0\.8 mm SS 304/);
    assert.match(detailTxt, /Rockwool/);
    assert.match(detailTxt, /2942\.89/);
    // Read-only detail mode displays saved CMH and CFM summary cleanly
    hooks.reset();
    const readOnlyTxt = textContent(
      AhuEnquirySection({
        ahuId: "ahu-1",
        requiredCmh: "5000",
        requiredCfm: "2942.89",
        readOnly: true,
      })
    );
    assert.match(readOnlyTxt, /5000 CMH • 2942\.89 CFM/);

    // Assigned components ONLY (2 active; inactive Heater & unassigned Blower/Magnehelic excluded)
    assert.match(detailTxt, /Assigned AHU Components \(\s*2\s*\)/);
    assert.match(detailTxt, /Motor/);
    assert.match(detailTxt, /ABB/);
    assert.match(detailTxt, /Pre Filter/);
    assert.match(detailTxt, /Box Pre Filter G4 \(FLT-01\)/);
    assert.match(detailTxt, /G4 • Eurovent: EU4/);
    assert.equal(detailTxt.includes("Inactive Heater Brand"), false);
    assert.equal(detailTxt.includes("Magnehelic"), false);

    // Assigned coils ONLY (2; Steam subtype hierarchy preserved)
    assert.match(detailTxt, /Assigned AHU Coils \(\s*2\s*\)/);
    assert.match(detailTxt, /CHW Coil/);
    assert.match(detailTxt, /Steam Coil — Wire Wound Steam Coil/);
    assert.match(detailTxt, /Steam Subtype/);
    assert.match(detailTxt, /NETFIL STEAM/);
    assert.equal(detailTxt.includes("Brine Coil"), false);

    // No CMH/CFM unit toggle buttons or Use AHU button
    assert.equal(collectNodes(detailTree, (n) => n.type === "button").length, 0);

    // Editable CMH and CFM inputs inside AhuEnquirySection work independently (no conversion)
    const cmhInput = collectNodes(detailTree, (n) => n.type === "input" && n.props.name === "ahuRequiredCmh")[0];
    const cfmInput = collectNodes(detailTree, (n) => n.type === "input" && n.props.name === "ahuRequiredCfm")[0];
    assert.ok(cmhInput);
    assert.ok(cfmInput);
    assert.equal(cmhInput.props.value, "5000");
    assert.equal(cfmInput.props.value, "2942.89");

    // Edit CMH directly -> preserves existing CFM without converting
    cmhInput.props.onChange({ target: { value: "1000" } });
    assert.equal(lastFlowUpdate.cmh, "1000");
    assert.equal(lastFlowUpdate.cfm, "2942.89");

    // Edit CFM directly -> preserves existing CMH without converting
    cfmInput.props.onChange({ target: { value: "1000" } });
    assert.equal(lastFlowUpdate.cfm, "1000");
    assert.equal(lastFlowUpdate.cmh, "5000");

    // Honest missing AHU-coil API notice when backend does not return coilAssignments
    const { coilAssignments: _ignoredCoils, ...ahuWithoutCoils } = ahuOneMaster;
    queryState = { data: { ahu: ahuWithoutCoils }, isFetching: false, isError: false, error: null };
    hooks.reset();
    const noCoilsApiTxt = textContent(AhuEnquirySection({ ahuId: "ahu-1", requiredCmh: "5000", requiredCfm: "2942.89" }));
    assert.match(noCoilsApiTxt, /AHU-Coil assignment retrieval is not available in the current backend AHU API/);

    // Empty coils/components & error state checks (no "undefined" for missing CMH/CFM)
    queryState = { data: { ahu: { _id: "ahu-3", name: "Bare AHU", componentAssignments: [], coilAssignments: [] } }, isFetching: false, isError: false, error: null };
    hooks.reset();
    const emptyTree = AhuEnquirySection({ ahuId: "ahu-3", requiredCmh: "", requiredCfm: "" });
    const emptyTxt = textContent(emptyTree);
    assert.match(emptyTxt, /No components assigned to this AHU/);
    assert.match(emptyTxt, /No coils assigned to this AHU/);
    assert.equal(emptyTxt.includes("undefined"), false);
    const bareCmhInput = collectNodes(emptyTree, (n) => n.type === "input" && n.props.name === "ahuRequiredCmh")[0];
    const bareCfmInput = collectNodes(emptyTree, (n) => n.type === "input" && n.props.name === "ahuRequiredCfm")[0];
    assert.equal(bareCmhInput.props.value, "");
    assert.equal(bareCfmInput.props.value, "");

    queryState = { data: null, isFetching: false, isError: true, error: { data: { message: "AHU permission denied" } } };
    hooks.reset();
    const errTree = AhuEnquirySection({ ahuId: "ahu-3" });
    assert.match(textContent(errTree), /AHU permission denied/);
  });

  test("resolveAhuAirflowDefaults reads saved CMH/CFM directly without auto-converting missing fields", () => {
    const both = reqConstants.resolveAhuAirflowDefaults({ cmh: 5000, cfm: 2942.89 });
    assert.deepEqual(both, { cmh: "5000", cfm: "2942.89" });

    const cmhOnly = reqConstants.resolveAhuAirflowDefaults({ cmh: 4000, cfm: null });
    assert.deepEqual(cmhOnly, { cmh: "4000", cfm: "" });

    const cfmOnly = reqConstants.resolveAhuAirflowDefaults({ cmh: undefined, cfm: 1000 });
    assert.deepEqual(cfmOnly, { cmh: "", cfm: "1000" });

    const missing = reqConstants.resolveAhuAirflowDefaults({ cmh: null, cfm: undefined });
    assert.deepEqual(missing, { cmh: "", cfm: "" });

    const zero = reqConstants.resolveAhuAirflowDefaults({ cmh: 0, cfm: 0 });
    assert.deepEqual(zero, { cmh: "0", cfm: "0" });
  });

  test("RequirementFormModal switches dynamically between AHU and non-AHU categories and preserves Create/Edit", async () => {
    const reqConstSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/requirements/components/requirementFormConstants.js"), "utf8");
    const cfmSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/utils/filterCfmHelper.js"), "utf8");
    const [cReqConst, cCfm] = await Promise.all([
      transform(reqConstSrc, { loader: "js", format: "cjs" }),
      transform(cfmSrc, { loader: "js", format: "cjs" }),
    ]);
    const reqConstMod = { exports: {} };
    vm.runInNewContext(cReqConst.code, { module: reqConstMod, exports: reqConstMod.exports });
    const cfmMod = { exports: {} };
    vm.runInNewContext(cCfm.code, { module: cfmMod, exports: cfmMod.exports });

    const hooks = createHooks();
    const ui = createMockUi(hooks.React);
    const icons = new Proxy({}, { get: (_t, p) => (pProps) => hooks.React.createElement("svg", { "data-icon": p, ...pProps }) });

    const ahuCatId = "cat-ahu";
    const filterCatId = "cat-filter";
    const rawCatId = "cat-raw";
    const coilCatId = "cat-coil";

    const mockCategories = [
      { _id: rawCatId, categoryCode: "RAW", categoryName: "Raw Material", status: "active" },
      { _id: filterCatId, categoryCode: "CAT_AIR_FILTER", categoryName: "Air Filter", status: "active", itemGroup: { applicableProductTypes: ["FILTER", "COIL", "AHU"] } },
      { _id: coilCatId, categoryCode: "COIL", categoryName: "Coil", status: "active" },
      { _id: ahuCatId, categoryCode: "AHU", categoryName: "AHU", status: "active" },
    ];
    const mockUoms = [
      { _id: "uom-nos", uomCode: "NOS", uomName: "Numbers", status: "active" },
      { _id: "uom-set", uomCode: "SET", uomName: "Set", status: "active" },
    ];
    const mockItems = [
      { _id: "itm-filter-1", itemCode: "FLT-100", itemName: "HEPA Filter H13", itemCategory: filterCatId, productType: "FILTER", salesUom: "uom-nos", status: "active" },
      { _id: "itm-ahu-cat-1", itemCode: "AHU-001", itemName: "Process AHU 5000", itemCategory: ahuCatId, productType: "AHU", salesUom: "uom-set", status: "active" },
    ];
    const mockAhus = [
      {
        _id: "ahu-1",
        name: "Process AHU 5000",
        ahuType: "PROCESS_AHU",
        constructionType: "DOUBLE_SKIN",
        insulationType: "ROCKWOOL",
        cfm: 2942.89,
        cmh: 5000,
        staticPressure: 40,
        uom: { _id: "uom-set", uomCode: "SET" },
        catalogItem: { _id: "itm-ahu-cat-1", itemCode: "AHU-001", itemName: "Process AHU 5000", productType: "AHU" },
        isActive: true,
      },
      {
        _id: "ahu-2",
        name: "Desiccant AHU 3000",
        ahuType: "DESICCANT_AHU",
        constructionType: "SINGLE_SKIN",
        insulationType: "PUFF_FILLED",
        cfm: 1765.73,
        cmh: 3000,
        staticPressure: 55,
        uom: { _id: "uom-nos", uomCode: "NOS" },
        catalogItem: null,
        isActive: true,
      },
      {
        _id: "ahu-3",
        name: "Bare AHU No Flow",
        ahuType: "AHU",
        constructionType: "DOUBLE_SKIN",
        insulationType: "ROCKWOOL",
        cfm: null,
        cmh: null,
        staticPressure: 25,
        uom: { _id: "uom-nos", uomCode: "NOS" },
        catalogItem: null,
        isActive: true,
      },
    ];

    const ahuListCalls = [];
    const createdPayloads = [];
    const updatedPayloads = [];

    const AhuEnquirySectionStub = (props) =>
      hooks.React.createElement("div", { "data-ahu-section": "true", ...props });

    const ReqFormModalMod = await loadJsxModule("src/pages/requirements/RequirementFormModal.jsx", (id) => {
      if (id === "react") return { ...hooks.React, default: hooks.React };
      if (id === "../../context/AuthContext") {
        return { useAuth: () => ({ user: { id: "u1", employee: { _id: "emp-1", employeeCode: "E01", fullName: "Test Rep" } }, isAdmin: true, hasPermission: () => true }) };
      }
      if (id === "../../features/requirements/requirementsApi") {
        return {
          useCreateRequirementMutation: () => [(payload) => ({ unwrap: async () => { createdPayloads.push(payload); return {}; } })],
          useUpdateRequirementMutation: () => [(payload) => ({ unwrap: async () => { updatedPayloads.push(payload); return {}; } })],
        };
      }
      if (id === "../../features/masterData/masterDataApi") {
        return {
          useGetClientsQuery: () => ({ data: { clients: [{ _id: "cli-1", clientCode: "CL-01", companyName: "Acme Pharma", status: "active" }] } }),
          useGetItemCategoriesQuery: () => ({ data: { itemCategories: mockCategories } }),
          useGetUOMsQuery: () => ({ data: { uoms: mockUoms } }),
          useGetFlangeDesignsQuery: () => ({ data: { flangeDesigns: [{ _id: "flg-1", designCode: "FLG-25", constructionType: "FLANGE", status: "active" }] } }),
          useGetFilterGradesQuery: () => ({ data: { filterGrades: [] } }),
        };
      }
      if (id === "../../features/employees/employeesApi") {
        return { useGetEmployeesQuery: () => ({ data: { employees: [{ _id: "emp-1", employeeCode: "E01", fullName: "Test Rep", status: "active" }] } }) };
      }
      if (id === "../../features/products/productsApi") {
        return { useGetItemsQuery: () => ({ data: { items: mockItems }, refetch: () => {} }) };
      }
      if (id === "../../features/drawingMaster/drawingMasterApi") {
        return { useGetHoleConfigurationsQuery: () => ({ data: { options: ["4 Holes"] } }) };
      }
      if (id === "../../features/ahu/ahuApi") {
        return {
          useGetAhuMetaQuery: () => ({ data: { meta: { ahuTypes: ahuConstants.AHU_TYPE_OPTIONS, constructionTypes: ahuConstants.AHU_CONSTRUCTION_TYPE_OPTIONS, insulationTypes: ahuConstants.AHU_INSULATION_TYPE_OPTIONS } } }),
          useGetAhusQuery: (params, opts) => {
            ahuListCalls.push({ params, skip: opts?.skip });
            if (opts?.skip) return { data: undefined, isFetching: false };
            const filtered = mockAhus.filter((a) => {
              if (params.ahuType && a.ahuType !== params.ahuType) return false;
              if (params.constructionType && a.constructionType !== params.constructionType) return false;
              if (params.insulationType && a.insulationType !== params.insulationType) return false;
              if (params.uom && String(a.uom?._id) !== String(params.uom)) return false;
              return true;
            });
            return { data: { ahus: filtered, count: filtered.length }, isFetching: false, isError: false };
          },
        };
      }
      if (id === "./components/AhuEnquirySection") {
        return { __esModule: true, default: AhuEnquirySectionStub };
      }
      if (id === "../ahu/ahuConstants") return ahuConstants;
      if (id === "../../components/drawing/DrawingSelector") return () => hooks.React.createElement("div", {});
      if (id === "../items/ItemFormModal") return () => null;
      if (id === "../../utils/filterCfmHelper") return cfmMod.exports;
      if (id === "./components/requirementFormConstants") return reqConstMod.exports;
      if (id === "../../components/ui/Modal") return ui.Modal;
      if (id === "../../components/ui/Button") return ui.Button;
      if (id === "../../components/ui/Alert") return ui.Alert;
      if (id === "../../components/ui/FormField") return ui;
      if (id === "lucide-react") return icons;
      throw new Error(`Unexpected import: ${id}`);
    });

    const RequirementFormModal = ReqFormModalMod.default;
    const renderModal = (props) => {
      hooks.reset();
      return RequirementFormModal({ isOpen: true, onClose: () => {}, onSuccess: () => {}, ...props });
    };

    // Initial render: default (no AHU category selected) -> standard Filter form shown, AHU query skipped, AHU components absent
    let tree = renderModal({});
    assert.equal(collectNodes(tree, (n) => n.props?.["data-ahu-filter-bar"]).length, 0);
    assert.equal(collectNodes(tree, (n) => n.props?.["data-ahu-section"]).length, 0);
    assert.ok(textContent(tree).includes("Filter Construction Type"));
    assert.equal(ahuListCalls[ahuListCalls.length - 1].skip, true);

    // Select party cli-1 (first search input is Party dropdown input)
    const partyOptions = () => collectNodes(tree, (n) => n.props?.className === "search-option-item");
    const inputs0 = collectNodes(tree, (n) => n.type === "input");
    inputs0[0].props.onFocus();
    tree = renderModal({});
    partyOptions()[0].props.onClick();
    tree = renderModal({});

    // Switch Filter by Item Category -> AHU (AHU)
    const categorySelect = collectNodes(tree, (n) =>
      n.type === "select" && collectNodes(n, (o) => o.type === "option" && o.props.value === ahuCatId).length > 0
    )[0];
    assert.ok(categorySelect);
    categorySelect.props.onChange({ target: { value: ahuCatId } });
    tree = renderModal({});

    // AHU Catalog Filters section is completely removed; active AHUs load directly without filter selects
    assert.equal(textContent(tree).includes("AHU Catalog Filters"), false);
    assert.equal(collectNodes(tree, (n) => n.type === "select" && n.props["aria-label"]?.includes("Filter")).length, 0);
    assert.equal(textContent(tree).includes("Filter Construction Type"), false);
    const activeAhuQuery = ahuListCalls[ahuListCalls.length - 1];
    assert.equal(activeAhuQuery.skip, false);
    assert.equal(activeAhuQuery.params.status, "active");
    assert.equal("ahuType" in activeAhuQuery.params, false);
    assert.equal("constructionType" in activeAhuQuery.params, false);
    assert.equal("insulationType" in activeAhuQuery.params, false);
    assert.equal("uom" in activeAhuQuery.params, false);

    // Open Required Item / Air Filter dropdown and pick Process AHU 5000 (ahu-1) -> auto-populates CMH & CFM
    const itemSearchInput = collectNodes(tree, (n) => n.type === "input" && n.props.placeholder?.includes("Search AHU"))[0];
    assert.ok(itemSearchInput);
    itemSearchInput.props.onFocus();
    tree = renderModal({});

    const ahuDropdownRows = collectNodes(tree, (n) => n.props?.className === "search-option-item" && textContent(n).includes("Process AHU 5000"));
    assert.equal(ahuDropdownRows.length, 1);
    ahuDropdownRows[0].props.onClick();
    tree = renderModal({});

    let ahuSection = collectNodes(tree, (n) => n.props?.["data-ahu-section"])[0];
    assert.equal(ahuSection.props.ahuId, "ahu-1");
    assert.equal(ahuSection.props.requiredCmh, "5000");
    assert.equal(ahuSection.props.requiredCfm, "2942.89");

    // Edit CMH -> updates CMH independently without altering CFM; re-selecting same AHU preserves manual edits
    ahuSection.props.onAirflowChange({
      cmh: "6000",
      cfm: "2942.89",
    });
    tree = renderModal({});
    ahuSection = collectNodes(tree, (n) => n.props?.["data-ahu-section"])[0];
    assert.equal(ahuSection.props.requiredCmh, "6000");
    assert.equal(ahuSection.props.requiredCfm, "2942.89");

    // Re-focus & re-select SAME ahu-1 -> preserves manual edit 6000 / 2942.89
    collectNodes(tree, (n) => n.type === "input" && n.props.placeholder?.includes("Search AHU"))[0].props.onFocus();
    tree = renderModal({});
    collectNodes(tree, (n) => n.props?.className === "search-option-item" && textContent(n).includes("Process AHU 5000"))[0].props.onClick();
    tree = renderModal({});
    ahuSection = collectNodes(tree, (n) => n.props?.["data-ahu-section"])[0];
    assert.equal(ahuSection.props.requiredCmh, "6000");
    assert.equal(ahuSection.props.requiredCfm, "2942.89");

    // Switch to AHU with missing CMH/CFM (ahu-3) -> resets to clean empty strings without undefined
    collectNodes(tree, (n) => n.type === "input" && n.props.placeholder?.includes("Search AHU"))[0].props.onFocus();
    tree = renderModal({});
    collectNodes(tree, (n) => n.props?.className === "search-option-item" && textContent(n).includes("Bare AHU No Flow"))[0].props.onClick();
    tree = renderModal({});
    ahuSection = collectNodes(tree, (n) => n.props?.["data-ahu-section"])[0];
    assert.equal(ahuSection.props.ahuId, "ahu-3");
    assert.equal(ahuSection.props.requiredCmh, "");
    assert.equal(ahuSection.props.requiredCfm, "");

    // Add second independent Requirement Item, select ahu-2 -> populates ahu-2 saved CMH/CFM without affecting item #1
    const addMoreBtn = collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Add More Item"))[0];
    assert.ok(addMoreBtn);
    addMoreBtn.props.onClick();
    tree = renderModal({});
    const item2CatSel = collectNodes(tree, (n) =>
      n.type === "select" && collectNodes(n, (o) => o.type === "option" && o.props.value === ahuCatId).length > 0
    )[1];
    item2CatSel.props.onChange({ target: { value: ahuCatId } });
    tree = renderModal({});
    const item2Search = collectNodes(tree, (n) => n.type === "input" && n.props.placeholder?.includes("Search AHU"))[1];
    item2Search.props.onFocus();
    tree = renderModal({});
    collectNodes(tree, (n) => n.props?.className === "search-option-item" && textContent(n).includes("Desiccant AHU 3000"))[0].props.onClick();
    tree = renderModal({});

    const ahuSections = collectNodes(tree, (n) => n.props?.["data-ahu-section"]);
    assert.equal(ahuSections.length, 2);
    assert.equal(ahuSections[0].props.ahuId, "ahu-3");
    assert.equal(ahuSections[0].props.requiredCmh, "");
    assert.equal(ahuSections[1].props.ahuId, "ahu-2");
    assert.equal(ahuSections[1].props.requiredCmh, "3000");
    assert.equal(ahuSections[1].props.requiredCfm, "1765.73");

    // Remove second item and select ahu-1 again for Create submission check
    const removeBtns = collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Remove"));
    assert.ok(removeBtns.length > 0);
    removeBtns[removeBtns.length - 1].props.onClick();
    tree = renderModal({});

    collectNodes(tree, (n) => n.type === "input" && n.props.placeholder?.includes("Search AHU"))[0].props.onFocus();
    tree = renderModal({});
    collectNodes(tree, (n) => n.props?.className === "search-option-item" && textContent(n).includes("Process AHU 5000"))[0].props.onClick();
    tree = renderModal({});

    const qtyInput = collectNodes(tree, (n) => n.type === "input" && n.props.placeholder === "e.g. 50")[0];
    qtyInput.props.onChange({ target: { value: "2" } });
    tree = renderModal({});

    // Submit Create -> uses auto-populated AHU CMH & CFM without manual entry
    const formNode = collectNodes(tree, (n) => n.type === "form")[0];
    await formNode.props.onSubmit({ preventDefault: () => {} });
    assert.equal(createdPayloads.length, 1);
    assert.equal(createdPayloads[0].items[0].itemCategory, ahuCatId);
    assert.equal(createdPayloads[0].items[0].item, "itm-ahu-cat-1");
    assert.equal(createdPayloads[0].items[0].quantity, 2);
    assert.equal(createdPayloads[0].items[0].uom, "uom-set");
    assert.equal(createdPayloads[0].items[0].constructionType, "BOX");
    assert.equal(createdPayloads[0].items[0].dimensions.ahuId, "ahu-1");
    assert.equal(createdPayloads[0].items[0].dimensions.requiredCfm, "2942.89");
    assert.equal(createdPayloads[0].items[0].dimensions.requiredCmh, "5000");

    // Switch category away from AHU to FILTER, RAW_ITEM, and COIL -> restores non-AHU workflow cleanly
    for (const nonAhuCatId of [filterCatId, rawCatId, coilCatId]) {
      const catSelAfter = collectNodes(tree, (n) =>
        n.type === "select" && collectNodes(n, (o) => o.type === "option" && o.props.value === ahuCatId).length > 0
      )[0];
      catSelAfter.props.onChange({ target: { value: nonAhuCatId } });
      tree = renderModal({});
      assert.equal(collectNodes(tree, (n) => n.props?.["data-ahu-filter-bar"]).length, 0);
      assert.equal(collectNodes(tree, (n) => n.props?.["data-ahu-section"]).length, 0);
      assert.ok(textContent(tree).includes("Filter Construction Type"));
      assert.equal(ahuListCalls[ahuListCalls.length - 1].skip, true);
    }

    // Edit mode hydration restores saved AHU & airflow values, allows switching AHU and saving Update
    const hooksEdit = createHooks();
    const uiEdit = createMockUi(hooksEdit.React);
    const ReqFormModalEditMod = await loadJsxModule("src/pages/requirements/RequirementFormModal.jsx", (id) => {
      if (id === "react") return { ...hooksEdit.React, default: hooksEdit.React };
      if (id === "../../context/AuthContext") return { useAuth: () => ({ user: { id: "u1" }, isAdmin: true, hasPermission: () => true }) };
      if (id === "../../features/requirements/requirementsApi") {
        return {
          useCreateRequirementMutation: () => [async () => ({})],
          useUpdateRequirementMutation: () => [(payload) => ({ unwrap: async () => { updatedPayloads.push(payload); return {}; } })],
        };
      }
      if (id === "../../features/masterData/masterDataApi") {
        return {
          useGetClientsQuery: () => ({ data: { clients: [{ _id: "cli-1", clientCode: "CL-01", companyName: "Acme Pharma", status: "active" }] } }),
          useGetItemCategoriesQuery: () => ({ data: { itemCategories: mockCategories } }),
          useGetUOMsQuery: () => ({ data: { uoms: mockUoms } }),
          useGetFlangeDesignsQuery: () => ({ data: { flangeDesigns: [{ _id: "flg-1", designCode: "FLG-25", constructionType: "FLANGE", status: "active" }] } }),
          useGetFilterGradesQuery: () => ({ data: { filterGrades: [] } }),
        };
      }
      if (id === "../../features/employees/employeesApi") return { useGetEmployeesQuery: () => ({ data: { employees: [] } }) };
      if (id === "../../features/products/productsApi") return { useGetItemsQuery: () => ({ data: { items: mockItems }, refetch: () => {} }) };
      if (id === "../../features/drawingMaster/drawingMasterApi") return { useGetHoleConfigurationsQuery: () => ({ data: { options: [] } }) };
      if (id === "../../features/ahu/ahuApi") return { useGetAhuMetaQuery: () => ({ data: { meta: {} } }), useGetAhusQuery: () => ({ data: { ahus: mockAhus }, isFetching: false }) };
      if (id === "./components/AhuEnquirySection") {
        const FilterStub = (p) => hooksEdit.React.createElement("div", { "data-ahu-filter-bar": "true", ...p });
        const SectionStub = (p) => hooksEdit.React.createElement("div", { "data-ahu-section": "true", ...p });
        return { __esModule: true, default: SectionStub, AhuEnquiryFilterBar: FilterStub };
      }
      if (id === "../ahu/ahuConstants") return ahuConstants;
      if (id === "../../components/drawing/DrawingSelector") return () => hooksEdit.React.createElement("div", {});
      if (id === "../items/ItemFormModal") return () => null;
      if (id === "../../utils/filterCfmHelper") return cfmMod.exports;
      if (id === "./components/requirementFormConstants") return reqConstMod.exports;
      if (id === "../../components/ui/Modal") return uiEdit.Modal;
      if (id === "../../components/ui/Button") return uiEdit.Button;
      if (id === "../../components/ui/Alert") return uiEdit.Alert;
      if (id === "../../components/ui/FormField") return uiEdit;
      if (id === "lucide-react") return new Proxy({}, { get: (_t, p) => (pProps) => hooksEdit.React.createElement("svg", { "data-icon": p, ...pProps }) });
      throw new Error(`Unexpected import: ${id}`);
    });

    const existingAhuReq = {
      _id: "req-1",
      client: { _id: "cli-1", clientCode: "CL-01", companyName: "Acme Pharma" },
      requirementDate: "2026-12-10T00:00:00.000Z",
      type: "product",
      items: [
        {
          itemCategory: ahuCatId,
          item: mockItems[1],
          quantity: 3,
          uom: "uom-set",
          constructionType: "BOX",
          dimensions: {
            ahuId: "ahu-1",
            ahuName: "Process AHU 5000",
            airflowInputUnit: "CFM",
            airflowInputValue: "1000",
            requiredCfm: "1000",
            requiredCmh: "1699.01",
          },
          remarks: "Cleanroom supply AHU",
        },
      ],
    };

    hooksEdit.reset();
    let editTree = ReqFormModalEditMod.default({ isOpen: true, requirement: existingAhuReq, onClose: () => {}, onSuccess: () => {} });
    hooksEdit.reset();
    editTree = ReqFormModalEditMod.default({ isOpen: true, requirement: existingAhuReq, onClose: () => {}, onSuccess: () => {} });

    const editAhuSection = collectNodes(editTree, (n) => n.props?.["data-ahu-section"])[0];
    assert.ok(editAhuSection);
    assert.equal(editAhuSection.props.ahuId, "ahu-1");
    assert.equal(editAhuSection.props.requiredCfm, "1000");
    assert.equal(editAhuSection.props.requiredCmh, "1699.01");

    // Switch AHU to ahu-2 (Desiccant AHU 3000) -> clears previous airflow and rebinds ahu-2 + UOM uom-nos
    const editSearch = collectNodes(editTree, (n) => n.type === "input" && n.props.placeholder?.includes("Search AHU"))[0];
    editSearch.props.onFocus();
    hooksEdit.reset();
    editTree = ReqFormModalEditMod.default({ isOpen: true, requirement: existingAhuReq, onClose: () => {}, onSuccess: () => {} });
    const ahu2Option = collectNodes(editTree, (n) => n.props?.className === "search-option-item" && textContent(n).includes("Desiccant AHU 3000"))[0];
    assert.ok(ahu2Option);
    ahu2Option.props.onClick();
    hooksEdit.reset();
    editTree = ReqFormModalEditMod.default({ isOpen: true, requirement: existingAhuReq, onClose: () => {}, onSuccess: () => {} });

    const switchedSection = collectNodes(editTree, (n) => n.props?.["data-ahu-section"])[0];
    assert.equal(switchedSection.props.ahuId, "ahu-2");
    assert.equal(switchedSection.props.requiredCmh, "3000");
    assert.equal(switchedSection.props.requiredCfm, "1765.73");

    const editForm = collectNodes(editTree, (n) => n.type === "form")[0];
    await editForm.props.onSubmit({ preventDefault: () => {} });
    assert.equal(updatedPayloads.length, 1);
    assert.equal(updatedPayloads[0].id, "req-1");
    assert.equal(updatedPayloads[0].data.items[0].dimensions.ahuId, "ahu-2");
    assert.equal(updatedPayloads[0].data.items[0].dimensions.requiredCmh, "3000");
    assert.equal(updatedPayloads[0].data.items[0].dimensions.requiredCfm, "1765.73");
    assert.equal(updatedPayloads[0].data.items[0].uom, "uom-nos");
  });

  test("RequirementDetailModal renders read-only AhuEnquirySection for AHU items and retains Filter details otherwise", async () => {
    const hooks = createHooks();
    const ui = createMockUi(hooks.React);
    const DetailMod = await loadJsxModule("src/pages/requirements/RequirementDetailModal.jsx", (id) => {
      if (id === "react") return { ...hooks.React, default: hooks.React };
      if (id === "../../components/ui/Modal") return ui.Modal;
      if (id === "../../components/ui/Button") return ui.Button;
      if (id === "../../components/ui/StatusBadge") return ui.StatusBadge;
      if (id === "./components/requirementFormConstants") return reqConstants;
      if (id === "./components/AhuEnquirySection") return (p) => hooks.React.createElement("div", { "data-detail-ahu": "true", ...p });
      if (id === "lucide-react") return new Proxy({}, { get: (_t, p) => (pProps) => hooks.React.createElement("svg", { "data-icon": p, ...pProps }) });
      throw new Error(`Unexpected import: ${id}`);
    });

    hooks.reset();
    const ahuDetailTree = DetailMod.default({
      isOpen: true,
      onClose: () => {},
      requirement: {
        _id: "r-ahu",
        requirementNo: "REQ-AHU-1",
        type: "product",
        client: { companyName: "BioLabs" },
        items: [
          {
            quantity: 1,
            uom: { uomCode: "NOS" },
            constructionType: "BOX",
            dimensions: { ahuId: "ahu-9", ahuName: "AHU-9", airflowInputUnit: "CMH", airflowInputValue: "4000" },
          },
        ],
      },
    });
    const detailAhuNode = collectNodes(ahuDetailTree, (n) => n.props?.["data-detail-ahu"])[0];
    assert.ok(detailAhuNode);
    assert.equal(detailAhuNode.props.readOnly, true);
    assert.equal(detailAhuNode.props.ahuId, "ahu-9");
    assert.equal(textContent(ahuDetailTree).includes("Original Filter Dimensions"), false);
  });
});
