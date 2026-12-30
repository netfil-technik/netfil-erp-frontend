import React, { useState, useEffect, useMemo } from 'react';
import {
  useCreateQuotationMutation,
  useUpdateQuotationMutation,
  useGetQuotationByIdQuery,
  useGetQuotationsQuery,
} from '../../features/quotations/quotationsApi';
import { useLazyGetClientsQuery, useGetUOMsQuery, useGetTermsQuery } from '../../features/masterData/masterDataApi';
import {
  formatMasterTermValue,
  findMatchingMasterTermValue,
  groupActiveTermsByType,
} from '../terms/termConstants';
import { calculateOuterFilterCfm, resolveOuterFilterSize } from '../../utils/filterCfmHelper';
import { useGetRequirementsQuery } from '../../features/requirements/requirementsApi';
import {
  useGetProductsQuery,
  useGetItemFilterOptionsQuery,
  useGetCoilTypesQuery,
  useLazyGetCoilsByParentQuery,
} from '../../features/products/productsApi';
import {
  useGetAhuMetaQuery,
  useGetAhusQuery,
  useLazyGetAhuByIdQuery,
} from '../../features/ahu/ahuApi';
import { useGetEmployeesQuery } from '../../features/employees/employeesApi';
import Modal from '../../components/ui/Modal';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import Button from '../../components/ui/Button';
import Alert from '../../components/ui/Alert';
import { Input, Select, AsyncSelect } from '../../components/ui/FormField';
import { Plus, Trash2, Calculator, Layers, Package, Maximize2, Shield, Wind, RotateCcw, SlidersHorizontal, ChevronDown, ChevronUp, Wrench, Briefcase } from 'lucide-react';
import QuotationRateSuggestion from './QuotationRateSuggestion';
import DrawingSelector from '../../components/drawing/DrawingSelector';
import SparePartQuotationSection, { createEmptySparePartLine } from './components/SparePartQuotationSection';
import ServiceQuotationSection, { createEmptyServiceLine } from './components/ServiceQuotationSection';
import {
  resolveQuotationCurrency,
  buildTransportModeOptions,
  isGstApplicableForQuotation,
  roundToTwoDecimals,
} from '../../utils/quotationCurrency';
import {
  AHU_TYPE_OPTIONS,
  AHU_CONSTRUCTION_TYPE_OPTIONS,
  AHU_INSULATION_TYPE_OPTIONS,
  getOptionLabel,
  formatSkinSpecLabel,
  getCoilDisplayLabel,
} from '../ahu/ahuConstants';

export const QUOTATION_LINE_GROUPS = [
  { value: 'AHU', label: 'AHU' },
  { value: 'FILTER', label: 'Filter' },
  { value: 'COIL', label: 'Coil' },
  { value: 'RAW_ITEM', label: 'Raw' },
];

export const QUOTATION_CATEGORY_OPTIONS = [
  { key: 'PRODUCT', label: 'Product', slug: 'product' },
  { key: 'SPARE_PART', label: 'Spare Part', slug: 'spare' },
  { key: 'SERVICE', label: 'Service', slug: 'service' },
];

export const normalizeSingleQuotationCategory = (rawCategory = 'product') => {
  const lower = String(rawCategory || 'product').trim().toLowerCase();
  if (lower === 'spare' || lower === 'spare_part' || lower === 'spare part') return 'spare';
  if (lower === 'service') return 'service';
  return 'product';
};

export const normalizeBackendItemType = (it = {}, fallbackCategory = 'product') => {
  const upper = String(it?.itemType || it?.lineType || it?.dimensions?.itemCategoryType || '').trim().toUpperCase();
  if (upper === 'SERVICE') return 'SERVICE';
  if (upper === 'SPARE_PART' || upper === 'SPARE') return 'SPARE_PART';
  if (upper === 'PRODUCT') return 'PRODUCT';
  if (it?.rawMaterial) return 'SPARE_PART';
  const catLower = String(fallbackCategory || 'product').trim().toLowerCase();
  if (catLower === 'service') return 'SERVICE';
  if (catLower === 'spare' || catLower === 'spare_part') return 'SPARE_PART';
  return 'PRODUCT';
};

export const DEFAULT_LINE_FILTERS = {
  search: '',
  ahuType: '',
  constructionType: '',
  insulationType: '',
  uom: '',
  cmh: '',
  cfm: '',
  filterGrade: '',
  moc: '',
  temperatureRange: '',
  coilType: '',
  itemCategory: '',
};

const normalizeGroupCode = (val = '') => {
  const upper = String(val || '').trim().toUpperCase();
  if (upper === 'RAW' || upper === 'RAW_MATERIAL') return 'RAW_ITEM';
  if (['AHU', 'FILTER', 'COIL', 'RAW_ITEM', 'SERVICE'].includes(upper)) return upper;
  return '';
};

const normalizeItemProductType = (itemObj) => {
  if (!itemObj || typeof itemObj !== 'object') return '';
  const raw = String(itemObj.productType || '').trim().toUpperCase();
  if (raw === 'RAW' || raw === 'RAW_MATERIAL') return 'RAW_ITEM';
  if (raw) return raw;
  return itemObj.filterGrade ? 'FILTER' : 'RAW_ITEM';
};

export const MAX_DISCOUNT_PERCENT = 15;

export const resolveFilterCatalogRate = (itemDoc) => {
  if (!itemDoc || typeof itemDoc !== 'object') {
    return { hasAssignedRate: false, rate: null };
  }
  const raw = itemDoc.ratePerUnit;
  if (raw === null || raw === undefined || raw === '') {
    return { hasAssignedRate: false, rate: null };
  }
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) {
    return { hasAssignedRate: false, rate: null };
  }
  return { hasAssignedRate: true, rate: num };
};

export const createEmptyLineItem = ({ uomId = '', group = 'FILTER', category = 'product' } = {}) => {
  const isService = String(category || '').toLowerCase() === 'service';
  const resolvedGroup = isService ? 'SERVICE' : (normalizeGroupCode(group) || 'FILTER');
  return {
    requirementItemId: null,
    item: '',
    itemGroup: resolvedGroup,
    ahuId: '',
    coilDetailId: '',
    itemCategory: '',
    description: '',
    quantity: 1,
    uom: uomId,
    unitPrice: 0,
    hsnCode: '',
    constructionType: resolvedGroup === 'FILTER' ? 'FLANGE' : 'BOX',
    holeCount: null,
    flangeHoleConfig: null,
    flangeDesign: null,
    flangeDesignSnapshot: null,
    filterGrade: null,
    filterGradeName: '',
    filterGradeVariant: '',
    drawing: null,
    drawingSnapshot: null,
    dimensions: { itemGroupType: resolvedGroup },
    specifications: [],
    faceVelocity: '',
    remarks: '',
    filters: { ...DEFAULT_LINE_FILTERS },
    filtersExpanded: false,
    ahuComponentsExpanded: false,
    ahuCoilsExpanded: false,
    guard: {
      hasGuard: false,
      material: 'SS304',
      sides: 'One side',
    },
  };
};

export const detectLineGroup = (line = {}, allItems = [], quotationCategory = 'product') => {
  if (String(quotationCategory || '').toLowerCase() === 'service') return 'SERVICE';
  const explicit = normalizeGroupCode(line.itemGroup || line.dimensions?.itemGroupType || line.dimensions?.lineGroup);
  if (explicit && explicit !== 'SERVICE') return explicit;
  if (line.ahuId || line.dimensions?.ahuId || line.dimensions?.ahuType) return 'AHU';
  const itemObj = (typeof line.item === 'object' && line.item !== null)
    ? line.item
    : allItems.find((i) => String(i._id) === String(line.item || ''));
  const prodType = normalizeItemProductType(itemObj);
  if (prodType && prodType !== 'SERVICE') return prodType;
  if (line.dimensions?.coilTypeCode || line.dimensions?.coilDetailId) return 'COIL';
  return 'FILTER';
};

export const filterGroupRecords = ({ group, ahus = [], items = [], filters = {} }) => {
  const f = { ...DEFAULT_LINE_FILTERS, ...(filters || {}) };
  const searchLower = String(f.search || '').trim().toLowerCase();

  if (group === 'AHU') {
    return (ahus || []).filter((ahu) => {
      if (f.ahuType && String(ahu.ahuType || '').toUpperCase() !== f.ahuType) return false;
      if (f.constructionType && String(ahu.constructionType || '').toUpperCase() !== f.constructionType) return false;
      if (f.insulationType && String(ahu.insulationType || '').toUpperCase() !== f.insulationType) return false;
      if (f.uom) {
        const ahuUomId = String(ahu.uom?._id || ahu.uom || '');
        if (ahuUomId !== String(f.uom)) return false;
      }
      if (f.cmh !== '' && f.cmh !== null && f.cmh !== undefined) {
        const targetCmh = Number(String(f.cmh).replace(/,/g, '').trim());
        const ahuCmh = ahu.cmh !== null && ahu.cmh !== undefined ? Number(ahu.cmh) : null;
        if (Number.isFinite(targetCmh) && targetCmh > 0 && ahuCmh !== targetCmh) return false;
      }
      if (f.cfm !== '' && f.cfm !== null && f.cfm !== undefined) {
        const targetCfm = Number(String(f.cfm).replace(/,/g, '').trim());
        const ahuCfm = ahu.cfm !== null && ahu.cfm !== undefined ? Number(ahu.cfm) : null;
        if (Number.isFinite(targetCfm) && targetCfm > 0 && ahuCfm !== targetCfm) return false;
      }
      if (searchLower) {
        const hay = `${ahu.name || ''} ${ahu.catalogItem?.itemCode || ''} ${ahu.ahuType || ''}`.toLowerCase();
        if (!hay.includes(searchLower)) return false;
      }
      return true;
    });
  }

  return (items || []).filter((it) => {
    if (normalizeItemProductType(it) !== group) return false;

    if (searchLower) {
      const hay = `${it.itemName || ''} ${it.itemCode || ''} ${it.hsnCode || ''} ${it.moc || ''} ${it.description || ''}`.toLowerCase();
      if (!hay.includes(searchLower)) return false;
    }

    if (group === 'FILTER') {
      if (f.filterGrade) {
        const fgId = String(it.filterGrade?._id || it.filterGrade || '');
        if (fgId !== String(f.filterGrade)) return false;
      }
      if (f.constructionType) {
        const cType = String(it.constructionType || it.filterType || '').toUpperCase();
        if (cType !== f.constructionType.toUpperCase()) return false;
      }
      if (f.moc) {
        const itemMoc = String(it.moc || '').trim().toLowerCase();
        const targetMoc = String(f.moc || '').trim().toLowerCase();
        const isAlumMatch = /^alumin(?:i)?um$/i.test(itemMoc) && /^alumin(?:i)?um$/i.test(targetMoc);
        if (!isAlumMatch && itemMoc !== targetMoc) return false;
      }
      if (f.temperatureRange) {
        const norm = (s) => String(s || '').replace(/[–—−]/g, '-').replace(/\s+/g, '').toLowerCase();
        const t1 = norm(it.temperatureRange);
        const t2 = norm(it.temperatureRating);
        const target = norm(f.temperatureRange);
        if (t1 !== target && t2 !== target) return false;
      }
      return true;
    }

    if (group === 'COIL') {
      if (f.coilType) {
        const details = Array.isArray(it.coilDetails) ? it.coilDetails : [];
        const hasMatch = details.some((cd) => {
          const ctId = String(cd?.coilType?._id || cd?.coilType || '');
          const ctCode = String(cd?.coilType?.code || '').trim().toUpperCase();
          return ctId === String(f.coilType) || ctCode === String(f.coilType).trim().toUpperCase();
        });
        if (!hasMatch) return false;
      }
      return true;
    }

    if (group === 'RAW_ITEM') {
      if (f.uom) {
        const uomId = String(it.inventoryUom?._id || it.inventoryUom || it.salesUom?._id || it.salesUom || '');
        if (uomId !== String(f.uom)) return false;
      }
      if (f.moc) {
        const itemMoc = String(it.moc || '').trim().toLowerCase();
        const targetMoc = String(f.moc || '').trim().toLowerCase();
        if (itemMoc !== targetMoc) return false;
      }
      if (f.itemCategory) {
        const catId = String(it.itemCategory?._id || it.itemCategory || '');
        if (catId !== String(f.itemCategory)) return false;
      }
      return true;
    }

    return false;
  });
};

const AHU_COMP_DETAIL_KIND_BY_CODE = {
  BLOWER: 'BLOWER_DETAIL',
  REGENERATION_BLOWER: 'BLOWER_DETAIL',
  MOTOR: 'MOTOR_DETAIL',
  REGENERATION_MOTOR: 'MOTOR_DETAIL',
  ELECTRIC_HEATER: 'ELECTRIC_HEATER_DETAIL',
  PRE_FILTER: 'FILTER_DETAIL',
  FINE_FILTER: 'FILTER_DETAIL',
  HEPA_FILTER: 'FILTER_DETAIL',
};

const formatAhuDetailPairs = (pairs) =>
  pairs
    .filter(([, val]) => val !== null && val !== undefined && String(val).trim() !== '')
    .map(([label, val]) => ({ label, value: String(val).trim() }));

const extractAhuComponentDisplay = (assign, idx) => {
  const comp = assign?.component || {};
  const code = String(comp.componentCode || '').trim().toUpperCase();
  const name = comp.componentName || code || 'Component';
  const td = assign?.technicalDetail || null;
  const detailKind = td?.detailKind || AHU_COMP_DETAIL_KIND_BY_CODE[code] || '';
  let details = [];

  if (td) {
    if (detailKind === 'MOTOR_DETAIL') {
      details = formatAhuDetailPairs([
        ['Make', td.make],
        ['Type', td.type],
        ['Rated Output', td.ratedOutput],
        ['RPM', td.rpm],
        ['Supply Size', td.supplySize],
      ]);
    } else if (detailKind === 'BLOWER_DETAIL') {
      details = formatAhuDetailPairs([
        ['Make', td.make],
        ['Model', td.model],
        ['Capacity', td.capacity],
        ['Static Pressure', td.staticPressure],
        ['Efficiency', td.efficiency !== null && td.efficiency !== undefined && td.efficiency !== '' ? `${td.efficiency}%` : ''],
      ]);
    } else if (detailKind === 'ELECTRIC_HEATER_DETAIL') {
      details = formatAhuDetailPairs([
        ['Type', td.type],
        ['Make', td.make],
        ['Rating', td.rating],
        ['Size', td.size],
        ['MOC', td.moc],
      ]);
    } else if (detailKind === 'FILTER_DETAIL') {
      const cat = td.catalogItem && typeof td.catalogItem === 'object' ? td.catalogItem : {};
      const dims = [cat.outerLength, cat.outerWidth, cat.outerDepth]
        .filter((d) => d !== null && d !== undefined && String(d).trim() !== '');
      details = formatAhuDetailPairs([
        ['Item', cat.itemName ? (cat.itemCode ? `${cat.itemName} (${cat.itemCode})` : cat.itemName) : ''],
        ['Grade', cat.filterGrade?.filterGrade ? `${cat.filterGrade.filterGrade}${cat.filterGrade.eurovent ? ` (${cat.filterGrade.eurovent})` : ''}` : ''],
        ['Type', cat.filterType || cat.constructionType],
        ['MOC', cat.moc],
        ['Size', dims.length === 3 ? `${dims.join(' × ')} mm` : ''],
        ['CFM', cat.cfm],
      ]);
    }
  }

  return {
    key: String(assign?._id || comp?._id || code || `comp-${idx}`),
    name,
    code,
    details,
  };
};

const extractAhuCoilDisplay = (coilAssign, idx) => {
  const coilType = coilAssign?.coilType || {};
  const code = String(coilType.code || '').trim().toUpperCase();
  const name = coilAssign?.coilTypeLabel || getCoilDisplayLabel(coilType);
  const td = coilAssign?.technicalDetail || null;
  const details = td
    ? formatAhuDetailPairs([
        ['Type', td.type],
        ['Make', td.make],
        ['Size (mm)', td.coilSizeMm],
        ['Size (Inch)', td.coilSizeInch],
        ['No. of Fin', td.noOfFin],
        ['Tube Material', td.tubeMaterial],
        ['Fin Material', td.finMaterial],
        ['Tube Dia', td.tubeDia],
        ['Tube Expansion', td.tubeExpansion],
        ['Coil Testing', td.coilTesting],
      ])
    : [];

  return {
    key: String(coilAssign?._id || coilType?._id || code || `coil-${idx}`),
    name,
    code,
    details,
  };
};

const resolveLineAhuAssignments = (line, ahuDetailsById) => {
  const ahuId = String(line?.ahuId || line?.dimensions?.ahuId || '');
  const hasEntry = Boolean(ahuId && Object.prototype.hasOwnProperty.call(ahuDetailsById, ahuId));
  const liveAhu = hasEntry ? ahuDetailsById[ahuId] : null;

  if (liveAhu && typeof liveAhu === 'object' && liveAhu._id) {
    const components = (Array.isArray(liveAhu.componentAssignments) ? liveAhu.componentAssignments : [])
      .filter((entry) => String(entry?.status || 'active').toLowerCase() !== 'inactive')
      .map(extractAhuComponentDisplay);
    const coils = (Array.isArray(liveAhu.coilAssignments) ? liveAhu.coilAssignments : [])
      .filter((entry) => String(entry?.status || 'active').toLowerCase() !== 'inactive')
      .map(extractAhuCoilDisplay);
    return { components, coils, isLoading: false };
  }

  const isLoading = Boolean(hasEntry && ahuDetailsById[ahuId] === null);
  const fallbackComponents = Array.isArray(line?.dimensions?.ahuComponents)
    ? line.dimensions.ahuComponents.filter(Boolean).map((name, i) => ({
        key: `fb-comp-${i}`,
        name: String(name),
        code: '',
        details: [],
      }))
    : [];
  const fallbackCoils = Array.isArray(line?.dimensions?.ahuCoils)
    ? line.dimensions.ahuCoils.filter(Boolean).map((name, i) => ({
        key: `fb-coil-${i}`,
        name: String(name),
        code: '',
        details: [],
      }))
    : [];

  return { components: fallbackComponents, coils: fallbackCoils, isLoading };
};

