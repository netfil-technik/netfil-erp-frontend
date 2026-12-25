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

describe("Filter Catalog Filter Types & Construction Logic - Frontend", () => {
  test("Constants separate Filter Types (NORMAL, CARTRIDGE, COMBINATION) from Construction Types (BOX, FLANGE, DIN, LUG)", () => {
    assert.deepEqual(
      itemFormConstants.FILTER_TYPE_OPTIONS.map((o) => o.id),
      ["NORMAL", "CARTRIDGE", "COMBINATION"]
    );
    assert.deepEqual(
      itemFormConstants.FILTER_CONSTRUCTION_OPTIONS.map((o) => [o.id, o.codePrefix]),
      [
        ["BOX", "NFB"],
        ["FLANGE", "NFF"],
        ["DIN", "NFD"],
        ["LUG", "NFL"],
      ]
    );

    assert.deepEqual(itemFormConstants.getConstructionOptionsForFilterType("NORMAL").map((o) => o.id), ["BOX", "FLANGE"]);
    assert.deepEqual(itemFormConstants.getConstructionOptionsForFilterType("CARTRIDGE").map((o) => o.id), ["DIN", "LUG"]);
    assert.deepEqual(itemFormConstants.getConstructionOptionsForFilterType("COMBINATION").map((o) => o.id), ["BOX", "FLANGE"]);

    // Legacy normalization treats older records as NORMAL
    assert.equal(itemFormConstants.normalizeFilterTypeValue("", "BOX"), "NORMAL");
    assert.equal(itemFormConstants.normalizeFilterTypeValue("FLANGE", "FLANGE"), "NORMAL");
    assert.equal(itemFormConstants.normalizeFilterTypeValue("PRE/FINE", "BOX"), "NORMAL");
    assert.equal(itemFormConstants.normalizeFilterTypeValue("CARTRIDGE", "DIN"), "CARTRIDGE");
    assert.equal(itemFormConstants.normalizeFilterTypeValue("COMBINATION", "FLANGE"), "COMBINATION");

    const vBox = { filterClass: "Super", filterType: "Box", temperature: "50-500" };
    const vFlange = { filterClass: "Super", filterType: "Flange", temperature: "50-500" };
    const vDin = { filterClass: "Cartridge", filterType: "DIN", temperature: "50-500" };
    const vLug = { filterClass: "Cartridge", filterType: "LUG", temperature: "50-500" };

    // When dedicated DIN/LUG variants exist on a grade, restrict to DIN/LUG; when none exist, fall back cleanly
    assert.equal(itemFormConstants.isVariantCompatible(vDin, { constructionType: "DIN", temperatureRange: "20–70 °C", allVariants: [vBox, vFlange, vDin] }), true);
    assert.equal(itemFormConstants.isVariantCompatible(vBox, { constructionType: "DIN", temperatureRange: "20–70 °C", allVariants: [vBox, vFlange, vDin] }), false);
    assert.equal(itemFormConstants.isVariantCompatible(vBox, { constructionType: "LUG", temperatureRange: "20–70 °C", allVariants: [vBox, vFlange] }), true);
    assert.equal(itemFormConstants.isVariantCompatible(vLug, { constructionType: "LUG", temperatureRange: "20–70 °C", allVariants: [vBox, vLug] }), true);

    // COMBINATION FLANGE construction uses Filter Grade & Micron (higher grade / finer micron = FLANGE, smaller grade = BOX)
    assert.deepEqual(
      itemFormConstants.determineCombinationStageConstructions(
        "FLANGE",
        { gradeDoc: { filterGrade: "EU/D-18 (EU-18)" }, micron: "0.6 µm" },
        { gradeDoc: { filterGrade: "EU/F-05 (EU-05)" }, micron: "5 µm" }
      ),
      { stageConstructions: ["FLANGE", "BOX"], primaryIndex: 0 }
    );
    assert.deepEqual(
      itemFormConstants.determineCombinationStageConstructions(
        "FLANGE",
        { gradeDoc: { filterGrade: "EU/F-05 (EU-05)" }, micron: "5 µm" },
        { gradeDoc: { filterGrade: "EU/D-18 (EU-18)" }, micron: "0.6 µm" }
      ),
      { stageConstructions: ["BOX", "FLANGE"], primaryIndex: 1 }
    );
    assert.deepEqual(
      itemFormConstants.determineCombinationStageConstructions(
        "FLANGE",
        { gradeDoc: { filterGrade: "Custom" }, micron: "5 µm" },
        { gradeDoc: { filterGrade: "Custom" }, micron: "0.6 µm" }
      ),
      { stageConstructions: ["BOX", "FLANGE"], primaryIndex: 1 }
    );
    assert.deepEqual(
      itemFormConstants.determineCombinationStageConstructions(
        "BOX",
        { gradeDoc: { filterGrade: "EU/D-18 (EU-18)" }, micron: "0.6 µm" },
        { gradeDoc: { filterGrade: "EU/F-05 (EU-05)" }, micron: "5 µm" }
      ),
      { stageConstructions: ["BOX", "BOX"], primaryIndex: 0 }
    );
  });

  test("DrawingSelector compatibility strictly filters drawings by BOX, FLANGE, DIN, and LUG", async () => {
    const drawingSelectorMod = await compileJsx("src/components/drawing/DrawingSelector.jsx", (id) => {
      if (id === "react") return { default: {}, useState: () => [null, () => {}], useEffect: () => {}, useRef: () => ({}), useMemo: (f) => f(), useCallback: (f) => f };
      if (id === "../../features/drawingMaster/drawingMasterApi") return { useGetDrawingsByFilterGradeQuery: () => ({ data: null, isFetching: false }) };
      if (id === "../ui/FormField") return { Select: () => null };
      if (id === "../../pages/drawing-master/DrawingPreviewModal") return () => null;
      if (id === "lucide-react") return iconStub;
      throw new Error(`Unexpected DrawingSelector import: ${id}`);
    });

    const { isDrawingCompatibleWithConstruction } = drawingSelectorMod;
    const boxDrw = { drawingType: "BOX", constructionType: "BOX" };
    const flgDrw = { drawingType: "FLANGE", constructionType: "FLANGE" };
    const dinDrw = { drawingType: "DIN", constructionType: "DIN" };
    const lugDrw = { drawingType: "LUG", constructionType: "LUG" };

    assert.equal(isDrawingCompatibleWithConstruction(dinDrw, "DIN"), true);
    assert.equal(isDrawingCompatibleWithConstruction(boxDrw, "DIN"), false);
    assert.equal(isDrawingCompatibleWithConstruction(flgDrw, "DIN"), false);
    assert.equal(isDrawingCompatibleWithConstruction(lugDrw, "DIN"), false);

    assert.equal(isDrawingCompatibleWithConstruction(lugDrw, "LUG"), true);
    assert.equal(isDrawingCompatibleWithConstruction(dinDrw, "LUG"), false);
    assert.equal(isDrawingCompatibleWithConstruction(boxDrw, "BOX"), true);
    assert.equal(isDrawingCompatibleWithConstruction(dinDrw, "BOX"), false);
  });

  test("ItemFormModal separates Filter Type in Step 2, drives dynamic Step 3 constructions/dimensions (Normal, Cartridge DIN/LUG, Combination 2-stage + media), and preserves legacy edit mode", async () => {
    const hooks = createHooks();
    const uiStubs = {
      Button: ({ children, onClick, disabled, ...rest }) => hooks.React.createElement("button", { onClick, disabled, ...rest }, children),
      Modal: ({ isOpen, title, children, footer }) => (isOpen ? hooks.React.createElement("div", { "data-modal": title }, title, children, footer) : null),
      Alert: ({ message, children }) => hooks.React.createElement("div", { "data-alert": true }, message || children),
      FormField: ({ label, children }) => hooks.React.createElement("label", {}, label, children),
      Input: (props) => hooks.React.createElement("input", props),
      Select: ({ children, ...props }) => hooks.React.createElement("select", props, children),
    };

    const grade6Doc = {
      _id: "fg-6",
      filterGrade: "Grade 6",
      eurovent: "EU-06",
      status: "active",
      variants: [
        { _id: "v-6-box", filterClass: "Fine", filterType: "Box", temperature: "50 - 70", media: "Synthetic Non Woven + HDPE", efficiency: "99% @ 5 micron", noOfFolds: "35-38" },
        { _id: "v-6-flg", filterClass: "Fine", filterType: "Flange", temperature: "50 - 70", media: "Fire Retardant Glass Fiber", efficiency: "99% @ 5 micron", noOfFolds: "35-38" },
        { _id: "v-6-din", filterClass: "Cartridge", filterType: "DIN", temperature: "50 - 70", media: "Sub Micronic Fiber Glass", efficiency: "99% @ 5 micron", noOfFolds: "60-64" },
      ],
    };

    const grade3Doc = {
      _id: "fg-3",
      filterGrade: "Grade 3",
      eurovent: "EU-03",
      status: "active",
      variants: [
        { _id: "v-3-box", filterClass: "Pre", filterType: "Box", temperature: "50 - 70", media: "Alu Mesh", efficiency: "90% @ 20 micron", noOfFolds: "10-12" },
        { _id: "v-3-flg", filterClass: "Pre", filterType: "Flange", temperature: "50 - 70", media: "Synthetic Non Woven + HDPE", efficiency: "90% @ 20 micron", noOfFolds: "10-12" },
      ],
    };

    const nextCodeMap = {
      BOX: "NFB-0008",
      FLANGE: "NFF-0012",
      DIN: "NFD-0003",
      LUG: "NFL-0004",
    };

    const buildModule = (mockHooks) => compileJsx("src/pages/items/ItemFormModal.jsx", (id) => {
      if (id === "react") return { ...mockHooks.React, default: mockHooks.React };
      if (id === "lucide-react") return iconStub;
      const subcomp = tryResolveItemFormSubcomponent(id, { React: mockHooks.React, icons: iconStub, uiStubs: {
        Button: ({ children, onClick, disabled, ...rest }) => mockHooks.React.createElement("button", { onClick, disabled, ...rest }, children),
        Modal: ({ isOpen, title, children, footer }) => (isOpen ? mockHooks.React.createElement("div", { "data-modal": title }, title, children, footer) : null),
        Alert: ({ message, children }) => mockHooks.React.createElement("div", { "data-alert": true }, message || children),
        FormField: ({ label, children }) => mockHooks.React.createElement("label", {}, label, children),
        Input: (props) => mockHooks.React.createElement("input", props),
        Select: ({ children, ...props }) => mockHooks.React.createElement("select", props, children),
      }, priceHelper: rawMaterialPriceHelper });
      if (subcomp) return subcomp;
      if (id === "./components/itemFormConstants") return itemFormConstants;
      if (id === "../../utils/filterCfmHelper") return filterCfmHelper;
      if (id === "../../utils/itemListingFilters") return listingHelpers;
      if (id === "../../utils/rawMaterialPriceHelper") return rawMaterialPriceHelper;
      if (id === "../../components/drawing/DrawingSelector") return () => null;
      if (id === "../../components/items/DuplicateItemConfirmModal") return () => null;
      if (id === "../../features/products/productsApi") {
        return new Proxy({
          useGetNextItemCodeQuery: ({ filterType }) => ({
            data: filterType ? { filterType, nextItemCode: nextCodeMap[filterType] } : null,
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
          useGetFilterGradesQuery: () => ({ data: { filterGrades: [grade6Doc, grade3Doc] } }),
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

    const mod = await buildModule(hooks);
    const ItemFormModal = mod.default || mod;
    const render = (props) => { hooks.reset(); return ItemFormModal(props); };

    // Step 2: Shows Filter Type cards (NORMAL FILTER, CARTRIDGE FILTER, COMBINATION FILTER)
    let tree = render({ isOpen: true, filterOnly: true, onClose: () => {}, onSuccess: () => {} });
    tree = render({ isOpen: true, filterOnly: true, onClose: () => {}, onSuccess: () => {} });
    tree = render({ isOpen: true, filterOnly: true, onClose: () => {}, onSuccess: () => {} });
    const step2Text = textContent(tree);
    assert.ok(step2Text.includes("NORMAL FILTER"));
    assert.ok(step2Text.includes("CARTRIDGE FILTER"));
    assert.ok(step2Text.includes("COMBINATION FILTER"));

    const nameInput = collectNodes(tree, (n) => n.type === "input" && n.props?.name === "itemName")[0];
    nameInput.props.onChange({ target: { name: "itemName", value: "Test Filter" } });
    tree = render({ isOpen: true, filterOnly: true, onClose: () => {}, onSuccess: () => {} });

    // A) NORMAL FILTER -> Step 3 shows only BOX & FLANGE (never CARTRIDGE/COMBINATION)
    collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Next"))[0].props.onClick();
    tree = render({ isOpen: true, filterOnly: true, onClose: () => {}, onSuccess: () => {} });
    const normalStep3 = textContent(tree);
    assert.ok(normalStep3.includes("BOX Construction"));
    assert.ok(normalStep3.includes("FLANGE Construction"));
    assert.ok(!normalStep3.includes("CARTRIDGE Construction"));
    assert.ok(!normalStep3.includes("COMBINATION Construction"));

    // B) Switch back to Step 2 and choose CARTRIDGE FILTER -> Step 3 shows only DIN & LUG + OD/ID/L fields & NFD/NFL codes
    collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Back"))[0].props.onClick();
    tree = render({ isOpen: true, filterOnly: true, onClose: () => {}, onSuccess: () => {} });
    collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("CARTRIDGE FILTER"))[0].props.onClick();
    tree = render({ isOpen: true, filterOnly: true, onClose: () => {}, onSuccess: () => {} });
    collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Next"))[0].props.onClick();
    tree = render({ isOpen: true, filterOnly: true, onClose: () => {}, onSuccess: () => {} });

    const cartStep3 = textContent(tree);
    assert.ok(cartStep3.includes("DIN Construction"));
    assert.ok(cartStep3.includes("LUG Construction"));
    assert.ok(!cartStep3.includes("BOX Construction"));
    assert.ok(cartStep3.includes("Outer Diameter (MM)"));
    assert.ok(cartStep3.includes("Inner Diameter / Core Diameter (MM)"));
    assert.ok(cartStep3.includes("Length / Height (MM)"));

    collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("DIN Construction"))[0].props.onClick();
    tree = render({ isOpen: true, filterOnly: true, onClose: () => {}, onSuccess: () => {} });
    assert.ok(textContent(tree).includes("NFD-0003"));

    collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("LUG Construction"))[0].props.onClick();
    tree = render({ isOpen: true, filterOnly: true, onClose: () => {}, onSuccess: () => {} });
    assert.ok(textContent(tree).includes("NFL-0004"));

    // C) Switch to COMBINATION FILTER -> Step 3 shows 2-stage Grade/Micron, BOX/FLANGE constructions, 2-stage Media, and 2-stage Dimensions
    collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Back"))[0].props.onClick();
    tree = render({ isOpen: true, filterOnly: true, onClose: () => {}, onSuccess: () => {} });
    collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("COMBINATION FILTER"))[0].props.onClick();
    tree = render({ isOpen: true, filterOnly: true, onClose: () => {}, onSuccess: () => {} });
    collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Next"))[0].props.onClick();
    tree = render({ isOpen: true, filterOnly: true, onClose: () => {}, onSuccess: () => {} });

    const comboStep3 = textContent(tree);
    assert.ok(comboStep3.includes("Stage 1 Filter Grade"));
    assert.ok(comboStep3.includes("Stage 2 Filter Grade"));
    assert.ok(comboStep3.includes("Stage 1 Filter Media"));
    assert.ok(comboStep3.includes("Stage 2 Filter Media"));
    assert.ok(comboStep3.includes("Stage 1 Filter Dimensions (MM)"));
    assert.ok(comboStep3.includes("Stage 2 Filter Dimensions (MM)"));

    collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("FLANGE Construction"))[0].props.onClick();
    tree = render({ isOpen: true, filterOnly: true, onClose: () => {}, onSuccess: () => {} });
    const comboFlangeText = textContent(tree);
    assert.ok(comboFlangeText.includes("NFF-0012"));
    assert.ok(comboFlangeText.includes("higher Filter Grade"));

    // Edit Mode: existing legacy filter (empty filterType) loads as NORMAL FILTER, COMBINATION loads both stages cleanly
    const legacyHooks = createHooks();
    const legacyMod = await buildModule(legacyHooks);
    const EditForm = legacyMod.default || legacyMod;
    const renderEdit = (it) => { legacyHooks.reset(); return EditForm({ isOpen: true, item: it, onClose: () => {}, onSuccess: () => {} }); };

    let editLegacyTree = renderEdit({
      _id: "item-legacy-1",
      itemCode: "NFF-0001",
      itemName: "Legacy Flange HEPA",
      productType: "FILTER",
      itemCategory: "cat-f",
      inventoryUom: "uom-nos",
      filterGrade: "fg-6",
      filterGradeVariant: "v-6-flg",
      constructionType: "FLANGE",
      filterType: "",
      outerLength: 610,
      outerWidth: 610,
      outerDepth: 150,
      temperatureRange: "20–70 °C",
      bonding: "PU",
      gasketMoc: "EPDM",
      moc: "SS304",
      status: "active",
    });
    editLegacyTree = renderEdit({
      _id: "item-legacy-1",
      itemCode: "NFF-0001",
      itemName: "Legacy Flange HEPA",
      productType: "FILTER",
      itemCategory: "cat-f",
      inventoryUom: "uom-nos",
      filterGrade: "fg-6",
      filterGradeVariant: "v-6-flg",
      constructionType: "FLANGE",
      filterType: "",
      outerLength: 610,
      outerWidth: 610,
      outerDepth: 150,
      temperatureRange: "20–70 °C",
      bonding: "PU",
      gasketMoc: "EPDM",
      moc: "SS304",
      status: "active",
    });
    collectNodes(editLegacyTree, (n) => n.type === "button" && textContent(n).includes("Next"))[0].props.onClick();
    editLegacyTree = renderEdit({
      _id: "item-legacy-1",
      itemCode: "NFF-0001",
      itemName: "Legacy Flange HEPA",
      productType: "FILTER",
      itemCategory: "cat-f",
      inventoryUom: "uom-nos",
      filterGrade: "fg-6",
      filterGradeVariant: "v-6-flg",
      constructionType: "FLANGE",
      filterType: "",
      outerLength: 610,
      outerWidth: 610,
      outerDepth: 150,
      temperatureRange: "20–70 °C",
      bonding: "PU",
      gasketMoc: "EPDM",
      moc: "SS304",
      status: "active",
    });
    const legacyStep3 = textContent(editLegacyTree);
    assert.ok(legacyStep3.includes("NORMAL FILTER"));
    assert.ok(legacyStep3.includes("FLANGE • NFF Series"));
    assert.ok(legacyStep3.includes("−60 mm Flange Allowance"));
  });
});
