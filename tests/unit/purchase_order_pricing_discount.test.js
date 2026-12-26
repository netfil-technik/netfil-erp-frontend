import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";

import {
  resolveCatalogApprovedPrice,
  calculatePurchaseOrderLine,
  calculatePurchaseOrderSummary,
  formatOrderMoney,
  getCurrencySymbol,
} from "../../src/utils/purchaseOrderPricing.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_ROOT = path.resolve(__dirname, "../..");

function createHooks() {
  const states = [];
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
    useEffect: () => {},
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

describe("Purchase Order Automatic Item Pricing & Percentage Discount - Frontend", () => {
  test("Percentage discount formula and Order Summary match exact business rules", () => {
    // Example: Unit Price 1000, Qty 10, Discount 10% -> Gross 10000, Discount 1000, Net 9000
    const single = calculatePurchaseOrderLine({
      quantity: 10,
      unitRate: 1000,
      discountPercentage: 10,
      taxRate: 18,
    });
    assert.equal(single.grossAmount, 10000);
    assert.equal(single.discountPercentage, 10);
    assert.equal(single.discountAmount, 1000);
    assert.equal(single.netAmount, 9000);
    assert.equal(single.lineTax, 1620);
    assert.equal(single.lineAmount, 10620);

    // Changing quantity recalculates amounts cleanly
    const updatedQty = calculatePurchaseOrderLine({
      quantity: 15,
      unitRate: 1000,
      discountPercentage: 10,
      taxRate: 18,
    });
    assert.equal(updatedQty.grossAmount, 15000);
    assert.equal(updatedQty.discountAmount, 1500);
    assert.equal(updatedQty.netAmount, 13500);

    // Multiple line items summary (Subtotal, Total Discount, Taxable Amount, Applicable GST, Grand Total)
    const summary = calculatePurchaseOrderSummary(
      [
        { quantity: 10, unitRate: 1000, discountPercentage: 10, taxRate: 18 },
        { quantity: 4, unitRate: 500, discountPercentage: 25, taxRate: 12 },
      ],
      { freight: 200, otherCharges: 50 }
    );
    assert.equal(summary.subtotal, 12000);
    assert.equal(summary.totalDiscount, 1500);
    assert.equal(summary.taxableAmount, 10500);
    assert.equal(summary.totalTax, 1800);
    assert.equal(summary.grandTotal, 12550);
    assert.equal(summary.totalQuantity, 14);
  });

  test("Pending and rejected catalog prices are never used as approved Purchase Order prices", () => {
    const pending = resolveCatalogApprovedPrice({
      purchasePrice: null,
      pendingPurchasePrice: 1500,
      priceApprovalStatus: "PENDING_APPROVAL",
      purchaseCurrency: "INR",
    });
    assert.equal(pending.hasApprovedPrice, false);
    assert.equal(pending.approvedUnitPrice, null);
    assert.match(pending.unavailableReason, /pending/i);

    const rejected = resolveCatalogApprovedPrice({
      purchasePrice: null,
      pendingPurchasePrice: 1200,
      priceApprovalStatus: "REJECTED",
      purchaseCurrency: "INR",
    });
    assert.equal(rejected.hasApprovedPrice, false);
    assert.equal(rejected.approvedUnitPrice, null);
    assert.match(rejected.unavailableReason, /rejected/i);

    assert.equal(getCurrencySymbol("USD"), "$");
    assert.equal(getCurrencySymbol("INR"), "₹");
    assert.match(formatOrderMoney(1000, "INR"), /₹/);
  });

  test("PurchaseOrderForm renders Discount %, Discount Amt, Net Amount, Taxable Amount summary, and handles PE pricing selection", async () => {
    const formSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/purchaseOrders/PurchaseOrderForm.jsx"), "utf8");
    const helperSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/utils/purchaseOrderPricing.js"), "utf8");
    const termConstSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/terms/termConstants.js"), "utf8");

    const [{ code: formCode }, { code: helperCode }, { code: termCode }] = await Promise.all([
      transform(formSrc, { loader: "jsx", format: "cjs" }),
      transform(helperSrc, { loader: "js", format: "cjs" }),
      transform(termConstSrc, { loader: "js", format: "cjs" }),
    ]);

    const helperMod = { exports: {} };
    vm.runInNewContext(helperCode, { module: helperMod, exports: helperMod.exports });

    const { React, reset } = createHooks();
    const iconsProxy = new Proxy({}, { get: (_, p) => (props) => ({ type: "icon", props: { name: p, ...props } }) });
    const termMod = { exports: {} };
    vm.runInNewContext(termCode, {
      module: termMod,
      exports: termMod.exports,
      require: (id) => (id === "lucide-react" ? iconsProxy : {}),
    });
    let capturedPricingCalls = 0;

    const customRequire = (id) => {
      if (id === "react") return { ...React, default: React };
      if (id === "react-router-dom") return { useNavigate: () => () => {}, useParams: () => ({}), useSearchParams: () => [new URLSearchParams()] };
      if (id === "lucide-react") return iconsProxy;
      if (id === "../../utils/purchaseOrderPricing") return helperMod.exports;
      if (id === "../terms/termConstants") return termMod.exports;
      if (id === "../../features/purchase/purchaseApi") {
        return {
          useGetPurchaseOrderByIdQuery: () => ({ data: null, isLoading: false }),
          useCreatePurchaseOrderMutation: () => [async () => ({}), { isLoading: false }],
          useUpdatePurchaseOrderMutation: () => [async () => ({}), { isLoading: false }],
          useGetPurchaseRequisitionsQuery: () => ({ data: { purchaseRequisitions: [] } }),
          useLazyGetPurchaseRequisitionByIdQuery: () => [async () => ({})],
          useGetPurchaseEnquiriesQuery: () => ({
            data: {
              purchaseEnquiries: [
                { _id: "pe-1", enquiryNumber: "PE-0001", supplierName: "Alpha Sup", status: "RECEIVED" },
              ],
            },
          }),
          useLazyGetPurchaseEnquiryByIdQuery: () => [async () => ({})],
          useLazyGetPurchaseEnquiryPricingForPOQuery: () => [
            () => ({
              unwrap: async () => {
                capturedPricingCalls++;
                return {
                  purchaseEnquiry: {
                    _id: "pe-1",
                    supplier: "sup-1",
                    department: "dept-1",
                    purchaseRequisition: "pr-1",
                  },
                  pricingItems: [
                    {
                      item: "rm-1",
                      itemCode: "RAW-001",
                      itemName: "SS Sheet",
                      quantity: 10,
                      uom: "uom-1",
                      uomCode: "KG",
                      hasApprovedPrice: true,
                      approvedUnitPrice: 1000,
                      approvedCurrency: "INR",
                      priceApprovalStatus: "APPROVED",
                    },
                    {
                      item: "rm-2",
                      itemCode: "RAW-002",
                      itemName: "Unapproved Gasket",
                      quantity: 5,
                      uom: "uom-1",
                      uomCode: "KG",
                      hasApprovedPrice: false,
                      approvedUnitPrice: null,
                      approvedCurrency: "INR",
                      priceApprovalStatus: "PENDING_APPROVAL",
                      unavailableReason: "Submitted price is pending approval; pending prices cannot be used.",
                    },
                  ],
                  unpricedItems: [
                    {
                      item: "rm-2",
                      itemCode: "RAW-002",
                      itemName: "Unapproved Gasket",
                      priceApprovalStatus: "PENDING_APPROVAL",
                      reason: "Submitted price is pending approval; pending prices cannot be used.",
                    },
                  ],
                };
              },
            }),
          ],
        };
      }
      if (id === "../../features/masterData/masterDataApi") {
        return {
          useGetClientsQuery: () => ({ data: { clients: [] } }),
          useGetUOMsQuery: () => ({ data: { uoms: [{ _id: "uom-1", uomCode: "KG", uomName: "Kilogram", status: "active" }] } }),
          useGetTermsQuery: () => ({ data: { terms: [] } }),
        };
      }
      if (id === "../../features/suppliers/suppliersApi") {
        return { useGetSuppliersQuery: () => ({ data: { suppliers: [{ _id: "sup-1", supplierName: "Alpha Sup", supplierCode: "SUP-1", status: "active" }] } }) };
      }
      if (id === "../../features/departments/departmentsApi") {
        return { useGetDepartmentsQuery: () => ({ data: { departments: [{ _id: "dept-1", departmentName: "Purchase", departmentCode: "PUR", status: "active" }] } }) };
      }
      if (id === "../../features/products/productsApi") {
        return {
          useGetItemsQuery: () => ({
            data: {
              items: [
                { _id: "rm-1", itemCode: "RAW-001", itemName: "SS Sheet", productType: "RAW_ITEM", status: "active", purchasePrice: 1000 },
                { _id: "rm-2", itemCode: "RAW-002", itemName: "Unapproved Gasket", productType: "RAW_ITEM", status: "active", purchasePrice: null, pendingPurchasePrice: 700, priceApprovalStatus: "PENDING_APPROVAL" },
              ],
            },
          }),
        };
      }
      if (id === "../../context/AuthContext") return { useAuth: () => ({ hasPermission: () => true }) };
      if (id === "../../components/ui/PageHeader") return { __esModule: true, default: (props) => ({ type: "PageHeader", props }) };
      if (id === "../../components/ui/Button") return { __esModule: true, default: (props) => ({ type: "button", props }) };
      if (id === "../../components/ui/Alert") return { __esModule: true, default: (props) => ({ type: "Alert", props: { ...props, children: props.message || props.children } }) };
      if (id === "../../components/ui/FormField") {
        return {
          FormField: (props) => ({ type: "FormField", props }),
          Input: (props) => ({ type: "input", props }),
          Select: (props) => ({ type: "select", props }),
          Textarea: (props) => ({ type: "textarea", props }),
        };
      }
      throw new Error(`Unexpected module: ${id}`);
    };

    const formMod = { exports: {} };
    vm.runInNewContext(formCode, { module: formMod, exports: formMod.exports, require: customRequire, console });
    const PurchaseOrderForm = formMod.exports.default;

    const renderForm = () => {
      reset();
      return PurchaseOrderForm({});
    };

    let tree = renderForm();
    const peSelect = collectNodes(tree, (n) => n.type === "select" && String(textContent(n)).includes("Select Eligible PE"))[0];
    assert.ok(peSelect, "Source Purchase Enquiry selector should render");

    await peSelect.props.onChange({ target: { value: "pe-1" } });
    assert.equal(capturedPricingCalls, 1);

    tree = renderForm();
    const pageText = textContent(tree);
    assert.match(pageText, /Discount \(%\)/);
    assert.match(pageText, /Discount Amt/);
    assert.match(pageText, /Net Amount/);
    assert.match(pageText, /Taxable Amount:/);
    assert.match(pageText, /Applicable GST \/ Taxes:/);
    assert.match(pageText, /Approved catalog price is unavailable for 1 item\(s\)/);
  });
});
