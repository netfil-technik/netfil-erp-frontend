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
  {
    code: 'AHU_TEST_CERTIFICATE',
    slug: 'ahu-test-certificate',
    path: '/certificates/ahu-test-certificate',
    label: 'AHU Test Certificate',
    shortLabel: 'AHU Test',
    isImplemented: true,
    eligibleProductTypes: ['AHU'],
    phase: 'Phase 4',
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

const SHARED_WORKFLOW_STATUSES = [
  'DRAFT',
  'PENDING_QC',
  'QC_IN_PROGRESS',
  'QC_SUBMITTED',
  'READY_FOR_CERTIFICATE',
  'RETURNED_FOR_CORRECTION',
  'GENERATED',
];

const SHARED_ORIENTATION_OPTIONS = ['L.H.S.', 'R.H.S.'];
const SHARED_REMARK_OPTIONS = ['OK', 'FAILED'];
const STANDARD_METHOD_OPTIONS = ['M.T.', 'Counting', 'V.C.', 'HT'];
const DE_FREEZE_METHOD_OPTIONS = ['M.T.', 'Counting', 'V.C.', 'AQ', 'HT'];

const STANDARD_INSPECTION_COL_LABELS = {
  srNo: 'Sr.No.',
  description: 'Description',
  specification: 'Specification',
  observation: 'Observation',
  remark: 'Remark',
  method: 'Test Method/Instrument',
};

const DE_FREEZE_INSPECTION_COL_LABELS = {
  srNo: 'SR.NO.',
  description: 'DESCRIPTION',
  specification: 'SPECIFIED',
  observation: 'OBSERVATIONS',
  remark: 'Remark',
  method: 'M.O.T.',
};

const STANDARD_ABBREVIATIONS = [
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
];

const DE_FREEZE_ABBREVIATIONS = [
  { abbr: 'M.O.T', meaning: 'METHOD OF TEST' },
  { abbr: 'TP', meaning: 'TOP PLATE' },
  { abbr: 'BP', meaning: 'BOTTOM PLATE' },
  { abbr: 'M.T.', meaning: 'MEASURING TAPE' },
  { abbr: 'FPI', meaning: 'FIN PER INCH' },
  { abbr: 'AQ', meaning: 'AQUA' },
  { abbr: 'V.C', meaning: 'VERNIER CALIPER' },
  { abbr: 'AL', meaning: 'ALUMINIUM' },
  { abbr: 'CU', meaning: 'COPPER' },
  { abbr: 'SS', meaning: 'STAINLESS STEEL' },
];

const STANDARD_MOC_ROWS = [
  { key: 'coilFins', description: 'Coil Fins', defaultUom: 'mm' },
  { key: 'tube', description: 'Tube', defaultUom: 'mm' },
  { key: 'casing', description: 'Casing', defaultUom: 'mm' },
  { key: 'header', description: 'I/L & O/L Header', defaultUom: '-' },
];

const DE_FREEZE_MOC_ROWS = [
  { key: 'coilFins', description: 'Coil Fins', defaultUom: 'mm' },
  { key: 'tube', description: 'Coil Tube', defaultUom: 'mm' },
  { key: 'casing', description: 'Casing', defaultUom: 'mm' },
  { key: 'header', description: 'I/L & O/L Header', defaultUom: '-' },
];

const STANDARD_AIR_SIDE_ROWS = [
  { key: 'faceVelocity', label: 'Face Velocity', uom: 'ft/min' },
  { key: 'enteringDryWetBulbTemp', label: 'Entering Dry/Wet Bulb Temperature', uom: '°C' },
  { key: 'leavingDryWetBulbTemp', label: 'Leaving Dry/Wet Bulb Temperature', uom: '°C' },
  { key: 'totalHeat', label: 'Total Heat', uom: 'kW' },
];

const STEAM_INSPECTION_ROWS = [
  { srNo: '1', key: 'finLength', description: 'Fin Length', uom: 'mm', defaultMethod: 'M.T.' },
  { srNo: '2', key: 'finHeight', description: 'Fin Height', uom: 'mm', defaultMethod: 'M.T.' },
  { srNo: '3', key: 'overallLength', description: 'Overall Length', uom: 'mm', defaultMethod: 'M.T.' },
  { srNo: '4', key: 'overallHeight', description: 'Overall Height', uom: 'mm', defaultMethod: 'M.T.' },
  { srNo: '5', key: 'overallDepth', description: 'Overall Depth', uom: 'mm', defaultMethod: 'M.T.' },
  { srNo: '6', key: 'headerConnInletOd', description: 'Header Conn Inlet (OD)', uom: 'mm', prefix: 'ø ', defaultMethod: 'V.C.' },
  { srNo: '6', key: 'headerConnOutletOd', description: 'Header Conn Outlet (OD)', uom: 'mm', prefix: 'ø ', defaultMethod: 'V.C.' },
  { srNo: '9', key: 'pressureTest', description: 'Hydraulic Pressure Test', uom: '', defaultMethod: 'HT', required: true },
];

const STEAM_LIQUID_SIDE_ROWS = [
  { key: 'liquidTypePercent', label: 'Liquid Type: Steam', uom: '%' },
  { key: 'steamMassFlow', label: 'Steam Mass Flow', uom: 'kg/hr' },
  { key: 'workingPressure', label: 'WORKING PRESSURE', uom: 'kg/cm²' },
  { key: 'designPressure', label: 'Design Pressure', uom: 'kg/cm²' },
];

export const COIL_TEMPLATE_FAMILIES = {
  CHW: 'CHW',
  STEAM: 'STEAM',
};

export const COIL_TEMPLATE_FAMILY_LABELS = {
  CHW: 'CHW',
  STEAM: 'STEAM COIL',
};

export const COIL_CERTIFICATE_TEMPLATES = {
  CHW: {
    templateCode: 'CHW',
    templateFamily: COIL_TEMPLATE_FAMILIES.CHW,
    title: 'TEST CERTIFICATE',
    descriptionDefault: 'Chilled Water Coil',
    metadataLayout: 'STANDARD',
    standardUsed: 'Standard Used for testing: AHRI Std.- 410',
    standardCode: 'AHRI Std.- 410',
    orientationOptions: SHARED_ORIENTATION_OPTIONS,
    methodOptions: STANDARD_METHOD_OPTIONS,
    remarkOptions: SHARED_REMARK_OPTIONS,
    workflowStatuses: SHARED_WORKFLOW_STATUSES,
    inspectionColumnLabels: STANDARD_INSPECTION_COL_LABELS,
    inspectionRows: [
      { srNo: '1', key: 'finLength', description: 'Fin Length', uom: 'mm', defaultMethod: 'M.T.' },
      { srNo: '2', key: 'finHeight', description: 'Fin Height', uom: 'mm', defaultMethod: 'M.T.' },
      { srNo: '3', key: 'overallLength', description: 'Overall Length', uom: 'mm', defaultMethod: 'M.T.' },
      { srNo: '4', key: 'overallHeight', description: 'Overall Height', uom: 'mm', defaultMethod: 'M.T.' },
      { srNo: '5', key: 'fpi', description: 'Fins Per Inch(FPI)', uom: 'Nos', defaultMethod: 'Counting' },
      { srNo: '6', key: 'overallDepth', description: 'Overall Depth', uom: 'mm', defaultMethod: 'M.T.' },
      { srNo: '7', key: 'uBendHeight', description: 'U Bend Height', uom: 'mm', defaultMethod: 'M.T.' },
      { srNo: '8', key: 'headerConnectionOd', description: 'Header Connection (OD)', uom: 'mm', prefix: 'ø ', defaultMethod: 'V.C.' },
      { srNo: '9', key: 'pressureTest', description: 'Hydraulic/Nitrogen Pressure Test', uom: '', defaultMethod: 'HT', required: true },
    ],
    airSideTitle: 'AIR SIDE INFORMATION',
    airSideRows: STANDARD_AIR_SIDE_ROWS,
    liquidSideTitle: 'LIQUID SIDE INFORMATION',
    liquidSideRows: [
      { key: 'liquidTypePercent', label: 'Liquid Type: Water', uom: '%' },
      { key: 'enteringLeavingLiquidTemp', label: 'Entering/Leaving Liquid Temp.', uom: '°C' },
      { key: 'waterMassFlow', label: 'Water Mass Flow', uom: 'kg/s' },
      { key: 'workingPressure', label: 'WORKING PRESSURE', uom: 'kg/cm²' },
      { key: 'designPressure', label: 'Design Pressure', uom: 'kg/cm²' },
    ],
    mocTitle: '',
    mocColumns: { description: 'Description', moc: 'MOC', thickness: 'Thickness/size', uom: 'UOM' },
    mocRows: STANDARD_MOC_ROWS,
    abbreviations: STANDARD_ABBREVIATIONS,
  },
  STEAM: {
    templateCode: 'STEAM',
    templateFamily: COIL_TEMPLATE_FAMILIES.STEAM,
    title: 'TEST CERTIFICATE',
    descriptionDefault: 'Steam Coil',
    metadataLayout: 'STANDARD',
    standardUsed: 'Standard Used for testing: AHRI Std.- 410',
    standardCode: 'AHRI Std.- 410',
    orientationOptions: SHARED_ORIENTATION_OPTIONS,
    methodOptions: STANDARD_METHOD_OPTIONS,
    remarkOptions: SHARED_REMARK_OPTIONS,
    workflowStatuses: SHARED_WORKFLOW_STATUSES,
    inspectionColumnLabels: STANDARD_INSPECTION_COL_LABELS,
    inspectionRows: STEAM_INSPECTION_ROWS,
    airSideTitle: 'AIR SIDE INFORMATION',
    airSideRows: STANDARD_AIR_SIDE_ROWS,
    liquidSideTitle: 'LIQUID SIDE INFORMATION',
    liquidSideRows: STEAM_LIQUID_SIDE_ROWS,
    mocTitle: '',
    mocColumns: { description: 'Description', moc: 'MOC', thickness: 'Thickness/size', uom: 'UOM' },
    mocRows: STANDARD_MOC_ROWS,
    abbreviations: STANDARD_ABBREVIATIONS,
  },
  PRE_HEATER_STEAM: {
    templateCode: 'PRE_HEATER_STEAM',
    templateFamily: COIL_TEMPLATE_FAMILIES.STEAM,
    title: 'TEST CERTIFICATE',
    descriptionDefault: 'PRE HEATER STEAM COIL',
    metadataLayout: 'STANDARD',
    standardUsed: 'Standard Used for testing: AHRI Std.- 410',
    standardCode: 'AHRI Std.- 410',
    orientationOptions: SHARED_ORIENTATION_OPTIONS,
    methodOptions: STANDARD_METHOD_OPTIONS,
    remarkOptions: SHARED_REMARK_OPTIONS,
    workflowStatuses: SHARED_WORKFLOW_STATUSES,
    inspectionColumnLabels: STANDARD_INSPECTION_COL_LABELS,
    inspectionRows: STEAM_INSPECTION_ROWS,
    airSideTitle: 'AIR SIDE INFORMATION',
    airSideRows: STANDARD_AIR_SIDE_ROWS,
    liquidSideTitle: 'LIQUID SIDE INFORMATION',
    liquidSideRows: STEAM_LIQUID_SIDE_ROWS,
    mocTitle: '',
    mocColumns: { description: 'Description', moc: 'MOC', thickness: 'Thickness/size', uom: 'UOM' },
    mocRows: STANDARD_MOC_ROWS,
    abbreviations: STANDARD_ABBREVIATIONS,
  },
  DE_FREEZE: {
    templateCode: 'DE_FREEZE',
    templateFamily: COIL_TEMPLATE_FAMILIES.STEAM,
    title: 'TEST CERTIFICATE',
    descriptionDefault: 'DE FREEZE STEAM COIL',
    metadataLayout: 'DE_FREEZE',
    standardUsed: 'Testing According to AHRI Std.- 410',
    standardCode: 'AHRI Std.- 410',
    orientationOptions: SHARED_ORIENTATION_OPTIONS,
    methodOptions: DE_FREEZE_METHOD_OPTIONS,
    remarkOptions: SHARED_REMARK_OPTIONS,
    workflowStatuses: SHARED_WORKFLOW_STATUSES,
    inspectionColumnLabels: DE_FREEZE_INSPECTION_COL_LABELS,
    inspectionRows: [
      { srNo: '1', key: 'finLength', description: 'Fin Length (mm)', uom: 'mm', defaultMethod: 'M.T.' },
      { srNo: '2', key: 'finHeight', description: 'Fin Height (mm)', uom: 'mm', defaultMethod: 'M.T.' },
      { srNo: '3', key: 'overallLengthTp', description: 'Overall Length - TP', uom: 'mm', defaultMethod: 'M.T.' },
      { srNo: '4', key: 'overallLengthBp', description: 'Overall Length - BP', uom: 'mm', defaultMethod: 'M.T.' },
      { srNo: '5', key: 'overallHeight', description: 'Overall Height', uom: 'mm', defaultMethod: 'M.T.' },
      { srNo: '6', key: 'fpi', description: 'Fin / Inch', uom: 'Nos', defaultMethod: 'Counting' },
      { srNo: '7', key: 'overallDepth', description: 'Overall Depth', uom: 'mm', defaultMethod: 'M.T.' },
      { srNo: '8', key: 'headerConnInletOd', description: 'Header Inlet Conn.', uom: 'mm', prefix: 'ø ', defaultMethod: 'V.C.' },
      { srNo: '9', key: 'headerConnOutletOd', description: 'Header Outlet Conn.', uom: 'mm', prefix: 'ø ', defaultMethod: 'V.C.' },
      { srNo: '10', key: 'capillary', description: 'Capillary', uom: 'mm', defaultMethod: 'M.T.' },
      { srNo: '11', key: 'pressureTest', description: 'Hydraulic / Nitrogen Pressure Test', uom: '', defaultMethod: 'AQ', required: true },
    ],
    airSideTitle: 'AIR SIDE INFORMATION',
    airSideRows: [
      { key: 'airFlowRate', label: 'Air Flow Rate', uom: 'CMH' },
      { key: 'faceVelocity', label: 'Face Velocity', uom: 'FPM' },
      { key: 'enteringDryWetBulbTemp', label: 'Entering Dry/Wet Bulb Temp.', uom: '°C' },
      { key: 'leavingDryWetBulbTemp', label: 'Leaving Dry/Wet Bulb Temp.', uom: '°C' },
      { key: 'totalHeat', label: 'Total Heat', uom: 'KW' },
      { key: 'initialAirPressureDrop', label: 'Initial Air Pressure Drop', uom: 'INCH WG' },
      { key: 'maxAirPressureDrop', label: 'Maximum Air Pressure Drop', uom: 'INCH WG' },
    ],
    liquidSideTitle: 'STEAM SIDE INFORMATION',
    liquidSideRows: [
      { key: 'heatingMedium', label: 'Heating Medium', uom: '' },
      { key: 'enteringLeavingSteamTemp', label: 'Ent/Leaving Steam Temp.', uom: '°C' },
      { key: 'steamMassFlow', label: 'Steam Mass Flow', uom: 'Kg/hr' },
      { key: 'steamPressure', label: 'Steam Pressure', uom: 'Kg/cm²' },
      { key: 'designPressure', label: 'Design Pressure', uom: 'Kg/cm²' },
    ],
    mocTitle: 'MATERIAL MOC',
    mocColumns: { description: 'MATERIAL NAME', moc: 'MOC', thickness: 'THICKNESS / SIZE', uom: 'UOM' },
    mocRows: DE_FREEZE_MOC_ROWS,
    abbreviations: DE_FREEZE_ABBREVIATIONS,
  },
};

export const COIL_TYPE_TO_TEMPLATE_CODE = {
  CHW: 'CHW',
  CHILLED_WATER: 'CHW',
  CHILLED_WATER_COIL: 'CHW',
  BRINE: 'CHW',
  BRIAN: 'CHW',
  BRINE_COIL: 'CHW',
  DY: 'CHW',
  DY_COIL: 'CHW',
  THERMIC_FLUID: 'STEAM',
  THERMIC_FLUID_COIL: 'STEAM',
  THERMIC: 'STEAM',
  STEAM: 'STEAM',
  STEAM_COIL: 'STEAM',
  WIRE_WOUND_STEAM: 'STEAM',
  HOT_WATER: 'STEAM',
  HOT_WATER_COIL: 'STEAM',
  PRE_HEATER_STEAM: 'PRE_HEATER_STEAM',
  DE_FREEZE: 'DE_FREEZE',
};

export const COIL_MATERIAL_UTILITY_CONFIG = {
  CHW: {
    templateFamily: COIL_TEMPLATE_FAMILIES.CHW,
    tubeOptions: ['COPPER', 'SS'],
    fineOptions: ['ALUMINIUM', 'SS PLATE'],
    utilityOptions: ['CHW'],
  },
  BRINE: {
    templateFamily: COIL_TEMPLATE_FAMILIES.CHW,
    tubeOptions: ['COPPER', 'SS'],
    fineOptions: ['ALUMINIUM', 'SS PLATE'],
    utilityOptions: ['BRINE'],
  },
  DY: {
    templateFamily: COIL_TEMPLATE_FAMILIES.CHW,
    tubeOptions: [],
    fineOptions: [],
    utilityOptions: [],
  },
  THERMIC_FLUID: {
    templateFamily: COIL_TEMPLATE_FAMILIES.STEAM,
    tubeOptions: ['SS'],
    fineOptions: ['SS'],
    utilityOptions: ['THERMIC'],
  },
  STEAM: {
    templateFamily: COIL_TEMPLATE_FAMILIES.STEAM,
    tubeOptions: ['COPPER', 'SS'],
    fineOptions: ['ALUMINIUM', 'SS WIRE'],
    utilityOptions: ['STEAM'],
  },
  HOT_WATER: {
    templateFamily: COIL_TEMPLATE_FAMILIES.STEAM,
    tubeOptions: ['COPPER', 'SS'],
    fineOptions: ['ALUMINIUM', 'SS'],
    utilityOptions: ['HOT'],
  },
};

export const normalizeCoilTypeKey = (coilTypeCode = '') => {
  const raw = String(coilTypeCode || '')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!raw) return '';
  if (raw === 'BRIAN' || raw === 'BRINE_COIL' || raw === 'BRINE') return 'BRINE';
  if (raw === 'CHW' || raw === 'CHILLED_WATER' || raw === 'CHILLED_WATER_COIL') return 'CHW';
  if (raw === 'DY' || raw === 'DY_COIL') return 'DY';
  if (raw === 'THERMIC' || raw === 'THERMIC_FLUID' || raw === 'THERMIC_FLUID_COIL' || raw === 'THERMIC_FUILD') return 'THERMIC_FLUID';
  if (raw === 'HOT_WATER' || raw === 'HOT_WATER_COIL') return 'HOT_WATER';
  if (raw === 'PRE_HEATER_STEAM' || raw === 'PREHEATER_STEAM' || raw === 'PRE_HEATER') return 'PRE_HEATER_STEAM';
  if (raw === 'DE_FREEZE' || raw === 'DEFREEZE') return 'DE_FREEZE';
  if (raw === 'STEAM' || raw === 'STEAM_COIL' || raw === 'WIRE_WOUND_STEAM') return 'STEAM';
  if (raw.includes('THERMIC')) return 'THERMIC_FLUID';
  if (raw.includes('HOT_WATER') || raw.includes('HOTWATER')) return 'HOT_WATER';
  if (raw.includes('DE_FREEZE') || raw.includes('DEFREEZE')) return 'DE_FREEZE';
  if (raw.includes('PRE_HEATER') || raw.includes('PREHEATER')) return 'PRE_HEATER_STEAM';
  if (raw.includes('BRINE') || raw.includes('BRIAN')) return 'BRINE';
  if (raw.includes('STEAM')) return 'STEAM';
  if (raw.includes('CHILLED')) return 'CHW';
  return raw;
};

