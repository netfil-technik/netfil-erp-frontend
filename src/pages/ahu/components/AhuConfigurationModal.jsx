import React from 'react';
import Modal from '../../../components/ui/Modal';
import Button from '../../../components/ui/Button';
import Alert from '../../../components/ui/Alert';
import AhuComponentSection from './AhuComponentSection';
import AhuCoilSection from './AhuCoilSection';
import { ArrowLeft } from 'lucide-react';

/**
 * Step 2 modal for AHU creation: Component Configuration & Coil Configuration.
 * Uses symmetric configuration-driven UIs for both Components and Coils while keeping data independent.
 */
const AhuConfigurationModal = ({
  isOpen,
  ahuName = '',
  activeComponents = [],
  componentsLoading = false,
  draftComponents = [],
  onDraftComponentsChange,
  draftCoils = [],
  onDraftCoilsChange,
  submitting = false,
  errorMessage = '',
  onClearError,
  onBack,
  onClose,
  onSubmit,
}) => {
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
        <div data-testid="ahu-step2-components-section">
          <AhuComponentSection
            mode="draft"
            draftComponents={draftComponents}
            onDraftComponentsChange={onDraftComponentsChange}
            activeComponentsOverride={activeComponents}
            componentsLoadingOverride={componentsLoading}
            isActive={isOpen}
            disabled={submitting}
            compact
          />
        </div>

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
