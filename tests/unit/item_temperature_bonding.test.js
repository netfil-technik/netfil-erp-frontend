import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { getProductTypeLabel } from "../../src/utils/itemListingFilters.js";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { transform } from "esbuild";
import {
  STANDARD_GASKET_MOC_OPTIONS,
  TEMPERATURE_RANGE_OPTIONS,
  findMatchingTemperatureOption,
  getBondingOptionsForTemperature,
  getGasketMocOptionsForTemperature,
  isTemperatureCompatible,
} from "../../src/pages/items/components/itemFormConstants.js";
import * as listingHelpers from "../../src/utils/itemListingFilters.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_ROOT = path.resolve(__dirname, "../..");

async function loadItemDetailModal() {
  const source = fs.readFileSync(
    path.join(FRONTEND_ROOT, "src/pages/items/ItemDetailModal.jsx"),
    "utf8"
  );
  const { code } = await transform(source, {
    loader: "jsx",
    jsx: "transform",
    format: "cjs",
  });

  const React = {
    createElement(type, props, ...children) {
      const flatChildren = children.length <= 1 ? children[0] : children;
      const mergedProps = { ...(props || {}), children: flatChildren };
      if (typeof type === "function") return type(mergedProps);
      return { type, props: mergedProps };
    },
  };

  const stateValues = ["specifications", null, "", ""];
  let idx = 0;
  const useState = (init) => {
    const i = idx++;
    if (!(i in stateValues)) stateValues[i] = typeof init === "function" ? init() : init;
    return [stateValues[i], (v) => { stateValues[i] = v; }];
  };
  const useEffect = () => {};

  const Modal = ({ children, ...props }) => React.createElement("Modal", props, children);
  const Button = ({ children, ...props }) => React.createElement("Button", props, children);
  const StatusBadge = (props) => React.createElement("StatusBadge", props);
  const Alert = (props) => React.createElement("Alert", props);
  const icons = new Proxy({}, { get: (_, k) => (p) => React.createElement(String(k), p) });

  const customRequire = (id) => {
    if (id === "react") return { __esModule: true, default: React, useState, useEffect };
    if (id.endsWith("/Modal")) return { __esModule: true, default: Modal };
    if (id.endsWith("/Button")) return { __esModule: true, default: Button };
    if (id.endsWith("/StatusBadge")) return { __esModule: true, default: StatusBadge };
    if (id.endsWith("/Alert")) return { __esModule: true, default: Alert };
    if (id.endsWith("/specificationService")) return { getItemSpecifications: async () => ({ specifications: [] }), deleteItemSpecification: async () => ({}) };
    if (id.endsWith("/productsApi")) {
      return {
        useGetItemByIdQuery: () => ({ data: null, isLoading: false, isFetching: false }),
        useGetItemSpecificationsQuery: () => ({ data: { specifications: [] }, isLoading: false }),
        useRemoveItemSpecificationMutation: () => [async () => ({})],
        useGetRawMaterialPriceHistoryQuery: () => ({ data: { history: [] }, isLoading: false }),
      };
    }
    if (id.endsWith("/rawMaterialPriceHelper")) {
      return {
        formatRawMaterialAmount: (v) => String(v ?? "—"),
        resolveCatalogPriceDisplay: () => ({ hasApprovedPrice: false, statusLabel: "Not Approved" }),
      };
    }
    if (id.endsWith("/itemListingFilters")) return { __esModule: true, ...listingHelpers, getProductTypeLabel };
    if (id.endsWith("/masterDataApi")) return { useGetItemSpecificationsQuery: () => ({ data: { specifications: [] }, isLoading: false, refetch: () => {} }) };
    if (id.endsWith("/AuthContext")) return { useAuth: () => ({ hasPermission: () => true }) };
    if (id === "lucide-react") return icons;
    throw new Error(`Unexpected import: ${id}`);
  };

  const module = { exports: {} };
  const fn = new Function("require", "module", "exports", code);
  fn(customRequire, module, module.exports);
  return {
    Component: module.exports.default,
    resetIdx: () => { idx = 0; },
  };
}

function textContent(node) {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textContent).join("");
  if (typeof node === "object" && node.props) return textContent(node.props.children);
  return "";
}

