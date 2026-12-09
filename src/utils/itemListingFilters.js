/**
 * Dynamic Item Catalog Listing Filter Helpers
 * Centralizes conditional listing filter visibility, Item Type reset behavior,
 * and backend query parameter assembly in an extensible table-driven manner.
 */

export const ITEM_TYPE_FILTER_OPTIONS = [
  { value: 'FILTER', label: 'Filter' },
  { value: 'RAW_ITEM', label: 'Raw Material' },
  { value: 'COIL', label: 'Coil' },
  { value: 'AHU', label: 'AHU' },
];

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
