import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";
import { tryResolveItemFormSubcomponent } from "./helpers/loadItemSubcomponents.js";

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

describe("Mandatory P-Cat Document Validation for Raw Materials - Frontend", () => {
  test("validateRawMaterialPCatFile enforces PDF-only files and exact missing P-Cat message", async () => {
    const constSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/items/components/itemFormConstants.js"), "utf8");
    const cConst = await transform(constSrc, { loader: "js", format: "cjs" });
    const hooks = createHooks();
    const icons = new Proxy({}, { get: (_t, p) => (props) => hooks.React.createElement("svg", { "data-icon": p, ...props }) });
    const mod = { exports: {} };
    vm.runInNewContext(cConst.code, {
      module: mod,
      exports: mod.exports,
      require: (id) => {
        if (id === "lucide-react") return icons;
        throw new Error(`Unexpected import: ${id}`);
      },
    });

    const { validateRawMaterialPCatFile, RAW_MATERIAL_PCAT_REQUIRED_MESSAGE } = mod.exports;
    assert.equal(RAW_MATERIAL_PCAT_REQUIRED_MESSAGE, "P-Cat document is required to add a Raw Material.");

    assert.equal(validateRawMaterialPCatFile(null).valid, false);
    assert.equal(validateRawMaterialPCatFile(null).message, "P-Cat document is required to add a Raw Material.");
    assert.equal(validateRawMaterialPCatFile({ name: "image.png", type: "image/png", size: 500 }).valid, false);
    assert.equal(validateRawMaterialPCatFile({ name: "doc.docx", type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", size: 500 }).valid, false);
    assert.equal(validateRawMaterialPCatFile({ name: "spoof.pdf", type: "image/jpeg", size: 500 }).valid, false);
    assert.equal(validateRawMaterialPCatFile({ name: "empty.pdf", type: "application/pdf", size: 0 }).valid, false);
    assert.equal(validateRawMaterialPCatFile({ name: "huge.pdf", type: "application/pdf", size: 16 * 1024 * 1024 }).valid, false);
    assert.equal(validateRawMaterialPCatFile({ name: "catalog.pdf", type: "application/pdf", size: 2048 }).valid, true);
  });

  test("ItemFormModal blocks missing P-Cat & non-PDF files on create, uploads valid PDF, and preserves/replaces existing P-Cat on edit", async () => {
    const modalSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/items/ItemFormModal.jsx"), "utf8");
    const constSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/items/components/itemFormConstants.js"), "utf8");
    const cfmSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/utils/filterCfmHelper.js"), "utf8");

    const [cModal, cConst, cCfm] = await Promise.all([
      transform(modalSrc, { loader: "jsx", format: "cjs", jsx: "transform", jsxFactory: "React.createElement", jsxFragment: "React.Fragment" }),
      transform(constSrc, { loader: "js", format: "cjs" }),
      transform(cfmSrc, { loader: "js", format: "cjs" }),
    ]);

    const loadForm = ({ editItem = null } = {}) => {
      const hooks = createHooks();
      const icons = new Proxy({}, { get: (_t, p) => (props) => hooks.React.createElement("svg", { "data-icon": p, ...props }) });
      const constMod = { exports: {} };
      vm.runInNewContext(cConst.code, {
        module: constMod,
        exports: constMod.exports,
        require: (id) => {
          if (id === "lucide-react") return icons;
          throw new Error(`Unexpected const import: ${id}`);
        },
      });
      const cfmMod = { exports: {} };
      vm.runInNewContext(cCfm.code, { module: cfmMod, exports: cfmMod.exports });

      const rawCreatedPayloads = [];
      const itemUpdatedPayloads = [];
      const uploadCalls = [];

      const uiStubs = {
        Modal: ({ isOpen, title, children, footer }) => (isOpen ? hooks.React.createElement("div", { "data-modal": title }, children, footer) : null),
        Button: ({ children, onClick, ...p }) => hooks.React.createElement("button", { onClick, ...p }, children),
        Alert: ({ message }) => hooks.React.createElement("div", { "data-alert": "true" }, message),
        FormField: ({ label, required, children }) => hooks.React.createElement("div", { "data-field": label, "data-required": String(Boolean(required)) }, children),
        Input: (p) => hooks.React.createElement("input", p),
        Select: ({ children, ...p }) => hooks.React.createElement("select", p, children),
      };

      const mod = { exports: {} };
      class MockFormData {
        constructor() { this.entriesMap = new Map(); }
        append(k, v) { this.entriesMap.set(k, v); }
        get(k) { return this.entriesMap.get(k); }
      }
      vm.runInNewContext(cModal.code, {
        module: mod,
        exports: mod.exports,
        setTimeout: (fn) => { fn(); return 1; },
        FormData: MockFormData,
        window: { localStorage: { getItem: () => null }, open: () => {} },
        require: (id) => {
          if (id === "react") return { ...hooks.React, default: hooks.React };
          if (id === "../../features/products/productsApi") {
            return {
              useGetRawMaterialFormDataQuery: () => ({
                isLoading: false,
                data: {
                  itemGroups: [{ _id: "grp-raw", groupCode: "RAW_MAT", groupName: "Raw Material", applicableProductTypes: ["RAW_ITEM"], status: "active" }],
                  itemCategories: [{ _id: "cat-raw", categoryCode: "RAW", categoryName: "Raw", itemGroup: "grp-raw", status: "active" }],
                  uoms: [{ _id: "uom-kg", uomCode: "KG", uomName: "Kilogram", status: "active" }],
                  bins: [],
                  mocs: [{ _id: "moc-1", mocName: "SS304", status: "active" }],
                  nextItemCode: "ITEM-000501",
                },
              }),
              useGetMocsQuery: () => ({ data: { mocs: [{ _id: "moc-1", mocName: "SS304", status: "active" }] }, isLoading: false, isFetching: false }),
              useCreateMocMutation: () => [() => ({ unwrap: async () => ({}) }), { isLoading: false }],
              useGetRawMaterialCategorySpecificationsQuery: () => ({ data: { specifications: [] } }),
              useCheckDuplicateRawMaterialMutation: () => [() => ({ unwrap: async () => ({ hasDuplicates: false, duplicates: [] }) })],
              useCreateRawMaterialMutation: () => [(payload) => { rawCreatedPayloads.push(payload); return { unwrap: async () => ({ item: { _id: "rm-new", itemCode: "ITEM-000501", ...(payload instanceof MockFormData ? JSON.parse(payload.get("payload") || "{}") : payload) } }) }; }],
              useUploadRawMaterialImageMutation: () => [() => ({ unwrap: async () => ({}) })],
              useUploadRawMaterialPCatMutation: () => [
                ({ formData }) => ({
                  unwrap: async () => {
                    const f = formData.get("pCat");
                    uploadCalls.push(f?.name || "pcat.pdf");
                    return {
                      success: true,
                      pCatUrl: `https://res.cloudinary.com/demo/raw/upload/netfil-erp/p-cat/${f?.name || "pcat.pdf"}`,
                      pCatPublicId: `netfil-erp/p-cat/${f?.name || "pcat"}`,
                      pCatFileName: f?.name || "pcat.pdf",
                      pCatMimeType: "application/pdf",
                      pCatFileSize: f?.size || 2048,
                    };
                  },
                }),
              ],
              useUploadItemPCatMutation: () => [
                ({ formData }) => ({
                  unwrap: async () => {
                    const f = formData.get("pCat");
                    uploadCalls.push(f?.name || "replacement.pdf");
                    return {
                      success: true,
                      pCatUrl: `https://res.cloudinary.com/demo/raw/upload/netfil-erp/p-cat/${f?.name || "replacement.pdf"}`,
                      pCatPublicId: `netfil-erp/p-cat/${f?.name || "replacement"}`,
                      pCatFileName: f?.name || "replacement.pdf",
                      pCatMimeType: "application/pdf",
                      pCatFileSize: f?.size || 4096,
                    };
                  },
                }),
              ],
              useGetNextItemCodeQuery: () => ({ data: { nextItemCode: "ITEM-000501" }, isFetching: false }),
              useCreateItemMutation: () => [() => ({ unwrap: async () => ({}) })],
              useCheckDuplicateItemMutation: () => [() => ({ unwrap: async () => ({ hasDuplicates: false, duplicates: [] }) })],
              useUpdateItemMutation: () => [(payload) => { itemUpdatedPayloads.push(payload); return { unwrap: async () => ({ item: { _id: payload.id, ...payload } }) }; }],
              useGetItemSpecificationsQuery: () => ({ data: { specifications: [] } }),
              useAssignItemSpecificationMutation: () => [() => ({ unwrap: async () => ({}) })],
              useUpdateItemSpecificationMutation: () => [() => ({ unwrap: async () => ({}) })],
              useUploadItemImageMutation: () => [() => ({ unwrap: async () => ({}) })],
              useRemoveItemImageMutation: () => [() => ({ unwrap: async () => ({}) })],
            };
          }
          if (id === "../../features/masterData/masterDataApi") {
            return {
              useGetItemGroupsQuery: () => ({ data: { itemGroups: [{ _id: "grp-raw", groupName: "Raw", applicableProductTypes: ["RAW_ITEM"], status: "active" }] }, isLoading: false }),
              useGetItemCategoriesQuery: () => ({ data: { itemCategories: [{ _id: "cat-raw", categoryName: "Raw", categoryCode: "RAW", itemGroup: "grp-raw", status: "active" }] }, isLoading: false }),
              useGetCategorySpecificationsQuery: () => ({ data: { specifications: [] } }),
              useGetUOMsQuery: () => ({ data: { uoms: [{ _id: "uom-kg", uomCode: "KG", uomName: "Kilogram", status: "active" }] }, isLoading: false }),
              useGetFilterGradesQuery: () => ({ data: { filterGrades: [] }, isLoading: false }),
              useGetSpecificationsQuery: () => ({ data: { specifications: [] } }),
              useLazyLookupFaceVelocityQuery: () => [() => {}, { isFetching: false }],
            };
          }
          if (id === "../../features/stores/storesApi") return { useGetBinsQuery: () => ({ data: { bins: [] }, isLoading: false }) };
          if (id === "../../components/ui/Modal") return uiStubs.Modal;
          if (id === "../../components/ui/Button") return uiStubs.Button;
          if (id === "../../components/ui/Alert") return uiStubs.Alert;
          if (id === "../../components/ui/FormField") return { FormField: uiStubs.FormField, Input: uiStubs.Input, Select: uiStubs.Select };
          if (id === "../../utils/filterCfmHelper") return cfmMod.exports;
          if (id === "../../utils/itemListingFilters") return { formatItemCodeWithCategory: (c) => c || "" };
          if (id === "../../utils/rawMaterialPriceHelper") {
            return {
              RAW_MATERIAL_CURRENCY_OPTIONS: [{ code: "INR", symbol: "₹", label: "INR (₹)" }],
              formatPriceApprovalStatus: () => ({ key: "NOT_SUBMITTED", label: "Not Approved" }),
              formatRawMaterialAmount: (v) => String(v ?? "—"),
              resolveCatalogPriceDisplay: () => ({ hasApprovedPrice: false, statusLabel: "Not Approved" }),
            };
          }
          if (id === "../../components/drawing/DrawingSelector") return () => null;
          if (id === "../../components/items/DuplicateItemConfirmModal") return () => null;
          if (id === "../../context/AuthContext") return { useAuth: () => ({ user: { roles: [{ roleName: "Admin", permissions: [] }] } }) };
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

      const Comp = mod.exports.default;
      const render = () => {
        hooks.reset();
        return Comp({
          isOpen: true,
          item: editItem,
          onClose: () => {},
          onSuccess: () => {},
          initialProductType: "RAW_ITEM",
          rawMaterialOnly: !editItem,
          canManageMoc: true,
        });
      };

      return { render, rawCreatedPayloads, itemUpdatedPayloads, uploadCalls };
    };

    // --- CREATE FLOW ---
    const createHarness = loadForm();
    let tree = createHarness.render();

    const pCatField = collectNodes(tree, (n) => n.props?.["data-field"] === "P-Cat (PDF)")[0];
    assert.ok(pCatField);
    assert.equal(pCatField.props["data-required"], "true");

    // Fill basic fields WITHOUT P-Cat -> Next blocks with exact message
    collectNodes(tree, (n) => n.type === "input" && n.props.name === "itemName")[0].props.onChange({ target: { name: "itemName", value: "Copper Foil" } });
    collectNodes(tree, (n) => n.type === "select" && n.props.name === "itemCategory")[0].props.onChange({ target: { name: "itemCategory", value: "cat-raw" } });
    collectNodes(tree, (n) => n.type === "select" && n.props.name === "inventoryUom")[0].props.onChange({ target: { name: "inventoryUom", value: "uom-kg" } });
    tree = createHarness.render();

    collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Next"))[0].props.onClick();
    tree = createHarness.render();
    assert.ok(textContent(tree).includes("P-Cat document is required to add a Raw Material."));
    assert.equal(createHarness.rawCreatedPayloads.length, 0);

    // Invalid file type rejected immediately without invoking upload API
    const pCatInput = collectNodes(tree, (n) => n.type === "input" && n.props.name === "pCatFile")[0];
    await pCatInput.props.onChange({ target: { files: [{ name: "wrong.png", type: "image/png", size: 512 }] } });
    tree = createHarness.render();
    assert.ok(textContent(tree).includes("Only PDF files are allowed for P-Cat document."));
    assert.equal(createHarness.uploadCalls.length, 0);

    // Valid PDF selection stages File locally without eager upload to Cloudinary (prevents orphans on file-switch or cancel)
    await collectNodes(tree, (n) => n.type === "input" && n.props.name === "pCatFile")[0].props.onChange({
      target: { files: [{ name: "draft-a.pdf", type: "application/pdf", size: 1024 }] },
    });
    tree = createHarness.render();
    assert.equal(createHarness.uploadCalls.length, 0);
    assert.ok(textContent(tree).includes("draft-a.pdf"));

    // Replacing local File A with File B before Save still causes ZERO uploads
    await collectNodes(tree, (n) => n.type === "input" && n.props.name === "pCatFile")[0].props.onChange({
      target: { files: [{ name: "copper-pcat.pdf", type: "application/pdf", size: 2048 }] },
    });
    tree = createHarness.render();
    assert.equal(createHarness.uploadCalls.length, 0);
    assert.ok(textContent(tree).includes("copper-pcat.pdf"));

    collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Next"))[0].props.onClick();
    tree = createHarness.render();
    collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Next"))[0].props.onClick();
    tree = createHarness.render();

    await collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Save Item"))[0].props.onClick();
    assert.equal(createHarness.uploadCalls.length, 0);
    assert.equal(createHarness.rawCreatedPayloads.length, 1);
    const savedArg = createHarness.rawCreatedPayloads[0];
    assert.ok(savedArg instanceof Object && typeof savedArg.get === "function");
    assert.equal(savedArg.get("pCat").name, "copper-pcat.pdf");
    const parsedSavedPayload = JSON.parse(savedArg.get("payload"));
    assert.equal(parsedSavedPayload.itemName, "Copper Foil");
    assert.equal(parsedSavedPayload.pCatUrl, undefined);

    // --- CANCEL FLOW: selecting a PDF then closing modal without Save triggers ZERO uploads/mutations ---
    const cancelHarness = loadForm();
    let cancelTree = cancelHarness.render();
    await collectNodes(cancelTree, (n) => n.type === "input" && n.props.name === "pCatFile")[0].props.onChange({
      target: { files: [{ name: "cancelled-draft.pdf", type: "application/pdf", size: 1024 }] },
    });
    cancelTree = cancelHarness.render();
    assert.ok(textContent(cancelTree).includes("cancelled-draft.pdf"));
    collectNodes(cancelTree, (n) => n.type === "button" && textContent(n).includes("Cancel"))[0].props.onClick();
    assert.equal(cancelHarness.uploadCalls.length, 0);
    assert.equal(cancelHarness.rawCreatedPayloads.length, 0);

    // --- EDIT FLOW: preserve without replacement, then replace cleanly ---
    const existingRawItem = {
      _id: "rm-edit-1",
      itemCode: "ITEM-000501",
      itemName: "Copper Foil",
      productType: "RAW_ITEM",
      itemGroup: "grp-raw",
      itemCategory: "cat-raw",
      inventoryUom: "uom-kg",
      purchaseUom: "uom-kg",
      salesUom: "uom-kg",
      pCatUrl: "https://res.cloudinary.com/demo/raw/upload/netfil-erp/p-cat/existing-copper.pdf",
      pCatPublicId: "netfil-erp/p-cat/existing-copper",
      pCatFileName: "existing-copper.pdf",
      pCatMimeType: "application/pdf",
      pCatFileSize: 2048,
      status: "active",
    };

    const keepHarness = loadForm({ editItem: existingRawItem });
    keepHarness.render();
    let keepTree = keepHarness.render();
    assert.ok(textContent(keepTree).includes("existing-copper.pdf"));

    // Edit name without uploading new PDF -> preserves existing P-Cat document
    collectNodes(keepTree, (n) => n.type === "input" && n.props.name === "itemName")[0].props.onChange({
      target: { name: "itemName", value: "Copper Foil Updated" },
    });
    keepTree = keepHarness.render();
    collectNodes(keepTree, (n) => n.type === "button" && textContent(n).includes("Next"))[0].props.onClick();
    keepTree = keepHarness.render();
    collectNodes(keepTree, (n) => n.type === "button" && textContent(n).includes("Next"))[0].props.onClick();
    keepTree = keepHarness.render();
    await collectNodes(keepTree, (n) => n.type === "button" && textContent(n).includes("Update Item"))[0].props.onClick();

    assert.equal(keepHarness.itemUpdatedPayloads.length, 1);
    assert.equal(
      keepHarness.itemUpdatedPayloads[0].pCatUrl,
      "https://res.cloudinary.com/demo/raw/upload/netfil-erp/p-cat/existing-copper.pdf"
    );
    assert.equal(keepHarness.itemUpdatedPayloads[0].pCatFileName, "existing-copper.pdf");

    // --- EDIT FLOW WITH REPLACEMENT PDF: sends multipart FormData only on Save ---
    const replaceHarness = loadForm({ editItem: existingRawItem });
    replaceHarness.render();
    let repTree = replaceHarness.render();
    await collectNodes(repTree, (n) => n.type === "input" && n.props.name === "pCatFile")[0].props.onChange({
      target: { files: [{ name: "copper-v2.pdf", type: "application/pdf", size: 4096 }] },
    });
    repTree = replaceHarness.render();
    assert.equal(replaceHarness.uploadCalls.length, 0);
    assert.ok(textContent(repTree).includes("copper-v2.pdf"));
    collectNodes(repTree, (n) => n.type === "button" && textContent(n).includes("Next"))[0].props.onClick();
    repTree = replaceHarness.render();
    collectNodes(repTree, (n) => n.type === "button" && textContent(n).includes("Next"))[0].props.onClick();
    repTree = replaceHarness.render();
    await collectNodes(repTree, (n) => n.type === "button" && textContent(n).includes("Update Item"))[0].props.onClick();

    assert.equal(replaceHarness.uploadCalls.length, 0);
    assert.equal(replaceHarness.itemUpdatedPayloads.length, 1);
    assert.equal(replaceHarness.itemUpdatedPayloads[0].id, "rm-edit-1");
    assert.ok(replaceHarness.itemUpdatedPayloads[0].formData);
    assert.equal(replaceHarness.itemUpdatedPayloads[0].formData.get("pCat").name, "copper-v2.pdf");
  });
});
