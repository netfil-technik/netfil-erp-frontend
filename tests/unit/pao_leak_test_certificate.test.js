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

describe("PAO Leak Test Certificate - Frontend Tests", () => {
  test("1. PAO_LEAK_TEST route registered in App.jsx & PaoLeakTestCertificateList queries PAO_LEAK_TEST eligibility", async () => {
    const paoMeta = certificateTypes.CERTIFICATE_TYPE_BY_CODE.get("PAO_LEAK_TEST");
    assert.equal(paoMeta?.isImplemented, true);
    assert.equal(paoMeta?.path, "/certificates/pao-leak-test");

    const appSrc = fs.readFileSync(path.resolve(FRONTEND_ROOT, "src/App.jsx"), "utf8");
    assert.match(appSrc, /path="\/certificates\/pao-leak-test"/);
    assert.match(appSrc, /PaoLeakTestCertificateList/);

    const hooks = createHooks();
    const { React } = hooks;
    let capturedQueryArgs = null;

    const listMod = await compileJsxModule("src/pages/certificates/PaoLeakTestCertificateList.jsx", (id) => {
      if (id === "react") return { ...React, default: React };
      if (id === "lucide-react") return iconStub;
      if (id === "react-router-dom") return { Link: ({ children, to }) => React.createElement("a", { href: to }, children) };
      if (id.includes("AuthContext")) return { useAuth: () => ({ hasPermission: () => true }) };
      if (id.includes("certificateTypes")) return certificateTypes;
      if (id.includes("certificateService")) return { downloadCertificatePdf: async () => {} };
      if (id.includes("certificatesApi")) {
        return {
          useGetEligibleCertificateItemsQuery: (params) => {
            capturedQueryArgs = params;
            return {
              data: {
                items: [
                  {
                    workOrderId: "wo1",
                    workOrderItemId: "woi1",
                    workOrderNo: "WO-000601",
                    customerName: "M/s. ACG Pharma Tech. Pvt. Ltd.",
                    itemName: "HEPA H13 FILTER",
                    filterGradeCode: "EU13/H13",
                    filterItemCode: "0926/30079",
                    cfmDisplay: "650 ft³/min OR 1104 m³/hr",
                    quantity: 1,
                    uomCode: "Nos",
                    isEligible: true,
                    canPrepareSpec: true,
                    canGenerate: false,
                    certificateStatus: "NOT_GENERATED",
                    serialPreviewFormat: "1226/XXXXXX",
                    activeCertificates: [],
                  },
                ],
                total: 1,
                totalPages: 1,
                summary: { totalItems: 1, eligibleItems: 1, nonApplicableItems: 0, generatedCount: 0, pendingCount: 1 },
              },
              isLoading: false,
              isFetching: false,
              error: null,
              refetch: () => {},
            };
          },
        };
      }
      if (id.includes("DataTable")) {
        return ({ columns, data }) =>
          React.createElement("div", {}, data.map((row, idx) =>
            React.createElement("div", { key: idx }, columns.map((c) => (c.render ? c.render(row[c.key], row, idx) : row[c.key])))
          ));
      }
      if (id.includes("StatusBadge")) return ({ label, status }) => React.createElement("span", {}, label || status);
      if (id.includes("Button")) return ({ children, ...p }) => React.createElement("button", p, children);
      if (id.includes("FormField")) {
        return {
          Input: (p) => React.createElement("input", p),
          Select: ({ children, ...p }) => React.createElement("select", p, children),
        };
      }
      if (id.includes("PaoLeakTestCertificateModal")) return () => null;
      if (id.includes("CertificateDetailModal")) return () => null;
      return ({ children, title }) => React.createElement("div", {}, title, children);
    });

    const PaoList = listMod.default;
    const tree = PaoList({});
    assert.equal(capturedQueryArgs.certificateType, "PAO_LEAK_TEST");
    const txt = textContent(tree);
    assert.match(txt, /PAO Leak Test/);
    assert.match(txt, /M\/s\. ACG Pharma Tech\. Pvt\. Ltd\./);
    assert.match(txt, /EU13\/H13/);
    assert.match(txt, /Prepare Spec \/ Send to QC/);
  });

  test("2. PaoLeakTestCertificateModal enforces Cert->QC split, shows approved QC results read-only, generates final cert, and renders CertificateDetailModal", async () => {
    const hooks = createHooks();
    const { React } = hooks;
    let draftPayload = null;
    let sendPayload = null;
    let generatedPayload = null;
    let failFirst = true;
    let mockWorkflow = null;

    const modalMod = await compileJsxModule("src/pages/certificates/PaoLeakTestCertificateModal.jsx", (id) => {
      if (id === "react") return { ...React, default: React };
      if (id === "lucide-react") return iconStub;
      if (id.includes("AuthContext")) return { useAuth: () => ({ hasPermission: () => true }) };
      if (id.includes("StatusBadge")) return ({ label, status }) => React.createElement("span", {}, label || status);
      if (id.includes("certificateTypes")) return certificateTypes;
      if (id.includes("certificatesApi")) {
        return {
          useGetCertificatePrefillQuery: () => ({
            data: {
              prefill: {
                workOrderId: "wo1",
                workOrderItemId: "woi1",
                workOrderNo: "WO-000601",
                customerName: "M/s. ACG Pharma Tech. Pvt. Ltd.",
                batchNo: "XC061",
                testCarriedOut: "PAO Leak Test",
                equipmentUsed: "Aerosol Photometer\nModel No. - ATI, 2I, Sr. No. 29282",
                calibrationDate: "07-Mar-23",
                dueDate: "06-Mar-24",
                traceability: "ATI",
                equipmentCodeArea: "AHU FILTER",
                filterGradeCode: "EU13/H13",
                filterItemCode: "0926/30079",
                itemName: "HEPA H13 FILTER",
                quantity: 1,
                uomCode: "Nos",
                cfmDisplay: "650 ft³/min OR 1104 m³/hr",
                acceptanceCriteria: certificateTypes.PAO_LEAK_TEST_TEMPLATE.acceptanceCriteria,
                serialNumbers: [],
                availableSourceUnits: [],
                isSerialized: false,
                serialStatuses: [],
                serialPreviewFormat: "1226/XXXXXX",
                missingCriticalFields: [],
                missingSpecFields: [],
                inspectionRequest: mockWorkflow,
                coilWorkflow: mockWorkflow,
              },
            },
            isLoading: false,
            error: null,
            refetch: () => {},
          }),
          useSaveCoilInspectionDraftMutation: () => [
            (payload) => ({
              unwrap: async () => {
                if (failFirst) {
                  failFirst = false;
                  throw { data: { message: "Temporary network error" } };
                }
                draftPayload = payload;
                return { inspectionRequest: { _id: "req-pao-1", status: "DRAFT" }, message: "Draft saved" };
              },
            }),
            { isLoading: false },
          ],
          useSendCoilInspectionToQcMutation: () => [
            (payload) => ({
              unwrap: async () => {
                sendPayload = payload;
                return { inspectionRequest: { _id: "req-pao-1", status: "PENDING_QC" }, message: "Sent to QC" };
              },
            }),
            { isLoading: false },
          ],
          useGenerateCertificateMutation: () => [
            (payload) => ({
              unwrap: async () => {
                generatedPayload = payload;
                return { certificate: { _id: "pao1", certificateType: "PAO_LEAK_TEST", serialNumber: "1226/000001", certificateNumber: "CERT-PAO-000001" } };
              },
            }),
            { isLoading: false },
          ],
          useReissueCertificateMutation: () => [() => ({ unwrap: async () => ({}) }), { isLoading: false }],
        };
      }
      if (id.includes("Modal")) return ({ children, footer, title }) => React.createElement("div", {}, title, children, footer);
      if (id.includes("Button")) return ({ children, ...p }) => React.createElement("button", p, children);
      if (id.includes("Alert")) return ({ message }) => React.createElement("div", {}, message);
      if (id.includes("FormField")) {
        return {
          FormField: ({ label, children }) => React.createElement("div", { "data-label": label }, label, children),
          Input: (p) => React.createElement("input", p),
          Select: ({ children, ...p }) => React.createElement("select", p, children),
          Textarea: (p) => React.createElement("textarea", p),
        };
      }
      return ({ children }) => React.createElement("div", {}, children);
    });

    const PaoModal = modalMod.default;
    const render = () => {
      hooks.reset();
      return PaoModal({ isOpen: true, onClose: () => {}, workOrderId: "wo1", workOrderItemId: "woi1", onSuccess: () => {} });
    };

    let tree = render();
    const txt = textContent(tree);
    assert.match(txt, /M\/s\. ACG Pharma Tech\. Pvt\. Ltd\./);
    assert.match(txt, /Aerosol Photometer/);
    assert.match(txt, /650 ft³\/min OR 1104 m³\/hr/);
    assert.match(txt, /AS PER ISO-14644-1 LEAKAGE SHOULD NOT BE MORE THAN 0\.01%/);
    // Certificate Team cannot enter measured Upstream Conc or Leakage (%) in spec mode
    assert.equal(collectNodes(tree, (n) => n.type === "input" && String(n.props?.placeholder || "").includes("0.000%")).length, 0);

    // Trigger transient API failure -> batchNo preserved -> retry Send to QC succeeds
    const sendBtn1 = collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Send to QC"))[0];
    await sendBtn1.props.onClick();
    tree = render();
    assert.match(textContent(tree), /Temporary network error/);

    const sendBtn2 = collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Send to QC"))[0];
    await sendBtn2.props.onClick();
    assert.equal(draftPayload.certificateType, "PAO_LEAK_TEST");
    assert.equal(draftPayload.batchNo, "XC061");
    assert.equal(sendPayload.requestId, "req-pao-1");

    // Stage 3: Ready for Certificate after QC PASS -> shows approved measurements read-only & generates certificate
    mockWorkflow = {
      _id: "req-pao-1",
      requestNumber: "QC-PAO-000001",
      status: "READY_FOR_CERTIFICATE",
      specificationSnapshot: { batchNo: "XC061", equipmentCodeArea: "AHU FILTER", testedDate: "2026-12-03" },
      qcResults: {
        upstreamConcentration: "100%",
        leakagePercentage: "0.000%",
        paoTestResult: "OK",
        remark: "Passes",
        witnessedBy: "Client QA Engineer",
        overallQcResult: "PASSED",
      },
    };
    render();
    const reviewTree = render();
    const reviewTxt = textContent(reviewTree);
    assert.match(reviewTxt, /100%/);
    assert.match(reviewTxt, /0\.000%/);
    assert.match(reviewTxt, /Passes/);
    const genBtn = collectNodes(reviewTree, (n) => n.type === "button" && textContent(n).includes("Generate PAO Certificate"))[0];
    assert.ok(genBtn);
    await genBtn.props.onClick();
    assert.equal(generatedPayload.certificateType, "PAO_LEAK_TEST");
    assert.equal(generatedPayload.coilInspectionRequestId, "req-pao-1");
    assert.equal(generatedPayload.testResults, undefined);

    // Verify CertificateDetailModal displays PAO Leak Test fields cleanly
    const detailHooks = createHooks();
    const DReact = detailHooks.React;
    const detailMod = await compileJsxModule("src/pages/certificates/CertificateDetailModal.jsx", (id) => {
      if (id === "react") return { ...DReact, default: DReact };
      if (id === "lucide-react") return iconStub;
      if (id.includes("AuthContext")) return { useAuth: () => ({ hasPermission: () => true }) };
      if (id.includes("certificateTypes")) return certificateTypes;
      if (id.includes("certificateService")) return { openCertificatePdf: async () => {}, downloadCertificatePdf: async () => {} };
      if (id.includes("certificatesApi")) {
        return {
          useGetCertificateByIdQuery: () => ({
            data: {
              certificate: {
                _id: "pao1",
                certificateType: "PAO_LEAK_TEST",
                certificateNumber: "CERT-PAO-000001",
                serialNumber: "1226/000001",
                status: "GENERATED",
                isActiveVersion: true,
                testedDate: "2026-12-03T10:00:00Z",
                customerName: "M/s. ACG Pharma Tech. Pvt. Ltd.",
                workOrderNo: "WO-000601",
                quantity: 1,
                uomCode: "Nos",
                manufacturer: "NETFIL TECHNIK PVT. LTD., Pune",
                sourceSnapshot: {
                  batchNo: "XC061",
                  equipmentUsed: "Aerosol Photometer",
                  calibrationDate: "07-Mar-23",
                  dueDate: "06-Mar-24",
                  traceability: "ATI",
                  equipmentCodeArea: "AHU FILTER",
                  filterGradeCode: "EU13/H13",
                  filterItemCode: "0926/30079",
                  cfmDisplay: "650 ft³/min OR 1104 m³/hr",
                  acceptanceCriteria: certificateTypes.PAO_LEAK_TEST_TEMPLATE.acceptanceCriteria,
                },
                testResults: {
                  upstreamConcentration: "100%",
                  leakagePercentage: "0.000%",
                  paoTestResult: "OK",
                  remark: "Passes",
                },
              },
              revisionHistory: [],
            },
            isLoading: false,
            error: null,
          }),
        };
      }
      if (id.includes("Modal")) return ({ children, title, footer }) => DReact.createElement("div", {}, title, children, footer);
      if (id.includes("StatusBadge")) return ({ status }) => DReact.createElement("span", {}, status);
      if (id.includes("Alert")) return () => null;
      if (id.includes("Button")) return ({ children, ...p }) => DReact.createElement("button", p, children);
      return () => null;
    });

    const DetailModal = detailMod.default;
    const detailTxt = textContent(DetailModal({ isOpen: true, onClose: () => {}, certificateId: "pao1" }));
    assert.match(detailTxt, /PAO Leak Test Certificate: CERT-PAO-000001/);
    assert.match(detailTxt, /Equipment & Calibration Snapshot/);
    assert.match(detailTxt, /XC061/);
    assert.match(detailTxt, /650 ft³\/min OR 1104 m³\/hr/);
    assert.match(detailTxt, /0\.000%/);
  });

  test("3. WorkOrderDetailModal manages Pre-Test and PAO Leak Test independently per Work Order item", async () => {
    const hooks = createHooks();
    const { React } = hooks;
    const downloadedCalls = [];

    const woDetailMod = await compileJsxModule("src/pages/work-orders/WorkOrderDetailModal.jsx", (id) => {
      if (id === "react") return { ...React, default: React };
      if (id === "lucide-react") return iconStub;
      if (id.includes("AuthContext")) return { useAuth: () => ({ hasPermission: () => true }) };
      if (id.includes("certificateTypes")) return certificateTypes;
      if (id.includes("workOrdersApi")) {
        return {
          useGetWorkOrderByIdQuery: () => ({
            data: {
              workOrder: {
                _id: "wo1",
                workOrderNo: "WO-000801",
                status: "COMPLETED",
                source: "SALES_ORDER",
                productionQuantity: 7,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
                statusHistory: [{ status: "COMPLETED", performedAt: new Date().toISOString(), performedBy: { username: "admin" } }],
                items: [
                  { _id: "woi1", itemName: "SUPER-H13-610X610X300", itemCode: "NFB-0001", productionQuantity: 2 },
                  { _id: "woi2", itemName: "PRE-G4-305X305X50", itemCode: "NFF-0002", productionQuantity: 5 },
                ],
              },
              items: [],
            },
            isLoading: false,
            error: null,
            refetch: () => {},
          }),
          useGetWorkOrderAttachmentsQuery: () => ({ data: { attachments: [] }, isLoading: false, refetch: () => {} }),
        };
      }
      if (id.includes("certificatesApi")) {
        return {
          useGetWorkOrderCertificatesQuery: () => ({
            data: {
              items: [
                {
                  workOrderId: "wo1",
                  workOrderItemId: "woi1",
                  itemName: "SUPER-H13-610X610X300",
                  partCode: "NFB-0001",
                  euGrade: "EU-13",
                  quantity: 2,
                  uomCode: "Nos",
                  isSerialized: true,
                  certificateTypes: [
                    {
                      certificateType: "PRE_TEST",
                      certificateName: "Pre-Test Certificate",
                      applicable: true,
                      certificateStatus: "GENERATED",
                      canGenerate: false,
                      activeCertificate: { _id: "pt1", serialNumber: "1226/000001", certificateNumber: "CERT-PT-000001" },
                      activeCertificates: [{ _id: "pt1", serialNumber: "1226/000001", certificateNumber: "CERT-PT-000001" }],
                    },
                    {
                      certificateType: "PAO_LEAK_TEST",
                      certificateName: "PAO Leak Test",
                      applicable: true,
                      certificateStatus: "NOT_GENERATED",
                      canPrepareSpec: false,
                      canGenerate: true,
                      inspectionWorkflow: { status: "READY_FOR_CERTIFICATE", overallQcResult: "PASSED", requestNumber: "QC-PAO-000001" },
                      availableSourceUnits: ["U-1"],
                      activeCertificate: null,
                      activeCertificates: [],
                    },
                  ],
                },
                {
                  workOrderId: "wo1",
                  workOrderItemId: "woi2",
                  itemName: "PRE-G4-305X305X50",
                  partCode: "NFF-0002",
                  quantity: 5,
                  uomCode: "Nos",
                  isSerialized: false,
                  certificateTypes: [
                    {
                      certificateType: "PRE_TEST",
                      certificateName: "Pre-Test Certificate",
                      applicable: true,
                      certificateStatus: "NOT_GENERATED",
                      canPrepareSpec: true,
                      canGenerate: false,
                      activeCertificate: null,
                      activeCertificates: [],
                    },
                    {
                      certificateType: "PAO_LEAK_TEST",
                      certificateName: "PAO Leak Test",
                      applicable: false,
                      eligibilityReason: "PAO Leak Test applies only to HEPA / ULPA Filter items (classified as PRE FILTER)",
                      certificateStatus: "NOT_APPLICABLE",
                      canGenerate: false,
                      activeCertificate: null,
                      activeCertificates: [],
                    },
                  ],
                },
              ],
            },
            isLoading: false,
            refetch: () => {},
          }),
        };
      }
      if (id.includes("workOrderService")) return { printWorkOrderPdf: async () => {} };
      if (id.includes("certificateService")) {
        return { downloadCertificatePdf: async (idArg, noArg) => { downloadedCalls.push({ idArg, noArg }); } };
      }
      if (id.includes("PreTestCertificateModal")) return ({ isOpen, workOrderItemId }) => (isOpen ? React.createElement("div", {}, `PRE_MODAL:${workOrderItemId}`) : null);
      if (id.includes("PaoLeakTestCertificateModal")) return ({ isOpen, workOrderItemId }) => (isOpen ? React.createElement("div", {}, `PAO_MODAL:${workOrderItemId}`) : null);
      if (id.includes("CertificateDetailModal")) return () => null;
      if (id.includes("WorkOrderEditModal") || id.includes("WorkOrderActionModal") || id.includes("WorkOrderAttachmentsSection")) return () => null;
      if (id.includes("Modal")) return ({ children, footer }) => React.createElement("div", {}, children, footer);
      if (id.includes("StatusBadge")) return ({ label, status }) => React.createElement("span", {}, label || status);
      if (id.includes("Button")) return ({ children, ...p }) => React.createElement("button", p, children);
      if (id.includes("Alert")) return () => null;
      return () => null;
    });

    const WorkOrderDetailModal = woDetailMod.default;
    const renderWo = () => {
      hooks.reset();
      return WorkOrderDetailModal({ isOpen: true, workOrderId: "wo1", onClose: () => {} });
    };

    let tree = renderWo();
    const txt = textContent(tree);
    assert.match(txt, /SUPER-H13-610X610X300/);
    assert.match(txt, /PRE-G4-305X305X50/);
    assert.match(txt, /Pre-Test Certificate/);
    assert.match(txt, /PAO Leak Test/);
    assert.match(txt, /1226\/000001 \(CERT-PT-000001\)/);
    assert.match(txt, /PAO Leak Test applies only to HEPA \/ ULPA Filter items/);
    assert.match(txt, /Status History Log/);

    // PDF download calls existing certificate ID
    const pdfBtns = collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("PDF") && String(n.props?.title || "").includes("CERT-PT-000001"));
    assert.equal(pdfBtns.length, 1);
    await pdfBtns[0].props.onClick();
    assert.deepEqual(downloadedCalls, [{ idArg: "pt1", noArg: "CERT-PT-000001" }]);

    // Clicking Generate on woi1 PAO row opens PaoLeakTestCertificateModal (not PreTestCertificateModal!)
    const paoGenBtn = collectNodes(tree, (n) => n.type === "button" && textContent(n).trim() === "Generate")[0];
    assert.ok(paoGenBtn);
    paoGenBtn.props.onClick();
    tree = renderWo();
    assert.match(textContent(tree), /PAO_MODAL:woi1/);
    assert.doesNotMatch(textContent(tree), /PRE_MODAL:woi1/);
  });
});
