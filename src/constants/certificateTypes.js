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
    code: 'COIL_TEST_CERTIFICATE',
    slug: 'coil-test',
    path: '/certificates/coil-test',
    label: 'Coil Test Certificate',
    shortLabel: 'Coil Test',
    isImplemented: true,
    eligibleProductTypes: ['AHU'],
    phase: 'Phase 3',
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

export const COIL_TEST_TEMPLATE = {
  title: 'TEST CERTIFICATE',
  standardUsed: 'Standard Used for testing: AHRI Std.- 410',
  standardCode: 'AHRI Std.- 410',
  orientationOptions: ['L.H.S.', 'R.H.S.'],
  methodOptions: ['M.T.', 'Counting', 'V.C.', 'HT'],
  remarkOptions: ['OK', 'FAILED'],
  workflowStatuses: [
    'DRAFT',
    'PENDING_QC',
    'QC_IN_PROGRESS',
    'QC_SUBMITTED',
    'READY_FOR_CERTIFICATE',
    'RETURNED_FOR_CORRECTION',
    'GENERATED',
  ],
  inspectionRows: [
    { srNo: '1', key: 'finLength', description: 'Fin Length', uom: 'mm', defaultMethod: 'M.T.' },
    { srNo: '2', key: 'finHeight', description: 'Fin Height', uom: 'mm', defaultMethod: 'M.T.' },
    { srNo: '3', key: 'overallLength', description: 'Overall Length', uom: 'mm', defaultMethod: 'M.T.' },
    { srNo: '4', key: 'overallHeight', description: 'Overall Height', uom: 'mm', defaultMethod: 'M.T.' },
    { srNo: '5', key: 'fpi', description: 'Fins Per Inch(FPI)', uom: 'Nos', defaultMethod: 'Counting' },
    { srNo: '6', key: 'overallDepth', description: 'Overall Depth', uom: 'mm', defaultMethod: 'M.T.' },
    { srNo: '7', key: 'uBendHeight', description: 'U Bend Height', uom: 'mm', defaultMethod: 'M.T.' },
    { srNo: '8', key: 'headerConnectionOd', description: 'Header Connection (OD)', uom: 'mm', defaultMethod: 'V.C.' },
    { srNo: '9', key: 'pressureTest', description: 'Hydraulic/Nitrogen Pressure Test', uom: '', defaultMethod: 'HT' },
  ],
  airSideRows: [
    { key: 'faceVelocity', label: 'Face Velocity', uom: 'ft/min' },
    { key: 'enteringDryWetBulbTemp', label: 'Entering Dry/Wet Bulb Temperature', uom: '°C' },
    { key: 'leavingDryWetBulbTemp', label: 'Leaving Dry/Wet Bulb Temperature', uom: '°C' },
    { key: 'totalHeat', label: 'Total Heat', uom: 'kW' },
  ],
  liquidSideRows: [
    { key: 'liquidTypePercent', label: 'Liquid Type: Water', uom: '%' },
    { key: 'enteringLeavingLiquidTemp', label: 'Entering/Leaving Liquid Temp.', uom: '°C' },
    { key: 'waterMassFlow', label: 'Water Mass Flow', uom: 'kg/s' },
    { key: 'workingPressure', label: 'WORKING PRESSURE', uom: 'kg/cm²' },
    { key: 'designPressure', label: 'Design Pressure', uom: 'kg/cm²' },
  ],
  mocRows: [
    { key: 'coilFins', description: 'Coil Fins', defaultUom: 'mm' },
    { key: 'tube', description: 'Tube', defaultUom: 'mm' },
    { key: 'casing', description: 'Casing', defaultUom: 'mm' },
    { key: 'header', description: 'I/L & O/L Header', defaultUom: '-' },
  ],
  abbreviations: [
    { abbr: 'M.O.T.', meaning: 'Method of Test' },
    { abbr: 'M.T.', meaning: 'Measuring Tape' },
    { abbr: 'FPI', meaning: 'Fins per inch' },
    { abbr: 'V.C', meaning: 'Vernier Caliper' },
    { abbr: 'SS', meaning: 'Stainless Steel' },
    { abbr: 'MOC', meaning: 'Material of Construction' },
    { abbr: 'L', meaning: 'Length' },
    { abbr: 'W', meaning: 'Width' },
    { abbr: 'RHS', meaning: 'Right hand side' },
    { abbr: 'LHS', meaning: 'Left hand side' },
    { abbr: 'I/L & O/L', meaning: 'Inlet & Outlet' },
    { abbr: 'OD', meaning: 'Outside Diameter' },
    { abbr: 'UOM', meaning: 'Unit of Measurement' },
    { abbr: 'HT', meaning: 'Hydro Test' },
    { abbr: 'MS', meaning: 'Mild Steel' },
  ],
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

export const getCoilWorkflowBadgeMeta = (status, overallQcResult = 'PENDING') => {
  const s = String(status || '').toUpperCase();
  const res = String(overallQcResult || 'PENDING').toUpperCase();
  switch (s) {
    case 'DRAFT':
      return { status: 'draft', label: 'Draft (Spec)' };
    case 'PENDING_QC':
      return { status: 'pending', label: 'Pending QC' };
    case 'QC_IN_PROGRESS':
      return { status: 'in_progress', label: 'QC In Progress' };
    case 'QC_SUBMITTED':
      return res === 'FAILED'
        ? { status: 'rejected', label: 'QC Failed (On Hold)' }
        : { status: 'active', label: 'QC Submitted' };
    case 'READY_FOR_CERTIFICATE':
      return { status: 'active', label: 'Ready for Certificate' };
    case 'RETURNED_FOR_CORRECTION':
      return { status: 'rejected', label: 'Returned for Correction' };
    case 'GENERATED':
      return { status: 'active', label: 'Generated' };
    default:
      return { status: 'draft', label: 'Spec Not Started' };
  }
};
