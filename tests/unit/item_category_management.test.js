import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_ROOT = path.resolve(__dirname, "../..");

const {
  DEFAULT_ITEM_CATEGORY_CODES,
  FIXED_SYSTEM_CATEGORY_CODES,
  isFixedSystemCategory,
  isSystemInternalCategoryCode,
} = await import("../../src/utils/itemCategoryHelpers.js");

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

describe("Item Categories – Editable Default & Custom Category Management - Frontend", () => {
  test("itemCategoryHelpers unlocks RAW, FILTER, COIL, AHU and preserves internal sequence protection", () => {
    assert.deepEqual(DEFAULT_ITEM_CATEGORY_CODES, ["RAW", "FILTER", "COIL", "AHU"]);
    assert.deepEqual(FIXED_SYSTEM_CATEGORY_CODES, []);
    assert.equal(isFixedSystemCategory({ categoryCode: "RAW", isSystemFixed: true }), false);
    assert.equal(isFixedSystemCategory({ categoryCode: "FILTER", isSystemFixed: false }), false);
    assert.equal(isFixedSystemCategory({ categoryCode: "COIL", isSystemFixed: true }), false);
    assert.equal(isFixedSystemCategory({ categoryCode: "AHU", isSystemFixed: true }), false);
    assert.equal(isFixedSystemCategory({ categoryCode: "PRE_FILTER", isSystemFixed: false }), false);
    assert.equal(isFixedSystemCategory({ categoryCode: "CAT-WO-01" }), true);
    assert.equal(isFixedSystemCategory({ categoryCode: "CAT-INV" }), true);
  });

  test("ItemCategoryList enables View/Edit/Deactivate/Activate without Fixed or Protected badges and enforces permission gating", async () => {
    const src = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/item-categories/ItemCategoryList.jsx"), "utf8");
    const compiled = await transform(src, {
      loader: "jsx",
      format: "cjs",
      jsx: "transform",
      jsxFactory: "React.createElement",
      jsxFragment: "React.Fragment",
    });

    const renderList = ({ allowEdit = true, isAdmin = true } = {}) => {
      const hooks = createHooks();
      const icons = new Proxy({}, { get: (_t, p) => (props) => hooks.React.createElement("svg", { "data-icon": p, ...props }) });
      const rowRenderMap = new Map();
      const statusCalls = [];
      const mod = { exports: {} };

      vm.runInNewContext(compiled.code, {
        module: mod,
        exports: mod.exports,
        window: globalThis.window,
        require: (id) => {
          if (id === "react") return { ...hooks.React, default: hooks.React };
          if (id === "../../features/masterData/masterDataApi") {
            return {
              useGetItemCategoriesQuery: () => ({
                isLoading: false,
                refetch: () => {},
                data: {
                  itemCategories: [
                    { _id: "c-raw", categoryCode: "RAW", categoryName: "Raw", status: "active", isSystemFixed: true, itemGroup: { _id: "g1", groupName: "Raw" } },
                    { _id: "c-flt", categoryCode: "FILTER", categoryName: "Filter", status: "active", isSystemFixed: true, itemGroup: { _id: "g2", groupName: "Filter" } },
                    { _id: "c-coil", categoryCode: "COIL", categoryName: "Coil", status: "inactive", isSystemFixed: true, itemGroup: { _id: "g3", groupName: "Coil" } },
                    { _id: "c-ahu", categoryCode: "AHU", categoryName: "AHU", status: "active", isSystemFixed: true, itemGroup: { _id: "g4", groupName: "AHU" } },
                    { _id: "c-cust1", categoryCode: "PRE_FLT", categoryName: "Pre Filters", status: "active", isSystemFixed: false, itemGroup: { _id: "g2", groupName: "Filter" } },
                    { _id: "c-cust2", categoryCode: "SEAL_IND", categoryName: "Industrial Sealant", status: "inactive", isSystemFixed: false, itemGroup: { _id: "g1", groupName: "Raw" } },
                  ],
                },
              }),
              useUpdateItemCategoryStatusMutation: () => [
                (args) => ({ unwrap: async () => { statusCalls.push(args); return { success: true }; } }),
              ],
              useDeleteItemCategoryMutation: () => [() => ({ unwrap: async () => ({ success: true }) })],
            };
          }
          if (id === "../../context/AuthContext") {
            return {
              useAuth: () => ({
                hasPermission: (perm) => {
                  if (perm === "ITEM_CATEGORY_EDIT" || perm === "ITEM_CATEGORY_CREATE") return allowEdit;
                  return true;
                },
                user: { roles: [{ roleName: isAdmin ? "Admin" : "Viewer" }], permissions: [] },
              }),
            };
          }
          if (id === "../../utils/itemCategoryHelpers") return { DEFAULT_ITEM_CATEGORY_CODES, isSystemInternalCategoryCode };
          if (id === "../../components/ui/PageHeader") return ({ title, actions }) => hooks.React.createElement("div", {}, title, actions);
          if (id === "../../components/ui/DataTable") {
            return ({ columns, data }) => hooks.React.createElement(
              "div",
              {},
              ...(data || []).map((row) => {
                const cells = columns.map((c) => (c.render ? c.render(row[c.key], row) : row[c.key]));
                const rowNode = hooks.React.createElement("div", { key: row._id, "data-row": row.categoryCode }, ...cells);
                rowRenderMap.set(row.categoryCode, rowNode);
                return rowNode;
              })
            );
          }
          if (id === "../../components/ui/Button") return ({ children, onClick, ...p }) => hooks.React.createElement("button", { onClick, ...p }, children);
          if (id === "../../components/ui/StatusBadge") return ({ status }) => hooks.React.createElement("span", {}, status);
          if (id === "../../components/ui/Alert") return ({ message }) => hooks.React.createElement("div", {}, message);
          if (id === "../../components/ui/ConfirmDialog") return () => null;
          if (id === "../../components/ui/FormField") {
            return {
              Input: (p) => hooks.React.createElement("input", p),
              Select: ({ children, ...p }) => hooks.React.createElement("select", p, children),
            };
          }
          if (id === "./ItemCategoryFormModal") return () => null;
          if (id === "./ItemCategoryDetailModal") return () => null;
          if (id === "lucide-react") return icons;
          throw new Error(`Unexpected ItemCategoryList import: ${id}`);
        },
      });

      const ItemCategoryList = mod.exports.default;
      hooks.reset();
      const tree = ItemCategoryList({});
      return { tree, rowRenderMap, statusCalls };
    };

    const origConfirm = globalThis.window?.confirm;
    globalThis.window = { confirm: () => true, scrollTo: () => {} };

    try {
      const { tree, rowRenderMap, statusCalls } = renderList({ allowEdit: true, isAdmin: true });
      const fullText = textContent(tree);

      assert.ok(fullText.includes("Add Category"));
      assert.equal(fullText.includes("Fixed"), false);
      assert.equal(fullText.includes("Protected"), false);

      // All 4 default categories (RAW, FILTER, COIL, AHU) must have View, Edit, and Deactivate/Activate
      for (const code of ["RAW", "FILTER", "COIL", "AHU"]) {
        const rowNode = rowRenderMap.get(code);
        assert.ok(rowNode, `${code} row must exist`);
        assert.equal(collectNodes(rowNode, (n) => n.type === "button" && textContent(n).includes("View")).length, 1);
        assert.equal(collectNodes(rowNode, (n) => n.type === "button" && textContent(n).includes("Edit")).length, 1);
        assert.equal(collectNodes(rowNode, (n) => n.type === "button" && textContent(n).includes("Delete")).length, 1);
      }

      // Active RAW category toggles to inactive
      const rawDeactBtn = collectNodes(rowRenderMap.get("RAW"), (n) => n.type === "button" && textContent(n).includes("Deactivate"))[0];
      assert.ok(rawDeactBtn);
      await rawDeactBtn.props.onClick();
      assert.deepEqual(JSON.parse(JSON.stringify(statusCalls[0])), { id: "c-raw", status: "inactive" });

      // Inactive COIL category toggles back to active
      const coilReactBtn = collectNodes(rowRenderMap.get("COIL"), (n) => n.type === "button" && textContent(n).includes("Activate"))[0];
      assert.ok(coilReactBtn);
      await coilReactBtn.props.onClick();
      assert.deepEqual(JSON.parse(JSON.stringify(statusCalls[1])), { id: "c-coil", status: "active" });

      // Active & inactive custom categories continue working normally
      const cust1DeactBtn = collectNodes(rowRenderMap.get("PRE_FLT"), (n) => n.type === "button" && textContent(n).includes("Deactivate"))[0];
      await cust1DeactBtn.props.onClick();
      assert.deepEqual(JSON.parse(JSON.stringify(statusCalls[2])), { id: "c-cust1", status: "inactive" });

      const cust2ReactBtn = collectNodes(rowRenderMap.get("SEAL_IND"), (n) => n.type === "button" && textContent(n).includes("Activate"))[0];
      await cust2ReactBtn.props.onClick();
      assert.deepEqual(JSON.parse(JSON.stringify(statusCalls[3])), { id: "c-cust2", status: "active" });

      // Unauthorized users still have no Edit / Deactivate / Delete actions
      const readOnly = renderList({ allowEdit: false, isAdmin: false });
      const rawReadOnly = readOnly.rowRenderMap.get("RAW");
      assert.equal(collectNodes(rawReadOnly, (n) => n.type === "button" && textContent(n).includes("View")).length, 1);
      assert.equal(collectNodes(rawReadOnly, (n) => n.type === "button" && textContent(n).includes("Edit")).length, 0);
      assert.equal(collectNodes(rawReadOnly, (n) => n.type === "button" && textContent(n).includes("Deactivate")).length, 0);
      assert.equal(collectNodes(rawReadOnly, (n) => n.type === "button" && textContent(n).includes("Delete")).length, 0);
    } finally {
      if (origConfirm) globalThis.window.confirm = origConfirm;
    }
  });

  test("ItemCategoryDetailModal displays Edit Category for RAW, FILTER, COIL, AHU and custom categories without Fixed badges", async () => {
    const src = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/item-categories/ItemCategoryDetailModal.jsx"), "utf8");
    const compiled = await transform(src, {
      loader: "jsx",
      format: "cjs",
      jsx: "transform",
      jsxFactory: "React.createElement",
      jsxFragment: "React.Fragment",
    });

    const renderDetail = (category, canEdit = true) => {
      const hooks = createHooks();
      const icons = new Proxy({}, { get: (_t, p) => (props) => hooks.React.createElement("svg", { "data-icon": p, ...props }) });
      const mod = { exports: {} };
      vm.runInNewContext(compiled.code, {
        module: mod,
        exports: mod.exports,
        require: (id) => {
          if (id === "react") return { ...hooks.React, default: hooks.React };
          if (id === "../../components/ui/Modal") return ({ isOpen, footer, children }) => (isOpen ? hooks.React.createElement("div", { footer }, children) : null);
          if (id === "../../components/ui/Button") return ({ children, onClick, ...p }) => hooks.React.createElement("button", { onClick, ...p }, children);
          if (id === "../../components/ui/StatusBadge") return ({ status }) => hooks.React.createElement("span", {}, status);
          if (id === "../../components/ui/Alert") return ({ message }) => hooks.React.createElement("div", {}, message);
          if (id === "../../components/ui/FormField") return { FormField: ({ children }) => hooks.React.createElement("div", {}, children), Select: () => null, Input: () => null };
          if (id === "../../features/masterData/masterDataApi") {
            return {
              useGetCategorySpecificationsQuery: () => ({ data: { specifications: [] }, isLoading: false }),
              useGetSpecificationsQuery: () => ({ data: { specifications: [] } }),
              useAssignCategorySpecificationMutation: () => [() => ({ unwrap: async () => {} })],
              useUpdateCategorySpecificationMutation: () => [() => ({ unwrap: async () => {} })],
              useRemoveCategorySpecificationMutation: () => [() => ({ unwrap: async () => {} })],
            };
          }
          if (id === "lucide-react") return icons;
          throw new Error(`Unexpected ItemCategoryDetailModal import: ${id}`);
        },
      });
      hooks.reset();
      return mod.exports.default({ isOpen: true, category, onClose: () => {}, onEdit: () => {}, canEdit });
    };

    for (const code of ["RAW", "FILTER", "COIL", "AHU"]) {
      const tree = renderDetail({ _id: `id-${code}`, categoryCode: code, categoryName: code, status: "active", isSystemFixed: true }, true);
      const txt = textContent(tree);
      assert.equal(txt.includes("Predefined Fixed Category"), false);
      assert.equal(collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Edit Category")).length, 1);

      const roTree = renderDetail({ _id: `id-${code}`, categoryCode: code, categoryName: code, status: "active" }, false);
      assert.equal(collectNodes(roTree, (n) => n.type === "button" && textContent(n).includes("Edit Category")).length, 0);
    }

    const customTree = renderDetail({ _id: "c2", categoryCode: "PRE_FLT", categoryName: "Pre Filters", status: "active" }, true);
    assert.equal(collectNodes(customTree, (n) => n.type === "button" && textContent(n).includes("Edit Category")).length, 1);
  });

  test("ItemCategoryFormModal allows editing RAW, FILTER, COIL, AHU and creating custom categories", async () => {
    const src = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/item-categories/ItemCategoryFormModal.jsx"), "utf8");
    const compiled = await transform(src, {
      loader: "jsx",
      format: "cjs",
      jsx: "transform",
      jsxFactory: "React.createElement",
      jsxFragment: "React.Fragment",
    });

    const hooks = createHooks();
    const icons = new Proxy({}, { get: (_t, p) => (props) => hooks.React.createElement("svg", { "data-icon": p, ...props }) });
    const createdPayloads = [];
    const updatedPayloads = [];
    const mod = { exports: {} };

    vm.runInNewContext(compiled.code, {
      module: mod,
      exports: mod.exports,
      setTimeout,
      require: (id) => {
        if (id === "react") return { ...hooks.React, default: hooks.React };
        if (id === "../../features/masterData/masterDataApi") {
          return {
            useCreateItemCategoryMutation: () => [(payload) => ({ unwrap: async () => { createdPayloads.push(payload); return { success: true }; } })],
            useUpdateItemCategoryMutation: () => [(payload) => ({ unwrap: async () => { updatedPayloads.push(payload); return { success: true }; } })],
            useGetItemGroupsQuery: () => ({ data: { itemGroups: [{ _id: "g2", groupCode: "NTF-FL-101", groupName: "Filter", status: "active" }] }, isLoading: false }),
          };
        }
        if (id === "../../components/ui/Modal") return ({ isOpen, title, footer, children }) => (isOpen ? hooks.React.createElement("div", { footer }, title, children) : null);
        if (id === "../../components/ui/Button") return ({ children, onClick, ...p }) => hooks.React.createElement("button", { onClick, ...p }, children);
        if (id === "../../components/ui/Alert") return ({ message }) => hooks.React.createElement("div", { "data-alert": "true" }, message);
        if (id === "../../components/ui/FormField") {
          return {
            FormField: ({ children }) => hooks.React.createElement("div", {}, children),
            Input: (p) => hooks.React.createElement("input", p),
            Select: ({ children, ...p }) => hooks.React.createElement("select", p, children),
          };
        }
        if (id === "../../utils/itemCategoryHelpers") return { isSystemInternalCategoryCode };
        if (id === "lucide-react") return icons;
        throw new Error(`Unexpected ItemCategoryFormModal import: ${id}`);
      },
    });

    const ItemCategoryFormModal = mod.exports.default;

    // 1. Edit existing default FILTER category cleanly without disabled fields or protected alert
    const filterCat = {
      _id: "c-flt",
      categoryCode: "FILTER",
      categoryName: "Filter",
      itemGroup: { _id: "g2", groupName: "Filter" },
      description: "Filter product category",
      status: "active",
      isSystemFixed: true,
    };
    hooks.reset();
    let editTree = ItemCategoryFormModal({ isOpen: true, category: filterCat, onClose: () => {}, onSuccess: () => {} });
    assert.equal(textContent(editTree).includes("protected and cannot be modified"), false);

    collectNodes(editTree, (n) => n.type === "input" && n.props.name === "categoryName")[0].props.onChange({ target: { name: "categoryName", value: "HEPA & ULPA Filters" } });
    collectNodes(editTree, (n) => n.type === "input" && n.props.name === "description")[0].props.onChange({ target: { name: "description", value: "Updated Filter Scope" } });

    hooks.reset();
    editTree = ItemCategoryFormModal({ isOpen: true, category: filterCat, onClose: () => {}, onSuccess: () => {} });
    await collectNodes(editTree, (n) => n.type === "button" && textContent(n).includes("Update Category"))[0].props.onClick({ preventDefault: () => {} });
    assert.deepEqual(JSON.parse(JSON.stringify(updatedPayloads[0])), {
      id: "c-flt",
      categoryCode: "FILTER",
      categoryName: "HEPA & ULPA Filters",
      itemGroup: "g2",
      description: "Updated Filter Scope",
      status: "active",
    });

    // 2. Create custom category continues working normally and still rejects internal sequence codes (CAT-WO-01)
    const hooks2 = createHooks();
    const icons2 = new Proxy({}, { get: (_t, p) => (props) => hooks2.React.createElement("svg", { "data-icon": p, ...props }) });
    const mod2 = { exports: {} };
    vm.runInNewContext(compiled.code, {
      module: mod2,
      exports: mod2.exports,
      setTimeout,
      require: (id) => {
        if (id === "react") return { ...hooks2.React, default: hooks2.React };
        if (id === "../../features/masterData/masterDataApi") {
          return {
            useCreateItemCategoryMutation: () => [(payload) => ({ unwrap: async () => { createdPayloads.push(payload); return { success: true }; } })],
            useUpdateItemCategoryMutation: () => [() => ({ unwrap: async () => ({ success: true }) })],
            useGetItemGroupsQuery: () => ({ data: { itemGroups: [{ _id: "g2", groupCode: "NTF-FL-101", groupName: "Filter", status: "active" }] }, isLoading: false }),
          };
        }
        if (id === "../../components/ui/Modal") return ({ isOpen, title, footer, children }) => (isOpen ? hooks2.React.createElement("div", { footer }, title, children) : null);
        if (id === "../../components/ui/Button") return ({ children, onClick, ...p }) => hooks2.React.createElement("button", { onClick, ...p }, children);
        if (id === "../../components/ui/Alert") return ({ message }) => hooks2.React.createElement("div", { "data-alert": "true" }, message);
        if (id === "../../components/ui/FormField") {
          return {
            FormField: ({ children }) => hooks2.React.createElement("div", {}, children),
            Input: (p) => hooks2.React.createElement("input", p),
            Select: ({ children, ...p }) => hooks2.React.createElement("select", p, children),
          };
        }
        if (id === "../../utils/itemCategoryHelpers") return { isSystemInternalCategoryCode };
        if (id === "lucide-react") return icons2;
        throw new Error(`Unexpected ItemCategoryFormModal import: ${id}`);
      },
    });
    const CreateModal = mod2.exports.default;
    hooks2.reset();
    let createTree = CreateModal({ isOpen: true, category: null, onClose: () => {}, onSuccess: () => {} });
    collectNodes(createTree, (n) => n.type === "select" && n.props.name === "itemGroup")[0].props.onChange({ target: { name: "itemGroup", value: "g2" } });
    collectNodes(createTree, (n) => n.type === "input" && n.props.name === "categoryCode")[0].props.onChange({ target: { name: "categoryCode", value: "bag_flt" } });
    collectNodes(createTree, (n) => n.type === "input" && n.props.name === "categoryName")[0].props.onChange({ target: { name: "categoryName", value: "Bag Filters" } });
    collectNodes(createTree, (n) => n.type === "input" && n.props.name === "description")[0].props.onChange({ target: { name: "description", value: "Pocket bag filters" } });

    hooks2.reset();
    createTree = CreateModal({ isOpen: true, category: null, onClose: () => {}, onSuccess: () => {} });
    await collectNodes(createTree, (n) => n.type === "button" && textContent(n).includes("Create Category"))[0].props.onClick({ preventDefault: () => {} });
    assert.deepEqual(JSON.parse(JSON.stringify(createdPayloads[0])), {
      categoryCode: "BAG_FLT",
      categoryName: "Bag Filters",
      itemGroup: "g2",
      description: "Pocket bag filters",
      status: "active",
    });
  });

  test("ItemFormModal hides inactive categories in Create mode and preserves historical inactive category in Edit mode", () => {
    const formSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/items/ItemFormModal.jsx"), "utf8");
    assert.ok(formSrc.includes("Preserve historical inactive category only when editing an existing item"));
    assert.ok(formSrc.includes("c.status === 'active' && !isSystemCode(c.categoryCode)"));
    assert.ok(formSrc.includes("c.status === 'inactive' ? ' — Inactive' : ''"));
  });
});
