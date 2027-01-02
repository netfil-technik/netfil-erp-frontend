/**
 * Pure state & payload helpers for AHU_TEST_CERTIFICATE form and tests.
 */

export const createEmptyManualEquipmentRow = (idx = 1) => ({
  rowKey: `MANUAL:${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
  sourceType: 'MANUAL',
  componentCode: '',
  equipmentName: '',
  isEquipmentNameAutoFetched: false,
  equipmentSerialNo: '',
  isSerialAutoFetched: false,
  testCertificateNo: '',
  isCertNoAutoFetched: false,
});

export const createEmptyMaterialRow = (idx = 1) => ({
  rowKey: `MAT:${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
  equipmentName: '',
  material: '',
  thickness: '',
  testCertificateNo: '',
});

/**
 * Merges live ERP auto-fetched equipment rows (Red read-only cells) with persisted
 * draft/existing rows so that:
 * - Auto-fetched values ALWAYS stay authoritative & locked when ERP data exists;
 * - Green cells on auto rows (where auto flag is false) and user-added MANUAL rows are preserved.
 */
export const mergeAhuEquipmentRows = (autoRows = [], savedRows = []) => {
  const savedByKey = new Map();
  const savedManualRows = [];

  for (const r of savedRows || []) {
    if (!r || typeof r !== 'object') continue;
    if (r.sourceType === 'MANUAL' || String(r.rowKey || '').startsWith('MANUAL:')) {
      savedManualRows.push({
        rowKey: r.rowKey || `MANUAL:${savedManualRows.length + 1}`,
        sourceType: 'MANUAL',
        componentCode: '',
        equipmentName: String(r.equipmentName || ''),
        isEquipmentNameAutoFetched: false,
        equipmentSerialNo: String(r.equipmentSerialNo || ''),
        isSerialAutoFetched: false,
        testCertificateNo: String(r.testCertificateNo || ''),
        isCertNoAutoFetched: false,
      });
    } else if (r.rowKey) {
      savedByKey.set(String(r.rowKey), r);
    }
  }

  const mergedAuto = (autoRows || []).map((ar, i) => {
    const rk = String(ar.rowKey || `AUTO:${i + 1}`);
    const saved = savedByKey.get(rk) || {};
    const lockName = Boolean(ar.isEquipmentNameAutoFetched ?? true);
    const lockSerial = Boolean(ar.isSerialAutoFetched);
    const lockCertNo = Boolean(ar.isCertNoAutoFetched);

    return {
      rowKey: rk,
      sourceType: 'AUTO',
      componentCode: ar.componentCode || '',
      equipmentName: lockName ? String(ar.equipmentName || '') : String(saved.equipmentName ?? ar.equipmentName ?? ''),
      isEquipmentNameAutoFetched: lockName,
      equipmentSerialNo: lockSerial ? String(ar.equipmentSerialNo || '') : String(saved.equipmentSerialNo ?? ''),
      isSerialAutoFetched: lockSerial,
      testCertificateNo: lockCertNo ? String(ar.testCertificateNo || '') : String(saved.testCertificateNo ?? ''),
      isCertNoAutoFetched: lockCertNo,
    };
  });

  return [...mergedAuto, ...savedManualRows];
};

export const normalizeMaterialRowsState = (savedMaterialRows = []) => {
  if (!Array.isArray(savedMaterialRows)) return [];
  return savedMaterialRows.map((m, idx) => ({
    rowKey: m?.rowKey || `MAT:${idx + 1}`,
    equipmentName: String(m?.equipmentName || ''),
    material: String(m?.material || ''),
    thickness: String(m?.thickness || ''),
    testCertificateNo: String(m?.testCertificateNo || ''),
  }));
};

export const buildAhuTestResultPayload = ({
  batchNo = '',
  equipmentRows = [],
  materialRows = [],
  checkedByUserId = '',
} = {}) => ({
  batchNo: String(batchNo || '').trim(),
  equipmentRows: (equipmentRows || []).map((r) => ({
    rowKey: r.rowKey,
    sourceType: r.sourceType === 'AUTO' ? 'AUTO' : 'MANUAL',
    componentCode: r.componentCode || '',
    equipmentName: String(r.equipmentName || '').trim(),
    isEquipmentNameAutoFetched: Boolean(r.isEquipmentNameAutoFetched),
    equipmentSerialNo: String(r.equipmentSerialNo || '').trim(),
    isSerialAutoFetched: Boolean(r.isSerialAutoFetched),
    testCertificateNo: String(r.testCertificateNo || '').trim(),
    isCertNoAutoFetched: Boolean(r.isCertNoAutoFetched),
  })),
  materialRows: (materialRows || [])
    .filter((m) => m.equipmentName || m.material || m.thickness || m.testCertificateNo)
    .map((m) => ({
      rowKey: m.rowKey,
      equipmentName: String(m.equipmentName || '').trim(),
      material: String(m.material || '').trim(),
      thickness: String(m.thickness || '').trim(),
      testCertificateNo: String(m.testCertificateNo || '').trim(),
    })),
  checkedByUserId: String(checkedByUserId || '').trim(),
});
