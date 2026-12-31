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
    return `${textContent(node.props.children)} ${textContent(node.props.footer)} ${textContent(node.props.actions)} ${node.props.subtitle || ""}`.trim();
  }
  return "";
}

async function compileJsxModule(relPath, customRequire) {
  const src = fs.readFileSync(path.join(FRONTEND_ROOT, relPath), "utf8");
  const transformed = await transform(src, {
    loader: "jsx",
    format: "cjs",
    jsx: "transform",
    jsxFactory: "React.createElement",
    jsxFragment: "React.Fragment",
  });
  const mod = { exports: {} };
  vm.runInNewContext(transformed.code, {
    module: mod,
    exports: mod.exports,
    require: customRequire,
    console,
    process: { env: {} },
    URLSearchParams,
    setTimeout,
    clearTimeout,
  });
  return mod.exports;
}

describe("Phase 2 Enhancements - Frontend", () => {
  test("4. Filter Master Rate Assignment: ItemFormModal shows Rate / Unit (₹) below Description (Optional) and ItemDetailModal displays saved rate", async () => {
    const hooks = createHooks();
    const icons = new Proxy({}, { get: (_t, p) => (props) => hooks.React.createElement("svg", { "data-icon": p, ...props }) });
    const constMod = await compileJsxModule("src/pages/items/components/itemFormConstants.js", () => ({}));
    const cfmMod = await compileJsxModule("src/utils/filterCfmHelper.js", () => ({}));

    const itemFormMod = await compileJsxModule("src/pages/items/ItemFormModal.jsx", (id) => {
      if (id === "react") return { ...hooks.React, default: hooks.React };
      if (id === "lucide-react") return icons;
      if (id === "./components/itemFormConstants") return constMod;
      if (id === "../../utils/filterCfmHelper") return cfmMod;
      if (id === "../../utils/rawMaterialPriceHelper") {
        return {
          formatRawMaterialAmount: (v) => `₹${v}`,
          validateItemPerPurchaseUnit: () => ({ valid: true }),
        };
      }
      if (id === "../../utils/pCatValidation") return { MAX_PCAT_FILE_SIZE_BYTES: 10 * 1024 * 1024, validatePCatFile: () => ({ valid: true }) };
      if (id.includes("itemListingFilters")) return { formatItemCodeWithCategory: (c) => c, getProductTypeLabel: () => "Filter" };
      if (id.includes("FormField")) {
        return {
          FormField: ({ label, children }) => hooks.React.createElement("div", { "data-label": label }, label, children),
          Input: (p) => hooks.React.createElement("input", p),
          Select: ({ children, ...p }) => hooks.React.createElement("select", p, children),
          Textarea: (p) => hooks.React.createElement("textarea", p),
        };
      }
      if (id.includes("Modal")) return ({ children, footer, title }) => hooks.React.createElement("div", { title, footer }, children, footer);
      if (id.includes("Button")) return ({ children, ...p }) => hooks.React.createElement("button", p, children);
      if (id.includes("Alert")) return ({ message }) => hooks.React.createElement("div", {}, message);
      if (id.includes("AuthContext")) return { useAuth: () => ({ user: { _id: "u1" }, hasPermission: () => true }) };
      if (id.includes("storesApi")) return { useGetBinsQuery: () => ({ data: { bins: [] } }) };
      if (id.includes("masterDataApi")) {
        return new Proxy({
          useGetItemGroupsQuery: () => ({ data: { itemGroups: [{ _id: "g1", groupName: "Filters", groupCode: "FILTER", applicableProductTypes: ["FILTER"] }] } }),
          useGetItemCategoriesQuery: () => ({ data: { itemCategories: [{ _id: "c1", categoryCode: "FLT", categoryName: "Filters", status: "active" }] } }),
          useGetUOMsQuery: () => ({ data: { uoms: [{ _id: "u1", uomCode: "NOS", status: "active" }] } }),
          useGetBinsQuery: () => ({ data: { bins: [] } }),
          useGetFilterGradesQuery: () => ({ data: { filterGrades: [{ _id: "fg1", filterGrade: "EU-4", status: "active", variants: [{ _id: "v1", filterClass: "Pre", filterType: "Box" }] }] } }),
          useGetSpecificationsQuery: () => ({ data: { specifications: [] } }),
          useGetCategorySpecificationsQuery: () => ({ data: { specifications: [] } }),
          useGetFlangeDesignsQuery: () => ({ data: { flangeDesigns: [] } }),
          useLazyLookupFaceVelocityQuery: () => [() => ({ unwrap: async () => ({}) }), { isFetching: false }],
        }, {
          get(target, prop) {
            if (prop in target) return target[prop];
            return String(prop).includes("Lazy") || String(prop).includes("Mutation")
              ? () => [async () => ({ unwrap: async () => ({}) }), { isLoading: false, isFetching: false }]
              : () => ({ data: {}, isLoading: false });
          },
        });
      }
      if (id.includes("productsApi")) {
        return new Proxy({
          useGetItemSpecificationsQuery: () => ({ data: { specifications: [] } }),
          useGetNextItemCodeQuery: () => ({ data: { nextItemCode: "NFB-0001" }, isFetching: false }),
          useLazyGetNextItemCodeQuery: () => [() => ({ unwrap: async () => ({ nextCode: "NFB-0001" }) }), { isFetching: false }],
          useLazyLookupFaceVelocityQuery: () => [() => ({ unwrap: async () => ({}) }), { isFetching: false }],
          useCreateItemMutation: () => [async () => ({ unwrap: async () => ({ success: true }) }), { isLoading: false }],
          useUpdateItemMutation: () => [async () => ({ unwrap: async () => ({ success: true }) }), { isLoading: false }],
          useCheckItemDuplicateMutation: () => [async () => ({ unwrap: async () => ({ hasDuplicates: false }) }), { isLoading: false }],
          useGetDrawingsByGradeQuery: () => ({ data: { drawings: [] } }),
          useUploadItemImageMutation: () => [async () => ({}), { isLoading: false }],
          useGetMocsQuery: () => ({ data: { mocs: [] } }),
          useCreateMocMutation: () => [async () => ({ unwrap: async () => ({}) }), { isLoading: false }],
        }, {
          get(target, prop) {
            if (prop in target) return target[prop];
            return String(prop).includes("Lazy") || String(prop).includes("Mutation")
              ? () => [async () => ({ unwrap: async () => ({}) }), { isLoading: false, isFetching: false }]
              : () => ({ data: {}, isLoading: false });
          },
        });
      }
      if (id.includes("rawMaterialsApi")) return {};
      const sub = tryResolveItemFormSubcomponent(id, {
        React: hooks.React,
        icons,
        uiStubs: {
          Button: ({ children, ...p }) => hooks.React.createElement("button", p, children),
          FormField: ({ label, children }) => hooks.React.createElement("div", { "data-label": label }, label, children),
          Input: (p) => hooks.React.createElement("input", p),
          Select: ({ children, ...p }) => hooks.React.createElement("select", p, children),
        },
      });
      if (sub) return sub;
      return () => null;
    });

    const ItemFormModal = itemFormMod.default;
    const renderForm = () => {
      hooks.reset();
      return ItemFormModal({ isOpen: true, onClose: () => {}, initialProductType: "FILTER", filterOnly: true });
    };
    let tree = renderForm();
    tree = renderForm();

    const descWrapper = collectNodes(tree, (n) => n.props?.["data-label"] === "Description (Optional)")[0];
    const rateWrapper = collectNodes(tree, (n) => n.props?.["data-label"] === "Rate / Unit (₹)")[0];
    assert.ok(descWrapper, "Description (Optional) field must exist");
    assert.ok(rateWrapper, "Rate / Unit (₹) field must exist for Filter");

    // Verify order in rendered tree: Rate / Unit (₹) appears immediately after Description (Optional)
    const labelOrder = collectNodes(tree, (n) => n.props?.["data-label"]).map((n) => n.props["data-label"]);
    assert.equal(
      labelOrder.indexOf("Rate / Unit (₹)"),
      labelOrder.indexOf("Description (Optional)") + 1,
      "Rate / Unit (₹) must appear immediately below Description (Optional)"
    );

    const detailHooks = createHooks();
    const detailIcons = new Proxy({}, { get: (_t, p) => (props) => detailHooks.React.createElement("svg", { "data-icon": p, ...props }) });
    const detailMod = await compileJsxModule("src/pages/items/ItemDetailModal.jsx", (id) => {
      if (id === "react") return { ...detailHooks.React, default: detailHooks.React };
      if (id === "lucide-react") return detailIcons;
      if (id.includes("Modal")) return ({ children }) => detailHooks.React.createElement("div", {}, children);
      if (id.includes("Button")) return ({ children, ...p }) => detailHooks.React.createElement("button", p, children);
      if (id.includes("StatusBadge")) return ({ status }) => detailHooks.React.createElement("span", {}, status);
      if (id.includes("Alert")) return ({ message }) => detailHooks.React.createElement("div", {}, message);
      if (id.includes("rawMaterialPriceHelper")) return { formatRawMaterialAmount: (v) => `₹${v}`, resolveCatalogPriceDisplay: () => ({}) };
      if (id.includes("itemListingFilters")) return { formatItemCodeWithCategory: (c) => c, getProductTypeLabel: () => "Filter" };
      if (id.includes("productsApi")) {
        return {
          useGetItemByIdQuery: () => ({ data: null }),
          useGetItemSpecificationsQuery: () => ({ data: { specifications: [] } }),
          useRemoveItemSpecificationMutation: () => [async () => ({})],
          useGetRawMaterialPriceHistoryQuery: () => ({ data: { history: [] } }),
        };
      }
      return () => null;
    });
    detailHooks.reset();
    const detailTree = detailMod.default({
      isOpen: true,
      onClose: () => {},
      item: {
        _id: "f1",
        itemCode: "NFB-0001",
        itemName: "HEPA H13",
        productType: "FILTER",
        ratePerUnit: 2500,
        status: "active",
      },
    });
    assert.match(textContent(detailTree), /Rate \/ Unit \(₹\)/);
    assert.match(textContent(detailTree), /₹\s*2,500\.00/);
  });

  test("5 & 6. Quotation Filter Rate Lock + 15% Discount Limit (Create & Amendment)", async () => {
    const hooks = createHooks();
    const icons = new Proxy({}, { get: (_t, p) => (props) => hooks.React.createElement("svg", { "data-icon": p, ...props }) });
    const currencyMod = await compileJsxModule("src/utils/quotationCurrency.js", () => ({}));
    const cfmMod = await compileJsxModule("src/utils/filterCfmHelper.js", () => ({}));

    const PRICED_FILTER = { _id: "flt-priced", itemCode: "NFB-0001", itemName: "HEPA Filter Priced", productType: "FILTER", status: "active", ratePerUnit: 3400, hsnCode: "84213920", inventoryUom: { _id: "uom1", uomCode: "NOS" } };
    const UNPRICED_FILTER = { _id: "flt-unpriced", itemCode: "NFB-0002", itemName: "Legacy Filter Unpriced", productType: "FILTER", status: "active", ratePerUnit: null, hsnCode: "84213920", inventoryUom: { _id: "uom1", uomCode: "NOS" } };

    let submittedPayloads = [];
    const qFormMod = await compileJsxModule("src/pages/quotations/QuotationFormModal.jsx", (id) => {
      if (id === "react") return { ...hooks.React, default: hooks.React };
      if (id === "lucide-react") return icons;
      if (id.includes("quotationCurrency")) return currencyMod;
      if (id.includes("filterCfmHelper")) return cfmMod;
      if (id.includes("quotationsApi")) {
        return {
          useCreateQuotationMutation: () => [async (p) => { submittedPayloads.push(p); return { unwrap: async () => ({ quotation: {} }) }; }, { isLoading: false }],
          useUpdateQuotationMutation: () => [async () => ({ unwrap: async () => ({ quotation: {} }) }), { isLoading: false }],
          useGetQuotationByIdQuery: () => ({ data: null }),
          useGetQuotationsQuery: () => ({ data: { quotations: [] } }),
        };
      }
      if (id.includes("storesApi")) return { useGetBinsQuery: () => ({ data: { bins: [] } }) };
      if (id.includes("masterDataApi")) {
        return {
          useLazyGetClientsQuery: () => [() => {}, { isFetching: false }],
          useGetUOMsQuery: () => ({ data: { uoms: [{ _id: "uom1", uomCode: "NOS" }] } }),
          useGetTermsQuery: () => ({ data: { terms: [] } }),
        };
      }
      if (id.includes("termConstants")) return { formatMasterTermValue: () => "", findMatchingMasterTermValue: () => "", groupActiveTermsByType: () => ({ paymentTermsList: [], deliveryTermsList: [], leadTimeTermsList: [], transportModeTermsList: [] }) };
      if (id.includes("requirementsApi")) return { useGetRequirementsQuery: () => ({ data: { requirements: [] } }) };
      if (id.includes("productsApi")) {
        return {
          useGetProductsQuery: () => ({ data: { items: [PRICED_FILTER, UNPRICED_FILTER] } }),
          useGetItemFilterOptionsQuery: () => ({ data: { filterOptions: {} } }),
          useGetCoilTypesQuery: () => ({ data: { coilTypes: [] } }),
          useLazyGetCoilsByParentQuery: () => [() => {}, { isFetching: false }],
        };
      }
      if (id.includes("ahuApi")) return { useGetAhuMetaQuery: () => ({ data: {} }), useGetAhusQuery: () => ({ data: { ahus: [] } }), useLazyGetAhuByIdQuery: () => [() => {}, { isFetching: false }] };
      if (id.includes("employeesApi")) return { useGetEmployeesQuery: () => ({ data: { employees: [] } }) };
      if (id.includes("ahuConstants")) return { AHU_TYPE_OPTIONS: [], AHU_CONSTRUCTION_TYPE_OPTIONS: [], AHU_INSULATION_TYPE_OPTIONS: [], getOptionLabel: () => "", formatSkinSpecLabel: () => "", getCoilDisplayLabel: () => "" };
      if (id.includes("FormField")) {
        return {
          Input: (p) => hooks.React.createElement("input", p),
          Select: ({ children, ...p }) => hooks.React.createElement("select", p, children),
          AsyncSelect: (p) => hooks.React.createElement("input", p),
        };
      }
      if (id.includes("Modal") || id.includes("ConfirmDialog")) return ({ children, footer }) => hooks.React.createElement("div", { footer }, children, footer);
      if (id.includes("Button")) return ({ children, ...p }) => hooks.React.createElement("button", p, children);
      if (id.includes("Alert")) return ({ message }) => hooks.React.createElement("div", { "data-alert": "true" }, message);
      if (id.includes("QuotationRateSuggestion")) return () => hooks.React.createElement("div", { "data-rate-suggestion": "true" });
      if (id.includes("SparePartQuotationSection")) return Object.assign(() => null, { createEmptySparePartLine: () => ({}) });
      if (id.includes("ServiceQuotationSection")) return Object.assign(() => null, { createEmptyServiceLine: () => ({}) });
      return () => null;
    });

    assert.equal(qFormMod.MAX_DISCOUNT_PERCENT, 15);
    assert.deepEqual(JSON.parse(JSON.stringify(qFormMod.resolveFilterCatalogRate(PRICED_FILTER))), { hasAssignedRate: true, rate: 3400 });
    assert.deepEqual(JSON.parse(JSON.stringify(qFormMod.resolveFilterCatalogRate(UNPRICED_FILTER))), { hasAssignedRate: false, rate: null });

    const QuotationFormModal = qFormMod.default;
    const renderQuote = () => {
      hooks.reset();
      return QuotationFormModal({
        isOpen: true,
        onClose: () => {},
        onSuccess: () => {},
        initialClientId: "c1",
      });
    };

    let tree = renderQuote();
    tree = renderQuote();

    // Select priced Filter from Item Master dropdown
    const itemSelect = collectNodes(tree, (n) => n.type === "select" && collectNodes(n, (o) => o.props?.value === "flt-priced").length > 0)[0];
    assert.ok(itemSelect, "Filter Item Master select must render");
    itemSelect.props.onChange({ target: { value: "flt-priced" } });
    tree = renderQuote();

    const rateInput = collectNodes(tree, (n) => n.type === "input" && n.props?.type === "number" && (n.props?.readOnly || Number(n.props?.value) === 3400))[0];
    assert.ok(rateInput, "Rate / Unit input must render fetched Filter rate");
    assert.equal(rateInput.props.value, 3400);
    assert.equal(rateInput.props.readOnly, true);
    assert.equal(rateInput.props.disabled, true);
    assert.match(textContent(tree), /Locked \(Filter Master\)/);

    // Selecting unpriced Filter must NOT insert 0 and must warn user clearly
    const itemSelect2 = collectNodes(tree, (n) => n.type === "select" && collectNodes(n, (o) => o.props?.value === "flt-unpriced").length > 0)[0];
    itemSelect2.props.onChange({ target: { value: "flt-unpriced" } });
    tree = renderQuote();
    const unpricedInput = collectNodes(tree, (n) => n.type === "input" && n.props?.type === "number" && n.props?.readOnly && n.props?.placeholder?.includes("No Rate Assigned"))[0];
    assert.ok(unpricedInput);
    assert.equal(unpricedInput.props.value, "");
    assert.match(textContent(tree), /No Rate \/ Unit assigned in Filter Master/);

    // Discount (%) > 15 shows validation error and blocks submit
    const discountInput = collectNodes(tree, (n) => n.type === "input" && n.props?.type === "number" && Number(n.props?.max) === 15)[0];
    assert.ok(discountInput, "Discount input must have max=15");
    assert.equal(typeof discountInput.props.onWheel, "function");
    discountInput.props.onChange({ target: { value: "20" } });
    tree = renderQuote();
    assert.match(textContent(tree), /Discount cannot exceed\s+15\s*%/);

    // Amendment Modal also enforces max 15% discount
    const amendHooks = createHooks();
    const amendMod = await compileJsxModule("src/pages/quotations/QuotationAmendmentModal.jsx", (id) => {
      if (id === "react") return { ...amendHooks.React, default: amendHooks.React };
      if (id === "lucide-react") return icons;
      if (id.includes("quotationCurrency")) return currencyMod;
      if (id.includes("quotationsApi")) return { useGetQuotationAmendmentsQuery: () => ({ data: { amendments: [] } }), useCreateQuotationAmendmentMutation: () => [async () => ({ unwrap: async () => ({}) }), { isLoading: false }] };
      if (id.includes("masterDataApi")) return { useGetTermsQuery: () => ({ data: { terms: [] } }) };
      if (id.includes("termConstants")) return { groupActiveTermsByType: () => ({ transportModeTermsList: [] }) };
      if (id.includes("FormField")) return { Input: (p) => amendHooks.React.createElement("input", p), Select: (p) => amendHooks.React.createElement("select", p) };
      if (id.includes("Modal")) return ({ children }) => amendHooks.React.createElement("div", {}, children);
      if (id.includes("Button")) return ({ children, ...p }) => amendHooks.React.createElement("button", p, children);
      if (id.includes("Alert")) return ({ message }) => amendHooks.React.createElement("div", {}, message);
      return () => null;
    });
    const renderAmend = () => {
      amendHooks.reset();
      return amendMod.default({ isOpen: true, onClose: () => {}, onSuccess: () => {}, quotation: { _id: "q1", quotationNo: "QT-1", subtotal: 10000, quotationType: "domestic" } });
    };
    let amendTree = renderAmend();
    amendTree = renderAmend();
    const amendDisc = collectNodes(amendTree, (n) => n.type === "input" && Number(n.props?.max) === 15)[0];
    assert.ok(amendDisc);
    amendDisc.props.onChange({ target: { value: "20" } });
    amendTree = renderAmend();
    assert.match(textContent(amendTree), /Discount cannot exceed\s+15\s*%/);
  });

  test("7. Employee Code Standardization: audit metadata displays linked Employee Code (EMP004) instead of username (rohit@123)", async () => {
    const hooks = createHooks();
    const icons = new Proxy({}, { get: (_t, p) => (props) => hooks.React.createElement("svg", { "data-icon": p, ...props }) });
    const reqConstMod = await compileJsxModule("src/pages/requirements/components/requirementFormConstants.js", () => ({}));

    const reqDetailMod = await compileJsxModule("src/pages/requirements/RequirementDetailModal.jsx", (id) => {
      if (id === "react") return { ...hooks.React, default: hooks.React };
      if (id === "lucide-react") return icons;
      if (id.includes("requirementFormConstants")) return reqConstMod;
      if (id.includes("AhuEnquirySection")) return () => null;
      if (id.includes("Modal")) return ({ children, footer }) => hooks.React.createElement("div", { footer }, children, footer);
      if (id.includes("Button")) return ({ children, ...p }) => hooks.React.createElement("button", p, children);
      if (id.includes("StatusBadge")) return ({ status }) => hooks.React.createElement("span", {}, status);
      return () => null;
    });

    hooks.reset();
    const reqTree = reqDetailMod.default({
      isOpen: true,
      onClose: () => {},
      requirement: {
        _id: "req1",
        requirementNo: "REQ-000007",
        salesPerson: { _id: "e4", employeeCode: "EMP004", fullName: "Rohit Sharma" },
        createdBy: { _id: "u4", username: "rohit@123", employee: { _id: "e4", employeeCode: "EMP004", fullName: "Rohit Sharma" } },
        updatedBy: { _id: "u4", username: "rohit@123", employee: { _id: "e4", employeeCode: "EMP004", fullName: "Rohit Sharma" } },
        createdAt: "2026-12-12T07:55:00Z",
        updatedAt: "2026-12-12T08:05:00Z",
        items: [],
      },
    });
    const reqTxt = textContent(reqTree);
    assert.equal(reqTxt.includes("rohit@123"), false, "RequirementDetailModal must display EMP004 instead of rohit@123");
    assert.ok(reqTxt.includes("EMP004"), "RequirementDetailModal must display EMP004");

    // ClientDetailModal audit fields also show EMP004 instead of username
    hooks.reset();
    const clientMod = await compileJsxModule("src/pages/clients/ClientDetailModal.jsx", (id) => {
      if (id === "react") return { ...hooks.React, default: hooks.React };
      if (id === "lucide-react") return icons;
      if (id.includes("masterDataApi") || id.includes("clientsApi")) return { useApproveOrRejectClientMutation: () => [async () => ({})] };
      if (id.includes("AuthContext")) return { useAuth: () => ({ user: { _id: "u1" }, hasPermission: () => false }) };
      if (id.includes("Modal")) return ({ children }) => hooks.React.createElement("div", {}, children);
      if (id.includes("Button")) return ({ children, ...p }) => hooks.React.createElement("button", p, children);
      if (id.includes("StatusBadge")) return ({ status }) => hooks.React.createElement("span", {}, status);
      return () => null;
    });
    const clientTree = clientMod.default({
      isOpen: true,
      onClose: () => {},
      client: {
        _id: "c1",
        clientCode: "CL-001",
        companyName: "Apex",
        approvalStatus: "APPROVED",
        createdBy: { _id: "u4", username: "rohit@123", employee: { employeeCode: "EMP004", fullName: "Rohit Sharma" } },
        approvedBy: { _id: "u1", username: "admin@sys", employee: { employeeCode: "EMP001", fullName: "Admin User" } },
        approvedAt: "2026-12-12T08:05:00Z",
        createdAt: "2026-12-12T07:55:00Z",
      },
    });
    const clientTxt = textContent(clientTree);
    assert.equal(clientTxt.includes("rohit@123"), false);
    assert.equal(clientTxt.includes("admin@sys"), false);
    assert.ok(clientTxt.includes("EMP004"));
    assert.ok(clientTxt.includes("EMP001"));
  });
});
