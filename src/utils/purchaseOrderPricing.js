export const roundCurrency = (value) => {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
};

export const getCurrencySymbol = (currency = 'INR') => {
  const code = String(currency || 'INR').trim().toUpperCase();
  if (code === 'USD') return '$';
  if (code === 'EUR') return '€';
  if (code === 'GBP') return '£';
  if (code === 'INR') return '₹';
  return code;
};

export const formatOrderMoney = (amount, currency = 'INR') => {
  const symbol = getCurrencySymbol(currency);
  const num = Number(amount) || 0;
  const locale = String(currency || 'INR').toUpperCase() === 'INR' ? 'en-IN' : 'en-US';
  return `${symbol} ${num.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

/**
 * Resolves ONLY the explicitly approved Item Catalog purchase price.
 * Pending or rejected Raw Material prices are never returned as approved prices.
 */
export const resolveCatalogApprovedPrice = (itemDoc) => {
  if (!itemDoc || typeof itemDoc !== 'object') {
    return {
      hasApprovedPrice: false,
      approvedUnitPrice: null,
      approvedCurrency: 'INR',
      priceApprovalStatus: 'NOT_SUBMITTED',
      unavailableReason: 'Master item details unavailable.',
    };
  }

  const rawApproved = itemDoc.purchasePrice;
  const status = itemDoc.priceApprovalStatus || 'NOT_SUBMITTED';
  const approvedCurrency = String(itemDoc.purchaseCurrency || 'INR').trim().toUpperCase() || 'INR';

  const hasApproved =
    rawApproved !== null &&
    rawApproved !== undefined &&
    String(rawApproved).trim() !== '' &&
    Number.isFinite(Number(rawApproved)) &&
    Number(rawApproved) >= 0;

  if (!hasApproved) {
    let unavailableReason = 'Approved purchase price is unavailable in Item Catalog.';
    if (status === 'PENDING_APPROVAL') {
      unavailableReason = 'Submitted price is pending approval; pending prices cannot be used.';
    } else if (status === 'REJECTED') {
      unavailableReason = 'Latest submitted price was rejected and no prior approved price exists.';
    }
    return {
      hasApprovedPrice: false,
      approvedUnitPrice: null,
      approvedCurrency,
      priceApprovalStatus: status,
      unavailableReason,
    };
  }

  return {
    hasApprovedPrice: true,
    approvedUnitPrice: roundCurrency(Number(rawApproved)),
    approvedCurrency,
    priceApprovalStatus: status,
    unavailableReason: '',
  };
};

/**
 * Computes line-level Gross Amount, Discount Amount, Net Amount, Tax, and Total.
 * Supports percentage discount (0-100%) and preserves historical flat discount fallback.
 */
export const calculatePurchaseOrderLine = (line = {}) => {
  const qtyRaw = Number(line.quantity ?? line.requestedQuantity);
  const qty = Number.isFinite(qtyRaw) && qtyRaw > 0 ? qtyRaw : 0;

  const rateRaw = Number(line.unitRate);
  const unitRate = Number.isFinite(rateRaw) && rateRaw >= 0 ? rateRaw : 0;

  const grossAmount = roundCurrency(qty * unitRate);

  const hasPct =
    line.discountPercentage !== undefined &&
    line.discountPercentage !== null &&
    String(line.discountPercentage).trim() !== '';

  let discountPercentage = 0;
  let discountAmount = 0;

  if (hasPct) {
    const pctNum = Number(line.discountPercentage);
    const boundedPct = Number.isFinite(pctNum) ? Math.max(0, Math.min(100, pctNum)) : 0;
    discountPercentage = roundCurrency(boundedPct);
    discountAmount = roundCurrency((grossAmount * discountPercentage) / 100);
  } else if (
    line.discountAmount !== undefined &&
    line.discountAmount !== null &&
    String(line.discountAmount).trim() !== ''
  ) {
    const flatNum = Number(line.discountAmount);
    discountAmount = roundCurrency(Math.max(0, Math.min(grossAmount, Number.isFinite(flatNum) ? flatNum : 0)));
    discountPercentage = grossAmount > 0 ? roundCurrency((discountAmount / grossAmount) * 100) : 0;
  } else if (
    line.discount !== undefined &&
    line.discount !== null &&
    String(line.discount).trim() !== ''
  ) {
    const legacyFlat = Number(line.discount);
    discountAmount = roundCurrency(Math.max(0, Math.min(grossAmount, Number.isFinite(legacyFlat) ? legacyFlat : 0)));
    discountPercentage = grossAmount > 0 ? roundCurrency((discountAmount / grossAmount) * 100) : 0;
  }

  const netAmount = roundCurrency(Math.max(0, grossAmount - discountAmount));

  const taxRateRaw = Number(line.taxRate);
  const taxRate = Number.isFinite(taxRateRaw) && taxRateRaw >= 0 ? Math.min(100, taxRateRaw) : 0;
  const lineTax = roundCurrency((netAmount * taxRate) / 100);
  const lineAmount = roundCurrency(netAmount + lineTax);

  return {
    ...line,
    grossAmount,
    discountPercentage,
    discountAmount,
    netAmount,
    lineTax,
    lineAmount,
  };
};

/**
 * Computes Order Summary: Subtotal, Total Discount, Taxable Amount, Applicable GST/Taxes, Grand Total.
 */
export const calculatePurchaseOrderSummary = (lines = [], { freight = 0, otherCharges = 0 } = {}) => {
  let subtotal = 0;
  let totalDiscount = 0;
  let taxableAmount = 0;
  let totalTax = 0;
  let totalQuantity = 0;

  const itemsWithAmounts = (Array.isArray(lines) ? lines : []).map((line) => {
    const computed = calculatePurchaseOrderLine(line);
    const qty = Number(line.quantity ?? line.requestedQuantity);
    subtotal += computed.grossAmount;
    totalDiscount += computed.discountAmount;
    taxableAmount += computed.netAmount;
    totalTax += computed.lineTax;
    totalQuantity += Number.isFinite(qty) && qty > 0 ? qty : 0;
    return computed;
  });

  const roundedSubtotal = roundCurrency(subtotal);
  const roundedDiscount = roundCurrency(totalDiscount);
  const roundedTaxable = roundCurrency(taxableAmount);
  const roundedTax = roundCurrency(totalTax);
  const frt = roundCurrency(Math.max(0, Number(freight) || 0));
  const oth = roundCurrency(Math.max(0, Number(otherCharges) || 0));
  const grandTotal = roundCurrency(roundedTaxable + roundedTax + frt + oth);

  return {
    subtotal: roundedSubtotal,
    totalDiscount: roundedDiscount,
    taxableAmount: roundedTaxable,
    totalTax: roundedTax,
    freight: frt,
    otherCharges: oth,
    grandTotal,
    totalQuantity,
    itemsWithAmounts,
  };
};
