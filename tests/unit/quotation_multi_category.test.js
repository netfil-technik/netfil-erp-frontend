import test, { describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";
import * as quotationCurrency from "../../src/utils/quotationCurrency.js";
import * as termConstants from "../../src/pages/terms/termConstants.js";
import * as filterCfmHelper from "../../src/utils/filterCfmHelper.js";
import * as ahuConstants from "../../src/pages/ahu/ahuConstants.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_ROOT = path.resolve(__dirname, "../..");

function createHooks() {
  const states = [];
  const effectDeps = [];
  const memoDeps = [];
  const memoVals = [];
  const refs = [];
  let idx = 0;

  const React = {
    Fragment: Symbol.for("react.fragment"),
    createElement(type, props, ...children) {
      const flat = children.flat(Infinity).filter((c) => c !== undefined && c !== null && c !== false);
      const normalizedChildren = flat.length === 0 ? undefined : flat.length === 1 ? flat[0] : flat;
      if (typeof type === "function") {
        return type({ ...(props || {}), children: normalizedChildren });
      }
      return {
        type,
        props: {
          ...(props || {}),
          children: normalizedChildren,
        },
      };
    },
    useState(init) {
      const i = idx++;
      if (!(i in states)) {
        states[i] = typeof init === "function" ? init() : init;
      }
      const setState = (val) => {
        states[i] = typeof val === "function" ? val(states[i]) : val;
      };
      return [states[i], setState];
    },
    useEffect(fn, deps) {
      const i = idx++;
      const prev = effectDeps[i];
      const changed = !prev || !deps || deps.length !== prev.length || deps.some((d, k) => !Object.is(d, prev[k]));
      if (changed) {
        effectDeps[i] = deps;
        fn();
      }
    },
    useMemo(fn, deps) {
      const i = idx++;
      const prev = memoDeps[i];
      const changed = !prev || !deps || deps.length !== prev.length || deps.some((d, k) => !Object.is(d, prev[k]));
      if (changed) {
        memoDeps[i] = deps;
        memoVals[i] = fn();
      }
      return memoVals[i];
    },
    useCallback(fn) {
      return fn;
    },
    useRef(init) {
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
      node.props.message || "",
      node.props.title || "",
    ]
      .filter(Boolean)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
  }
  return "";
}

const iconStub = new Proxy({}, {
  get: (_t, prop) => (props) => ({ type: "svg", props: { "data-icon": String(prop), ...(props || {}) } }),
});

async function compileJsxModule(relPath, customRequire) {
  const src = fs.readFileSync(path.join(FRONTEND_ROOT, relPath), "utf8");
  const { code } = await transform(src, {
    loader: "jsx",
    format: "cjs",
    jsx: "transform",
    jsxFactory: "React.createElement",
    jsxFragment: "React.Fragment",
  });
  const mod = { exports: {} };
  vm.runInNewContext(code, {
    module: mod,
    exports: mod.exports,
    require: customRequire,
    setTimeout,
    clearTimeout,
    console,
  });
  return mod.exports;
}

const SAMPLE_ITEMS = [
  {
    _id: "raw-1",
    productType: "RAW_ITEM",
    itemCode: "RAW-SP-01",
    itemName: "EPDM Gasket Roll",
    description: "25mm EPDM Gasket Roll",
    hsnCode: "4016",
    moc: "EPDM",
    status: "active",
    approvedPurchasePrice: 500,
    inventoryUom: { _id: "uom-mtr", uomCode: "MTR", uomName: "Meter" },
  },
  {
    _id: "raw-2",
    productType: "RAW_ITEM",
    itemCode: "RAW-SP-02",
    itemName: "SS304 Handle Latch",
    description: "Heavy Duty Door Handle",
    hsnCode: "8302",
    moc: "SS304",
    status: "active",
    approvedPurchasePrice: 750,
    inventoryUom: { _id: "uom-nos", uomCode: "NOS", uomName: "Numbers" },
  },
];

const PARENT_PRODUCT_QUOTATIONS = [
  {
    _id: "pq-1",
    quotationNo: "QT-2026-001",
    quotationCategory: "product",
    quotationType: "domestic",
    client: { _id: "c1", companyName: "Apex Pharma", clientCode: "APX", contactPerson: "Raj Sharma" },
    requirement: { _id: "req-1", requirementNo: "REQ-001" },
    salesPerson: { _id: "emp-1", fullName: "Amit Kumar", employeeCode: "EMP001" },
    productSummary: "Cleanroom AHU 5000 CFM",
    attentionPerson: "Raj Sharma",
  },
];

describe("Parent-Child & Standalone Quotation Management - Frontend", () => {
  test("1. Creating Spare Part Quotation with optional Parent Product Quotation auto-fills customer & submits linked child payload", async () => {
    const hooks = createHooks();
    const { React } = hooks;
    let submittedPayload = null;

    const uiRequire = (id) => {
      if (id === "react") return { ...React, default: React };
      if (id === "lucide-react") return iconStub;
      if (id.includes("FormField") || id.endsWith("/FormField")) {
        return {
          Input: (p) => React.createElement("input", p),
          Select: ({ children, ...p }) => React.createElement("select", p, children),
          AsyncSelect: (p) => React.createElement("input", p),
        };
      }
      if (id.includes("Button") || id.endsWith("/Button")) {
        return ({ children, ...p }) => React.createElement("button", p, children);
      }
      return null;
    };

    const spareMod = await compileJsxModule("src/pages/quotations/components/SparePartQuotationSection.jsx", uiRequire);
    const serviceMod = await compileJsxModule("src/pages/quotations/components/ServiceQuotationSection.jsx", uiRequire);

    const EMPTY_REQS_RES = { data: { requirements: [] }, isLoading: false };
    const ITEMS_RES = { data: { items: SAMPLE_ITEMS }, isLoading: false };
    const UOMS_RES = {
      data: { uoms: [{ _id: "uom-nos", uomCode: "NOS", uomName: "Numbers" }, { _id: "uom-mtr", uomCode: "MTR", uomName: "Meter" }] },
      isLoading: false,
    };
    const TERMS_RES = { data: { terms: [] }, isLoading: false };
    const FILTER_OPTS_RES = { data: { filterOptions: {} } };
    const COIL_TYPES_RES = { data: { coilTypes: [] } };
    const AHU_META_RES = { data: {} };
    const AHUS_RES = { data: { ahus: [] }, isLoading: false };
    const EMPS_RES = { data: { employees: [{ _id: "emp-1", fullName: "Amit Kumar", employeeCode: "EMP001" }] }, isLoading: false };
    const EMPTY_DETAIL_RES = { data: null, isLoading: false };
    const PARENT_QUOTES_RES = { data: { quotations: PARENT_PRODUCT_QUOTATIONS }, isLoading: false };

    const formMod = await compileJsxModule("src/pages/quotations/QuotationFormModal.jsx", (id) => {
      const ui = uiRequire(id);
      if (ui) return ui;
      if (id === "./components/SparePartQuotationSection") return { __esModule: true, ...spareMod };
      if (id === "./components/ServiceQuotationSection") return { __esModule: true, ...serviceMod };
      if (id.endsWith("quotationsApi")) {
        return {
          useCreateQuotationMutation: () => [
            (payload) => {
              submittedPayload = payload;
              return { unwrap: async () => ({ success: true, quotation: { _id: "q-spare-1" } }) };
            },
            { isLoading: false },
          ],
          useUpdateQuotationMutation: () => [() => ({ unwrap: async () => ({ success: true }) }), { isLoading: false }],
          useGetQuotationByIdQuery: () => EMPTY_DETAIL_RES,
          useGetQuotationsQuery: () => PARENT_QUOTES_RES,
        };
      }
      if (id.endsWith("masterDataApi")) {
        return {
          useLazyGetClientsQuery: () => [() => ({ unwrap: async () => ({ clients: [] }) })],
          useGetUOMsQuery: () => UOMS_RES,
          useGetTermsQuery: () => TERMS_RES,
        };
      }
      if (id.endsWith("requirementsApi")) return { useGetRequirementsQuery: () => EMPTY_REQS_RES };
      if (id.endsWith("productsApi")) {
        return {
          useGetProductsQuery: () => ITEMS_RES,
          useGetItemFilterOptionsQuery: () => FILTER_OPTS_RES,
          useGetCoilTypesQuery: () => COIL_TYPES_RES,
          useLazyGetCoilsByParentQuery: () => [() => ({ unwrap: async () => ({ coils: [] }) })],
        };
      }
      if (id.endsWith("ahuApi")) {
        return {
          useGetAhuMetaQuery: () => AHU_META_RES,
          useGetAhusQuery: () => AHUS_RES,
          useLazyGetAhuByIdQuery: () => [() => ({ unwrap: async () => ({}) })],
        };
      }
      if (id.endsWith("employeesApi")) return { useGetEmployeesQuery: () => EMPS_RES };
      if (id.endsWith("termConstants")) return termConstants;
      if (id.endsWith("filterCfmHelper")) return filterCfmHelper;
      if (id.endsWith("quotationCurrency")) return quotationCurrency;
      if (id.endsWith("ahuConstants")) return ahuConstants;
      return ({ children, ...p }) => React.createElement("div", p, children);
    });

    const QuotationFormModal = formMod.default;
    const renderForm = () => {
      hooks.reset();
      return QuotationFormModal({
        isOpen: true,
        onClose: () => {},
        onSuccess: () => {},
      });
    };

    let tree = renderForm();
    // Switch to Spare Part
    const radioGrp = collectNodes(tree, (n) => n.type === "div" && n.props?.role === "radiogroup" && /Quotation Category/i.test(n.props["aria-label"] || ""))[0];
    const spareRadio = collectNodes(radioGrp, (n) => n.type === "button" && /Spare Part/i.test(textContent(n)))[0];
    spareRadio.props.onClick();
    tree = renderForm();

    assert.match(textContent(tree), /Standalone Spare Part Quotation/);
    assert.match(textContent(tree), /Parent Product Quotation \(Optional\)/);

    // Select Parent Product Quotation QT-2026-001 -> auto-fills customer without copying parent items
    const parentSel = collectNodes(tree, (n) => n.type === "select" && n.props?.["aria-label"] === "Parent Product Quotation")[0];
    parentSel.props.onChange({ target: { value: "pq-1" } });
    tree = renderForm();

    assert.match(textContent(tree), /Child Spare Part Quotation/);
    assert.match(textContent(tree), /Parent Quotation:\s*QT-2026-001/);
    assert.doesNotMatch(textContent(tree), /Product Reference:/);
    assert.doesNotMatch(textContent(tree), /Enquiry:/);
    assert.match(textContent(tree), /Apex Pharma/);

    // Quick add Raw Material EPDM Gasket Roll & set qty = 10 (10 * 500 = 5,000 + 18% GST = 5,900)
    const quickAdd = collectNodes(tree, (n) => n.type === "select" && n.props?.["aria-label"] === "Quick Add Raw Material Spare Part")[0];
    quickAdd.props.onChange({ target: { value: "raw-1" } });
    tree = renderForm();

    const spareQty = collectNodes(tree, (n) => n.type === "input" && n.props?.["aria-label"] === "Spare Part 1 Quantity")[0];
    spareQty.props.onChange({ target: { value: "10" } });
    tree = renderForm();

    assert.match(textContent(tree), /Spare Subtotal:\s*₹\s*5,000\.00/);
    assert.match(textContent(tree), /Grand Total:\s*₹\s*5,900\.00/);

    const formEl = collectNodes(tree, (n) => n.type === "form")[0];
    await formEl.props.onSubmit({ preventDefault: () => {} });

    assert.ok(submittedPayload);
    assert.equal(submittedPayload.quotationCategory, "spare");
    assert.equal(submittedPayload.parentQuotation, "pq-1");
    assert.equal(submittedPayload.client, "c1");
    assert.equal(submittedPayload.requirement, null);
    assert.equal(submittedPayload.items.length, 1);
    assert.equal(submittedPayload.items[0].itemType, "SPARE_PART");
    assert.equal(submittedPayload.items[0].rawMaterial, "raw-1");
  });

  test("2. Creating Standalone Service Quotation without Parent Quotation submits parentQuotation: null & supports Export GST hiding", async () => {
    const hooks = createHooks();
    const { React } = hooks;
    let submittedPayload = null;

    const uiRequire = (id) => {
      if (id === "react") return { ...React, default: React };
      if (id === "lucide-react") return iconStub;
      if (id.includes("FormField") || id.endsWith("/FormField")) {
        return {
          Input: (p) => React.createElement("input", p),
          Select: ({ children, ...p }) => React.createElement("select", p, children),
          AsyncSelect: (p) => React.createElement("input", p),
        };
      }
      if (id.includes("Button") || id.endsWith("/Button")) {
        return ({ children, ...p }) => React.createElement("button", p, children);
      }
      return null;
    };

    const spareMod = await compileJsxModule("src/pages/quotations/components/SparePartQuotationSection.jsx", uiRequire);
    const serviceMod = await compileJsxModule("src/pages/quotations/components/ServiceQuotationSection.jsx", uiRequire);

    const EMPTY_REQS_RES = { data: { requirements: [] }, isLoading: false };
    const ITEMS_RES = { data: { items: SAMPLE_ITEMS }, isLoading: false };
    const UOMS_RES = { data: { uoms: [{ _id: "uom-nos", uomCode: "NOS" }] }, isLoading: false };
    const TERMS_RES = { data: { terms: [] }, isLoading: false };
    const EMPTY_OBJ = { data: {}, isLoading: false };
    const PARENT_QUOTES_RES = { data: { quotations: PARENT_PRODUCT_QUOTATIONS }, isLoading: false };

    const formMod = await compileJsxModule("src/pages/quotations/QuotationFormModal.jsx", (id) => {
      const ui = uiRequire(id);
      if (ui) return ui;
      if (id === "./components/SparePartQuotationSection") return { __esModule: true, ...spareMod };
      if (id === "./components/ServiceQuotationSection") return { __esModule: true, ...serviceMod };
      if (id.endsWith("quotationsApi")) {
        return {
          useCreateQuotationMutation: () => [
            (payload) => {
              submittedPayload = payload;
              return { unwrap: async () => ({ success: true, quotation: { _id: "q-srv-1" } }) };
            },
            { isLoading: false },
          ],
          useUpdateQuotationMutation: () => [() => ({ unwrap: async () => ({}) }), { isLoading: false }],
          useGetQuotationByIdQuery: () => ({ data: null, isLoading: false }),
          useGetQuotationsQuery: () => PARENT_QUOTES_RES,
        };
      }
      if (id.endsWith("masterDataApi")) {
        return {
          useLazyGetClientsQuery: () => [() => ({ unwrap: async () => ({ clients: [] }) })],
          useGetUOMsQuery: () => UOMS_RES,
          useGetTermsQuery: () => TERMS_RES,
        };
      }
      if (id.endsWith("requirementsApi")) return { useGetRequirementsQuery: () => EMPTY_REQS_RES };
      if (id.endsWith("productsApi")) {
        return {
          useGetProductsQuery: () => ITEMS_RES,
          useGetItemFilterOptionsQuery: () => ({ data: { filterOptions: {} } }),
          useGetCoilTypesQuery: () => ({ data: { coilTypes: [] } }),
          useLazyGetCoilsByParentQuery: () => [() => ({ unwrap: async () => ({ coils: [] }) })],
        };
      }
      if (id.endsWith("ahuApi")) return { useGetAhuMetaQuery: () => EMPTY_OBJ, useGetAhusQuery: () => ({ data: { ahus: [] }, isLoading: false }), useLazyGetAhuByIdQuery: () => [() => ({ unwrap: async () => ({}) })] };
      if (id.endsWith("employeesApi")) return { useGetEmployeesQuery: () => ({ data: { employees: [] }, isLoading: false }) };
      if (id.endsWith("termConstants")) return termConstants;
      if (id.endsWith("filterCfmHelper")) return filterCfmHelper;
      if (id.endsWith("quotationCurrency")) return quotationCurrency;
      if (id.endsWith("ahuConstants")) return ahuConstants;
      return ({ children, ...p }) => React.createElement("div", p, children);
    });

    const QuotationFormModal = formMod.default;
    const renderStandalone = () => {
      hooks.reset();
      return QuotationFormModal({
        isOpen: true,
        onClose: () => {},
        onSuccess: () => {},
        initialCategory: "service",
        initialRequirement: { _id: "", client: { _id: "c2", companyName: "Standalone Client" } },
      });
    };

    let tree = renderStandalone();
    assert.match(textContent(tree), /Standalone Service Quotation/);

    const svcDesc = collectNodes(tree, (n) => n.type === "input" && n.props?.["aria-label"] === "Service 1 Description")[0];
    svcDesc.props.onChange({ target: { value: "Annual HVAC Balancing" } });
    const svcAmt = collectNodes(tree, (n) => n.type === "input" && n.props?.["aria-label"] === "Service 1 Amount")[0];
    svcAmt.props.onChange({ target: { value: "12000" } });

    // Switch Quotation Type to export -> hides GST and uses USD ($)
    const typeSel = collectNodes(tree, (n) => n.type === "select" && collectNodes(n, (o) => o.type === "option" && o.props?.value === "export").length > 0)[0];
    typeSel.props.onChange({ target: { value: "export" } });
    tree = renderStandalone();

    assert.equal(textContent(tree).includes("Tax Rate (%)"), false);
    assert.match(textContent(tree), /Grand Total:\s*\$\s*12,000\.00/);

    const formEl = collectNodes(tree, (n) => n.type === "form")[0];
    await formEl.props.onSubmit({ preventDefault: () => {} });

    assert.ok(submittedPayload);
    assert.equal(submittedPayload.quotationCategory, "service");
    assert.equal(submittedPayload.parentQuotation, null);
    assert.equal(submittedPayload.taxRate, 0);
    assert.equal(submittedPayload.items[0].itemType, "SERVICE");
    assert.equal(submittedPayload.items[0].unitPrice, 12000);
  });

  test("3. QuotationDetailModal renders Related Quotations + creation actions on Product Quotation and clickable Parent link on Child Quotation", async () => {
    const hooks = createHooks();
    const { React } = hooks;
    let createdChildArgs = null;
    let navigatedTarget = null;

    const productDetailPayload = {
      quotation: {
        _id: "pq-1",
        quotationNo: "QT-2026-001",
        quotationType: "domestic",
        quotationCategory: "product",
        parentQuotation: null,
        status: "sent",
        currency: "INR",
        client: { _id: "c1", companyName: "Apex Pharma", clientCode: "APX" },
        subtotal: 100000,
        taxName: "GST",
        taxRate: 18,
        taxAmount: 18000,
        grandTotal: 118000,
      },
      items: [
        { _id: "p1", itemType: "PRODUCT", description: "Cleanroom AHU 5000", quantity: 1, unitPrice: 100000, lineTotal: 100000, uom: { uomCode: "NOS" } },
      ],
      relatedQuotations: [
        { _id: "sq-1", quotationNo: "QT-2026-002", quotationCategory: "spare", status: "draft", grandTotal: 5900, currency: "INR", client: { companyName: "Apex Pharma" }, quotationDate: "2026-12-20" },
        { _id: "sv-1", quotationNo: "QT-2026-003", quotationCategory: "service", status: "released", grandTotal: 17700, currency: "INR", client: { companyName: "Apex Pharma" }, quotationDate: "2026-12-20" },
      ],
    };

    const childDetailPayload = {
      quotation: {
        _id: "sq-1",
        quotationNo: "QT-2026-002",
        quotationType: "domestic",
        quotationCategory: "spare",
        parentQuotation: { _id: "pq-1", quotationNo: "QT-2026-001", quotationCategory: "product", status: "sent" },
        status: "draft",
        currency: "INR",
        client: { _id: "c1", companyName: "Apex Pharma", clientCode: "APX" },
        subtotal: 5000,
        taxName: "GST",
        taxRate: 18,
        taxAmount: 900,
        grandTotal: 5900,
      },
      items: [
        { _id: "sp1", itemType: "SPARE_PART", partCode: "RAW-SP-01", itemName: "EPDM Gasket Roll", description: "25mm EPDM Gasket Roll", quantity: 10, uomCode: "MTR", unitPrice: 500, lineTotal: 5000 },
      ],
      parentProductSummary: [{ name: "Cleanroom AHU 5000" }],
      relatedQuotations: [],
    };

    let activePayload = productDetailPayload;
    const mod = await compileJsxModule("src/pages/quotations/QuotationDetailModal.jsx", (id) => {
      if (id === "react") return { ...React, default: React };
      if (id === "lucide-react") return iconStub;
      if (id.endsWith("quotationsApi")) {
        return {
          useGetQuotationByIdQuery: () => ({ data: activePayload, isLoading: false, refetch: () => {} }),
          useGetQuotationReferencesQuery: () => ({ data: null }),
          useReleaseQuotationMutation: () => [() => ({ unwrap: async () => ({}) }), { isLoading: false }],
        };
      }
      if (id.endsWith("quotationService")) return { printQuotationPdf: async () => {} };
      if (id.endsWith("filterCfmHelper")) return filterCfmHelper;
      if (id.endsWith("quotationCurrency")) return quotationCurrency;
      if (id.includes("StatusBadge")) return () => React.createElement("span", {}, "STATUS");
      if (id.includes("Button")) return ({ children, ...p }) => React.createElement("button", p, children);
      if (id.includes("QuotationAmendmentModal")) return () => null;
      if (id.includes("Modal")) {
        return ({ children, footer, ...p }) => React.createElement("div", p, children, footer);
      }
      return ({ children, ...p }) => React.createElement("div", p, children);
    });

    const QuotationDetailModal = mod.default;
    hooks.reset();
    const productTree = QuotationDetailModal({
      isOpen: true,
      onClose: () => {},
      quotationId: "pq-1",
      canCreate: true,
      canEdit: true,
      onCreateChildQuotation: (parentQ, cat) => { createdChildArgs = { parentQ, cat }; },
      onSelectQuotation: (id) => { navigatedTarget = id; },
    });
    const prodTxt = textContent(productTree);

    assert.match(prodTxt, /Related Quotations\s*2/);
    assert.match(prodTxt, /QT-2026-002/);
    assert.match(prodTxt, /Spare Part/);
    assert.match(prodTxt, /QT-2026-003/);
    assert.match(prodTxt, /Service/);

    // Trigger Add Spare Part Quotation button
    const addSpareBtn = collectNodes(productTree, (n) => n.type === "button" && /Create Spare Part Quotation/i.test(textContent(n)))[0];
    assert.ok(addSpareBtn);
    addSpareBtn.props.onClick();
    assert.equal(createdChildArgs.cat, "spare");
    assert.equal(createdChildArgs.parentQ._id, "pq-1");

    // Child Detail view displays clickable Parent link and independent totals
    activePayload = childDetailPayload;
    hooks.reset();
    const childTree = QuotationDetailModal({
      isOpen: true,
      onClose: () => {},
      quotationId: "sq-1",
      onSelectQuotation: (id) => { navigatedTarget = id; },
    });
    const childTxt = textContent(childTree);
    assert.match(childTxt, /Parent Product Quotation:\s*QT-2026-001/);
    assert.match(childTxt, /Cleanroom AHU 5000/);
    assert.match(childTxt, /Spare Part Details/);
    assert.doesNotMatch(childTxt, /Related Quotations/);

    const parentBtn = collectNodes(childTree, (n) => n.type === "button" && textContent(n).includes("QT-2026-001"))[0];
    parentBtn.props.onClick();
    assert.equal(navigatedTarget, "pq-1");
  });

  test("4. QuotationList category & relationship filters work cleanly and display Parent / Child / Standalone indicators", async () => {
    const hooks = createHooks();
    const { React } = hooks;
    let lastQueryParams = null;

    const listRows = [
      { _id: "pq-1", quotationNo: "QT-01", quotationType: "domestic", quotationCategory: "product", quotationRelationship: "PARENT", childCount: 2, grandTotal: 118000, status: "sent", client: { companyName: "Apex" }, quotationDate: "2026-12-20" },
      { _id: "sq-1", quotationNo: "QT-02", quotationType: "domestic", quotationCategory: "spare", parentQuotation: { _id: "pq-1", quotationNo: "QT-01" }, quotationRelationship: "CHILD", grandTotal: 5900, status: "draft", client: { companyName: "Apex" }, quotationDate: "2026-12-20" },
      { _id: "sv-1", quotationNo: "QT-03", quotationType: "domestic", quotationCategory: "service", parentQuotation: null, quotationRelationship: "STANDALONE", childCount: 0, grandTotal: 12000, status: "draft", client: { companyName: "Beta" }, quotationDate: "2026-12-20" },
    ];

    const mod = await compileJsxModule("src/pages/quotations/QuotationList.jsx", (id) => {
      if (id === "react") return { ...React, default: React };
      if (id === "lucide-react") return iconStub;
      if (id === "react-router-dom") return { useSearchParams: () => [new URLSearchParams()] };
      if (id.endsWith("quotationsApi")) {
        return {
          useGetQuotationsQuery: (params) => {
            lastQueryParams = params;
            return { data: { quotations: listRows, pagination: { total: 3, page: 1, limit: 25, totalPages: 1 } }, isLoading: false, refetch: () => {} };
          },
          useGetQuotationRemindersSummaryQuery: () => ({ data: { summary: {} }, refetch: () => {} }),
          useUpdateQuotationStatusMutation: () => [() => ({ unwrap: async () => ({}) })],
          useReleaseQuotationMutation: () => [() => ({ unwrap: async () => ({}) })],
          useDismissQuotationReminderMutation: () => [() => ({ unwrap: async () => ({}) })],
          useSyncQuotationRemindersMutation: () => [() => ({ unwrap: async () => ({}) })],
        };
      }
      if (id.endsWith("masterDataApi")) return { useLazyGetClientsQuery: () => [() => ({ unwrap: async () => ({}) })] };
      if (id.endsWith("quotationService")) return { printQuotationPdf: async () => {} };
      if (id.includes("AuthContext")) return { useAuth: () => ({ hasPermission: () => true }) };
      if (id.endsWith("quotationCurrency")) return quotationCurrency;
      if (id.includes("FormField")) {
        return {
          Input: (p) => React.createElement("input", p),
          Select: ({ children, ...p }) => React.createElement("select", p, children),
          AsyncSelect: (p) => React.createElement("input", p),
        };
      }
      if (id.includes("DataTable")) {
        return ({ columns = [], data = [] }) => React.createElement(
          "div",
          {},
          data.map((r) => columns.map((c, ci) => React.createElement("span", { key: `${r._id}-${ci}` }, c.render ? c.render(r[c.key], r) : r[c.key])))
        );
      }
      if (id.includes("Modal") || id.includes("QuotationFormModal") || id.includes("QuotationDetailModal") || id.includes("QuotationAmendmentModal") || id.includes("QuotationLostModal") || id.includes("QuotationFollowUpModal")) {
        return () => null;
      }
      return ({ children, ...p }) => React.createElement("div", p, children);
    });

    const QuotationList = mod.default;
    const renderList = () => {
      hooks.reset();
      return QuotationList({});
    };

    let tree = renderList();
    const listText = textContent(tree);
    assert.match(listText, /Parent \(2\)/);
    assert.match(listText, /Child • QT-01/);
    assert.match(listText, /Standalone/);

    const catSel = collectNodes(tree, (n) => n.type === "select" && n.props?.["aria-label"] === "Filter by Quotation Category")[0];
    assert.deepEqual(collectNodes(catSel, (o) => o.type === "option").map((o) => o.props.value), ["all", "product", "spare_part", "service"]);

    const relSel = collectNodes(tree, (n) => n.type === "select" && n.props?.["aria-label"] === "Filter by Quotation Relationship")[0];
    assert.deepEqual(collectNodes(relSel, (o) => o.type === "option").map((o) => o.props.value), ["all", "PARENT", "CHILD", "STANDALONE"]);

    catSel.props.onChange({ target: { value: "spare_part" } });
    relSel.props.onChange({ target: { value: "CHILD" } });
    tree = renderList();
    assert.equal(lastQueryParams.quotationCategory, "spare_part");
    assert.equal(lastQueryParams.quotationRelationship, "CHILD");
  });
});
