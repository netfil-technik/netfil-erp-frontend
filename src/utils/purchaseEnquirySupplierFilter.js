/**
 * Helpers for Purchase Enquiry Supplier filtering based on Raw Materials (`Supplier.rawMaterials`).
 */

export const extractRawMaterialIdsFromLines = (lines = [], itemsCatalog = []) => {
  const catalogMap = new Map(
    (Array.isArray(itemsCatalog) ? itemsCatalog : [])
      .filter((i) => i && i._id)
      .map((i) => [String(i._id), i])
  );

  const seen = new Set();
  const ids = [];

  for (const line of Array.isArray(lines) ? lines : []) {
    const rawItemRef = line?.item;
    const itemId =
      rawItemRef && typeof rawItemRef === 'object'
        ? String(rawItemRef._id || rawItemRef.id || '')
        : String(rawItemRef || '');

    if (!itemId || seen.has(itemId)) continue;

    const itemObj =
      rawItemRef && typeof rawItemRef === 'object' && rawItemRef.productType
        ? rawItemRef
        : catalogMap.get(itemId);

    if (itemObj?.productType === 'RAW_ITEM') {
      seen.add(itemId);
      ids.push(itemId);
    }
  }

  return ids;
};

export const extractRawMaterialOptionsFromLines = (lines = [], itemsCatalog = []) => {
  const catalogMap = new Map(
    (Array.isArray(itemsCatalog) ? itemsCatalog : [])
      .filter((i) => i && i._id)
      .map((i) => [String(i._id), i])
  );

  const seen = new Set();
  const options = [];

  for (const line of Array.isArray(lines) ? lines : []) {
    const rawItemRef = line?.item;
    const itemId =
      rawItemRef && typeof rawItemRef === 'object'
        ? String(rawItemRef._id || rawItemRef.id || '')
        : String(rawItemRef || '');

    if (!itemId || seen.has(itemId)) continue;

    const itemObj =
      rawItemRef && typeof rawItemRef === 'object' && rawItemRef.productType
        ? rawItemRef
        : catalogMap.get(itemId);

    if (itemObj?.productType === 'RAW_ITEM') {
      seen.add(itemId);
      options.push({
        _id: itemId,
        itemCode: line?.itemCode || itemObj.itemCode || '',
        itemName: line?.itemName || itemObj.itemName || '',
      });
    }
  }

  return options;
};

export const resolveSupplierFilterScope = ({
  purchaseRequisitionId = '',
  prRawMaterialIds = [],
  lineRawMaterialIds = [],
  focusedRawMaterialId = '',
} = {}) => {
  const cleanPrId = String(purchaseRequisitionId || '').trim();
  const cleanFocused = String(focusedRawMaterialId || '').trim();
  const validLineIds = Array.isArray(lineRawMaterialIds) ? lineRawMaterialIds.filter(Boolean).map(String) : [];
  const validPrIds = Array.isArray(prRawMaterialIds) ? prRawMaterialIds.filter(Boolean).map(String) : [];

  const availableIds = Array.from(new Set([...validLineIds, ...validPrIds]));

  if (cleanFocused && availableIds.includes(cleanFocused)) {
    return {
      isFilteredByRawMaterials: true,
      targetRawMaterialIds: [cleanFocused],
      purchaseRequisitionId: cleanPrId,
    };
  }

  if (validLineIds.length > 0) {
    return {
      isFilteredByRawMaterials: true,
      targetRawMaterialIds: validLineIds,
      purchaseRequisitionId: cleanPrId,
    };
  }

  if (validPrIds.length > 0) {
    return {
      isFilteredByRawMaterials: true,
      targetRawMaterialIds: validPrIds,
      purchaseRequisitionId: cleanPrId,
    };
  }

  return {
    isFilteredByRawMaterials: Boolean(cleanPrId),
    targetRawMaterialIds: [],
    purchaseRequisitionId: cleanPrId,
  };
};

export const buildSupplierDropdownList = ({
  isFilteredByRawMaterials = false,
  eligibleSuppliersData = null,
  supplierList = [],
  partyList = [],
} = {}) => {
  const normalizeSupplier = (s) => ({
    _id: s._id,
    name: s.supplierName || s.legalName,
    code: s.supplierCode,
    status: s.status,
    rawMaterials: Array.isArray(s.rawMaterials) ? s.rawMaterials : [],
  });

  if (isFilteredByRawMaterials) {
    // When backend tells us PR had no Raw Materials, keep unfiltered behavior if filteredByRawMaterials === false
    if (eligibleSuppliersData && eligibleSuppliersData.filteredByRawMaterials === false) {
      // Fall through to standard active supplier + party merge below
    } else {
      const eligible = Array.isArray(eligibleSuppliersData?.suppliers)
        ? eligibleSuppliersData.suppliers.map(normalizeSupplier)
        : [];
      const seen = new Set();
      return eligible.filter((item) => {
        if (!item._id || seen.has(String(item._id))) return false;
        seen.add(String(item._id));
        return true;
      });
    }
  }

  const list = [
    ...(Array.isArray(supplierList) ? supplierList : []).map(normalizeSupplier),
    ...(Array.isArray(partyList) ? partyList : [])
      .filter((p) => p.status === 'active' && ['SUPPLIER', 'BOTH'].includes(p.partyType))
      .map((p) => ({
        _id: p._id,
        name: p.companyName,
        code: p.partyCode,
        status: p.status,
        rawMaterials: [],
      })),
  ];

  const seen = new Set();
  return list.filter((item) => {
    if (!item._id || seen.has(String(item._id))) return false;
    seen.add(String(item._id));
    return true;
  });
};
