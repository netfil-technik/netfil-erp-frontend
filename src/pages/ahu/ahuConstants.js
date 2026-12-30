/**
 * Canonical AHU frontend constants, label formatters, and schema helpers.
 * Mirrors backend model definitions in src/model/ahu/ahuConstants.js and AhuComponentDetail.js.
 */

export const AHU_TYPE_OPTIONS = [
  { value: 'PROCESS_AHU', label: 'Process AHU' },
  { value: 'DESICCANT_AHU', label: 'Desiccant AHU' },
  { value: 'AHU', label: 'AHU' },
];

export const AHU_CONSTRUCTION_TYPE_OPTIONS = [
  { value: 'DOUBLE_SKIN', label: 'Double Skin' },
  { value: 'SINGLE_SKIN', label: 'Single Skin' },
];

export const AHU_INSULATION_TYPE_OPTIONS = [
  { value: 'ROCKWOOL', label: 'Rockwool' },
  { value: 'PUFF_FILLED', label: 'Puff Filled' },
];

export const STANDARD_SKIN_SPEC_PRESETS = {
  DOUBLE_SKIN: {
    outerSkinSpecification: {
      thickness: '0.8',
      thicknessUnit: 'mm',
      material: 'GI PP',
      finish: '',
      label: '0.8 mm GI PP',
    },
    innerSkinSpecification: {
      thickness: '0.8',
      thicknessUnit: 'mm',
      material: 'SS 304',
      finish: '',
      label: '0.8 mm SS 304',
    },
  },
  SINGLE_SKIN: {
    singleSkinSpecification: {
      thickness: '3',
      thicknessUnit: 'mm',
      material: 'SS 304',
      finish: '',
      label: '3 mm SS 304',
    },
  },
};

export const AHU_DETAIL_KINDS = {
  BLOWER: 'BLOWER_DETAIL',
  MOTOR: 'MOTOR_DETAIL',
  ELECTRIC_HEATER: 'ELECTRIC_HEATER_DETAIL',
  FILTER: 'FILTER_DETAIL',
};

export const COMPONENT_CODE_TO_DETAIL_KIND = {
  BLOWER: AHU_DETAIL_KINDS.BLOWER,
  REGENERATION_BLOWER: AHU_DETAIL_KINDS.BLOWER,
  MOTOR: AHU_DETAIL_KINDS.MOTOR,
  REGENERATION_MOTOR: AHU_DETAIL_KINDS.MOTOR,
  ELECTRIC_HEATER: AHU_DETAIL_KINDS.ELECTRIC_HEATER,
  PRE_FILTER: AHU_DETAIL_KINDS.FILTER,
  FINE_FILTER: AHU_DETAIL_KINDS.FILTER,
  HEPA_FILTER: AHU_DETAIL_KINDS.FILTER,
};

export const AHU_FILTER_COMPONENT_CODES = ['PRE_FILTER', 'FINE_FILTER', 'HEPA_FILTER'];

export const FILTER_STAGE_LABELS = {
  PRE_FILTER: 'Pre Filter',
  FINE_FILTER: 'Fine Filter',
  HEPA_FILTER: 'HEPA Filter',
  ULPA: 'ULPA Filter',
  PRE_OR_FINE: 'Pre / Fine Filter',
  UNCLASSIFIED: 'Unclassified Filter',
};

export function getOptionLabel(options, value) {
  const found = (options || []).find((opt) => opt.value === value);
  return found ? found.label : value || '—';
}

export function formatSkinSpecLabel(spec) {
  if (!spec) return '—';
  if (spec.label) return spec.label;
  const parts = [
    spec.thickness !== undefined && spec.thickness !== null ? `${spec.thickness}` : '',
    spec.thicknessUnit || 'mm',
    spec.material || '',
    spec.finish || '',
  ].filter(Boolean);
  return parts.join(' ') || '—';
}

export function getDetailKindForComponentCode(componentCode) {
  const normalized = String(componentCode || '').trim().toUpperCase();
  return COMPONENT_CODE_TO_DETAIL_KIND[normalized] || null;
}

export function isFilterComponentCode(componentCode) {
  const normalized = String(componentCode || '').trim().toUpperCase();
  return AHU_FILTER_COMPONENT_CODES.includes(normalized);
}

/**
 * Checks strict filter classification compatibility on the client side.
 * Rejects unclassified, inactive, non-FILTER, and cross-stage mismatches.
 */
