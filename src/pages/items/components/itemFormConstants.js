import { Filter, Layers, Wind, Package } from 'lucide-react';

export const PRODUCT_TYPE_TO_ITEM_TYPE = {
  RAW_ITEM: 'raw_material',
  FILTER: 'finished_goods',
  COIL: 'finished_goods',
  AHU: 'finished_goods',
};

// Fixed predefined system category codes
export const FIXED_CATEGORY_CODES = ['RAW', 'FILTER', 'COIL', 'AHU'];

// 4 Selectable Item Groups for Step 1 (AHU, Filter, Coil, Raw Material)
export const ITEM_GROUP_CARDS = [
  {
    id: 'AHU',
    name: 'AHU',
    productType: 'AHU',
    description: 'Air Handling Unit modular ventilation equipment (opens AHU Master).',
    icon: Wind,
    color: 'indigo'
  },
  {
    id: 'FILTER',
    name: 'Filter',
    productType: 'FILTER',
    description: 'Air filter elements with filter grades and construction options (opens Filter Master).',
    icon: Filter,
    color: 'blue'
  },
  {
    id: 'COIL',
    name: 'Coil',
    productType: 'COIL',
    description: 'Heating and cooling heat exchanger coils.',
    icon: Layers,
    color: 'cyan'
  },
  {
    id: 'RAW_ITEM',
    name: 'Raw Material',
    productType: 'RAW_ITEM',
    description: 'General raw materials, metal sheets, and inventory parts.',
    icon: Package,
    color: 'amber'
  }
];

export const isPurchaserUser = (user) => {
  if (!user) return false;
  const rolesArray = user.roles || (user.role ? [user.role] : []);
  const isAdminUser = rolesArray.some((role) => {
    const name = (typeof role === 'string' ? role : role?.roleName || '')
      .toLowerCase()
      .replace(/[\s_-]+/g, '');
    return name === 'admin' || name === 'superadmin' || name === 'administrator';
  });
  if (isAdminUser) return false;

  const hasPurchaserRole = rolesArray.some((role) => {
    const name = (typeof role === 'string' ? role : role?.roleName || '')
      .toLowerCase()
      .replace(/[_-]+/g, ' ')
      .trim();
    return /\b(purchas|procure)/.test(name);
  });
  const designation = (user.employee?.designation || '')
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .trim();
  return hasPurchaserRole || /\b(purchas|procure)/.test(designation);
};

// Temperature ranges and reference adhesive and gasket MOC mappings per requirements
// Range string must be stored as the range itself (e.g. 20–70 °C), NOT converted to a number.
export const TEMPERATURE_RANGE_OPTIONS = [
  {
    id: '20-70',
    rangeLabel: '20–70 °C',
    adhesiveName: 'PU',
    bondingValue: 'PU',
    adhesiveOptions: ['PU'],
    gasketMoc: 'EPDM',
    gasketOptions: ['EPDM', 'Glass Fiber Pad', 'Neoprene Gasket'],
    defaultMoc: 'Aluminium',
    minTemp: 20,
    maxTemp: 70
  },
  {
    id: '70-150',
    rangeLabel: '70–150 °C',
    adhesiveName: 'PU',
    bondingValue: 'PU',
    adhesiveOptions: ['PU'],
    gasketMoc: 'EPDM',
    defaultMoc: 'Aluminium',
    minTemp: 70,
    maxTemp: 150
  },
  {
    id: '150-200',
    rangeLabel: '150–200 °C',
    adhesiveName: 'Epoxy',
    bondingValue: 'Epoxy',
    adhesiveOptions: ['Epoxy'],
    gasketMoc: 'EPDM',
    defaultMoc: 'Aluminium',
    minTemp: 150,
    maxTemp: 200
  },
  {
    id: '200-250',
    rangeLabel: '200–250 °C',
    adhesiveName: 'Epoxy',
    bondingValue: 'Epoxy',
    adhesiveOptions: ['Epoxy'],
    gasketMoc: 'EPDM',
    defaultMoc: 'SS304',
    minTemp: 200,
    maxTemp: 250
  },
  {
    id: '250-350',
    rangeLabel: '250–350 °C',
    adhesiveName: 'Silicon based Ceramic',
    bondingValue: 'Silicon based Ceramic',
    adhesiveOptions: ['Silicon based Ceramic'],
    gasketMoc: 'Glass Fiber Pad',
    defaultMoc: 'SS304',
    minTemp: 250,
    maxTemp: 350
  },
  {
    id: '350-450',
    rangeLabel: '350–450 °C',
    adhesiveName: 'Silicon-Based Ceramic Bonding Adhesive',
    bondingValue: 'Silicon-Based Ceramic Bonding Adhesive',
    adhesiveOptions: ['Silicon-Based Ceramic Bonding Adhesive'],
    gasketMoc: 'Glass Fiber Pad',
    defaultMoc: 'SS304',
    minTemp: 350,
    maxTemp: 450
  }
];

