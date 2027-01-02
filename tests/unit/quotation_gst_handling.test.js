import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";
import {
  resolveQuotationCurrency,
  buildTransportModeOptions,
  resolveModeOfTransportDisplay,
  isDomesticQuotation,
  isGstApplicableForQuotation,
  roundToTwoDecimals,
} from "../../src/utils/quotationCurrency.js";
import { groupActiveTermsByType } from "../../src/pages/terms/termConstants.js";
import * as ahuConstants from "../../src/pages/ahu/ahuConstants.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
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
      if (typeof type === "function") return type(merged);
      return { type, props: merged };
    },
    useState: (init) => {
      const i = idx++;
      if (!(i in states)) states[i] = typeof init === "function" ? init() : init;
      return [states[i], (next) => { states[i] = typeof next === "function" ? next(states[i]) : next; }];
    },
    useEffect: (fn, deps = []) => {
      const i = idx++;
      const key = JSON.stringify(deps.map((d) => (d && typeof d === "object" ? JSON.stringify(d) : d)));
      if (effectDeps[i] !== key) {
        effectDeps[i] = key;
        fn();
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
    return [textContent(node.props.children), textContent(node.props.footer), node.props.message || ""]
      .filter(Boolean)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
  }
  return "";
}

const iconStub = new Proxy({}, {
  get(_t, prop) {
    return (props) => ({ type: "svg", props: { "data-icon": String(prop), ...(props || {}) } });
  },
});

async function compileJsx(relPath, customRequire) {
  const src = fs.readFileSync(path.join(FRONTEND_ROOT, relPath), "utf8");
  const { code } = await transform(src, {
    loader: "jsx",
    format: "cjs",
    jsx: "transform",
    jsxFactory: "React.createElement",
    jsxFragment: "React.Fragment",
  });
  const mod = { exports: {} };
  const fn = new Function("require", "module", "exports", code);
  fn(customRequire, mod, mod.exports);
  return mod.exports.default || mod.exports;
}

function createFormModalRequire(
  hooks,
  {
    getQuotationByIdResult = { data: undefined, isLoading: false },
    onCreate = () => ({ unwrap: async () => ({ success: true, quotation: { _id: "new-q" } }) }),
    onUpdate = () => ({ unwrap: async () => ({ success: true }) }),
    requirements = [],
  } = {}
) {
  return (id) => {
    if (id === "react") return { ...hooks.React, default: hooks.React };
    if (id === "lucide-react") return iconStub;
    if (id.endsWith("quotationsApi")) {
      return {
        useCreateQuotationMutation: () => [onCreate, { isLoading: false }],
        useUpdateQuotationMutation: () => [onUpdate, { isLoading: false }],
        useAddQuotationItemMutation: () => [() => ({ unwrap: async () => ({}) })],
        useUpdateQuotationItemMutation: () => [() => ({ unwrap: async () => ({}) })],
        useDeleteQuotationItemMutation: () => [() => ({ unwrap: async () => ({}) })],
        useGetQuotationByIdQuery: () => getQuotationByIdResult,
        useGetQuotationsQuery: () => ({ data: { quotations: [] }, isLoading: false }),
      };
    }
    if (id.endsWith("masterDataApi")) {
      return {
        useLazyGetClientsQuery: () => [() => ({ unwrap: async () => ({ clients: [] }) })],
        useGetUOMsQuery: () => ({ data: { uoms: [{ _id: "u1", uomCode: "NOS" }] }, isLoading: false }),
        useGetTermsQuery: () => ({ data: { terms: [] }, isLoading: false }),
      };
    }
    if (id.endsWith("termConstants")) {
      return { formatMasterTermValue: () => "", findMatchingMasterTermValue: () => "", groupActiveTermsByType };
    }
    if (id.endsWith("filterCfmHelper")) {
      return { calculateOuterFilterCfm: () => null, resolveOuterFilterSize: () => ({}) };
    }
    if (id.endsWith("ahuConstants")) return ahuConstants;
    if (id.endsWith("requirementsApi")) {
      return { useGetRequirementsQuery: () => ({ data: { requirements }, isLoading: false }) };
    }
    if (id.endsWith("productsApi")) {
      return {
        useGetProductsQuery: () => ({ data: { items: [] }, isLoading: false }),
        useGetItemFilterOptionsQuery: () => ({ data: { filterOptions: { grades: [], constructionTypes: ["BOX", "FLANGE"], mocOptions: [], temperatureOptions: [] } } }),
        useGetCoilTypesQuery: () => ({ data: { coilTypes: [] } }),
        useLazyGetCoilsByParentQuery: () => [() => ({ unwrap: async () => ({ coils: [] }) })],
      };
    }
    if (id.endsWith("ahuApi")) {
      return {
        useGetAhuMetaQuery: () => ({ data: {} }),
        useGetAhusQuery: () => ({ data: { ahus: [] }, isLoading: false }),
        useLazyGetAhuByIdQuery: () => [() => ({ unwrap: async () => ({}) })],
      };
    }
    if (id.endsWith("employeesApi")) {
      return { useGetEmployeesQuery: () => ({ data: { employees: [] }, isLoading: false }) };
    }
    if (id.endsWith("quotationCurrency")) {
      return {
        resolveQuotationCurrency,
        buildTransportModeOptions,
        isDomesticQuotation,
        isGstApplicableForQuotation,
        roundToTwoDecimals,
      };
    }
    if (id.includes("FormField")) {
      return {
        Input: (p) => hooks.React.createElement("input", p),
        Select: ({ children, ...p }) => hooks.React.createElement("select", p, children),
        AsyncSelect: (p) => hooks.React.createElement("input", p),
      };
    }
    if (id.includes("SparePartQuotationSection")) {
      return {
        __esModule: true,
        default: () => null,
        createEmptySparePartLine: (opts = {}) => ({ itemType: "SPARE_PART", rawMaterial: "", quantity: 1, unitPrice: 0, ...opts }),
      };
    }
    if (id.includes("ServiceQuotationSection")) {
      return {
        __esModule: true,
        default: () => null,
        createEmptyServiceLine: () => ({ itemType: "SERVICE", description: "", unitPrice: 0, quantity: 1 }),
      };
    }
    if (id.includes("ConfirmDialog")) {
      return ({ isOpen, children, ...p }) => (isOpen ? hooks.React.createElement("div", p, children) : null);
    }
    if (id.includes("Modal") || id.includes("Button") || id.includes("Alert") || id.includes("QuotationRateSuggestion") || id.includes("DrawingSelector")) {
      return ({ children, ...p }) => hooks.React.createElement("div", p, children);
    }
    throw new Error(`Unexpected import: ${id}`);
  };
}