export function isStrictFilterItemCompatible(item, targetComponentCode) {
  if (!item || item.productType !== 'FILTER' || item.status !== 'active') {
    return false;
  }
  const target = String(targetComponentCode || '').trim().toUpperCase();
  if (!AHU_FILTER_COMPONENT_CODES.includes(target)) {
    return false;
  }

  const category = String(item.resolvedFilterCategory || '').trim().toUpperCase();
  if (!category || category === 'UNCLASSIFIED') {
    return false;
  }
  if (category === target) {
    return true;
  }
  if (category === 'PRE_OR_FINE' && (target === 'PRE_FILTER' || target === 'FINE_FILTER')) {
    return true;
  }
  return false;
}

export function extractApiErrorMessage(err, fallback = 'An unexpected error occurred.') {
  if (!err) return fallback;
  if (err.status === 403) {
    return err?.data?.message || 'Access denied. You do not have permission to perform this action.';
  }
  if (err.status === 401) {
    return err?.data?.message || 'Session expired. Please sign in again.';
  }
  return err?.data?.message || err?.response?.data?.message || err?.message || fallback;
}

// --- AHU Coil Constants & Helpers (Independent from Components & Standalone Item COIL) ---

export const AHU_COIL_CATEGORY_OPTIONS = [
  { value: 'CHW', label: 'CHW Coil' },
  { value: 'BRINE', label: 'Brine Coil' },
  { value: 'STEAM', label: 'Steam Coil', hasSubtypes: true },
  { value: 'HOT_WATER', label: 'Hot Water Coil' },
  { value: 'PRE_HEATER_STEAM', label: 'Pre Heater Steam Coil' },
  { value: 'DE_FREEZE', label: 'De-Freeze Coil' },
  { value: 'THERMIC_FLUID', label: 'Thermic Fluid Coil' },
];

export const AHU_STEAM_COIL_SUBTYPES = [
  { value: 'STEAM', label: 'Steam Coil' },
  { value: 'WIRE_WOUND_STEAM', label: 'Wire Wound Steam Coil' },
];

export const AHU_COIL_DISPLAY_LABELS = {
  CHW: 'CHW Coil',
  BRINE: 'Brine Coil',
  STEAM: 'Steam Coil',
  WIRE_WOUND_STEAM: 'Wire Wound Steam Coil',
  HOT_WATER: 'Hot Water Coil',
  PRE_HEATER_STEAM: 'Pre Heater Steam Coil',
  DE_FREEZE: 'De-Freeze Coil',
  THERMIC_FLUID: 'Thermic Fluid Coil',
};

export const AHU_COIL_DEFAULT_TECHNICAL_TYPES = {
  CHW: 'CHW COIL',
  BRINE: 'BRINE COIL',
  STEAM: 'STEAM COIL',
  WIRE_WOUND_STEAM: 'WIRE WOUND STEAM COIL',
  HOT_WATER: 'HOT WATER COIL',
  PRE_HEATER_STEAM: 'PRE HEATER STEAM COIL',
  DE_FREEZE: 'DE-FREEZE COIL',
  THERMIC_FLUID: 'THERMIC FLUID',
};

export const AHU_COIL_DEFAULT_VALUES = {
  make: 'NETFIL TECHNIK PVT. LTD.',
  coilSizeInch: '',
  coilSizeMm: '',
  noOfFin: '',
  tubeExpansion: 'HYDRAULIC BULLET EXPAND',
  tubeMaterial: 'COPPER',
  finMaterial: 'ALUMINIUM',
  tubeDia: '½" OD',
  coilTesting: '145 PSI HYDRAULIC PRESSURE',
};

export const AHU_COIL_MAX_TEXT_LENGTH = 200;

export const AHU_COIL_EDITABLE_FIELDS = [
  'make',
  'coilSizeInch',
  'coilSizeMm',
  'noOfFin',
  'tubeExpansion',
  'tubeMaterial',
  'finMaterial',
  'tubeDia',
  'coilTesting',
];

export function resolveSelectedCoilCode(categoryCode, steamSubtypeCode = 'STEAM') {
  const category = String(categoryCode || '').trim().toUpperCase();
  if (!category) return '';
  if (category === 'STEAM') {
    const subtype = String(steamSubtypeCode || 'STEAM').trim().toUpperCase();
    return subtype === 'WIRE_WOUND_STEAM' ? 'WIRE_WOUND_STEAM' : 'STEAM';
  }
  return category;
}

