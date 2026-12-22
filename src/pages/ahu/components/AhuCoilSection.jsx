import React, { useState, useEffect, useMemo } from 'react';
import {
  useGetAhuCoilTypesQuery,
  useGetAhuCoilsQuery,
  useAssignAhuCoilMutation,
  useCreateAhuCoilDetailMutation,
  useUpdateAhuCoilDetailMutation,
  useRemoveAhuCoilMutation,
} from '../../../features/ahu/ahuApi';
import Button from '../../../components/ui/Button';
import Alert from '../../../components/ui/Alert';
import StatusBadge from '../../../components/ui/StatusBadge';
import { FormField, Select } from '../../../components/ui/FormField';
import AhuCoilFormFields from './AhuCoilFormFields';
import {
  AHU_COIL_CATEGORY_OPTIONS,
  AHU_STEAM_COIL_SUBTYPES,
  AHU_COIL_DEFAULT_VALUES,
  resolveSelectedCoilCode,
  getCoilDisplayLabel,
  buildInitialCoilTechnicalState,
  validateCoilTechnicalForm,
  buildCoilTechnicalPayload,
  extractApiErrorMessage,
} from '../ahuConstants';
import { Plus, Save, Trash2, CheckCircle2, Clock, RotateCcw } from 'lucide-react';

/**
 * Independent Coil configuration & technical details section inside AHU.
 * - mode="draft": Used inside Create AHU modal (stores added coils in draft state until AHU creation).
 * - mode="persisted": Used inside AhuDetail & Edit AHU modal (reads/persists directly to /api/ahus/:ahuId/coils).
 */
