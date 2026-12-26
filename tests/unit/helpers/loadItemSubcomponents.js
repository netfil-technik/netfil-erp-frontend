import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { transformSync } from "esbuild";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_ROOT = path.resolve(__dirname, "../../..");

const SUBCOMPONENT_PATHS = {
  "./components/RawMaterialFieldsSection": "src/pages/items/components/RawMaterialFieldsSection.jsx",
  "./components/RawMaterialPCatField": "src/pages/items/components/RawMaterialPCatField.jsx",
  "./components/ItemImageUploadField": "src/pages/items/components/ItemImageUploadField.jsx",
};

const defaultPriceHelper = {
  RAW_MATERIAL_CURRENCY_OPTIONS: [
    { code: "INR", symbol: "₹", label: "INR (₹)" },
    { code: "USD", symbol: "$", label: "USD ($)" },
  ],
  formatPriceApprovalStatus: () => ({ key: "NOT_SUBMITTED", label: "Not Approved" }),
  formatRawMaterialAmount: (v) => String(v ?? "—"),
  resolveCatalogPriceDisplay: () => ({ hasApprovedPrice: false, statusLabel: "Not Approved" }),
};

export function tryResolveItemFormSubcomponent(id, { React, icons, uiStubs, priceHelper = defaultPriceHelper }) {
  const relPath = SUBCOMPONENT_PATHS[id];
  if (!relPath) return null;

  const src = fs.readFileSync(path.join(FRONTEND_ROOT, relPath), "utf8");
  const compiled = transformSync(src, {
    loader: "jsx",
    format: "cjs",
    jsx: "transform",
    jsxFactory: "React.createElement",
    jsxFragment: "React.Fragment",
  });

  const mod = { exports: {} };
  vm.runInNewContext(compiled.code, {
    module: mod,
    exports: mod.exports,
    require: (subId) => {
      if (subId === "react") return { ...React, default: React };
      if (subId === "lucide-react") return icons;
      if (subId === "../../../components/ui/Button") return uiStubs.Button;
      if (subId === "../../../components/ui/FormField") {
        return { FormField: uiStubs.FormField, Input: uiStubs.Input, Select: uiStubs.Select };
      }
      if (subId === "../../../utils/rawMaterialPriceHelper") return priceHelper;
      throw new Error(`Unexpected subcomponent import (${relPath}): ${subId}`);
    },
  });

  return mod.exports.default;
}
