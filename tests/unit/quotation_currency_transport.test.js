import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";
import {
  resolveQuotationCurrency,
  formatQuotationAmount,
  resolveModeOfTransportDisplay,
  buildTransportModeOptions,
  isDomesticQuotation,
  isGstApplicableForQuotation,
  roundToTwoDecimals,
} from "../../src/utils/quotationCurrency.js";
import {
  TAB_MODE_OF_TRANSPORT,
  TERM_TYPE_LIST,
  normalizeTermType,
  groupActiveTermsByType,
} from "../../src/pages/terms/termConstants.js";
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

  const React = {
    createElement(type, props, ...children) {
      const flatChildren = children.length <= 1 ? children[0] : children;
      const mergedProps = { ...(props || {}), children: flatChildren };
      if (typeof type === "function") return type(mergedProps);
      return { type, props: mergedProps };
    },
  };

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
      deps.map((d) => (d && typeof d === "object" ? d._id || "obj" : d))
    );
    if (effectDeps[idx] !== key) {
      effectDeps[idx] = key;
      fn();
    }
  };

  const useMemo = (fn) => fn();

  React.useState = useState;
  React.useEffect = useEffect;
  React.useMemo = useMemo;

  return {
    React,
    useState,
    useEffect,
    useMemo,
    resetHookCursor: () => {
      hookIdx = 0;
    },
  };
}

function makeUiStubs(React) {
  const mk = (tag) => (props) => React.createElement(tag, props, props?.children);
  const noopProxy = new Proxy(
    {},
    {
      get: (_t, prop) => (prop === "__esModule" ? true : mk("span")),
    }
  );
  return { mk, noopProxy };
}

const SAMPLE_TERMS = [
  { _id: "tm-road", termType: "MODE_OF_TRANSPORT", termName: "Road Transport", termCode: "ROAD", isActive: true, status: "active" },
  { _id: "tm-air", termType: "MODE_OF_TRANSPORT", termName: "Air Transport", termCode: "AIR", isActive: true, status: "active" },
  { _id: "tm-sea", termType: "MODE_OF_TRANSPORT", termName: "Sea Transport", termCode: "SEA", isActive: true, status: "active" },
  { _id: "tm-rail-inactive", termType: "MODE_OF_TRANSPORT", termName: "Rail Freight", termCode: "RAIL", isActive: false, status: "inactive" },
];