/**
 * Resolves a matching configured temperature range entry from a range label, id, or numeric temperature.
 */
export const findMatchingTemperatureOption = (tempValue) => {
  if (tempValue === null || tempValue === undefined) return null;
  const str = String(tempValue).trim();
  if (!str) return null;

  const norm = str.replace(/[–—−]/g, '-').replace(/\s+/g, '').toLowerCase();
  const direct = TEMPERATURE_RANGE_OPTIONS.find((r) => {
    const labelNorm = r.rangeLabel.replace(/[–—−]/g, '-').replace(/\s+/g, '').toLowerCase();
    return norm === labelNorm || norm.includes(r.id);
  });
  if (direct) return direct;

  const num = Number(str);
  if (!isNaN(num)) {
    return TEMPERATURE_RANGE_OPTIONS.find((r) => num >= r.minTemp && num <= r.maxTemp) || null;
  }
  return null;
};

/**
 * Returns the selectable bonding adhesive options for a given temperature range (or all configured adhesives if unmatched).
 */
export const getBondingOptionsForTemperature = (tempValue) => {
  const matched = findMatchingTemperatureOption(tempValue);
  if (matched?.adhesiveOptions?.length) {
    return matched.adhesiveOptions;
  }
  return Array.from(
    new Set(TEMPERATURE_RANGE_OPTIONS.flatMap((r) => r.adhesiveOptions || [r.adhesiveName]))
  );
};

// Standard Gasket MOC options (existing base options preserved; Neoprene Gasket added conditionally for 20–70 °C)
export const STANDARD_GASKET_MOC_OPTIONS = [
  'EPDM',
  'Glass Fiber Pad'
];

/**
 * Returns the selectable Gasket MOC options for a given temperature range.
 * Preserves all existing options across every temperature range and enables
 * 'Neoprene Gasket' strictly when '20–70 °C' is selected.
 */
export const getGasketMocOptionsForTemperature = (tempValue) => {
  const matched = findMatchingTemperatureOption(tempValue);
  if (matched?.gasketOptions?.length) {
    return matched.gasketOptions;
  }
  return STANDARD_GASKET_MOC_OPTIONS;
};

// Standard MOC options (Only Aluminium, SS304, SS316)
export const STANDARD_MOC_OPTIONS = [
  'Aluminium',
  'SS304',
  'SS316'
];

/**
 * Parses numeric bounds from a temperature string or number.
 * e.g., "20–70 °C", "20-70", "50 - 70", "71 - 500", "50-500", 50
 */
export const parseTempBounds = (tempStr) => {
  if (tempStr === null || tempStr === undefined || tempStr === '') return null;
  if (typeof tempStr === 'number') {
    return { min: tempStr, max: tempStr };
  }
  const matches = String(tempStr).match(/\d+(?:\.\d+)?/g);
  if (!matches || matches.length === 0) return null;
  const numbers = matches.map(Number).filter(n => !isNaN(n));
  if (numbers.length === 0) return null;
  if (numbers.length === 1) return { min: numbers[0], max: numbers[0] };
  return {
    min: Math.min(...numbers),
    max: Math.max(...numbers)
  };
};

/**
 * Checks whether a Technical Variant rated temperature range is compatible
 * with the selected Operating Temperature range.
 */
export const isTemperatureCompatible = (variantTempStr, selectedTempStr) => {
  if (!variantTempStr || !selectedTempStr) return true;

  const vRange = parseTempBounds(variantTempStr);
  const sRange = parseTempBounds(selectedTempStr);

  if (!vRange || !sRange) return true;

  // Rule 1: High operating temp (>70°C) cannot use low-temp only variant (max <= 70°C)
  if (sRange.max > 70 && vRange.max <= 70) {
    return false;
  }

  // Rule 2: Strictly ambient/low operating temp (max <= 70°C) cannot use high-temp only variant (min > 70°C)
  if (sRange.max <= 70 && vRange.min > 70) {
    return false;
  }

  // Rule 3: Operating max temperature cannot exceed variant's rated maximum
  if (sRange.max > vRange.max) {
    return false;
  }

  return true;
};

/**
 * Checks whether a Technical Variant is compatible with both Construction Type and Temperature Range.
 */
export const isVariantCompatible = (v, { filterType, constructionType, temperatureRange, temperatureRating } = {}) => {
  if (!v) return false;

  // 1. Construction type compatibility (BOX vs FLANGE)
  const targetConstruction = (filterType || constructionType || '').toUpperCase().trim();
  if (targetConstruction) {
    const vType = (v.filterType || v.mountingType || '').toUpperCase().trim();
    if (vType) {
      if (targetConstruction === 'BOX' && vType.includes('FLANGE') && !vType.includes('BOX')) {
        return false;
      }
      if (targetConstruction === 'FLANGE' && vType.includes('BOX') && !vType.includes('FLANGE')) {
        return false;
      }
    }
  }

  // 2. Operating temperature compatibility
  const targetTemp = temperatureRange || temperatureRating || '';
  if (targetTemp && v.temperature) {
    if (!isTemperatureCompatible(v.temperature, targetTemp)) {
      return false;
    }
  }

  return true;
};

