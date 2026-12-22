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
