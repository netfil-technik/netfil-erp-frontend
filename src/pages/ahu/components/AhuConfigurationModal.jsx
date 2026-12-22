import React, { useMemo } from 'react';
import Modal from '../../../components/ui/Modal';
import Button from '../../../components/ui/Button';
import Alert from '../../../components/ui/Alert';
import AhuCoilSection from './AhuCoilSection';
import { ArrowLeft, CheckSquare, Square } from 'lucide-react';

/**
 * Step 2 modal for AHU creation: Component Selection & Coil Configuration.
 * Reuses existing AHU component master list and AhuCoilSection (draft mode).
 */
const AhuConfigurationModal = ({
  isOpen,
  ahuName = '',
  activeComponents = [],
  componentsLoading = false,
  selectedComponentIds = [],
  onToggleComponent,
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
