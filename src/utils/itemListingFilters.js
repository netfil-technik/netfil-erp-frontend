/**
 * Dynamic Item Catalog Listing Filter Helpers
 * Centralizes conditional listing filter visibility, Item Type reset behavior,
 * and backend query parameter assembly in an extensible table-driven manner.
 */

export const ITEM_TYPE_FILTER_OPTIONS = [
  { value: 'FILTER', label: 'Filter' },
  { value: 'RAW_ITEM', label: 'Raw Item' },
  { value: 'COIL', label: 'Coil' },
  { value: 'AHU', label: 'AHU' },
];

export const PRODUCT_TYPE_BADGE_MAP = {
  RAW_ITEM: { text: 'Raw Item', color: 'bg-slate-100 text-slate-700 border-slate-200' },
  FILTER: { text: 'Filter', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  COIL: { text: 'Coil', color: 'bg-amber-50 text-amber-800 border-amber-200' },
  AHU: { text: 'AHU', color: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
};

const PRODUCT_TYPE_ALIASES = {
  RAW: 'RAW_ITEM',
  RAW_MATERIAL: 'RAW_ITEM',
};

export function normalizeProductTypeCode(productType, item = null) {
  const raw = String(productType ?? item?.productType ?? '').trim().toUpperCase();
  if (raw) {
    return PRODUCT_TYPE_ALIASES[raw] || raw;
  }
  return item?.filterGrade ? 'FILTER' : 'RAW_ITEM';
}

export function getProductTypeBadgeConfig(productType, item = null) {
  const code = normalizeProductTypeCode(productType, item);
  if (PRODUCT_TYPE_BADGE_MAP[code]) {
    return PRODUCT_TYPE_BADGE_MAP[code];
  }
  const readable = code
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
  return {
    text: readable || 'Raw Item',
    color: 'bg-purple-50 text-purple-800 border-purple-200',
  };
}

export function getProductTypeLabel(productType, item = null) {
  return getProductTypeBadgeConfig(productType, item).text;
}

export const DEFAULT_LISTING_FILTERS = {
  productType: 'all',
  filterGrade: 'all',
  constructionType: 'all',
  moc: 'all',
  temperatureRange: 'all',
  inventoryUom: 'all',
};

// Extensible filter key map per Item Type; Coil and AHU can add keys here later
export const VISIBLE_FILTERS_BY_TYPE = {
  FILTER: ['filterGrade', 'constructionType', 'moc', 'temperatureRange'],
  RAW_ITEM: ['inventoryUom'],
  COIL: [],
  AHU: [],
};

export function getVisibleListingFilters(productType) {
  return VISIBLE_FILTERS_BY_TYPE[productType] || [];
}

export function handleItemTypeFilterChange(_prevFilters, nextProductType) {
  return {
    ...DEFAULT_LISTING_FILTERS,
    productType: nextProductType || 'all',
  };
}

export function buildItemListingQueryArgs({
  page = 1,
  pageSize = 25,
  debouncedSearch = '',
  statusFilter = 'all',
  sortBy = 'code_asc',
  filters = DEFAULT_LISTING_FILTERS,
}) {
  const params = {
    typeFilter: 'MASTER',
    page,
    limit: pageSize,
  };

  if (debouncedSearch && debouncedSearch.trim()) {
    params.search = debouncedSearch.trim();
  }

  const pType = filters?.productType || 'all';
  if (pType !== 'all') {
    params.productType = pType;
  }

  const visibleKeys = getVisibleListingFilters(pType);
  for (const key of visibleKeys) {
    const val = filters?.[key];
    if (val && val !== 'all') {
      params[key] = val;
    }
  }

  if (statusFilter && statusFilter !== 'all') {
    params.status = statusFilter;
  }

  if (sortBy) {
    params.sortBy = sortBy;
  }

  return params;
}

export function hasActiveListingFilters({
  searchTerm = '',
  statusFilter = 'all',
  sortBy = 'code_asc',
  filters = DEFAULT_LISTING_FILTERS,
}) {
  return Boolean(
    searchTerm ||
    filters?.productType !== 'all' ||
    filters?.filterGrade !== 'all' ||
    filters?.constructionType !== 'all' ||
    filters?.moc !== 'all' ||
    filters?.temperatureRange !== 'all' ||
    filters?.inventoryUom !== 'all' ||
    statusFilter !== 'all' ||
    sortBy !== 'code_asc'
  );
}

/**
 * Formats an itemCode for display by replacing a leading "ITEM-" prefix
 * with the referenced categoryCode (spaces replaced with hyphens).
 * Operational codes (ITEM-WO-*, ITEM-INV-*, ITEM-OBOM-*) and non-ITEM codes
 * (e.g. NFB-0001, NFF-0001) are preserved unchanged.
 */
export function formatItemCodeWithCategory(itemCode, categoryCode) {
  const code = String(itemCode || '').trim();
  const formattedCategory = String(categoryCode || '')
    .trim()
    .replace(/\s+/g, '-')
    .toUpperCase();

  if (!code || !formattedCategory) {
    return code;
  }

  return /^ITEM-(?!WO-|INV-|OBOM-)/i.test(code)
    ? code.replace(/^ITEM-/i, `${formattedCategory}-`)
    : code;
}
