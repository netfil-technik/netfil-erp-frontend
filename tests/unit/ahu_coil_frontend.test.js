import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";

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
    if (node.props?.actions !== undefined) collectNodes(node.props.actions, pred, out);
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
      textContent(node.props.actions),
      node.props.message || "",
      node.props.title || "",
    ]
      .filter(Boolean)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
  }
  return "";
}

const iconStub = new Proxy(
  {},
  {
    get(_t, prop) {
      return (props) => ({ type: "svg", props: { "data-icon": String(prop), ...(props || {}) } });
    },
  }
);

async function compileJsx(relPath, customRequire) {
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
    console,
    require: customRequire,
  });
  return mod.exports.default || mod.exports;
}

const COIL_TYPES_FIXTURE = [
  { _id: "ct-chw", code: "CHW", name: "CHW COIL", displayName: "CHW COIL", defaults: { type: "CHW COIL" } },
  { _id: "ct-brine", code: "BRINE", name: "BRINE COIL", displayName: "BRINE COIL", defaults: { type: "BRINE COIL" } },
  { _id: "ct-steam", code: "STEAM", name: "STEAM COIL", displayName: "STEAM COIL", defaults: { type: "STEAM COIL" } },
  {
    _id: "ct-wws",
    code: "WIRE_WOUND_STEAM",
    name: "WIRE WOUND STEAM COIL",
    displayName: "WIRE WOUND STEAM COIL",
    parentType: "ct-steam",
    defaults: { type: "WIRE WOUND STEAM COIL" },
  },
  { _id: "ct-hw", code: "HOT_WATER", name: "HOT WATER COIL", displayName: "HOT WATER COIL", defaults: { type: "HOT WATER COIL" } },
  { _id: "ct-phs", code: "PRE_HEATER_STEAM", name: "PRE HEATER STEAM COIL", displayName: "PRE HEATER STEAM COIL", defaults: { type: "PRE HEATER STEAM COIL" } },
  { _id: "ct-df", code: "DE_FREEZE", name: "DE-FREEZE COIL", displayName: "DE-FREEZE COIL", defaults: { type: "DE-FREEZE COIL" } },
  { _id: "ct-tf", code: "THERMIC_FLUID", name: "THERMIC FLUID", displayName: "THERMIC FUILD", defaults: { type: "THERMIC FLUID" } },
];

