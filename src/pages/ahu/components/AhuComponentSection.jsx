import React, { useState, useEffect, useMemo } from 'react';
import {
  useGetAhuComponentsQuery,
  useGetAhuAssignmentsQuery,
  useAssignAhuComponentsMutation,
  useUpdateAhuAssignmentsMutation,
  useRemoveAhuAssignmentMutation,
} from '../../../features/ahu/ahuApi';
import Button from '../../../components/ui/Button';
import Alert from '../../../components/ui/Alert';
import StatusBadge from '../../../components/ui/StatusBadge';
import { FormField, Select } from '../../../components/ui/FormField';
import AhuTechnicalDetailForm from './AhuTechnicalDetailForm';
import {
  getDetailKindForComponentCode,
  getComponentTechnicalSummary,
  buildInitialComponentTechnicalState,
  hasComponentTechnicalInput,
  extractApiErrorMessage,
} from '../ahuConstants';
import { Plus, Trash2, CheckCircle2, Clock, Ban, Power } from 'lucide-react';

/**
 * Configuration-driven Component Selection & Technical Details section inside AHU.
 * Mirrors AhuCoilSection UI/UX while keeping component assignments & technical data independent.
 * - mode="draft": Used inside Create AHU Step 2 modal (stores added components + draft technical specs in state until Save AHU).
 * - mode="persisted": Used inside Edit AHU modal & AhuDetail (reads/persists directly to /api/ahus/:ahuId/components).
 */
