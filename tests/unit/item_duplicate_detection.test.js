import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";
import * as listingHelpers from "../../src/utils/itemListingFilters.js";
import { tryResolveItemFormSubcomponent } from "./helpers/loadItemSubcomponents.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_ROOT = path.resolve(__dirname, "../..");

function createHooksRuntime() {
  const states = [];
  const effectDeps = [];
  const refs = [];
  let hookIdx = 0;

  const useState = (init) => {
    const idx = hookIdx++;
    if (!(idx in states)) {
      states[idx] = typeof init === "function" ? init() : init;
    }
    const setter = (next) => {
      states[idx] = typeof next === "function" ? next(states[idx]) : next;
    };
    return [states[idx], setter];
  };

  const useEffect = (fn, deps = []) => {
    const idx = hookIdx++;
    const key = JSON.stringify(
      deps.map((d) => (d && typeof d === "object" ? JSON.stringify(d) : d))
    );
    if (effectDeps[idx] !== key) {
      effectDeps[idx] = key;
      const cleanup = fn();
      if (typeof cleanup === "function") cleanup();
    }
  };

  const useMemo = (fn) => fn();
  const useCallback = (fn) => fn;
  const useRef = (init) => {
    const idx = hookIdx++;
    if (!(idx in refs)) refs[idx] = { current: init };
    return refs[idx];
  };

  const React = {
    Fragment: Symbol.for("react.fragment"),
    createElement(type, props, ...children) {
      const flatChildren = children.length <= 1 ? children[0] : children;
      const mergedProps = { ...(props || {}), children: flatChildren };
      if (typeof type === "function") return type(mergedProps);
      return { type, props: mergedProps };
    },
    useState,
    useEffect,
    useMemo,
    useCallback,
    useRef,
  };

  return {
    React,
    resetHookIndex() {
      hookIdx = 0;
    },
  };
}

function collectNodes(node, predicate, results = []) {
  if (!node) return results;
  if (Array.isArray(node)) {
    for (const child of node) collectNodes(child, predicate, results);
    return results;
  }
  if (typeof node === "object") {
    if (predicate(node)) results.push(node);
    if (node.props && node.props.children !== undefined) {
      collectNodes(node.props.children, predicate, results);
    }
    if (node.props && node.props.footer !== undefined) {
      collectNodes(node.props.footer, predicate, results);
    }
  }
  return results;
}

function collectText(node, parts = []) {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") {
    parts.push(String(node));
    return parts.join(" ");
  }
  if (Array.isArray(node)) {
    for (const c of node) collectText(c, parts);
    return parts.join(" ");
  }
  if (typeof node === "object" && node.props) {
    if (node.props.children !== undefined) collectText(node.props.children, parts);
    if (node.props.footer !== undefined) collectText(node.props.footer, parts);
  }
  return parts.join(" ");
}