describe("AHU Coil Integration Section - Frontend Tests", () => {
  test("ahuConstants exposes 7 coil categories, Steam subtypes, exact defaults, and preserves saved detail fields", () => {
    assert.deepEqual(
      ahuConstants.AHU_COIL_CATEGORY_OPTIONS.map((o) => o.label),
      [
        "CHW Coil",
        "Brine Coil",
        "Steam Coil",
        "Hot Water Coil",
        "Pre Heater Steam Coil",
        "De-Freeze Coil",
        "Thermic Fluid Coil",
      ]
    );
    assert.deepEqual(
      ahuConstants.AHU_STEAM_COIL_SUBTYPES.map((s) => s.label),
      ["Steam Coil", "Wire Wound Steam Coil"]
    );
    assert.equal(ahuConstants.AHU_COIL_DEFAULT_VALUES.make, "NETFIL TECHNIK PVT. LTD.");
    assert.equal(ahuConstants.AHU_COIL_DEFAULT_VALUES.tubeExpansion, "HYDRAULIC BULLET EXPAND");
    assert.equal(ahuConstants.AHU_COIL_DEFAULT_VALUES.tubeMaterial, "COPPER");
    assert.equal(ahuConstants.AHU_COIL_DEFAULT_VALUES.finMaterial, "ALUMINIUM");
    assert.equal(ahuConstants.AHU_COIL_DEFAULT_VALUES.tubeDia, '½" OD');
    assert.equal(ahuConstants.AHU_COIL_DEFAULT_VALUES.coilTesting, "145 PSI HYDRAULIC PRESSURE");

    assert.equal(ahuConstants.resolveSelectedCoilCode("STEAM", "STEAM"), "STEAM");
    assert.equal(ahuConstants.resolveSelectedCoilCode("STEAM", "WIRE_WOUND_STEAM"), "WIRE_WOUND_STEAM");

    // Existing saved detail must NOT overwrite customized or intentionally empty fields with defaults
    const hydrated = ahuConstants.buildInitialCoilTechnicalState({
      coilType: COIL_TYPES_FIXTURE[0],
      existingDetail: {
        _id: "det-1",
        make: "CUSTOM MAKE",
        type: "CHW COIL",
        coilSizeInch: "24x36",
        coilSizeMm: "610x915",
        noOfFin: "12 FPI",
        tubeExpansion: "",
        tubeMaterial: "SS 316",
        finMaterial: "COATED AL",
        tubeDia: '5/8" OD',
        coilTesting: "200 PSI",
      },
    });
    assert.equal(hydrated.make, "CUSTOM MAKE");
    assert.equal(hydrated.type, "CHW COIL");
    assert.equal(hydrated.tubeExpansion, "");
    assert.equal(hydrated.tubeMaterial, "SS 316");
    assert.equal(hydrated.coilTesting, "200 PSI");
  });

  test("AhuCoilSection supports Steam subtype selection, duplicate prevention, multi-coil draft editing, and persisted save/remove", async () => {
    const hooks = createHooks();
    const formFieldsMod = await compileJsx("src/pages/ahu/components/AhuCoilFormFields.jsx", (id) => {
      if (id === "react") return { ...hooks.React, default: hooks.React };
      if (id === "../../../components/ui/FormField") {
        return {
          FormField: ({ label, children }) =>
            hooks.React.createElement("div", { "data-field": label }, label, children),
          Input: (p) => hooks.React.createElement("input", p),
        };
      }
      throw new Error(`Unexpected AhuCoilFormFields import: ${id}`);
    });

    const apiCalls = [];
    let persistedList = [];

    const AhuCoilSection = await compileJsx("src/pages/ahu/components/AhuCoilSection.jsx", (id) => {
      if (id === "react") return { ...hooks.React, default: hooks.React };
      if (id === "../../../features/ahu/ahuApi") {
        return {
          useGetAhuCoilTypesQuery: () => ({
            data: {
              coilTypes: COIL_TYPES_FIXTURE,
              defaultTechnicalValues: ahuConstants.AHU_COIL_DEFAULT_VALUES,
            },
            isLoading: false,
            error: null,
          }),
          useGetAhuCoilsQuery: () => ({
            data: { coilAssignments: persistedList },
            isLoading: false,
            isFetching: false,
            error: null,
          }),
          useAssignAhuCoilMutation: () => [
            (args) => ({
              unwrap: async () => {
                apiCalls.push({ op: "ASSIGN", ...args });
                const ct = COIL_TYPES_FIXTURE.find((c) => c._id === args.coilTypeId);
                const newAssign = {
                  _id: `assign-${args.coilTypeId}`,
                  coilType: ct,
                  coilTypeLabel: ahuConstants.getCoilDisplayLabel(ct),
                  status: "active",
                  technicalDetail: {
                    _id: `det-${args.coilTypeId}`,
                    type: ct.defaults.type,
                    ...ahuConstants.AHU_COIL_DEFAULT_VALUES,
                  },
                };
                persistedList = [...persistedList, newAssign];
                return { assignedCoil: newAssign, coilAssignments: persistedList };
              },
            }),
          ],
          useCreateAhuCoilDetailMutation: () => [() => ({ unwrap: async () => ({}) })],
          useUpdateAhuCoilDetailMutation: () => [
            (args) => ({
              unwrap: async () => {
                apiCalls.push({ op: "UPDATE_DETAIL", ...args });
                persistedList = persistedList.map((a) =>
                  a.coilType._id === args.coilId
                    ? { ...a, technicalDetail: { ...a.technicalDetail, ...args } }
                    : a
                );
                return {
                  technicalDetail: {
                    ...persistedList.find((a) => a.coilType._id === args.coilId).technicalDetail,
                  },
                };
              },
            }),
          ],
          useRemoveAhuCoilMutation: () => [
            (args) => ({
              unwrap: async () => {
                apiCalls.push({ op: "REMOVE", ...args });
                persistedList = persistedList.filter((a) => a.coilType._id !== args.coilId);
                return { coilAssignments: persistedList };
              },
            }),
          ],
        };
      }
      if (id === "../../../components/ui/Button") {
        return ({ children, onClick, disabled, ...p }) =>
          hooks.React.createElement("button", { onClick, disabled, ...p }, children);
      }
      if (id === "../../../components/ui/Alert") {
        return ({ message }) => hooks.React.createElement("div", { "data-alert": "true" }, message);
      }
      if (id === "../../../components/ui/StatusBadge") {
        return ({ status }) => hooks.React.createElement("span", {}, status);
      }
      if (id === "../../../components/ui/FormField") {
        return {
          FormField: ({ label, children }) =>
            hooks.React.createElement("div", { "data-field": label }, label, children),
          Select: ({ children, ...p }) => hooks.React.createElement("select", p, children),
        };
      }
      if (id === "./AhuCoilFormFields") return formFieldsMod;
      if (id === "../ahuConstants") return ahuConstants;
      if (id === "lucide-react") return iconStub;
      throw new Error(`Unexpected AhuCoilSection import: ${id}`);
    });

    // 1. Draft mode testing: Steam Coil subtype + CHW Coil + edit Make + read-only Type
    let draftCoils = [];
    const renderDraft = () => {
      hooks.reset();
      return AhuCoilSection({
        mode: "draft",
        draftCoils,
        onDraftCoilsChange: (next) => {
          draftCoils = next;
        },
        canEditCoils: true,
        compact: true,
      });
    };

    let tree = renderDraft();
    // Subtype dropdown hidden for initial CHW
    assert.equal(
      collectNodes(tree, (n) => n.type === "select" && n.props.name === "steamCoilSubtype").length,
      0
    );

    // Add CHW Coil
    await collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Add Coil"))[0].props.onClick();
    assert.equal(draftCoils.length, 1);
    assert.equal(draftCoils[0].code, "CHW");
    assert.equal(draftCoils[0].technicalValues.type, "CHW COIL");
    assert.equal(draftCoils[0].technicalValues.make, "NETFIL TECHNIK PVT. LTD.");

    // Switch to STEAM -> Steam Coil Subtype dropdown renders
    tree = renderDraft();
    collectNodes(tree, (n) => n.type === "select" && n.props.name === "coilCategory")[0].props.onChange({
      target: { value: "STEAM" },
    });
    tree = renderDraft();
    const subtypeSelect = collectNodes(tree, (n) => n.type === "select" && n.props.name === "steamCoilSubtype")[0];
    assert.ok(subtypeSelect);
    subtypeSelect.props.onChange({ target: { value: "WIRE_WOUND_STEAM" } });
    tree = renderDraft();
    await collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Add Coil"))[0].props.onClick();
    assert.equal(draftCoils.length, 2);
    assert.equal(draftCoils[1].code, "WIRE_WOUND_STEAM");
    assert.equal(draftCoils[1].technicalValues.type, "WIRE WOUND STEAM COIL");

    // Verify Type input is non-editable (disabled + readOnly) & Make is editable
    tree = renderDraft();
    const typeInput = collectNodes(tree, (n) => n.type === "input" && n.props.name === "type")[0];
    assert.equal(typeInput.props.readOnly, true);
    assert.equal(typeInput.props.disabled, true);
    const makeInput = collectNodes(tree, (n) => n.type === "input" && n.props.name === "make")[0];
    makeInput.props.onChange({ target: { value: "CUSTOM COIL MAKE" } });
    assert.equal(draftCoils[1].technicalValues.make, "CUSTOM COIL MAKE");

    // Duplicate prevention: re-selecting CHW marks it already added & disables Add Coil
    tree = renderDraft();
    collectNodes(tree, (n) => n.type === "select" && n.props.name === "coilCategory")[0].props.onChange({
      target: { value: "CHW" },
    });
    tree = renderDraft();
    assert.equal(textContent(tree).includes("CHW Coil is already added to this AHU"), true);
    assert.equal(
      collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Add Coil"))[0].props.disabled,
      true
    );

    // 2. Persisted mode testing: assign CHW, update saved details cleanly, remove coil cleanly
    const persistedHooks = createHooks();
    const AhuCoilSectionPersisted = await compileJsx("src/pages/ahu/components/AhuCoilSection.jsx", (id) => {
      if (id === "react") return { ...persistedHooks.React, default: persistedHooks.React };
      if (id === "../../../features/ahu/ahuApi") {
        return {
          useGetAhuCoilTypesQuery: () => ({
            data: { coilTypes: COIL_TYPES_FIXTURE, defaultTechnicalValues: ahuConstants.AHU_COIL_DEFAULT_VALUES },
            isLoading: false,
            error: null,
          }),
          useGetAhuCoilsQuery: () => ({
            data: { coilAssignments: persistedList },
            isLoading: false,
            isFetching: false,
            error: null,
          }),
          useAssignAhuCoilMutation: () => [
            (args) => ({
              unwrap: async () => {
                apiCalls.push({ op: "ASSIGN", ...args });
                const ct = COIL_TYPES_FIXTURE.find((c) => c._id === args.coilTypeId);
                const newAssign = {
                  _id: `assign-${args.coilTypeId}`,
                  coilType: ct,
                  coilTypeLabel: ahuConstants.getCoilDisplayLabel(ct),
                  status: "active",
                  technicalDetail: {
                    _id: `det-${args.coilTypeId}`,
                    type: ct.defaults.type,
                    ...ahuConstants.AHU_COIL_DEFAULT_VALUES,
                  },
                };
                persistedList = [...persistedList, newAssign];
                return { assignedCoil: newAssign, coilAssignments: persistedList };
              },
            }),
          ],
          useCreateAhuCoilDetailMutation: () => [() => ({ unwrap: async () => ({}) })],
          useUpdateAhuCoilDetailMutation: () => [
            (args) => ({
              unwrap: async () => {
                apiCalls.push({ op: "UPDATE_DETAIL", ...args });
                persistedList = persistedList.map((a) =>
                  a.coilType._id === args.coilId
                    ? { ...a, technicalDetail: { ...a.technicalDetail, ...args } }
                    : a
                );
                return {
                  technicalDetail: {
                    ...persistedList.find((a) => a.coilType._id === args.coilId).technicalDetail,
                  },
                };
              },
            }),
          ],
          useRemoveAhuCoilMutation: () => [
            (args) => ({
              unwrap: async () => {
                apiCalls.push({ op: "REMOVE", ...args });
                persistedList = persistedList.filter((a) => a.coilType._id !== args.coilId);
                return { coilAssignments: persistedList };
              },
            }),
          ],
        };
      }
      if (id === "../../../components/ui/Button") {
        return ({ children, onClick, disabled, ...p }) =>
          persistedHooks.React.createElement("button", { onClick, disabled, ...p }, children);
      }
      if (id === "../../../components/ui/Alert") {
        return ({ message }) => persistedHooks.React.createElement("div", {}, message);
      }
      if (id === "../../../components/ui/StatusBadge") {
        return ({ status }) => persistedHooks.React.createElement("span", {}, status);
      }
      if (id === "../../../components/ui/FormField") {
        return {
          FormField: ({ label, children }) =>
            persistedHooks.React.createElement("div", {}, label, children),
          Select: ({ children, ...p }) => persistedHooks.React.createElement("select", p, children),
        };
      }
      if (id === "./AhuCoilFormFields") {
        return ({ values, onChange }) =>
          persistedHooks.React.createElement("div", {}, [
            persistedHooks.React.createElement("input", {
              name: "tubeMaterial",
              value: values.tubeMaterial,
              onChange: (e) => onChange("tubeMaterial", e.target.value),
            }),
            persistedHooks.React.createElement("input", {
              name: "coilTesting",
              value: values.coilTesting,
              onChange: (e) => onChange("coilTesting", e.target.value),
            }),
          ]);
      }
      if (id === "../ahuConstants") return ahuConstants;
      if (id === "lucide-react") return iconStub;
      throw new Error(`Unexpected import: ${id}`);
    });

    const renderPersisted = () => {
      persistedHooks.reset();
      return AhuCoilSectionPersisted({
        mode: "persisted",
        ahuId: "ahu-99",
        canEditCoils: true,
      });
    };

    let pTree = renderPersisted();
    await collectNodes(pTree, (n) => n.type === "button" && textContent(n).includes("Add Coil"))[0].props.onClick();
    assert.equal(apiCalls.some((c) => c.op === "ASSIGN" && c.coilTypeId === "ct-chw"), true);

    pTree = renderPersisted();
    collectNodes(pTree, (n) => n.type === "input" && n.props.name === "tubeMaterial")[0].props.onChange({
      target: { value: "COPPER NICKEL" },
    });
    pTree = renderPersisted();
    await collectNodes(pTree, (n) => n.type === "button" && textContent(n).includes("Save Coil Details"))[0].props.onClick();
    const updCall = apiCalls.find((c) => c.op === "UPDATE_DETAIL");
    assert.ok(updCall);
    assert.equal(updCall.tubeMaterial, "COPPER NICKEL");
    assert.equal(persistedList[0].technicalDetail.tubeMaterial, "COPPER NICKEL");

    // Re-render and verify saved value stays COPPER NICKEL (not overwritten by COPPER default)
    pTree = renderPersisted();
    assert.equal(
      collectNodes(pTree, (n) => n.type === "input" && n.props.name === "tubeMaterial")[0].props.value,
      "COPPER NICKEL"
    );

    // Delete coil via confirmation
    const rmBtn = collectNodes(pTree, (n) => n.type === "button" && n.props["aria-label"] === "Remove CHW Coil")[0];
    rmBtn.props.onClick();
    pTree = renderPersisted();
    await collectNodes(pTree, (n) => n.type === "button" && textContent(n) === "Confirm")[0].props.onClick();
    assert.equal(apiCalls.some((c) => c.op === "REMOVE" && c.coilId === "ct-chw"), true);
    assert.equal(persistedList.length, 0);
  });

  test("AhuFormModal submits both selected componentIds and coilAssignments together without mixing across two steps", async () => {
    const hooks = createHooks();
    const createdPayloads = [];
    const modalMock = ({ isOpen, children, footer }) =>
      isOpen ? hooks.React.createElement("div", {}, children, footer) : null;
    const buttonMock = ({ children, onClick, ...p }) =>
      hooks.React.createElement("button", { onClick, ...p }, children);
    const alertMock = ({ message }) =>
      hooks.React.createElement("div", { "data-alert": "true" }, message);
    const coilSectionMock = ({ onDraftCoilsChange, draftCoils = [] }) =>
      hooks.React.createElement(
        "div",
        {},
        hooks.React.createElement("span", {}, `DraftCoils:${draftCoils.length}`),
        hooks.React.createElement(
          "button",
          {
            type: "button",
            "data-add-mock-coil": "true",
            onClick: () =>
              onDraftCoilsChange([
                {
                  coilTypeId: "ct-chw",
                  technicalValues: {
                    ...ahuConstants.AHU_COIL_DEFAULT_VALUES,
                    type: "CHW COIL",
                    coilTesting: "180 PSI",
                  },
                },
              ]),
          },
          "AddMockCoil"
        )
      );

    const compSectionMock = ({ draftComponents = [], onDraftComponentsChange, activeComponentsOverride = [] }) =>
      hooks.React.createElement(
        "div",
        {},
        (activeComponentsOverride || []).map((c) =>
          hooks.React.createElement(
            "button",
            {
              key: c._id,
              type: "button",
              onClick: () => {
                if (!onDraftComponentsChange) return;
                if (!draftComponents.some((d) => String(d.componentId) === String(c._id))) {
                  onDraftComponentsChange([...draftComponents, { componentId: String(c._id), component: c, technicalValues: {} }]);
                }
              },
            },
            c.componentName
          )
        )
      );

    const AhuConfigurationModal = await compileJsx(
      "src/pages/ahu/components/AhuConfigurationModal.jsx",
      (id) => {
        if (id === "react") return { ...hooks.React, default: hooks.React };
        if (id === "../../../components/ui/Modal") return modalMock;
        if (id === "../../../components/ui/Button") return buttonMock;
        if (id === "../../../components/ui/Alert") return alertMock;
        if (id === "./AhuComponentSection") return compSectionMock;
        if (id === "./AhuCoilSection") return coilSectionMock;
        if (id === "./AhuTechnicalDetailForm") return () => null;
        if (id === "../ahuConstants") return ahuConstants;
        if (id === "lucide-react") return iconStub;
        throw new Error(`Unexpected AhuConfigurationModal import: ${id}`);
      }
    );

    const AhuFormModal = await compileJsx("src/pages/ahu/AhuFormModal.jsx", (id) => {
      if (id === "react") return { ...hooks.React, default: hooks.React };
      if (id === "../../features/ahu/ahuApi") {
        return {
          useGetAhuMetaQuery: () => ({ data: { meta: null } }),
          useCreateAhuMutation: () => [
            (payload) => ({
              unwrap: async () => {
                createdPayloads.push(payload);
                return { ahu: { _id: "ahu-combined", ...payload } };
              },
            }),
          ],
          useUpdateAhuMutation: () => [() => ({ unwrap: async () => ({}) })],
          useGetAhuComponentsQuery: () => ({
            isLoading: false,
            data: {
              components: [
                { _id: "comp-motor", componentCode: "MOTOR", componentName: "Motor" },
                { _id: "comp-blower", componentCode: "BLOWER", componentName: "Blower" },
              ],
            },
          }),
        };
      }
      if (id === "../../features/masterData/masterDataApi") {
        return { useGetUOMsQuery: () => ({ data: { uoms: [{ _id: "u1", uomCode: "NOS", status: "active" }] } }) };
      }
      if (id === "../../features/products/productsApi") {
        return { useLazyGetItemsQuery: () => [() => ({ unwrap: async () => ({ items: [] }) })] };
      }
      if (id === "../../context/AuthContext") return { useAuth: () => ({ hasPermission: () => true }) };
      if (id === "../../components/ui/Modal") return modalMock;
      if (id === "../../components/ui/Button") return buttonMock;
      if (id === "../../components/ui/Alert") return alertMock;
      if (id === "../../components/ui/FormField") {
        return {
          FormField: ({ children }) => hooks.React.createElement("div", {}, children),
          Input: (p) => hooks.React.createElement("input", p),
          Select: ({ children, ...p }) => hooks.React.createElement("select", p, children),
          AsyncSelect: () => null,
        };
      }
      if (id === "./components/AhuComponentSection") return compSectionMock;
      if (id === "./components/AhuCoilSection") return coilSectionMock;
      if (id === "./components/AhuConfigurationModal") return AhuConfigurationModal;
      if (id === "./ahuConstants") return ahuConstants;
      if (id === "lucide-react") return iconStub;
      throw new Error(`Unexpected AhuFormModal import: ${id}`);
    });

    const render = () => {
      hooks.reset();
      return AhuFormModal({ isOpen: true, onClose: () => {}, onSuccess: () => {} });
    };

    let tree = render();
    collectNodes(tree, (n) => n.type === "input" && n.props.name === "name")[0].props.onChange({
      target: { name: "name", value: "Combined AHU" },
    });
    collectNodes(tree, (n) => n.type === "select" && n.props.name === "uom")[0].props.onChange({
      target: { name: "uom", value: "u1" },
    });
    tree = render();
    collectNodes(tree, (n) => n.type === "button" && textContent(n) === "Next")[0].props.onClick({
      preventDefault() {},
    });

    tree = render();
    assert.equal(createdPayloads.length, 0);
    collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Motor"))[0].props.onClick();
    collectNodes(tree, (n) => n.type === "button" && n.props["data-add-mock-coil"] === "true")[0].props.onClick();

    // Navigate Back -> Next and confirm both component and draft coil selections persist
    tree = render();
    collectNodes(tree, (n) => n.type === "button" && textContent(n) === "Back")[0].props.onClick();
    tree = render();
    collectNodes(tree, (n) => n.type === "button" && textContent(n) === "Next")[0].props.onClick({
      preventDefault() {},
    });
    tree = render();
    assert.equal(textContent(tree).includes("DraftCoils:1"), true);

    await collectNodes(tree, (n) => n.type === "button" && textContent(n) === "Create AHU")[0].props.onClick({
      preventDefault() {},
    });

    assert.equal(createdPayloads.length, 1);
    assert.deepEqual(JSON.parse(JSON.stringify(createdPayloads[0].componentAssignments)), [{ componentId: "comp-motor" }]);
    assert.equal(createdPayloads[0].coilAssignments.length, 1);
    assert.equal(createdPayloads[0].coilAssignments[0].coilTypeId, "ct-chw");
    assert.equal(createdPayloads[0].coilAssignments[0].coilTesting, "180 PSI");
    assert.equal(createdPayloads[0].coilAssignments[0].type, undefined);
  });
});
