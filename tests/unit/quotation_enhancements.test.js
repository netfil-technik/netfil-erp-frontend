import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";

import * as ahuConstants from "../../src/pages/ahu/ahuConstants.js";
import * as filterCfmHelper from "../../src/utils/filterCfmHelper.js";
import * as termConstants from "../../src/pages/terms/termConstants.js";
import * as quotationCurrency from "../../src/utils/quotationCurrency.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_ROOT = path.resolve(__dirname, "../..");

function createHooks() {
  const states = [];
  const effectDeps = [];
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
      const key = JSON.stringify(deps.map((d) => (d && typeof d === "object" ? "[obj]" : d)));
      if (effectDeps[i] !== key) {
        effectDeps[i] = key;
        const cleanup = fn();
        if (typeof cleanup === "function") cleanup();
      }
    },
    useMemo: (fn) => fn(),
    useCallback: (fn) => fn,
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
    setTimeout,
    clearTimeout,
  });
  return mod.exports;
}

describe("Quotation Enhancements - Frontend", () => {
  test("Item Group filtering strictly isolates AHU, Filter, Coil, and Raw items and applies group filters independently", async () => {
    const hooks = createHooks();
    const { React } = hooks;

    const modalMod = await loadJsxModule("src/pages/quotations/QuotationFormModal.jsx", (id) => {
      if (id === "react") return React;
      if (id === "lucide-react") return new Proxy({}, { get: () => () => null });
      if (id === "../../features/quotations/quotationsApi") {
        return {
          useCreateQuotationMutation: () => [() => { }, {}],
          useUpdateQuotationMutation: () => [() => { }, {}],
          useGetQuotationByIdQuery: () => ({ data: null }),
          useGetQuotationsQuery: () => ({ data: { quotations: [] }, isLoading: false }),
        };
      }
      if (id === "../../features/masterData/masterDataApi") {
        return {
          useLazyGetClientsQuery: () => [() => { }],
          useGetUOMsQuery: () => ({ data: { uoms: [{ _id: "uom-nos", uomCode: "NOS" }] } }),
          useGetTermsQuery: () => ({ data: { terms: [] } }),
        };
      }
      if (id === "../../features/requirements/requirementsApi") {
        return { useGetRequirementsQuery: () => ({ data: { requirements: [] } }) };
      }
      if (id === "../../features/products/productsApi") {
        return {
          useGetProductsQuery: () => ({ data: { items: [] } }),
          useGetItemFilterOptionsQuery: () => ({ data: { filterOptions: {} } }),
          useGetCoilTypesQuery: () => ({ data: { coilTypes: [] } }),
          useLazyGetCoilsByParentQuery: () => [() => { }],
        };
      }
      if (id === "../../features/ahu/ahuApi") {
        return {
          useGetAhuMetaQuery: () => ({ data: {} }),
          useGetAhusQuery: () => ({ data: { ahus: [] } }),
          useLazyGetAhuByIdQuery: () => [() => { }],
        };
      }
      if (id === "../../features/employees/employeesApi") {
        return { useGetEmployeesQuery: () => ({ data: { employees: [] } }) };
      }
      if (id === "../terms/termConstants") return termConstants;
      if (id === "../../utils/filterCfmHelper") return filterCfmHelper;
      if (id === "../../utils/quotationCurrency") return quotationCurrency;
      if (id === "../ahu/ahuConstants") return ahuConstants;
      if (id === "./components/SparePartQuotationSection") {
        return {
          __esModule: true,
          default: ({ sparePartItems = [] }) => React.createElement("div", { "data-spare-section": true }, `Spare Part Quotation Items (${sparePartItems.length})`),
          createEmptySparePartLine: (opts = {}) => ({ itemType: "SPARE_PART", rawMaterial: "", quantity: 1, unitPrice: 0, ...opts }),
        };
      }
      if (id === "./components/ServiceQuotationSection") {
        return {
          __esModule: true,
          default: ({ serviceItems = [] }) => React.createElement("div", { "data-service-section": true }, `Service Quotation Items (${serviceItems.length})`),
          createEmptyServiceLine: () => ({ itemType: "SERVICE", description: "", unitPrice: 0, quantity: 1 }),
        };
      }
      return () => null;
    });

    const { filterGroupRecords, QUOTATION_LINE_GROUPS, detectLineGroup } = modalMod;
    assert.deepEqual(
      Array.from(QUOTATION_LINE_GROUPS, (g) => g.label),
      ["AHU", "Filter", "Coil", "Raw"]
    );

    const sampleAhus = [
      { _id: "a1", name: "Process AHU 10K", ahuType: "PROCESS_AHU", constructionType: "DOUBLE_SKIN", insulationType: "ROCKWOOL", uom: { _id: "u1" }, cmh: 10000, cfm: 5886 },
      { _id: "a2", name: "Desiccant AHU 5K", ahuType: "DESICCANT_AHU", constructionType: "SINGLE_SKIN", insulationType: "PUFF_FILLED", uom: { _id: "u1" }, cmh: 5000, cfm: 2943 },
    ];
    const sampleItems = [
      { _id: "f1", productType: "FILTER", itemName: "HEPA H13 Filter", itemCode: "NFB-01", filterGrade: { _id: "fg1", filterGrade: "H13" }, constructionType: "FLANGE", moc: "Aluminium", temperatureRange: "20–70 °C" },
      {
        _id: "c1",
        productType: "COIL",
        itemName: "Steam Coil",
        itemCode: "COIL-01",
        coilDetails: [{ _id: "cd1", coilType: { _id: "ct-steam", code: "STEAM", name: "STEAM COIL" } }],
      },
      {
        _id: "c2",
        productType: "COIL",
        itemName: "Wire Wound Steam Coil",
        itemCode: "COIL-02",
        coilDetails: [{ _id: "cd2", coilType: { _id: "ct-wire", code: "WIRE_WOUND_STEAM", name: "WIRE WOUND STEAM COIL" } }],
      },
      { _id: "r1", productType: "RAW_ITEM", itemName: "GI Sheet 24G", itemCode: "RAW-01", moc: "GI", inventoryUom: { _id: "uom-kg" }, itemCategory: { _id: "cat-sheet" } },
      { _id: "ahu-item-1", productType: "AHU", itemName: "AHU Item", itemCode: "AHU-01" },
    ];

    // AHU group shows only AHU records matching filters
    assert.equal(filterGroupRecords({ group: "AHU", ahus: sampleAhus, items: sampleItems, filters: { ahuType: "PROCESS_AHU", cmh: "10000" } }).length, 1);
    assert.equal(filterGroupRecords({ group: "AHU", ahus: sampleAhus, items: sampleItems, filters: { ahuType: "PROCESS_AHU", cmh: "12000" } }).length, 0);

    // Filter group shows only FILTER records
    const filtersOnly = filterGroupRecords({ group: "FILTER", ahus: sampleAhus, items: sampleItems, filters: { filterGrade: "fg1" } });
    assert.deepEqual(Array.from(filtersOnly, (i) => i._id), ["f1"]);

    // Coil group strictly preserves STEAM vs WIRE_WOUND_STEAM classification
    const steamCoils = filterGroupRecords({ group: "COIL", ahus: sampleAhus, items: sampleItems, filters: { coilType: "STEAM" } });
    assert.deepEqual(Array.from(steamCoils, (i) => i._id), ["c1"]);
    const wireWoundCoils = filterGroupRecords({ group: "COIL", ahus: sampleAhus, items: sampleItems, filters: { coilType: "WIRE_WOUND_STEAM" } });
    assert.deepEqual(Array.from(wireWoundCoils, (i) => i._id), ["c2"]);

    // Raw group shows only RAW_ITEM records
    const rawOnly = filterGroupRecords({ group: "RAW_ITEM", ahus: sampleAhus, items: sampleItems, filters: { moc: "GI" } });
    assert.deepEqual(Array.from(rawOnly, (i) => i._id), ["r1"]);

    // Detect line group accurately
    assert.equal(detectLineGroup({ item: "c2" }, sampleItems, "product"), "COIL");
    assert.equal(detectLineGroup({ dimensions: { ahuId: "a1" } }, sampleItems, "product"), "AHU");
    assert.equal(detectLineGroup({ item: "r1" }, sampleItems, "service"), "SERVICE");
  });

  test("QuotationRateSuggestion in AHU mode displays read-only 4-field Exact Match reference without auto-copy or Use This Rate button, and shows No matching previous quotation on mismatch", async () => {
    const hooks = createHooks();
    const { React } = hooks;
    let currentResponse = {
      success: true,
      matchMode: "AHU_EXACT_4_FIELD",
      data: [
        {
          quotationId: "q1",
          quotationNumber: "QT-000205",
          quotationDate: "2026-05-15T00:00:00Z",
          matchedClientName: "ABC Industries",
          cmh: 10000,
          ahuType: "PROCESS_AHU",
          constructionType: "DOUBLE_SKIN",
          quantity: 1,
          unitRate: 250000,
          currency: "INR",
          exactMatch: true,
        },
      ],
    };

    const sugMod = await loadJsxModule("src/pages/quotations/QuotationRateSuggestion.jsx", (id) => {
      if (id === "react") return React;
      if (id === "lucide-react") return new Proxy({}, { get: () => () => null });
      if (id === "../../components/ui/Button") return ({ children, ...p }) => React.createElement("button", p, children);
      if (id === "../../features/quotations/quotationsApi") {
        return {
          useGetQuotationSuggestionsQuery: (_args, opts) =>
            opts?.skip ? { data: null, isLoading: false } : { data: currentResponse, isLoading: false, error: null },
        };
      }
      if (id === "../ahu/ahuConstants") return ahuConstants;
      if (id === "./components/SparePartQuotationSection") {
        return {
          __esModule: true,
          default: ({ sparePartItems = [] }) => React.createElement("div", { "data-spare-section": true }, `Spare Part Quotation Items (${sparePartItems.length})`),
          createEmptySparePartLine: (opts = {}) => ({ itemType: "SPARE_PART", rawMaterial: "", quantity: 1, unitPrice: 0, ...opts }),
        };
      }
      if (id === "./components/ServiceQuotationSection") {
        return {
          __esModule: true,
          default: ({ serviceItems = [] }) => React.createElement("div", { "data-service-section": true }, `Service Quotation Items (${serviceItems.length})`),
          createEmptyServiceLine: () => ({ itemType: "SERVICE", description: "", unitPrice: 0, quantity: 1 }),
        };
      }
      return () => null;
    });

    const QuotationRateSuggestion = sugMod.default;
    let onSelectRateCalled = false;

    hooks.reset();
    const matchTree = QuotationRateSuggestion({
      matchType: "AHU",
      customerId: "c1",
      customerName: "ABC Industries",
      itemId: "item-ahu-1",
      ahuCmh: 10000,
      ahuType: "PROCESS_AHU",
      ahuConstructionType: "DOUBLE_SKIN",
      onSelectRate: () => { onSelectRateCalled = true; },
    });
    const matchText = textContent(matchTree);
    assert.match(matchText, /Exact Match/);
    assert.match(matchText, /Previous Quotation Rate:/);
    assert.match(matchText, /2,50,000/);
    assert.match(matchText, /Matched Client:\s*ABC Industries/);
    assert.match(matchText, /CMH:\s*10,000/);
    assert.match(matchText, /Type:\s*Process AHU/);
    assert.match(matchText, /Construction:\s*Double Skin/);
    assert.equal(onSelectRateCalled, false);
    assert.equal(
      collectNodes(matchTree, (n) => n.type === "button" && /use (this )?rate/i.test(textContent(n))).length,
      0
    );

    // Mismatch / no match
    currentResponse = { success: true, matchMode: "AHU_EXACT_4_FIELD", data: [], incompleteHistoricalCount: 0 };
    hooks.reset();
    const noMatchTree = QuotationRateSuggestion({
      matchType: "AHU",
      customerId: "c1",
      customerName: "ABC Industries",
      ahuCmh: 12000,
      ahuType: "PROCESS_AHU",
      ahuConstructionType: "DOUBLE_SKIN",
    });
    assert.match(textContent(noMatchTree), /No matching previous quotation/);

    // Missing field prevents query & explains missing fields
    hooks.reset();
    const missingTree = QuotationRateSuggestion({
      matchType: "AHU",
      customerId: "c1",
      ahuCmh: null,
      ahuType: "PROCESS_AHU",
      ahuConstructionType: "DOUBLE_SKIN",
    });
    assert.match(textContent(missingTree), /Missing:\s*CMH/i);
  });

  test("QuotationFormModal supports independent per-line group tabs, hides product groups in Service Quotation, and confirms before clearing lines on type switch", async () => {
    const hooks = createHooks();
    const { React } = hooks;

    const modalMod = await loadJsxModule("src/pages/quotations/QuotationFormModal.jsx", (id) => {
      if (id === "react") return React;
      if (id === "lucide-react") return new Proxy({}, { get: () => () => null });
      if (id === "../../components/ui/Modal") return ({ isOpen, children }) => (isOpen ? React.createElement("div", { "data-modal": true }, children) : null);
      if (id === "../../components/ui/ConfirmDialog") return (props) => React.createElement("div", { "data-confirm-dialog": true, ...props });
      if (id === "../../components/ui/Button") return ({ children, ...p }) => React.createElement("button", p, children);
      if (id === "../../components/ui/Alert") return ({ message }) => React.createElement("div", { "data-alert": true }, message);
      if (id === "../../components/ui/FormField") {
        return {
          Input: (p) => React.createElement("input", p),
          Select: ({ children, ...p }) => React.createElement("select", p, children),
          AsyncSelect: (p) => React.createElement("div", { "data-async-select": true, ...p }),
        };
      }
      if (id === "./QuotationRateSuggestion") return (p) => React.createElement("div", { "data-rate-suggestion": p.matchType || "ITEM" });
      if (id === "../../components/drawing/DrawingSelector") return () => React.createElement("div", { "data-drawing-selector": true });
      if (id === "../../features/quotations/quotationsApi") {
        return {
          useCreateQuotationMutation: () => [async () => ({ success: true }), { isLoading: false }],
          useUpdateQuotationMutation: () => [async () => ({ success: true }), { isLoading: false }],
          useGetQuotationByIdQuery: () => ({ data: null, isLoading: false }),
          useGetQuotationsQuery: () => ({ data: { quotations: [] }, isLoading: false }),
        };
      }
      if (id === "../../features/masterData/masterDataApi") {
        return {
          useLazyGetClientsQuery: () => [() => ({ unwrap: async () => ({ clients: [] }) })],
          useGetUOMsQuery: () => ({ data: { uoms: [{ _id: "uom-nos", uomCode: "NOS" }] }, isLoading: false }),
          useGetTermsQuery: () => ({ data: { terms: [] }, isLoading: false }),
        };
      }
      if (id === "../../features/requirements/requirementsApi") {
        return { useGetRequirementsQuery: () => ({ data: { requirements: [] }, isLoading: false }) };
      }
      if (id === "../../features/products/productsApi") {
        return {
          useGetProductsQuery: () => ({
            data: {
              items: [
                { _id: "f1", productType: "FILTER", itemName: "Filter H13", itemCode: "NFB-1", hsnCode: "8421", inventoryUom: { _id: "uom-nos", uomCode: "NOS" } },
                { _id: "r1", productType: "RAW_ITEM", itemName: "Raw Sheet", itemCode: "RAW-1", moc: "GI", hsnCode: "7210", inventoryUom: { _id: "uom-nos", uomCode: "NOS" } },
              ],
            },
            isLoading: false,
          }),
          useGetItemFilterOptionsQuery: () => ({ data: { filterOptions: { grades: [], constructionTypes: ["BOX", "FLANGE"], mocOptions: [], temperatureOptions: [] } } }),
          useGetCoilTypesQuery: () => ({ data: { coilTypes: [{ _id: "ct1", code: "CHW", name: "CHILLED WATER COIL" }] } }),
          useLazyGetCoilsByParentQuery: () => [() => ({ unwrap: async () => ({ coils: [] }) })],
        };
      }
      if (id === "../../features/ahu/ahuApi") {
        return {
          useGetAhuMetaQuery: () => ({ data: {} }),
          useGetAhusQuery: () => ({
            data: {
              ahus: [
                {
                  _id: "ahu-1",
                  name: "Process AHU 10K",
                  ahuType: "PROCESS_AHU",
                  constructionType: "DOUBLE_SKIN",
                  insulationType: "ROCKWOOL",
                  cmh: 10000,
                  cfm: 5886,
                  uom: { _id: "uom-nos", uomCode: "NOS" },
                  catalogItem: { _id: "item-ahu-1", itemCode: "AHU-1", itemName: "Process AHU 10K", hsnCode: "8415" },
                },
              ],
            },
            isLoading: false,
          }),
          useLazyGetAhuByIdQuery: () => [() => ({ unwrap: async () => ({}) })],
        };
      }
      if (id === "../../features/employees/employeesApi") {
        return { useGetEmployeesQuery: () => ({ data: { employees: [] }, isLoading: false }) };
      }
      if (id === "../terms/termConstants") return termConstants;
      if (id === "../../utils/filterCfmHelper") return filterCfmHelper;
      if (id === "../../utils/quotationCurrency") return quotationCurrency;
      if (id === "../ahu/ahuConstants") return ahuConstants;
      if (id === "./components/SparePartQuotationSection") {
        return {
          __esModule: true,
          default: ({ sparePartItems = [] }) => React.createElement("div", { "data-spare-section": true }, `Spare Part Quotation Items (${sparePartItems.length})`),
          createEmptySparePartLine: (opts = {}) => ({ itemType: "SPARE_PART", rawMaterial: "", quantity: 1, unitPrice: 0, ...opts }),
        };
      }
      if (id === "./components/ServiceQuotationSection") {
        return {
          __esModule: true,
          default: ({ serviceItems = [] }) => React.createElement("div", { "data-service-section": true }, `Service Quotation Items (${serviceItems.length})`),
          createEmptyServiceLine: () => ({ itemType: "SERVICE", description: "", unitPrice: 0, quantity: 1 }),
        };
      }
      return () => null;
    });

    const QuotationFormModal = modalMod.default;
    const renderForm = () => {
      hooks.reset();
      return QuotationFormModal({
        isOpen: true,
        onClose: () => { },
        onSuccess: () => { },
      });
    };

    let tree = renderForm();

    // Line #1 shows AHU | Filter | Coil | Raw tabs
    const groupButtonsLine1 = collectNodes(
      tree,
      (n) => n.type === "div" && n.props?.role === "group" && /Line 1 Item Group/i.test(n.props["aria-label"] || "")
    );
    assert.equal(groupButtonsLine1.length, 1);
    assert.match(textContent(groupButtonsLine1[0]), /AHU.*Filter.*Coil.*Raw/);

    // Click "AHU" on Line #1 and Add Line #2
    const ahuTabBtn = collectNodes(groupButtonsLine1[0], (n) => n.type === "button" && textContent(n) === "AHU")[0];
    ahuTabBtn.props.onClick();
    const addBtn = collectNodes(tree, (n) => n.type === "button" && /Add Line Item/i.test(textContent(n)))[0];
    addBtn.props.onClick();
    tree = renderForm();

    // Switch Line #2 to Raw and verify Line #1 remains AHU (independent per line)
    const groupButtonsLine2 = collectNodes(
      tree,
      (n) => n.type === "div" && n.props?.role === "group" && /Line 2 Item Group/i.test(n.props["aria-label"] || "")
    );
    assert.equal(groupButtonsLine2.length, 1);
    const rawTabLine2 = collectNodes(groupButtonsLine2[0], (n) => n.type === "button" && textContent(n) === "Raw")[0];
    rawTabLine2.props.onClick();
    tree = renderForm();

    const line1GroupAfter = collectNodes(
      tree,
      (n) => n.type === "div" && n.props?.role === "group" && /Line 1 Item Group/i.test(n.props["aria-label"] || "")
    )[0];
    const line1SelectedAhuBtn = collectNodes(line1GroupAfter, (n) => n.type === "button" && textContent(n) === "AHU")[0];
    assert.equal(line1SelectedAhuBtn.props["aria-pressed"], true);

    // Select an AHU in Line #1 -> auto-populates description/HSN & shows AHU Rate Suggestion
    const ahuSelect = collectNodes(
      tree,
      (n) => n.type === "select" && collectNodes(n, (o) => o.type === "option" && o.props?.value === "ahu-1").length > 0
    )[0];
    ahuSelect.props.onChange({ target: { value: "ahu-1" } });
    tree = renderForm();
    assert.equal(collectNodes(tree, (n) => n.props?.["data-rate-suggestion"] === "AHU").length, 1);

    // Switch to Service category (single-select radio cards) -> hides Product tabs & renders Service section non-destructively
    const catGroup = collectNodes(
      tree,
      (n) => n.type === "div" && n.props?.role === "radiogroup" && /Quotation Category/i.test(n.props["aria-label"] || "")
    )[0];
    const serviceCatBtn = collectNodes(catGroup, (n) => n.type === "button" && /Service/i.test(textContent(n)))[0];

    serviceCatBtn.props.onClick();
    tree = renderForm();
    assert.match(textContent(tree), /Standalone Service Quotation/);
    assert.equal(
      collectNodes(tree, (n) => n.props?.["data-service-section"] === true).length,
      1
    );
    assert.equal(
      collectNodes(tree, (n) => n.type === "div" && n.props?.role === "group" && /Item Group/i.test(n.props["aria-label"] || "")).length,
      0
    );

    // Switching back to Product restores Product lines & tabs without losing entered AHU data
    const catGroup2 = collectNodes(
      tree,
      (n) => n.type === "div" && n.props?.role === "radiogroup" && /Quotation Category/i.test(n.props["aria-label"] || "")
    )[0];
    const productCatBtn2 = collectNodes(catGroup2, (n) => n.type === "button" && /Product/i.test(textContent(n)))[0];
    productCatBtn2.props.onClick();
    tree = renderForm();
    assert.equal(
      collectNodes(tree, (n) => n.type === "div" && n.props?.role === "group" && /Line 1 Item Group/i.test(n.props["aria-label"] || "")).length,
      1
    );
    assert.match(textContent(tree), /Product Quotation/);
  });

  test("Quotation line filters are collapsed by default for AHU, Filter, Coil, Raw with 'Filters' heading, and AHU details show expandable Components and Coils", async () => {
    const hooks = createHooks();
    const { React } = hooks;

    const fullAhuResponse = {
      ahu: {
        _id: "ahu-1",
        name: "Sample AHU",
        ahuType: "PROCESS_AHU",
        constructionType: "DOUBLE_SKIN",
        insulationType: "ROCKWOOL",
        cmh: 52,
        cfm: 26,
        componentAssignments: [
          {
            _id: "ca-1",
            status: "active",
            component: { _id: "comp-motor", componentName: "Motor", componentCode: "MOTOR" },
            technicalDetail: {
              detailKind: "MOTOR_DETAIL",
              make: "ABB",
              type: "TEFC IE3",
              ratedOutput: 5.5,
              rpm: 1450,
              supplySize: "415V",
            },
          },
          {
            _id: "ca-2",
            status: "active",
            component: { _id: "comp-blower", componentName: "Blower", componentCode: "BLOWER" },
            technicalDetail: {
              detailKind: "BLOWER_DETAIL",
              make: "Nicotra",
              model: "RDH 400",
              capacity: 10000,
              staticPressure: 45,
              efficiency: 82,
            },
          },
          {
            _id: "ca-inactive",
            status: "inactive",
            component: { _id: "comp-prefilter", componentName: "Pre Filter", componentCode: "PRE_FILTER" },
            technicalDetail: null,
          },
        ],
        coilAssignments: [
          {
            _id: "coil-a1",
            status: "active",
            coilTypeLabel: "Steam Coil",
            coilType: { _id: "ct-steam", code: "STEAM", name: "STEAM COIL" },
            technicalDetail: {
              type: "STEAM COIL",
              make: "NETFIL",
              coilSizeMm: "600 x 600",
              noOfFin: "12 FPI",
              tubeMaterial: "COPPER",
              finMaterial: "ALUMINIUM",
              tubeDia: "1/2\" OD",
            },
          },
          {
            _id: "coil-a2",
            status: "active",
            coilTypeLabel: "De-Freeze Coil",
            coilType: { _id: "ct-defreeze", code: "DE_FREEZE", name: "DE-FREEZE COIL" },
            technicalDetail: {
              type: "DE-FREEZE COIL",
              make: "NETFIL",
              tubeMaterial: "SS 304",
            },
          },
          {
            _id: "coil-inactive",
            status: "inactive",
            coilTypeLabel: "Brine Coil",
            coilType: { _id: "ct-brine", code: "BRINE", name: "BRINE COIL" },
            technicalDetail: null,
          },
        ],
      },
    };

    const modalMod = await loadJsxModule("src/pages/quotations/QuotationFormModal.jsx", (id) => {
      if (id === "react") return React;
      if (id === "lucide-react") return new Proxy({}, { get: () => () => null });
      if (id === "../../components/ui/Modal") return ({ isOpen, children }) => (isOpen ? React.createElement("div", { "data-modal": true }, children) : null);
      if (id === "../../components/ui/ConfirmDialog") return () => null;
      if (id === "../../components/ui/Button") return ({ children, ...p }) => React.createElement("button", p, children);
      if (id === "../../components/ui/Alert") return ({ message }) => React.createElement("div", {}, message);
      if (id === "../../components/ui/FormField") {
        return {
          Input: (p) => React.createElement("input", p),
          Select: ({ children, ...p }) => React.createElement("select", p, children),
          AsyncSelect: (p) => React.createElement("div", { "data-async-select": true, ...p }),
        };
      }
      if (id === "./QuotationRateSuggestion") return () => null;
      if (id === "../../components/drawing/DrawingSelector") return () => null;
      if (id === "./components/SparePartQuotationSection") {
        return { default: () => null, createEmptySparePartLine: () => ({ itemType: "SPARE_PART", rawMaterial: "", quantity: 1, unitPrice: 0 }) };
      }
      if (id === "./components/ServiceQuotationSection") {
        return { default: () => null, createEmptyServiceLine: () => ({ itemType: "SERVICE", description: "", quantity: 1, unitPrice: 0 }) };
      }
      if (id === "../../features/quotations/quotationsApi") {
        return {
          useCreateQuotationMutation: () => [async () => ({ success: true }), { isLoading: false }],
          useUpdateQuotationMutation: () => [async () => ({ success: true }), { isLoading: false }],
          useGetQuotationByIdQuery: () => ({ data: null, isLoading: false }),
        };
      }
      if (id === "../../features/masterData/masterDataApi") {
        return {
          useLazyGetClientsQuery: () => [() => ({ unwrap: async () => ({ clients: [] }) })],
          useGetUOMsQuery: () => ({ data: { uoms: [{ _id: "uom-nos", uomCode: "NOS" }] }, isLoading: false }),
          useGetTermsQuery: () => ({ data: { terms: [] }, isLoading: false }),
        };
      }
      if (id === "../../features/requirements/requirementsApi") {
        return { useGetRequirementsQuery: () => ({ data: { requirements: [] }, isLoading: false }) };
      }
      if (id === "../../features/products/productsApi") {
        return {
          useGetProductsQuery: () => ({
            data: {
              items: [
                { _id: "f1", productType: "FILTER", itemName: "Filter H13", itemCode: "NFB-1", moc: "GI", inventoryUom: { _id: "uom-nos", uomCode: "NOS" } },
                { _id: "f2", productType: "FILTER", itemName: "Filter G4", itemCode: "NFB-2", moc: "Alu", inventoryUom: { _id: "uom-nos", uomCode: "NOS" } },
                { _id: "c1", productType: "COIL", itemName: "DX Coil", itemCode: "COIL-1", coilDetails: [{ _id: "cd1", coilType: { _id: "ct1", code: "CHW", name: "CHW COIL" } }] },
                { _id: "r1", productType: "RAW_ITEM", itemName: "GI Sheet", itemCode: "RAW-1", moc: "GI", inventoryUom: { _id: "uom-nos", uomCode: "NOS" } },
              ],
            },
            isLoading: false,
          }),
          useGetItemFilterOptionsQuery: () => ({ data: { filterOptions: { grades: [], constructionTypes: ["BOX", "FLANGE"], mocOptions: ["GI"], temperatureOptions: [] } } }),
          useGetCoilTypesQuery: () => ({ data: { coilTypes: [{ _id: "ct1", code: "CHW", name: "CHW COIL" }] } }),
          useLazyGetCoilsByParentQuery: () => [() => ({ unwrap: async () => ({ coils: [] }) })],
        };
      }
      if (id === "../../features/ahu/ahuApi") {
        return {
          useGetAhuMetaQuery: () => ({ data: {} }),
          useGetAhusQuery: () => ({
            data: {
              ahus: [
                {
                  _id: "ahu-1",
                  name: "Sample AHU",
                  ahuType: "PROCESS_AHU",
                  constructionType: "DOUBLE_SKIN",
                  insulationType: "ROCKWOOL",
                  cmh: 52,
                  cfm: 26,
                  uom: { _id: "uom-nos", uomCode: "NOS" },
                },
              ],
            },
            isLoading: false,
          }),
          useLazyGetAhuByIdQuery: () => [() => ({ unwrap: async () => fullAhuResponse })],
        };
      }
      if (id === "../../features/employees/employeesApi") {
        return { useGetEmployeesQuery: () => ({ data: { employees: [] }, isLoading: false }) };
      }
      if (id === "../terms/termConstants") return termConstants;
      if (id === "../../utils/filterCfmHelper") return filterCfmHelper;
      if (id === "../../utils/quotationCurrency") return quotationCurrency;
      if (id === "../ahu/ahuConstants") return ahuConstants;
      return () => null;
    });

    const QuotationFormModal = modalMod.default;
    const renderForm = () => {
      hooks.reset();
      return QuotationFormModal({ isOpen: true, onClose: () => { }, onSuccess: () => { } });
    };

    let tree = renderForm();
    const getFilterToggleBtn = (t) =>
      collectNodes(t, (n) => n.type === "button" && /^Filters\b/i.test(textContent(n)))[0];

    // Check default Filter tab: "Filter Catalog Filters" removed, "Filters" present, filter inputs hidden by default
    assert.equal(textContent(tree).includes("Filter Catalog Filters"), false);
    assert.equal(textContent(tree).includes("Catalog Filters"), false);
    let filterToggle = getFilterToggleBtn(tree);
    assert.ok(filterToggle, "Compact Filters toggle button must render");
    assert.equal(filterToggle.props["aria-expanded"], false);
    assert.equal(collectNodes(tree, (n) => n.type === "input" && /Search filter/i.test(n.props?.placeholder || "")).length, 0);

    // Expand Filters on Filter tab -> inputs appear & filtering still works
    filterToggle.props.onClick();
    tree = renderForm();
    assert.equal(getFilterToggleBtn(tree).props["aria-expanded"], true);
    const searchInput = collectNodes(tree, (n) => n.type === "input" && /Search filter/i.test(n.props?.placeholder || ""))[0];
    assert.ok(searchInput, "Filter search input must render when expanded");
    searchInput.props.onChange({ target: { value: "H13" } });
    tree = renderForm();
    assert.match(textContent(tree), /1 matching Filter record\b/);

    // Verify Coil, Raw, and AHU tabs hide filters by default too
    for (const grpLabel of ["Coil", "Raw", "AHU"]) {
      const grpBtn = collectNodes(tree, (n) => n.type === "button" && textContent(n) === grpLabel)[0];
      grpBtn.props.onClick();
      tree = renderForm();
      assert.equal(getFilterToggleBtn(tree).props["aria-expanded"], false, `${grpLabel} filters must be collapsed by default`);
      assert.equal(textContent(tree).includes("Catalog Filters"), false);
    }

    // Select Sample AHU -> Components and Coils expandable sections appear collapsed by default
    const ahuSelect = collectNodes(
      tree,
      (n) => n.type === "select" && collectNodes(n, (o) => o.type === "option" && o.props?.value === "ahu-1").length > 0
    )[0];
    ahuSelect.props.onChange({ target: { value: "ahu-1" } });
    await new Promise((r) => setTimeout(r, 0));
    tree = renderForm();

    const compToggle = collectNodes(tree, (n) => n.type === "button" && /^Components \(2\)/i.test(textContent(n)))[0];
    const coilToggle = collectNodes(tree, (n) => n.type === "button" && /^Coils \(2\)/i.test(textContent(n)))[0];
    assert.ok(compToggle, "Components (2) expandable section must render for assigned components");
    assert.ok(coilToggle, "Coils (2) expandable section must render for assigned coils");
    assert.equal(compToggle.props["aria-expanded"], false);
    assert.equal(coilToggle.props["aria-expanded"], false);
    assert.equal(textContent(tree).includes("Pre Filter"), false, "Inactive/unassigned components must not be shown");
    assert.equal(textContent(tree).includes("Brine Coil"), false, "Inactive/unassigned coils must not be shown");
    assert.equal(textContent(tree).includes("RDH 400"), false, "Component details must be hidden until expanded");
    assert.equal(textContent(tree).includes("COPPER"), false, "Coil details must be hidden until expanded");

    // Expand Components and Coils -> basic details appear
    compToggle.props.onClick();
    coilToggle.props.onClick();
    tree = renderForm();
    const expandedText = textContent(tree);
    assert.ok(expandedText.includes("Motor"));
    assert.ok(expandedText.includes("ABB"));
    assert.ok(expandedText.includes("TEFC IE3"));
    assert.ok(expandedText.includes("Blower"));
    assert.ok(expandedText.includes("Nicotra"));
    assert.ok(expandedText.includes("RDH 400"));
    assert.ok(expandedText.includes("Steam Coil"));
    assert.ok(expandedText.includes("De-Freeze Coil"));
    assert.ok(expandedText.includes("COPPER"));
    assert.ok(expandedText.includes("ALUMINIUM"));
  });
});
