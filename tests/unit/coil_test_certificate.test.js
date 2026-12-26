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
        props: { ...(props || {}), children: normalizedChildren },
      };
    },
    useState(init) {
      const i = idx++;
      if (!(i in states)) states[i] = typeof init === "function" ? init() : init;
      return [states[i], (val) => { states[i] = typeof val === "function" ? val(states[i]) : val; }];
    },
    useEffect(fn, deps) {
      const i = idx++;
      const prev = effectDeps[i];
      if (!prev || !deps || deps.length !== prev.length || deps.some((d, k) => !Object.is(d, prev[k]))) {
        effectDeps[i] = deps;
        fn();
      }
    },
    useMemo(fn, deps) {
      const i = idx++;
      const prev = memoDeps[i];
      if (!prev || !deps || deps.length !== prev.length || deps.some((d, k) => !Object.is(d, prev[k]))) {
        memoDeps[i] = deps;
        memoVals[i] = fn();
      }
      return memoVals[i];
    },
    useCallback(fn) { return fn; },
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
  if (node === undefined || node === null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textContent).join(" ");
  if (typeof node === "object") {
    if (node.props?.label && !node.props?.children) return String(node.props.label);
    return [textContent(node.props?.children), textContent(node.props?.footer)].filter(Boolean).join(" ");
  }
  return "";
}

async function compileJsxModule(relPath, customRequire) {
  const fullPath = path.resolve(FRONTEND_ROOT, relPath);
  const src = fs.readFileSync(fullPath, "utf8");
  const { code } = await transform(src, {
    loader: "jsx",
    format: "cjs",
    jsx: "transform",
    target: "es2022",
  });
  const mod = { exports: {} };
  const fn = new vm.Script(`(function(exports, require, module) {\n${code}\n})`).runInThisContext();
  fn(mod.exports, customRequire, mod);
  return mod.exports;
}

const iconStub = new Proxy({}, {
  get(_, prop) {
    if (prop === "__esModule") return true;
    return () => null;
  },
});

const makeUiStubs = (React) => ({
  Modal: ({ isOpen, title, footer, children }) =>
    isOpen ? React.createElement("div", { "data-testid": "modal", title }, title, children, footer) : null,
  Button: ({ children, ...p }) => React.createElement("button", p, children),
  StatusBadge: ({ status, label }) => React.createElement("span", { "data-status": status }, label || status),
  Alert: ({ type, message }) => (message ? React.createElement("div", { "data-alert": type }, message) : null),
  PageHeader: ({ title, subtitle, actions }) => React.createElement("header", {}, title, subtitle, actions),
  DataTable: ({ data = [], columns = [] }) =>
    React.createElement(
      "div",
      { "data-testid": "datatable" },
      data.map((row, idx) =>
        React.createElement(
          "div",
          { key: row.rowKey || idx },
          columns.map((c) => (c.render ? c.render(row[c.key], row) : row[c.key]))
        )
      )
    ),
  FormField: ({ label, children }) => React.createElement("label", {}, label, children),
  Input: (props) => React.createElement("input", props),
  Select: ({ children, ...p }) => React.createElement("select", p, children),
  Textarea: (props) => React.createElement("textarea", props),
});

