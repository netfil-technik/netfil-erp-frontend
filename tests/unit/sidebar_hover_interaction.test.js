import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_ROOT = path.resolve(__dirname, "../..");

function createHooksRuntime() {
  const states = [];
  const effectDeps = [];
  const effectCleanups = [];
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

  const useEffect = (fn, deps) => {
    const idx = hookIdx++;
    const key = deps === undefined
      ? Symbol("no-deps")
      : JSON.stringify(deps.map((d) => (d && typeof d === "object" ? JSON.stringify(d) : d)));

    if (deps === undefined || effectDeps[idx] !== key) {
      if (typeof effectCleanups[idx] === "function") {
        effectCleanups[idx]();
      }
      effectDeps[idx] = key;
      effectCleanups[idx] = fn();
    }
  };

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
    useRef,
  };

  return {
    React,
    useState,
    useEffect,
    useRef,
    resetHookIndex() {
      hookIdx = 0;
    },
    cleanupAll() {
      for (const cleanup of effectCleanups) {
        if (typeof cleanup === "function") cleanup();
      }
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
  if (typeof node === "object" && node.props && node.props.children !== undefined) {
    collectText(node.props.children, parts);
  }
  return parts.join(" ");
}

async function loadMainLayoutHarness({
  initialWidth = 1440,
  hoverSupported = true,
  initialPath = "/dashboard",
  persistedCollapsed = false,
  permissions = ["ITEM_VIEW", "CLIENT_VIEW", "QUOTATION_VIEW"],
} = {}) {
  const sourcePath = path.join(FRONTEND_ROOT, "src/layouts/MainLayout.jsx");
  const source = fs.readFileSync(sourcePath, "utf8");
  const hoverHelperSource = fs.readFileSync(
    path.join(FRONTEND_ROOT, "src/utils/sidebarHover.js"),
    "utf8"
  );

  const compiledHover = await transform(hoverHelperSource, {
    loader: "js",
    format: "cjs",
  });
  const compiledLayout = await transform(source, {
    loader: "jsx",
    format: "cjs",
    jsx: "transform",
    jsxFactory: "React.createElement",
    jsxFragment: "React.Fragment",
  });

  const windowListeners = new Map();
  const docListeners = new Map();
  let currentWidth = initialWidth;
  let currentHover = hoverSupported;
  let currentPath = initialPath;

  const mockWindow = {
    get innerWidth() {
      return currentWidth;
    },
    set innerWidth(val) {
      currentWidth = val;
    },
    matchMedia: (query) => {
      if (query === "(hover: hover)") {
        return {
          matches: currentHover,
          addEventListener: () => {},
          removeEventListener: () => {},
        };
      }
      return { matches: false, addEventListener: () => {}, removeEventListener: () => {} };
    },
    addEventListener: (ev, cb) => {
      if (!windowListeners.has(ev)) windowListeners.set(ev, new Set());
      windowListeners.get(ev).add(cb);
    },
    removeEventListener: (ev, cb) => {
      windowListeners.get(ev)?.delete(cb);
    },
  };

  const mockDocument = {
    addEventListener: (ev, cb) => {
      if (!docListeners.has(ev)) docListeners.set(ev, new Set());
      docListeners.get(ev).add(cb);
    },
    removeEventListener: (ev, cb) => {
      docListeners.get(ev)?.delete(cb);
    },
    elementFromPoint: null,
  };

  const hooks = createHooksRuntime();
  const dispatchedActions = [];
  const navigatedPaths = [];
  const uiState = {
    sidebarCollapsed: persistedCollapsed,
    sidebarExpandedGroups: {
      "master-module": true,
      "item-master": false,
      "commercial-module": false,
    },
    mobileSidebarOpen: false,
    searchModalOpen: false,
    searchQuery: "",
  };

  const uiActions = {
    toggleSidebar: () => ({ type: "ui/toggleSidebar" }),
    setSidebarCollapsed: (v) => ({ type: "ui/setSidebarCollapsed", payload: v }),
    toggleMobileSidebar: () => ({ type: "ui/toggleMobileSidebar" }),
    setMobileSidebarOpen: (v) => ({ type: "ui/setMobileSidebarOpen", payload: v }),
    toggleNavGroup: (id) => ({ type: "ui/toggleNavGroup", payload: id }),
    setNavGroups: (map) => ({ type: "ui/setNavGroups", payload: map }),
    setSearchModalOpen: (v) => ({ type: "ui/setSearchModalOpen", payload: v }),
    setSearchQuery: (q) => ({ type: "ui/setSearchQuery", payload: q }),
    selectSidebarCollapsed: (s) => s.ui.sidebarCollapsed,
    selectSidebarExpandedGroups: (s) => s.ui.sidebarExpandedGroups,
    selectMobileSidebarOpen: (s) => s.ui.mobileSidebarOpen,
    selectSearchModalOpen: (s) => s.ui.searchModalOpen,
    selectSearchQuery: (s) => s.ui.searchQuery,
  };

  const dispatch = (action) => {
    dispatchedActions.push(action);
    if (action.type === "ui/toggleSidebar") {
      uiState.sidebarCollapsed = !uiState.sidebarCollapsed;
    } else if (action.type === "ui/setSidebarCollapsed") {
      uiState.sidebarCollapsed = Boolean(action.payload);
    } else if (action.type === "ui/toggleMobileSidebar") {
      uiState.mobileSidebarOpen = !uiState.mobileSidebarOpen;
    } else if (action.type === "ui/setMobileSidebarOpen") {
      uiState.mobileSidebarOpen = Boolean(action.payload);
    } else if (action.type === "ui/toggleNavGroup") {
      uiState.sidebarExpandedGroups = {
        ...uiState.sidebarExpandedGroups,
        [action.payload]: !uiState.sidebarExpandedGroups[action.payload],
      };
    } else if (action.type === "ui/setNavGroups") {
      uiState.sidebarExpandedGroups = {
        ...uiState.sidebarExpandedGroups,
        ...action.payload,
      };
    }
  };

  const IconStub = (name) => function Icon(props) {
    return hooks.React.createElement("svg", { "data-icon": name, ...props });
  };

  const lucideProxy = new Proxy({}, {
    get: (_t, prop) => IconStub(String(prop)),
  });

  const hoverModule = { exports: {} };
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  globalThis.window = mockWindow;
  globalThis.document = mockDocument;

  try {
    vm.runInNewContext(compiledHover.code, {
      module: hoverModule,
      exports: hoverModule.exports,
      window: mockWindow,
      document: mockDocument,
    });

    const layoutModule = { exports: {} };
    const customRequire = (id) => {
      if (id === "react") return { ...hooks.React, default: hooks.React };
      if (id === "react-router-dom") {
        return {
          Outlet: () => hooks.React.createElement("div", { "data-testid": "outlet" }),
          NavLink: ({ to, children, className, onClick }) => {
            const isActive = currentPath.startsWith(to);
            const cls = typeof className === "function" ? className({ isActive }) : className;
            return hooks.React.createElement(
              "a",
              {
                href: to,
                className: cls,
                "data-active": isActive ? "true" : "false",
                onClick: () => {
                  currentPath = to;
                  navigatedPaths.push(to);
                  if (onClick) onClick();
                },
              },
              children
            );
          },
          useNavigate: () => (p) => {
            currentPath = p;
            navigatedPaths.push(p);
          },
          useLocation: () => ({ pathname: currentPath }),
        };
      }
      if (id === "../context/AuthContext") {
        return {
          useAuth: () => ({
            user: { username: "admin", employee: { fullName: "Test Admin" }, roles: ["Admin"] },
            logout: () => {},
            isAdmin: true,
            hasPermission: (perm) => {
              if (!perm) return true;
              const arr = Array.isArray(perm) ? perm : [perm];
              return arr.some((p) => permissions.includes(p));
            },
          }),
        };
      }
      if (id === "../app/hooks") {
        return {
          useAppDispatch: () => dispatch,
          useAppSelector: (sel) => sel({ ui: uiState }),
        };
      }
      if (id === "../features/ui/uiSlice") return uiActions;
      if (id === "../utils/sidebarHover") return hoverModule.exports;
      if (id === "../constants/certificateTypes") return { CERTIFICATE_TYPES: [], CERTIFICATE_TYPE_BY_SLUG: new Map() };
      if (id === "lucide-react") return lucideProxy;
      throw new Error(`Unexpected import: ${id}`);
    };

    vm.runInNewContext(compiledLayout.code, {
      module: layoutModule,
      exports: layoutModule.exports,
      require: customRequire,
      window: mockWindow,
      document: mockDocument,
      setTimeout,
      clearTimeout,
      Date,
      console,
    });

    const MainLayout = layoutModule.exports.default;

    // Create simple DOM containment nodes to wire sidebarRef and triggerRef
    const navChildNode = { id: "nav-child" };
    const outsideNode = { id: "main-content" };
    const triggerNode = {
      id: "trigger-btn",
      contains: (n) => n === triggerNode,
      matches: () => false,
    };
    const sidebarNode = {
      id: "sidebar-aside",
      contains: (n) => n === sidebarNode || n === navChildNode,
      matches: () => false,
    };

    const render = () => {
      hooks.resetHookIndex();
      const tree = MainLayout({});
      const aside = collectNodes(tree, (n) => n.type === "aside")[0];
      const triggerBtn = collectNodes(
        tree,
        (n) =>
          n.type === "button" &&
          (String(n.props["aria-label"] || "").includes("Menu") ||
            String(n.props["aria-label"] || "").includes("Sidebar"))
      )[0];
      if (aside?.props?.ref) aside.props.ref.current = sidebarNode;
      if (triggerBtn?.props?.ref) triggerBtn.props.ref.current = triggerNode;
      return { tree, aside, triggerBtn };
    };

    return {
      render,
      uiState,
      dispatchedActions,
      navigatedPaths,
      sidebarNode,
      triggerNode,
      navChildNode,
      outsideNode,
      hoverExports: hoverModule.exports,
      setPath: (p) => {
        currentPath = p;
      },
      setViewport: ({ width, hover }) => {
        if (width !== undefined) currentWidth = width;
        if (hover !== undefined) currentHover = hover;
        for (const cb of windowListeners.get("resize") || []) cb();
      },
      cleanup: () => {
        hooks.cleanupAll();
        globalThis.window = prevWin;
        globalThis.document = prevDoc;
      },
    };
  } catch (err) {
    globalThis.window = prevWin;
    globalThis.document = prevDoc;
    throw err;
  }
}

describe("Sidebar Hover Interaction & Mobile/Touch Fallback", async () => {
  const {
    DESKTOP_SIDEBAR_BREAKPOINT,
    isMobileViewport,
    supportsHoverInteraction,
    isDesktopHoverMode,
    resolveEffectiveSidebarCollapsed,
    isNodeInsideSidebarArea,
  } = await import("../../src/utils/sidebarHover.js");

  test("sidebarHover helpers differentiate desktop hover mode vs mobile and touch devices", () => {
    assert.equal(isMobileViewport(DESKTOP_SIDEBAR_BREAKPOINT - 1), true);
    assert.equal(isMobileViewport(DESKTOP_SIDEBAR_BREAKPOINT), false);

    assert.equal(supportsHoverInteraction(() => ({ matches: true })), true);
    assert.equal(supportsHoverInteraction(() => ({ matches: false })), false);

    assert.equal(isDesktopHoverMode({ isMobile: false, supportsHover: true }), true);
    assert.equal(isDesktopHoverMode({ isMobile: true, supportsHover: true }), false);
    assert.equal(isDesktopHoverMode({ isMobile: false, supportsHover: false }), false);

    // Desktop hover uses sidebarHovered rather than persistedCollapsed
    assert.equal(
      resolveEffectiveSidebarCollapsed({
        isMobile: false,
        supportsHover: true,
        sidebarHovered: false,
        persistedCollapsed: false,
      }),
      true
    );
    assert.equal(
      resolveEffectiveSidebarCollapsed({
        isMobile: false,
        supportsHover: true,
        sidebarHovered: true,
        persistedCollapsed: true,
      }),
      false
    );
    // Touch-only or mobile falls back to persistedCollapsed
    assert.equal(
      resolveEffectiveSidebarCollapsed({
        isMobile: false,
        supportsHover: false,
        sidebarHovered: false,
        persistedCollapsed: false,
      }),
      false
    );

    const mockChild = {};
    const mockSidebar = { contains: (n) => n === mockSidebar || n === mockChild };
    const mockTrigger = { contains: (n) => n === mockTrigger };
    assert.equal(isNodeInsideSidebarArea(mockChild, mockSidebar, mockTrigger), true);
    assert.equal(isNodeInsideSidebarArea(mockTrigger, mockSidebar, mockTrigger), true);
    assert.equal(isNodeInsideSidebarArea({}, mockSidebar, mockTrigger), false);

    // Regression: browser Node.prototype.contains throws TypeError when relatedTarget is window or non-Node
    const prevNode = globalThis.Node;
    class FakeNode {
      contains(target) {
        if (!(target instanceof FakeNode)) {
          throw new TypeError("Failed to execute 'contains' on 'Node': parameter 1 is not of type 'Node'.");
        }
        return target === this;
      }
    }
    globalThis.Node = FakeNode;
    try {
      const domSidebar = new FakeNode();
      const domTrigger = new FakeNode();
      assert.equal(isNodeInsideSidebarArea(domSidebar, domSidebar, domTrigger), true);
      assert.equal(isNodeInsideSidebarArea({ notANode: true }, domSidebar, domTrigger), false);
      assert.equal(isNodeInsideSidebarArea(null, domSidebar, domTrigger), false);
    } finally {
      globalThis.Node = prevNode;
    }
  });

  test("Desktop: expands on sidebar or trigger mouseEnter, ignores child moves/clicks, collapses smoothly on mouseLeave", async () => {
    const harness = await loadMainLayoutHarness({
      initialWidth: 1440,
      hoverSupported: true,
      initialPath: "/items",
      persistedCollapsed: false,
    });

    try {
      // 1. Default desktop state starts collapsed (w-[60px]) with minimal ease-out collapse timing (180ms)
      let view = harness.render();
      assert.equal(view.aside.props["data-hover-mode"], "true");
      assert.equal(view.aside.props["data-collapsed"], "true");
      assert.ok(view.aside.props.className.includes("w-[60px]"));
      assert.ok(view.aside.props.className.includes("duration-[180ms]"));
      assert.ok(view.aside.props.className.includes("transition-[width,transform]"));
      assert.ok(view.aside.props.className.includes("ease-out"));
      assert.ok(view.aside.props.className.includes("motion-reduce:transition-none"));

      // Nav labels use only subtle opacity transition without sliding/display:none/text wrapping
      const collapsedDashLabel = collectNodes(
        view.aside,
        (n) => n.type === "span" && collectText(n) === "Dashboard"
      )[0];
      assert.ok(collapsedDashLabel.props.className.includes("transition-opacity"));
      assert.ok(collapsedDashLabel.props.className.includes("opacity-0"));
      assert.ok(collapsedDashLabel.props.className.includes("whitespace-nowrap"));
      assert.equal(collapsedDashLabel.props.className.includes("-translate-x"), false);
      assert.equal(collapsedDashLabel.props.className.trim().split(/\s+/).includes("hidden"), false);

      // Global stylesheet respects prefers-reduced-motion and ease-out timing
      const indexCss = fs.readFileSync(path.join(FRONTEND_ROOT, "src/index.css"), "utf8");
      assert.ok(indexCss.includes("@media (prefers-reduced-motion: reduce)"));
      assert.ok(indexCss.includes("transition-timing-function: ease-out"));

      // Main layout wrapper adapts smoothly in sync via flex-1 + ease-out
      const mainWrapper = collectNodes(
        view.tree,
        (n) => n.type === "div" && String(n.props.className || "").includes("flex-1 flex flex-col min-w-0")
      )[0];
      assert.ok(mainWrapper.props.className.includes("duration-[180ms]"));
      assert.ok(mainWrapper.props.className.includes("ease-out"));
      assert.ok(mainWrapper.props.className.includes("motion-reduce:transition-none"));

      // 2. Clicking hamburger button on desktop is unnecessary / does not toggle Redux sidebar
      view.triggerBtn.props.onClick();
      assert.equal(
        harness.dispatchedActions.some((a) => a.type === "ui/toggleSidebar"),
        false,
        "Desktop hamburger click must not mutate persisted toggleSidebar"
      );

      // 3. Mouse enters hamburger trigger area -> sidebar expands smoothly (200ms ease-out) alongside main content
      view.triggerBtn.props.onMouseEnter({ clientX: 80, clientY: 28 });
      view = harness.render();
      assert.equal(view.aside.props["data-collapsed"], "false");
      assert.ok(view.aside.props.className.includes("w-60"));
      assert.ok(view.aside.props.className.includes("duration-200"));
      assert.ok(view.aside.props.className.includes("ease-out"));
      const expandedMainWrapper = collectNodes(
        view.tree,
        (n) => n.type === "div" && String(n.props.className || "").includes("flex-1 flex flex-col min-w-0")
      )[0];
      assert.ok(expandedMainWrapper.props.className.includes("duration-200"));

      // 4. Moving from trigger into sidebar must NOT collapse
      view.triggerBtn.props.onMouseLeave({ relatedTarget: harness.sidebarNode });
      view.aside.props.onMouseEnter({ clientX: 50, clientY: 120 });
      await new Promise((r) => setTimeout(r, harness.hoverExports.HOVER_COLLAPSE_DELAY_MS + 40));
      view = harness.render();
      assert.equal(view.aside.props["data-collapsed"], "false");

      // 5. Moving between nav items & submenu items inside sidebar must NOT collapse
      view.aside.props.onMouseLeave({ relatedTarget: harness.navChildNode });
      await new Promise((r) => setTimeout(r, harness.hoverExports.HOVER_COLLAPSE_DELAY_MS + 40));
      view = harness.render();
      assert.equal(view.aside.props["data-collapsed"], "false");

      // 6. Submenu navigation & route highlight preserved while expanded
      const masterGroupBtn = collectNodes(
        view.aside,
        (n) => n.type === "button" && collectText(n).includes("Master")
      )[0];
      masterGroupBtn.props.onClick();
      assert.ok(
        harness.dispatchedActions.some((a) => a.type === "ui/toggleNavGroup" && a.payload === "master-module")
      );
      const itemLink = collectNodes(
        view.aside,
        (n) => n.type === "a" && n.props.href === "/items"
      )[0];
      assert.equal(itemLink.props["data-active"], "true");

      // Permission check preserved: Quality Inspections (hidden/unpermitted) omitted
      const hiddenLink = collectNodes(
        view.aside,
        (n) => n.type === "a" && n.props.href === "/quality-inspections"
      )[0];
      assert.equal(hiddenLink, undefined);

      // Navigating via sidebar link keeps desktop sidebar expanded while mouse stays inside
      const clientLink = collectNodes(
        view.aside,
        (n) => n.type === "a" && n.props.href === "/clients"
      )[0];
      clientLink.props.onClick();
      view = harness.render();
      assert.equal(view.aside.props["data-collapsed"], "false");

      // 7. Mouse leaves entire sidebar area -> automatically collapses
      view.aside.props.onMouseLeave({ relatedTarget: harness.outsideNode });
      await new Promise((r) => setTimeout(r, harness.hoverExports.HOVER_COLLAPSE_DELAY_MS + 40));
      view = harness.render();
      assert.equal(view.aside.props["data-collapsed"], "true");
      assert.ok(view.aside.props.className.includes("w-[60px]"));

      // 8. Regression: Mouse leaves to a non-Node target (e.g. window) without throwing TypeError
      view.aside.props.onMouseEnter({ clientX: 50, clientY: 120 });
      view = harness.render();
      assert.equal(view.aside.props["data-collapsed"], "false");
      const strictContains = (origFn) => (target) => {
        if (target && target.isFakeWindow) {
          throw new TypeError("Failed to execute 'contains' on 'Node': parameter 1 is not of type 'Node'.");
        }
        return origFn(target);
      };
      harness.sidebarNode.contains = strictContains(harness.sidebarNode.contains);
      harness.triggerNode.contains = strictContains(harness.triggerNode.contains);
      assert.doesNotThrow(() => {
        view.aside.props.onMouseLeave({ relatedTarget: { isFakeWindow: true } });
      });
      await new Promise((r) => setTimeout(r, harness.hoverExports.HOVER_COLLAPSE_DELAY_MS + 40));
      view = harness.render();
      assert.equal(view.aside.props["data-collapsed"], "true");
    } finally {
      harness.cleanup();
    }
  });

  test("Mobile & Touch devices preserve click-based sidebar behavior and ignore hover", async () => {
    // A. Mobile viewport (<1024px)
    const mobileHarness = await loadMainLayoutHarness({
      initialWidth: 768,
      hoverSupported: false,
      initialPath: "/dashboard",
    });

    try {
      let view = mobileHarness.render();
      assert.equal(view.aside.props["data-hover-mode"], "false");
      assert.ok(view.aside.props.className.includes("-translate-x-full"));
      assert.equal(view.aside.props.onMouseEnter, undefined);
      assert.equal(view.triggerBtn.props.onMouseEnter, undefined);

      // Clicking hamburger toggles mobile drawer open/closed
      view.triggerBtn.props.onClick();
      assert.ok(mobileHarness.dispatchedActions.some((a) => a.type === "ui/toggleMobileSidebar"));
      assert.equal(mobileHarness.uiState.mobileSidebarOpen, true);

      view = mobileHarness.render();
      assert.ok(view.aside.props.className.includes("translate-x-0"));

      // Clicking nav link closes mobile drawer
      const dashLink = collectNodes(view.aside, (n) => n.type === "a" && n.props.href === "/dashboard")[0];
      dashLink.props.onClick();
      assert.equal(mobileHarness.uiState.mobileSidebarOpen, false);
    } finally {
      mobileHarness.cleanup();
    }

    // B. Wide touch-only tablet (>=1024px, hover: none)
    const tabletHarness = await loadMainLayoutHarness({
      initialWidth: 1180,
      hoverSupported: false,
      persistedCollapsed: true,
    });

    try {
      let view = tabletHarness.render();
      assert.equal(view.aside.props["data-hover-mode"], "false");
      assert.equal(view.aside.props["data-collapsed"], "true");
      assert.equal(view.aside.props.onMouseEnter, undefined);

      // Click toggles sidebar on touch tablet
      view.triggerBtn.props.onClick();
      assert.ok(tabletHarness.dispatchedActions.some((a) => a.type === "ui/toggleSidebar"));
      assert.equal(tabletHarness.uiState.sidebarCollapsed, false);

      view = tabletHarness.render();
      assert.equal(view.aside.props["data-collapsed"], "false");
      assert.ok(view.aside.props.className.includes("w-60"));
    } finally {
      tabletHarness.cleanup();
    }
  });
});