export function getCoilDisplayLabel(coilTypeOrCode) {
  if (!coilTypeOrCode) return 'Coil';
  if (typeof coilTypeOrCode === 'string') {
    const code = coilTypeOrCode.trim().toUpperCase();
    return AHU_COIL_DISPLAY_LABELS[code] || code;
  }
  if (coilTypeOrCode.label) return coilTypeOrCode.label;
  const code = String(coilTypeOrCode.code || '').trim().toUpperCase();
  return AHU_COIL_DISPLAY_LABELS[code] || coilTypeOrCode.name || coilTypeOrCode.displayName || code || 'Coil';
}

export function getCoilDerivedTechnicalType(coilTypeOrCode) {
  if (!coilTypeOrCode) return '';
  if (typeof coilTypeOrCode === 'object') {
    if (coilTypeOrCode.defaults?.type) {
      return String(coilTypeOrCode.defaults.type).trim();
    }
    const code = String(coilTypeOrCode.code || '').trim().toUpperCase();
    return AHU_COIL_DEFAULT_TECHNICAL_TYPES[code] || String(coilTypeOrCode.displayName || coilTypeOrCode.name || code).trim();
  }
  const code = String(coilTypeOrCode).trim().toUpperCase();
  return AHU_COIL_DEFAULT_TECHNICAL_TYPES[code] || code;
}

/**
 * Hydrates the 10-field coil technical form.
 * Preserves existing saved/customized values without overwriting them with defaults.
 */
export function buildInitialCoilTechnicalState({ coilType = null, existingDetail = null, defaultTechnicalValues = null } = {}) {
  const derivedType = (existingDetail?.type && String(existingDetail.type).trim()) || getCoilDerivedTechnicalType(coilType);
  const typeDefaults = coilType?.defaults || {};
  const fallbackDefaults = {
    ...AHU_COIL_DEFAULT_VALUES,
    ...(defaultTechnicalValues || {}),
  };

  if (existingDetail && typeof existingDetail === 'object') {
    const hydrated = { type: derivedType };
    for (const key of AHU_COIL_EDITABLE_FIELDS) {
      hydrated[key] = existingDetail[key] !== undefined && existingDetail[key] !== null ? String(existingDetail[key]) : '';
    }
    return hydrated;
  }

  const initial = { type: derivedType };
  for (const key of AHU_COIL_EDITABLE_FIELDS) {
    const typeVal = typeDefaults[key];
    initial[key] =
      typeVal !== undefined && typeVal !== null && String(typeVal).trim() !== ''
        ? String(typeVal)
        : String(fallbackDefaults[key] ?? '');
  }
  return initial;
}

export function validateCoilTechnicalForm(values = {}) {
  for (const key of AHU_COIL_EDITABLE_FIELDS) {
    const raw = values[key] !== undefined && values[key] !== null ? String(values[key]) : '';
    if (raw.trim().length > AHU_COIL_MAX_TEXT_LENGTH) {
      return `Field '${key}' cannot exceed ${AHU_COIL_MAX_TEXT_LENGTH} characters.`;
    }
  }
  return null;
}

export function buildCoilTechnicalPayload(values = {}) {
  const payload = {};
  for (const key of AHU_COIL_EDITABLE_FIELDS) {
    payload[key] = String(values[key] ?? '').trim();
  }
  return payload;
}

// --- AHU Component Technical Helpers (Shared between Draft Step-2 Create, Edit Modal, and Detail View) ---

function parseComponentOptionalNumber(raw, label, { max = Infinity } = {}) {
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
}

