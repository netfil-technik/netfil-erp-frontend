import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";
import { resolveSalesOrderCurrency } from "../../src/utils/quotationCurrency.js";
import { compareQuotationWithSalesOrder } from "../../src/utils/quotationComparator.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_ROOT = path.resolve(__dirname, "../..");

async function loadJsxComponent(relPath, mocksFactory) {
  const fullPath = path.join(FRONTEND_ROOT, relPath);
  const source = fs.readFileSync(fullPath, "utf8");
  const { code } = await transform(source, {
    loader: "jsx",
    jsx: "transform",
    format: "cjs",
  });

  return (runtime) => {
    const module = { exports: {} };
    const customRequire = mocksFactory(runtime);
    const fn = new Function("require", "module", "exports", code);
    fn(customRequire, module, module.exports);
    return module.exports.default;
  };
}

function findElements(node, predicate, out = []) {
  if (!node || typeof node !== "object") return out;
  if (Array.isArray(node)) {
    for (const child of node) findElements(child, predicate, out);
    return out;
  }
  if (predicate(node)) out.push(node);
  if (node.props?.children) findElements(node.props.children, predicate, out);
  return out;
}

function textContent(node) {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textContent).join("");
  if (typeof node === "object" && node.props) return textContent(node.props.children);
  return "";
}

function createHooksRuntime() {
  const states = [];
  const effectDeps = [];
  let hookIdx = 0;

  const useState = (init) => {
    const idx = hookIdx++;
    if (!(idx in states)) {
      states[idx] = typeof init === "function" ? init() : init;
    }
    const setter = (next) => {
      states[idx] = typeof next === "function" ? next(states[idx]) : next;
    };
    return [states[idx], setter];
  };

  const useEffect = (fn, deps = []) => {
    const idx = hookIdx++;
    const key = JSON.stringify(
      deps.map((d) => (d && typeof d === "object" ? d._id || d.id || "obj" : d))
    );
    if (effectDeps[idx] !== key) {
      effectDeps[idx] = key;
      fn();
    }
  };

  const useMemo = (fn) => fn();

  const React = {
    createElement(type, props, ...children) {
      const flatChildren = children.length <= 1 ? children[0] : children;
      const mergedProps = { ...(props || {}), children: flatChildren };
      if (typeof type === "function") return type(mergedProps);
      return { type, props: mergedProps };
    },
    useState,
    useEffect,
    useMemo,
    lazy: (loader) => loader,
    Suspense: ({ children }) => children || null,
  };

  return {
    React,
    useState,
    useEffect,
    useMemo,
    resetHookIndex() {
      hookIdx = 0;
    },
  };
}

const iconStub = new Proxy(
  {},
  {
    get(_target, prop) {
      if (prop === "__esModule") return true;
      return ({ className, children }) => ({
        type: "svg",
        props: { "data-icon": String(prop), className, children },
      });
    },
  }
);

function buildCommonMocks(runtime, overrides = {}) {
  const React = runtime.React;
  const Passthrough = ({ children, ...props }) => React.createElement("div", props, children);

  const map = {
    react: {
      __esModule: true,
      default: React,
      useState: runtime.useState,
      useEffect: runtime.useEffect,
      useMemo: runtime.useMemo,
      lazy: React.lazy,
      Suspense: React.Suspense,
    },
    "lucide-react": iconStub,
    "../../components/ui/Modal": { __esModule: true, default: ({ isOpen, children, title }) => (isOpen ? React.createElement("div", { "data-modal": title }, children) : null) },
    "../../components/ui/Button": { __esModule: true, default: ({ children, ...p }) => React.createElement("button", p, children) },
    "../../components/ui/Alert": { __esModule: true, default: ({ children, message }) => React.createElement("div", {}, children || message) },
    "../../components/ui/StatusBadge": { __esModule: true, default: ({ status }) => React.createElement("span", {}, status) },
    "../../components/ui/PageHeader": { __esModule: true, default: ({ title, children }) => React.createElement("div", {}, title, children) },
    "../../components/ui/ActionDropdown": { __esModule: true, default: Passthrough },
    "../../components/ui/DataTable": {
      __esModule: true,
      default: ({ columns = [], data = [] }) =>
        React.createElement(
          "table",
          {},
          React.createElement(
            "thead",
            {},
            React.createElement("tr", {}, columns.map((c, i) => React.createElement("th", { key: i }, c.header)))
          ),
          React.createElement(
            "tbody",
            {},
            data.map((row, rIdx) =>
              React.createElement(
                "tr",
                { key: row._id || rIdx },
                columns.map((c, cIdx) =>
                  React.createElement(
                    "td",
                    { key: cIdx },
                    c.render ? c.render(row[c.key || c.accessor], row) : row[c.key || c.accessor]
                  )
                )
              )
            )
          )
        ),
    },
    "../../components/ui/FormField": {
      __esModule: true,
      Input: (p) => React.createElement("input", p),
      Textarea: (p) => React.createElement("textarea", p),
      Select: ({ options = [], children, ...p }) => React.createElement("select", p, children),
      AsyncSelect: (p) => React.createElement("div", p),
      FormField: ({ label, children }) => React.createElement("div", {}, React.createElement("label", {}, label), children),
    },
    "../../utils/quotationCurrency": {
      __esModule: true,
      ...(overrides.quotationCurrency || {}),
    },
    ...overrides,
  };

  return (specifier) => {
    if (specifier in map) return map[specifier];
    throw new Error(`Unmocked module requested in test: ${specifier}`);
  };
}

