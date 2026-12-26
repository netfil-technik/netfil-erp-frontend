import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";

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
    if (node.props?.footer !== undefined) collectNodes(node.props.footer, pred, out);
  }
  return out;
}

function textContent(node) {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) {
    return node.every((c) => typeof c === "string" || typeof c === "number")
      ? node.map(textContent).join("")
      : node.map(textContent).join(" ");
  }
  if (typeof node === "object" && node.props) {
    return `${textContent(node.props.children)} ${textContent(node.props.footer)}`.trim();
  }
  return "";
}

describe("Supplier and Raw Material Mapping - Frontend", () => {
  test("SupplierForm uses server-side RAW_ITEM search, preserves existing inactive materials, deduplicates chips, and submits rawMaterials IDs", async () => {
    const formSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/suppliers/SupplierForm.jsx"), "utf8");
    const cForm = await transform(formSrc, {
      loader: "jsx",
      format: "cjs",
      jsx: "transform",
      jsxFactory: "React.createElement",
      jsxFragment: "React.Fragment",
    });

    const hooks = createHooks();
    const icons = new Proxy({}, { get: (_t, p) => (props) => hooks.React.createElement("svg", { "data-icon": p, ...props }) });
    const capturedQueries = [];
    const submittedPayloads = [];
    let currentParams = { id: "sup-1" };
    let savedSupplier = {
      _id: "sup-1",
      supplierCode: "SUP-000001",
      supplierName: "Alpha Media",
      status: "active",
      rawMaterials: [
        { _id: "rm-old", itemCode: "RM-OLD", itemName: "Legacy Glue", productType: "RAW_ITEM", status: "inactive" },
        { _id: "rm-1", itemCode: "RM-001", itemName: "HEPA Glass Media", productType: "RAW_ITEM", status: "active" },
      ],
    };

    const formMod = { exports: {} };
    vm.runInNewContext(cForm.code, {
      module: formMod,
      exports: formMod.exports,
      setTimeout,
      require: (id) => {
        if (id === "react") return { ...hooks.React, default: hooks.React };
        if (id === "react-router-dom") return { useNavigate: () => () => {}, useParams: () => currentParams };
        if (id === "../../features/suppliers/suppliersApi") {
          return {
            useGetSupplierByIdQuery: () => ({ data: currentParams.id ? { supplier: savedSupplier } : null, isLoading: false }),
            useCreateSupplierMutation: () => [(payload) => { submittedPayloads.push({ mode: "create", payload }); return { unwrap: async () => ({ supplier: { _id: "sup-new", ...payload } }) }; }],
            useUpdateSupplierMutation: () => [(payload) => { submittedPayloads.push({ mode: "update", payload }); return { unwrap: async () => ({ supplier: payload }) }; }],
          };
        }
        if (id === "../../features/products/productsApi") {
          return {
            useLazyGetItemsQuery: () => [
              (params) => {
                capturedQueries.push(params);
                return {
                  unwrap: async () => ({
                    items: [
                      { _id: "rm-1", itemCode: "RM-001", itemName: "HEPA Glass Media", productType: "RAW_ITEM", status: "active" },
                      { _id: "rm-2", itemCode: "RM-002", itemName: "Aluminum Coil Sheet", productType: "RAW_ITEM", status: "active" },
                      { _id: "f-1", itemCode: "NFB-0001", itemName: "Box Filter", productType: "FILTER", status: "active" },
                      { _id: "c-1", itemCode: "COIL-001", itemName: "Chilled Coil", productType: "COIL", status: "active" },
                      { _id: "a-1", itemCode: "AHU-001", itemName: "Modular AHU", productType: "AHU", status: "active" },
                      { _id: "rm-inact", itemCode: "RM-999", itemName: "Disabled Raw", productType: "RAW_ITEM", status: "inactive" },
                    ],
                  }),
                };
              },
            ],
          };
        }
        if (id === "../../components/ui/PageHeader") return ({ title }) => hooks.React.createElement("h1", {}, title);
        if (id === "../../components/ui/Button") return ({ children, ...p }) => hooks.React.createElement("button", p, children);
        if (id === "../../components/ui/Alert") return ({ message }) => hooks.React.createElement("div", {}, message);
        if (id === "../../components/ui/FormField") {
          return {
            FormField: ({ label, children }) => hooks.React.createElement("div", { "data-field": label }, children),
            Input: (p) => hooks.React.createElement("input", p),
            Select: ({ children, ...p }) => hooks.React.createElement("select", p, children),
            Textarea: (p) => hooks.React.createElement("textarea", p),
            AsyncMultiSelect: (p) => hooks.React.createElement("div", { "data-async-multi": p.name, ...p }),
          };
        }
        if (id === "lucide-react") return icons;
        throw new Error(`Unexpected SupplierForm import: ${id}`);
      },
    });

    const SupplierForm = formMod.exports.default;
    hooks.reset();
    let tree = SupplierForm({});
    // Second render reflects useEffect pre-population from supplierData
    hooks.reset();
    tree = SupplierForm({});

    // Edit mode pre-populates both inactive & active saved raw materials and displays amber warning
    let multi = collectNodes(tree, (n) => n.props?.["data-async-multi"] === "rawMaterials")[0];
    assert.ok(multi);
    assert.deepEqual(multi.props.value.map((v) => v.value), ["rm-old", "rm-1"]);
    assert.equal(multi.props.value[1].label, "RM-001 — HEPA Glass Media");
    assert.equal(multi.props.value[0].isInactive, true);
    assert.ok(textContent(tree).includes("highlighted in amber are currently inactive"));

    // Server-side search fetches active RAW_ITEM only (no Filter/Coil/AHU/inactive items)
    const searchResults = await multi.props.loadOptions("Aluminum");
    assert.deepEqual(
      JSON.parse(JSON.stringify(capturedQueries[0])),
      { productType: "RAW_ITEM", status: "active", limit: 25, search: "Aluminum" }
    );
    assert.deepEqual(searchResults.map((r) => r.value), ["rm-1", "rm-2"]);

    // Add rm-2 (plus duplicate rm-1) and remove rm-old -> submits deduplicated ["rm-1", "rm-2"]
    multi.props.onChange([
      multi.props.value[1],
      searchResults[1],
      searchResults[0],
    ]);
    hooks.reset();
    tree = SupplierForm({});
    const formEl = collectNodes(tree, (n) => n.type === "form")[0];
    await formEl.props.onSubmit({ preventDefault() {} });

    assert.equal(submittedPayloads.length, 1);
    assert.equal(submittedPayloads[0].mode, "update");
    assert.deepEqual(JSON.parse(JSON.stringify(submittedPayloads[0].payload.rawMaterials)), ["rm-1", "rm-2"]);
  });

  test("SupplierList renders compact Raw Materials column with +N more overflow and SupplierDetail displays mapped materials card", async () => {
    const listSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/suppliers/SupplierList.jsx"), "utf8");
    const detailSrc = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/suppliers/SupplierDetail.jsx"), "utf8");
    const [cList, cDetail] = await Promise.all([
      transform(listSrc, { loader: "jsx", format: "cjs", jsx: "transform", jsxFactory: "React.createElement", jsxFragment: "React.Fragment" }),
      transform(detailSrc, { loader: "jsx", format: "cjs", jsx: "transform", jsxFactory: "React.createElement", jsxFragment: "React.Fragment" }),
    ]);

    const hooks = createHooks();
    const icons = new Proxy({}, { get: (_t, p) => (props) => hooks.React.createElement("svg", { "data-icon": p, ...props }) });
    let capturedColumns = [];

    const suppliersDb = [
      {
        _id: "s1",
        supplierCode: "SUP-000001",
        supplierName: "Multi Material Corp",
        status: "active",
        approvalStatus: "APPROVED",
        rawMaterials: [
          { _id: "rm1", itemCode: "RM-001", itemName: "Media Roll", status: "active" },
          { _id: "rm2", itemCode: "RM-002", itemName: "Alu Frame", status: "active" },
          { _id: "rm3", itemCode: "RM-003", itemName: "PU Adhesive", status: "active" },
        ],
      },
      {
        _id: "s2",
        supplierCode: "SUP-000002",
        supplierName: "No Materials Ltd",
        status: "active",
        approvalStatus: "APPROVED",
        rawMaterials: [],
      },
    ];

    const listMod = { exports: {} };
    vm.runInNewContext(cList.code, {
      module: listMod,
      exports: listMod.exports,
      require: (id) => {
        if (id === "react") return { ...hooks.React, default: hooks.React };
        if (id === "react-router-dom") return { useNavigate: () => () => {} };
        if (id === "../../features/suppliers/suppliersApi") {
          return {
            useGetSuppliersQuery: () => ({ data: { suppliers: suppliersDb }, isLoading: false, error: null, refetch: () => {} }),
            useUpdateSupplierStatusMutation: () => [() => ({ unwrap: async () => ({}) })],
            useApproveOrRejectSupplierMutation: () => [() => ({ unwrap: async () => ({}) })],
          };
        }
        if (id === "../../context/AuthContext") return { useAuth: () => ({ hasPermission: () => true, isAdmin: true }) };
        if (id === "../../components/ui/PageHeader") return ({ title }) => hooks.React.createElement("h1", {}, title);
        if (id === "../../components/ui/DataTable") {
          return ({ columns, data }) => {
            capturedColumns = columns;
            return hooks.React.createElement(
              "div",
              { "data-table": "true" },
              ...(data || []).map((row) => hooks.React.createElement(
                "div",
                { key: row._id },
                ...columns.map((c) => (c.render ? c.render(row[c.key], row) : row[c.key]))
              ))
            );
          };
        }
        if (id === "../../components/ui/Button") return ({ children, ...p }) => hooks.React.createElement("button", p, children);
        if (id === "../../components/ui/StatusBadge") return ({ status }) => hooks.React.createElement("span", {}, status);
        if (id === "../../components/ui/Alert") return ({ message }) => hooks.React.createElement("div", {}, message);
        if (id === "../../components/ui/Modal") return () => null;
        if (id === "../../components/ui/FormField") return { Input: (p) => hooks.React.createElement("input", p), Select: (p) => hooks.React.createElement("select", p), Textarea: (p) => hooks.React.createElement("textarea", p) };
        if (id === "lucide-react") return icons;
        throw new Error(`Unexpected SupplierList import: ${id}`);
      },
    });

    hooks.reset();
    const listTree = listMod.exports.default({});
    const rmCol = capturedColumns.find((c) => c.key === "rawMaterials");
    assert.ok(rmCol);
    assert.equal(rmCol.header, "Associated Raw Materials");
    const listText = textContent(listTree);
    assert.ok(listText.includes("RM-001"));
    assert.ok(listText.includes("RM-002"));
    assert.ok(listText.includes("+1 more"));
    assert.equal(listText.includes("RM-003"), false, "3rd material badge should collapse behind +1 more pill");

    // SupplierDetail overview shows Raw Materials Supplied card with full details + Inactive badge
    const detailHooks = createHooks();
    const detailMod = { exports: {} };
    vm.runInNewContext(cDetail.code, {
      module: detailMod,
      exports: detailMod.exports,
      require: (id) => {
        if (id === "react") return { ...detailHooks.React, default: detailHooks.React };
        if (id === "react-router-dom") return { useParams: () => ({ id: "s1" }), useNavigate: () => () => {}, Link: ({ children }) => detailHooks.React.createElement("a", {}, children) };
        if (id === "../../features/suppliers/suppliersApi") {
          return {
            useGetSupplierByIdQuery: () => ({
              isLoading: false,
              error: null,
              data: {
                supplier: {
                  _id: "s1",
                  supplierCode: "SUP-000001",
                  supplierName: "Multi Material Corp",
                  status: "active",
                  approvalStatus: "APPROVED",
                  rawMaterials: [
                    { _id: "rm1", itemCode: "RM-001", itemName: "Media Roll", status: "active", inventoryUom: { uomCode: "ROLL" }, itemCategory: { categoryName: "Media" } },
                    { _id: "rm2", itemCode: "RM-OLD", itemName: "Legacy Glue", status: "inactive", inventoryUom: { uomCode: "KG" }, itemCategory: { categoryName: "Adhesive" } },
                  ],
                },
              },
            }),
            useGetSupplierPurchaseSummaryQuery: () => ({ data: { summary: {} } }),
            useGetSupplierPurchaseHistoryQuery: () => ({ data: { purchaseOrders: [] }, isLoading: false }),
            useGetSupplierItemPriceHistoryQuery: () => ({ data: { items: [] }, isLoading: false }),
            useApproveOrRejectSupplierMutation: () => [() => ({ unwrap: async () => ({}) })],
          };
        }
        if (id === "../../context/AuthContext") return { useAuth: () => ({ hasPermission: () => true, isAdmin: true }) };
        if (id === "../../components/ui/PageHeader") return ({ title }) => detailHooks.React.createElement("h1", {}, title);
        if (id === "../../components/ui/Button") return ({ children, ...p }) => detailHooks.React.createElement("button", p, children);
        if (id === "../../components/ui/StatusBadge") return ({ status }) => detailHooks.React.createElement("span", {}, status);
        if (id === "../../components/ui/Alert") return ({ message }) => detailHooks.React.createElement("div", {}, message);
        if (id === "../../components/ui/DataTable") return () => null;
        if (id === "../../components/ui/FormField") return { Input: (p) => detailHooks.React.createElement("input", p), Select: (p) => detailHooks.React.createElement("select", p) };
        if (id === "lucide-react") return icons;
        throw new Error(`Unexpected SupplierDetail import: ${id}`);
      },
    });

    detailHooks.reset();
    const detailTree = detailMod.exports.default({});
    const detailText = textContent(detailTree);
    assert.ok(detailText.includes("Associated Raw Materials"));
    assert.ok(detailText.includes("2 Mapped"));
    assert.ok(detailText.includes("RM-001"));
    assert.ok(detailText.includes("Media Roll"));
    assert.ok(detailText.includes("UOM: ROLL"));
    assert.ok(detailText.includes("Active"));
    assert.ok(detailText.includes("RM-OLD"));
    assert.ok(detailText.includes("Inactive"));
  });
});