const hasNonEmptyString = (val) => val !== undefined && val !== null && String(val).trim() !== '';

const isLegacyUntaggedChwSnapshot = (context = null) => {
  if (!context || typeof context !== 'object') return false;
  const src = context.sourceSnapshot && typeof context.sourceSnapshot === 'object' ? context.sourceSnapshot : context;
  if (hasNonEmptyString(src?.templateCode)) return false;

  const results = context.testResults && typeof context.testResults === 'object'
    ? context.testResults
    : (context.specificationSnapshot && typeof context.specificationSnapshot === 'object' ? context.specificationSnapshot : null);
  if (!results) return false;

  const insp = results.inspectionRows || {};
  const liq = results.liquidSide || {};
  const hasLegacyChwKeys =
    hasNonEmptyString(insp.headerConnectionOd?.specification) ||
    hasNonEmptyString(insp.headerConnectionOd?.observation) ||
    hasNonEmptyString(insp.uBendHeight?.specification) ||
    hasNonEmptyString(insp.uBendHeight?.observation) ||
    hasNonEmptyString(liq.waterMassFlow) ||
    hasNonEmptyString(liq.enteringLeavingLiquidTemp);

  const hasDynamicKeys =
    hasNonEmptyString(insp.headerConnInletOd?.specification) ||
    hasNonEmptyString(insp.headerConnInletOd?.observation) ||
    hasNonEmptyString(insp.headerConnOutletOd?.specification) ||
    hasNonEmptyString(insp.headerConnOutletOd?.observation) ||
    hasNonEmptyString(insp.overallLengthTp?.specification) ||
    hasNonEmptyString(insp.capillary?.specification) ||
    hasNonEmptyString(liq.steamMassFlow) ||
    hasNonEmptyString(liq.heatingMedium) ||
    hasNonEmptyString(liq.steamPressure);

  return Boolean(hasLegacyChwKeys && !hasDynamicKeys);
};