describe("Domestic GST Default 18% & Export GST Hiding - Frontend", () => {
  test("QuotationFormModal shows GST (18% default) for Domestic, hides GST for Export, preserves/restores rates on switch, and preserves saved Edit data", async () => {
    const hooks = createHooks();
    let submittedPayload = null;
    const savedDomQuote5Pct = {
      _id: "q-dom-5",
      quotationNo: "QT-000050",
      quotationType: "domestic",
      currency: "INR",
      client: { _id: "c1", companyName: "Acme India", clientCode: "AC1" },
      requirement: { _id: "r1", requirementNo: "ENQ-1" },
      taxName: "GST",
      taxRate: 5,
      pfAmount: 0,
      freightAmount: 0,
      discountAmount: 0,
    };

    const QuotationFormModal = await compileJsx(
      "src/pages/quotations/QuotationFormModal.jsx",
      createFormModalRequire(hooks, {
        onCreate: (data) => {
          submittedPayload = data;
          return { unwrap: async () => ({ success: true, quotation: { _id: "new-q" } }) };
        },
        requirements: [{ _id: "r1", client: { _id: "c1", companyName: "Acme India", clientCode: "AC1" }, items: [] }],
      })
    );

    const renderCreate = () => {
      hooks.reset();
      return QuotationFormModal({
        isOpen: true,
        onClose: () => {},
        onSuccess: () => {},
        quotation: null,
        initialRequirement: { _id: "r1", client: { _id: "c1", companyName: "Acme India", clientCode: "AC1" }, items: [] },
      });
    };

    // 1. Domestic quotation shows GST section and defaults to 18%
    let tree = renderCreate();
    let txt = textContent(tree);
    assert.ok(txt.includes("Tax Name"));
    assert.ok(txt.includes("Tax Rate (%)"));
    assert.match(txt, /Tax Amount \(\s*18\s*%\):\s*₹\s*0\.00/);

    // Enter unitPrice 10,000 on Domestic -> 18% GST = ₹1,800.00, Grand Total = ₹11,800.00
    const priceInput = collectNodes(tree, (n) => n.type === "input" && n.props?.placeholder === "0.00" && n.props?.step === "any")[0];
    priceInput.props.onChange({ target: { value: "10000" } });
    tree = renderCreate();
    txt = textContent(tree);
    assert.match(txt, /Tax Amount \(\s*18\s*%\):\s*₹\s*1,800\.00/);
    assert.match(txt, /Grand Total:\s*₹\s*11,800\.00/);

    // 2. Change Domestic GST dynamically (5%, 12%, 28%, 0%) and then leave at 5%
    for (const [rateStr, expTaxRegex, expGrandRegex] of [
      ["12", /Tax Amount \(\s*12\s*%\):\s*₹\s*1,200\.00/, /Grand Total:\s*₹\s*11,200\.00/],
      ["28", /Tax Amount \(\s*28\s*%\):\s*₹\s*2,800\.00/, /Grand Total:\s*₹\s*12,800\.00/],
      ["0", /Tax Amount \(\s*0\s*%\):\s*₹\s*0\.00/, /Grand Total:\s*₹\s*10,000\.00/],
      ["5", /Tax Amount \(\s*5\s*%\):\s*₹\s*500\.00/, /Grand Total:\s*₹\s*10,500\.00/],
    ]) {
      const taxInput = collectNodes(tree, (n) => n.type === "input" && String(n.props?.placeholder || "").includes("5, 12"))[0];
      assert.ok(taxInput, "Expected Tax Rate (%) input");
      taxInput.props.onChange({ target: { value: rateStr } });
      tree = renderCreate();
      const updatedTxt = textContent(tree);
      assert.match(updatedTxt, expTaxRegex, `Expected Tax Amount for ${rateStr}%`);
      assert.match(updatedTxt, expGrandRegex, `Expected Grand Total for ${rateStr}%`);
    }

    // 3. Switch to Export -> hides GST completely and submits taxRate: 0
    const typeSelect = collectNodes(tree, (n) => n.type === "select" && n.props?.value === "domestic")[0];
    typeSelect.props.onChange({ target: { value: "export" } });
    tree = renderCreate();
    txt = textContent(tree);
    assert.equal(txt.includes("Tax Rate (%)"), false);
    assert.equal(txt.includes("Tax Name"), false);
    assert.equal(txt.includes("Tax Amount"), false);
    assert.match(txt, /Grand Total:\s*\$\s*10,000\.00/);

    const formExp = collectNodes(tree, (n) => n.type === "form")[0];
    await formExp.props.onSubmit({ preventDefault: () => {} });
    assert.equal(submittedPayload.quotationType, "export");
    assert.equal(submittedPayload.taxRate, 0);
    assert.equal(submittedPayload.taxName, "");

    // 4. Switch back to Domestic -> GST is visible and preserves entered 5% (and submits 5%)
    const typeSelectExport = collectNodes(tree, (n) => n.type === "select" && n.props?.value === "export")[0];
    typeSelectExport.props.onChange({ target: { value: "domestic" } });
    tree = renderCreate();
    txt = textContent(tree);
    assert.ok(txt.includes("Tax Rate (%)"));
    assert.match(txt, /Tax Amount \(\s*5\s*%\):\s*₹\s*500\.00/);
    assert.match(txt, /Grand Total:\s*₹\s*10,500\.00/);

    const formDomBack = collectNodes(tree, (n) => n.type === "form")[0];
    await formDomBack.props.onSubmit({ preventDefault: () => {} });
    assert.equal(submittedPayload.quotationType, "domestic");
    assert.equal(submittedPayload.taxRate, 5);
    assert.equal(submittedPayload.taxName, "GST");

    // 5. Reopen saved Domestic 5% quotation in Edit mode -> preserves 5%
    const hooksEdit = createHooks();
    const QuotationFormModalEdit = await compileJsx(
      "src/pages/quotations/QuotationFormModal.jsx",
      createFormModalRequire(hooksEdit, {
        getQuotationByIdResult: {
          data: {
            quotation: savedDomQuote5Pct,
            items: [{ _id: "qi-1", description: "Filter A", quantity: 1, unitPrice: 10000, uom: { _id: "u1", uomCode: "NOS" } }],
          },
          isLoading: false,
        },
      })
    );

    const renderEdit = () => {
      hooksEdit.reset();
      return QuotationFormModalEdit({ isOpen: true, onClose: () => {}, onSuccess: () => {}, quotation: savedDomQuote5Pct });
    };
    renderEdit(); // initial mount triggers useEffect
    const editTree = renderEdit(); // re-render reads populated state
    const editTxt = textContent(editTree);
    assert.match(editTxt, /Tax Amount \(\s*5\s*%\):\s*₹\s*500\.00/);
    assert.match(editTxt, /Grand Total:\s*₹\s*10,500\.00/);

    // Switch saved Export quotation to Domestic -> defaults to 18%
    const hooksExpEdit = createHooks();
    const savedExpQuote = {
      _id: "q-exp-0",
      quotationNo: "QT-000051",
      quotationType: "export",
      currency: "USD",
      client: { _id: "c1", companyName: "Global Co", clientCode: "GC1" },
      requirement: { _id: "r1", requirementNo: "ENQ-1" },
      taxName: "",
      taxRate: 0,
    };
    const QuotationFormModalExpEdit = await compileJsx(
      "src/pages/quotations/QuotationFormModal.jsx",
      createFormModalRequire(hooksExpEdit, {
        getQuotationByIdResult: {
          data: {
            quotation: savedExpQuote,
            items: [{ _id: "qi-1", description: "Filter A", quantity: 1, unitPrice: 10000, uom: { _id: "u1", uomCode: "NOS" } }],
          },
          isLoading: false,
        },
      })
    );
    const renderExpEdit = () => {
      hooksExpEdit.reset();
      return QuotationFormModalExpEdit({ isOpen: true, onClose: () => {}, onSuccess: () => {}, quotation: savedExpQuote });
    };
    renderExpEdit();
    const expEditTree1 = renderExpEdit();
    assert.equal(textContent(expEditTree1).includes("Tax Rate (%)"), false);
    const expTypeSel = collectNodes(expEditTree1, (n) => n.type === "select" && n.props?.value === "export")[0];
    expTypeSel.props.onChange({ target: { value: "domestic" } });
    const expSwitchedDomTree = renderExpEdit();
    const expSwitchedTxt = textContent(expSwitchedDomTree);
    assert.ok(expSwitchedTxt.includes("Tax Rate (%)"));
    assert.match(expSwitchedTxt, /Tax Amount \(\s*18\s*%\):\s*₹\s*1,800\.00/);
    assert.match(expSwitchedTxt, /Grand Total:\s*₹\s*11,800\.00/);
  });

  test("QuotationDetailModal safely renders loading and error states when quotation is null", async () => {
    let queryResult = { data: undefined, isLoading: true, error: null, refetch: () => {} };
    const hooks = createHooks();
    const QuotationDetailModal = await compileJsx("src/pages/quotations/QuotationDetailModal.jsx", (id) => {
      if (id === "react") return { ...hooks.React, default: hooks.React };
      if (id === "lucide-react") return iconStub;
      if (id.endsWith("quotationService")) return { printQuotationPdf: () => {} };
      if (id.endsWith("quotationsApi")) {
        return {
          useGetQuotationByIdQuery: () => queryResult,
          useGetQuotationReferencesQuery: () => ({ data: { references: { amendments: [] } }, isLoading: false }),
          useReleaseQuotationMutation: () => [() => ({ unwrap: async () => ({}) }), { isLoading: false }],
        };
      }
      if (id.endsWith("filterCfmHelper")) return { calculateOuterFilterCfm: () => null, resolveOuterFilterSize: () => ({}) };
      if (id.endsWith("quotationCurrency")) {
        return {
          resolveQuotationCurrency,
          resolveModeOfTransportDisplay,
          isDomesticQuotation,
          isGstApplicableForQuotation,
          roundToTwoDecimals,
        };
      }
      if (id.includes("Modal") || id.includes("Button") || id.includes("Alert") || id.includes("StatusBadge")) {
        return ({ children, ...p }) => hooks.React.createElement("div", p, children);
      }
      throw new Error(`Unexpected import: ${id}`);
    });

    // 1. Loading state (quotation prop passed, query still fetching -> quotation is null)
    hooks.reset();
    const loadingTree = QuotationDetailModal({
      isOpen: true,
      onClose: () => {},
      quotation: { _id: "q-load-1", quotationNo: "QT-000101" },
    });
    assert.ok(textContent(loadingTree).includes("Loading quotation details..."));

    // 2. Null quotation prop & error state
    queryResult = { data: null, isLoading: false, error: { data: { message: "Not found" } }, refetch: () => {} };
    hooks.reset();
    const errorTree = QuotationDetailModal({
      isOpen: true,
      onClose: () => {},
      quotation: null,
    });
    assert.ok(textContent(errorTree).includes("Not found"));
  });
});
