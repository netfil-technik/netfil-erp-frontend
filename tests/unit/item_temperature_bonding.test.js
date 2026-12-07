import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";
import {
  TEMPERATURE_RANGE_OPTIONS,
  findMatchingTemperatureOption,
  getBondingOptionsForTemperature,
  isTemperatureCompatible,
} from "../../src/pages/items/components/itemFormConstants.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_ROOT = path.resolve(__dirname, "../..");

async function loadItemDetailModal() {
  const source = fs.readFileSync(
    path.join(FRONTEND_ROOT, "src/pages/items/ItemDetailModal.jsx"),
    "utf8"
  );
  const { code } = await transform(source, {
    loader: "jsx",
    jsx: "transform",
    format: "cjs",
  });

  const React = {
    createElement(type, props, ...children) {
      const flatChildren = children.length <= 1 ? children[0] : children;
      const mergedProps = { ...(props || {}), children: flatChildren };
      if (typeof type === "function") return type(mergedProps);
      return { type, props: mergedProps };
    },
  };

  const stateValues = ["specifications", null, "", ""];
  let idx = 0;
  const useState = (init) => {
    const i = idx++;
    if (!(i in stateValues)) stateValues[i] = typeof init === "function" ? init() : init;
    return [stateValues[i], (v) => { stateValues[i] = v; }];
  };
  const useEffect = () => {};

  const Modal = ({ children, ...props }) => React.createElement("Modal", props, children);
  const Button = ({ children, ...props }) => React.createElement("Button", props, children);
  const StatusBadge = (props) => React.createElement("StatusBadge", props);
  const Alert = (props) => React.createElement("Alert", props);
  const icons = new Proxy({}, { get: (_, k) => (p) => React.createElement(String(k), p) });

  const customRequire = (id) => {
    if (id === "react") return { __esModule: true, default: React, useState, useEffect };
    if (id.endsWith("/Modal")) return { __esModule: true, default: Modal };
    if (id.endsWith("/Button")) return { __esModule: true, default: Button };
    if (id.endsWith("/StatusBadge")) return { __esModule: true, default: StatusBadge };
    if (id.endsWith("/Alert")) return { __esModule: true, default: Alert };
    if (id.endsWith("/specificationService")) return { getItemSpecifications: async () => ({ specifications: [] }), deleteItemSpecification: async () => ({}) };
    if (id.endsWith("/productsApi")) {
      return {
        useGetItemByIdQuery: () => ({ data: null, isLoading: false, isFetching: false }),
        useGetItemSpecificationsQuery: () => ({ data: { specifications: [] }, isLoading: false }),
        useRemoveItemSpecificationMutation: () => [async () => ({})],
      };
    }
    if (id.endsWith("/masterDataApi")) return { useGetItemSpecificationsQuery: () => ({ data: { specifications: [] }, isLoading: false, refetch: () => {} }) };
    if (id.endsWith("/AuthContext")) return { useAuth: () => ({ hasPermission: () => true }) };
    if (id === "lucide-react") return icons;
    throw new Error(`Unexpected import: ${id}`);
  };

  const module = { exports: {} };
  const fn = new Function("require", "module", "exports", code);
  fn(customRequire, module, module.exports);
  return {
    Component: module.exports.default,
    resetIdx: () => { idx = 0; },
  };
}

function textContent(node) {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textContent).join("");
  if (typeof node === "object" && node.props) return textContent(node.props.children);
  return "";
}

describe("Item Catalog Section 3.2 Operating Temperature & Bonding Adhesive (Frontend)", () => {
  test("20–70 °C preserves PU and supports Neoprene Gasket independently", () => {
    const opt2070 = findMatchingTemperatureOption("20–70 °C");
    assert.ok(opt2070);
    assert.equal(opt2070.id, "20-70");
    assert.equal(opt2070.adhesiveName, "PU");
    assert.deepEqual(getBondingOptionsForTemperature("20–70 °C"), [
      "PU",
      "Neoprene Gasket",
    ]);
  });

  test("350–450 °C exists with Silicon-Based Ceramic Bonding Adhesive and correct compatibility", () => {
    const opt350450 = findMatchingTemperatureOption("350–450 °C");
    assert.ok(opt350450);
    assert.equal(opt350450.id, "350-450");
    assert.equal(opt350450.rangeLabel, "350–450 °C");
    assert.equal(opt350450.adhesiveName, "Silicon-Based Ceramic Bonding Adhesive");
    assert.equal(opt350450.gasketMoc, "Glass Fiber Pad");
    assert.equal(opt350450.defaultMoc, "SS304");
    assert.deepEqual(getBondingOptionsForTemperature("350–450 °C"), [
      "Silicon-Based Ceramic Bonding Adhesive",
    ]);

    // Ensure 250–350 °C remains distinct and unaffected
    const opt250350 = findMatchingTemperatureOption("250–350 °C");
    assert.equal(opt250350.id, "250-350");
    assert.equal(opt250350.adhesiveName, "Silicon based Ceramic");

    assert.equal(isTemperatureCompatible("50-500", "350–450 °C"), true);
    assert.equal(isTemperatureCompatible("50-70", "350–450 °C"), false);
    assert.equal(TEMPERATURE_RANGE_OPTIONS.length, 6);
  });

  test("ItemDetailModal displays Neoprene Gasket, 350–450 °C, and Silicon-Based Ceramic Bonding Adhesive cleanly", async () => {
    const { Component, resetIdx } = await loadItemDetailModal();

    resetIdx();
    const tree1 = Component({
      isOpen: true,
      item: {
        _id: "i-1",
        itemCode: "NFB-0001",
        itemName: "Filter 20-70 Neoprene",
        productType: "FILTER",
        constructionType: "BOX",
        temperatureRange: "20–70 °C",
        temperatureRating: "20–70 °C",
        bonding: "Neoprene Gasket",
        gasketMoc: "EPDM",
        moc: "Aluminium",
        status: "active",
      },
      onClose: () => {},
      onEdit: () => {},
    });
    const text1 = textContent(tree1);
    assert.ok(text1.includes("Neoprene Gasket"));
    assert.ok(text1.includes("20–70 °C"));
    assert.ok(!text1.includes("20–70 °C °C"), "Must not duplicate °C symbol");

    resetIdx();
    const tree2 = Component({
      isOpen: true,
      item: {
        _id: "i-2",
        itemCode: "NFB-0002",
        itemName: "Filter High Temp 450",
        productType: "FILTER",
        constructionType: "BOX",
        temperatureRange: "350–450 °C",
        temperatureRating: "350–450 °C",
        bonding: "Silicon-Based Ceramic Bonding Adhesive",
        gasketMoc: "Glass Fiber Pad",
        moc: "SS304",
        status: "active",
      },
      onClose: () => {},
      onEdit: () => {},
    });
    const text2 = textContent(tree2);
    assert.ok(text2.includes("350–450 °C"));
    assert.ok(text2.includes("Silicon-Based Ceramic Bonding Adhesive"));
    assert.ok(!text2.includes("350–450 °C °C"));
  });
});