export const resolveCoilCertificateTemplate = (coilTypeCode = '', context = null) => {
  if (context && isLegacyUntaggedChwSnapshot(context)) {
    return COIL_CERTIFICATE_TEMPLATES.CHW;
  }
  const explicitTemplate = String(
    context?.sourceSnapshot?.templateCode || context?.templateCode || ''
  ).trim().toUpperCase();
  if (explicitTemplate && COIL_CERTIFICATE_TEMPLATES[explicitTemplate]) {
    return COIL_CERTIFICATE_TEMPLATES[explicitTemplate];
  }

  const normalizedKey = normalizeCoilTypeKey(coilTypeCode);
  if (normalizedKey && COIL_TYPE_TO_TEMPLATE_CODE[normalizedKey]) {
    return COIL_CERTIFICATE_TEMPLATES[COIL_TYPE_TO_TEMPLATE_CODE[normalizedKey]];
  }
  const code = String(coilTypeCode || '').trim().toUpperCase();
  if (COIL_TYPE_TO_TEMPLATE_CODE[code]) {
    return COIL_CERTIFICATE_TEMPLATES[COIL_TYPE_TO_TEMPLATE_CODE[code]];
  }
  if (code.includes('DE_FREEZE') || code.includes('DEFREEZE') || code.includes('DE-FREEZE')) {
    return COIL_CERTIFICATE_TEMPLATES.DE_FREEZE;
  }
  if (code.includes('PRE_HEATER') || code.includes('PREHEATER') || code.includes('PRE-HEATER')) {
    return COIL_CERTIFICATE_TEMPLATES.PRE_HEATER_STEAM;
  }
  if (code.includes('THERMIC') || code.includes('HOT_WATER') || code.includes('HOT WATER') || code.includes('STEAM')) {
    return COIL_CERTIFICATE_TEMPLATES.STEAM;
  }
  return COIL_CERTIFICATE_TEMPLATES.CHW;
};