async function loadItemFormHarness({
  editItem = null,
  checkDuplicateImpl,
  createItemImpl,
  updateItemImpl,
} = {}) {
  const modalSrc = fs.readFileSync(
    path.join(FRONTEND_ROOT, "src/pages/items/ItemFormModal.jsx"),
    "utf8"
  );
  const dupModalSrc = fs.readFileSync(
    path.join(FRONTEND_ROOT, "src/components/items/DuplicateItemConfirmModal.jsx"),
    "utf8"
  );

  const [compiledModal, compiledDupModal] = await Promise.all([
    transform(modalSrc, { loader: "jsx", format: "cjs", jsx: "transform", jsxFactory: "React.createElement", jsxFragment: "React.Fragment" }),
    transform(dupModalSrc, { loader: "jsx", format: "cjs", jsx: "transform", jsxFactory: "React.createElement", jsxFragment: "React.Fragment" }),
  ]);

  const hooks = createHooksRuntime();
  const IconStub = (name) => (props) => hooks.React.createElement("svg", { "data-icon": name, ...props });
  const lucideProxy = new Proxy({}, { get: (_t, p) => IconStub(String(p)) });

  const uiStubs = {
    Modal: ({ isOpen, children, footer, title }) =>
      isOpen ? hooks.React.createElement("div", { "data-modal": title }, children, footer) : null,
    Button: ({ children, onClick, disabled, loading, ...rest }) =>
      hooks.React.createElement("button", { onClick, disabled: Boolean(disabled || loading), "data-loading": String(Boolean(loading)), ...rest }, children),
    Alert: ({ children, message }) => hooks.React.createElement("div", { "data-alert": "true" }, message || children),
    FormField: ({ label, children }) => hooks.React.createElement("div", { "data-field": typeof label === "string" ? label : "field" }, children),
    Input: (props) => hooks.React.createElement("input", props),
    Select: ({ children, ...props }) => hooks.React.createElement("select", props, children),
  };

  const dupModule = { exports: {} };
  vm.runInNewContext(compiledDupModal.code, {
    module: dupModule,
    exports: dupModule.exports,
    require: (id) => {
      if (id === "react") return { ...hooks.React, default: hooks.React };
      if (id === "../ui/Modal") return uiStubs.Modal;
      if (id === "../ui/Button") return uiStubs.Button;
      if (id === "../../utils/itemListingFilters") return listingHelpers;
      if (id === "lucide-react") return lucideProxy;
      throw new Error(`Unexpected DuplicateItemConfirmModal import: ${id}`);
    },
    console,
  });

  const cfmSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/utils/filterCfmHelper.js"), "utf8");
  const itemConstsSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/items/components/itemFormConstants.js"), "utf8");
  const [compiledCfm, compiledItemConsts] = await Promise.all([
    transform(cfmSrc, { loader: "js", format: "cjs" }),
    transform(itemConstsSrc, { loader: "js", format: "cjs" }),
  ]);
  const cfmModule = { exports: {} };
  const itemConstsModule = { exports: {} };
  vm.runInNewContext(compiledCfm.code, { module: cfmModule, exports: cfmModule.exports });
  vm.runInNewContext(compiledItemConsts.code, {
    module: itemConstsModule,
    exports: itemConstsModule.exports,
    require: (id) => {
      if (id === "lucide-react") return lucideProxy;
      throw new Error(`Unexpected itemFormConstants import: ${id}`);
    },
  });

  const checkCalls = [];
  const createCalls = [];
  const updateCalls = [];
  const specCalls = [];

  const formModule = { exports: {} };
  vm.runInNewContext(compiledModal.code, {
    module: formModule,
    exports: formModule.exports,
    setTimeout: (fn) => { fn(); return 1; },
    clearTimeout,
    FormData: globalThis.FormData,
    console,
    require: (id) => {
      if (id === "react") return { ...hooks.React, default: hooks.React };
      if (id === "../../features/products/productsApi") {
        return {
          useCreateItemMutation: () => [
            (payload) => ({
              unwrap: async () => {
                const normalized = (payload && typeof payload.get === "function" && typeof payload.get("payload") === "string")
                  ? JSON.parse(payload.get("payload"))
                  : payload;
                createCalls.push(normalized);
                if (createItemImpl) return createItemImpl(normalized);
                return { success: true, specsSynced: true, item: { _id: "new-item-1", ...normalized } };
              },
            }),
          ],
          useCheckDuplicateItemMutation: () => [
            (payload) => ({
              unwrap: async () => {
                checkCalls.push(payload);
                if (checkDuplicateImpl) return checkDuplicateImpl(payload);
                return { success: true, hasDuplicates: false, count: 0, duplicates: [] };
              },
            }),
          ],
          useUpdateItemMutation: () => [
            (payload) => ({
              unwrap: async () => {
                updateCalls.push(payload);
                if (updateItemImpl) return updateItemImpl(payload);
                return { success: true, item: { _id: payload.id, ...payload } };
              },
            }),
          ],
          useGetNextItemCodeQuery: () => ({ data: { nextItemCode: "ITEM-000105" }, isFetching: false }),
          useGetItemSpecificationsQuery: () => ({ data: { specifications: [] } }),
          useAssignItemSpecificationMutation: () => [
            (arg) => ({ unwrap: async () => { specCalls.push(arg); return { success: true }; } }),
          ],
          useUpdateItemSpecificationMutation: () => [
            (arg) => ({ unwrap: async () => { specCalls.push(arg); return { success: true }; } }),
          ],
          useUploadItemImageMutation: () => [async () => ({})],
          useRemoveItemImageMutation: () => [async () => ({})],
          useUploadItemPCatMutation: () => [
            () => ({
              unwrap: async () => ({
                success: true,
                pCatUrl: "https://res.cloudinary.com/demo/raw/upload/netfil-erp/p-cat/raw-spec.pdf",
                pCatPublicId: "netfil-erp/p-cat/raw-spec",
                pCatFileName: "raw-spec.pdf",
                pCatMimeType: "application/pdf",
                pCatFileSize: 2048,
              }),
            }),
          ],
        };
      }
      if (id === "../../features/masterData/masterDataApi") {
        return {
          useGetItemGroupsQuery: () => ({ data: { itemGroups: [{ _id: "grp-raw", groupName: "Raw Material", applicableProductTypes: ["RAW_ITEM"] }] }, isLoading: false }),
          useGetItemCategoriesQuery: () => ({
            data: { itemCategories: [{ _id: "cat-raw", categoryName: "SS Sheets", categoryCode: "SS-SH", itemGroup: { _id: "grp-raw" }, status: "active" }] },
            isLoading: false,
          }),
          useGetCategorySpecificationsQuery: () => ({
            data: {
              specifications: [
                {
                  required: false,
                  displayOrder: 1,
                  specification: { _id: "spec-thk", specificationCode: "THICKNESS", specificationName: "Thickness", dataType: "number", unit: { uomCode: "MM" } },
                },
              ],
            },
          }),
          useGetUOMsQuery: () => ({ data: { uoms: [{ _id: "uom-kg", uomCode: "KG", uomName: "Kilogram", status: "active" }] }, isLoading: false }),
          useGetFilterGradesQuery: () => ({ data: { filterGrades: [] }, isLoading: false }),
          useGetSpecificationsQuery: () => ({ data: { specifications: [] } }),
          useLazyLookupFaceVelocityQuery: () => [() => {}, { isFetching: false }],
        };
      }
      if (id === "../../features/stores/storesApi") {
        return { useGetBinsQuery: () => ({ data: { bins: [] }, isLoading: false }) };
      }
      if (id === "../../components/ui/Modal") return uiStubs.Modal;
      if (id === "../../components/ui/Button") return uiStubs.Button;
      if (id === "../../components/ui/Alert") return uiStubs.Alert;
      if (id === "../../components/ui/FormField") {
        return { FormField: uiStubs.FormField, Input: uiStubs.Input, Select: uiStubs.Select };
      }
      if (id === "../../utils/filterCfmHelper") return cfmModule.exports;
      if (id === "../../utils/itemListingFilters") return listingHelpers;
      if (id === "../../utils/rawMaterialPriceHelper") {
        return {
          RAW_MATERIAL_CURRENCY_OPTIONS: [{ code: "INR", symbol: "₹", label: "INR (₹)" }, { code: "USD", symbol: "$", label: "USD ($)" }],
          formatPriceApprovalStatus: () => ({ key: "NOT_SUBMITTED", label: "Not Approved" }),
          formatRawMaterialAmount: (v) => String(v ?? "—"),
          resolveCatalogPriceDisplay: () => ({ hasApprovedPrice: false, statusLabel: "Not Approved" }),
        };
      }
      if (id === "./components/itemFormConstants") return itemConstsModule.exports;
      if (id === "../../components/drawing/DrawingSelector") {
        return () => hooks.React.createElement("div", { "data-drawing-selector": "true" });
      }
      if (id === "../../components/items/DuplicateItemConfirmModal") return dupModule.exports.default;
      const subComp = tryResolveItemFormSubcomponent(id, {
        React: hooks.React,
        icons: lucideProxy,
        uiStubs,
      });
      if (subComp) return subComp;
      if (id === "lucide-react") return lucideProxy;
      throw new Error(`Unexpected ItemFormModal import: ${id}`);
    },
  });

  const ItemFormModal = formModule.exports.default;
  let closedCount = 0;
  let successItems = [];

  const render = () => {
    hooks.resetHookIndex();
    return ItemFormModal({
      isOpen: true,
      onClose: () => { closedCount++; },
      onSuccess: (it) => { successItems.push(it); },
      item: editItem,
      initialProductType: "RAW_ITEM",
      initialItemName: "SS304 Sheet 2mm",
    });
  };

  return {
    render,
    checkCalls,
    createCalls,
    updateCalls,
    getClosedCount: () => closedCount,
    getSuccessItems: () => successItems,
  };
}