describe("Item Catalog Section 3.2 Operating Temperature & Bonding Adhesive (Frontend)", () => {
  test("20–70 °C restricts Bonding Adhesive to PU and shows Neoprene Gasket in Gasket MOC ONLY when 20–70 °C is selected", () => {
    const opt2070 = findMatchingTemperatureOption("20–70 °C");
    assert.ok(opt2070);
    assert.equal(opt2070.id, "20-70");
    assert.equal(opt2070.adhesiveName, "PU");
    assert.deepEqual(getBondingOptionsForTemperature("20–70 °C"), ["PU"]);
    assert.deepEqual(STANDARD_GASKET_MOC_OPTIONS, ["EPDM", "Glass Fiber Pad"]);
    assert.deepEqual(getGasketMocOptionsForTemperature("20–70 °C"), [
      "EPDM",
      "Glass Fiber Pad",
      "Neoprene Gasket",
    ]);
    assert.deepEqual(getGasketMocOptionsForTemperature("70–150 °C"), ["EPDM", "Glass Fiber Pad"]);
    assert.deepEqual(getGasketMocOptionsForTemperature("350–450 °C"), ["EPDM", "Glass Fiber Pad"]);
    assert.deepEqual(getGasketMocOptionsForTemperature(""), ["EPDM", "Glass Fiber Pad"]);
  });

  test("350–450 °C exists with Silicon-Based Ceramic Bonding Adhesive and correct compatibility", () => {
    const opt350450 = findMatchingTemperatureOption("350–450 °C");
    assert.ok(opt350450);
    assert.equal(opt350450.id, "350-450");
    assert.equal(opt350450.rangeLabel, "350–450 °C");
    assert.equal(opt350450.adhesiveName, "Silicon-Based Ceramic Bonding Adhesive");
    assert.equal(opt350450.gasketMoc, "Glass Fiber Pad");
    assert.equal(opt350450.defaultMoc, "SS304");
    assert.deepEqual(getBondingOptionsForTemperature("350–450 °C"), [
      "Silicon-Based Ceramic Bonding Adhesive",
    ]);

    // Ensure 250–350 °C remains distinct and unaffected
    const opt250350 = findMatchingTemperatureOption("250–350 °C");
    assert.equal(opt250350.id, "250-350");
    assert.equal(opt250350.adhesiveName, "Silicon based Ceramic");

    assert.equal(isTemperatureCompatible("50-500", "350–450 °C"), true);
    assert.equal(isTemperatureCompatible("50-70", "350–450 °C"), false);
    assert.equal(TEMPERATURE_RANGE_OPTIONS.length, 6);
  });

  test("ItemDetailModal displays Neoprene Gasket in Gasket MOC, PU in Bonding, 350–450 °C, and Silicon-Based Ceramic Bonding Adhesive cleanly", async () => {
    const { Component, resetIdx } = await loadItemDetailModal();

    resetIdx();
    const tree1 = Component({
      isOpen: true,
      item: {
        _id: "i-1",
        itemCode: "NFB-0001",
        itemName: "Filter 20-70 Neoprene Gasket",
        productType: "FILTER",
        constructionType: "BOX",
        temperatureRange: "20–70 °C",
        temperatureRating: "20–70 °C",
        bonding: "PU",
        gasketMoc: "Neoprene Gasket",
        moc: "Aluminium",
        status: "active",
      },
      onClose: () => {},
      onEdit: () => {},
    });
    const text1 = textContent(tree1);
    assert.ok(text1.includes("Neoprene Gasket"));
    assert.ok(text1.includes("20–70 °C"));
    assert.ok(!text1.includes("20–70 °C °C"), "Must not duplicate °C symbol");

    resetIdx();
    const tree2 = Component({
      isOpen: true,
      item: {
        _id: "i-2",
        itemCode: "NFB-0002",
        itemName: "Filter High Temp 450",
        productType: "FILTER",
        constructionType: "BOX",
        temperatureRange: "350–450 °C",
        temperatureRating: "350–450 °C",
        bonding: "Silicon-Based Ceramic Bonding Adhesive",
        gasketMoc: "Glass Fiber Pad",
        moc: "SS304",
        status: "active",
      },
      onClose: () => {},
      onEdit: () => {},
    });
    const text2 = textContent(tree2);
    assert.ok(text2.includes("350–450 °C"));
    assert.ok(text2.includes("Silicon-Based Ceramic Bonding Adhesive"));
    assert.ok(!text2.includes("350–450 °C °C"));
  });

  test("ItemFormModal Create & Edit Filter workflows isolate PU Bonding from Neoprene Gasket MOC and preserve temperature mappings", async () => {
    const collectNodes = (node, pred, out = []) => {
      if (!node) return out;
      if (Array.isArray(node)) { node.forEach((c) => collectNodes(c, pred, out)); return out; }
      if (typeof node === "object") {
        if (pred(node)) out.push(node);
        if (node.props?.children !== undefined) collectNodes(node.props.children, pred, out);
        if (node.props?.footer !== undefined) collectNodes(node.props.footer, pred, out);
      }
      return out;
    };

    const runFilterForm = async (editItem = null) => {
      const states = [];
      const effectDeps = [];
      const refs = [];
      let hookIdx = 0;
      const React = {
        Fragment: Symbol.for("react.fragment"),
        createElement(type, props, ...children) {
          const flat = children.length <= 1 ? children[0] : children;
          const merged = { ...(props || {}), children: flat };
          return typeof type === "function" ? type(merged) : { type, props: merged };
        },
        useState: (init) => {
          const i = hookIdx++;
          if (!(i in states)) states[i] = typeof init === "function" ? init() : init;
          return [states[i], (n) => { states[i] = typeof n === "function" ? n(states[i]) : n; }];
        },
        useEffect: (fn, deps = []) => {
          const i = hookIdx++;
          const key = JSON.stringify(deps.map((d) => (d && typeof d === "object" ? JSON.stringify(d) : d)));
          if (effectDeps[i] !== key) {
            effectDeps[i] = key;
            const cleanup = fn();
            if (typeof cleanup === "function") cleanup();
          }
        },
        useMemo: (fn) => fn(),
        useCallback: (fn) => fn,
        useRef: (init) => {
          const i = hookIdx++;
          if (!(i in refs)) refs[i] = { current: init };
          return refs[i];
        },
      };

      const [modalSrc, dupSrc, cfmSrc, constSrc] = [
        fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/items/ItemFormModal.jsx"), "utf8"),
        fs.readFileSync(path.join(FRONTEND_ROOT, "src/components/items/DuplicateItemConfirmModal.jsx"), "utf8"),
        fs.readFileSync(path.join(FRONTEND_ROOT, "src/utils/filterCfmHelper.js"), "utf8"),
        fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/items/components/itemFormConstants.js"), "utf8"),
      ];
      const [cModal, cDup, cCfm, cConst] = await Promise.all([
        transform(modalSrc, { loader: "jsx", format: "cjs", jsx: "transform", jsxFactory: "React.createElement", jsxFragment: "React.Fragment" }),
        transform(dupSrc, { loader: "jsx", format: "cjs", jsx: "transform", jsxFactory: "React.createElement", jsxFragment: "React.Fragment" }),
        transform(cfmSrc, { loader: "js", format: "cjs" }),
        transform(constSrc, { loader: "js", format: "cjs" }),
      ]);
      const iconProxy = new Proxy({}, { get: (_t, p) => (props) => React.createElement("svg", { "data-icon": p, ...props }) });
      const ui = {
        Modal: ({ isOpen, children, footer, title }) => (isOpen ? React.createElement("div", { "data-modal": title }, children, footer) : null),
        Button: ({ children, onClick, disabled, loading, ...rest }) => React.createElement("button", { onClick, disabled: Boolean(disabled || loading), ...rest }, children),
        Alert: ({ children, message }) => React.createElement("div", { "data-alert": "true" }, message || children),
        FormField: ({ label, children }) => React.createElement("div", { "data-field": label }, children),
        Input: (props) => React.createElement("input", props),
        Select: ({ children, ...props }) => React.createElement("select", props, children),
      };

      const mDup = { exports: {} };
      vm.runInNewContext(cDup.code, {
        module: mDup,
        exports: mDup.exports,
        require: (id) => (id === "react" ? { ...React, default: React } : id === "../ui/Modal" ? ui.Modal : id === "../ui/Button" ? ui.Button : id === "../../utils/itemListingFilters" ? listingHelpers : iconProxy),
      });
      const mCfm = { exports: {} };
      vm.runInNewContext(cCfm.code, { module: mCfm, exports: mCfm.exports });
      const mConst = { exports: {} };
      vm.runInNewContext(cConst.code, { module: mConst, exports: mConst.exports, require: () => iconProxy });

      const createPayloads = [];
      const updatePayloads = [];
      const mForm = { exports: {} };
      vm.runInNewContext(cModal.code, {
        module: mForm,
        exports: mForm.exports,
        setTimeout: (fn) => { fn(); return 1; },
        clearTimeout,
        console,
        require: (id) => {
          if (id === "react") return { ...React, default: React };
          if (id === "../../features/products/productsApi") {
            return {
              useCreateItemMutation: () => [(p) => ({ unwrap: async () => { createPayloads.push(p); return { success: true, specsSynced: true, item: { _id: "n-1", itemCode: "NFB-0050", ...p } }; } })],
              useCheckDuplicateItemMutation: () => [() => ({ unwrap: async () => ({ success: true, hasDuplicates: false, duplicates: [] }) })],
              useUpdateItemMutation: () => [(p) => ({ unwrap: async () => { updatePayloads.push(p); return { success: true, item: { _id: p.id, ...p } }; } })],
              useGetNextItemCodeQuery: () => ({ data: { filterType: "BOX", nextItemCode: "NFB-0050" }, isFetching: false }),
              useGetItemSpecificationsQuery: () => ({ data: { specifications: [] } }),
              useAssignItemSpecificationMutation: () => [() => ({ unwrap: async () => ({ success: true }) })],
              useUpdateItemSpecificationMutation: () => [() => ({ unwrap: async () => ({ success: true }) })],
              useUploadItemImageMutation: () => [async () => ({})],
              useRemoveItemImageMutation: () => [async () => ({})],
            };
          }
          if (id === "../../features/masterData/masterDataApi") {
            return {
              useGetItemGroupsQuery: () => ({ data: { itemGroups: [{ _id: "grp-flt", groupName: "Filter", applicableProductTypes: ["FILTER"] }] } }),
              useGetItemCategoriesQuery: () => ({ data: { itemCategories: [{ _id: "cat-flt", categoryName: "HEPA", itemGroup: { _id: "grp-flt" }, status: "active" }] } }),
              useGetCategorySpecificationsQuery: () => ({ data: { specifications: [] } }),
              useGetUOMsQuery: () => ({ data: { uoms: [{ _id: "uom-nos", uomCode: "NOS", status: "active" }] } }),
              useGetFilterGradesQuery: () => ({
                data: {
                  filterGrades: [
                    { _id: "fg-h13", filterGrade: "H13", status: "active", variants: [{ _id: "var-box", filterClass: "Super", filterType: "BOX", temperature: "20-500", noOfFolds: "72" }] },
                  ],
                },
              }),
              useGetSpecificationsQuery: () => ({ data: { specifications: [] } }),
              useLazyLookupFaceVelocityQuery: () => [
                () => ({ unwrap: async () => ({ matched: true, configuration: { _id: "fv-1", faceVelocity: 500 } }) }),
                { isFetching: false },
              ],
            };
          }
          if (id === "../../features/stores/storesApi") return { useGetBinsQuery: () => ({ data: { bins: [] } }) };
          if (id === "../../components/ui/Modal") return ui.Modal;
          if (id === "../../components/ui/Button") return ui.Button;
          if (id === "../../components/ui/Alert") return ui.Alert;
          if (id === "../../components/ui/FormField") return { FormField: ui.FormField, Input: ui.Input, Select: ui.Select };
          if (id === "../../utils/filterCfmHelper") return mCfm.exports;
          if (id === "../../utils/itemListingFilters") return listingHelpers;
          if (id === "../../utils/rawMaterialPriceHelper") {
            return {
              RAW_MATERIAL_CURRENCY_OPTIONS: [{ code: "INR", symbol: "₹", label: "INR (₹)" }, { code: "USD", symbol: "$", label: "USD ($)" }],
              formatPriceApprovalStatus: () => ({ key: "NOT_SUBMITTED", label: "Not Approved" }),
              formatRawMaterialAmount: (v) => String(v ?? "—"),
              resolveCatalogPriceDisplay: () => ({ hasApprovedPrice: false, statusLabel: "Not Approved" }),
            };
          }
          if (id === "./components/itemFormConstants") return mConst.exports;
          if (id === "../../components/drawing/DrawingSelector") {
            return (props) => React.createElement("button", {
              "data-drawing-selector": "true",
              onClick: () => props.onChange?.("drw-1", { _id: "drw-1", drawingCode: "DRW-BOX-01", drawingName: "Box" }),
            });
          }
          if (id === "../../components/items/DuplicateItemConfirmModal") return mDup.exports.default;
          return iconProxy;
        },
      });

      const Comp = mForm.exports.default;
      const render = () => {
        hookIdx = 0;
        return Comp({ isOpen: true, onClose: () => {}, onSuccess: () => {}, item: editItem, initialProductType: "FILTER", initialItemName: "Filter Neoprene Test" });
      };
      return { render, createPayloads, updatePayloads };
    };

    // 1. Create workflow: 20-70°C shows PU-only Bonding and EPDM + Glass Fiber Pad + Neoprene Gasket in Gasket MOC
    const createHarness = await runFilterForm(null);
    let tree = createHarness.render();
    collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Next"))[0].props.onClick();
    tree = createHarness.render();
    collectNodes(tree, (n) => n.type === "select" && n.props.name === "itemCategory")[0].props.onChange({ target: { name: "itemCategory", value: "cat-flt" } });
    collectNodes(tree, (n) => n.type === "select" && n.props.name === "inventoryUom")[0].props.onChange({ target: { name: "inventoryUom", value: "uom-nos" } });
    tree = createHarness.render();
    collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Next"))[0].props.onClick();
    tree = createHarness.render();

    collectNodes(tree, (n) => n.type === "select" && n.props.name === "filterGrade")[0].props.onChange({ target: { name: "filterGrade", value: "fg-h13" } });
    tree = createHarness.render();

    // Select 20-70 °C button
    collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("20–70 °C"))[0].props.onClick();
    tree = createHarness.render();

    const bondingSel = collectNodes(tree, (n) => n.type === "select" && n.props.name === "bonding")[0];
    const bondingOpts = collectNodes(bondingSel, (n) => n.type === "option" && n.props.value).map((o) => o.props.value);
    assert.deepEqual(bondingOpts, ["PU"]);
    assert.equal(bondingSel.props.value, "PU");

    const gasketSel = collectNodes(tree, (n) => n.type === "select" && n.props.name === "gasketMoc")[0];
    const gasketOpts = collectNodes(gasketSel, (n) => n.type === "option" && n.props.value).map((o) => o.props.value);
    assert.deepEqual(gasketOpts, ["EPDM", "Glass Fiber Pad", "Neoprene Gasket"]);
    assert.equal(gasketSel.props.value, "EPDM");

    // Select Neoprene Gasket in Gasket MOC while keeping PU Bonding
    gasketSel.props.onChange({ target: { name: "gasketMoc", value: "Neoprene Gasket" } });
    collectNodes(tree, (n) => n.type === "button" && /^BOX/i.test(textContent(n).trim()))[0].props.onClick();
    tree = createHarness.render();
    collectNodes(tree, (n) => n.type === "input" && n.props.name === "filterLength")[0].props.onChange({ target: { name: "filterLength", value: "610" } });
    collectNodes(tree, (n) => n.type === "input" && n.props.name === "filterWidth")[0].props.onChange({ target: { name: "filterWidth", value: "610" } });
    collectNodes(tree, (n) => n.type === "input" && n.props.name === "filterDepth")[0].props.onChange({ target: { name: "filterDepth", value: "150" } });
    tree = createHarness.render();

    // Switching temperature to 350–450 °C preserves existing mapping (Glass Fiber Pad + Ceramic) and removes Neoprene Gasket option
    collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("350–450 °C"))[0].props.onClick();
    tree = createHarness.render();
    assert.equal(collectNodes(tree, (n) => n.type === "select" && n.props.name === "bonding")[0].props.value, "Silicon-Based Ceramic Bonding Adhesive");
    const highTempGasketSel = collectNodes(tree, (n) => n.type === "select" && n.props.name === "gasketMoc")[0];
    assert.equal(highTempGasketSel.props.value, "Glass Fiber Pad");
    const highTempGasketOpts = collectNodes(highTempGasketSel, (n) => n.type === "option" && n.props.value).map((o) => o.props.value);
    assert.deepEqual(highTempGasketOpts, ["EPDM", "Glass Fiber Pad"]);

    // Switch back to 20–70 °C and pick Neoprene Gasket + Grade Variant + advance to Save
    collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("20–70 °C"))[0].props.onClick();
    tree = createHarness.render();
    await Promise.resolve();
    await Promise.resolve();
    tree = createHarness.render();
    const variantSel = collectNodes(tree, (n) => n.type === "select" && n.props.name === "filterGradeVariant")[0];
    const firstVarVal = collectNodes(variantSel, (n) => n.type === "option" && n.props.value).map((o) => o.props.value)[0];
    if (firstVarVal) {
      variantSel.props.onChange({ target: { name: "filterGradeVariant", value: firstVarVal } });
    }
    collectNodes(tree, (n) => n.type === "select" && n.props.name === "gasketMoc")[0].props.onChange({ target: { name: "gasketMoc", value: "Neoprene Gasket" } });
    const drawingBtn = collectNodes(tree, (n) => n.props?.["data-drawing-selector"] === "true")[0];
    if (drawingBtn) drawingBtn.props.onClick();
    tree = createHarness.render();
    collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Next"))[0].props.onClick();
    tree = createHarness.render();
    await collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Save Item"))[0].props.onClick();

    assert.equal(createHarness.createPayloads.length, 1);
    assert.equal(createHarness.createPayloads[0].bonding, "PU");
    assert.equal(createHarness.createPayloads[0].gasketMoc, "Neoprene Gasket");

    // 2. Edit workflow: Filter with gasketMoc = "Neoprene Gasket" & bonding = "PU" loads cleanly without clobbering
    const editHarness = await runFilterForm({
      _id: "edit-neo-1",
      itemCode: "NFB-0050",
      itemName: "Existing Neoprene Filter",
      productType: "FILTER",
      itemCategory: { _id: "cat-flt" },
      inventoryUom: { _id: "uom-nos" },
      filterGrade: { _id: "fg-h13", filterGrade: "H13" },
      filterGradeVariant: "var-box",
      constructionType: "BOX",
      drawing: { _id: "drw-1", drawingCode: "DRW-BOX-01", drawingName: "Box" },
      outerLength: 610,
      outerWidth: 610,
      outerDepth: 150,
      moc: "Aluminium",
      temperatureRange: "20–70 °C",
      bonding: "PU",
      gasketMoc: "Neoprene Gasket",
      status: "active",
    });
    let editTree = editHarness.render();
    await Promise.resolve();
    await Promise.resolve();
    editTree = editHarness.render();
    collectNodes(editTree, (n) => n.type === "button" && textContent(n).includes("Next"))[0].props.onClick();
    editTree = editHarness.render();
    collectNodes(editTree, (n) => n.type === "button" && textContent(n).includes("Next"))[0].props.onClick();
    editTree = editHarness.render();

    assert.equal(collectNodes(editTree, (n) => n.type === "select" && n.props.name === "bonding")[0].props.value, "PU");
    assert.equal(collectNodes(editTree, (n) => n.type === "select" && n.props.name === "gasketMoc")[0].props.value, "Neoprene Gasket");

    await Promise.resolve();
    editTree = editHarness.render();
    collectNodes(editTree, (n) => n.type === "button" && textContent(n).includes("Next"))[0].props.onClick();
    editTree = editHarness.render();
    await collectNodes(editTree, (n) => n.type === "button" && textContent(n).includes("Update Item"))[0].props.onClick();
    assert.equal(editHarness.updatePayloads.length, 1);
    assert.equal(editHarness.updatePayloads[0].bonding, "PU");
    assert.equal(editHarness.updatePayloads[0].gasketMoc, "Neoprene Gasket");
  });
});
