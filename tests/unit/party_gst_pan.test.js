import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";
import {
  normalizeTaxNumber,
  validateGstNumber,
  validatePanNumber,
} from "../../src/utils/taxValidation.js";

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
  let hookIdx = 0;
  let lastDepsKey = undefined;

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
    const key = JSON.stringify(deps.map((d) => (d && typeof d === "object" ? d._id || "obj" : d)));
    if (key !== lastDepsKey) {
      lastDepsKey = key;
      fn();
    }
  };

  const useMemo = (fn) => fn();

  return { React, useState, useEffect, useMemo, resetHookCursor: () => { hookIdx = 0; } };
}

describe("Party Master GST Number & PAN Card Number (Frontend)", () => {
  test("taxValidation enforces optional 15-char GSTIN & 10-char PAN formats and uppercases values", () => {
    assert.equal(normalizeTaxNumber(" 27aaaca1234a1z5 "), "27AAACA1234A1Z5");
    assert.equal(validateGstNumber(""), null);
    assert.equal(validatePanNumber(""), null);
    assert.equal(validateGstNumber("27aaaca1234a1z5"), null);
    assert.equal(validatePanNumber("aaaca1234a"), null);

    assert.match(validateGstNumber("27AAACA1234"), /15-character GSTIN/);
    assert.match(validatePanNumber("AAACA12"), /10-character PAN/);
  });

  test("ClientFormModal handles create/edit with GST & PAN, auto-uppercases, rejects invalid values, and allows optional omission", async () => {
    const createPayloads = [];
    const updatePayloads = [];

    const factory = await loadJsxComponent("src/pages/clients/ClientFormModal.jsx", (rt) => {
      const Modal = ({ children, footer, ...props }) => rt.React.createElement("Modal", props, children, footer);
      const Button = ({ children, ...props }) => rt.React.createElement("Button", props, children);
      const Alert = ({ children, ...props }) => rt.React.createElement("Alert", props, children);
      const FormField = ({ children, ...props }) => rt.React.createElement("FormField", props, children);
      const Input = (props) => rt.React.createElement("Input", props);
      const Select = ({ children, ...props }) => rt.React.createElement("Select", props, children);

      return (id) => {
        if (id === "react") return { __esModule: true, default: rt.React, useState: rt.useState, useEffect: rt.useEffect };
        if (id.endsWith("masterDataApi")) {
          return {
            useCreateClientMutation: () => [(p) => ({ unwrap: async () => createPayloads.push(p) })],
            useUpdateClientMutation: () => [(p) => ({ unwrap: async () => updatePayloads.push(p) })],
          };
        }
        if (id.endsWith("/Modal")) return { __esModule: true, default: Modal };
        if (id.endsWith("/Button")) return { __esModule: true, default: Button };
        if (id.endsWith("/Alert")) return { __esModule: true, default: Alert };
        if (id.endsWith("/FormField")) return { FormField, Input, Select };
        if (id.endsWith("/countries")) return { COUNTRIES: ["India", "United States"] };
        if (id.endsWith("/taxValidation")) return { normalizeTaxNumber, validateGstNumber, validatePanNumber };
        throw new Error(`Unexpected import: ${id}`);
      };
    });

    // 1. Create flow
    const rtCreate = createHooksRuntime();
    const FormCreate = factory(rtCreate);
    const renderCreate = () => {
      rtCreate.resetHookCursor();
      return FormCreate({ isOpen: true, client: null, onClose: () => {}, onSuccess: () => {} });
    };

    let tree = renderCreate();
    const getInput = (t, name) => findElements(t, (n) => n.type === "Input" && n.props?.name === name)[0];
    const getForm = (t) => findElements(t, (n) => n.type === "form")[0];

    // Enter code, name, lowercase GST/PAN -> should uppercase cleanly
    getInput(tree, "clientCode").props.onChange({ target: { name: "clientCode", value: "prt-200" } });
    getInput(tree, "companyName").props.onChange({ target: { name: "companyName", value: "CleanAir Pvt Ltd" } });
    getInput(tree, "gstNumber").props.onChange({ target: { name: "gstNumber", value: "27aaaca1234a1z5" } });
    getInput(tree, "panNumber").props.onChange({ target: { name: "panNumber", value: "aaaca1234a" } });
    tree = renderCreate();

    assert.equal(getInput(tree, "gstNumber").props.value, "27AAACA1234A1Z5");
    assert.equal(getInput(tree, "panNumber").props.value, "AAACA1234A");

    // Invalid GST blocks submission
    getInput(tree, "gstNumber").props.onChange({ target: { name: "gstNumber", value: "INVALID_GST" } });
    tree = renderCreate();
    await getForm(tree).props.onSubmit({ preventDefault() {} });
    tree = renderCreate();
    assert.equal(createPayloads.length, 0);
    const alerts = findElements(tree, (n) => n.type === "Alert");
    assert.match(alerts[0].props.message, /15-character GSTIN/);

    // Clear GST & PAN -> optional submit succeeds with empty strings
    getInput(tree, "gstNumber").props.onChange({ target: { name: "gstNumber", value: "" } });
    getInput(tree, "panNumber").props.onChange({ target: { name: "panNumber", value: "" } });
    tree = renderCreate();
    await getForm(tree).props.onSubmit({ preventDefault() {} });
    assert.equal(createPayloads.length, 1);
    assert.equal(createPayloads[0].gstNumber, "");
    assert.equal(createPayloads[0].panNumber, "");

    // 2. Edit flow populates existing values & updates
    const rtEdit = createHooksRuntime();
    const FormEdit = factory(rtEdit);
    const existingClient = {
      _id: "c-1",
      clientCode: "PRT-200",
      companyName: "CleanAir Pvt Ltd",
      gstNumber: "27AAACA1234A1Z5",
      panNumber: "AAACA1234A",
      status: "active",
    };
    const renderEdit = () => {
      rtEdit.resetHookCursor();
      return FormEdit({ isOpen: true, client: existingClient, onClose: () => {}, onSuccess: () => {} });
    };
    // Initial render triggers useEffect hydration; second render reads hydrated state
    renderEdit();
    let editTree = renderEdit();
    assert.equal(getInput(editTree, "gstNumber").props.value, "27AAACA1234A1Z5");
    assert.equal(getInput(editTree, "panNumber").props.value, "AAACA1234A");

    getInput(editTree, "panNumber").props.onChange({ target: { name: "panNumber", value: "bbbbb1111b" } });
    editTree = renderEdit();
    await getForm(editTree).props.onSubmit({ preventDefault() {} });
    assert.equal(updatePayloads.length, 1);
    assert.equal(updatePayloads[0].id, "c-1");
    assert.equal(updatePayloads[0].panNumber, "BBBBB1111B");
  });

  test("ClientDetailModal displays GST Number and PAN Card Number and handles legacy parties without them", async () => {
    const factory = await loadJsxComponent("src/pages/clients/ClientDetailModal.jsx", (rt) => {
      const Modal = ({ children, ...props }) => rt.React.createElement("Modal", props, children);
      const Button = ({ children, ...props }) => rt.React.createElement("Button", props, children);
      const StatusBadge = (props) => rt.React.createElement("StatusBadge", props);
      const Alert = (props) => rt.React.createElement("Alert", props);
      const icons = new Proxy({}, { get: (_, k) => (p) => rt.React.createElement(String(k), p) });
      return (id) => {
        if (id === "react") return { __esModule: true, default: rt.React, useState: rt.useState };
        if (id.endsWith("/Modal")) return { __esModule: true, default: Modal };
        if (id.endsWith("/Button")) return { __esModule: true, default: Button };
        if (id.endsWith("/StatusBadge")) return { __esModule: true, default: StatusBadge };
        if (id.endsWith("/Alert")) return { __esModule: true, default: Alert };
        if (id.endsWith("/AuthContext")) return { useAuth: () => ({ isAdmin: true }) };
        if (id.endsWith("/masterDataApi")) return { useApproveOrRejectClientMutation: () => [async () => ({})] };
        if (id === "lucide-react") return icons;
        throw new Error(`Unexpected import: ${id}`);
      };
    });

    const rt = createHooksRuntime();
    const Detail = factory(rt);

    rt.resetHookCursor();
    const treeWithTax = Detail({
      isOpen: true,
      client: {
        _id: "1",
        clientCode: "PRT-01",
        companyName: "Tax Party",
        gstNumber: "27AAACA1234A1Z5",
        panNumber: "AAACA1234A",
        status: "active",
      },
      onClose: () => {},
      onEdit: () => {},
      canEdit: true,
    });
    const fullText = textContent(treeWithTax);
    assert.ok(fullText.includes("GST Number"));
    assert.ok(fullText.includes("27AAACA1234A1Z5"));
    assert.ok(fullText.includes("PAN Card Number"));
    assert.ok(fullText.includes("AAACA1234A"));

    rt.resetHookCursor();
    const treeLegacy = Detail({
      isOpen: true,
      client: { _id: "2", clientCode: "PRT-02", companyName: "Legacy Party", status: "active" },
      onClose: () => {},
      onEdit: () => {},
      canEdit: true,
    });
    const legacyText = textContent(treeLegacy);
    assert.ok(legacyText.includes("GST Number"));
    assert.ok(legacyText.includes("PAN Card Number"));
    assert.ok(legacyText.includes("—"));
  });
});
