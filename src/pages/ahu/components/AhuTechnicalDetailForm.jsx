import React, { useState, useEffect, useCallback } from 'react';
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
  FILTER_STAGE_LABELS,
  getDetailKindForComponentCode,
  isFilterComponentCode,
  isStrictFilterItemCompatible,
  extractApiErrorMessage,
} from '../ahuConstants';
import { Save, Info, AlertTriangle } from 'lucide-react';

const parseOptionalNumber = (raw, label, { max = Infinity } = {}) => {
  const trimmed = String(raw ?? '').trim();
  if (trimmed === '') return { value: null };
  const num = Number(trimmed);
  if (!Number.isFinite(num) || Number.isNaN(num)) {
    return { error: `${label} must be a valid number.` };
  }
  if (num < 0) {
    return { error: `${label} cannot be negative.` };
  }
  if (num > max) {
    return { error: `${label} cannot exceed ${max}.` };
  }
  return { value: num };
};

const formatFilterOption = (item) => {
  const gradeName = item.filterGrade?.filterGrade || '';
  const standard = item.filterGrade?.eurovent || item.filterGrade?.iso || '';
  const dims =
    item.outerLength && item.outerWidth && item.outerDepth
      ? `${item.outerLength}×${item.outerWidth}×${item.outerDepth}`
      : '';
  const metaParts = [
    item.resolvedFilterCategoryLabel,
    gradeName ? `Grade: ${gradeName}${standard ? ` (${standard})` : ''}` : '',
    item.filterType || item.constructionType || '',
    item.moc || '',
    dims ? `${dims} mm` : '',
    item.cfm ? `${item.cfm} CFM` : '',
  ].filter(Boolean);

  return {
    value: String(item._id),
    label: item.itemCode ? `${item.itemCode} — ${item.itemName}` : item.itemName,
    secondaryLabel: metaParts.join(' • '),
    rawItem: item,
  };
};

