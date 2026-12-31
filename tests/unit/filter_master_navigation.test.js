import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";
import { tryResolveItemFormSubcomponent } from "./helpers/loadItemSubcomponents.js";
import * as listingHelpers from "../../src/utils/itemListingFilters.js";
import * as filterCfmHelper from "../../src/utils/filterCfmHelper.js";
import * as rawMaterialPriceHelper from "../../src/utils/rawMaterialPriceHelper.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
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
      if (typeof type === "function") return type(merged);
      return { type, props: merged };
    },
    useState: (init) => {
      const i = idx++;
      if (!(i in states)) states[i] = typeof init === "function" ? init() : init;
      const setState = (next) => {
        states[i] = typeof next === "function" ? next(states[i]) : next;
      };
      return [states[i], setState];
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
  if (Array.isArray(node)) {
    node.forEach((child) => collectNodes(child, pred, out));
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
  if (Array.isArray(node)) return node.map(textContent).join(" ").replace(/\s+/g, " ").trim();
  if (typeof node === "object" && node.props) {
    return [
      textContent(node.props.children),
      textContent(node.props.footer),
      textContent(node.props.actions),
      node.props.title || "",
      node.props.message || "",
    ]
      .filter(Boolean)
      .join(" ")
      .replace(/\s+/g, " ")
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

async function compileJsx(relPath, customRequire) {
  const src = fs.readFileSync(path.join(FRONTEND_ROOT, relPath), "utf8");
  const { code } = await transform(src, {
    loader: "jsx",
    format: "cjs",
    jsx: "transform",
    jsxFactory: "React.createElement",
    jsxFragment: "React.Fragment",
  });
  const mod = { exports: {} };
  const fn = new Function("require", "module", "exports", code);
  fn(customRequire, mod, mod.exports);
  return mod.exports.default || mod.exports;
}

function createItemFormUiStubs(React) {
  const uiStubs = {
    Button: ({ children, onClick, disabled, ...rest }) =>
      React.createElement("button", { onClick, disabled, ...rest }, children),
    Modal: ({ isOpen, title, children, footer }) =>
      isOpen ? React.createElement("div", { "data-modal": title }, title, children, footer) : null,
    Alert: ({ message, children }) => React.createElement("div", { "data-alert": true }, message || children),
    FormField: ({ label, children }) => React.createElement("label", {}, label, children),
    Input: (props) => React.createElement("input", props),
    Select: ({ options = [], ...props }) =>
      React.createElement(
        "select",
        props,
        options.map((o) => React.createElement("option", { key: o.value, value: o.value }, o.label))
      ),
  };
  return uiStubs;
}

async function loadItemFormModal(React) {
  const itemFormConstants = await compileJsx("src/pages/items/components/itemFormConstants.js", (id) => {
    if (id === "lucide-react") return iconStub;
    throw new Error(`Unexpected constants import: ${id}`);
  });

  const uiStubs = createItemFormUiStubs(React);

  const ItemFormModal = await compileJsx("src/pages/items/ItemFormModal.jsx", (id) => {
    if (id === "react") return { ...React, default: React };
    if (id === "lucide-react") return iconStub;
    const subcomp = tryResolveItemFormSubcomponent(id, {
      React,
      icons: iconStub,
      uiStubs,
      priceHelper: rawMaterialPriceHelper,
    });
    if (subcomp) return subcomp;
    if (id === "./components/itemFormConstants") return itemFormConstants;
    if (id === "../../utils/filterCfmHelper") return filterCfmHelper;
    if (id === "../../utils/itemListingFilters") return listingHelpers;
    if (id === "../../utils/rawMaterialPriceHelper") return rawMaterialPriceHelper;
    if (id === "../../components/drawing/DrawingSelector") return () => null;
    if (id === "../../components/items/DuplicateItemConfirmModal") return () => null;
    if (id === "../../features/products/productsApi") {
      return new Proxy(
        {
          useCreateItemMutation: () => [async () => ({}), { isLoading: false }],
          useUpdateItemMutation: () => [async () => ({}), { isLoading: false }],
          useRemoveItemImageMutation: () => [async () => ({}), {}],
          useUploadItemImageMutation: () => [async () => ({}), {}],
          useLazyCheckDuplicateItemQuery: () => [async () => ({ data: { hasDuplicates: false } }), {}],
          useLazyGetNextItemCodeQuery: () => [async () => ({ data: { nextCode: "ITEM-000100" } }), {}],
          useGetNextItemCodeQuery: () => ({ data: { nextCode: "ITEM-000100" } }),
        },
        {
          get(target, prop) {
            if (prop in target) return target[prop];
            if (String(prop).startsWith("useLazy") || String(prop).endsWith("Mutation")) {
              return () => [async () => ({ data: {} }), {}];
            }
            return () => ({ data: {} });
          },
        }
      );
    }
    if (id === "../../features/masterData/masterDataApi") {
      return new Proxy(
        {
          useGetUOMsQuery: () => ({ data: { uoms: [{ _id: "uom-1", uomCode: "NOS", uomName: "Numbers" }] } }),
          useGetUomsQuery: () => ({ data: { uoms: [{ _id: "uom-1", uomCode: "NOS", uomName: "Numbers" }] } }),
          useGetItemGroupsQuery: () => ({
            data: {
              itemGroups: [
                { _id: "grp-raw", groupName: "Raw Material", code: "RAW" },
                { _id: "grp-filter", groupName: "Filter", code: "FILTER" },
                { _id: "grp-coil", groupName: "Coil", code: "COIL" },
                { _id: "grp-ahu", groupName: "AHU", code: "AHU" },
              ],
            },
          }),
          useGetItemCategoriesQuery: () => ({
            data: {
              itemCategories: [
                { _id: "cat-raw", categoryName: "Raw Material", categoryCode: "RAW" },
                { _id: "cat-filter", categoryName: "Filter", categoryCode: "FILTER" },
                { _id: "cat-coil", categoryName: "Coil", categoryCode: "COIL" },
                { _id: "cat-ahu", categoryName: "AHU", categoryCode: "AHU" },
              ],
            },
          }),
          useGetCategorySpecificationsQuery: () => ({ data: { specifications: [] } }),
          useGetFilterGradesQuery: () => ({ data: { filterGrades: [] } }),
          useGetSpecificationsQuery: () => ({ data: { specifications: [] } }),
          useGetMocsQuery: () => ({ data: { mocs: [] } }),
          useCreateMocMutation: () => [async () => ({}), {}],
          useGetFaceVelocitiesQuery: () => ({ data: { faceVelocities: [] } }),
          useLazyLookupFaceVelocityQuery: () => [async () => ({ data: null }), {}],
        },
        {
          get(target, prop) {
            if (prop in target) return target[prop];
            if (String(prop).startsWith("useLazy") || String(prop).endsWith("Mutation")) {
              return () => [async () => ({ data: {} }), {}];
            }
            return () => ({ data: {} });
          },
        }
      );
    }
    if (id === "../../features/stores/storesApi") {
      return {
        useGetStoresQuery: () => ({ data: { stores: [] } }),
        useGetBinsQuery: () => ({ data: { bins: [] } }),
        useGetStorageLocationsQuery: () => ({ data: { storageLocations: [] } }),
        useGetPlantsQuery: () => ({ data: { plants: [] } }),
      };
    }
    if (id === "../../components/ui/Modal") return uiStubs.Modal;
    if (id === "../../components/ui/Button") return uiStubs.Button;
    if (id === "../../components/ui/Alert") return uiStubs.Alert;
    if (id === "../../components/ui/FormField") {
      return { FormField: uiStubs.FormField, Input: uiStubs.Input, Select: uiStubs.Select };
    }
    throw new Error(`Unexpected ItemFormModal import: ${id}`);
  });

  return { ItemFormModal, itemFormConstants };
}

describe("Add Item Master Navigation & Filter Master - Frontend", () => {
  test("Add Item Step 1 displays 4 cards (AHU, Filter, Coil, Raw Material) and routes AHU -> /ahus, Filter -> /filters, Coil/Raw Item -> form step 2", async () => {
    const hooks = createHooks();
    const { ItemFormModal, itemFormConstants } = await loadItemFormModal(hooks.React);

    assert.deepEqual(
      itemFormConstants.ITEM_GROUP_CARDS.map((c) => c.productType),
      ["AHU", "FILTER", "COIL", "RAW_ITEM"]
    );

    let ahuRedirected = 0;
    let filterRedirected = 0;
    let closedCount = 0;

    const renderModal = () => {
      hooks.reset();
      return ItemFormModal({
        isOpen: true,
        item: null,
        initialProductType: "RAW_ITEM",
        onClose: () => {
          closedCount += 1;
        },
        onSuccess: () => {},
        onOpenAhuCatalog: () => {
          ahuRedirected += 1;
        },
        onOpenFilterCatalog: () => {
          filterRedirected += 1;
        },
      });
    };

    let tree = renderModal();
    const modalText = textContent(tree);
    assert.ok(modalText.includes("AHU"));
    assert.ok(modalText.includes("Filter"));
    assert.ok(modalText.includes("Coil"));
    assert.ok(modalText.includes("Raw Material"));

    // Select AHU -> Next triggers AHU Master redirect
    let buttons = collectNodes(tree, (n) => n.type === "button" && typeof n.props?.onClick === "function");
    let ahuBtn = buttons.find((b) => textContent(b).includes("AHU"));
    assert.ok(ahuBtn, "Expected AHU selection card button");
    ahuBtn.props.onClick();

    tree = renderModal();
    buttons = collectNodes(tree, (n) => n.type === "button" && typeof n.props?.onClick === "function");
    let nextBtn = buttons.find((b) => textContent(b).includes("Next"));
    assert.ok(nextBtn, "Expected Next button on Step 1");
    await nextBtn.props.onClick();
    assert.equal(ahuRedirected, 1);
    assert.equal(closedCount, 1);

    // Select Filter -> Next triggers Filter Master redirect
    buttons = collectNodes(tree, (n) => n.type === "button" && typeof n.props?.onClick === "function");
    const filterBtn = buttons.find((b) => textContent(b).includes("Filter"));
    assert.ok(filterBtn, "Expected Filter selection card button");
    filterBtn.props.onClick();

    tree = renderModal();
    buttons = collectNodes(tree, (n) => n.type === "button" && typeof n.props?.onClick === "function");
    nextBtn = buttons.find((b) => textContent(b).includes("Next"));
    await nextBtn.props.onClick();
    assert.equal(filterRedirected, 1);
    assert.equal(closedCount, 2);

    // Select Coil -> Next proceeds to Step 2 inside ItemFormModal (no redirect)
    buttons = collectNodes(tree, (n) => n.type === "button" && typeof n.props?.onClick === "function");
    const coilBtn = buttons.find((b) => textContent(b).includes("Coil"));
    assert.ok(coilBtn, "Expected Coil selection card button");
    coilBtn.props.onClick();

    tree = renderModal();
    buttons = collectNodes(tree, (n) => n.type === "button" && typeof n.props?.onClick === "function");
    nextBtn = buttons.find((b) => textContent(b).includes("Next"));
    await nextBtn.props.onClick();
    assert.equal(ahuRedirected, 1);
    assert.equal(filterRedirected, 1);

    tree = renderModal();
    assert.ok(textContent(tree).includes("Item Details"), "Coil Next should move to Step 2 Item Details");

    // Back to Step 1 and select Raw Material -> Next proceeds to Step 2 inside ItemFormModal
    buttons = collectNodes(tree, (n) => n.type === "button" && typeof n.props?.onClick === "function");
    const backBtn = buttons.find((b) => textContent(b).includes("Back"));
    assert.ok(backBtn, "Expected Back button on Step 2");
    backBtn.props.onClick();

    tree = renderModal();
    buttons = collectNodes(tree, (n) => n.type === "button" && typeof n.props?.onClick === "function");
    const rawBtn = buttons.find((b) => textContent(b).includes("Raw Material"));
    assert.ok(rawBtn, "Expected Raw Material selection card button");
    rawBtn.props.onClick();

    tree = renderModal();
    buttons = collectNodes(tree, (n) => n.type === "button" && typeof n.props?.onClick === "function");
    nextBtn = buttons.find((b) => textContent(b).includes("Next"));
    await nextBtn.props.onClick();
    assert.equal(ahuRedirected, 1);
    assert.equal(filterRedirected, 1);

    tree = renderModal();
    assert.ok(textContent(tree).includes("Item Details"), "Raw Material Next should move to Step 2 Item Details");
  });

  test("ItemFormModal in filterOnly mode starts directly at Step 2 with Add Filter title and Filter step labels", async () => {
    const hooks = createHooks();
    const { ItemFormModal } = await loadItemFormModal(hooks.React);

    let filterRedirected = 0;
    const renderFilterModal = () => {
      hooks.reset();
      return ItemFormModal({
        isOpen: true,
        item: null,
        initialProductType: "FILTER",
        filterOnly: true,
        onClose: () => {},
        onSuccess: () => {},
        onOpenFilterCatalog: () => {
          filterRedirected += 1;
        },
      });
    };

    const tree = renderFilterModal();
    const txt = textContent(tree);
    assert.ok(txt.includes("Add Filter"), `Expected Add Filter title, got: ${txt}`);
    assert.ok(txt.includes("Filter Details"));
    assert.ok(txt.includes("Filter Config"));
    assert.ok(txt.includes("Review & Save"));
    assert.equal(txt.includes("Item Group"), false, "filterOnly mode must skip Step 1 Item Group card picker");
    assert.equal(filterRedirected, 0);
  });

  test("ItemList forwards both onOpenAhuCatalog and onOpenFilterCatalog to ItemFormModal", async () => {
    const hooks = createHooks();
    const capturedModalProps = [];

    const ItemList = await compileJsx("src/pages/items/ItemList.jsx", (id) => {
      if (id === "react") return { ...hooks.React, default: hooks.React };
      if (id === "lucide-react") return iconStub;
      if (id === "../../utils/itemListingFilters") return listingHelpers;
      if (id === "../../utils/rawMaterialPriceHelper") return rawMaterialPriceHelper;
      if (id === "../../context/AuthContext") return { useAuth: () => ({ hasPermission: () => true, user: null, isAdmin: true }) };
      if (id === "../../components/ui/PageHeader") return () => null;
      if (id === "../../components/ui/DataTable") return () => null;
      if (id === "../../components/ui/Button") return () => null;
      if (id === "../../components/ui/StatusBadge") return () => null;
      if (id === "../../components/ui/Alert") return () => null;
      if (id === "../../components/ui/Modal") return () => null;
      if (id === "./ItemDetailModal") return () => null;
      if (id === "./DeleteItemModal") return () => null;
      if (id === "./ItemFormModal") {
        return (props) => {
          capturedModalProps.push(props);
          return null;
        };
      }
      if (id === "../../features/products/productsApi") {
        return {
          useGetItemsQuery: () => ({ data: { items: [], total: 0, totalPages: 1 }, isLoading: false, isFetching: false, error: null, refetch: () => {} }),
          useGetItemFilterOptionsQuery: () => ({ data: { filterOptions: {} } }),
          useDeleteItemMutation: () => [async () => ({}), {}],
          useUploadItemImageMutation: () => [async () => ({}), {}],
          useRemoveItemImageMutation: () => [async () => ({}), {}],
        };
      }
      throw new Error(`Unexpected ItemList import: ${id}`);
    });

    const onOpenAhuCatalog = () => {};
    const onOpenFilterCatalog = () => {};
    hooks.reset();
    ItemList({ onOpenAhuCatalog, onOpenFilterCatalog });

    assert.equal(capturedModalProps.length, 1);
    assert.equal(capturedModalProps[0].onOpenAhuCatalog, onOpenAhuCatalog);
    assert.equal(capturedModalProps[0].onOpenFilterCatalog, onOpenFilterCatalog);
  });

  test("FilterMasterList queries productType FILTER, filters by technical specs, enforces RBAC, and opens ItemFormModal in filterOnly mode", async () => {
    const hooks = createHooks();
    const observedQueries = [];
    const navigatedPaths = [];
    const deletedIds = [];
    const capturedFormProps = [];
    const capturedDetailProps = [];
    const capturedDeleteProps = [];

    let perms = ["ITEM_VIEW", "ITEM_CREATE", "ITEM_EDIT", "ITEM_DELETE", "FILTER_GRADE_VIEW"];

    const FilterMasterList = await compileJsx("src/pages/filters/FilterMasterList.jsx", (id) => {
      if (id === "react") return { ...hooks.React, default: hooks.React };
      if (id === "react-router-dom") return { useNavigate: () => (p) => navigatedPaths.push(p) };
      if (id === "lucide-react") return iconStub;
      if (id === "../../utils/itemListingFilters") return listingHelpers;
      if (id === "../../context/AuthContext") {
        return { useAuth: () => ({ hasPermission: (p) => perms.includes(p), user: { _id: "u1" }, isAdmin: true }) };
      }
      if (id === "../../components/ui/PageHeader") {
        return ({ title, actions }) => hooks.React.createElement("div", { "data-header": title }, title, actions);
      }
      if (id === "../../components/ui/DataTable") {
        return ({ data, columns, pagination }) =>
          hooks.React.createElement(
            "div",
            { "data-table": true, "data-total": pagination?.totalRecords },
            (data || []).map((row) =>
              hooks.React.createElement(
                "div",
                { key: row._id, "data-row": row.itemCode },
                (columns || []).map((col) => (col.render ? col.render(row[col.key], row) : null))
              )
            )
          );
      }
      if (id === "../../components/ui/Button") {
        return ({ children, onClick, title }) =>
          hooks.React.createElement("button", { onClick, title }, children || title);
      }
      if (id === "../../components/ui/StatusBadge") {
        return ({ status }) => hooks.React.createElement("span", {}, status);
      }
      if (id === "../../components/ui/Alert") {
        return ({ message }) => hooks.React.createElement("div", { "data-alert": true }, message);
      }
      if (id === "../items/ItemFormModal") {
        return (props) => {
          capturedFormProps.push(props);
          return hooks.React.createElement("div", { "data-form-open": String(props.isOpen) });
        };
      }
      if (id === "../items/ItemDetailModal") {
        return (props) => {
          capturedDetailProps.push(props);
          return null;
        };
      }
      if (id === "../items/DeleteItemModal") {
        return (props) => {
          capturedDeleteProps.push(props);
          return null;
        };
      }
      if (id === "../../features/products/productsApi") {
        return {
          useGetItemsQuery: (args) => {
            observedQueries.push(args);
            return {
              data: {
                items: [
                  {
                    _id: "f1",
                    itemCode: "NFB-0001",
                    itemName: "SUPER-H13-610X610X300",
                    productType: "FILTER",
                    filterGrade: { _id: "g1", filterGrade: "H13", eurovent: "H13" },
                    constructionType: "BOX",
                    moc: "SS304",
                    temperatureRange: "120 °C",
                    filterLength: 610,
                    filterWidth: 610,
                    filterDepth: 300,
                    cfm: 2000,
                    status: "active",
                  },
                ],
                total: 1,
                totalPages: 1,
              },
              isLoading: false,
              isFetching: false,
              error: null,
              refetch: () => {},
            };
          },
          useGetItemFilterOptionsQuery: () => ({
            data: {
              filterOptions: {
                grades: [{ _id: "g1", label: "H13 (H13)" }],
                constructionTypes: ["BOX", "FLANGE"],
                mocOptions: ["SS304", "ALUMINIUM"],
                temperatureOptions: ["20–70 °C", "120 °C"],
              },
            },
          }),
          useDeleteItemMutation: () => [
            (idArg) => ({
              unwrap: async () => {
                deletedIds.push(idArg);
                return { message: "Deleted" };
              },
            }),
            {},
          ],
        };
      }
      throw new Error(`Unexpected FilterMasterList import: ${id}`);
    });

    const renderPage = () => {
      hooks.reset();
      return FilterMasterList();
    };

    let tree = renderPage();
    assert.equal(observedQueries[0].productType, "FILTER");
    assert.equal(observedQueries[0].typeFilter, "MASTER");
    const pageTxt = textContent(tree);
    assert.ok(pageTxt.includes("Filter Master"));
    assert.ok(pageTxt.includes("NFB-0001"));
    assert.ok(pageTxt.includes("SUPER-H13-610X610X300"));
    assert.ok(pageTxt.includes("Add Filter"));
    assert.ok(pageTxt.includes("Items Catalog"));
    assert.equal(pageTxt.includes("Filter Grades"), false);

    // Navigate back to Items Catalog
    const buttons = collectNodes(tree, (n) => n.type === "button");
    buttons.find((b) => textContent(b).includes("Items Catalog")).props.onClick();
    assert.deepEqual(navigatedPaths, ["/items"]);

    // Open Add Filter -> opens ItemFormModal with filterOnly: true and initialProductType: "FILTER"
    buttons.find((b) => textContent(b).includes("Add Filter")).props.onClick();
    tree = renderPage();
    const lastFormProps = capturedFormProps[capturedFormProps.length - 1];
    assert.equal(lastFormProps.isOpen, true);
    assert.equal(lastFormProps.filterOnly, true);
    assert.equal(lastFormProps.initialProductType, "FILTER");
    assert.equal(lastFormProps.item, null);

    // Filter by Grade -> updated queryArgs contains filterGrade: "g1"
    const selects = collectNodes(tree, (n) => n.type === "select");
    const gradeSelect = selects.find((s) => s.props["aria-label"] === "Grade");
    assert.ok(gradeSelect, "Expected Grade filter dropdown");
    gradeSelect.props.onChange({ target: { value: "g1" } });
    renderPage();
    assert.equal(observedQueries[observedQueries.length - 1].filterGrade, "g1");

    // Delete confirmation triggers deleteItemMutation
    const deleteBtn = collectNodes(tree, (n) => n.type === "button" && n.props.title === "Delete Filter")[0];
    assert.ok(deleteBtn, "Expected Delete Filter button");
    deleteBtn.props.onClick();
    tree = renderPage();
    await capturedDeleteProps[capturedDeleteProps.length - 1].onConfirm();
    assert.deepEqual(deletedIds, ["f1"]);

    // View-only user cannot see Add Filter, Edit, or Delete buttons
    perms = ["ITEM_VIEW"];
    tree = renderPage();
    const readOnlyTxt = textContent(tree);
    assert.equal(readOnlyTxt.includes("Add Filter"), false);
    assert.equal(readOnlyTxt.includes("Edit"), false);
    assert.equal(readOnlyTxt.includes("Delete Filter"), false);
    assert.equal(readOnlyTxt.includes("Filter Grades"), false);
  });

  test("App.jsx registers /filters under ITEM_VIEW and MainLayout.jsx includes Filter Master breadcrumb", () => {
    const appSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/App.jsx"), "utf8");
    const layoutSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/layouts/MainLayout.jsx"), "utf8");

    assert.match(appSrc, /path="\/filters"[\s\S]*?<FilterMasterList\s*\/>/);
    assert.match(appSrc, /requiredPermission="ITEM_VIEW"[\s\S]*?path="\/items"[\s\S]*?path="\/filters"/);
    assert.match(appSrc, /onOpenAhuCatalog=\{\(\) => navigate\('\/ahus'\)\}/);
    assert.match(appSrc, /onOpenFilterCatalog=\{\(\) => navigate\('\/filters'\)\}/);
    assert.match(layoutSrc, /itemMasterPaths\s*=\s*\[[^\]]*'\/filters'/);
    assert.match(layoutSrc, /'\/filters':\s*\[\{\s*label:\s*'Master'\s*\},\s*\{\s*label:\s*'Item Master'\s*\},\s*\{\s*label:\s*'Filter Master'\s*\}\]/);
    assert.match(layoutSrc, /id:\s*'ahu-master'[\s\S]*?label:\s*'Filter Master',\s*path:\s*'\/filters'[\s\S]*?permission:\s*'ITEM_VIEW'/);
  });
});
