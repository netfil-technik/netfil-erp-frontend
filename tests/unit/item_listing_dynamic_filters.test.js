import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";
import {
  resolveCatalogPriceDisplay,
} from "../../src/utils/rawMaterialPriceHelper.js";
import {
  DEFAULT_LISTING_FILTERS,
  getVisibleListingFilters,
  handleItemTypeFilterChange,
  buildItemListingQueryArgs,
  hasActiveListingFilters,
  formatItemCodeWithCategory,
} from "../../src/utils/itemListingFilters.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_ROOT = path.resolve(__dirname, "../..");

async function loadJsxComponent(relPath, mocksFactory) {
  const fullPath = path.join(FRONTEND_ROOT, relPath);
  const source = fs.readFileSync(fullPath, "utf8");
  const { code } = await transform(source, {
    loader: "jsx",
    jsx: "transform",
    format: "cjs",
  });

  return (runtime) => {
    const module = { exports: {} };
    const mapOrFn = mocksFactory(runtime);
    const customRequire = typeof mapOrFn === "function"
      ? mapOrFn
      : (specifier) => {
          if (specifier in mapOrFn) return mapOrFn[specifier];
          throw new Error(`Unmocked module in test: ${specifier}`);
        };
    const fn = new Function("require", "module", "exports", code);
    fn(customRequire, module, module.exports);
    return module.exports.default;
  };
}

function findElements(node, predicate, out = []) {
  if (!node || typeof node !== "object") return out;
  if (Array.isArray(node)) {
    for (const child of node) findElements(child, predicate, out);
    return out;
  }
  if (predicate(node)) out.push(node);
  if (node.props?.children) findElements(node.props.children, predicate, out);
  return out;
}

function textContent(node) {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textContent).join("");
  if (typeof node === "object" && node.props) return textContent(node.props.children);
  return "";
}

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
  const useRef = (init) => {
    const idx = hookIdx++;
    if (!(idx in refs)) refs[idx] = { current: init };
    return refs[idx];
  };

  const React = {
    createElement(type, props, ...children) {
      const flatChildren = children.length <= 1 ? children[0] : children;
      const mergedProps = { ...(props || {}), children: flatChildren };
      if (typeof type === "function") return type(mergedProps);
      return { type, props: mergedProps };
    },
    useState,
    useEffect,
    useMemo,
    useRef,
  };

  return {
    React,
    useState,
    useEffect,
    useMemo,
    useRef,
    resetHookIndex() {
      hookIdx = 0;
    },
  };
}

const iconStub = new Proxy(
  {},
  {
    get(_target, prop) {
      if (prop === "__esModule") return true;
      return ({ className, children }) => ({
        type: "svg",
        props: { "data-icon": String(prop), className, children },
      });
    },
  }
);

