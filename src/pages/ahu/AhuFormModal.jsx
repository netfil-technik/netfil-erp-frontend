import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  useGetAhuMetaQuery,
  useCreateAhuMutation,
  useUpdateAhuMutation,
  useGetAhuComponentsQuery,
} from '../../features/ahu/ahuApi';
import { useGetUOMsQuery } from '../../features/masterData/masterDataApi';
import { useLazyGetItemsQuery } from '../../features/products/productsApi';
import { useAuth } from '../../context/AuthContext';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import Alert from '../../components/ui/Alert';
import { FormField, Input, Select, AsyncSelect } from '../../components/ui/FormField';
import {
  AHU_TYPE_OPTIONS,
  AHU_CONSTRUCTION_TYPE_OPTIONS,
  AHU_INSULATION_TYPE_OPTIONS,
  STANDARD_SKIN_SPEC_PRESETS,
  buildCoilTechnicalPayload,
  validateCoilTechnicalForm,
  hasDraftComponentDetailInput,
  validateAndBuildComponentDetailPayload,
  extractApiErrorMessage,
} from './ahuConstants';
import AhuCoilSection from './components/AhuCoilSection';
import AhuConfigurationModal from './components/AhuConfigurationModal';
import { RotateCcw, ArrowRight } from 'lucide-react';

const toSkinFormState = (spec, fallback) => {
  const source = spec || fallback;
  return {
    thickness: source?.thickness !== undefined && source?.thickness !== null ? String(source.thickness) : '',
    thicknessUnit: source?.thicknessUnit || 'mm',
    material: source?.material || '',
    finish: source?.finish || '',
    label: source?.label || '',
  };
};

const buildSkinPayload = (skinState) => {
  const thicknessNum = Number(skinState.thickness);
  const unit = (skinState.thicknessUnit || 'mm').trim() || 'mm';
  const material = (skinState.material || '').trim();
  const finish = (skinState.finish || '').trim();
  const explicitLabel = (skinState.label || '').trim();

  return {
    thickness: thicknessNum,
    thicknessUnit: unit,
    material,
    finish,
    label: explicitLabel || `${thicknessNum} ${unit} ${material}`,
  };
};

const validateSkinSpecState = (skinState, sectionLabel) => {
  if (skinState.thickness === '' || skinState.thickness === null || skinState.thickness === undefined) {
    return `${sectionLabel} thickness is required.`;
  }
  const thicknessNum = Number(skinState.thickness);
  if (!Number.isFinite(thicknessNum) || thicknessNum <= 0) {
    return `${sectionLabel} thickness must be greater than 0.`;
  }
  if (!String(skinState.material || '').trim()) {
    return `${sectionLabel} material is required.`;
  }
  return null;
};

const parseOptionalNumericInput = (raw, label) => {
  const trimmed = String(raw ?? '').trim();
  if (trimmed === '') return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || Number.isNaN(num)) {
    return { error: `${label} must be a valid number.` };
  }
  if (num < 0) {
    return { error: `${label} cannot be negative.` };
  }
  return { value: num };
};

