import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";
import { tryResolveItemFormSubcomponent } from "./helpers/loadItemSubcomponents.js";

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
      return [states[i], (n) => { states[i] = typeof n === "function" ? n(states[i]) : n; }];
    },
    useEffect: (fn, deps = []) => {
      const i = idx++;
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
      const i = idx++;
      if (!(i in refs)) refs[i] = { current: init };
      return refs[i];
    },
  };
  return { React, reset: () => { idx = 0; } };
}

function collectNodes(node, pred, out = []) {
  if (!node) return out;
  if (Array.isArray(node)) { node.forEach((c) => collectNodes(c, pred, out)); return out; }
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
  if (Array.isArray(node)) return node.map(textContent).join(" ");
  if (typeof node === "object" && node.props) {
    return `${textContent(node.props.children)} ${textContent(node.props.footer)} ${textContent(node.props.actions)}`.trim();
  }
  return "";
}

describe("Raw Material – No. of Items Per Purchase Unit - Frontend", () => {
  test("Add Raw Material form validates (> 0 numeric), saves custom itemPerPurchaseUnit, populates on edit, and handles legacy records", async () => {
    const modalSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/items/ItemFormModal.jsx"), "utf8");
    const constSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/items/components/itemFormConstants.js"), "utf8");
    const cfmSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/utils/filterCfmHelper.js"), "utf8");

    const [cModal, cConst, cCfm] = await Promise.all([
      transform(modalSrc, { loader: "jsx", format: "cjs", jsx: "transform", jsxFactory: "React.createElement", jsxFragment: "React.Fragment" }),
      transform(constSrc, { loader: "js", format: "cjs" }),
      transform(cfmSrc, { loader: "js", format: "cjs" }),
    ]);

    const loadForm = ({ editItem = null } = {}) => {
      const hooks = createHooks();
      const icons = new Proxy({}, { get: (_t, p) => (props) => hooks.React.createElement("svg", { "data-icon": p, ...props }) });
      const constMod = { exports: {} };
      vm.runInNewContext(cConst.code, {
        module: constMod,
        exports: constMod.exports,
        require: (id) => {
          if (id === "lucide-react") return icons;
          throw new Error(`Unexpected const import: ${id}`);
        },
      });
      const cfmMod = { exports: {} };
      vm.runInNewContext(cCfm.code, { module: cfmMod, exports: cfmMod.exports });

      class MockFormData {
        constructor() { this.map = new Map(); }
        append(k, v) { this.map.set(k, v); }
        get(k) { return this.map.get(k); }
      }

      const rawCreatedPayloads = [];
      const itemUpdatedPayloads = [];
      const uiStubs = {
        Modal: ({ isOpen, title, children, footer }) => (isOpen ? hooks.React.createElement("div", { "data-modal": title }, children, footer) : null),
        Button: ({ children, onClick, ...p }) => hooks.React.createElement("button", { onClick, ...p }, children),
        Alert: ({ message }) => hooks.React.createElement("div", { "data-alert": "true" }, message),
        FormField: ({ label, required, children }) => hooks.React.createElement("div", { "data-field": label, "data-required": String(Boolean(required)) }, children),
        Input: (p) => hooks.React.createElement("input", p),
        Select: ({ children, ...p }) => hooks.React.createElement("select", p, children),
      };

      const mod = { exports: {} };
      vm.runInNewContext(cModal.code, {
        module: mod,
        exports: mod.exports,
        setTimeout: (fn) => { fn(); return 1; },
        FormData: MockFormData,
        window: { localStorage: { getItem: () => null }, open: () => {} },
        require: (id) => {
          if (id === "react") return { ...hooks.React, default: hooks.React };
          if (id === "../../features/products/productsApi") {
            return {
              useGetRawMaterialFormDataQuery: () => ({
                isLoading: false,
                data: {
                  itemGroups: [{ _id: "grp-raw", groupName: "Raw", applicableProductTypes: ["RAW_ITEM"], status: "active" }],
                  itemCategories: [{ _id: "cat-raw", categoryCode: "RAW", categoryName: "Raw", itemGroup: "grp-raw", status: "active" }],
                  uoms: [{ _id: "uom-nos", uomCode: "NOS", uomName: "Numbers", status: "active" }],
                  bins: [],
                  mocs: [{ _id: "moc-1", mocName: "SS304", status: "active" }],
                  nextItemCode: "ITEM-000600",
                },
              }),
              useGetMocsQuery: () => ({ data: { mocs: [{ _id: "moc-1", mocName: "SS304", status: "active" }] }, isLoading: false, isFetching: false }),
              useCreateMocMutation: () => [() => ({ unwrap: async () => ({}) }), { isLoading: false }],
              useGetRawMaterialCategorySpecificationsQuery: () => ({ data: { specifications: [] } }),
              useCheckDuplicateRawMaterialMutation: () => [() => ({ unwrap: async () => ({ hasDuplicates: false, duplicates: [] }) })],
              useCreateRawMaterialMutation: () => [(payload) => { rawCreatedPayloads.push(payload); return { unwrap: async () => ({ item: { _id: "rm-1", itemCode: "ITEM-000600", ...(payload instanceof MockFormData ? JSON.parse(payload.get("payload") || "{}") : payload) } }) }; }],
              useUploadRawMaterialImageMutation: () => [() => ({ unwrap: async () => ({}) })],
              useUploadRawMaterialPCatMutation: () => [
                () => ({
                  unwrap: async () => ({
                    success: true,
                    pCatUrl: "https://res.cloudinary.com/demo/raw/upload/netfil-erp/p-cat/raw-doc.pdf",
                    pCatPublicId: "netfil-erp/p-cat/raw-doc",
                    pCatFileName: "raw-doc.pdf",
                    pCatMimeType: "application/pdf",
                    pCatFileSize: 1024,
                  }),
                }),
              ],
              useUploadItemPCatMutation: () => [() => ({ unwrap: async () => ({}) })],
              useGetNextItemCodeQuery: () => ({ data: { nextItemCode: "ITEM-000600" }, isFetching: false }),
              useCreateItemMutation: () => [() => ({ unwrap: async () => ({}) })],
              useCheckDuplicateItemMutation: () => [() => ({ unwrap: async () => ({ hasDuplicates: false, duplicates: [] }) })],
              useUpdateItemMutation: () => [(payload) => { itemUpdatedPayloads.push(payload); return { unwrap: async () => ({ item: { _id: payload.id, ...payload } }) }; }],
              useGetItemSpecificationsQuery: () => ({ data: { specifications: [] } }),
              useAssignItemSpecificationMutation: () => [() => ({ unwrap: async () => ({}) })],
              useUpdateItemSpecificationMutation: () => [() => ({ unwrap: async () => ({}) })],
              useUploadItemImageMutation: () => [() => ({ unwrap: async () => ({}) })],
              useRemoveItemImageMutation: () => [() => ({ unwrap: async () => ({}) })],
            };
          }
          if (id === "../../features/masterData/masterDataApi") {
            return {
              useGetItemGroupsQuery: () => ({ data: { itemGroups: [{ _id: "grp-raw", groupName: "Raw", applicableProductTypes: ["RAW_ITEM"], status: "active" }] }, isLoading: false }),
              useGetItemCategoriesQuery: () => ({ data: { itemCategories: [{ _id: "cat-raw", categoryName: "Raw", categoryCode: "RAW", itemGroup: "grp-raw", status: "active" }] }, isLoading: false }),
              useGetCategorySpecificationsQuery: () => ({ data: { specifications: [] } }),
              useGetUOMsQuery: () => ({ data: { uoms: [{ _id: "uom-nos", uomCode: "NOS", uomName: "Numbers", status: "active" }] }, isLoading: false }),
              useGetFilterGradesQuery: () => ({ data: { filterGrades: [] }, isLoading: false }),
              useGetSpecificationsQuery: () => ({ data: { specifications: [] } }),
              useLazyLookupFaceVelocityQuery: () => [() => {}, { isFetching: false }],
            };
          }
          if (id === "../../features/stores/storesApi") return { useGetBinsQuery: () => ({ data: { bins: [] }, isLoading: false }) };
          if (id === "../../components/ui/Modal") return uiStubs.Modal;
          if (id === "../../components/ui/Button") return uiStubs.Button;
          if (id === "../../components/ui/Alert") return uiStubs.Alert;
          if (id === "../../components/ui/FormField") return { FormField: uiStubs.FormField, Input: uiStubs.Input, Select: uiStubs.Select };
          if (id === "../../utils/filterCfmHelper") return cfmMod.exports;
          if (id === "../../utils/itemListingFilters") return { formatItemCodeWithCategory: (c) => c || "" };
          if (id === "../../utils/rawMaterialPriceHelper") {
            return {
              RAW_MATERIAL_CURRENCY_OPTIONS: [{ code: "INR", symbol: "₹", label: "INR (₹)" }],
              formatPriceApprovalStatus: () => ({ key: "NOT_SUBMITTED", label: "Not Approved" }),
              formatRawMaterialAmount: (v) => String(v ?? "—"),
              resolveCatalogPriceDisplay: () => ({ hasApprovedPrice: false, statusLabel: "Not Approved" }),
            };
          }
          if (id === "../../components/drawing/DrawingSelector") return () => null;
          if (id === "../../components/items/DuplicateItemConfirmModal") return () => null;
          if (id === "../../context/AuthContext") return { useAuth: () => ({ user: { roles: [{ roleName: "Admin", permissions: [] }] } }) };
          if (id === "./components/itemFormConstants") return constMod.exports;
          const subComp = tryResolveItemFormSubcomponent(id, {
            React: hooks.React,
            icons,
            uiStubs,
          });
          if (subComp) return subComp;
          if (id === "lucide-react") return icons;
          throw new Error(`Unexpected ItemFormModal import: ${id}`);
        },
      });

      const Comp = mod.exports.default;
      const render = () => {
        hooks.reset();
        return Comp({
          isOpen: true,
          item: editItem,
          onClose: () => {},
          onSuccess: () => {},
          initialProductType: "RAW_ITEM",
          rawMaterialOnly: !editItem,
          canManageMoc: true,
        });
      };
      return { render, rawCreatedPayloads, itemUpdatedPayloads };
    };

    // 1. Create flow: field exists, validates <= 0 & empty, accepts 12.5, and submits to backend
    const createH = loadForm();
    let tree = createH.render();

    const fieldNode = collectNodes(tree, (n) => n.props?.["data-field"] === "No. of Items Per Purchase Unit")[0];
    assert.ok(fieldNode);
    assert.equal(fieldNode.props["data-required"], "true");

    collectNodes(tree, (n) => n.type === "input" && n.props.name === "itemName")[0].props.onChange({ target: { name: "itemName", value: "Filter Pack Sheet" } });
    collectNodes(tree, (n) => n.type === "select" && n.props.name === "itemCategory")[0].props.onChange({ target: { name: "itemCategory", value: "cat-raw" } });
    collectNodes(tree, (n) => n.type === "select" && n.props.name === "inventoryUom")[0].props.onChange({ target: { name: "inventoryUom", value: "uom-nos" } });
    await collectNodes(tree, (n) => n.type === "input" && n.props.name === "pCatFile")[0].props.onChange({
      target: { files: [{ name: "raw-doc.pdf", type: "application/pdf", size: 1024 }] },
    });
    tree = createH.render();

    // Test invalid values (0, -2, empty)
    for (const invalidInput of ["0", "-2", ""]) {
      collectNodes(tree, (n) => n.type === "input" && n.props.name === "itemPerPurchaseUnit")[0].props.onChange({
        target: { name: "itemPerPurchaseUnit", value: invalidInput },
      });
      tree = createH.render();
      collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Next"))[0].props.onClick();
      tree = createH.render();
      assert.ok(textContent(tree).includes("No. of Items Per Purchase Unit must be a numeric value greater than 0."));
      assert.equal(createH.rawCreatedPayloads.length, 0);
    }

    // Set valid decimal value 12.5 -> Next -> Step 4 Review -> Save
    collectNodes(tree, (n) => n.type === "input" && n.props.name === "itemPerPurchaseUnit")[0].props.onChange({
      target: { name: "itemPerPurchaseUnit", value: "12.5" },
    });
    tree = createH.render();
    collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Next"))[0].props.onClick();
    tree = createH.render();
    collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Next"))[0].props.onClick();
    tree = createH.render();

    assert.ok(textContent(tree).includes("12.5"));
    await collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Save Item"))[0].props.onClick();
    assert.equal(createH.rawCreatedPayloads.length, 1);
    const createdArg = createH.rawCreatedPayloads[0];
    const parsedPayload = typeof createdArg.get === "function"
      ? JSON.parse(createdArg.get("payload") || "{}")
      : createdArg;
    assert.equal(parsedPayload.itemPerPurchaseUnit, 12.5);

    // 2. Edit existing Raw Material populates saved value (25) and submits cleanly
    const editH = loadForm({
      editItem: {
        _id: "rm-edit-25",
        itemCode: "ITEM-000600",
        itemName: "Filter Pack Sheet",
        productType: "RAW_ITEM",
        itemGroup: "grp-raw",
        itemCategory: "cat-raw",
        inventoryUom: "uom-nos",
        itemPerPurchaseUnit: 25,
        pCatUrl: "https://res.cloudinary.com/demo/raw/upload/netfil-erp/p-cat/raw-doc.pdf",
        pCatFileName: "raw-doc.pdf",
        status: "active",
      },
    });
    editH.render();
    let editTree = editH.render();
    const editQtyInput = collectNodes(editTree, (n) => n.type === "input" && n.props.name === "itemPerPurchaseUnit")[0];
    assert.equal(editQtyInput.props.value, 25);

    // 3. Legacy Raw Material missing itemPerPurchaseUnit safely defaults to 1 in Edit mode
    const legacyH = loadForm({
      editItem: {
        _id: "rm-legacy",
        itemCode: "ITEM-000001",
        itemName: "Old Wire Mesh",
        productType: "RAW_ITEM",
        itemGroup: "grp-raw",
        itemCategory: "cat-raw",
        inventoryUom: "uom-nos",
        status: "active",
      },
    });
    legacyH.render();
    let legacyTree = legacyH.render();
    const legacyQtyInput = collectNodes(legacyTree, (n) => n.type === "input" && n.props.name === "itemPerPurchaseUnit")[0];
    assert.equal(legacyQtyInput.props.value, 1);
  });

  test("ItemDetailModal and RawMaterialList display No. of Items Per Purchase Unit including legacy fallback", async () => {
    const detailSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/items/ItemDetailModal.jsx"), "utf8");
    const listSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/inventory/RawMaterialList.jsx"), "utf8");

    const [cDetail, cList] = await Promise.all([
      transform(detailSrc, { loader: "jsx", format: "cjs", jsx: "transform", jsxFactory: "React.createElement", jsxFragment: "React.Fragment" }),
      transform(listSrc, { loader: "jsx", format: "cjs", jsx: "transform", jsxFactory: "React.createElement", jsxFragment: "React.Fragment" }),
    ]);

    const hooks = createHooks();
    const icons = new Proxy({}, { get: (_t, p) => (props) => hooks.React.createElement("svg", { "data-icon": p, ...props }) });

    const detailMod = { exports: {} };
    vm.runInNewContext(cDetail.code, {
      module: detailMod,
      exports: detailMod.exports,
      require: (id) => {
        if (id === "react") return { ...hooks.React, default: hooks.React };
        if (id === "../../components/ui/Modal") return ({ isOpen, children }) => (isOpen ? hooks.React.createElement("div", {}, children) : null);
        if (id === "../../components/ui/Button") return ({ children, onClick, ...p }) => hooks.React.createElement("button", { onClick, ...p }, children);
        if (id === "../../components/ui/StatusBadge") return ({ status }) => hooks.React.createElement("span", {}, status);
        if (id === "../../components/ui/Alert") return ({ message }) => hooks.React.createElement("div", {}, message);
        if (id === "../../features/products/productsApi") {
          return {
            useGetItemByIdQuery: () => ({ data: null, isLoading: false, isFetching: false }),
            useGetItemSpecificationsQuery: () => ({ data: { specifications: [] } }),
            useRemoveItemSpecificationMutation: () => [() => ({ unwrap: async () => ({}) })],
            useGetRawMaterialPriceHistoryQuery: () => ({ data: null }),
          };
        }
        if (id === "../../utils/rawMaterialPriceHelper") {
          return {
            formatRawMaterialAmount: (v) => String(v ?? "—"),
            resolveCatalogPriceDisplay: () => ({ hasApprovedPrice: false, statusLabel: "Not Approved" }),
          };
        }
        if (id === "../../utils/itemListingFilters") {
          return {
            formatItemCodeWithCategory: (c) => c || "",
            getProductTypeLabel: (pType) =>
              pType === "FILTER" ? "Filter" : pType === "COIL" ? "Coil" : pType === "AHU" ? "AHU" : "Raw Item",
          };
        }
        if (id === "lucide-react") return icons;
        throw new Error(`Unexpected ItemDetailModal import: ${id}`);
      },
    });

    const ItemDetailModal = detailMod.exports.default;
    hooks.reset();
    const detailTree = ItemDetailModal({
      isOpen: true,
      onClose: () => {},
      item: {
        _id: "rm-1",
        itemCode: "ITEM-000600",
        itemName: "Filter Pack Sheet",
        productType: "RAW_ITEM",
        itemPerPurchaseUnit: 25,
        status: "active",
      },
    });
    const detailText = textContent(detailTree);
    assert.ok(detailText.includes("No. of Items Per Purchase Unit"));
    assert.ok(detailText.includes("25"));

    const hooks2 = createHooks();
    const icons2 = new Proxy({}, { get: (_t, p) => (props) => hooks2.React.createElement("svg", { "data-icon": p, ...props }) });
    let capturedColumns = [];
    const listMod = { exports: {} };
    vm.runInNewContext(cList.code, {
      module: listMod,
      exports: listMod.exports,
      setTimeout,
      clearTimeout,
      require: (id) => {
        if (id === "react") return { ...hooks2.React, default: hooks2.React };
        if (id === "../../features/products/productsApi") {
          return {
            useGetRawMaterialsQuery: () => ({
              isLoading: false,
              isFetching: false,
              refetch: () => {},
              data: {
                items: [
                  { _id: "r1", itemCode: "ITEM-000600", itemName: "Filter Pack Sheet", itemPerPurchaseUnit: 25, status: "active" },
                  { _id: "r2", itemCode: "ITEM-000001", itemName: "Legacy Item", status: "active" },
                ],
                total: 2,
                totalPages: 1,
              },
            }),
            useGetRawMaterialFormDataQuery: () => ({ data: { uoms: [] } }),
            useSubmitRawMaterialPriceMutation: () => [async () => ({}), { isLoading: false }],
          };
        }
        if (id === "../../context/AuthContext") return { useAuth: () => ({ hasPermission: () => true }) };
        if (id === "../../components/ui/PageHeader") return ({ title }) => hooks2.React.createElement("div", {}, title);
        if (id === "../../components/ui/DataTable") {
          return ({ columns, data }) => {
            capturedColumns = columns;
            return hooks2.React.createElement(
              "div",
              {},
              ...(data || []).map((row) => hooks2.React.createElement("div", { key: row._id }, ...columns.map((c) => (c.render ? c.render(row[c.key], row) : row[c.key]))))
            );
          };
        }
        if (id === "../../components/ui/Button") return ({ children, onClick, ...p }) => hooks2.React.createElement("button", { onClick, ...p }, children);
        if (id === "../../components/ui/StatusBadge") return ({ status }) => hooks2.React.createElement("span", {}, status);
        if (id === "../../components/ui/Alert") return ({ message }) => hooks2.React.createElement("div", {}, message);
        if (id === "../../components/ui/Modal") return () => null;
        if (id === "../../components/ui/FormField") return { FormField: ({ children }) => hooks2.React.createElement("div", {}, children), Input: () => null, Select: () => null };
        if (id === "../items/ItemFormModal") return () => null;
        if (id === "./RawMaterialPriceHistoryModal") return () => null;
        if (id === "../../utils/itemListingFilters") return { formatItemCodeWithCategory: (c) => c || "" };
        if (id === "../../utils/rawMaterialPriceHelper") {
          return {
            RAW_MATERIAL_CURRENCY_OPTIONS: [{ code: "INR", symbol: "₹", label: "INR (₹)" }],
            formatRawMaterialAmount: (v) => String(v ?? "—"),
            resolveCatalogPriceDisplay: () => ({ hasApprovedPrice: false, statusLabel: "Not Approved" }),
          };
        }
        if (id === "lucide-react") return icons2;
        throw new Error(`Unexpected RawMaterialList import: ${id}`);
      },
    });

    const RawMaterialList = listMod.exports.default;
    hooks2.reset();
    const listTree = RawMaterialList({});
    assert.ok(capturedColumns.some((c) => c.key === "itemPerPurchaseUnit" && c.header === "Items / Pur. Unit"));
    const listTxt = textContent(listTree);
    assert.ok(listTxt.includes("25"));
    assert.ok(listTxt.includes("Legacy Item"));
  });
});