const AhuTechnicalDetailForm = ({
  ahuId,
  assignment,
  canCreateDetail = false,
  canEditDetail = false,
  onSuccess,
}) => {
  const component = assignment?.component || {};
  const componentId = String(component._id || assignment?.component || '');
  const componentCode = String(component.componentCode || '').trim().toUpperCase();
  const detailKind = getDetailKindForComponentCode(componentCode);
  const existingDetail = assignment?.technicalDetail || null;
  const hasExistingDetail = Boolean(existingDetail?._id);

  const canSubmit = hasExistingDetail ? canEditDetail : canCreateDetail;

  const [createDetail] = useCreateAhuComponentDetailMutation();
  const [updateDetail] = useUpdateAhuComponentDetailMutation();
  const [triggerGetFilterOptions] = useLazyGetAhuFilterOptionsQuery();

  const [blowerForm, setBlowerForm] = useState({
    make: '',
    model: '',
    staticPressure: '',
    efficiency: '',
    capacity: '',
  });
  const [motorForm, setMotorForm] = useState({
    make: '',
    type: '',
    ratedOutput: '',
    rpm: '',
    supplySize: '',
  });
  const [heaterForm, setHeaterForm] = useState({
    type: '',
    make: '',
    size: '',
    moc: '',
    rating: '',
  });
  const [selectedFilterId, setSelectedFilterId] = useState('');
  const [selectedFilterMeta, setSelectedFilterMeta] = useState({
    label: '',
    secondaryLabel: '',
    itemDoc: null,
  });

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [filterOptionsError, setFilterOptionsError] = useState('');

  useEffect(() => {
    setErrorMessage('');
    setSuccessMessage('');
    setFilterOptionsError('');

    if (detailKind === AHU_DETAIL_KINDS.BLOWER) {
      setBlowerForm({
        make: existingDetail?.make || '',
        model: existingDetail?.model || '',
        staticPressure:
          existingDetail?.staticPressure !== null && existingDetail?.staticPressure !== undefined
            ? String(existingDetail.staticPressure)
            : '',
        efficiency:
          existingDetail?.efficiency !== null && existingDetail?.efficiency !== undefined
            ? String(existingDetail.efficiency)
            : '',
        capacity:
          existingDetail?.capacity !== null && existingDetail?.capacity !== undefined
            ? String(existingDetail.capacity)
            : '',
      });
    } else if (detailKind === AHU_DETAIL_KINDS.MOTOR) {
      setMotorForm({
        make: existingDetail?.make || '',
        type: existingDetail?.type || '',
        ratedOutput:
          existingDetail?.ratedOutput !== null && existingDetail?.ratedOutput !== undefined
            ? String(existingDetail.ratedOutput)
            : '',
        rpm:
          existingDetail?.rpm !== null && existingDetail?.rpm !== undefined
            ? String(existingDetail.rpm)
            : '',
        supplySize: existingDetail?.supplySize || '',
      });
    } else if (detailKind === AHU_DETAIL_KINDS.ELECTRIC_HEATER) {
      setHeaterForm({
        type: existingDetail?.type || '',
        make: existingDetail?.make || '',
        size: existingDetail?.size || '',
        moc: existingDetail?.moc || '',
        rating:
          existingDetail?.rating !== null && existingDetail?.rating !== undefined
            ? String(existingDetail.rating)
            : '',
      });
    } else if (detailKind === AHU_DETAIL_KINDS.FILTER) {
      const catItem =
        existingDetail?.catalogItem && typeof existingDetail.catalogItem === 'object'
          ? existingDetail.catalogItem
          : null;
      const catId = catItem?._id ? String(catItem._id) : String(existingDetail?.catalogItem || '');
      setSelectedFilterId(catId);
      if (catItem) {
        const formatted = formatFilterOption({
          ...catItem,
          resolvedFilterCategoryLabel:
            FILTER_STAGE_LABELS[existingDetail?.filterCategory] || '',
        });
        setSelectedFilterMeta({
          label: formatted.label,
          secondaryLabel: formatted.secondaryLabel,
          itemDoc: catItem,
        });
      } else {
        setSelectedFilterMeta({ label: '', secondaryLabel: '', itemDoc: null });
      }
    }
  }, [assignment?._id, componentCode, detailKind, existingDetail]);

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
        return validItems.map(formatFilterOption);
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
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">{component.componentName}</h3>
            <div className="text-[11px] font-mono text-slate-500">{componentCode}</div>
          </div>
          <StatusBadge status={assignment.status || 'active'} />
        </div>

        <div className="flex items-start gap-2.5 p-3.5 rounded-md bg-amber-50 border border-amber-200 text-xs text-amber-900">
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

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSubmit) return;

    setErrorMessage('');
    setSuccessMessage('');

    let payload = null;

    if (detailKind === AHU_DETAIL_KINDS.BLOWER) {
      const make = blowerForm.make.trim();
      const model = blowerForm.model.trim();
      if (!make) return setErrorMessage('Make is required.');
      if (!model) return setErrorMessage('Model is required.');

      const sp = parseOptionalNumber(blowerForm.staticPressure, 'Static Pressure');
      if (sp.error) return setErrorMessage(sp.error);
      const eff = parseOptionalNumber(blowerForm.efficiency, 'Efficiency', { max: 100 });
      if (eff.error) return setErrorMessage(eff.error);
      const cap = parseOptionalNumber(blowerForm.capacity, 'Capacity');
      if (cap.error) return setErrorMessage(cap.error);

      payload = {
        make,
        model,
        staticPressure: sp.value,
        efficiency: eff.value,
        capacity: cap.value,
      };
    } else if (detailKind === AHU_DETAIL_KINDS.MOTOR) {
      const make = motorForm.make.trim();
      const type = motorForm.type.trim();
      if (!make) return setErrorMessage('Make is required.');
      if (!type) return setErrorMessage('Type is required.');

      const rated = parseOptionalNumber(motorForm.ratedOutput, 'Rated Output');
      if (rated.error) return setErrorMessage(rated.error);
      const rpm = parseOptionalNumber(motorForm.rpm, 'RPM');
      if (rpm.error) return setErrorMessage(rpm.error);

      payload = {
        make,
        type,
        ratedOutput: rated.value,
        rpm: rpm.value,
        supplySize: motorForm.supplySize.trim(),
      };
    } else if (detailKind === AHU_DETAIL_KINDS.ELECTRIC_HEATER) {
      const type = heaterForm.type.trim();
      const make = heaterForm.make.trim();
      if (!type) return setErrorMessage('Type is required.');
      if (!make) return setErrorMessage('Make is required.');

      const rating = parseOptionalNumber(heaterForm.rating, 'Rating');
      if (rating.error) return setErrorMessage(rating.error);

      payload = {
        type,
        make,
        size: heaterForm.size.trim(),
        moc: heaterForm.moc.trim(),
        rating: rating.value,
      };
    } else if (detailKind === AHU_DETAIL_KINDS.FILTER) {
      if (!selectedFilterId) {
        return setErrorMessage(`Please select an active ${component.componentName} item from the Item Catalog.`);
      }
      const existingCatalogId = existingDetail?.catalogItem?._id
        ? String(existingDetail.catalogItem._id)
        : String(existingDetail?.catalogItem || '');
      const isChangingSelection = selectedFilterId !== existingCatalogId;

      if (isChangingSelection && selectedFilterMeta.itemDoc) {
        if (!isStrictFilterItemCompatible(selectedFilterMeta.itemDoc, componentCode)) {
          return setErrorMessage(
            `Selected filter item is not strictly compatible with ${component.componentName}.`
          );
        }
      }

      payload = {
        catalogItem: selectedFilterId,
      };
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

  const selectedCatalogDoc = selectedFilterMeta.itemDoc;

  return (
    <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            {component.componentName} — Technical Details
          </h3>
          <div className="text-[11px] font-mono text-slate-500 mt-0.5">{componentCode}</div>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge
            status={hasExistingDetail ? 'active' : 'pending'}
            label={hasExistingDetail ? 'Configured' : 'Pending Details'}
          />
          <StatusBadge status={assignment.status || 'active'} />
        </div>
      </div>

      {errorMessage && (
        <Alert type="danger" message={errorMessage} onClose={() => setErrorMessage('')} />
      )}
      {successMessage && (
        <Alert type="success" message={successMessage} onClose={() => setSuccessMessage('')} />
      )}

      {!canSubmit && (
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
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          <FormField label="Make" required>
            <Input
              value={blowerForm.make}
              onChange={(e) => setBlowerForm((p) => ({ ...p, make: e.target.value }))}
              placeholder="e.g. Nicotra Gebhardt"
              disabled={!canSubmit || submitting}
            />
          </FormField>
          <FormField label="Model" required>
            <Input
              value={blowerForm.model}
              onChange={(e) => setBlowerForm((p) => ({ ...p, model: e.target.value }))}
              placeholder="e.g. RDH 400"
              disabled={!canSubmit || submitting}
            />
          </FormField>
          <FormField label="Static Pressure">
            <Input
              type="number"
              step="any"
              min="0"
              value={blowerForm.staticPressure}
              onChange={(e) => setBlowerForm((p) => ({ ...p, staticPressure: e.target.value }))}
              placeholder="e.g. 45"
              disabled={!canSubmit || submitting}
            />
          </FormField>
          <FormField label="Efficiency (%)">
            <Input
              type="number"
              step="any"
              min="0"
              max="100"
              value={blowerForm.efficiency}
              onChange={(e) => setBlowerForm((p) => ({ ...p, efficiency: e.target.value }))}
              placeholder="0–100"
              disabled={!canSubmit || submitting}
            />
          </FormField>
          <FormField label="Capacity">
            <Input
              type="number"
              step="any"
              min="0"
              value={blowerForm.capacity}
              onChange={(e) => setBlowerForm((p) => ({ ...p, capacity: e.target.value }))}
              placeholder="e.g. 10000"
              disabled={!canSubmit || submitting}
            />
          </FormField>
        </div>
      )}

      {/* MOTOR / REGENERATION MOTOR */}
      {detailKind === AHU_DETAIL_KINDS.MOTOR && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          <FormField label="Make" required>
            <Input
              value={motorForm.make}
              onChange={(e) => setMotorForm((p) => ({ ...p, make: e.target.value }))}
              placeholder="e.g. ABB"
              disabled={!canSubmit || submitting}
            />
          </FormField>
          <FormField label="Type" required>
            <Input
              value={motorForm.type}
              onChange={(e) => setMotorForm((p) => ({ ...p, type: e.target.value }))}
              placeholder="e.g. TEFC IE3 Foot Mounted"
              disabled={!canSubmit || submitting}
            />
          </FormField>
          <FormField label="Rated Output">
            <Input
              type="number"
              step="any"
              min="0"
              value={motorForm.ratedOutput}
              onChange={(e) => setMotorForm((p) => ({ ...p, ratedOutput: e.target.value }))}
              placeholder="e.g. 5.5"
              disabled={!canSubmit || submitting}
            />
          </FormField>
          <FormField label="RPM">
            <Input
              type="number"
              step="any"
              min="0"
              value={motorForm.rpm}
              onChange={(e) => setMotorForm((p) => ({ ...p, rpm: e.target.value }))}
              placeholder="e.g. 1450"
              disabled={!canSubmit || submitting}
            />
          </FormField>
          <FormField label="Supply Size">
            <Input
              value={motorForm.supplySize}
              onChange={(e) => setMotorForm((p) => ({ ...p, supplySize: e.target.value }))}
              placeholder="e.g. 415V / 3Ph / 50Hz"
              disabled={!canSubmit || submitting}
            />
          </FormField>
        </div>
      )}

      {/* ELECTRIC HEATER */}
      {detailKind === AHU_DETAIL_KINDS.ELECTRIC_HEATER && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          <FormField label="Type" required>
            <Input
              value={heaterForm.type}
              onChange={(e) => setHeaterForm((p) => ({ ...p, type: e.target.value }))}
              placeholder="e.g. Finned Tubular"
              disabled={!canSubmit || submitting}
            />
          </FormField>
          <FormField label="Make" required>
            <Input
              value={heaterForm.make}
              onChange={(e) => setHeaterForm((p) => ({ ...p, make: e.target.value }))}
              placeholder="e.g. Heatwell"
              disabled={!canSubmit || submitting}
            />
          </FormField>
          <FormField label="Size">
            <Input
              value={heaterForm.size}
              onChange={(e) => setHeaterForm((p) => ({ ...p, size: e.target.value }))}
              placeholder="e.g. 600 x 600 mm"
              disabled={!canSubmit || submitting}
            />
          </FormField>
          <FormField label="MOC">
            <Input
              value={heaterForm.moc}
              onChange={(e) => setHeaterForm((p) => ({ ...p, moc: e.target.value }))}
              placeholder="e.g. SS 304"
              disabled={!canSubmit || submitting}
            />
          </FormField>
          <FormField label="Rating">
            <Input
              type="number"
              step="any"
              min="0"
              value={heaterForm.rating}
              onChange={(e) => setHeaterForm((p) => ({ ...p, rating: e.target.value }))}
              placeholder="e.g. 18"
              disabled={!canSubmit || submitting}
            />
          </FormField>
        </div>
      )}

      {/* FILTER CATALOG INTEGRATION (PRE_FILTER, FINE_FILTER, HEPA_FILTER) */}
      {detailKind === AHU_DETAIL_KINDS.FILTER && (
        <div className="space-y-3.5">
          {filterOptionsError && (
            <Alert type="danger" message={filterOptionsError} onClose={() => setFilterOptionsError('')} />
          )}
          <FormField
            label={`${component.componentName} Item (From Item Catalog)`}
            required
            helperText={`Showing only active Item Catalog records (productType: FILTER) classified for ${component.componentName}. Unclassified and inactive items are excluded.`}
          >
            <AsyncSelect
              key={`${componentCode}-${assignment._id}`}
              name="catalogItem"
              value={selectedFilterId}
              initialLabel={selectedFilterMeta.label}
              initialSecondaryLabel={selectedFilterMeta.secondaryLabel}
              loadOptions={loadFilterOptions}
              defaultOptions={true}
              required={true}
              disabled={!canSubmit || submitting}
              placeholder={`Search active ${component.componentName} catalog items...`}
              onChange={(e, selected) => {
                setSelectedFilterId(e.target.value || '');
                setSelectedFilterMeta({
                  label: selected?.label || '',
                  secondaryLabel: selected?.secondaryLabel || '',
                  itemDoc: selected?.rawItem || null,
                });
                if (errorMessage) setErrorMessage('');
              }}
            />
          </FormField>

          {selectedCatalogDoc && (
            <div className="bg-slate-50 border border-slate-200 rounded-md p-3.5 space-y-2.5">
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

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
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
                  <div className="text-[11px] text-slate-500">Dimensions (L×W×D)</div>
                  <div className="text-slate-800">
                    {selectedCatalogDoc.outerLength &&
                    selectedCatalogDoc.outerWidth &&
                    selectedCatalogDoc.outerDepth
                      ? `${selectedCatalogDoc.outerLength} × ${selectedCatalogDoc.outerWidth} × ${selectedCatalogDoc.outerDepth} mm`
                      : '—'}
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

      {canSubmit && (
        <div className="flex justify-end pt-2 border-t border-slate-100">
          <Button type="submit" variant="primary" icon={Save} loading={submitting}>
            {hasExistingDetail ? 'Update Technical Details' : 'Save Technical Details'}
          </Button>
        </div>
      )}
    </form>
  );
};

export default AhuTechnicalDetailForm;