const AhuFormModal = ({ ahu, isOpen, onClose, onSuccess }) => {
  const isEditMode = Boolean(ahu?._id);
  const { hasPermission } = useAuth();
  const canViewUoms = hasPermission('UOM_VIEW');
  const canViewItems = hasPermission('ITEM_VIEW');
  const canManageCoils = isEditMode ? hasPermission('AHU_EDIT') : true;

  const { data: metaData } = useGetAhuMetaQuery(undefined, { skip: !isOpen });
  const { data: uomsData, error: uomError } = useGetUOMsQuery(undefined, {
    skip: !isOpen || !canViewUoms,
  });
  const { data: componentsData, isLoading: componentsLoading } = useGetAhuComponentsQuery(
    { isActive: 'true', limit: 100, sortBy: 'code_asc' },
    { skip: !isOpen || isEditMode }
  );

  const [triggerGetItems] = useLazyGetItemsQuery();
  const [createAhuMutation] = useCreateAhuMutation();
  const [updateAhuMutation] = useUpdateAhuMutation();

  const ahuTypeOptions = metaData?.meta?.ahuTypes || AHU_TYPE_OPTIONS;
  const constructionTypeOptions = metaData?.meta?.constructionTypes || AHU_CONSTRUCTION_TYPE_OPTIONS;
  const insulationTypeOptions = metaData?.meta?.insulationTypes || AHU_INSULATION_TYPE_OPTIONS;
  const standardPresets = metaData?.meta?.standardSkinSpecifications || STANDARD_SKIN_SPEC_PRESETS;

  const activeComponents = useMemo(() => componentsData?.components || [], [componentsData]);

  const uomOptions = useMemo(() => {
    const list = uomsData?.uoms || [];
    const currentUomObj = ahu?.uom && typeof ahu.uom === 'object' ? ahu.uom : null;
    const activeList = list.filter((u) => u.status === 'active');

    if (
      isEditMode &&
      currentUomObj?._id &&
      !activeList.some((u) => String(u._id) === String(currentUomObj._id))
    ) {
      return [currentUomObj, ...activeList];
    }
    return activeList;
  }, [uomsData, ahu, isEditMode]);

  const [formData, setFormData] = useState({
    name: '',
    ahuType: 'AHU',
    uom: '',
    constructionType: 'DOUBLE_SKIN',
    insulationType: 'ROCKWOOL',
    cfm: '',
    cmh: '',
    staticPressure: '',
    catalogItem: '',
    isActive: true,
  });

  const [outerSkin, setOuterSkin] = useState(() =>
    toSkinFormState(null, STANDARD_SKIN_SPEC_PRESETS.DOUBLE_SKIN.outerSkinSpecification)
  );
  const [innerSkin, setInnerSkin] = useState(() =>
    toSkinFormState(null, STANDARD_SKIN_SPEC_PRESETS.DOUBLE_SKIN.innerSkinSpecification)
  );
  const [singleSkin, setSingleSkin] = useState(() =>
    toSkinFormState(null, STANDARD_SKIN_SPEC_PRESETS.SINGLE_SKIN.singleSkinSpecification)
  );

  const [createStep, setCreateStep] = useState(1);
  const [selectedComponentIds, setSelectedComponentIds] = useState([]);
  const [draftComponentDetails, setDraftComponentDetails] = useState({});
  const [activeDetailComponentId, setActiveDetailComponentId] = useState('');
  const [draftCoils, setDraftCoils] = useState([]);
  const [catalogItemMeta, setCatalogItemMeta] = useState({ label: '', secondaryLabel: '' });
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    if (!isOpen || isEditMode) {
      setCreateStep(1);
    }
  }, [isOpen, isEditMode, ahu?._id]);

  useEffect(() => {
    if (!isOpen) return;

    if (ahu) {
      const construction = ahu.constructionType || 'DOUBLE_SKIN';
      const uomId = ahu.uom?._id ? String(ahu.uom._id) : String(ahu.uom || '');
      const catalogObj = ahu.catalogItem && typeof ahu.catalogItem === 'object' ? ahu.catalogItem : null;
      const catalogId = catalogObj?._id ? String(catalogObj._id) : String(ahu.catalogItem || '');

      setFormData({
        name: ahu.name || '',
        ahuType: ahu.ahuType || 'AHU',
        uom: uomId,
        constructionType: construction,
        insulationType: ahu.insulationType || 'ROCKWOOL',
        cfm: ahu.cfm !== null && ahu.cfm !== undefined ? String(ahu.cfm) : '',
        cmh: ahu.cmh !== null && ahu.cmh !== undefined ? String(ahu.cmh) : '',
        staticPressure:
          ahu.staticPressure !== null && ahu.staticPressure !== undefined ? String(ahu.staticPressure) : '',
        catalogItem: catalogId,
        isActive: ahu.isActive !== undefined ? Boolean(ahu.isActive) : true,
      });

      setOuterSkin(
        toSkinFormState(
          ahu.outerSkinSpecification,
          standardPresets?.DOUBLE_SKIN?.outerSkinSpecification ||
            STANDARD_SKIN_SPEC_PRESETS.DOUBLE_SKIN.outerSkinSpecification
        )
      );
      setInnerSkin(
        toSkinFormState(
          ahu.innerSkinSpecification,
          standardPresets?.DOUBLE_SKIN?.innerSkinSpecification ||
            STANDARD_SKIN_SPEC_PRESETS.DOUBLE_SKIN.innerSkinSpecification
        )
      );
      setSingleSkin(
        toSkinFormState(
          ahu.singleSkinSpecification,
          standardPresets?.SINGLE_SKIN?.singleSkinSpecification ||
            STANDARD_SKIN_SPEC_PRESETS.SINGLE_SKIN.singleSkinSpecification
        )
      );

      if (catalogObj) {
        setCatalogItemMeta({
          label: catalogObj.itemCode ? `${catalogObj.itemCode} — ${catalogObj.itemName}` : catalogObj.itemName || '',
          secondaryLabel: catalogObj.status === 'inactive' ? 'Inactive Item' : 'Product Type: AHU',
        });
      } else {
        setCatalogItemMeta({ label: '', secondaryLabel: '' });
      }
      setSelectedComponentIds([]);
      setDraftComponentDetails({});
      setActiveDetailComponentId('');
      setDraftCoils([]);
    } else {
      setFormData({
        name: '',
        ahuType: 'AHU',
        uom: '',
        constructionType: 'DOUBLE_SKIN',
        insulationType: 'ROCKWOOL',
        cfm: '',
        cmh: '',
        staticPressure: '',
        catalogItem: '',
        isActive: true,
      });
      setOuterSkin(
        toSkinFormState(
          null,
          standardPresets?.DOUBLE_SKIN?.outerSkinSpecification ||
            STANDARD_SKIN_SPEC_PRESETS.DOUBLE_SKIN.outerSkinSpecification
        )
      );
      setInnerSkin(
        toSkinFormState(
          null,
          standardPresets?.DOUBLE_SKIN?.innerSkinSpecification ||
            STANDARD_SKIN_SPEC_PRESETS.DOUBLE_SKIN.innerSkinSpecification
        )
      );
      setSingleSkin(
        toSkinFormState(
          null,
          standardPresets?.SINGLE_SKIN?.singleSkinSpecification ||
            STANDARD_SKIN_SPEC_PRESETS.SINGLE_SKIN.singleSkinSpecification
        )
      );
      setSelectedComponentIds([]);
      setDraftComponentDetails({});
      setActiveDetailComponentId('');
      setDraftCoils([]);
      setCatalogItemMeta({ label: '', secondaryLabel: '' });
    }
    setErrorMessage('');
  }, [isOpen, ahu, standardPresets]);

  const loadAhuCatalogOptions = useCallback(
    async (inputValue) => {
      if (!canViewItems) return [];
      try {
        const res = await triggerGetItems({
          productType: 'AHU',
          status: 'active',
          search: String(inputValue || '').trim() || undefined,
          limit: 25,
          typeFilter: 'MASTER',
        }).unwrap();
        const items = (res?.items || []).filter(
          (item) => item.productType === 'AHU' && item.status === 'active'
        );
        return items.map((item) => ({
          value: String(item._id),
          label: item.itemCode ? `${item.itemCode} — ${item.itemName}` : item.itemName,
          secondaryLabel: item.inventoryUom?.uomCode
            ? `UOM: ${item.inventoryUom.uomCode}`
            : 'Product Type: AHU',
        }));
      } catch {
        return [];
      }
    },
    [canViewItems, triggerGetItems]
  );

  if (!isOpen) return null;

  const handleFieldChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errorMessage) setErrorMessage('');
  };

  const handleConstructionChange = (e) => {
    const nextConstruction = e.target.value;
    setFormData((prev) => ({ ...prev, constructionType: nextConstruction }));
    if (nextConstruction === 'DOUBLE_SKIN') {
      if (!outerSkin.material || !outerSkin.thickness) {
        setOuterSkin(
          toSkinFormState(
            null,
            standardPresets?.DOUBLE_SKIN?.outerSkinSpecification ||
              STANDARD_SKIN_SPEC_PRESETS.DOUBLE_SKIN.outerSkinSpecification
          )
        );
      }
      if (!innerSkin.material || !innerSkin.thickness) {
        setInnerSkin(
          toSkinFormState(
            null,
            standardPresets?.DOUBLE_SKIN?.innerSkinSpecification ||
              STANDARD_SKIN_SPEC_PRESETS.DOUBLE_SKIN.innerSkinSpecification
          )
        );
      }
    } else if (nextConstruction === 'SINGLE_SKIN') {
      if (!singleSkin.material || !singleSkin.thickness) {
        setSingleSkin(
          toSkinFormState(
            null,
            standardPresets?.SINGLE_SKIN?.singleSkinSpecification ||
              STANDARD_SKIN_SPEC_PRESETS.SINGLE_SKIN.singleSkinSpecification
          )
        );
      }
    }
    if (errorMessage) setErrorMessage('');
  };

  const handleResetSkinPresets = () => {
    if (formData.constructionType === 'DOUBLE_SKIN') {
      setOuterSkin(
        toSkinFormState(
          null,
          standardPresets?.DOUBLE_SKIN?.outerSkinSpecification ||
            STANDARD_SKIN_SPEC_PRESETS.DOUBLE_SKIN.outerSkinSpecification
        )
      );
      setInnerSkin(
        toSkinFormState(
          null,
          standardPresets?.DOUBLE_SKIN?.innerSkinSpecification ||
            STANDARD_SKIN_SPEC_PRESETS.DOUBLE_SKIN.innerSkinSpecification
        )
      );
    } else {
      setSingleSkin(
        toSkinFormState(
          null,
          standardPresets?.SINGLE_SKIN?.singleSkinSpecification ||
            STANDARD_SKIN_SPEC_PRESETS.SINGLE_SKIN.singleSkinSpecification
        )
      );
    }
  };

  const toggleInitialComponent = (componentId) => {
    const cid = String(componentId);
    setSelectedComponentIds((prev) => {
      const exists = prev.includes(cid);
      const next = exists ? prev.filter((id) => id !== cid) : [...prev, cid];
      if (!exists) {
        setActiveDetailComponentId(cid);
      } else if (activeDetailComponentId === cid) {
        setActiveDetailComponentId(next[0] || '');
      }
      return next;
    });
    if (errorMessage) setErrorMessage('');
  };

  const handleDraftComponentDetailChange = (componentId, nextDraft) => {
    const cid = String(componentId);
    setDraftComponentDetails((prev) => {
      if (!nextDraft) {
        const copy = { ...prev };
        delete copy[cid];
        return copy;
      }
      return { ...prev, [cid]: nextDraft };
    });
    if (errorMessage) setErrorMessage('');
  };

  const handleClearDraftComponentDetail = (componentId) => {
    handleDraftComponentDetailChange(componentId, null);
  };

  const handleSkinChange = (setter, field, value) => {
    setter((prev) => {
      const next = { ...prev, [field]: value };
      if (field === 'thickness' || field === 'thicknessUnit' || field === 'material') {
        const t = field === 'thickness' ? value : next.thickness;
        const u = (field === 'thicknessUnit' ? value : next.thicknessUnit) || 'mm';
        const m = field === 'material' ? value : next.material;
        next.label = t && m ? `${String(t).trim()} ${String(u).trim()} ${String(m).trim()}` : '';
      }
      return next;
    });
    if (errorMessage) setErrorMessage('');
  };

  const validateAndBuildBasePayload = () => {
    const cleanedName = String(formData.name || '').trim().replace(/\s+/g, ' ');
    if (!cleanedName) {
      return { error: 'AHU Name is required.' };
    }
    if (!formData.ahuType) {
      return { error: 'AHU Type is required.' };
    }
    if (!formData.uom) {
      return { error: 'UOM is required.' };
    }
    if (!formData.constructionType) {
      return { error: 'Construction Type is required.' };
    }
    if (!formData.insulationType) {
      return { error: 'Insulation Type is required.' };
    }

    if (formData.constructionType === 'DOUBLE_SKIN') {
      const outerErr = validateSkinSpecState(outerSkin, 'Outer Skin');
      if (outerErr) {
        return { error: outerErr };
      }
      const innerErr = validateSkinSpecState(innerSkin, 'Inner Skin');
      if (innerErr) {
        return { error: innerErr };
      }
    } else {
      const singleErr = validateSkinSpecState(singleSkin, 'Single Skin');
      if (singleErr) {
        return { error: singleErr };
      }
    }

    const cfmParsed = parseOptionalNumericInput(formData.cfm, 'CFM');
    if (cfmParsed?.error) {
      return { error: cfmParsed.error };
    }
    const cmhParsed = parseOptionalNumericInput(formData.cmh, 'CMH');
    if (cmhParsed?.error) {
      return { error: cmhParsed.error };
    }
    const spParsed = parseOptionalNumericInput(formData.staticPressure, 'Static Pressure');
    if (spParsed?.error) {
      return { error: spParsed.error };
    }

    return {
      payload: {
        name: cleanedName,
        ahuType: formData.ahuType,
        uom: formData.uom,
        constructionType: formData.constructionType,
        insulationType: formData.insulationType,
        cfm: cfmParsed === null ? null : cfmParsed.value,
        cmh: cmhParsed === null ? null : cmhParsed.value,
        staticPressure: spParsed === null ? null : spParsed.value,
        catalogItem: formData.catalogItem || null,
        isActive: Boolean(formData.isActive),
        ...(formData.constructionType === 'DOUBLE_SKIN'
          ? {
              outerSkinSpecification: buildSkinPayload(outerSkin),
              innerSkinSpecification: buildSkinPayload(innerSkin),
              singleSkinSpecification: null,
            }
          : {
              outerSkinSpecification: null,
              innerSkinSpecification: null,
              singleSkinSpecification: buildSkinPayload(singleSkin),
            }),
      },
    };
  };

  const handleNextStep = (e) => {
    if (e) e.preventDefault();
    setErrorMessage('');
    const { error } = validateAndBuildBasePayload();
    if (error) {
      setErrorMessage(error);
      return;
    }
    setCreateStep(2);
  };

  const handleBackStep = () => {
    if (submitting) return;
    setErrorMessage('');
    setCreateStep(1);
  };

  const handleSubmit = async (e, openDetailAfter = false) => {
    if (e) e.preventDefault();
    if (submitting) return;
    setErrorMessage('');

    const { error, payload } = validateAndBuildBasePayload();
    if (error) {
      setErrorMessage(error);
      return;
    }

    if (!isEditMode && selectedComponentIds.length > 0) {
      payload.componentIds = selectedComponentIds;

      const componentDetailsPayload = [];
      for (const cid of selectedComponentIds) {
        const compDoc = activeComponents.find((c) => String(c._id) === String(cid));
        const draftState = draftComponentDetails[cid];
        if (!compDoc || !hasDraftComponentDetailInput(compDoc.componentCode, draftState)) {
          continue;
        }
        const { error: detailErr, payload: detailPayload } = validateAndBuildComponentDetailPayload({
          componentCode: compDoc.componentCode,
          componentName: compDoc.componentName,
          draftState,
        });
        if (detailErr) {
          setActiveDetailComponentId(cid);
          setErrorMessage(`${compDoc.componentName}: ${detailErr}`);
          return;
        }
        componentDetailsPayload.push({
          componentId: cid,
          ...detailPayload,
        });
      }

      if (componentDetailsPayload.length > 0) {
        payload.componentDetails = componentDetailsPayload;
      }
    }

    if (!isEditMode && draftCoils.length > 0) {
      for (const entry of draftCoils) {
        const coilErr = validateCoilTechnicalForm(entry.technicalValues);
        if (coilErr) {
          setErrorMessage(coilErr);
          return;
        }
      }
      payload.coilAssignments = draftCoils.map((entry) => ({
        coilTypeId: entry.coilTypeId,
        ...buildCoilTechnicalPayload(entry.technicalValues),
      }));
    }

    setSubmitting(true);
    try {
      let res;
      if (isEditMode) {
        res = await updateAhuMutation({ id: ahu._id, ...payload }).unwrap();
      } else {
        res = await createAhuMutation(payload).unwrap();
      }
      if (onSuccess) {
        onSuccess(
          res?.ahu || null,
          isEditMode ? 'AHU updated successfully.' : 'AHU created successfully.',
          openDetailAfter
        );
      }
      onClose();
    } catch (err) {
      setErrorMessage(extractApiErrorMessage(err, 'Failed to save AHU record.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (!isEditMode && createStep === 2) {
    return (
      <AhuConfigurationModal
        isOpen={isOpen}
        ahuName={String(formData.name || '').trim().replace(/\s+/g, ' ')}
        activeComponents={activeComponents}
        componentsLoading={componentsLoading}
        selectedComponentIds={selectedComponentIds}
        onToggleComponent={toggleInitialComponent}
        draftComponentDetails={draftComponentDetails}
        activeDetailComponentId={activeDetailComponentId}
        onSelectDetailComponent={setActiveDetailComponentId}
        onDraftComponentDetailChange={handleDraftComponentDetailChange}
        onClearDraftComponentDetail={handleClearDraftComponentDetail}
        draftCoils={draftCoils}
        onDraftCoilsChange={setDraftCoils}
        submitting={submitting}
        errorMessage={errorMessage}
        onClearError={() => setErrorMessage('')}
        onBack={handleBackStep}
        onClose={onClose}
        onSubmit={() => handleSubmit(null, false)}
      />
    );
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditMode ? `Edit AHU — ${ahu.name}` : 'Create AHU'}
      size="xl"
      footer={
        <div className="flex items-center justify-end gap-2 w-full">
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          {isEditMode ? (
            <Button variant="primary" onClick={(e) => handleSubmit(e, false)} loading={submitting}>
              Update AHU
            </Button>
          ) : (
            <Button
              type="button"
              variant="primary"
              icon={ArrowRight}
              iconPosition="right"
              onClick={handleNextStep}
              disabled={submitting}
            >
              Next
            </Button>
          )}
        </div>
      }
    >
      <form onSubmit={isEditMode ? (e) => handleSubmit(e, false) : handleNextStep} className="space-y-4">
        {errorMessage && (
          <Alert type="danger" message={errorMessage} onClose={() => setErrorMessage('')} />
        )}

        {!canViewUoms && (
          <Alert
            type="warning"
            message="UOM_VIEW permission is required to load the UOM master list. Existing AHU UOM is preserved on edit."
          />
        )}

        {uomError && (
          <Alert
            type="warning"
            message={extractApiErrorMessage(uomError, 'Unable to load UOM options.')}
          />
        )}

        {/* Basic Identity & Classifications */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <FormField label="AHU Name" required className="sm:col-span-2">
            <Input
              name="name"
              value={formData.name}
              onChange={handleFieldChange}
              placeholder="e.g. Cleanroom Supply AHU 10000 CFM"
              disabled={submitting}
              autoFocus
            />
          </FormField>

          <FormField label="AHU Type" required>
            <Select
              name="ahuType"
              value={formData.ahuType}
              onChange={handleFieldChange}
              disabled={submitting}
              required
            >
              {ahuTypeOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>
          </FormField>

          <FormField label="Unit of Measure (UOM)" required>
            <Select
              name="uom"
              value={formData.uom}
              onChange={handleFieldChange}
              disabled={submitting || (!canViewUoms && !isEditMode)}
              required
            >
              <option value="">Select active UOM...</option>
              {uomOptions.map((u) => (
                <option key={u._id} value={u._id} disabled={u.status !== 'active'}>
                  {u.uomCode} — {u.uomName}
                  {u.status !== 'active' ? ' (Inactive)' : ''}
                </option>
              ))}
            </Select>
          </FormField>

          <FormField label="Construction Type" required>
            <Select
              name="constructionType"
              value={formData.constructionType}
              onChange={handleConstructionChange}
              disabled={submitting}
              required
            >
              {constructionTypeOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>
          </FormField>

          <FormField label="Insulation Type" required>
            <Select
              name="insulationType"
              value={formData.insulationType}
              onChange={handleFieldChange}
              disabled={submitting}
              required
            >
              {insulationTypeOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>
          </FormField>
        </div>

        {/* Construction Skin Specifications */}
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                {formData.constructionType === 'DOUBLE_SKIN'
                  ? 'Double Skin Specifications'
                  : 'Single Skin Specification'}
              </h4>
              <p className="text-[11px] text-slate-500">
                {formData.constructionType === 'DOUBLE_SKIN'
                  ? 'Standard preset: Outer 0.8 mm GI PP, Inner 0.8 mm SS 304'
                  : 'Standard preset: 3 mm SS 304'}
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              icon={RotateCcw}
              onClick={handleResetSkinPresets}
              disabled={submitting}
            >
              Reset Preset
            </Button>
          </div>

          {formData.constructionType === 'DOUBLE_SKIN' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* Outer Skin */}
              <div className="bg-white border border-slate-200 rounded-md p-3 space-y-2.5">
                <div className="text-xs font-semibold text-slate-700">Outer Skin Specification</div>
                <div className="grid grid-cols-2 gap-2">
                  <FormField label="Thickness" required>
                    <Input
                      type="number"
                      step="any"
                      min="0.01"
                      value={outerSkin.thickness}
                      onChange={(e) => handleSkinChange(setOuterSkin, 'thickness', e.target.value)}
                      disabled={submitting}
                    />
                  </FormField>
                  <FormField label="Unit">
                    <Input
                      value={outerSkin.thicknessUnit}
                      onChange={(e) => handleSkinChange(setOuterSkin, 'thicknessUnit', e.target.value)}
                      placeholder="mm"
                      disabled={submitting}
                    />
                  </FormField>
                  <FormField label="Material" required className="col-span-2">
                    <Input
                      value={outerSkin.material}
                      onChange={(e) => handleSkinChange(setOuterSkin, 'material', e.target.value)}
                      placeholder="e.g. GI PP"
                      disabled={submitting}
                    />
                  </FormField>
                  <FormField label="Finish (Optional)" className="col-span-2">
                    <Input
                      value={outerSkin.finish}
                      onChange={(e) => handleSkinChange(setOuterSkin, 'finish', e.target.value)}
                      placeholder="e.g. Powder Coated"
                      disabled={submitting}
                    />
                  </FormField>
                </div>
              </div>

              {/* Inner Skin */}
              <div className="bg-white border border-slate-200 rounded-md p-3 space-y-2.5">
                <div className="text-xs font-semibold text-slate-700">Inner Skin Specification</div>
                <div className="grid grid-cols-2 gap-2">
                  <FormField label="Thickness" required>
                    <Input
                      type="number"
                      step="any"
                      min="0.01"
                      value={innerSkin.thickness}
                      onChange={(e) => handleSkinChange(setInnerSkin, 'thickness', e.target.value)}
                      disabled={submitting}
                    />
                  </FormField>
                  <FormField label="Unit">
                    <Input
                      value={innerSkin.thicknessUnit}
                      onChange={(e) => handleSkinChange(setInnerSkin, 'thicknessUnit', e.target.value)}
                      placeholder="mm"
                      disabled={submitting}
                    />
                  </FormField>
                  <FormField label="Material" required className="col-span-2">
                    <Input
                      value={innerSkin.material}
                      onChange={(e) => handleSkinChange(setInnerSkin, 'material', e.target.value)}
                      placeholder="e.g. SS 304"
                      disabled={submitting}
                    />
                  </FormField>
                  <FormField label="Finish (Optional)" className="col-span-2">
                    <Input
                      value={innerSkin.finish}
                      onChange={(e) => handleSkinChange(setInnerSkin, 'finish', e.target.value)}
                      placeholder="e.g. Matte"
                      disabled={submitting}
                    />
                  </FormField>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-md p-3 grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <FormField label="Thickness" required>
                <Input
                  type="number"
                  step="any"
                  min="0.01"
                  value={singleSkin.thickness}
                  onChange={(e) => handleSkinChange(setSingleSkin, 'thickness', e.target.value)}
                  disabled={submitting}
                />
              </FormField>
              <FormField label="Unit">
                <Input
                  value={singleSkin.thicknessUnit}
                  onChange={(e) => handleSkinChange(setSingleSkin, 'thicknessUnit', e.target.value)}
                  placeholder="mm"
                  disabled={submitting}
                />
              </FormField>
              <FormField label="Material" required>
                <Input
                  value={singleSkin.material}
                  onChange={(e) => handleSkinChange(setSingleSkin, 'material', e.target.value)}
                  placeholder="e.g. SS 304"
                  disabled={submitting}
                />
              </FormField>
              <FormField label="Finish (Optional)">
                <Input
                  value={singleSkin.finish}
                  onChange={(e) => handleSkinChange(setSingleSkin, 'finish', e.target.value)}
                  placeholder="Optional"
                  disabled={submitting}
                />
              </FormField>
            </div>
          )}
        </div>

        {/* Performance & Optional Catalog Link */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <FormField label="CFM">
            <Input
              type="number"
              name="cfm"
              step="any"
              min="0"
              value={formData.cfm}
              onChange={handleFieldChange}
              placeholder="e.g. 10000"
              disabled={submitting}
            />
          </FormField>

          <FormField label="CMH">
            <Input
              type="number"
              name="cmh"
              step="any"
              min="0"
              value={formData.cmh}
              onChange={handleFieldChange}
              placeholder="e.g. 17000"
              disabled={submitting}
            />
          </FormField>

          <FormField label="Static Pressure">
            <Input
              type="number"
              name="staticPressure"
              step="any"
              min="0"
              value={formData.staticPressure}
              onChange={handleFieldChange}
              placeholder="e.g. 50"
              disabled={submitting}
            />
          </FormField>

          <FormField
            label="Catalog Item (Optional)"
            className="sm:col-span-2"
            helperText={
              canViewItems
                ? 'Optional: select an existing AHU Item Catalog record to reuse, or leave blank to automatically create & link one in Items Catalog.'
                : 'Leave blank to automatically register & link a new AHU record in Items Catalog (requires ITEM_VIEW to browse existing items).'
            }
          >
            <AsyncSelect
              name="catalogItem"
              value={formData.catalogItem}
              initialLabel={catalogItemMeta.label}
              initialSecondaryLabel={catalogItemMeta.secondaryLabel}
              loadOptions={loadAhuCatalogOptions}
              defaultOptions={canViewItems}
              disabled={submitting || !canViewItems}
              placeholder={canViewItems ? 'Search AHU catalog items (or leave blank to auto-create)...' : 'Auto-created on save'}
              onChange={(e, selected) => {
                setFormData((prev) => ({ ...prev, catalogItem: e.target.value || '' }));
                setCatalogItemMeta({
                  label: selected?.label || '',
                  secondaryLabel: selected?.secondaryLabel || '',
                });
              }}
            />
          </FormField>

          <FormField label="Status" required>
            <Select
              name="isActive"
              value={formData.isActive ? 'active' : 'inactive'}
              onChange={(e) =>
                setFormData((prev) => ({ ...prev, isActive: e.target.value === 'active' }))
              }
              disabled={submitting}
              required
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </Select>
          </FormField>
        </div>

        {/* Coil Configuration on Edit (Persisted) */}
        {isEditMode && (
          <AhuCoilSection
            mode="persisted"
            ahuId={ahu._id}
            initialCoils={ahu?.coilAssignments || []}
            canEditCoils={canManageCoils}
            isActive={isOpen}
            disabled={submitting}
            compact
            onSuccess={(msg) => {
              if (onSuccess) onSuccess(ahu, msg, false);
            }}
          />
        )}
      </form>
    </Modal>
  );
};

export default AhuFormModal;
