import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";
import * as ahuConstants from "../../src/pages/ahu/ahuConstants.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_ROOT = path.resolve(__dirname, "../..");

function createHooks() {
  const states = [];
  const effectDeps = [];
  const refs = [];
  let idx = 0;

  const React = {
    Fragment: Symbol.for("react.fragment"),
    createElement(type, props, ...children) {
      const flat = children.flat(Infinity).filter((c) => c !== undefined && c !== null && c !== false);
      const normalized = flat.length === 0 ? undefined : flat.length === 1 ? flat[0] : flat;
      return typeof type === "function" ? type({ ...(props || {}), children: normalized }) : { type, props: { ...(props || {}), children: normalized } };
    },
    useState(init) {
      const i = idx++;
      if (!(i in states)) states[i] = typeof init === "function" ? init() : init;
      return [states[i], (next) => { states[i] = typeof next === "function" ? next(states[i]) : next; }];
    },
    useEffect(fn, deps = []) {
      const i = idx++;
      const key = JSON.stringify(deps.map((d) => (d && typeof d === "object" ? JSON.stringify(d) : d)));
      if (effectDeps[i] !== key) {
        effectDeps[i] = key;
        const cleanup = fn();
        if (typeof cleanup === "function") cleanup();
      }
    },
    useMemo(fn) { return fn(); },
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
  if (Array.isArray(node)) { node.forEach((c) => collectNodes(c, pred, out)); return out; }
  if (typeof node === "object") {
    if (pred(node)) out.push(node);
    if (node.props?.children !== undefined) collectNodes(node.props.children, pred, out);
    if (node.props?.footer !== undefined) collectNodes(node.props.footer, pred, out);
    if (node.props?.actions !== undefined) collectNodes(node.props.actions, pred, out);
  }
  return out;
}

function textContent(node) {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textContent).join(" ");
  if (typeof node === "object" && node.props) {
    return [textContent(node.props.children), textContent(node.props.footer), textContent(node.props.actions), node.props.message || "", node.props.title || ""]
      .filter(Boolean).join(" ").trim();
  }
  return "";
}

const iconStub = new Proxy({}, { get: (_t, prop) => (props) => ({ type: "svg", props: { "data-icon": String(prop), ...(props || {}) } }) });

async function compileJsx(relPath, customRequire) {
  const src = fs.readFileSync(path.join(FRONTEND_ROOT, relPath), "utf8");
  const { code } = await transform(src, {
    loader: "jsx",
    format: "cjs",
    jsx: "transform",
    jsxFactory: "React.createElement",
    jsxFragment: "React.Fragment",
  });
  const mod = { exports: {} };
  vm.runInNewContext(code, { module: mod, exports: mod.exports, console, setTimeout, clearTimeout, require: customRequire });
  return mod.exports.default || mod.exports;
}

const ALL_NINE_COMPONENTS = [
  { _id: "c-blower", componentCode: "BLOWER", componentName: "Blower", isActive: true },
  { _id: "c-heater", componentCode: "ELECTRIC_HEATER", componentName: "Electric Heater", isActive: true },
  { _id: "c-fine", componentCode: "FINE_FILTER", componentName: "Fine Filter", isActive: true },
  { _id: "c-hepa", componentCode: "HEPA_FILTER", componentName: "HEPA Filter", isActive: true },
  { _id: "c-mag", componentCode: "MAGNEHELIC", componentName: "Magnehelic", isActive: true },
  { _id: "c-motor", componentCode: "MOTOR", componentName: "Motor", isActive: true },
  { _id: "c-pre", componentCode: "PRE_FILTER", componentName: "Pre Filter", isActive: true },
  { _id: "c-rblower", componentCode: "REGENERATION_BLOWER", componentName: "Regeneration Blower", isActive: true },
  { _id: "c-rmotor", componentCode: "REGENERATION_MOTOR", componentName: "Regeneration Motor", isActive: true },
];

