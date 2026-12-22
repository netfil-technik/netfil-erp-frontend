import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";
import * as listingHelpers from "../../src/utils/itemListingFilters.js";
import { tryResolveItemFormSubcomponent } from "./helpers/loadItemSubcomponents.js";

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
  if (Array.isArray(node)) {
    return node.every((c) => typeof c === "string" || typeof c === "number")
      ? node.map(textContent).join("")
      : node.map(textContent).join(" ");
  }
  if (typeof node === "object" && node.props) {
    return `${textContent(node.props.children)} ${textContent(node.props.footer)}`.trim();
  }
  return "";
}

describe("Add Raw Material Visibility & Isolation - Frontend", () => {
  test("Sidebar hides Add Raw Material for unauthorized users, shows it under Store & Inventory for RAW_MATERIAL_CREATE without exposing Item Master", async () => {
    const layoutSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/layouts/MainLayout.jsx"), "utf8");
    const hoverSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/utils/sidebarHover.js"), "utf8");
    const [cLayout, cHover] = await Promise.all([
      transform(layoutSrc, { loader: "jsx", format: "cjs", jsx: "transform", jsxFactory: "React.createElement", jsxFragment: "React.Fragment" }),
      transform(hoverSrc, { loader: "js", format: "cjs" }),
    ]);

    const hooks = createHooks();
    const icons = new Proxy({}, { get: (_t, p) => (props) => hooks.React.createElement("svg", { "data-icon": p, ...props }) });
    const hoverMod = { exports: {} };
    vm.runInNewContext(cHover.code, { module: hoverMod, exports: hoverMod.exports });

    let activeUser = { id: "u1", roles: [{ roleName: "Viewer", permissions: [{ permissionCode: "STORE_VIEW" }] }], permissions: [] };
    const layoutMod = { exports: {} };
    vm.runInNewContext(cLayout.code, {
      module: layoutMod,
      exports: layoutMod.exports,
      window: { addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ addEventListener() {}, removeEventListener() {} }), innerWidth: 1280 },
      document: { addEventListener() {}, removeEventListener() {}, elementFromPoint: () => null },
      setTimeout,
      clearTimeout,
      require: (id) => {
        if (id === "react") return { ...hooks.React, default: hooks.React };
        if (id === "react-router-dom") {
          return {
            Outlet: () => hooks.React.createElement("main", {}, "PAGE"),
            NavLink: ({ to, children }) => hooks.React.createElement("a", { href: to }, typeof children === "function" ? children({ isActive: false }) : children),
            useNavigate: () => () => {},
            useLocation: () => ({ pathname: "/dashboard" }),
          };
        }
        if (id === "../context/AuthContext") {
          return {
            useAuth: () => {
              const roleNames = (activeUser.roles || []).map((r) => String(r.roleName || "").toUpperCase());
              const isAdmin = roleNames.includes("ADMIN") || roleNames.includes("SUPERADMIN");
              return {
                user: activeUser,
                logout: () => {},
                isAdmin,
                hasPermission: (perm) => checkUserPermission(activeUser, perm),
              };
            },
          };
        }
        if (id === "../app/hooks") return { useAppDispatch: () => () => {}, useAppSelector: (sel) => (typeof sel === "function" ? sel() : false) };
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
            selectSidebarCollapsed: () => false,
            selectSidebarExpandedGroups: () => ({ "store-module": true }),
            selectMobileSidebarOpen: () => false,
            selectSearchModalOpen: () => false,
            selectSearchQuery: () => "",
          };
        }
        if (id === "../utils/sidebarHover") return hoverMod.exports;
        if (id === "../constants/certificateTypes") return { CERTIFICATE_TYPES: [], CERTIFICATE_TYPE_BY_SLUG: new Map() };
        if (id === "lucide-react") return icons;
        throw new Error(`Unexpected MainLayout import: ${id}`);
      },
    });

    const MainLayout = layoutMod.exports.default;

    // 1. Unauthorized user (STORE_VIEW only) cannot see Add Raw Material
    hooks.reset();
    const unauthorizedTree = MainLayout({});
    assert.equal(collectNodes(unauthorizedTree, (n) => n.type === "a" && n.props.href === "/raw-materials").length, 0);
    assert.equal(collectNodes(unauthorizedTree, (n) => n.type === "a" && n.props.href === "/stores").length, 1);

    // 2. User granted ONLY RAW_MATERIAL_CREATE sees Add Raw Material, and CANNOT see /items, /filter-grades, or /stores
    activeUser = { id: "u2", roles: [{ roleName: "Inventory Clerk", permissions: [{ permissionCode: "RAW_MATERIAL_CREATE" }] }], permissions: [] };
    hooks.reset();
    const rawOnlyTree = MainLayout({});
    assert.equal(collectNodes(rawOnlyTree, (n) => n.type === "a" && n.props.href === "/raw-materials").length, 1);
    assert.equal(collectNodes(rawOnlyTree, (n) => n.type === "a" && n.props.href === "/items").length, 0);
    assert.equal(collectNodes(rawOnlyTree, (n) => n.type === "a" && n.props.href === "/filter-grades").length, 0);
    assert.equal(collectNodes(rawOnlyTree, (n) => n.type === "a" && n.props.href === "/stores").length, 0);

    // 3. Admin sees Add Raw Material
    activeUser = { id: "u3", roles: [{ roleName: "Admin", permissions: [] }], permissions: [] };
    hooks.reset();
    const adminTree = MainLayout({});
    assert.equal(collectNodes(adminTree, (n) => n.type === "a" && n.props.href === "/raw-materials").length, 1);
  });

  test("RawMaterialList and ItemFormModal(rawMaterialOnly) isolate RAW_ITEM creation and skip general Item Master / Filter / Coil / AHU endpoints", async () => {
    const appSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/App.jsx"), "utf8");
    assert.ok(appSrc.includes('requiredPermission="RAW_MATERIAL_CREATE"'));
    assert.ok(appSrc.includes('path="/raw-materials"'));

    const listSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/inventory/RawMaterialList.jsx"), "utf8");
    const modalSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/items/ItemFormModal.jsx"), "utf8");
    const constSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/items/components/itemFormConstants.js"), "utf8");
    const cfmSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/utils/filterCfmHelper.js"), "utf8");

    const [cList, cModal, cConst, cCfm] = await Promise.all([
      transform(listSrc, { loader: "jsx", format: "cjs", jsx: "transform", jsxFactory: "React.createElement", jsxFragment: "React.Fragment" }),
      transform(modalSrc, { loader: "jsx", format: "cjs", jsx: "transform", jsxFactory: "React.createElement", jsxFragment: "React.Fragment" }),
      transform(constSrc, { loader: "js", format: "cjs" }),
      transform(cfmSrc, { loader: "js", format: "cjs" }),
    ]);

    const hooks = createHooks();
    const icons = new Proxy({}, { get: (_t, p) => (props) => hooks.React.createElement("svg", { "data-icon": p, ...props }) });

    const constMod = { exports: {} };
    vm.runInNewContext(cConst.code, {
      module: constMod,
      exports: constMod.exports,
      require: (id) => {
        if (id === "lucide-react") return icons;
        throw new Error(`Unexpected itemFormConstants import: ${id}`);
      },
    });
    const cfmMod = { exports: {} };
    vm.runInNewContext(cCfm.code, { module: cfmMod, exports: cCfm.exports });

    let forbiddenItemEndpointCalled = false;
    const rawCreatedPayloads = [];
    const uiStubs = {
      PageHeader: ({ title, actions }) => hooks.React.createElement("div", {}, hooks.React.createElement("h1", {}, title), actions),
      Button: ({ children, onClick, ...p }) => hooks.React.createElement("button", { onClick, ...p }, children),
      StatusBadge: ({ status }) => hooks.React.createElement("span", {}, status),
      Alert: ({ message }) => hooks.React.createElement("div", {}, message),
      Modal: ({ isOpen, title, children, footer }) => (isOpen ? hooks.React.createElement("div", { "data-modal": title }, children, footer) : null),
      DataTable: ({ data, columns }) => hooks.React.createElement(
        "div",
        { "data-raw-count": (data || []).length },
        (data || []).map((row) => {
          const codeCol = (columns || []).find((c) => c.key === "itemCode");
          return codeCol?.render ? codeCol.render(row.itemCode, row) : row.itemCode;
        })
      ),
      FormField: ({ label, children }) => hooks.React.createElement("div", { "data-field": label }, children),
      Input: (p) => hooks.React.createElement("input", p),
      Select: ({ children, ...p }) => hooks.React.createElement("select", p, children),
    };

    const modalMod = { exports: {} };
    vm.runInNewContext(cModal.code, {
      module: modalMod,
      exports: modalMod.exports,
      setTimeout,
      require: (id) => {
        if (id === "react") return { ...hooks.React, default: hooks.React };
        if (id === "../../features/products/productsApi") {
          return {
            useGetRawMaterialFormDataQuery: (_arg, opts) => (!opts?.skip ? {
              isLoading: false,
              data: {
                itemGroups: [{ _id: "grp-raw", groupCode: "RAW_MAT", groupName: "Raw Materials", applicableProductTypes: ["RAW_ITEM"], status: "active" }],
                itemCategories: [{ _id: "cat-raw", categoryCode: "SHEET", categoryName: "Metal Sheets", itemGroup: "grp-raw", status: "active" }],
                uoms: [{ _id: "uom-kg", uomCode: "KG", uomName: "Kilogram", status: "active" }],
                bins: [{ _id: "bin-1", binCode: "BIN-RM-01", status: "active" }],
                nextItemCode: "ITM-0050",
              },
            } : { data: null, isLoading: false }),
            useGetRawMaterialCategorySpecificationsQuery: () => ({ data: { specifications: [] } }),
            useCheckDuplicateRawMaterialMutation: () => [() => ({ unwrap: async () => ({ hasDuplicates: false, duplicates: [] }) })],
            useCreateRawMaterialMutation: () => [(payload) => { rawCreatedPayloads.push(payload); return { unwrap: async () => ({ item: { _id: "new-rm", itemCode: "ITM-0050", ...payload } }) }; }],
            useUploadRawMaterialImageMutation: () => [() => ({ unwrap: async () => ({}) })],
            useGetNextItemCodeQuery: (_arg, opts) => { if (!opts?.skip) forbiddenItemEndpointCalled = true; return { data: null }; },
            useCreateItemMutation: () => [() => { forbiddenItemEndpointCalled = true; return { unwrap: async () => ({}) }; }],
            useCheckDuplicateItemMutation: () => [() => { forbiddenItemEndpointCalled = true; return { unwrap: async () => ({}) }; }],
            useUpdateItemMutation: () => [() => ({ unwrap: async () => ({}) })],
            useGetItemSpecificationsQuery: () => ({ data: null }),
            useAssignItemSpecificationMutation: () => [() => ({ unwrap: async () => ({}) })],
            useUpdateItemSpecificationMutation: () => [() => ({ unwrap: async () => ({}) })],
            useUploadItemImageMutation: () => [() => ({ unwrap: async () => ({}) })],
            useRemoveItemImageMutation: () => [() => ({ unwrap: async () => ({}) })],
          };
        }
        if (id === "../../features/masterData/masterDataApi") {
          const skipCheck = (opts) => { if (!opts?.skip) forbiddenItemEndpointCalled = true; return { data: null, isLoading: false }; };
          return {
            useGetItemGroupsQuery: (_a, opts) => skipCheck(opts),
            useGetItemCategoriesQuery: (_a, opts) => skipCheck(opts),
            useGetCategorySpecificationsQuery: (_a, opts) => skipCheck(opts),
            useGetUOMsQuery: (_a, opts) => skipCheck(opts),
            useGetFilterGradesQuery: (_a, opts) => skipCheck(opts),
            useGetSpecificationsQuery: (_a, opts) => skipCheck(opts),
            useLazyLookupFaceVelocityQuery: () => [() => ({ unwrap: async () => ({}) }), { isFetching: false }],
          };
        }
        if (id === "../../features/stores/storesApi") {
          return {
            useGetBinsQuery: (_a, opts) => { if (!opts?.skip) forbiddenItemEndpointCalled = true; return { data: null, isLoading: false }; },
          };
        }
        if (id === "../../components/ui/Modal") return uiStubs.Modal;
        if (id === "../../components/ui/Button") return uiStubs.Button;
        if (id === "../../components/ui/Alert") return uiStubs.Alert;
        if (id === "../../components/ui/FormField") return { FormField: uiStubs.FormField, Input: uiStubs.Input, Select: uiStubs.Select };
        if (id === "../../utils/filterCfmHelper") return cfmMod.exports;
        if (id === "../../utils/itemListingFilters") return listingHelpers;
        if (id === "../../utils/rawMaterialPriceHelper") {
          return {
            RAW_MATERIAL_CURRENCY_OPTIONS: [{ code: "INR", symbol: "₹", label: "INR (₹)" }, { code: "USD", symbol: "$", label: "USD ($)" }],
            formatPriceApprovalStatus: () => ({ key: "NOT_SUBMITTED", label: "Not Approved" }),
            formatRawMaterialAmount: (v) => String(v ?? "—"),
            resolveCatalogPriceDisplay: () => ({ hasApprovedPrice: false, statusLabel: "Not Approved" }),
          };
        }
        if (id === "../../components/drawing/DrawingSelector") return () => null;
        if (id === "../../components/items/DuplicateItemConfirmModal") return () => null;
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

    const listMod = { exports: {} };
    vm.runInNewContext(cList.code, {
      module: listMod,
      exports: listMod.exports,
      setTimeout,
      clearTimeout,
      require: (id) => {
        if (id === "react") return { ...hooks.React, default: hooks.React };
        if (id === "../../features/products/productsApi") {
          return {
            useGetRawMaterialsQuery: () => ({
              isLoading: false,
              isFetching: false,
              refetch: () => {},
              data: {
                items: [
                  { _id: "rm1", itemCode: "ITM-0001", itemName: "Steel Roll", status: "active" },
                  { _id: "rm2", itemCode: "ITEM-000012", itemName: "SS Pipe", itemCategory: { categoryCode: "SS PIPE", categoryName: "SS Pipe" }, status: "active" },
                ],
                total: 2,
                totalPages: 1,
              },
            }),
            useGetRawMaterialFormDataQuery: () => ({ data: { uoms: [] } }),
            useSubmitRawMaterialPriceMutation: () => [async () => ({}), { isLoading: false }],
          };
        }
        if (id === "../../context/AuthContext") return { useAuth: () => ({ hasPermission: (p) => p === "RAW_MATERIAL_CREATE" }) };
        if (id === "../../components/ui/PageHeader") return uiStubs.PageHeader;
        if (id === "../../components/ui/DataTable") return uiStubs.DataTable;
        if (id === "../../components/ui/Button") return uiStubs.Button;
        if (id === "../../components/ui/StatusBadge") return uiStubs.StatusBadge;
        if (id === "../../components/ui/Alert") return uiStubs.Alert;
        if (id === "../../utils/itemListingFilters") return listingHelpers;
        if (id === "../../components/ui/Modal") return uiStubs.Modal;
        if (id === "../../components/ui/FormField") return { FormField: uiStubs.FormField, Input: uiStubs.Input, Select: uiStubs.Select };
        if (id === "./RawMaterialPriceHistoryModal") return () => null;
        if (id === "../../utils/rawMaterialPriceHelper") {
          return {
            RAW_MATERIAL_CURRENCY_OPTIONS: [{ code: "INR", symbol: "₹", label: "INR (₹)" }, { code: "USD", symbol: "$", label: "USD ($)" }],
            formatRawMaterialAmount: (v) => String(v ?? "—"),
            resolveCatalogPriceDisplay: () => ({ hasApprovedPrice: false, statusLabel: "Not Approved" }),
          };
        }
        if (id === "../items/ItemFormModal") return modalMod.exports.default;
        if (id === "lucide-react") return icons;
        throw new Error(`Unexpected RawMaterialList import: ${id}`);
      },
    });

    const RawMaterialList = listMod.exports.default;
    hooks.reset();
    let tree = RawMaterialList({});
    assert.ok(textContent(tree).includes("Add Raw Material"));
    assert.ok(textContent(tree).includes("SS-PIPE-000012"), "RawMaterialList must render category-prefixed Item Code");

    // Click Add Raw Material button -> opens ItemFormModal in rawMaterialOnly mode directly on Raw Material Details (skipping Filter/Coil/AHU Step 1)
    collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Add Raw Material"))[0].props.onClick();
    hooks.reset();
    tree = RawMaterialList({});
    hooks.reset();
    tree = RawMaterialList({});

    const modalEl = collectNodes(tree, (n) => n.props?.["data-modal"] === "Add Raw Material")[0];
    assert.ok(modalEl);
    const modalText = textContent(modalEl);
    assert.ok(modalText.includes("Raw Material Details"));
    assert.equal(modalText.includes("Filter Construction"), false);
    assert.equal(forbiddenItemEndpointCalled, false, "General Item Master / Filter Grade / Bin APIs must remain skipped");
  });
});
