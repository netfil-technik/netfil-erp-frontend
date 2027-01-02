import test, { describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";
import * as certificateTypes from "../../src/constants/certificateTypes.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_ROOT = path.resolve(__dirname, "../..");

function createHooks() {
  const states = [];
  const effectDeps = [];
  const memoDeps = [];
  const memoVals = [];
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
    useCallback(fn) { return fn; },
    useRef(init) {
      const i = idx++;
      if (!(i in states)) states[i] = { current: init };
      return states[i];
    },
  };

  return { React, resetIdx() { idx = 0; } };
}

async function compileJsxModule(relPath, resolver) {
  const fullPath = path.join(FRONTEND_ROOT, relPath);
  const src = fs.readFileSync(fullPath, "utf8");
  const out = await transform(src, { loader: "jsx", format: "cjs", jsx: "transform" });
  const module = { exports: {} };
  const fn = new vm.Script(`(function(require, module, exports){ ${out.code} })`, { filename: fullPath }).runInThisContext();
  fn(resolver, module, module.exports);
  return module.exports.default || module.exports;
}

const iconStub = new Proxy({}, { get: (_, prop) => (prop === "__esModule" ? true : () => null) });

const collectText = (node) => {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(collectText).join(" ");
  if (node?.props?.children !== undefined) return collectText(node.props.children);
  return "";
};

const findAll = (node, pred, acc = []) => {
  if (!node || typeof node !== "object") return acc;
  if (Array.isArray(node)) {
    for (const c of node) findAll(c, pred, acc);
    return acc;
  }
  if (pred(node)) acc.push(node);
  if (node.props?.children) findAll(node.props.children, pred, acc);
  return acc;
};