describe("AHU Component Workflow Consistency - Frontend Tests", () => {
  test("1. Draft workflow: Select Component + Add Component, all 9 types, duplicate guard, individual technical forms, remove & independent data", async () => {
    const hooks = createHooks();
    let draftState = [];
    const filterCalls = [];

    const makeUi = (h) => ({
      Button: ({ children, onClick, disabled, ...p }) => h.React.createElement("button", { onClick, disabled, ...p }, children),
      Alert: ({ message, type }) => (message ? h.React.createElement("div", { "data-alert": type }, message) : null),
      StatusBadge: ({ status, label }) => h.React.createElement("span", { "data-status": status }, label || status),
      FormField: ({ label, children }) => h.React.createElement("div", { "data-field": label }, label, children),
      Input: (p) => h.React.createElement("input", p),
      Select: ({ children, ...p }) => h.React.createElement("select", p, children),
      AsyncSelect: (p) => h.React.createElement("div", { "data-async-select": p.name, ...p }),
    });

    const ui = makeUi(hooks);

    const AhuTechnicalDetailForm = await compileJsx("src/pages/ahu/components/AhuTechnicalDetailForm.jsx", (id) => {
      if (id === "react") return { ...hooks.React, default: hooks.React };
      if (id === "../../../features/ahu/ahuApi") {
        return {
          useCreateAhuComponentDetailMutation: () => [() => ({ unwrap: async () => ({}) })],
          useUpdateAhuComponentDetailMutation: () => [() => ({ unwrap: async () => ({}) })],
          useLazyGetAhuFilterOptionsQuery: () => [
            (params) => ({
              unwrap: async () => {
                filterCalls.push(params);
                return { filters: [{ _id: "f1", itemCode: "FLT-1", itemName: "Fine F7", productType: "FILTER", status: "active", resolvedFilterCategory: "FINE_FILTER" }] };
              },
            }),
          ],
        };
      }
      if (id === "../../../components/ui/Button") return { __esModule: true, default: ui.Button };
      if (id === "../../../components/ui/Alert") return { __esModule: true, default: ui.Alert };
      if (id === "../../../components/ui/StatusBadge") return { __esModule: true, default: ui.StatusBadge };
      if (id === "../../../components/ui/FormField") return { __esModule: true, ...ui };
      if (id === "../ahuConstants") return ahuConstants;
      if (id === "lucide-react") return iconStub;
      throw new Error(`Unexpected AhuTechnicalDetailForm import: ${id}`);
    });

    const AhuComponentSection = await compileJsx("src/pages/ahu/components/AhuComponentSection.jsx", (id) => {
      if (id === "react") return { ...hooks.React, default: hooks.React };
      if (id === "../../../features/ahu/ahuApi") {
        return {
          useGetAhuComponentsQuery: () => ({ data: { components: ALL_NINE_COMPONENTS }, isLoading: false, error: null }),
          useGetAhuAssignmentsQuery: () => ({ data: { assignments: [] }, isLoading: false, isFetching: false, error: null }),
          useAssignAhuComponentsMutation: () => [() => ({ unwrap: async () => ({}) })],
          useUpdateAhuAssignmentsMutation: () => [() => ({ unwrap: async () => ({}) })],
          useRemoveAhuAssignmentMutation: () => [() => ({ unwrap: async () => ({}) })],
        };
      }
      if (id === "../../../components/ui/Button") return { __esModule: true, default: ui.Button };
      if (id === "../../../components/ui/Alert") return { __esModule: true, default: ui.Alert };
      if (id === "../../../components/ui/StatusBadge") return { __esModule: true, default: ui.StatusBadge };
      if (id === "../../../components/ui/FormField") return { __esModule: true, ...ui };
      if (id === "./AhuTechnicalDetailForm") return { __esModule: true, default: AhuTechnicalDetailForm };
      if (id === "../ahuConstants") return ahuConstants;
      if (id === "lucide-react") return iconStub;
      throw new Error(`Unexpected AhuComponentSection import: ${id}`);
    });

    const render = () => {
      hooks.reset();
      return AhuComponentSection({
        mode: "draft",
        draftComponents: draftState,
        onDraftComponentsChange: (next) => { draftState = next; },
        activeComponentsOverride: ALL_NINE_COMPONENTS,
        isActive: true,
        compact: true,
      });
    };

    let tree = render();
    assert.match(textContent(tree), /Components & Technical Details \(\s*0\s*\)/);
    assert.equal(draftState.length, 0);

    // 1. Selecting Blower from dropdown does NOT auto-add until Add Component is clicked
    const selectNode = collectNodes(tree, (n) => n.type === "select" && n.props?.id === "ahu-component-select")[0];
    selectNode.props.onChange({ target: { value: "c-blower" } });
    tree = render();
    assert.equal(draftState.length, 0);

    // Click Add Component -> adds Blower and renders Blower — Technical Details
    const addBtn = collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Add Component"))[0];
    addBtn.props.onClick();
    tree = render();
    assert.equal(draftState.length, 1);
    assert.match(textContent(tree), /1\s+component\s+selected/);
    assert.match(textContent(tree), /Blower\s+— Technical Details/);

    // Configure Blower Make & Model
    const makeInput = collectNodes(tree, (n) => n.type === "input" && String(n.props?.placeholder || "").includes("Nicotra"))[0];
    makeInput.props.onChange({ target: { value: "Nicotra" } });
    tree = render();
    const modelInput = collectNodes(tree, (n) => n.type === "input" && String(n.props?.placeholder || "").includes("RDH 400"))[0];
    modelInput.props.onChange({ target: { value: "RDH 450" } });
    tree = render();
    assert.equal(draftState[0].technicalValues.make, "Nicotra");
    assert.equal(draftState[0].technicalValues.model, "RDH 450");

    // 2. Duplicate guard: trying to re-select Blower disables Add Component and shows already added note
    collectNodes(tree, (n) => n.type === "select" && n.props?.id === "ahu-component-select")[0].props.onChange({ target: { value: "c-blower" } });
    tree = render();
    assert.equal(collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Add Component"))[0].props.disabled, true);
    assert.match(textContent(tree), /Blower\s+is already added/i);

    // 3. Add Electric Heater -> shows Electric Heater — Technical Details with Heater-only fields
    collectNodes(tree, (n) => n.type === "select" && n.props?.id === "ahu-component-select")[0].props.onChange({ target: { value: "c-heater" } });
    tree = render();
    collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Add Component"))[0].props.onClick();
    tree = render();
    assert.equal(draftState.length, 2);
    assert.match(textContent(tree), /Electric Heater\s+— Technical Details/);
    assert.doesNotMatch(textContent(tree), /Static Pressure/); // Blower field hidden on Heater

    // 4. Add remaining 7 components (including Fine Filter & Magnehelic) -> all 9 active simultaneously
    for (const c of ALL_NINE_COMPONENTS.filter((x) => !["c-blower", "c-heater"].includes(x._id))) {
      collectNodes(tree, (n) => n.type === "select" && n.props?.id === "ahu-component-select")[0].props.onChange({ target: { value: c._id } });
      tree = render();
      collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Add Component"))[0].props.onClick();
      tree = render();
    }
    assert.equal(draftState.length, 9);
    assert.match(textContent(tree), /9\s+components\s+selected/);

    // 5. Remove Electric Heater without losing Blower specs
    const rmHeaterBtn = collectNodes(tree, (n) => n.type === "button" && n.props?.["aria-label"] === "Remove Electric Heater")[0];
    rmHeaterBtn.props.onClick();
    tree = render();
    assert.equal(draftState.length, 8);
    assert.equal(draftState[0].technicalValues.make, "Nicotra");
    assert.equal(draftState[0].technicalValues.model, "RDH 450");
  });

  test("2. Persisted workflow (Edit AHU & Detail): loads saved assignments + technical details, adds, saves & removes without touching Coils", async () => {
    const hooks = createHooks();
    const apiCalls = { assign: [], updateAssign: [], remove: [], detailSave: [] };
    let currentAssignments = [
      {
        _id: "assign-1",
        status: "active",
        component: { _id: "c-motor", componentCode: "MOTOR", componentName: "Motor" },
        technicalDetail: { _id: "det-1", make: "ABB", type: "IE3", ratedOutput: 7.5, rpm: 1450, supplySize: "415V" },
      },
    ];

    const ui = {
      Button: ({ children, onClick, disabled, ...p }) => hooks.React.createElement("button", { onClick, disabled, ...p }, children),
      Alert: ({ message, type }) => (message ? hooks.React.createElement("div", { "data-alert": type }, message) : null),
      StatusBadge: ({ status, label }) => hooks.React.createElement("span", { "data-status": status }, label || status),
      FormField: ({ label, children }) => hooks.React.createElement("div", { "data-field": label }, label, children),
      Input: (p) => hooks.React.createElement("input", p),
      Select: ({ children, ...p }) => hooks.React.createElement("select", p, children),
      AsyncSelect: (p) => hooks.React.createElement("div", { "data-async-select": p.name, ...p }),
    };

    const AhuTechnicalDetailForm = await compileJsx("src/pages/ahu/components/AhuTechnicalDetailForm.jsx", (id) => {
      if (id === "react") return { ...hooks.React, default: hooks.React };
      if (id === "../../../features/ahu/ahuApi") {
        return {
          useCreateAhuComponentDetailMutation: () => [
            (args) => ({ unwrap: async () => { apiCalls.detailSave.push({ method: "POST", ...args }); return { technicalDetail: { _id: "det-new", ...args } }; } }),
          ],
          useUpdateAhuComponentDetailMutation: () => [
            (args) => ({ unwrap: async () => { apiCalls.detailSave.push({ method: "PUT", ...args }); return { technicalDetail: { _id: "det-1", ...args } }; } }),
          ],
          useLazyGetAhuFilterOptionsQuery: () => [() => ({ unwrap: async () => ({ filters: [] }) })],
        };
      }
      if (id === "../../../components/ui/Button") return { __esModule: true, default: ui.Button };
      if (id === "../../../components/ui/Alert") return { __esModule: true, default: ui.Alert };
      if (id === "../../../components/ui/StatusBadge") return { __esModule: true, default: ui.StatusBadge };
      if (id === "../../../components/ui/FormField") return { __esModule: true, ...ui };
      if (id === "../ahuConstants") return ahuConstants;
      if (id === "lucide-react") return iconStub;
      throw new Error(`Unexpected AhuTechnicalDetailForm import: ${id}`);
    });

    const AhuComponentSection = await compileJsx("src/pages/ahu/components/AhuComponentSection.jsx", (id) => {
      if (id === "react") return { ...hooks.React, default: hooks.React };
      if (id === "../../../features/ahu/ahuApi") {
        return {
          useGetAhuComponentsQuery: () => ({ data: { components: ALL_NINE_COMPONENTS }, isLoading: false, error: null }),
          useGetAhuAssignmentsQuery: () => ({ data: { assignments: currentAssignments }, isLoading: false, isFetching: false, error: null }),
          useAssignAhuComponentsMutation: () => [
            ({ ahuId, componentIds }) => ({
              unwrap: async () => {
                apiCalls.assign.push({ ahuId, componentIds });
                const added = ALL_NINE_COMPONENTS.find((c) => String(c._id) === String(componentIds[0]));
                currentAssignments = [...currentAssignments, { _id: "assign-2", status: "active", component: added, technicalDetail: null }];
                return { assignments: currentAssignments };
              },
            }),
          ],
          useUpdateAhuAssignmentsMutation: () => [
            (args) => ({ unwrap: async () => { apiCalls.updateAssign.push(args); return { assignments: currentAssignments }; } }),
          ],
          useRemoveAhuAssignmentMutation: () => [
            ({ ahuId, componentId }) => ({
              unwrap: async () => {
                apiCalls.remove.push({ ahuId, componentId });
                currentAssignments = currentAssignments.filter((a) => String(a.component._id) !== String(componentId));
                return { assignments: currentAssignments };
              },
            }),
          ],
        };
      }
      if (id === "../../../components/ui/Button") return { __esModule: true, default: ui.Button };
      if (id === "../../../components/ui/Alert") return { __esModule: true, default: ui.Alert };
      if (id === "../../../components/ui/StatusBadge") return { __esModule: true, default: ui.StatusBadge };
      if (id === "../../../components/ui/FormField") return { __esModule: true, ...ui };
      if (id === "./AhuTechnicalDetailForm") return { __esModule: true, default: AhuTechnicalDetailForm };
      if (id === "../ahuConstants") return ahuConstants;
      if (id === "lucide-react") return iconStub;
      throw new Error(`Unexpected AhuComponentSection import: ${id}`);
    });

    const render = () => {
      hooks.reset();
      return AhuComponentSection({
        mode: "persisted",
        ahuId: "ahu-10",
        isAhuActive: true,
        canCreateAssignments: true,
        canEditAssignments: true,
        canCreateDetails: true,
        canEditDetails: true,
      });
    };

    let tree = render();
    const txt = textContent(tree);
    assert.match(txt, /Motor\s+— Technical Details/);
    assert.match(txt, /1\s+component\s+assigned/);
    const makeInput = collectNodes(tree, (n) => n.type === "input" && n.props?.value === "ABB")[0];
    assert.ok(makeInput, "Saved Motor Make should populate in persisted mode");

    // Update saved Motor detail -> calls PUT
    await collectNodes(tree, (n) => n.type === "form")[0].props.onSubmit({ preventDefault() {} });
    assert.equal(apiCalls.detailSave.length, 1);
    assert.equal(apiCalls.detailSave[0].method, "PUT");
    assert.equal(apiCalls.detailSave[0].make, "ABB");

    // Add Blower via dropdown + Add Component -> calls POST /components
    collectNodes(tree, (n) => n.type === "select" && n.props?.id === "ahu-component-select")[0].props.onChange({ target: { value: "c-blower" } });
    tree = render();
    await collectNodes(tree, (n) => n.type === "button" && textContent(n).includes("Add Component"))[0].props.onClick();
    assert.equal(apiCalls.assign.length, 1);
    assert.deepEqual(Array.from(apiCalls.assign[0].componentIds), ["c-blower"]);

    // Remove Blower via Delete -> Confirm -> calls DELETE /components/:componentId
    tree = render();
    collectNodes(tree, (n) => n.type === "button" && n.props?.["aria-label"] === "Remove Blower")[0].props.onClick();
    tree = render();
    await collectNodes(tree, (n) => n.type === "button" && textContent(n).trim() === "Confirm")[0].props.onClick();
    assert.equal(apiCalls.remove.length, 1);
    assert.equal(apiCalls.remove[0].componentId, "c-blower");
  });

  test("3. AhuTechnicalDetailForm draft updates never invoke parent callbacks inside state updaters (StrictMode safe)", async () => {
    const hooks = createHooks();
    let inRender = false;
    let inUpdater = false;
    const renderViolations = [];
    const strictHooks = {
      ...hooks,
      React: {
        ...hooks.React,
        createElement(type, props, ...children) {
          if (typeof type === "function") {
            const wasInRender = inRender;
            inRender = true;
            try {
              const flat = children.flat(Infinity).filter((c) => c !== undefined && c !== null && c !== false);
              const normalized = flat.length === 0 ? undefined : flat.length === 1 ? flat[0] : flat;
              return type({ ...(props || {}), children: normalized });
            } finally {
              inRender = wasInRender;
            }
          }
          return hooks.React.createElement(type, props, ...children);
        },
        useState(init) {
          const [val, setVal] = hooks.React.useState(init);
          return [
            val,
            (next) => {
              if (typeof next === "function") {
                inUpdater = true;
                try {
                  return setVal((prev) => next(prev));
                } finally {
                  inUpdater = false;
                }
              }
              return setVal(next);
            },
          ];
        },
      },
    };

    const ui = {
      Button: ({ children, ...p }) => strictHooks.React.createElement("button", p, children),
      Alert: () => null,
      StatusBadge: () => null,
      FormField: ({ label, children }) => strictHooks.React.createElement("div", {}, label, children),
      Input: (p) => strictHooks.React.createElement("input", p),
      AsyncSelect: () => null,
    };

    const AhuTechnicalDetailForm = await compileJsx("src/pages/ahu/components/AhuTechnicalDetailForm.jsx", (id) => {
      if (id === "react") return { ...strictHooks.React, default: strictHooks.React };
      if (id === "../../../features/ahu/ahuApi") {
        return {
          useCreateAhuComponentDetailMutation: () => [() => ({ unwrap: async () => ({}) })],
          useUpdateAhuComponentDetailMutation: () => [() => ({ unwrap: async () => ({}) })],
          useLazyGetAhuFilterOptionsQuery: () => [() => ({ unwrap: async () => ({ filters: [] }) })],
        };
      }
      if (id === "../../../components/ui/Button") return { __esModule: true, default: ui.Button };
      if (id === "../../../components/ui/Alert") return { __esModule: true, default: ui.Alert };
      if (id === "../../../components/ui/StatusBadge") return { __esModule: true, default: ui.StatusBadge };
      if (id === "../../../components/ui/FormField") return { __esModule: true, ...ui };
      if (id === "../ahuConstants") return ahuConstants;
      if (id === "lucide-react") return iconStub;
      throw new Error(`Unexpected import: ${id}`);
    });

    const draftChanges = [];
    const onDraftChange = (cid, vals) => {
      if (inRender || inUpdater) {
        renderViolations.push({ inRender, inUpdater, cid });
      }
      draftChanges.push({ cid, vals });
    };

    strictHooks.reset();
    const tree = strictHooks.React.createElement(AhuTechnicalDetailForm, {
      mode: "draft",
      assignment: {
        componentId: "c-blower",
        component: { _id: "c-blower", componentCode: "BLOWER", componentName: "Blower" },
        technicalValues: { make: "", model: "" },
      },
      onDraftChange,
    });

    const makeInput = collectNodes(tree, (n) => n.type === "input" && String(n.props?.placeholder || "").includes("Nicotra"))[0];
    makeInput.props.onChange({ target: { value: "Nicotra" } });

    assert.equal(renderViolations.length, 0);
    assert.equal(draftChanges.length, 1);
    assert.equal(draftChanges[0].vals.make, "Nicotra");
  });
});
