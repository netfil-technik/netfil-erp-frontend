import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";

import {
  TAB_DELIVERY,
  TAB_PAYMENT,
  TAB_DELIVERY_REQUIREMENT,
  TERM_TYPE_LIST,
  normalizeTermType,
  groupActiveTermsByType,
  buildMasterTermSelectOptions,
} from "../../src/pages/terms/termConstants.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_ROOT = path.resolve(__dirname, "../..");

function createHooks() {
  const states = [];
  const effects = [];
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
      if (effects[i] !== key) {
        effects[i] = key;
        const cleanup = fn();
        if (typeof cleanup === "function") cleanup();
      }
    },
    useMemo: (fn) => fn(),
    useCallback: (fn) => fn,
  };
  return { React, reset: () => { idx = 0; } };
}

function collectNodes(node, pred, out = []) {
  if (!node) return out;
  if (Array.isArray(node)) { node.forEach((c) => collectNodes(c, pred, out)); return out; }
  if (typeof node === "object") {
    if (pred(node)) out.push(node);
    if (node.props?.children !== undefined) collectNodes(node.props.children, pred, out);
  }
  return out;
}

function textContent(node) {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textContent).join(" ");
  if (typeof node === "object" && node.props) return textContent(node.props.children);
  return "";
}

describe("Purchase Enquiry Terms & PO Automatic Data Transfer - Frontend", () => {
  test("Term Master exposes Delivery Requirement and excludes inactive terms from active Purchase Enquiry selections", () => {
    assert.ok(TERM_TYPE_LIST.some((t) => t.value === TAB_DELIVERY_REQUIREMENT && t.label === "Delivery Requirement"));
    assert.equal(normalizeTermType("Delivery Requirement"), TAB_DELIVERY_REQUIREMENT);

    const grouped = groupActiveTermsByType({
      terms: [
        { _id: "d1", termType: "DELIVERY", termName: "Ex-Works", isActive: true },
        { _id: "d2", termType: "DELIVERY", termName: "Inactive Delivery", isActive: false },
        { _id: "p1", termType: "PAYMENT", termName: "30 Days Net", isActive: true },
        { _id: "r1", termType: "DELIVERY_REQUIREMENT", termName: "Door Delivery + MTC", isActive: true },
        { _id: "r2", termType: "DELIVERY_REQUIREMENT", termName: "Inactive Req", status: "inactive", isActive: false },
      ],
    });

    assert.deepEqual(grouped.deliveryTermsList.map((t) => t._id), ["d1"]);
    assert.deepEqual(grouped.paymentTermsList.map((t) => t._id), ["p1"]);
    assert.deepEqual(grouped.deliveryRequirementTermsList.map((t) => t._id), ["r1"]);

    // Preserves historical inactive term when editing old Purchase Enquiry / Purchase Order
    const editOpts = buildMasterTermSelectOptions(
      grouped.deliveryRequirementTermsList,
      "r2",
      { termId: "r2", termName: "Inactive Req", description: "Legacy Packing" }
    );
    assert.equal(editOpts.length, 2);
    assert.ok(editOpts[0].label.includes("Inactive / Historical"));
  });

  test("PurchaseEnquiryForm renders Delivery Term, Payment Term & Delivery Requirement Term Master dropdowns and submits refs + snapshots", async () => {
    const formSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/purchaseEnquiries/PurchaseEnquiryForm.jsx"), "utf8");
    const supplierHelperSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/utils/purchaseEnquirySupplierFilter.js"), "utf8");
    const termConstSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/terms/termConstants.js"), "utf8");
    const poPricingSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/utils/purchaseOrderPricing.js"), "utf8");

    const [{ code: formCode }, { code: supCode }, { code: termCode }, { code: pricingCode }] = await Promise.all([
      transform(formSrc, { loader: "jsx", format: "cjs" }),
      transform(supplierHelperSrc, { loader: "js", format: "cjs" }),
      transform(termConstSrc, { loader: "js", format: "cjs" }),
      transform(poPricingSrc, { loader: "js", format: "cjs" }),
    ]);

    const icons = new Proxy({}, { get: (_, p) => (props) => ({ type: "icon", props: { name: p, ...props } }) });
    const hooks = createHooks();
    const supMod = { exports: {} };
    vm.runInNewContext(supCode, { module: supMod, exports: supMod.exports });
    const pricingMod = { exports: {} };
    vm.runInNewContext(pricingCode, { module: pricingMod, exports: pricingMod.exports });
    const termMod = { exports: {} };
    vm.runInNewContext(termCode, {
      module: termMod,
      exports: termMod.exports,
      require: (id) => (id === "lucide-react" ? icons : {}),
    });

    let createdPayload = null;
    const customRequire = (id) => {
      if (id === "react") return { ...hooks.React, default: hooks.React };
      if (id === "react-router-dom") return { useNavigate: () => () => {}, useParams: () => ({}) };
      if (id === "lucide-react") return icons;
      if (id === "../../utils/purchaseEnquirySupplierFilter") return supMod.exports;
      if (id === "../terms/termConstants") return termMod.exports;
      if (id === "../../utils/purchaseOrderPricing") return pricingMod.exports;
      if (id === "../../context/AuthContext") return { useAuth: () => ({ user: { _id: "u1" } }) };
      if (id === "../../components/ui/PageHeader") return { __esModule: true, default: (p) => ({ type: "PageHeader", props: p }) };
      if (id === "../../components/ui/Button") return { __esModule: true, default: (p) => ({ type: "button", props: p }) };
      if (id === "../../components/ui/Alert") return { __esModule: true, default: (p) => ({ type: "Alert", props: { ...p, children: p.message || p.children } }) };
      if (id === "../../components/ui/FormField") {
        return {
          FormField: (p) => hooks.React.createElement("div", null, p.children),
          Input: (p) => hooks.React.createElement("input", p),
          Select: (p) => hooks.React.createElement("select", p, p.children),
          Textarea: (p) => hooks.React.createElement("textarea", p),
        };
      }
      if (id === "../../features/purchase/purchaseApi") {
        return {
          useGetPurchaseEnquiryByIdQuery: () => ({ data: null, isLoading: false }),
          useCreatePurchaseEnquiryMutation: () => [
            (payload) => {
              createdPayload = payload;
              return { unwrap: async () => ({ purchaseEnquiry: { _id: "pe-new" } }) };
            },
            { isLoading: false },
          ],
          useUpdatePurchaseEnquiryMutation: () => [async () => ({}), { isLoading: false }],
          useGetPurchaseRequisitionsQuery: () => ({ data: { purchaseRequisitions: [] } }),
          useLazyGetPurchaseRequisitionByIdQuery: () => [async () => ({})],
          useGetEligibleSuppliersForEnquiryQuery: () => ({
            data: { filteredByRawMaterials: true, suppliers: [{ _id: "sup1", supplierName: "Apex Sup", supplierCode: "SUP-1" }] },
            isFetching: false,
            isLoading: false,
          }),
        };
      }
      if (id === "../../features/masterData/masterDataApi") {
        return {
          useGetClientsQuery: () => ({ data: { parties: [] } }),
          useGetUOMsQuery: () => ({ data: { uoms: [{ _id: "uom1", uomCode: "KG", uomName: "Kilogram", status: "active" }] } }),
          useGetTermsQuery: () => ({
            data: {
              terms: [
                { _id: "del-active", termType: "DELIVERY", termName: "FOR Plant 1", isActive: true },
                { _id: "del-inactive", termType: "DELIVERY", termName: "Hidden Inactive Delivery", isActive: false },
                { _id: "pay-active", termType: "PAYMENT", termName: "30 Days Net", isActive: true },
                { _id: "req-active", termType: "DELIVERY_REQUIREMENT", termName: "Palletized MTC", isActive: true },
              ],
            },
          }),
        };
      }
      if (id === "../../features/suppliers/suppliersApi") {
        return { useGetSuppliersQuery: () => ({ data: { suppliers: [{ _id: "sup1", supplierName: "Apex Sup", supplierCode: "SUP-1", status: "active" }] } }) };
      }
      if (id === "../../features/departments/departmentsApi") {
        return { useGetDepartmentsQuery: () => ({ data: { departments: [{ _id: "dept1", departmentName: "Purchase", departmentCode: "PUR", status: "active" }] } }) };
      }
      if (id === "../../features/products/productsApi") {
        return {
          useGetItemsQuery: () => ({
            data: {
              items: [{ _id: "rm1", itemCode: "RAW-1", itemName: "SS Sheet", hsnCode: "7219", purchaseUom: "uom1", productType: "RAW_ITEM", status: "active", purchasePrice: 1000 }],
            },
          }),
        };
      }
      throw new Error(`Unexpected require: ${id}`);
    };

    const formMod = { exports: {} };
    vm.runInNewContext(formCode, { module: formMod, exports: formMod.exports, require: customRequire, console, setTimeout: () => 0 });
    const PurchaseEnquiryForm = formMod.exports.default;

    const render = () => {
      hooks.reset();
      return PurchaseEnquiryForm({});
    };

    let tree = render();
    const pageStr = textContent(tree);
    assert.ok(pageStr.includes("FOR Plant 1"));
    assert.ok(!pageStr.includes("Hidden Inactive Delivery"), "Inactive terms must be excluded from Purchase Enquiry options");
    assert.ok(pageStr.includes("30 Days Net"));
    assert.ok(pageStr.includes("Palletized MTC"));

    const delSelect = collectNodes(tree, (n) => n.type === "select" && n.props["aria-label"] === "Delivery Term")[0];
    const paySelect = collectNodes(tree, (n) => n.type === "select" && n.props["aria-label"] === "Payment Term")[0];
    const reqSelect = collectNodes(tree, (n) => n.type === "select" && n.props["aria-label"] === "Delivery Requirement")[0];
    const itemSelect = collectNodes(tree, (n) => n.type === "select" && String(textContent(n)).includes("-- Select Item --"))[0];
    const supSelect = collectNodes(tree, (n) => n.type === "select" && String(textContent(n)).includes("Apex Sup"))[0];
    const deptSelect = collectNodes(tree, (n) => n.type === "select" && String(textContent(n)).includes("-- Select Department --"))[0];

    delSelect.props.onChange({ target: { value: "del-active" } });
    paySelect.props.onChange({ target: { value: "pay-active" } });
    reqSelect.props.onChange({ target: { value: "req-active" } });
    itemSelect.props.onChange({ target: { value: "rm1" } });
    supSelect.props.onChange({ target: { value: "sup1" } });
    deptSelect.props.onChange({ target: { value: "dept1" } });

    tree = render();
    const formEl = collectNodes(tree, (n) => n.type === "form")[0];
    await formEl.props.onSubmit({ preventDefault: () => {} });

    assert.equal(createdPayload.deliveryTerm, "del-active");
    assert.equal(createdPayload.deliveryTerms, "FOR Plant 1");
    assert.equal(createdPayload.paymentTerm, "pay-active");
    assert.equal(createdPayload.paymentTerms, "30 Days Net");
    assert.equal(createdPayload.deliveryRequirement, "req-active");
    assert.equal(createdPayload.deliveryRequirements, "Palletized MTC");
  });

  test("PurchaseOrderForm transfers all 3 Commercial Terms, Supplier Address/Contact, HSN, Price & Discount from Purchase Enquiry", async () => {
    const formSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/purchaseOrders/PurchaseOrderForm.jsx"), "utf8");
    const poPricingSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/utils/purchaseOrderPricing.js"), "utf8");
    const termConstSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/terms/termConstants.js"), "utf8");

    const [{ code: formCode }, { code: pricingCode }, { code: termCode }] = await Promise.all([
      transform(formSrc, { loader: "jsx", format: "cjs" }),
      transform(poPricingSrc, { loader: "js", format: "cjs" }),
      transform(termConstSrc, { loader: "js", format: "cjs" }),
    ]);

    const icons = new Proxy({}, { get: (_, p) => (props) => ({ type: "icon", props: { name: p, ...props } }) });
    const hooks = createHooks();
    const pricingMod = { exports: {} };
    vm.runInNewContext(pricingCode, { module: pricingMod, exports: pricingMod.exports });
    const termMod = { exports: {} };
    vm.runInNewContext(termCode, {
      module: termMod,
      exports: termMod.exports,
      require: (id) => (id === "lucide-react" ? icons : {}),
    });

    let createdPoPayload = null;
    const customRequire = (id) => {
      if (id === "react") return { ...hooks.React, default: hooks.React };
      if (id === "react-router-dom") return { useNavigate: () => () => {}, useParams: () => ({}), useSearchParams: () => [new URLSearchParams()] };
      if (id === "lucide-react") return icons;
      if (id === "../../utils/purchaseOrderPricing") return pricingMod.exports;
      if (id === "../terms/termConstants") return termMod.exports;
      if (id === "../../context/AuthContext") return { useAuth: () => ({ hasPermission: () => true }) };
      if (id === "../../components/ui/PageHeader") return { __esModule: true, default: (p) => ({ type: "PageHeader", props: p }) };
      if (id === "../../components/ui/Button") return { __esModule: true, default: (p) => ({ type: "button", props: p }) };
      if (id === "../../components/ui/Alert") return { __esModule: true, default: (p) => ({ type: "Alert", props: { ...p, children: p.message || p.children } }) };
      if (id === "../../components/ui/FormField") {
        return {
          FormField: (p) => hooks.React.createElement("div", null, p.children),
          Input: (p) => hooks.React.createElement("input", p),
          Select: (p) => hooks.React.createElement("select", p, p.children),
          Textarea: (p) => hooks.React.createElement("textarea", p),
        };
      }
      if (id === "../../features/purchase/purchaseApi") {
        return {
          useGetPurchaseOrderByIdQuery: () => ({ data: null, isLoading: false }),
          useCreatePurchaseOrderMutation: () => [
            (payload) => {
              createdPoPayload = payload;
              return { unwrap: async () => ({ purchaseOrder: { _id: "po-new" } }) };
            },
            { isLoading: false },
          ],
          useUpdatePurchaseOrderMutation: () => [async () => ({}), { isLoading: false }],
          useGetPurchaseRequisitionsQuery: () => ({ data: { purchaseRequisitions: [] } }),
          useLazyGetPurchaseRequisitionByIdQuery: () => [async () => ({})],
          useGetPurchaseEnquiriesQuery: () => ({
            data: { purchaseEnquiries: [{ _id: "pe-10", enquiryNumber: "PE-0010", supplierName: "Apex Sup", status: "RECEIVED" }] },
          }),
          useLazyGetPurchaseEnquiryByIdQuery: () => [async () => ({})],
          useLazyGetPurchaseEnquiryPricingForPOQuery: () => [
            () => ({
              unwrap: async () => ({
                purchaseEnquiry: {
                  _id: "pe-10",
                  supplier: "sup-1",
                  department: "dept-1",
                  purchaseRequisition: "pr-1",
                  currency: "INR",
                },
                supplierDetails: {
                  supplierName: "Apex Metals",
                  supplierCode: "SUP-1",
                  supplierAddress: "MIDC Pune 411026",
                  supplierContactPerson: "Rohan",
                  supplierPhone: "9876543210",
                  supplierEmail: "sales@apex.in",
                  supplierGstin: "27AAAAA0000A1Z5",
                },
                commercialTerms: {
                  deliveryTerm: { termRef: "del-1", snapshot: { termId: "del-1", termName: "FOR Site", description: "" }, textValue: "FOR Site" },
                  paymentTerm: { termRef: "pay-1", snapshot: { termId: "pay-1", termName: "30 Days Net", description: "" }, textValue: "30 Days Net" },
                  deliveryRequirement: { termRef: "req-1", snapshot: { termId: "req-1", termName: "MTC & Pallet", description: "" }, textValue: "MTC & Pallet" },
                },
                pricingItems: [
                  {
                    item: "rm-1",
                    itemCode: "RAW-001",
                    itemName: "SS Sheet",
                    hsnCode: "7219",
                    quantity: 10,
                    uom: "uom-1",
                    uomCode: "KG",
                    discountPercentage: 10,
                    taxRate: 18,
                    hasApprovedPrice: true,
                    approvedUnitPrice: 1000,
                    approvedCurrency: "INR",
                    priceApprovalStatus: "APPROVED",
                  },
                ],
                unpricedItems: [],
              }),
            }),
          ],
        };
      }
      if (id === "../../features/masterData/masterDataApi") {
        return {
          useGetClientsQuery: () => ({ data: { clients: [] } }),
          useGetUOMsQuery: () => ({ data: { uoms: [{ _id: "uom-1", uomCode: "KG", uomName: "Kilogram", status: "active" }] } }),
          useGetTermsQuery: () => ({
            data: {
              terms: [
                { _id: "del-1", termType: "DELIVERY", termName: "FOR Site", isActive: true },
                { _id: "pay-1", termType: "PAYMENT", termName: "30 Days Net", isActive: true },
                { _id: "req-1", termType: "DELIVERY_REQUIREMENT", termName: "MTC & Pallet", isActive: true },
              ],
            },
          }),
        };
      }
      if (id === "../../features/suppliers/suppliersApi") {
        return { useGetSuppliersQuery: () => ({ data: { suppliers: [{ _id: "sup-1", supplierName: "Apex Metals", supplierCode: "SUP-1", status: "active" }] } }) };
      }
      if (id === "../../features/departments/departmentsApi") {
        return { useGetDepartmentsQuery: () => ({ data: { departments: [{ _id: "dept-1", departmentName: "Purchase", departmentCode: "PUR", status: "active" }] } }) };
      }
      if (id === "../../features/products/productsApi") {
        return { useGetItemsQuery: () => ({ data: { items: [{ _id: "rm-1", itemCode: "RAW-001", itemName: "SS Sheet", status: "active", purchasePrice: 1000 }] } }) };
      }
      throw new Error(`Unexpected require: ${id}`);
    };

    const formMod = { exports: {} };
    vm.runInNewContext(formCode, { module: formMod, exports: formMod.exports, require: customRequire, console, setTimeout: () => 0 });
    const PurchaseOrderForm = formMod.exports.default;

    const render = () => {
      hooks.reset();
      return PurchaseOrderForm({});
    };

    let tree = render();
    const peSelect = collectNodes(tree, (n) => n.type === "select" && String(textContent(n)).includes("Select Eligible PE"))[0];
    await peSelect.props.onChange({ target: { value: "pe-10" } });

    tree = render();
    const text = textContent(tree);
    assert.ok(text.includes("MIDC Pune 411026"));
    assert.ok(/HSN:\s*7219/.test(text));
    assert.ok(text.includes("FOR Site"));
    assert.ok(text.includes("30 Days Net"));
    assert.ok(text.includes("MTC & Pallet"));

    const formEl = collectNodes(tree, (n) => n.type === "form")[0];
    await formEl.props.onSubmit({ preventDefault: () => {} });

    assert.equal(createdPoPayload.deliveryTerm, "del-1");
    assert.equal(createdPoPayload.paymentTerm, "pay-1");
    assert.equal(createdPoPayload.deliveryRequirement, "req-1");
    assert.equal(createdPoPayload.deliveryTerms, "FOR Site");
    assert.equal(createdPoPayload.paymentTerms, "30 Days Net");
    assert.equal(createdPoPayload.deliveryRequirements, "MTC & Pallet");
    assert.equal(createdPoPayload.items[0].unitRate, 1000);
    assert.equal(createdPoPayload.items[0].discountPercentage, 10);
  });
});
