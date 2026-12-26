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

describe("Reusable MOC Master & Add Raw Material Form - Frontend", () => {
  test("MOC helpers deduplicate case-insensitively, sort alphabetically, and check RAW_MATERIAL_CREATE access", async () => {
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

    const {
      normalizeMocInputValue,
      normalizeMocCompareKey,
      mergeRawMaterialMocOptions,
      hasRawMaterialCreateAccess,
    } = mod.exports;

    assert.equal(normalizeMocInputValue("  SS   316L "), "SS 316L");
    assert.equal(normalizeMocCompareKey("  SS   316L "), "ss 316l");

    const merged = mergeRawMaterialMocOptions(
      [
        { _id: "m1", mocName: "SS304", status: "active" },
        { _id: "m2", mocName: "Inactive Mat", status: "inactive" },
      ],
      [
        { _id: "m1", mocName: "ss304", status: "active" },
        { _id: "m3", mocName: "Aluminium 6061", status: "active" },
      ]
    );
    assert.deepEqual(Array.from(merged.map((m) => m.mocName)), ["Aluminium 6061", "SS304"]);

    assert.equal(hasRawMaterialCreateAccess({ roles: [{ roleName: "Admin", permissions: [] }] }), true);
    assert.equal(hasRawMaterialCreateAccess({ roles: [{ roleName: "Store", permissions: [{ permissionCode: "RAW_MATERIAL_CREATE" }] }] }), true);
    assert.equal(hasRawMaterialCreateAccess({ roles: [{ roleName: "Viewer", permissions: [{ permissionCode: "STORE_VIEW" }] }] }), false);
    assert.equal(
      hasRawMaterialCreateAccess({
        roles: [{ roleName: "Store", permissions: [{ permissionCode: "RAW_MATERIAL_CREATE" }] }],
        permissions: [{ permission: { permissionCode: "RAW_MATERIAL_CREATE" }, effect: "DENY" }],
      }),
      false
    );
  });

  test("ItemFormModal(rawMaterialOnly) loads saved MOCs, prevents empty/duplicate adds, creates & selects new MOC, and restricts unauthorized users", async () => {
    const modalSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/items/ItemFormModal.jsx"), "utf8");
    const constSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/items/components/itemFormConstants.js"), "utf8");
    const cfmSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/utils/filterCfmHelper.js"), "utf8");

    const [cModal, cConst, cCfm] = await Promise.all([
      transform(modalSrc, { loader: "jsx", format: "cjs", jsx: "transform", jsxFactory: "React.createElement", jsxFragment: "React.Fragment" }),
      transform(constSrc, { loader: "js", format: "cjs" }),
      transform(cfmSrc, { loader: "js", format: "cjs" }),
    ]);

    const hooks = createHooks();
    const icons = new Proxy({}, { get: (_t, p) => (props) => hooks.React.createElement("svg", { "data-icon": p, ...props }) });

    const constMod = { exports: {} };
    vm.runInNewContext(cConst.code, {
      module: constMod,
      exports: constMod.exports,
      require: (id) => {
        if (id === "lucide-react") return icons;
        throw new Error(`Unexpected itemFormConstants import: ${id}`);
      },
    });
    const cfmMod = { exports: {} };
    vm.runInNewContext(cCfm.code, { module: cfmMod, exports: cfmMod.exports });

    let serverMocs = [{ _id: "moc-1", mocName: "SS304", normalizedMocName: "ss304", status: "active" }];
    let createMocCalls = 0;
    const rawCreatedPayloads = [];
    let mocsQuerySkippedWhenDenied = false;

    const uiStubs = {
      Modal: ({ isOpen, title, children, footer }) => (isOpen ? hooks.React.createElement("div", { "data-modal": title }, children, footer) : null),
      Button: ({ children, onClick, ...p }) => hooks.React.createElement("button", { onClick, ...p }, children),
      Alert: ({ message }) => hooks.React.createElement("div", {}, message),
      FormField: ({ label, helperText, children }) => hooks.React.createElement("div", { "data-field": label, title: helperText }, children),
      Input: (p) => hooks.React.createElement("input", p),
      Select: ({ children, ...p }) => hooks.React.createElement("select", p, children),
    };

    const modalMod = { exports: {} };
    vm.runInNewContext(cModal.code, {
      module: modalMod,
      exports: modalMod.exports,
      setTimeout,
      FormData: globalThis.FormData,
      window: { localStorage: { getItem: () => null } },
      require: (id) => {
        if (id === "react") return { ...hooks.React, default: hooks.React };
        if (id === "../../features/products/productsApi") {
          return {
            useGetRawMaterialFormDataQuery: () => ({
              isLoading: false,
              data: {
                itemGroups: [{ _id: "grp-raw", groupCode: "RAW_MAT", groupName: "Raw Materials", applicableProductTypes: ["RAW_ITEM"], status: "active" }],
                itemCategories: [{ _id: "cat-raw", categoryCode: "SHEET", categoryName: "Metal Sheets", itemGroup: "grp-raw", status: "active" }],
                uoms: [{ _id: "uom-kg", uomCode: "KG", uomName: "Kilogram", status: "active" }],
                bins: [],
                mocs: serverMocs,
                nextItemCode: "ITEM-000100",
              },
            }),
            useGetMocsQuery: (_arg, opts) => {
              if (opts?.skip) {
                mocsQuerySkippedWhenDenied = true;
                return { data: null, isLoading: false, isFetching: false };
              }
              return { data: { mocs: serverMocs }, isLoading: false, isFetching: false };
            },
            useCreateMocMutation: () => [
              (payload) => ({
                unwrap: async () => {
                  createMocCalls += 1;
                  const created = {
                    _id: `moc-${serverMocs.length + 1}`,
                    mocName: payload.mocName,
                    normalizedMocName: payload.mocName.toLowerCase(),
                    status: "active",
                  };
                  serverMocs = [...serverMocs, created];
                  return { success: true, moc: created };
                },
              }),
              { isLoading: false },
            ],
            useGetRawMaterialCategorySpecificationsQuery: () => ({ data: { specifications: [] } }),
            useCheckDuplicateRawMaterialMutation: () => [() => ({ unwrap: async () => ({ hasDuplicates: false, duplicates: [] }) })],
            useCreateRawMaterialMutation: () => [
              (payload) => {
                const normalized = (payload && typeof payload.get === "function" && typeof payload.get("payload") === "string")
                  ? JSON.parse(payload.get("payload"))
                  : payload;
                rawCreatedPayloads.push(normalized);
                return { unwrap: async () => ({ item: { _id: "rm-1", itemCode: "ITEM-000100", ...normalized } }) };
              },
            ],
            useUploadRawMaterialImageMutation: () => [() => ({ unwrap: async () => ({}) })],
            useUploadRawMaterialPCatMutation: () => [
              () => ({
                unwrap: async () => ({
                  success: true,
                  pCatUrl: "https://res.cloudinary.com/demo/raw/upload/netfil-erp/p-cat/ss316l-pcat.pdf",
                  pCatPublicId: "netfil-erp/p-cat/ss316l-pcat",
                  pCatFileName: "ss316l-pcat.pdf",
                  pCatMimeType: "application/pdf",
                  pCatFileSize: 1024,
                }),
              }),
            ],
            useGetNextItemCodeQuery: () => ({ data: null }),
            useCreateItemMutation: () => [() => ({ unwrap: async () => ({}) })],
            useCheckDuplicateItemMutation: () => [() => ({ unwrap: async () => ({}) })],
            useUpdateItemMutation: () => [() => ({ unwrap: async () => ({}) })],
            useGetItemSpecificationsQuery: () => ({ data: null }),
            useAssignItemSpecificationMutation: () => [() => ({ unwrap: async () => ({}) })],
            useUpdateItemSpecificationMutation: () => [() => ({ unwrap: async () => ({}) })],
            useUploadItemImageMutation: () => [() => ({ unwrap: async () => ({}) })],
            useRemoveItemImageMutation: () => [() => ({ unwrap: async () => ({}) })],
          };
        }
        if (id === "../../features/masterData/masterDataApi") {
          return {
            useGetItemGroupsQuery: () => ({ data: null, isLoading: false }),
            useGetItemCategoriesQuery: () => ({ data: null, isLoading: false }),
            useGetCategorySpecificationsQuery: () => ({ data: null }),
            useGetUOMsQuery: () => ({ data: null, isLoading: false }),
            useGetFilterGradesQuery: () => ({ data: null, isLoading: false }),
            useGetSpecificationsQuery: () => ({ data: null }),
            useLazyLookupFaceVelocityQuery: () => [() => ({ unwrap: async () => ({}) }), { isFetching: false }],
          };
        }
        if (id === "../../features/stores/storesApi") return { useGetBinsQuery: () => ({ data: null, isLoading: false }) };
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

    const ItemFormModal = modalMod.exports.default;
    const renderModal = (extraProps = {}) => {
      hooks.reset();
      return ItemFormModal({
        isOpen: true,
        onClose: () => {},
        onSuccess: () => {},
        initialProductType: "RAW_ITEM",
        rawMaterialOnly: true,
        canManageMoc: true,
        ...extraProps,
      });
    };

    // 1. Authorized render shows saved SS304 option + New MOC input + Add button
    let tree = renderModal();
    let mocSelect = collectNodes(tree, (n) => n.type === "select" && n.props.name === "mocMaster")[0];
    assert.ok(mocSelect);
    assert.ok(textContent(mocSelect).includes("SS304"));
    let newMocInput = collectNodes(tree, (n) => n.type === "input" && n.props.name === "newMocInput")[0];
    let addMocBtn = collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Add"))[0];
    assert.ok(newMocInput && addMocBtn);

    // 2. Empty Add shows validation error and skips API
    addMocBtn.props.onClick();
    tree = renderModal();
    assert.ok(textContent(tree).includes("Please enter an MOC value before clicking Add."));
    assert.equal(createMocCalls, 0);

    // 3. Case-insensitive duplicate blocked without API call
    newMocInput = collectNodes(tree, (n) => n.type === "input" && n.props.name === "newMocInput")[0];
    newMocInput.props.onChange({ target: { value: "ss304" } });
    tree = renderModal();
    addMocBtn = collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Add"))[0];
    addMocBtn.props.onClick();
    tree = renderModal();
    assert.ok(textContent(tree).includes('MOC "SS304" already exists.'));
    assert.equal(createMocCalls, 0);

    // 4. Valid new MOC creates DB record, adds to dropdown immediately, and selects it
    newMocInput = collectNodes(tree, (n) => n.type === "input" && n.props.name === "newMocInput")[0];
    newMocInput.props.onChange({ target: { value: "SS316L" } });
    tree = renderModal();
    addMocBtn = collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Add"))[0];
    await addMocBtn.props.onClick();
    tree = renderModal();
    mocSelect = collectNodes(tree, (n) => n.type === "select" && n.props.name === "mocMaster")[0];
    assert.equal(createMocCalls, 1);
    assert.equal(mocSelect.props.value, "moc-2");
    assert.ok(textContent(mocSelect).includes("SS316L"));
    assert.ok(textContent(tree).includes('MOC "SS316L" added and selected.'));

    // 5. Fill mandatory fields, advance to Review & Save, and verify MOC is displayed & submitted
    const nameInput = collectNodes(tree, (n) => n.type === "input" && n.props.name === "itemName")[0];
    const catSelect = collectNodes(tree, (n) => n.type === "select" && n.props.name === "itemCategory")[0];
    const uomSelect = collectNodes(tree, (n) => n.type === "select" && n.props.name === "inventoryUom")[0];
    nameInput.props.onChange({ target: { name: "itemName", value: "SS316L Plate" } });
    catSelect.props.onChange({ target: { value: "cat-raw" } });
    uomSelect.props.onChange({ target: { name: "inventoryUom", value: "uom-kg" } });
    const pCatInput = collectNodes(tree, (n) => n.type === "input" && n.props.name === "pCatFile")[0];
    await pCatInput.props.onChange({ target: { files: [{ name: "ss316l-pcat.pdf", type: "application/pdf", size: 1024 }] } });
    tree = renderModal();

    // Advance Step 2 -> Step 3 -> Step 4
    collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Next"))[0].props.onClick();
    tree = renderModal();
    collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Next"))[0].props.onClick();
    tree = renderModal();
    assert.ok(textContent(tree).includes("Material (MOC)"));
    assert.ok(textContent(tree).includes("SS316L"));

    const saveBtn = collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Save Item"))[0];
    assert.ok(saveBtn);
    await saveBtn.props.onClick();
    assert.equal(rawCreatedPayloads.length, 1);
    assert.equal(rawCreatedPayloads[0].moc, "SS316L");
    assert.equal(rawCreatedPayloads[0].mocMaster, "moc-2");

    // 6. Unauthorized user (canManageMoc=false) cannot see Add New MOC controls and skips /api/mocs query
    const deniedHooks = createHooks();
    const deniedTree = (() => {
      hooks.reset();
      return ItemFormModal({
        isOpen: true,
        onClose: () => {},
        onSuccess: () => {},
        initialProductType: "RAW_ITEM",
        rawMaterialOnly: true,
        canManageMoc: false,
      });
    })();
    assert.equal(mocsQuerySkippedWhenDenied, true);
    assert.equal(collectNodes(deniedTree, (n) => n.type === "input" && n.props.name === "newMocInput").length, 0);
  });
});