/**
 * Formats a clean, compact dropdown label displaying ONLY:
 * Filter Class | No. of Folds
 * e.g. "Fine | 72–76 Folds"
 */
export const formatVariantOptionLabel = (v) => {
  if (!v) return '';
  const filterClass = v.filterClass || v.class || 'Standard';
  const folds = v.noOfFolds ? String(v.noOfFolds).trim() : '';

  if (!folds) {
    return `${filterClass}`;
  }

  const foldsText = /folds?$/i.test(folds) ? folds : `${folds} Folds`;
  return `${filterClass} | ${foldsText}`;
};

export const normalizeMocInputValue = (val) =>
  String(val ?? '')
    .trim()
    .replace(/\s+/g, ' ');

export const normalizeMocCompareKey = (val) =>
  normalizeMocInputValue(val).toLowerCase();

export const mergeRawMaterialMocOptions = (...lists) => {
  const byKey = new Map();
  lists.forEach((list) => {
    if (!Array.isArray(list)) return;
    list.forEach((entry) => {
      if (!entry) return;
      const mocName = normalizeMocInputValue(entry.mocName ?? entry.name ?? '');
      if (!mocName) return;
      if (entry.status && entry.status !== 'active') return;
      const key = normalizeMocCompareKey(mocName);
      if (!byKey.has(key)) {
        byKey.set(key, {
          _id: entry._id || '',
          mocName,
          normalizedMocName: entry.normalizedMocName || key,
          status: entry.status || 'active',
        });
      }
    });
  });
  return Array.from(byKey.values()).sort((a, b) => a.mocName.localeCompare(b.mocName));
};

export const hasRawMaterialCreateAccess = (user) => {
  if (!user) return false;
  const userOverrides = (user.permissions || []).filter((entry) => {
    const code = typeof entry?.permission === 'string'
      ? entry.permission
      : entry?.permission?.permissionCode;
    return code === 'RAW_MATERIAL_CREATE';
  });
  if (userOverrides.some((entry) => entry.effect === 'DENY')) return false;
  if (userOverrides.some((entry) => entry.effect === 'ALLOW')) return true;

  const roles = user.roles || (user.role ? [user.role] : []);
  const isAdmin = roles.some((role) => {
    const name = (typeof role === 'string' ? role : role?.roleName || '')
      .toLowerCase()
      .replace(/[\s_-]+/g, '');
    return name === 'admin' || name === 'superadmin' || name === 'administrator';
  });
  if (isAdmin) return true;

  return roles.some((role) =>
    role?.permissions?.some((perm) => {
      const code = typeof perm === 'string' ? perm : perm?.permissionCode;
      return code === 'RAW_MATERIAL_CREATE';
    })
  );
};

export const RAW_MATERIAL_PCAT_REQUIRED_MESSAGE =
  'P-Cat document is required to add a Raw Material.';
export const RAW_MATERIAL_PCAT_INVALID_TYPE_MESSAGE =
  'Only PDF files are allowed for P-Cat document.';
export const RAW_MATERIAL_PCAT_MAX_BYTES = 15 * 1024 * 1024;

export const ITEM_PER_PURCHASE_UNIT_INVALID_MESSAGE =
  'No. of Items Per Purchase Unit must be a numeric value greater than 0.';

export const validateItemPerPurchaseUnit = (value) => {
  if (
    value === '' ||
    value === null ||
    value === undefined ||
    typeof value === 'boolean' ||
    String(value).trim() === ''
  ) {
    return { valid: false, message: ITEM_PER_PURCHASE_UNIT_INVALID_MESSAGE };
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return { valid: false, message: ITEM_PER_PURCHASE_UNIT_INVALID_MESSAGE };
  }
  return { valid: true, message: '' };
};

export const validateRawMaterialPCatFile = (file) => {
  if (!file) {
    return { valid: false, message: RAW_MATERIAL_PCAT_REQUIRED_MESSAGE };
  }

  const fileName = String(file.name || '').trim().toLowerCase();
  const mimeType = String(file.type || '').trim().toLowerCase();
  const hasPdfExt = fileName.endsWith('.pdf');
  const isPdfMime = !mimeType || mimeType === 'application/pdf' || mimeType === 'application/x-pdf';

  if (!hasPdfExt || !isPdfMime) {
    return { valid: false, message: RAW_MATERIAL_PCAT_INVALID_TYPE_MESSAGE };
  }

  if (typeof file.size === 'number' && file.size === 0) {
    return { valid: false, message: RAW_MATERIAL_PCAT_INVALID_TYPE_MESSAGE };
  }

  if (typeof file.size === 'number' && file.size > RAW_MATERIAL_PCAT_MAX_BYTES) {
    return { valid: false, message: 'P-Cat document file size must not exceed 15 MB.' };
  }

  return { valid: true, message: '' };
};


