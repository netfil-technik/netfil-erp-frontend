import React, { useMemo } from 'react';
import Modal from '../../../components/ui/Modal';
import Button from '../../../components/ui/Button';
import Alert from '../../../components/ui/Alert';
import AhuCoilSection from './AhuCoilSection';
import AhuTechnicalDetailForm from './AhuTechnicalDetailForm';
import {
  getDetailKindForComponentCode,
  hasDraftComponentDetailInput,
  validateAndBuildComponentDetailPayload,
} from '../ahuConstants';
import { ArrowLeft, CheckSquare, Square, CheckCircle2, Clock, Ban } from 'lucide-react';

/**
 * Step 2 modal for AHU creation: Component Selection, Component Technical Details, & Coil Configuration.
 * Reuses existing AHU component master list, AhuTechnicalDetailForm (draft mode), and AhuCoilSection (draft mode).
 */
const AhuConfigurationModal = ({
  isOpen,
  ahuName = '',
  activeComponents = [],
  componentsLoading = false,
  selectedComponentIds = [],
  onToggleComponent,
  draftComponentDetails = {},
  activeDetailComponentId = '',
  onSelectDetailComponent,
  onDraftComponentDetailChange,
  onClearDraftComponentDetail,
  draftCoils = [],
  onDraftCoilsChange,
  submitting = false,
  errorMessage = '',
  onClearError,
  onBack,
  onClose,
  onSubmit,
}) => {
  const sortedComponents = useMemo(() => {
    return [...(activeComponents || [])].sort((a, b) =>
      String(a?.componentName || '').localeCompare(String(b?.componentName || ''))
    );
  }, [activeComponents]);

  const selectedComponents = useMemo(
    () => sortedComponents.filter((comp) => selectedComponentIds.includes(String(comp._id))),
    [sortedComponents, selectedComponentIds]
  );

  const effectiveActiveDetailId = useMemo(() => {
    if (selectedComponents.length === 0) return '';
    if (
      activeDetailComponentId &&
      selectedComponents.some((c) => String(c._id) === String(activeDetailComponentId))
    ) {
      return String(activeDetailComponentId);
    }
    return String(selectedComponents[0]._id);
  }, [selectedComponents, activeDetailComponentId]);

  const activeComponentDoc = useMemo(
    () => selectedComponents.find((c) => String(c._id) === effectiveActiveDetailId) || null,
    [selectedComponents, effectiveActiveDetailId]
  );

  const activeDraftAssignment = useMemo(() => {
    if (!activeComponentDoc) return null;
    return {
      _id: `draft-${activeComponentDoc._id}`,
      component: activeComponentDoc,
      status: 'active',
      technicalDetail: null,
    };
  }, [activeComponentDoc]);

  if (!isOpen) return null;

  const modalTitle = ahuName
    ? `Components & Coil Configuration — ${ahuName}`
    : 'Components & Coil Configuration';

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        if (!submitting && onClose) onClose();
      }}
      title={modalTitle}
      size="xl"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
          <Button
            type="button"
            variant="secondary"
            icon={ArrowLeft}
            onClick={onBack}
            disabled={submitting}
          >
            Back
          </Button>
          <div className="flex items-center gap-2 ml-auto">
            <Button
              type="button"
              variant="secondary"
              onClick={onClose}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={onSubmit}
              loading={submitting}
            >
              Create AHU
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {errorMessage && (
          <Alert type="danger" message={errorMessage} onClose={onClearError} />
        )}

        {/* Section 1: Components */}
        <section
          data-testid="ahu-step2-components-section"
          className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 pb-2">
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              Components
            </h4>
            {selectedComponentIds.length > 0 && (
              <span className="text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                {selectedComponentIds.length} selected
              </span>
            )}
          </div>

          {componentsLoading ? (
            <div className="text-xs text-slate-500 py-2">Loading components...</div>
          ) : sortedComponents.length === 0 ? (
            <div className="text-xs text-slate-500 py-2">No active components available.</div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {sortedComponents.map((comp) => {
                const cid = String(comp._id);
                const checked = selectedComponentIds.includes(cid);
                return (
                  <button
                    key={cid}
                    type="button"
                    disabled={submitting}
                    aria-pressed={checked}
                    onClick={() => onToggleComponent && onToggleComponent(cid)}
                    className={`flex items-center gap-2 px-3 py-2 rounded-md border text-left text-xs transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                      checked
                        ? 'bg-blue-50 border-blue-300 text-blue-900 font-semibold'
                        : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    {checked ? (
                      <CheckSquare size={14} className="text-blue-600 shrink-0" />
                    ) : (
                      <Square size={14} className="text-slate-400 shrink-0" />
                    )}
                    <span className="truncate">{comp.componentName}</span>
                  </button>
                );
              })}
            </div>
          )}

          {selectedComponents.length > 0 && (
            <div
              data-testid="ahu-step2-component-details"
              className="pt-3 mt-1 border-t border-slate-200/80 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h5 className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                    Component Technical Details
                  </h5>
                  <p className="text-[11px] text-slate-500">
                    Enter technical details for selected components now (optional — can also be updated later).
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {selectedComponents.map((comp) => {
                  const cid = String(comp._id);
                  const isActiveTab = cid === effectiveActiveDetailId;
                  const detailKind = getDetailKindForComponentCode(comp.componentCode);
                  const draftState = draftComponentDetails[cid] || null;
                  const hasInput = hasDraftComponentDetailInput(comp.componentCode, draftState);
                  const isConfigured =
                    hasInput &&
                    !validateAndBuildComponentDetailPayload({
                      componentCode: comp.componentCode,
                      componentName: comp.componentName,
                      draftState: draftState || {},
                    }).error;

                  return (
                    <button
                      key={cid}
                      type="button"
                      data-detail-tab={cid}
                      disabled={submitting}
                      onClick={() => onSelectDetailComponent && onSelectDetailComponent(cid)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs transition-colors cursor-pointer disabled:opacity-60 ${
                        isActiveTab
                          ? 'bg-blue-600 border-blue-600 text-white font-semibold'
                          : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                      }`}
                    >
                      {!detailKind ? (
                        <Ban size={12} className={isActiveTab ? 'text-blue-100' : 'text-slate-400'} />
                      ) : isConfigured ? (
                        <CheckCircle2 size={12} className={isActiveTab ? 'text-emerald-200' : 'text-emerald-600'} />
                      ) : (
                        <Clock size={12} className={isActiveTab ? 'text-amber-200' : 'text-amber-500'} />
                      )}
                      <span>{comp.componentName}</span>
                    </button>
                  );
                })}
              </div>

              {activeDraftAssignment && (
                <AhuTechnicalDetailForm
                  mode="draft"
                  ahuId={null}
                  assignment={activeDraftAssignment}
                  draftValue={draftComponentDetails[effectiveActiveDetailId] || null}
                  onDraftChange={onDraftComponentDetailChange}
                  onDraftClear={onClearDraftComponentDetail}
                  disabled={submitting}
                  compact
                />
              )}
            </div>
          )}
        </section>

        {/* Section 2: Coils */}
        <div data-testid="ahu-step2-coils-section">
          <AhuCoilSection
            mode="draft"
            draftCoils={draftCoils}
            onDraftCoilsChange={onDraftCoilsChange}
            canEditCoils={true}
            isActive={isOpen}
            disabled={submitting}
            compact
          />
        </div>
      </div>
    </Modal>
  );
};

export default AhuConfigurationModal;
