import test, { describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";
import * as certificateTypes from "../../src/constants/certificateTypes.js";
import * as ahuTestUtils from "../../src/pages/certificates/ahuTestUtils.js";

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
    useCallback(fn) {
      return fn;
    },
    useRef(init) {
      const i = idx++;
      if (!(i in states)) states[i] = { current: init };
      return states[i];
    },
  };

  return {
    React,
    resetIdx() {
      idx = 0;
    },
  };
}

async function compileJsxModule(relPath, resolver) {
  const fullPath = path.join(FRONTEND_ROOT, relPath);
  const src = fs.readFileSync(fullPath, "utf8");
  const out = await transform(src, {
    loader: "jsx",
    format: "cjs",
    jsx: "transform",
  });
  const module = { exports: {} };
  const fn = new vm.Script(
    `(function(require, module, exports){ ${out.code} })`,
    { filename: fullPath }
  ).runInThisContext();
  fn(resolver, module, module.exports);
  return module.exports.default || module.exports;
}

const iconStub = new Proxy({}, {
  get(_, prop) {
    if (prop === "__esModule") return true;
    return () => null;
  },
});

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
    for (const child of node) findAll(child, pred, acc);
    return acc;
  }
  if (pred(node)) acc.push(node);
  if (node.props?.children) findAll(node.props.children, pred, acc);
  if (node.props?.footer) findAll(node.props.footer, pred, acc);
  return acc;
};

