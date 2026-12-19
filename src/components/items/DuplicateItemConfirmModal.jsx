import React from 'react';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import { formatItemCodeWithCategory } from '../../utils/itemListingFilters';
import { AlertTriangle, Layers, Maximize2, Package } from 'lucide-react';

const formatDimensionsBadge = (summary = {}) => {
  const dims = summary?.dimensions || {};
  const parts = [];
  if (dims.summaryOuter) {
    parts.push(`Outer: ${dims.summaryOuter}`);
  }
  if (dims.summaryInner && dims.summaryInner !== dims.summaryOuter) {
    parts.push(`Inner: ${dims.summaryInner}`);
  }
  if (Array.isArray(dims.dimensionSpecs) && dims.dimensionSpecs.length > 0) {
    for (const ds of dims.dimensionSpecs) {
      parts.push(`${ds.name}: ${ds.unit ? `${ds.rawValue} ${ds.unit}` : ds.normalizedDisplay}`);
    }
  }
  return parts;
};

const DuplicateItemConfirmModal = ({
  isOpen,
  duplicates = [],
  incomingSummary = null,
  submitting = false,
  onConfirm,
  onCancel,
}) => {
  if (!isOpen) return null;

  const incomingDimensionBadges = formatDimensionsBadge(incomingSummary);
  const isFilterDuplicate =
    String(incomingSummary?.productType || '').toUpperCase() === 'FILTER' ||
    duplicates.some((m) => String(m?.productType || '').toUpperCase() === 'FILTER');

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        if (!submitting && typeof onCancel === 'function') onCancel();
      }}
      title="Duplicate Configuration Warning"
      maxWidth="680px"
      footer={
        <div className="flex items-center justify-end gap-2.5 w-full">
          <Button
            type="button"
            variant="secondary"
            onClick={onCancel}
            disabled={submitting}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            onClick={onConfirm}
            loading={submitting}
            disabled={submitting}
            className="bg-amber-600 hover:bg-amber-700 font-semibold"
          >
            Yes, Create New
          </Button>
        </div>
      }
    >
      <div className="space-y-4 text-xs">
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-3.5 flex items-start gap-3 text-amber-950">
          <div className="w-8 h-8 rounded-lg bg-amber-100 border border-amber-200 flex items-center justify-center shrink-0">
            <AlertTriangle size={18} className="text-amber-700" />
          </div>
          <div className="space-y-1">
            <p className="font-bold text-xs text-amber-950">
              An item with the same configuration already exists. Do you want to create it again?
            </p>
            <p className="text-[11px] text-amber-800">
              Review {duplicates.length === 1 ? 'the existing matching item' : `all ${duplicates.length} matching existing items`} below before confirming duplicate creation.
            </p>
            {isFilterDuplicate && (
              <p className="text-[11px] font-medium text-amber-900">
                Confirming &quot;Yes, Create New&quot; will assign the next version suffix under the original Filter Item Code (e.g. -v1, -v2) without modifying existing records.
              </p>
            )}
          </div>
        </div>

        {/* New Item Comparison Summary */}
        {incomingSummary && (
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
              <span className="font-bold text-slate-700 uppercase tracking-wider text-[10.5px] flex items-center gap-1.5">
                <Package size={13} className="text-blue-600" />
                New Item Configuration
              </span>
              {incomingSummary.productType && (
                <span className="text-[10px] font-semibold bg-blue-100 text-blue-800 px-2 py-0.5 rounded border border-blue-200">
                  {incomingSummary.productType}
                </span>
              )}
            </div>
            {incomingSummary.itemName && (
              <div className="text-xs font-semibold text-slate-900">
                {incomingSummary.itemName}
              </div>
            )}
            {incomingDimensionBadges.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10.5px] font-semibold text-indigo-700 inline-flex items-center gap-1">
                  <Maximize2 size={11} /> Dimensions:
                </span>
                {incomingDimensionBadges.map((dimText, idx) => (
                  <span
                    key={idx}
                    className="text-[10.5px] font-mono font-semibold bg-indigo-50 text-indigo-800 px-2 py-0.5 rounded border border-indigo-200"
                  >
                    {dimText}
                  </span>
                ))}
              </div>
            )}
            {Array.isArray(incomingSummary.configSummary) && incomingSummary.configSummary.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {incomingSummary.configSummary.map((entry, idx) => (
                  <span
                    key={idx}
                    className="text-[10.5px] bg-white text-slate-700 px-2 py-0.5 rounded border border-slate-200"
                  >
                    <strong className="text-slate-500 font-medium">{entry.label}:</strong> {entry.value}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Matching Existing Items */}
        <div className="space-y-2 max-h-72 overflow-y-auto pr-0.5">
          <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5 px-0.5">
            <Layers size={12} />
            Matching Existing Catalog {duplicates.length === 1 ? 'Item' : `Items (${duplicates.length})`}
          </div>

          {duplicates.map((match, idx) => {
            const matchDimBadges = formatDimensionsBadge(match);
            return (
              <div
                key={match._id || match.itemCode || idx}
                className="bg-white border border-slate-200 rounded-xl p-3 shadow-2xs space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded text-[11px]">
                        {formatItemCodeWithCategory(match.itemCode, match.itemCategory?.categoryCode) || '—'}
                      </span>
                      <span className="font-bold text-slate-900 text-xs">
                        {match.itemName || 'Unnamed Item'}
                      </span>
                    </div>
                  </div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider bg-slate-100 text-slate-700 px-2 py-0.5 rounded border border-slate-200">
                    {match.productType}
                  </span>
                </div>

                {matchDimBadges.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10.5px] font-semibold text-indigo-700 inline-flex items-center gap-1">
                      <Maximize2 size={11} /> Dimensions:
                    </span>
                    {matchDimBadges.map((dimText, dIdx) => (
                      <span
                        key={dIdx}
                        className="text-[10.5px] font-mono font-semibold bg-indigo-50 text-indigo-800 px-2 py-0.5 rounded border border-indigo-200"
                      >
                        {dimText}
                      </span>
                    ))}
                  </div>
                )}

                {Array.isArray(match.configSummary) && match.configSummary.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {match.configSummary.map((entry, cIdx) => (
                      <span
                        key={cIdx}
                        className="text-[10.5px] bg-slate-50 text-slate-700 px-2 py-0.5 rounded border border-slate-200"
                      >
                        <strong className="text-slate-500 font-medium">{entry.label}:</strong> {entry.value}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </Modal>
  );
};

export default DuplicateItemConfirmModal;
