import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";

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

describe("Employee Tracking & Commercial Sales Enquiry UI - Frontend", () => {
  test("RBAC checkUserPermission & ProtectedRoute enforce employee_tracking.view without leaking HR permissions", async () => {
    const unauthorizedUser = {
      id: "u1",
      roles: [{ roleName: "Staff", permissions: [{ permissionCode: "EMPLOYEE_VIEW" }, { permissionCode: "REQUIREMENT_VIEW" }] }],
      permissions: [],
    };
    const authorizedUser = {
      id: "u2",
      roles: [{ roleName: "Auditor", permissions: [{ permissionCode: "employee_tracking.view" }] }],
      permissions: [],
    };

    assert.equal(checkUserPermission(unauthorizedUser, "employee_tracking.view"), false);
    assert.equal(checkUserPermission(authorizedUser, "employee_tracking.view"), true);
    assert.equal(checkUserPermission(authorizedUser, "EMPLOYEE_VIEW"), false);

    const prSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/routes/ProtectedRoute.jsx"), "utf8");
    const compiled = await transform(prSrc, { loader: "jsx", format: "cjs", jsx: "transform", jsxFactory: "React.createElement", jsxFragment: "React.Fragment" });

    let currentAuth = { isAuthenticated: true, loading: false, isAdmin: false, hasPermission: (p) => checkUserPermission(unauthorizedUser, p) };
    const hooks = createHooks();
    const icons = new Proxy({}, { get: (_t, p) => (props) => hooks.React.createElement("svg", { "data-icon": p, ...props }) });
    const mod = { exports: {} };
    vm.runInNewContext(compiled.code, {
      module: mod,
      exports: mod.exports,
      window: { history: { back() {} } },
      require: (id) => {
        if (id === "react") return { ...hooks.React, default: hooks.React };
        if (id === "react-router-dom") {
          return {
            Navigate: ({ to }) => hooks.React.createElement("div", { "data-navigate": to }),
            Outlet: () => hooks.React.createElement("div", { "data-outlet": "ALLOWED_ROUTE" }, "ALLOWED_ROUTE"),
          };
        }
        if (id === "../context/AuthContext") return { useAuth: () => currentAuth };
        if (id === "lucide-react") return icons;
        throw new Error(`Unexpected import: ${id}`);
      },
    });

    const ProtectedRoute = mod.exports.default;
    const deniedTree = ProtectedRoute({ requiredPermission: "employee_tracking.view" });
    assert.ok(textContent(deniedTree).includes("Access Denied"));
    assert.ok(textContent(deniedTree).includes("employee_tracking.view"));

    currentAuth = { isAuthenticated: true, loading: false, isAdmin: false, hasPermission: (p) => checkUserPermission(authorizedUser, p) };
    const allowedTree = ProtectedRoute({ requiredPermission: "employee_tracking.view" });
    assert.ok(textContent(allowedTree).includes("ALLOWED_ROUTE"));
  });

  test("Sidebar visibility hides Employee Tracking when revoked and displays link when employee_tracking.view is granted", async () => {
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

    let activePerms = [];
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
            useAuth: () => ({
              user: { username: "emp1", employee: { employeeCode: "EMP001", fullName: "Alice" } },
              logout: () => {},
              isAdmin: false,
              hasPermission: (perm) => activePerms.includes(perm),
            }),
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
            selectSidebarExpandedGroups: () => ({}),
            selectMobileSidebarOpen: () => false,
            selectSearchModalOpen: () => false,
            selectSearchQuery: () => "",
          };
        }
        if (id === "../utils/sidebarHover") return hoverMod.exports;
        if (id === "lucide-react") return icons;
        throw new Error(`Unexpected MainLayout import: ${id}`);
      },
    });

    const MainLayout = layoutMod.exports.default;
    hooks.reset();
    const hiddenTree = MainLayout({});
    assert.equal(collectNodes(hiddenTree, (n) => n.type === "a" && n.props.href === "/employee-tracking").length, 0);

    activePerms = ["employee_tracking.view"];
    hooks.reset();
    const visibleTree = MainLayout({});
    assert.equal(collectNodes(visibleTree, (n) => n.type === "a" && n.props.href === "/employee-tracking").length, 1);
  });

  test("RequirementFormModal auto-populates & locks Employee Code for authenticated user", async () => {
    const reqSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/requirements/RequirementFormModal.jsx"), "utf8");
    const reqConstSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/requirements/components/requirementFormConstants.js"), "utf8");
    const cfmSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/utils/filterCfmHelper.js"), "utf8");
    const [cReq, cReqConst, cCfm] = await Promise.all([
      transform(reqSrc, { loader: "jsx", format: "cjs", jsx: "transform", jsxFactory: "React.createElement", jsxFragment: "React.Fragment" }),
      transform(reqConstSrc, { loader: "js", format: "cjs" }),
      transform(cfmSrc, { loader: "js", format: "cjs" }),
    ]);
    const reqConstMod = { exports: {} };
    vm.runInNewContext(cReqConst.code, { module: reqConstMod, exports: reqConstMod.exports });
    const cfmMod = { exports: {} };
    vm.runInNewContext(cCfm.code, { module: cfmMod, exports: cfmMod.exports });

    const reqHooks = createHooks();
    const icons = new Proxy({}, { get: (_t, p) => (props) => reqHooks.React.createElement("svg", { "data-icon": p, ...props }) });
    const uiStubs = {
      Button: ({ children, ...p }) => reqHooks.React.createElement("button", p, children),
      Alert: ({ message }) => reqHooks.React.createElement("div", {}, message),
      FormField: ({ label, children }) => reqHooks.React.createElement("div", { "data-field": label }, children),
      Input: (p) => reqHooks.React.createElement("input", p),
      Select: ({ children, ...p }) => reqHooks.React.createElement("select", p, children),
      Textarea: (p) => reqHooks.React.createElement("textarea", p),
    };

    const reqMod = { exports: {} };
    vm.runInNewContext(cReq.code, {
      module: reqMod,
      exports: reqMod.exports,
      require: (id) => {
        if (id === "react") return { ...reqHooks.React, default: reqHooks.React };
        if (id === "../../context/AuthContext") {
          return { useAuth: () => ({ user: { id: "u1", employee: { _id: "emp-a", employeeCode: "EMP007", fullName: "Neha Patil" } }, isAdmin: false, hasPermission: () => true }) };
        }
        if (id === "../../features/requirements/requirementsApi") return { useCreateRequirementMutation: () => [() => ({ unwrap: async () => ({}) })], useUpdateRequirementMutation: () => [() => ({ unwrap: async () => ({}) })] };
        if (id === "../../features/masterData/masterDataApi") return { useGetClientsQuery: () => ({ data: { clients: [] } }), useGetItemCategoriesQuery: () => ({ data: { itemCategories: [] } }), useGetUOMsQuery: () => ({ data: { uoms: [] } }), useGetFlangeDesignsQuery: () => ({ data: { flangeDesigns: [] } }), useGetFilterGradesQuery: () => ({ data: { filterGrades: [] } }) };
        if (id === "../../features/employees/employeesApi") return { useGetEmployeesQuery: () => ({ data: { employees: [{ _id: "emp-a", employeeCode: "EMP007", fullName: "Neha Patil", status: "active" }] } }) };
        if (id === "../../features/products/productsApi") return { useGetItemsQuery: () => ({ data: { items: [] }, refetch: () => {} }) };
        if (id === "../../features/drawingMaster/drawingMasterApi") return { useGetHoleConfigurationsQuery: () => ({ data: { options: [] } }) };
        if (id === "../../components/drawing/DrawingSelector") return () => reqHooks.React.createElement("div", {});
        if (id === "../items/ItemFormModal") return () => null;
        if (id === "../../utils/filterCfmHelper") return cfmMod.exports;
        if (id === "./components/requirementFormConstants") return reqConstMod.exports;
        if (id === "../../components/ui/Modal") return ({ isOpen, children, footer }) => (isOpen ? reqHooks.React.createElement("div", {}, children, footer) : null);
        if (id === "../../components/ui/Button") return uiStubs.Button;
        if (id === "../../components/ui/Alert") return uiStubs.Alert;
        if (id === "../../components/ui/FormField") return { FormField: uiStubs.FormField, Input: uiStubs.Input, Select: uiStubs.Select, Textarea: uiStubs.Textarea };
        if (id === "lucide-react") return icons;
        throw new Error(`Unexpected RequirementFormModal import: ${id}`);
      },
    });
    reqHooks.reset();
    let reqTree = reqMod.exports.default({ isOpen: true, onClose: () => {}, onSuccess: () => {} });
    reqHooks.reset();
    reqTree = reqMod.exports.default({ isOpen: true, onClose: () => {}, onSuccess: () => {} });
    const spSelect = collectNodes(reqTree, (n) => n.type === "select" && n.props.name === "salesPerson")[0];
    assert.ok(spSelect);
    assert.equal(spSelect.props.value, "emp-a");
    assert.equal(spSelect.props.disabled, true);
  });

  test("EmployeeTrackingList renders Won/Completed summary cards & columns and navigates View Details to /requirements", async () => {
    assert.equal(
      fs.existsSync(path.join(FRONTEND_ROOT, "src/pages/employee-tracking/EmployeeActivityModal.jsx")),
      false,
      "Redundant EmployeeActivityModal.jsx should be removed"
    );

    const listSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/employee-tracking/EmployeeTrackingList.jsx"), "utf8");
    const cList = await transform(listSrc, {
      loader: "jsx",
      format: "cjs",
      jsx: "transform",
      jsxFactory: "React.createElement",
      jsxFragment: "React.Fragment",
    });

    const hooks = createHooks();
    const icons = new Proxy({}, { get: (_t, p) => (props) => hooks.React.createElement("svg", { "data-icon": p, ...props }) });
    let capturedColumns = [];
    const navigatedUrls = [];
    const uiStubs = {
      PageHeader: ({ title }) => hooks.React.createElement("h1", {}, title),
      Button: ({ children, onClick, ...p }) => hooks.React.createElement("button", { onClick, ...p }, children),
      DataTable: ({ columns, data, pagination }) => {
        capturedColumns = columns;
        return hooks.React.createElement(
          "div",
          { "data-table": "true", "data-total": pagination?.totalRecords },
          ...(data || []).map((row) => hooks.React.createElement(
            "div",
            { key: row.employeeId },
            ...columns.map((c) => (c.render ? c.render(row[c.key], row) : row[c.key]))
          ))
        );
      },
    };

    const listMod = { exports: {} };
    vm.runInNewContext(cList.code, {
      module: listMod,
      exports: listMod.exports,
      URLSearchParams,
      require: (id) => {
        if (id === "react") return { ...hooks.React, default: hooks.React };
        if (id === "react-router-dom") return { useNavigate: () => (url) => navigatedUrls.push(url) };
        if (id === "../../components/ui/PageHeader") return uiStubs.PageHeader;
        if (id === "../../components/ui/DataTable") return uiStubs.DataTable;
        if (id === "../../components/ui/Button") return uiStubs.Button;
        if (id === "../../features/employeeTracking/employeeTrackingApi") {
          return {
            useGetEmployeeTrackingSummaryQuery: () => ({
              isLoading: false,
              isFetching: false,
              refetch: () => {},
              data: {
                summary: { totalEmployees: 2, totalEnquiries: 5, totalWonEnquiries: 2, totalCompletedEnquiries: 1 },
                employeeOptions: [{ _id: "e1", employeeCode: "EMP001", fullName: "Alice Sharma" }],
                employees: [
                  {
                    employeeId: "e1",
                    employeeCode: "EMP001",
                    employeeName: "Alice Sharma",
                    totalEnquiries: 4,
                    wonEnquiries: 2,
                    completedEnquiries: 1,
                    lastActivity: "2026-12-10T11:00:00Z",
                  },
                ],
                pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
              },
            }),
          };
        }
        if (id === "lucide-react") return icons;
        throw new Error(`Unexpected EmployeeTrackingList import: ${id}`);
      },
    });

    const EmployeeTrackingList = listMod.exports.default;
    hooks.reset();
    let tree = EmployeeTrackingList({});
    const listText = textContent(tree);

    assert.ok(listText.includes("Total Employees"));
    assert.ok(listText.includes("Total Enquiries Created"));
    assert.ok(listText.includes("Total Won Enquiries"));
    assert.ok(listText.includes("Total Completed Enquiries"));
    assert.equal(listText.includes("Total Requirements Created"), false);
    assert.equal(listText.includes("Total Activities"), false);

    assert.deepEqual(
      [...capturedColumns.map((c) => c.header)],
      ["Employee Code", "Employee Name", "Total Enquiries Created", "Won Enquiries", "Completed Enquiries", "Last Activity", "Action"]
    );

    // Select status="won" and date filters, then click View Details -> navigates to /requirements with filters
    const statusSelect = collectNodes(tree, (n) => n.type === "select" && n.props.name === "trackingStatus")[0];
    assert.ok(statusSelect);
    statusSelect.props.onChange({ target: { value: "won" } });
    const fromInput = collectNodes(tree, (n) => n.type === "input" && n.props.name === "trackingFromDate")[0];
    fromInput.props.onChange({ target: { value: "2026-12-01" } });

    hooks.reset();
    tree = EmployeeTrackingList({});
    collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("View Details"))[0].props.onClick();
    assert.equal(navigatedUrls.length, 1);
    assert.equal(
      navigatedUrls[0],
      "/requirements?employeeId=e1&employeeCode=EMP001&employeeName=Alice+Sharma&status=won&fromDate=2026-12-01"
    );
  });

  test("RequirementList consumes Employee Tracking URL params, shows Employee & Created Date columns, and opens RequirementDetailModal", async () => {
    const reqListSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/requirements/RequirementList.jsx"), "utf8");
    const cReqList = await transform(reqListSrc, {
      loader: "jsx",
      format: "cjs",
      jsx: "transform",
      jsxFactory: "React.createElement",
      jsxFragment: "React.Fragment",
    });

    const hooks = createHooks();
    const icons = new Proxy({}, { get: (_t, p) => (props) => hooks.React.createElement("svg", { "data-icon": p, ...props }) });
    let capturedQueryArgs = null;
    let capturedColumns = [];
    let currentSearchParams = new URLSearchParams("employeeId=e1&employeeCode=EMP001&employeeName=Alice+Sharma&status=won&fromDate=2026-12-01");

    const uiStubs = {
      PageHeader: ({ title }) => hooks.React.createElement("h1", {}, title),
      Button: ({ children, onClick, ...p }) => hooks.React.createElement("button", { onClick, ...p }, children),
      StatusBadge: ({ label, status }) => hooks.React.createElement("span", {}, label || status),
      Alert: ({ message }) => hooks.React.createElement("div", {}, message),
      Input: (p) => hooks.React.createElement("input", p),
      Select: ({ children, ...p }) => hooks.React.createElement("select", p, children),
      AsyncSelect: (p) => hooks.React.createElement("input", p),
      DataTable: ({ columns, data }) => {
        capturedColumns = columns;
        return hooks.React.createElement(
          "div",
          { "data-req-table": "true" },
          ...(data || []).map((row) => hooks.React.createElement(
            "div",
            { key: row._id },
            ...columns.map((c) => (c.render ? c.render(row[c.key], row) : row[c.key]))
          ))
        );
      },
    };

    const reqListMod = { exports: {} };
    vm.runInNewContext(cReqList.code, {
      module: reqListMod,
      exports: reqListMod.exports,
      URLSearchParams,
      require: (id) => {
        if (id === "react") return { ...hooks.React, default: hooks.React };
        if (id === "react-router-dom") {
          return {
            useSearchParams: () => [currentSearchParams, (next) => { currentSearchParams = new URLSearchParams(next); }],
            useNavigate: () => () => {},
          };
        }
        if (id === "../../features/requirements/requirementsApi") {
          return {
            useGetRequirementsQuery: (args) => {
              capturedQueryArgs = args;
              return {
                isLoading: false,
                error: null,
                refetch: () => {},
                data: {
                  requirements: [
                    {
                      _id: "r1",
                      requirementNo: "REQ-000102",
                      requirementDate: "2026-12-10T00:00:00Z",
                      createdAt: "2026-12-10T10:00:00Z",
                      type: "product",
                      status: "quoted",
                      isWon: true,
                      isCompleted: false,
                      employeeCode: "EMP001",
                      employeeName: "Alice Sharma",
                      client: { _id: "c1", companyName: "CleanRoom Pharma" },
                    },
                    {
                      _id: "r2",
                      requirementNo: "REQ-000103",
                      requirementDate: "2026-12-10T00:00:00Z",
                      createdAt: "2026-12-10T12:00:00Z",
                      type: "product",
                      status: "won",
                      isWon: false,
                      isCompleted: true,
                      employeeCode: "",
                      employeeName: "",
                      client: { _id: "c1", companyName: "Legacy Sterile" },
                    },
                  ],
                },
              };
            },
          };
        }
        if (id === "../../features/masterData/masterDataApi") return { useGetClientsQuery: () => ({ data: { clients: [] }, isLoading: false }) };
        if (id === "../../context/AuthContext") return { useAuth: () => ({ hasPermission: () => true }) };
        if (id === "../../components/ui/PageHeader") return uiStubs.PageHeader;
        if (id === "../../components/ui/DataTable") return uiStubs.DataTable;
        if (id === "../../components/ui/Button") return uiStubs.Button;
        if (id === "../../components/ui/StatusBadge") return uiStubs.StatusBadge;
        if (id === "../../components/ui/Alert") return uiStubs.Alert;
        if (id === "../../components/ui/FormField") return { Input: uiStubs.Input, Select: uiStubs.Select, AsyncSelect: uiStubs.AsyncSelect };
        if (id === "./RequirementFormModal") return () => null;
        if (id === "./RequirementDetailModal") return ({ isOpen, requirement }) => (isOpen ? hooks.React.createElement("div", { "data-req-detail-modal": requirement?.requirementNo }, requirement?.requirementNo) : null);
        if (id === "../quotations/QuotationFormModal") return () => null;
        if (id === "../quotations/QuotationDetailModal") return () => null;
        if (id === "../quotations/QuotationAmendmentModal") return () => null;
        if (id === "lucide-react") return icons;
        throw new Error(`Unexpected RequirementList import: ${id}`);
      },
    });

    const RequirementList = reqListMod.exports.default;
    hooks.reset();
    let tree = RequirementList({});

    assert.deepEqual(
      JSON.parse(JSON.stringify(capturedQueryArgs)),
      { employeeId: "e1", fromDate: "2026-12-01", status: "won" }
    );
    assert.ok(capturedColumns.some((c) => c.key === "employee" && c.header === "Employee"));
    assert.ok(capturedColumns.some((c) => c.key === "createdAt" && c.header === "Created Date"));

    const pageText = textContent(tree);
    assert.ok(pageText.includes("Employee Tracking Filter:"));
    assert.ok(pageText.includes("EMP001 — Alice Sharma"));
    assert.ok(pageText.includes("REQ-000102"));
    // Mutually exclusive: r2 has isCompleted: true so status="won" must exclude it
    assert.equal(pageText.includes("REQ-000103"), false);

    // Click View opens existing RequirementDetailModal
    collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("View"))[0].props.onClick();
    hooks.reset();
    tree = RequirementList({});
    const detailModal = collectNodes(tree, (n) => n.props?.["data-req-detail-modal"] === "REQ-000102")[0];
    assert.ok(detailModal);
  });
});