describe("Coil Test Certificate - Frontend", () => {
  test("1. Registers COIL_TEST_CERTIFICATE & preserves exact 9 inspection rows, Air/Liquid Side, MOC, and 15 abbreviations", () => {
    const meta = certificateTypes.CERTIFICATE_TYPES.find((t) => t.code === "COIL_TEST_CERTIFICATE");
    assert.ok(meta);
    assert.equal(meta.path, "/certificates/coil-test");
    assert.equal(meta.isImplemented, true);

    assert.equal(certificateTypes.COIL_TEST_TEMPLATE.inspectionRows.length, 9);
    assert.deepEqual(certificateTypes.COIL_TEST_TEMPLATE.remarkOptions, ["OK", "FAILED"]);
    assert.equal(certificateTypes.COIL_TEST_TEMPLATE.airSideRows.length, 4);
    assert.equal(certificateTypes.COIL_TEST_TEMPLATE.liquidSideRows.length, 5);
    assert.equal(certificateTypes.COIL_TEST_TEMPLATE.mocRows.length, 4);
    assert.equal(certificateTypes.COIL_TEST_TEMPLATE.abbreviations.length, 15);
    assert.equal(certificateTypes.COIL_TEST_TEMPLATE.standardUsed, "Standard Used for testing: AHRI Std.- 410");
  });

  test("2. CoilTestCertificateModal pre-fills AHU coil specs, enforces required Pressure Test inputs & submits coilTypeCode", async () => {
    const hooks = createHooks();
    const { React } = hooks;
    const ui = makeUiStubs(React);
    let submittedBody = null;

    const prefillPayload = {
      prefill: {
        workOrderId: "wo1",
        workOrderItemId: "item1",
        workOrderNo: "WO-000010",
        customerName: "ACG Pharma Technologies Pvt Ltd, Shirwal",
        ahuName: "Sample Clean Room AHU",
        ahuCoilAssignmentId: "assign-chw-1",
        coilTypeCode: "CHW",
        coilDescription: "Chilled Water Coil",
        coilSizeInch: 'H(15") x L(9") x Row(10 Nos)',
        coilSizeMm: "H(381 mm) x L(229 mm) x Row(10Nos)",
        capacityDisplay: "441 ft³/min OR 750 m³/hr",
        quantityDisplay: "01 No.",
        batchNo: "XC061",
        inspectionDefaults: {
          fpi: "12 Nos",
          headerConnectionOd: "33 mm",
          pressureTest: "",
        },
        mocDefaults: {
          coilFins: { moc: "Aluminium", thickness: "", uom: "mm" },
          tube: { moc: "Copper", thickness: "", uom: "mm" },
          casing: { moc: "", thickness: "", uom: "mm" },
          header: { moc: "", thickness: "", uom: "-" },
        },
        isSerialized: false,
        serialNumbers: [],
        availableSourceUnits: [],
        serialPreviewFormat: "1226/XXXXXX",
        missingCriticalFields: [],
        inspectionRequest: null,
      },
    };

    let savedDraftBody = null;
    let sentToQcBody = null;
    let currentPrefill = prefillPayload;

    const mod = await compileJsxModule("src/pages/certificates/CoilTestCertificateModal.jsx", (id) => {
      if (id === "react") return { ...React, default: React };
      if (id === "lucide-react") return iconStub;
      if (id.includes("AuthContext")) return { useAuth: () => ({ hasPermission: (p) => p === "CERTIFICATE_CREATE" || p === "CERTIFICATE_VIEW" }) };
      if (id.includes("certificateTypes")) return certificateTypes;
      if (id.includes("components/ui/Modal")) return { __esModule: true, default: ui.Modal };
      if (id.includes("components/ui/Button")) return { __esModule: true, default: ui.Button };
      if (id.includes("components/ui/StatusBadge")) return { __esModule: true, default: ui.StatusBadge };
      if (id.includes("components/ui/Alert")) return { __esModule: true, default: ui.Alert };
      if (id.includes("components/ui/FormField")) return { __esModule: true, ...ui };
      if (id.includes("certificatesApi")) {
        return {
          useGetCertificatePrefillQuery: () => ({ data: currentPrefill, isLoading: false, error: null, refetch: () => {} }),
          useSaveCoilInspectionDraftMutation: () => [
            (body) => {
              savedDraftBody = body;
              return { unwrap: async () => ({ inspectionRequest: { _id: "req-1", requestNumber: "QC-COIL-000001", status: "DRAFT" }, message: "Draft saved" }) };
            },
            { isLoading: false },
          ],
          useSendCoilInspectionToQcMutation: () => [
            (body) => {
              sentToQcBody = body;
              return { unwrap: async () => ({ inspectionRequest: { _id: "req-1", status: "PENDING_QC" }, message: "Sent to QC" }) };
            },
            { isLoading: false },
          ],
          useGenerateCertificateMutation: () => [
            (body) => {
              submittedBody = body;
              return { unwrap: async () => ({ certificate: { _id: "cert-1", certificateNumber: "CERT-CT-000001" } }) };
            },
            { isLoading: false },
          ],
          useReissueCertificateMutation: () => [async () => ({}), { isLoading: false }],
        };
      }
      return () => null;
    });

    const CoilTestCertificateModal = mod.default;
    const render = () => {
      hooks.reset();
      return CoilTestCertificateModal({
        isOpen: true,
        onClose: () => {},
        workOrderId: "wo1",
        workOrderItemId: "item1",
        ahuCoilAssignmentId: "assign-chw-1",
        coilTypeCode: "CHW",
        onSuccess: () => {},
      });
    };

    // Initial spec mode: Cert Team sees editable Specifications, QC Observation/Remark locked, NO direct Generate button
    let tree = render();
    tree = render();
    const fullText = textContent(tree);
    assert.match(fullText, /Chilled Water Coil/);
    assert.match(fullText, /441 ft³\/min OR 750 m³\/hr/);
    assert.equal(collectNodes(tree, (n) => n.props?.["data-cert-qc-obs-locked"] === "pressureTest").length, 1);
    assert.equal(collectNodes(tree, (n) => n.props?.["data-cert-qc-remark-locked"] === "pressureTest").length, 1);
    assert.equal(collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Generate Coil Certificate PDF")).length, 0);

    // Attempt Send to QC before filling Pressure Test specification -> must trigger validation
    await collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Send to QC"))[0].props.onClick();
    tree = render();
    assert.match(textContent(tree), /Please enter Specification for Hydraulic\/Nitrogen Pressure Test/i);
    assert.equal(sentToQcBody, null);

    // Fill Pressure Test specification & Send to QC -> calls draft + send-to-qc without any QC observation/remark
    const specPressureInput = collectNodes(tree, (n) => n.type === "input" && n.props?.["data-cert-spec-row"] === "pressureTest")[0];
    specPressureInput.props.onChange({ target: { value: "145 PSI" } });
    tree = render();
    await collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Send to QC"))[0].props.onClick();

    assert.ok(savedDraftBody);
    assert.ok(sentToQcBody);
    assert.equal(sentToQcBody.inspectionRows.pressureTest.specification, "145 PSI");
    assert.equal(sentToQcBody.inspectionRows.pressureTest.observation, undefined);
    assert.equal(sentToQcBody.inspectionRows.pressureTest.remark, undefined);

    // When QC FAILED -> Review mode blocks Generate Coil Certificate PDF
    currentPrefill = {
      prefill: {
        ...prefillPayload.prefill,
        inspectionRequest: {
          _id: "req-1",
          requestNumber: "QC-COIL-000001",
          status: "QC_SUBMITTED",
          updatedAt: "2026-12-26T10:00:00Z",
          specificationSnapshot: { inspectionRows: { pressureTest: { specification: "145 PSI", testMethod: "HT" } } },
          qcResults: { overallQcResult: "FAILED", failedParameters: ["Hydraulic/Nitrogen Pressure Test"], inspectionRows: { pressureTest: { observation: "110 PSI", remark: "FAILED" } } },
        },
      },
    };
    tree = render();
    tree = render();
    assert.match(textContent(tree), /QC inspection recorded FAILED parameter/i);
    assert.equal(collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Generate Coil Certificate PDF")).length, 0);

    // When READY_FOR_CERTIFICATE + PASSED -> Generate button appears and submits coilInspectionRequestId only
    currentPrefill = {
      prefill: {
        ...prefillPayload.prefill,
        canGenerate: true,
        inspectionRequest: {
          _id: "req-1",
          requestNumber: "QC-COIL-000001",
          status: "READY_FOR_CERTIFICATE",
          updatedAt: "2026-12-26T10:05:00Z",
          specificationSnapshot: { inspectionRows: { pressureTest: { specification: "145 PSI", testMethod: "HT" } } },
          qcResults: { overallQcResult: "PASSED", failedParameters: [], inspectionRows: { pressureTest: { observation: "148 PSI", remark: "OK" } } },
        },
      },
    };
    tree = render();
    tree = render();
    const genBtn = collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Generate Coil Certificate PDF"))[0];
    assert.ok(genBtn);
    await genBtn.props.onClick();
    assert.ok(submittedBody);
    assert.equal(submittedBody.coilInspectionRequestId, "req-1");
    assert.equal(submittedBody.testResults, undefined);
  });

  test("4. CoilTestCertificateModal preserves remarks on reissue & CertificateDetailModal renders OK / FAILED / legacy remarks", async () => {
    const hooks = createHooks();
    const { React } = hooks;
    const ui = makeUiStubs(React);
    let reissuedBody = null;

    const existingCert = {
      _id: "cert-existing-1",
      certificateNumber: "CERT-CT-000010",
      certificateType: "COIL_TEST_CERTIFICATE",
      serialNumber: "1226/000010",
      workOrder: "wo1",
      workOrderNo: "WO-000010",
      workOrderItemId: "item1",
      ahuCoilAssignmentId: "assign-chw-1",
      coilTypeCode: "CHW",
      testedDate: "2026-12-07T00:00:00.000Z",
      revisionNumber: 0,
      isActiveVersion: true,
      sourceSnapshot: { coilDescription: "Chilled Water Coil", fpiSpec: "12 Nos" },
      testResults: {
        batchNo: "XC061",
        coilOrientation: "L.H.S.",
        inspectionRows: {
          finLength: { specification: "229", observation: "229", remark: "Ok", testMethod: "M.T." },
          finHeight: { specification: "381", observation: "380", remark: "FAILED", testMethod: "M.T." },
          pressureTest: { specification: "145 PSI", observation: "145 PSI", remark: "OK", testMethod: "HT" },
        },
        airSide: {},
        liquidSide: {},
        mocRows: {},
      },
    };

    const modalMod = await compileJsxModule("src/pages/certificates/CoilTestCertificateModal.jsx", (id) => {
      if (id === "react") return { ...React, default: React };
      if (id === "lucide-react") return iconStub;
      if (id.includes("AuthContext")) return { useAuth: () => ({ hasPermission: () => true }) };
      if (id.includes("certificateTypes")) return certificateTypes;
      if (id.includes("components/ui/Modal")) return { __esModule: true, default: ui.Modal };
      if (id.includes("components/ui/Button")) return { __esModule: true, default: ui.Button };
      if (id.includes("components/ui/StatusBadge")) return { __esModule: true, default: ui.StatusBadge };
      if (id.includes("components/ui/Alert")) return { __esModule: true, default: ui.Alert };
      if (id.includes("components/ui/FormField")) return { __esModule: true, ...ui };
      if (id.includes("certificatesApi")) {
        return {
          useGetCertificatePrefillQuery: () => ({ data: null, isLoading: false, error: null, refetch: () => {} }),
          useSaveCoilInspectionDraftMutation: () => [async () => ({}), { isLoading: false }],
          useSendCoilInspectionToQcMutation: () => [async () => ({}), { isLoading: false }],
          useGenerateCertificateMutation: () => [async () => ({}), { isLoading: false }],
          useReissueCertificateMutation: () => [
            (body) => {
              reissuedBody = body;
              return { unwrap: async () => ({ certificate: { ...existingCert, revisionNumber: 1, certificateNumber: "CERT-CT-000010-R01" } }) };
            },
            { isLoading: false },
          ],
        };
      }
      return () => null;
    });

    const CoilTestCertificateModal = modalMod.default;
    const renderModal = () => {
      hooks.reset();
      return CoilTestCertificateModal({
        isOpen: true,
        onClose: () => {},
        workOrderId: "wo1",
        workOrderItemId: "item1",
        ahuCoilAssignmentId: "assign-chw-1",
        coilTypeCode: "CHW",
        reissueCertificateData: existingCert,
        onSuccess: () => {},
      });
    };

    let mTree = renderModal();
    mTree = renderModal();
    // Saved legacy "Ok" normalizes cleanly to "OK", "FAILED" remains "FAILED", "OK" remains "OK"
    assert.equal(collectNodes(mTree, (n) => n.type === "select" && n.props?.["data-remark-row"] === "finLength")[0].props.value, "OK");
    assert.equal(collectNodes(mTree, (n) => n.type === "select" && n.props?.["data-remark-row"] === "finHeight")[0].props.value, "FAILED");
    assert.equal(collectNodes(mTree, (n) => n.type === "select" && n.props?.["data-remark-row"] === "pressureTest")[0].props.value, "OK");

    const revInput = collectNodes(mTree, (n) => n.type === "textarea")[0];
    revInput.props.onChange({ target: { value: "Re-verify fin height" } });
    mTree = renderModal();
    await collectNodes(mTree, (n) => n.type === "form")[0].props.onSubmit({ preventDefault() {} });
    assert.ok(reissuedBody);
    assert.equal(reissuedBody.testResults.inspectionRows.finLength.remark, "OK");
    assert.equal(reissuedBody.testResults.inspectionRows.finHeight.remark, "FAILED");
    assert.equal(reissuedBody.testResults.inspectionRows.pressureTest.remark, "OK");

    // CertificateDetailModal View reads saved OK / FAILED remarks directly
    const detailHooks = createHooks();
    const detailUi = makeUiStubs(detailHooks.React);
    const detailMod = await compileJsxModule("src/pages/certificates/CertificateDetailModal.jsx", (id) => {
      if (id === "react") return { ...detailHooks.React, default: detailHooks.React };
      if (id === "lucide-react") return iconStub;
      if (id.includes("AuthContext")) return { useAuth: () => ({ hasPermission: () => true }) };
      if (id.includes("certificateTypes")) return certificateTypes;
      if (id.includes("certificateService")) return { downloadCertificatePdf: async () => {}, openCertificatePdf: async () => {} };
      if (id.includes("components/ui/Modal")) return { __esModule: true, default: detailUi.Modal };
      if (id.includes("components/ui/Button")) return { __esModule: true, default: detailUi.Button };
      if (id.includes("components/ui/StatusBadge")) return { __esModule: true, default: detailUi.StatusBadge };
      if (id.includes("components/ui/Alert")) return { __esModule: true, default: detailUi.Alert };
      if (id.includes("certificatesApi")) {
        return {
          useGetCertificateByIdQuery: () => ({
            data: { certificate: existingCert, revisionHistory: [] },
            isLoading: false,
            error: null,
          }),
        };
      }
      return () => null;
    });
    detailHooks.reset();
    const dTree = detailMod.default({ isOpen: true, onClose: () => {}, certificateId: "cert-existing-1" });
    const dTxt = textContent(dTree);
    assert.match(dTxt, /\bFAILED\b/);
    assert.match(dTxt, /\bOK\b/);
    assert.match(dTxt, /\bOk\b/);
  });

  test("3. WorkOrderDetailModal renders separate Coil Test Certificate entries for multi-coil AHUs", async () => {
    const hooks = createHooks();
    const { React } = hooks;
    const ui = makeUiStubs(React);

    const woData = {
      workOrder: {
        _id: "wo1",
        workOrderNo: "WO-000010",
        status: "COMPLETED",
        productionQuantity: 1,
        items: [{ _id: "item1", itemName: "Sample AHU", productType: "AHU", productionQuantity: 1, uomCode: "Nos" }],
        salesOrder: { salesOrderNo: "SO-000010", client: { companyName: "ACG Pharma" } },
      },
    };

    const woCerts = {
      items: [
        {
          workOrderId: "wo1",
          workOrderItemId: "item1",
          itemName: "Sample AHU",
          quantity: 1,
          uomCode: "Nos",
          certificateTypes: [
            {
              certificateType: "COIL_TEST_CERTIFICATE",
              certificateName: "Coil Test Certificate — Steam Coil",
              ahuCoilAssignmentId: "assign-steam",
              coilTypeCode: "STEAM",
              applicable: true,
              certificateStatus: "NOT_GENERATED",
              canGenerate: true,
              activeCertificates: [],
            },
            {
              certificateType: "COIL_TEST_CERTIFICATE",
              certificateName: "Coil Test Certificate — De-Freeze Coil",
              ahuCoilAssignmentId: "assign-df",
              coilTypeCode: "DE_FREEZE",
              applicable: true,
              certificateStatus: "GENERATED",
              canGenerate: false,
              activeCertificates: [{ _id: "cert-df", serialNumber: "1226/000005", certificateNumber: "CERT-CT-000001" }],
            },
          ],
        },
      ],
    };

    const mod = await compileJsxModule("src/pages/work-orders/WorkOrderDetailModal.jsx", (id) => {
      if (id === "react") return { ...React, default: React };
      if (id === "lucide-react") return iconStub;
      if (id.includes("AuthContext")) return { useAuth: () => ({ hasPermission: () => true }) };
      if (id.includes("workOrdersApi")) {
        return {
          useGetWorkOrderByIdQuery: () => ({ data: woData, isLoading: false, error: null, refetch: () => {} }),
          useGetWorkOrderAttachmentsQuery: () => ({ data: { attachments: [] }, isLoading: false, refetch: () => {} }),
        };
      }
      if (id.includes("certificatesApi")) {
        return {
          useGetWorkOrderCertificatesQuery: () => ({ data: woCerts, isLoading: false, refetch: () => {} }),
        };
      }
      if (id.includes("workOrderService")) return { printWorkOrderPdf: async () => {}, downloadWorkOrderStickersPdf: async () => {} };
      if (id.includes("certificateService")) return { downloadCertificatePdf: async () => {} };
      if (id.includes("components/ui/Modal")) return { __esModule: true, default: ui.Modal };
      if (id.includes("components/ui/Button")) return { __esModule: true, default: ui.Button };
      if (id.includes("components/ui/StatusBadge")) return { __esModule: true, default: ui.StatusBadge };
      if (id.includes("components/ui/Alert")) return { __esModule: true, default: ui.Alert };
      if (id.includes("CoilTestCertificateModal")) return { __esModule: true, default: () => null };
      if (id.includes("PaoLeakTestCertificateModal")) return { __esModule: true, default: () => null };
      if (id.includes("PreTestCertificateModal")) return { __esModule: true, default: () => null };
      if (id.includes("CertificateDetailModal")) return { __esModule: true, default: () => null };
      return () => null;
    });

    const WorkOrderDetailModal = mod.default;
    hooks.reset();
    const tree = WorkOrderDetailModal({ isOpen: true, workOrderId: "wo1", onClose: () => {} });
    const txt = textContent(tree);
    assert.match(txt, /Coil Test Certificate — Steam Coil/);
    assert.match(txt, /Coil Test Certificate — De-Freeze Coil/);
    assert.match(txt, /1226\/000005 \(CERT-CT-000001\)/);
  });

  test("5. CoilQcInspectionModal locks Specifications read-only, enables Observation & OK/FAILED Remark only during QC_IN_PROGRESS, and supports Submit & Return", async () => {
    const hooks = createHooks();
    const { React } = hooks;
    const ui = makeUiStubs(React);
    let submittedQc = null;
    let returnedPayload = null;
    let activeReq = {
      _id: "req-qc-1",
      requestNumber: "QC-COIL-000001",
      workOrder: "wo1",
      workOrderNo: "WO-000010",
      customerName: "ACG Pharma",
      coilTypeCode: "CHW",
      status: "QC_IN_PROGRESS",
      updatedAt: "2026-12-26T10:00:00Z",
      sourceSnapshot: { coilDescription: "Chilled Water Coil", ahuName: "AHU-1" },
      specificationSnapshot: {
        batchNo: "XC061",
        coilOrientation: "L.H.S.",
        inspectionRows: {
          finLength: { specification: "229", testMethod: "M.T." },
          pressureTest: { specification: "145 PSI", testMethod: "HT" },
        },
      },
      qcResults: { inspectionRows: {}, overallQcResult: "PENDING", failedParameters: [] },
      auditHistory: [],
    };

    const mod = await compileJsxModule("src/pages/quality/CoilQcInspectionModal.jsx", (id) => {
      if (id === "react") return { ...React, default: React };
      if (id === "lucide-react") return iconStub;
      if (id.includes("AuthContext")) return { useAuth: () => ({ hasPermission: (p) => (Array.isArray(p) ? p.includes("QC_COIL_INSPECTION_INSPECT") : p === "QC_COIL_INSPECTION_INSPECT") }) };
      if (id.includes("certificateTypes")) return certificateTypes;
      if (id.includes("components/ui/Modal")) return { __esModule: true, default: ui.Modal };
      if (id.includes("components/ui/Button")) return { __esModule: true, default: ui.Button };
      if (id.includes("components/ui/StatusBadge")) return { __esModule: true, default: ui.StatusBadge };
      if (id.includes("components/ui/Alert")) return { __esModule: true, default: ui.Alert };
      if (id.includes("components/ui/FormField")) return { __esModule: true, ...ui };
      if (id.includes("certificatesApi")) {
        return {
          useGetCoilInspectionByIdQuery: () => ({ data: { inspectionRequest: activeReq }, isLoading: false, error: null, refetch: () => {} }),
          useStartCoilQcInspectionMutation: () => [async () => ({}), { isLoading: false }],
          useSubmitCoilQcInspectionMutation: () => [
            (body) => {
              submittedQc = body;
              return { unwrap: async () => ({ inspectionRequest: activeReq, message: "Submitted" }) };
            },
            { isLoading: false },
          ],
          useReturnCoilQcInspectionMutation: () => [
            (body) => {
              returnedPayload = body;
              return { unwrap: async () => ({ inspectionRequest: activeReq, message: "Returned" }) };
            },
            { isLoading: false },
          ],
        };
      }
      return () => null;
    });

    const CoilQcInspectionModal = mod.default;
    const render = () => {
      hooks.reset();
      return CoilQcInspectionModal({ isOpen: true, onClose: () => {}, requestId: "req-qc-1", onSuccess: () => {} });
    };

    let tree = render();
    tree = render();

    // Specification inputs are locked readOnly & disabled
    const specPressure = collectNodes(tree, (n) => n.type === "input" && n.props?.["data-qc-spec-row"] === "pressureTest")[0];
    assert.equal(specPressure.props.readOnly, true);
    assert.equal(specPressure.props.disabled, true);
    assert.equal(specPressure.props.value, "145 PSI");

    // Observations start empty (never copied from Specification) and Remark dropdown has only "", "OK", "FAILED"
    const qcObsPressure = collectNodes(tree, (n) => n.type === "input" && n.props?.["data-qc-obs-row"] === "pressureTest")[0];
    const qcRemPressure = collectNodes(tree, (n) => n.type === "select" && n.props?.["data-qc-remark-row"] === "pressureTest")[0];
    assert.equal(qcObsPressure.props.value, "");
    assert.equal(qcRemPressure.props.value, "");
    assert.deepEqual(collectNodes(qcRemPressure, (n) => n.type === "option").map((o) => o.props?.value), ["", "OK", "FAILED"]);

    // Submit incomplete QC -> blocked by validation
    await collectNodes(tree, (n) => n.type === "form")[0].props.onSubmit({ preventDefault() {} });
    tree = render();
    assert.match(textContent(tree), /Please enter measured Observation and select OK or FAILED Remark/i);
    assert.equal(submittedQc, null);

    // Fill observation & mark FAILED -> shows FAILED preview banner & submits cleanly
    collectNodes(tree, (n) => n.type === "input" && n.props?.["data-qc-obs-row"] === "pressureTest")[0].props.onChange({ target: { value: "130 PSI" } });
    collectNodes(tree, (n) => n.type === "select" && n.props?.["data-qc-remark-row"] === "pressureTest")[0].props.onChange({ target: { value: "FAILED" } });
    tree = render();
    assert.match(textContent(tree), /Preview Outcome: FAILED/i);

    await collectNodes(tree, (n) => n.type === "form")[0].props.onSubmit({ preventDefault() {} });
    assert.ok(submittedQc);
    assert.equal(submittedQc.inspectionRows.pressureTest.observation, "130 PSI");
    assert.equal(submittedQc.inspectionRows.pressureTest.remark, "FAILED");
    assert.equal(submittedQc.inspectionRows.pressureTest.specification, undefined);

    // Test Return for Correction requires reason & sends payload
    collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Return for Correction"))[0].props.onClick();
    tree = render();
    collectNodes(tree, (n) => n.type === "textarea" && String(n.props?.placeholder || "").includes("mandatory reason"))[0].props.onChange({ target: { value: "Re-check working pressure spec" } });
    tree = render();
    await collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Confirm Return"))[0].props.onClick();
    assert.ok(returnedPayload);
    assert.equal(returnedPayload.returnReason, "Re-check working pressure spec");
  });

  test("6. Unified CoilQcInspectionList (3-category tabs) & CoilQcInspectionModal support Pre-Test and PAO Leak Test QC entry + ISO limit", async () => {
    const listHooks = createHooks();
    const LReact = listHooks.React;
    const listUi = makeUiStubs(LReact);
    const seenQueueQueries = [];

    const qcListMod = await compileJsxModule("src/pages/quality/CoilQcInspectionList.jsx", (id) => {
      if (id === "react") return { ...LReact, default: LReact };
      if (id === "lucide-react") return iconStub;
      if (id.includes("AuthContext")) return { useAuth: () => ({ hasPermission: () => true }) };
      if (id.includes("certificateTypes")) return certificateTypes;
      if (id.includes("components/ui/PageHeader")) return ({ title, subtitle, actions }) => LReact.createElement("div", {}, title, subtitle, actions);
      if (id.includes("components/ui/DataTable")) return () => null;
      if (id.includes("components/ui/Button")) return { __esModule: true, default: listUi.Button };
      if (id.includes("components/ui/StatusBadge")) return { __esModule: true, default: listUi.StatusBadge };
      if (id.includes("components/ui/Alert")) return { __esModule: true, default: listUi.Alert };
      if (id.includes("components/ui/FormField")) return { __esModule: true, ...listUi };
      if (id.includes("CoilQcInspectionModal")) return () => null;
      if (id.includes("certificatesApi")) {
        return {
          useGetCoilQcQueueQuery: (params) => {
            seenQueueQueries.push(params);
            return {
              data: {
                requests: [],
                total: 0,
                totalPages: 0,
                summary: { pendingQc: 1, inProgress: 1, submitted: 0, failedCount: 0, returnedCount: 0 },
                byType: { COIL_TEST_CERTIFICATE: 2, PRE_TEST: 3, PAO_LEAK_TEST: 1 },
              },
              isLoading: false,
              isFetching: false,
              error: null,
              refetch: () => {},
            };
          },
          useStartCoilQcInspectionMutation: () => [async () => ({}), { isLoading: false }],
        };
      }
      return () => null;
    });

    const QcList = qcListMod.default;
    const renderList = () => {
      listHooks.reset();
      return QcList({});
    };
    let listTree = renderList();
    assert.match(textContent(listTree), /Coil Inspection/);
    assert.match(textContent(listTree), /Pre-Test Inspection/);
    assert.match(textContent(listTree), /PAO Leak Test Inspection/);
    assert.equal(seenQueueQueries[seenQueueQueries.length - 1].certificateType, "COIL_TEST_CERTIFICATE");

    const preTestTab = collectNodes(listTree, (n) => n.type === "button" && textContent(n).includes("Pre-Test Inspection"))[0];
    preTestTab.props.onClick();
    listTree = renderList();
    assert.equal(seenQueueQueries[seenQueueQueries.length - 1].certificateType, "PRE_TEST");

    const paoTab = collectNodes(listTree, (n) => n.type === "button" && textContent(n).includes("PAO Leak Test Inspection"))[0];
    paoTab.props.onClick();
    listTree = renderList();
    assert.equal(seenQueueQueries[seenQueueQueries.length - 1].certificateType, "PAO_LEAK_TEST");

    // Pre-Test & PAO QC Modal verification
    const qcHooks = createHooks();
    const QReact = qcHooks.React;
    const qcUi = makeUiStubs(QReact);
    let submittedPayload = null;
    let activeReq = {
      _id: "req-pt-1",
      certificateType: "PRE_TEST",
      requestNumber: "QC-PT-000001",
      workOrder: "wo1",
      workOrderNo: "WO-000101",
      customerName: "Apex Cleanrooms",
      status: "QC_IN_PROGRESS",
      updatedAt: "2026-12-26T10:00:00Z",
      sourceSnapshot: { itemName: "HEPA H13", partCode: "NFB-0001", filterCleaning: "Non-Cleanable", testedAsPer: "EN 1822" },
      specificationSnapshot: { testedDate: "2026-12-22" },
      qcResults: { overallQcResult: "PENDING" },
      auditHistory: [],
    };

    const modalMod = await compileJsxModule("src/pages/quality/CoilQcInspectionModal.jsx", (id) => {
      if (id === "react") return { ...QReact, default: QReact };
      if (id === "lucide-react") return iconStub;
      if (id.includes("AuthContext")) return { useAuth: () => ({ hasPermission: () => true }) };
      if (id.includes("certificateTypes")) return certificateTypes;
      if (id.includes("components/ui/Modal")) return { __esModule: true, default: qcUi.Modal };
      if (id.includes("components/ui/Button")) return { __esModule: true, default: qcUi.Button };
      if (id.includes("components/ui/StatusBadge")) return { __esModule: true, default: qcUi.StatusBadge };
      if (id.includes("components/ui/Alert")) return { __esModule: true, default: qcUi.Alert };
      if (id.includes("components/ui/FormField")) return { __esModule: true, ...qcUi };
      if (id.includes("certificatesApi")) {
        return {
          useGetCoilInspectionByIdQuery: () => ({ data: { inspectionRequest: activeReq }, isLoading: false, error: null, refetch: () => {} }),
          useStartCoilQcInspectionMutation: () => [async () => ({}), { isLoading: false }],
          useSubmitCoilQcInspectionMutation: () => [
            (body) => {
              submittedPayload = body;
              return { unwrap: async () => ({ inspectionRequest: activeReq, message: "Submitted" }) };
            },
            { isLoading: false },
          ],
          useReturnCoilQcInspectionMutation: () => [() => ({ unwrap: async () => ({}) }), { isLoading: false }],
        };
      }
      return () => null;
    });

    const QcModal = modalMod.default;
    const renderModal = () => {
      qcHooks.reset();
      return QcModal({ isOpen: true, onClose: () => {}, requestId: activeReq._id, onSuccess: () => {} });
    };

    let tree = renderModal();
    tree = renderModal();
    collectNodes(tree, (n) => n.props?.["data-qc-pretest"] === "initialPressureDrop")[0].props.onChange({ target: { value: "24 mm WC" } });
    collectNodes(tree, (n) => n.props?.["data-qc-pretest"] === "finalPressureDrop")[0].props.onChange({ target: { value: "68 mm WC" } });
    collectNodes(tree, (n) => n.props?.["data-qc-pretest"] === "operatingTemperature")[0].props.onChange({ target: { value: "30 °C" } });
    collectNodes(tree, (n) => n.props?.["data-qc-pretest"] === "maximumOperatingTemperature")[0].props.onChange({ target: { value: "120 °C" } });
    collectNodes(tree, (n) => n.props?.["data-qc-pretest"] === "preTestResult")[0].props.onChange({ target: { value: "OK" } });
    tree = renderModal();
    await collectNodes(tree, (n) => n.type === "form")[0].props.onSubmit({ preventDefault() {} });
    assert.equal(submittedPayload.initialPressureDrop, "24 mm WC");
    assert.equal(submittedPayload.preTestResult, "OK");

    // Switch to PAO_LEAK_TEST request & test ISO >0.01% OK block + valid submission
    submittedPayload = null;
    activeReq = {
      _id: "req-pao-1",
      certificateType: "PAO_LEAK_TEST",
      requestNumber: "QC-PAO-000001",
      workOrder: "wo1",
      workOrderNo: "WO-000601",
      customerName: "ACG Pharma",
      status: "QC_IN_PROGRESS",
      updatedAt: "2026-12-26T10:01:00Z",
      sourceSnapshot: { filterGradeCode: "EU13/H13", equipmentCodeArea: "AHU FILTER" },
      specificationSnapshot: { batchNo: "XC061", testedDate: "2026-12-03" },
      qcResults: { overallQcResult: "PENDING" },
      auditHistory: [],
    };
    tree = renderModal();
    tree = renderModal();
    collectNodes(tree, (n) => n.props?.["data-qc-pao"] === "upstreamConcentration")[0].props.onChange({ target: { value: "100%" } });
    collectNodes(tree, (n) => n.props?.["data-qc-pao"] === "leakagePercentage")[0].props.onChange({ target: { value: "0.025%" } });
    collectNodes(tree, (n) => n.props?.["data-qc-pao"] === "paoTestResult")[0].props.onChange({ target: { value: "OK" } });
    tree = renderModal();
    await collectNodes(tree, (n) => n.type === "form")[0].props.onSubmit({ preventDefault() {} });
    tree = renderModal();
    assert.match(textContent(tree), /0\.01%/);
    assert.equal(submittedPayload, null);

    collectNodes(tree, (n) => n.props?.["data-qc-pao"] === "leakagePercentage")[0].props.onChange({ target: { value: "0.000%" } });
    collectNodes(tree, (n) => n.props?.["data-qc-pao"] === "remark")[0].props.onChange({ target: { value: "Passes" } });
    tree = renderModal();
    await collectNodes(tree, (n) => n.type === "form")[0].props.onSubmit({ preventDefault() {} });
    assert.equal(submittedPayload.upstreamConcentration, "100%");
    assert.equal(submittedPayload.leakagePercentage, "0.000%");
    assert.equal(submittedPayload.paoTestResult, "OK");
    assert.equal(submittedPayload.remark, "Passes");
  });
});