export const getCoilTemplateFamily = (coilTypeCode = '', context = null) => {
  const normalizedKey = normalizeCoilTypeKey(coilTypeCode);
  if (normalizedKey && COIL_MATERIAL_UTILITY_CONFIG[normalizedKey]) {
    return COIL_MATERIAL_UTILITY_CONFIG[normalizedKey].templateFamily;
  }
  const template = resolveCoilCertificateTemplate(coilTypeCode, context);
  return template?.templateFamily || COIL_TEMPLATE_FAMILIES.CHW;
};

export const getCoilMaterialUtilityConfig = (coilTypeCode = '', context = null) => {
  const coilTypeKey = normalizeCoilTypeKey(coilTypeCode) || 'CHW';
  const directConfig = COIL_MATERIAL_UTILITY_CONFIG[coilTypeKey];
  if (directConfig) {
    return {
      coilTypeKey,
      templateFamily: directConfig.templateFamily,
      templateFamilyLabel: COIL_TEMPLATE_FAMILY_LABELS[directConfig.templateFamily] || directConfig.templateFamily,
      tubeOptions: [...directConfig.tubeOptions],
      fineOptions: [...directConfig.fineOptions],
      utilityOptions: [...directConfig.utilityOptions],
      hasTubeOptions: directConfig.tubeOptions.length > 0,
      hasFineOptions: directConfig.fineOptions.length > 0,
      hasUtilityOptions: directConfig.utilityOptions.length > 0,
    };
  }

  const templateFamily = getCoilTemplateFamily(coilTypeCode, context);
  const fallbackConfig = templateFamily === COIL_TEMPLATE_FAMILIES.STEAM
    ? COIL_MATERIAL_UTILITY_CONFIG.STEAM
    : COIL_MATERIAL_UTILITY_CONFIG.CHW;

  return {
    coilTypeKey,
    templateFamily,
    templateFamilyLabel: COIL_TEMPLATE_FAMILY_LABELS[templateFamily] || templateFamily,
    tubeOptions: [...fallbackConfig.tubeOptions],
    fineOptions: [...fallbackConfig.fineOptions],
    utilityOptions: [...fallbackConfig.utilityOptions],
    hasTubeOptions: fallbackConfig.tubeOptions.length > 0,
    hasFineOptions: fallbackConfig.fineOptions.length > 0,
    hasUtilityOptions: fallbackConfig.utilityOptions.length > 0,
  };
};

