import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";

import {
  extractRawMaterialIdsFromLines,
  extractRawMaterialOptionsFromLines,
  resolveSupplierFilterScope,
  buildSupplierDropdownList,
} from "../../src/utils/purchaseEnquirySupplierFilter.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_ROOT = path.resolve(__dirname, "../..");

function createHooks() {
  const states = [];
  const effectDeps = [];
  let idx = 0;
  const React = {
    Fragment: Symbol.for("react.fragment"),
    createElement(type, props, ...children) {
      const flat = children.length <= 1 ? children[0] : children;
      const merged = { ...(props || {}), children: flat };
      return typeof type === "function" ? type(merged) : { type, props: merged };
    },
    useState: (init) => {
      const i = idx++;
      if (!(i in states)) states[i] = typeof init === "function" ? init() : init;
      return [states[i], (n) => { states[i] = typeof n === "function" ? n(states[i]) : n; }];
    },
    useEffect: (fn, deps = []) => {
      const i = idx++;
      const key = JSON.stringify(deps.map((d) => (d && typeof d === "object" ? JSON.stringify(d) : d)));
      if (effectDeps[i] !== key) {
        effectDeps[i] = key;
        const cleanup = fn();
        if (typeof cleanup === "function") cleanup();
      }
    },
    useMemo: (fn) => fn(),
    useCallback: (fn) => fn,
  };
  return { React, reset: () => { idx = 0; } };
}

function collectNodes(node, pred, out = []) {
  if (!node) return out;
  if (Array.isArray(node)) { node.forEach((c) => collectNodes(c, pred, out)); return out; }
  if (typeof node === "object") {
    if (pred(node)) out.push(node);
    if (node.props?.children !== undefined) collectNodes(node.props.children, pred, out);
  }
  return out;
}

function textContent(node) {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textContent).join(" ");
  if (typeof node === "object" && node.props) return textContent(node.props.children);
  return "";
}

