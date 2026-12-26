import test, { describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";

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
        props: { ...(props || {}), children: normalizedChildren }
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
    }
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
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textContent).join(" ");
  if (typeof node === "object") return textContent(node.props?.children);
  return "";
}

async function compileJsxModule(relPath, resolver) {
  const fullPath = path.join(FRONTEND_ROOT, relPath);
  const src = fs.readFileSync(fullPath, "utf8");
  const { code } = await transform(src, {
    loader: relPath.endsWith(".jsx") ? "jsx" : "js",
    format: "cjs",
    jsx: "transform",
    jsxFactory: "React.createElement",
    jsxFragment: "React.Fragment"
  });
  const mod = { exports: {} };
  const fn = new vm.Script(`(function(exports, require, module) {\n${code}\n})`, { filename: relPath });
  const wrapper = fn.runInThisContext();
  wrapper(mod.exports, resolver, mod);
  return mod.exports;
}

const iconStub = new Proxy({}, {
  get: (_t, prop) => (props) => ({ type: "svg", props: { "data-icon": prop, ...props } })
});

describe("Work Order Filter Sticker PDF - Frontend", () => {
  test("1. Download Stickers button renders only when Work Order has Filter items", async () => {
    const scenarioState = {
      workOrder: {
        _id: "wo-filter",
        workOrderNo: "WO-000501",
        status: "IN_PROGRESS",
        source: "SALES_ORDER",
        productionQuantity: 2,
        createdAt: new Date().toISOString(),
        items: [{ _id: "i1", itemName: "HEPA H13", productType: "FILTER", productionQuantity: 2 }]
      }
    };

    const hooks = createHooks();
    const { React } = hooks;

    const woDetailMod = await compileJsxModule("src/pages/work-orders/WorkOrderDetailModal.jsx", (id) => {
      if (id === "react") return { ...React, default: React };
      if (id === "lucide-react") return iconStub;
      if (id.includes("AuthContext")) return { useAuth: () => ({ hasPermission: () => true }) };
      if (id.includes("workOrdersApi")) {
        return {
          useGetWorkOrderByIdQuery: () => ({
            data: { workOrder: scenarioState.workOrder, items: [] },
            isLoading: false,
            error: null,
            refetch: () => {}
          }),
          useGetWorkOrderAttachmentsQuery: () => ({ data: { attachments: [] }, isLoading: false, refetch: () => {} })
        };
      }
      if (id.includes("certificatesApi")) {
        return { useGetWorkOrderCertificatesQuery: () => ({ data: { items: [] }, isLoading: false, refetch: () => {} }) };
      }
      if (id.includes("workOrderService")) {
        return { printWorkOrderPdf: async () => {}, downloadWorkOrderStickersPdf: async () => {} };
      }
      if (id.includes("certificateService")) return { downloadCertificatePdf: async () => {} };
      if (id.includes("Modal")) return ({ children, footer }) => React.createElement("div", {}, children, footer);
      if (id.includes("Button")) return ({ children, ...p }) => React.createElement("button", p, children);
      if (id.includes("Alert")) return ({ message }) => React.createElement("div", { role: "alert" }, message);
      if (id.includes("StatusBadge")) return ({ status }) => React.createElement("span", {}, status);
      return () => null;
    });

    const WorkOrderDetailModal = woDetailMod.default;
    hooks.reset();
    const filterTree = WorkOrderDetailModal({ isOpen: true, workOrderId: "wo-filter", onClose: () => {} });
    const filterButtons = collectNodes(filterTree, (n) => n.type === "button" && textContent(n).includes("Download Stickers"));
    assert.equal(filterButtons.length, 1, "Expected Download Stickers button for Work Order containing Filter items");

    // Non-filter Work Order (AHU only) hides Download Stickers button
    scenarioState.workOrder = {
      _id: "wo-ahu",
      workOrderNo: "WO-000502",
      status: "RELEASED",
      source: "SALES_ORDER",
      productionQuantity: 1,
      createdAt: new Date().toISOString(),
      items: [{ _id: "i2", itemName: "Double Skin AHU", productType: "AHU", productionQuantity: 1 }]
    };
    hooks.reset();
    const ahuTree = WorkOrderDetailModal({ isOpen: true, workOrderId: "wo-ahu", onClose: () => {} });
    const ahuButtons = collectNodes(ahuTree, (n) => n.type === "button" && textContent(n).includes("Download Stickers"));
    assert.equal(ahuButtons.length, 0, "Download Stickers button must remain hidden for non-filter Work Orders");
  });

  test("2. Clicking Download Stickers shows loading state, refreshes detail, and surfaces backend errors", async () => {
    let resolveDownload;
    let rejectDownload = false;
    let refetchCount = 0;
    const downloadCalls = [];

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
                _id: "wo-f2",
                workOrderNo: "WO-000503",
                status: "COMPLETED",
                source: "SALES_ORDER",
                productionQuantity: 3,
                createdAt: new Date().toISOString(),
                items: [{ _id: "i3", itemName: "Pre Filter G4", productType: "FILTER", productionQuantity: 3 }]
              },
              items: []
            },
            isLoading: false,
            error: null,
            refetch: () => { refetchCount++; }
          }),
          useGetWorkOrderAttachmentsQuery: () => ({ data: { attachments: [] }, isLoading: false, refetch: () => {} })
        };
      }
      if (id.includes("certificatesApi")) {
        return { useGetWorkOrderCertificatesQuery: () => ({ data: { items: [] }, isLoading: false, refetch: () => {} }) };
      }
      if (id.includes("workOrderService")) {
        return {
          printWorkOrderPdf: async () => {},
          downloadWorkOrderStickersPdf: (idArg, woNoArg) => {
            downloadCalls.push({ idArg, woNoArg });
            return new Promise((res, rej) => {
              resolveDownload = () => (rejectDownload ? rej(new Error("No eligible filters")) : res());
            });
          }
        };
      }
      if (id.includes("certificateService")) return { downloadCertificatePdf: async () => {} };
      if (id.includes("Modal")) return ({ children, footer }) => React.createElement("div", {}, children, footer);
      if (id.includes("Button")) return ({ children, ...p }) => React.createElement("button", p, children);
      if (id.includes("Alert")) return ({ message }) => React.createElement("div", { role: "alert" }, message);
      if (id.includes("StatusBadge")) return ({ status }) => React.createElement("span", {}, status);
      return () => null;
    });

    const WorkOrderDetailModal = woDetailMod.default;
    const render = () => {
      hooks.reset();
      return WorkOrderDetailModal({ isOpen: true, workOrderId: "wo-f2", onClose: () => {} });
    };

    let tree = render();
    let btn = collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Download Stickers"))[0];
    const pendingPromise = btn.props.onClick();

    tree = render();
    btn = collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Generating Stickers..."))[0];
    assert.ok(btn && btn.props.disabled === true, "Button should disable and show loading label while downloading");

    // Duplicate click while loading is ignored
    btn.props.onClick();
    assert.equal(downloadCalls.length, 1);

    resolveDownload();
    await pendingPromise;
    assert.deepEqual(downloadCalls, [{ idArg: "wo-f2", woNoArg: "WO-000503" }]);
    assert.equal(refetchCount, 1);

    // Error state surfaced cleanly
    rejectDownload = true;
    tree = render();
    btn = collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Download Stickers"))[0];
    const failPromise = btn.props.onClick();
    resolveDownload();
    await failPromise;

    tree = render();
    const alerts = collectNodes(tree, (n) => n.props?.role === "alert");
    assert.ok(alerts.some((a) => textContent(a).includes("No eligible filters")));
  });

  test("3. workOrderService.downloadWorkOrderStickersPdf calls /filter-stickers/pdf and sets <WO>-Filter-Stickers.pdf", async () => {
    let requestedUrl = "";
    let requestedOpts = null;
    const createdLinks = [];

    const origWindow = globalThis.window;
    const origDocument = globalThis.document;
    const origBlob = globalThis.Blob;

    globalThis.Blob = class MockBlob {
      constructor(parts, opts) { this.parts = parts; this.type = opts?.type; }
    };
    globalThis.window = {
      URL: {
        createObjectURL: () => "blob:mock-stickers",
        revokeObjectURL: () => {}
      }
    };
    globalThis.document = {
      createElement: () => {
        const el = {
          href: "",
          download: "",
          setAttribute(k, v) { this[k] = v; },
          click() { el.clicked = true; }
        };
        createdLinks.push(el);
        return el;
      },
      body: {
        appendChild() {},
        removeChild() {}
      }
    };

    try {
      const svcMod = await compileJsxModule("src/services/workOrderService.js", (id) => {
        if (id.includes("api")) {
          return {
            __esModule: true,
            default: {
              get: async (url, opts) => {
                requestedUrl = url;
                requestedOpts = opts;
                return { data: new Uint8Array([37, 80, 68, 70]) };
              }
            }
          };
        }
        return {};
      });

      await svcMod.downloadWorkOrderStickersPdf("wo-999", "WO-000999");
      assert.equal(requestedUrl, "/work-orders/wo-999/filter-stickers/pdf");
      assert.equal(requestedOpts?.responseType, "blob");
      assert.equal(createdLinks.length, 1);
      assert.equal(createdLinks[0].download, "WO-000999-Filter-Stickers.pdf");
      assert.equal(createdLinks[0].clicked, true);
    } finally {
      globalThis.window = origWindow;
      globalThis.document = origDocument;
      globalThis.Blob = origBlob;
    }
  });

  test("4. lookupWorkOrderFilterBySerial calls /work-orders/filter-serial with trimmed serial query param", async () => {
    let calledUrl = "";
    let calledConfig = null;
    const svcMod = await compileJsxModule("src/services/workOrderService.js", (id) => {
      if (id.includes("api")) {
        return {
          __esModule: true,
          default: {
            get: async (url, config) => {
              calledUrl = url;
              calledConfig = config;
              return { data: { success: true, data: { serialNumber: "1226/000001" } } };
            }
          }
        };
      }
      return {};
    });

    await assert.rejects(() => svcMod.lookupWorkOrderFilterBySerial("   "), /Please enter or scan/i);
    const out = await svcMod.lookupWorkOrderFilterBySerial("  1226/000001  ");
    assert.equal(calledUrl, "/work-orders/filter-serial");
    assert.deepEqual(calledConfig?.params, { serialNumber: "1226/000001" });
    assert.equal(out.data.serialNumber, "1226/000001");
  });

  test("5. FilterBarcodeScannerModal supports manual lookup, missing manufacturing date, duplicates (409), camera scan & permission denial", async () => {
    let lookupHandler = async () => ({ success: true, data: null });
    let scanTrigger = null;
    let trackStopped = false;

    const origNav = globalThis.navigator;
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: {
        mediaDevices: {
          getUserMedia: async () => {
            if (lookupHandler.denyCamera) {
              const err = new Error("Permission denied");
              err.name = "NotAllowedError";
              throw err;
            }
            return { getTracks: () => [{ stop: () => { trackStopped = true; } }] };
          }
        }
      }
    });

    try {
      const hooks = createHooks();
      const { React } = hooks;

      const scannerMod = await compileJsxModule("src/pages/work-orders/FilterBarcodeScannerModal.jsx", (id) => {
        if (id === "react") return { ...React, default: React };
        if (id === "lucide-react") return iconStub;
        if (id === "@zxing/library") {
          return {
            BarcodeFormat: { CODE_128: 4 },
            DecodeHintType: { POSSIBLE_FORMATS: 2 },
            BrowserMultiFormatReader: class {
              decodeFromStream(_stream, _videoEl, cb) {
                scanTrigger = cb;
              }
              reset() {}
            }
          };
        }
        if (id.includes("workOrderService")) {
          return { lookupWorkOrderFilterBySerial: (sn) => lookupHandler(sn) };
        }
        if (id.includes("Modal")) return ({ children, footer }) => React.createElement("div", {}, children, footer);
        if (id.includes("Button")) return ({ children, ...p }) => React.createElement("button", p, children);
        if (id.includes("StatusBadge")) return ({ status }) => React.createElement("span", {}, status);
        if (id.includes("Alert")) return ({ type, message }) => React.createElement("div", { role: "alert", "data-type": type }, message);
        if (id.includes("FormField")) {
          return {
            FormField: ({ label, children }) => React.createElement("div", {}, React.createElement("label", {}, label), children),
            Input: (p) => React.createElement("input", p)
          };
        }
        return () => null;
      });

      const FilterBarcodeScannerModal = scannerMod.default;
      const render = () => {
        hooks.reset();
        const treeNode = FilterBarcodeScannerModal({ isOpen: true, onClose: () => {}, onOpenWorkOrder: () => {} });
        const videos = collectNodes(treeNode, (n) => n.type === "video");
        let attachedRef = false;
        videos.forEach((v) => {
          if (v.props?.ref && !v.props.ref.current) {
            v.props.ref.current = { play: async () => {} };
            attachedRef = true;
          }
        });
        if (attachedRef) {
          hooks.reset();
          return FilterBarcodeScannerModal({ isOpen: true, onClose: () => {}, onOpenWorkOrder: () => {} });
        }
        return treeNode;
      };

      // 5a. Completed Work Order manual lookup renders manufacturing date and filter details
      lookupHandler = async (sn) => ({
        success: true,
        data: {
          serialNumber: sn,
          manufacturingDate: "2026-12-20T10:15:00.000Z",
          manufacturingDateAvailable: true,
          productionStatus: "COMPLETED",
          customer: { name: "Bharat Biologics Ltd" },
          workOrder: { _id: "wo5", workOrderNo: "WO-000005" },
          filter: {
            filterGrade: "EU13",
            filterClass: "HEPA Filter",
            filterTitle: "EU13 (H13) — HEPA Filter",
            model: "NFB-0005",
            dimensions: "610 × 610 × 300",
            capacity: "1000 CFM",
            efficiency: "99.97%"
          },
          certificates: [{
            certificateNumber: "CERT-PT-000003",
            certificateType: "PRE_TEST",
            certificateSerialNumber: "1226/000004",
            testedDate: "2026-12-23T06:53:09.000Z"
          }]
        }
      });

      let tree = render();
      const input = collectNodes(tree, (n) => n.type === "input")[0];
      input.props.onChange({ target: { value: "1226/000001" } });
      tree = render();
      const form = collectNodes(tree, (n) => n.type === "form")[0];
      await form.props.onSubmit({ preventDefault() {} });
      tree = render();

      const txt = textContent(tree);
      assert.match(txt, /1226\/000001/);
      assert.match(txt, /WO-000005/);
      assert.match(txt, /Bharat Biologics Ltd/);
      assert.match(txt, /NFB-0005/);
      assert.match(txt, /99\.97%/);
      assert.match(txt, /CERT-PT-000003/);
      assert.doesNotMatch(txt, /Manufacturing date not available/);

      // 5b. Incomplete Work Order shows "Manufacturing date not available"
      lookupHandler = async (sn) => ({
        success: true,
        data: {
          serialNumber: sn,
          manufacturingDate: null,
          manufacturingDateAvailable: false,
          productionStatus: "IN_PROGRESS",
          customer: { name: "Client X" },
          workOrder: { _id: "wo6", workOrderNo: "WO-000006" },
          filter: { filterGrade: "G4", filterTitle: "Pre Filter", model: "NFF-G4", dimensions: "610×610×50", capacity: "1200 CFM", efficiency: "90%" },
          certificates: []
        }
      });
      await form.props.onSubmit({ preventDefault() {} });
      tree = render();
      assert.match(textContent(tree), /Manufacturing date not available/);

      // 5c. Camera scan denial displays graceful fallback warning
      lookupHandler.denyCamera = true;
      const camBtn = collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Open Camera Scanner"))[0];
      await camBtn.props.onClick();
      tree = render();
      assert.match(textContent(tree), /Camera access permission was denied/i);

      // 5d. Camera scan success decodes Code 128, stops camera tracks, and triggers lookup
      lookupHandler.denyCamera = false;
      lookupHandler = async (sn) => ({
        success: true,
        data: {
          serialNumber: sn,
          manufacturingDate: "2026-12-21T08:00:00.000Z",
          manufacturingDateAvailable: true,
          productionStatus: "COMPLETED",
          customer: { name: "Scan Customer" },
          workOrder: { _id: "wo7", workOrderNo: "WO-000007" },
          filter: { filterGrade: "H14", filterTitle: "ULPA Filter", model: "NFB-H14", dimensions: "610×610×150", capacity: "1000 CFM", efficiency: "99.995%" },
          certificates: []
        }
      });
      await camBtn.props.onClick();
      tree = render();
      assert.ok(typeof scanTrigger === "function");
      scanTrigger({ getText: () => "1226/000018" });
      await new Promise((r) => setTimeout(r, 10));
      tree = render();
      assert.equal(trackStopped, true);
      assert.match(textContent(tree), /WO-000007/);
      assert.match(textContent(tree), /Scan Customer/);
    } finally {
      Object.defineProperty(globalThis, "navigator", { configurable: true, value: origNav });
    }
  });
});