const QuotationFormModal = ({
  isOpen,
  onClose,
  onSuccess,
  quotation = null,
  initialRequirement = null,
  initialParentQuotation = null,
  initialCategory = null,
}) => {
  const isEdit = Boolean(quotation && quotation._id);

  const [error, setError] = useState('');
  const [pendingCategorySwitch, setPendingCategorySwitch] = useState(null);
  const [ahuDetailsById, setAhuDetailsById] = useState({});

  // RTK Query Master Data and Mutations
  const { data: requirementsData, isLoading: loadingReqs } = useGetRequirementsQuery(
    { all: true },
    { skip: !isOpen, refetchOnMountOrArgChange: true }
  );
  const { data: itemsData, isLoading: loadingItems } = useGetProductsQuery(
    { typeFilter: 'MASTER', all: true, includeCoilDetails: 'true' },
    { skip: !isOpen }
  );
  const { data: filterOptionsData } = useGetItemFilterOptionsQuery(
    { typeFilter: 'MASTER' },
    { skip: !isOpen }
  );
  const { data: ahuMetaData } = useGetAhuMetaQuery(undefined, { skip: !isOpen });
  const { data: ahusData, isLoading: loadingAhus } = useGetAhusQuery(
    { isActive: 'true', limit: 100 },
    { skip: !isOpen }
  );
  const { data: coilTypesData } = useGetCoilTypesQuery(undefined, { skip: !isOpen });
  const [triggerGetAhuById] = useLazyGetAhuByIdQuery();
  const [triggerGetCoilsByParent] = useLazyGetCoilsByParentQuery();
  const { data: uomsData, isLoading: loadingUoms } = useGetUOMsQuery(undefined, { skip: !isOpen });
  const { data: employeesData, isLoading: loadingEmps } = useGetEmployeesQuery(
    { all: true },
    { skip: !isOpen }
  );
  const { data: termsData, isLoading: loadingTerms } = useGetTermsQuery(
    { status: 'active' },
    { skip: !isOpen }
  );
  const [triggerGetClients] = useLazyGetClientsQuery();

  const { data: quotationDetailData, isLoading: loadingDetail } = useGetQuotationByIdQuery(quotation?._id, {
    skip: !isOpen || !isEdit || !quotation?._id,
    refetchOnMountOrArgChange: true,
  });

  const [createQuotationMutation, { isLoading: creating }] = useCreateQuotationMutation();
  const [updateQuotationMutation, { isLoading: updating }] = useUpdateQuotationMutation();

  const isSystemCode = (code) => {
    if (!code) return false;
    const u = String(code).toUpperCase();
    return u.startsWith('ITEM-WO-') || u.startsWith('ITEM-INV-') || u.startsWith('ITEM-OBOM-');
  };

  const requirements = useMemo(() => {
    return (requirementsData?.requirements && Array.isArray(requirementsData.requirements))
      ? requirementsData.requirements
      : (Array.isArray(requirementsData) ? requirementsData : []);
  }, [requirementsData]);

  const items = useMemo(() => {
    const list = (itemsData?.items && Array.isArray(itemsData.items))
      ? itemsData.items
      : (Array.isArray(itemsData?.data) ? itemsData.data : (Array.isArray(itemsData) ? itemsData : []));
    return list.filter((i) => !isSystemCode(i.itemCode));
  }, [itemsData]);

  const ahus = useMemo(() => {
    return (ahusData?.ahus && Array.isArray(ahusData.ahus))
      ? ahusData.ahus
      : (Array.isArray(ahusData?.data) ? ahusData.data : []);
  }, [ahusData]);

  const coilTypesList = useMemo(() => {
    if (Array.isArray(coilTypesData?.coilTypes) && coilTypesData.coilTypes.length > 0) {
      return coilTypesData.coilTypes;
    }
    const seen = new Map();
    for (const it of items) {
      for (const cd of (it.coilDetails || [])) {
        const ct = cd?.coilType;
        if (ct && (ct.code || ct._id) && !seen.has(String(ct._id || ct.code))) {
          seen.set(String(ct._id || ct.code), ct);
        }
      }
    }
    return Array.from(seen.values());
  }, [coilTypesData, items]);

  const uoms = useMemo(() => {
    return (uomsData?.uoms && Array.isArray(uomsData.uoms))
      ? uomsData.uoms
      : (Array.isArray(uomsData?.data) ? uomsData.data : (Array.isArray(uomsData) ? uomsData : []));
  }, [uomsData]);

  const salesPersons = useMemo(() => {
    return (employeesData?.employees && Array.isArray(employeesData.employees))
      ? employeesData.employees
      : (Array.isArray(employeesData?.data) ? employeesData.data : (Array.isArray(employeesData) ? employeesData : []));
  }, [employeesData]);

  const { deliveryTermsList, paymentTermsList, leadTimeTermsList, transportModeTermsList } = useMemo(
    () => groupActiveTermsByType(termsData),
    [termsData]
  );

  const filterMasterOptions = useMemo(() => filterOptionsData?.filterOptions || {}, [filterOptionsData]);

  const rawMaterialCatalogItems = useMemo(
    () => items.filter((it) => normalizeItemProductType(it) === 'RAW_ITEM'),
    [items]
  );

  const rawMaterialOptions = useMemo(() => {
    const rawItems = items.filter((it) => normalizeItemProductType(it) === 'RAW_ITEM');
    const mocSet = new Set();
    const catMap = new Map();
    for (const it of rawItems) {
      if (it.moc && String(it.moc).trim()) mocSet.add(String(it.moc).trim());
      if (it.itemCategory && typeof it.itemCategory === 'object' && it.itemCategory._id) {
        catMap.set(String(it.itemCategory._id), it.itemCategory);
      }
    }
    return {
      mocs: Array.from(mocSet).sort((a, b) => a.localeCompare(b)),
      categories: Array.from(catMap.values()).sort((a, b) => String(a.categoryName || '').localeCompare(String(b.categoryName || ''))),
    };
  }, [items]);

  const ahuTypeFilterOptions = useMemo(
    () => ahuMetaData?.meta?.ahuTypes || AHU_TYPE_OPTIONS,
    [ahuMetaData]
  );
  const ahuConstructionFilterOptions = useMemo(
    () => ahuMetaData?.meta?.constructionTypes || AHU_CONSTRUCTION_TYPE_OPTIONS,
    [ahuMetaData]
  );
  const ahuInsulationFilterOptions = useMemo(
    () => ahuMetaData?.meta?.insulationTypes || AHU_INSULATION_TYPE_OPTIONS,
    [ahuMetaData]
  );

  const loading = loadingReqs || loadingItems || loadingAhus || loadingUoms || loadingEmps || loadingTerms || (isEdit && loadingDetail);
  const [customSubmitting, setCustomSubmitting] = useState(false);
  const submitting = creating || updating || customSubmitting;

  // Initial Requirement & Parent Product Quotation Resolution
  const initialReqObj = typeof initialRequirement === 'object' ? initialRequirement : null;
  const initialReqId = initialReqObj?._id || (typeof initialRequirement === 'string' ? initialRequirement : '');
  const initialParentObj = typeof initialParentQuotation === 'object' && initialParentQuotation !== null ? initialParentQuotation : null;
  const initialParentId = initialParentObj?._id || (typeof initialParentQuotation === 'string' ? initialParentQuotation : '');
  const initialResolvedCategory = normalizeSingleQuotationCategory(
    initialCategory || (initialParentId ? 'spare' : (initialReqObj?.type === 'service' ? 'service' : 'product'))
  );

  const initialClientSource = initialParentObj?.client || initialReqObj?.client;
  const initialClientObj = typeof initialClientSource === 'object' ? initialClientSource : null;
  const initialClientId = initialClientObj?._id || (typeof initialClientSource === 'string' ? initialClientSource : '');
  const initialClientName = initialClientObj?.companyName || '';
  const initialClientCode = initialClientObj?.clientCode || '';

  // Form Header Data
  const [formData, setFormData] = useState({
    client: initialClientId,
    clientName: initialClientName,
    clientCode: initialClientCode,
    requirement: initialParentId ? '' : initialReqId,
    parentQuotation: initialParentId,
    quotationType: initialParentObj?.quotationType || 'domestic',
    quotationCategory: initialResolvedCategory,
    attentionPerson: initialParentObj?.attentionPerson || initialClientObj?.contactPerson || '',
    salesPerson: initialParentObj?.salesPerson?._id || initialParentObj?.salesPerson || initialReqObj?.salesPerson?._id || initialReqObj?.salesPerson || '',
    quotationDate: new Date().toISOString().split('T')[0],
    validTill: '',
    deadline: '',
    nextFollowUpDate: initialReqObj?.followUpDate ? new Date(initialReqObj.followUpDate).toISOString().split('T')[0] : '',
    currency: resolveQuotationCurrency(initialParentObj?.quotationType || 'domestic').code,
    pfAmount: 0,
    freightAmount: 0,
    discountRate: 0,
    taxName: isGstApplicableForQuotation(initialParentObj?.quotationType || 'domestic') ? 'GST' : '',
    taxRate: isGstApplicableForQuotation(initialParentObj?.quotationType || 'domestic') ? 18 : 0,
    lastDomesticTaxName: 'GST',
    lastDomesticTaxRate: 18,
    paymentTerms: '',
    deliveryTerms: '',
    leadTimeTerms: '',
    generalTerms: '',
    modeOfTransportTerm: '',
    modeOfTransportCode: '',
    modeOfTransportName: '',
    modeOfTransport: '',
    remarks: '',
  });

  const activeCategory = normalizeSingleQuotationCategory(formData.quotationCategory);

  const { data: parentProductQuotationsData, isLoading: loadingParentQuotes } = (typeof useGetQuotationsQuery === 'function'
    ? useGetQuotationsQuery(
      { eligibleAsParent: 'true' },
      { skip: !isOpen || activeCategory === 'product' }
    )
    : { data: { quotations: [] }, isLoading: false });

  const parentQuotationOptions = useMemo(() => {
    const list = Array.isArray(parentProductQuotationsData?.quotations)
      ? parentProductQuotationsData.quotations
      : [];
    if (initialParentObj?._id && !list.some((p) => String(p._id) === String(initialParentObj._id))) {
      return [initialParentObj, ...list];
    }
    return list;
  }, [parentProductQuotationsData, initialParentObj]);

  const selectedParentObj = useMemo(() => {
    if (!formData.parentQuotation) return null;
    return parentQuotationOptions.find((p) => String(p._id) === String(formData.parentQuotation))
      || (quotationDetailData?.quotation?.parentQuotation?._id && String(quotationDetailData.quotation.parentQuotation._id) === String(formData.parentQuotation)
        ? quotationDetailData.quotation.parentQuotation
        : initialParentObj);
  }, [formData.parentQuotation, parentQuotationOptions, quotationDetailData, initialParentObj]);

  // Line Items List (Product lines)
  const [lineItems, setLineItems] = useState([
    createEmptyLineItem({
      uomId: '',
      group: 'FILTER',
      category: 'product',
    }),
  ]);

  // Spare Part Line Items (Raw Material catalog sourced)
  const [sparePartItems, setSparePartItems] = useState([createEmptySparePartLine()]);

  // Service Line Items (Manual description & amount)
  const [serviceItems, setServiceItems] = useState(() => [
    initialReqObj?.type === 'service' && initialReqObj?.serviceDescription
      ? { ...createEmptyServiceLine(), description: initialReqObj.serviceDescription }
      : createEmptyServiceLine(),
  ]);

  // Maps a single Requirement item to Quotation line item structure
  const mapReqItemToLineItem = (reqItem, idx, selectedReq, allItems = items, allUoms = uoms) => {
    const isServiceReq = String(selectedReq?.type || '').toLowerCase() === 'service';
    const itemRef = isServiceReq ? null : (reqItem.item || selectedReq?.item);
    const itemObj = isServiceReq
      ? null
      : ((typeof itemRef === 'object' ? itemRef : allItems.find((i) => i._id === itemRef)) || null);

    const itemId = isServiceReq ? '' : (itemObj?._id || (typeof itemRef === 'string' ? itemRef : null) || '');
    const itemCatId = isServiceReq
      ? ''
      : (reqItem.itemCategory?._id || reqItem.itemCategory || itemObj?.itemCategory?._id || itemObj?.itemCategory || selectedReq?.itemCategory?._id || selectedReq?.itemCategory || '');
    const uomRef = reqItem.uom || selectedReq?.uom || itemObj?.salesUom || itemObj?.inventoryUom;
    const uomId = (typeof uomRef === 'object' ? uomRef?._id : uomRef) || allUoms[0]?._id || '';
    const hsnCode = reqItem.hsnCode || selectedReq?.hsnCode || itemObj?.hsnCode || '';

    const dims = reqItem.dimensions || selectedReq?.dimensions || {};
    const inferredGroup = detectLineGroup({ ...reqItem, item: itemObj || itemId, dimensions: dims }, allItems, isServiceReq ? 'service' : 'product');

    let description = reqItem.description || '';
    if (!description) {
      if (isServiceReq && selectedReq?.serviceDescription) {
        description = selectedReq.serviceDescription;
      } else if (inferredGroup === 'AHU' && (dims.ahuName || itemObj?.itemName)) {
        description = dims.ahuName || itemObj?.itemName;
      } else if (itemObj) {
        description = itemObj.itemName;
      } else if (isServiceReq) {
        description = `Service Line #${idx + 1}`;
      } else if (reqItem.constructionType) {
        description = `Item #${idx + 1} - ${reqItem.constructionType} Filter`;
      } else {
        description = `Item #${idx + 1}`;
      }
    }

    const qty = reqItem.quantity !== null && reqItem.quantity !== undefined ? Number(reqItem.quantity) : (selectedReq?.quantity !== null && selectedReq?.quantity !== undefined ? Number(selectedReq.quantity) : 1);
    const specs = Array.isArray(reqItem.specifications) && reqItem.specifications.length > 0 ? reqItem.specifications : (Array.isArray(selectedReq?.specifications) ? selectedReq.specifications : []);
    const flangeDesignId = inferredGroup === 'FILTER' ? (reqItem.flangeDesign?._id || reqItem.flangeDesign || selectedReq?.flangeDesign?._id || selectedReq?.flangeDesign || null) : null;
    const constructionTypeVal = inferredGroup === 'FILTER' ? (reqItem.constructionType || selectedReq?.constructionType || 'FLANGE') : 'BOX';

    let remarksText = reqItem.remarks || selectedReq?.remarks || '';

    const reqItemIdVal = reqItem._id || reqItem.requirementItemId || null;
    if (inferredGroup === 'SERVICE') {
      return {
        ...createEmptyLineItem({ uomId, group: 'SERVICE', category: 'service' }),
        requirementItemId: reqItemIdVal,
        description,
        quantity: qty,
        uom: uomId,
        hsnCode,
        specifications: specs,
        remarks: remarksText,
        dimensions: { itemGroupType: 'SERVICE' },
      };
    }

    if (inferredGroup === 'AHU') {
      const ahuId = dims.ahuId || '';
      const ahuCmh = dims.requiredCmh ?? dims.ahuCmh ?? null;
      const ahuCfm = dims.requiredCfm ?? dims.ahuCfm ?? null;
      const ahuType = dims.ahuType || '';
      const ahuConstructionType = dims.ahuConstructionType || '';
      if (!remarksText) {
        remarksText = [
          ahuType ? `Type: ${getOptionLabel(AHU_TYPE_OPTIONS, ahuType)}` : '',
          ahuConstructionType ? `Construction: ${getOptionLabel(AHU_CONSTRUCTION_TYPE_OPTIONS, ahuConstructionType)}` : '',
          ahuCmh ? `CMH: ${ahuCmh}` : '',
        ].filter(Boolean).join(' | ');
      }
      return {
        ...createEmptyLineItem({ uomId, group: 'AHU', category: 'product' }),
        requirementItemId: reqItemIdVal,
        item: itemId,
        ahuId,
        itemCategory: itemCatId,
        description,
        quantity: qty,
        uom: uomId,
        hsnCode,
        constructionType: 'BOX',
        dimensions: {
          ...dims,
          itemGroupType: 'AHU',
          ahuId,
          ahuName: dims.ahuName || description || '',
          ahuType,
          ahuConstructionType,
          ...(ahuCmh !== null && ahuCmh !== undefined && ahuCmh !== '' ? { ahuCmh: Number(String(ahuCmh).replace(/,/g, '')) } : {}),
          ...(ahuCfm !== null && ahuCfm !== undefined && ahuCfm !== '' ? { ahuCfm: Number(String(ahuCfm).replace(/,/g, '')) } : {}),
        },
        specifications: specs,
        remarks: remarksText,
      };
    }

    if (inferredGroup === 'COIL' || inferredGroup === 'RAW_ITEM') {
      return {
        ...createEmptyLineItem({ uomId, group: inferredGroup, category: 'product' }),
        requirementItemId: reqItemIdVal,
        item: itemId,
        itemCategory: itemCatId,
        description,
        quantity: qty,
        uom: uomId,
        hsnCode,
        constructionType: 'BOX',
        dimensions: {
          ...dims,
          itemGroupType: inferredGroup,
        },
        specifications: specs,
        remarks: remarksText,
      };
    }

    // Detailed Technical Snapshot in remarks for Filter items
    if (itemObj?.filterGrade) {
      const fg = typeof itemObj.filterGrade === 'object' ? itemObj.filterGrade : null;
      const fgName = fg ? fg.filterGrade : itemObj.filterGrade;
      const eurovent = fg?.eurovent || '';
      const iso = fg?.iso || '';
      const fgStr = [fgName ? `Grade: ${fgName}` : '', eurovent ? `EU: ${eurovent}` : '', iso ? `ISO: ${iso}` : ''].filter(Boolean).join(' / ');
      if (fgStr && !remarksText.includes('Grade:')) {
        remarksText = remarksText ? `${fgStr} | ${remarksText}` : fgStr;
      }
    }

    const isFlange = constructionTypeVal === 'FLANGE';
    const isCartridge = ['DIN', 'LUG'].includes(String(constructionTypeVal || '').toUpperCase())
      || String(dims.filterType || itemObj?.filterType || '').toUpperCase() === 'CARTRIDGE';
    const bw = Number(dims.bodyWidth || dims.width) || 0;
    const bh = Number(dims.bodyHeight || dims.height) || 0;
    const bd = Number(dims.depth || dims.length) || 0;
    const cartOd = Number(dims.outerDiameter ?? itemObj?.outerDiameter) || 0;
    const cartId = Number(dims.innerDiameter ?? itemObj?.innerDiameter) || 0;
    const cartLen = Number(dims.outerLength ?? dims.length ?? dims.depth ?? itemObj?.outerLength) || 0;
    const ofw = isFlange ? (Number(dims.overallFlangeWidth || dims.flangeWidth) || (bw > 0 ? bw + 60 : undefined)) : undefined;
    const ofh = isFlange ? (Number(dims.overallFlangeHeight || dims.flangeHeight) || (bh > 0 ? bh + 60 : undefined)) : undefined;
    const fpm = Number(dims.faceVelocity || 500);

    let computedCfm = dims.cfm ?? itemObj?.cfm;
    if (!isCartridge) {
      const cfmOuterW = isFlange ? (ofw || bw) : (Number(dims.outerWidth) || bw);
      const cfmOuterH = isFlange ? (ofh || bh) : (Number(dims.outerLength) || bh);
      const recalculated = calculateOuterFilterCfm(cfmOuterW, cfmOuterH, fpm, dims.unit || 'mm');
      if (recalculated !== null) {
        computedCfm = recalculated;
      }
    }

    const cleanDims = {
      ...dims,
      itemGroupType: 'FILTER',
      constructionType: constructionTypeVal,
      ...(dims.filterType || itemObj?.filterType ? { filterType: dims.filterType || itemObj?.filterType } : {}),
      ...(isCartridge && cartOd > 0 ? { outerDiameter: cartOd } : {}),
      ...(isCartridge && cartId > 0 ? { innerDiameter: cartId } : {}),
      ...(isCartridge && cartLen > 0 ? { outerLength: cartLen, length: cartLen } : {}),
      ...((Array.isArray(dims.combinationStages) && dims.combinationStages.length > 0)
        ? {}
        : (Array.isArray(itemObj?.combinationStages) && itemObj.combinationStages.length > 0
          ? { combinationStages: itemObj.combinationStages }
          : {})),
      bodyWidth: bw || undefined,
      bodyHeight: bh || undefined,
      depth: bd || undefined,
      width: bw || dims.width,
      height: bh || dims.height,
      length: bd || (isCartridge && cartLen > 0 ? cartLen : dims.length),
      overallFlangeWidth: ofw,
      overallFlangeHeight: ofh,
      overallFlangeDepth: isFlange ? bd : undefined,
      flangeWidth: ofw,
      flangeHeight: ofh,
      flangeDepth: isFlange ? bd : undefined,
      faceVelocity: fpm,
      cfm: computedCfm,
    };

    if (isCartridge && (cartOd > 0 || cartLen > 0)) {
      const dimStr = `OD ${cartOd || '—'} × ID ${cartId || '—'} × L ${cartLen || '—'} ${dims.unit || 'mm'}`;
      if (!remarksText.includes('OD ') && !remarksText.includes('OD:')) {
        remarksText = remarksText ? `${remarksText} (${dimStr})` : dimStr;
      }
    } else if (isFlange && bw && bh && bd) {
      const dimStr = `BOX: ${bw}×${bh}×${bd} mm | Flange: ${ofw}×${ofh}×${bd} mm`;
      if (!remarksText.includes('BOX:')) {
        remarksText = remarksText ? `${remarksText} (${dimStr})` : dimStr;
      }
    } else if (bw && bh && bd) {
      const dimStr = `BOX: ${bw}×${bh}×${bd} mm`;
      if (!remarksText.includes('BOX:')) {
        remarksText = remarksText ? `${remarksText} (${dimStr})` : dimStr;
      }
    } else if (dims && (dims.length || dims.width || dims.outerDiameter)) {
      const dimStr = (dims.length || dims.width)
        ? `Dim: ${dims.length || '—'}×${dims.width || '—'}${dims.height ? `×${dims.height}` : ''} ${dims.unit || 'mm'}`
        : `OD: ${dims.outerDiameter || '—'} ID: ${dims.innerDiameter || '—'} H: ${dims.height || '—'} ${dims.unit || 'mm'}`;
      if (!remarksText.includes('Dim:') && !remarksText.includes('OD:')) {
        remarksText = remarksText ? `${remarksText} (${dimStr})` : dimStr;
      }
    }

    const filterGradeRef = reqItem.filterGrade || itemObj?.filterGrade || selectedReq?.filterGrade || null;
    const filterGradeId = typeof filterGradeRef === 'object' ? filterGradeRef?._id : filterGradeRef;
    const filterGradeName = typeof filterGradeRef === 'object' ? filterGradeRef?.filterGrade : '';
    const filterGradeVariant = reqItem.filterGradeVariant || reqItem.dimensions?.filterGradeVariant || itemObj?.gradeVariant?.variantId || itemObj?.filterGradeVariant || '';
    const reqFilterRateInfo = itemId ? resolveFilterCatalogRate(itemObj) : { hasAssignedRate: false, rate: null };

    return {
      requirementItemId: reqItemIdVal,
      item: itemId,
      itemGroup: 'FILTER',
      ahuId: '',
      coilDetailId: '',
      itemCategory: itemCatId,
      description: description,
      quantity: qty,
      uom: uomId,
      unitPrice: itemId ? (reqFilterRateInfo.hasAssignedRate ? reqFilterRateInfo.rate : '') : 0,
      isFilterRateMissing: Boolean(itemId && !reqFilterRateInfo.hasAssignedRate),
      hsnCode: hsnCode,
      filterGrade: filterGradeId || null,
      filterGradeName: filterGradeName,
      filterGradeVariant,
      drawing: reqItem.drawing?._id || reqItem.drawing || itemObj?.drawing?._id || itemObj?.drawing || null,
      drawingSnapshot: reqItem.drawingSnapshot || itemObj?.drawingSnapshot || null,
      constructionType: constructionTypeVal,
      holeCount: isFlange ? (reqItem.holeCount || selectedReq?.holeCount || null) : null,
      flangeHoleConfig: isFlange ? (reqItem.flangeHoleConfig || selectedReq?.flangeHoleConfig || (reqItem.holeCount ? `${reqItem.holeCount} Holes` : null)) : null,
      flangeDesign: flangeDesignId,
      flangeDesignSnapshot: reqItem.flangeDesignSnapshot || selectedReq?.flangeDesignSnapshot || null,
      dimensions: cleanDims,
      specifications: specs,
      faceVelocity: fpm,
      remarks: remarksText,
      filters: { ...DEFAULT_LINE_FILTERS },
      filtersExpanded: false,
      ahuComponentsExpanded: false,
      ahuCoilsExpanded: false,
      guard: (reqItem.guard || reqItem.dimensions?.guard) ? {
        hasGuard: Boolean(reqItem.guard?.hasGuard ?? reqItem.dimensions?.guard?.hasGuard),
        material: reqItem.guard?.material || reqItem.dimensions?.guard?.material || 'SS304',
        sides: reqItem.guard?.sides || reqItem.dimensions?.guard?.sides || 'One side',
      } : {
        hasGuard: false,
        material: 'SS304',
        sides: 'One side',
      },
    };
  };

  // Robust Enquiry Line Item Auto-Population Handler
  const populateLineItemsFromRequirement = (selectedReq, allItems = items, allUoms = uoms) => {
    if (!selectedReq) return;

    const reqClient = selectedReq.client;
    const reqClientObj = typeof reqClient === 'object' && reqClient !== null ? reqClient : null;
    const clientId = reqClientObj?._id || (typeof reqClient === 'string' ? reqClient : '');
    const clientName = reqClientObj?.companyName || '';
    const clientCode = reqClientObj?.clientCode || '';
    const salesPersonId = typeof selectedReq.salesPerson === 'object' ? selectedReq.salesPerson?._id : selectedReq.salesPerson;
    const isReqService = String(selectedReq.type || '').toLowerCase() === 'service';
    const nextCatFromReq = isReqService ? 'service' : 'product';

    setFormData((prev) => ({
      ...prev,
      client: clientId || prev.client,
      clientName: clientName || prev.clientName,
      clientCode: clientCode || prev.clientCode,
      requirement: selectedReq._id || prev.requirement,
      parentQuotation: '',
      quotationCategory: nextCatFromReq,
      salesPerson: salesPersonId || prev.salesPerson,
      attentionPerson: reqClientObj?.contactPerson || prev.attentionPerson,
      deadline: selectedReq.deadline ? new Date(selectedReq.deadline).toISOString().split('T')[0] : (selectedReq.targetDate ? new Date(selectedReq.targetDate).toISOString().split('T')[0] : prev.deadline),
      nextFollowUpDate: selectedReq.followUpDate ? new Date(selectedReq.followUpDate).toISOString().split('T')[0] : prev.nextFollowUpDate,
    }));

    const reqItemsList = (Array.isArray(selectedReq.items) && selectedReq.items.length > 0)
      ? selectedReq.items
      : [selectedReq]; // Fallback to single top-level fields for legacy data

    if (isReqService) {
      const mappedServiceLines = reqItemsList.map((reqItem, idx) => ({
        ...createEmptyServiceLine(),
        requirementItemId: reqItem?._id || null,
        description: reqItem?.description || selectedReq?.serviceDescription || `Service Line #${idx + 1}`,
        unitPrice: Number(reqItem?.unitPrice || 0),
        quantity: 1,
      }));
      setServiceItems(mappedServiceLines);
    } else {
      const mappedLineItems = reqItemsList.map((reqItem, idx) => mapReqItemToLineItem(reqItem, idx, selectedReq, allItems, allUoms));
      setLineItems(mappedLineItems);
      if (typeof triggerGetAhuById === 'function') {
        mappedLineItems.forEach((ln, idx) => {
          const targetAhuId = ln.ahuId || ln.dimensions?.ahuId;
          if (!targetAhuId) return;
          const hasRichDetails = Boolean(
            (ln.dimensions?.outerSkinSpecification || ln.dimensions?.singleSkinSpecification) &&
            Array.isArray(ln.dimensions?.ahuComponentDetails) &&
            Array.isArray(ln.dimensions?.ahuCoilDetails)
          );
          if (hasRichDetails) return;
          triggerGetAhuById(targetAhuId)
            .unwrap()
            .then((res) => {
              const fullAhu = res?.ahu || res?.data || res;
              if (!fullAhu?._id) return;
              setLineItems((prev) =>
                prev.map((curr, cIdx) => {
                  if (cIdx !== idx || String(curr.ahuId || curr.dimensions?.ahuId || '') !== String(fullAhu._id)) {
                    return curr;
                  }
                  const ahuPatch = buildAhuLinePatch(fullAhu, fullAhu, curr);
                  return {
                    ...curr,
                    dimensions: {
                      ...ahuPatch.dimensions,
                      ...(curr.dimensions?.ahuCmh !== undefined && curr.dimensions?.ahuCmh !== '' ? { ahuCmh: curr.dimensions.ahuCmh } : {}),
                      ...(curr.dimensions?.ahuCfm !== undefined && curr.dimensions?.ahuCfm !== '' ? { ahuCfm: curr.dimensions.ahuCfm } : {}),
                      ...(curr.dimensions?.requiredCmh !== undefined && curr.dimensions?.requiredCmh !== '' ? { requiredCmh: curr.dimensions.requiredCmh } : {}),
                      ...(curr.dimensions?.requiredCfm !== undefined && curr.dimensions?.requiredCfm !== '' ? { requiredCfm: curr.dimensions.requiredCfm } : {}),
                    },
                    specifications: curr.specifications?.length > 0 ? curr.specifications : ahuPatch.specifications,
                  };
                })
              );
            })
            .catch(() => {});
        });
      }
    }
  };

  const linkedReq = useMemo(() => {
    if (!quotationDetailData?.quotation?.requirement) return null;
    const reqObj = quotationDetailData.quotation.requirement;
    if (typeof reqObj === 'object' && reqObj._id) return reqObj;
    return requirements.find((r) => r._id === reqObj) || null;
  }, [quotationDetailData, requirements]);

  const isEditingDraftQuotation = useMemo(() => {
    if (!isEdit) return false;
    const statusVal = quotationDetailData?.quotation?.status ?? quotation?.status ?? '';
    return String(statusVal).toLowerCase() === 'draft';
  }, [isEdit, quotationDetailData, quotation]);

  const missingReqItemsCount = useMemo(() => {
    if (!isEditingDraftQuotation || !linkedReq || !Array.isArray(linkedReq.items)) return 0;
    return Math.max(0, linkedReq.items.length - lineItems.length);
  }, [isEditingDraftQuotation, linkedReq, lineItems.length]);

  const handleSyncMissingRequirementItems = () => {
    if (!isEditingDraftQuotation || !linkedReq || !Array.isArray(linkedReq.items)) return;
    const startIndex = lineItems.length;
    const newReqItems = linkedReq.items.slice(startIndex);
    if (newReqItems.length === 0) return;

    const newlyMapped = newReqItems.map((reqItem, offsetIdx) =>
      mapReqItemToLineItem(reqItem, startIndex + offsetIdx, linkedReq, items, uoms)
    );
    setLineItems((prev) => [...prev, ...newlyMapped]);
  };

  // Populate Edit Data or Default Terms
  useEffect(() => {
    if (!isOpen) return;

    if (isEdit && quotationDetailData?.quotation) {
      const q = quotationDetailData.quotation;
      const defaultUomId = uoms[0]?._id || '';
      if (Array.isArray(quotationDetailData.items) && quotationDetailData.items.length > 0) {
        const productBucket = [];
        const spareBucket = [];
        const serviceBucket = [];

        quotationDetailData.items.forEach((it) => {
          const itemType = normalizeBackendItemType(it, q.quotationCategory || 'product');
          if (itemType === 'SERVICE') {
            serviceBucket.push({
              _id: it._id,
              itemType: 'SERVICE',
              requirementItemId: it.requirementItemId || null,
              description: it.description || '',
              unitPrice: it.unitPrice ?? it.lineTotal ?? 0,
              quantity: it.quantity || 1,
              remarks: it.remarks || '',
            });
            return;
          }
          if (itemType === 'SPARE_PART') {
            spareBucket.push({
              _id: it._id,
              itemType: 'SPARE_PART',
              requirementItemId: it.requirementItemId || null,
              rawMaterial: it.rawMaterial?._id || it.rawMaterial || it.item?._id || it.item || '',
              itemName: it.itemName || it.item?.itemName || '',
              partCode: it.partCode || it.item?.itemCode || '',
              description: it.description || it.itemName || '',
              quantity: it.quantity || 1,
              uom: it.uom?._id || it.uom || defaultUomId,
              uomCode: it.uomCode || it.uom?.uomCode || '',
              uomName: it.uomName || it.uom?.uomName || '',
              unitPrice: it.unitPrice || 0,
              hsnCode: it.hsnCode || '',
              moc: it.dimensions?.moc || it.item?.moc || '',
              itemCategory: it.itemCategory?._id || it.itemCategory || '',
              remarks: it.remarks || '',
            });
            return;
          }

          const detectedGroup = detectLineGroup(it, items, 'product');
          const editItemId = it.item?._id || it.item || '';
          const editItemDoc = items.find((m) => String(m._id) === String(editItemId)) || (typeof it.item === 'object' ? it.item : null);
          const isEditFilterMaster = detectedGroup === 'FILTER' && Boolean(editItemId);
          const editFilterRate = isEditFilterMaster ? resolveFilterCatalogRate(editItemDoc) : { hasAssignedRate: false, rate: null };
          const preservedLegacyFilterRate = isEditFilterMaster && !editFilterRate.hasAssignedRate && Number(it.unitPrice) > 0;
          productBucket.push({
            _id: it._id,
            requirementItemId: it.requirementItemId || null,
            item: editItemId,
            itemGroup: detectedGroup,
            ahuId: it.dimensions?.ahuId || '',
            coilDetailId: it.dimensions?.coilDetailId || '',
            itemCategory: it.itemCategory?._id || it.itemCategory || '',
            description: it.description || '',
            quantity: it.quantity || 1,
            uom: it.uom?._id || it.uom || defaultUomId,
            unitPrice: isEditFilterMaster
              ? (editFilterRate.hasAssignedRate ? editFilterRate.rate : (preservedLegacyFilterRate ? Number(it.unitPrice) : ''))
              : (it.unitPrice || 0),
            isFilterRateMissing: isEditFilterMaster && !editFilterRate.hasAssignedRate && !preservedLegacyFilterRate,
            hsnCode: it.hsnCode || '',
            constructionType: it.constructionType || (detectedGroup === 'FILTER' ? 'FLANGE' : 'BOX'),
            holeCount: it.holeCount || null,
            flangeHoleConfig: it.flangeHoleConfig || null,
            flangeDesign: it.flangeDesign?._id || it.flangeDesign || null,
            flangeDesignSnapshot: it.flangeDesignSnapshot || null,
            filterGrade: it.filterGrade?._id || it.filterGrade || it.item?.filterGrade?._id || it.item?.filterGrade || null,
            filterGradeName: it.filterGrade?.filterGrade || it.item?.filterGrade?.filterGrade || it.drawingSnapshot?.filterGradeName || '',
            filterGradeVariant: it.filterGradeVariant || it.item?.gradeVariant?.variantId || it.item?.filterGradeVariant || '',
            drawing: it.drawing?._id || it.drawing || null,
            drawingSnapshot: it.drawingSnapshot || null,
            dimensions: { ...(it.dimensions || {}), itemGroupType: detectedGroup },
            specifications: it.specifications || [],
            faceVelocity: it.dimensions?.faceVelocity || '',
            remarks: it.remarks || '',
            filters: { ...DEFAULT_LINE_FILTERS },
            filtersExpanded: false,
            ahuComponentsExpanded: false,
            ahuCoilsExpanded: false,
            guard: (it.guard || it.dimensions?.guard) ? {
              hasGuard: Boolean(it.guard?.hasGuard ?? it.dimensions?.guard?.hasGuard ?? it.guard?.enabled ?? it.dimensions?.guard?.enabled),
              material: it.guard?.material || it.dimensions?.guard?.material || 'SS304',
              sides: it.guard?.sides || it.dimensions?.guard?.sides || 'One side',
            } : {
              hasGuard: false,
              material: 'SS304',
              sides: 'One side',
            },
          });
        });

        let mergedProductLines = [...productBucket];
        const reqObj = q.requirement;
        const linkedReqDoc = typeof reqObj === 'object' && reqObj?._id ? reqObj : requirements.find((r) => r._id === reqObj);
        if (String(q.status || '').toLowerCase() === 'draft' && linkedReqDoc && Array.isArray(linkedReqDoc.items) && linkedReqDoc.items.length > productBucket.length && String(linkedReqDoc.type || '').toLowerCase() !== 'service') {
          const newReqItems = linkedReqDoc.items.slice(productBucket.length);
          const newlyMapped = newReqItems.map((reqItem, offsetIdx) =>
            mapReqItemToLineItem(reqItem, productBucket.length + offsetIdx, linkedReqDoc, items, uoms)
          );
          mergedProductLines = [...productBucket, ...newlyMapped];
        }

        const resolvedEditCat = q.quotationCategory && ['product', 'spare', 'service'].includes(String(q.quotationCategory).toLowerCase())
          ? String(q.quotationCategory).toLowerCase()
          : (spareBucket.length > 0 ? 'spare' : (serviceBucket.length > 0 ? 'service' : 'product'));

        setLineItems(
          mergedProductLines.length > 0
            ? mergedProductLines
            : [createEmptyLineItem({ uomId: defaultUomId, group: 'FILTER', category: 'product' })]
        );
        setSparePartItems(
          spareBucket.length > 0
            ? spareBucket
            : [createEmptySparePartLine({ uomId: defaultUomId })]
        );
        setServiceItems(
          serviceBucket.length > 0
            ? serviceBucket
            : [createEmptyServiceLine()]
        );

        const loadedSubtotal = quotationDetailData.items.reduce(
          (sum, it) => sum + (Number(it.quantity) || 1) * (Number(it.unitPrice) || 0),
          0
        );
        const qDiscountAmount = q.discountAmount || 0;
        const calcRate =
          loadedSubtotal > 0 && qDiscountAmount > 0
            ? Number(((qDiscountAmount / loadedSubtotal) * 100).toFixed(2))
            : 0;

        setFormData({
          client: q.client?._id || q.client || '',
          clientName: q.client?.companyName || '',
          clientCode: q.client?.clientCode || '',
          requirement: q.requirement?._id || q.requirement || '',
          parentQuotation: q.parentQuotation?._id || q.parentQuotation || '',
          quotationType: q.quotationType || 'domestic',
          quotationCategory: resolvedEditCat,
          attentionPerson: q.attentionPerson || '',
          salesPerson: q.salesPerson?._id || q.salesPerson || '',
          quotationDate: q.quotationDate ? new Date(q.quotationDate).toISOString().split('T')[0] : '',
          validTill: q.validTill ? new Date(q.validTill).toISOString().split('T')[0] : '',
          deadline: (q.deadline || q.validTill) ? new Date(q.deadline || q.validTill).toISOString().split('T')[0] : '',
          nextFollowUpDate: (q.nextFollowUpDate || q.requirement?.followUpDate) ? new Date(q.nextFollowUpDate || q.requirement?.followUpDate).toISOString().split('T')[0] : '',
          currency: resolveQuotationCurrency(q).code,
          pfAmount: q.pfAmount || 0,
          freightAmount: q.freightAmount || 0,
          discountRate: calcRate,
          taxName: isGstApplicableForQuotation(q) ? (q.taxName || 'GST') : '',
          taxRate: isGstApplicableForQuotation(q) ? (q.taxRate ?? 18) : 0,
          lastDomesticTaxName: isGstApplicableForQuotation(q) ? (q.taxName || 'GST') : 'GST',
          lastDomesticTaxRate: isGstApplicableForQuotation(q) ? (q.taxRate ?? 18) : 18,
          paymentTerms: q.paymentTerms || '',
          deliveryTerms: q.deliveryTerms || '',
          leadTimeTerms: q.leadTimeTerms || '',
          generalTerms: q.generalTerms || '',
          modeOfTransportTerm: q.modeOfTransportTerm?._id || (typeof q.modeOfTransportTerm === 'string' ? q.modeOfTransportTerm : '') || '',
          modeOfTransportCode: q.modeOfTransportCode || q.modeOfTransportTerm?.termCode || q.modeOfTransport || '',
          modeOfTransportName: q.modeOfTransportName || q.modeOfTransportTerm?.termName || '',
          modeOfTransport: q.modeOfTransportCode || q.modeOfTransportTerm?.termCode || q.modeOfTransport || '',
          remarks: q.remarks || '',
        });
      } else {
        setFormData({
          client: q.client?._id || q.client || '',
          clientName: q.client?.companyName || '',
          clientCode: q.client?.clientCode || '',
          requirement: q.requirement?._id || q.requirement || '',
          parentQuotation: q.parentQuotation?._id || q.parentQuotation || '',
          quotationType: q.quotationType || 'domestic',
          quotationCategory: normalizeSingleQuotationCategory(q.quotationCategory || 'product'),
          attentionPerson: q.attentionPerson || '',
          salesPerson: q.salesPerson?._id || q.salesPerson || '',
          quotationDate: q.quotationDate ? new Date(q.quotationDate).toISOString().split('T')[0] : '',
          validTill: q.validTill ? new Date(q.validTill).toISOString().split('T')[0] : '',
          deadline: (q.deadline || q.validTill) ? new Date(q.deadline || q.validTill).toISOString().split('T')[0] : '',
          nextFollowUpDate: (q.nextFollowUpDate || q.requirement?.followUpDate) ? new Date(q.nextFollowUpDate || q.requirement?.followUpDate).toISOString().split('T')[0] : '',
          currency: resolveQuotationCurrency(q).code,
          pfAmount: q.pfAmount || 0,
          freightAmount: q.freightAmount || 0,
          discountRate: 0,
          taxName: isGstApplicableForQuotation(q) ? (q.taxName || 'GST') : '',
          taxRate: isGstApplicableForQuotation(q) ? (q.taxRate ?? 18) : 0,
          lastDomesticTaxName: isGstApplicableForQuotation(q) ? (q.taxName || 'GST') : 'GST',
          lastDomesticTaxRate: isGstApplicableForQuotation(q) ? (q.taxRate ?? 18) : 18,
          paymentTerms: q.paymentTerms || '',
          deliveryTerms: q.deliveryTerms || '',
          leadTimeTerms: q.leadTimeTerms || '',
          generalTerms: q.generalTerms || '',
          modeOfTransportTerm: q.modeOfTransportTerm?._id || (typeof q.modeOfTransportTerm === 'string' ? q.modeOfTransportTerm : '') || '',
          modeOfTransportCode: q.modeOfTransportCode || q.modeOfTransportTerm?.termCode || q.modeOfTransport || '',
          modeOfTransportName: q.modeOfTransportName || q.modeOfTransportTerm?.termName || '',
          modeOfTransport: q.modeOfTransportCode || q.modeOfTransportTerm?.termCode || q.modeOfTransport || '',
          remarks: q.remarks || '',
        });
      }
    } else if (!isEdit) {
      // If creating a new quotation with a pre-selected requirement or initialRequirement
      const targetReqId = initialReqId || formData.requirement;
      const matchedReq = initialReqObj || requirements.find((r) => r._id === targetReqId);
      if (matchedReq && !initialParentId && !initialCategory && (matchedReq._id || (Array.isArray(matchedReq.items) && matchedReq.items.length > 0))) {
        populateLineItemsFromRequirement(matchedReq, items, uoms);
      }

      // Automatically default terms from Terms Master if creating a new quotation
      setFormData((prev) => ({
        ...prev,
        paymentTerms: prev.paymentTerms || formatMasterTermValue(paymentTermsList[0]),
        deliveryTerms: prev.deliveryTerms || formatMasterTermValue(deliveryTermsList[0]),
        leadTimeTerms: prev.leadTimeTerms || formatMasterTermValue(leadTimeTermsList[0]),
      }));
    }
  }, [isOpen, isEdit, quotationDetailData, requirements, items, uoms, paymentTermsList, deliveryTermsList, leadTimeTermsList]);

  useEffect(() => {
    if (!isOpen) {
      setAhuDetailsById((prev) => (Object.keys(prev).length > 0 ? {} : prev));
      return;
    }
    const missingIds = Array.from(
      new Set(
        lineItems
          .filter((ln) => ln.itemGroup === 'AHU' && (ln.ahuId || ln.dimensions?.ahuId))
          .map((ln) => String(ln.ahuId || ln.dimensions?.ahuId))
          .filter((id) => id && !Object.prototype.hasOwnProperty.call(ahuDetailsById, id))
      )
    );
    if (missingIds.length === 0) return;

    setAhuDetailsById((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const id of missingIds) {
        if (!Object.prototype.hasOwnProperty.call(next, id)) {
          next[id] = null;
          changed = true;
        }
      }
      return changed ? next : prev;
    });

    missingIds.forEach((id) => {
      const req = triggerGetAhuById(id);
      if (req && typeof req.unwrap === 'function') {
        req.unwrap()
          .then((res) => {
            setAhuDetailsById((prev) => ({ ...prev, [id]: res?.ahu || false }));
          })
          .catch(() => {
            setAhuDetailsById((prev) => ({ ...prev, [id]: false }));
          });
      }
    });
  }, [isOpen, lineItems, ahuDetailsById, triggerGetAhuById]);

  useEffect(() => {
    if (!isOpen || uoms.length === 0) return;
    const fallbackUomObj = uoms[0];
    const fallbackUom = fallbackUomObj?._id || '';
    if (!fallbackUom) return;
    setLineItems((prev) => {
      if (!prev.some((ln) => !ln.uom)) return prev;
      return prev.map((ln) => (ln.uom ? ln : { ...ln, uom: fallbackUom }));
    });
    setSparePartItems((prev) => {
      if (!prev.some((ln) => !ln.uom)) return prev;
      return prev.map((ln) => (
        ln.uom
          ? ln
          : { ...ln, uom: fallbackUom, uomCode: ln.uomCode || fallbackUomObj?.uomCode || '', uomName: ln.uomName || fallbackUomObj?.uomName || '' }
      ));
    });
  }, [isOpen, uoms]);

  // Client Selection Async Handler
  const loadClientOptions = async (inputValue) => {
    try {
      const res = await triggerGetClients({
        search: inputValue,
        limit: 15,
        status: 'active',
        approvalStatus: 'APPROVED',
      }).unwrap();
      const clientList = res?.clients || res?.data || (Array.isArray(res) ? res : []);
      return clientList.map((c) => ({
        value: c._id,
        label: c.companyName,
        secondaryLabel: c.clientCode,
        contactPerson: c.contactPerson,
      }));
    } catch {
      return [];
    }
  };

  const handleClientChange = (e, selectedOption) => {
    const clientId = e?.target?.value || '';
    const clientName = selectedOption?.label || '';
    const clientCode = selectedOption?.secondaryLabel || '';
    const contactPerson = selectedOption?.contactPerson || '';

    if (!clientId) {
      setFormData((prev) => ({
        ...prev,
        client: '',
        clientName: '',
        clientCode: '',
        requirement: '',
      }));
      setError('');
      return;
    }

    // If a requirement was already selected, verify if it belongs to this newly selected client
    if (formData.requirement) {
      const currentReq = requirements.find((r) => r._id === formData.requirement);
      const reqClientId = typeof currentReq?.client === 'object' ? currentReq?.client?._id : currentReq?.client;
      if (reqClientId && String(reqClientId) !== String(clientId)) {
        // Requirement belongs to a different client; reset requirement & prompt user
        setFormData((prev) => ({
          ...prev,
          client: clientId,
          clientName: clientName,
          clientCode: clientCode,
          requirement: '',
          attentionPerson: contactPerson || prev.attentionPerson,
        }));
        setLineItems([
          createEmptyLineItem({
            uomId: uoms[0]?._id || '',
            group: formData.quotationCategory === 'service' ? 'SERVICE' : 'FILTER',
            category: formData.quotationCategory,
          }),
        ]);
        setError(`Previous enquiry reference belonged to a different customer and was deselected. Please select an enquiry for ${clientName || 'the selected customer'}.`);
        return;
      }
    }

    const parentClientId = typeof selectedParentObj?.client === 'object' ? selectedParentObj?.client?._id : selectedParentObj?.client;
    const mismatchParent = Boolean(formData.parentQuotation && parentClientId && String(parentClientId) !== String(clientId));

    setError(
      mismatchParent
        ? 'Previous Parent Product Quotation belonged to a different customer and was deselected.'
        : ''
    );
    setFormData((prev) => ({
      ...prev,
      client: clientId,
      clientName: clientName,
      clientCode: clientCode,
      ...(mismatchParent ? { parentQuotation: '' } : {}),
      attentionPerson: contactPerson || prev.attentionPerson,
    }));
  };

  // Filter available requirements for selected client
  const selectedRequirementObj = useMemo(() => {
    return requirements.find((r) => r._id === formData.requirement) || initialReqObj;
  }, [requirements, formData.requirement, initialReqObj]);

  const isRequirementAlreadyQuoted = useMemo(() => {
    if (isEdit) return false;
    return Boolean(selectedRequirementObj?.linkedQuotation);
  }, [isEdit, selectedRequirementObj]);

  useEffect(() => {
    if (isOpen && !isEdit && initialReqObj?.linkedQuotation) {
      setError("A quotation has already been generated for this enquiry. Please use the Amend Quotation option to make changes.");
    }
  }, [isOpen, isEdit, initialReqObj]);

  const availableRequirements = useMemo(() => {
    if (!formData.client) return requirements;
    return requirements.filter((r) => {
      const clientId = typeof r.client === 'object' ? r.client?._id : r.client;
      return String(clientId) === String(formData.client);
    });
  }, [requirements, formData.client]);

  // Handle Requirement Selection from dropdown: automatically fetch and select linked Party / Customer
  const handleRequirementChange = (reqId) => {
    if (!reqId) {
      setFormData((prev) => ({
        ...prev,
        requirement: '',
      }));
      setError('');
      return;
    }

    const targetReq = requirements.find((r) => r._id === reqId);
    if (!targetReq) {
      setFormData((prev) => ({ ...prev, requirement: reqId }));
      return;
    }

    if (!isEdit && targetReq?.linkedQuotation) {
      setError("A quotation has already been generated for this enquiry. Please use the Amend Quotation option to make changes.");
    } else {
      setError('');
    }

    const reqClient = targetReq.client;
    const reqClientObj = typeof reqClient === 'object' && reqClient !== null ? reqClient : null;
    const reqClientId = reqClientObj?._id || (typeof reqClient === 'string' ? reqClient : '');
    const reqClientName = reqClientObj?.companyName || '';
    const reqClientCode = reqClientObj?.clientCode || '';
    const reqContact = reqClientObj?.contactPerson || '';

    if (!reqClientId) {
      setError("The selected Enquiry/Requirement has no associated Party/Customer. Please assign a customer to the enquiry before creating a quotation.");
      setFormData((prev) => ({
        ...prev,
        requirement: reqId,
        client: '',
        clientName: '',
        clientCode: '',
      }));
      return;
    }

    setFormData((prev) => ({
      ...prev,
      requirement: reqId,
      client: reqClientId,
      clientName: reqClientName,
      clientCode: reqClientCode,
      attentionPerson: reqContact || prev.attentionPerson,
      deadline: targetReq.deadline ? new Date(targetReq.deadline).toISOString().split('T')[0] : (targetReq.targetDate ? new Date(targetReq.targetDate).toISOString().split('T')[0] : prev.deadline),
      nextFollowUpDate: targetReq.followUpDate ? new Date(targetReq.followUpDate).toISOString().split('T')[0] : prev.nextFollowUpDate,
      salesPerson: (typeof targetReq.salesPerson === 'object' ? targetReq.salesPerson?._id : targetReq.salesPerson) || prev.salesPerson,
    }));

    if (reqClientId && !reqClientName) {
      triggerGetClients({ limit: 100, status: 'all' })
        .unwrap()
        .then((res) => {
          const list = res?.clients || res?.data || (Array.isArray(res) ? res : []);
          const match = list.find((c) => c._id === reqClientId);
          if (match) {
            setFormData((prev) => ({
              ...prev,
              clientName: match.companyName,
              clientCode: match.clientCode,
              attentionPerson: prev.attentionPerson || match.contactPerson || '',
            }));
          }
        })
        .catch(() => { });
    }

    populateLineItemsFromRequirement(targetReq, items, uoms);
  };

  // Ensure clientName and clientCode are populated whenever client is set
  useEffect(() => {
    if (!isOpen) return;

    if (formData.client && !formData.clientName) {
      const reqWithClient = requirements.find((r) => {
        const cId = typeof r.client === 'object' ? r.client?._id : r.client;
        return cId === formData.client && typeof r.client === 'object' && r.client?.companyName;
      });

      if (reqWithClient && reqWithClient.client) {
        setFormData((prev) => ({
          ...prev,
          clientName: reqWithClient.client.companyName,
          clientCode: reqWithClient.client.clientCode || prev.clientCode,
          attentionPerson: prev.attentionPerson || reqWithClient.client.contactPerson || '',
        }));
      } else {
        triggerGetClients({ limit: 100, status: 'all' })
          .unwrap()
          .then((res) => {
            const list = res?.clients || res?.data || (Array.isArray(res) ? res : []);
            const match = list.find((c) => c._id === formData.client);
            if (match) {
              setFormData((prev) => ({
                ...prev,
                clientName: match.companyName,
                clientCode: match.clientCode,
                attentionPerson: prev.attentionPerson || match.contactPerson || '',
              }));
            }
          })
          .catch(() => { });
      }
    }
  }, [isOpen, formData.client, formData.clientName, requirements, triggerGetClients]);

  const hasLinkedChildren = Boolean(
    isEdit && Array.isArray(quotationDetailData?.relatedQuotations) && quotationDetailData.relatedQuotations.length > 0
  );
  const isServiceQuotation = activeCategory === 'service';

  // Non-destructive category switcher (Product | Spare Part | Service)
  const handleCategorySelect = (nextCategorySlug) => {
    const normalized = normalizeSingleQuotationCategory(nextCategorySlug);
    if (normalized === activeCategory) return;
    if (hasLinkedChildren) {
      setError('Cannot change category of a Parent Product Quotation that has linked child quotations.');
      return;
    }
    setError('');
    setFormData((prev) => ({
      ...prev,
      quotationCategory: normalized,
      ...(normalized === 'product' ? { parentQuotation: '' } : {}),
    }));
  };

  // Optional Parent Product Quotation selector handler (populates customer & context without copying parent items)
  const handleParentQuotationChange = (nextParentId) => {
    if (!nextParentId) {
      setError('');
      setFormData((prev) => ({ ...prev, parentQuotation: '' }));
      return;
    }
    const parentDoc = parentQuotationOptions.find((p) => String(p._id) === String(nextParentId));
    if (!parentDoc) {
      setFormData((prev) => ({ ...prev, parentQuotation: nextParentId }));
      return;
    }
    const pClientObj = typeof parentDoc.client === 'object' && parentDoc.client !== null ? parentDoc.client : null;
    const pClientId = pClientObj?._id || (typeof parentDoc.client === 'string' ? parentDoc.client : '');
    const pClientName = pClientObj?.companyName || '';
    const pClientCode = pClientObj?.clientCode || '';
    const pSalesPerson = typeof parentDoc.salesPerson === 'object' ? parentDoc.salesPerson?._id : parentDoc.salesPerson;

    setError('');
    setFormData((prev) => ({
      ...prev,
      parentQuotation: parentDoc._id,
      requirement: '',
      client: pClientId || prev.client,
      clientName: pClientName || prev.clientName,
      clientCode: pClientCode || prev.clientCode,
      attentionPerson: parentDoc.attentionPerson || pClientObj?.contactPerson || prev.attentionPerson,
      salesPerson: pSalesPerson || prev.salesPerson,
    }));
  };

  // Builds auto-populated fields from an AHU Master record (plus optional detail response)
  const buildAhuLinePatch = (ahuDoc, fullAhuDoc = null, currentLine = {}) => {
    const source = fullAhuDoc || ahuDoc;
    if (!source) return {};
    const catalogObj = (typeof source.catalogItem === 'object' && source.catalogItem !== null)
      ? source.catalogItem
      : items.find((i) => String(i._id) === String(source.catalogItem || ''));

    const uomId = source.uom?._id || source.uom || catalogObj?.salesUom?._id || catalogObj?.salesUom || catalogObj?.inventoryUom?._id || catalogObj?.inventoryUom || currentLine.uom;
    const hsnCode = catalogObj?.hsnCode || currentLine.hsnCode || '';
    const itemCatId = catalogObj?.itemCategory?._id || catalogObj?.itemCategory || '';
    const ahuCmh = source.cmh !== null && source.cmh !== undefined && source.cmh !== '' ? Number(source.cmh) : null;
    const ahuCfm = source.cfm !== null && source.cfm !== undefined && source.cfm !== '' ? Number(source.cfm) : null;

    const skinText = source.constructionType === 'DOUBLE_SKIN'
      ? [
        source.outerSkinSpecification ? `Outer: ${formatSkinSpecLabel(source.outerSkinSpecification)}` : '',
        source.innerSkinSpecification ? `Inner: ${formatSkinSpecLabel(source.innerSkinSpecification)}` : '',
      ].filter(Boolean).join(', ')
      : (source.singleSkinSpecification ? `Skin: ${formatSkinSpecLabel(source.singleSkinSpecification)}` : '');

    const compEntries = Array.isArray(fullAhuDoc?.componentAssignments)
      ? fullAhuDoc.componentAssignments
          .filter((c) => !c?.status || c.status === 'active')
          .map((c) => ({
            componentCode: c?.component?.componentCode || '',
            componentName: c?.component?.componentName || c?.component?.componentCode || '',
            technicalDetail: c?.technicalDetail || null,
          }))
          .filter((c) => c.componentName)
      : [];
    const compNames = compEntries.map((c) => c.componentName);

    const coilEntries = Array.isArray(fullAhuDoc?.coilAssignments)
      ? fullAhuDoc.coilAssignments
          .filter((c) => !c?.status || c.status === 'active')
          .map((c) => {
            const td = c?.technicalDetail && typeof c.technicalDetail === 'object' ? c.technicalDetail : c;
            return {
              coilTypeCode: c?.coilType?.code || '',
              coilTypeLabel: c?.coilTypeLabel || getCoilDisplayLabel(c?.coilType) || '',
              make: td?.make || '',
              coilSizeInch: td?.coilSizeInch || '',
              coilSizeMm: td?.coilSizeMm || '',
              noOfFin: td?.noOfFin || '',
              tubeExpansion: td?.tubeExpansion || '',
              tubeMaterial: td?.tubeMaterial || '',
              finMaterial: td?.finMaterial || '',
              tubeDia: td?.tubeDia || '',
              coilTesting: td?.coilTesting || '',
            };
          })
          .filter((c) => c.coilTypeLabel)
      : [];
    const coilNames = coilEntries.map((c) => c.coilTypeLabel);

    const specs = [
      source.ahuType ? { specificationCode: 'AHU_TYPE', name: 'AHU Type', value: getOptionLabel(AHU_TYPE_OPTIONS, source.ahuType) } : null,
      source.constructionType ? { specificationCode: 'CONSTRUCTION', name: 'Construction', value: getOptionLabel(AHU_CONSTRUCTION_TYPE_OPTIONS, source.constructionType) } : null,
      source.insulationType ? { specificationCode: 'INSULATION', name: 'Insulation', value: getOptionLabel(AHU_INSULATION_TYPE_OPTIONS, source.insulationType) } : null,
      ahuCmh !== null ? { specificationCode: 'CMH', name: 'CMH', value: String(ahuCmh) } : null,
      ahuCfm !== null ? { specificationCode: 'CFM', name: 'CFM', value: String(ahuCfm) } : null,
      source.staticPressure !== null && source.staticPressure !== undefined ? { specificationCode: 'STATIC_PRESSURE', name: 'Static Pressure', value: `${source.staticPressure} mmWG` } : null,
      skinText ? { specificationCode: 'SKIN', name: 'Skin Spec', value: skinText } : null,
      compNames.length > 0 ? { specificationCode: 'COMPONENTS', name: 'Components', value: compNames.join(', ') } : null,
      coilNames.length > 0 ? { specificationCode: 'COILS', name: 'Assigned Coils', value: coilNames.join(', ') } : null,
    ].filter(Boolean);

    const remarksText = [
      source.ahuType ? `Type: ${getOptionLabel(AHU_TYPE_OPTIONS, source.ahuType)}` : '',
      source.constructionType ? `Construction: ${getOptionLabel(AHU_CONSTRUCTION_TYPE_OPTIONS, source.constructionType)}` : '',
      source.insulationType ? `Insulation: ${getOptionLabel(AHU_INSULATION_TYPE_OPTIONS, source.insulationType)}` : '',
      ahuCmh !== null ? `CMH: ${ahuCmh}` : '',
      ahuCfm !== null ? `CFM: ${ahuCfm}` : '',
      skinText,
    ].filter(Boolean).join(' | ');

    return {
      item: catalogObj?._id || (typeof source.catalogItem === 'string' ? source.catalogItem : '') || '',
      itemGroup: 'AHU',
      ahuId: source._id,
      coilDetailId: '',
      itemCategory: itemCatId,
      description: source.name || catalogObj?.itemName || '',
      uom: uomId,
      hsnCode,
      constructionType: 'BOX',
      filterGrade: null,
      filterGradeName: '',
      filterGradeVariant: '',
      flangeDesign: null,
      flangeDesignSnapshot: null,
      drawing: null,
      drawingSnapshot: null,
      guard: { hasGuard: false, material: 'SS304', sides: 'One side' },
      specifications: specs,
      remarks: remarksText,
      dimensions: {
        itemGroupType: 'AHU',
        ahuId: source._id,
        ahuName: source.name || '',
        ahuType: source.ahuType || '',
        ahuConstructionType: source.constructionType || '',
        ahuInsulationType: source.insulationType || '',
        ...(ahuCmh !== null ? { ahuCmh } : {}),
        ...(ahuCfm !== null ? { ahuCfm } : {}),
        ...(source.staticPressure !== null && source.staticPressure !== undefined ? { ahuStaticPressure: Number(source.staticPressure) } : {}),
        outerSkinSpecification: source.outerSkinSpecification || null,
        innerSkinSpecification: source.innerSkinSpecification || null,
        singleSkinSpecification: source.singleSkinSpecification || null,
        ahuComponents: compNames,
        ahuComponentDetails: compEntries,
        ahuCoils: coilNames,
        ahuCoilDetails: coilEntries,
      },
    };
  };

  // Builds auto-populated fields from a CoilDetail + COIL Item
  const buildCoilLinePatch = (targetItem, coilDetails = [], preferredCoilType = '', currentLine = {}) => {
    const activeDetails = Array.isArray(coilDetails) ? coilDetails : [];
    let chosenDetail = null;
    if (preferredCoilType) {
      chosenDetail = activeDetails.find((cd) => {
        const ctId = String(cd?.coilType?._id || cd?.coilType || '');
        const ctCode = String(cd?.coilType?.code || '').trim().toUpperCase();
        return ctId === String(preferredCoilType) || ctCode === String(preferredCoilType).trim().toUpperCase();
      }) || null;
    }
    if (!chosenDetail && currentLine.coilDetailId) {
      chosenDetail = activeDetails.find((cd) => String(cd?._id) === String(currentLine.coilDetailId)) || null;
    }
    if (!chosenDetail && activeDetails.length > 0) {
      chosenDetail = activeDetails[0];
    }

    const ctObj = chosenDetail?.coilType || {};
    const ctLabel = ctObj.name || ctObj.displayName || ctObj.code || '';
    const specs = [
      ctLabel ? { specificationCode: 'COIL_TYPE', name: 'Coil Type', value: ctLabel } : null,
      chosenDetail?.make ? { specificationCode: 'MAKE', name: 'Make', value: chosenDetail.make } : null,
      chosenDetail?.coilSizeInch ? { specificationCode: 'SIZE_INCH', name: 'Size (Inch)', value: chosenDetail.coilSizeInch } : null,
      chosenDetail?.coilSizeMm ? { specificationCode: 'SIZE_MM', name: 'Size (mm)', value: chosenDetail.coilSizeMm } : null,
      chosenDetail?.noOfFin ? { specificationCode: 'NO_OF_FIN', name: 'No. of Fin', value: chosenDetail.noOfFin } : null,
      chosenDetail?.tubeExpansion ? { specificationCode: 'TUBE_EXPANSION', name: 'Tube Expansion', value: chosenDetail.tubeExpansion } : null,
      chosenDetail?.tubeMaterial ? { specificationCode: 'TUBE_MATERIAL', name: 'Tube Material', value: chosenDetail.tubeMaterial } : null,
      chosenDetail?.finMaterial ? { specificationCode: 'FIN_MATERIAL', name: 'Fin Material', value: chosenDetail.finMaterial } : null,
      chosenDetail?.tubeDia ? { specificationCode: 'TUBE_DIA', name: 'Tube Dia', value: chosenDetail.tubeDia } : null,
      chosenDetail?.coilTesting ? { specificationCode: 'COIL_TESTING', name: 'Testing', value: chosenDetail.coilTesting } : null,
    ].filter(Boolean);

    const remarksParts = [
      ctLabel ? `Type: ${ctLabel}` : '',
      chosenDetail?.coilSizeMm ? `Size: ${chosenDetail.coilSizeMm}` : (chosenDetail?.coilSizeInch ? `Size: ${chosenDetail.coilSizeInch}"` : ''),
      chosenDetail?.tubeMaterial ? `Tube: ${chosenDetail.tubeMaterial}` : '',
      chosenDetail?.finMaterial ? `Fin: ${chosenDetail.finMaterial}` : '',
      chosenDetail?.noOfFin ? `FPI: ${chosenDetail.noOfFin}` : '',
      targetItem.description || '',
    ].filter(Boolean);

    return {
      item: targetItem._id,
      itemGroup: 'COIL',
      ahuId: '',
      coilDetailId: chosenDetail?._id || '',
      itemCategory: targetItem.itemCategory?._id || targetItem.itemCategory || '',
      description: targetItem.itemName || currentLine.description || '',
      uom: targetItem.salesUom?._id || targetItem.salesUom || targetItem.inventoryUom?._id || targetItem.inventoryUom || currentLine.uom,
      hsnCode: targetItem.hsnCode || currentLine.hsnCode || '',
      constructionType: 'BOX',
      filterGrade: null,
      filterGradeName: '',
      filterGradeVariant: '',
      drawing: null,
      drawingSnapshot: null,
      guard: { hasGuard: false, material: 'SS304', sides: 'One side' },
      specifications: specs,
      remarks: remarksParts.join(' | '),
      dimensions: {
        itemGroupType: 'COIL',
        coilDetailId: chosenDetail?._id || '',
        coilTypeId: ctObj._id || (typeof chosenDetail?.coilType === 'string' ? chosenDetail.coilType : ''),
        coilTypeCode: ctObj.code || '',
        coilTypeName: ctLabel,
        make: chosenDetail?.make || '',
        coilSizeInch: chosenDetail?.coilSizeInch || '',
        coilSizeMm: chosenDetail?.coilSizeMm || '',
        noOfFin: chosenDetail?.noOfFin || '',
        tubeExpansion: chosenDetail?.tubeExpansion || '',
        tubeMaterial: chosenDetail?.tubeMaterial || '',
        finMaterial: chosenDetail?.finMaterial || '',
        tubeDia: chosenDetail?.tubeDia || '',
        coilTesting: chosenDetail?.coilTesting || '',
      },
    };
  };

  // Line Item Group & Filter Handlers (each line operates independently)
  const handleLineGroupChange = (index, nextGroup) => {
    const normalized = normalizeGroupCode(nextGroup);
    if (!normalized) return;
    setLineItems((prev) => {
      const next = [...prev];
      const current = next[index];
      if (!current || current.itemGroup === normalized) return prev;
      next[index] = {
        ...createEmptyLineItem({
          uomId: current.uom || uoms[0]?._id || '',
          group: normalized,
          category: formData.quotationCategory,
        }),
        _id: current._id,
      };
      return next;
    });
  };

  const handleLineFilterChange = (index, field, value) => {
    setLineItems((prev) => {
      const next = [...prev];
      const cur = next[index];
      if (!cur) return prev;
      next[index] = {
        ...cur,
        filters: {
          ...(cur.filters || DEFAULT_LINE_FILTERS),
          [field]: value,
        },
      };
      return next;
    });
  };

  const handleLineFilterReset = (index) => {
    setLineItems((prev) => {
      const next = [...prev];
      const cur = next[index];
      if (!cur) return prev;
      next[index] = {
        ...cur,
        filters: { ...DEFAULT_LINE_FILTERS },
      };
      return next;
    });
  };

  const handleToggleLineFlag = (index, flagName) => {
    setLineItems((prev) => {
      const next = [...prev];
      const cur = next[index];
      if (!cur) return prev;
      next[index] = {
        ...cur,
        [flagName]: !cur[flagName],
      };
      return next;
    });
  };

  const handleAhuSelect = (index, ahuId) => {
    if (!ahuId) {
      setLineItems((prev) => {
        const next = [...prev];
        const cur = next[index];
        if (!cur) return prev;
        next[index] = {
          ...cur,
          item: '',
          ahuId: '',
          itemCategory: '',
          specifications: [],
          dimensions: { itemGroupType: 'AHU' },
          ahuComponentsExpanded: false,
          ahuCoilsExpanded: false,
        };
        return next;
      });
      return;
    }

    const ahuKey = String(ahuId);
    setAhuDetailsById((prev) => (Object.prototype.hasOwnProperty.call(prev, ahuKey) ? prev : { ...prev, [ahuKey]: null }));

    const ahuDoc = ahus.find((a) => String(a._id) === ahuKey);
    if (ahuDoc) {
      setLineItems((prev) => {
        const next = [...prev];
        const cur = next[index];
        if (!cur) return prev;
        const isChanged = String(cur.ahuId || '') !== ahuKey;
        next[index] = {
          ...cur,
          ...buildAhuLinePatch(ahuDoc, null, cur),
          ...(isChanged ? { ahuComponentsExpanded: false, ahuCoilsExpanded: false } : {}),
        };
        return next;
      });
    }

    const req = triggerGetAhuById(ahuId);
    if (req && typeof req.unwrap === 'function') {
      req.unwrap()
        .then((res) => {
          const fullAhu = res?.ahu;
          setAhuDetailsById((prev) => ({ ...prev, [ahuKey]: fullAhu || false }));
          if (!fullAhu) return;
          setLineItems((prev) => {
            const cur = prev[index];
            if (!cur || String(cur.ahuId) !== ahuKey) return prev;
            const next = [...prev];
            next[index] = {
              ...cur,
              ...buildAhuLinePatch(ahuDoc || fullAhu, fullAhu, cur),
            };
            return next;
          });
        })
        .catch(() => {
          setAhuDetailsById((prev) => ({ ...prev, [ahuKey]: false }));
        });
    }
  };

  const handleAhuCmhOverride = (index, rawCmh) => {
    const cleanCmh = sanitizeNumberInput(rawCmh);
    setLineItems((prev) => {
      const next = [...prev];
      const cur = next[index];
      if (!cur) return prev;
      const numericCmh = cleanCmh === '' ? undefined : Number(cleanCmh);
      next[index] = {
        ...cur,
        dimensions: {
          ...(cur.dimensions || {}),
          itemGroupType: 'AHU',
          ...(numericCmh !== undefined && Number.isFinite(numericCmh) ? { ahuCmh: numericCmh } : { ahuCmh: '' }),
        },
      };
      return next;
    });
  };

  const handleCoilDetailSelect = (index, coilDetailId) => {
    setLineItems((prev) => {
      const next = [...prev];
      const cur = next[index];
      if (!cur || !cur.item) return prev;
      const targetItem = items.find((i) => String(i._id) === String(cur.item));
      if (!targetItem) return prev;
      const details = Array.isArray(targetItem.coilDetails) ? targetItem.coilDetails : [];
      const chosen = details.find((cd) => String(cd._id) === String(coilDetailId));
      if (!chosen) return prev;
      next[index] = {
        ...cur,
        ...buildCoilLinePatch(targetItem, [chosen], '', cur),
      };
      return next;
    });
  };

  const handleItemSelect = (index, itemId) => {
    const curLine = lineItems[index] || {};
    const group = curLine.itemGroup || 'FILTER';

    if (!itemId) {
      setLineItems((prev) => {
        const next = [...prev];
        const cur = next[index];
        if (!cur) return prev;
        next[index] = {
          ...cur,
          item: '',
          ahuId: '',
          coilDetailId: '',
          itemCategory: '',
          filterGrade: null,
          filterGradeName: '',
          filterGradeVariant: '',
          flangeDesign: null,
          flangeDesignSnapshot: null,
          drawing: null,
          drawingSnapshot: null,
          specifications: [],
          ...(group === 'FILTER' ? { unitPrice: '', isFilterRateMissing: false } : {}),
          dimensions: { itemGroupType: group },
        };
        return next;
      });
      return;
    }

    const targetItem = items.find((i) => i._id === itemId);
    if (!targetItem) return;

    if (group === 'COIL') {
      const existingCoilDetails = Array.isArray(targetItem.coilDetails) ? targetItem.coilDetails : [];
      setLineItems((prev) => {
        const next = [...prev];
        next[index] = {
          ...next[index],
          ...buildCoilLinePatch(targetItem, existingCoilDetails, next[index]?.filters?.coilType, next[index]),
        };
        return next;
      });
      if (existingCoilDetails.length === 0) {
        triggerGetCoilsByParent({ parentId: itemId })
          .unwrap()
          .then((res) => {
            const fetchedCoils = res?.coils || [];
            if (fetchedCoils.length === 0) return;
            setLineItems((prev) => {
              const cur = prev[index];
              if (!cur || String(cur.item) !== String(itemId) || cur.itemGroup !== 'COIL') return prev;
              const next = [...prev];
              next[index] = {
                ...cur,
                ...buildCoilLinePatch(targetItem, fetchedCoils, cur.filters?.coilType, cur),
              };
              return next;
            });
          })
          .catch(() => { });
      }
      return;
    }

    if (group === 'RAW_ITEM') {
      const catName = targetItem.itemCategory?.categoryName || '';
      const groupName = targetItem.itemGroup?.groupName || '';
      const uomObj = targetItem.salesUom || targetItem.inventoryUom;
      const uomCode = typeof uomObj === 'object' ? uomObj?.uomCode : '';
      const specs = [
        targetItem.moc ? { specificationCode: 'MOC', name: 'MOC', value: targetItem.moc } : null,
        catName ? { specificationCode: 'CATEGORY', name: 'Category', value: catName } : null,
        groupName ? { specificationCode: 'GROUP', name: 'Item Group', value: groupName } : null,
        uomCode ? { specificationCode: 'UOM', name: 'UOM', value: uomCode } : null,
      ].filter(Boolean);
      const remarksText = [
        targetItem.moc ? `MOC: ${targetItem.moc}` : '',
        catName ? `Category: ${catName}` : '',
        targetItem.description || '',
      ].filter(Boolean).join(' | ');

      setLineItems((prev) => {
        const next = [...prev];
        next[index] = {
          ...next[index],
          item: itemId,
          itemGroup: 'RAW_ITEM',
          ahuId: '',
          coilDetailId: '',
          itemCategory: targetItem.itemCategory?._id || targetItem.itemCategory || '',
          description: targetItem.itemName || next[index].description,
          uom: targetItem.salesUom?._id || targetItem.salesUom || targetItem.inventoryUom?._id || targetItem.inventoryUom || next[index].uom,
          hsnCode: targetItem.hsnCode || next[index].hsnCode || '',
          constructionType: 'BOX',
          filterGrade: null,
          filterGradeName: '',
          filterGradeVariant: '',
          drawing: null,
          drawingSnapshot: null,
          guard: { hasGuard: false, material: 'SS304', sides: 'One side' },
          specifications: specs,
          remarks: remarksText,
          dimensions: {
            itemGroupType: 'RAW_ITEM',
            moc: targetItem.moc || '',
          },
        };
        return next;
      });
      return;
    }

    // FILTER group
    const fgRef = targetItem?.filterGrade;
    const fgId = typeof fgRef === 'object' ? fgRef?._id : fgRef;
    const fgName = typeof fgRef === 'object' ? fgRef?.filterGrade : '';
    const resolvedVariant = targetItem?.gradeVariant?.variantId || targetItem?.filterGradeVariant || '';
    const rawConst = String(targetItem?.constructionType || targetItem?.filterType || 'FLANGE').toUpperCase();
    const resolvedConstruction = rawConst === 'BOX' ? 'BOX' : 'FLANGE';

    const bw = Number(targetItem.innerWidth || targetItem.filterWidth || targetItem.outerWidth) || 0;
    const bh = Number(targetItem.innerLength || targetItem.filterLength || targetItem.outerLength) || 0;
    const bd = Number(targetItem.innerDepth || targetItem.filterDepth || targetItem.outerDepth) || 0;
    const ofw = resolvedConstruction === 'FLANGE'
      ? (Number(targetItem.overallFlangeWidth) || (bw > 0 ? bw + 60 : undefined))
      : undefined;
    const ofh = resolvedConstruction === 'FLANGE'
      ? (Number(targetItem.overallFlangeLength) || (bh > 0 ? bh + 60 : undefined))
      : undefined;
    const fpm = Number(targetItem.faceVelocity) || Number(nextFaceVelocityFallback(curLine)) || 500;
    const outerW = resolvedConstruction === 'FLANGE' ? (ofw || bw) : (Number(targetItem.outerWidth) || bw);
    const outerH = resolvedConstruction === 'FLANGE' ? (ofh || bh) : (Number(targetItem.outerLength) || bh);
    const calcCfm = targetItem.cfm || calculateOuterFilterCfm(outerW, outerH, fpm, 'mm') || undefined;

    const filterDims = {
      itemGroupType: 'FILTER',
      constructionType: resolvedConstruction,
      ...(bw ? { bodyWidth: bw, width: bw } : {}),
      ...(bh ? { bodyHeight: bh, height: bh } : {}),
      ...(bd ? { depth: bd, length: bd } : {}),
      ...(ofw ? { overallFlangeWidth: ofw, flangeWidth: ofw } : {}),
      ...(ofh ? { overallFlangeHeight: ofh, flangeHeight: ofh } : {}),
      ...(resolvedConstruction === 'FLANGE' && bd ? { overallFlangeDepth: bd, flangeDepth: bd } : {}),
      faceVelocity: fpm,
      ...(calcCfm ? { cfm: calcCfm, capacity: calcCfm } : {}),
      ...(targetItem.moc ? { moc: targetItem.moc } : {}),
      ...(targetItem.temperatureRange ? { temperatureRange: targetItem.temperatureRange } : {}),
      ...(targetItem.gasketMoc ? { gasketMoc: targetItem.gasketMoc } : {}),
      ...(targetItem.bonding ? { bonding: targetItem.bonding } : {}),
    };

    const filterSpecs = [
      fgName ? { specificationCode: 'FILTER_GRADE', name: 'Filter Grade', value: fgName } : null,
      targetItem.moc ? { specificationCode: 'MOC', name: 'MOC', value: targetItem.moc } : null,
      targetItem.temperatureRange ? { specificationCode: 'TEMP_RANGE', name: 'Temperature Range', value: targetItem.temperatureRange } : null,
      targetItem.gasketMoc ? { specificationCode: 'GASKET_MOC', name: 'Gasket MOC', value: targetItem.gasketMoc } : null,
      targetItem.bonding ? { specificationCode: 'BONDING', name: 'Bonding', value: targetItem.bonding } : null,
      calcCfm ? { specificationCode: 'CFM', name: 'CFM', value: String(calcCfm) } : null,
    ].filter(Boolean);

    const filterRemarks = [
      fgName ? `Grade: ${fgName}` : '',
      targetItem.moc ? `MOC: ${targetItem.moc}` : '',
      targetItem.temperatureRange ? `Temp: ${targetItem.temperatureRange}` : '',
      bw && bh && bd ? (resolvedConstruction === 'FLANGE' ? `BOX: ${bw}×${bh}×${bd} mm | Flange: ${ofw}×${ofh}×${bd} mm` : `BOX: ${bw}×${bh}×${bd} mm`) : '',
      targetItem.description || '',
    ].filter(Boolean).join(' | ');

    const filterRateInfo = resolveFilterCatalogRate(targetItem);

    setLineItems((prev) => {
      const next = [...prev];
      next[index] = {
        ...next[index],
        item: itemId,
        itemGroup: 'FILTER',
        ahuId: '',
        coilDetailId: '',
        filterGrade: fgId || null,
        filterGradeName: fgName,
        filterGradeVariant: resolvedVariant,
        constructionType: resolvedConstruction,
        flangeDesign: resolvedConstruction === 'FLANGE' ? (targetItem?.flangeType?._id || targetItem?.flangeType || null) : null,
        drawing: targetItem?.drawing?._id || targetItem?.drawing || null,
        drawingSnapshot: targetItem?.drawingSnapshot || null,
        itemCategory: targetItem.itemCategory?._id || targetItem.itemCategory || '',
        description: targetItem.itemName || next[index].description,
        uom: targetItem.salesUom?._id || targetItem.salesUom || targetItem.inventoryUom?._id || targetItem.inventoryUom || next[index].uom,
        hsnCode: targetItem.hsnCode || next[index].hsnCode || '',
        unitPrice: filterRateInfo.hasAssignedRate ? filterRateInfo.rate : '',
        isFilterRateMissing: !filterRateInfo.hasAssignedRate,
        faceVelocity: fpm,
        dimensions: filterDims,
        specifications: filterSpecs,
        remarks: filterRemarks,
      };
      return next;
    });
  };

  function nextFaceVelocityFallback(line) {
    return line?.faceVelocity || line?.dimensions?.faceVelocity || '';
  }

  const sanitizeNumberInput = (val) => {
    if (val === null || val === undefined) return '';
    let str = String(val).trim();
    if (str.includes(',')) {
      str = str.replace(/,/g, '');
    }
    if (str.length > 1 && str.startsWith('0') && !str.startsWith('0.')) {
      const cleaned = str.replace(/^0+/, '');
      return cleaned === '' ? '0' : cleaned;
    }
    return str;
  };

  const calculateLineCFM = (line) => {
    const dims = line.dimensions || {};
    const { outerWidth, outerHeight } = resolveOuterFilterSize(dims, line.constructionType);
    let w = outerWidth || 0;
    let h = outerHeight || 0;
    const unit = dims.unit || 'mm';

    if (!w || !h) {
      const text = `${line.description || ''} ${line.remarks || ''}`;
      const m = text.match(/(\d+(?:\.\d+)?)\s*[*×x]\s*(\d+(?:\.\d+)?)/i);
      if (m) {
        w = w || Number(m[1]);
        h = h || Number(m[2]);
      }
    }

    const fpm = Number(line.faceVelocity || dims.faceVelocity) || 0;
    return calculateOuterFilterCfm(w, h, fpm, unit) || 0;
  };

  const handleFaceVelocityChange = (index, value) => {
    setLineItems((prev) => {
      const next = [...prev];
      const sanitizedFpm = sanitizeNumberInput(value);
      const updatedLine = {
        ...next[index],
        faceVelocity: sanitizedFpm,
        dimensions: {
          ...(next[index].dimensions || {}),
          faceVelocity: sanitizedFpm,
        },
      };
      const calculatedCfm = calculateLineCFM(updatedLine);
      updatedLine.dimensions.cfm = calculatedCfm;
      updatedLine.dimensions.capacity = calculatedCfm;
      next[index] = updatedLine;
      return next;
    });
  };

  const handleLineItemChange = (index, field, value) => {
    setLineItems((prev) => {
      const next = [...prev];
      const cur = next[index];
      if (!cur) return prev;
      if (field === 'unitPrice' && (cur.itemGroup || 'FILTER') === 'FILTER' && Boolean(cur.item)) {
        return prev;
      }
      let cleanVal = value;
      if (field === 'unitPrice' || field === 'quantity') {
        cleanVal = sanitizeNumberInput(value);
      }
      const updatedLine = { ...cur, [field]: cleanVal };
      const calculatedCfm = calculateLineCFM(updatedLine);
      if (calculatedCfm > 0) {
        updatedLine.dimensions = {
          ...(updatedLine.dimensions || {}),
          cfm: calculatedCfm,
          capacity: calculatedCfm,
        };
      }
      next[index] = updatedLine;
      return next;
    });
  };

  const handleAddLineItem = () => {
    setLineItems((prev) => {
      const lastGroup = prev[prev.length - 1]?.itemGroup;
      const defaultGroup = isServiceQuotation
        ? 'SERVICE'
        : (['AHU', 'FILTER', 'COIL', 'RAW_ITEM'].includes(lastGroup) ? lastGroup : 'FILTER');
      return [
        ...prev,
        createEmptyLineItem({
          uomId: uoms[0]?._id || '',
          group: defaultGroup,
          category: formData.quotationCategory,
        }),
      ];
    });
  };

  const handleGuardToggle = (index, hasGuard) => {
    setLineItems((prev) => {
      const next = [...prev];
      const currentGuard = next[index].guard || {};
      next[index] = {
        ...next[index],
        guard: {
          hasGuard: Boolean(hasGuard),
          material: currentGuard.material || 'SS304',
          sides: currentGuard.sides || 'One side',
        },
      };
      return next;
    });
  };

  const handleGuardChange = (index, field, value) => {
    setLineItems((prev) => {
      const next = [...prev];
      const currentGuard = next[index].guard || { hasGuard: true, material: 'SS304', sides: 'One side' };
      next[index] = {
        ...next[index],
        guard: {
          ...currentGuard,
          hasGuard: true,
          [field]: value,
        },
      };
      return next;
    });
  };

  const handleRemoveLineItem = (index) => {
    if (lineItems.length === 1) {
      alert('Quotation must contain at least 1 line item.');
      return;
    }
    setLineItems((prev) => prev.filter((_, i) => i !== index));
  };

  // Dynamic Commercial Totals Calculation (for active independent category)
  const totals = React.useMemo(() => {
    const subtotal = activeCategory === 'spare'
      ? sparePartItems.reduce((sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0), 0)
      : activeCategory === 'service'
        ? serviceItems.reduce((sum, item) => sum + (Number(item.quantity) || 1) * (Number(item.unitPrice) || 0), 0)
        : lineItems.reduce((sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0), 0);

    const dRate = Number(formData.discountRate) || 0;
    const discountRate = Math.min(MAX_DISCOUNT_PERCENT, Math.max(0, dRate));
    const discountAmount = subtotal > 0 && discountRate > 0 ? roundToTwoDecimals((subtotal * discountRate) / 100) : 0;

    const pf = Number(formData.pfAmount) || 0;
    const freight = Number(formData.freightAmount) || 0;
    const gstApplicable = isGstApplicableForQuotation(formData.quotationType);
    const tRate = gstApplicable ? Math.max(0, Number(formData.taxRate) || 0) : 0;

    const taxableAmount = roundToTwoDecimals(Math.max(0, subtotal - discountAmount + pf + freight));
    const taxAmount = gstApplicable && tRate > 0 ? roundToTwoDecimals((taxableAmount * tRate) / 100) : 0;
    const grandTotal = roundToTwoDecimals(Math.max(0, taxableAmount + taxAmount));

    return {
      subtotal: roundToTwoDecimals(subtotal),
      discountRate,
      discountAmount,
      taxableAmount,
      taxAmount,
      grandTotal,
    };
  }, [activeCategory, lineItems, sparePartItems, serviceItems, formData.pfAmount, formData.freightAmount, formData.discountRate, formData.taxRate, formData.quotationType]);

  // Form Submit Handler
  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    // Field Validations
    if (!formData.client) {
      setError('Please select a Party / Client');
      return;
    }
    if (!isEdit && activeCategory === 'product' && formData.requirement && isRequirementAlreadyQuoted) {
      setError("A quotation has already been generated for this enquiry. Please use the Amend Quotation option to make changes.");
      return;
    }

    const rawDiscountVal = formData.discountRate === '' || formData.discountRate === null || formData.discountRate === undefined
      ? 0
      : Number(formData.discountRate);
    if (!Number.isFinite(rawDiscountVal) || rawDiscountVal < 0) {
      setError('Discount percentage cannot be negative');
      return;
    }
    if (rawDiscountVal > MAX_DISCOUNT_PERCENT) {
      setError(`Discount percentage cannot exceed ${MAX_DISCOUNT_PERCENT}%`);
      return;
    }

    if (activeCategory === 'product') {
      if (lineItems.length === 0) {
        setError('At least 1 Product line item is required');
        return;
      }
      for (let i = 0; i < lineItems.length; i++) {
        const it = lineItems[i];
        if (!it.uom) {
          setError(`Product line #${i + 1}: UOM is required`);
          return;
        }
        if (!String(it.description || '').trim()) {
          setError(`Product line #${i + 1}: Description is required`);
          return;
        }
        if (Number(it.quantity) <= 0) {
          setError(`Product line #${i + 1}: Quantity must be greater than 0`);
          return;
        }
        const isFilterMasterLine = (it.itemGroup || 'FILTER') === 'FILTER' && Boolean(it.item);
        if (isFilterMasterLine) {
          const masterDoc = items.find((m) => String(m._id) === String(it.item));
          const masterRateInfo = masterDoc ? resolveFilterCatalogRate(masterDoc) : null;
          if (masterRateInfo && !masterRateInfo.hasAssignedRate && !(Number(it.unitPrice) > 0)) {
            setError(`Product line #${i + 1}: Selected Filter '${it.description || masterDoc.itemName}' has no assigned Rate / Unit in Filter Master. Please assign a rate in Filter Master before saving.`);
            return;
          }
          if (it.isFilterRateMissing || it.unitPrice === '' || it.unitPrice === null || it.unitPrice === undefined || Number(it.unitPrice) <= 0) {
            setError(`Product line #${i + 1}: Selected Filter has no assigned Rate / Unit in Filter Master. Please assign a rate in Filter Master before saving.`);
            return;
          }
        }
        if (Number(it.unitPrice) < 0) {
          setError(`Product line #${i + 1}: Unit price cannot be negative`);
          return;
        }
      }
    } else if (activeCategory === 'spare') {
      if (sparePartItems.length === 0) {
        setError('At least 1 Spare Part item is required');
        return;
      }
      for (let i = 0; i < sparePartItems.length; i++) {
        const sp = sparePartItems[i];
        if (!sp.rawMaterial && !String(sp.itemName || sp.description || '').trim()) {
          setError(`Spare Part #${i + 1}: Please select a Raw Material item`);
          return;
        }
        if (!String(sp.description || sp.itemName || '').trim()) {
          setError(`Spare Part #${i + 1}: Description is required`);
          return;
        }
        if (Number(sp.quantity) <= 0) {
          setError(`Spare Part #${i + 1}: Quantity must be greater than 0`);
          return;
        }
        if (Number(sp.unitPrice) < 0) {
          setError(`Spare Part #${i + 1}: Unit price cannot be negative`);
          return;
        }
      }
    } else if (activeCategory === 'service') {
      if (serviceItems.length === 0) {
        setError('At least 1 Service item is required');
        return;
      }
      for (let i = 0; i < serviceItems.length; i++) {
        const sv = serviceItems[i];
        if (!String(sv.description || '').trim()) {
          setError(`Service #${i + 1}: Service description is required`);
          return;
        }
        if (Number(sv.unitPrice) < 0 || Number.isNaN(Number(sv.unitPrice))) {
          setError(`Service #${i + 1}: Amount must be a valid non-negative number`);
          return;
        }
      }
    }

    setCustomSubmitting(true);
    try {
      const lineItemsPayload = activeCategory === 'spare'
        ? sparePartItems.map((sp) => ({
          _id: sp._id || undefined,
          itemType: 'SPARE_PART',
          lineType: 'SPARE_PART',
          requirementItemId: sp.requirementItemId || null,
          rawMaterial: sp.rawMaterial || null,
          item: sp.rawMaterial || null,
          itemName: sp.itemName || sp.description || '',
          partCode: sp.partCode || '',
          description: String(sp.description || sp.itemName || '').trim(),
          quantity: Number(sp.quantity) || 1,
          uom: sp.uom || uoms[0]?._id || null,
          uomCode: sp.uomCode || '',
          uomName: sp.uomName || '',
          unitPrice: Number(sp.unitPrice) || 0,
          hsnCode: sp.hsnCode || '',
          itemCategory: sp.itemCategory || null,
          dimensions: {
            itemGroupType: 'RAW_ITEM',
            itemCategoryType: 'SPARE_PART',
            moc: sp.moc || '',
          },
          remarks: sp.remarks || '',
        }))
        : activeCategory === 'service'
          ? serviceItems.map((sv) => ({
            _id: sv._id || undefined,
            itemType: 'SERVICE',
            lineType: 'SERVICE',
            itemGroupType: 'SERVICE',
            requirementItemId: sv.requirementItemId || null,
            description: String(sv.description || '').trim(),
            quantity: Number(sv.quantity) || 1,
            unitPrice: Number(sv.unitPrice) || 0,
            remarks: sv.remarks || '',
          }))
          : lineItems.map((item) => {
            const groupType = item.itemGroup && item.itemGroup !== 'SERVICE' ? item.itemGroup : 'FILTER';
            const isFilterLine = groupType === 'FILTER';
            const isAhuLine = groupType === 'AHU';
            const rawAhuCmh = item.dimensions?.ahuCmh;
            const normalizedAhuCmh = (rawAhuCmh !== undefined && rawAhuCmh !== null && rawAhuCmh !== '')
              ? Number(String(rawAhuCmh).replace(/,/g, ''))
              : undefined;

            return {
              _id: item._id || undefined,
              itemType: 'PRODUCT',
              requirementItemId: item.requirementItemId || null,
              itemGroupType: groupType,
              lineType: 'PRODUCT',
              item: item.item || null,
              itemCategory: item.itemCategory || null,
              description: item.description,
              quantity: Number(item.quantity),
              uom: item.uom,
              unitPrice: Number(item.unitPrice),
              hsnCode: item.hsnCode,
              constructionType: isFilterLine ? (item.constructionType || 'FLANGE') : 'BOX',
              holeCount: isFilterLine ? (item.holeCount || null) : null,
              flangeHoleConfig: isFilterLine ? (item.flangeHoleConfig || null) : null,
              flangeDesign: isFilterLine ? (item.flangeDesign || null) : null,
              flangeDesignSnapshot: isFilterLine ? (item.flangeDesignSnapshot || null) : null,
              filterGrade: isFilterLine ? (item.filterGrade || null) : null,
              filterGradeVariant: isFilterLine ? (item.filterGradeVariant || '') : '',
              drawing: isFilterLine ? (item.drawing || null) : null,
              drawingSnapshot: isFilterLine ? (item.drawingSnapshot || null) : null,
              dimensions: {
                ...(item.dimensions || {}),
                itemGroupType: groupType,
                ...(isAhuLine ? {
                  ahuId: item.ahuId || item.dimensions?.ahuId || '',
                  ahuType: item.dimensions?.ahuType || '',
                  ahuConstructionType: item.dimensions?.ahuConstructionType || '',
                  ...(normalizedAhuCmh !== undefined && Number.isFinite(normalizedAhuCmh) ? { ahuCmh: normalizedAhuCmh } : {}),
                } : {}),
                guard: isFilterLine && item.guard && item.guard.hasGuard ? {
                  hasGuard: true,
                  material: item.guard.material || 'SS304',
                  sides: item.guard.sides || 'One side',
                } : undefined,
              },
              guard: isFilterLine && item.guard && item.guard.hasGuard ? {
                hasGuard: true,
                material: item.guard.material || 'SS304',
                sides: item.guard.sides || 'One side',
              } : { hasGuard: false, material: null, sides: null },
              specifications: item.specifications || [],
              remarks: item.remarks || '',
            };
          });

      const isExportPayload = String(formData.quotationType || '').trim().toLowerCase() === 'export';
      const gstApplicablePayload = isGstApplicableForQuotation(formData.quotationType);
      const headerPayload = {
        client: formData.client,
        requirement: activeCategory === 'product' ? (formData.requirement || null) : null,
        parentQuotation: activeCategory === 'product' ? null : (formData.parentQuotation || null),
        quotationType: formData.quotationType,
        quotationCategory: activeCategory,
        attentionPerson: formData.attentionPerson,
        salesPerson: formData.salesPerson || null,
        quotationDate: formData.quotationDate,
        validTill: formData.validTill || null,
        deadline: formData.deadline || null,
        nextFollowUpDate: formData.nextFollowUpDate || null,
        currency: resolveQuotationCurrency(formData.quotationType, formData.currency).code,
        pfAmount: Number(formData.pfAmount) || 0,
        freightAmount: Number(formData.freightAmount) || 0,
        discountAmount: Number(totals.discountAmount) || 0,
        taxName: gstApplicablePayload ? formData.taxName : '',
        taxRate: gstApplicablePayload ? (Number(formData.taxRate) || 0) : 0,
        paymentTerms: formData.paymentTerms,
        deliveryTerms: formData.deliveryTerms,
        leadTimeTerms: formData.leadTimeTerms,
        generalTerms: formData.generalTerms,
        ...(isExportPayload
          ? {
            modeOfTransportTerm: formData.modeOfTransportTerm || null,
            modeOfTransportCode: formData.modeOfTransportCode || '',
            modeOfTransportName: formData.modeOfTransportName || '',
            modeOfTransport: formData.modeOfTransportCode || formData.modeOfTransport || '',
          }
          : {}),
        remarks: formData.remarks,
        items: lineItemsPayload,
      };

      let savedQuotationId;

      if (isEdit) {
        savedQuotationId = quotation._id;
        await updateQuotationMutation({ id: savedQuotationId, data: headerPayload }).unwrap();
      } else {
        // Create Header and Line Items atomically
        const createRes = await createQuotationMutation(headerPayload).unwrap();
        if (!createRes.success && !createRes.quotation && !createRes._id) {
          throw new Error(createRes.message || 'Failed to create quotation header');
        }
      }

      onSuccess();
    } catch (err) {
      console.error('Failed to save Quotation:', err);
      setError(err?.data?.message || err.message || 'Failed to save quotation');
    } finally {
      setCustomSubmitting(false);
    }
  };

  const isExportQuotation = String(formData.quotationType || '').trim().toLowerCase() === 'export';
  const currencySymbol = resolveQuotationCurrency(formData.quotationType, formData.currency).symbol;
  const { options: transportModeOptions, selectedValue: selectedTransportValue } = buildTransportModeOptions(
    transportModeTermsList,
    formData
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEdit ? `Edit Quotation (${quotation?.quotationNo})` : 'Create New Quotation'}
      maxWidth="900px"
    >
      {loading ? (
        <div className="text-center p-10">Loading quotation form data...</div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-6">
          {error && <Alert type="error" message={error} onClose={() => setError('')} />}

          {/* Section 1: Header Information */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs space-y-4">
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider border-b border-slate-100 pb-2">
              1. Commercial & Party Header Information
            </h4>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="form-label">Party / Customer *</label>
                <AsyncSelect
                  value={formData.client}
                  onChange={handleClientChange}
                  loadOptions={loadClientOptions}
                  initialLabel={formData.clientName}
                  initialSecondaryLabel={formData.clientCode}
                  placeholder="Search and select party..."
                  required
                />
              </div>

              {activeCategory === 'product' ? (
                <div>
                  <label className="form-label">Requirement Reference (Optional)</label>
                  <Select
                    value={formData.requirement}
                    onChange={(e) => handleRequirementChange(e.target.value)}
                  >
                    <option value="">
                      {availableRequirements.length > 0 ? 'Optional — Link Customer Requirement / Enquiry' : 'No Enquiries Available'}
                    </option>
                    {availableRequirements.map((r) => {
                      const clientName = typeof r.client === 'object' ? r.client?.companyName : '';
                      const alreadyQuoted = !isEdit && Boolean(r.linkedQuotation);
                      return (
                        <option key={r._id} value={r._id} disabled={alreadyQuoted}>
                          {r.requirementNo}{clientName ? ` — ${clientName}` : ''} ({r.type === 'product' ? 'Product' : 'Service'})
                          {alreadyQuoted ? ` — [Quotation ${r.linkedQuotation.quotationNo} Already Generated]` : ''}
                        </option>
                      );
                    })}
                  </Select>
                </div>
              ) : (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="form-label mb-0">Parent Product Quotation (Optional)</label>
                    {formData.parentQuotation && !initialParentId && (
                      <button
                        type="button"
                        onClick={() => handleParentQuotationChange('')}
                        className="text-[11px] font-medium text-indigo-700 hover:underline"
                      >
                        Detach Parent (Standalone)
                      </button>
                    )}
                  </div>
                  <Select
                    value={formData.parentQuotation}
                    onChange={(e) => handleParentQuotationChange(e.target.value)}
                    disabled={Boolean(initialParentId) || loadingParentQuotes}
                    aria-label="Parent Product Quotation"
                  >
                    <option value="">
                      None — Create Independent Standalone {activeCategory === 'spare' ? 'Spare Part' : 'Service'} Quotation
                    </option>
                    {parentQuotationOptions.map((pq) => {
                      const pClient = typeof pq.client === 'object' ? pq.client?.companyName : '';
                      return (
                        <option key={pq._id} value={pq._id}>
                          {pq.quotationNo}{pClient ? ` — ${pClient}` : ''}
                        </option>
                      );
                    })}
                  </Select>
                </div>
              )}

              {activeCategory !== 'product' && selectedParentObj && (
                <div className="md:col-span-2 bg-indigo-50/70 border border-indigo-200 rounded-lg px-3 py-2 flex items-center text-xs">
                  <span className="font-medium text-indigo-950">
                    Parent Quotation:{' '}
                    <span className="font-mono font-semibold text-indigo-700">{selectedParentObj.quotationNo}</span>
                  </span>
                </div>
              )}

              <div>
                <label className="form-label">Quotation Type</label>
                <Select
                  value={formData.quotationType}
                  onChange={(e) => {
                    const nextType = e.target.value;
                    setFormData((prev) => {
                      const prevGstApplicable = isGstApplicableForQuotation(prev.quotationType);
                      const nextGstApplicable = isGstApplicableForQuotation(nextType);
                      let nextTaxRate = prev.taxRate;
                      let nextTaxName = prev.taxName;
                      let nextLastDomesticRate = prev.lastDomesticTaxRate ?? 18;
                      let nextLastDomesticName = prev.lastDomesticTaxName || 'GST';

                      if (prevGstApplicable && !nextGstApplicable) {
                        nextLastDomesticRate = prev.taxRate === '' || prev.taxRate === null || prev.taxRate === undefined ? 18 : prev.taxRate;
                        nextLastDomesticName = prev.taxName || 'GST';
                        nextTaxRate = 0;
                        nextTaxName = '';
                      } else if (!prevGstApplicable && nextGstApplicable) {
                        nextTaxRate = nextLastDomesticRate !== '' && nextLastDomesticRate !== null && nextLastDomesticRate !== undefined ? nextLastDomesticRate : 18;
                        nextTaxName = nextLastDomesticName || 'GST';
                      }

                      return {
                        ...prev,
                        quotationType: nextType,
                        currency: resolveQuotationCurrency(nextType).code,
                        taxRate: nextTaxRate,
                        taxName: nextTaxName,
                        lastDomesticTaxRate: nextLastDomesticRate,
                        lastDomesticTaxName: nextLastDomesticName,
                      };
                    });
                  }}
                >
                  <option value="domestic">Domestic</option>
                  <option value="export">Export</option>
                </Select>
              </div>

              <div className="md:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label className="form-label mb-0">Quotation Category *</label>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                    {activeCategory === 'spare'
                      ? (formData.parentQuotation ? 'Child Spare Part Quotation' : 'Standalone Spare Part Quotation')
                      : activeCategory === 'service'
                        ? (formData.parentQuotation ? 'Child Service Quotation' : 'Standalone Service Quotation')
                        : 'Product Quotation'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5" role="radiogroup" aria-label="Quotation Category">
                  {QUOTATION_CATEGORY_OPTIONS.map((cat) => {
                    const isSelected = activeCategory === cat.slug;
                    const IconComp = cat.key === 'SPARE_PART' ? Wrench : cat.key === 'SERVICE' ? Briefcase : Package;
                    return (
                      <button
                        key={cat.key}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        disabled={hasLinkedChildren && !isSelected}
                        onClick={() => handleCategorySelect(cat.slug)}
                        className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-left transition-all ${isSelected
                          ? 'border-indigo-500 bg-indigo-50/70 text-indigo-950 shadow-2xs ring-1 ring-indigo-300'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-50'
                          }`}
                      >
                        <div className="flex items-center gap-2">
                          <IconComp size={15} className={isSelected ? 'text-indigo-600' : 'text-slate-400'} />
                          <span className="text-xs font-semibold">{cat.label}</span>
                        </div>
                        <span
                          className={`w-4 h-4 rounded-full flex items-center justify-center border ${isSelected
                            ? 'bg-indigo-600 border-indigo-600 text-white'
                            : 'bg-white border-slate-300 text-transparent'
                            }`}
                        >
                          •
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="form-label">Attention Person</label>
                <Input
                  type="text"
                  placeholder="Contact Person Name"
                  value={formData.attentionPerson}
                  onChange={(e) => setFormData({ ...formData, attentionPerson: e.target.value })}
                />
              </div>

              <div>
                <label className="form-label">Sales Person</label>
                <Select
                  value={formData.salesPerson}
                  onChange={(e) => setFormData({ ...formData, salesPerson: e.target.value })}
                >
                  <option value="">Select Sales Person</option>
                  {salesPersons.map((emp) => (
                    <option key={emp._id} value={emp._id}>
                      {emp.fullName} ({emp.employeeCode})
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <label className="form-label">Quotation Date</label>
                <Input
                  type="date"
                  value={formData.quotationDate}
                  onChange={(e) => setFormData({ ...formData, quotationDate: e.target.value })}
                  required
                />
              </div>

              <div>
                <label className="form-label">Valid Till Date</label>
                <Input
                  type="date"
                  value={formData.validTill}
                  onChange={(e) => setFormData({ ...formData, validTill: e.target.value })}
                />
              </div>

              <div>
                <label className="form-label" title="Operational date by which quotation requires internal decision or attention">
                  Attention Deadline
                </label>
                <Input
                  type="date"
                  value={formData.deadline}
                  onChange={(e) => setFormData({ ...formData, deadline: e.target.value })}
                />
              </div>

              <div>
                <label className="form-label" title="Scheduled date for customer follow-up">
                  Next Follow-up Date
                </label>
                <Input
                  type="date"
                  value={formData.nextFollowUpDate}
                  onChange={(e) => setFormData({ ...formData, nextFollowUpDate: e.target.value })}
                />
              </div>
            </div>
          </div>

          {/* Section 2A: Product Quotation Items */}
          {activeCategory === 'product' && (
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-2.5">
              <div className="flex items-center space-x-2">
                <Package size={16} className="text-indigo-600" />
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider m-0">
                  Product Quotation Items (Manual Rate Entry)
                </h4>
              </div>
              <div className="flex items-center gap-2">
                {isEdit && missingReqItemsCount > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={handleSyncMissingRequirementItems}
                    className="text-amber-700 border-amber-300 bg-amber-50 hover:bg-amber-100"
                  >
                    <Plus size={14} className="mr-1" /> Sync {missingReqItemsCount} New Item(s) from Enquiry
                  </Button>
                )}
                <Button type="button" variant="outline" size="xs" onClick={handleAddLineItem} className="text-indigo-700 border-indigo-200 hover:bg-indigo-50">
                  <Plus size={14} className="mr-1" /> Add Line Item
                </Button>
              </div>
            </div>

            <div className="flex flex-col gap-4">
              {lineItems.map((line, idx) => {
                const activeGroup = isServiceQuotation ? 'SERVICE' : (line.itemGroup || 'FILTER');
                const lineFilters = line.filters || DEFAULT_LINE_FILTERS;
                const activeFilterCount = Object.values(lineFilters).filter((v) => String(v || '').trim() !== '').length;
                const hasActiveLineFilters = activeFilterCount > 0;
                const isFiltersExpanded = Boolean(line.filtersExpanded);
                const groupRecordLabel = activeGroup === 'AHU'
                  ? 'AHU'
                  : activeGroup === 'RAW_ITEM'
                    ? 'Raw'
                    : activeGroup.charAt(0) + activeGroup.slice(1).toLowerCase();
                const filteredOptions = isServiceQuotation
                  ? []
                  : filterGroupRecords({ group: activeGroup, ahus, items, filters: lineFilters });
                const selectedCoilItem = activeGroup === 'COIL' && line.item
                  ? items.find((i) => String(i._id) === String(line.item))
                  : null;
                const selectedCoilDetails = Array.isArray(selectedCoilItem?.coilDetails)
                  ? selectedCoilItem.coilDetails
                  : [];
                const lineAhuAssignments = activeGroup === 'AHU'
                  ? resolveLineAhuAssignments(line, ahuDetailsById)
                  : { components: [], coils: [], isLoading: false };

                return (
                  <div
                    key={idx}
                    className="p-4 border border-slate-200 rounded-xl bg-white shadow-xs hover:border-slate-300 transition-all space-y-3 relative overflow-hidden"
                  >
                    <div className="flex flex-wrap justify-between items-center gap-2 bg-slate-50 -mx-4 -mt-4 px-4 py-2.5 rounded-t-xl border-b border-slate-200/80 mb-2">
                      <div className="flex items-center space-x-2">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-100 text-indigo-800 border border-indigo-200">
                          Line #{idx + 1}
                        </span>
                        {isServiceQuotation ? (
                          <span className="text-[10px] font-semibold text-sky-700 bg-sky-100 px-2 py-0.5 rounded border border-sky-200">
                            Service Line
                          </span>
                        ) : (line.item || line.ahuId) ? (
                          <span className="text-[10px] font-medium text-slate-600 bg-slate-200/70 px-2 py-0.5 rounded">
                            {activeGroup === 'AHU' ? 'AHU Master' : activeGroup === 'RAW_ITEM' ? 'Raw Master' : activeGroup === 'COIL' ? 'Coil Master' : 'Catalog Item'}
                          </span>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {!isServiceQuotation && (
                          <div
                            className="inline-flex rounded-lg border border-slate-300 bg-white overflow-hidden"
                            role="group"
                            aria-label={`Line ${idx + 1} Item Group`}
                          >
                            {QUOTATION_LINE_GROUPS.map((grp) => {
                              const isSelected = activeGroup === grp.value;
                              return (
                                <button
                                  key={grp.value}
                                  type="button"
                                  aria-pressed={isSelected}
                                  onClick={() => handleLineGroupChange(idx, grp.value)}
                                  className={`px-2.5 py-1 text-[11px] font-semibold transition-colors border-r border-slate-200 last:border-r-0 ${
                                    isSelected
                                      ? 'bg-indigo-600 text-white'
                                      : 'bg-white text-slate-700 hover:bg-slate-100'
                                  }`}
                                >
                                  {grp.label}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {lineItems.length > 1 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            onClick={() => handleRemoveLineItem(idx)}
                            className="text-red-600 hover:text-red-700 hover:bg-red-50 text-xs px-2 py-0.5"
                          >
                            <Trash2 size={13} className="mr-1" /> Remove Line
                          </Button>
                        )}
                      </div>
                    </div>

                    {/* Group-specific Item Master Filters (Product Quotations Only) */}
                    {!isServiceQuotation && (
                      <div className={`bg-slate-50/80 border border-slate-200/80 rounded-lg transition-all ${isFiltersExpanded ? 'p-2.5 space-y-2' : 'px-2.5 py-1.5'}`}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              aria-expanded={isFiltersExpanded}
                              onClick={() => handleToggleLineFlag(idx, 'filtersExpanded')}
                              className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 hover:text-indigo-700 transition-colors cursor-pointer"
                            >
                              <SlidersHorizontal size={12} className="text-slate-500 shrink-0" />
                              <span>Filters</span>
                              {isFiltersExpanded ? (
                                <ChevronUp size={13} className="text-slate-500 shrink-0" />
                              ) : (
                                <ChevronDown size={13} className="text-slate-500 shrink-0" />
                              )}
                            </button>
                            {activeFilterCount > 0 && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-100 text-indigo-700 border border-indigo-200">
                                {`${activeFilterCount} active`}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] text-slate-500">
                              {filteredOptions.length} matching {groupRecordLabel} record{filteredOptions.length === 1 ? '' : 's'}
                            </span>
                            {hasActiveLineFilters && (
                              <button
                                type="button"
                                onClick={() => handleLineFilterReset(idx)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 bg-white text-[10px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                              >
                                <RotateCcw size={10} />
                                <span>Reset</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {isFiltersExpanded && (
                          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2 pt-1.5 border-t border-slate-200/70">
                            <Input
                              type="text"
                              placeholder={`Search ${activeGroup === 'AHU' ? 'AHU' : activeGroup === 'RAW_ITEM' ? 'Raw item' : activeGroup.toLowerCase()}...`}
                              value={lineFilters.search}
                              onChange={(e) => handleLineFilterChange(idx, 'search', e.target.value)}
                              className="text-xs bg-white"
                            />

                            {activeGroup === 'AHU' && (
                              <>
                                <Select
                                  value={lineFilters.ahuType}
                                  onChange={(e) => handleLineFilterChange(idx, 'ahuType', e.target.value)}
                                  className="text-xs bg-white"
                                  aria-label="AHU Type Filter"
                                >
                                  <option value="">All AHU Types</option>
                                  {ahuTypeFilterOptions.map((opt) => (
                                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                                  ))}
                                </Select>
                                <Select
                                  value={lineFilters.constructionType}
                                  onChange={(e) => handleLineFilterChange(idx, 'constructionType', e.target.value)}
                                  className="text-xs bg-white"
                                  aria-label="AHU Construction Filter"
                                >
                                  <option value="">All Construction</option>
                                  {ahuConstructionFilterOptions.map((opt) => (
                                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                                  ))}
                                </Select>
                                <Select
                                  value={lineFilters.insulationType}
                                  onChange={(e) => handleLineFilterChange(idx, 'insulationType', e.target.value)}
                                  className="text-xs bg-white"
                                  aria-label="AHU Insulation Filter"
                                >
                                  <option value="">All Insulation</option>
                                  {ahuInsulationFilterOptions.map((opt) => (
                                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                                  ))}
                                </Select>
                                <Select
                                  value={lineFilters.uom}
                                  onChange={(e) => handleLineFilterChange(idx, 'uom', e.target.value)}
                                  className="text-xs bg-white"
                                  aria-label="AHU UOM Filter"
                                >
                                  <option value="">All UOMs</option>
                                  {uoms.map((u) => (
                                    <option key={u._id} value={u._id}>{u.uomCode}</option>
                                  ))}
                                </Select>
                                <div className="grid grid-cols-2 gap-1.5">
                                  <Input
                                    type="number"
                                    min="0"
                                    placeholder="CMH"
                                    value={lineFilters.cmh}
                                    onChange={(e) => handleLineFilterChange(idx, 'cmh', e.target.value)}
                                    className="text-xs bg-white"
                                  />
                                  <Input
                                    type="number"
                                    min="0"
                                    placeholder="CFM"
                                    value={lineFilters.cfm}
                                    onChange={(e) => handleLineFilterChange(idx, 'cfm', e.target.value)}
                                    className="text-xs bg-white"
                                  />
                                </div>
                              </>
                            )}

                            {activeGroup === 'FILTER' && (
                              <>
                                <Select
                                  value={lineFilters.filterGrade}
                                  onChange={(e) => handleLineFilterChange(idx, 'filterGrade', e.target.value)}
                                  className="text-xs bg-white"
                                  aria-label="Filter Grade Filter"
                                >
                                  <option value="">All Grades</option>
                                  {(filterMasterOptions.grades || []).map((g) => (
                                    <option key={g._id} value={g._id}>
                                      {g.filterGrade}{g.eurovent ? ` (${g.eurovent})` : ''}
                                    </option>
                                  ))}
                                </Select>
                                <Select
                                  value={lineFilters.constructionType}
                                  onChange={(e) => handleLineFilterChange(idx, 'constructionType', e.target.value)}
                                  className="text-xs bg-white"
                                  aria-label="Filter Construction Filter"
                                >
                                  <option value="">All Construction</option>
                                  {(filterMasterOptions.constructionTypes || ['BOX', 'FLANGE']).map((ct) => (
                                    <option key={ct} value={ct}>{ct}</option>
                                  ))}
                                </Select>
                                <Select
                                  value={lineFilters.moc}
                                  onChange={(e) => handleLineFilterChange(idx, 'moc', e.target.value)}
                                  className="text-xs bg-white"
                                  aria-label="Filter MOC Filter"
                                >
                                  <option value="">All MOC</option>
                                  {(filterMasterOptions.mocOptions || []).map((m) => (
                                    <option key={m} value={m}>{m}</option>
                                  ))}
                                </Select>
                                <Select
                                  value={lineFilters.temperatureRange}
                                  onChange={(e) => handleLineFilterChange(idx, 'temperatureRange', e.target.value)}
                                  className="text-xs bg-white"
                                  aria-label="Filter Temperature Filter"
                                >
                                  <option value="">All Temperatures</option>
                                  {(filterMasterOptions.temperatureOptions || []).map((t) => (
                                    <option key={t} value={t}>{t}</option>
                                  ))}
                                </Select>
                              </>
                            )}

                            {activeGroup === 'COIL' && (
                              <Select
                                value={lineFilters.coilType}
                                onChange={(e) => handleLineFilterChange(idx, 'coilType', e.target.value)}
                                className="text-xs bg-white col-span-2"
                                aria-label="Coil Type Filter"
                              >
                                <option value="">All Coil Types</option>
                                {coilTypesList.map((ct) => (
                                  <option key={ct._id || ct.code} value={ct._id || ct.code}>
                                    {ct.name || ct.displayName || ct.code} ({ct.code})
                                  </option>
                                ))}
                              </Select>
                            )}

                            {activeGroup === 'RAW_ITEM' && (
                              <>
                                <Select
                                  value={lineFilters.itemCategory}
                                  onChange={(e) => handleLineFilterChange(idx, 'itemCategory', e.target.value)}
                                  className="text-xs bg-white"
                                  aria-label="Raw Category Filter"
                                >
                                  <option value="">All Categories</option>
                                  {rawMaterialOptions.categories.map((c) => (
                                    <option key={c._id} value={c._id}>{c.categoryName}</option>
                                  ))}
                                </Select>
                                <Select
                                  value={lineFilters.moc}
                                  onChange={(e) => handleLineFilterChange(idx, 'moc', e.target.value)}
                                  className="text-xs bg-white"
                                  aria-label="Raw MOC Filter"
                                >
                                  <option value="">All MOC</option>
                                  {rawMaterialOptions.mocs.map((m) => (
                                    <option key={m} value={m}>{m}</option>
                                  ))}
                                </Select>
                                <Select
                                  value={lineFilters.uom}
                                  onChange={(e) => handleLineFilterChange(idx, 'uom', e.target.value)}
                                  className="text-xs bg-white"
                                  aria-label="Raw UOM Filter"
                                >
                                  <option value="">All UOMs</option>
                                  {(filterMasterOptions.uoms || uoms).map((u) => (
                                    <option key={u._id} value={u._id}>{u.uomCode}</option>
                                  ))}
                                </Select>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {isServiceQuotation && (
                      <div className="bg-sky-50/70 border border-sky-200/80 rounded-lg px-3 py-2 text-[11px] text-sky-900 flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold">Service Quotation Workflow</span>
                        <span className="text-sky-700">
                          {selectedRequirementObj?.type === 'service' && selectedRequirementObj?.serviceDescription
                            ? `Enquiry Service: ${selectedRequirementObj.serviceDescription}`
                            : 'Enter service description, HSN, quantity, UOM, remarks, and manual rate.'}
                        </span>
                      </div>
                    )}

                    <div className="grid grid-cols-12 gap-3 items-start">
                      {/* Item Master / AHU Master Select (Hidden in Service Quotation) */}
                      {!isServiceQuotation && (
                        <div className="col-span-12 md:col-span-6 lg:col-span-4 space-y-2">
                          <div>
                            <label className="form-label text-[11px] font-medium text-slate-700">
                              {activeGroup === 'AHU' ? 'AHU Master' : 'Item Master'}
                            </label>
                            {activeGroup === 'AHU' ? (
                              <Select
                                value={line.ahuId || ''}
                                onChange={(e) => handleAhuSelect(idx, e.target.value)}
                                className="w-full text-xs"
                              >
                                <option value="">Custom Item</option>
                                {filteredOptions.map((ahu) => (
                                  <option key={ahu._id} value={ahu._id}>
                                    {ahu.name} {ahu.cmh ? `(${ahu.cmh} CMH)` : ''} - {getOptionLabel(AHU_TYPE_OPTIONS, ahu.ahuType)}
                                  </option>
                                ))}
                                {line.ahuId && !filteredOptions.some((a) => String(a._id) === String(line.ahuId)) && (
                                  <option value={line.ahuId}>
                                    {line.dimensions?.ahuName || line.description || 'Selected AHU'}
                                  </option>
                                )}
                              </Select>
                            ) : (
                              <Select
                                value={line.item}
                                onChange={(e) => handleItemSelect(idx, e.target.value)}
                                className="w-full text-xs"
                              >
                                <option value="">Custom Item</option>
                                {filteredOptions.map((it) => (
                                  <option key={it._id} value={it._id}>
                                    {it.itemName} ({it.itemCode})
                                  </option>
                                ))}
                                {line.item && !filteredOptions.some((i) => String(i._id) === String(line.item)) && (
                                  <option value={line.item}>
                                    {line.description || 'Selected Item'}
                                  </option>
                                )}
                              </Select>
                            )}
                          </div>

                          {activeGroup === 'COIL' && selectedCoilDetails.length > 1 && (
                            <div>
                              <label className="form-label text-[10px] font-medium text-amber-800">
                                Coil Classification / Specification
                              </label>
                              <Select
                                value={line.coilDetailId || ''}
                                onChange={(e) => handleCoilDetailSelect(idx, e.target.value)}
                                className="w-full text-xs"
                              >
                                {selectedCoilDetails.map((cd) => (
                                  <option key={cd._id} value={cd._id}>
                                    {cd.coilType?.name || cd.coilType?.displayName || cd.coilType?.code}
                                  </option>
                                ))}
                              </Select>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Description */}
                      <div className={isServiceQuotation ? 'col-span-12 md:col-span-8 lg:col-span-9' : 'col-span-12 md:col-span-6 lg:col-span-5'}>
                        <label className="form-label text-[11px] font-medium text-slate-700">Description *</label>
                        <Input
                          type="text"
                          placeholder={isServiceQuotation ? 'Service Description' : 'Item Description'}
                          value={line.description}
                          onChange={(e) => handleLineItemChange(idx, 'description', e.target.value)}
                          className="w-full text-xs"
                          required
                        />
                      </div>

                      {/* HSN Code */}
                      <div className="col-span-12 sm:col-span-6 md:col-span-4 lg:col-span-3">
                        <label className="form-label text-[11px] font-medium text-slate-700">HSN Code</label>
                        <Input
                          type="text"
                          placeholder="HSN Code"
                          value={line.hsnCode}
                          onChange={(e) => handleLineItemChange(idx, 'hsnCode', e.target.value)}
                          className="w-full text-xs font-mono"
                        />
                      </div>

                      {/* Quantity */}
                      <div className="col-span-6 sm:col-span-3 md:col-span-3 lg:col-span-2">
                        <label className="form-label text-[11px] font-medium text-slate-700">Quantity *</label>
                        <Input
                          type="number"
                          min="0.01"
                          step="any"
                          value={line.quantity}
                          onChange={(e) => handleLineItemChange(idx, 'quantity', e.target.value)}
                          className="w-full text-xs font-medium"
                          required
                        />
                      </div>

                      {/* UOM */}
                      <div className="col-span-6 sm:col-span-3 md:col-span-3 lg:col-span-2">
                        <label className="form-label text-[11px] font-medium text-slate-700">UOM *</label>
                        <Select
                          value={line.uom}
                          onChange={(e) => handleLineItemChange(idx, 'uom', e.target.value)}
                          className="w-full text-xs"
                          required
                        >
                          <option value="">Select UOM</option>
                          {uoms.map((u) => (
                            <option key={u._id} value={u._id}>
                              {u.uomCode}
                            </option>
                          ))}
                        </Select>
                      </div>

                      {/* Rate / Unit */}
                      {(() => {
                        const isLockedFilterMasterLine = activeGroup === 'FILTER' && Boolean(line.item);
                        const selectedFilterDoc = isLockedFilterMasterLine
                          ? items.find((i) => String(i._id) === String(line.item))
                          : null;
                        const masterRateInfo = selectedFilterDoc ? resolveFilterCatalogRate(selectedFilterDoc) : null;
                        const resolvedDisplayRate = isLockedFilterMasterLine
                          ? (masterRateInfo?.hasAssignedRate ? masterRateInfo.rate : line.unitPrice)
                          : line.unitPrice;
                        const isMissingFilterRate = isLockedFilterMasterLine && (
                          line.isFilterRateMissing ||
                          (masterRateInfo ? !masterRateInfo.hasAssignedRate && !(Number(resolvedDisplayRate) > 0) : !(Number(resolvedDisplayRate) > 0))
                        );

                        return (
                          <div className="col-span-12 sm:col-span-6 md:col-span-6 lg:col-span-4 bg-indigo-50/50 p-2.5 rounded-lg border border-indigo-100/80">
                            <label className="form-label text-[11px] text-indigo-900 font-bold flex items-center justify-between">
                              <span>Rate / Unit ({currencySymbol}) *</span>
                              {isLockedFilterMasterLine && (
                                <span
                                  className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                                    isMissingFilterRate
                                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                                      : 'bg-slate-100 text-slate-700 border-slate-300'
                                  }`}
                                >
                                  {isMissingFilterRate ? 'Rate Not Set' : 'Locked (Filter Master)'}
                                </span>
                              )}
                            </label>
                            <Input
                              type="number"
                              min="0"
                              step="any"
                              placeholder={isMissingFilterRate ? 'No Rate Assigned in Filter Master' : '0.00'}
                              value={
                                isLockedFilterMasterLine
                                  ? (isMissingFilterRate ? '' : resolvedDisplayRate)
                                  : (line.unitPrice === 0 || line.unitPrice === '0' ? '' : line.unitPrice)
                              }
                              onChange={(e) => {
                                if (isLockedFilterMasterLine) return;
                                handleLineItemChange(idx, 'unitPrice', e.target.value);
                              }}
                              onWheel={(e) => e.currentTarget.blur()}
                              readOnly={isLockedFilterMasterLine}
                              disabled={isLockedFilterMasterLine}
                              className={`font-bold text-sm ${
                                isLockedFilterMasterLine
                                  ? 'bg-slate-100 text-slate-700 border-slate-300 cursor-not-allowed'
                                  : 'text-slate-900 border-indigo-300 focus:border-indigo-500 focus:ring-indigo-200 bg-white'
                              }`}
                              required={!isLockedFilterMasterLine}
                            />
                            {isMissingFilterRate && (
                              <div className="text-[10.5px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1 mt-1.5">
                                No Rate / Unit assigned in Filter Master. Please assign a rate in Filter Master before saving.
                              </div>
                            )}
                            {!isServiceQuotation && activeGroup === 'AHU' && (line.ahuId || line.item || line.dimensions?.ahuType || line.dimensions?.ahuCmh) && (
                              <QuotationRateSuggestion
                                matchType="AHU"
                                customerId={formData.client}
                                customerName={formData.clientName}
                                itemId={line.item}
                                ahuCmh={line.dimensions?.ahuCmh}
                                ahuType={line.dimensions?.ahuType}
                                ahuConstructionType={line.dimensions?.ahuConstructionType}
                              />
                            )}
                            {!isServiceQuotation && activeGroup !== 'AHU' && !isLockedFilterMasterLine && formData.client && line.item && (
                              <QuotationRateSuggestion
                                customerId={formData.client}
                                itemId={line.item}
                                onSelectRate={(rate) => handleLineItemChange(idx, 'unitPrice', rate)}
                              />
                            )}
                          </div>
                        );
                      })()}

                      {/* Item Remarks */}
                      <div className="col-span-12 lg:col-span-4">
                        <label className="form-label text-[11px] font-medium text-slate-700">Item Remarks / Specs</label>
                        <Input
                          type="text"
                          placeholder="Remarks, Grade, Dims, Specs..."
                          value={line.remarks}
                          onChange={(e) => handleLineItemChange(idx, 'remarks', e.target.value)}
                          className="w-full text-xs"
                        />
                      </div>

                      {/* AHU Saved Technical Details Card */}
                      {!isServiceQuotation && activeGroup === 'AHU' && (line.ahuId || line.dimensions?.ahuType || line.dimensions?.ahuCmh || line.dimensions?.ahuConstructionType) && (
                        <div className="col-span-12 bg-blue-50/50 border border-blue-200/80 rounded-lg p-3 space-y-2 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 font-semibold text-blue-900">
                              <Wind size={14} className="text-blue-600 shrink-0" />
                              <span>AHU Technical Details</span>
                            </div>
                            {line.dimensions?.ahuName && (
                              <span className="text-[11px] font-medium text-blue-800">{line.dimensions.ahuName}</span>
                            )}
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-[11px]">
                            <div>
                              <div className="text-slate-500">AHU Type</div>
                              <div className="font-semibold text-slate-900">
                                {line.dimensions?.ahuType ? getOptionLabel(AHU_TYPE_OPTIONS, line.dimensions.ahuType) : '—'}
                              </div>
                            </div>
                            <div>
                              <div className="text-slate-500">Construction</div>
                              <div className="font-semibold text-slate-900">
                                {line.dimensions?.ahuConstructionType ? getOptionLabel(AHU_CONSTRUCTION_TYPE_OPTIONS, line.dimensions.ahuConstructionType) : '—'}
                              </div>
                            </div>
                            <div>
                              <div className="text-slate-500">Insulation</div>
                              <div className="font-semibold text-slate-900">
                                {line.dimensions?.ahuInsulationType ? getOptionLabel(AHU_INSULATION_TYPE_OPTIONS, line.dimensions.ahuInsulationType) : '—'}
                              </div>
                            </div>
                            <div>
                              <div className="text-slate-500">Static Pressure</div>
                              <div className="font-semibold text-slate-900">
                                {line.dimensions?.ahuStaticPressure !== undefined && line.dimensions?.ahuStaticPressure !== null && line.dimensions?.ahuStaticPressure !== ''
                                  ? `${line.dimensions.ahuStaticPressure} mmWG`
                                  : '—'}
                              </div>
                            </div>
                            <div>
                              <div className="text-slate-500">CMH (Match Spec)</div>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <Input
                                  type="number"
                                  min="0"
                                  step="any"
                                  placeholder="CMH"
                                  value={line.dimensions?.ahuCmh ?? ''}
                                  onChange={(e) => handleAhuCmhOverride(idx, e.target.value)}
                                  className="w-28 text-xs bg-white py-0.5 h-7"
                                />
                                {line.dimensions?.ahuCfm ? (
                                  <span className="text-[10px] text-slate-500">{line.dimensions.ahuCfm} CFM</span>
                                ) : null}
                              </div>
                            </div>
                          </div>
                          {(line.dimensions?.outerSkinSpecification || line.dimensions?.innerSkinSpecification || line.dimensions?.singleSkinSpecification || ((lineAhuAssignments.components.length === 0 && lineAhuAssignments.coils.length === 0) && ((line.dimensions?.ahuComponentDetails?.length > 0) || (line.dimensions?.ahuComponents?.length > 0) || (line.dimensions?.ahuCoilDetails?.length > 0) || (line.dimensions?.ahuCoils?.length > 0)))) && (
                            <div className="pt-1.5 border-t border-blue-200/70 flex flex-wrap gap-3 text-[11px] text-slate-700">
                              {line.dimensions?.outerSkinSpecification && (
                                <span>Outer Skin: <strong>{formatSkinSpecLabel(line.dimensions.outerSkinSpecification)}</strong></span>
                              )}
                              {line.dimensions?.innerSkinSpecification && (
                                <span>Inner Skin: <strong>{formatSkinSpecLabel(line.dimensions.innerSkinSpecification)}</strong></span>
                              )}
                              {line.dimensions?.singleSkinSpecification && (
                                <span>Skin: <strong>{formatSkinSpecLabel(line.dimensions.singleSkinSpecification)}</strong></span>
                              )}
                              {(lineAhuAssignments.components.length === 0 && ((Array.isArray(line.dimensions?.ahuComponentDetails) && line.dimensions.ahuComponentDetails.length > 0) || (line.dimensions?.ahuComponents?.length > 0))) && (
                                <span>
                                  Components:{' '}
                                  <strong>
                                    {(Array.isArray(line.dimensions?.ahuComponentDetails) && line.dimensions.ahuComponentDetails.length > 0
                                      ? line.dimensions.ahuComponentDetails.map((c) => {
                                          const td = c?.technicalDetail;
                                          const extra = td
                                            ? [td.make, td.model || td.type, td.rpm ? `${td.rpm} RPM` : ''].filter(Boolean).join(', ')
                                            : '';
                                          return extra ? `${c.componentName} (${extra})` : (c.componentName || '');
                                        }).filter(Boolean)
                                      : line.dimensions.ahuComponents
                                    ).join(' | ')}
                                  </strong>
                                </span>
                              )}
                              {(lineAhuAssignments.coils.length === 0 && ((Array.isArray(line.dimensions?.ahuCoilDetails) && line.dimensions.ahuCoilDetails.length > 0) || (line.dimensions?.ahuCoils?.length > 0))) && (
                                <span>
                                  Assigned Coils:{' '}
                                  <strong>
                                    {(Array.isArray(line.dimensions?.ahuCoilDetails) && line.dimensions.ahuCoilDetails.length > 0
                                      ? line.dimensions.ahuCoilDetails.map((c) => {
                                          const extra = [c.make, c.coilSizeInch || c.coilSizeMm, c.tubeMaterial].filter(Boolean).join(', ');
                                          return extra ? `${c.coilTypeLabel} (${extra})` : (c.coilTypeLabel || '');
                                        }).filter(Boolean)
                                      : line.dimensions.ahuCoils
                                    ).join(' | ')}
                                  </strong>
                                </span>
                              )}
                            </div>
                          )}

                          {lineAhuAssignments.isLoading && lineAhuAssignments.components.length === 0 && lineAhuAssignments.coils.length === 0 && (
                            <div className="pt-1.5 border-t border-blue-200/70 text-[11px] text-blue-700">
                              Loading assigned components &amp; coils...
                            </div>
                          )}

                          {(lineAhuAssignments.components.length > 0 || lineAhuAssignments.coils.length > 0) && (
                            <div className="pt-1.5 border-t border-blue-200/70 space-y-1.5">
                              {[
                                {
                                  key: 'components',
                                  title: 'Components',
                                  items: lineAhuAssignments.components,
                                  expanded: Boolean(line.ahuComponentsExpanded),
                                  flagName: 'ahuComponentsExpanded',
                                },
                                {
                                  key: 'coils',
                                  title: 'Coils',
                                  items: lineAhuAssignments.coils,
                                  expanded: Boolean(line.ahuCoilsExpanded),
                                  flagName: 'ahuCoilsExpanded',
                                },
                              ]
                                .filter((sec) => sec.items.length > 0)
                                .map((sec) => (
                                  <div key={sec.key} className="rounded-md border border-blue-200/80 bg-white/80 overflow-hidden">
                                    <button
                                      type="button"
                                      aria-expanded={sec.expanded}
                                      onClick={() => handleToggleLineFlag(idx, sec.flagName)}
                                      className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-left hover:bg-blue-50/60 transition-colors cursor-pointer"
                                    >
                                      <div className="flex items-center gap-1.5 min-w-0">
                                        {sec.expanded ? (
                                          <ChevronUp size={13} className="text-blue-700 shrink-0" />
                                        ) : (
                                          <ChevronDown size={13} className="text-blue-700 shrink-0" />
                                        )}
                                        <span className="text-[11px] font-semibold text-slate-800 shrink-0">
                                          {`${sec.title} (${sec.items.length})`}
                                        </span>
                                        {!sec.expanded && (
                                          <span className="text-[11px] text-slate-600 truncate">
                                            — {sec.items.map((it) => it.name).join(', ')}
                                          </span>
                                        )}
                                      </div>
                                      <span className="text-[10px] font-medium text-blue-700 shrink-0">
                                        {sec.expanded ? 'Hide' : 'Details'}
                                      </span>
                                    </button>

                                    {sec.expanded && (
                                      <div className="px-2.5 pb-2.5 pt-1.5 border-t border-blue-100 space-y-2 bg-white">
                                        {sec.items.map((entry) => (
                                          <div
                                            key={entry.key}
                                            className="p-2 rounded border border-slate-200/90 bg-slate-50/70 space-y-1"
                                          >
                                            <div className="flex items-center justify-between gap-2">
                                              <span className="text-[11px] font-semibold text-slate-900">
                                                {entry.name}
                                              </span>
                                              {entry.code && (
                                                <span className="text-[10px] font-mono text-slate-500">
                                                  {entry.code}
                                                </span>
                                              )}
                                            </div>
                                            {entry.details.length > 0 ? (
                                              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2 text-[11px]">
                                                {entry.details.map((d) => (
                                                  <div key={d.label}>
                                                    <span className="text-slate-500 block text-[10px]">{d.label}</span>
                                                    <strong className="text-slate-900 font-semibold break-words">
                                                      {d.value}
                                                    </strong>
                                                  </div>
                                                ))}
                                              </div>
                                            ) : (
                                              <div className="text-[10px] text-slate-500 italic">
                                                No basic details configured.
                                              </div>
                                            )}
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                ))}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Coil Technical Details Card */}
                      {!isServiceQuotation && activeGroup === 'COIL' && (line.dimensions?.coilTypeCode || line.dimensions?.make || line.dimensions?.tubeMaterial) && (
                        <div className="col-span-12 bg-amber-50/50 border border-amber-200/80 rounded-lg p-3 space-y-2 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 font-semibold text-amber-900">
                              <Layers size={14} className="text-amber-600 shrink-0" />
                              <span>Coil Technical Specifications</span>
                            </div>
                            {line.dimensions?.coilTypeName && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-bold">
                                {line.dimensions.coilTypeName}
                              </span>
                            )}
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                            {line.dimensions?.make && (
                              <div><span className="text-slate-500">Make:</span> <strong className="text-slate-900">{line.dimensions.make}</strong></div>
                            )}
                            {(line.dimensions?.coilSizeMm || line.dimensions?.coilSizeInch) && (
                              <div><span className="text-slate-500">Size:</span> <strong className="text-slate-900">{line.dimensions.coilSizeMm || `${line.dimensions.coilSizeInch}"`}</strong></div>
                            )}
                            {line.dimensions?.noOfFin && (
                              <div><span className="text-slate-500">No. of Fin:</span> <strong className="text-slate-900">{line.dimensions.noOfFin}</strong></div>
                            )}
                            {line.dimensions?.tubeExpansion && (
                              <div><span className="text-slate-500">Tube Expansion:</span> <strong className="text-slate-900">{line.dimensions.tubeExpansion}</strong></div>
                            )}
                            {line.dimensions?.tubeMaterial && (
                              <div><span className="text-slate-500">Tube Material:</span> <strong className="text-slate-900">{line.dimensions.tubeMaterial}</strong></div>
                            )}
                            {line.dimensions?.finMaterial && (
                              <div><span className="text-slate-500">Fin Material:</span> <strong className="text-slate-900">{line.dimensions.finMaterial}</strong></div>
                            )}
                            {line.dimensions?.tubeDia && (
                              <div><span className="text-slate-500">Tube Dia:</span> <strong className="text-slate-900">{line.dimensions.tubeDia}</strong></div>
                            )}
                            {line.dimensions?.coilTesting && (
                              <div><span className="text-slate-500">Coil Testing:</span> <strong className="text-slate-900">{line.dimensions.coilTesting}</strong></div>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Engineering Dimensions Snapshot (Filter Group Only) */}
                      {!isServiceQuotation && activeGroup === 'FILTER' && line.dimensions && (line.dimensions.bodyWidth || line.dimensions.width) && (
                        <div className="col-span-12 bg-blue-50/70 p-2.5 rounded-lg border border-blue-200/90 flex flex-wrap items-center gap-3 text-xs">
                          <div className="flex items-center space-x-1.5 font-semibold text-blue-900">
                            <Maximize2 size={13} className="text-blue-600 shrink-0" />
                            <span>Dimensions:</span>
                          </div>
                          <div className="flex items-center space-x-1">
                            <span className="text-slate-600 font-medium">BOX Size:</span>
                            <span className="font-mono font-bold text-slate-900 bg-white px-1.5 py-0.5 rounded border border-blue-200">
                              {line.dimensions.bodyWidth || line.dimensions.width} × {line.dimensions.bodyHeight || line.dimensions.height} × {line.dimensions.depth || line.dimensions.length || 0} mm
                            </span>
                          </div>
                          {line.constructionType === 'FLANGE' ? (
                            <>
                              <div className="flex items-center space-x-1">
                                <span className="text-blue-700 font-medium">Overall Flange:</span>
                                <span className="font-mono font-bold text-blue-950 bg-white px-1.5 py-0.5 rounded border border-blue-200">
                                  {line.dimensions.overallFlangeWidth || line.dimensions.flangeWidth || ((Number(line.dimensions.bodyWidth || line.dimensions.width) || 0) + 60)} × {line.dimensions.overallFlangeHeight || line.dimensions.flangeHeight || ((Number(line.dimensions.bodyHeight || line.dimensions.height) || 0) + 60)} × {line.dimensions.depth || line.dimensions.length || 0} mm
                                </span>
                              </div>
                              <span className="text-[10px] text-blue-600 font-medium bg-blue-100/80 px-1.5 py-0.5 rounded">
                                +60 mm Flange Applied
                              </span>
                            </>
                          ) : (
                            <div className="flex items-center space-x-1">
                              <span className="text-slate-600 font-medium">Overall Size:</span>
                              <span className="font-mono font-bold text-slate-800 bg-white px-1.5 py-0.5 rounded border border-slate-200">
                                {line.dimensions.bodyWidth || line.dimensions.width} × {line.dimensions.bodyHeight || line.dimensions.height} × {line.dimensions.depth || line.dimensions.length || 0} mm
                              </span>
                              <span className="text-[10px] text-slate-500 font-normal">
                                (Equal to BOX, no flange)
                              </span>
                            </div>
                          )}
                          {(line.flangeDesignSnapshot?.designCode || line.flangeDesign?.designCode) && (
                            <div className="flex items-center space-x-1 ml-auto text-[11px] text-slate-600">
                              <span>Flange Design:</span>
                              <span className="font-semibold text-slate-800">
                                {line.flangeDesignSnapshot?.designCode || line.flangeDesign?.designCode}
                              </span>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Airflow / CFM Calculator Bar (Filter Group Only) */}
                      {!isServiceQuotation && activeGroup === 'FILTER' && (
                        <div className="col-span-12 bg-slate-50/80 p-2.5 rounded-lg border border-slate-200/80 grid grid-cols-12 gap-3 items-center mt-1">
                          <div className="col-span-12 sm:col-span-4 lg:col-span-4 flex items-center space-x-1.5 text-xs font-semibold text-slate-800">
                            <Calculator size={14} className="text-indigo-600 shrink-0" />
                            <span>Airflow CFM Calculator</span>
                          </div>
                          <div className="col-span-6 sm:col-span-4 lg:col-span-4">
                            <label className="form-label text-[10px] font-medium text-slate-600">Face Velocity (FPM) *</label>
                            <Input
                              type="number"
                              min="0"
                              placeholder="e.g. 500"
                              value={line.faceVelocity || line.dimensions?.faceVelocity || ''}
                              onChange={(e) => handleFaceVelocityChange(idx, e.target.value)}
                              className="w-full text-xs bg-white font-medium"
                            />
                          </div>
                          <div className="col-span-6 sm:col-span-4 lg:col-span-4">
                            <label className="form-label text-[10px] font-medium text-slate-600">Calculated Airflow (CFM)</label>
                            <div className="h-8 px-2.5 bg-indigo-50/80 border border-indigo-200 rounded-md flex items-center justify-between font-mono font-bold text-indigo-950 text-xs">
                              <span>{calculateLineCFM(line) || line.dimensions?.cfm || 0} CFM</span>
                              <span className="text-[10px] font-normal text-indigo-600">H(ft) × W(ft) × FPM</span>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Protection Guard Add-on Option (Filter Group Only) */}
                      {!isServiceQuotation && activeGroup === 'FILTER' && (
                        <div className={`col-span-12 rounded-xl border p-3 transition-all ${line.guard?.hasGuard
                            ? 'bg-blue-50/70 border-blue-200 shadow-2xs'
                            : 'bg-slate-50/60 border-slate-200/80 hover:border-slate-300'
                          }`}>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <label className="flex items-center gap-2.5 cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={Boolean(line.guard?.hasGuard)}
                                onChange={(e) => handleGuardToggle(idx, e.target.checked)}
                                className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 border-slate-300 cursor-pointer"
                              />
                              <div className="flex items-center gap-1.5">
                                <Shield size={15} className={line.guard?.hasGuard ? 'text-blue-600' : 'text-slate-400'} />
                                <span className="text-xs font-bold text-slate-800">
                                  Protection Guard (Add-on Option)
                                </span>
                              </div>
                            </label>

                            {line.guard?.hasGuard ? (
                              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-100 text-blue-900 border border-blue-200">
                                <Shield size={12} className="text-blue-700" />
                                <span>Guard: <strong className="font-bold">{line.guard.material || 'SS304'}</strong> • {line.guard.sides || 'One side'}</span>
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-400 font-medium italic">
                                Click checkbox to add Guard (SS304 / Alu, One side / Both side)
                              </span>
                            )}
                          </div>

                          {/* Revealed options when Guard option is checked */}
                          {line.guard?.hasGuard && (
                            <div className="mt-3 pt-3 border-t border-blue-200/80 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                              {/* Option 1: Material (SS304 / Alu) */}
                              <div>
                                <div className="flex items-center justify-between mb-1.5">
                                  <span className="text-[11px] font-bold text-slate-700">
                                    1. Guard Material
                                  </span>
                                  <span className="text-[10px] text-slate-400">
                                    Selected: <strong className="text-blue-700">{line.guard.material || 'SS304'}</strong>
                                  </span>
                                </div>
                                <div className="grid grid-cols-2 gap-2">
                                  {['SS304', 'Alu'].map((mat) => {
                                    const isSelected = (line.guard.material || 'SS304') === mat;
                                    return (
                                      <button
                                        key={mat}
                                        type="button"
                                        onClick={() => handleGuardChange(idx, 'material', mat)}
                                        className={`py-1.5 px-3 rounded-lg text-xs font-semibold border transition-all flex items-center justify-center gap-1.5 ${isSelected
                                          ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                                          }`}
                                      >
                                        <span>{mat === 'SS304' ? 'SS304' : 'Alu'}</span>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>

                              {/* Option 2: Sides (One side / Both side) */}
                              <div>
                                <div className="flex items-center justify-between mb-1.5">
                                  <span className="text-[11px] font-bold text-slate-700">
                                    2. Guard Placement
                                  </span>
                                  <span className="text-[10px] text-slate-400">
                                    Selected: <strong className="text-blue-700">{line.guard.sides || 'One side'}</strong>
                                  </span>
                                </div>
                                <div className="grid grid-cols-2 gap-2">
                                  {['One side', 'Both side'].map((side) => {
                                    const isSelected = (line.guard.sides || 'One side') === side;
                                    return (
                                      <button
                                        key={side}
                                        type="button"
                                        onClick={() => handleGuardChange(idx, 'sides', side)}
                                        className={`py-1.5 px-3 rounded-lg text-xs font-semibold border transition-all flex items-center justify-center gap-1.5 ${isSelected
                                          ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                                          }`}
                                      >
                                        <span>{side}</span>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Engineering Drawing Assignment (Drawing Master - Filter Group Only) */}
                      {!isServiceQuotation && activeGroup === 'FILTER' && (
                        <div className="col-span-12 mt-1">
                          <DrawingSelector
                            filterGradeId={line.filterGrade}
                            filterGradeName={line.filterGradeName}
                            constructionType={line.constructionType || line.item?.constructionType || ''}
                            value={line.drawing}
                            drawingSnapshot={line.drawingSnapshot}
                            onChange={(drawingId, snapshot) => {
                              setLineItems((prev) => {
                                const next = [...prev];
                                next[idx] = {
                                  ...next[idx],
                                  drawing: drawingId,
                                  drawingSnapshot: snapshot,
                                };
                                return next;
                              });
                            }}
                            compact={false}
                            label="Item Catalog Drawing (Drawing Master)"
                          />
                        </div>
                      )}
                    </div>

                    {/* Computed Line Total Footer */}
                    <div className="mt-3 pt-2 border-t border-slate-100 flex items-center justify-between bg-emerald-50/60 -mx-4 -mb-4 px-4 py-2 rounded-b-xl">
                      <span className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider">
                        Computed Line Total
                      </span>
                      <div className="flex items-center space-x-1.5">
                        <span className="text-xs text-emerald-700">Line Total:</span>
                        <span className="text-sm font-bold text-emerald-950 font-mono">
                          {currencySymbol}{((Number(line.quantity) || 0) * (Number(line.unitPrice) || 0)).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          )}

          {/* Section 2B: Spare Part Quotation Items */}
          {activeCategory === 'spare' && (
            <SparePartQuotationSection
              rawMaterials={rawMaterialCatalogItems}
              sparePartItems={sparePartItems}
              setSparePartItems={setSparePartItems}
              uoms={uoms}
              currencySymbol={currencySymbol}
              sanitizeNumberInput={sanitizeNumberInput}
            />
          )}

          {/* Section 2C: Service Quotation Items */}
          {activeCategory === 'service' && (
            <ServiceQuotationSection
              serviceItems={serviceItems}
              setServiceItems={setServiceItems}
              currencySymbol={currencySymbol}
              sanitizeNumberInput={sanitizeNumberInput}
            />
          )}

          {/* Section 3: Commercial Adjustments & Tax Calculations */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs space-y-4">
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider border-b border-slate-100 pb-2">
              3. Commercial Charges & Dynamic Tax Calculations
            </h4>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <label className="form-label">P&F Amount ({currencySymbol})</label>
                <Input
                  type="number"
                  min="0"
                  placeholder="0.00"
                  value={formData.pfAmount === 0 || formData.pfAmount === '0' ? '' : formData.pfAmount}
                  onChange={(e) => setFormData({ ...formData, pfAmount: sanitizeNumberInput(e.target.value) })}
                />
              </div>

              <div>
                <label className="form-label">Freight Amount ({currencySymbol})</label>
                <Input
                  type="number"
                  min="0"
                  placeholder="0.00"
                  value={formData.freightAmount === 0 || formData.freightAmount === '0' ? '' : formData.freightAmount}
                  onChange={(e) => setFormData({ ...formData, freightAmount: sanitizeNumberInput(e.target.value) })}
                />
              </div>

              {/* Discount Input (%) */}
              <div>
                <label className="form-label text-[11px] font-medium text-slate-700">
                  Discount (%)
                </label>
                <Input
                  type="number"
                  min="0"
                  max={MAX_DISCOUNT_PERCENT}
                  step="any"
                  placeholder="e.g. 5"
                  value={formData.discountRate === 0 || formData.discountRate === '0' ? '' : formData.discountRate}
                  onWheel={(e) => e.currentTarget.blur()}
                  onChange={(e) => {
                    const val = sanitizeNumberInput(e.target.value);
                    setFormData({ ...formData, discountRate: val });
                  }}
                />
                {Number(formData.discountRate) > MAX_DISCOUNT_PERCENT ? (
                  <div className="text-[10.5px] text-red-600 mt-1 font-semibold">
                    Discount cannot exceed {MAX_DISCOUNT_PERCENT}%.
                  </div>
                ) : Number(formData.discountRate) > 0 ? (
                  <div className="text-[10px] text-indigo-600 mt-1 font-medium">
                    = {currencySymbol}{totals.discountAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} off
                  </div>
                ) : null}
              </div>

              {isGstApplicableForQuotation(formData.quotationType) && (
                <div>
                  <label className="form-label">Tax Name</label>
                  <Input
                    type="text"
                    placeholder="e.g. GST, IGST"
                    value={formData.taxName}
                    onChange={(e) => setFormData({ ...formData, taxName: e.target.value })}
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-center mt-2">
              {isGstApplicableForQuotation(formData.quotationType) && (
                <div className="lg:col-span-1">
                  <label className="form-label">Tax Rate (%)</label>
                  <Input
                    type="number"
                    min="0"
                    step="any"
                    placeholder="e.g. 5, 12, 18, 28"
                    value={formData.taxRate === '' || formData.taxRate === null || formData.taxRate === undefined ? '' : formData.taxRate}
                    onChange={(e) => setFormData({ ...formData, taxRate: sanitizeNumberInput(e.target.value) })}
                  />
                </div>
              )}

              {/* Real-time calculated Commercial Summary Box */}
              <div className={`${isGstApplicableForQuotation(formData.quotationType) ? 'lg:col-span-2 grid-cols-2 md:grid-cols-5' : 'lg:col-span-3 grid-cols-3'} grid gap-2 text-xs`}>
                <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                  <span className="text-slate-500 text-[10px] block font-medium">Subtotal:</span>
                  <div className="text-xs font-bold text-slate-800 mt-0.5">{currencySymbol}{totals.subtotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                </div>
                <div className="p-2.5 bg-amber-50/70 rounded-lg border border-amber-100">
                  <span className="text-amber-700 text-[10px] block font-medium">Discount:</span>
                  <div className="text-xs font-bold text-amber-900 mt-0.5">-{currencySymbol}{totals.discountAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                </div>
                {isGstApplicableForQuotation(formData.quotationType) && (
                  <>
                    <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                      <span className="text-slate-500 text-[10px] block font-medium">Taxable:</span>
                      <div className="text-xs font-bold text-slate-800 mt-0.5">{currencySymbol}{totals.taxableAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                    </div>
                    <div className="p-2.5 bg-sky-50 rounded-lg border border-sky-100">
                      <span className="text-sky-700 text-[10px] block font-medium">Tax Amount ({Number(formData.taxRate) || 0}%):</span>
                      <div className="text-xs font-bold text-sky-800 mt-0.5">{currencySymbol}{totals.taxAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                    </div>
                  </>
                )}
                <div className="p-2.5 bg-emerald-50 rounded-lg border border-emerald-100 col-span-2 md:col-span-1">
                  <span className="text-emerald-700 text-[10px] block font-medium">Grand Total:</span>
                  <div className="text-xs font-bold text-emerald-950 mt-0.5">
                    {currencySymbol}{totals.grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Section 4: Terms & Notes */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs space-y-4">
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider border-b border-slate-100 pb-2">
              4. Terms & Remarks
            </h4>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[
                {
                  key: 'paymentTerms',
                  label: 'Payment Terms',
                  placeholder: 'Payment terms...',
                  selectPlaceholder: '-- Choose Master Payment Term --',
                  list: paymentTermsList,
                },
                {
                  key: 'deliveryTerms',
                  label: 'Delivery Term',
                  placeholder: 'Delivery term...',
                  selectPlaceholder: '-- Choose Master Delivery Term --',
                  list: deliveryTermsList,
                },
                {
                  key: 'leadTimeTerms',
                  label: 'Lead Time',
                  placeholder: 'e.g. 3-4 Weeks...',
                  selectPlaceholder: '-- Choose Master Lead Time --',
                  list: leadTimeTermsList,
                },
              ].map((termCfg) => (
                <div key={termCfg.key}>
                  <div className="flex items-center justify-between mb-1">
                    <label className="form-label mb-0">{termCfg.label}</label>
                    {termCfg.list.length > 0 && (
                      <span className="text-[11px] text-blue-600 font-medium">
                        Terms Master ({termCfg.list.length} available)
                      </span>
                    )}
                  </div>
                  {termCfg.list.length > 0 && (
                    <Select
                      className="mb-1.5 text-xs bg-slate-50 border-slate-200"
                      value={findMatchingMasterTermValue(termCfg.list, formData[termCfg.key])}
                      onChange={(e) => {
                        if (e.target.value) {
                          setFormData({ ...formData, [termCfg.key]: e.target.value });
                        }
                      }}
                    >
                      <option value="">{termCfg.selectPlaceholder}</option>
                      {termCfg.list.map((t) => {
                        const displayVal = formatMasterTermValue(t);
                        return (
                          <option key={t._id} value={displayVal}>
                            {t.termName} {t.description ? `(${t.description})` : ''}
                          </option>
                        );
                      })}
                    </Select>
                  )}
                  <Input
                    type="text"
                    placeholder={termCfg.placeholder}
                    value={formData[termCfg.key]}
                    onChange={(e) => setFormData({ ...formData, [termCfg.key]: e.target.value })}
                  />
                </div>
              ))}

              <div>
                <label className="form-label">General Terms</label>
                <Input
                  type="text"
                  value={formData.generalTerms}
                  onChange={(e) => setFormData({ ...formData, generalTerms: e.target.value })}
                />
              </div>

              {isExportQuotation && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="form-label mb-0">Mode of Transport</label>
                    {transportModeTermsList.length > 0 && (
                      <span className="text-[11px] text-blue-600 font-medium">
                        Terms Master ({transportModeTermsList.length} available)
                      </span>
                    )}
                  </div>
                  <Select
                    value={selectedTransportValue}
                    onChange={(e) => {
                      const chosenVal = e.target.value;
                      if (!chosenVal) {
                        setFormData((prev) => ({
                          ...prev,
                          modeOfTransportTerm: '',
                          modeOfTransportCode: '',
                          modeOfTransportName: '',
                          modeOfTransport: '',
                        }));
                        return;
                      }
                      const matched = transportModeOptions.find((opt) => opt.value === chosenVal);
                      if (matched) {
                        setFormData((prev) => ({
                          ...prev,
                          modeOfTransportTerm: matched._id || '',
                          modeOfTransportCode: matched.termCode || '',
                          modeOfTransportName: matched.termName || '',
                          modeOfTransport: matched.termCode || '',
                        }));
                      }
                    }}
                  >
                    <option value="">-- Select Mode of Transport --</option>
                    {transportModeOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.termCode || opt.termName}
                        {opt.isInactive ? ' (Inactive)' : ''}
                      </option>
                    ))}
                  </Select>
                </div>
              )}

              <div>
                <label className="form-label">Remarks</label>
                <Input
                  type="text"
                  value={formData.remarks}
                  onChange={(e) => setFormData({ ...formData, remarks: e.target.value })}
                />
              </div>
            </div>
          </div>

          {/* Footer Actions */}
          <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
            <Button type="button" variant="secondary" onClick={onClose} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={submitting || (!isEdit && isRequirementAlreadyQuoted)}>
              {submitting ? 'Saving...' : isEdit ? 'Update Quotation' : 'Create Quotation'}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
};

export default QuotationFormModal;