export function formatFilterCatalogOption(item) {
  if (!item || typeof item !== 'object') {
    return { value: '', label: '', secondaryLabel: '', rawItem: null };
  }
  const isComb = String(item.filterType || '').toUpperCase() === 'COMBINATION' && Array.isArray(item.combinationStages) && item.combinationStages.length === 2;
  const gradeName = isComb
    ? item.combinationStages.map((s) => s.filterGrade?.filterGrade || 'Grade').join(' + ')
    : (item.filterGrade?.filterGrade || '');
  const standard = isComb ? '' : (item.filterGrade?.eurovent || item.filterGrade?.iso || '');
  const isCart = String(item.filterType || '').toUpperCase() === 'CARTRIDGE' || ['DIN', 'LUG'].includes(String(item.constructionType || '').toUpperCase());
  const dims = isCart && item.outerDiameter
    ? `OD ${item.outerDiameter}×ID ${item.innerDiameter || '—'}×L ${item.outerLength || '—'}`
    : (item.outerLength && item.outerWidth && item.outerDepth
      ? `${item.outerLength}×${item.outerWidth}×${item.outerDepth}`
      : '');
  const metaParts = [
    item.resolvedFilterCategoryLabel || FILTER_STAGE_LABELS[item.filterCategory] || '',
    gradeName ? `Grade: ${gradeName}${standard ? ` (${standard})` : ''}` : '',
    item.filterType || item.constructionType || '',
    item.moc || '',
    dims ? `${dims} mm` : '',
    item.cfm ? `${item.cfm} CFM` : '',
  ].filter(Boolean);

  return {
    value: String(item._id || ''),
    label: item.itemCode ? `${item.itemCode} — ${item.itemName}` : item.itemName || '',
    secondaryLabel: metaParts.join(' • '),
    rawItem: item,
  };
}

export function buildInitialComponentTechnicalState(componentCode, existingDetail = null) {
  const detailKind = getDetailKindForComponentCode(componentCode);
  const det = existingDetail && typeof existingDetail === 'object' ? existingDetail : {};

  if (detailKind === AHU_DETAIL_KINDS.BLOWER) {
    return {
      make: det.make || '',
      model: det.model || '',
      staticPressure: det.staticPressure !== null && det.staticPressure !== undefined ? String(det.staticPressure) : '',
      efficiency: det.efficiency !== null && det.efficiency !== undefined ? String(det.efficiency) : '',
      capacity: det.capacity !== null && det.capacity !== undefined ? String(det.capacity) : '',
    };
  }
  if (detailKind === AHU_DETAIL_KINDS.MOTOR) {
    return {
      make: det.make || '',
      type: det.type || '',
      ratedOutput: det.ratedOutput !== null && det.ratedOutput !== undefined ? String(det.ratedOutput) : '',
      rpm: det.rpm !== null && det.rpm !== undefined ? String(det.rpm) : '',
      supplySize: det.supplySize || '',
    };
  }
  if (detailKind === AHU_DETAIL_KINDS.ELECTRIC_HEATER) {
    return {
      type: det.type || '',
      make: det.make || '',
      size: det.size || '',
      moc: det.moc || '',
      rating: det.rating !== null && det.rating !== undefined ? String(det.rating) : '',
    };
  }
  if (detailKind === AHU_DETAIL_KINDS.FILTER) {
    const catItem = det.catalogItem && typeof det.catalogItem === 'object' ? det.catalogItem : null;
    const catId = catItem?._id ? String(catItem._id) : String(det.catalogItem || '');
    if (catItem) {
      const formatted = formatFilterCatalogOption({
        ...catItem,
        resolvedFilterCategoryLabel: FILTER_STAGE_LABELS[det.filterCategory] || '',
      });
      return {
        catalogItem: catId,
        filterLabel: formatted.label,
        filterSecondaryLabel: formatted.secondaryLabel,
        catalogItemDoc: catItem,
      };
    }
    return {
      catalogItem: catId,
      filterLabel: det.filterLabel || '',
      filterSecondaryLabel: det.filterSecondaryLabel || '',
      catalogItemDoc: det.catalogItemDoc || null,
    };
  }
  return {};
}

export function hasComponentTechnicalInput(componentCode, values = {}) {
  const detailKind = getDetailKindForComponentCode(componentCode);
  if (!detailKind || !values || typeof values !== 'object') return false;

  if (detailKind === AHU_DETAIL_KINDS.FILTER) {
    return Boolean(String(values.catalogItem || '').trim());
  }

  const keysByKind = {
    [AHU_DETAIL_KINDS.BLOWER]: ['make', 'model', 'staticPressure', 'efficiency', 'capacity'],
    [AHU_DETAIL_KINDS.MOTOR]: ['make', 'type', 'ratedOutput', 'rpm', 'supplySize'],
    [AHU_DETAIL_KINDS.ELECTRIC_HEATER]: ['type', 'make', 'size', 'moc', 'rating'],
  };
  return (keysByKind[detailKind] || []).some((k) => String(values[k] ?? '').trim() !== '');
}

