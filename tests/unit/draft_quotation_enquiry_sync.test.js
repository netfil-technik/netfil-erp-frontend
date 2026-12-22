import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_ROOT = path.resolve(__dirname, "../..");

describe("Draft Quotation Enquiry Sync - Frontend Guards & Cache Invalidation", () => {
  test("requirementsApi invalidates per-quotation cache tags returned via syncedQuotationIds", () => {
    const src = fs.readFileSync(
      path.join(FRONTEND_ROOT, "src/features/requirements/requirementsApi.js"),
      "utf8"
    );

    assert.match(src, /result\?\.syncedQuotationIds/);
    assert.match(src, /type:\s*'Quotations',\s*id:\s*qId/);
    assert.match(src, /type:\s*'Quotations',\s*id:\s*'LIST'/);
    assert.match(src, /type:\s*'Quotations',\s*id:\s*'REMINDERS_SUMMARY'/);
  });

  test("RequirementFormModal preserves item _id and description across edit submissions", () => {
    const src = fs.readFileSync(
      path.join(FRONTEND_ROOT, "src/pages/requirements/RequirementFormModal.jsx"),
      "utf8"
    );

    assert.match(src, /_id:\s*reqItem\._id\s*\|\|\s*undefined/);
    assert.match(src, /\.\.\.\(itemObj\._id\s*\?\s*\{\s*_id:\s*itemObj\._id\s*\}\s*:\s*\{\}\)/);
    assert.match(src, /description:\s*itemObj\.description\s*\|\|\s*''/);
  });

  test("QuotationFormModal forces fresh fetches on reopen, preserves requirementItemId, and restricts sync strictly to draft quotations", () => {
    const src = fs.readFileSync(
      path.join(FRONTEND_ROOT, "src/pages/quotations/QuotationFormModal.jsx"),
      "utf8"
    );

    assert.match(src, /useGetQuotationByIdQuery\([^)]*refetchOnMountOrArgChange:\s*true/s);
    assert.match(src, /useGetRequirementsQuery\([^)]*refetchOnMountOrArgChange:\s*true/s);
    assert.match(src, /requirementItemId:\s*it\.requirementItemId\s*\|\|\s*null/);
    assert.match(src, /String\(q\.status\s*\|\|\s*''\)\.toLowerCase\(\)\s*===\s*'draft'/);
    assert.match(src, /isEditingDraftQuotation/);
  });
});