describe("Term Master Mode of Transport & Quotation Currency (Frontend)", () => {
  test("termConstants exposes MODE_OF_TRANSPORT and excludes inactive transport modes from active list", () => {
    assert.ok(TERM_TYPE_LIST.some((t) => t.value === TAB_MODE_OF_TRANSPORT));
    assert.equal(normalizeTermType("Mode of Transport"), TAB_MODE_OF_TRANSPORT);
    const grouped = groupActiveTermsByType({ terms: SAMPLE_TERMS });
    assert.deepEqual(
      grouped.transportModeTermsList.map((t) => t.termCode),
      ["ROAD", "AIR", "SEA"]
    );
  });

  test("TermFormModal validates Transport Name + Code and creates MODE_OF_TRANSPORT payload", async () => {
    let createdPayload = null;
    const loader = await loadJsxComponent("src/pages/terms/TermFormModal.jsx", (rt) => {
      const { React } = rt;
      const { mk } = makeUiStubs(React);
      return (spec) => {
        if (spec === "react") {
          return {
            default: React,
            __esModule: true,
            useState: rt.useState,
            useEffect: rt.useEffect,
          };
        }
        if (spec.endsWith("masterDataApi")) {
          return {
            useCreateTermMutation: () => [
              (payload) => {
                createdPayload = payload;
                return { unwrap: async () => ({ success: true, term: payload }) };
              },
            ],
            useUpdateTermMutation: () => [() => ({ unwrap: async () => ({}) })],
          };
        }
        if (spec.endsWith("termConstants")) {
          return {
            TAB_DELIVERY: "DELIVERY",
            TAB_MODE_OF_TRANSPORT,
            TERM_TYPE_LIST,
            getTermTypeMeta: (t) => TERM_TYPE_LIST.find((x) => x.value === t) || TERM_TYPE_LIST[0],
            normalizeTermType,
          };
        }
        if (spec.includes("FormField")) {
          return {
            FormField: mk("div"),
            Input: mk("input"),
            Select: mk("select"),
          };
        }
        if (spec.includes("Modal") || spec.includes("Button") || spec.includes("Alert")) return mk("div");
        throw new Error(`Unexpected import: ${spec}`);
      };
    });

    const rt = createHooksRuntime();
    const Comp = loader(rt);
    const render = () => {
      rt.resetHookCursor();
      return Comp({
        term: null,
        defaultTermType: TAB_MODE_OF_TRANSPORT,
        isOpen: true,
        onClose: () => {},
        onSuccess: () => {},
      });
    };

    let tree = render();
    const txt = textContent(tree);
    assert.ok(txt.includes("Mode of Transport"));

    const inputs = findElements(tree, (n) => n.type === "input");
    const nameInput = inputs.find((n) => n.props?.name === "termName");
    const codeInput = inputs.find((n) => n.props?.name === "termCode");
    assert.ok(nameInput && codeInput, "Transport Name and Transport Code inputs must render");

    nameInput.props.onChange({ target: { name: "termName", value: "Custom Express" } });
    codeInput.props.onChange({ target: { name: "termCode", value: "express" } });

    tree = render();
    const form = findElements(tree, (n) => n.type === "form")[0];
    await form.props.onSubmit({ preventDefault: () => {} });

    assert.equal(createdPayload.termType, "MODE_OF_TRANSPORT");
    assert.equal(createdPayload.termName, "Custom Express");
    assert.equal(createdPayload.termCode, "EXPRESS");
  });

  test("resolveQuotationCurrency & buildTransportModeOptions handle symbol switch and preserve inactive historical transport mode", () => {
    assert.equal(formatQuotationAmount(25000, { quotationType: "domestic" }), "₹25,000.00");
    assert.equal(formatQuotationAmount(25000, { quotationType: "export", currency: "INR" }), "$25,000.00");
    assert.deepEqual(resolveQuotationCurrency("export"), { code: "USD", symbol: "$" });

    const activeOnly = groupActiveTermsByType({ terms: SAMPLE_TERMS }).transportModeTermsList;
    const { options, selectedValue } = buildTransportModeOptions(activeOnly, {
      modeOfTransportTerm: "tm-rail-inactive",
      modeOfTransportCode: "RAIL",
      modeOfTransportName: "Rail Freight",
    });
    assert.equal(selectedValue, "tm-rail-inactive");
    const preserved = options.find((o) => o.value === "tm-rail-inactive");
    assert.ok(preserved && preserved.isInactive === true && preserved.termCode === "RAIL");
    assert.equal(resolveModeOfTransportDisplay({ modeOfTransportCode: "SEA" }), "SEA");
  });

  test("QuotationFormModal loads active Term Master codes dynamically, switches Domestic <-> Export without altering numbers, and submits ref + snapshot", async () => {
    let submittedPayload = null;
    const loader = await loadJsxComponent("src/pages/quotations/QuotationFormModal.jsx", (rt) => {
      const { React } = rt;
      const { mk, noopProxy } = makeUiStubs(React);
      return (spec) => {
        if (spec === "react") {
          return {
            default: React,
            __esModule: true,
            useState: rt.useState,
            useEffect: rt.useEffect,
            useMemo: rt.useMemo,
          };
        }
        if (spec.endsWith("quotationsApi")) {
          return {
            useCreateQuotationMutation: () => [
              (payload) => {
                submittedPayload = payload;
                return { unwrap: async () => ({ success: true, quotation: { _id: "q1" } }) };
              },
              { isLoading: false },
            ],
            useUpdateQuotationMutation: () => [() => ({ unwrap: async () => ({ success: true }) }), { isLoading: false }],
            useAddQuotationItemMutation: () => [() => ({ unwrap: async () => ({}) })],
            useUpdateQuotationItemMutation: () => [() => ({ unwrap: async () => ({}) })],
            useDeleteQuotationItemMutation: () => [() => ({ unwrap: async () => ({}) })],
            useGetQuotationByIdQuery: () => ({ data: null, isLoading: false }),
            useGetQuotationsQuery: () => ({ data: { quotations: [] }, isLoading: false }),
          };
        }
        if (spec.endsWith("masterDataApi")) {
          return {
            useLazyGetClientsQuery: () => [() => ({ unwrap: async () => ({ clients: [] }) })],
            useGetUOMsQuery: () => ({ data: { uoms: [{ _id: "u1", uomCode: "NOS" }] }, isLoading: false }),
            useGetTermsQuery: () => ({ data: { terms: SAMPLE_TERMS }, isLoading: false }),
          };
        }
        if (spec.endsWith("requirementsApi")) {
          return {
            useGetRequirementsQuery: () => ({
              data: { requirements: [{ _id: "r1", requirementNo: "REQ-1", client: { _id: "c1", companyName: "Acme" }, type: "product", items: [] }] },
              isLoading: false,
            }),
          };
        }
        if (spec.endsWith("productsApi")) {
          return {
            useGetProductsQuery: () => ({
              data: { items: [{ _id: "i1", itemName: "HEPA Filter", itemCode: "HF-1", hsnCode: "8421", unitPrice: 1000 }] },
              isLoading: false,
            }),
            useGetItemFilterOptionsQuery: () => ({ data: { filterOptions: {} } }),
            useGetCoilTypesQuery: () => ({ data: { coilTypes: [] } }),
            useLazyGetCoilsByParentQuery: () => [() => ({ unwrap: async () => ({ coils: [] }) })],
          };
        }
        if (spec.endsWith("ahuApi")) {
          return {
            useGetAhuMetaQuery: () => ({ data: {} }),
            useGetAhusQuery: () => ({ data: { ahus: [] }, isLoading: false }),
            useLazyGetAhuByIdQuery: () => [() => ({ unwrap: async () => ({}) })],
          };
        }
        if (spec.endsWith("ahuConstants")) {
          return {
            AHU_TYPE_OPTIONS: [],
            AHU_CONSTRUCTION_TYPE_OPTIONS: [],
            AHU_INSULATION_TYPE_OPTIONS: [],
            getOptionLabel: (_opts, v) => v || "",
            formatSkinSpecLabel: () => "",
            getCoilDisplayLabel: () => "",
          };
        }
        if (spec.endsWith("employeesApi")) {
          return { useGetEmployeesQuery: () => ({ data: { employees: [] }, isLoading: false }) };
        }
        if (spec.endsWith("termConstants")) {
          return {
            formatMasterTermValue: () => "",
            findMatchingMasterTermValue: () => "",
            groupActiveTermsByType,
          };
        }
        if (spec.endsWith("filterCfmHelper")) {
          return { calculateOuterFilterCfm: () => null, resolveOuterFilterSize: () => ({}) };
        }
        if (spec.endsWith("quotationCurrency")) {
          return {
            resolveQuotationCurrency,
            formatQuotationAmount,
            resolveModeOfTransportDisplay,
            buildTransportModeOptions,
            isDomesticQuotation,
            isGstApplicableForQuotation,
            roundToTwoDecimals,
          };
        }
        if (spec.includes("FormField")) {
          return { Input: mk("input"), Select: mk("select"), AsyncSelect: mk("async-select") };
        }
        if (spec.includes("SparePartQuotationSection")) {
          return {
            __esModule: true,
            default: () => null,
            createEmptySparePartLine: (opts = {}) => ({ itemType: "SPARE_PART", rawMaterial: "", quantity: 1, unitPrice: 0, ...opts }),
          };
        }
        if (spec.includes("ServiceQuotationSection")) {
          return {
            __esModule: true,
            default: () => null,
            createEmptyServiceLine: () => ({ itemType: "SERVICE", description: "", unitPrice: 0, quantity: 1 }),
          };
        }
        if (spec.includes("Modal") || spec.includes("ConfirmDialog") || spec.includes("Button") || spec.includes("Alert")) return mk("div");
        if (spec.includes("QuotationRateSuggestion") || spec.includes("DrawingSelector")) return mk("div");
        if (spec === "lucide-react") return noopProxy;
        throw new Error(`Unexpected import: ${spec}`);
      };
    });

    const rt = createHooksRuntime();
    const Comp = loader(rt);
    const props = {
      isOpen: true,
      onClose: () => {},
      onSuccess: () => {},
      quotation: null,
      initialRequirement: { _id: "r1", client: { _id: "c1", companyName: "Acme", clientCode: "AC1" }, items: [] },
    };

    const render = () => {
      rt.resetHookCursor();
      return Comp(props);
    };

    let tree = render();
    const domText = textContent(tree);
    assert.ok(domText.includes("Rate / Unit (₹) *"));
    assert.ok(!domText.includes("Mode of Transport"), "Mode of Transport must be hidden for Domestic quotations");

    const rateInput = findElements(tree, (n) => n.type === "input").find(
      (n) => n.props?.placeholder === "0.00" && n.props?.step === "any"
    );
    rateInput.props.onChange({ target: { value: "1500" } });

    tree = render();
    assert.ok(textContent(tree).includes("₹1,500.00"));

    // Verify Domestic form has no Mode of Transport dropdown
    const domTransportSelect = findElements(tree, (n) => n.type === "select").find((s) =>
      findElements(s, (o) => o.type === "option").some((o) => o.props?.value === "tm-sea")
    );
    assert.equal(domTransportSelect, undefined);

    // Switch Quotation Type Domestic -> Export: currency becomes $ and Mode of Transport appears
    const typeSelect = findElements(tree, (n) => n.type === "select").find((n) => n.props?.value === "domestic");
    typeSelect.props.onChange({ target: { value: "export" } });

    tree = render();
    const exportText = textContent(tree);
    assert.ok(exportText.includes("Rate / Unit ($) *"));
    assert.ok(exportText.includes("$1,500.00"));
    assert.ok(!exportText.includes("₹1,500.00"));
    assert.ok(exportText.includes("Mode of Transport"), "Mode of Transport must appear for Export quotations");

    // Dynamic Mode of Transport dropdown must list ONLY active master options (tm-road, tm-air, tm-sea) and exclude tm-rail-inactive
    const transportSelect = findElements(tree, (n) => n.type === "select").find((s) =>
      findElements(s, (o) => o.type === "option").some((o) => o.props?.value === "tm-sea")
    );
    assert.ok(transportSelect, "Dynamic Mode of Transport select must render for Export");
    const optValues = findElements(transportSelect, (o) => o.type === "option").map((o) => o.props?.value);
    assert.deepEqual(optValues, ["", "tm-road", "tm-air", "tm-sea"]);
    const seaOptText = textContent(
      findElements(transportSelect, (o) => o.type === "option").find((o) => o.props?.value === "tm-sea")
    );
    assert.ok(seaOptText.includes("SEA"), "Option must display Transport Code");
    transportSelect.props.onChange({ target: { value: "tm-sea" } });

    // Switch Export -> Domestic hides dropdown while keeping state intact, then switch Domestic -> Export restores SEA
    tree = render();
    const typeSelectExport = findElements(tree, (n) => n.type === "select").find((n) => n.props?.value === "export");
    typeSelectExport.props.onChange({ target: { value: "domestic" } });

    tree = render();
    assert.ok(!textContent(tree).includes("Mode of Transport"), "Switching Export -> Domestic must hide Mode of Transport");

    // Verify submitting while Domestic omits modeOfTransport* so historical data is never overwritten
    const formDom = findElements(tree, (n) => n.type === "form")[0];
    await formDom.props.onSubmit({ preventDefault: () => {} });
    assert.equal("modeOfTransportTerm" in submittedPayload, false);
    assert.equal("modeOfTransportCode" in submittedPayload, false);

    // Switch back to Export -> selection is still preserved and submitted!
    const typeSelectDomAgain = findElements(tree, (n) => n.type === "select").find((n) => n.props?.value === "domestic");
    typeSelectDomAgain.props.onChange({ target: { value: "export" } });
    tree = render();
    const restoredTransportSelect = findElements(tree, (n) => n.type === "select").find((s) =>
      findElements(s, (o) => o.type === "option").some((o) => o.props?.value === "tm-sea")
    );
    assert.equal(restoredTransportSelect.props.value, "tm-sea");

    const form = findElements(tree, (n) => n.type === "form")[0];
    await form.props.onSubmit({ preventDefault: () => {} });

    assert.equal(submittedPayload.quotationType, "export");
    assert.equal(submittedPayload.currency, "USD");
    assert.equal(submittedPayload.modeOfTransportTerm, "tm-sea");
    assert.equal(submittedPayload.modeOfTransportCode, "SEA");
    assert.equal(submittedPayload.modeOfTransportName, "Sea Transport");
    assert.equal(submittedPayload.items[0].unitPrice, 1500);
  });

  test("QuotationDetailModal hides Mode of Transport for Domestic and displays Transport Code + $ for Export", async () => {
    let mockedType = "export";
    const loader = await loadJsxComponent("src/pages/quotations/QuotationDetailModal.jsx", (rt) => {
      const { React } = rt;
      const { mk, noopProxy } = makeUiStubs(React);
      return (spec) => {
        if (spec === "react") {
          return {
            default: React,
            __esModule: true,
            useState: rt.useState,
            useEffect: rt.useEffect,
            useMemo: rt.useMemo,
          };
        }
        if (spec.endsWith("quotationService")) return { printQuotationPdf: () => {} };
        if (spec.endsWith("quotationsApi")) {
          return {
            useGetQuotationByIdQuery: () => ({
              data: {
                quotation: {
                  _id: "q-exp-1",
                  quotationNo: "QT-000099",
                  quotationType: mockedType,
                  quotationCategory: "product",
                  currency: "INR",
                  modeOfTransportTerm: { _id: "tm-air", termName: "Air Transport", termCode: "AIR" },
                  modeOfTransportCode: "AIR",
                  modeOfTransportName: "Air Transport",
                  subtotal: 10000,
                  taxableAmount: 10000,
                  taxName: "GST",
                  taxRate: 18,
                  taxAmount: 1800,
                  grandTotal: 11800,
                  status: "draft",
                  amendmentCount: 0,
                },
                items: [{ _id: "qi1", description: "HEPA Filter", quantity: 2, unitPrice: 5000, lineTotal: 10000 }],
                terms: [],
              },
              isLoading: false,
              error: null,
              refetch: () => {},
            }),
            useGetQuotationReferencesQuery: () => ({ data: { references: { amendments: [] } }, isLoading: false }),
            useReleaseQuotationMutation: () => [() => ({ unwrap: async () => ({}) }), { isLoading: false }],
          };
        }
        if (spec.endsWith("filterCfmHelper")) {
          return { calculateOuterFilterCfm: () => null, resolveOuterFilterSize: () => ({}) };
        }
        if (spec.endsWith("quotationCurrency")) {
          return {
            resolveQuotationCurrency,
            resolveModeOfTransportDisplay,
            isDomesticQuotation,
            isGstApplicableForQuotation,
            roundToTwoDecimals,
          };
        }
        if (spec.includes("Modal") || spec.includes("Button") || spec.includes("Alert") || spec.includes("StatusBadge")) {
          return mk("div");
        }
        if (spec === "lucide-react") return noopProxy;
        throw new Error(`Unexpected import: ${spec}`);
      };
    });

    const rt = createHooksRuntime();
    const Comp = loader(rt);
    rt.resetHookCursor();
    const exportTree = Comp({
      isOpen: true,
      onClose: () => {},
      quotation: { _id: "q-exp-1", quotationNo: "QT-000099" },
      canEdit: true,
      canAmend: true,
    });

    const exportTxt = textContent(exportTree);
    assert.ok(exportTxt.includes("Currency: USD"));
    assert.ok(exportTxt.includes("Unit Rate ($)"));
    assert.ok(exportTxt.includes("$10,000.00"));
    assert.ok(!exportTxt.includes("1,800"), "Export detail view must not add GST charge");
    assert.ok(exportTxt.includes("Mode of Transport: AIR"));

    // Domestic view must hide Mode of Transport even if historical field exists on quotation
    mockedType = "domestic";
    const rtDom = createHooksRuntime();
    const CompDom = loader(rtDom);
    rtDom.resetHookCursor();
    const domTree = CompDom({
      isOpen: true,
      onClose: () => {},
      quotation: { _id: "q-exp-1", quotationNo: "QT-000099" },
      canEdit: true,
      canAmend: true,
    });
    const domTxt = textContent(domTree);
    assert.ok(domTxt.includes("Currency: INR"));
    assert.ok(domTxt.includes("₹11,800.00"));
    assert.ok(!domTxt.includes("Mode of Transport"), "Domestic detail view must not display Mode of Transport");
  });

  test("QuotationAmendmentModal preserves inactive historical transport mode and updates from active Term Master options", async () => {
    let amendPayload = null;
    const loader = await loadJsxComponent("src/pages/quotations/QuotationAmendmentModal.jsx", (rt) => {
      const { React } = rt;
      const { mk, noopProxy } = makeUiStubs(React);
      return (spec) => {
        if (spec === "react") {
          return {
            default: React,
            __esModule: true,
            useState: rt.useState,
            useEffect: rt.useEffect,
          };
        }
        if (spec.endsWith("quotationsApi")) {
          return {
            useGetQuotationAmendmentsQuery: () => ({ data: { amendments: [] }, isLoading: false }),
            useCreateQuotationAmendmentMutation: () => [
              ({ data }) => {
                amendPayload = data;
                return { unwrap: async () => ({ success: true, amendment: {} }) };
              },
              { isLoading: false },
            ],
          };
        }
        if (spec.endsWith("masterDataApi")) {
          return {
            useGetTermsQuery: () => ({ data: { terms: SAMPLE_TERMS }, isLoading: false }),
          };
        }
        if (spec.endsWith("termConstants")) {
          return { groupActiveTermsByType };
        }
        if (spec.endsWith("quotationCurrency")) {
          return {
            resolveQuotationCurrency,
            buildTransportModeOptions,
            isDomesticQuotation,
            isGstApplicableForQuotation,
            roundToTwoDecimals,
          };
        }
        if (spec.includes("FormField")) return { Input: mk("input"), Select: mk("select") };
        if (spec.includes("Modal") || spec.includes("Button") || spec.includes("Alert")) return mk("div");
        if (spec === "lucide-react") return noopProxy;
        throw new Error(`Unexpected import: ${spec}`);
      };
    });

    const rt = createHooksRuntime();
    const Comp = loader(rt);
    const quotation = {
      _id: "q-exp-2",
      quotationNo: "QT-000100",
      quotationType: "export",
      subtotal: 10000,
      discountRate: 10,
      pfAmount: 200,
      freightAmount: 300,
      taxRate: 18,
      modeOfTransportTerm: "tm-rail-inactive",
      modeOfTransportCode: "RAIL",
      modeOfTransportName: "Rail Freight",
    };

    const render = () => {
      rt.resetHookCursor();
      return Comp({ isOpen: true, onClose: () => {}, onSuccess: () => {}, quotation });
    };

    let tree = render();
    const txt = textContent(tree);
    assert.ok(txt.includes("P&F Amount ($)"));
    assert.ok(txt.includes("RAIL"));

    const transportSelect = findElements(tree, (n) => n.type === "select").find(
      (s) => s.props?.value === "tm-rail-inactive"
    );
    assert.ok(transportSelect, "Amendment modal must preserve inactive previously selected transport mode");

    const reasonInput = findElements(tree, (n) => n.type === "input").find((n) => n.props?.required);
    reasonInput.props.onChange({ target: { value: "Switch transport to AIR" } });
    transportSelect.props.onChange({ target: { value: "tm-air" } });

    tree = render();
    const form = findElements(tree, (n) => n.type === "form")[0];
    await form.props.onSubmit({ preventDefault: () => {} });

    assert.equal(amendPayload.headerUpdates.modeOfTransportTerm, "tm-air");
    assert.equal(amendPayload.headerUpdates.modeOfTransportCode, "AIR");
    assert.equal(amendPayload.headerUpdates.modeOfTransportName, "Air Transport");
  });

  test("compareQuotationWithSalesOrder formats Export quotation values with $ instead of ₹", () => {
    const res = compareQuotationWithSalesOrder(
      { _id: "q1", quotationType: "export", grandTotal: 5000 },
      [{ _id: "qi1", description: "Filter", quantity: 1, unitPrice: 5000, lineTotal: 5000 }],
      { grandTotal: 6000, items: [{ description: "Filter", quantity: 1, unitPrice: 6000, lineTotal: 6000 }] }
    );
    assert.equal(res.changes.find((c) => c.field === "grandTotal").quotationValue, "$5,000.00");
  });
});