export function validateAndBuildComponentTechnicalPayload(
  componentCode,
  values = {},
  { componentName = 'Component', existingCatalogId = '' } = {}
) {
  const detailKind = getDetailKindForComponentCode(componentCode);
  if (!detailKind) return { payload: {} };

  if (detailKind === AHU_DETAIL_KINDS.BLOWER) {
    const make = String(values.make || '').trim();
    const model = String(values.model || '').trim();
    if (!make) return { error: `${componentName}: Make is required.` };
    if (!model) return { error: `${componentName}: Model is required.` };

    const sp = parseComponentOptionalNumber(values.staticPressure, `${componentName} Static Pressure`);
    if (sp.error) return { error: sp.error };
    const eff = parseComponentOptionalNumber(values.efficiency, `${componentName} Efficiency`, { max: 100 });
    if (eff.error) return { error: eff.error };
    const cap = parseComponentOptionalNumber(values.capacity, `${componentName} Capacity`);
    if (cap.error) return { error: cap.error };

    return {
      payload: {
        make,
        model,
        staticPressure: sp.value,
        efficiency: eff.value,
        capacity: cap.value,
      },
    };
  }

  if (detailKind === AHU_DETAIL_KINDS.MOTOR) {
    const make = String(values.make || '').trim();
    const type = String(values.type || '').trim();
    if (!make) return { error: `${componentName}: Make is required.` };
    if (!type) return { error: `${componentName}: Type is required.` };

    const rated = parseComponentOptionalNumber(values.ratedOutput, `${componentName} Rated Output`);
    if (rated.error) return { error: rated.error };
    const rpm = parseComponentOptionalNumber(values.rpm, `${componentName} RPM`);
    if (rpm.error) return { error: rpm.error };

    return {
      payload: {
        make,
        type,
        ratedOutput: rated.value,
        rpm: rpm.value,
        supplySize: String(values.supplySize || '').trim(),
      },
    };
  }

  if (detailKind === AHU_DETAIL_KINDS.ELECTRIC_HEATER) {
    const type = String(values.type || '').trim();
    const make = String(values.make || '').trim();
    if (!type) return { error: `${componentName}: Type is required.` };
    if (!make) return { error: `${componentName}: Make is required.` };

    const rating = parseComponentOptionalNumber(values.rating, `${componentName} Rating`);
    if (rating.error) return { error: rating.error };

    return {
      payload: {
        type,
        make,
        size: String(values.size || '').trim(),
        moc: String(values.moc || '').trim(),
        rating: rating.value,
      },
    };
  }

  if (detailKind === AHU_DETAIL_KINDS.FILTER) {
    const catalogItem = String(values.catalogItem || '').trim();
    if (!catalogItem) {
      return { error: `Please select an active ${componentName} item from the Item Catalog.` };
    }
    const isChangingSelection = catalogItem !== String(existingCatalogId || '');
    if (isChangingSelection && values.catalogItemDoc) {
      if (!isStrictFilterItemCompatible(values.catalogItemDoc, componentCode)) {
        return { error: `Selected filter item is not strictly compatible with ${componentName}.` };
      }
    }
    return { payload: { catalogItem } };
  }

  return { payload: {} };
}

export function getComponentTechnicalSummary(componentCode, detailObj = null) {
  if (!detailObj || typeof detailObj !== 'object') return '';
  const detailKind = getDetailKindForComponentCode(componentCode);
  if (detailKind === AHU_DETAIL_KINDS.BLOWER) {
    const parts = [detailObj.make, detailObj.model].filter(Boolean);
    return parts.length > 0 ? `Make: ${parts.join(' • ')}` : '';
  }
  if (detailKind === AHU_DETAIL_KINDS.MOTOR) {
    const parts = [detailObj.make, detailObj.type].filter(Boolean);
    return parts.length > 0 ? `Make: ${parts.join(' • ')}` : '';
  }
  if (detailKind === AHU_DETAIL_KINDS.ELECTRIC_HEATER) {
    const parts = [detailObj.make, detailObj.type].filter(Boolean);
    return parts.length > 0 ? `Make: ${parts.join(' • ')}` : '';
  }
  if (detailKind === AHU_DETAIL_KINDS.FILTER) {
    const itemName = detailObj.catalogItem?.itemCode
      ? `${detailObj.catalogItem.itemCode} — ${detailObj.catalogItem.itemName}`
      : detailObj.catalogItem?.itemName || detailObj.filterLabel || '';
    return itemName ? `Item: ${itemName}` : '';
  }
  return '';
}
