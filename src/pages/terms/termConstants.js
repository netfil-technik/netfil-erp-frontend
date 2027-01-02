import { Truck, CreditCard, Clock, Box, Ship, ClipboardCheck } from 'lucide-react';

export const TAB_DELIVERY = 'DELIVERY';
export const TAB_PAYMENT = 'PAYMENT';
export const TAB_LEAD_TIME = 'LEAD_TIME';
export const TAB_MODEL = 'MODEL';
export const TAB_MODE_OF_TRANSPORT = 'MODE_OF_TRANSPORT';
export const TAB_DELIVERY_REQUIREMENT = 'DELIVERY_REQUIREMENT';
export const TAB_ALL = 'ALL';

export const normalizeTermType = (type) => {
  if (!type) return TAB_DELIVERY;
  const key = String(type).trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (key === 'DELIVERY' || key === 'DELIVERY_TERM') return TAB_DELIVERY;
  if (key === 'PAYMENT' || key === 'PAYMENT_TERM') return TAB_PAYMENT;
  if (key === 'LEAD_TIME' || key === 'LEADTIME' || key === 'FREIGHT' || key === 'FREIGHT_TERM') return TAB_LEAD_TIME;
  if (key === 'MODEL' || key === 'MODEL_TERM') return TAB_MODEL;
  if (
    key === 'MODE_OF_TRANSPORT' ||
    key === 'MODEOFTRANSPORT' ||
    key === 'TRANSPORT' ||
    key === 'TRANSPORT_MODE' ||
    key === 'MODE_OF_TRANSPORT_TERM'
  ) {
    return TAB_MODE_OF_TRANSPORT;
  }
  if (
    key === 'DELIVERY_REQUIREMENT' ||
    key === 'DELIVERY_REQUIREMENTS' ||
    key === 'DELIVERYREQUIREMENT'
  ) {
    return TAB_DELIVERY_REQUIREMENT;
  }
  return key;
};

export const TERM_TYPE_META = {
  [TAB_DELIVERY]: {
    value: TAB_DELIVERY,
    label: 'Delivery Term',
    pluralLabel: 'Delivery Terms',
    icon: Truck,
    badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
    pillIconClass: 'bg-blue-100 text-blue-700',
    iconTextClass: 'text-blue-600',
    example: 'Ex-Works, Door Delivery, FOB Mumbai, CIF, FOR Site',
  },
  [TAB_PAYMENT]: {
    value: TAB_PAYMENT,
    label: 'Payment Term',
    pluralLabel: 'Payment Terms',
    icon: CreditCard,
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    pillIconClass: 'bg-emerald-100 text-emerald-700',
    iconTextClass: 'text-emerald-600',
    example: '100% Advance, 30 Days Net, 50% Advance & 50% Against Dispatch',
  },
  [TAB_LEAD_TIME]: {
    value: TAB_LEAD_TIME,
    label: 'Lead Time',
    pluralLabel: 'Lead Time',
    icon: Clock,
    badgeClass: 'bg-violet-50 text-violet-800 border-violet-200',
    pillIconClass: 'bg-violet-100 text-violet-700',
    iconTextClass: 'text-violet-600',
    example: '3-4 Weeks from receipt of technically & commercially clear PO',
  },
  [TAB_MODEL]: {
    value: TAB_MODEL,
    label: 'Model',
    pluralLabel: 'Models',
    icon: Box,
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    pillIconClass: 'bg-amber-100 text-amber-700',
    iconTextClass: 'text-amber-600',
    example: 'NF-HEPA-13, NF-ULPA-15, Standard Flange Filter Model',
  },
  [TAB_MODE_OF_TRANSPORT]: {
    value: TAB_MODE_OF_TRANSPORT,
    label: 'Mode of Transport',
    pluralLabel: 'Mode of Transport',
    icon: Ship,
    badgeClass: 'bg-cyan-50 text-cyan-800 border-cyan-200',
    pillIconClass: 'bg-cyan-100 text-cyan-700',
    iconTextClass: 'text-cyan-600',
    example: 'Road Transport (ROAD), Air Transport (AIR), Sea Transport (SEA)',
  },
  [TAB_DELIVERY_REQUIREMENT]: {
    value: TAB_DELIVERY_REQUIREMENT,
    label: 'Delivery Requirement',
    pluralLabel: 'Delivery Requirements',
    icon: ClipboardCheck,
    badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
    pillIconClass: 'bg-teal-100 text-teal-700',
    iconTextClass: 'text-teal-600',
    example: 'Door delivery to Plant 1 with test certificate & palletized packing',
  },
};