describe("Item Catalog Dynamic Listing Filters - Frontend", () => {
  test("itemListingFilters helpers expose conditional fields per Item Type and reset incompatible filters", () => {
    assert.deepEqual(getVisibleListingFilters("FILTER"), [
      "filterGrade",
      "constructionType",
      "moc",
      "temperatureRange",
    ]);
    assert.deepEqual(getVisibleListingFilters("RAW_ITEM"), ["inventoryUom"]);
    assert.deepEqual(getVisibleListingFilters("COIL"), []);
    assert.deepEqual(getVisibleListingFilters("AHU"), []);
    assert.deepEqual(getVisibleListingFilters("all"), []);

    const withFilterSelections = {
      productType: "FILTER",
      filterGrade: "fg-1",
      constructionType: "BOX",
      moc: "SS304",
      temperatureRange: "20–70 °C",
      inventoryUom: "all",
    };

    const rawSwitched = handleItemTypeFilterChange(withFilterSelections, "RAW_ITEM");
    assert.deepEqual(rawSwitched, {
      ...DEFAULT_LISTING_FILTERS,
      productType: "RAW_ITEM",
    });

    const queryFilter = buildItemListingQueryArgs({
      page: 2,
      pageSize: 25,
      debouncedSearch: "HEPA",
      statusFilter: "active",
      sortBy: "name_asc",
      filters: withFilterSelections,
    });
    assert.deepEqual(queryFilter, {
      typeFilter: "MASTER",
      page: 2,
      limit: 25,
      search: "HEPA",
      productType: "FILTER",
      filterGrade: "fg-1",
      constructionType: "BOX",
      moc: "SS304",
      temperatureRange: "20–70 °C",
      status: "active",
      sortBy: "name_asc",
    });
    assert.equal("inventoryUom" in queryFilter, false);

    assert.equal(
      hasActiveListingFilters({ filters: { ...DEFAULT_LISTING_FILTERS, moc: "SS304" } }),
      true
    );
    assert.equal(hasActiveListingFilters({ filters: DEFAULT_LISTING_FILTERS }), false);
  });

  test("ItemList renders Item Type selector, shows dynamic Filter/Raw Material/Coil/AHU controls, resets on switch, and passes query params", async () => {
    const listingHelpers = await import("../../src/utils/itemListingFilters.js");
    const observedQueryArgs = [];

    const factory = await loadJsxComponent("src/pages/items/ItemList.jsx", (rt) => {
      const React = rt.React;
      return {
        react: {
          __esModule: true,
          default: React,
          useState: rt.useState,
          useEffect: rt.useEffect,
          useMemo: rt.useMemo,
          useRef: rt.useRef,
        },
        "lucide-react": iconStub,
        "../../utils/itemListingFilters": { __esModule: true, ...listingHelpers },
        "../../utils/rawMaterialPriceHelper": { __esModule: true, resolveCatalogPriceDisplay },
        "../../context/AuthContext": {
          __esModule: true,
          useAuth: () => ({ hasPermission: () => true }),
        },
        "../../components/ui/PageHeader": {
          __esModule: true,
          default: ({ title, actions }) => React.createElement("div", {}, title, actions),
        },
        "../../components/ui/DataTable": {
          __esModule: true,
          default: ({ pagination }) => React.createElement("div", { "data-pagination": pagination?.totalRecords }),
        },
        "../../components/ui/Button": {
          __esModule: true,
          default: ({ children, ...p }) => React.createElement("button", p, children),
        },
        "../../components/ui/StatusBadge": {
          __esModule: true,
          default: ({ status }) => React.createElement("span", {}, status),
        },
        "../../components/ui/Alert": {
          __esModule: true,
          default: ({ message }) => React.createElement("div", {}, message),
        },
        "../../components/ui/Modal": {
          __esModule: true,
          default: ({ isOpen, children }) => (isOpen ? React.createElement("div", {}, children) : null),
        },
        "./ItemFormModal": { __esModule: true, default: () => null },
        "./ItemDetailModal": { __esModule: true, default: () => null },
        "./DeleteItemModal": { __esModule: true, default: () => null },
        "../../features/products/productsApi": {
          __esModule: true,
          useGetItemsQuery: (args) => {
            observedQueryArgs.push(args);
            return {
              data: { items: [], total: 14, totalPages: 1 },
              isLoading: false,
              isFetching: false,
              error: null,
              refetch: () => {},
            };
          },
          useGetItemFilterOptionsQuery: () => ({
            data: {
              filterOptions: {
                grades: [{ _id: "fg-1", filterGrade: "EU13", eurovent: "H13" }],
                uoms: [{ _id: "uom-kg", uomCode: "KG", uomName: "Kilogram" }],
                constructionTypes: ["BOX", "FLANGE"],
                mocOptions: ["Aluminium", "SS304", "SS316"],
                temperatureOptions: ["20–70 °C", "350–450 °C"],
              },
            },
          }),
          useDeleteItemMutation: () => [async () => ({})],
          useUploadItemImageMutation: () => [async () => ({})],
          useRemoveItemImageMutation: () => [async () => ({})],
        },
      };
    });

    const runtime = createHooksRuntime();
    const Component = factory(runtime);
    const rerender = () => {
      runtime.resetHookIndex();
      return Component({});
    };

    // 1. Initial render: Item Type only; Group and Category filters must NOT exist
    let tree = rerender();
    const getSelectByLabel = (t, label) =>
      findElements(t, (n) => n.type === "select" && n.props?.["aria-label"] === label)[0];

    assert.ok(getSelectByLabel(tree, "Item Type"), "Item Type filter must exist");
    assert.equal(textContent(tree).includes("Group:"), false, "Group filter must be removed");
    assert.equal(textContent(tree).includes("Category:"), false, "Category filter must be removed");
    assert.equal(getSelectByLabel(tree, "Grade"), undefined);
    assert.equal(getSelectByLabel(tree, "UOM"), undefined);

    // Verify Search, Sort, Status remain present
    assert.ok(findElements(tree, (n) => n.type === "input" && n.props?.placeholder?.includes("Search")).length > 0);
    assert.ok(textContent(tree).includes("Sort:"));
    assert.ok(textContent(tree).includes("Status:"));

    // 2. Select Filter -> Grade, Construction, MOC, Temp appear in exact order; UOM hidden
    getSelectByLabel(tree, "Item Type").props.onChange({ target: { value: "FILTER" } });
    tree = rerender();

    const filterText = textContent(tree);
    const idxGrade = filterText.indexOf("Grade:");
    const idxConstruction = filterText.indexOf("Construction:");
    const idxMoc = filterText.indexOf("MOC:");
    const idxTemp = filterText.indexOf("Temp:");
    assert.ok(idxGrade !== -1 && idxConstruction !== -1 && idxMoc !== -1 && idxTemp !== -1);
    assert.ok(idxGrade < idxConstruction && idxConstruction < idxMoc && idxMoc < idxTemp);
    assert.equal(getSelectByLabel(tree, "UOM"), undefined);

    // Select Grade, Construction, MOC, Temp values
    getSelectByLabel(tree, "Grade").props.onChange({ target: { value: "fg-1" } });
    tree = rerender();
    getSelectByLabel(tree, "Construction").props.onChange({ target: { value: "BOX" } });
    tree = rerender();
    getSelectByLabel(tree, "MOC").props.onChange({ target: { value: "SS304" } });
    tree = rerender();
    getSelectByLabel(tree, "Temp").props.onChange({ target: { value: "20–70 °C" } });
    tree = rerender();

    const latestFilterArgs = observedQueryArgs[observedQueryArgs.length - 1];
    assert.equal(latestFilterArgs.productType, "FILTER");
    assert.equal(latestFilterArgs.filterGrade, "fg-1");
    assert.equal(latestFilterArgs.constructionType, "BOX");
    assert.equal(latestFilterArgs.moc, "SS304");
    assert.equal(latestFilterArgs.temperatureRange, "20–70 °C");

    // 3. Switch to Raw Material -> Grade/Construction/MOC/Temp cleared and hidden; UOM shown
    getSelectByLabel(tree, "Item Type").props.onChange({ target: { value: "RAW_ITEM" } });
    tree = rerender();

    assert.equal(getSelectByLabel(tree, "Grade"), undefined);
    assert.equal(getSelectByLabel(tree, "Construction"), undefined);
    assert.equal(getSelectByLabel(tree, "MOC"), undefined);
    assert.equal(getSelectByLabel(tree, "Temp"), undefined);
    const uomSelect = getSelectByLabel(tree, "UOM");
    assert.ok(uomSelect, "UOM filter must appear for Raw Material");

    uomSelect.props.onChange({ target: { value: "uom-kg" } });
    tree = rerender();
    const latestRawArgs = observedQueryArgs[observedQueryArgs.length - 1];
    assert.equal(latestRawArgs.productType, "RAW_ITEM");
    assert.equal(latestRawArgs.inventoryUom, "uom-kg");
    assert.equal("filterGrade" in latestRawArgs, false);
    assert.equal("constructionType" in latestRawArgs, false);
    assert.equal("moc" in latestRawArgs, false);
    assert.equal("temperatureRange" in latestRawArgs, false);

    // 4. Coil & AHU show Item Type only (and clear previous UOM filter)
    getSelectByLabel(tree, "Item Type").props.onChange({ target: { value: "COIL" } });
    tree = rerender();
    assert.equal(getSelectByLabel(tree, "UOM"), undefined);
    assert.equal(getSelectByLabel(tree, "Grade"), undefined);
    assert.equal(observedQueryArgs[observedQueryArgs.length - 1].productType, "COIL");
    assert.equal("inventoryUom" in observedQueryArgs[observedQueryArgs.length - 1], false);

    getSelectByLabel(tree, "Item Type").props.onChange({ target: { value: "AHU" } });
    tree = rerender();
    assert.equal(getSelectByLabel(tree, "UOM"), undefined);
    assert.equal(observedQueryArgs[observedQueryArgs.length - 1].productType, "AHU");

    // 5. Reset clears everything back to default
    const resetBtn = findElements(tree, (n) => n.type === "button" && textContent(n).includes("Reset"))[0];
    assert.ok(resetBtn, "Reset button should be visible when filters are active");
    resetBtn.props.onClick();
    tree = rerender();

    const resetArgs = observedQueryArgs[observedQueryArgs.length - 1];
    assert.equal("productType" in resetArgs, false);
    assert.equal(resetArgs.sortBy, "code_asc");
    assert.equal(resetArgs.page, 1);
  });

  test("formatItemCodeWithCategory replaces ITEM prefix with hyphenated categoryCode and preserves non-ITEM/system codes", () => {
    assert.equal(formatItemCodeWithCategory("ITEM-000012", "SS PIPE"), "SS-PIPE-000012");
    assert.equal(formatItemCodeWithCategory("ITEM-000013", "SS SHEET"), "SS-SHEET-000013");
    assert.equal(formatItemCodeWithCategory("ITEM-000014", "VERTICAL SECTION"), "VERTICAL-SECTION-000014");
    assert.equal(formatItemCodeWithCategory("ITEM-000015", "WONDER PIPE"), "WONDER-PIPE-000015");
    assert.equal(formatItemCodeWithCategory("ITEM-000016", "RAW"), "RAW-000016");
    assert.equal(formatItemCodeWithCategory("NFB-0001", "FILTER"), "NFB-0001");
    assert.equal(formatItemCodeWithCategory("NFF-0002-v1", "FILTER"), "NFF-0002-v1");
    assert.equal(formatItemCodeWithCategory("ITEM-WO-0001", "RAW"), "ITEM-WO-0001");
    assert.equal(formatItemCodeWithCategory("ITEM-000012", ""), "ITEM-000012");
  });

  test("ItemList displays category-prefixed itemCode in Item Code column", async () => {
    const listingHelpers = await import("../../src/utils/itemListingFilters.js");
    const factory = await loadJsxComponent("src/pages/items/ItemList.jsx", (rt) => {
      const React = rt.React;
      return {
        react: {
          __esModule: true,
          default: React,
          useState: rt.useState,
          useEffect: rt.useEffect,
          useMemo: rt.useMemo,
          useRef: rt.useRef,
        },
        "lucide-react": iconStub,
        "../../utils/itemListingFilters": { __esModule: true, ...listingHelpers },
        "../../utils/rawMaterialPriceHelper": {
          __esModule: true,
          RAW_MATERIAL_CURRENCY_OPTIONS: [{ code: "INR", symbol: "₹", label: "INR (₹)" }, { code: "USD", symbol: "$", label: "USD ($)" }],
          formatPriceApprovalStatus: () => ({ key: "NOT_SUBMITTED", label: "Not Approved" }),
          formatRawMaterialAmount: (v) => String(v ?? "—"),
          resolveCatalogPriceDisplay: () => ({ hasApprovedPrice: false, statusLabel: "Not Approved" }),
        },
        "../../context/AuthContext": { __esModule: true, useAuth: () => ({ hasPermission: () => true }) },
        "../../components/ui/PageHeader": { __esModule: true, default: ({ title, actions }) => React.createElement("div", {}, title, actions) },
        "../../components/ui/DataTable": {
          __esModule: true,
          default: ({ data, columns }) =>
            React.createElement(
              "div",
              {},
              (data || []).map((row) => {
                const codeCol = (columns || []).find((c) => c.key === "itemCode");
                return codeCol?.render ? codeCol.render(row.itemCode, row) : row.itemCode;
              })
            ),
        },
        "../../components/ui/Button": { __esModule: true, default: ({ children, ...p }) => React.createElement("button", p, children) },
        "../../components/ui/StatusBadge": { __esModule: true, default: ({ status }) => React.createElement("span", {}, status) },
        "../../components/ui/Alert": { __esModule: true, default: ({ message }) => React.createElement("div", {}, message) },
        "../../components/ui/Modal": { __esModule: true, default: () => null },
        "./ItemFormModal": { __esModule: true, default: () => null },
        "./ItemDetailModal": { __esModule: true, default: () => null },
        "./DeleteItemModal": { __esModule: true, default: () => null },
        "../../features/products/productsApi": {
          __esModule: true,
          useGetItemsQuery: () => ({
            data: {
              items: [
                { _id: "i1", itemCode: "ITEM-000012", itemName: "SS Pipe", itemCategory: { categoryCode: "SS PIPE", categoryName: "SS Pipe" }, status: "active" },
                { _id: "i2", itemCode: "NFB-0001", itemName: "Filter Box", itemCategory: { categoryCode: "FILTER", categoryName: "Filter" }, status: "active" },
              ],
              total: 2,
              totalPages: 1,
            },
            isLoading: false,
            isFetching: false,
            error: null,
            refetch: () => {},
          }),
          useGetItemFilterOptionsQuery: () => ({ data: { filterOptions: { grades: [], uoms: [], constructionTypes: [], mocOptions: [], temperatureOptions: [] } } }),
          useDeleteItemMutation: () => [async () => ({})],
          useUploadItemImageMutation: () => [async () => ({})],
          useRemoveItemImageMutation: () => [async () => ({})],
        },
      };
    });

    const runtime = createHooksRuntime();
    const Component = factory(runtime);
    const tree = Component({});
    const renderedText = textContent(tree);
    assert.ok(renderedText.includes("SS-PIPE-000012"), "ItemList must display SS-PIPE-000012");
    assert.ok(renderedText.includes("NFB-0001"), "ItemList must preserve NFB-0001");
  });
});
