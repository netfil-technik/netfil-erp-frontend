export const DEFAULT_ITEM_CATEGORY_CODES = ['RAW', 'FILTER', 'COIL', 'AHU'];
export const FIXED_SYSTEM_CATEGORY_CODES = [];

export const isSystemInternalCategoryCode = (code) => {
  if (!code) return false;
  const u = String(code).trim().toUpperCase();
  return (
    u.startsWith('CAT-WO-') ||
    u === 'CAT-INV' ||
    u === 'CAT-OBOM' ||
    u.startsWith('GP-WO-') ||
    u === 'GP-INV' ||
    u === 'GP-OBOM'
  );
};

export const isFixedSystemCategory = (category) => {
  if (!category) return false;
  const upperCode = String(category.categoryCode || '').trim().toUpperCase();
  return isSystemInternalCategoryCode(upperCode);
};