const AhuCoilSection = ({
  mode = 'persisted',
  ahuId = null,
  initialCoils = [],
  draftCoils = [],
  onDraftCoilsChange = null,
  canCreateCoils = undefined,
  canEditCoils = true,
  isActive = true,
  disabled = false,
  compact = false,
  onSuccess = null,
}) => {
  const isDraftMode = mode === 'draft';
  const effectiveCanCreate = canCreateCoils !== undefined ? Boolean(canCreateCoils) : Boolean(canEditCoils);
  const effectiveCanEdit = Boolean(canEditCoils);
  const effectiveCanAdd = effectiveCanCreate || effectiveCanEdit;

  const useCoilTypesHook =
    useGetAhuCoilTypesQuery || (() => ({ data: { coilTypes: [] }, isLoading: false, error: null }));
  const useGetCoilsHook =
    useGetAhuCoilsQuery || (() => ({ data: { coilAssignments: initialCoils }, isLoading: false, error: null }));
  const useAssignCoilHook = useAssignAhuCoilMutation || (() => [() => ({ unwrap: async () => ({}) })]);
  const useCreateDetailHook = useCreateAhuCoilDetailMutation || (() => [() => ({ unwrap: async () => ({}) })]);
  const useUpdateDetailHook = useUpdateAhuCoilDetailMutation || (() => [() => ({ unwrap: async () => ({}) })]);
  const useRemoveCoilHook = useRemoveAhuCoilMutation || (() => [() => ({ unwrap: async () => ({}) })]);

  const {
    data: coilTypesData,
    isLoading: loadingTypes,
    error: coilTypesError,
  } = useCoilTypesHook(undefined, { skip: !isActive });

  const {
    data: coilsData,
    isLoading: loadingCoils,
    isFetching: fetchingCoils,
    error: coilsError,
  } = useGetCoilsHook(ahuId, { skip: isDraftMode || !ahuId || !isActive });

  const [assignAhuCoil] = useAssignCoilHook();
  const [createAhuCoilDetail] = useCreateDetailHook();
  const [updateAhuCoilDetail] = useUpdateDetailHook();
  const [removeAhuCoil] = useRemoveCoilHook();

  const coilTypes = useMemo(() => coilTypesData?.coilTypes || [], [coilTypesData]);
  const defaultTechnicalValues = useMemo(
    () => coilTypesData?.defaultTechnicalValues || AHU_COIL_DEFAULT_VALUES,
    [coilTypesData]
  );

  const persistedCoils = useMemo(() => {
    if (coilsData?.coilAssignments) return coilsData.coilAssignments;
    return Array.isArray(initialCoils) ? initialCoils : [];
  }, [coilsData, initialCoils]);

  const coilItems = useMemo(() => (isDraftMode ? draftCoils : persistedCoils), [
    isDraftMode,
    draftCoils,
    persistedCoils,
  ]);

  const [selectedCategory, setSelectedCategory] = useState('CHW');
  const [steamSubtype, setSteamSubtype] = useState('STEAM');
  const [selectedKey, setSelectedKey] = useState('');
  const [formValues, setFormValues] = useState(() => buildInitialCoilTechnicalState());
  const [pendingDeleteKey, setPendingDeleteKey] = useState('');
  const [busyAction, setBusyAction] = useState(false);
  const [sectionError, setSectionError] = useState('');
  const [sectionSuccess, setSectionSuccess] = useState('');

  const coilTypeByCode = useMemo(() => {
    const map = {};
    for (const ct of coilTypes) {
      if (ct?.code) map[String(ct.code).toUpperCase()] = ct;
    }
    return map;
  }, [coilTypes]);

  const assignedCodesSet = useMemo(() => {
    const codes = new Set();
    for (const item of coilItems) {
      const code = String(item?.coilType?.code || item?.code || '').trim().toUpperCase();
      if (code) codes.add(code);
    }
    return codes;
  }, [coilItems]);

  const getItemKey = (item) => {
    if (!item) return '';
    if (isDraftMode) {
      return String(item.coilTypeId || item.code || '');
    }
    return String(item._id || item.coilType?._id || item.coilType?.code || '');
  };

  // Auto-select first unassigned category/subtype when list changes
  useEffect(() => {
    if (selectedCategory === 'STEAM') {
      if (assignedCodesSet.has('STEAM') && !assignedCodesSet.has('WIRE_WOUND_STEAM')) {
        setSteamSubtype('WIRE_WOUND_STEAM');
      } else if (!assignedCodesSet.has('STEAM') && assignedCodesSet.has('WIRE_WOUND_STEAM')) {
        setSteamSubtype('STEAM');
      }
    }
  }, [selectedCategory, assignedCodesSet]);

  // Keep selected coil key synchronized
  useEffect(() => {
    if (coilItems.length === 0) {
      setSelectedKey('');
      return;
    }
    const stillPresent = coilItems.some((item) => getItemKey(item) === selectedKey);
    if (!stillPresent) {
      setSelectedKey(getItemKey(coilItems[0]));
    }
  }, [coilItems, selectedKey, isDraftMode]);

  const selectedCoilItem = useMemo(
    () => coilItems.find((item) => getItemKey(item) === selectedKey) || null,
    [coilItems, selectedKey, isDraftMode]
  );

  // Sync technical form state in persisted mode from saved detail (without overwriting saved edits with defaults)
  useEffect(() => {
    if (isDraftMode || !selectedCoilItem) return;
    setFormValues(
      buildInitialCoilTechnicalState({
        coilType: selectedCoilItem.coilType,
        existingDetail: selectedCoilItem.technicalDetail || null,
        defaultTechnicalValues,
      })
    );
    setSectionError('');
  }, [isDraftMode, selectedCoilItem, defaultTechnicalValues]);

  const resolvedTargetCode = useMemo(
    () => resolveSelectedCoilCode(selectedCategory, steamSubtype),
    [selectedCategory, steamSubtype]
  );

  const isTargetAlreadyAdded = useMemo(
    () => Boolean(resolvedTargetCode && assignedCodesSet.has(resolvedTargetCode)),
    [resolvedTargetCode, assignedCodesSet]
  );

  const isCategoryFullyAdded = (categoryValue) => {
    if (categoryValue === 'STEAM') {
      return assignedCodesSet.has('STEAM') && assignedCodesSet.has('WIRE_WOUND_STEAM');
    }
    return assignedCodesSet.has(categoryValue);
  };

  const pickNextAvailableSelection = (nextAssignedSet) => {
    for (const opt of AHU_COIL_CATEGORY_OPTIONS) {
      if (opt.value === 'STEAM') {
        if (!nextAssignedSet.has('STEAM')) {
          setSelectedCategory('STEAM');
          setSteamSubtype('STEAM');
          return;
        }
        if (!nextAssignedSet.has('WIRE_WOUND_STEAM')) {
          setSelectedCategory('STEAM');
          setSteamSubtype('WIRE_WOUND_STEAM');
          return;
        }
      } else if (!nextAssignedSet.has(opt.value)) {
        setSelectedCategory(opt.value);
        return;
      }
    }
  };

  const handleAddCoil = async () => {
    if (!effectiveCanAdd || disabled) return;
    setSectionError('');
    setSectionSuccess('');

    if (!resolvedTargetCode) {
      setSectionError('Please select a coil type.');
      return;
    }

    if (isTargetAlreadyAdded) {
      setSectionError(
        `${getCoilDisplayLabel(resolvedTargetCode)} is already added to this AHU. Duplicate coil types are not allowed.`
      );
      return;
    }

    const matchedType = coilTypeByCode[resolvedTargetCode];
    if (!matchedType?._id) {
      setSectionError('Coil master data is not available yet. Please try refreshing.');
      return;
    }

    if (isDraftMode) {
      const initialFields = buildInitialCoilTechnicalState({
        coilType: matchedType,
        existingDetail: null,
        defaultTechnicalValues,
      });
      const newEntry = {
        coilTypeId: String(matchedType._id),
        coilType: matchedType,
        code: matchedType.code,
        label: getCoilDisplayLabel(matchedType),
        technicalValues: initialFields,
      };
      const nextDrafts = [...draftCoils, newEntry];
      if (onDraftCoilsChange) onDraftCoilsChange(nextDrafts);
      setSelectedKey(String(matchedType._id));
      const nextSet = new Set(assignedCodesSet);
      nextSet.add(matchedType.code);
      pickNextAvailableSelection(nextSet);
      return;
    }

    if (!ahuId) return;
    setBusyAction(true);
    try {
      const res = await assignAhuCoil({
        ahuId,
        coilTypeId: String(matchedType._id),
      }).unwrap();
      const added = res?.assignedCoil || null;
      if (added?._id) {
        setSelectedKey(String(added._id));
      }
      const nextSet = new Set(assignedCodesSet);
      nextSet.add(matchedType.code);
      pickNextAvailableSelection(nextSet);
      const msg = `${getCoilDisplayLabel(matchedType)} added to AHU.`;
      setSectionSuccess(msg);
      if (onSuccess) onSuccess(msg);
    } catch (err) {
      setSectionError(extractApiErrorMessage(err, 'Failed to add coil to AHU.'));
    } finally {
      setBusyAction(false);
    }
  };

  const handleFieldChange = (fieldName, value) => {
    setSectionError('');
    setSectionSuccess('');

    if (isDraftMode && selectedCoilItem) {
      const targetKey = getItemKey(selectedCoilItem);
      const nextDrafts = draftCoils.map((item) => {
        if (getItemKey(item) !== targetKey) return item;
        return {
          ...item,
          technicalValues: {
            ...(item.technicalValues || {}),
            [fieldName]: value,
          },
        };
      });
      if (onDraftCoilsChange) onDraftCoilsChange(nextDrafts);
      return;
    }

    setFormValues((prev) => ({
      ...prev,
      [fieldName]: value,
    }));
  };

  const handleSavePersistedDetail = async (e) => {
    if (e?.preventDefault) e.preventDefault();
    if (isDraftMode || !ahuId || !selectedCoilItem || disabled) return;
    const hasExistingDetail = Boolean(selectedCoilItem.technicalDetail?._id);
    if (hasExistingDetail && !effectiveCanEdit) return;
    if (!hasExistingDetail && !effectiveCanAdd) return;

    setSectionError('');
    setSectionSuccess('');

    const validationErr = validateCoilTechnicalForm(formValues);
    if (validationErr) {
      setSectionError(validationErr);
      return;
    }

    const coilId = String(selectedCoilItem.coilType?._id || selectedCoilItem.coilType);
    const payload = buildCoilTechnicalPayload(formValues);

    setBusyAction(true);
    try {
      const res = hasExistingDetail
        ? await updateAhuCoilDetail({ ahuId, coilId, ...payload }).unwrap()
        : await createAhuCoilDetail({ ahuId, coilId, ...payload }).unwrap();

      if (res?.technicalDetail) {
        setFormValues(
          buildInitialCoilTechnicalState({
            coilType: selectedCoilItem.coilType,
            existingDetail: res.technicalDetail,
            defaultTechnicalValues,
          })
        );
      }
      const msg = `${getCoilDisplayLabel(selectedCoilItem.coilType)} technical details saved.`;
      setSectionSuccess(msg);
      if (onSuccess) onSuccess(msg);
    } catch (err) {
      setSectionError(extractApiErrorMessage(err, 'Failed to save coil technical details.'));
    } finally {
      setBusyAction(false);
    }
  };

  const handleResetPersistedForm = () => {
    if (isDraftMode || !selectedCoilItem) return;
    setFormValues(
      buildInitialCoilTechnicalState({
        coilType: selectedCoilItem.coilType,
        existingDetail: selectedCoilItem.technicalDetail || null,
        defaultTechnicalValues,
      })
    );
    setSectionError('');
    setSectionSuccess('');
  };

  const handleRemoveCoil = async (item) => {
    if (!item || (!isDraftMode && !effectiveCanEdit) || (isDraftMode && !effectiveCanAdd) || disabled) return;
    const itemKey = getItemKey(item);
    setSectionError('');
    setSectionSuccess('');

    if (isDraftMode) {
      const nextDrafts = draftCoils.filter((entry) => getItemKey(entry) !== itemKey);
      if (onDraftCoilsChange) onDraftCoilsChange(nextDrafts);
      setPendingDeleteKey('');
      return;
    }

    if (!ahuId) return;
    const coilId = String(item.coilType?._id || item.coilType);
    setBusyAction(true);
    try {
      await removeAhuCoil({ ahuId, coilId }).unwrap();
      setPendingDeleteKey('');
      const msg = `${getCoilDisplayLabel(item.coilType)} removed from AHU.`;
      setSectionSuccess(msg);
      if (onSuccess) onSuccess(msg);
    } catch (err) {
      setSectionError(extractApiErrorMessage(err, 'Failed to remove coil assignment.'));
      setPendingDeleteKey('');
    } finally {
      setBusyAction(false);
    }
  };

  const activeFieldValues = useMemo(() => {
    if (!selectedCoilItem) return formValues;
    if (isDraftMode) {
      return (
        selectedCoilItem.technicalValues ||
        buildInitialCoilTechnicalState({
          coilType: selectedCoilItem.coilType,
          existingDetail: null,
          defaultTechnicalValues,
        })
      );
    }
    return formValues;
  }, [isDraftMode, selectedCoilItem, formValues, defaultTechnicalValues]);

  const activeError =
    sectionError ||
    (coilTypesError ? extractApiErrorMessage(coilTypesError, 'Failed to load coil types.') : '') ||
    (!isDraftMode && coilsError ? extractApiErrorMessage(coilsError, 'Failed to load AHU coils.') : '');

  return (
    <div
      className={
        compact
          ? 'bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-3'
          : 'bg-white border border-slate-200 rounded-lg p-4 shadow-sm space-y-4'
      }
      data-testid="ahu-coil-section"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Coil Configuration & Technical Details ({coilItems.length})
          </h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Independent Coil section alongside AHU Components. Multiple distinct coils can be configured; one per coil type/subtype per AHU.
          </p>
        </div>
        {coilItems.length > 0 && (
          <span className="text-[11px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded">
            {coilItems.length} coil{coilItems.length === 1 ? '' : 's'} {isDraftMode ? 'selected' : 'assigned'}
          </span>
        )}
      </div>

      {activeError && (
        <Alert type="danger" message={activeError} onClose={() => setSectionError('')} />
      )}
      {sectionSuccess && (
        <Alert type="success" message={sectionSuccess} onClose={() => setSectionSuccess('')} />
      )}

      {/* Coil Type Selector Bar */}
      {effectiveCanAdd && (
        <div className="bg-slate-50 border border-slate-200 rounded-md p-3 space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
            <FormField
              label="Select Coil Type"
              className={selectedCategory === 'STEAM' ? 'sm:col-span-5' : 'sm:col-span-9'}
            >
              <Select
                id="ahu-coil-category-select"
                name="coilCategory"
                value={selectedCategory}
                onChange={(e) => {
                  const nextCat = e.target.value;
                  setSelectedCategory(nextCat);
                  setSectionError('');
                  if (nextCat === 'STEAM') {
                    if (assignedCodesSet.has('STEAM') && !assignedCodesSet.has('WIRE_WOUND_STEAM')) {
                      setSteamSubtype('WIRE_WOUND_STEAM');
                    } else {
                      setSteamSubtype('STEAM');
                    }
                  }
                }}
                disabled={disabled || busyAction || loadingTypes}
              >
                {AHU_COIL_CATEGORY_OPTIONS.map((opt) => {
                  const full = isCategoryFullyAdded(opt.value);
                  return (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}{full ? ' (Added)' : ''}
                    </option>
                  );
                })}
              </Select>
            </FormField>

            {selectedCategory === 'STEAM' && (
              <FormField label="Steam Coil Subtype" className="sm:col-span-4">
                <Select
                  id="ahu-steam-coil-subtype-select"
                  name="steamCoilSubtype"
                  value={steamSubtype}
                  onChange={(e) => {
                    setSteamSubtype(e.target.value);
                    setSectionError('');
                  }}
                  disabled={disabled || busyAction || loadingTypes}
                >
                  {AHU_STEAM_COIL_SUBTYPES.map((sub) => {
                    const added = assignedCodesSet.has(sub.value);
                    return (
                      <option key={sub.value} value={sub.value}>
                        {sub.label}{added ? ' (Added)' : ''}
                      </option>
                    );
                  })}
                </Select>
              </FormField>
            )}

            <div className="sm:col-span-3 flex items-center">
              <Button
                type="button"
                variant="primary"
                size="sm"
                icon={Plus}
                onClick={handleAddCoil}
                disabled={disabled || loadingTypes || isTargetAlreadyAdded || coilTypes.length === 0}
                loading={busyAction && !isDraftMode}
                className="w-full"
              >
                Add Coil
              </Button>
            </div>
          </div>

          {isTargetAlreadyAdded && (
            <p className="text-[11px] text-amber-700 font-medium">
              {getCoilDisplayLabel(resolvedTargetCode)} is already added to this AHU.
            </p>
          )}
        </div>
      )}

      {/* Assigned / Draft Coils & Selected Coil Technical Form */}
      {!isDraftMode && (loadingCoils || fetchingCoils) && coilItems.length === 0 ? (
        <div className="py-6 text-center text-xs text-slate-500">
          Loading coil assignments...
        </div>
      ) : coilItems.length === 0 ? (
        <div className="py-6 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-md bg-white">
          No coils added to this AHU yet. Select a coil type above and click &quot;Add Coil&quot; to configure technical details.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left Coil Selector Cards */}
          <div className="lg:col-span-4 space-y-2">
            {coilItems.map((item) => {
              const key = getItemKey(item);
              const isSelected = key === selectedKey;
              const coilType = item.coilType || {};
              const code = String(coilType.code || item.code || '').toUpperCase();
              const label = item.coilTypeLabel || item.label || getCoilDisplayLabel(coilType);
              const detailObj = isDraftMode ? item.technicalValues : item.technicalDetail;
              const hasDetail = isDraftMode || Boolean(item.technicalDetail?._id);
              const isPendingDelete = pendingDeleteKey === key;

              return (
                <div
                  key={key}
                  onClick={() => setSelectedKey(key)}
                  className={`p-3 rounded-md border transition-colors cursor-pointer space-y-2 ${
                    isSelected
                      ? 'bg-indigo-50/70 border-indigo-400 shadow-2xs'
                      : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">{label}</div>
                      <div className="text-[11px] font-mono text-slate-500 flex items-center gap-1.5 flex-wrap mt-0.5">
                        <span>{code}</span>
                        {code === 'WIRE_WOUND_STEAM' && (
                          <span className="px-1.5 py-0.2 bg-purple-100 text-purple-800 rounded text-[10px] font-sans font-medium">
                            Steam Subtype
                          </span>
                        )}
                      </div>
                    </div>
                    {!isDraftMode && <StatusBadge status={item.status || 'active'} />}
                  </div>

                  {detailObj?.make && (
                    <div className="text-[11px] text-slate-600 truncate">
                      Make: <span className="font-medium text-slate-800">{detailObj.make}</span>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
                    <div className="flex items-center gap-1 text-[11px]">
                      {hasDetail ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                          <CheckCircle2 size={12} />
                          <span>{isDraftMode ? 'Ready to save' : 'Details saved'}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-slate-500">
                          <Clock size={12} />
                          <span>Defaults applied</span>
                        </span>
                      )}
                    </div>

                    {(isDraftMode ? effectiveCanAdd : effectiveCanEdit) && !disabled && (
                      <div
                        className="flex items-center gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {isPendingDelete ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleRemoveCoil(item)}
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
                                handleRemoveCoil(item);
                              } else {
                                setPendingDeleteKey(key);
                              }
                            }}
                            disabled={busyAction}
                            className="p-1 rounded hover:bg-red-50 text-slate-400 hover:text-red-600 cursor-pointer"
                            title="Remove coil"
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

          {/* Right Technical Details Form */}
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-md p-3.5 space-y-3">
            {selectedCoilItem ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                  <div>
                    <h4 className="text-xs font-bold text-slate-900">
                      {selectedCoilItem.coilTypeLabel ||
                        selectedCoilItem.label ||
                        getCoilDisplayLabel(selectedCoilItem.coilType)}{' '}
                      — Technical Details
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      All technical fields except Type can be customized per AHU.
                    </p>
                  </div>
                  {!isDraftMode && (selectedCoilItem.technicalDetail?._id ? effectiveCanEdit : effectiveCanAdd) && (
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        icon={RotateCcw}
                        onClick={handleResetPersistedForm}
                        disabled={busyAction || disabled}
                      >
                        Reset
                      </Button>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        icon={Save}
                        onClick={handleSavePersistedDetail}
                        loading={busyAction}
                        disabled={disabled}
                      >
                        Save Coil Details
                      </Button>
                    </div>
                  )}
                </div>

                <AhuCoilFormFields
                  values={activeFieldValues}
                  onChange={handleFieldChange}
                  disabled={disabled || busyAction}
                  readOnly={
                    !(isDraftMode
                      ? effectiveCanAdd
                      : selectedCoilItem.technicalDetail?._id
                        ? effectiveCanEdit
                        : effectiveCanAdd)
                  }
                  idPrefix={`ahu-coil-${selectedKey || 'active'}`}
                />
              </>
            ) : (
              <div className="py-8 text-center text-xs text-slate-500">
                Select a coil from the left panel to view or edit its technical specifications.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default AhuCoilSection;
