import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_ROOT = path.resolve(__dirname, "../..");
const require = createRequire(import.meta.url);
const React = require("react");

function collectText(node) {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(collectText).join(" ");
  if (typeof node === "object" && node.props) {
    return collectText(node.props.children);
  }
  return "";
}

async function loadQuotationDetailModal({ detailData }) {
  const filePath = path.join(FRONTEND_ROOT, "src/pages/quotations/QuotationDetailModal.jsx");
  const source = fs.readFileSync(filePath, "utf8");
  const { code } = await transform(source, {
    loader: "jsx",
    jsx: "transform",
    format: "cjs",
  });

  const mod = { exports: {} };
  const fakeReact = {
    ...React,
    default: React,
    useState: (init) => [typeof init === "function" ? init() : init, () => {}],
    useEffect: () => {},
    useMemo: (fn) => fn(),
  };

  const customRequire = (id) => {
    if (id === "react") return fakeReact;
    if (id === "lucide-react") {
      return new Proxy({}, { get: (_, prop) => (props) => React.createElement("span", { "data-icon": String(prop), ...props }) });
    }
    if (id === "../../services/quotationService") return { printQuotationPdf: () => {} };
    if (id === "../../features/quotations/quotationsApi") {
      return {
        useGetQuotationByIdQuery: () => ({ data: detailData, isLoading: false, error: null, refetch: () => {} }),
        useGetQuotationReferencesQuery: () => ({ data: { references: null } }),
        useReleaseQuotationMutation: () => [() => Promise.resolve(), { isLoading: false }],
      };
    }
    if (id === "../../components/ui/Modal") return ({ isOpen, children, footer }) => (isOpen ? React.createElement("div", { "data-modal": true }, children, footer) : null);
    if (id === "../../components/ui/Button") return ({ children, ...p }) => React.createElement("button", p, children);
    if (id === "../../components/ui/StatusBadge") return ({ status }) => React.createElement("span", { "data-status": status }, status);
    if (id === "../../components/ui/Alert") return ({ message }) => React.createElement("div", null, message);
    if (id === "./QuotationAmendmentModal") return () => null;
    if (id === "../../utils/filterCfmHelper") return { calculateOuterFilterCfm: () => null, resolveOuterFilterSize: () => ({}) };
    if (id === "../../utils/quotationCurrency") {
      return {
        resolveQuotationCurrency: (q) => ({ code: q?.currency || "USD", symbol: q?.currency === "INR" ? "₹" : "$" }),
        resolveModeOfTransportDisplay: () => "ROAD",
        isGstApplicableForQuotation: () => false,
      };
    }
    throw new Error(`Unexpected import: ${id}`);
  };

  const fn = new Function("require", "module", "exports", code);
  fn(customRequire, mod, mod.exports);
  return mod.exports.default;
}

describe("Quotation Status Lock, AHU Specs Display, Commercial Terms & Cache Refresh - Frontend", () => {
  test("1. QuotationDetailModal hides Edit/Release on Won quotation, renders full AHU specs, and shows honest Not specified terms", async () => {
    const detailData = {
      quotation: {
        _id: "qt20",
        quotationNo: "QT-000020",
        quotationDate: "2026-12-22T00:00:00Z",
        quotationType: "export",
        quotationCategory: "product",
        status: "won",
        currency: "USD",
        salesOrder: { _id: "so7", salesOrderNo: "SO-000007", status: "confirmed" },
        subtotal: 1050,
        grandTotal: 1050,
        paymentTerms: "",
        deliveryTerms: "",
        leadTimeTerms: "",
        amendmentCount: 0,
      },
      items: [
        {
          _id: "qi1",
          itemType: "PRODUCT",
          item: { _id: "it18", itemCode: "ITEM-000018", itemName: "Sample AHU", productType: "AHU" },
          description: "Sample AHU",
          quantity: 50,
          uomCode: "CM",
          unitPrice: 21,
          lineTotal: 1050,
          dimensions: {
            itemGroupType: "AHU",
            ahuId: "ahu1",
            ahuName: "Sample AHU",
            ahuType: "PROCESS_AHU",
            ahuConstructionType: "DOUBLE_SKIN",
            ahuInsulationType: "ROCKWOOL",
            ahuCmh: 52,
            ahuCfm: 26,
            ahuStaticPressure: 1800,
            outerSkinSpecification: { label: "4.8 mm GI PP" },
            innerSkinSpecification: { label: "19.8 mm SS 304" },
            ahuComponentDetails: [
              { componentName: "Motor", technicalDetail: { make: "CROMPTON", rpm: 2800 } },
              { componentName: "Blower", technicalDetail: { make: "NICOTRA/ RL0 3135", model: "RDH 400" } },
            ],
            ahuCoilDetails: [
              { coilTypeLabel: "Steam Coil", make: "NETFIL TECHNIK PVT. LTD." },
              { coilTypeLabel: "De-Freeze Coil", make: "NETFIL TECHNIK PVT. LTD." },
            ],
          },
        },
      ],
      terms: [],
      amendments: [],
    };

    const QuotationDetailModal = await loadQuotationDetailModal({ detailData });
    const tree = QuotationDetailModal({
      isOpen: true,
      onClose: () => {},
      quotationId: "qt20",
      canEdit: true,
      canRelease: true,
      canAmend: true,
    });
    const rendered = collectText(tree);

    assert.ok(!rendered.includes("Edit Quotation"), "Won quotation must NOT display Edit Quotation action");
    assert.ok(!rendered.includes("Release Quotation"), "Won quotation must NOT display Release Quotation action");

    // Full AHU specifications displayed cleanly
    assert.ok(rendered.includes("Process AHU"));
    assert.ok(rendered.includes("Double Skin"));
    assert.ok(rendered.includes("Rockwool"));
    assert.ok(rendered.includes("1800 mmWG"));
    assert.ok(rendered.includes("4.8 mm GI PP"));
    assert.ok(rendered.includes("19.8 mm SS 304"));
    assert.ok(rendered.includes("CROMPTON"));
    assert.ok(rendered.includes("NICOTRA/ RL0 3135"));
    assert.ok(rendered.includes("Steam Coil"));
    assert.ok(rendered.includes("De-Freeze Coil"));

    // Commercial Terms must NOT fabricate conflicting fallback defaults
    assert.ok(!rendered.includes("As per standard agreement"));
    assert.ok(!rendered.includes("FOB Ex-works"));
    assert.ok(rendered.includes("Not specified"));
  });

  test("2. Cross-module RTK Query invalidation & RequirementFormModal AHU _id preservation are configured", () => {
    const storeSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/app/store.js"), "utf8");
    const qApiSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/features/quotations/quotationsApi.js"), "utf8");
    const soApiSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/features/salesOrders/salesOrdersApi.js"), "utf8");
    const reqListSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/requirements/RequirementList.jsx"), "utf8");
    const reqFormSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/requirements/RequirementFormModal.jsx"), "utf8");

    assert.match(storeSrc, /setupListeners\(store\.dispatch\)/);
    assert.match(qApiSrc, /type:\s*'Requirements',\s*id:\s*'LIST'/);
    assert.match(soApiSrc, /type:\s*'Requirements',\s*id:\s*'LIST'/);
    assert.match(reqListSrc, /refetchOnFocus:\s*true/);
    assert.match(reqListSrc, /liveSelectedRequirement/);
    assert.ok(reqFormSrc.split("...(itemObj._id ? { _id: itemObj._id } : {})").length >= 3, "Both AHU and non-AHU Requirement item formatters must preserve _id");
  });
});