export const TERM_TYPE_LIST = [
  TERM_TYPE_META[TAB_DELIVERY],
  TERM_TYPE_META[TAB_PAYMENT],
  TERM_TYPE_META[TAB_LEAD_TIME],
  TERM_TYPE_META[TAB_MODE_OF_TRANSPORT],
  TERM_TYPE_META[TAB_DELIVERY_REQUIREMENT],
];

export const getTermTypeMeta = (type) => {
  const normalized = normalizeTermType(type);
  return TERM_TYPE_META[normalized] || TERM_TYPE_META[TAB_DELIVERY];
};

export const formatMasterTermValue = (term) => {
  if (!term) return '';
  return term.description ? `${term.termName} - ${term.description}` : term.termName;
};

export const findMatchingMasterTermValue = (termsList = [], currentValue = '') => {
  if (!currentValue || !Array.isArray(termsList)) return '';
  const match = termsList.find((t) => {
    const withDesc = formatMasterTermValue(t);
    return t.termName === currentValue || withDesc === currentValue;
  });
  return match ? formatMasterTermValue(match) : '';
};

export const groupActiveTermsByType = (termsData) => {
  const allTerms =
    termsData?.terms && Array.isArray(termsData.terms)
      ? termsData.terms
      : Array.isArray(termsData?.data)
        ? termsData.data
        : Array.isArray(termsData)
          ? termsData
          : [];

  const active = allTerms.filter((t) => t.isActive !== false && t.status !== 'inactive');
  return {
    deliveryTermsList: active.filter((t) => normalizeTermType(t.termType) === TAB_DELIVERY),
    paymentTermsList: active.filter((t) => normalizeTermType(t.termType) === TAB_PAYMENT),
    leadTimeTermsList: active.filter((t) => normalizeTermType(t.termType) === TAB_LEAD_TIME),
    modelTermsList: active.filter((t) => normalizeTermType(t.termType) === TAB_MODEL),
    transportModeTermsList: active.filter((t) => normalizeTermType(t.termType) === TAB_MODE_OF_TRANSPORT),
    deliveryRequirementTermsList: active.filter(
      (t) => normalizeTermType(t.termType) === TAB_DELIVERY_REQUIREMENT
    ),
  };
};

/**
 * Builds dropdown options from active Term Master entries while preserving an
 * already-saved historical term if it was later deactivated.
 */
export const buildMasterTermSelectOptions = (
  activeTerms = [],
  savedTermId = '',
  savedSnapshot = null,
  savedText = ''
) => {
  const seen = new Set();
  const options = [];

  for (const t of Array.isArray(activeTerms) ? activeTerms : []) {
    if (!t || !t._id) continue;
    const idStr = String(t._id);
    if (seen.has(idStr)) continue;
    seen.add(idStr);
    options.push({
      _id: idStr,
      termName: t.termName || '',
      description: t.description || '',
      label: formatMasterTermValue(t),
      isInactiveHistorical: false,
    });
  }

  const cleanSavedId =
    savedTermId && typeof savedTermId === 'object'
      ? String(savedTermId._id || savedTermId.id || '')
      : String(savedTermId || '').trim();

  if (cleanSavedId && !seen.has(cleanSavedId)) {
    const histName =
      savedSnapshot?.termName ||
      (typeof savedTermId === 'object' ? savedTermId.termName : '') ||
      savedText ||
      'Saved Historical Term';
    const histDesc =
      savedSnapshot?.description ||
      (typeof savedTermId === 'object' ? savedTermId.description : '') ||
      '';
    const baseLabel = histDesc ? `${histName} - ${histDesc}` : histName;
    options.unshift({
      _id: cleanSavedId,
      termName: histName,
      description: histDesc,
      label: `${baseLabel} (Inactive / Historical)`,
      isInactiveHistorical: true,
    });
  }

  return options;
};