describe("Purchase Enquiry Supplier Filtering - Frontend", () => {
  test("Helper resolves single, multiple, individual line Raw Material scopes and excludes unrelated parties", () => {
    const catalog = [
      { _id: "rm1", itemCode: "ITEM-01", itemName: "SS Sheet", productType: "RAW_ITEM" },
      { _id: "rm2", itemCode: "ITEM-02", itemName: "Filter Media", productType: "RAW_ITEM" },
      { _id: "flt1", itemCode: "NFB-01", itemName: "HEPA Filter", productType: "FILTER" },
    ];

    const lineIds = extractRawMaterialIdsFromLines(
      [{ item: "rm1" }, { item: "rm2" }, { item: "flt1" }],
      catalog
    );
    assert.deepEqual(lineIds, ["rm1", "rm2"]);

    const opts = extractRawMaterialOptionsFromLines([{ item: "rm1" }, { item: "rm2" }], catalog);
    assert.deepEqual(opts.map((o) => o._id), ["rm1", "rm2"]);

    const multiScope = resolveSupplierFilterScope({
      purchaseRequisitionId: "pr1",
      prRawMaterialIds: ["rm1", "rm2"],
      lineRawMaterialIds: ["rm1", "rm2"],
      focusedRawMaterialId: "",
    });
    assert.equal(multiScope.isFilteredByRawMaterials, true);
    assert.deepEqual(multiScope.targetRawMaterialIds, ["rm1", "rm2"]);

    const focusedScope = resolveSupplierFilterScope({
      purchaseRequisitionId: "pr1",
      prRawMaterialIds: ["rm1", "rm2"],
      lineRawMaterialIds: ["rm1", "rm2"],
      focusedRawMaterialId: "rm2",
    });
    assert.deepEqual(focusedScope.targetRawMaterialIds, ["rm2"]);

    // When Raw Material filtering is active, only eligible Suppliers appear (no unrelated Suppliers or Parties)
    const filteredList = buildSupplierDropdownList({
      isFilteredByRawMaterials: true,
      eligibleSuppliersData: {
        filteredByRawMaterials: true,
        suppliers: [{ _id: "sup1", supplierName: "Eligible Sup", supplierCode: "SUP-1", status: "active" }],
      },
      supplierList: [{ _id: "sup2", supplierName: "Unrelated Sup", supplierCode: "SUP-2", status: "active" }],
      partyList: [{ _id: "party1", companyName: "Party Sup", partyCode: "PTY-1", partyType: "SUPPLIER", status: "active" }],
    });
    assert.deepEqual(filteredList.map((s) => s._id), ["sup1"]);

    // Empty eligible list when no supplier maps to selected Raw Materials
    const emptyList = buildSupplierDropdownList({
      isFilteredByRawMaterials: true,
      eligibleSuppliersData: { filteredByRawMaterials: true, suppliers: [] },
      supplierList: [{ _id: "sup2", supplierName: "Unrelated Sup", supplierCode: "SUP-2", status: "active" }],
      partyList: [],
    });
    assert.equal(emptyList.length, 0);
  });

  test("PurchaseEnquiryForm displays only mapped suppliers, updates when PR changes, filters per line item, and shows empty message", async () => {
    const formSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/purchaseEnquiries/PurchaseEnquiryForm.jsx"), "utf8");
    const helperSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/utils/purchaseEnquirySupplierFilter.js"), "utf8");
    const termConstSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/terms/termConstants.js"), "utf8");
    const poPricingSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/utils/purchaseOrderPricing.js"), "utf8");
    const [cForm, cHelper, cTerms, cPricing] = await Promise.all([
      transform(formSrc, { loader: "jsx", format: "cjs", jsx: "transform", jsxFactory: "React.createElement", jsxFragment: "React.Fragment" }),
      transform(helperSrc, { loader: "js", format: "cjs" }),
      transform(termConstSrc, { loader: "js", format: "cjs" }),
      transform(poPricingSrc, { loader: "js", format: "cjs" }),
    ]);

    const hooks = createHooks();
    const icons = new Proxy({}, { get: (_t, p) => (props) => hooks.React.createElement("svg", { "data-icon": p, ...props }) });
    const helperMod = { exports: {} };
    vm.runInNewContext(cHelper.code, { module: helperMod, exports: helperMod.exports });
    const termMod = { exports: {} };
    vm.runInNewContext(cTerms.code, { module: termMod, exports: termMod.exports, require: (id) => (id === "lucide-react" ? icons : {}) });
    const pricingMod = { exports: {} };
    vm.runInNewContext(cPricing.code, { module: pricingMod, exports: pricingMod.exports });

    const rm1 = "rm1";
    const rm2 = "rm2";
    const rm3 = "rm3";
    const allEligibleArgs = [];

    const mockEligibleMap = {
      pr1: {
        filteredByRawMaterials: true,
        suppliers: [{ _id: "supA", supplierName: "Steel Works", supplierCode: "SUP-A", status: "active" }],
      },
      pr1_rm2: {
        filteredByRawMaterials: true,
        suppliers: [{ _id: "supB", supplierName: "Alloys Corp", supplierCode: "SUP-B", status: "active" }],
      },
      prEmpty: {
        filteredByRawMaterials: true,
        suppliers: [],
      },
    };

    const formMod = { exports: {} };
    const fakeRequire = (id) => {
      if (id === "react") return hooks.React;
      if (id === "react-router-dom") return { useNavigate: () => () => {}, useParams: () => ({}) };
      if (id === "lucide-react") return icons;
      if (id === "../../utils/purchaseEnquirySupplierFilter") return helperMod.exports;
      if (id === "../terms/termConstants") return termMod.exports;
      if (id === "../../utils/purchaseOrderPricing") return pricingMod.exports;
      if (id === "../../context/AuthContext") return { useAuth: () => ({ user: { _id: "u1" } }) };
      if (id === "../../components/ui/PageHeader") return ({ title }) => hooks.React.createElement("h1", null, title);
      if (id === "../../components/ui/Button") return ({ children, ...props }) => hooks.React.createElement("button", props, children);
      if (id === "../../components/ui/Alert") return ({ message }) => hooks.React.createElement("div", { "data-alert": true }, message);
      if (id === "../../components/ui/FormField") {
        return {
          FormField: ({ label, helperText, children }) =>
            hooks.React.createElement("div", { "data-field": label }, hooks.React.createElement("label", null, label), children, helperText ? hooks.React.createElement("small", null, helperText) : null),
          Input: (props) => hooks.React.createElement("input", props),
          Select: ({ children, ...props }) => hooks.React.createElement("select", props, children),
          Textarea: (props) => hooks.React.createElement("textarea", props),
        };
      }
      if (id === "../../features/purchase/purchaseApi") {
        return {
          useGetPurchaseEnquiryByIdQuery: () => ({ data: null, isLoading: false }),
          useCreatePurchaseEnquiryMutation: () => [async () => ({}), { isLoading: false }],
          useUpdatePurchaseEnquiryMutation: () => [async () => ({}), { isLoading: false }],
          useGetPurchaseRequisitionsQuery: () => ({
            data: {
              purchaseRequisitions: [
                {
                  _id: "pr1",
                  prNumber: "PR-001",
                  prDate: "2026-12-01",
                  department: "dept1",
                  items: [
                    { item: rm1, itemCode: "ITEM-01", itemName: "SS Sheet", requestedQuantity: 5, uom: "u1", uomCode: "KG" },
                    { item: rm2, itemCode: "ITEM-02", itemName: "Copper Wire", requestedQuantity: 2, uom: "u1", uomCode: "KG" },
                  ],
                },
                {
                  _id: "prEmpty",
                  prNumber: "PR-002",
                  prDate: "2026-12-02",
                  department: "dept1",
                  items: [
                    { item: rm3, itemCode: "ITEM-03", itemName: "Unmapped Material", requestedQuantity: 1, uom: "u1", uomCode: "KG" },
                  ],
                },
              ],
            },
          }),
          useLazyGetPurchaseRequisitionByIdQuery: () => [async () => ({})],
          useGetEligibleSuppliersForEnquiryQuery: (params, opts) => {
            if (opts?.skip) return { data: null, isFetching: false, isLoading: false };
            allEligibleArgs.push(params);
            if (params.rawMaterialIds === rm2) return { data: mockEligibleMap.pr1_rm2, isFetching: false, isLoading: false };
            if (params.purchaseRequisitionId === "prEmpty" || params.rawMaterialIds === rm3) {
              return { data: mockEligibleMap.prEmpty, isFetching: false, isLoading: false };
            }
            return { data: mockEligibleMap.pr1, isFetching: false, isLoading: false };
          },
        };
      }
      if (id === "../../features/masterData/masterDataApi") {
        return {
          useGetClientsQuery: () => ({ data: { parties: [{ _id: "partyX", companyName: "Legacy Party", partyCode: "P1", partyType: "SUPPLIER", status: "active" }] } }),
          useGetUOMsQuery: () => ({ data: { uoms: [{ _id: "u1", uomCode: "KG", uomName: "Kilogram", status: "active" }] } }),
          useGetTermsQuery: () => ({ data: { terms: [] } }),
        };
      }
      if (id === "../../features/suppliers/suppliersApi") {
        return {
          useGetSuppliersQuery: () => ({
            data: { suppliers: [{ _id: "supUnrelated", supplierName: "Unrelated Sup", supplierCode: "SUP-U", status: "active" }] },
          }),
        };
      }
      if (id === "../../features/departments/departmentsApi") {
        return { useGetDepartmentsQuery: () => ({ data: { departments: [{ _id: "dept1", departmentName: "Purchase", departmentCode: "PUR", status: "active" }] } }) };
      }
      if (id === "../../features/products/productsApi") {
        return {
          useGetItemsQuery: () => ({
            data: {
              items: [
                { _id: rm1, itemCode: "ITEM-01", itemName: "SS Sheet", productType: "RAW_ITEM", status: "active" },
                { _id: rm2, itemCode: "ITEM-02", itemName: "Copper Wire", productType: "RAW_ITEM", status: "active" },
                { _id: rm3, itemCode: "ITEM-03", itemName: "Unmapped Material", productType: "RAW_ITEM", status: "active" },
              ],
            },
          }),
        };
      }
      throw new Error(`Unexpected module: ${id}`);
    };

    vm.runInNewContext(cForm.code, { module: formMod, exports: formMod.exports, require: fakeRequire, console });
    const PurchaseEnquiryForm = formMod.exports.default;

    const renderForm = () => {
      hooks.reset();
      return PurchaseEnquiryForm({});
    };

    let tree = renderForm();
    const prSelect = collectNodes(tree, (n) => n.props?.children && collectNodes(n, (o) => o.type === "option" && textContent(o).includes("PR-001")).length > 0)
      .find((n) => n.type === "select");
    assert.ok(prSelect, "Should render Purchase Requisition selector");

    // 1. Select PR-001 -> eligible suppliers filtered to Steel Works (supA), never Unrelated Sup / Legacy Party
    await prSelect.props.onChange({ target: { value: "pr1" } });
    tree = renderForm();
    let supplierField = collectNodes(tree, (n) => n.props?.["data-field"] === "Supplier (Party)")[0];
    let supplierText = textContent(supplierField);
    assert.equal(supplierText.includes("Steel Works"), true);
    assert.equal(supplierText.includes("Unrelated Sup"), false);
    assert.equal(supplierText.includes("Legacy Party"), false);

    // 2. Focus individual Raw Material line (rm2) -> switches supplier dropdown to Alloys Corp (supB)
    const lineFilterSelect = collectNodes(tree, (n) => n.type === "select" && n.props?.["aria-label"] === "Filter Suppliers by Line Raw Material")[0];
    assert.ok(lineFilterSelect);
    lineFilterSelect.props.onChange({ target: { value: rm2 } });
    tree = renderForm();
    supplierField = collectNodes(tree, (n) => n.props?.["data-field"] === "Supplier (Party)")[0];
    assert.equal(textContent(supplierField).includes("Alloys Corp"), true);
    assert.equal(textContent(supplierField).includes("Steel Works"), false);

    // 3. Switch to PR-002 (no mapped suppliers) -> shows clear empty message
    await prSelect.props.onChange({ target: { value: "prEmpty" } });
    tree = renderForm();
    supplierField = collectNodes(tree, (n) => n.props?.["data-field"] === "Supplier (Party)")[0];
    assert.equal(textContent(supplierField).includes("No suppliers are assigned to the selected Raw Materials."), true);
  });
});