describe("Item Catalog Duplicate Confirmation Flow - Frontend", () => {
  test("Checks duplicate on Save, shows confirmation modal with Item Code/Name/Dimensions on match, preserves data on Cancel, and confirms duplicate creation", async () => {
    const duplicatePayload = {
      hasDuplicates: true,
      count: 2,
      incomingSummary: {
        itemName: "SS304 Sheet 2mm",
        productType: "RAW_ITEM",
        dimensions: { dimensionSpecs: [{ name: "Thickness", rawValue: "2", unit: "MM", normalizedDisplay: "2 mm" }] },
        configSummary: [{ label: "Category", value: "SS Sheets" }, { label: "UOM", value: "KG" }],
      },
      duplicates: [
        {
          _id: "existing-1",
          itemCode: "ITEM-000101",
          itemName: "SS304 Sheet Standard",
          productType: "RAW_ITEM",
          dimensions: { dimensionSpecs: [{ name: "Thickness", rawValue: "2", unit: "MM", normalizedDisplay: "2 mm" }] },
          configSummary: [{ label: "Category", value: "SS Sheets" }, { label: "UOM", value: "KG" }],
        },
        {
          _id: "existing-2",
          itemCode: "ITEM-000102",
          itemName: "SS304 Sheet Alternate",
          productType: "RAW_ITEM",
          dimensions: { dimensionSpecs: [{ name: "Thickness", rawValue: "2", unit: "MM", normalizedDisplay: "2 mm" }] },
          configSummary: [{ label: "Category", value: "SS Sheets" }, { label: "UOM", value: "KG" }],
        },
      ],
    };

    const harness = await loadItemFormHarness({
      checkDuplicateImpl: async () => duplicatePayload,
    });

    // Advance to Step 4 & fill UOM via Step 2 controls
    let tree = harness.render();
    // Navigate Step 1 -> Step 2
    const nextBtn1 = collectNodes(tree, (n) => n.type === "button" && collectText(n).includes("Next"))[0];
    nextBtn1.props.onClick();
    tree = harness.render();
    const catSelStep2 = collectNodes(tree, (n) => n.type === "select" && n.props.name === "itemCategory")[0];
    catSelStep2.props.onChange({ target: { name: "itemCategory", value: "cat-raw" } });
    const uomSelStep2 = collectNodes(tree, (n) => n.type === "select" && n.props.name === "inventoryUom")[0];
    uomSelStep2.props.onChange({ target: { name: "inventoryUom", value: "uom-kg" } });
    const pCatInput1 = collectNodes(tree, (n) => n.type === "input" && n.props.name === "pCatFile")[0];
    await pCatInput1.props.onChange({ target: { files: [{ name: "raw-spec.pdf", type: "application/pdf", size: 2048 }] } });
    tree = harness.render();

    // Advance to Step 3 -> Step 4
    collectNodes(tree, (n) => n.type === "button" && collectText(n).includes("Next"))[0].props.onClick();
    tree = harness.render();
    collectNodes(tree, (n) => n.type === "button" && collectText(n).includes("Next"))[0].props.onClick();
    tree = harness.render();

    // Click Save Item -> calls checkDuplicate, opens confirmation modal WITHOUT calling createItem yet
    const saveBtn = collectNodes(tree, (n) => n.type === "button" && collectText(n).includes("Save Item"))[0];
    await saveBtn.props.onClick();
    assert.equal(harness.checkCalls.length, 1);
    assert.equal(harness.createCalls.length, 0);

    tree = harness.render();
    const dupModal = collectNodes(tree, (n) => n.props?.["data-modal"] === "Duplicate Configuration Warning")[0];
    assert.ok(dupModal, "Duplicate confirmation modal must be open");
    const dupText = collectText(dupModal);
    assert.ok(dupText.includes("An item with the same configuration already exists. Do you want to create it again?"));
    assert.ok(dupText.includes("ITEM-000101"));
    assert.ok(dupText.includes("SS304 Sheet Standard"));
    assert.ok(dupText.includes("ITEM-000102"));
    assert.ok(dupText.includes("Thickness: 2 MM"));

    // Click Cancel -> closes duplicate modal ONLY and preserves entered form data
    const cancelDupBtn = collectNodes(dupModal, (n) => n.type === "button" && collectText(n).trim() === "Cancel")[0];
    cancelDupBtn.props.onClick();
    tree = harness.render();
    assert.equal(
      collectNodes(tree, (n) => n.props?.["data-modal"] === "Duplicate Configuration Warning").length,
      0
    );
    assert.equal(harness.createCalls.length, 0);
    assert.ok(collectText(tree).includes("SS304 Sheet 2mm"), "Form itemName must be preserved after Cancel");

    // Save again -> open modal -> click Yes, Create New -> submits with confirmDuplicate: true
    await collectNodes(tree, (n) => n.type === "button" && collectText(n).includes("Save Item"))[0].props.onClick();
    tree = harness.render();
    const dupModal2 = collectNodes(tree, (n) => n.props?.["data-modal"] === "Duplicate Configuration Warning")[0];
    const confirmBtn = collectNodes(dupModal2, (n) => n.type === "button" && collectText(n).includes("Yes, Create New"))[0];
    await confirmBtn.props.onClick();

    assert.equal(harness.createCalls.length, 1);
    assert.equal(harness.createCalls[0].confirmDuplicate, true);
    assert.equal(harness.getSuccessItems().length, 1);
  });

  test("Concurrent 409 duplicate error during createItem opens confirmation modal without losing data; Edit mode updates directly without duplicate blocking", async () => {
    // 1. Concurrent 409 fallback test
    const concurrentHarness = await loadItemFormHarness({
      checkDuplicateImpl: async () => ({ hasDuplicates: false, count: 0, duplicates: [] }),
      createItemImpl: async (payload) => {
        if (!payload.confirmDuplicate) {
          const err = new Error("An item with the same configuration already exists.");
          err.status = 409;
          err.data = {
            code: "DUPLICATE_ITEM_CONFIGURATION",
            duplicates: [
              {
                _id: "race-1",
                itemCode: "ITEM-000999",
                itemName: "Concurrent Raw Material",
                productType: "RAW_ITEM",
                dimensions: { dimensionSpecs: [] },
                configSummary: [{ label: "Category", value: "SS Sheets" }, { label: "UOM", value: "KG" }],
              },
            ],
          };
          throw err;
        }
        return { success: true, specsSynced: true, item: { _id: "confirmed-2", ...payload } };
      },
    });

    let tree = concurrentHarness.render();
    collectNodes(tree, (n) => n.type === "button" && collectText(n).includes("Next"))[0].props.onClick();
    tree = concurrentHarness.render();
    collectNodes(tree, (n) => n.type === "select" && n.props.name === "itemCategory")[0].props.onChange({ target: { name: "itemCategory", value: "cat-raw" } });
    collectNodes(tree, (n) => n.type === "select" && n.props.name === "inventoryUom")[0].props.onChange({ target: { name: "inventoryUom", value: "uom-kg" } });
    await collectNodes(tree, (n) => n.type === "input" && n.props.name === "pCatFile")[0].props.onChange({
      target: { files: [{ name: "raw-spec.pdf", type: "application/pdf", size: 2048 }] },
    });
    tree = concurrentHarness.render();
    collectNodes(tree, (n) => n.type === "button" && collectText(n).includes("Next"))[0].props.onClick();
    tree = concurrentHarness.render();
    collectNodes(tree, (n) => n.type === "button" && collectText(n).includes("Next"))[0].props.onClick();
    tree = concurrentHarness.render();

    await collectNodes(tree, (n) => n.type === "button" && collectText(n).includes("Save Item"))[0].props.onClick();
    tree = concurrentHarness.render();
    const raceModal = collectNodes(tree, (n) => n.props?.["data-modal"] === "Duplicate Configuration Warning")[0];
    assert.ok(raceModal, "Concurrent 409 must trigger duplicate confirmation modal cleanly");
    assert.ok(collectText(raceModal).includes("ITEM-000999"));

    await collectNodes(raceModal, (n) => n.type === "button" && collectText(n).includes("Yes, Create New"))[0].props.onClick();
    assert.equal(concurrentHarness.createCalls.length, 2);
    assert.equal(concurrentHarness.createCalls[1].confirmDuplicate, true);

    // 2. Edit existing item updates directly without duplicate check blocking
    const editHarness = await loadItemFormHarness({
      editItem: {
        _id: "existing-edit-1",
        itemCode: "ITEM-000101",
        itemName: "SS304 Sheet 2mm",
        productType: "RAW_ITEM",
        itemCategory: { _id: "cat-raw" },
        inventoryUom: { _id: "uom-kg" },
        status: "active",
      },
    });
    let editTree = editHarness.render();
    editTree = editHarness.render();
    collectNodes(editTree, (n) => n.type === "button" && collectText(n).includes("Next"))[0].props.onClick();
    editTree = editHarness.render();
    collectNodes(editTree, (n) => n.type === "button" && collectText(n).includes("Next"))[0].props.onClick();
    editTree = editHarness.render();
    await collectNodes(editTree, (n) => n.type === "button" && collectText(n).includes("Update Item"))[0].props.onClick();
    assert.equal(editHarness.checkCalls.length, 0);
    assert.equal(editHarness.updateCalls.length, 1);
  });

  test("Regression UI: DuplicateItemConfirmModal renders both matches for SUPER-H13-610X610X300 - SS304 -120-C-BOX with Item Codes, Config, Dimensions, Create New, and Cancel", async () => {
    const dupModalSrc = fs.readFileSync(
      path.join(FRONTEND_ROOT, "src/components/items/DuplicateItemConfirmModal.jsx"),
      "utf8"
    );
    const compiledDupModal = await transform(dupModalSrc, {
      loader: "jsx",
      format: "cjs",
      jsx: "transform",
      jsxFactory: "React.createElement",
      jsxFragment: "React.Fragment",
    });

    const hooks = createHooksRuntime();
    const IconStub = (name) => (props) => hooks.React.createElement("svg", { "data-icon": name, ...props });
    const lucideProxy = new Proxy({}, { get: (_t, p) => IconStub(String(p)) });
    const dupModule = { exports: {} };
    vm.runInNewContext(compiledDupModal.code, {
      module: dupModule,
      exports: dupModule.exports,
      require: (id) => {
        if (id === "react") return { ...hooks.React, default: hooks.React };
        if (id === "../ui/Modal") return ({ isOpen, children, footer, title }) => (isOpen ? hooks.React.createElement("div", { "data-modal": title }, children, footer) : null);
        if (id === "../ui/Button") return ({ children, onClick, ...rest }) => hooks.React.createElement("button", { onClick, ...rest }, children);
        if (id === "../../utils/itemListingFilters") return listingHelpers;
        if (id === "lucide-react") return lucideProxy;
        throw new Error(`Unexpected import: ${id}`);
      },
    });

    const DuplicateItemConfirmModal = dupModule.exports.default;
    let confirmed = 0;
    let cancelled = 0;
    const tree = DuplicateItemConfirmModal({
      isOpen: true,
      onConfirm: () => { confirmed++; },
      onCancel: () => { cancelled++; },
      incomingSummary: {
        itemName: "SUPER-H13-610X610X300 - SS304 -120-C-BOX",
        productType: "FILTER",
        dimensions: { summaryOuter: "610 × 610 × 300 mm" },
        configSummary: [
          { label: "Grade", value: "EU/H 13" },
          { label: "Construction", value: "BOX" },
          { label: "MOC", value: "SS304" },
          { label: "Temperature", value: "70–150 °C" },
          { label: "Outer Dimensions", value: "610 × 610 × 300 mm" },
        ],
      },
      duplicates: [
        {
          _id: "6b163d343c759753dd46558f",
          itemCode: "NFB-0001",
          itemName: "SUPER-H13-610X610X300 - SS304 -120-C-BOX",
          productType: "FILTER",
          dimensions: { summaryOuter: "610 × 610 × 300 mm" },
          configSummary: [
            { label: "Grade", value: "EU/H 13" },
            { label: "Construction", value: "BOX" },
            { label: "MOC", value: "SS304" },
            { label: "Temperature", value: "70–150 °C" },
            { label: "Outer Dimensions", value: "610 × 610 × 300 mm" },
          ],
        },
        {
          _id: "6b163d343c759753dd465599",
          itemCode: "NFB-0005",
          itemName: "SUPER-H13-610X610X300 - SS304 -120-C-BOX",
          productType: "FILTER",
          dimensions: { summaryOuter: "610 × 610 × 300 mm" },
          configSummary: [
            { label: "Grade", value: "EU/H 13" },
            { label: "Construction", value: "BOX" },
            { label: "MOC", value: "SS304" },
            { label: "Temperature", value: "70–150 °C" },
            { label: "Outer Dimensions", value: "610 × 610 × 300 mm" },
          ],
        },
      ],
    });

    const text = collectText(tree);
    assert.ok(text.includes("NFB-0001"));
    assert.ok(text.includes("NFB-0005"));
    assert.ok(text.includes("SUPER-H13-610X610X300 - SS304 -120-C-BOX"));
    assert.ok(text.includes("SS304"));
    assert.ok(text.includes("70–150 °C"));
    assert.ok(text.includes("610 × 610 × 300 mm"));

    const btns = collectNodes(tree, (n) => n.type === "button");
    btns.find((b) => collectText(b).includes("Cancel")).props.onClick();
    btns.find((b) => collectText(b).includes("Yes, Create New")).props.onClick();
    assert.equal(cancelled, 1);
    assert.equal(confirmed, 1);
  });

  test("Versioned Filter Item Code UI: displays newly assigned NFF/NFB -v1 code on confirm and shows version note in modal", async () => {
    const versionHarness = await loadItemFormHarness({
      checkDuplicateImpl: async () => ({
        hasDuplicates: true,
        count: 1,
        duplicates: [
          {
            _id: "orig-nfb-2",
            itemCode: "NFB-0002",
            itemName: "TEST-RAW-MOD",
            productType: "FILTER",
            dimensions: { summaryOuter: "610 × 610 × 150 mm" },
            configSummary: [{ label: "Construction", value: "BOX" }, { label: "Face Velocity", value: "500 FPM" }],
          },
        ],
        incomingSummary: {
          itemName: "TEST-RAW-MOD",
          productType: "FILTER",
          dimensions: { summaryOuter: "610 × 610 × 150 mm" },
          configSummary: [{ label: "Construction", value: "BOX" }, { label: "Face Velocity", value: "500 FPM" }],
        },
      }),
      createItemImpl: async (payload) => ({
        success: true,
        specsSynced: true,
        item: { _id: "dup-nfb-2-v1", ...payload, itemCode: "NFB-0002-v1" },
      }),
    });

    let tree = versionHarness.render();
    collectNodes(tree, (n) => n.type === "button" && collectText(n).includes("Next"))[0].props.onClick();
    tree = versionHarness.render();
    collectNodes(tree, (n) => n.type === "select" && n.props.name === "itemCategory")[0].props.onChange({ target: { name: "itemCategory", value: "cat-raw" } });
    collectNodes(tree, (n) => n.type === "select" && n.props.name === "inventoryUom")[0].props.onChange({ target: { name: "inventoryUom", value: "uom-kg" } });
    await collectNodes(tree, (n) => n.type === "input" && n.props.name === "pCatFile")[0].props.onChange({
      target: { files: [{ name: "raw-spec.pdf", type: "application/pdf", size: 2048 }] },
    });
    tree = versionHarness.render();
    collectNodes(tree, (n) => n.type === "button" && collectText(n).includes("Next"))[0].props.onClick();
    tree = versionHarness.render();
    collectNodes(tree, (n) => n.type === "button" && collectText(n).includes("Next"))[0].props.onClick();
    tree = versionHarness.render();

    await collectNodes(tree, (n) => n.type === "button" && collectText(n).includes("Save Item"))[0].props.onClick();
    tree = versionHarness.render();

    const dupModal = collectNodes(tree, (n) => n.props?.["data-modal"] === "Duplicate Configuration Warning")[0];
    assert.ok(dupModal);
    const modalText = collectText(dupModal);
    assert.ok(modalText.includes("NFB-0002"));
    assert.ok(modalText.includes("500 FPM"));
    assert.ok(modalText.includes("version suffix"));

    await collectNodes(dupModal, (n) => n.type === "button" && collectText(n).includes("Yes, Create New"))[0].props.onClick();
    tree = versionHarness.render();
    const alertNodes = collectNodes(tree, (n) => n.props?.["data-alert"] === "true");
    assert.ok(alertNodes.some((a) => collectText(a).includes("Assigned Item Code: NFB-0002-v1")));
  });
});
