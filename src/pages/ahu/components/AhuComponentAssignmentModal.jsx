import React, { useState, useEffect, useMemo } from 'react';
import {
  useGetAhuComponentsQuery,
  useAssignAhuComponentsMutation,
  useUpdateAhuAssignmentsMutation,
} from '../../../features/ahu/ahuApi';
import Modal from '../../../components/ui/Modal';
import Button from '../../../components/ui/Button';
import Alert from '../../../components/ui/Alert';
import StatusBadge from '../../../components/ui/StatusBadge';
import { extractApiErrorMessage } from '../ahuConstants';
import { CheckSquare, Square, Lock, AlertTriangle } from 'lucide-react';

const AhuComponentAssignmentModal = ({
  isOpen,
  onClose,
  ahu,
  existingAssignments = [],
  canEditAssignments = false,
  canCreateAssignments = false,
  onSuccess,
}) => {
  const [selectedIds, setSelectedIds] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const { data: componentsData, isLoading: loadingComponents, error: compError } =
    useGetAhuComponentsQuery(
      { limit: 100, sortBy: 'code_asc' },
      { skip: !isOpen }
    );

  const [assignComponents] = useAssignAhuComponentsMutation();
  const [updateAssignments] = useUpdateAhuAssignmentsMutation();

  const existingComponentIdSet = useMemo(() => {
    return new Set(
      (existingAssignments || [])
        .map((a) => String(a.component?._id || a.component || ''))
        .filter(Boolean)
    );
  }, [existingAssignments]);

  // Display all active components + any already-assigned inactive components
  const availableComponents = useMemo(() => {
    const list = componentsData?.components || [];
    return list.filter(
      (c) => c.isActive === true || existingComponentIdSet.has(String(c._id))
    );
  }, [componentsData, existingComponentIdSet]);

  useEffect(() => {
    if (!isOpen) return;
    setSelectedIds(Array.from(existingComponentIdSet));
    setErrorMessage('');
  }, [isOpen, existingComponentIdSet]);

  if (!isOpen || !ahu) return null;

  const isAhuInactive = ahu.isActive !== true;
  const canModifyExisting = canEditAssignments;
  const newlyAddedIds = selectedIds.filter((id) => !existingComponentIdSet.has(id));
  const removedExistingCount = Array.from(existingComponentIdSet).filter(
    (id) => !selectedIds.includes(id)
  ).length;

  const toggleComponent = (component) => {
    const cid = String(component._id);
    const isAlreadyAssigned = existingComponentIdSet.has(cid);

    if (isAlreadyAssigned && !canModifyExisting) {
      return;
    }
    if (!isAlreadyAssigned && (isAhuInactive || component.isActive !== true)) {
      return;
    }

    setSelectedIds((prev) =>
      prev.includes(cid) ? prev.filter((id) => id !== cid) : [...prev, cid]
    );
    if (errorMessage) setErrorMessage('');
  };

  const handleSave = async () => {
    setErrorMessage('');
    setSubmitting(true);
    try {
      if (canModifyExisting) {
        await updateAssignments({
          ahuId: ahu._id,
          componentIds: selectedIds,
        }).unwrap();
        if (onSuccess) onSuccess('AHU component assignments synchronized successfully.');
      } else if (canCreateAssignments) {
        if (newlyAddedIds.length === 0) {
          setErrorMessage('Select at least one unassigned active component to add.');
          setSubmitting(false);
          return;
        }
        await assignComponents({
          ahuId: ahu._id,
          componentIds: newlyAddedIds,
        }).unwrap();
        if (onSuccess) onSuccess('AHU component(s) assigned successfully.');
      }
      onClose();
    } catch (err) {
      setErrorMessage(extractApiErrorMessage(err, 'Failed to update AHU component assignments.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Manage Components — ${ahu.name}`}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={handleSave}
            loading={submitting}
            disabled={loadingComponents || (!canModifyExisting && newlyAddedIds.length === 0)}
          >
            {canModifyExisting ? 'Save Assignments' : 'Assign Selected Components'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {errorMessage && (
          <Alert type="danger" message={errorMessage} onClose={() => setErrorMessage('')} />
        )}
        {compError && (
          <Alert
            type="danger"
            message={extractApiErrorMessage(compError, 'Failed to load AHU component master.')}
          />
        )}

        {isAhuInactive && (
          <Alert
            type="warning"
            message="This AHU is currently inactive. New component assignments cannot be added until it is activated."
          />
        )}

        {removedExistingCount > 0 && canModifyExisting && (
          <div className="flex items-start gap-2 p-2.5 rounded-md bg-amber-50 border border-amber-200 text-xs text-amber-800">
            <AlertTriangle size={15} className="shrink-0 mt-0.5" />
            <span>
              Unchecking {removedExistingCount} assigned component(s) will remove their assignment and
              permanently delete any saved technical details for those component(s).
            </span>
          </div>
        )}

        <div className="flex items-center justify-between text-xs text-slate-600">
          <span>
            Each component type can be assigned once per AHU.
            {!canModifyExisting && ' (Only adding new unassigned components is permitted for your role.)'}
          </span>
          <span className="font-semibold text-blue-700">{selectedIds.length} selected</span>
        </div>

        {loadingComponents ? (
          <div className="py-8 text-center text-xs text-slate-500">Loading AHU components...</div>
        ) : availableComponents.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">
            No active AHU component parents available.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[380px] overflow-y-auto pr-1">
            {availableComponents.map((comp) => {
              const cid = String(comp._id);
              const isAssigned = existingComponentIdSet.has(cid);
              const isChecked = selectedIds.includes(cid);
              const isLockedByPermission = isAssigned && !canModifyExisting;
              const isBlockedNew = !isAssigned && (isAhuInactive || comp.isActive !== true);
              const disabled = isLockedByPermission || isBlockedNew || submitting;

              return (
                <button
                  key={cid}
                  type="button"
                  disabled={disabled}
                  onClick={() => toggleComponent(comp)}
                  className={`flex items-start justify-between gap-2.5 p-3 rounded-md border text-left transition-colors ${
                    isChecked
                      ? 'bg-blue-50/70 border-blue-300 text-slate-900'
                      : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                  } ${disabled ? 'opacity-65 cursor-not-allowed' : 'cursor-pointer'}`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="mt-0.5 shrink-0">
                      {isLockedByPermission ? (
                        <Lock size={15} className="text-slate-400" />
                      ) : isChecked ? (
                        <CheckSquare size={16} className="text-blue-600" />
                      ) : (
                        <Square size={16} className="text-slate-400" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{comp.componentName}</div>
                      <div className="text-[11px] font-mono text-slate-500">{comp.componentCode}</div>
                      {comp.description && (
                        <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">
                          {comp.description}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="shrink-0">
                    <StatusBadge status={comp.isActive ? 'active' : 'inactive'} />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
};

export default AhuComponentAssignmentModal;
