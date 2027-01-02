/**
 * Derives display currency code and symbol from quotationType (or fallback currency).
 * Never converts or alters numeric amounts.
 */
export const resolveQuotationCurrency = (quotationOrType, explicitCurrency = '') => {
  const rawType =
    typeof quotationOrType === 'string'
      ? quotationOrType
      : quotationOrType?.quotationType;
  const normalizedType = String(rawType || '').trim().toLowerCase();

  if (normalizedType === 'export') {
    return { code: 'USD', symbol: '$' };
  }
  if (normalizedType === 'domestic') {
    return { code: 'INR', symbol: '₹' };
  }

  const rawCurrency =
    typeof quotationOrType === 'object' && quotationOrType !== null
      ? quotationOrType.currency || explicitCurrency
      : explicitCurrency;
  const normalizedCurrency = String(rawCurrency || 'INR').trim().toUpperCase();

  return normalizedCurrency === 'USD'
    ? { code: 'USD', symbol: '$' }
    : { code: 'INR', symbol: '₹' };
};

export const isDomesticQuotation = (quotationOrType) => {
  const rawType =
    typeof quotationOrType === 'string'
      ? quotationOrType
      : quotationOrType?.quotationType;
  return String(rawType || '').trim().toLowerCase() === 'domestic';
};

export const isExportQuotation = (quotationOrType) => {
  const rawType =
    typeof quotationOrType === 'string'
      ? quotationOrType
      : quotationOrType?.quotationType;
  return String(rawType || '').trim().toLowerCase() === 'export';
};

export const isGstApplicableForQuotation = (quotationOrType) => {
  if (quotationOrType === undefined || quotationOrType === null) return true;
  if (typeof quotationOrType === 'string') {
    if (!quotationOrType.trim()) return true;
    return !isExportQuotation(quotationOrType);
  }
  if (typeof quotationOrType === 'object') {
    if (!quotationOrType.quotationType) return true;
    return !isExportQuotation(quotationOrType);
  }
  return true;
};

export const roundToTwoDecimals = (value) => {
  const parsed = Number(value ?? 0);
  if (!Number.isFinite(parsed) || parsed === 0) return 0;
  const sign = parsed < 0 ? -1 : 1;
  const abs = Math.abs(parsed);
  const absStr = abs.toString();
  const roundedCents = !/[eE]/.test(absStr)
    ? Math.round(Number(`${absStr}e+2`))
    : Math.round((abs + Number.EPSILON) * 100);
  if (!Number.isFinite(roundedCents) || roundedCents === 0) return 0;
  return sign * (roundedCents / 100);
};

/**
 * Derives Sales Order display currency code & symbol strictly from its linked Quotation
 * (falling back to SalesOrder.orderType / currency when no Quotation is linked).
 * Never converts or modifies numeric amounts.
 */
export const resolveSalesOrderCurrency = (salesOrder = {}, linkedQuotation = null) => {
  const qObj =
    linkedQuotation && typeof linkedQuotation === 'object'
      ? linkedQuotation
      : salesOrder?.quotation && typeof salesOrder.quotation === 'object'
        ? salesOrder.quotation
        : null;

  if (qObj) {
    if (qObj.quotationType) {
      return resolveQuotationCurrency(qObj);
    }
    if (qObj.currency) {
      return resolveQuotationCurrency(null, qObj.currency);
    }
  }

  if (salesOrder?.orderType) {
    return resolveQuotationCurrency(salesOrder.orderType, salesOrder.currency);
  }

  return resolveQuotationCurrency(null, salesOrder?.currency || 'INR');
};

export const formatQuotationAmount = (
  amount,
  quotationOrType,
  { minimumFractionDigits = 2, maximumFractionDigits = 2 } = {}
) => {
  const { symbol } = resolveQuotationCurrency(quotationOrType);
  return `${symbol}${Number(amount || 0).toLocaleString('en-IN', {
    minimumFractionDigits,
    maximumFractionDigits,
  })}`;
};

export const formatCurrencyAmount = (
  amount,
  currencyCodeOrSymbol = 'INR',
  { minimumFractionDigits = 2, maximumFractionDigits = 2 } = {}
) => {
  const raw = String(currencyCodeOrSymbol || 'INR').trim().toUpperCase();
  const symbol = raw === 'USD' || raw === '$' ? '$' : '₹';
  return `${symbol}${Number(amount || 0).toLocaleString('en-IN', {
    minimumFractionDigits,
    maximumFractionDigits,
  })}`;
};

/**
 * Extracts normalized transport mode display code from a quotation or snapshot.
 */
export const resolveModeOfTransportDisplay = (quotation = {}) => {
  if (!quotation || typeof quotation !== 'object') return '';
  const termObj =
    quotation.modeOfTransportTerm && typeof quotation.modeOfTransportTerm === 'object'
      ? quotation.modeOfTransportTerm
      : null;
  const code = String(
    quotation.modeOfTransportCode ||
      termObj?.termCode ||
      quotation.modeOfTransport ||
      ''
  ).trim();
  if (code) return code;
  return String(quotation.modeOfTransportName || termObj?.termName || '').trim();
};

/**
 * Builds dynamic Mode of Transport dropdown options from active Term Master entries,
 * preserving any previously saved historical or inactive selection without replacing it.
 */
export const buildTransportModeOptions = (
  activeTransportTerms = [],
  savedFields = {}
) => {
  const options = (Array.isArray(activeTransportTerms) ? activeTransportTerms : []).map((t) => ({
    value: String(t._id),
    _id: String(t._id),
    termCode: String(t.termCode || '').trim().toUpperCase(),
    termName: String(t.termName || '').trim(),
    isInactive: false,
  }));

  const savedId = savedFields?.modeOfTransportTerm
    ? String(savedFields.modeOfTransportTerm._id || savedFields.modeOfTransportTerm)
    : '';
  const savedCode = String(
    savedFields?.modeOfTransportCode ||
      savedFields?.modeOfTransportTerm?.termCode ||
      savedFields?.modeOfTransport ||
      ''
  )
    .trim()
    .toUpperCase();
  const savedName = String(
    savedFields?.modeOfTransportName ||
      savedFields?.modeOfTransportTerm?.termName ||
      ''
  ).trim();

  let selectedValue = '';

  if (savedId) {
    const activeById = options.find((opt) => opt._id === savedId);
    if (activeById) {
      selectedValue = activeById.value;
    } else {
      const preservedValue = savedId;
      options.push({
        value: preservedValue,
        _id: savedId,
        termCode: savedCode || savedName || 'SAVED',
        termName: savedName,
        isInactive: true,
      });
      selectedValue = preservedValue;
    }
  } else if (savedCode) {
    const activeByCode = options.find(
      (opt) => opt.termCode === savedCode || opt.termName.toUpperCase() === savedCode
    );
    if (activeByCode) {
      selectedValue = activeByCode.value;
    } else {
      const preservedValue = `historical:${savedCode}`;
      options.push({
        value: preservedValue,
        _id: '',
        termCode: savedCode,
        termName: savedName,
        isInactive: true,
      });
      selectedValue = preservedValue;
    }
  }

  return { options, selectedValue };
};
