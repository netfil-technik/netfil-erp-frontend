import React from 'react';
import Button from '../../../components/ui/Button';
import { FormField, Input, Select } from '../../../components/ui/FormField';
import {
  RAW_MATERIAL_CURRENCY_OPTIONS,
  formatPriceApprovalStatus,
  resolveCatalogPriceDisplay,
} from '../../../utils/rawMaterialPriceHelper';
import { Plus } from 'lucide-react';

/**
 * Raw Material specific Step 2 fields:
 * - No. of Items Per Purchase Unit (`itemPerPurchaseUnit`)
 * - Selectable / Quick-Add MOC Master
 * - Amount / Purchase Price Submission
 */
const RawMaterialFieldsSection = ({
  item = null,
  isEditMode = false,
  formData = {},
  uoms = [],
  submitting = false,
  loadingData = false,
  handleChange,
  // MOC Props
  rawMaterialMocOptions = [],
  selectedRawMaterialMocSelectValue = '',
  handleRawMaterialMocSelect,
  canManageRawMaterialMoc = false,
  newMocInput = '',
  setNewMocInput,
  handleAddMoc,
  addingMoc = false,
  mocError = '',
  setMocError,
  mocSuccess = '',
  setMocSuccess,
  mocsLoadError = null,
  loadingMocs = false,
  fetchingMocs = false,
  loadingRawFormData = false,
  // Mode toggles
  showConversionAndMoc = true,
  showPriceSection = true,
}) => {
  const renderPriceSection = () => {
    const hasEnteredPrice =
      formData.submittedPurchasePrice !== '' &&
      formData.submittedPurchasePrice !== null &&
      formData.submittedPurchasePrice !== undefined;
    const liveStatusMeta = hasEnteredPrice
      ? formatPriceApprovalStatus('PENDING_APPROVAL')
      : isEditMode
        ? formatPriceApprovalStatus(item?.priceApprovalStatus || 'NOT_SUBMITTED')
        : formatPriceApprovalStatus('NOT_SUBMITTED');
    const existingApprovedDisplay = isEditMode ? resolveCatalogPriceDisplay(item) : null;

    return (
      <div className="pt-3 border-t border-slate-100">
        <div className="bg-amber-50/50 border border-amber-200 rounded-xl p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200/70 pb-2">
            <div>
              <h5 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Amount / Purchase Price
              </h5>
              <p className="text-[11px] text-slate-600">
                Submitted prices stay pending until approved and do not overwrite an existing approved catalog price.
              </p>
            </div>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                liveStatusMeta.key === 'APPROVED'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : liveStatusMeta.key === 'PENDING_APPROVAL'
                    ? 'bg-amber-100 text-amber-800 border-amber-300'
                    : liveStatusMeta.key === 'REJECTED'
                      ? 'bg-red-50 text-red-700 border-red-200'
                      : 'bg-slate-100 text-slate-700 border-slate-300'
              }`}
            >
              Approval Status: {liveStatusMeta.label}
            </span>
          </div>

          {isEditMode && existingApprovedDisplay?.hasApprovedPrice && (
            <div className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2">
              <span>
                Current Approved Catalog Price:{' '}
                <strong className="font-mono">
                  {existingApprovedDisplay.formattedAmount}
                  {existingApprovedDisplay.uomCode ? ` / ${existingApprovedDisplay.uomCode}` : ''}
                </strong>
              </span>
              <span className="text-[10.5px] text-emerald-700">
                Leave Amount blank to keep the approved price unchanged.
              </span>
            </div>
          )}

          {isEditMode && item?.priceApprovalStatus === 'REJECTED' && item?.priceRejectionReason && (
            <div className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              Last Submission Rejected: <strong>{item.priceRejectionReason}</strong>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <FormField
              label="Purchase Price / Amount"
              helperText="Optional. Enters Pending Approval on save."
            >
              <Input
                type="number"
                step="any"
                min="0"
                name="submittedPurchasePrice"
                placeholder="e.g. 250.00"
                value={formData.submittedPurchasePrice}
                onChange={handleChange}
                disabled={submitting}
              />
            </FormField>

            <FormField label="Currency">
              <Select
                name="submittedPurchaseCurrency"
                value={formData.submittedPurchaseCurrency}
                onChange={handleChange}
                disabled={submitting}
              >
                {RAW_MATERIAL_CURRENCY_OPTIONS.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField label="Price Unit of Measure">
              <Select
                name="submittedPurchasePriceUom"
                value={formData.submittedPurchasePriceUom}
                onChange={handleChange}
                disabled={submitting || loadingData}
              >
                <option value="">-- Same as Purchase / Inventory UOM --</option>
                {uoms.map((u) => (
                  <option key={u._id} value={u._id}>
                    {u.uomCode} — {u.uomName}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start">
            <FormField
              label="Price Description / Remarks (Optional)"
              className="sm:col-span-2"
            >
              <Input
                name="submittedPriceRemarks"
                placeholder="e.g. Initial vendor rate quote or revision remarks"
                value={formData.submittedPriceRemarks}
                onChange={handleChange}
                disabled={submitting}
              />
            </FormField>

            <FormField label="Approval Status">
              <div className="h-[34px] px-3 rounded-lg border border-slate-200 bg-white flex items-center text-xs font-semibold text-slate-700">
                {liveStatusMeta.label}
              </div>
            </FormField>
          </div>
        </div>
      </div>
    );
  };

  return (
    <>
      {showConversionAndMoc && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
            <FormField
              label="No. of Items Per Purchase Unit"
              required
              helperText="Numeric conversion factor: how many inventory units equal 1 purchase unit (e.g. 1, 10, 25)."
            >
              <Input
                type="number"
                step="any"
                min="0.000001"
                name="itemPerPurchaseUnit"
                aria-label="No. of Items Per Purchase Unit"
                placeholder="e.g. 1"
                value={formData.itemPerPurchaseUnit}
                onChange={handleChange}
                disabled={submitting}
              />
            </FormField>
          </div>

          <div className="pt-2 border-t border-slate-100">
            <div className="bg-slate-50/80 border border-slate-200 rounded-xl p-3 space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                <FormField
                  label="MOC (Material of Construction)"
                  helperText={
                    loadingMocs || fetchingMocs || loadingRawFormData
                      ? 'Loading saved MOC options...'
                      : 'Select a saved MOC or add a new reusable value.'
                  }
                >
                  <Select
                    name="mocMaster"
                    aria-label="MOC (Material of Construction)"
                    value={selectedRawMaterialMocSelectValue}
                    onChange={handleRawMaterialMocSelect}
                    disabled={submitting || loadingMocs || loadingRawFormData}
                  >
                    <option value="">-- Select MOC --</option>
                    {rawMaterialMocOptions.map((m) => (
                      <option key={m._id || m.mocName} value={m._id}>
                        {m.mocName}
                      </option>
                    ))}
                    {selectedRawMaterialMocSelectValue === '__LEGACY__' && formData.moc && (
                      <option value="__LEGACY__">{formData.moc} (Saved)</option>
                    )}
                  </Select>
                </FormField>

                {canManageRawMaterialMoc && (
                  <FormField
                    label="Add New MOC"
                    helperText="Saved permanently to MOC Master for reuse."
                  >
                    <div className="flex items-center gap-2">
                      <Input
                        name="newMocInput"
                        aria-label="New MOC Value"
                        placeholder="e.g. SS316L, MS Powder Coated"
                        value={newMocInput}
                        onChange={(e) => {
                          setNewMocInput(e.target.value);
                          if (mocError) setMocError('');
                          if (mocSuccess) setMocSuccess('');
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddMoc();
                          }
                        }}
                        disabled={submitting || addingMoc}
                      />
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={handleAddMoc}
                        loading={addingMoc}
                        disabled={submitting || addingMoc}
                        title="Add new MOC value"
                        className="shrink-0"
                      >
                        <Plus size={14} />
                        <span>Add</span>
                      </Button>
                    </div>
                  </FormField>
                )}
              </div>

              {(mocError || mocsLoadError) && (
                <p className="text-[11px] font-medium text-red-700 bg-red-50 border border-red-200 rounded px-2.5 py-1">
                  {mocError || mocsLoadError?.data?.message || mocsLoadError?.message || 'Failed to load MOC options.'}
                </p>
              )}
              {mocSuccess && (
                <p className="text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-2.5 py-1">
                  {mocSuccess}
                </p>
              )}
            </div>
          </div>
        </>
      )}

      {showPriceSection && renderPriceSection()}
    </>
  );
};

export default RawMaterialFieldsSection;
