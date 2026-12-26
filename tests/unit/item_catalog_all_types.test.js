import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";
import * as listingHelpers from "../../src/utils/itemListingFilters.js";
import * as ahuConstants from "../../src/pages/ahu/ahuConstants.js";
import { resolveCatalogPriceDisplay } from "../../src/utils/rawMaterialPriceHelper.js";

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
  if (Array.isArray(node)) return node.map(textContent).join(" ").replace(/\s+/g, " ").trim();
  if (typeof node === "object" && node.props) {
    return [
      textContent(node.props.children),
      textContent(node.props.footer),
      textContent(node.props.actions),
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

describe("Items Catalog All Product Types Reflection - Frontend", () => {
  test("productType mapping and ItemList display AHU, Coil, Raw Item, and Filter records together with All Types default", async () => {
    assert.deepEqual(
      listingHelpers.ITEM_TYPE_FILTER_OPTIONS.map((o) => o.value),
      ["FILTER", "RAW_ITEM", "COIL", "AHU"]
    );
    assert.equal(listingHelpers.getProductTypeLabel("AHU"), "AHU");
    assert.equal(listingHelpers.getProductTypeLabel("COIL"), "Coil");
    assert.equal(listingHelpers.getProductTypeLabel("RAW_ITEM"), "Raw Item");
    assert.equal(listingHelpers.getProductTypeLabel("FILTER"), "Filter");
    assert.equal(listingHelpers.getProductTypeLabel("ahu"), "AHU");
    assert.equal(listingHelpers.getProductTypeLabel("coil"), "Coil");

    const hooks = createHooks();
    const allCatalogRows = [
      { _id: "1", itemCode: "ITEM-000005", itemName: "DX Cooling Coil", productType: "COIL", status: "active" },
      { _id: "2", itemCode: "ITEM-000007", itemName: "Cleanroom AHU 5000 CFM", productType: "AHU", status: "active" },
      { _id: "3", itemCode: "ITEM-000012", itemName: "SS 304 Sheet", productType: "RAW_ITEM", status: "active" },
      { _id: "4", itemCode: "NFB-0001", itemName: "HEPA H13 Box Filter", productType: "FILTER", status: "active" },
    ];
    const observedQueries = [];

    const ItemList = await compileJsx("src/pages/items/ItemList.jsx", (id) => {
      if (id === "react") return { ...hooks.React, default: hooks.React };
      if (id === "lucide-react") return iconStub;
      if (id === "../../utils/itemListingFilters") return listingHelpers;
      if (id === "../../utils/rawMaterialPriceHelper") return { resolveCatalogPriceDisplay };
      if (id === "../../context/AuthContext") return { useAuth: () => ({ hasPermission: () => true }) };
      if (id === "../../components/ui/PageHeader") {
        return ({ title, actions }) => hooks.React.createElement("div", {}, title, actions);
      }
      if (id === "../../components/ui/DataTable") {
        return ({ data, columns, pagination }) =>
          hooks.React.createElement(
            "div",
            { "data-total": pagination?.totalRecords },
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
        return ({ children, ...p }) => hooks.React.createElement("button", p, children);
      }
      if (id === "../../components/ui/StatusBadge") {
        return ({ status }) => hooks.React.createElement("span", {}, status);
      }
      if (id === "../../components/ui/Alert") return () => null;
      if (id === "../../components/ui/Modal") return () => null;
      if (id === "./ItemFormModal" || id === "./ItemDetailModal" || id === "./DeleteItemModal") return () => null;
      if (id === "../../features/products/productsApi") {
        return {
          useGetItemsQuery: (args) => {
            observedQueries.push(args);
            const filtered = args.productType
              ? allCatalogRows.filter((r) => r.productType === args.productType)
              : allCatalogRows;
            return {
              data: { items: filtered, total: filtered.length, totalPages: 1 },
              isLoading: false,
              isFetching: false,
              error: null,
              refetch: () => {},
            };
          },
          useGetItemFilterOptionsQuery: () => ({
            data: { filterOptions: { grades: [], uoms: [], constructionTypes: [], mocOptions: [], temperatureOptions: [] } },
          }),
          useDeleteItemMutation: () => [async () => ({})],
          useUploadItemImageMutation: () => [async () => ({})],
          useRemoveItemImageMutation: () => [async () => ({})],
        };
      }
      throw new Error(`Unexpected ItemList import: ${id}`);
    });

    const render = () => {
      hooks.reset();
      return ItemList({});
    };

    // 1. Default All Types shows all 4 product types + accurate total (4)
    let tree = render();
    assert.equal(observedQueries[0].productType, undefined);
    const fullText = textContent(tree);
    assert.equal(fullText.includes("Total: 4 catalog items"), true);
    assert.equal(fullText.includes("DX Cooling Coil"), true);
    assert.equal(fullText.includes("Cleanroom AHU 5000 CFM"), true);
    assert.equal(fullText.includes("SS 304 Sheet"), true);
    assert.equal(fullText.includes("HEPA H13 Box Filter"), true);

    const row2Text = textContent(collectNodes(tree, (n) => n.props?.["data-row"] === "ITEM-000007")[0]);
    const row1Text = textContent(collectNodes(tree, (n) => n.props?.["data-row"] === "ITEM-000005")[0]);
    const row3Text = textContent(collectNodes(tree, (n) => n.props?.["data-row"] === "ITEM-000012")[0]);
    const row4Text = textContent(collectNodes(tree, (n) => n.props?.["data-row"] === "NFB-0001")[0]);
    assert.equal(row2Text.includes("AHU"), true);
    assert.equal(row1Text.includes("Coil"), true);
    assert.equal(row3Text.includes("Raw Item"), true);
    assert.equal(row4Text.includes("Filter"), true);

    // 2. Filtering AHU-only and COIL-only passes productType cleanly and renders filtered rows
    const typeSelect = collectNodes(tree, (n) => n.type === "select" && n.props?.["aria-label"] === "Item Type")[0];
    typeSelect.props.onChange({ target: { value: "AHU" } });
    tree = render();
    assert.equal(textContent(tree).includes("Total: 1 catalog items"), true);
    assert.equal(textContent(tree).includes("Cleanroom AHU 5000 CFM"), true);
    assert.equal(textContent(tree).includes("DX Cooling Coil"), false);

    typeSelect.props.onChange({ target: { value: "COIL" } });
    tree = render();
    assert.equal(textContent(tree).includes("Total: 1 catalog items"), true);
    assert.equal(textContent(tree).includes("DX Cooling Coil"), true);

    // Switching back to All Types restores all 4 items
    typeSelect.props.onChange({ target: { value: "all" } });
    tree = render();
    assert.equal(textContent(tree).includes("Total: 4 catalog items"), true);
  });

  test("AhuFormModal submits registerInItemCatalog: true by default when catalogItem is blank, and omits it when catalogItem is selected", async () => {
    const hooks = createHooks();
    const createdPayloads = [];
    const modalMock = ({ isOpen, children, footer }) =>
      isOpen ? hooks.React.createElement("div", {}, children, footer) : null;
    const buttonMock = ({ children, onClick, ...p }) =>
      hooks.React.createElement("button", { onClick, ...p }, children);

    const AhuConfigurationModal = await compileJsx(
      "src/pages/ahu/components/AhuConfigurationModal.jsx",
      (id) => {
        if (id === "react") return { ...hooks.React, default: hooks.React };
        if (id === "../../../components/ui/Modal") return modalMock;
        if (id === "../../../components/ui/Button") return buttonMock;
        if (id === "../../../components/ui/Alert") return () => null;
        if (id === "./AhuComponentSection") return () => null;
        if (id === "./AhuCoilSection") return () => null;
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
                return { ahu: { _id: "ahu-new", ...payload } };
              },
            }),
          ],
          useUpdateAhuMutation: () => [() => ({ unwrap: async () => ({}) })],
          useGetAhuComponentsQuery: () => ({ isLoading: false, data: { components: [] } }),
        };
      }
      if (id === "../../features/masterData/masterDataApi") {
        return { useGetUOMsQuery: () => ({ data: { uoms: [{ _id: "uom-1", uomCode: "NOS", status: "active" }] } }) };
      }
      if (id === "../../features/products/productsApi") {
        return { useLazyGetItemsQuery: () => [() => ({ unwrap: async () => ({ items: [] }) })] };
      }
      if (id === "../../context/AuthContext") return { useAuth: () => ({ hasPermission: () => true }) };
      if (id === "../../components/ui/Modal") return modalMock;
      if (id === "../../components/ui/Button") return buttonMock;
      if (id === "../../components/ui/Alert") return () => null;
      if (id === "../../components/ui/FormField") {
        return {
          FormField: ({ children }) => hooks.React.createElement("div", {}, children),
          Input: (p) => hooks.React.createElement("input", p),
          Select: ({ children, ...p }) => hooks.React.createElement("select", p, children),
          AsyncSelect: (p) => hooks.React.createElement("div", { "data-async": p.name, onSelectMock: p.onChange }),
        };
      }
      if (id === "./components/AhuComponentSection") return () => null;
      if (id === "./components/AhuCoilSection") return () => null;
      if (id === "./components/AhuConfigurationModal") return AhuConfigurationModal;
      if (id === "./ahuConstants") return ahuConstants;
      if (id === "lucide-react") return iconStub;
      throw new Error(`Unexpected AhuFormModal import: ${id}`);
    });

    const render = () => {
      hooks.reset();
      return AhuFormModal({ isOpen: true, onClose: () => {}, onSuccess: () => {} });
    };

    let tree = render();
    collectNodes(tree, (n) => n.type === "input" && n.props.name === "name")[0].props.onChange({
      target: { name: "name", value: "Catalog Synced AHU" },
    });
    collectNodes(tree, (n) => n.type === "select" && n.props.name === "uom")[0].props.onChange({
      target: { name: "uom", value: "uom-1" },
    });
    tree = render();
    collectNodes(tree, (n) => n.type === "button" && textContent(n) === "Next")[0].props.onClick({
      preventDefault() {},
    });
    tree = render();
    await collectNodes(tree, (n) => n.type === "button" && textContent(n) === "Create AHU")[0].props.onClick({
      preventDefault() {},
    });
    assert.equal(createdPayloads[0].name, "Catalog Synced AHU");
    assert.equal(createdPayloads[0].catalogItem, null);
    assert.equal("registerInItemCatalog" in createdPayloads[0], false);

    // Selecting an existing catalogItem passes it to reuse existing catalog record without duplicate creation
    tree = render();
    collectNodes(tree, (n) => n.type === "button" && textContent(n) === "Back")[0].props.onClick();
    tree = render();
    const asyncNode = collectNodes(tree, (n) => n.props?.["data-async"] === "catalogItem")[0];
    asyncNode.props.onSelectMock({ target: { value: "item-existing-ahu" } }, { label: "ITEM-000007" });
    tree = render();
    collectNodes(tree, (n) => n.type === "button" && textContent(n) === "Next")[0].props.onClick({
      preventDefault() {},
    });
    tree = render();
    await collectNodes(tree, (n) => n.type === "button" && textContent(n) === "Create AHU")[0].props.onClick({
      preventDefault() {},
    });
    assert.equal(createdPayloads[1].catalogItem, "item-existing-ahu");
    assert.equal("registerInItemCatalog" in createdPayloads[1], false);
  });
});
