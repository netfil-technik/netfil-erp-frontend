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
    "../../components/ui/Modal": { __esModule: true, default: ({ isOpen, children, title, footer }) => (isOpen ? React.createElement("div", { "data-modal": title }, children, footer) : null) },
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
            getSalesOrderItemDrawing: async () => { },
            getSalesOrderDrawings: async () => { },
          },
          "../../services/workOrderService": {
            __esModule: true,
            printWorkOrderPdf: async () => { },
          },
          "../../features/salesOrders/salesOrdersApi": {
            __esModule: true,
            useGetSalesOrderByIdQuery: () => runtime.soQueryResult,
            useGetSalesOrderReferencesQuery: () => ({ data: {} }),
            useGetSalesOrderAttachmentsQuery: () => ({ data: { attachments: [] }, isLoading: false, refetch: () => { } }),
            useUpdateSalesOrderStatusMutation: () => [async () => { }, { isLoading: false }],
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
        refetch: () => { },
      };
      const Component = factory(runtime);
      const tree = Component({
        isOpen: true,
        salesOrderId: salesOrder._id,
        onClose: () => { },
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
            useUpdateSalesOrderMutation: () => [async () => { }, { isLoading: false }],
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
        onClose: () => { },
        onSuccess: () => { },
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
              refetch: () => { },
            }),
            useGetSalesOrderDeliveryAlertsSummaryQuery: () => ({ data: { overdueCount: 0, dueSoonCount: 0, upcomingCount: 0, orders: [] } }),
            useUpdateSalesOrderStatusMutation: () => [async () => { }, { isLoading: false }],
            useDismissSalesOrderDeliveryAlertMutation: () => [async () => { }, { isLoading: false }],
          },
          "../../features/masterData/masterDataApi": {
            __esModule: true,
            useLazyGetClientsQuery: () => [async () => { }, { data: { clients: [] }, isFetching: false }],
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
    let tree = Component({ isOpen: true, onClose: () => { }, onSuccess: () => { } });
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
    tree = Component({ isOpen: true, onClose: () => { }, onSuccess: () => { } });
    const selectedText = textContent(tree);

    assert.ok(selectedText.includes("Rate ($)"), "Line item table header should show Rate ($)");
    assert.ok(selectedText.includes("Line Total ($)"), "Line item table header should show Line Total ($)");
    assert.ok(selectedText.includes("$2,000.00"), "Subtotal / line total must display $2,000.00");
    assert.ok(selectedText.includes("P&F Charges ($)"), "P&F label must show ($)");
    assert.ok(selectedText.includes("Freight Charges ($)"), "Freight label must show ($)");
    assert.ok(selectedText.includes("Discount Amount ($)"), "Discount label must show Discount Amount ($)");
    assert.ok(selectedText.includes("$2,200.00"), "Grand Total must display $2,200.00 without conversion");
    assert.equal(selectedText.includes("₹"), false, "Selected Export quotation form must not display ₹");

    // Verify rate is locked on RELEASED quotation (readOnly/disabled and ignores edits)
    const lockedRateInput = findElements(
      tree,
      (n) => n.type === "input" && n.props?.type === "number" && Number(n.props?.value) === 1000
    )[0];
    assert.ok(lockedRateInput, "Unit price input with value 1000 must exist");
    assert.equal(lockedRateInput.props.readOnly, true, "Rate input must be readOnly for RELEASED quotation");
    assert.equal(lockedRateInput.props.disabled, true, "Rate input must be disabled for RELEASED quotation");
    lockedRateInput.props.onChange({ target: { value: "1100" } });
    runtime.resetHookIndex();
    const afterAttemptTree = Component({ isOpen: true, onClose: () => { }, onSuccess: () => { } });
    const afterAttemptInput = findElements(
      afterAttemptTree,
      (n) => n.type === "input" && n.props?.type === "number" && n.props?.readOnly === true
    )[0];
    assert.equal(Number(afterAttemptInput?.props?.value), 1000, "Locked rate must remain 1000 after attempted edit");

    // 4. Verify non-released (ACCEPTED) Export quotation still allows rate editing and displays Quot: $1,000 (never ₹)
    const acceptedHeader = { ...exportQuotationHeader, _id: "q-exp-acc", quotationNo: "QT-EXP-ACC", status: "accepted" };
    const accFactory = await loadJsxComponent(
      "src/pages/sales-orders/SalesOrderCreateModal.jsx",
      (rt) =>
        buildCommonMocks(rt, {
          quotationCurrency,
          "../../utils/quotationComparator": quotationComparator,
          "../terms/termConstants": termConstants,
          "../../features/quotations/quotationsApi": {
            __esModule: true,
            useGetQuotationsQuery: () => ({ data: { quotations: [acceptedHeader] }, isLoading: false }),
            useLazyGetQuotationByIdQuery: () => [
              () => ({ unwrap: async () => ({ success: true, quotation: acceptedHeader, items: exportQuotationItems }) }),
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
    const accRuntime = createHooksRuntime();
    const AccComponent = accFactory(accRuntime);
    let accTree = AccComponent({ isOpen: true, onClose: () => { }, onSuccess: () => { } });
    const accCandidateBtn = findElements(
      accTree,
      (n) => typeof n.props?.onClick === "function" && textContent(n).includes("QT-EXP-ACC")
    )[0];
    await accCandidateBtn.props.onClick();
    accRuntime.resetHookIndex();
    accTree = AccComponent({ isOpen: true, onClose: () => { }, onSuccess: () => { } });
    const editableRateInput = findElements(
      accTree,
      (n) => n.type === "input" && n.props?.type === "number" && Number(n.props?.value) === 1000
    )[0];
    assert.ok(!editableRateInput.props.readOnly, "Rate input on ACCEPTED quotation should remain editable");
    editableRateInput.props.onChange({ target: { value: "1100" } });
    accRuntime.resetHookIndex();
    const updatedTree = AccComponent({ isOpen: true, onClose: () => { }, onSuccess: () => { } });
    const updatedText = textContent(updatedTree);
    assert.ok(updatedText.includes("Quot: $1,000"), "Edited rate hint must show Quot: $1,000");
    assert.equal(updatedText.includes("₹"), false, "Updated Export quotation form must not display ₹");

    // 5. Frontend comparator must not raise a false Currency diff against historical INR field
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

describe("Sales Order Module Enhancements - Frontend", () => {
  test("Requirements 1 & 2: Step 2 rate lock on RELEASED domestic quotation, Step 3 Serial/Batch No. create/edit/detail, and single Work Orders table", async () => {
    const quotationCurrency = await import("../../src/utils/quotationCurrency.js");
    const quotationComparator = await import("../../src/utils/quotationComparator.js");
    const termConstants = await import("../../src/pages/terms/termConstants.js");

    const releasedDomQuotation = {
      _id: "q-dom-rel",
      quotationNo: "QT-000011",
      status: "released",
      quotationType: "domestic",
      currency: "INR",
      client: { _id: "c1", companyName: "MedPure Microelectronics" },
      clientSnapshot: { companyName: "MedPure Microelectronics" },
      pfAmount: 32,
      freightAmount: 26,
      discountAmount: 693,
      taxRate: 18,
      subtotal: 6930,
      taxableAmount: 6295,
      taxAmount: 1133.1,
      grandTotal: 7428.1,
    };
    const relItems = [
      {
        _id: "qi-dom-1",
        item: "item-18",
        itemCode: "ITEM-000018",
        description: "Sample AHU",
        quantity: 10,
        unitPrice: 693,
        lineTotal: 6930,
        uom: { _id: "u1", uomCode: "MM" },
      },
    ];

    const submittedPayloads = [];
    const createFactory = await loadJsxComponent(
      "src/pages/sales-orders/SalesOrderCreateModal.jsx",
      (rt) =>
        buildCommonMocks(rt, {
          quotationCurrency,
          "../../utils/quotationComparator": quotationComparator,
          "../terms/termConstants": termConstants,
          "../../features/quotations/quotationsApi": {
            __esModule: true,
            useGetQuotationsQuery: () => ({ data: { quotations: [releasedDomQuotation] }, isLoading: false }),
            useLazyGetQuotationByIdQuery: () => [
              () => ({ unwrap: async () => ({ success: true, quotation: releasedDomQuotation, items: relItems }) }),
              { isFetching: false },
            ],
          },
          "../../features/salesOrders/salesOrdersApi": {
            __esModule: true,
            useCreateSalesOrderMutation: () => [
              (payload) => {
                submittedPayloads.push(payload);
                return { unwrap: async () => ({ success: true, salesOrder: { _id: "so-new", ...payload } }) };
              },
              { isLoading: false },
            ],
          },
          "../../features/masterData/masterDataApi": {
            __esModule: true,
            useGetTermsQuery: () => ({ data: { terms: [] } }),
          },
          "./components/QuotationChangesModal": { __esModule: true, default: () => null },
        })
    );

    const rt = createHooksRuntime();
    const CreateComp = createFactory(rt);
    let tree = CreateComp({ isOpen: true, onClose: () => { }, onSuccess: () => { } });
    const pickBtn = findElements(tree, (n) => typeof n.props?.onClick === "function" && textContent(n).includes("QT-000011"))[0];
    await pickBtn.props.onClick();
    rt.resetHookIndex();
    tree = CreateComp({ isOpen: true, onClose: () => { }, onSuccess: () => { } });

    const rateInput = findElements(tree, (n) => n.type === "input" && Number(n.props?.value) === 693 && n.props?.readOnly === true)[0];
    assert.ok(rateInput, "Domestic RELEASED quotation rate input (693) must be locked");
    assert.equal(rateInput.props.disabled, true);

    const poInput = findElements(tree, (n) => n.type === "input" && n.props?.placeholder?.includes("PO-2026"))[0];
    const sbInput = findElements(tree, (n) => n.type === "input" && n.props?.placeholder?.includes("SN-2026-001"))[0];
    assert.ok(poInput && sbInput, "Customer PO Number and Serial No. / Batch No. inputs must both render");
    poInput.props.onChange({ target: { value: "PO-541654" } });
    sbInput.props.onChange({ target: { value: "SB-2026-77" } });
    rt.resetHookIndex();
    tree = CreateComp({ isOpen: true, onClose: () => { }, onSuccess: () => { } });
    const form = findElements(tree, (n) => n.type === "form")[0];
    await form.props.onSubmit({ preventDefault: () => { } });
    assert.equal(submittedPayloads.length, 1);
    assert.equal(submittedPayloads[0].serialBatchNumber, "SB-2026-77");
    assert.equal(submittedPayloads[0].items[0].unitPrice, 693);

    // Edit modal preserves and updates serialBatchNumber
    const updatedPayloads = [];
    const editFactory = await loadJsxComponent(
      "src/pages/sales-orders/SalesOrderEditModal.jsx",
      (ert) =>
        buildCommonMocks(ert, {
          quotationCurrency,
          "../terms/termConstants": termConstants,
          "../../features/salesOrders/salesOrdersApi": {
            __esModule: true,
            useUpdateSalesOrderMutation: () => [
              (payload) => {
                updatedPayloads.push(payload);
                return { unwrap: async () => ({ success: true, salesOrder: payload }) };
              },
              { isLoading: false },
            ],
          },
          "../../features/masterData/masterDataApi": {
            __esModule: true,
            useGetTermsQuery: () => ({ data: { terms: [] } }),
          },
        })
    );
    const ert = createHooksRuntime();
    const EditComp = editFactory(ert);
    const existingSo = {
      _id: "so-1",
      salesOrderNo: "SO-000002",
      customerPoNumber: "541654",
      serialBatchNumber: "SB-2026-77",
      status: "draft",
      orderType: "domestic",
      currency: "INR",
    };
    let editTree = EditComp({ isOpen: true, salesOrder: existingSo, onClose: () => { }, onSuccess: () => { } });
    ert.resetHookIndex();
    editTree = EditComp({ isOpen: true, salesOrder: existingSo, onClose: () => { }, onSuccess: () => { } });
    const editSb = findElements(editTree, (n) => n.type === "input" && n.props?.value === "SB-2026-77")[0];
    assert.ok(editSb, "SalesOrderEditModal must pre-populate Serial No. / Batch No.");
    editSb.props.onChange({ target: { value: "SB-2026-88" } });
    ert.resetHookIndex();
    editTree = EditComp({ isOpen: true, salesOrder: existingSo, onClose: () => { }, onSuccess: () => { } });
    const editForm = findElements(editTree, (n) => n.type === "form")[0];
    await editForm.props.onSubmit({ preventDefault: () => { } });
    assert.equal(updatedPayloads[0].data.serialBatchNumber, "SB-2026-88");

    // Detail modal shows Serial No. / Batch No. and renders only ONE Work Orders table with AHU No.
    const detailFactory = await loadJsxComponent(
      "src/pages/sales-orders/SalesOrderDetailModal.jsx",
      (drt) =>
        buildCommonMocks(drt, {
          quotationCurrency,
          "../../services/salesOrderService": { __esModule: true, getSalesOrderItemDrawing: async () => ({}), getSalesOrderDrawings: async () => ({}) },
          "../../services/workOrderService": { __esModule: true, printWorkOrderPdf: () => { } },
          "../../context/AuthContext": { __esModule: true, useAuth: () => ({ user: { permissions: ["*"] }, hasPermission: () => true }) },
          "../../features/salesOrders/salesOrdersApi": {
            __esModule: true,
            useGetSalesOrderByIdQuery: () => ({
              data: {
                salesOrder: {
                  ...existingSo,
                  clientSnapshot: { companyName: "MedPure Microelectronics" },
                  items: [],
                },
                items: [],
              },
              isLoading: false,
            }),
            useGetSalesOrderReferencesQuery: () => ({ data: null }),
            useGetSalesOrderAttachmentsQuery: () => ({ data: { attachments: [] } }),
            useUpdateSalesOrderStatusMutation: () => [async () => ({}), { isLoading: false }],
          },
          "../../features/workOrders/workOrdersApi": {
            __esModule: true,
            useGetWorkOrdersQuery: () => ({
              data: {
                workOrders: [
                  { _id: "wo-1", workOrderNo: "WO-000002", ahuNo: "AHU-000001", productionQuantity: 10, status: "DRAFT", customerPoNumber: "541654" },
                ],
              },
              isLoading: false,
              refetch: () => { },
            }),
          },
          "./TechnicalDrawingModal": { __esModule: true, default: () => null },
          "./SalesOrderDrawingWorkspaceModal": { __esModule: true, default: () => null },
          "./components/SalesOrderAttachmentsSection": { __esModule: true, default: () => null },
          "./SalesOrderWorkOrderCreateModal": { __esModule: true, default: () => null },
          "../work-orders/WorkOrderDetailModal": { __esModule: true, default: () => null },
        })
    );
    const drt = createHooksRuntime();
    const DetailComp = detailFactory(drt);
    let detailTree = DetailComp({ isOpen: true, salesOrderId: "so-1", onClose: () => { } });
    const overviewText = textContent(detailTree);
    assert.ok(overviewText.includes("Serial No. / Batch No."));
    assert.ok(overviewText.includes("SB-2026-77"));

    const woTabBtn = findElements(detailTree, (n) => n.type === "button" && textContent(n).includes("Work Orders"))[0];
    woTabBtn.props.onClick();
    drt.resetHookIndex();
    detailTree = DetailComp({ isOpen: true, salesOrderId: "so-1", onClose: () => { } });
    const woTabText = textContent(detailTree);
    assert.ok(woTabText.includes("WO-000002"));
    assert.ok(woTabText.includes("AHU-000001"));
    assert.equal(woTabText.includes("AHU No:"), false, "SalesOrderDetailModal Work Orders table must not display 'AHU No:' prefix");
    assert.equal(woTabText.split("Work Orders for Sales Order SO-000002").length - 1, 1, "Work Orders section must render once without duplicate block");
  });

  test("Requirement 3: Upload modal supports Other Documents, multiple files, mandatory Amendment Remarks, and Attachments section shows Latest vs Previous version history", async () => {
    const uploadCalls = [];
    const replaceCalls = [];
    const makeThreeLevelMocks = (rt) => {
      const base = buildCommonMocks(rt, {});
      const extra = {
        "../../../components/ui/Modal": { __esModule: true, default: ({ isOpen, children, title, footer }) => (isOpen ? rt.React.createElement("div", { "data-modal": title }, children, footer) : null) },
        "../../../components/ui/Button": { __esModule: true, default: ({ children, ...p }) => rt.React.createElement("button", p, children) },
        "../../../components/ui/Alert": { __esModule: true, default: ({ children, message }) => rt.React.createElement("div", {}, children || message) },
        "../../../components/ui/EmptyState": { __esModule: true, default: ({ title }) => rt.React.createElement("div", {}, title) },
        "../../../services/salesOrderService": { __esModule: true, downloadSalesOrderAttachment: () => { }, previewSalesOrderAttachment: () => { } },
        "../../../features/salesOrders/salesOrdersApi": {
          __esModule: true,
          useUploadSalesOrderAttachmentMutation: () => [
            (payload) => {
              uploadCalls.push(payload);
              return { unwrap: async () => ({ success: true }) };
            },
            { isLoading: false },
          ],
          useReplaceSalesOrderAttachmentMutation: () => [
            (payload) => {
              replaceCalls.push(payload);
              return { unwrap: async () => ({ success: true }) };
            },
            { isLoading: false },
          ],
          useDeleteSalesOrderAttachmentMutation: () => [async () => ({}), { isLoading: false }],
        },
        "./SalesOrderAttachmentUploadModal": { __esModule: true, default: () => null },
        "./SalesOrderAttachmentPreviewModal": { __esModule: true, default: () => null },
      };
      return (spec) => (spec in extra ? extra[spec] : base(spec));
    };

    const uploadFactory = await loadJsxComponent(
      "src/pages/sales-orders/components/SalesOrderAttachmentUploadModal.jsx",
      makeThreeLevelMocks
    );

    // 3A. Create mode with OTHER_DOCUMENTS & 2 files
    const urt = createHooksRuntime();
    const UploadComp = uploadFactory(urt);
    let uTree = UploadComp({ isOpen: true, salesOrderId: "so-5", salesOrderNo: "SO-000005", onClose: () => { }, onSuccess: () => { } });
    const otherBtn = findElements(uTree, (n) => n.type === "button" && textContent(n).includes("Other Documents"))[0];
    assert.ok(otherBtn, "Other Documents document type option must exist");
    otherBtn.props.onClick();
    urt.resetHookIndex();
    uTree = UploadComp({ isOpen: true, salesOrderId: "so-5", salesOrderNo: "SO-000005", onClose: () => { }, onSuccess: () => { } });

    const titleInput = findElements(uTree, (n) => n.type === "input" && n.props?.placeholder?.includes("Customer PO Copy"))[0];
    const descInput = findElements(uTree, (n) => n.type === "textarea" && n.props?.placeholder?.includes("review summary"))[0];
    const notesInput = findElements(uTree, (n) => n.type === "input" && n.props?.placeholder?.includes("Optional notes"))[0];
    const fileInput = findElements(uTree, (n) => n.type === "input" && n.props?.type === "file")[0];
    assert.ok(titleInput && descInput && notesInput, "Other Documents fields must render");
    assert.equal(fileInput.props.multiple, true, "File input in create mode must support multiple files");

    titleInput.props.onChange({ target: { value: "FAT Protocol" } });
    descInput.props.onChange({ target: { value: "Approved by QC" } });
    notesInput.props.onChange({ target: { value: "Rev 0" } });
    fileInput.props.onChange({
      target: {
        files: [
          { name: "doc1.pdf", type: "application/pdf", size: 1024 },
          { name: "doc2.png", type: "image/png", size: 2048 },
        ],
        value: "x",
      },
    });
    urt.resetHookIndex();
    uTree = UploadComp({ isOpen: true, salesOrderId: "so-5", salesOrderNo: "SO-000005", onClose: () => { }, onSuccess: () => { } });
    const uploadForm = findElements(uTree, (n) => n.type === "form")[0];
    await uploadForm.props.onSubmit({ preventDefault: () => { } });
    assert.equal(uploadCalls.length, 2, "Must upload both selected files");
    assert.equal(uploadCalls[0].formData.get("documentType"), "OTHER_DOCUMENTS");
    assert.equal(uploadCalls[0].formData.get("documentTitle"), "FAT Protocol (1)");
    assert.equal(uploadCalls[1].formData.get("documentTitle"), "FAT Protocol (2)");
    assert.equal(uploadCalls[0].formData.get("description"), "Approved by QC");

    // 3B. Amendment mode requires mandatory Amendment Remarks
    const art = createHooksRuntime();
    const AmendComp = uploadFactory(art);
    const existingAttachment = { _id: "att-1", documentType: "APPROVED_DRAWING", documentTitle: "GA Drawing", originalName: "ga_v1.pdf", version: 1 };
    let aTree = AmendComp({ isOpen: true, salesOrderId: "so-5", salesOrderNo: "SO-000005", existingAttachment, onClose: () => { }, onSuccess: () => { } });
    art.resetHookIndex();
    aTree = AmendComp({ isOpen: true, salesOrderId: "so-5", salesOrderNo: "SO-000005", existingAttachment, onClose: () => { }, onSuccess: () => { } });
    const amendFile = findElements(aTree, (n) => n.type === "input" && n.props?.type === "file")[0];
    amendFile.props.onChange({ target: { files: [{ name: "ga_v2.pdf", type: "application/pdf", size: 1500 }], value: "y" } });
    art.resetHookIndex();
    aTree = AmendComp({ isOpen: true, salesOrderId: "so-5", salesOrderNo: "SO-000005", existingAttachment, onClose: () => { }, onSuccess: () => { } });
    const amendForm1 = findElements(aTree, (n) => n.type === "form")[0];
    await amendForm1.props.onSubmit({ preventDefault: () => { } });
    assert.equal(replaceCalls.length, 0, "Amendment without Amendment Remarks must be blocked");
    art.resetHookIndex();
    aTree = AmendComp({ isOpen: true, salesOrderId: "so-5", salesOrderNo: "SO-000005", existingAttachment, onClose: () => { }, onSuccess: () => { } });
    assert.ok(textContent(aTree).includes("Amendment Remarks are required"));

    const remarksArea = findElements(aTree, (n) => n.type === "textarea")[0];
    remarksArea.props.onChange({ target: { value: "Updated motor rating" } });
    art.resetHookIndex();
    aTree = AmendComp({ isOpen: true, salesOrderId: "so-5", salesOrderNo: "SO-000005", existingAttachment, onClose: () => { }, onSuccess: () => { } });
    const amendForm2 = findElements(aTree, (n) => n.type === "form")[0];
    await amendForm2.props.onSubmit({ preventDefault: () => { } });
    assert.equal(replaceCalls.length, 1);
    assert.equal(replaceCalls[0].formData.get("amendmentRemarks"), "Updated motor rating");

    // 3C. Attachments section renders Latest badge, Amendment button, and Previous Version history
    const secFactory = await loadJsxComponent(
      "src/pages/sales-orders/components/SalesOrderAttachmentsSection.jsx",
      makeThreeLevelMocks
    );
    const srt = createHooksRuntime();
    const SecComp = secFactory(srt);
    const attachments = [
      {
        _id: "att-1",
        documentType: "OTHER_DOCUMENTS",
        documentTitle: "FAT Protocol",
        description: "Customer witnessed FAT",
        originalName: "fat_v2.pdf",
        fileSize: 2048,
        version: 2,
        amendmentRemarks: "Updated pressure drop values",
        uploadedAt: "2026-12-10T10:00:00Z",
        versionHistory: [
          {
            versionNumber: 1,
            documentTitle: "FAT Protocol Initial",
            documentType: "OTHER_DOCUMENTS",
            originalName: "fat_v1.pdf",
            amendmentRemarks: "Updated pressure drop values",
            uploadedAt: "2026-12-08T10:00:00Z",
          },
        ],
      },
    ];
    let secTree = SecComp({ salesOrderId: "so-5", salesOrderNo: "SO-000005", attachments, canManage: true });
    const secText = textContent(secTree);
    assert.ok(secText.includes("Other Documents"));
    assert.ok(secText.includes("Latest • v2"));
    assert.ok(secText.includes("Amendment #1"));
    const histBtn = findElements(secTree, (n) => n.type === "button" && textContent(n).includes("Amendment & Version History"))[0];
    histBtn.props.onClick();
    srt.resetHookIndex();
    secTree = SecComp({ salesOrderId: "so-5", salesOrderNo: "SO-000005", attachments, canManage: true });
    const openHistText = textContent(secTree);
    assert.ok(openHistText.includes("Previous Version"));
    assert.ok(openHistText.includes("fat_v1.pdf"));
    assert.ok(openHistText.includes("Updated pressure drop values"));
  });

  test("Requirement 4: Work Order modals support AHU No. Auto/Manual toggle, blank validation, and display alongside Work Order No.", async () => {
    const woPayloads = [];
    const ahuPreview = {
      success: true,
      salesOrder: { _id: "so-2", salesOrderNo: "SO-000002", customerPoNumber: "541654" },
      customerPoNumber: "541654",
      items: [
        { salesOrderItemId: "soi-1", description: "Sample AHU", itemCode: "AHU-1", orderedQuantity: 5, availableQuantity: 5, isAhu: true, uomCode: "Nos" },
      ],
    };

    const woCreateFactory = await loadJsxComponent(
      "src/pages/sales-orders/SalesOrderWorkOrderCreateModal.jsx",
      (rt) =>
        buildCommonMocks(rt, {
          "../../services/workOrderService": { __esModule: true, printWorkOrderPdf: () => { } },
          "../../features/workOrders/workOrdersApi": {
            __esModule: true,
            useGetWorkOrderSalesOrderPreviewQuery: () => ({ data: ahuPreview, isLoading: false, refetch: () => { } }),
            useCreateWorkOrderMutation: () => [
              (payload) => {
                woPayloads.push(payload);
                return { unwrap: async () => ({ success: true, workOrder: { _id: "wo-new", workOrderNo: "WO-000010", ahuNo: payload.ahuNo || "AHU-000001", ...payload } }) };
              },
              { isLoading: false },
            ],
          },
        })
    );

    const wrt = createHooksRuntime();
    const WoCreateComp = woCreateFactory(wrt);
    let tree = WoCreateComp({ isOpen: true, salesOrderId: "so-2", onClose: () => { }, onSuccess: () => { } });
    wrt.resetHookIndex();
    tree = WoCreateComp({ isOpen: true, salesOrderId: "so-2", onClose: () => { }, onSuccess: () => { } });
    assert.ok(textContent(tree).includes("AHU No. Assignment"));
    const manualBtn = findElements(tree, (n) => n.type === "button" && textContent(n).includes("Manual Entry"))[0];
    manualBtn.props.onClick();
    wrt.resetHookIndex();
    tree = WoCreateComp({ isOpen: true, salesOrderId: "so-2", onClose: () => { }, onSuccess: () => { } });
    const ahuInput = findElements(tree, (n) => n.type === "input" && n.props?.placeholder?.includes("AHU-2026-001"))[0];
    assert.ok(ahuInput, "Manual AHU No. input must render when Manual Entry is chosen");
    ahuInput.props.onChange({ target: { value: "ahu-man-101" } });
    wrt.resetHookIndex();
    tree = WoCreateComp({ isOpen: true, salesOrderId: "so-2", onClose: () => { }, onSuccess: () => { } });
    const createWoBtn = findElements(tree, (n) => n.type === "button" && typeof n.props?.onClick === "function" && textContent(n).includes("Generate Work Order"))[0];
    assert.ok(createWoBtn, "Generate Work Order submit button must render in modal footer");
    await createWoBtn.props.onClick({ preventDefault: () => { } });
    assert.equal(woPayloads.length, 1);
    assert.equal(woPayloads[0].ahuNoMode, "MANUAL");
    assert.equal(woPayloads[0].ahuNo, "AHU-MAN-101");
    wrt.resetHookIndex();
    tree = WoCreateComp({ isOpen: true, salesOrderId: "so-2", onClose: () => {}, onSuccess: () => {} });
    const createSuccessText = textContent(tree);
    assert.ok(createSuccessText.includes("AHU-MAN-101"), "Work Order creation summary must display entered AHU number");
    assert.equal(createSuccessText.includes("AHU No:"), false, "Work Order creation summary must not display 'AHU No:' prefix");

    // WorkOrderDetailModal displays Work Order No. and AHU No. together
    const woDetailFactory = await loadJsxComponent(
      "src/pages/work-orders/WorkOrderDetailModal.jsx",
      (rt) =>
        buildCommonMocks(rt, {
          "../../services/workOrderService": { __esModule: true, printWorkOrderPdf: () => { } },
          "../../services/certificateService": { __esModule: true, downloadCertificatePdf: () => { } },
          "../../context/AuthContext": { __esModule: true, useAuth: () => ({ user: { permissions: ["*"] }, hasPermission: () => true }) },
          "../../features/workOrders/workOrdersApi": {
            __esModule: true,
            useGetWorkOrderByIdQuery: () => ({
              data: {
                workOrder: {
                  _id: "wo-1",
                  workOrderNo: "WO-000002",
                  ahuNo: "AHU-000001",
                  source: "SALES_ORDER",
                  status: "DRAFT",
                  productionQuantity: 10,
                  salesOrder: { salesOrderNo: "SO-000002" },
                  items: [{ _id: "i1", description: "Sample AHU", productionQuantity: 10, uomCode: "Nos" }],
                },
              },
              isLoading: false,
            }),
            useGetWorkOrderAttachmentsQuery: () => ({ data: { attachments: [] } }),
          },
          "../../features/certificates/certificatesApi": {
            __esModule: true,
            useGetWorkOrderCertificatesQuery: () => ({ data: { certificates: [], count: 0 }, isLoading: false }),
          },
          "./WorkOrderEditModal": { __esModule: true, default: () => null },
          "./WorkOrderActionModal": { __esModule: true, default: () => null },
          "./components/WorkOrderAttachmentsSection": { __esModule: true, default: () => null },
          "../certificates/PreTestCertificateModal": { __esModule: true, default: () => null },
          "../certificates/PaoLeakTestCertificateModal": { __esModule: true, default: () => null },
          "../certificates/CoilTestCertificateModal": { __esModule: true, default: () => null },
          "../certificates/CertificateDetailModal": { __esModule: true, default: () => null },
          "../../constants/certificateTypes": { __esModule: true, getCoilWorkflowBadgeMeta: () => null },
          "../../services/workOrderService": { __esModule: true, printWorkOrderPdf: () => {}, downloadWorkOrderStickersPdf: () => {} },
        })
    );
    const wdrt = createHooksRuntime();
    const WoDetailComp = woDetailFactory(wdrt);
    const wdTree = WoDetailComp({ isOpen: true, workOrderId: "wo-1", onClose: () => { } });
    const wdText = textContent(wdTree);
    assert.ok(wdText.includes("WO-000002"));
    assert.ok(wdText.includes("AHU-000001"));
    assert.equal(wdText.includes("AHU No:"), false, "WorkOrderDetailModal must not display 'AHU No:' prefix");

    // WorkOrderList displays AHU number without 'AHU No:' prefix
    const woListFactory = await loadJsxComponent(
      "src/pages/work-orders/WorkOrderList.jsx",
      (rt) =>
        buildCommonMocks(rt, {
          "react-router-dom": { __esModule: true, useLocation: () => ({ state: null, search: "" }), useNavigate: () => () => {} },
          "../../services/workOrderService": { __esModule: true, printWorkOrderPdf: () => {} },
          "../../context/AuthContext": { __esModule: true, useAuth: () => ({ user: { permissions: ["*"] }, hasPermission: () => true }) },
          "../../features/salesOrders/salesOrdersApi": { __esModule: true, useGetSalesOrdersQuery: () => ({ data: { salesOrders: [] }, isLoading: false }) },
          "../../features/products/productsApi": { __esModule: true, useGetProductsQuery: () => ({ data: { items: [] }, isLoading: false }) },
          "../../features/masterData/masterDataApi": { __esModule: true, useGetPlantsQuery: () => ({ data: { plants: [] }, isLoading: false }) },
          "../../components/common/PageHeader": { __esModule: true, default: ({ title, actions }) => rt.React.createElement("div", {}, title, actions) },
          "../../components/common/DataTable": {
            __esModule: true,
            default: ({ columns = [], data = [] }) =>
              rt.React.createElement(
                "div",
                {},
                data.map((row) =>
                  rt.React.createElement(
                    "div",
                    { key: row._id },
                    columns.map((col) => (col.render ? col.render(row[col.key], row) : row[col.key]))
                  )
                )
              ),
          },
          "../../features/workOrders/workOrdersApi": {
            __esModule: true,
            useGetWorkOrdersQuery: () => ({
              data: {
                workOrders: [
                  {
                    _id: "wo-1",
                    workOrderNo: "WO-000002",
                    ahuNo: "AHU-000001",
                    source: "SALES_ORDER",
                    status: "DRAFT",
                    productionQuantity: 10,
                    salesOrder: { salesOrderNo: "SO-000002" },
                  },
                ],
              },
              isLoading: false,
              refetch: () => {},
            }),
          },
          "./WorkOrderCreateModal": { __esModule: true, default: () => null },
          "./WorkOrderEditModal": { __esModule: true, default: () => null },
          "./WorkOrderDetailModal": { __esModule: true, default: () => null },
          "./WorkOrderActionModal": { __esModule: true, default: () => null },
          "./MaterialIssueModal": { __esModule: true, default: () => null },
          "./ProductionExecutionModal": { __esModule: true, default: () => null },
          "./FilterBarcodeScannerModal": { __esModule: true, default: () => null },
        })
    );
    const wlrt = createHooksRuntime();
    const WoListComp = woListFactory(wlrt);
    const wlTree = WoListComp({});
    const wlText = textContent(wlTree);
    assert.ok(wlText.includes("WO-000002"));
    assert.ok(wlText.includes("AHU-000001"));
    assert.equal(wlText.includes("AHU No:"), false, "WorkOrderList must not display 'AHU No:' prefix");
  });
});
