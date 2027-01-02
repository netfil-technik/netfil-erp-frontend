import test, { describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";
import * as certificateTypes from "../../src/constants/certificateTypes.js";
import * as sidebarHover from "../../src/utils/sidebarHover.js";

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
    useCallback(fn) {
      return fn;
    },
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

describe("Certificates Module (Phase 1: Pre-Test Certificate) - Frontend", () => {
  test("1. Navigation registry defines Certificates parent tab sub-tabs & RBAC gating in MainLayout", async () => {
    assert.equal(certificateTypes.CERTIFICATE_TYPES.length, 7);
    assert.deepEqual(
      certificateTypes.CERTIFICATE_TYPES.filter((t) => t.isImplemented).map((t) => t.code),
      ["PRE_TEST", "PAO_LEAK_TEST", "COIL_TEST_CERTIFICATE", "AHU_TEST_CERTIFICATE"]
    );

    const hooks = createHooks();
    const { React } = hooks;
    globalThis.window = {
      innerWidth: 1280,
      matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }),
      addEventListener() {},
      removeEventListener() {},
    };
    globalThis.document = { addEventListener() {}, removeEventListener() {} };

    let allowedPerms = ["WORK_ORDER_VIEW"];
    const mod = await compileJsxModule("src/layouts/MainLayout.jsx", (id) => {
      if (id === "react") return { ...React, default: React };
      if (id === "lucide-react") return iconStub;
      if (id === "react-router-dom") {
        return {
          Outlet: () => React.createElement("div", {}, "Outlet"),
          NavLink: ({ children, to, ...p }) =>
            React.createElement("a", { href: to, ...p }, typeof children === "function" ? children({ isActive: false }) : children),
          useNavigate: () => () => {},
          useLocation: () => ({ pathname: "/certificates/pre-test" }),
        };
      }
      if (id.includes("AuthContext")) {
        return {
          useAuth: () => ({
            user: { username: "tester" },
            logout: () => {},
            isAdmin: false,
            hasPermission: (p) => (Array.isArray(p) ? p.some((x) => allowedPerms.includes(x)) : allowedPerms.includes(p)),
          }),
        };
      }
      if (id.includes("app/hooks")) {
        return {
          useAppDispatch: () => () => {},
          useAppSelector: (sel) => (typeof sel === "function" ? sel() : ""),
        };
      }
      if (id.includes("uiSlice")) {
        const fn = () => ({});
        return new Proxy({}, {
          get: (_, k) => {
            if (k === "selectSidebarExpandedGroups") return () => ({ "production-module": true, "certificates-module": true });
            if (k === "selectSearchQuery") return () => "";
            if (String(k).startsWith("select")) return () => false;
            return fn;
          },
        });
      }
      if (id.includes("sidebarHover")) return sidebarHover;
      if (id.includes("certificateTypes")) return certificateTypes;
      return () => null;
    });

    const MainLayout = mod.default;

    hooks.reset();
    const deniedTree = MainLayout({});
    const deniedAside = collectNodes(deniedTree, (n) => n.type === "aside")[0];
    assert.doesNotMatch(textContent(deniedAside), /Pre-Test Certificate/);

    allowedPerms = ["WORK_ORDER_VIEW", "CERTIFICATE_VIEW"];
    hooks.reset();
    const grantedTree = MainLayout({});
    const grantedAside = collectNodes(grantedTree, (n) => n.type === "aside")[0];
    const grantedText = textContent(grantedAside);
    assert.match(grantedText, /Certificates/);
    assert.match(grantedText, /Pre-Test Certificate/);
    assert.match(grantedText, /AHU Leakage Test Certificate/);
    assert.match(grantedText, /PAO Leak Test/);
    assert.match(grantedText, /Coil Test Certificate/);
    assert.doesNotMatch(grantedText, /Water Coil Test Certificate/);
    assert.doesNotMatch(grantedText, /Steam Coil Test Certificate/);
    assert.doesNotMatch(grantedText, /Certificate Inspections/);

    allowedPerms = ["QC_CERTIFICATE_VIEW"];
    hooks.reset();
    const qcGrantedTree = MainLayout({});
    const qcAside = collectNodes(qcGrantedTree, (n) => n.type === "aside")[0];
    assert.match(textContent(qcAside), /Quality Control/);
    assert.match(textContent(qcAside), /Certificate Inspections/);
  });

  test("2. PreTestCertificateList & PreTestCertificateModal enforce Certificate Team Spec->SendToQC->Generate split & locked serial", async () => {
    const hooks = createHooks();
    const { React } = hooks;
    let sendToQcPayload = null;
    let generatedPayload = null;
    let shouldFailFirstSend = true;
    let mockPrefillWorkflow = null;

    const listMod = await compileJsxModule("src/pages/certificates/PreTestCertificateList.jsx", (id) => {
      if (id === "react") return { ...React, default: React };
      if (id === "lucide-react") return iconStub;
      if (id === "react-router-dom") return { Link: ({ children, to }) => React.createElement("a", { href: to }, children) };
      if (id.includes("AuthContext")) return { useAuth: () => ({ hasPermission: () => true }) };
      if (id.includes("certificateTypes")) return certificateTypes;
      if (id.includes("certificateService")) return { downloadCertificatePdf: async () => {} };
      if (id.includes("certificatesApi")) {
        return {
          useGetEligibleCertificateItemsQuery: () => ({
            data: {
              items: [
                {
                  workOrderId: "wo1",
                  workOrderItemId: "woi1",
                  workOrderNo: "WO-000101",
                  customerName: "Apex Cleanrooms Pvt Ltd",
                  poNumber: "PO-APX-901",
                  itemName: "SUPER-H13-610X610X300",
                  partCode: "NFB-0001",
                  size: "610 × 610 × 300 mm",
                  quantity: 2,
                  uomCode: "Nos",
                  isSerialized: false,
                  isEligible: true,
                  canPrepareSpec: true,
                  canGenerate: false,
                  certificateStatus: "NOT_GENERATED",
                  serialPreviewFormat: "1226/XXXXXX",
                  serialStatuses: [],
                  activeCertificates: [],
                },
                {
                  workOrderId: "wo1",
                  workOrderItemId: "woi1b",
                  workOrderNo: "WO-000102",
                  customerName: "Apex Cleanrooms Pvt Ltd",
                  poNumber: "PO-APX-902",
                  itemName: "HEPA-H14-610X610",
                  partCode: "NFB-0002",
                  size: "610 × 610 × 300 mm",
                  quantity: 1,
                  uomCode: "Nos",
                  isSerialized: false,
                  isEligible: true,
                  canPrepareSpec: false,
                  canGenerate: true,
                  certificateStatus: "NOT_GENERATED",
                  inspectionWorkflow: { status: "READY_FOR_CERTIFICATE", overallQcResult: "PASSED", requestNumber: "QC-PT-000001" },
                  serialPreviewFormat: "1226/XXXXXX",
                  serialStatuses: [],
                  activeCertificates: [],
                },
                {
                  workOrderId: "wo1",
                  workOrderItemId: "woi2",
                  workOrderNo: "WO-000101",
                  customerName: "Apex Cleanrooms Pvt Ltd",
                  itemName: "Cleanroom AHU 5000",
                  isEligible: false,
                  canGenerate: false,
                  applicableCertificateName: "AHU Leakage Test Certificate",
                  certificateStatus: "NOT_APPLICABLE",
                  serialStatuses: [],
                  activeCertificates: [],
                },
              ],
              total: 2,
              totalPages: 1,
              summary: { totalItems: 2, eligibleItems: 1, nonApplicableItems: 1, generatedCount: 0, pendingCount: 1 },
            },
            isLoading: false,
            isFetching: false,
            error: null,
            refetch: () => {},
          }),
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
      if (id.includes("PreTestCertificateModal")) return () => null;
      if (id.includes("CertificateDetailModal")) return () => null;
      return ({ children, title, subtitle }) => React.createElement("div", {}, title, subtitle, children);
    });

    const PreTestCertificateList = listMod.default;
    hooks.reset();
    const listTree = PreTestCertificateList({});
    const listTxt = textContent(listTree);
    assert.match(listTxt, /WO-000101/);
    assert.match(listTxt, /SUPER-H13-610X610X300/);
    assert.match(listTxt, /Auto\s*\(\s*1226\/XXXXXX\s*\)/);
    assert.match(listTxt, /Spec Not Started/);
    assert.match(listTxt, /Prepare Spec \/ Send to QC/);
    assert.match(listTxt, /Generate Certificate/);
    assert.match(listTxt, /Not Applicable/);

    // PreTestCertificateModal verification
    const modalHooks = createHooks();
    const MReact = modalHooks.React;
    const modalMod = await compileJsxModule("src/pages/certificates/PreTestCertificateModal.jsx", (id) => {
      if (id === "react") return { ...MReact, default: MReact };
      if (id === "lucide-react") return iconStub;
      if (id.includes("AuthContext")) return { useAuth: () => ({ hasPermission: () => true }) };
      if (id.includes("StatusBadge")) return ({ label, status }) => MReact.createElement("span", {}, label || status);
      if (id.includes("certificateTypes")) return certificateTypes;
      if (id.includes("certificatesApi")) {
        return {
          useGetCertificatePrefillQuery: () => ({
            data: {
              prefill: {
                workOrderId: "wo1",
                workOrderItemId: "woi1",
                workOrderNo: "WO-000101",
                customerName: "Apex Cleanrooms Pvt Ltd",
                poNumber: "PO-APX-901",
                quantity: 2,
                uomCode: "Nos",
                manufacturer: "NETFIL TECHNIK PVT. LTD., Pune",
                size: "610 × 610 × 300 mm",
                filterType: "Super - Box Type",
                model: "SUPER-H13-610X610X300",
                partCode: "NFB-0001",
                itemName: "SUPER-H13-610X610X300",
                euGrade: "EU-13",
                mocFrame: "SS304",
                mocMedia: "Sub Micronic Fiber Glass",
                efficiency: "99.97% @ 0.3 micron",
                micronRating: "0.3 micron",
                capacityCfm: "1800",
                filterCleaning: "Non-Cleanable",
                testedAsPer: "EN 1822",
                ratedInitialPressureDrop: "25 mm WC",
                ratedFinalPressureDrop: "70 mm WC",
                ratedTemperature: "50-500",
                serialNumbers: [],
                availableSourceUnits: [],
                isSerialized: false,
                serialStatuses: [],
                serialPreviewFormat: "1226/XXXXXX",
                missingCriticalFields: [],
                missingSpecFields: [],
                inspectionRequest: mockPrefillWorkflow,
                coilWorkflow: mockPrefillWorkflow,
              },
            },
            isLoading: false,
            error: null,
            refetch: () => {},
          }),
          useSaveCoilInspectionDraftMutation: () => [
            (payload) => ({
              unwrap: async () => {
                if (shouldFailFirstSend) {
                  shouldFailFirstSend = false;
                  throw { data: { message: "Temporary network issue" } };
                }
                return { inspectionRequest: { _id: "req-pt-1", status: "DRAFT" }, message: "Draft saved" };
              },
            }),
            { isLoading: false },
          ],
          useSendCoilInspectionToQcMutation: () => [
            (payload) => ({
              unwrap: async () => {
                sendToQcPayload = payload;
                return { inspectionRequest: { _id: "req-pt-1", status: "PENDING_QC" }, message: "Sent to QC" };
              },
            }),
            { isLoading: false },
          ],
          useGenerateCertificateMutation: () => [
            (payload) => ({
              unwrap: async () => {
                generatedPayload = payload;
                return { certificate: { _id: "cert1", serialNumber: "1226/000001", certificateNumber: "CERT-PT-000001" } };
              },
            }),
            { isLoading: false },
          ],
          useReissueCertificateMutation: () => [() => ({ unwrap: async () => ({}) }), { isLoading: false }],
        };
      }
      if (id.includes("Modal")) return ({ children, footer, title }) => MReact.createElement("div", {}, title, children, footer);
      if (id.includes("Button")) return ({ children, ...p }) => MReact.createElement("button", p, children);
      if (id.includes("Alert")) return ({ message }) => MReact.createElement("div", {}, message);
      if (id.includes("FormField")) {
        return {
          FormField: ({ label, children }) => MReact.createElement("div", { "data-label": label }, label, children),
          Input: (p) => MReact.createElement("input", p),
          Select: ({ children, ...p }) => MReact.createElement("select", p, children),
          Textarea: (p) => MReact.createElement("textarea", p),
        };
      }
      return ({ children }) => MReact.createElement("div", {}, children);
    });

    const PreTestCertificateModal = modalMod.default;
    const renderModal = () => {
      modalHooks.reset();
      return PreTestCertificateModal({
        isOpen: true,
        onClose: () => {},
        workOrderId: "wo1",
        workOrderItemId: "woi1",
        onSuccess: () => {},
      });
    };

    let modalTree = renderModal();
    const modalTxt = textContent(modalTree);
    assert.match(modalTxt, /Apex Cleanrooms Pvt Ltd/);
    assert.match(modalTxt, /610 × 610 × 300 mm/);
    assert.match(modalTxt, /Sub Micronic Fiber Glass/);
    assert.match(modalTxt, /Filter Master Reference/);
    assert.match(modalTxt, /Measured Test Results/);
    assert.match(modalTxt, /Entered by QC/);
    // Certificate Team cannot enter QC measurements (no editable Init ΔP input in spec mode)
    assert.equal(collectNodes(modalTree, (n) => n.type === "input" && String(n.props?.placeholder || "").includes("Init ΔP")).length, 0);

    // Serial Number input is strictly read-only/disabled and displays auto-generated format
    const serialInput = collectNodes(modalTree, (n) => n.type === "input" && n.props?.["aria-label"] === "Certificate Serial Number")[0];
    assert.ok(serialInput);
    assert.equal(serialInput.props.readOnly, true);
    assert.equal(serialInput.props.disabled, true);
    assert.match(serialInput.props.value, /1226\/XXXXXX/);

    // 1st Send to QC fails cleanly -> error shown & entered testedDate preserved
    const sendBtn1 = collectNodes(modalTree, (n) => n.type === "button" && textContent(n).includes("Send to QC"))[0];
    await sendBtn1.props.onClick();
    modalTree = renderModal();
    assert.match(textContent(modalTree), /Temporary network issue/);

    // Retry Send to QC succeeds with PRE_TEST workflow
    const sendBtn2 = collectNodes(modalTree, (n) => n.type === "button" && textContent(n).includes("Send to QC"))[0];
    await sendBtn2.props.onClick();
    assert.ok(sendToQcPayload);
    assert.equal(sendToQcPayload.requestId, "req-pt-1");

    // Stage 3: Ready for Certificate after QC PASS renders read-only QC measurements & allows Generate Certificate
    mockPrefillWorkflow = {
      _id: "req-pt-1",
      requestNumber: "QC-PT-000001",
      status: "READY_FOR_CERTIFICATE",
      specificationSnapshot: { testedDate: "2026-12-22" },
      qcResults: {
        initialPressureDrop: "24 mm WC",
        finalPressureDrop: "68 mm WC",
        operatingTemperature: "30 °C",
        maximumOperatingTemperature: "120 °C",
        preTestResult: "OK",
        overallQcResult: "PASSED",
        comments: "Tested OK at 1800 CFM",
      },
    };
    renderModal();
    const reviewTree = renderModal();
    const reviewTxt = textContent(reviewTree);
    assert.match(reviewTxt, /24 mm WC/);
    assert.match(reviewTxt, /Tested OK at 1800 CFM/);
    const genBtn = collectNodes(reviewTree, (n) => n.type === "button" && textContent(n).includes("Generate Certificate"))[0];
    assert.ok(genBtn);
    await genBtn.props.onClick();
    assert.ok(generatedPayload);
    assert.equal(generatedPayload.certificateType, "PRE_TEST");
    assert.equal(generatedPayload.coilInspectionRequestId, "req-pt-1");
    assert.equal(generatedPayload.testResults, undefined);
  });

  test("3. WorkOrderDetailModal integrates Test Certificates Overview showing generated MMYY/000001 serial numbers", async () => {
    const hooks = createHooks();
    const { React } = hooks;

    const woDetailMod = await compileJsxModule("src/pages/work-orders/WorkOrderDetailModal.jsx", (id) => {
      if (id === "react") return { ...React, default: React };
      if (id === "lucide-react") return iconStub;
      if (id.includes("AuthContext")) return { useAuth: () => ({ hasPermission: () => true }) };
      if (id.includes("workOrdersApi")) {
        return {
          useGetWorkOrderByIdQuery: () => ({
            data: {
              workOrder: {
                _id: "wo1",
                workOrderNo: "WO-000101",
                status: "COMPLETED",
                source: "SALES_ORDER",
                productionQuantity: 2,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
                items: [{ _id: "woi1", itemName: "SUPER-H13", itemCode: "NFB-0001", productionQuantity: 2 }],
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
                  itemName: "SUPER-H13",
                  partCode: "NFB-0001",
                  applicable: true,
                  applicableCertificateName: "Pre-Test Certificate",
                  certificateStatus: "GENERATED",
                  canGenerate: false,
                  activeCertificate: { _id: "c1", serialNumber: "1226/000001", certificateNumber: "CERT-PT-000001" },
                  activeCertificates: [{ _id: "c1", serialNumber: "1226/000001", certificateNumber: "CERT-PT-000001" }],
                },
              ],
            },
            isLoading: false,
            refetch: () => {},
          }),
        };
      }
      if (id.includes("workOrderService")) return { printWorkOrderPdf: async () => {} };
      if (id.includes("certificateService")) return { downloadCertificatePdf: async () => {} };
      if (id.includes("Modal")) return ({ children, footer }) => React.createElement("div", {}, children, footer);
      if (id.includes("StatusBadge")) return ({ label, status }) => React.createElement("span", {}, label || status);
      if (id.includes("Button")) return ({ children, ...p }) => React.createElement("button", p, children);
      return () => null;
    });

    const WorkOrderDetailModal = woDetailMod.default;
    hooks.reset();
    const woTree = WorkOrderDetailModal({ isOpen: true, workOrderId: "wo1", onClose: () => {} });
    const woText = textContent(woTree);
    assert.match(woText, /Test Certificates & Item Eligibility/);
    assert.match(woText, /Pre-Test Certificate/);
    assert.match(woText, /1226\/000001 \(CERT-PT-000001\)/);
  });

  test("4. IST dates, 300ms search debounce, synchronous PDF popup & filename sanitization, and RTK reissue WO tag invalidation", async () => {
    // A. IST calendar date boundary in certificateTypes
    assert.equal(certificateTypes.formatCertDateInput("2026-12-31T18:29:59.000Z"), "2026-12-31");
    assert.equal(certificateTypes.formatCertDateInput("2026-12-31T18:30:01.000Z"), "2027-01-01");

    // B. certificateService synchronous popup & filename sanitization
    const events = [];
    const fakePopup = {
      closed: false,
      location: { href: "" },
      close() { events.push("popup_closed"); },
    };
    const fakeLink = { click() { events.push(`clicked:${this.download}`); } };
    globalThis.window = {
      open: (u, target) => {
        events.push(`window.open:${u}:${target}`);
        return fakePopup;
      },
      URL: {
        createObjectURL: () => "blob:cert-123",
        revokeObjectURL: () => {},
      },
    };
    globalThis.document = {
      createElement: () => fakeLink,
      body: { appendChild: () => {}, removeChild: () => {} },
    };
    globalThis.Blob = class FakeBlob {
      constructor(parts, opts) { this.parts = parts; this.type = opts?.type; }
    };

    const certSvc = await compileJsxModule("src/services/certificateService.js", (id) => {
      if (id === "./api" || id.endsWith("/api")) {
        return {
          __esModule: true,
          default: {
            get: async () => {
              events.push("api.get");
              return { data: new Uint8Array([1, 2, 3]) };
            },
          },
        };
      }
      return () => null;
    });

    assert.equal(certSvc.sanitizeCertificateFilename("CERT-PT/000001*?:test"), "CERT-PT_000001_test");
    await certSvc.openCertificatePdf("cert1");
    assert.equal(events[0], "window.open::_blank", "Popup must open synchronously before await api.get");
    assert.equal(events[1], "api.get");
    assert.equal(fakePopup.location.href, "blob:cert-123");

    await certSvc.downloadCertificatePdf("cert1", "1226/000001");
    assert.ok(events.includes("clicked:1226_000001.pdf"));

    // C. RTK Query reissueCertificate invalidates WO_${workOrderId}
    let capturedEndpoints = null;
    await compileJsxModule("src/features/certificates/certificatesApi.js", (id) => {
      if (id.includes("apiSlice")) {
        return {
          apiSlice: {
            injectEndpoints: ({ endpoints }) => {
              capturedEndpoints = endpoints({
                query: (cfg) => cfg,
                mutation: (cfg) => cfg,
              });
              return {};
            },
          },
        };
      }
      return {};
    });
    const reissueTags = capturedEndpoints.reissueCertificate.invalidatesTags(
      { certificate: { _id: "c2", workOrder: "wo99" } },
      null,
      { certificateId: "c1", workOrderId: "wo99" }
    );
    assert.ok(reissueTags.some((t) => t.type === "Certificates" && t.id === "WO_wo99"));
    assert.ok(reissueTags.some((t) => t.type === "Certificates" && t.id === "c1"));

    // D. 300ms debounce in PreTestCertificateList
    const hooks = createHooks();
    const { React } = hooks;
    const seenParams = [];
    const listMod = await compileJsxModule("src/pages/certificates/PreTestCertificateList.jsx", (id) => {
      if (id === "react") return { ...React, default: React };
      if (id === "lucide-react") return iconStub;
      if (id === "react-router-dom") return { Link: ({ children, to }) => React.createElement("a", { href: to }, children) };
      if (id.includes("AuthContext")) return { useAuth: () => ({ hasPermission: () => true }) };
      if (id.includes("certificateTypes")) return certificateTypes;
      if (id.includes("certificateService")) return { downloadCertificatePdf: async () => {} };
      if (id.includes("certificatesApi")) {
        return {
          useGetEligibleCertificateItemsQuery: (params) => {
            seenParams.push(params);
            return { data: { items: [], total: 0, totalPages: 0, summary: {} }, isLoading: false, isFetching: false, error: null, refetch: () => {} };
          },
        };
      }
      if (id.includes("DataTable")) return () => null;
      if (id.includes("StatusBadge")) return () => null;
      if (id.includes("Button")) return ({ children, ...p }) => React.createElement("button", p, children);
      if (id.includes("FormField")) {
        return {
          Input: (p) => React.createElement("input", p),
          Select: ({ children, ...p }) => React.createElement("select", p, children),
        };
      }
      if (id.includes("PreTestCertificateModal")) return () => null;
      if (id.includes("CertificateDetailModal")) return () => null;
      return ({ children }) => React.createElement("div", {}, children);
    });

    const PreTestCertificateList = listMod.default;
    const tree1 = PreTestCertificateList({});
    const searchInput = collectNodes(tree1, (n) => n.type === "input" && String(n.props?.placeholder || "").includes("Item / Part Code"))[0];
    searchInput.props.onChange({ target: { value: "SUPER" } });
    hooks.reset();
    PreTestCertificateList({});
    // Before 300ms elapses, debounced search must NOT be sent yet
    assert.equal(seenParams[seenParams.length - 1].search, undefined);
    await new Promise((r) => setTimeout(r, 340));
    hooks.reset();
    PreTestCertificateList({});
    assert.equal(seenParams[seenParams.length - 1].search, "SUPER");
  });

  test("5. Phase 1 perf optimizations: AbortSignal forwarding, cancelled error suppression, prefill cache tags, and DataTable fetching UI", async () => {
    // A. axiosBaseQuery forwards signal and maps AbortError/CanceledError cleanly
    let capturedConfig = null;
    const baseQueryMod = await compileJsxModule("src/services/baseQuery.js", (id) => {
      if (id === "./api" || id.endsWith("/api")) {
        return {
          __esModule: true,
          default: async (cfg) => {
            capturedConfig = cfg;
            const err = new Error("canceled");
            err.name = "CanceledError";
            err.code = "ERR_CANCELED";
            throw err;
          },
        };
      }
      return {};
    });

    const controller = new AbortController();
    const bq = baseQueryMod.axiosBaseQuery({ baseUrl: "" });
    const cancelledResult = await bq({ url: "/certificates/eligible-items", params: { page: 1 } }, { signal: controller.signal });
    assert.equal(capturedConfig.signal, controller.signal);
    assert.equal(cancelledResult.error?.status, "CANCELED");
    assert.equal(cancelledResult.error?.isCancelled, true);
    assert.equal(cancelledResult.error?.message, "");

    // B. certificatesApi getCertificatePrefill providesTags & QC/cert mutations invalidate WO_PREFILL_<woId>
    let apiEndpoints = null;
    await compileJsxModule("src/features/certificates/certificatesApi.js", (id) => {
      if (id.includes("apiSlice")) {
        return {
          apiSlice: {
            injectEndpoints: ({ endpoints }) => {
              apiEndpoints = endpoints({
                query: (cfg) => cfg,
                mutation: (cfg) => cfg,
              });
              return {};
            },
          },
        };
      }
      return {};
    });

    const prefillTags = apiEndpoints.getCertificatePrefill.providesTags(null, null, {
      workOrderId: "wo55",
      workOrderItemId: "item7",
      certificateType: "COIL_TEST_CERTIFICATE",
      ahuCoilAssignmentId: "assign9",
    });
    assert.ok(prefillTags.some((t) => t.type === "Certificates" && t.id === "PREFILL_wo55_item7_COIL_TEST_CERTIFICATE_assign9"));
    assert.ok(prefillTags.some((t) => t.type === "Certificates" && t.id === "WO_PREFILL_wo55"));

    for (const mutName of ["startCoilQcInspection", "submitCoilQcInspection", "returnCoilQcInspection"]) {
      const tags = apiEndpoints[mutName].invalidatesTags(
        { inspectionRequest: { _id: "req1", workOrder: "wo55" } },
        null,
        { requestId: "req1", workOrderId: "wo55" }
      );
      assert.ok(tags.some((t) => t.type === "Certificates" && t.id === "WO_PREFILL_wo55"), `${mutName} must invalidate WO_PREFILL_wo55`);
      assert.ok(tags.some((t) => t.type === "Certificates" && t.id === "WO_wo55"), `${mutName} must invalidate WO_wo55`);
      assert.ok(!tags.some((t) => t.type === "WorkOrders" && t.id === "LIST"), `${mutName} must avoid blanket WorkOrders LIST invalidation`);
    }

    const submitReq = apiEndpoints.submitCoilQcInspection.query({
      requestId: "req1",
      workOrderId: "wo55",
      inspectionRows: { pressureTest: { observation: "145 PSI", remark: "OK" } },
    });
    assert.equal("workOrderId" in (submitReq.data || {}), false, "submitCoilQcInspection must strip workOrderId from HTTP body");

    const returnReq = apiEndpoints.returnCoilQcInspection.query({
      requestId: "req1",
      workOrderId: "wo55",
      returnReason: "Needs update",
    });
    assert.equal("workOrderId" in (returnReq.data || {}), false, "returnCoilQcInspection must strip workOrderId from HTTP body");

    const genTags = apiEndpoints.generateCertificate.invalidatesTags(
      { certificate: { _id: "cert1", workOrder: "wo55" } },
      null,
      { workOrderId: "wo55" }
    );
    assert.ok(genTags.some((t) => t.type === "Certificates" && t.id === "WO_PREFILL_wo55"));

    // C. DataTable keeps rows visible during fetching={true} and PreTestCertificateList suppresses cancelled errors
    const { React } = createHooks();
    const dtMod = await compileJsxModule("src/components/ui/DataTable.jsx", (id) => {
      if (id === "react") return { ...React, default: React };
      if (id === "lucide-react") return iconStub;
      if (id.includes("EmptyState")) return () => null;
      if (id.includes("Alert")) return ({ message }) => React.createElement("div", {}, message);
      if (id.includes("Button")) return ({ children, ...p }) => React.createElement("button", p, children);
      return () => null;
    });

    const dtTree = dtMod.default({
      columns: [{ key: "workOrderNo", header: "Work Order" }],
      data: [{ _id: "1", workOrderNo: "WO-000099" }],
      loading: false,
      fetching: true,
      error: "",
    });
    const dtText = textContent(dtTree);
    assert.match(dtText, /Updating records\.\.\./);
    assert.match(dtText, /WO-000099/);

    const listHooks = createHooks();
    const listMod2 = await compileJsxModule("src/pages/certificates/PreTestCertificateList.jsx", (id) => {
      if (id === "react") return { ...listHooks.React, default: listHooks.React };
      if (id === "lucide-react") return iconStub;
      if (id === "react-router-dom") return { Link: ({ children, to }) => listHooks.React.createElement("a", { href: to }, children) };
      if (id.includes("AuthContext")) return { useAuth: () => ({ hasPermission: () => true }) };
      if (id.includes("certificateTypes")) return certificateTypes;
      if (id.includes("certificateService")) return { downloadCertificatePdf: async () => {} };
      if (id.includes("certificatesApi")) {
        return {
          useGetEligibleCertificateItemsQuery: () => ({
            data: { items: [{ workOrderId: "wo1", workOrderItemId: "i1", workOrderNo: "WO-1", customerName: "Acme", itemName: "Filter", quantity: 1, certificateStatus: "NOT_GENERATED" }], total: 1, totalPages: 1, summary: {} },
            isLoading: false,
            isFetching: true,
            error: { status: "CANCELED", isCancelled: true, message: "" },
            refetch: () => {},
          }),
        };
      }
      if (id.includes("DataTable")) return ({ error, loading, fetching, data }) => listHooks.React.createElement("div", { "data-err": error, "data-fetching": String(fetching), "data-rows": String(data.length) }, `err=${error || "none"} fetching=${fetching}`);
      if (id.includes("StatusBadge")) return () => null;
      if (id.includes("Button")) return ({ children, ...p }) => listHooks.React.createElement("button", p, children);
      if (id.includes("FormField")) {
        return {
          Input: (p) => listHooks.React.createElement("input", p),
          Select: ({ children, ...p }) => listHooks.React.createElement("select", p, children),
        };
      }
      if (id.includes("PreTestCertificateModal")) return () => null;
      if (id.includes("CertificateDetailModal")) return () => null;
      return ({ children }) => listHooks.React.createElement("div", {}, children);
    });
    const listTree2 = listMod2.default({});
    const listText2 = textContent(listTree2);
    assert.match(listText2, /err=none/);
    assert.match(listText2, /fetching=true/);
  });
});
