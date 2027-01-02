import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";
import { tryResolveItemFormSubcomponent } from "./helpers/loadItemSubcomponents.js";

import {
  RAW_MATERIAL_CURRENCY_OPTIONS,
  formatRawMaterialAmount,
  formatPriceApprovalStatus,
  resolveCatalogPriceDisplay,
} from "../../src/utils/rawMaterialPriceHelper.js";

if (typeof globalThis.localStorage === "undefined") {
  const mem = new Map();
  globalThis.localStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  };
}

const { checkUserPermission } = await import("../../src/features/auth/authSlice.js");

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
  }
  return out;
}

function textContent(node) {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textContent).join(" ");
  if (typeof node === "object" && node.props) {
    return `${textContent(node.props.children)} ${textContent(node.props.footer)}`.trim();
  }
  return "";
}

describe("Raw Material Price Approval & Item Catalog Integration - Frontend", () => {
  test("Catalog helper hides pending/rejected prices, formats approved prices, and enforces permission isolation", () => {
    assert.deepEqual(RAW_MATERIAL_CURRENCY_OPTIONS.map((c) => c.code), ["INR", "USD"]);

    // Pending price with no approved price -> Pending Approval (never leaks pending amount)
    const pendingDisp = resolveCatalogPriceDisplay({
      productType: "RAW_ITEM",
      purchasePrice: null,
      pendingPurchasePrice: 420,
      priceApprovalStatus: "PENDING_APPROVAL",
    });
    assert.equal(pendingDisp.hasApprovedPrice, false);
    assert.equal(pendingDisp.statusLabel, "Pending Approval");

    // Rejected price with no prior approved price -> Not Approved
    const rejectedDisp = resolveCatalogPriceDisplay({
      productType: "RAW_ITEM",
      purchasePrice: null,
      pendingPurchasePrice: 420,
      priceApprovalStatus: "REJECTED",
    });
    assert.equal(rejectedDisp.hasApprovedPrice, false);
    assert.equal(rejectedDisp.statusLabel, "Not Approved");

    // Approved price + new pending revision -> shows ONLY approved price (never pending revision)
    const approvedPlusPendingDisp = resolveCatalogPriceDisplay({
      productType: "RAW_ITEM",
      purchasePrice: 250,
      purchaseCurrency: "USD",
      purchasePriceUom: { uomCode: "KG" },
      pendingPurchasePrice: 310,
      priceApprovalStatus: "PENDING_APPROVAL",
    });
    assert.equal(approvedPlusPendingDisp.hasApprovedPrice, true);
    assert.equal(approvedPlusPendingDisp.amount, 250);
    assert.equal(approvedPlusPendingDisp.uomCode, "KG");
    assert.equal(formatRawMaterialAmount(250, "USD"), "$250.00");
    assert.equal(formatPriceApprovalStatus("REJECTED").label, "Rejected");

    // Permission check: Supplier Management & RAW_MATERIAL_CREATE roles do NOT auto-inherit RAW_MATERIAL_PRICE_APPROVE
    const supplierMgr = { roles: [{ roleName: "Supplier Management", permissions: [{ permissionCode: "SUPPLIER_VIEW" }] }], permissions: [] };
    const storeUser = { roles: [{ roleName: "Store Keeper", permissions: [{ permissionCode: "RAW_MATERIAL_CREATE" }] }], permissions: [] };
    const priceReviewer = { roles: [{ roleName: "Price Reviewer", permissions: [{ permissionCode: "RAW_MATERIAL_PRICE_APPROVE" }] }], permissions: [] };
    assert.equal(checkUserPermission(supplierMgr, "RAW_MATERIAL_PRICE_APPROVE"), false);
    assert.equal(checkUserPermission(storeUser, "RAW_MATERIAL_PRICE_APPROVE"), false);
    assert.equal(checkUserPermission(priceReviewer, "RAW_MATERIAL_PRICE_APPROVE"), true);
  });

  test("ItemFormModal displays dedicated Amount / Purchase Price section for Raw Materials", async () => {
    const formSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/items/ItemFormModal.jsx"), "utf8");
    const constSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/items/components/itemFormConstants.js"), "utf8");
    const helperSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/utils/rawMaterialPriceHelper.js"), "utf8");
    const [cForm, cConst, cHelper] = await Promise.all([
      transform(formSrc, { loader: "jsx", format: "cjs", jsx: "transform", jsxFactory: "React.createElement", jsxFragment: "React.Fragment" }),
      transform(constSrc, { loader: "js", format: "cjs" }),
      transform(helperSrc, { loader: "js", format: "cjs" }),
    ]);

    const hooks = createHooks();
    const icons = new Proxy({}, { get: (_t, p) => (props) => hooks.React.createElement("svg", { "data-icon": p, ...props }) });
    const constMod = { exports: {} };
    const helperMod = { exports: {} };
    vm.runInNewContext(cConst.code, { module: constMod, exports: constMod.exports, require: () => ({}) });
    vm.runInNewContext(cHelper.code, { module: helperMod, exports: helperMod.exports });

    const formMod = { exports: {} };
    const fakeRequire = (id) => {
      if (id === "react") return hooks.React;
      if (id === "lucide-react") return icons;
      if (id === "./components/itemFormConstants") return constMod.exports;
      if (id === "../../utils/rawMaterialPriceHelper") return helperMod.exports;
      if (id === "../../utils/itemListingFilters") return { formatItemCodeWithCategory: (c) => c || "" };
      if (id === "../../utils/filterCfmHelper") return { calculateOuterFilterCfm: () => null };
      if (id === "../../components/ui/Modal") return ({ isOpen, children, footer }) => (isOpen ? hooks.React.createElement("div", null, children, footer) : null);
      if (id === "../../components/ui/Button") return ({ children, ...p }) => hooks.React.createElement("button", p, children);
      if (id === "../../components/ui/Alert") return ({ message }) => hooks.React.createElement("div", null, message);
      if (id === "../../components/ui/FormField") {
        return {
          FormField: ({ label, children }) => hooks.React.createElement("div", null, hooks.React.createElement("label", null, label), children),
          Input: (p) => hooks.React.createElement("input", p),
          Select: ({ children, ...p }) => hooks.React.createElement("select", p, children),
        };
      }
      if (id === "../../components/drawing/DrawingSelector" || id === "../../components/items/DuplicateItemConfirmModal") return () => null;
      if (id === "../../features/products/productsApi") {
        return {
          useCreateItemMutation: () => [async () => ({}), { isLoading: false }],
          useCheckDuplicateItemMutation: () => [async () => ({}), { isLoading: false }],
          useUpdateItemMutation: () => [async () => ({}), { isLoading: false }],
          useGetNextItemCodeQuery: () => ({ data: { nextItemCode: "ITEM-0010" }, isFetching: false }),
          useGetItemSpecificationsQuery: () => ({ data: { specifications: [] } }),
          useAssignItemSpecificationMutation: () => [async () => ({})],
          useUpdateItemSpecificationMutation: () => [async () => ({})],
          useUploadItemImageMutation: () => [async () => ({})],
          useRemoveItemImageMutation: () => [async () => ({})],
          useGetRawMaterialFormDataQuery: () => ({
            data: {
              itemGroups: [{ _id: "g1", groupCode: "RAW", groupName: "Raw Materials", applicableProductTypes: ["RAW_ITEM"] }],
              itemCategories: [{ _id: "c1", categoryCode: "SHEET", categoryName: "Sheets", itemGroup: { _id: "g1" } }],
              uoms: [{ _id: "u1", uomCode: "KG", uomName: "Kilogram" }],
              bins: [],
              nextItemCode: "ITEM-0010",
            },
            isLoading: false,
          }),
          useGetRawMaterialCategorySpecificationsQuery: () => ({ data: { specifications: [] } }),
          useCheckDuplicateRawMaterialMutation: () => [async () => ({ hasDuplicates: false })],
          useCreateRawMaterialMutation: () => [async () => ({ item: { _id: "i1", itemCode: "ITEM-0010" } })],
          useUploadRawMaterialImageMutation: () => [async () => ({})],
        };
      }
      if (id === "../../features/masterData/masterDataApi") {
        return {
          useGetItemGroupsQuery: () => ({ data: null, isLoading: false }),
          useGetItemCategoriesQuery: () => ({ data: null, isLoading: false }),
          useGetCategorySpecificationsQuery: () => ({ data: null }),
          useGetUOMsQuery: () => ({ data: null, isLoading: false }),
          useGetFilterGradesQuery: () => ({ data: null, isLoading: false }),
          useGetSpecificationsQuery: () => ({ data: null }),
          useLazyLookupFaceVelocityQuery: () => [async () => ({}), { isFetching: false }],
        };
      }
      if (id === "../../features/stores/storesApi") return { useGetBinsQuery: () => ({ data: null, isLoading: false }) };
      const subComp = tryResolveItemFormSubcomponent(id, {
        React: hooks.React,
        icons,
        uiStubs: {
          Button: ({ children, ...p }) => hooks.React.createElement("button", p, children),
          FormField: ({ label, children }) => hooks.React.createElement("div", null, hooks.React.createElement("label", null, label), children),
          Input: (p) => hooks.React.createElement("input", p),
          Select: ({ children, ...p }) => hooks.React.createElement("select", p, children),
        },
        priceHelper: helperMod.exports,
      });
      if (subComp) return subComp;
      throw new Error(`Unexpected module: ${id}`);
    };

    vm.runInNewContext(cForm.code, { module: formMod, exports: formMod.exports, require: fakeRequire, console });
    const ItemFormModal = formMod.exports.default;

    hooks.reset();
    const tree = ItemFormModal({
      isOpen: true,
      onClose: () => {},
      onSuccess: () => {},
      initialProductType: "RAW_ITEM",
      rawMaterialOnly: true,
    });

    const text = textContent(tree);
    assert.equal(text.includes("Amount / Purchase Price"), true);
    assert.equal(text.includes("Purchase Price / Amount"), true);
    assert.equal(text.includes("Currency"), true);
    assert.equal(text.includes("Price Unit of Measure"), true);
    assert.equal(text.includes("Price Description / Remarks"), true);
    assert.equal(text.includes("Approval Status"), true);
    assert.ok(collectNodes(tree, (n) => n.type === "input" && n.props?.name === "submittedPurchasePrice").length > 0);
  });

  test("RawMaterialPriceApprovals & Sidebar honor RAW_MATERIAL_PRICE_APPROVE permission", async () => {
    const pageSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/inventory/RawMaterialPriceApprovals.jsx"), "utf8");
    const layoutSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/layouts/MainLayout.jsx"), "utf8");
    const helperSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/utils/rawMaterialPriceHelper.js"), "utf8");
    const hoverSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/utils/sidebarHover.js"), "utf8");

    const [cPage, cLayout, cHelper, cHover] = await Promise.all([
      transform(pageSrc, { loader: "jsx", format: "cjs", jsx: "transform", jsxFactory: "React.createElement", jsxFragment: "React.Fragment" }),
      transform(layoutSrc, { loader: "jsx", format: "cjs", jsx: "transform", jsxFactory: "React.createElement", jsxFragment: "React.Fragment" }),
      transform(helperSrc, { loader: "js", format: "cjs" }),
      transform(hoverSrc, { loader: "js", format: "cjs" }),
    ]);

    const hooks = createHooks();
    const icons = new Proxy({}, { get: (_t, p) => (props) => hooks.React.createElement("svg", { "data-icon": p, ...props }) });
    const helperMod = { exports: {} };
    const hoverMod = { exports: {} };
    vm.runInNewContext(cHelper.code, { module: helperMod, exports: helperMod.exports });
    vm.runInNewContext(cHover.code, { module: hoverMod, exports: hoverMod.exports });

    let approveCalled = null;
    const pageMod = { exports: {} };
    vm.runInNewContext(cPage.code, {
      module: pageMod,
      exports: pageMod.exports,
      console,
      setTimeout,
      clearTimeout,
      require: (id) => {
        if (id === "react") return hooks.React;
        if (id === "lucide-react") return icons;
        if (id === "../../utils/rawMaterialPriceHelper") return helperMod.exports;
        if (id === "./RawMaterialPriceHistoryModal") return () => null;
        if (id === "../../context/AuthContext") return { useAuth: () => ({ hasPermission: (c) => c === "RAW_MATERIAL_PRICE_APPROVE" }) };
        if (id === "../../components/ui/PageHeader") return ({ title }) => hooks.React.createElement("h1", null, title);
        if (id === "../../components/ui/Tabs") return ({ tabs }) => hooks.React.createElement("div", null, tabs.map((t) => `${t.label}(${t.count ?? 0})`).join(","));
        if (id === "../../components/ui/DataTable") {
          return ({ columns, data }) =>
            hooks.React.createElement("div", null, data.map((row, idx) =>
              hooks.React.createElement("div", { key: idx }, columns.map((col, cIdx) =>
                hooks.React.createElement("span", { key: cIdx }, col.render ? col.render(row[col.key], row) : row[col.key])
              ))
            ));
        }
        if (id === "../../components/ui/Button") return ({ children, ...p }) => hooks.React.createElement("button", p, children);
        if (id === "../../components/ui/StatusBadge") return ({ status }) => hooks.React.createElement("span", null, status);
        if (id === "../../components/ui/Alert") return ({ message }) => hooks.React.createElement("div", null, message);
        if (id === "../../components/ui/Modal") return ({ isOpen, children, footer }) => (isOpen ? hooks.React.createElement("div", null, children, footer) : null);
        if (id === "../../components/ui/FormField") return { Input: (p) => hooks.React.createElement("input", p), Textarea: (p) => hooks.React.createElement("textarea", p) };
        if (id === "../../features/products/productsApi") {
          return {
            useGetRawMaterialPriceSubmissionsQuery: () => ({
              data: {
                submissions: [{
                  _id: "sub1",
                  submittedAmount: 350,
                  currency: "INR",
                  approvalStatus: "PENDING_APPROVAL",
                  submissionDate: "2026-12-10T10:00:00.000Z",
                  submittedBy: { fullName: "Store User" },
                  remarks: "New vendor rate",
                  rawMaterial: { itemCode: "ITEM-0050", itemName: "SS 316 Rod", hsnCode: "7222", moc: "SS316", inventoryUom: { uomCode: "KG" } },
                }],
                total: 1,
                totalPages: 1,
                summary: { pendingCount: 1, approvedCount: 0, rejectedCount: 0 },
              },
              isLoading: false,
              isFetching: false,
              refetch: () => {},
            }),
            useApproveRawMaterialPriceMutation: () => [(arg) => ({ unwrap: async () => { approveCalled = arg; return {}; } }), { isLoading: false }],
            useRejectRawMaterialPriceMutation: () => [() => ({ unwrap: async () => ({}) }), { isLoading: false }],
          };
        }
        throw new Error(`Unexpected module: ${id}`);
      },
    });

    const ApprovalsPage = pageMod.exports.default;
    hooks.reset();
    let tree = ApprovalsPage({});
    const rendered = textContent(tree);
    assert.equal(rendered.includes("SS 316 Rod"), true);
    assert.equal(rendered.includes("Approve"), true);
    assert.equal(rendered.includes("Reject"), true);

    const approveBtn = collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Approve"))[0];
    approveBtn.props.onClick();
    hooks.reset();
    tree = ApprovalsPage({});
    const confirmBtn = collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Confirm Approve"))[0];
    await confirmBtn.props.onClick();
    assert.equal(approveCalled?.submissionId, "sub1");

    // Verify Sidebar hides Raw Material Price Approvals for non-approvers and shows it when granted
    let activeUser = { id: "u1", roles: [{ roleName: "Supplier Management", permissions: [{ permissionCode: "SUPPLIER_VIEW" }] }], permissions: [] };
    const layoutMod = { exports: {} };
    vm.runInNewContext(cLayout.code, {
      module: layoutMod,
      exports: layoutMod.exports,
      window: { innerWidth: 1280, matchMedia: () => ({ matches: true }), addEventListener() {}, removeEventListener() {} },
      document: { addEventListener() {}, removeEventListener() {} },
      require: (id) => {
        if (id === "react") return hooks.React;
        if (id === "lucide-react") return icons;
        if (id === "../utils/sidebarHover") return hoverMod.exports;
        if (id === "../constants/certificateTypes") return { CERTIFICATE_TYPES: [], CERTIFICATE_TYPE_BY_SLUG: new Map() };
        if (id === "react-router-dom") {
          return {
            Outlet: () => null,
            NavLink: ({ to, children }) => hooks.React.createElement("a", { href: to }, typeof children === "function" ? children({ isActive: false }) : children),
            useNavigate: () => () => {},
            useLocation: () => ({ pathname: "/dashboard" }),
          };
        }
        if (id === "../context/AuthContext") return { useAuth: () => ({ user: activeUser, isAdmin: false, hasPermission: (p) => checkUserPermission(activeUser, p), logout: () => {} }) };
        if (id === "../app/hooks") return { useAppDispatch: () => () => {}, useAppSelector: (s) => (typeof s === "function" ? s({ ui: { sidebarCollapsed: false, sidebarExpandedGroups: {}, mobileSidebarOpen: false, searchModalOpen: false, searchQuery: "" } }) : undefined) };
        if (id === "../features/ui/uiSlice") {
          return {
            toggleSidebar: () => ({}),
            setSidebarCollapsed: () => ({}),
            toggleMobileSidebar: () => ({}),
            setMobileSidebarOpen: () => ({}),
            toggleNavGroup: () => ({}),
            setNavGroups: () => ({}),
            setSearchModalOpen: () => ({}),
            setSearchQuery: () => ({}),
            selectSidebarCollapsed: (s) => s.ui.sidebarCollapsed,
            selectSidebarExpandedGroups: (s) => s.ui.sidebarExpandedGroups,
            selectMobileSidebarOpen: (s) => s.ui.mobileSidebarOpen,
            selectSearchModalOpen: (s) => s.ui.searchModalOpen,
            selectSearchQuery: (s) => s.ui.searchQuery,
          };
        }
        throw new Error(`Unexpected module: ${id}`);
      },
    });
    const MainLayout = layoutMod.exports.default;
    hooks.reset();
    assert.equal(textContent(MainLayout({})).includes("/raw-material-price-approvals"), false);

    activeUser = { id: "u2", roles: [{ roleName: "Price Approver", permissions: [{ permissionCode: "RAW_MATERIAL_PRICE_APPROVE" }] }], permissions: [] };
    hooks.reset();
    assert.equal(textContent(MainLayout({})).includes("Raw Material Price Approvals"), true);
  });
});