describe("Sales Order Currency Inheritance - Frontend", () => {
  test("resolveSalesOrderCurrency resolves USD/$ for Export quotation (even historical INR) and INR/₹ for Domestic", () => {
    assert.deepEqual(
      resolveSalesOrderCurrency({ orderType: "domestic", currency: "INR" }, { quotationType: "export", currency: "INR" }),
      { code: "USD", symbol: "$" }
    );
    assert.deepEqual(
      resolveSalesOrderCurrency({ quotation: { quotationType: "export", currency: "INR" }, currency: "INR" }),
      { code: "USD", symbol: "$" }
    );
    assert.deepEqual(
      resolveSalesOrderCurrency({ quotation: { quotationType: "domestic", currency: "INR" } }),
      { code: "INR", symbol: "₹" }
    );
    assert.deepEqual(
      resolveSalesOrderCurrency({ orderType: "export" }),
      { code: "USD", symbol: "$" }
    );
  });

  test("SalesOrderDetailModal displays $ across headers, items, commercial summary, Currency label, and attachments for Export SO, and ₹ for Domestic", async () => {
    const quotationCurrency = await import("../../src/utils/quotationCurrency.js");
    const factory = await loadJsxComponent(
      "src/pages/sales-orders/SalesOrderDetailModal.jsx",
      (runtime) =>
        buildCommonMocks(runtime, {
          quotationCurrency,
          "react-router-dom": { __esModule: true },
          "../../context/AuthContext": {
            __esModule: true,
            useAuth: () => ({ hasPermission: () => true }),
          },
          "../../services/salesOrderService": {
            __esModule: true,
            getSalesOrderItemDrawing: async () => {},
            getSalesOrderDrawings: async () => {},
          },
          "../../services/workOrderService": {
            __esModule: true,
            printWorkOrderPdf: async () => {},
          },
          "../../features/salesOrders/salesOrdersApi": {
            __esModule: true,
            useGetSalesOrderByIdQuery: () => runtime.soQueryResult,
            useGetSalesOrderReferencesQuery: () => ({ data: {} }),
            useGetSalesOrderAttachmentsQuery: () => ({ data: { attachments: [] }, isLoading: false, refetch: () => {} }),
            useUpdateSalesOrderStatusMutation: () => [async () => {}, { isLoading: false }],
          },
          "../../features/workOrders/workOrdersApi": {
            __esModule: true,
            useGetWorkOrdersQuery: () => ({ data: { workOrders: [] }, isLoading: false }),
          },
          "./TechnicalDrawingModal": { __esModule: true, default: () => null },
          "./SalesOrderDrawingWorkspaceModal": { __esModule: true, default: () => null },
          "./components/SalesOrderAttachmentsSection": {
            __esModule: true,
            default: ({ currencySymbol }) => runtime.React.createElement("div", { "data-att-currency": currencySymbol }),
          },
          "./SalesOrderWorkOrderCreateModal": { __esModule: true, default: () => null },
          "../work-orders/WorkOrderDetailModal": { __esModule: true, default: () => null },
        })
    );

    const renderWithOrder = (salesOrder) => {
      const runtime = createHooksRuntime();
      runtime.soQueryResult = {
        data: {
          salesOrder,
          items: [
            {
              _id: "item-1",
              description: "HEPA Box Unit",
              quantity: 2,
              unitPrice: 1500,
              lineTotal: 3000,
              uom: { uomCode: "Nos" },
            },
          ],
        },
        isLoading: false,
        error: null,
        refetch: () => {},
      };
      const Component = factory(runtime);
      const tree = Component({
        isOpen: true,
        salesOrderId: salesOrder._id,
        onClose: () => {},
      });
      return textContent(tree);
    };

    const exportText = renderWithOrder({
      _id: "so-exp-1",
      salesOrderNo: "SO-000201",
      status: "draft",
      orderType: "export",
      currency: "INR", // Legacy Export SO in DB
      quotation: { quotationNo: "QT-EXP-201", quotationType: "export", currency: "INR" },
      client: { companyName: "Global Cleanroom LLC" },
      subtotal: 3000,
      pfAmount: 100,
      freightAmount: 200,
      discountAmount: 50,
      taxableAmount: 3250,
      taxName: "Export Tax",
      taxRate: 0,
      taxAmount: 0,
      grandTotal: 3250,
    });

    assert.ok(exportText.includes("Unit Price ($)"), "Detail header must show Unit Price ($)");
    assert.ok(exportText.includes("Line Total ($)"), "Detail header must show Line Total ($)");
    assert.ok(exportText.includes("$1,500.00"), "Detail row unit price must show $1,500.00 without conversion");
    assert.ok(exportText.includes("$3,000.00"), "Detail subtotal/line total must show $3,000.00 without conversion");
    assert.ok(exportText.includes("$3,250.00"), "Detail grand total must show $3,250.00 without conversion");
    assert.ok(exportText.includes("Currency: USD"), "Detail summary must show Currency: USD");
    assert.equal(exportText.includes("₹"), false, "Export Sales Order detail must not display ₹");

    const domesticText = renderWithOrder({
      _id: "so-dom-1",
      salesOrderNo: "SO-000202",
      status: "draft",
      orderType: "domestic",
      currency: "INR",
      quotation: { quotationNo: "QT-DOM-202", quotationType: "domestic", currency: "INR" },
      client: { companyName: "Domestic Pharma Ltd" },
      subtotal: 3000,
      pfAmount: 100,
      freightAmount: 0,
      discountAmount: 0,
      taxableAmount: 3100,
      taxName: "GST",
      taxRate: 18,
      taxAmount: 558,
      grandTotal: 3658,
    });

    assert.ok(domesticText.includes("Unit Price (₹)"));
    assert.ok(domesticText.includes("₹3,658.00"));
    assert.ok(domesticText.includes("Currency: INR"));
    assert.equal(domesticText.includes("$"), false, "Domestic Sales Order detail must not display $");
  });

  test("SalesOrderEditModal displays $ labels on Export SO commercial fields and ₹ on Domestic SO", async () => {
    const quotationCurrency = await import("../../src/utils/quotationCurrency.js");
    const termConstants = await import("../../src/pages/terms/termConstants.js");
    const factory = await loadJsxComponent(
      "src/pages/sales-orders/SalesOrderEditModal.jsx",
      (runtime) =>
        buildCommonMocks(runtime, {
          quotationCurrency,
          "../terms/termConstants": termConstants,
          "../../features/salesOrders/salesOrdersApi": {
            __esModule: true,
            useUpdateSalesOrderMutation: () => [async () => {}, { isLoading: false }],
          },
          "../../features/masterData/masterDataApi": {
            __esModule: true,
            useGetTermsQuery: () => ({ data: { terms: [] } }),
          },
        })
    );

    const renderEdit = (salesOrder) => {
      const runtime = createHooksRuntime();
      const Component = factory(runtime);
      const tree = Component({
        isOpen: true,
        salesOrder,
        onClose: () => {},
        onSuccess: () => {},
      });
      return textContent(tree);
    };

    const exportText = renderEdit({
      _id: "so-e1",
      salesOrderNo: "SO-000301",
      status: "draft",
      quotation: { quotationType: "export", currency: "INR" },
      pfAmount: 50,
      freightAmount: 25,
      discountAmount: 10,
      taxName: "Export Tax",
      taxRate: 0,
    });
    assert.ok(exportText.includes("P&F Amount ($)"));
    assert.ok(exportText.includes("Freight Amount ($)"));
    assert.ok(exportText.includes("Discount Amount ($)"));
    assert.equal(exportText.includes("₹"), false);

    const domesticText = renderEdit({
      _id: "so-d1",
      salesOrderNo: "SO-000302",
      status: "draft",
      quotation: { quotationType: "domestic", currency: "INR" },
      pfAmount: 50,
      freightAmount: 25,
      discountAmount: 10,
      taxName: "GST",
      taxRate: 18,
    });
    assert.ok(domesticText.includes("P&F Amount (₹)"));
    assert.ok(domesticText.includes("Freight Amount (₹)"));
    assert.ok(domesticText.includes("Discount Amount (₹)"));
    assert.equal(domesticText.includes("$"), false);
  });

  test("SalesOrderList displays $ for Export orders and ₹ for Domestic orders in Amount column", async () => {
    const quotationCurrency = await import("../../src/utils/quotationCurrency.js");
    const factory = await loadJsxComponent(
      "src/pages/sales-orders/SalesOrderList.jsx",
      (runtime) =>
        buildCommonMocks(runtime, {
          quotationCurrency,
          "react-router-dom": {
            __esModule: true,
            useSearchParams: () => [new URLSearchParams()],
          },
          "../../context/AuthContext": {
            __esModule: true,
            useAuth: () => ({ hasPermission: () => true }),
          },
          "../../features/salesOrders/salesOrdersApi": {
            __esModule: true,
            useGetSalesOrdersQuery: () => ({
              data: {
                salesOrders: [
                  {
                    _id: "so-1",
                    salesOrderNo: "SO-EXP-1",
                    orderType: "export",
                    currency: "INR",
                    quotation: { quotationNo: "QT-EXP-1", quotationType: "export", currency: "INR" },
                    grandTotal: 4500,
                    status: "confirmed",
                    totalQuantity: 5,
                  },
                  {
                    _id: "so-2",
                    salesOrderNo: "SO-DOM-2",
                    orderType: "domestic",
                    currency: "INR",
                    quotation: { quotationNo: "QT-DOM-2", quotationType: "domestic", currency: "INR" },
                    grandTotal: 7500,
                    status: "draft",
                    totalQuantity: 8,
                  },
                ],
                total: 2,
                totalPages: 1,
              },
              isLoading: false,
              isFetching: false,
              error: null,
              refetch: () => {},
            }),
            useGetSalesOrderDeliveryAlertsSummaryQuery: () => ({ data: { overdueCount: 0, dueSoonCount: 0, upcomingCount: 0, orders: [] } }),
            useUpdateSalesOrderStatusMutation: () => [async () => {}, { isLoading: false }],
            useDismissSalesOrderDeliveryAlertMutation: () => [async () => {}, { isLoading: false }],
          },
          "../../features/masterData/masterDataApi": {
            __esModule: true,
            useLazyGetClientsQuery: () => [async () => {}, { data: { clients: [] }, isFetching: false }],
          },
          "./SalesOrderCreateModal": { __esModule: true, default: () => null },
          "./SalesOrderDetailModal": { __esModule: true, default: () => null },
          "./SalesOrderEditModal": { __esModule: true, default: () => null },
          "./SalesOrderDrawingWorkspaceModal": { __esModule: true, default: () => null },
          "./SalesOrderWorkOrderCreateModal": { __esModule: true, default: () => null },
        })
    );

    const runtime = createHooksRuntime();
    const Component = factory(runtime);
    const tree = Component({});
    const rows = findElements(tree, (n) => n.type === "tr").map(textContent);

    assert.ok(rows[0].includes("Amount"), "Header should not hardcode (₹)");
    assert.equal(rows[0].includes("₹"), false);
    assert.ok(rows[1].includes("$4,500.00"), "Export SO row must display $4,500.00");
    assert.equal(rows[1].includes("₹"), false);
    assert.ok(rows[2].includes("₹7,500.00"), "Domestic SO row must display ₹7,500.00");
    assert.equal(rows[2].includes("$"), false);
  });

  test("SalesOrderCreateModal inherits USD and $ when selecting Export quotation without converting totals", async () => {
    const quotationCurrency = await import("../../src/utils/quotationCurrency.js");
    const quotationComparator = await import("../../src/utils/quotationComparator.js");
    const termConstants = await import("../../src/pages/terms/termConstants.js");

    const exportQuotationHeader = {
      _id: "q-exp-99",
      quotationNo: "QT-EXP-099",
      quotationType: "export",
      quotationCategory: "product",
      currency: "INR", // Historical Export quote with INR in DB
      status: "released",
      client: { _id: "c1", companyName: "Overseas Cleanroom Inc" },
      subtotal: 2000,
      pfAmount: 100,
      freightAmount: 150,
      discountAmount: 50,
      taxName: "Export Tax",
      taxRate: 0,
      taxableAmount: 2200,
      taxAmount: 0,
      grandTotal: 2200,
    };

    const exportQuotationItems = [
      {
        _id: "qi-1",
        description: "Terminal Housing",
        quantity: 2,
        unitPrice: 1000,
        lineTotal: 2000,
        uom: { _id: "u1", uomCode: "Nos" },
      },
    ];

    const factory = await loadJsxComponent(
      "src/pages/sales-orders/SalesOrderCreateModal.jsx",
      (runtime) =>
        buildCommonMocks(runtime, {
          quotationCurrency,
          "../../utils/quotationComparator": quotationComparator,
          "../terms/termConstants": termConstants,
          "../../features/quotations/quotationsApi": {
            __esModule: true,
            useGetQuotationsQuery: () => ({
              data: { quotations: [exportQuotationHeader] },
              isLoading: false,
            }),
            useLazyGetQuotationByIdQuery: () => [
              () => ({
                unwrap: async () => ({
                  success: true,
                  quotation: exportQuotationHeader,
                  items: exportQuotationItems,
                }),
              }),
              { isFetching: false },
            ],
          },
          "../../features/salesOrders/salesOrdersApi": {
            __esModule: true,
            useCreateSalesOrderMutation: () => [async () => ({}), { isLoading: false }],
          },
          "../../features/masterData/masterDataApi": {
            __esModule: true,
            useGetTermsQuery: () => ({ data: { terms: [] } }),
          },
          "./components/QuotationChangesModal": { __esModule: true, default: () => null },
        })
    );

    const runtime = createHooksRuntime();
    const Component = factory(runtime);

    // 1. Initial render lists Export candidate with $2,200.00
    let tree = Component({ isOpen: true, onClose: () => {}, onSuccess: () => {} });
    const initialText = textContent(tree);
    assert.ok(initialText.includes("$2,200.00"), "Candidate list should display Export quotation total in $");

    // 2. Select Export quotation and await async loadQuotationDetails
    const candidateBtn = findElements(
      tree,
      (n) => typeof n.props?.onClick === "function" && textContent(n).includes("QT-EXP-099")
    )[0];
    assert.ok(candidateBtn, "Candidate button for QT-EXP-099 must exist");
    await candidateBtn.props.onClick();

    // 3. Re-render after selection
    runtime.resetHookIndex();
    tree = Component({ isOpen: true, onClose: () => {}, onSuccess: () => {} });
    const selectedText = textContent(tree);

    assert.ok(selectedText.includes("Rate ($)"), "Line item table header should show Rate ($)");
    assert.ok(selectedText.includes("Line Total ($)"), "Line item table header should show Line Total ($)");
    assert.ok(selectedText.includes("$2,000.00"), "Subtotal / line total must display $2,000.00");
    assert.ok(selectedText.includes("P&F Charges ($)"), "P&F label must show ($)");
    assert.ok(selectedText.includes("Freight Charges ($)"), "Freight label must show ($)");
    assert.ok(selectedText.includes("Discount Amount ($)"), "Discount label must show Discount Amount ($)");
    assert.ok(selectedText.includes("$2,200.00"), "Grand Total must display $2,200.00 without conversion");
    assert.equal(selectedText.includes("₹"), false, "Selected Export quotation form must not display ₹");

    // Verify editing rate displays Quot: $1,000 hint (never ₹)
    const rateInput = findElements(
      tree,
      (n) => n.type === "input" && n.props?.type === "number" && Number(n.props?.value) === 1000
    )[0];
    assert.ok(rateInput, "Unit price input with value 1000 must exist");
    rateInput.props.onChange({ target: { value: "1100" } });
    runtime.resetHookIndex();
    const updatedTree = Component({ isOpen: true, onClose: () => {}, onSuccess: () => {} });
    const updatedText = textContent(updatedTree);
    assert.ok(updatedText.includes("Quot: $1,000"), "Edited rate hint must show Quot: $1,000");
    assert.equal(updatedText.includes("₹"), false, "Updated Export quotation form must not display ₹");

    // 4. Frontend comparator must not raise a false Currency diff against historical INR field
    const comp = compareQuotationWithSalesOrder(exportQuotationHeader, exportQuotationItems, {
      orderType: "export",
      currency: "USD",
      pfAmount: 100,
      freightAmount: 150,
      discountAmount: 50,
      grandTotal: 2200,
    });
    assert.equal(comp.changes.some((c) => c.field === "currency"), false);
  });
});
