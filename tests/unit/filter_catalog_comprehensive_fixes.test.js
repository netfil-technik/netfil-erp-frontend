import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";
import * as itemFormConstants from "../../src/pages/items/components/itemFormConstants.js";
import * as filterCfmHelper from "../../src/utils/filterCfmHelper.js";
import * as listingHelpers from "../../src/utils/itemListingFilters.js";
import * as rawMaterialPriceHelper from "../../src/utils/rawMaterialPriceHelper.js";
import { tryResolveItemFormSubcomponent } from "./helpers/loadItemSubcomponents.js";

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

const iconStub = new Proxy({}, {
  get(_t, prop) {
    return (props) => ({ type: "svg", props: { "data-icon": String(prop), ...(props || {}) } });
  },
});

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
  return mod.exports;
}

describe("Filter Catalog Comprehensive Fixes - Frontend", () => {
  test("ItemFormModal: Flange Type selector, Edit prefill, clearing on FLANGE->BOX switch, and Cartridge OD/ID/L live calc & ID>=OD warning", async () => {
    const hooks = createHooks();
    const createPayloads = [];
    const grade6Doc = {
      _id: "fg-6",
      filterGrade: "EU 6",
      eurovent: "EU6",
      iso: "F6",
      status: "active",
      variants: [
        { _id: "v-6-flg", filterClass: "Fine", filterType: "Flange", temperature: "50 - 70", media: "Synthetic", efficiency: "65%" },
        { _id: "v-6-box", filterClass: "Fine", filterType: "Box", temperature: "50 - 70", media: "Synthetic", efficiency: "65%" },
        { _id: "v-6-din", filterClass: "Cartridge", filterType: "DIN", temperature: "50 - 70", media: "Cellulose", efficiency: "65%" },
      ],
    };

    const flangeDesigns = [
      { _id: "fd-1", designCode: "FLG-25", designName: "25mm Standard Flange", flangeSize: "25mm", constructionType: "FLANGE", status: "active" },
      { _id: "fd-2", designCode: "FLG-30", designName: "30mm Heavy Flange", flangeSize: "30mm", constructionType: "FLANGE", status: "active" },
    ];

    const buildFormModal = (mockHooks) => compileJsx("src/pages/items/ItemFormModal.jsx", (id) => {
      if (id === "react") return { ...mockHooks.React, default: mockHooks.React };
      if (id === "lucide-react") return iconStub;
      const subcomp = tryResolveItemFormSubcomponent(id, {
        React: mockHooks.React,
        icons: iconStub,
        uiStubs: {
          Button: ({ children, onClick, disabled, ...rest }) => mockHooks.React.createElement("button", { onClick, disabled, ...rest }, children),
          Modal: ({ isOpen, title, children, footer }) => (isOpen ? mockHooks.React.createElement("div", { "data-modal": title }, title, children, footer) : null),
          Alert: ({ message, children }) => mockHooks.React.createElement("div", { "data-alert": true }, message || children),
          FormField: ({ label, children }) => mockHooks.React.createElement("label", {}, label, children),
          Input: (props) => mockHooks.React.createElement("input", props),
          Select: ({ children, ...props }) => mockHooks.React.createElement("select", props, children),
        },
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
        return new Proxy({
          useCreateItemMutation: () => [(payload) => ({
            unwrap: async () => {
              createPayloads.push(payload);
              return { success: true, specsSynced: true, item: { _id: "item-new", ...payload } };
            },
          })],
          useCheckDuplicateItemMutation: () => [() => ({ unwrap: async () => ({ hasDuplicates: false, duplicates: [] }) })],
          useGetNextItemCodeQuery: ({ filterType }) => ({
            data: filterType ? { filterType, nextItemCode: filterType === "FLANGE" ? "NFF-0010" : "NFB-0010" } : null,
            isFetching: false,
          }),
        }, {
          get(target, prop) {
            if (prop in target) return target[prop];
            if (String(prop).endsWith("Mutation")) return () => [async () => ({}), { isLoading: false }];
            return () => ({ data: {} });
          },
        });
      }
      if (id === "../../features/masterData/masterDataApi") {
        return {
          useGetItemGroupsQuery: () => ({ data: { itemGroups: [{ _id: "grp-f", groupName: "Filter", applicableProductTypes: ["FILTER"], status: "active" }] } }),
          useGetItemCategoriesQuery: () => ({ data: { itemCategories: [{ _id: "cat-f", categoryName: "Filter", categoryCode: "FILTER", itemGroup: "grp-f", status: "active" }] } }),
          useGetCategorySpecificationsQuery: () => ({ data: { specifications: [] } }),
          useGetUOMsQuery: () => ({ data: { uoms: [{ _id: "uom-nos", uomCode: "NOS", uomName: "Numbers", status: "active" }] } }),
          useGetFilterGradesQuery: () => ({ data: { filterGrades: [grade6Doc] } }),
          useGetFlangeDesignsQuery: () => ({ data: { flangeDesigns } }),
          useGetSpecificationsQuery: () => ({ data: { specifications: [] } }),
          useLazyLookupFaceVelocityQuery: () => [() => ({ unwrap: async () => ({ matched: true, configuration: { _id: "fv-1", faceVelocity: 500, minDepth: 50, maxDepth: 650 } }) }), { isFetching: false }],
        };
      }
      if (id === "../../features/stores/storesApi") return { useGetBinsQuery: () => ({ data: { bins: [] } }) };
      if (id === "../../components/ui/Modal") return ({ isOpen, title, children, footer }) => (isOpen ? mockHooks.React.createElement("div", { "data-modal": title }, title, children, footer) : null);
      if (id === "../../components/ui/Button") return ({ children, onClick, disabled, ...rest }) => mockHooks.React.createElement("button", { onClick, disabled, ...rest }, children);
      if (id === "../../components/ui/Alert") return ({ message, children }) => mockHooks.React.createElement("div", { "data-alert": true }, message || children);
      if (id === "../../components/ui/FormField") return {
        FormField: ({ label, children }) => mockHooks.React.createElement("label", {}, label, children),
        Input: (props) => mockHooks.React.createElement("input", props),
        Select: ({ children, ...props }) => mockHooks.React.createElement("select", props, children),
      };
      throw new Error(`Unexpected ItemFormModal import: ${id}`);
    });

    const mod = await buildFormModal(hooks);
    const ItemFormModal = mod.default || mod;
    const render = (props) => { hooks.reset(); return ItemFormModal(props); };

    // 1. Edit existing FLANGE item prefills flangeType, renders Flange Type selector, and clears stale flangeType when switched to BOX
    const editItem = {
      _id: "item-flg-1",
      itemCode: "NFF-0001",
      itemName: "Fine Flange Filter",
      productType: "FILTER",
      itemCategory: "cat-f",
      inventoryUom: "uom-nos",
      filterType: "NORMAL",
      constructionType: "FLANGE",
      flangeType: { _id: "fd-2", designName: "30mm Heavy Flange" },
      filterGrade: "fg-6",
      filterGradeVariant: "v-6-flg",
      outerLength: 610,
      outerWidth: 610,
      outerDepth: 150,
      temperatureRange: "20–70 °C",
      bonding: "PU",
      gasketMoc: "EPDM",
      moc: "Aluminium",
      status: "active",
    };

    let tree = render({ isOpen: true, item: editItem, onClose: () => {}, onSuccess: () => {} });
    tree = render({ isOpen: true, item: editItem, onClose: () => {}, onSuccess: () => {} });
    collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Next"))[0].props.onClick();
    tree = render({ isOpen: true, item: editItem, onClose: () => {}, onSuccess: () => {} });

    const flangeSelect = collectNodes(tree, (n) => n.type === "select" && n.props?.name === "flangeType")[0];
    assert.ok(flangeSelect, "FLANGE construction must show flangeType selector");
    assert.equal(flangeSelect.props.value, "fd-2");

    // Switching FLANGE -> BOX hides flangeType and clears stale value
    collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("BOX Construction"))[0].props.onClick();
    tree = render({ isOpen: true, item: editItem, onClose: () => {}, onSuccess: () => {} });
    assert.equal(collectNodes(tree, (n) => n.type === "select" && n.props?.name === "flangeType").length, 0);

    // Switching back to FLANGE leaves previously cleared flangeType empty rather than retaining stale fd-2
    collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("FLANGE Construction"))[0].props.onClick();
    tree = render({ isOpen: true, item: editItem, onClose: () => {}, onSuccess: () => {} });
    const reselectedFlangeSelect = collectNodes(tree, (n) => n.type === "select" && n.props?.name === "flangeType")[0];
    assert.equal(reselectedFlangeSelect.props.value, "");

    // 2. Cartridge live calculatedInnerDimensions + ID >= OD live error
    const cartHooks = createHooks();
    const cartMod = await buildFormModal(cartHooks);
    const CartForm = cartMod.default || cartMod;
    const renderCart = () => { cartHooks.reset(); return CartForm({ isOpen: true, filterOnly: true, onClose: () => {}, onSuccess: () => {} }); };

    let cTree = renderCart();
    cTree = renderCart();
    cTree = renderCart();
    collectNodes(cTree, (n) => n.type === "input" && n.props?.name === "itemName")[0].props.onChange({ target: { name: "itemName", value: "Cartridge DIN" } });
    collectNodes(cTree, (n) => n.type === "button" && textContent(n).includes("CARTRIDGE FILTER"))[0].props.onClick();
    cTree = renderCart();
    collectNodes(cTree, (n) => n.type === "button" && textContent(n).includes("Next"))[0].props.onClick();
    cTree = renderCart();
    collectNodes(cTree, (n) => n.type === "button" && textContent(n).includes("DIN Construction"))[0].props.onClick();
    cTree = renderCart();

    collectNodes(cTree, (n) => n.type === "input" && n.props?.name === "outerDiameter")[0].props.onChange({ target: { name: "outerDiameter", value: "225" } });
    collectNodes(cTree, (n) => n.type === "input" && n.props?.name === "innerDiameter")[0].props.onChange({ target: { name: "innerDiameter", value: "105" } });
    collectNodes(cTree, (n) => n.type === "input" && n.props?.name === "filterLength")[0].props.onChange({ target: { name: "filterLength", value: "660" } });
    cTree = renderCart();
    assert.ok(textContent(cTree).includes("OD 225 × ID 105 × L 660 mm"), "Cartridge live summary must render OD × ID × L mm");

    // Enter ID >= OD -> shows live error warning
    collectNodes(cTree, (n) => n.type === "input" && n.props?.name === "innerDiameter")[0].props.onChange({ target: { name: "innerDiameter", value: "250" } });
    cTree = renderCart();
    assert.ok(textContent(cTree).includes("Inner Diameter / Core Diameter must be less than Outer Diameter."));
  });

  test("ItemDetailModal: Cartridge shows '—' instead of '500 FPM' when faceVelocity is unset", async () => {
    const hooks = createHooks();
    const detailMod = await compileJsx("src/pages/items/ItemDetailModal.jsx", (id) => {
      if (id === "react") return { ...hooks.React, default: hooks.React };
      if (id === "lucide-react") return iconStub;
      if (id === "../../features/products/productsApi") {
        return {
          useGetItemByIdQuery: () => ({ data: null, isFetching: false }),
          useGetItemSpecificationsQuery: () => ({ data: { specifications: [] } }),
          useAssignItemSpecificationMutation: () => [async () => ({}), { isLoading: false }],
          useUpdateItemSpecificationMutation: () => [async () => ({}), { isLoading: false }],
          useRemoveItemSpecificationMutation: () => [async () => ({}), { isLoading: false }],
        };
      }
      if (id === "../../features/masterData/masterDataApi") {
        return { useGetSpecificationsQuery: () => ({ data: { specifications: [] } }) };
      }
      if (id === "../../components/ui/Modal") return ({ isOpen, title, children, footer }) => (isOpen ? hooks.React.createElement("div", { "data-modal": title }, children, footer) : null);
      if (id === "../../components/ui/Button") return ({ children, onClick, ...rest }) => hooks.React.createElement("button", { onClick, ...rest }, children);
      if (id === "../../components/ui/StatusBadge") return ({ status }) => hooks.React.createElement("span", {}, status);
      if (id === "../../components/ui/Alert") return ({ message }) => hooks.React.createElement("div", {}, message);
      if (id === "../../components/ui/FormField") return {
        FormField: ({ label, children }) => hooks.React.createElement("label", {}, label, children),
        Input: (props) => hooks.React.createElement("input", props),
        Select: ({ children, ...props }) => hooks.React.createElement("select", props, children),
      };
      if (id === "../../utils/itemListingFilters") return listingHelpers;
      if (id === "../../utils/rawMaterialPriceHelper") return rawMaterialPriceHelper;
      if (id === "../../utils/pCatHelper") return { resolveItemPCatMeta: () => ({ hasPCat: false }), openProtectedPCatFile: () => {} };
      if (id === "../../pages/drawing-master/DrawingPreviewModal") return () => null;
      throw new Error(`Unexpected ItemDetailModal import: ${id}`);
    });

    const ItemDetailModal = detailMod.default || detailMod;
    hooks.reset();
    let tree = ItemDetailModal({
      isOpen: true,
      onClose: () => {},
      item: {
        _id: "cart-1",
        itemCode: "NFD-0001",
        itemName: "DIN Cartridge No FV",
        productType: "FILTER",
        filterType: "CARTRIDGE",
        constructionType: "DIN",
        outerDiameter: 225,
        innerDiameter: 105,
        outerLength: 660,
        faceVelocity: null,
        status: "active",
      },
    });
    // Switch to Specifications tab
    collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Specifications"))[0].props.onClick();
    hooks.reset();
    tree = ItemDetailModal({
      isOpen: true,
      onClose: () => {},
      item: {
        _id: "cart-1",
        itemCode: "NFD-0001",
        itemName: "DIN Cartridge No FV",
        productType: "FILTER",
        filterType: "CARTRIDGE",
        constructionType: "DIN",
        outerDiameter: 225,
        innerDiameter: 105,
        outerLength: 660,
        faceVelocity: null,
        status: "active",
      },
    });
    const specsText = textContent(tree);
    assert.ok(!specsText.includes("500 FPM"), "Cartridge with unset faceVelocity must not fall back to 500 FPM");
  });
});
