import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  useCreateAhuComponentDetailMutation,
  useUpdateAhuComponentDetailMutation,
  useLazyGetAhuFilterOptionsQuery,
} from '../../../features/ahu/ahuApi';
import Button from '../../../components/ui/Button';
import Alert from '../../../components/ui/Alert';
import StatusBadge from '../../../components/ui/StatusBadge';
import { FormField, Input, AsyncSelect } from '../../../components/ui/FormField';
import {
  AHU_DETAIL_KINDS,
  getDetailKindForComponentCode,
  isFilterComponentCode,
  isStrictFilterItemCompatible,
  formatFilterCatalogOption,
  buildInitialComponentTechnicalState,
  validateAndBuildComponentTechnicalPayload,
  extractApiErrorMessage,
} from '../ahuConstants';
import { Save, Info, AlertTriangle, RotateCcw } from 'lucide-react';

const AhuTechnicalDetailForm = ({
  mode = 'persisted',
  ahuId,
  assignment,
  canCreateDetail = false,
  canEditDetail = false,
  disabled = false,
  compact = false,
  onDraftChange = null,
  onSuccess,
}) => {
  const isDraftMode = mode === 'draft';
  const component = assignment?.component || {};
  const componentId = String(component._id || assignment?.component || assignment?.componentId || '');
  const componentCode = String(component.componentCode || '').trim().toUpperCase();
  const detailKind = getDetailKindForComponentCode(componentCode);
  const existingDetail = isDraftMode ? null : assignment?.technicalDetail || null;
  const hasExistingDetail = !isDraftMode && Boolean(existingDetail?._id);

  const canSubmit = isDraftMode ? !disabled : (hasExistingDetail ? canEditDetail : canCreateDetail);
  const isInputDisabled = isDraftMode ? disabled : (!canSubmit || disabled);

  const useCreateMutation =
    useCreateAhuComponentDetailMutation || (() => [() => ({ unwrap: async () => ({}) })]);
  const useUpdateMutation =
    useUpdateAhuComponentDetailMutation || (() => [() => ({ unwrap: async () => ({}) })]);
  const useFilterOptionsHook =
    useLazyGetAhuFilterOptionsQuery || (() => [() => ({ unwrap: async () => ({ filters: [] }) })]);

  const [createDetail] = useCreateMutation();
  const [updateDetail] = useUpdateMutation();
  const [triggerGetFilterOptions] = useFilterOptionsHook();

  const [blowerForm, setBlowerForm] = useState(() =>
    detailKind === AHU_DETAIL_KINDS.BLOWER && !isDraftMode
      ? buildInitialComponentTechnicalState(componentCode, existingDetail)
      : { make: '', model: '', staticPressure: '', efficiency: '', capacity: '' }
  );
  const [motorForm, setMotorForm] = useState(() =>
    detailKind === AHU_DETAIL_KINDS.MOTOR && !isDraftMode
      ? buildInitialComponentTechnicalState(componentCode, existingDetail)
      : { make: '', type: '', ratedOutput: '', rpm: '', supplySize: '' }
  );
  const [heaterForm, setHeaterForm] = useState(() =>
    detailKind === AHU_DETAIL_KINDS.ELECTRIC_HEATER && !isDraftMode
      ? buildInitialComponentTechnicalState(componentCode, existingDetail)
      : { type: '', make: '', size: '', moc: '', rating: '' }
  );
  const [selectedFilterId, setSelectedFilterId] = useState(() =>
    detailKind === AHU_DETAIL_KINDS.FILTER && !isDraftMode
      ? buildInitialComponentTechnicalState(componentCode, existingDetail).catalogItem || ''
      : ''
  );
  const [selectedFilterMeta, setSelectedFilterMeta] = useState(() => {
    if (detailKind !== AHU_DETAIL_KINDS.FILTER || isDraftMode) {
      return { label: '', secondaryLabel: '', itemDoc: null };
    }
    const init = buildInitialComponentTechnicalState(componentCode, existingDetail);
    return {
      label: init.filterLabel || '',
      secondaryLabel: init.filterSecondaryLabel || '',
      itemDoc: init.catalogItemDoc || null,
    };
  });

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [filterOptionsError, setFilterOptionsError] = useState('');

  const hydrateLocalState = useCallback(
    (sourceDetail) => {
      const initial = buildInitialComponentTechnicalState(componentCode, sourceDetail);
      if (detailKind === AHU_DETAIL_KINDS.BLOWER) {
        setBlowerForm(initial);
      } else if (detailKind === AHU_DETAIL_KINDS.MOTOR) {
        setMotorForm(initial);
      } else if (detailKind === AHU_DETAIL_KINDS.ELECTRIC_HEATER) {
        setHeaterForm(initial);
      } else if (detailKind === AHU_DETAIL_KINDS.FILTER) {
        setSelectedFilterId(initial.catalogItem || '');
        setSelectedFilterMeta({
          label: initial.filterLabel || '',
          secondaryLabel: initial.filterSecondaryLabel || '',
          itemDoc: initial.catalogItemDoc || null,
        });
      }
    },
    [componentCode, detailKind]
  );

  const assignmentKey = isDraftMode
    ? `draft-${componentId}`
    : `${assignment?._id || componentId}`;

  useEffect(() => {
    setErrorMessage('');
    setSuccessMessage('');
    setFilterOptionsError('');

    if (!isDraftMode) {
      hydrateLocalState(existingDetail);
    }
  }, [assignmentKey, componentCode, isDraftMode, existingDetail]);

  // In draft mode, derive controlled values directly from parent `assignment.technicalValues`
  // so updates occur cleanly in event handlers with zero parent setState during render.
  const draftDerivedValues = useMemo(
    () => (isDraftMode ? buildInitialComponentTechnicalState(componentCode, assignment?.technicalValues || null) : null),
    [isDraftMode, componentCode, assignment?.technicalValues]
  );

  const activeBlowerForm = isDraftMode && detailKind === AHU_DETAIL_KINDS.BLOWER ? draftDerivedValues : blowerForm;
  const activeMotorForm = isDraftMode && detailKind === AHU_DETAIL_KINDS.MOTOR ? draftDerivedValues : motorForm;
  const activeHeaterForm = isDraftMode && detailKind === AHU_DETAIL_KINDS.ELECTRIC_HEATER ? draftDerivedValues : heaterForm;
  const activeFilterId = isDraftMode && detailKind === AHU_DETAIL_KINDS.FILTER ? (draftDerivedValues?.catalogItem || '') : selectedFilterId;
  const activeFilterMeta = isDraftMode && detailKind === AHU_DETAIL_KINDS.FILTER
    ? {
        label: draftDerivedValues?.filterLabel || '',
        secondaryLabel: draftDerivedValues?.filterSecondaryLabel || '',
        itemDoc: draftDerivedValues?.catalogItemDoc || null,
      }
    : selectedFilterMeta;

  const loadFilterOptions = useCallback(
    async (inputValue) => {
      if (!isFilterComponentCode(componentCode)) return [];
      setFilterOptionsError('');
      try {
        const res = await triggerGetFilterOptions({
          componentCode,
          search: String(inputValue || '').trim() || undefined,
          includeUnclassified: 'false',
          limit: 50,
        }).unwrap();

        const validItems = (res?.filters || []).filter((item) =>
          isStrictFilterItemCompatible(item, componentCode)
        );
        return validItems.map(formatFilterCatalogOption);
      } catch (err) {
        setFilterOptionsError(extractApiErrorMessage(err, 'Failed to load Item Catalog filter options.'));
        return [];
      }
    },
    [componentCode, triggerGetFilterOptions]
  );

  if (!assignment) return null;

  // Magnehelic & unconfigured components
  if (!detailKind) {
    const isMagnehelic = componentCode === 'MAGNEHELIC';
    return (
      <div className={compact ? 'bg-white border border-slate-200 rounded-md p-3.5 space-y-2.5' : 'bg-white border border-slate-200 rounded-lg p-5 space-y-3'}>
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
          <div>
            <h3 className="text-xs sm:text-sm font-bold text-slate-900">
              {component.componentName} — Technical Details
            </h3>
            <div className="text-[11px] font-mono text-slate-500">{componentCode}</div>
          </div>
          {!isDraftMode && <StatusBadge status={assignment.status || 'active'} />}
        </div>

        <div className="flex items-start gap-2.5 p-3 rounded-md bg-amber-50 border border-amber-200 text-xs text-amber-900">
          <Info size={16} className="shrink-0 mt-0.5 text-amber-700" />
          <div className="space-y-1">
            <div className="font-semibold">
              {isMagnehelic
                ? 'Magnehelic Technical Details Not Configured'
                : 'Technical Details Unavailable'}
            </div>
            <p className="text-amber-800 leading-relaxed">
              {isMagnehelic
                ? 'Magnehelic is assigned to this AHU, but its technical detail schema is not implemented in the backend yet. Component assignment remains supported.'
                : `Technical detail configuration is not configured in the backend for component "${componentCode}".`}
            </p>
          </div>
        </div>
      </div>
    );
  }

  const updateBlowerField = (field, value) => {
    setErrorMessage('');
    setSuccessMessage('');
    if (isDraftMode) {
      if (onDraftChange) {
        onDraftChange(componentId, { ...(draftDerivedValues || {}), [field]: value });
      }
      return;
    }
    setBlowerForm((prev) => ({ ...prev, [field]: value }));
  };

  const updateMotorField = (field, value) => {
    setErrorMessage('');
    setSuccessMessage('');
    if (isDraftMode) {
      if (onDraftChange) {
        onDraftChange(componentId, { ...(draftDerivedValues || {}), [field]: value });
      }
      return;
    }
    setMotorForm((prev) => ({ ...prev, [field]: value }));
  };

  const updateHeaterField = (field, value) => {
    setErrorMessage('');
    setSuccessMessage('');
    if (isDraftMode) {
      if (onDraftChange) {
        onDraftChange(componentId, { ...(draftDerivedValues || {}), [field]: value });
      }
      return;
    }
    setHeaterForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleFilterSelectionChange = (e, selected) => {
    const nextId = e.target.value || '';
    const nextMeta = {
      label: selected?.label || '',
      secondaryLabel: selected?.secondaryLabel || '',
      itemDoc: selected?.rawItem || null,
    };
    setErrorMessage('');
    setSuccessMessage('');
    if (isDraftMode) {
      if (onDraftChange) {
        onDraftChange(componentId, {
          catalogItem: nextId,
          filterLabel: nextMeta.label,
          filterSecondaryLabel: nextMeta.secondaryLabel,
          catalogItemDoc: nextMeta.itemDoc,
        });
      }
      return;
    }
    setSelectedFilterId(nextId);
    setSelectedFilterMeta(nextMeta);
  };

  const handleReset = () => {
    setErrorMessage('');
    setSuccessMessage('');
    if (isDraftMode) {
      const emptyState = buildInitialComponentTechnicalState(componentCode, null);
      if (onDraftChange) onDraftChange(componentId, emptyState);
      return;
    }
    hydrateLocalState(existingDetail);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isDraftMode || !canSubmit || submitting || disabled) return;

    setErrorMessage('');
    setSuccessMessage('');

    const currentValues =
      detailKind === AHU_DETAIL_KINDS.BLOWER
        ? blowerForm
        : detailKind === AHU_DETAIL_KINDS.MOTOR
          ? motorForm
          : detailKind === AHU_DETAIL_KINDS.ELECTRIC_HEATER
            ? heaterForm
            : {
                catalogItem: selectedFilterId,
                catalogItemDoc: selectedFilterMeta.itemDoc,
              };

    const existingCatalogId = existingDetail?.catalogItem?._id
      ? String(existingDetail.catalogItem._id)
      : String(existingDetail?.catalogItem || '');

    const { error, payload } = validateAndBuildComponentTechnicalPayload(
      componentCode,
      currentValues,
      {
        componentName: component.componentName || 'Component',
        existingCatalogId,
      }
    );

    if (error) {
      setErrorMessage(error);
      return;
    }

    setSubmitting(true);
    try {
      if (hasExistingDetail) {
        await updateDetail({ ahuId, componentId, ...payload }).unwrap();
        setSuccessMessage(`${component.componentName} technical details updated.`);
        if (onSuccess) onSuccess(`${component.componentName} technical details updated.`);
      } else {
        await createDetail({ ahuId, componentId, ...payload }).unwrap();
        setSuccessMessage(`${component.componentName} technical details saved.`);
        if (onSuccess) onSuccess(`${component.componentName} technical details saved.`);
      }
    } catch (err) {
      setErrorMessage(extractApiErrorMessage(err, 'Failed to save component technical details.'));
    } finally {
      setSubmitting(false);
    }
  };

  const selectedCatalogDoc = activeFilterMeta.itemDoc;

  const content = (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
        <div>
          <h4 className="text-xs font-bold text-slate-900">
            {component.componentName} — Technical Details
          </h4>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">{componentCode}</div>
        </div>
        <div className="flex items-center gap-2">
          {!isDraftMode && (
            <>
              <StatusBadge
                status={hasExistingDetail ? 'active' : 'pending'}
                label={hasExistingDetail ? 'Configured' : 'Pending Details'}
              />
              <StatusBadge status={assignment.status || 'active'} />
            </>
          )}
          {!isDraftMode && canSubmit && (
            <>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                icon={RotateCcw}
                onClick={handleReset}
                disabled={submitting || disabled}
              >
                Reset
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                icon={Save}
                loading={submitting}
                disabled={disabled}
              >
                {hasExistingDetail ? 'Update Details' : 'Save Details'}
              </Button>
            </>
          )}
        </div>
      </div>

      {errorMessage && (
        <Alert type="danger" message={errorMessage} onClose={() => setErrorMessage('')} />
      )}
      {successMessage && (
        <Alert type="success" message={successMessage} onClose={() => setSuccessMessage('')} />
      )}

      {!isDraftMode && !canSubmit && (
        <Alert
          type="info"
          message={
            hasExistingDetail
              ? 'Read-only view. AHU_EDIT permission is required to modify saved technical details.'
              : 'Read-only view. AHU_CREATE or AHU_EDIT permission is required to add technical details.'
          }
        />
      )}

      {/* BLOWER / REGENERATION BLOWER */}
      {detailKind === AHU_DETAIL_KINDS.BLOWER && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <FormField label="Make" required>
            <Input
              value={activeBlowerForm.make}
              onChange={(e) => updateBlowerField('make', e.target.value)}
              placeholder="e.g. Nicotra Gebhardt"
              disabled={isInputDisabled || submitting}
            />
          </FormField>
          <FormField label="Model" required>
            <Input
              value={activeBlowerForm.model}
              onChange={(e) => updateBlowerField('model', e.target.value)}
              placeholder="e.g. RDH 400"
              disabled={isInputDisabled || submitting}
            />
          </FormField>
          <FormField label="Static Pressure">
            <Input
              type="number"
              step="any"
              min="0"
              value={activeBlowerForm.staticPressure}
              onChange={(e) => updateBlowerField('staticPressure', e.target.value)}
              placeholder="e.g. 45"
              disabled={isInputDisabled || submitting}
            />
          </FormField>
          <FormField label="Efficiency (%)">
            <Input
              type="number"
              step="any"
              min="0"
              max="100"
              value={activeBlowerForm.efficiency}
              onChange={(e) => updateBlowerField('efficiency', e.target.value)}
              placeholder="0–100"
              disabled={isInputDisabled || submitting}
            />
          </FormField>
          <FormField label="Capacity">
            <Input
              type="number"
              step="any"
              min="0"
              value={activeBlowerForm.capacity}
              onChange={(e) => updateBlowerField('capacity', e.target.value)}
              placeholder="e.g. 10000"
              disabled={isInputDisabled || submitting}
            />
          </FormField>
        </div>
      )}

      {/* MOTOR / REGENERATION MOTOR */}
      {detailKind === AHU_DETAIL_KINDS.MOTOR && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <FormField label="Make" required>
            <Input
              value={activeMotorForm.make}
              onChange={(e) => updateMotorField('make', e.target.value)}
              placeholder="e.g. ABB"
              disabled={isInputDisabled || submitting}
            />
          </FormField>
          <FormField label="Type" required>
            <Input
              value={activeMotorForm.type}
              onChange={(e) => updateMotorField('type', e.target.value)}
              placeholder="e.g. TEFC IE3 Foot Mounted"
              disabled={isInputDisabled || submitting}
            />
          </FormField>
          <FormField label="Rated Output">
            <Input
              type="number"
              step="any"
              min="0"
              value={activeMotorForm.ratedOutput}
              onChange={(e) => updateMotorField('ratedOutput', e.target.value)}
              placeholder="e.g. 5.5"
              disabled={isInputDisabled || submitting}
            />
          </FormField>
          <FormField label="RPM">
            <Input
              type="number"
              step="any"
              min="0"
              value={activeMotorForm.rpm}
              onChange={(e) => updateMotorField('rpm', e.target.value)}
              placeholder="e.g. 1450"
              disabled={isInputDisabled || submitting}
            />
          </FormField>
          <FormField label="Supply Size">
            <Input
              value={activeMotorForm.supplySize}
              onChange={(e) => updateMotorField('supplySize', e.target.value)}
              placeholder="e.g. 415V / 3Ph / 50Hz"
              disabled={isInputDisabled || submitting}
            />
          </FormField>
        </div>
      )}

      {/* ELECTRIC HEATER */}
      {detailKind === AHU_DETAIL_KINDS.ELECTRIC_HEATER && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <FormField label="Type" required>
            <Input
              value={activeHeaterForm.type}
              onChange={(e) => updateHeaterField('type', e.target.value)}
              placeholder="e.g. Finned Tubular"
              disabled={isInputDisabled || submitting}
            />
          </FormField>
          <FormField label="Make" required>
            <Input
              value={activeHeaterForm.make}
              onChange={(e) => updateHeaterField('make', e.target.value)}
              placeholder="e.g. Heatwell"
              disabled={isInputDisabled || submitting}
            />
          </FormField>
          <FormField label="Size">
            <Input
              value={activeHeaterForm.size}
              onChange={(e) => updateHeaterField('size', e.target.value)}
              placeholder="e.g. 600 x 600 mm"
              disabled={isInputDisabled || submitting}
            />
          </FormField>
          <FormField label="MOC">
            <Input
              value={activeHeaterForm.moc}
              onChange={(e) => updateHeaterField('moc', e.target.value)}
              placeholder="e.g. SS 304"
              disabled={isInputDisabled || submitting}
            />
          </FormField>
          <FormField label="Rating">
            <Input
              type="number"
              step="any"
              min="0"
              value={activeHeaterForm.rating}
              onChange={(e) => updateHeaterField('rating', e.target.value)}
              placeholder="e.g. 18"
              disabled={isInputDisabled || submitting}
            />
          </FormField>
        </div>
      )}

      {/* FILTER CATALOG INTEGRATION (PRE_FILTER, FINE_FILTER, HEPA_FILTER) */}
      {detailKind === AHU_DETAIL_KINDS.FILTER && (
        <div className="space-y-3">
          {filterOptionsError && (
            <Alert type="danger" message={filterOptionsError} onClose={() => setFilterOptionsError('')} />
          )}
          <FormField
            label={`${component.componentName} Item (From Item Catalog)`}
            required={!isDraftMode}
            helperText={`Showing only active Item Catalog records (productType: FILTER) classified for ${component.componentName}. Unclassified and inactive items are excluded.`}
          >
            <AsyncSelect
              key={`${componentCode}-${assignmentKey}`}
              name="catalogItem"
              value={activeFilterId}
              initialLabel={activeFilterMeta.label}
              initialSecondaryLabel={activeFilterMeta.secondaryLabel}
              loadOptions={loadFilterOptions}
              defaultOptions={true}
              required={!isDraftMode}
              disabled={isInputDisabled || submitting}
              placeholder={`Search active ${component.componentName} catalog items...`}
              onChange={handleFilterSelectionChange}
            />
          </FormField>

          {selectedCatalogDoc && (
            <div className="bg-slate-50 border border-slate-200 rounded-md p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-800">
                  Selected Item Catalog Specification
                </div>
                <StatusBadge status={selectedCatalogDoc.status || 'active'} />
              </div>

              {selectedCatalogDoc.status === 'inactive' && (
                <div className="flex items-start gap-2 p-2 rounded bg-amber-50 border border-amber-200 text-[11px] text-amber-800">
                  <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                  <span>
                    The currently saved catalog item is now inactive. Please select an active item if
                    replacing it.
                  </span>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div>
                  <div className="text-[11px] text-slate-500">Item Code</div>
                  <div className="font-mono font-semibold text-blue-700">
                    {selectedCatalogDoc.itemCode || '—'}
                  </div>
                </div>
                <div className="col-span-2 sm:col-span-3">
                  <div className="text-[11px] text-slate-500">Item Name</div>
                  <div className="font-semibold text-slate-900">
                    {selectedCatalogDoc.itemName || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Filter Grade</div>
                  <div className="text-slate-800">
                    {selectedCatalogDoc.filterGrade?.filterGrade || '—'}
                    {selectedCatalogDoc.filterGrade?.eurovent
                      ? ` (${selectedCatalogDoc.filterGrade.eurovent})`
                      : ''}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Filter / Construction</div>
                  <div className="text-slate-800">
                    {selectedCatalogDoc.filterType || selectedCatalogDoc.constructionType || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">MOC</div>
                  <div className="text-slate-800">{selectedCatalogDoc.moc || '—'}</div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Dimensions</div>
                  <div className="text-slate-800">
                    {(String(selectedCatalogDoc.filterType || '').toUpperCase() === 'CARTRIDGE' || ['DIN', 'LUG'].includes(String(selectedCatalogDoc.constructionType || '').toUpperCase())) && selectedCatalogDoc.outerDiameter
                      ? `OD ${selectedCatalogDoc.outerDiameter} × ID ${selectedCatalogDoc.innerDiameter || '—'} × L ${selectedCatalogDoc.outerLength || '—'} mm`
                      : (selectedCatalogDoc.outerLength &&
                        selectedCatalogDoc.outerWidth &&
                        selectedCatalogDoc.outerDepth
                          ? `${selectedCatalogDoc.outerLength} × ${selectedCatalogDoc.outerWidth} × ${selectedCatalogDoc.outerDepth} mm`
                          : '—')}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">CFM</div>
                  <div className="text-slate-800">
                    {selectedCatalogDoc.cfm !== null && selectedCatalogDoc.cfm !== undefined
                      ? selectedCatalogDoc.cfm
                      : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Temperature</div>
                  <div className="text-slate-800">
                    {selectedCatalogDoc.temperatureRange || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Inventory UOM</div>
                  <div className="text-slate-800">
                    {selectedCatalogDoc.inventoryUom?.uomCode || '—'}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );

  if (isDraftMode) {
    return <div className="space-y-3">{content}</div>;
  }

  return (
    <form
      onSubmit={handleSubmit}
      className={compact ? 'bg-white border border-slate-200 rounded-md p-3.5 space-y-3' : 'bg-white border border-slate-200 rounded-lg p-4 space-y-3.5'}
    >
      {content}
    </form>
  );
};

export default AhuTechnicalDetailForm;