describe("Pre-Test Certificate Eligibility for AHU Filters - Frontend", () => {
  test("1. PreTestCertificateList renders AHU-assigned filters cleanly with keyField='rowKey' & passes ahuComponentAssignmentId to Modal", async () => {
    const hooks = createHooks();
    const { React, resetIdx } = hooks;

    let modalCapturedProps = null;
    const eligibleItems = [
      {
        rowKey: "wo16::itemAhu::FILTER:assignFine",
        workOrderId: "wo16",
        workOrderItemId: "itemAhu",
        workOrderNo: "WO-000016",
        customerName: "Cipla CleanTech Pharma Pvt Ltd",
        poNumber: "PO-0016",
        itemName: "EU/F-05-FINE FILTER",
        partCode: "FLT-F05",
        size: "610 × 610 × 300 mm",
        euGrade: "EU-5",
        quantity: 1,
        uomCode: "NOS",
        isEligible: true,
        canPrepareSpec: true,
        isAhuAssignedFilter: true,
        ahuName: "AHU TEST Certificate @2",
        ahuComponentAssignmentId: "assignFine",
        componentCode: "FINE_FILTER",
        certificateStatus: "NOT_GENERATED",
        serialPreviewFormat: "0127/XXXXXX",
        serialNumbers: [],
        activeCertificates: [],
      },
      {
        rowKey: "wo16::itemAhu::FILTER:assignPre",
        workOrderId: "wo16",
        workOrderItemId: "itemAhu",
        workOrderNo: "WO-000016",
        customerName: "Cipla CleanTech Pharma Pvt Ltd",
        poNumber: "PO-0016",
        itemName: "EU/G-04-PRE FILTER",
        partCode: "FLT-G04",
        size: "610 × 610 × 50 mm",
        euGrade: "EU-4",
        quantity: 1,
        uomCode: "NOS",
        isEligible: true,
        canPrepareSpec: true,
        isAhuAssignedFilter: true,
        ahuName: "AHU TEST Certificate @2",
        ahuComponentAssignmentId: "assignPre",
        componentCode: "PRE_FILTER",
        certificateStatus: "NOT_GENERATED",
        serialPreviewFormat: "0127/XXXXXX",
        serialNumbers: [],
        activeCertificates: [],
      },
    ];

    const DataTableStub = ({ columns, data, keyField }) =>
      React.createElement(
        "div",
        { "data-keyfield": keyField },
        (data || []).map((row) =>
          React.createElement(
            "div",
            { key: row[keyField], "data-row-key": row[keyField] },
            columns.map((c) => c.render(row[c.key], row))
          )
        )
      );

    const ListComp = await compileJsxModule("src/pages/certificates/PreTestCertificateList.jsx", (id) => {
      if (id === "react") return { ...React, default: React };
      if (id === "react-router-dom") return { Link: ({ children, to }) => React.createElement("a", { href: to }, children) };
      if (id === "lucide-react") return iconStub;
      if (id === "../../components/ui/PageHeader") return ({ title }) => React.createElement("div", {}, title);
      if (id === "../../components/ui/DataTable") return DataTableStub;
      if (id === "../../components/ui/Button") return ({ children, ...p }) => React.createElement("button", p, children);
      if (id === "../../components/ui/StatusBadge") return ({ label }) => React.createElement("span", {}, label);
      if (id === "../../components/ui/Alert") return () => null;
      if (id === "../../components/ui/FormField") {
        return {
          Input: (p) => React.createElement("input", p),
          Select: ({ children, ...p }) => React.createElement("select", p, children),
        };
      }
      if (id === "../../constants/certificateTypes") return certificateTypes;
      if (id === "../../services/certificateService") return { downloadCertificatePdf: async () => {} };
      if (id === "../../context/AuthContext") return { useAuth: () => ({ hasPermission: () => true }) };
      if (id === "./PreTestCertificateModal") {
        return (p) => {
          modalCapturedProps = p;
          return React.createElement("div", { "data-modal-assign": p.ahuComponentAssignmentId });
        };
      }
      if (id === "./CertificateDetailModal") return () => null;
      if (id === "../../features/certificates/certificatesApi") {
        return {
          useGetEligibleCertificateItemsQuery: () => ({
            data: {
              items: eligibleItems,
              total: 2,
              totalPages: 1,
              summary: { totalItems: 2, eligibleItems: 2, generatedCount: 0, pendingCount: 2, nonApplicableItems: 0 },
            },
            isLoading: false,
            isFetching: false,
            error: null,
            refetch() {},
          }),
        };
      }
      throw new Error(`Unexpected import: ${id}`);
    });

    ListComp();
    resetIdx();
    const tree1 = ListComp();
    const table = findAll(tree1, (n) => n.props?.["data-keyfield"] !== undefined)[0];
    assert.equal(table.props["data-keyfield"], "rowKey");

    const text = collectText(tree1);
    assert.ok(text.includes("WO-000016"));
    assert.ok(text.includes("EU/F-05-FINE FILTER"));
    assert.ok(text.includes("AHU Filter • AHU TEST Certificate @2"));

    // Clicking Prepare Spec / Send to QC sets generateTarget with ahuComponentAssignmentId
    const prepareBtns = findAll(tree1, (n) => n.type === "button" && collectText(n).includes("Prepare Spec"));
    assert.equal(prepareBtns.length, 2);
    prepareBtns[0].props.onClick();

    resetIdx();
    ListComp();
    assert.equal(modalCapturedProps?.ahuComponentAssignmentId, "assignFine");
    assert.equal(modalCapturedProps?.componentCode, "FINE_FILTER");
  });

  test("2. certificatesApi, PreTestCertificateModal, and WorkOrderDetailModal wire ahuComponentAssignmentId end-to-end", () => {
    const apiSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/features/certificates/certificatesApi.js"), "utf8");
    const modalSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/certificates/PreTestCertificateModal.jsx"), "utf8");
    const woSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/work-orders/WorkOrderDetailModal.jsx"), "utf8");

    assert.ok(apiSrc.includes("ahuComponentAssignmentId"));
    assert.ok(modalSrc.includes("ahuComponentAssignmentId"));
    assert.ok(modalSrc.includes("componentCode"));
    assert.ok(woSrc.includes("ahuComponentAssignmentId"));
  });
});