const AhuComponentSection = ({
  mode = 'persisted',
  ahuId = null,
  isAhuActive = true,
  initialAssignments = [],
  draftComponents = [],
  onDraftComponentsChange = null,
  activeComponentsOverride = null,
  componentsLoadingOverride = false,
  canCreateAssignments = false,
  canEditAssignments = false,
  canCreateDetails = false,
  canEditDetails = false,
  isActive = true,
  disabled = false,
  compact = false,
  onSuccess = null,
}) => {
  const isDraftMode = mode === 'draft';
  const effectiveCanAdd = isDraftMode ? true : Boolean(canCreateAssignments || canEditAssignments);
  const effectiveCanEditAssign = isDraftMode ? true : Boolean(canEditAssignments);

  const useComponentsMasterHook =
    useGetAhuComponentsQuery || (() => ({ data: { components: [] }, isLoading: false, error: null }));
  const useGetAssignmentsHook =
    useGetAhuAssignmentsQuery || (() => ({ data: { assignments: initialAssignments }, isLoading: false, error: null }));
  const useAssignComponentsHook = useAssignAhuComponentsMutation || (() => [() => ({ unwrap: async () => ({}) })]);
  const useUpdateAssignmentsHook = useUpdateAhuAssignmentsMutation || (() => [() => ({ unwrap: async () => ({}) })]);
  const useRemoveAssignmentHook = useRemoveAhuAssignmentMutation || (() => [() => ({ unwrap: async () => ({}) })]);

  const shouldFetchMaster = isActive && effectiveCanAdd && !Array.isArray(activeComponentsOverride);
  const {
    data: masterData,
    isLoading: loadingMasterQuery,
    error: masterError,
  } = useComponentsMasterHook(
    { isActive: 'true', limit: 100, sortBy: 'code_asc' },
    { skip: !shouldFetchMaster }
  );

  const {
    data: assignmentsData,
    isLoading: loadingAssignments,
    isFetching: fetchingAssignments,
    error: assignmentsError,
  } = useGetAssignmentsHook(
    { ahuId },
    { skip: isDraftMode || !ahuId || !isActive }
  );

  const [assignComponents] = useAssignComponentsHook();
  const [updateAssignments] = useUpdateAssignmentsHook();
  const [removeAssignment] = useRemoveAssignmentHook();

  const masterComponents = useMemo(() => {
    const raw = Array.isArray(activeComponentsOverride)
      ? activeComponentsOverride
      : masterData?.components || [];
    return [...raw]
      .filter((c) => c && c.isActive !== false)
      .sort((a, b) =>
        String(a?.componentName || '').localeCompare(String(b?.componentName || ''))
      );
  }, [activeComponentsOverride, masterData]);

  const loadingMaster = Array.isArray(activeComponentsOverride)
    ? Boolean(componentsLoadingOverride)
    : loadingMasterQuery;

  const persistedAssignments = useMemo(() => {
    if (assignmentsData?.assignments) return assignmentsData.assignments;
    return Array.isArray(initialAssignments) ? initialAssignments : [];
  }, [assignmentsData, initialAssignments]);

  const componentItems = useMemo(
    () => (isDraftMode ? draftComponents : persistedAssignments),
    [isDraftMode, draftComponents, persistedAssignments]
  );

  const [selectedCandidateId, setSelectedCandidateId] = useState('');
  const [selectedKey, setSelectedKey] = useState('');
  const [pendingDeleteKey, setPendingDeleteKey] = useState('');
  const [busyAction, setBusyAction] = useState(false);
  const [sectionError, setSectionError] = useState('');
  const [sectionSuccess, setSectionSuccess] = useState('');

  const componentById = useMemo(() => {
    const map = {};
    for (const c of masterComponents) {
      if (c?._id) map[String(c._id)] = c;
    }
    return map;
  }, [masterComponents]);

  const assignedComponentIdSet = useMemo(() => {
    const ids = new Set();
    for (const item of componentItems) {
      const cid = String(item?.component?._id || item?.component || item?.componentId || '').trim();
      if (cid) ids.add(cid);
    }
    return ids;
  }, [componentItems]);

  const getItemKey = (item) => {
    if (!item) return '';
    if (isDraftMode) {
      return String(item.componentId || item.component?._id || '');
    }
    return String(item._id || item.component?._id || '');
  };

  // Auto-keep selected candidate unset or valid if master loads and user hasn't picked;
  // notice we NEVER auto-add on dropdown change — user explicitly clicks Add Component.
  useEffect(() => {
    if (componentItems.length === 0) {
      setSelectedKey('');
      return;
    }
    const stillPresent = componentItems.some((item) => getItemKey(item) === selectedKey);
    if (!stillPresent) {
      setSelectedKey(getItemKey(componentItems[0]));
    }
  }, [componentItems, selectedKey, isDraftMode]);

  const selectedItem = useMemo(
    () =>
      componentItems.find((item) => getItemKey(item) === selectedKey) ||
      (componentItems.length > 0 ? componentItems[0] : null),
    [componentItems, selectedKey, isDraftMode]
  );

  const effectiveSelectedKey = selectedItem ? getItemKey(selectedItem) : '';

  const isCandidateAlreadyAdded = Boolean(
    selectedCandidateId && assignedComponentIdSet.has(String(selectedCandidateId))
  );

  const pickNextAvailableCandidate = (nextAssignedSet) => {
    const nextComp = masterComponents.find((c) => !nextAssignedSet.has(String(c._id)));
    setSelectedCandidateId(nextComp ? String(nextComp._id) : '');
  };

  const handleAddComponent = async () => {
    if (!effectiveCanAdd || disabled || (!isDraftMode && !isAhuActive)) return;
    setSectionError('');
    setSectionSuccess('');

    if (!selectedCandidateId) {
      setSectionError('Please select a component from the dropdown.');
      return;
    }

    if (isCandidateAlreadyAdded) {
      const matched = componentById[String(selectedCandidateId)];
      setSectionError(
        `${matched?.componentName || 'Component'} is already added to this AHU. Duplicate component types are not allowed.`
      );
      return;
    }

    const matchedComp = componentById[String(selectedCandidateId)];
    if (!matchedComp?._id) {
      setSectionError('Component master data is not available yet. Please try refreshing.');
      return;
    }

    if (isDraftMode) {
      const initialFields = buildInitialComponentTechnicalState(matchedComp.componentCode, null);
      const newEntry = {
        componentId: String(matchedComp._id),
        component: matchedComp,
        technicalValues: initialFields,
      };
      const nextDrafts = [...draftComponents, newEntry];
      if (onDraftComponentsChange) onDraftComponentsChange(nextDrafts);
      setSelectedKey(String(matchedComp._id));
      const nextSet = new Set(assignedComponentIdSet);
      nextSet.add(String(matchedComp._id));
      pickNextAvailableCandidate(nextSet);
      return;
    }

    if (!ahuId) return;
    setBusyAction(true);
    try {
      const res = await assignComponents({
        ahuId,
        componentIds: [String(matchedComp._id)],
      }).unwrap();
      const updatedList = res?.assignments || [];
      const created = updatedList.find(
        (a) => String(a.component?._id || a.component) === String(matchedComp._id)
      );
      if (created?._id) {
        setSelectedKey(String(created._id));
      }
      const nextSet = new Set(assignedComponentIdSet);
      nextSet.add(String(matchedComp._id));
      pickNextAvailableCandidate(nextSet);
      const msg = `${matchedComp.componentName} added to AHU.`;
      setSectionSuccess(msg);
      if (onSuccess) onSuccess(msg);
    } catch (err) {
      setSectionError(extractApiErrorMessage(err, 'Failed to add component to AHU.'));
    } finally {
      setBusyAction(false);
    }
  };

  const handleDraftValuesChange = (componentId, nextValues) => {
    setSectionError('');
    setSectionSuccess('');
    if (!isDraftMode || !onDraftComponentsChange) return;

    const nextDrafts = draftComponents.map((item) => {
      if (String(item.componentId || item.component?._id) !== String(componentId)) return item;
      return {
        ...item,
        technicalValues: nextValues,
      };
    });
    onDraftComponentsChange(nextDrafts);
  };

  const handleToggleAssignmentStatus = async (item) => {
    if (isDraftMode || !ahuId || !effectiveCanEditAssign || disabled) return;
    setSectionError('');
    setSectionSuccess('');
    const compId = String(item.component?._id || item.component);
    const nextStatus = item.status === 'active' ? 'inactive' : 'active';
    setBusyAction(true);
    try {
      await updateAssignments({
        ahuId,
        updates: [{ componentId: compId, status: nextStatus }],
      }).unwrap();
      const msg = `${item.component?.componentName || 'Component'} marked ${nextStatus}.`;
      setSectionSuccess(msg);
      if (onSuccess) onSuccess(msg);
    } catch (err) {
      setSectionError(extractApiErrorMessage(err, 'Failed to update component status.'));
    } finally {
      setBusyAction(false);
    }
  };

  const handleRemoveComponent = async (item) => {
    if (!item || (!isDraftMode && !effectiveCanEditAssign) || disabled) return;
    const itemKey = getItemKey(item);
    setSectionError('');
    setSectionSuccess('');

    if (isDraftMode) {
      const nextDrafts = draftComponents.filter((entry) => getItemKey(entry) !== itemKey);
      if (onDraftComponentsChange) onDraftComponentsChange(nextDrafts);
      setPendingDeleteKey('');
      return;
    }

    if (!ahuId) return;
    const compId = String(item.component?._id || item.component);
    setBusyAction(true);
    try {
      await removeAssignment({ ahuId, componentId: compId }).unwrap();
      setPendingDeleteKey('');
      const msg = `${item.component?.componentName || 'Component'} removed from AHU.`;
      setSectionSuccess(msg);
      if (onSuccess) onSuccess(msg);
    } catch (err) {
      setSectionError(extractApiErrorMessage(err, 'Failed to remove component assignment.'));
      setPendingDeleteKey('');
    } finally {
      setBusyAction(false);
    }
  };

  const activeError =
    sectionError ||
    (masterError ? extractApiErrorMessage(masterError, 'Failed to load AHU component master.') : '') ||
    (!isDraftMode && assignmentsError
      ? extractApiErrorMessage(assignmentsError, 'Failed to load AHU components.')
      : '');

  return (
    <div
      className={
        compact
          ? 'bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-3'
          : 'bg-white border border-slate-200 rounded-lg p-4 shadow-sm space-y-4'
      }
      data-testid="ahu-component-section"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Components & Technical Details ({componentItems.length})
          </h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Select a component, add it to the AHU, and configure its technical specifications individually.
          </p>
        </div>
        {componentItems.length > 0 && (
          <span className="text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
            {componentItems.length} {componentItems.length === 1 ? 'component' : 'components'}{' '}
            {isDraftMode ? 'selected' : 'assigned'}
          </span>
        )}
      </div>

      {activeError && (
        <Alert type="danger" message={activeError} onClose={() => setSectionError('')} />
      )}
      {sectionSuccess && (
        <Alert type="success" message={sectionSuccess} onClose={() => setSectionSuccess('')} />
      )}

      {!isDraftMode && !isAhuActive && (
        <Alert
          type="warning"
          message="This AHU is currently inactive. New component assignments cannot be added until it is activated."
        />
      )}

      {/* Component Selector Bar */}
      {effectiveCanAdd && (isDraftMode || isAhuActive) && (
        <div className="bg-slate-50 border border-slate-200 rounded-md p-3 space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
            <FormField label="Select Component" className="sm:col-span-9">
              <Select
                id="ahu-component-select"
                name="ahuComponentId"
                value={selectedCandidateId}
                onChange={(e) => {
                  setSelectedCandidateId(e.target.value);
                  setSectionError('');
                }}
                disabled={disabled || busyAction || loadingMaster}
              >
                <option value="">-- Select Component --</option>
                {masterComponents.map((comp) => {
                  const cid = String(comp._id);
                  const alreadyAdded = assignedComponentIdSet.has(cid);
                  return (
                    <option key={cid} value={cid}>
                      {comp.componentName}
                      {alreadyAdded ? ' (Added)' : ''}
                    </option>
                  );
                })}
              </Select>
            </FormField>

            <div className="sm:col-span-3 flex items-center">
              <Button
                type="button"
                variant="primary"
                size="sm"
                icon={Plus}
                onClick={handleAddComponent}
                disabled={
                  disabled ||
                  loadingMaster ||
                  !selectedCandidateId ||
                  isCandidateAlreadyAdded ||
                  masterComponents.length === 0
                }
                loading={busyAction && !isDraftMode}
                className="w-full"
              >
                Add Component
              </Button>
            </div>
          </div>

          {isCandidateAlreadyAdded && (
            <p className="text-[11px] text-amber-700 font-medium">
              {componentById[String(selectedCandidateId)]?.componentName || 'Selected component'} is already added to this AHU.
            </p>
          )}
        </div>
      )}

      {/* Assigned / Draft Components & Selected Component Technical Details */}
      {!isDraftMode && (loadingAssignments || fetchingAssignments) && componentItems.length === 0 ? (
        <div className="py-6 text-center text-xs text-slate-500">
          Loading component assignments...
        </div>
      ) : componentItems.length === 0 ? (
        <div className="py-6 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-md bg-white">
          No components added to this AHU yet. Select a component above and click &quot;Add Component&quot; to configure technical details.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left Component Selector Cards */}
          <div className="lg:col-span-4 space-y-2">
            {componentItems.map((item) => {
              const key = getItemKey(item);
              const isSelected = key === effectiveSelectedKey;
              const comp = item.component || {};
              const code = String(comp.componentCode || '').trim().toUpperCase();
              const label = comp.componentName || 'Component';
              const detailKind = getDetailKindForComponentCode(code);
              const detailObj = isDraftMode ? item.technicalValues : item.technicalDetail;
              const hasDetail = isDraftMode
                ? hasComponentTechnicalInput(code, detailObj)
                : Boolean(item.technicalDetail?._id);
              const summaryText = getComponentTechnicalSummary(code, detailObj);
              const isPendingDelete = pendingDeleteKey === key;

              return (
                <div
                  key={key}
                  onClick={() => setSelectedKey(key)}
                  className={`p-3 rounded-md border transition-colors cursor-pointer space-y-2 ${
                    isSelected
                      ? 'bg-blue-50/70 border-blue-400 shadow-2xs'
                      : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">{label}</div>
                      <div className="text-[11px] font-mono text-slate-500 mt-0.5">{code}</div>
                    </div>
                    {!isDraftMode && <StatusBadge status={item.status || 'active'} />}
                  </div>

                  {summaryText && (
                    <div className="text-[11px] text-slate-600 truncate" title={summaryText}>
                      {summaryText}
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
                    <div className="flex items-center gap-1 text-[11px]">
                      {!detailKind ? (
                        <span className="inline-flex items-center gap-1 text-amber-700">
                          <Ban size={12} />
                          <span>Details unavailable</span>
                        </span>
                      ) : hasDetail ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                          <CheckCircle2 size={12} />
                          <span>{isDraftMode ? 'Ready to save' : 'Details configured'}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-slate-500">
                          <Clock size={12} />
                          <span>Details pending</span>
                        </span>
                      )}
                    </div>

                    {(isDraftMode ? effectiveCanAdd : effectiveCanEditAssign) && !disabled && (
                      <div
                        className="flex items-center gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {!isDraftMode && (
                          <button
                            type="button"
                            onClick={() => handleToggleAssignmentStatus(item)}
                            disabled={busyAction}
                            className="p-1 rounded hover:bg-slate-200/70 text-slate-500 hover:text-slate-800 cursor-pointer"
                            title={
                              item.status === 'active'
                                ? 'Mark assignment inactive'
                                : 'Mark assignment active'
                            }
                            aria-label={`Toggle status for ${label}`}
                          >
                            <Power size={13} />
                          </button>
                        )}
                        {isPendingDelete ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleRemoveComponent(item)}
                              disabled={busyAction}
                              className="px-2 py-0.5 rounded bg-red-600 text-white text-[11px] font-semibold hover:bg-red-700 cursor-pointer"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingDeleteKey('')}
                              disabled={busyAction}
                              className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px] hover:bg-slate-200 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              if (isDraftMode) {
                                handleRemoveComponent(item);
                              } else {
                                setPendingDeleteKey(key);
                              }
                            }}
                            disabled={busyAction}
                            className="p-1 rounded hover:bg-red-50 text-slate-400 hover:text-red-600 cursor-pointer"
                            title="Remove component"
                            aria-label={`Remove ${label}`}
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right Individual Component Technical Details Form */}
          <div className={isDraftMode ? 'lg:col-span-8 bg-white border border-slate-200 rounded-md p-3.5' : 'lg:col-span-8'}>
            {selectedItem ? (
              <AhuTechnicalDetailForm
                mode={mode}
                ahuId={ahuId}
                assignment={selectedItem}
                canCreateDetail={canCreateDetails || canCreateAssignments || canEditAssignments}
                canEditDetail={canEditDetails || canEditAssignments}
                disabled={disabled || busyAction}
                compact={compact}
                onDraftChange={handleDraftValuesChange}
                onSuccess={(msg) => {
                  setSectionSuccess(msg);
                  if (onSuccess) onSuccess(msg);
                }}
              />
            ) : (
              <div className="py-8 text-center text-xs text-slate-500">
                Select a component from the left panel to view or edit its technical specifications.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default AhuComponentSection;
