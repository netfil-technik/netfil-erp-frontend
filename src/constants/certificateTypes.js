export const CERTIFICATE_TYPES = [
  {
    code: 'PRE_TEST',
    slug: 'pre-test',
    path: '/certificates/pre-test',
    label: 'Pre-Test Certificate',
    shortLabel: 'Pre-Test',
    isImplemented: true,
    eligibleProductTypes: ['FILTER'],
    phase: 'Phase 1',
  },
  {
    code: 'AHU_LEAKAGE_TEST',
    slug: 'ahu-leakage-test',
    path: '/certificates/ahu-leakage-test',
    label: 'AHU Leakage Test Certificate',
    shortLabel: 'AHU Leakage Test',
    isImplemented: false,
    eligibleProductTypes: ['AHU'],
    phase: 'Future Phase',
  },
  {
    code: 'PAO_LEAK_TEST',
    slug: 'pao-leak-test',
    path: '/certificates/pao-leak-test',
    label: 'PAO Leak Test',
    shortLabel: 'PAO Leak Test',
    isImplemented: true,
    eligibleProductTypes: ['FILTER'],
    phase: 'Phase 2',
  },
  {
    code: 'HEPA_FILTER_TEST',
    slug: 'hepa-filter-test',
    path: '/certificates/hepa-filter-test',
    label: 'HEPA Filter Test Certificate',
    shortLabel: 'HEPA Filter Test',
    isImplemented: false,
    eligibleProductTypes: ['FILTER'],
    phase: 'Future Phase',
  },
  {
    code: 'FINE_FILTER_TEST',
    slug: 'fine-filter-test',
    path: '/certificates/fine-filter-test',
    label: 'Fine Filter Test Certificate',
    shortLabel: 'Fine Filter Test',
    isImplemented: false,
    eligibleProductTypes: ['FILTER'],
    phase: 'Future Phase',
  },
  {
    code: 'WATER_COIL_TEST',
    slug: 'water-coil-test',
    path: '/certificates/water-coil-test',
    label: 'Water Coil Test Certificate',
    shortLabel: 'Water Coil Test',
    isImplemented: false,
    eligibleProductTypes: ['COIL'],
    phase: 'Future Phase',
  },
  {
    code: 'STEAM_COIL_TEST',
    slug: 'steam-coil-test',
    path: '/certificates/steam-coil-test',
    label: 'Steam Coil Test Certificate',
    shortLabel: 'Steam Coil Test',
    isImplemented: false,
    eligibleProductTypes: ['COIL'],
    phase: 'Future Phase',
  },
];

export const CERTIFICATE_TYPE_BY_SLUG = new Map(
  CERTIFICATE_TYPES.map((t) => [t.slug, t])
);

export const CERTIFICATE_TYPE_BY_CODE = new Map(
  CERTIFICATE_TYPES.map((t) => [t.code, t])
);

export const PRE_TEST_SAMPLE_COMMENT_TEMPLATE =
  'Filter tested at rated airflow; pressure drop and operating parameters recorded as per test observation.';

export const PAO_LEAK_TEST_TEMPLATE = {
  testCarriedOut: 'PAO Leak Test',
  acceptanceCriteria: 'ACCEPTANCE CRITERIA : AS PER ISO-14644-1 LEAKAGE SHOULD NOT BE MORE THAN 0.01%',
  maxLeakagePercent: 0.01,
  certificationDeclaration: 'CERTIFIED THAT THE TEST IS CARRIED OUT IN ACCORDANCE WITH ISO-14644-1',
  carriedOutByCompany: 'M/s Netfil Technik Pvt. Ltd.',
  witnessedByCompany: 'M/s Netfil Technik Pvt. Ltd.',
  defaultEquipment: {
    equipmentUsed: 'Aerosol Photometer\nModel No. - ATI, 2I, Sr. No. 29282',
    calibrationDate: '07-Mar-23',
    dueDate: '06-Mar-24',
    traceability: 'ATI',
  },
  resultOptions: ['OK', 'PASS', 'FAIL', 'NOT OK'],
};

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export const formatCertDateInput = (val) => {
  const d = val ? new Date(val) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  const ist = new Date(d.getTime() + IST_OFFSET_MS);
  const year = ist.getUTCFullYear();
  const month = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const day = String(ist.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const formatCertDateDisplay = (val) => {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
};