export const normalizeCoilOptionValue = (value, allowedOptions = []) => {
  const raw = String(value ?? '').trim();
  if (!raw || raw === '-' || raw === '—') return '';
  const normalized = raw.toUpperCase().replace(/\s+/g, ' ');
  const match = (allowedOptions || []).find(
    (opt) => String(opt).trim().toUpperCase().replace(/\s+/g, ' ') === normalized
  );
  return match || '';
};

export const validateCoilMaterialUtilitySelections = ({
  coilTypeCode = '',
  context = null,
  tube,
  fine,
  utility,
  allowedDynamicUtility = '',
  requireConfiguredFields = false,
} = {}) => {
  const config = getCoilMaterialUtilityConfig(coilTypeCode, context);

  const resolveField = ({ rawVal, fieldLabel, options, dynamicAllowed = '' }) => {
    const trimmed = rawVal === undefined || rawVal === null ? '' : String(rawVal).trim();
    const isBlank = trimmed === '' || trimmed === '-' || trimmed === '—';

    if (isBlank) {
      if (requireConfiguredFields && options.length > 0) {
        return { valid: false, value: '', message: `${fieldLabel} selection is required for ${config.coilTypeKey}` };
      }
      return { valid: true, value: '' };
    }

    if (options.length === 0) {
      if (dynamicAllowed && trimmed.toUpperCase() === String(dynamicAllowed).trim().toUpperCase()) {
        return { valid: true, value: String(dynamicAllowed).trim() };
      }
      return {
        valid: false,
        value: '',
        message: `${fieldLabel} has no predefined options for ${config.coilTypeKey} coil type`,
      };
    }

    const matched = normalizeCoilOptionValue(trimmed, options);
    if (!matched) {
      return {
        valid: false,
        value: '',
        message: `Invalid ${fieldLabel} '${trimmed}' for ${config.coilTypeKey}. Allowed options: ${options.join(', ')}`,
      };
    }
    return { valid: true, value: matched };
  };

  const tubeCheck = resolveField({ rawVal: tube, fieldLabel: 'Tube', options: config.tubeOptions });
  if (!tubeCheck.valid) return { valid: false, statusCode: 400, message: tubeCheck.message };

  const fineCheck = resolveField({ rawVal: fine, fieldLabel: 'Fine', options: config.fineOptions });
  if (!fineCheck.valid) return { valid: false, statusCode: 400, message: fineCheck.message };

  const utilityCheck = resolveField({
    rawVal: utility,
    fieldLabel: 'Utility',
    options: config.utilityOptions,
    dynamicAllowed: allowedDynamicUtility,
  });
  if (!utilityCheck.valid) return { valid: false, statusCode: 400, message: utilityCheck.message };

  return {
    valid: true,
    config,
    templateFamily: config.templateFamily,
    tube: tubeCheck.value,
    fine: fineCheck.value,
    utility: utilityCheck.value,
  };
};

export const COIL_TEST_TEMPLATE = COIL_CERTIFICATE_TEMPLATES.CHW;

export const AHU_TEST_CERTIFICATE_TEMPLATE = {
  title: 'TEST CERTIFICATE LIST',
  batchPrefix: 'BATCH NO.',
  equipmentSectionTitle: 'EQUIPMENT DETAILS',
  equipmentColumns: [
    { key: 'srNo', label: 'SR.NO.' },
    { key: 'equipmentName', label: 'EQUIPMENT NAME & SR.NO.' },
    { key: 'equipmentSerialNo', label: 'EQUIPMENT SR.NO.' },
    { key: 'testCertificateNo', label: 'TEST CERTIFICATE NO.' },
  ],
  materialSectionTitle: 'MATERIAL DETAILS',
  materialColumns: [
    { key: 'srNo', label: 'SR.NO.' },
    { key: 'equipmentName', label: 'EQUIPMENT NAME' },
    { key: 'material', label: 'MATERIAL' },
    { key: 'thickness', label: 'THICKNESS' },
    { key: 'testCertificateNo', label: 'TEST CERTIFICATE NO.' },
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
