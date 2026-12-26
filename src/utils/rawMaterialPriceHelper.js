/**
 * Currency, status formatting, and catalog display helpers for Raw Material purchase prices.
 * Reuses the ERP's existing currency codes (INR / USD) without altering numeric amounts.
 */

export const RAW_MATERIAL_CURRENCY_OPTIONS = [
  { code: 'INR', symbol: '₹', label: 'INR (₹)' },
  { code: 'USD', symbol: '$', label: 'USD ($)' },
];

export const getRawMaterialCurrencySymbol = (currencyCode = 'INR') => {
  const norm = String(currencyCode || 'INR').trim().toUpperCase();
  return norm === 'USD' ? '$' : '₹';
};

export const formatRawMaterialAmount = (amount, currencyCode = 'INR') => {
  if (amount === null || amount === undefined || amount === '') return '—';
  const num = Number(amount);
  if (!Number.isFinite(num)) return '—';
  const symbol = getRawMaterialCurrencySymbol(currencyCode);
  return `${symbol}${num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

export const formatPriceApprovalStatus = (status) => {
  const norm = String(status || 'NOT_SUBMITTED').trim().toUpperCase();
  switch (norm) {
    case 'APPROVED':
      return { key: 'APPROVED', label: 'Approved', badgeStatus: 'APPROVED' };
    case 'PENDING_APPROVAL':
      return { key: 'PENDING_APPROVAL', label: 'Pending Approval', badgeStatus: 'PENDING_APPROVAL' };
    case 'REJECTED':
      return { key: 'REJECTED', label: 'Rejected', badgeStatus: 'REJECTED' };
    default:
      return { key: 'NOT_SUBMITTED', label: 'Not Approved', badgeStatus: 'inactive' };
  }
};

/**
 * Resolves what Item Catalog should display for an item's Purchase Price.
 * Pending or rejected submissions NEVER appear as approved catalog prices.
 */
export const resolveCatalogPriceDisplay = (item = {}) => {
  if (!item || typeof item !== 'object') {
    return {
      hasApprovedPrice: false,
      formattedAmount: '',
      currencyCode: 'INR',
      symbol: '₹',
      uomCode: '',
      statusKey: 'NOT_SUBMITTED',
      statusLabel: 'Not Approved',
    };
  }

  const hasApprovedPrice =
    item.purchasePrice !== null &&
    item.purchasePrice !== undefined &&
    item.purchasePrice !== '' &&
    Number.isFinite(Number(item.purchasePrice));

  const statusMeta = formatPriceApprovalStatus(item.priceApprovalStatus);

  if (hasApprovedPrice) {
    const currencyCode = String(item.purchaseCurrency || 'INR').trim().toUpperCase();
    const uomCode =
      item.purchasePriceUom?.uomCode ||
      item.purchaseUom?.uomCode ||
      item.inventoryUom?.uomCode ||
      '';

    return {
      hasApprovedPrice: true,
      amount: Number(item.purchasePrice),
      formattedAmount: formatRawMaterialAmount(item.purchasePrice, currencyCode),
      currencyCode,
      symbol: getRawMaterialCurrencySymbol(currencyCode),
      uomCode,
      statusKey: statusMeta.key,
      statusLabel: 'Approved',
    };
  }

  if (statusMeta.key === 'PENDING_APPROVAL') {
    return {
      hasApprovedPrice: false,
      formattedAmount: '',
      currencyCode: 'INR',
      symbol: '₹',
      uomCode: '',
      statusKey: 'PENDING_APPROVAL',
      statusLabel: 'Pending Approval',
    };
  }

  return {
    hasApprovedPrice: false,
    formattedAmount: '',
    currencyCode: 'INR',
    symbol: '₹',
    uomCode: '',
    statusKey: statusMeta.key,
    statusLabel: 'Not Approved',
  };
};
