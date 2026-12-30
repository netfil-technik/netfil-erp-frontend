import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";

import {
  AHU_DETAIL_KINDS,
  getDetailKindForComponentCode,
  isFilterComponentCode,
  isStrictFilterItemCompatible,
  formatSkinSpecLabel,
  extractApiErrorMessage,
} from "../../src/pages/ahu/ahuConstants.js";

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
  if (Array.isArray(node)) {
    return node.map(textContent).join(" ");
  }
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

async function compileJsx(relPath, customRequire, globals = {}) {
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
    setTimeout,
    clearTimeout,
    ...globals,
    require: customRequire,
  });
  return mod.exports.default || mod.exports;
}

describe("AHU Module - Frontend Unit & Integration Tests", () => {
  test("ahuConstants enforces strict filter classification, Magnehelic unavailability, and error formatting", () => {
    assert.equal(getDetailKindForComponentCode("BLOWER"), AHU_DETAIL_KINDS.BLOWER);
    assert.equal(getDetailKindForComponentCode("REGENERATION_BLOWER"), AHU_DETAIL_KINDS.BLOWER);
    assert.equal(getDetailKindForComponentCode("MOTOR"), AHU_DETAIL_KINDS.MOTOR);
    assert.equal(getDetailKindForComponentCode("REGENERATION_MOTOR"), AHU_DETAIL_KINDS.MOTOR);
    assert.equal(getDetailKindForComponentCode("ELECTRIC_HEATER"), AHU_DETAIL_KINDS.ELECTRIC_HEATER);
    assert.equal(getDetailKindForComponentCode("PRE_FILTER"), AHU_DETAIL_KINDS.FILTER);
    assert.equal(getDetailKindForComponentCode("FINE_FILTER"), AHU_DETAIL_KINDS.FILTER);
    assert.equal(getDetailKindForComponentCode("HEPA_FILTER"), AHU_DETAIL_KINDS.FILTER);
    assert.equal(getDetailKindForComponentCode("MAGNEHELIC"), null);

    assert.equal(isFilterComponentCode("PRE_FILTER"), true);
    assert.equal(isFilterComponentCode("MAGNEHELIC"), false);

    const preItem = { productType: "FILTER", status: "active", resolvedFilterCategory: "PRE_FILTER" };
    const fineItem = { productType: "FILTER", status: "active", resolvedFilterCategory: "FINE_FILTER" };
    const hepaItem = { productType: "FILTER", status: "active", resolvedFilterCategory: "HEPA_FILTER" };
    const preOrFineItem = { productType: "FILTER", status: "active", resolvedFilterCategory: "PRE_OR_FINE" };
    const unclassifiedItem = { productType: "FILTER", status: "active", resolvedFilterCategory: "UNCLASSIFIED" };
    const inactivePre = { productType: "FILTER", status: "inactive", resolvedFilterCategory: "PRE_FILTER" };
    const nonFilter = { productType: "RAW_ITEM", status: "active", resolvedFilterCategory: "PRE_FILTER" };

    // Strict Pre Filter validation
    assert.equal(isStrictFilterItemCompatible(preItem, "PRE_FILTER"), true);
    assert.equal(isStrictFilterItemCompatible(preOrFineItem, "PRE_FILTER"), true);
    assert.equal(isStrictFilterItemCompatible(fineItem, "PRE_FILTER"), false);
    assert.equal(isStrictFilterItemCompatible(hepaItem, "PRE_FILTER"), false);
    assert.equal(isStrictFilterItemCompatible(unclassifiedItem, "PRE_FILTER"), false);
    assert.equal(isStrictFilterItemCompatible(inactivePre, "PRE_FILTER"), false);
    assert.equal(isStrictFilterItemCompatible(nonFilter, "PRE_FILTER"), false);

    // Strict Fine Filter validation
    assert.equal(isStrictFilterItemCompatible(fineItem, "FINE_FILTER"), true);
    assert.equal(isStrictFilterItemCompatible(preOrFineItem, "FINE_FILTER"), true);
    assert.equal(isStrictFilterItemCompatible(preItem, "FINE_FILTER"), false);
    assert.equal(isStrictFilterItemCompatible(hepaItem, "FINE_FILTER"), false);
    assert.equal(isStrictFilterItemCompatible(unclassifiedItem, "FINE_FILTER"), false);

    // Strict HEPA Filter validation
    assert.equal(isStrictFilterItemCompatible(hepaItem, "HEPA_FILTER"), true);
    assert.equal(isStrictFilterItemCompatible(preItem, "HEPA_FILTER"), false);
    assert.equal(isStrictFilterItemCompatible(fineItem, "HEPA_FILTER"), false);
    assert.equal(isStrictFilterItemCompatible(unclassifiedItem, "HEPA_FILTER"), false);

    assert.equal(
      formatSkinSpecLabel({ thickness: 0.8, thicknessUnit: "mm", material: "GI PP" }),
      "0.8 mm GI PP"
    );
    assert.equal(
      extractApiErrorMessage({ status: 403, data: { message: "Forbidden action" } }),
      "Forbidden action"
    );
  });

  test("Sidebar & ProtectedRoute enforce AHU_VIEW and AHU_COMPONENT_VIEW permissions cleanly", async () => {
    const hoverSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/utils/sidebarHover.js"), "utf8");
    const compiledHover = await transform(hoverSrc, { loader: "js", format: "cjs" });
    const hoverMod = { exports: {} };
    vm.runInNewContext(compiledHover.code, { module: hoverMod, exports: hoverMod.exports });

    const dispatchedActions = [];
    const hooks = createHooks();
    let currentUser = {
      id: "u1",
      roles: [{ roleName: "Viewer", permissions: [{ permissionCode: "ITEM_VIEW" }] }],
      permissions: [],
    };

    const MainLayout = await compileJsx(
      "src/layouts/MainLayout.jsx",
      (id) => {
        if (id === "react") return { ...hooks.React, default: hooks.React };
        if (id === "react-router-dom") {
          return {
            Outlet: () => hooks.React.createElement("main", {}, "PAGE"),
            NavLink: ({ to, children, onClick, ...rest }) =>
              hooks.React.createElement(
                "a",
                { href: to, onClick, ...rest },
                typeof children === "function" ? children({ isActive: false }) : children
              ),
            useNavigate: () => () => { },
            useLocation: () => ({ pathname: "/ahus" }),
          };
        }
        if (id === "../context/AuthContext") {
          return {
            useAuth: () => ({
              user: currentUser,
              logout: () => { },
              hasPermission: (p) => checkUserPermission(currentUser, p),
              isAdmin: checkUserPermission(currentUser, "ADMIN_ONLY_CHECK") && false,
            }),
          };
        }
        if (id === "../app/hooks") {
          return {
            useAppDispatch: () => (action) => dispatchedActions.push(action),
            useAppSelector: (sel) => sel,
          };
        }
        if (id === "../features/ui/uiSlice") {
          return {
            toggleSidebar: () => ({ type: "ui/toggleSidebar" }),
            setSidebarCollapsed: () => ({ type: "ui/setSidebarCollapsed" }),
            toggleMobileSidebar: () => ({ type: "ui/toggleMobileSidebar" }),
            setMobileSidebarOpen: () => ({ type: "ui/setMobileSidebarOpen" }),
            toggleNavGroup: (groupId) => ({ type: "ui/toggleNavGroup", payload: groupId }),
            setNavGroups: (groups) => ({ type: "ui/setNavGroups", payload: groups }),
            setSearchModalOpen: () => ({}),
            setSearchQuery: () => ({}),
            selectSidebarCollapsed: false,
            selectSidebarExpandedGroups: { "master-module": true, "ahu-master": true },
            selectMobileSidebarOpen: false,
            selectSearchModalOpen: false,
            selectSearchQuery: "",
          };
        }
        if (id === "../utils/sidebarHover") return hoverMod.exports;
        if (id === "../constants/certificateTypes") return { CERTIFICATE_TYPES: [], CERTIFICATE_TYPE_BY_SLUG: new Map() };
        if (id === "lucide-react") return iconStub;
        throw new Error(`Unexpected MainLayout import: ${id}`);
      },
      {
        window: {
          addEventListener() { },
          removeEventListener() { },
          matchMedia: () => ({ addEventListener() { }, removeEventListener() { } }),
          innerWidth: 1280,
        },
        document: { addEventListener() { }, removeEventListener() { }, elementFromPoint: () => null },
      }
    );

    // 1. User without AHU permissions sees /items, and no separate AHU sidebar links
    hooks.reset();
    let tree = MainLayout({});
    let sidebar = collectNodes(tree, (n) => n.type === "aside")[0];
    let links = collectNodes(sidebar, (n) => n.type === "a").map((a) => a.props.href);
    assert.equal(links.includes("/items"), true);
    assert.equal(links.includes("/ahus"), false);
    assert.equal(links.includes("/ahu-components"), false);
    assert.equal(textContent(sidebar).includes("AHU Master"), false);
    assert.equal(textContent(sidebar).includes("AHU Components"), false);

    // 2. Users with AHU_VIEW and AHU_COMPONENT_VIEW see AHU Master (/ahus) with AHU Components (/ahu-components) as its only subchild
    currentUser = {
      id: "u2",
      roles: [
        {
          roleName: "AhuEngineer",
          permissions: [{ permissionCode: "AHU_VIEW" }, { permissionCode: "AHU_COMPONENT_VIEW" }, { permissionCode: "ITEM_VIEW" }],
        },
      ],
      permissions: [],
    };
    hooks.reset();
    tree = MainLayout({});
    sidebar = collectNodes(tree, (n) => n.type === "aside")[0];
    links = collectNodes(sidebar, (n) => n.type === "a").map((a) => a.props.href);
    assert.equal(links.includes("/items"), true);
    assert.equal(links.includes("/ahus"), true);
    assert.equal(links.includes("/ahu-components"), true);
    assert.equal(textContent(sidebar).includes("AHU Master"), true);
    assert.equal(textContent(sidebar).includes("AHU Components"), true);
    const ahuMasterLink = collectNodes(sidebar, (n) => n.type === "a" && n.props?.href === "/ahus")[0];
    assert.ok(ahuMasterLink, "Expected AHU Master link");
    dispatchedActions.length = 0;
    let defaultPrevented = false;
    ahuMasterLink.props.onClick({ preventDefault: () => { defaultPrevented = true; } });
    assert.equal(defaultPrevented, true);
    assert.deepEqual(dispatchedActions, [{ type: "ui/toggleNavGroup", payload: "ahu-master" }]);

    // 2b. User with only AHU_COMPONENT_VIEW sees AHU Components under AHU Master group toggle, without /ahus link
    currentUser = {
      id: "u2b",
      roles: [
        {
          roleName: "ComponentEngineer",
          permissions: [{ permissionCode: "AHU_COMPONENT_VIEW" }],
        },
      ],
      permissions: [],
    };
    hooks.reset();
    tree = MainLayout({});
    sidebar = collectNodes(tree, (n) => n.type === "aside")[0];
    links = collectNodes(sidebar, (n) => n.type === "a").map((a) => a.props.href);
    assert.equal(links.includes("/ahus"), false);
    assert.equal(links.includes("/ahu-components"), true);
    assert.equal(textContent(sidebar).includes("AHU Components"), true);

    // 3. ProtectedRoute checks remain enforced for /ahus and /ahu-components
    currentUser = {
      id: "u3",
      roles: [{ roleName: "AhuEngineer", permissions: [{ permissionCode: "AHU_VIEW" }] }],
      permissions: [],
    };

    // 4. ProtectedRoute checks
    const ProtectedRoute = await compileJsx(
      "src/routes/ProtectedRoute.jsx",
      (id) => {
        if (id === "react") return { ...hooks.React, default: hooks.React };
        if (id === "react-router-dom") {
          return {
            Navigate: ({ to }) => hooks.React.createElement("div", { "data-navigate": to }),
            Outlet: () => hooks.React.createElement("div", { "data-outlet": "OK" }, "OK"),
          };
        }
        if (id === "../context/AuthContext") {
          return {
            useAuth: () => ({
              isAuthenticated: true,
              loading: false,
              isAdmin: false,
              hasPermission: (p) => checkUserPermission(currentUser, p),
            }),
          };
        }
        if (id === "lucide-react") return iconStub;
        throw new Error(`Unexpected ProtectedRoute import: ${id}`);
      },
      { window: { history: { back() { } } } }
    );

    // User with only AHU_VIEW allowed on /ahus and /ahu-components
    hooks.reset();
    const allowedAhu = ProtectedRoute({ requiredPermission: "AHU_VIEW" });
    assert.equal(textContent(allowedAhu).includes("OK"), true);

    // User without AHU_VIEW denied on /ahus
    currentUser = {
      id: "u4",
      roles: [{ roleName: "ComponentOnly", permissions: [{ permissionCode: "AHU_COMPONENT_VIEW" }] }],
      permissions: [],
    };
    hooks.reset();
    const deniedAhu = ProtectedRoute({ requiredPermission: "AHU_VIEW" });
    assert.equal(textContent(deniedAhu).includes("Access Denied"), true);
    hooks.reset();
    const allowedComp = ProtectedRoute({ requiredPermission: ["AHU_COMPONENT_VIEW", "AHU_VIEW"] });
    assert.equal(textContent(allowedComp).includes("OK"), true);
  });

  test("AhuFormModal two-step create validates Step 1 before Step 2, preserves data on Back, handles 409 conflicts, and keeps Edit mode single-step", async () => {
    const dispatchedActions = [];
    const hooks = createHooks();
    const createdPayloads = [];
    let shouldFailDuplicate = false;

    const ahuConstants = await import("../../src/pages/ahu/ahuConstants.js");
    const modalMock = ({ isOpen, children, footer, title }) =>
      isOpen ? hooks.React.createElement("div", { "data-modal-title": title }, children, footer) : null;
    const buttonMock = ({ children, onClick, ...p }) =>
      hooks.React.createElement("button", { onClick, ...p }, children);
    const alertMock = ({ message }) =>
      hooks.React.createElement("div", { "data-alert": "true" }, message);

    const compSectionMock = ({ draftComponents = [], onDraftComponentsChange, activeComponentsOverride = [] }) =>
      hooks.React.createElement(
        "div",
        { "data-testid": "mock-draft-component-section" },
        `ComponentSection:draft(${draftComponents.length})`,
        (activeComponentsOverride || []).map((c) =>
          hooks.React.createElement(
            "button",
            {
              key: c._id,
              type: "button",
              "aria-pressed": draftComponents.some((d) => String(d.componentId) === String(c._id)),
              onClick: () => {
                if (!onDraftComponentsChange) return;
                const exists = draftComponents.some((d) => String(d.componentId) === String(c._id));
                const next = exists
                  ? draftComponents.filter((d) => String(d.componentId) !== String(c._id))
                  : [...draftComponents, { componentId: String(c._id), component: c, technicalValues: {} }];
                onDraftComponentsChange(next);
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
        if (id === "./AhuCoilSection") {
          return () => hooks.React.createElement("div", { "data-testid": "mock-draft-coil-section" }, "CoilSectionDraft");
        }
        if (id === "./AhuTechnicalDetailForm") {
          return ({ assignment }) =>
            hooks.React.createElement(
              "div",
              { "data-testid": "mock-draft-tech-detail" },
              assignment?.component?.componentName || ""
            );
        }
        if (id === "../ahuConstants") return ahuConstants;
        if (id === "lucide-react") return iconStub;
        throw new Error(`Unexpected AhuConfigurationModal import: ${id}`);
      }
    );

    const AhuFormModal = await compileJsx("src/pages/ahu/AhuFormModal.jsx", (id) => {
      if (id === "react") return { ...hooks.React, default: hooks.React };
      if (id === "../../features/ahu/ahuApi") {
        return {
          useGetAhuMetaQuery: () => ({
            data: {
              meta: {
                ahuTypes: ahuConstants.AHU_TYPE_OPTIONS,
                constructionTypes: ahuConstants.AHU_CONSTRUCTION_TYPE_OPTIONS,
                insulationTypes: ahuConstants.AHU_INSULATION_TYPE_OPTIONS,
                standardSkinSpecifications: ahuConstants.STANDARD_SKIN_SPEC_PRESETS,
              },
            },
          }),
          useCreateAhuMutation: () => [
            (payload) => ({
              unwrap: async () => {
                if (shouldFailDuplicate) {
                  throw { status: 409, data: { message: "AHU 'Cleanroom AHU-1' already exists" } };
                }
                createdPayloads.push(payload);
                return { ahu: { _id: "ahu-1", ...payload } };
              },
            }),
          ],
          useUpdateAhuMutation: () => [() => ({ unwrap: async () => ({ ahu: {} }) })],
          useGetAhuComponentsQuery: () => ({
            isLoading: false,
            data: {
              components: [
                { _id: "comp-motor", componentCode: "MOTOR", componentName: "Motor", isActive: true },
                { _id: "comp-mag", componentCode: "MAGNEHELIC", componentName: "Magnehelic", isActive: true },
                { _id: "comp-blower", componentCode: "BLOWER", componentName: "Blower", isActive: true },
              ],
            },
          }),
        };
      }
      if (id === "../../features/masterData/masterDataApi") {
        return {
          useGetUOMsQuery: () => ({
            data: {
              uoms: [
                { _id: "uom-nos", uomCode: "NOS", uomName: "Numbers", status: "active" },
                { _id: "uom-old", uomCode: "OLD", uomName: "Inactive", status: "inactive" },
              ],
            },
            error: null,
          }),
        };
      }
      if (id === "../../features/products/productsApi") {
        return {
          useLazyGetItemsQuery: () => [() => ({ unwrap: async () => ({ items: [] }) })],
        };
      }
      if (id === "../../context/AuthContext") {
        return { useAuth: () => ({ hasPermission: () => true }) };
      }
      if (id === "../../components/ui/Modal") return modalMock;
      if (id === "../../components/ui/Button") return buttonMock;
      if (id === "../../components/ui/Alert") return alertMock;
      if (id === "../../components/ui/FormField") {
        return {
          FormField: ({ label, children }) => hooks.React.createElement("div", { "data-field": label }, children),
          Input: (p) => hooks.React.createElement("input", p),
          Select: ({ children, ...p }) => hooks.React.createElement("select", p, children),
          AsyncSelect: (p) => hooks.React.createElement("div", { "data-async-select": p.name }),
        };
      }
      if (id === "./ahuConstants") return ahuConstants;
      if (id === "./components/AhuComponentSection") {
        return ({ mode }) => hooks.React.createElement("div", { "data-component-mode": mode }, `ComponentSection:${mode}`);
      }
      if (id === "./components/AhuCoilSection") {
        return ({ mode }) => hooks.React.createElement("div", { "data-coil-mode": mode }, `CoilSection:${mode}`);
      }
      if (id === "./components/AhuConfigurationModal") return AhuConfigurationModal;
      if (id === "lucide-react") return iconStub;
      throw new Error(`Unexpected AhuFormModal import: ${id}`);
    });

    const render = (extraProps = {}) => {
      hooks.reset();
      return AhuFormModal({ isOpen: true, onClose: () => { }, onSuccess: () => { }, ...extraProps });
    };

    let tree = render();
    // Ensure Step 1 shows Next/Cancel only and hides Components & Coils
    assert.equal(collectNodes(tree, (n) => n.type === "button" && textContent(n) === "Next").length, 1);
    assert.equal(collectNodes(tree, (n) => n.type === "button" && textContent(n) === "Create AHU").length, 0);
    assert.equal(textContent(tree).includes("Magnehelic"), false);
    assert.equal(collectNodes(tree, (n) => n.props?.["data-testid"] === "mock-draft-coil-section").length, 0);

    // Ensure inactive UOM is excluded from options in create mode
    const options = collectNodes(tree, (n) => n.type === "option");
    const inactiveOpt = options.find((o) => o.props.value === "uom-old");
    assert.equal(inactiveOpt, undefined);

    // Fill name, UOM, negative CFM -> rejected on Next and stays on Step 1
    const nameInput = collectNodes(tree, (n) => n.type === "input" && n.props.name === "name")[0];
    nameInput.props.onChange({ target: { name: "name", value: "Cleanroom AHU-1" } });
    tree = render();

    const uomSelect = collectNodes(tree, (n) => n.type === "select" && n.props.name === "uom")[0];
    uomSelect.props.onChange({ target: { name: "uom", value: "uom-nos" } });
    tree = render();

    const cfmInput = collectNodes(tree, (n) => n.type === "input" && n.props.name === "cfm")[0];
    cfmInput.props.onChange({ target: { name: "cfm", value: "-50" } });
    tree = render();

    await collectNodes(tree, (n) => n.type === "button" && textContent(n) === "Next")[0].props.onClick({
      preventDefault() { },
    });
    tree = render();
    assert.equal(textContent(tree).includes("CFM cannot be negative"), true);
    assert.equal(collectNodes(tree, (n) => n.type === "button" && textContent(n) === "Next").length, 1);
    assert.equal(createdPayloads.length, 0);

    // Fix CFM and advance to Step 2 via Next (no AHU created yet)
    collectNodes(tree, (n) => n.type === "input" && n.props.name === "cfm")[0].props.onChange({
      target: { name: "cfm", value: "10000" },
    });
    tree = render();
    collectNodes(tree, (n) => n.type === "button" && textContent(n) === "Next")[0].props.onClick({
      preventDefault() { },
    });
    tree = render();
    assert.equal(createdPayloads.length, 0);
    assert.equal(collectNodes(tree, (n) => n.props?.["data-testid"] === "ahu-step2-components-section").length, 1);
    assert.equal(collectNodes(tree, (n) => n.props?.["data-testid"] === "ahu-step2-coils-section").length, 1);
    assert.equal(collectNodes(tree, (n) => n.type === "button" && textContent(n) === "Back").length, 1);
    assert.equal(collectNodes(tree, (n) => n.type === "button" && textContent(n) === "Create AHU").length, 1);

    // Select a component in Step 2, click Back, verify Step 1 preserves inputs, then Next keeps component selected
    collectNodes(tree, (n) => n.type === "button" && textContent(n) === "Blower")[0].props.onClick();
    tree = render();
    collectNodes(tree, (n) => n.type === "button" && textContent(n) === "Back")[0].props.onClick();
    tree = render();
    assert.equal(collectNodes(tree, (n) => n.type === "input" && n.props.name === "name")[0].props.value, "Cleanroom AHU-1");
    assert.equal(collectNodes(tree, (n) => n.type === "input" && n.props.name === "cfm")[0].props.value, "10000");
    collectNodes(tree, (n) => n.type === "button" && textContent(n) === "Next")[0].props.onClick({
      preventDefault() { },
    });
    tree = render();
    assert.equal(collectNodes(tree, (n) => n.type === "button" && textContent(n) === "Blower")[0].props["aria-pressed"], true);

    // Test 409 duplicate handling in Step 2 without losing state
    shouldFailDuplicate = true;
    await collectNodes(tree, (n) => n.type === "button" && textContent(n) === "Create AHU")[0].props.onClick({
      preventDefault() { },
    });
    tree = render();
    assert.equal(textContent(tree).includes("already exists"), true);
    assert.equal(createdPayloads.length, 0);

    // Successful create Double Skin
    shouldFailDuplicate = false;
    await collectNodes(tree, (n) => n.type === "button" && textContent(n) === "Create AHU")[0].props.onClick({
      preventDefault() { },
    });
    assert.equal(createdPayloads.length, 1);
    assert.equal(createdPayloads[0].constructionType, "DOUBLE_SKIN");
    assert.equal(createdPayloads[0].outerSkinSpecification.thickness, 0.8);
    assert.equal(createdPayloads[0].outerSkinSpecification.material, "GI PP");
    assert.equal(createdPayloads[0].innerSkinSpecification.material, "SS 304");
    assert.equal(createdPayloads[0].singleSkinSpecification, null);
    assert.deepEqual(JSON.parse(JSON.stringify(createdPayloads[0].componentAssignments)), [{ componentId: "comp-blower" }]);

    // Return via Back, switch to Single Skin, advance via Next and submit
    tree = render();
    collectNodes(tree, (n) => n.type === "button" && textContent(n) === "Back")[0].props.onClick();
    tree = render();
    collectNodes(tree, (n) => n.type === "select" && n.props.name === "constructionType")[0].props.onChange({
      target: { name: "constructionType", value: "SINGLE_SKIN" },
    });
    tree = render();
    collectNodes(tree, (n) => n.type === "button" && textContent(n) === "Next")[0].props.onClick({
      preventDefault() { },
    });
    tree = render();
    await collectNodes(tree, (n) => n.type === "button" && textContent(n) === "Create AHU")[0].props.onClick({
      preventDefault() { },
    });
    assert.equal(createdPayloads.length, 2);
    assert.equal(createdPayloads[1].constructionType, "SINGLE_SKIN");
    assert.equal(createdPayloads[1].singleSkinSpecification.thickness, 3);
    assert.equal(createdPayloads[1].singleSkinSpecification.material, "SS 304");
    assert.equal(createdPayloads[1].outerSkinSpecification, null);
    assert.equal(createdPayloads[1].innerSkinSpecification, null);

    // Edit mode remains single-step with Update AHU and persisted coil section
    const editHooks = createHooks();
    const editModal = await compileJsx("src/pages/ahu/AhuFormModal.jsx", (id) => {
      if (id === "react") return { ...editHooks.React, default: editHooks.React };
      if (id === "../../features/ahu/ahuApi") {
        return {
          useGetAhuMetaQuery: () => ({ data: { meta: null } }),
          useCreateAhuMutation: () => [() => ({ unwrap: async () => ({}) })],
          useUpdateAhuMutation: () => [() => ({ unwrap: async () => ({ ahu: {} }) })],
          useGetAhuComponentsQuery: () => ({ data: { components: [] } }),
        };
      }
      if (id === "../../features/masterData/masterDataApi") {
        return { useGetUOMsQuery: () => ({ data: { uoms: [{ _id: "uom-nos", uomCode: "NOS", status: "active" }] } }) };
      }
      if (id === "../../features/products/productsApi") {
        return { useLazyGetItemsQuery: () => [() => ({ unwrap: async () => ({ items: [] }) })] };
      }
      if (id === "../../context/AuthContext") return { useAuth: () => ({ hasPermission: () => true }) };
      if (id === "../../components/ui/Modal") return modalMock;
      if (id === "../../components/ui/Button") {
        return ({ children, onClick, ...p }) => editHooks.React.createElement("button", { onClick, ...p }, children);
      }
      if (id === "../../components/ui/Alert") return alertMock;
      if (id === "../../components/ui/FormField") {
        return {
          FormField: ({ children }) => editHooks.React.createElement("div", {}, children),
          Input: (p) => editHooks.React.createElement("input", p),
          Select: ({ children, ...p }) => editHooks.React.createElement("select", p, children),
          AsyncSelect: () => null,
        };
      }
      if (id === "./ahuConstants") return ahuConstants;
      if (id === "./components/AhuComponentSection") {
        return ({ mode }) => editHooks.React.createElement("div", { "data-component-mode": mode }, `ComponentSection:${mode}`);
      }
      if (id === "./components/AhuCoilSection") {
        return ({ mode }) => editHooks.React.createElement("div", { "data-coil-mode": mode }, `CoilSection:${mode}`);
      }
      if (id === "./components/AhuConfigurationModal") return AhuConfigurationModal;
      if (id === "lucide-react") return iconStub;
      throw new Error(`Unexpected AhuFormModal edit import: ${id}`);
    });
    editHooks.reset();
    const editTree = editModal({
      isOpen: true,
      onClose: () => {},
      onSuccess: () => {},
      ahu: { _id: "ahu-edit", name: "Existing AHU", uom: "uom-nos", componentAssignments: [], coilAssignments: [] },
    });
    assert.equal(collectNodes(editTree, (n) => n.type === "button" && textContent(n) === "Update AHU").length, 1);
    assert.equal(collectNodes(editTree, (n) => n.type === "button" && textContent(n) === "Next").length, 0);
    assert.equal(collectNodes(editTree, (n) => n.props?.["data-component-mode"] === "persisted").length, 1);
    assert.equal(collectNodes(editTree, (n) => n.props?.["data-coil-mode"] === "persisted").length, 1);
    // Persisted component & coil sections must sit outside <form> so AhuTechnicalDetailForm's inner <form> never nests
    const editFormNode = collectNodes(editTree, (n) => n.type === "form")[0];
    assert.equal(collectNodes(editFormNode, (n) => n.props?.["data-component-mode"] === "persisted").length, 0);
    assert.equal(collectNodes(editFormNode, (n) => n.props?.["data-coil-mode"] === "persisted").length, 0);
  });

  test("AhuTechnicalDetailForm integrates Filter Item Catalog strictly, supports Blower/Motor/Heater, and marks Magnehelic unavailable", async () => {
    const dispatchedActions = [];
    const hooks = createHooks();
    const filterCalls = [];
    const detailSubmissions = [];
    const ahuConstants = await import("../../src/pages/ahu/ahuConstants.js");

    const AhuTechnicalDetailForm = await compileJsx(
      "src/pages/ahu/components/AhuTechnicalDetailForm.jsx",
      (id) => {
        if (id === "react") return { ...hooks.React, default: hooks.React };
        if (id === "../../../features/ahu/ahuApi") {
          return {
            useCreateAhuComponentDetailMutation: () => [
              (args) => ({
                unwrap: async () => {
                  detailSubmissions.push({ method: "POST", ...args });
                  return { technicalDetail: { _id: "det-1", ...args } };
                },
              }),
            ],
            useUpdateAhuComponentDetailMutation: () => [
              (args) => ({
                unwrap: async () => {
                  detailSubmissions.push({ method: "PUT", ...args });
                  return { technicalDetail: { _id: "det-1", ...args } };
                },
              }),
            ],
            useLazyGetAhuFilterOptionsQuery: () => [
              (params) => ({
                unwrap: async () => {
                  filterCalls.push(params);
                  return {
                    filters: [
                      {
                        _id: "item-pre",
                        itemCode: "NFF-0001",
                        itemName: "G4 Pre Filter",
                        productType: "FILTER",
                        status: "active",
                        resolvedFilterCategory: "PRE_FILTER",
                        resolvedFilterCategoryLabel: "Pre Filter",
                      },
                      {
                        _id: "item-hepa",
                        itemCode: "NFB-0009",
                        itemName: "H13 HEPA Filter",
                        productType: "FILTER",
                        status: "active",
                        resolvedFilterCategory: "HEPA_FILTER",
                        resolvedFilterCategoryLabel: "HEPA Filter",
                      },
                      {
                        _id: "item-unclassified",
                        itemCode: "NFB-0099",
                        itemName: "Legacy Unclassified Filter",
                        productType: "FILTER",
                        status: "active",
                        resolvedFilterCategory: "UNCLASSIFIED",
                        resolvedFilterCategoryLabel: "Unclassified Filter",
                      },
                    ],
                  };
                },
              }),
            ],
          };
        }
        if (id === "../../../components/ui/Button") {
          return ({ children, ...p }) => hooks.React.createElement("button", p, children);
        }
        if (id === "../../../components/ui/Alert") {
          return ({ message }) => hooks.React.createElement("div", { "data-alert": "true" }, message);
        }
        if (id === "../../../components/ui/StatusBadge") {
          return ({ status, label }) => hooks.React.createElement("span", {}, label || status);
        }
        if (id === "../../../components/ui/FormField") {
          return {
            FormField: ({ label, children }) => hooks.React.createElement("div", { "data-field": label }, children),
            Input: (p) => hooks.React.createElement("input", p),
            AsyncSelect: (p) => hooks.React.createElement("div", { "data-filter-select": p.name, loadOptions: p.loadOptions, onChange: p.onChange }),
          };
        }
        if (id === "../ahuConstants") return ahuConstants;
        if (id === "lucide-react") return iconStub;
        throw new Error(`Unexpected AhuTechnicalDetailForm import: ${id}`);
      }
    );

    // 1. Magnehelic: unavailable notice, no Save button, no invented inputs
    hooks.reset();
    const magTree = AhuTechnicalDetailForm({
      ahuId: "ahu-1",
      assignment: {
        _id: "assign-mag",
        status: "active",
        component: { _id: "c-mag", componentCode: "MAGNEHELIC", componentName: "Magnehelic" },
        technicalDetail: null,
      },
      canCreateDetail: true,
      canEditDetail: true,
    });
    assert.equal(textContent(magTree).includes("Magnehelic Technical Details Not Configured"), true);
    assert.equal(collectNodes(magTree, (n) => n.type === "button").length, 0);
    assert.equal(collectNodes(magTree, (n) => n.type === "input").length, 0);

    // 2. Pre Filter: loads options with includeUnclassified: 'false' & strictly filters out HEPA & UNCLASSIFIED
    hooks.reset();
    const preTree = AhuTechnicalDetailForm({
      ahuId: "ahu-1",
      assignment: {
        _id: "assign-pre",
        status: "active",
        component: { _id: "c-pre", componentCode: "PRE_FILTER", componentName: "Pre Filter" },
        technicalDetail: null,
      },
      canCreateDetail: true,
      canEditDetail: true,
    });
    const asyncSelect = collectNodes(preTree, (n) => n.props?.["data-filter-select"] === "catalogItem")[0];
    const opts = await asyncSelect.props.loadOptions("filter");
    assert.equal(filterCalls[0].componentCode, "PRE_FILTER");
    assert.equal(filterCalls[0].includeUnclassified, "false");
    assert.equal(opts.length, 1);
    assert.equal(opts[0].value, "item-pre");

    // 3. Blower: creates via POST and rejects efficiency > 100
    const blowerAssign = {
      _id: "assign-blower",
      status: "active",
      component: { _id: "c-blower", componentCode: "BLOWER", componentName: "Blower" },
      technicalDetail: null,
    };
    const renderBlower = () => {
      hooks.reset();
      return AhuTechnicalDetailForm({
        ahuId: "ahu-1",
        assignment: blowerAssign,
        canCreateDetail: true,
        canEditDetail: true,
      });
    };
    let bTree = renderBlower();
    const bInputs = collectNodes(bTree, (n) => n.type === "input");
    bInputs[0].props.onChange({ target: { value: "Nicotra" } }); // make
    bInputs[1].props.onChange({ target: { value: "RDH 400" } }); // model
    bInputs[3].props.onChange({ target: { value: "120" } }); // efficiency > 100
    bTree = renderBlower();
    await collectNodes(bTree, (n) => n.type === "form")[0].props.onSubmit({ preventDefault() { } });
    bTree = renderBlower();
    assert.equal(textContent(bTree).includes("Efficiency cannot exceed 100"), true);

    collectNodes(bTree, (n) => n.type === "input")[3].props.onChange({ target: { value: "75" } });
    bTree = renderBlower();
    await collectNodes(bTree, (n) => n.type === "form")[0].props.onSubmit({ preventDefault() { } });
    assert.equal(detailSubmissions.length, 1);
    assert.equal(detailSubmissions[0].method, "POST");
    assert.equal(detailSubmissions[0].make, "Nicotra");
    assert.equal(detailSubmissions[0].efficiency, 75);
  });

  test("AhuList, AhuComponentList, and AhuComponentAssignmentModal enforce permissions, filters, pagination, and assignment sync", async () => {
    const dispatchedActions = [];
    const hooks = createHooks();
    const ahuConstants = await import("../../src/pages/ahu/ahuConstants.js");
    let currentPerms = new Set(["AHU_VIEW", "AHU_COMPONENT_VIEW"]);
    const observedAhuQueries = [];
    const assignmentCalls = [];
    const navigatedPaths = [];

    const AhuList = await compileJsx("src/pages/ahu/AhuList.jsx", (id) => {
      if (id === "react") return { ...hooks.React, default: hooks.React };
      if (id === "react-router-dom") return { useNavigate: () => (p) => navigatedPaths.push(p) };
      if (id === "../../features/ahu/ahuApi") {
        return {
          useGetAhusQuery: (params) => {
            observedAhuQueries.push(params);
            return {
              data: {
                ahus: [
                  {
                    _id: "ahu-1",
                    name: "Supply AHU 1",
                    ahuType: "PROCESS_AHU",
                    constructionType: "DOUBLE_SKIN",
                    insulationType: "ROCKWOOL",
                    outerSkinSpecification: { thickness: 0.8, thicknessUnit: "mm", material: "GI PP" },
                    innerSkinSpecification: { thickness: 0.8, thicknessUnit: "mm", material: "SS 304" },
                    uom: { _id: "u1", uomCode: "NOS" },
                    componentCount: 3,
                    isActive: true,
                  },
                ],
                total: 1,
                totalPages: 1,
              },
              isLoading: false,
              isFetching: false,
              error: null,
              refetch: () => { },
            };
          },
          useGetAhuMetaQuery: () => ({ data: { meta: null } }),
          useUpdateAhuStatusMutation: () => [() => ({ unwrap: async () => ({}) })],
        };
      }
      if (id === "../../features/masterData/masterDataApi") {
        return { useGetUOMsQuery: () => ({ data: { uoms: [] } }) };
      }
      if (id === "../../context/AuthContext") {
        return { useAuth: () => ({ hasPermission: (p) => currentPerms.has(p) }) };
      }
      if (id === "../../components/ui/PageHeader") {
        return ({ title, actions }) => hooks.React.createElement("div", {}, title, actions);
      }
      if (id === "../../components/ui/DataTable") {
        return ({ data, columns, pagination }) =>
          hooks.React.createElement(
            "div",
            { "data-total": pagination?.totalRecords },
            (data || []).map((row) =>
              (columns || []).map((col) => (col.render ? col.render(row[col.key], row) : null))
            )
          );
      }
      if (id === "../../components/ui/Button") {
        return ({ children, ...p }) => hooks.React.createElement("button", p, children);
      }
      if (id === "../../components/ui/StatusBadge") {
        return ({ status }) => hooks.React.createElement("span", {}, status);
      }
      if (id === "../../components/ui/Alert") {
        return ({ message }) => hooks.React.createElement("div", {}, message);
      }
      if (id === "../../components/ui/ConfirmDialog") {
        return () => null;
      }
      if (id === "../../components/ui/FormField") {
        return {
          Input: (p) => hooks.React.createElement("input", p),
          Select: ({ children, ...p }) => hooks.React.createElement("select", p, children),
        };
      }
      if (id === "./AhuFormModal") return () => null;
      if (id === "./ahuConstants") return ahuConstants;
      if (id === "./components/AhuComponentSection") return AhuComponentSection;
      if (id === "./components/AhuCoilSection") return () => null;
      if (id === "lucide-react") return iconStub;
      throw new Error(`Unexpected AhuList import: ${id}`);
    });

    // View-only user: Add AHU and Edit hidden
    hooks.reset();
    let listTree = AhuList({});
    assert.equal(textContent(listTree).includes("Add AHU"), false);
    assert.equal(textContent(listTree).includes("Edit"), false);
    assert.equal(textContent(listTree).includes("Supply AHU 1"), true);
    assert.equal(observedAhuQueries[0].page, 1);

    // Full AHU permissions: Add AHU and Edit visible; Items Catalog button navigates to /items when ITEM_VIEW is granted
    currentPerms = new Set(["AHU_VIEW", "AHU_CREATE", "AHU_EDIT", "AHU_STATUS", "AHU_COMPONENT_VIEW", "ITEM_VIEW"]);
    hooks.reset();
    listTree = AhuList({});
    assert.equal(textContent(listTree).includes("Items Catalog"), true);
    assert.equal(textContent(listTree).includes("Add AHU"), true);
    assert.equal(textContent(listTree).includes("Edit"), true);

    const ahuBackBtn = collectNodes(listTree, (n) => n.type === "button" && textContent(n) === "Items Catalog")[0];
    assert.ok(ahuBackBtn, "Expected Items Catalog back button in AhuList header");
    ahuBackBtn.props.onClick();
    assert.deepEqual(navigatedPaths, ["/items"]);

    // AhuComponentAssignmentModal: sync vs create-only
    const compHooks = createHooks();
    const AhuComponentAssignmentModal = await compileJsx(
      "src/pages/ahu/components/AhuComponentAssignmentModal.jsx",
      (id) => {
        if (id === "react") return { ...compHooks.React, default: compHooks.React };
        if (id === "../../../features/ahu/ahuApi") {
          return {
            useGetAhuComponentsQuery: () => ({
              data: {
                components: [
                  { _id: "c1", componentCode: "MOTOR", componentName: "Motor", isActive: true },
                  { _id: "c2", componentCode: "BLOWER", componentName: "Blower", isActive: true },
                  { _id: "c3", componentCode: "MAGNEHELIC", componentName: "Magnehelic", isActive: true },
                ],
              },
              isLoading: false,
              error: null,
            }),
            useAssignAhuComponentsMutation: () => [
              (args) => ({
                unwrap: async () => {
                  assignmentCalls.push({ method: "POST", ...args });
                  return {};
                },
              }),
            ],
            useUpdateAhuAssignmentsMutation: () => [
              (args) => ({
                unwrap: async () => {
                  assignmentCalls.push({ method: "PUT", ...args });
                  return {};
                },
              }),
            ],
          };
        }
        if (id === "../../../components/ui/Modal") {
          return ({ isOpen, children, footer }) =>
            isOpen ? compHooks.React.createElement("div", {}, children, footer) : null;
        }
        if (id === "../../../components/ui/Button") {
          return ({ children, ...p }) => compHooks.React.createElement("button", p, children);
        }
        if (id === "../../../components/ui/Alert") {
          return ({ message }) => compHooks.React.createElement("div", {}, message);
        }
        if (id === "../../../components/ui/StatusBadge") {
          return ({ status }) => compHooks.React.createElement("span", {}, status);
        }
        if (id === "../ahuConstants") return ahuConstants;
        if (id === "lucide-react") return iconStub;
        throw new Error(`Unexpected AhuComponentAssignmentModal import: ${id}`);
      }
    );

    compHooks.reset();
    let assignTree = AhuComponentAssignmentModal({
      isOpen: true,
      onClose: () => { },
      ahu: { _id: "ahu-1", name: "Supply AHU 1", isActive: true },
      existingAssignments: [{ _id: "a1", component: { _id: "c1", componentCode: "MOTOR", componentName: "Motor" } }],
      canEditAssignments: true,
      canCreateAssignments: true,
      onSuccess: () => { },
    });

    // Click Blower (c2) to select it and save via PUT sync
    const blowerBtn = collectNodes(assignTree, (n) => n.type === "button" && textContent(n).includes("Blower"))[0];
    blowerBtn.props.onClick();
    compHooks.reset();
    assignTree = AhuComponentAssignmentModal({
      isOpen: true,
      onClose: () => { },
      ahu: { _id: "ahu-1", name: "Supply AHU 1", isActive: true },
      existingAssignments: [{ _id: "a1", component: { _id: "c1", componentCode: "MOTOR", componentName: "Motor" } }],
      canEditAssignments: true,
      canCreateAssignments: true,
      onSuccess: () => { },
    });
    const saveBtn = collectNodes(assignTree, (n) => n.type === "button" && textContent(n) === "Save Assignments")[0];
    await saveBtn.props.onClick();
    assert.equal(assignmentCalls[0].method, "PUT");
    assert.deepEqual(Array.from(assignmentCalls[0].componentIds), ["c1", "c2"]);

    // AhuComponentList: displays all 9 seeded component types and gates Add/Edit/Delete by permissions
    const compListHooks = createHooks();
    let compPerms = new Set(["AHU_COMPONENT_VIEW"]);
    const nineSeeded = [
      { _id: "1", componentCode: "MOTOR", componentName: "Motor", isActive: true },
      { _id: "2", componentCode: "BLOWER", componentName: "Blower", isActive: true },
      { _id: "3", componentCode: "REGENERATION_BLOWER", componentName: "Regeneration Blower", isActive: true },
      { _id: "4", componentCode: "REGENERATION_MOTOR", componentName: "Regeneration Motor", isActive: true },
      { _id: "5", componentCode: "PRE_FILTER", componentName: "Pre Filter", isActive: true },
      { _id: "6", componentCode: "FINE_FILTER", componentName: "Fine Filter", isActive: true },
      { _id: "7", componentCode: "HEPA_FILTER", componentName: "HEPA Filter", isActive: true },
      { _id: "8", componentCode: "ELECTRIC_HEATER", componentName: "Electric Heater", isActive: true },
      { _id: "9", componentCode: "MAGNEHELIC", componentName: "Magnehelic", isActive: true },
    ];
    const AhuComponentList = await compileJsx("src/pages/ahu-components/AhuComponentList.jsx", (id) => {
      if (id === "react") return { ...compListHooks.React, default: compListHooks.React };
      if (id === "react-router-dom") return { useNavigate: () => () => { } };
      if (id === "../../features/ahu/ahuApi") {
        return {
          useGetAhuComponentsQuery: () => ({
            data: { components: nineSeeded, total: 9, totalPages: 1 },
            isLoading: false,
            isFetching: false,
            error: null,
            refetch: () => { },
          }),
          useUpdateAhuComponentStatusMutation: () => [() => ({ unwrap: async () => ({}) })],
          useDeleteAhuComponentMutation: () => [() => ({ unwrap: async () => ({}) })],
        };
      }
      if (id === "../../context/AuthContext") {
        return { useAuth: () => ({ hasPermission: (p) => compPerms.has(p) }) };
      }
      if (id === "../../components/ui/PageHeader") {
        return ({ title, actions }) => compListHooks.React.createElement("div", {}, title, actions);
      }
      if (id === "../../components/ui/DataTable") {
        return ({ data, columns }) =>
          compListHooks.React.createElement(
            "div",
            {},
            (data || []).map((row) =>
              (columns || []).map((col) => (col.render ? col.render(row[col.key], row) : null))
            )
          );
      }
      if (id === "../../components/ui/Button") {
        return ({ children, ...p }) => compListHooks.React.createElement("button", p, children);
      }
      if (id === "../../components/ui/StatusBadge") {
        return ({ status }) => compListHooks.React.createElement("span", {}, status);
      }
      if (id === "../../components/ui/Alert") {
        return ({ message }) => compListHooks.React.createElement("div", {}, message);
      }
      if (id === "../../components/ui/ConfirmDialog") return () => null;
      if (id === "../../components/ui/FormField") {
        return {
          Input: (p) => compListHooks.React.createElement("input", p),
          Select: ({ children, ...p }) => compListHooks.React.createElement("select", p, children),
        };
      }
      if (id === "./AhuComponentFormModal") return () => null;
      if (id === "./AhuComponentDetailModal") return () => null;
      if (id === "../ahu/ahuConstants") return ahuConstants;
      if (id === "lucide-react") return iconStub;
      throw new Error(`Unexpected AhuComponentList import: ${id}`);
    });

    compListHooks.reset();
    let clTree = AhuComponentList({});
    const clText = textContent(clTree);
    for (const c of nineSeeded) {
      assert.equal(clText.includes(c.componentName), true, `Missing ${c.componentName}`);
    }
    assert.equal(clText.includes("Add Component"), false);
    assert.equal(clText.includes("Edit"), false);

    compPerms = new Set(["AHU_COMPONENT_VIEW", "AHU_COMPONENT_CREATE", "AHU_COMPONENT_EDIT", "AHU_COMPONENT_STATUS"]);
    compListHooks.reset();
    clTree = AhuComponentList({});
    assert.equal(textContent(clTree).includes("Add Component"), true);
    assert.equal(textContent(clTree).includes("Edit"), true);
  });

  test("ItemFormModal Add New Item keeps 4 cards, selects AHU without direct navigation, and opens AHU Catalog only after clicking Next", async () => {
    const dispatchedActions = [];
    const hooks = createHooks();
    const constSrc = fs.readFileSync(
      path.join(FRONTEND_ROOT, "src/pages/items/components/itemFormConstants.js"),
      "utf8"
    );
    const cConst = await transform(constSrc, { loader: "js", format: "cjs" });
    const constMod = { exports: {} };
    vm.runInNewContext(cConst.code, {
      module: constMod,
      exports: constMod.exports,
      require: (id) => {
        if (id === "lucide-react") return iconStub;
        throw new Error(`Unexpected itemFormConstants import: ${id}`);
      },
    });
    const cfmSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/utils/filterCfmHelper.js"), "utf8");
    const cCfm = await transform(cfmSrc, { loader: "js", format: "cjs" });
    const cfmMod = { exports: {} };
    vm.runInNewContext(cCfm.code, { module: cfmMod, exports: cfmMod.exports });
    const listingHelpers = await import("../../src/utils/itemListingFilters.js");

    const ItemFormModal = await compileJsx("src/pages/items/ItemFormModal.jsx", (id) => {
      if (id === "react") return { ...hooks.React, default: hooks.React };
      if (id === "../../features/products/productsApi") {
        return {
          useCreateItemMutation: () => [() => ({ unwrap: async () => ({}) })],
          useCheckDuplicateItemMutation: () => [() => ({ unwrap: async () => ({ hasDuplicates: false }) })],
          useUpdateItemMutation: () => [() => ({ unwrap: async () => ({}) })],
          useGetNextItemCodeQuery: () => ({ data: { nextItemCode: "ITEM-0001" }, isFetching: false }),
          useGetItemSpecificationsQuery: () => ({ data: { specifications: [] } }),
          useAssignItemSpecificationMutation: () => [() => ({ unwrap: async () => ({}) })],
          useUpdateItemSpecificationMutation: () => [() => ({ unwrap: async () => ({}) })],
          useUploadItemImageMutation: () => [async () => ({})],
          useRemoveItemImageMutation: () => [async () => ({})],
          useGetRawMaterialFormDataQuery: () => ({ data: null, isLoading: false }),
          useGetMocsQuery: () => ({ data: { mocs: [] }, isLoading: false, isFetching: false, error: null, refetch: () => {} }),
          useCreateMocMutation: () => [() => ({ unwrap: async () => ({}) }), { isLoading: false }],
          useGetRawMaterialCategorySpecificationsQuery: () => ({ data: null }),
          useCheckDuplicateRawMaterialMutation: () => [() => ({ unwrap: async () => ({}) })],
          useCreateRawMaterialMutation: () => [() => ({ unwrap: async () => ({}) })],
          useUploadRawMaterialImageMutation: () => [async () => ({})],
        };
      }
      if (id === "../../features/masterData/masterDataApi") {
        return {
          useGetItemGroupsQuery: () => ({
            data: {
              itemGroups: [
                { _id: "g-ahu", groupName: "AHU", applicableProductTypes: ["AHU"] },
                { _id: "g-raw", groupName: "Raw Material", applicableProductTypes: ["RAW_ITEM"] },
              ],
            },
          }),
          useGetItemCategoriesQuery: () => ({
            data: {
              itemCategories: [
                { _id: "c-ahu", categoryName: "AHU", itemGroup: { _id: "g-ahu" }, status: "active" },
                { _id: "c-raw", categoryName: "RAW", itemGroup: { _id: "g-raw" }, status: "active" },
              ],
            },
          }),
          useGetCategorySpecificationsQuery: () => ({ data: { specifications: [] } }),
          useGetUOMsQuery: () => ({ data: { uoms: [{ _id: "u1", uomCode: "NOS", status: "active" }] } }),
          useGetFilterGradesQuery: () => ({ data: { filterGrades: [] } }),
          useGetSpecificationsQuery: () => ({ data: { specifications: [] } }),
          useLazyLookupFaceVelocityQuery: () => [() => ({ unwrap: async () => ({}) }), { isFetching: false }],
        };
      }
      if (id === "../../features/stores/storesApi") return { useGetBinsQuery: () => ({ data: { bins: [] } }) };
      if (id === "../../components/ui/Modal") {
        return ({ isOpen, children, footer }) =>
          isOpen ? hooks.React.createElement("div", {}, children, footer) : null;
      }
      if (id === "../../components/ui/Button") {
        return ({ children, onClick, disabled, ...p }) =>
          hooks.React.createElement("button", { onClick, disabled, ...p }, children);
      }
      if (id === "../../components/ui/Alert") {
        return ({ message }) => hooks.React.createElement("div", {}, message);
      }
      if (id === "../../components/ui/FormField") {
        return {
          FormField: ({ label, children }) => hooks.React.createElement("div", { "data-field": label }, children),
          Input: (p) => hooks.React.createElement("input", p),
          Select: ({ children, ...p }) => hooks.React.createElement("select", p, children),
        };
      }
      if (id === "../../utils/filterCfmHelper") return cfmMod.exports;
      if (id === "../../utils/rawMaterialPriceHelper") {
        return { formatRawMaterialAmount: (v) => String(v ?? "") };
      }
      if (id === "../../utils/itemListingFilters") return listingHelpers;
      if (id === "../../components/drawing/DrawingSelector") return () => null;
      if (id === "../../components/items/DuplicateItemConfirmModal") return () => null;
      if (id === "./components/RawMaterialFieldsSection") return () => null;
      if (id === "./components/RawMaterialPCatField") return () => null;
      if (id === "./components/ItemImageUploadField") return () => null;
      if (id === "./components/itemFormConstants") return constMod.exports;
      if (id === "lucide-react") return iconStub;
      throw new Error(`Unexpected ItemFormModal import: ${id}`);
    });

    let closeCount = 0;
    let ahuNavCount = 0;
    const render = () => {
      hooks.reset();
      return ItemFormModal({
        isOpen: true,
        onClose: () => { closeCount += 1; },
        onSuccess: () => {},
        onOpenAhuCatalog: () => { ahuNavCount += 1; },
        isAdminUser: true,
      });
    };

    let tree = render();
    const treeText = textContent(tree);
    assert.equal(treeText.includes("Filter"), true);
    assert.equal(treeText.includes("Coil"), true);
    assert.equal(treeText.includes("AHU"), true);
    assert.equal(treeText.includes("Raw Material"), true);

    // 1. Clicking AHU card selects AHU without closing modal or navigating directly
    const ahuCardBtn = collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Air Handling Unit"))[0];
    ahuCardBtn.props.onClick();
    assert.equal(closeCount, 0);
    assert.equal(ahuNavCount, 0);

    // 2. Re-render shows Next enabled; clicking Next closes modal and opens AHU Catalog
    tree = render();
    const nextBtn = collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Next"))[0];
    assert.equal(nextBtn.props.disabled, false);
    nextBtn.props.onClick();
    assert.equal(closeCount, 1);
    assert.equal(ahuNavCount, 1);

    // 3. Selecting Raw Material and clicking Next proceeds to Step 2 without calling onOpenAhuCatalog
    const rawCardBtn = collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Raw Material"))[0];
    rawCardBtn.props.onClick();
    tree = render();
    const nextBtnRaw = collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Next"))[0];
    nextBtnRaw.props.onClick();
    tree = render();
    assert.equal(ahuNavCount, 1);
    assert.equal(textContent(tree).includes("Step 2 – Item Details"), true);
  });

  test("AhuFormModal enters and validates component technical details via AhuComponentSection during AHU creation and submits componentAssignments payload", async () => {
    const hooks = createHooks();
    const ahuConstants = await import("../../src/pages/ahu/ahuConstants.js");
    const createdPayloads = [];
    const modalMock = ({ isOpen, children, footer }) =>
      isOpen ? hooks.React.createElement("div", {}, children, footer) : null;
    const buttonMock = ({ children, onClick, ...p }) =>
      hooks.React.createElement("button", { onClick, ...p }, children);
    const alertMock = ({ message }) =>
      hooks.React.createElement("div", { "data-alert": "true" }, message);
    const statusBadgeMock = ({ status, label }) =>
      hooks.React.createElement("span", { "data-status": status }, label || status);

    const AhuTechnicalDetailForm = await compileJsx(
      "src/pages/ahu/components/AhuTechnicalDetailForm.jsx",
      (id) => {
        if (id === "react") return { ...hooks.React, default: hooks.React };
        if (id === "../../../features/ahu/ahuApi") {
          return {
            useCreateAhuComponentDetailMutation: () => [() => ({ unwrap: async () => ({}) })],
            useUpdateAhuComponentDetailMutation: () => [() => ({ unwrap: async () => ({}) })],
            useLazyGetAhuFilterOptionsQuery: () => [() => ({ unwrap: async () => ({ filters: [] }) })],
          };
        }
        if (id === "../../../components/ui/Button") return buttonMock;
        if (id === "../../../components/ui/Alert") return alertMock;
        if (id === "../../../components/ui/StatusBadge") return statusBadgeMock;
        if (id === "../../../components/ui/FormField") {
          return {
            FormField: ({ label, children }) =>
              hooks.React.createElement("div", { "data-field": label }, label, children),
            Input: (p) => hooks.React.createElement("input", p),
            AsyncSelect: (p) => hooks.React.createElement("div", { "data-async-select": p.name }),
          };
        }
        if (id === "../ahuConstants") return ahuConstants;
        if (id === "lucide-react") return iconStub;
        throw new Error(`Unexpected AhuTechnicalDetailForm import: ${id}`);
      }
    );

    const AhuComponentSection = await compileJsx(
      "src/pages/ahu/components/AhuComponentSection.jsx",
      (id) => {
        if (id === "react") return { ...hooks.React, default: hooks.React };
        if (id === "../../../features/ahu/ahuApi") {
          return {
            useGetAhuComponentsQuery: () => ({ data: { components: [] }, isLoading: false }),
            useAddAhuComponentsMutation: () => [() => ({ unwrap: async () => ({}) })],
            useRemoveAhuComponentMutation: () => [() => ({ unwrap: async () => ({}) })],
          };
        }
        if (id === "../../../components/ui/Button") return buttonMock;
        if (id === "../../../components/ui/Alert") return alertMock;
        if (id === "../../../components/ui/Modal") return modalMock;
        if (id === "../../../components/ui/StatusBadge") return statusBadgeMock;
        if (id === "../../../components/ui/FormField") {
          return {
            FormField: ({ label, children }) =>
              hooks.React.createElement("div", { "data-field": label }, label, children),
            Select: ({ children, ...p }) => hooks.React.createElement("select", p, children),
          };
        }
        if (id === "./AhuTechnicalDetailForm") return AhuTechnicalDetailForm;
        if (id === "../ahuConstants") return ahuConstants;
        if (id === "lucide-react") return iconStub;
        throw new Error(`Unexpected AhuComponentSection import: ${id}`);
      }
    );

    const AhuConfigurationModal = await compileJsx(
      "src/pages/ahu/components/AhuConfigurationModal.jsx",
      (id) => {
        if (id === "react") return { ...hooks.React, default: hooks.React };
        if (id === "../../../components/ui/Modal") return modalMock;
        if (id === "../../../components/ui/Button") return buttonMock;
        if (id === "../../../components/ui/Alert") return alertMock;
        if (id === "./AhuCoilSection") {
          return () => hooks.React.createElement("div", { "data-testid": "mock-draft-coil-section" });
        }
        if (id === "./AhuComponentSection") return AhuComponentSection;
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
                return { ahu: { _id: "ahu-with-details", ...payload } };
              },
            }),
          ],
          useUpdateAhuMutation: () => [() => ({ unwrap: async () => ({}) })],
          useGetAhuComponentsQuery: () => ({
            isLoading: false,
            data: {
              components: [
                { _id: "comp-blower", componentCode: "BLOWER", componentName: "Blower", isActive: true },
                { _id: "comp-motor", componentCode: "MOTOR", componentName: "Motor", isActive: true },
              ],
            },
          }),
        };
      }
      if (id === "../../features/masterData/masterDataApi") {
        return { useGetUOMsQuery: () => ({ data: { uoms: [{ _id: "uom-nos", uomCode: "NOS", uomName: "Numbers", status: "active" }] } }) };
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
      if (id === "./ahuConstants") return ahuConstants;
      if (id === "./components/AhuComponentSection") return AhuComponentSection;
      if (id === "./components/AhuCoilSection") return () => null;
      if (id === "./components/AhuConfigurationModal") return AhuConfigurationModal;
      if (id === "lucide-react") return iconStub;
      throw new Error(`Unexpected AhuFormModal import: ${id}`);
    });

    const render = () => {
      hooks.reset();
      return AhuFormModal({ isOpen: true, onClose: () => {}, onSuccess: () => {} });
    };

    // Step 1 -> Step 2
    let tree = render();
    collectNodes(tree, (n) => n.type === "input" && n.props.name === "name")[0].props.onChange({
      target: { name: "name", value: "AHU With Inline Details" },
    });
    collectNodes(tree, (n) => n.type === "select" && n.props.name === "uom")[0].props.onChange({
      target: { name: "uom", value: "uom-nos" },
    });
    tree = render();
    collectNodes(tree, (n) => n.type === "button" && textContent(n) === "Next")[0].props.onClick({
      preventDefault() {},
    });
    tree = render();

    // Select & Add Blower in Step 2 -> Blower technical detail card appears
    const compSelect = collectNodes(tree, (n) => n.type === "select" && n.props?.name === "ahuComponentId")[0];
    compSelect.props.onChange({ target: { value: "comp-blower" } });
    tree = render();
    collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Add Component"))[0].props.onClick();
    tree = render();

    // Partial Blower entry (capacity without Make/Model) blocks Create AHU with clear error
    const capField = collectNodes(tree, (n) => n.props?.["data-field"] === "Capacity")[0];
    collectNodes(capField, (n) => n.type === "input")[0].props.onChange({ target: { value: "8500" } });
    tree = render();
    await collectNodes(tree, (n) => n.type === "button" && textContent(n) === "Create AHU")[0].props.onClick({
      preventDefault() {},
    });
    tree = render();
    assert.match(textContent(tree), /Blower: Make is required/i);
    assert.equal(createdPayloads.length, 0);

    // Fill required Make & Model for Blower
    const makeField = collectNodes(tree, (n) => n.props?.["data-field"] === "Make")[0];
    collectNodes(makeField, (n) => n.type === "input")[0].props.onChange({ target: { value: "Nicotra" } });
    tree = render();
    const modelField = collectNodes(tree, (n) => n.props?.["data-field"] === "Model")[0];
    collectNodes(modelField, (n) => n.type === "input")[0].props.onChange({ target: { value: "RDH-400" } });
    tree = render();

    // Also add Motor (leaving Motor details blank/optional)
    const compSelect2 = collectNodes(tree, (n) => n.type === "select" && n.props?.name === "ahuComponentId")[0];
    compSelect2.props.onChange({ target: { value: "comp-motor" } });
    tree = render();
    collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Add Component"))[0].props.onClick();
    tree = render();

    // Back -> Next preserves Blower technical details
    collectNodes(tree, (n) => n.type === "button" && textContent(n) === "Back")[0].props.onClick();
    tree = render();
    collectNodes(tree, (n) => n.type === "button" && textContent(n) === "Next")[0].props.onClick({
      preventDefault() {},
    });
    tree = render();

    await collectNodes(tree, (n) => n.type === "button" && textContent(n) === "Create AHU")[0].props.onClick({
      preventDefault() {},
    });
    assert.equal(createdPayloads.length, 1);
    assert.deepEqual(JSON.parse(JSON.stringify(createdPayloads[0].componentAssignments)), [
      {
        componentId: "comp-blower",
        make: "Nicotra",
        model: "RDH-400",
        staticPressure: null,
        efficiency: null,
        capacity: 8500,
      },
      {
        componentId: "comp-motor",
      },
    ]);
  });
});