describe("AHU Test Certificate (Phase 4) - Frontend", () => {
  test("1. Registry defines AHU_TEST_CERTIFICATE & exact column headings without altering AHU_LEAKAGE_TEST", () => {
    const ahuTest = certificateTypes.CERTIFICATE_TYPES.find((t) => t.code === "AHU_TEST_CERTIFICATE");
    const ahuLeak = certificateTypes.CERTIFICATE_TYPES.find((t) => t.code === "AHU_LEAKAGE_TEST");

    assert.ok(ahuTest);
    assert.equal(ahuTest.slug, "ahu-test-certificate");
    assert.equal(ahuTest.path, "/certificates/ahu-test-certificate");
    assert.equal(ahuTest.isImplemented, true);
    assert.deepEqual(ahuTest.eligibleProductTypes, ["AHU"]);

    assert.ok(ahuLeak);
    assert.equal(ahuLeak.isImplemented, false);

    assert.equal(certificateTypes.AHU_TEST_CERTIFICATE_TEMPLATE.title, "TEST CERTIFICATE LIST");
    assert.deepEqual(
      certificateTypes.AHU_TEST_CERTIFICATE_TEMPLATE.equipmentColumns.map((c) => c.label),
      ["SR.NO.", "EQUIPMENT NAME & SR.NO.", "EQUIPMENT SR.NO.", "TEST CERTIFICATE NO."]
    );
    assert.deepEqual(
      certificateTypes.AHU_TEST_CERTIFICATE_TEMPLATE.materialColumns.map((c) => c.label),
      ["SR.NO.", "EQUIPMENT NAME", "MATERIAL", "THICKNESS", "TEST CERTIFICATE NO."]
    );
  });

  test("2. State helpers enforce Read-Only Red auto fields while preserving Green manual rows and Material Details", () => {
    const autoRows = [
      {
        rowKey: "COMP:1",
        sourceType: "AUTO",
        componentCode: "PRE_FILTER",
        equipmentName: "G4-PRE FILTER",
        isEquipmentNameAutoFetched: true,
        equipmentSerialNo: "1226/000001",
        isSerialAutoFetched: true,
        testCertificateNo: "CERT-PT-000001",
        isCertNoAutoFetched: true,
      },
      {
        rowKey: "COMP:2",
        sourceType: "AUTO",
        componentCode: "BLOWER",
        equipmentName: "BLOWER",
        isEquipmentNameAutoFetched: true,
        equipmentSerialNo: "BLW-100",
        isSerialAutoFetched: true,
        testCertificateNo: "",
        isCertNoAutoFetched: false,
      },
    ];

    const savedRows = [
      {
        rowKey: "COMP:1",
        sourceType: "AUTO",
        equipmentName: "TAMPERED",
        equipmentSerialNo: "TAMPERED-SER",
        testCertificateNo: "TAMPERED-TC",
      },
      {
        rowKey: "COMP:2",
        sourceType: "AUTO",
        equipmentSerialNo: "TAMPERED-BLW",
        testCertificateNo: "TC-BLW-USER",
      },
      {
        rowKey: "MANUAL:1",
        sourceType: "MANUAL",
        equipmentName: "ACTUATOR",
        equipmentSerialNo: "ACT-01",
        testCertificateNo: "TC-ACT-01",
      },
    ];

    const merged = ahuTestUtils.mergeAhuEquipmentRows(autoRows, savedRows);
    assert.equal(merged.length, 3);
    assert.equal(merged[0].equipmentName, "G4-PRE FILTER");
    assert.equal(merged[0].equipmentSerialNo, "1226/000001");
    assert.equal(merged[0].testCertificateNo, "CERT-PT-000001");

    // Partial auto row: serial locked by ERP, missing cert cell keeps Green user entry
    assert.equal(merged[1].equipmentSerialNo, "BLW-100");
    assert.equal(merged[1].testCertificateNo, "TC-BLW-USER");

    // Manual row preserved intact
    assert.equal(merged[2].sourceType, "MANUAL");
    assert.equal(merged[2].equipmentName, "ACTUATOR");
    assert.equal(merged[2].equipmentSerialNo, "ACT-01");

    const matRow = ahuTestUtils.createEmptyMaterialRow(1);
    matRow.equipmentName = "OUTER PANEL";
    matRow.material = "PRE COATED GI";
    matRow.thickness = "0.8 MM";
    matRow.testCertificateNo = "TC-GI-01";
    const blankMat = ahuTestUtils.createEmptyMaterialRow(2);

    const payload = ahuTestUtils.buildAhuTestResultPayload({
      batchNo: "XC026",
      equipmentRows: merged,
      materialRows: [matRow, blankMat],
      checkedByUserId: "507f1f77bcf86cd799439011",
    });

    assert.equal(payload.batchNo, "XC026");
    assert.equal(payload.equipmentRows.length, 3);
    assert.equal(payload.materialRows.length, 1);
    assert.equal(payload.materialRows[0].material, "PRE COATED GI");
    assert.equal(payload.checkedByUserId, "507f1f77bcf86cd799439011");
  });

  test("3. AhuTestCertificateModal renders Red locked vs Green editable fields, Save Draft, Generate, Prepared By, and Checked By", async () => {
    const hooks = createHooks();
    const { React, resetIdx } = hooks;

    let draftCalls = 0;
    let genCalls = 0;

    const ModalStub = ({ children, footer, title }) =>
      React.createElement("div", { "data-modal-title": title }, children, footer);
    const ButtonStub = ({ children, ...p }) => React.createElement("button", p, children);
    const InputStub = (p) => React.createElement("input", p);
    const SelectStub = ({ children, ...p }) => React.createElement("select", p, children);
    const TextareaStub = (p) => React.createElement("textarea", p);
    const FormFieldStub = ({ label, children }) =>
      React.createElement("div", { "data-label": label }, label, children);

    const prefillPayload = {
      prefill: {
        workOrderId: "wo1",
        workOrderItemId: "item1",
        workOrderNo: "WO-000010",
        customerName: "Pharma Cleanroom Ltd",
        ahuName: "AHU-10",
        batchNo: "XC026",
        isBatchAutoFetched: true,
        autoEquipmentRows: [
          {
            rowKey: "COMP:1",
            sourceType: "AUTO",
            componentCode: "PRE_FILTER",
            equipmentName: "G4-PRE FILTER",
            isEquipmentNameAutoFetched: true,
            equipmentSerialNo: "1226/000001",
            isSerialAutoFetched: true,
            testCertificateNo: "CERT-PT-000001",
            isCertNoAutoFetched: true,
          },
          {
            rowKey: "COMP:2",
            sourceType: "AUTO",
            componentCode: "BLOWER",
            equipmentName: "BLOWER",
            isEquipmentNameAutoFetched: true,
            equipmentSerialNo: "BLW-101",
            isSerialAutoFetched: true,
            testCertificateNo: "",
            isCertNoAutoFetched: false,
          },
        ],
        hasDraft: false,
        draftCertificate: null,
      },
    };

    const ModalComp = await compileJsxModule("src/pages/certificates/AhuTestCertificateModal.jsx", (id) => {
      if (id === "react") return { ...React, default: React };
      if (id === "lucide-react") return iconStub;
      if (id === "../../components/ui/Modal") return ModalStub;
      if (id === "../../components/ui/Button") return ButtonStub;
      if (id === "../../components/ui/Alert") return ({ message }) => React.createElement("div", {}, message);
      if (id === "../../components/ui/StatusBadge") return ({ label }) => React.createElement("span", {}, label);
      if (id === "../../components/ui/FormField") {
        return { FormField: FormFieldStub, Input: InputStub, Select: SelectStub, Textarea: TextareaStub };
      }
      if (id === "../../constants/certificateTypes") return certificateTypes;
      if (id === "./ahuTestUtils") return ahuTestUtils;
      if (id === "../../context/AuthContext") {
        return {
          useAuth: () => ({
            user: { fullName: "Prep Engineer", username: "prep_eng" },
            hasPermission: () => true,
          }),
        };
      }
      if (id === "../../features/certificates/certificatesApi") {
        return {
          useGetCertificatePrefillQuery: () => ({ data: prefillPayload, isLoading: false, error: null }),
          useGetCheckerUsersQuery: () => ({
            data: { users: [{ _id: "u2", displayName: "QC Lead", employeeCode: "QC-01", roleName: "QC Manager" }] },
            isLoading: false,
          }),
          useSaveAhuTestCertificateDraftMutation: () => [
            () => {
              draftCalls += 1;
              return { unwrap: async () => ({ success: true }) };
            },
            { isLoading: false },
          ],
          useGenerateCertificateMutation: () => [
            () => {
              genCalls += 1;
              return { unwrap: async () => ({ certificate: { _id: "c1" } }) };
            },
            { isLoading: false },
          ],
          useReissueCertificateMutation: () => [() => ({ unwrap: async () => ({}) }), { isLoading: false }],
        };
      }
      throw new Error(`Unexpected import: ${id}`);
    });

    const props = {
      isOpen: true,
      onClose() {},
      workOrderId: "wo1",
      workOrderItemId: "item1",
    };

    // Pass 1 triggers useEffect, Pass 2 renders hydrated state
    ModalComp(props);
    resetIdx();
    const tree = ModalComp(props);
    const fullText = collectText(tree);

    assert.ok(fullText.includes("TEST CERTIFICATE LIST"));
    assert.ok(fullText.includes("XC026"));
    assert.ok(fullText.includes("G4-PRE FILTER"));
    assert.ok(fullText.includes("1226/000001"));
    assert.ok(fullText.includes("CERT-PT-000001"));
    assert.ok(fullText.includes("Prep Engineer"));
    assert.ok(fullText.includes("QC Lead"));
    assert.ok(fullText.includes("EQUIPMENT DETAILS"));
    assert.ok(fullText.includes("MATERIAL DETAILS"));

    const buttons = findAll(tree, (n) => n.type === "button").map((b) => collectText(b));
    assert.ok(buttons.some((b) => b.includes("Save Draft")), "Save Draft button must be present");
    assert.ok(buttons.some((b) => b.includes("Generate Certificate")), "Generate Certificate button must be present");
    assert.ok(buttons.some((b) => b.includes("Add Equipment Row")), "Add Equipment Row button must be present");
    assert.ok(buttons.some((b) => b.includes("Add Material Row")), "Add Material Row button must be present");

    // Verify Save Draft handler invokes mutation cleanly
    const saveDraftBtn = findAll(tree, (n) => n.type === "button" && collectText(n).includes("Save Draft"))[0];
    await saveDraftBtn.props.onClick();
    assert.equal(draftCalls, 1);

    // Ensure no editable <input> exists for auto-locked Pre-Filter cells (only Date, Blower TC No, and Comments textarea)
    const inputs = findAll(tree, (n) => n.type === "input");
    assert.equal(inputs.filter((i) => i.props.value === "1226/000001").length, 0);
    assert.equal(inputs.filter((i) => i.props.value === "CERT-PT-000001").length, 0);
    assert.equal(genCalls, 0);
  });

  test("4. App routing, CertificateDetailModal, and WorkOrderDetailModal wire AHU_TEST_CERTIFICATE cleanly", () => {
    const appSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/App.jsx"), "utf8");
    const detailSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/certificates/CertificateDetailModal.jsx"), "utf8");
    const woDetailSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/work-orders/WorkOrderDetailModal.jsx"), "utf8");
    const listSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/certificates/AhuTestCertificateList.jsx"), "utf8");

    assert.ok(appSrc.includes("/certificates/ahu-test-certificate"));
    assert.ok(appSrc.includes("AhuTestCertificateList"));
    assert.ok(detailSrc.includes("AHU_TEST_CERTIFICATE"));
    assert.ok(detailSrc.includes("EQUIPMENT NAME & SR.NO."));
    assert.ok(woDetailSrc.includes("AhuTestCertificateModal"));
    assert.ok(woDetailSrc.includes("Continue Draft"));
    assert.ok(listSrc.includes("certificateType: 'AHU_TEST_CERTIFICATE'"));
  });
});
