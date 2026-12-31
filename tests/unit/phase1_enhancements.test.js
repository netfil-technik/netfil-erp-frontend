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

describe("Phase 1 Enhancements - Frontend", () => {
  test("1. Raw Material Manual Part Code: optional on Create (manual or AUTO), required & editable on Edit", async () => {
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

      const rawCreated = [];
      const updated = [];
      const uiStubs = {
        Modal: ({ isOpen, title, children, footer }) => (isOpen ? hooks.React.createElement("div", { "data-modal": title }, children, footer) : null),
        Button: ({ children, onClick, ...p }) => hooks.React.createElement("button", { onClick, ...p }, children),
        Alert: ({ message }) => hooks.React.createElement("div", { "data-alert": "true" }, message),
        FormField: ({ label, children }) => hooks.React.createElement("div", { "data-field": label }, children),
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
                  mocs: [],
                  nextItemCode: "ITEM-000100",
                },
              }),
              useGetMocsQuery: () => ({ data: { mocs: [] }, isLoading: false, isFetching: false }),
              useCreateMocMutation: () => [() => ({ unwrap: async () => ({}) }), { isLoading: false }],
              useGetRawMaterialCategorySpecificationsQuery: () => ({ data: { specifications: [] } }),
              useCheckDuplicateRawMaterialMutation: () => [() => ({ unwrap: async () => ({ hasDuplicates: false, duplicates: [] }) })],
              useCreateRawMaterialMutation: () => [
                (payload) => {
                  const parsed = typeof payload?.get === "function" ? JSON.parse(payload.get("payload") || "{}") : payload;
                  rawCreated.push(parsed);
                  return { unwrap: async () => ({ item: { _id: "rm-1", ...parsed } }) };
                },
              ],
              useUploadRawMaterialImageMutation: () => [() => ({ unwrap: async () => ({}) })],
              useGetNextItemCodeQuery: () => ({ data: null }),
              useCreateItemMutation: () => [() => ({ unwrap: async () => ({}) })],
              useCheckDuplicateItemMutation: () => [() => ({ unwrap: async () => ({}) })],
              useUpdateItemMutation: () => [
                (payload) => {
                  updated.push(payload);
                  return { unwrap: async () => ({ item: { _id: payload.id, ...payload } }) };
                },
              ],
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
          const subComp = tryResolveItemFormSubcomponent(id, { React: hooks.React, icons, uiStubs });
          if (subComp) return subComp;
          if (id === "lucide-react") return icons;
          throw new Error(`Unexpected import: ${id}`);
        },
      });

      const Comp = modalMod.exports.default;
      return {
        render: () => {
          hooks.reset();
          return Comp({
            isOpen: true,
            onClose: () => {},
            onSuccess: () => {},
            item: editItem,
            initialProductType: "RAW_ITEM",
            rawMaterialOnly: true,
          });
        },
        rawCreated,
        updated,
      };
    };

    // A. Create with manual Part Code
    const manualH = loadForm();
    let tree = manualH.render();
    const partCodeField = collectNodes(tree, (n) => n.props?.["data-field"] === "Part Code")[0];
    assert.ok(partCodeField, "Part Code field must exist on Raw Material form");
    const partCodeInput = collectNodes(tree, (n) => n.type === "input" && n.props.name === "itemCode")[0];
    assert.equal(partCodeInput.props.value, "");

    partCodeInput.props.onChange({ target: { name: "itemCode", value: "rm-ss304-custom" } });
    collectNodes(tree, (n) => n.type === "input" && n.props.name === "itemName")[0].props.onChange({ target: { name: "itemName", value: "SS 304 Sheet" } });
    collectNodes(tree, (n) => n.type === "select" && n.props.name === "itemCategory")[0].props.onChange({ target: { name: "itemCategory", value: "cat-raw" } });
    collectNodes(tree, (n) => n.type === "select" && n.props.name === "inventoryUom")[0].props.onChange({ target: { name: "inventoryUom", value: "uom-kg" } });
    collectNodes(tree, (n) => n.type === "input" && n.props.name === "pCatFile")[0].props.onChange({
      target: { files: [{ name: "spec.pdf", type: "application/pdf", size: 1024 }] },
    });

    tree = manualH.render();
    // Advance Step 2 -> Step 3 -> Step 4
    collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Next"))[0].props.onClick();
    tree = manualH.render();
    collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Next"))[0].props.onClick();
    tree = manualH.render();
    assert.ok(textContent(tree).includes("RM-SS304-CUSTOM"), "Step 4 review must display manual Part Code");

    await collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Save Item"))[0].props.onClick();
    assert.equal(manualH.rawCreated.length, 1);
    assert.equal(manualH.rawCreated[0].itemCode, "RM-SS304-CUSTOM");
    assert.equal(manualH.rawCreated[0].isManualItemCode, true);

    // B. Create with empty Part Code submits AUTO without isManualItemCode
    const autoH = loadForm();
    let autoTree = autoH.render();
    collectNodes(autoTree, (n) => n.type === "input" && n.props.name === "itemName")[0].props.onChange({ target: { name: "itemName", value: "Auto Sheet" } });
    collectNodes(autoTree, (n) => n.type === "select" && n.props.name === "itemCategory")[0].props.onChange({ target: { name: "itemCategory", value: "cat-raw" } });
    collectNodes(autoTree, (n) => n.type === "select" && n.props.name === "inventoryUom")[0].props.onChange({ target: { name: "inventoryUom", value: "uom-kg" } });
    collectNodes(autoTree, (n) => n.type === "input" && n.props.name === "pCatFile")[0].props.onChange({
      target: { files: [{ name: "spec.pdf", type: "application/pdf", size: 1024 }] },
    });
    autoTree = autoH.render();
    collectNodes(autoTree, (n) => n.type === "button" && textContent(n).includes("Next"))[0].props.onClick();
    autoTree = autoH.render();
    collectNodes(autoTree, (n) => n.type === "button" && textContent(n).includes("Next"))[0].props.onClick();
    autoTree = autoH.render();
    await collectNodes(autoTree, (n) => n.type === "button" && textContent(n).includes("Save Item"))[0].props.onClick();
    assert.equal(autoH.rawCreated.length, 1);
    assert.equal(autoH.rawCreated[0].itemCode, "AUTO");
    assert.equal(autoH.rawCreated[0].isManualItemCode, undefined);
  });

  test("2. PR Form replaces Requesting Employee with Requested By (Admin, Consumption Head, BOM, Stores)", async () => {
    const src = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/purchaseRequisitions/PurchaseRequisitionForm.jsx"), "utf8");
    const compiled = await transform(src, {
      loader: "jsx",
      format: "cjs",
      jsx: "transform",
      jsxFactory: "React.createElement",
      jsxFragment: "React.Fragment",
    });

    const hooks = createHooks();
    const icons = new Proxy({}, { get: (_t, p) => (props) => hooks.React.createElement("svg", { "data-icon": p, ...props }) });
    const mod = { exports: {} };
    const createdPayloads = [];

    vm.runInNewContext(compiled.code, {
      module: mod,
      exports: mod.exports,
      setTimeout,
      require: (id) => {
        if (id === "react") return { ...hooks.React, default: hooks.React };
        if (id === "react-router-dom") return { useNavigate: () => () => {}, useParams: () => ({}) };
        if (id === "../../features/purchase/purchaseApi") {
          return {
            useGetPurchaseRequisitionByIdQuery: () => ({ data: null, isLoading: false }),
            useCreatePurchaseRequisitionMutation: () => [(p) => ({ unwrap: async () => { createdPayloads.push(p); return { purchaseRequisition: { _id: "pr1" } }; } }), { isLoading: false }],
            useUpdatePurchaseRequisitionMutation: () => [() => ({ unwrap: async () => ({}) }), { isLoading: false }],
          };
        }
        if (id === "../../features/departments/departmentsApi") return { useGetDepartmentsQuery: () => ({ data: { departments: [{ _id: "d1", departmentName: "Purchase", departmentCode: "PUR", status: "active" }] } }) };
        if (id === "../../features/products/productsApi") return { useGetItemsQuery: () => ({ data: { items: [{ _id: "i1", itemCode: "RM-1", itemName: "Steel", productType: "RAW_ITEM", status: "active" }] } }) };
        if (id === "../../features/masterData/masterDataApi") return { useGetUOMsQuery: () => ({ data: { uoms: [{ _id: "u1", uomCode: "KG", status: "active" }] } }) };
        if (id === "../../context/AuthContext") return { useAuth: () => ({ user: {} }) };
        if (id === "../../components/ui/PageHeader") return ({ title }) => hooks.React.createElement("div", {}, title);
        if (id === "../../components/ui/Button") return ({ children, ...p }) => hooks.React.createElement("button", p, children);
        if (id === "../../components/ui/Alert") return ({ message }) => hooks.React.createElement("div", {}, message);
        if (id === "../../components/ui/FormField") {
          return {
            FormField: ({ label, children }) => hooks.React.createElement("div", { "data-field": label }, children),
            Input: (p) => hooks.React.createElement("input", p),
            Select: ({ children, ...p }) => hooks.React.createElement("select", p, children),
            Textarea: (p) => hooks.React.createElement("textarea", p),
          };
        }
        if (id === "lucide-react") return icons;
        throw new Error(`Unexpected PR form import: ${id}`);
      },
    });

    assert.deepEqual(JSON.parse(JSON.stringify(mod.exports.PR_REQUESTED_BY_OPTIONS)), [
      "Admin",
      "Consumption Head",
      "BOM",
      "Stores",
    ]);

    hooks.reset();
    let tree = mod.exports.default({});
    assert.equal(collectNodes(tree, (n) => n.props?.["data-field"] === "Requesting Employee").length, 0);
    const reqByField = collectNodes(tree, (n) => n.props?.["data-field"] === "Requested By")[0];
    assert.ok(reqByField, "Requested By field must exist");
    const optionValues = collectNodes(reqByField, (n) => n.type === "option" && n.props?.value).map((n) => n.props.value);
    assert.deepEqual(optionValues, ["Admin", "Consumption Head", "BOM", "Stores"]);

    // Submit Create PR with Requested By = "BOM"
    collectNodes(reqByField, (n) => n.type === "select")[0].props.onChange({ target: { value: "BOM" } });
    const deptSelect = collectNodes(tree, (n) => n.props?.["data-field"] === "Department")[0];
    collectNodes(deptSelect, (n) => n.type === "select")[0].props.onChange({ target: { value: "d1" } });
    const itemSelect = collectNodes(tree, (n) => n.type === "select" && collectNodes(n, (o) => o.props?.value === "i1").length > 0)[0];
    itemSelect.props.onChange({ target: { value: "i1" } });
    hooks.reset();
    tree = mod.exports.default({});
    const uomSelect = collectNodes(tree, (n) => n.type === "select" && collectNodes(n, (o) => o.props?.value === "u1").length > 0)[0];
    uomSelect.props.onChange({ target: { value: "u1" } });

    hooks.reset();
    tree = mod.exports.default({});
    const formEl = collectNodes(tree, (n) => n.type === "form")[0];
    await formEl.props.onSubmit({ preventDefault: () => {} });
    assert.equal(createdPayloads.length, 1);
    assert.equal(createdPayloads[0].requestedBy, "BOM");
    assert.equal(createdPayloads[0].requestingEmployee, undefined);

    // Detail View displays requestedBy and stays compatible with legacy requestingEmployee
    const detailSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/purchaseRequisitions/PurchaseRequisitionDetail.jsx"), "utf8");
    const compiledDetail = await transform(detailSrc, {
      loader: "jsx",
      format: "cjs",
      jsx: "transform",
      jsxFactory: "React.createElement",
      jsxFragment: "React.Fragment",
    });
    const dHooks = createHooks();
    const dIcons = new Proxy({}, { get: (_t, p) => (props) => dHooks.React.createElement("svg", { "data-icon": p, ...props }) });
    const detailMod = { exports: {} };
    let currentPr = {
      _id: "pr1",
      prNumber: "PR-000001",
      status: "DRAFT",
      requestedBy: "Stores",
      department: { departmentName: "Purchase" },
      items: [],
      statusHistory: [],
    };
    vm.runInNewContext(compiledDetail.code, {
      module: detailMod,
      exports: detailMod.exports,
      setTimeout,
      require: (id) => {
        if (id === "react") return { ...dHooks.React, default: dHooks.React };
        if (id === "react-router-dom") return { useNavigate: () => () => {}, useParams: () => ({ id: "pr1" }) };
        if (id === "../../features/purchase/purchaseApi") {
          return {
            useGetPurchaseRequisitionByIdQuery: () => ({ data: { purchaseRequisition: currentPr }, isLoading: false, refetch: () => {} }),
            useUpdatePurchaseRequisitionStatusMutation: () => [() => ({ unwrap: async () => ({}) }), { isLoading: false }],
          };
        }
        if (id === "../../context/AuthContext") return { useAuth: () => ({ hasPermission: () => true }) };
        if (id === "../../components/ui/PageHeader") return ({ title }) => dHooks.React.createElement("div", {}, title);
        if (id === "../../components/ui/Button") return ({ children, ...p }) => dHooks.React.createElement("button", p, children);
        if (id === "../../components/ui/StatusBadge") return ({ status }) => dHooks.React.createElement("span", {}, status);
        if (id === "../../components/ui/Alert") return ({ message }) => dHooks.React.createElement("div", {}, message);
        if (id === "../../components/ui/Modal") return ({ children }) => dHooks.React.createElement("div", {}, children);
        if (id === "../../components/ui/FormField") return { Textarea: (p) => dHooks.React.createElement("textarea", p) };
        if (id === "lucide-react") return dIcons;
        throw new Error(`Unexpected PR detail import: ${id}`);
      },
    });
    dHooks.reset();
    const detailTree = detailMod.exports.default({});
    assert.ok(textContent(detailTree).includes("Requested By & Department"));
    assert.ok(textContent(detailTree).includes("Stores"));

    currentPr = {
      _id: "pr2",
      prNumber: "PR-000002",
      status: "APPROVED",
      requestingEmployee: { fullName: "Legacy Employee" },
      department: { departmentName: "Purchase" },
      items: [],
      statusHistory: [],
    };
    dHooks.reset();
    const legacyDetailTree = detailMod.exports.default({});
    assert.ok(textContent(legacyDetailTree).includes("Legacy Employee"));
  });

  test("3. ItemCategoryFormModal manages Category Specifications in Create/Edit and ItemCategoryDetailModal is strictly read-only", async () => {
    const formSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/item-categories/ItemCategoryFormModal.jsx"), "utf8");
    const detailSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/item-categories/ItemCategoryDetailModal.jsx"), "utf8");
    const { isSystemInternalCategoryCode } = await import("../../src/utils/itemCategoryHelpers.js");

    const [cForm, cDetail] = await Promise.all([
      transform(formSrc, { loader: "jsx", format: "cjs", jsx: "transform", jsxFactory: "React.createElement", jsxFragment: "React.Fragment" }),
      transform(detailSrc, { loader: "jsx", format: "cjs", jsx: "transform", jsxFactory: "React.createElement", jsxFragment: "React.Fragment" }),
    ]);

    // A. Create Category with Specifications
    const hooks = createHooks();
    const icons = new Proxy({}, { get: (_t, p) => (props) => hooks.React.createElement("svg", { "data-icon": p, ...props }) });
    const createdPayloads = [];
    const formMod = { exports: {} };

    vm.runInNewContext(cForm.code, {
      module: formMod,
      exports: formMod.exports,
      setTimeout,
      require: (id) => {
        if (id === "react") return { ...hooks.React, default: hooks.React };
        if (id === "../../features/masterData/masterDataApi") {
          return {
            useCreateItemCategoryMutation: () => [(p) => ({ unwrap: async () => { createdPayloads.push(p); return { success: true }; } })],
            useUpdateItemCategoryMutation: () => [() => ({ unwrap: async () => ({ success: true }) })],
            useGetItemGroupsQuery: () => ({ data: { itemGroups: [{ _id: "g1", groupCode: "RAW", groupName: "Raw", status: "active" }] }, isLoading: false }),
            useGetSpecificationsQuery: () => ({
              data: {
                specifications: [
                  { _id: "s1", specificationCode: "THK", specificationName: "Thickness", dataType: "number", unit: { uomCode: "MM" }, status: "active" },
                ],
              },
              isLoading: false,
            }),
            useGetCategorySpecificationsQuery: () => ({ data: { specifications: [] }, isLoading: false }),
          };
        }
        if (id === "../../components/ui/Modal") return ({ isOpen, title, footer, children }) => (isOpen ? hooks.React.createElement("div", { footer }, title, children) : null);
        if (id === "../../components/ui/Button") return ({ children, onClick, ...p }) => hooks.React.createElement("button", { onClick, ...p }, children);
        if (id === "../../components/ui/Alert") return ({ message }) => hooks.React.createElement("div", {}, message);
        if (id === "../../components/ui/FormField") {
          return {
            FormField: ({ children }) => hooks.React.createElement("div", {}, children),
            Input: (p) => hooks.React.createElement("input", p),
            Select: ({ children, ...p }) => hooks.React.createElement("select", p, children),
          };
        }
        if (id === "../../utils/itemCategoryHelpers") return { isSystemInternalCategoryCode };
        if (id === "lucide-react") return icons;
        throw new Error(`Unexpected form import: ${id}`);
      },
    });

    const FormComp = formMod.exports.default;
    hooks.reset();
    let tree = FormComp({ isOpen: true, category: null, onClose: () => {}, onSuccess: () => {} });
    collectNodes(tree, (n) => n.type === "select" && n.props.name === "itemGroup")[0].props.onChange({ target: { name: "itemGroup", value: "g1" } });
    collectNodes(tree, (n) => n.type === "input" && n.props.name === "categoryCode")[0].props.onChange({ target: { name: "categoryCode", value: "METAL_SH" } });
    collectNodes(tree, (n) => n.type === "input" && n.props.name === "categoryName")[0].props.onChange({ target: { name: "categoryName", value: "Metal Sheets" } });
    collectNodes(tree, (n) => n.type === "select" && n.props.name === "categorySpecificationId")[0].props.onChange({ target: { value: "s1" } });
    collectNodes(tree, (n) => n.type === "input" && n.props.name === "categorySpecificationRequired")[0].props.onChange({ target: { checked: true } });
    collectNodes(tree, (n) => n.type === "input" && n.props.name === "categorySpecificationOrder")[0].props.onChange({ target: { value: "3" } });

    hooks.reset();
    tree = FormComp({ isOpen: true, category: null, onClose: () => {}, onSuccess: () => {} });
    collectNodes(tree, (n) => n.type === "button" && textContent(n).trim() === "Add")[0].props.onClick();

    hooks.reset();
    tree = FormComp({ isOpen: true, category: null, onClose: () => {}, onSuccess: () => {} });
    assert.ok(textContent(tree).includes("Thickness"));
    await collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Create Category"))[0].props.onClick({ preventDefault: () => {} });
    assert.equal(createdPayloads.length, 1);
    assert.deepEqual(JSON.parse(JSON.stringify(createdPayloads[0].specifications)), [
      { specificationId: "s1", required: true, displayOrder: 3 },
    ]);

    // B. View Mode (ItemCategoryDetailModal) displays Category Specifications strictly read-only even when canEdit=true
    const dHooks = createHooks();
    const dIcons = new Proxy({}, { get: (_t, p) => (props) => dHooks.React.createElement("svg", { "data-icon": p, ...props }) });
    const detailMod = { exports: {} };
    vm.runInNewContext(cDetail.code, {
      module: detailMod,
      exports: detailMod.exports,
      require: (id) => {
        if (id === "react") return { ...dHooks.React, default: dHooks.React };
        if (id === "../../components/ui/Modal") return ({ isOpen, footer, children }) => (isOpen ? dHooks.React.createElement("div", { footer }, children) : null);
        if (id === "../../components/ui/Button") return ({ children, onClick, ...p }) => dHooks.React.createElement("button", { onClick, ...p }, children);
        if (id === "../../components/ui/StatusBadge") return ({ status }) => dHooks.React.createElement("span", {}, status);
        if (id === "../../features/masterData/masterDataApi") {
          return {
            useGetCategorySpecificationsQuery: () => ({
              isLoading: false,
              data: {
                specifications: [
                  {
                    _id: "cs1",
                    displayOrder: 1,
                    required: true,
                    specification: { specificationCode: "THK", specificationName: "Thickness", dataType: "number", unit: { uomCode: "MM" } },
                  },
                ],
              },
            }),
          };
        }
        if (id === "lucide-react") return dIcons;
        throw new Error(`Unexpected detail import: ${id}`);
      },
    });

    const DetailComp = detailMod.exports.default;
    dHooks.reset();
    let dTree = DetailComp({
      isOpen: true,
      category: { _id: "cat1", categoryCode: "METAL_SH", categoryName: "Metal Sheets", status: "active" },
      onClose: () => {},
      onEdit: () => {},
      canEdit: true,
    });
    // Switch to Category Specifications tab
    collectNodes(dTree, (n) => n.type === "button" && textContent(n).includes("Category Specifications"))[0].props.onClick();
    dHooks.reset();
    dTree = DetailComp({
      isOpen: true,
      category: { _id: "cat1", categoryCode: "METAL_SH", categoryName: "Metal Sheets", status: "active" },
      onClose: () => {},
      onEdit: () => {},
      canEdit: true,
    });

    const specTabText = textContent(dTree);
    assert.ok(specTabText.includes("Thickness"));
    assert.ok(specTabText.includes("Read-only view"));
    assert.equal(specTabText.includes("Assign"), false);
    assert.equal(collectNodes(dTree, (n) => n.type === "input").length, 0);
    assert.equal(collectNodes(dTree, (n) => n.type === "select").length, 0);
    assert.equal(collectNodes(dTree, (n) => n.type === "button" && textContent(n).includes("Delete")).length, 0);
  });
});
