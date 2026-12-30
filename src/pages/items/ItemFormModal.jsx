import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  useCreateItemMutation,
  useCheckDuplicateItemMutation,
  useUpdateItemMutation,
  useGetNextItemCodeQuery,
  useGetItemSpecificationsQuery,
  useAssignItemSpecificationMutation,
  useUpdateItemSpecificationMutation,
  useUploadItemImageMutation,
  useRemoveItemImageMutation,
  useGetRawMaterialFormDataQuery,
  useGetMocsQuery,
  useCreateMocMutation,
  useGetRawMaterialCategorySpecificationsQuery,
  useCheckDuplicateRawMaterialMutation,
  useCreateRawMaterialMutation,
  useUploadRawMaterialImageMutation,
} from '../../features/products/productsApi';
import {
  useGetItemGroupsQuery,
  useGetItemCategoriesQuery,
  useGetCategorySpecificationsQuery,
  useGetUOMsQuery,
  useGetFilterGradesQuery,
  useGetFlangeDesignsQuery,
  useGetSpecificationsQuery,
  useLazyLookupFaceVelocityQuery,
} from '../../features/masterData/masterDataApi';
import { useGetBinsQuery } from '../../features/stores/storesApi';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import Alert from '../../components/ui/Alert';
import { FormField, Input, Select } from '../../components/ui/FormField';
import { calculateOuterFilterCfm } from '../../utils/filterCfmHelper';
import { formatItemCodeWithCategory } from '../../utils/itemListingFilters';
import {
  formatRawMaterialAmount,
} from '../../utils/rawMaterialPriceHelper';
import DrawingSelector from '../../components/drawing/DrawingSelector';
import DuplicateItemConfirmModal from '../../components/items/DuplicateItemConfirmModal';
import RawMaterialFieldsSection from './components/RawMaterialFieldsSection';
import RawMaterialPCatField from './components/RawMaterialPCatField';
import ItemImageUploadField from './components/ItemImageUploadField';
import {
  ChevronRight,
  ChevronDown,
  Layers,
  Sliders,
  CheckCircle2,
  Package,
  Wrench,
  X,
  Maximize2,
  Info,
  Box,
  Filter,
  Wind,
  Check,
  ArrowLeft,
  ArrowRight,
  Thermometer,
  ShieldCheck,
  FileText,
  Hash,
  AlertTriangle,
  Gauge,
  Lock,
  Unlock,
  RotateCcw,
  Disc,
} from 'lucide-react';

import {
  PRODUCT_TYPE_TO_ITEM_TYPE,
  FIXED_CATEGORY_CODES,
  ITEM_GROUP_CARDS,
  FILTER_TYPE_OPTIONS,
  FILTER_TYPE_MAP,
  normalizeFilterTypeValue,
  FILTER_CONSTRUCTION_OPTIONS,
  FILTER_CONSTRUCTION_MAP,
  ALLOWED_FILTER_CONSTRUCTIONS,
  CONSTRUCTION_BY_FILTER_TYPE,
  getConstructionOptionsForFilterType,
  determineCombinationStageConstructions,
  TEMPERATURE_RANGE_OPTIONS,
  findMatchingTemperatureOption,
  getBondingOptionsForTemperature,
  getGasketMocOptionsForTemperature,
  STANDARD_GASKET_MOC_OPTIONS,
  STANDARD_MOC_OPTIONS,
  isVariantCompatible,
  formatVariantOptionLabel,
  isPurchaserUser,
  normalizeMocInputValue,
  normalizeMocCompareKey,
  mergeRawMaterialMocOptions,
  hasRawMaterialCreateAccess,
  RAW_MATERIAL_PCAT_REQUIRED_MESSAGE,
  validateRawMaterialPCatFile,
  validateItemPerPurchaseUnit,
} from './components/itemFormConstants';

const createEmptyCombinationStage = (stageNumber) => ({
  stageNumber,
  filterGrade: '',
  selectedMicron: '',
  isGradeMicronLocked: false,
  filterGradeVariant: '',
  media: '',
  filterLength: '',
  filterWidth: '',
  filterDepth: '',
  faceVelocity: '',
  faceVelocityMaster: '',
  matchedFaceVelocityConfig: null,
  lookupAttempted: false,
  ambiguityError: '',
  isFetchingFv: false,
});

const ItemFormModal = ({
  item,
  isOpen,
  onClose,
  onSuccess,
  initialProductType = '',
  initialItemName = '',
  currentUser = undefined,
  isAdminUser = undefined,
  rawMaterialOnly = false,
  filterOnly = false,
  canManageMoc = undefined,
  onOpenAhuCatalog = null,
  onOpenFilterCatalog = null,
}) => {
  const isEditMode = !!item;
  const minStep = (isEditMode || rawMaterialOnly || filterOnly) ? 2 : 1;

  // Restrict purchasers in Add New Item -> Select Item Group to Raw Material only
  const isPurchaser = useMemo(() => {
    if (isAdminUser) return false;
    if (currentUser !== undefined) return isPurchaserUser(currentUser);
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const cachedUser = JSON.parse(window.localStorage.getItem('netfil_user') || 'null');
        return isPurchaserUser(cachedUser);
      } catch {
        return false;
      }
    }
    return false;
  }, [currentUser, isAdminUser, isOpen]);

  const canManageRawMaterialMoc = useMemo(() => {
    if (typeof canManageMoc === 'boolean') return canManageMoc;
    if (isAdminUser) return true;
    if (currentUser !== undefined) return hasRawMaterialCreateAccess(currentUser);
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const cachedUser = JSON.parse(window.localStorage.getItem('netfil_user') || 'null');
        if (cachedUser) return hasRawMaterialCreateAccess(cachedUser);
      } catch {
        return false;
      }
    }
    return Boolean(rawMaterialOnly);
  }, [canManageMoc, isAdminUser, currentUser, rawMaterialOnly, isOpen]);

  // Exact Four-Step Workflow Sequence:
  // Step 1: Item Group
  // Step 2: Item Details
  // Step 3: Filter Config (or Configuration / Specifications for non-filter)
  // Step 4: Review & Save
  const [currentStep, setCurrentStep] = useState(minStep);

  // Filter Type ('NORMAL' | 'CARTRIDGE' | 'COMBINATION') & Construction Type ('BOX' | 'FLANGE' | 'DIN' | 'LUG')
  const [selectedFilterType, setSelectedFilterType] = useState(() =>
    item ? normalizeFilterTypeValue(item.filterType, item.constructionType, item.combinationStages) : 'NORMAL'
  );

  // Selected Construction Type for Step 3.3 ('BOX' | 'FLANGE' | 'DIN' | 'LUG' | '')
  const [filterType, setFilterType] = useState(() => {
    const rawConst = String(item?.constructionType || '').toUpperCase();
    if (ALLOWED_FILTER_CONSTRUCTIONS.includes(rawConst)) return rawConst;
    const rawFt = String(item?.filterType || '').toUpperCase();
    if (ALLOWED_FILTER_CONSTRUCTIONS.includes(rawFt)) return rawFt;
    return '';
  });

  const [combinationStages, setCombinationStages] = useState([
    createEmptyCombinationStage(1),
    createEmptyCombinationStage(2),
  ]);
  const comboLookupRefs = useRef([0, 0]);

  const [selectedItemGroupId, setSelectedItemGroupId] = useState('');
  const [selectedMicron, setSelectedMicron] = useState('');
  const [isGradeMicronLocked, setIsGradeMicronLocked] = useState(false);
  const [selectedTempRangeId, setSelectedTempRangeId] = useState('');
  const [isMocManuallySelected, setIsMocManuallySelected] = useState(false);
  const [showAdvancedDetails, setShowAdvancedDetails] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imageError, setImageError] = useState('');
  const [pendingPCatFile, setPendingPCatFile] = useState(null);
  const [pendingPCatPreviewUrl, setPendingPCatPreviewUrl] = useState('');
  const [pCatError, setPCatError] = useState('');
  const [previewImageModalOpen, setPreviewImageModalOpen] = useState(false);
  const fileInputRef = useRef(null);
  const pCatFileInputRef = useRef(null);

  const [formData, setFormData] = useState({
    itemCode: 'AUTO',
    itemName: initialItemName || '',
    itemGroup: '',
    itemCategory: '',
    inventoryUom: '',
    purchaseUom: '',
    salesUom: '',
    itemPerPurchaseUnit: 1,
    itemPerSalesUnit: 1,
    hsnCode: '',
    reorderLevel: 0,
    reorderQty: 0,
    minInventory: 0,
    maxInventory: 0,
    leadTimeDays: 0,
    defaultBin: '',
    description: '',
    ratePerUnit: '',
    itemType: PRODUCT_TYPE_TO_ITEM_TYPE[initialProductType] || 'raw_material',
    productType: initialProductType || '',
    filterGrade: '',
    filterGradeVariant: '',
    drawing: '',
    drawingSnapshot: null,
    status: 'active',
    // Technical Filter Fields
    filterType: '',
    imageUrl: '',
    imagePublicId: '',
    pCatUrl: '',
    pCatPublicId: '',
    pCatFileName: '',
    pCatMimeType: '',
    pCatFileSize: null,
    pCatUploadedAt: null,
    constructionType: '',
    moc: '',
    mocMaster: '',
    customMoc: '',
    flangeType: '',
    filterLength: '',
    filterWidth: '',
    filterDepth: '',
    outerDiameter: '',
    innerDiameter: '',
    cfm: '',
    faceVelocity: '',
    faceVelocityMaster: '',
    pleatsPerFeet: '',
    filtrationArea: '',
    temperatureRating: '',
    temperatureRange: '',
    gasketMoc: 'EPDM',
    customGasketMoc: '',
    bonding: '',
    noOfFolds: '',
    submittedPurchasePrice: '',
    submittedPurchaseCurrency: 'INR',
    submittedPurchasePriceUom: '',
    submittedPriceRemarks: '',
  });

  // Specification state: map of specId -> { value, isApply, isFix, isExisting }
  const [specsData, setSpecsData] = useState({});

  // RTK Query Master Data (standard Item Master mode vs isolated Raw Material mode)
  const useRawFormDataHook = useGetRawMaterialFormDataQuery || (() => ({ data: null, isLoading: false }));
  const useGetMocsHook = useGetMocsQuery || (() => ({ data: null, isLoading: false, isFetching: false, error: null, refetch: () => { } }));
  const useCreateMocHook = useCreateMocMutation || (() => [() => ({ unwrap: async () => ({}) }), { isLoading: false }]);
  const useRawCatSpecsHook = useGetRawMaterialCategorySpecificationsQuery || (() => ({ data: null }));
  const useRawCheckDupHook = useCheckDuplicateRawMaterialMutation || (() => [() => ({ unwrap: async () => ({}) })]);
  const useRawCreateHook = useCreateRawMaterialMutation || (() => [() => ({ unwrap: async () => ({}) })]);
  const useRawUploadImgHook = useUploadRawMaterialImageMutation || (() => [() => ({ unwrap: async () => ({}) })]);
  const useFlangeDesignsHook = useGetFlangeDesignsQuery || (() => ({ data: null, isLoading: false }));

  const { data: rawFormDataRes, isLoading: loadingRawFormData } = useRawFormDataHook(undefined, {
    skip: !isOpen || !rawMaterialOnly,
  });
  const {
    data: mocsRes,
    isLoading: loadingMocs,
    isFetching: fetchingMocs,
    error: mocsLoadError,
  } = useGetMocsHook(
    { status: 'active' },
    { skip: !isOpen || formData.productType !== 'RAW_ITEM' || !canManageRawMaterialMoc }
  );

  const { data: groupsRes, isLoading: loadingGroups } = useGetItemGroupsQuery(
    { typeFilter: 'MASTER', status: 'active' },
    { skip: !isOpen || rawMaterialOnly }
  );
  const { data: catsRes, isLoading: loadingCats } = useGetItemCategoriesQuery(
    { typeFilter: 'MASTER' },
    { skip: !isOpen || rawMaterialOnly }
  );
  const { data: uomsRes, isLoading: loadingUoms } = useGetUOMsQuery({}, { skip: !isOpen || rawMaterialOnly });
  const { data: binsRes, isLoading: loadingBins } = useGetBinsQuery({}, { skip: !isOpen || rawMaterialOnly });
  const { data: fgsRes, isLoading: loadingFgs } = useGetFilterGradesQuery({}, { skip: !isOpen || rawMaterialOnly });
  const { data: flangeDesignsRes, isLoading: loadingFlangeDesigns } = useFlangeDesignsHook(
    { status: 'active' },
    { skip: !isOpen || rawMaterialOnly || formData.productType !== 'FILTER' }
  );
  const { data: allSpecsRes } = useGetSpecificationsQuery({}, { skip: !isOpen || rawMaterialOnly });

  // Dynamic next Item Code preview based on Filter Type
  const { data: nextCodeRes, isFetching: isFetchingNextCode } = useGetNextItemCodeQuery(
    { filterType: formData.productType === 'FILTER' ? filterType : '' },
    { skip: !isOpen || isEditMode || rawMaterialOnly || (formData.productType === 'FILTER' && !filterType) }
  );

  // Face Velocity Master dynamic lookup
  const [triggerLookupFaceVelocity, { isFetching: isFetchingFaceVelocity }] = useLazyLookupFaceVelocityQuery();
  const [matchedFaceVelocityConfig, setMatchedFaceVelocityConfig] = useState(null);
  const [faceVelocityLookupAttempted, setFaceVelocityLookupAttempted] = useState(false);
  const [faceVelocityAmbiguityError, setFaceVelocityAmbiguityError] = useState('');
  const lookupRequestIdRef = useRef(0);
  const [createdItemCode, setCreatedItemCode] = useState('');

  useEffect(() => {
    if (!isEditMode) {
      if (formData.productType === 'FILTER') {
        const cfg = FILTER_CONSTRUCTION_MAP[filterType];
        if (cfg) {
          const code = (nextCodeRes?.filterType === filterType && nextCodeRes?.nextItemCode)
            ? nextCodeRes.nextItemCode
            : cfg.defaultPreviewCode;
          setFormData((prev) => ({ ...prev, itemCode: code }));
        } else {
          setFormData((prev) => ({ ...prev, itemCode: 'AUTO' }));
        }
      } else if (formData.productType !== 'RAW_ITEM') {
        const previewCode = rawMaterialOnly ? rawFormDataRes?.nextItemCode : nextCodeRes?.nextItemCode;
        setFormData((prev) => ({ ...prev, itemCode: previewCode || 'AUTO' }));
      }
    }
  }, [filterType, formData.productType, nextCodeRes, rawFormDataRes, rawMaterialOnly, isEditMode]);

  const isNormalFilter = selectedFilterType === 'NORMAL';
  const isCartridge = selectedFilterType === 'CARTRIDGE';
  const isCombination = selectedFilterType === 'COMBINATION';
  const effectiveConstruction = (filterType || formData.constructionType || '').toUpperCase().trim();
  const isFlange = effectiveConstruction === 'FLANGE';
  const isBox = effectiveConstruction === 'BOX';
  const isDin = effectiveConstruction === 'DIN';
  const isLug = effectiveConstruction === 'LUG';
  const allowedConstructionOptions = useMemo(
    () => getConstructionOptionsForFilterType(selectedFilterType),
    [selectedFilterType]
  );

  // Resolve master temperature spec & configured UOM
  const tempSpec = useMemo(() => {
    const list = allSpecsRes?.specifications || [];
    return list.find((s) => {
      const code = (s.specificationCode || '').toUpperCase().trim();
      const name = (s.specificationName || '').toUpperCase().trim();
      return code.includes('TEMP') || name.includes('TEMPERATURE') || name.includes('OPERATING TEMP');
    });
  }, [allSpecsRes]);

  const tempUom = tempSpec?.unit?.uomCode || '°C';

  const isSystemCode = (code) => {
    if (!code) return false;
    const u = String(code).toUpperCase();
    return (
      u.startsWith('CAT-WO-') ||
      u === 'CAT-INV' ||
      u === 'CAT-OBOM' ||
      u.startsWith('GP-WO-') ||
      u === 'GP-INV' ||
      u === 'GP-OBOM'
    );
  };

  const itemGroups = useMemo(() => {
    const raw = rawMaterialOnly
      ? (rawFormDataRes?.itemGroups || [])
      : (groupsRes?.itemGroups || groupsRes?.groups || []);
    return Array.isArray(raw) ? raw.filter((g) => g.status === 'active' && !isSystemCode(g.groupCode)) : [];
  }, [groupsRes, rawFormDataRes, rawMaterialOnly]);

  const itemCategories = useMemo(() => {
    const raw = rawMaterialOnly
      ? (rawFormDataRes?.itemCategories || [])
      : (catsRes?.itemCategories || catsRes?.categories || []);
    const active = Array.isArray(raw) ? raw.filter((c) => c.status === 'active' && !isSystemCode(c.categoryCode)) : [];

    // Preserve historical inactive category only when editing an existing item that already uses it
    if (isEditMode && item?.itemCategory) {
      const existingCatObj = typeof item.itemCategory === 'object'
        ? item.itemCategory
        : (Array.isArray(raw) ? raw.find((c) => String(c._id) === String(item.itemCategory)) : null);
      const existingCatId = existingCatObj?._id || item.itemCategory;
      if (
        existingCatObj &&
        existingCatObj.status === 'inactive' &&
        !active.some((c) => String(c._id) === String(existingCatId))
      ) {
        return [...active, existingCatObj];
      }
    }

    return active;
  }, [catsRes, rawFormDataRes, rawMaterialOnly, isEditMode, item]);

  const selectedCategoryCode = useMemo(() => {
    const selectedCat = itemCategories.find((c) => String(c._id) === String(formData.itemCategory));
    return selectedCat?.categoryCode || item?.itemCategory?.categoryCode || '';
  }, [itemCategories, formData.itemCategory, item]);

  const rawAutoPreviewCode = useMemo(() => {
    const rawNextCode = rawMaterialOnly
      ? rawFormDataRes?.nextItemCode
      : nextCodeRes?.nextItemCode;
    return rawNextCode
      ? formatItemCodeWithCategory(rawNextCode, selectedCategoryCode)
      : '';
  }, [rawMaterialOnly, rawFormDataRes?.nextItemCode, nextCodeRes?.nextItemCode, selectedCategoryCode]);

  const displayItemCode = useMemo(() => {
    if (createdItemCode) return formatItemCodeWithCategory(createdItemCode, selectedCategoryCode);
    if (isEditMode) return formatItemCodeWithCategory(formData.itemCode, selectedCategoryCode) || '—';
    if (formData.productType === 'FILTER') {
      if (!filterType) return '';
      const cfg = FILTER_CONSTRUCTION_MAP[filterType];
      if (nextCodeRes?.filterType === filterType && nextCodeRes?.nextItemCode) {
        return nextCodeRes.nextItemCode;
      }
      if (isFetchingNextCode) {
        return cfg ? `Generating ${cfg.codePrefix}...` : 'Generating...';
      }
      return nextCodeRes?.nextItemCode || cfg?.defaultPreviewCode || 'AUTO';
    }
    if (formData.productType === 'RAW_ITEM') {
      const manualCode = String(formData.itemCode || '').trim().toUpperCase();
      if (manualCode && manualCode !== 'AUTO') {
        return manualCode;
      }
      return rawAutoPreviewCode || 'AUTO GENERATED';
    }
    return rawAutoPreviewCode || 'AUTO GENERATED';
  }, [createdItemCode, isEditMode, formData.itemCode, formData.productType, filterType, nextCodeRes, isFetchingNextCode, selectedCategoryCode, rawAutoPreviewCode]);

  const uoms = useMemo(() => {
    const raw = rawMaterialOnly ? (rawFormDataRes?.uoms || []) : (uomsRes?.uoms || []);
    return Array.isArray(raw) ? raw.filter((u) => u.status === 'active') : [];
  }, [uomsRes, rawFormDataRes, rawMaterialOnly]);

  const bins = useMemo(() => {
    const raw = rawMaterialOnly ? (rawFormDataRes?.bins || []) : (binsRes?.bins || []);
    return Array.isArray(raw) ? raw.filter((b) => b.status === 'active') : [];
  }, [binsRes, rawFormDataRes, rawMaterialOnly]);

  const filterGrades = useMemo(() => {
    const raw = fgsRes?.filterGrades || [];
    return Array.isArray(raw) ? raw.filter((f) => f.status === 'active') : [];
  }, [fgsRes]);

  const flangeDesigns = useMemo(() => {
    const raw = flangeDesignsRes?.flangeDesigns || flangeDesignsRes?.designs || [];
    return Array.isArray(raw)
      ? raw.filter((fd) => fd.status === 'active' && fd.constructionType === 'FLANGE' && fd.designCode !== 'BOX-001')
      : [];
  }, [flangeDesignsRes]);

  // Helper to extract micron rating from a FilterGrade document
  const getMicronForGrade = useCallback((fgId) => {
    if (!fgId) return '';
    const fg = filterGrades.find(f => String(f._id) === String(fgId));
    if (!fg || !Array.isArray(fg.variants)) return '';
    for (const v of fg.variants) {
      if (v.efficiency) {
        const m = v.efficiency.match(/@\s*([0-9.]+)\s*(?:micron|µm)/i) || v.efficiency.match(/([0-9.]+)\s*(?:micron|µm)/i);
        if (m && m[1]) return m[1];
      }
    }
    return '';
  }, [filterGrades]);

  // Extract all unique microns available across active filter grades
  const availableMicrons = useMemo(() => {
    const set = new Set();
    filterGrades.forEach(fg => {
      const m = getMicronForGrade(fg._id);
      if (m) set.add(m);
    });
    return Array.from(set).sort((a, b) => Number(b) - Number(a));
  }, [filterGrades, getMicronForGrade]);

  const loadingData = rawMaterialOnly
    ? loadingRawFormData
    : (loadingGroups || loadingCats || loadingUoms || loadingBins || loadingFgs);

  // RTK Query Mutations
  const [createItemMutation] = useCreateItemMutation();
  const [checkDuplicateItemMutation] = useCheckDuplicateItemMutation();
  const [updateItemMutation] = useUpdateItemMutation();
  const [uploadItemImageMutation] = useUploadItemImageMutation();
  const [removeItemImageMutation] = useRemoveItemImageMutation();
  const [assignItemSpecMutation] = useAssignItemSpecificationMutation();
  const [updateItemSpecMutation] = useUpdateItemSpecificationMutation();
  const [checkDuplicateRawMaterialMutation] = useRawCheckDupHook();
  const [createRawMaterialMutation] = useRawCreateHook();
  const [uploadRawMaterialImageMutation] = useRawUploadImgHook();
  const [createMocMutation, { isLoading: addingMoc }] = useCreateMocHook();

  const [newMocInput, setNewMocInput] = useState('');
  const [mocError, setMocError] = useState('');
  const [mocSuccess, setMocSuccess] = useState('');
  const [localAddedMocs, setLocalAddedMocs] = useState([]);

  const rawMaterialMocOptions = useMemo(() => {
    return mergeRawMaterialMocOptions(
      mocsRes?.mocs,
      rawFormDataRes?.mocs,
      localAddedMocs
    );
  }, [mocsRes, rawFormDataRes, localAddedMocs]);

  const selectedRawMaterialMocSelectValue = useMemo(() => {
    if (formData.mocMaster) return String(formData.mocMaster);
    if (!formData.moc) return '';
    const match = rawMaterialMocOptions.find(
      (m) => normalizeMocCompareKey(m.mocName) === normalizeMocCompareKey(formData.moc)
    );
    return match?._id ? String(match._id) : '__LEGACY__';
  }, [formData.mocMaster, formData.moc, rawMaterialMocOptions]);

  const [submitting, setSubmitting] = useState(false);
  const submitInFlightRef = useRef(false);
  const [duplicateCheckState, setDuplicateCheckState] = useState({
    open: false,
    duplicates: [],
    incomingSummary: null,
    pendingContext: null,
  });
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  // Category specifications via RTK Query
  const { data: stdCatSpecsRes } = useGetCategorySpecificationsQuery(formData.itemCategory, {
    skip: !formData.itemCategory || rawMaterialOnly,
  });
  const { data: rawCatSpecsRes } = useRawCatSpecsHook(formData.itemCategory, {
    skip: !formData.itemCategory || !rawMaterialOnly,
  });
  const catSpecsRes = rawMaterialOnly ? rawCatSpecsRes : stdCatSpecsRes;

  const categorySpecs = useMemo(() => {
    if (!catSpecsRes?.specifications || !Array.isArray(catSpecsRes.specifications)) return [];
    const specs = catSpecsRes.specifications
      .map((cs) => {
        if (!cs.specification) return null;
        return {
          ...cs.specification,
          isRequiredCategorySpec: !!cs.required,
          categoryDisplayOrder: cs.displayOrder ?? 0,
        };
      })
      .filter(Boolean);
    specs.sort((a, b) => a.categoryDisplayOrder - b.categoryDisplayOrder);
    return specs;
  }, [catSpecsRes]);

  // Item specifications via RTK Query (edit mode)
  const { data: itemSpecsData } = useGetItemSpecificationsQuery(item?._id, {
    skip: !item?._id || !isOpen,
  });

  useEffect(() => {
    if (itemSpecsData?.specifications && Array.isArray(itemSpecsData.specifications)) {
      const map = {};
      let specLength = '';
      let specWidth = '';
      let specDepth = '';

      itemSpecsData.specifications.forEach((s) => {
        const specId = s.specification?._id || s.specification;
        const code = (s.specification?.specificationCode || '').toUpperCase().trim();
        const name = (s.specification?.specificationName || '').toUpperCase().trim();
        if (code === 'SPEC-LENGTH-01' || name === 'LENGTH') specLength = s.value;
        if (code === 'SPEC-WIDTH-01' || name === 'WIDTH') specWidth = s.value;
        if (code === 'DEPTH' || name === 'DEPTH') specDepth = s.value;

        map[specId] = {
          value: s.value,
          isApply: s.isApply || false,
          isFix: s.isFix || false,
          isExisting: true,
        };
      });
      setSpecsData(map);

      setFormData((prev) => ({
        ...prev,
        filterLength: prev.filterLength !== '' ? prev.filterLength : (specLength || ''),
        filterWidth: prev.filterWidth !== '' ? prev.filterWidth : (specWidth || ''),
        filterDepth: prev.filterDepth !== '' ? prev.filterDepth : (specDepth || ''),
      }));
    }
  }, [itemSpecsData]);

  // Step 2 Requirement: Automatically select 'NOS' as default Inventory UOM for Filter items
  useEffect(() => {
    if (!isOpen) return;
    if (formData.productType === 'FILTER' && uoms.length > 0) {
      if (!formData.inventoryUom) {
        const nosUom = uoms.find((u) => (u.uomCode || '').toUpperCase() === 'NOS');
        if (nosUom) {
          setFormData((prev) => ({
            ...prev,
            inventoryUom: nosUom._id,
            purchaseUom: prev.purchaseUom || nosUom._id,
            salesUom: prev.salesUom || nosUom._id,
          }));
        }
      }
    }
  }, [formData.productType, uoms, formData.inventoryUom, isOpen]);

  // Initialize or reset form data
  useEffect(() => {
    if (item) {
        const pTypeForMoc = item.productType || (item.filterGrade ? 'FILTER' : 'RAW_ITEM');
        let initialMoc = item.mocMaster?.mocName || item.moc || '';
        if (pTypeForMoc === 'FILTER' && (initialMoc.toLowerCase() === 'aluminum' || initialMoc.toLowerCase() === 'aluminium')) {
          initialMoc = 'Aluminium';
        }
        if (initialMoc) {
          setIsMocManuallySelected(true);
        } else {
          setIsMocManuallySelected(false);
        }

        const resolvedFilterCategoryType = normalizeFilterTypeValue(
          item.filterType,
          item.constructionType,
          item.combinationStages
        );
        const itemConstTypeUpper = String(item.constructionType || '').toUpperCase();
        const itemLegacyFtUpper = String(item.filterType || '').toUpperCase();
        const resolvedConstruction = ALLOWED_FILTER_CONSTRUCTIONS.includes(itemConstTypeUpper)
          ? itemConstTypeUpper
          : ALLOWED_FILTER_CONSTRUCTIONS.includes(itemLegacyFtUpper)
            ? itemLegacyFtUpper
            : (resolvedFilterCategoryType === 'CARTRIDGE' ? 'DIN' : 'BOX');

        if (resolvedFilterCategoryType === 'COMBINATION' && Array.isArray(item.combinationStages) && item.combinationStages.length === 2) {
          setCombinationStages(
            item.combinationStages.map((st, idx) => {
              const fgId = st.filterGrade?._id || st.filterGrade || '';
              const fgMicron = st.micronRating || getMicronForGrade(fgId);
              const fvObj = st.faceVelocityMaster && typeof st.faceVelocityMaster === 'object' ? st.faceVelocityMaster : null;
              return {
                stageNumber: idx + 1,
                filterGrade: fgId,
                selectedMicron: fgMicron || '',
                isGradeMicronLocked: Boolean(fgId && fgMicron),
                filterGradeVariant: st.gradeVariant?.variantId || st.filterGradeVariant || '',
                media: st.media || '',
                filterLength: st.outerLength ?? st.filterLength ?? '',
                filterWidth: st.outerWidth ?? st.filterWidth ?? '',
                filterDepth: st.outerDepth ?? st.filterDepth ?? '',
                faceVelocity: st.faceVelocity ?? '',
                faceVelocityMaster: fvObj?._id || st.faceVelocityMaster || '',
                matchedFaceVelocityConfig: fvObj,
                lookupAttempted: false,
                ambiguityError: '',
                isFetchingFv: false,
              };
            })
          );
        } else {
          setCombinationStages([createEmptyCombinationStage(1), createEmptyCombinationStage(2)]);
        }

        const initGroupId = item.itemGroup?._id || item.itemGroup || item.itemCategory?.itemGroup?._id || item.itemCategory?.itemGroup || '';
        setSelectedItemGroupId(initGroupId);

        const m = item.micronRating || getMicronForGrade(item.filterGrade?._id || item.filterGrade);
        if (m) {
          setSelectedMicron(m);
          setIsGradeMicronLocked(true);
        } else if (item.filterGrade) {
          setIsGradeMicronLocked(true);
        } else {
          setIsGradeMicronLocked(false);
        }

        // Match temperature range if present
        const itemTemp = item.temperatureRange || item.temperatureRating;
        let matchedR = null;
        if (itemTemp) {
          matchedR = findMatchingTemperatureOption(itemTemp);
          if (matchedR) setSelectedTempRangeId(matchedR.id);
        }

        const initialGasket = String(item.gasketMoc || '').trim() || (matchedR ? matchedR.gasketMoc : 'EPDM');

        setFormData({
          itemCode: item.itemCode || '',
          itemName: item.itemName || '',
          itemGroup: initGroupId,
          itemCategory: item.itemCategory?._id || item.itemCategory || '',
          inventoryUom: item.inventoryUom?._id || item.inventoryUom || '',
          purchaseUom: item.purchaseUom?._id || item.purchaseUom || '',
          salesUom: item.salesUom?._id || item.salesUom || '',
          itemPerPurchaseUnit:
            item.itemPerPurchaseUnit !== undefined &&
            item.itemPerPurchaseUnit !== null &&
            Number(item.itemPerPurchaseUnit) > 0
              ? item.itemPerPurchaseUnit
              : 1,
          itemPerSalesUnit: item.itemPerSalesUnit !== undefined ? item.itemPerSalesUnit : 1,
          hsnCode: item.hsnCode || '',
          reorderLevel: item.reorderLevel || 0,
          reorderQty: item.reorderQty || 0,
          minInventory: item.minInventory || 0,
          maxInventory: item.maxInventory || 0,
          leadTimeDays: item.leadTimeDays || 0,
          defaultBin: item.defaultBin?._id || item.defaultBin || '',
          description: item.description || '',
          ratePerUnit:
            item.ratePerUnit !== null && item.ratePerUnit !== undefined
              ? item.ratePerUnit
              : '',
          itemType: item.itemType || PRODUCT_TYPE_TO_ITEM_TYPE[item.productType] || 'raw_material',
          productType: item.productType || (item.filterGrade ? 'FILTER' : 'RAW_ITEM'),
          filterGrade: item.filterGrade?._id || item.filterGrade || '',
          filterGradeVariant: item.gradeVariant?.variantId || item.filterGradeVariant || '',
          drawing: item.drawing?._id || item.drawing || '',
          drawingSnapshot: item.drawingSnapshot || null,
          status: item.status || 'active',
          filterType: resolvedFilterCategoryType,
          imageUrl: item.imageUrl || '',
          imagePublicId: item.imagePublicId || '',
          pCatUrl: item.pCatUrl || '',
          pCatPublicId: item.pCatPublicId || '',
          pCatFileName: item.pCatFileName || '',
          pCatMimeType: item.pCatMimeType || '',
          pCatFileSize: item.pCatFileSize ?? null,
          pCatUploadedAt: item.pCatUploadedAt || null,
          constructionType: resolvedConstruction,
          moc: initialMoc,
          mocMaster: item.mocMaster?._id || item.mocMaster || '',
          customMoc: '',
          flangeType: item.flangeType?._id || item.flangeType || '',
          filterLength: item.outerLength !== null && item.outerLength !== undefined ? item.outerLength : (item.overallLength ?? (item.filterLength !== null && item.filterLength !== undefined ? item.filterLength : '')),
          filterWidth: item.outerWidth !== null && item.outerWidth !== undefined ? item.outerWidth : (item.overallWidth ?? (item.filterWidth !== null && item.filterWidth !== undefined ? item.filterWidth : '')),
          filterDepth: item.outerDepth !== null && item.outerDepth !== undefined ? item.outerDepth : (item.overallDepth ?? (item.filterDepth !== null && item.filterDepth !== undefined ? item.filterDepth : '')),
          outerDiameter: item.outerDiameter !== null && item.outerDiameter !== undefined ? item.outerDiameter : '',
          innerDiameter: item.innerDiameter !== null && item.innerDiameter !== undefined ? item.innerDiameter : '',
          cfm: item.cfm !== null && item.cfm !== undefined ? item.cfm : '',
          faceVelocity: item.faceVelocity !== null && item.faceVelocity !== undefined ? item.faceVelocity : '',
          faceVelocityMaster: item.faceVelocityMaster?._id || item.faceVelocityMaster || '',
          pleatsPerFeet: item.pleatsPerFeet !== null && item.pleatsPerFeet !== undefined ? item.pleatsPerFeet : '',
          filtrationArea: item.filtrationArea !== null && item.filtrationArea !== undefined ? item.filtrationArea : '',
          temperatureRating: item.temperatureRange || (matchedR ? matchedR.rangeLabel : (item.temperatureRating || '')),
          temperatureRange: item.temperatureRange || (matchedR ? matchedR.rangeLabel : (typeof item.temperatureRating === 'string' ? item.temperatureRating : '')),
          gasketMoc: initialGasket,
          customGasketMoc: '',
          bonding: item.bonding || (matchedR ? matchedR.bondingValue : ''),
          noOfFolds: item.noOfFolds || item.filterGrade?.noOfFolds || '',
          submittedPurchasePrice: '',
          submittedPurchaseCurrency: item.pendingPurchaseCurrency || item.purchaseCurrency || 'INR',
          submittedPurchasePriceUom:
            item.pendingPurchasePriceUom?._id ||
            item.pendingPurchasePriceUom ||
            item.purchasePriceUom?._id ||
            item.purchasePriceUom ||
            '',
          submittedPriceRemarks: item.pendingPriceRemarks || '',
        });
        if (item.faceVelocityMaster && typeof item.faceVelocityMaster === 'object') {
          setMatchedFaceVelocityConfig(item.faceVelocityMaster);
        } else {
          setMatchedFaceVelocityConfig(null);
        }
        setFaceVelocityAmbiguityError('');
        setSelectedFilterType(resolvedFilterCategoryType);
        setFilterType(resolvedConstruction);
        setImageError('');
        setPendingPCatFile(null);
        setPCatError('');
        setCurrentStep(2);
      } else {
        const pType = rawMaterialOnly
          ? 'RAW_ITEM'
          : filterOnly
            ? 'FILTER'
            : (isPurchaser && initialProductType && initialProductType !== 'RAW_ITEM'
              ? ''
              : (initialProductType || ''));
        setSelectedItemGroupId('');
        setIsMocManuallySelected(false);
        setMatchedFaceVelocityConfig(null);
        setFaceVelocityLookupAttempted(false);
        setFaceVelocityAmbiguityError('');
        setFormData({
          itemCode: pType === 'RAW_ITEM' ? '' : 'AUTO',
          itemName: initialItemName || '',
          itemGroup: '',
          itemCategory: '',
          inventoryUom: '',
          purchaseUom: '',
          salesUom: '',
          itemPerPurchaseUnit: 1,
          itemPerSalesUnit: 1,
          hsnCode: '',
          reorderLevel: 0,
          reorderQty: 0,
          minInventory: 0,
          maxInventory: 0,
          leadTimeDays: 0,
          defaultBin: '',
          description: '',
          ratePerUnit: '',
          itemType: PRODUCT_TYPE_TO_ITEM_TYPE[pType] || (rawMaterialOnly ? 'raw_material' : 'finished_goods'),
          productType: pType,
          filterGrade: '',
          filterGradeVariant: '',
          drawing: '',
          drawingSnapshot: null,
          status: 'active',
          filterType: filterOnly ? 'NORMAL' : '',
          imageUrl: '',
          imagePublicId: '',
          pCatUrl: '',
          pCatPublicId: '',
          pCatFileName: '',
          pCatMimeType: '',
          pCatFileSize: null,
          pCatUploadedAt: null,
          constructionType: '',
          moc: '',
          mocMaster: '',
          customMoc: '',
          flangeType: '',
          filterLength: '',
          filterWidth: '',
          filterDepth: '',
          outerDiameter: '',
          innerDiameter: '',
          cfm: '',
          faceVelocity: '',
          faceVelocityMaster: '',
          pleatsPerFeet: '',
          filtrationArea: '',
          temperatureRating: '',
          temperatureRange: '',
          gasketMoc: 'EPDM',
          customGasketMoc: '',
          bonding: '',
          noOfFolds: '',
          submittedPurchasePrice: '',
          submittedPurchaseCurrency: 'INR',
          submittedPurchasePriceUom: '',
          submittedPriceRemarks: '',
        });
        setSelectedFilterType('NORMAL');
        setFilterType('');
        setCombinationStages([createEmptyCombinationStage(1), createEmptyCombinationStage(2)]);
        setImageError('');
        setPendingPCatFile(null);
        setPCatError('');
        setSpecsData({});
        setSelectedMicron('');
        setIsGradeMicronLocked(false);
        setSelectedTempRangeId('');
        setShowAdvancedDetails(false);
        setCurrentStep((rawMaterialOnly || filterOnly) ? 2 : 1);
      }

      setDuplicateCheckState({
        open: false,
        duplicates: [],
        incomingSummary: null,
        pendingContext: null,
      });
      setErrorMessage('');
      setSuccessMessage('');
      setCreatedItemCode('');
      setNewMocInput('');
      setMocError('');
      setMocSuccess('');
      setLocalAddedMocs([]);
      // Intentionally omit getMicronForGrade from dependencies so background filterGrades refetches never reset form edits
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [item, isOpen, initialProductType, initialItemName, rawMaterialOnly, isPurchaser]);

  // Populate micron once filterGrades load if editing an item whose micron was derived from its grade
  useEffect(() => {
    if (!isOpen || !formData.filterGrade || selectedMicron) return;
    const derived = getMicronForGrade(formData.filterGrade);
    if (derived) {
      setSelectedMicron(derived);
      setIsGradeMicronLocked(true);
    }
  }, [isOpen, formData.filterGrade, selectedMicron, getMicronForGrade]);

  // Sync selected Item Group on modal open or when itemGroups load
  useEffect(() => {
    if (itemGroups.length === 0 || !isOpen) return;

    if (item) {
      const initGrp = item.itemGroup?._id || item.itemGroup || item.itemCategory?.itemGroup?._id || item.itemCategory?.itemGroup;
      if (initGrp) {
        setSelectedItemGroupId(initGrp);
        return;
      }
      const pType = item.productType || (item.filterGrade ? 'FILTER' : 'RAW_ITEM');
      const matched = itemGroups.find((g) =>
        (g.applicableProductTypes || []).includes(pType) ||
        (g.groupName || '').toUpperCase() === (pType === 'RAW_ITEM' ? 'RAW' : pType)
      );
      if (matched) setSelectedItemGroupId(matched._id);
    } else if (formData.productType) {
      const pType = formData.productType;
      const matched = itemGroups.find((g) =>
        (g.applicableProductTypes || []).includes(pType) ||
        (g.groupName || '').toUpperCase() === (pType === 'RAW_ITEM' ? 'RAW' : pType)
      );
      if (matched && String(selectedItemGroupId) !== String(matched._id)) {
        setSelectedItemGroupId(matched._id);
        setFormData((prev) => ({ ...prev, itemGroup: matched._id }));
      }
    } else {
      setSelectedItemGroupId('');
    }
  }, [itemGroups, item, isOpen, formData.productType, selectedItemGroupId]);

  // Available categories: strictly filter by selected Item Group
  const availableCategories = useMemo(() => {
    let list = [...itemCategories];
    if (selectedItemGroupId) {
      list = list.filter((cat) => {
        const catGroupId = typeof cat.itemGroup === 'object' ? cat.itemGroup?._id : cat.itemGroup;
        if (catGroupId && String(catGroupId) === String(selectedItemGroupId)) return true;
        const selectedGroup = itemGroups.find((g) => String(g._id) === String(selectedItemGroupId));
        if (!catGroupId && selectedGroup) {
          const gNorm = (selectedGroup.groupName || selectedGroup.groupCode || '').toUpperCase();
          const cNorm = (cat.categoryName || cat.categoryCode || '').toUpperCase();
          return cNorm.includes(gNorm) || gNorm.includes(cNorm);
        }
        return false;
      });
    }

    return list.sort((a, b) => {
      const aFixed = FIXED_CATEGORY_CODES.indexOf(a.categoryCode?.toUpperCase());
      const bFixed = FIXED_CATEGORY_CODES.indexOf(b.categoryCode?.toUpperCase());
      if (aFixed !== -1 && bFixed !== -1) return aFixed - bFixed;
      if (aFixed !== -1) return -1;
      if (bFixed !== -1) return 1;
      return (a.categoryName || '').localeCompare(b.categoryName || '');
    });
  }, [itemCategories, selectedItemGroupId, itemGroups]);

  // Auto-match category based on selectedItemGroupId when creating a new item
  useEffect(() => {
    if (!isEditMode && availableCategories.length > 0 && !formData.itemCategory && selectedItemGroupId) {
      const matched = availableCategories[0];
      if (matched) {
        setFormData((prev) => ({
          ...prev,
          itemCategory: matched._id,
          itemGroup: selectedItemGroupId,
        }));
      }
    }
  }, [selectedItemGroupId, availableCategories, isEditMode, formData.itemCategory]);

  const isFilterCoreSpec = (spec) => {
    const code = (spec.specificationCode || '').toUpperCase().trim();
    const name = (spec.specificationName || '').toUpperCase().trim();
    return (
      code === 'SPEC-LENGTH-01' || name === 'LENGTH' ||
      code === 'SPEC-WIDTH-01' || name === 'WIDTH' ||
      code === 'DEPTH' || name === 'DEPTH' ||
      code === 'CFM' || name === 'CFM' || name.includes('AIRFLOW') ||
      code === 'FILTER GRADE' || name.includes('FILTER GRADE') || name === 'GRADE' ||
      code.includes('TEMP') || name.includes('TEMPERATURE') || name.includes('OPERATING TEMP') ||
      code.includes('BOX_CONST') || name.includes('BOX CONSTRUCTION') || name.includes('OVERALL BOX')
    );
  };

  // Divide specs into required vs optional
  const { requiredSpecs, optionalSpecs } = useMemo(() => {
    const isFilter = formData.productType === 'FILTER';
    const applicable = isFilter
      ? categorySpecs.filter((s) => !isFilterCoreSpec(s))
      : categorySpecs;

    return {
      requiredSpecs: applicable.filter((s) => s.isRequiredCategorySpec),
      optionalSpecs: applicable.filter((s) => !s.isRequiredCategorySpec),
    };
  }, [categorySpecs, formData.productType]);

  const availableMediaOptions = useMemo(() => {
    const mediaSet = new Set([
      'Synthetic Non Woven + HDPE',
      'Fire Retardant Glass Fiber',
      'Sub Micronic Fiber Glass',
      'Alu Mesh',
    ]);
    filterGrades.forEach((fg) => {
      if (Array.isArray(fg.variants)) {
        fg.variants.forEach((v) => {
          const m = String(v?.media || '').trim();
          if (m) mediaSet.add(m);
        });
      }
    });
    return Array.from(mediaSet).sort((a, b) => a.localeCompare(b));
  }, [filterGrades]);

  // Helper to resolve variant options for any grade & construction type
  const buildStageVariantOptions = useCallback(
    (gradeId, targetConstruction) => {
      if (!gradeId) return [];
      const fg = filterGrades.find((f) => String(f._id) === String(gradeId));
      if (!fg || !Array.isArray(fg.variants)) return [];
      const currentTemp = formData.temperatureRange || formData.temperatureRating || (
        selectedTempRangeId ? TEMPERATURE_RANGE_OPTIONS.find((r) => r.id === selectedTempRangeId)?.rangeLabel : ''
      );
      return fg.variants
        .filter((v) =>
          isVariantCompatible(v, {
            constructionType: targetConstruction,
            temperatureRange: currentTemp,
            temperatureRating: formData.temperatureRating,
            allVariants: fg.variants,
          })
        )
        .map((v) => {
          const classVal = v.filterClass || v.class || 'Std';
          const typeVal = v.filterType || v.mountingType || targetConstruction || 'Std';
          const tempVal = v.temperature || v.tempRating || 'Std Temp';
          const mediaVal = v.media || v.mediaType || 'Std Media';
          const key = v._id ? String(v._id) : `${classVal}||${typeVal}||${tempVal}||${mediaVal}`;
          return { key, label: formatVariantOptionLabel(v), variant: v };
        });
    },
    [filterGrades, formData.temperatureRange, formData.temperatureRating, selectedTempRangeId]
  );

  // Two-stage Combination calculations:
  // - If COMBINATION + BOX -> both stages use BOX construction
  // - If COMBINATION + FLANGE -> higher Filter Grade (finer/smaller micron) uses FLANGE (-60 mm),
  //   lower Filter Grade (larger micron) uses BOX (Inner = Outer)
  const combinationComputed = useMemo(() => {
    if (!isCombination) {
      return {
        primaryIndex: 0,
        stages: [null, null],
        validationError: '',
        summaryOuter: '—',
        summaryInner: '—',
        combinedMicron: '',
        combinedMedia: '',
      };
    }

    const s0 = combinationStages[0] || createEmptyCombinationStage(1);
    const s1 = combinationStages[1] || createEmptyCombinationStage(2);
    const fgDoc0 = s0.filterGrade ? filterGrades.find((f) => String(f._id) === String(s0.filterGrade)) || null : null;
    const fgDoc1 = s1.filterGrade ? filterGrades.find((f) => String(f._id) === String(s1.filterGrade)) || null : null;

    const { stageConstructions, primaryIndex } = determineCombinationStageConstructions(
      isFlange ? 'FLANGE' : 'BOX',
      { gradeDoc: fgDoc0, micron: s0.selectedMicron, variantId: s0.filterGradeVariant },
      { gradeDoc: fgDoc1, micron: s1.selectedMicron, variantId: s1.filterGradeVariant }
    );

    const computedStages = [s0, s1].map((st, idx) => {
      const stageConst = stageConstructions[idx];
      const stageIsFlange = stageConst === 'FLANGE';
      const rawL = Number(st.filterLength);
      const rawW = Number(st.filterWidth);
      const rawD = Number(st.filterDepth);
      const hasL = Number.isFinite(rawL) && rawL > 0;
      const hasW = Number.isFinite(rawW) && rawW > 0;
      const hasD = Number.isFinite(rawD) && rawD > 0;

      let stageErr = '';
      if (stageIsFlange) {
        if ((hasL && rawL <= 60) || (hasW && rawW <= 60)) {
          stageErr = `Stage ${idx + 1} (${stageConst}): Length and Breadth must be greater than 60 mm to allow for 30 mm flange on each side.`;
        }
      }

      const innerL = (!stageErr && hasL) ? (stageIsFlange ? rawL - 60 : rawL) : null;
      const innerW = (!stageErr && hasW) ? (stageIsFlange ? rawW - 60 : rawW) : null;
      const innerD = hasD ? rawD : null;

      const fvVal = Number(st.faceVelocity);
      const cfm = (st.matchedFaceVelocityConfig && st.faceVelocityMaster && hasL && hasW && Number.isFinite(fvVal) && fvVal > 0)
        ? calculateOuterFilterCfm(rawW, rawL, fvVal, 'mm')
        : null;

      const fgDoc = idx === 0 ? fgDoc0 : fgDoc1;
      const varOpts = buildStageVariantOptions(st.filterGrade, stageConst);
      const matchedVarObj = varOpts.find((vo) => vo.key === st.filterGradeVariant)?.variant || null;

      return {
        ...st,
        stageConst,
        stageIsFlange,
        outerLength: hasL ? rawL : null,
        outerWidth: hasW ? rawW : null,
        outerDepth: hasD ? rawD : null,
        innerLength: innerL,
        innerWidth: innerW,
        innerDepth: innerD,
        summaryOuter: (hasL && hasW && hasD) ? `${rawL} × ${rawW} × ${rawD} mm` : '—',
        summaryInner: (innerL && innerW && innerD) ? `${innerL} × ${innerW} × ${innerD} mm` : '—',
        cfm,
        fgDoc,
        variantOptions: varOpts,
        selectedVariantObj: matchedVarObj,
        validationError: stageErr,
      };
    });

    const firstErr = computedStages[0].validationError || computedStages[1].validationError || '';
    const cs0 = computedStages[0];
    const cs1 = computedStages[1];
    const summaryOuter = (cs0.summaryOuter !== '—' && cs1.summaryOuter !== '—')
      ? `S1: ${cs0.summaryOuter} (${cs0.stageConst}) + S2: ${cs1.summaryOuter} (${cs1.stageConst})`
      : '—';
    const summaryInner = (cs0.summaryInner !== '—' && cs1.summaryInner !== '—')
      ? `S1: ${cs0.summaryInner} + S2: ${cs1.summaryInner}`
      : '—';
    const combinedMicron = [cs0.selectedMicron, cs1.selectedMicron].filter(Boolean).join('+');
    const combinedMedia = [String(cs0.media || '').trim(), String(cs1.media || '').trim()].filter(Boolean).join(' + ');

    return {
      primaryIndex,
      stages: computedStages,
      validationError: firstErr,
      summaryOuter,
      summaryInner,
      combinedMicron,
      combinedMedia,
    };
  }, [isCombination, combinationStages, isFlange, filterGrades, buildStageVariantOptions]);

  // Automatic calculation of inner/outer dimensions for NORMAL and CARTRIDGE filters
  // FLANGE: Inner Length = Outer Length - 60mm, Inner Width = Outer Width - 60mm, Inner Depth = Outer Depth
  // BOX / COMBINATION: Inner Dimensions = Outer Dimensions
  // CARTRIDGE: Cylindrical (Outer Diameter, Inner / Core Diameter, Length / Height)
  const calculatedInnerDimensions = useMemo(() => {
    const rawL = Number(formData.filterLength);
    const rawW = Number(formData.filterWidth);
    const rawD = Number(formData.filterDepth);
    const rawOD = Number(formData.outerDiameter);
    const rawID = Number(formData.innerDiameter);
    const hasL = Number.isFinite(rawL) && rawL > 0;
    const hasW = Number.isFinite(rawW) && rawW > 0;
    const hasD = Number.isFinite(rawD) && rawD > 0;
    const hasOD = Number.isFinite(rawOD) && rawOD > 0;
    const hasID = Number.isFinite(rawID) && rawID > 0;

    const effConstruction = (filterType || formData.constructionType || formData.filterType || '').toUpperCase().trim();
    const isFlange = effConstruction === 'FLANGE';
    const isBox = effConstruction === 'BOX';
    const isCartridge = selectedFilterType === 'CARTRIDGE' || effConstruction === 'CARTRIDGE' || effConstruction === 'DIN' || effConstruction === 'LUG';
    const isCombination = selectedFilterType === 'COMBINATION' || effConstruction === 'COMBINATION';

    if (isCartridge) {
      let validationError = '';
      if (hasOD && hasID && rawID >= rawOD) {
        validationError = 'Inner Diameter / Core Diameter must be less than Outer Diameter.';
      }
      const isInvalid = Boolean(validationError);
      const summaryOuter = (hasOD && hasID && hasL) ? `OD ${rawOD} × ID ${rawID} × L ${rawL} mm` : '—';
      return {
        outerDiameter: hasOD ? rawOD : null,
        innerDiameter: hasID ? rawID : null,
        outerLength: hasL ? rawL : null,
        outerWidth: null,
        outerDepth: null,
        innerLength: hasL ? rawL : null,
        innerWidth: null,
        innerDepth: null,
        overallLength: hasL ? rawL : null,
        overallWidth: null,
        overallDepth: null,
        hasInnerDimensions: false,
        displayInnerL: hasL ? `${rawL} mm` : '—',
        displayInnerW: '—',
        displayInnerD: '—',
        summaryInner: '—',
        summaryOuter,
        summary: summaryOuter,
        validationError,
        isInvalid,
        isFlange: false,
        isBox: false,
        isCartridge: true,
        isCombination: false,
      };
    }

    let innerL = null;
    let innerW = null;
    let innerD = hasD ? rawD : null;
    let validationError = '';

    if (isFlange) {
      if (hasL) {
        if (rawL <= 60) {
          validationError = 'Outer Length must be greater than 60 mm for FLANGE construction to allow for 30 mm flange on each side';
          innerL = null;
        } else {
          innerL = rawL - 60;
        }
      }
      if (hasW) {
        if (rawW <= 60) {
          validationError = validationError
            ? 'Outer Length and Outer Width must be greater than 60 mm for FLANGE construction to allow for 30 mm flange on each side'
            : 'Outer Width must be greater than 60 mm for FLANGE construction to allow for 30 mm flange on each side';
          innerW = null;
        } else {
          innerW = rawW - 60;
        }
      }
    } else {
      // BOX or COMBINATION
      if (hasL) innerL = rawL;
      if (hasW) innerW = rawW;
    }

    const overallL = hasL ? rawL : null;
    const overallW = hasW ? rawW : null;
    const overallD = hasD ? rawD : null;

    const isInvalid = Boolean(validationError) || (isFlange && ((hasL && rawL <= 60) || (hasW && rawW <= 60)));

    return {
      outerDiameter: null,
      innerDiameter: null,
      outerLength: overallL,
      outerWidth: overallW,
      outerDepth: overallD,
      innerLength: isInvalid ? null : innerL,
      innerWidth: isInvalid ? null : innerW,
      innerDepth: innerD,
      overallLength: overallL,
      overallWidth: overallW,
      overallDepth: overallD,
      hasInnerDimensions: !isInvalid && innerL !== null && innerW !== null && innerD !== null && innerL > 0 && innerW > 0,
      displayInnerL: (!isInvalid && innerL !== null && innerL > 0) ? `${innerL} mm` : '—',
      displayInnerW: (!isInvalid && innerW !== null && innerW > 0) ? `${innerW} mm` : '—',
      displayInnerD: innerD !== null ? `${innerD} mm` : '—',
      summaryInner: (!isInvalid && innerL !== null && innerW !== null && innerD !== null && innerL > 0 && innerW > 0)
        ? `${innerL} × ${innerW} × ${innerD} mm`
        : '—',
      summaryOuter: (hasL && hasW && hasD) ? `${rawL} × ${rawW} × ${rawD} mm` : '—',
      summary: (hasL && hasW && hasD) ? `${rawL} × ${rawW} × ${rawD} mm` : '—',
      validationError,
      isInvalid,
      isFlange,
      isBox,
      isCartridge: false,
      isCombination,
    };
  }, [formData.filterLength, formData.filterWidth, formData.filterDepth, formData.outerDiameter, formData.innerDiameter, filterType, formData.constructionType, formData.filterType, selectedFilterType]);

  // Alias for backwards compatibility
  const calculatedOverallDimensions = calculatedInnerDimensions;

  // Calculated CFM:
  // - BOX, FLANGE, COMBINATION: strictly from OUTER dimensions rounded to nearest 10
  // - CARTRIDGE: manual CFM (if provided)
  const calculatedCfm = useMemo(() => {
    if (isCartridge) {
      const manualCfm = Number(formData.cfm);
      return Number.isFinite(manualCfm) && manualCfm > 0 ? manualCfm : null;
    }
    if (!matchedFaceVelocityConfig || !formData.faceVelocityMaster) {
      return null;
    }
    const outerL = calculatedInnerDimensions.outerLength;
    const outerW = calculatedInnerDimensions.outerWidth;
    const fv = Number(formData.faceVelocity);
    if (!Number.isFinite(outerL) || outerL <= 0 || !Number.isFinite(outerW) || outerW <= 0 || !Number.isFinite(fv) || fv <= 0) {
      return null;
    }
    return calculateOuterFilterCfm(outerW, outerL, fv, 'mm');
  }, [isCartridge, formData.cfm, matchedFaceVelocityConfig, formData.faceVelocityMaster, calculatedInnerDimensions.outerLength, calculatedInnerDimensions.outerWidth, formData.faceVelocity]);

  // Selected Filter Grade Object
  const selectedFg = useMemo(() => {
    if (!formData.filterGrade) return null;
    return filterGrades.find((fg) => String(fg._id) === String(formData.filterGrade));
  }, [formData.filterGrade, filterGrades]);

  // Filter Grade Variant options:
  // Dynamically filtered to ONLY compatible Technical Variants based on:
  // 1. Selected Filter Grade
  // 2. Selected Operating Temperature Range
  // 3. Selected Filter Construction Type (BOX or FLANGE)
  const variantOptions = useMemo(() => {
    if (!selectedFg || !Array.isArray(selectedFg.variants)) return [];

    const currentConstruction = filterType || formData.constructionType || '';
    const currentTemp = formData.temperatureRange || formData.temperatureRating || (
      selectedTempRangeId ? TEMPERATURE_RANGE_OPTIONS.find(r => r.id === selectedTempRangeId)?.rangeLabel : ''
    );

    return selectedFg.variants
      .filter((v) => isVariantCompatible(v, {
        filterType: currentConstruction,
        constructionType: currentConstruction,
        temperatureRange: currentTemp,
        temperatureRating: formData.temperatureRating,
        allVariants: selectedFg.variants,
      }))
      .map((v) => {
        const classVal = v.filterClass || v.class || 'Std';
        const typeVal = v.filterType || v.mountingType || (currentConstruction || 'Std');
        const tempVal = v.temperature || v.tempRating || 'Std Temp';
        const mediaVal = v.media || v.mediaType || 'Std Media';
        const key = v._id ? String(v._id) : `${classVal}||${typeVal}||${tempVal}||${mediaVal}`;
        const label = formatVariantOptionLabel(v);
        return { key, label, variant: v };
      });
  }, [selectedFg, filterType, formData.constructionType, formData.temperatureRange, formData.temperatureRating, selectedTempRangeId]);

  const selectedVariantObj = useMemo(() => {
    if (!selectedFg || !Array.isArray(selectedFg.variants) || !formData.filterGradeVariant) return null;
    const match = variantOptions.find((vo) => vo.key === formData.filterGradeVariant);
    if (match) return match.variant;
    return selectedFg.variants.find((v) => {
      if (v._id && String(v._id) === String(formData.filterGradeVariant)) return true;
      const classVal = v.filterClass || v.class || 'Std';
      const typeVal = v.filterType || v.mountingType || (filterType || 'Std');
      const tempVal = v.temperature || v.tempRating || 'Std Temp';
      const mediaVal = v.media || v.mediaType || 'Std Media';
      const key = v._id ? String(v._id) : `${classVal}||${typeVal}||${tempVal}||${mediaVal}`;
      return key === formData.filterGradeVariant;
    }) || null;
  }, [selectedFg, variantOptions, formData.filterGradeVariant, filterType]);

  // Revalidation & Invalidation Effect:
  // When any dependency (Grade, Temperature, Construction Type) changes,
  // verify if currently selected variant is still compatible.
  // If it is no longer compatible, CLEAR it immediately.
  // NEVER automatically select the first available variant.
  useEffect(() => {
    if (formData.filterGradeVariant) {
      const isStillCompatible = variantOptions.some((vo) => vo.key === formData.filterGradeVariant);
      if (!isStillCompatible) {
        setFormData((prev) => ({
          ...prev,
          filterGradeVariant: '',
          noOfFolds: ''
        }));
      }
    } else if (!selectedFg) {
      if (formData.filterGradeVariant || formData.noOfFolds) {
        setFormData((prev) => ({
          ...prev,
          filterGradeVariant: '',
          noOfFolds: ''
        }));
      }
    }
  }, [variantOptions, formData.filterGradeVariant, selectedFg]);

  // Revalidation for COMBINATION stages when stage construction or temperature invalidates selected stage variant
  useEffect(() => {
    if (!isCombination) return;
    let changed = false;
    const nextStages = combinationStages.map((st, idx) => {
      const compStage = combinationComputed.stages[idx];
      if (st.filterGradeVariant && compStage && !compStage.variantOptions.some((vo) => vo.key === st.filterGradeVariant)) {
        changed = true;
        return { ...st, filterGradeVariant: '' };
      }
      return st;
    });
    if (changed) {
      setCombinationStages(nextStages);
    }
  }, [isCombination, combinationComputed.stages, combinationStages]);

  // Dynamic Face Velocity Master Lookup for COMBINATION Stage 1 & Stage 2 independently
  useEffect(() => {
    if (formData.productType !== 'FILTER' || !isCombination) return;

    [0, 1].forEach((stageIdx) => {
      const st = combinationStages[stageIdx];
      const gradeId = st?.filterGrade;
      const d = Number(st?.filterDepth);
      if (gradeId && !isNaN(d) && d > 0) {
        const reqId = ++comboLookupRefs.current[stageIdx];
        setCombinationStages((prev) =>
          prev.map((itemSt, i) =>
            i === stageIdx
              ? { ...itemSt, isFetchingFv: true, ambiguityError: '', matchedFaceVelocityConfig: null, faceVelocity: '', faceVelocityMaster: '' }
              : itemSt
          )
        );
        triggerLookupFaceVelocity({ filterGrade: gradeId, depth: d })
          .unwrap()
          .then((res) => {
            if (reqId !== comboLookupRefs.current[stageIdx]) return;
            setCombinationStages((prev) =>
              prev.map((itemSt, i) => {
                if (i !== stageIdx) return itemSt;
                if (res?.ambiguous) {
                  return {
                    ...itemSt,
                    isFetchingFv: false,
                    lookupAttempted: true,
                    ambiguityError: res.message || 'Multiple overlapping Face Velocity Master ranges found.',
                    matchedFaceVelocityConfig: null,
                    faceVelocity: '',
                    faceVelocityMaster: '',
                  };
                }
                if (res?.matched && res?.configuration) {
                  return {
                    ...itemSt,
                    isFetchingFv: false,
                    lookupAttempted: true,
                    ambiguityError: '',
                    matchedFaceVelocityConfig: res.configuration,
                    faceVelocity: res.configuration.faceVelocity,
                    faceVelocityMaster: res.configuration._id,
                  };
                }
                return {
                  ...itemSt,
                  isFetchingFv: false,
                  lookupAttempted: true,
                  ambiguityError: '',
                  matchedFaceVelocityConfig: null,
                  faceVelocity: '',
                  faceVelocityMaster: '',
                };
              })
            );
          })
          .catch((err) => {
            if (reqId !== comboLookupRefs.current[stageIdx]) return;
            const errMsg = err?.data?.message || err?.message || '';
            setCombinationStages((prev) =>
              prev.map((itemSt, i) =>
                i === stageIdx
                  ? {
                      ...itemSt,
                      isFetchingFv: false,
                      lookupAttempted: true,
                      ambiguityError: errMsg.toLowerCase().includes('multiple matching') ? errMsg : '',
                      matchedFaceVelocityConfig: null,
                      faceVelocity: '',
                      faceVelocityMaster: '',
                    }
                  : itemSt
              )
            );
          });
      } else {
        comboLookupRefs.current[stageIdx]++;
        setCombinationStages((prev) =>
          prev.map((itemSt, i) =>
            i === stageIdx && (itemSt.matchedFaceVelocityConfig || itemSt.faceVelocity || itemSt.ambiguityError || itemSt.lookupAttempted || itemSt.isFetchingFv)
              ? {
                  ...itemSt,
                  isFetchingFv: false,
                  lookupAttempted: false,
                  ambiguityError: '',
                  matchedFaceVelocityConfig: null,
                  faceVelocity: '',
                  faceVelocityMaster: '',
                }
              : itemSt
          )
        );
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    formData.productType,
    isCombination,
    combinationStages[0]?.filterGrade,
    combinationStages[0]?.filterDepth,
    combinationStages[1]?.filterGrade,
    combinationStages[1]?.filterDepth,
    triggerLookupFaceVelocity,
  ]);

  // Dynamic Face Velocity Master Lookup (NORMAL & CARTRIDGE filters):
  // - NORMAL (BOX / FLANGE): query by filterGrade and filterDepth
  // - CARTRIDGE (DIN / LUG): query by filterGrade and filterLength (Length / Height), optional where applicable
  useEffect(() => {
    if (formData.productType !== 'FILTER' || isCombination) return;

    const gradeId = formData.filterGrade;
    const d = isCartridge ? Number(formData.filterLength) : Number(formData.filterDepth);

    if (gradeId && !isNaN(d) && d > 0) {
      const reqId = ++lookupRequestIdRef.current;

      // Immediately clear stale/previous values while new request is in flight (preserve manual Cartridge velocity if no master was set)
      setMatchedFaceVelocityConfig(null);
      setFaceVelocityAmbiguityError('');
      setFormData((prev) => ({
        ...prev,
        faceVelocity: (isCartridge && !prev.faceVelocityMaster) ? prev.faceVelocity : '',
        pleatsPerFeet: '',
        filtrationArea: '',
        faceVelocityMaster: '',
      }));

      triggerLookupFaceVelocity({
        filterGrade: gradeId,
        depth: d,
      })
        .unwrap()
        .then((res) => {
          if (reqId !== lookupRequestIdRef.current) return;
          setFaceVelocityLookupAttempted(true);
          if (res?.ambiguous) {
            setFaceVelocityAmbiguityError(res.message || 'Multiple matching Face Velocity Master configurations found for the selected Filter Grade and depth. Please resolve overlapping ranges in Face Velocity Master.');
            setMatchedFaceVelocityConfig(null);
            setFormData((prev) => ({
              ...prev,
              faceVelocity: '',
              pleatsPerFeet: '',
              filtrationArea: '',
              faceVelocityMaster: '',
            }));
          } else if (res?.matched && res?.configuration) {
            setFaceVelocityAmbiguityError('');
            setMatchedFaceVelocityConfig(res.configuration);
            setFormData((prev) => ({
              ...prev,
              faceVelocity: res.configuration.faceVelocity,
              faceVelocityMaster: res.configuration._id,
            }));
          } else {
            setFaceVelocityAmbiguityError('');
            setMatchedFaceVelocityConfig(null);
            setFormData((prev) => ({
              ...prev,
              faceVelocity: (isCartridge && !prev.faceVelocityMaster) ? prev.faceVelocity : '',
              pleatsPerFeet: '',
              filtrationArea: '',
              faceVelocityMaster: '',
            }));
          }
        })
        .catch((err) => {
          if (reqId !== lookupRequestIdRef.current) return;
          console.warn('Face Velocity lookup error:', err);
          setFaceVelocityLookupAttempted(true);
          const errMsg = err?.data?.message || err?.message || '';
          if (err?.data?.ambiguous || errMsg.toLowerCase().includes('multiple matching')) {
            setFaceVelocityAmbiguityError(errMsg || 'Multiple matching Face Velocity Master configurations found for the selected Filter Grade and depth. Please resolve overlapping ranges in Face Velocity Master.');
          } else {
            setFaceVelocityAmbiguityError('');
          }
          setMatchedFaceVelocityConfig(null);
          setFormData((prev) => ({
            ...prev,
            faceVelocity: (isCartridge && !prev.faceVelocityMaster) ? prev.faceVelocity : '',
            pleatsPerFeet: '',
            filtrationArea: '',
            faceVelocityMaster: '',
          }));
        });
    } else {
      lookupRequestIdRef.current++;
      setMatchedFaceVelocityConfig(null);
      setFaceVelocityLookupAttempted(false);
      setFaceVelocityAmbiguityError('');
      setFormData((prev) => ({
        ...prev,
        faceVelocity: (isCartridge && !prev.faceVelocityMaster) ? prev.faceVelocity : '',
        pleatsPerFeet: '',
        filtrationArea: '',
        faceVelocityMaster: '',
      }));
    }
  }, [
    formData.productType,
    formData.filterGrade,
    formData.filterDepth,
    formData.filterLength,
    isCartridge,
    isCombination,
    triggerLookupFaceVelocity,
  ]);

  // Step 1: Select Item Group Card Handler
  const handleSelectGroupCard = (card) => {
    if (!isEditMode && isPurchaser && card.productType !== 'RAW_ITEM') {
      return;
    }
    const pType = card.productType;
    let targetGroupId = '';

    const matched = itemGroups.find((g) =>
      (g.applicableProductTypes || []).includes(pType) ||
      (g.groupName || '').toUpperCase() === (pType === 'RAW_ITEM' ? 'RAW' : pType)
    );

    if (matched) {
      targetGroupId = matched._id;
      setSelectedItemGroupId(matched._id);
    }

    const nextItemType = PRODUCT_TYPE_TO_ITEM_TYPE[pType] || 'raw_material';

    // Find category for this group
    const groupCategories = itemCategories.filter((c) => {
      const catGrpId = typeof c.itemGroup === 'object' ? c.itemGroup?._id : cat.itemGroup;
      if (catGrpId && String(catGrpId) === String(targetGroupId)) return true;
      const gNorm = (matched?.groupName || matched?.groupCode || '').toUpperCase();
      const cNorm = (c.categoryName || c.categoryCode || '').toUpperCase();
      return cNorm.includes(gNorm) || gNorm.includes(cNorm);
    });

    const nextCategory = groupCategories[0]?._id || '';

    // Step 2 Requirement: Default NOS for Filter items
    let defaultUom = formData.inventoryUom;
    if (pType === 'FILTER' && uoms.length > 0) {
      const nosUom = uoms.find((u) => (u.uomCode || '').toUpperCase() === 'NOS');
      if (nosUom) defaultUom = nosUom._id;
    }

    setFormData((prev) => ({
      ...prev,
      ...(prev.productType !== pType ? { itemCode: pType === 'RAW_ITEM' ? '' : 'AUTO' } : {}),
      productType: pType,
      itemType: nextItemType,
      itemGroup: targetGroupId || prev.itemGroup,
      itemCategory: nextCategory,
      inventoryUom: defaultUom,
      purchaseUom: defaultUom,
      salesUom: defaultUom,
      // If switching away from filter, clear filter-specific inputs
      ...(pType !== 'FILTER' ? {
        filterGrade: '',
        filterGradeVariant: '',
        drawing: '',
        drawingSnapshot: null,
        filterType: '',
        constructionType: '',
        filterLength: '',
        filterWidth: '',
        filterDepth: '',
        outerDiameter: '',
        innerDiameter: '',
        cfm: '',
        temperatureRating: '',
        temperatureRange: '',
        bonding: '',
        gasketMoc: '',
      } : {
        moc: prev.moc || '',
        temperatureRange: prev.temperatureRange || '',
        temperatureRating: prev.temperatureRating || '',
        bonding: prev.bonding || '',
        gasketMoc: prev.gasketMoc || 'EPDM'
      })
    }));

    if (pType !== 'FILTER') {
      setSelectedFilterType('NORMAL');
      setFilterType('');
      setSelectedMicron('');
      setSelectedTempRangeId('');
    } else if (!isEditMode && !filterType) {
      setSelectedFilterType((prev) => prev || 'NORMAL');
      setFilterType('');
      setFormData((prev) => ({ ...prev, filterType: 'NORMAL', constructionType: '' }));
    }

    setErrorMessage('');
  };

  // Step 2: Select Filter Type ('NORMAL' | 'CARTRIDGE' | 'COMBINATION')
  // Updates Step 3 construction options & dimension fields
  const handleFilterTypeSelect = (nextFilterType) => {
    const norm = normalizeFilterTypeValue(nextFilterType);
    const allowedConst = CONSTRUCTION_BY_FILTER_TYPE[norm] || ['BOX', 'FLANGE'];
    const keepCurrentConst = allowedConst.includes(filterType) ? filterType : '';

    setSelectedFilterType(norm);
    setFilterType(keepCurrentConst);
    setMatchedFaceVelocityConfig(null);
    setFaceVelocityLookupAttempted(false);
    setFaceVelocityAmbiguityError('');
    setFormData((prev) => ({
      ...prev,
      filterType: norm,
      constructionType: keepCurrentConst,
      flangeType: keepCurrentConst === 'FLANGE' ? prev.flangeType : '',
      filterGradeVariant: '',
      noOfFolds: '',
      drawing: '',
      drawingSnapshot: null,
      outerDiameter: '',
      innerDiameter: '',
      filterLength: '',
      filterWidth: '',
      filterDepth: '',
      faceVelocity: '',
      faceVelocityMaster: '',
      cfm: '',
    }));
    if (norm !== 'COMBINATION') {
      setCombinationStages([createEmptyCombinationStage(1), createEmptyCombinationStage(2)]);
    }
    setErrorMessage('');
  };

  // Combination Stage Grade & Micron handlers
  const handleComboGradeSelect = (stageIdx, gradeId) => {
    const fg = filterGrades.find((f) => String(f._id) === String(gradeId));
    const extractedMicron = fg ? getMicronForGrade(gradeId) : '';
    setCombinationStages((prev) =>
      prev.map((st, idx) => {
        if (idx !== stageIdx) return st;
        return {
          ...st,
          filterGrade: gradeId || '',
          selectedMicron: extractedMicron || '',
          isGradeMicronLocked: Boolean(gradeId && extractedMicron),
          filterGradeVariant: '',
          media: '',
        };
      })
    );
    if (stageIdx === 0) {
      setFormData((prev) => ({ ...prev, drawing: '', drawingSnapshot: null }));
    }
    setErrorMessage('');
  };

  const handleComboMicronSelect = (stageIdx, micronVal) => {
    if (!micronVal) {
      setCombinationStages((prev) =>
        prev.map((st, idx) =>
          idx === stageIdx ? { ...st, filterGrade: '', selectedMicron: '', isGradeMicronLocked: false, filterGradeVariant: '', media: '' } : st
        )
      );
      setErrorMessage('');
      return;
    }
    const matchingGrades = filterGrades.filter((fg) => getMicronForGrade(fg._id) === micronVal);
    setCombinationStages((prev) =>
      prev.map((st, idx) => {
        if (idx !== stageIdx) return st;
        if (matchingGrades.length > 0) {
          const alreadyMatches = matchingGrades.some((fg) => String(fg._id) === String(st.filterGrade));
          const target = alreadyMatches ? st.filterGrade : matchingGrades[0]._id;
          return {
            ...st,
            filterGrade: target,
            selectedMicron: micronVal,
            isGradeMicronLocked: true,
            filterGradeVariant: '',
            media: '',
          };
        }
        return { ...st, selectedMicron: micronVal, isGradeMicronLocked: false };
      })
    );
    setErrorMessage('');
  };

  const handleComboResetGradeMicron = (stageIdx) => {
    setCombinationStages((prev) =>
      prev.map((st, idx) =>
        idx === stageIdx ? { ...st, filterGrade: '', selectedMicron: '', isGradeMicronLocked: false, filterGradeVariant: '', media: '' } : st
      )
    );
    setErrorMessage('');
  };

  const updateCombinationStageField = (stageIdx, field, value) => {
    setCombinationStages((prev) =>
      prev.map((st, idx) => {
        if (idx !== stageIdx) return st;
        if (field === 'filterGradeVariant') {
          const stageConst = combinationComputed.stages[stageIdx]?.stageConst || (filterType || 'BOX');
          const varOpts = buildStageVariantOptions(st.filterGrade, stageConst);
          const matchedVar = varOpts.find((vo) => vo.key === value)?.variant || null;
          return {
            ...st,
            filterGradeVariant: value,
            media: matchedVar?.media || st.media || '',
          };
        }
        return { ...st, [field]: value };
      })
    );
    setErrorMessage('');
  };

  // Section 3.1: Interconnected Grade Selection
  const handleGradeSelect = (gradeId) => {
    if (!gradeId) {
      setFormData(prev => ({
        ...prev,
        filterGrade: '',
        filterGradeVariant: '',
        noOfFolds: ''
      }));
      setSelectedMicron('');
      setIsGradeMicronLocked(false);
      setErrorMessage('');
      return;
    }

    const fg = filterGrades.find(f => String(f._id) === String(gradeId));
    const extractedMicron = fg ? getMicronForGrade(gradeId) : '';
    if (extractedMicron) {
      setSelectedMicron(extractedMicron);
      setIsGradeMicronLocked(true);
    } else {
      setSelectedMicron('');
      setIsGradeMicronLocked(false);
    }

    setFormData(prev => ({
      ...prev,
      filterGrade: gradeId,
      filterGradeVariant: '',
      noOfFolds: '',
      drawing: '',
      drawingSnapshot: null,
    }));
    setErrorMessage('');
  };

  // Section 3.1: Interconnected Micron Selection
  const handleMicronSelect = (micronVal) => {
    setSelectedMicron(micronVal);
    if (!micronVal) {
      setFormData(prev => ({
        ...prev,
        filterGrade: '',
        filterGradeVariant: '',
        noOfFolds: ''
      }));
      setIsGradeMicronLocked(false);
      setErrorMessage('');
      return;
    }

    // Filter compatible grades for this micron
    const matchingGrades = filterGrades.filter(fg => getMicronForGrade(fg._id) === micronVal);
    if (matchingGrades.length > 0) {
      const isAlreadyMatching = matchingGrades.some(fg => String(fg._id) === String(formData.filterGrade));
      const targetGrade = isAlreadyMatching
        ? filterGrades.find(fg => String(fg._id) === String(formData.filterGrade))
        : matchingGrades[0];
      const targetGradeId = targetGrade?._id;
      setFormData(prev => ({
        ...prev,
        filterGrade: targetGradeId,
        filterGradeVariant: '',
        noOfFolds: ''
      }));
      setIsGradeMicronLocked(true);
    } else {
      setIsGradeMicronLocked(false);
    }
    setErrorMessage('');
  };

  // Section 3.1: Reset/Change action to unlock and reset both fields together
  const handleResetGradeMicron = () => {
    setIsGradeMicronLocked(false);
    setFormData(prev => ({
      ...prev,
      filterGrade: '',
      filterGradeVariant: '',
      noOfFolds: ''
    }));
    setSelectedMicron('');
    setErrorMessage('');
  };

  // Section 3.3: Construction Type Selection (BOX / FLANGE for NORMAL & COMBINATION; DIN / LUG for CARTRIDGE)
  // Updates item code prefix: BOX -> NFB, FLANGE -> NFF, DIN -> NFD, LUG -> NFL
  // Dependent Grade Variant is cleared when construction type changes
  const handleConstructionSelect = (type) => {
    setFilterType(type);
    setFormData(prev => ({
      ...prev,
      filterType: selectedFilterType,
      constructionType: type,
      flangeType: type === 'FLANGE' ? prev.flangeType : '',
      filterGradeVariant: '',
      noOfFolds: '',
      drawing: '',
      drawingSnapshot: null,
    }));
    setErrorMessage('');
  };

  // Section 3.2, 3.5 & 3.6: Temperature Range Selection, Bonding Adhesive, Gasket MOC & MOC
  // Requirements:
  // 1. Gasket MOC: <= 250 °C -> EPDM, 250–350 °C -> Glass Fiber Pad.
  // 2. MOC: 200–250 °C and 250–350 °C -> automatically preselect SS304.
  // 3. User can manually change it to Aluminium or SS316.
  // 4. When switching to another temperature range, apply relevant default selection without unnecessarily overwriting a deliberate manual selection.
  // 5. Dependent Grade Variant is cleared when temperature changes
  const handleTempRangeSelect = (rangeId) => {
    setSelectedTempRangeId(rangeId);
    const range = TEMPERATURE_RANGE_OPTIONS.find(r => r.id === rangeId);
    if (range) {
      setFormData(prev => {
        // Determine MOC:
        // If user made a deliberate manual selection, preserve it.
        // Otherwise, apply the relevant default selection:
        // For 200–250 °C and 250–350 °C -> SS304.
        // For other ranges -> Aluminium (or range.defaultMoc).
        const nextMoc = isMocManuallySelected && prev.moc
          ? prev.moc
          : (range.defaultMoc || 'SS304');

        const allowedAdhesives = range.adhesiveOptions || [range.adhesiveName];
        const nextBonding = (prev.temperatureRange === range.rangeLabel && allowedAdhesives.includes(prev.bonding))
          ? prev.bonding
          : range.adhesiveName;

        const allowedGaskets = getGasketMocOptionsForTemperature(range.id);
        const nextGasketMoc =
          (prev.temperatureRange === range.rangeLabel && allowedGaskets.includes(prev.gasketMoc))
            ? prev.gasketMoc
            : range.gasketMoc;

        return {
          ...prev,
          temperatureRange: range.rangeLabel,
          temperatureRating: range.rangeLabel,
          bonding: nextBonding,
          gasketMoc: nextGasketMoc,
          moc: nextMoc,
          customGasketMoc: '',
          customMoc: '',
          filterGradeVariant: '',
          noOfFolds: ''
        };
      });
    }
    setErrorMessage('');
  };

  const handleCategoryChange = (e) => {
    const catId = e.target.value;
    const catObj = itemCategories.find((c) => String(c._id) === String(catId));
    const linkedGroupId = typeof catObj?.itemGroup === 'object' ? catObj.itemGroup?._id : catObj?.itemGroup;

    if (linkedGroupId) {
      setSelectedItemGroupId(linkedGroupId);
    }

    setFormData((prev) => ({
      ...prev,
      itemCategory: catId,
      itemGroup: linkedGroupId || selectedItemGroupId || prev.itemGroup,
    }));
  };

  const handleRawMaterialMocSelect = (e) => {
    const selectedVal = e.target.value;
    setMocError('');
    setMocSuccess('');

    if (!selectedVal) {
      setFormData((prev) => ({ ...prev, mocMaster: '', moc: '' }));
      return;
    }
    if (selectedVal === '__LEGACY__') {
      return;
    }
    const matched = rawMaterialMocOptions.find((m) => String(m._id) === String(selectedVal));
    if (matched) {
      setFormData((prev) => ({
        ...prev,
        mocMaster: matched._id,
        moc: matched.mocName,
      }));
    }
  };

  const handleAddMoc = async () => {
    if (!canManageRawMaterialMoc || addingMoc) return;
    setMocError('');
    setMocSuccess('');

    const cleaned = normalizeMocInputValue(newMocInput);
    if (!cleaned) {
      setMocError('Please enter an MOC value before clicking Add.');
      return;
    }

    const targetKey = normalizeMocCompareKey(cleaned);
    const duplicateLocal = rawMaterialMocOptions.find(
      (m) => normalizeMocCompareKey(m.mocName) === targetKey
    );
    if (duplicateLocal) {
      setMocError(`MOC "${duplicateLocal.mocName}" already exists.`);
      return;
    }

    try {
      const res = await createMocMutation({ mocName: cleaned }).unwrap();
      const savedMoc = res?.moc;
      if (savedMoc?._id) {
        setLocalAddedMocs((prev) => mergeRawMaterialMocOptions(prev, [savedMoc]));
        setFormData((prev) => ({
          ...prev,
          mocMaster: savedMoc._id,
          moc: savedMoc.mocName,
        }));
        setNewMocInput('');
        setMocSuccess(`MOC "${savedMoc.mocName}" added and selected.`);
      } else {
        setMocError('Unexpected response while saving MOC.');
      }
    } catch (err) {
      setMocError(err?.data?.message || err?.message || 'Failed to save MOC value.');
    }
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    if (name === 'moc') {
      if (value) {
        setIsMocManuallySelected(true);
      } else {
        setIsMocManuallySelected(false);
      }
    }
    setFormData((prev) => {
      const next = {
        ...prev,
        [name]: name === 'itemCode' ? value.toUpperCase() : value,
      };

      if (name === 'inventoryUom') {
        if (!prev.purchaseUom) next.purchaseUom = value;
        if (!prev.salesUom) next.salesUom = value;
      }

      if (name === 'filterGrade') {
        next.filterGradeVariant = '';
        next.noOfFolds = '';
      }

      if (name === 'filterGradeVariant') {
        const match = variantOptions.find((vo) => vo.key === value);
        next.noOfFolds = match?.variant?.noOfFolds || '';
      }

      if (name === 'temperatureRange') {
        next.temperatureRating = value;
        const matchedOpt = findMatchingTemperatureOption(value);
        setSelectedTempRangeId(matchedOpt ? matchedOpt.id : '');
        if (matchedOpt) {
          if (!isMocManuallySelected) {
            next.moc = matchedOpt.defaultMoc;
          }
          const allowedGaskets = getGasketMocOptionsForTemperature(matchedOpt.id);
          next.gasketMoc = (prev.temperatureRange === value && allowedGaskets.includes(prev.gasketMoc))
            ? prev.gasketMoc
            : matchedOpt.gasketMoc;
          const allowed = matchedOpt.adhesiveOptions || [matchedOpt.adhesiveName];
          if (!next.bonding || !allowed.includes(next.bonding)) {
            next.bonding = matchedOpt.adhesiveName;
          }
        } else {
          if (!isMocManuallySelected) {
            if (value.includes('200–250') || value.includes('250–350') || value.includes('350–450') || value.includes('200-250') || value.includes('250-350') || value.includes('350-450')) {
              next.moc = 'SS304';
            } else if (value.includes('20–70') || value.includes('70–150') || value.includes('150–200')) {
              next.moc = 'Aluminium';
            }
          }
          if (value.includes('350–450') || value.includes('350-450') || value.includes('450') || value.includes('250–350') || value.includes('250-350') || value.includes('350')) {
            next.gasketMoc = 'Glass Fiber Pad';
          } else if (value.includes('20–70') || value.includes('70–150') || value.includes('150–200') || value.includes('200–250')) {
            next.gasketMoc = 'EPDM';
          }
        }
      }

      return next;
    });
  };

  const handleSpecChange = (specId, field, value) => {
    setSpecsData((prev) => ({
      ...prev,
      [specId]: {
        ...prev[specId],
        [field]: value,
      },
    }));
  };

  const handleImageFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const allowedTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/svg+xml'];
    const originalNameLower = (file.name || '').toLowerCase();
    const hasAllowedExt = ['.png', '.jpg', '.jpeg', '.webp', '.svg'].some((ext) => originalNameLower.endsWith(ext));

    if (!allowedTypes.includes(file.type) && !hasAllowedExt) {
      setImageError('Only PNG, JPG, JPEG, WEBP, or SVG images are allowed.');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setImageError('Image file size must not exceed 5 MB.');
      return;
    }

    setImageError('');
    setUploadingImage(true);

    try {
      const uploadData = new FormData();
      uploadData.append('image', file);

      const res = rawMaterialOnly
        ? await uploadRawMaterialImageMutation({ formData: uploadData }).unwrap()
        : await uploadItemImageMutation({ id: item?._id || null, formData: uploadData }).unwrap();
      if (res?.imageUrl) {
        setFormData((prev) => ({
          ...prev,
          imageUrl: res.imageUrl,
          imagePublicId: res.imagePublicId || '',
        }));
      } else {
        setImageError(res?.message || 'Failed to upload image.');
      }
    } catch (err) {
      console.error('Item image upload error:', err);
      setImageError(err?.data?.message || err.message || 'Image upload failed.');
    } finally {
      setUploadingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemoveImage = async () => {
    if (isEditMode && item?._id && formData.imagePublicId) {
      try {
        await removeItemImageMutation(item._id).unwrap();
      } catch (err) {
        console.warn('Could not remove remote image asset:', err);
      }
    }
    setFormData((prev) => ({
      ...prev,
      imageUrl: '',
      imagePublicId: '',
    }));
    setImageError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  useEffect(() => {
    if (!pendingPCatFile || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
      setPendingPCatPreviewUrl('');
      return undefined;
    }
    const objUrl = URL.createObjectURL(pendingPCatFile);
    setPendingPCatPreviewUrl(objUrl);
    return () => {
      if (typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(objUrl);
      }
    };
  }, [pendingPCatFile]);

  const handlePCatFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const validation = typeof validateRawMaterialPCatFile === 'function'
      ? validateRawMaterialPCatFile(file)
      : { valid: String(file.name || '').toLowerCase().endsWith('.pdf'), message: 'Only PDF files are allowed for P-Cat document.' };

    if (!validation.valid) {
      setPCatError(validation.message);
      if (pCatFileInputRef.current) pCatFileInputRef.current.value = '';
      return;
    }

    setPCatError('');
    setErrorMessage('');
    setPendingPCatFile(file);
    setFormData((prev) => ({
      ...prev,
      pCatFileName: file.name || prev.pCatFileName,
      pCatMimeType: file.type || 'application/pdf',
      pCatFileSize: file.size ?? null,
    }));
    if (pCatFileInputRef.current) pCatFileInputRef.current.value = '';
  };

  // Step-level Validation before proceeding to Next Step
  const validateCurrentStep = (step) => {
    const isFilter = formData.productType === 'FILTER';

    if (step === 1) {
      if (!formData.productType) {
        return 'Please select an Item Group to proceed.';
      }
      if (!isEditMode && isPurchaser && formData.productType !== 'RAW_ITEM') {
        return 'Only Raw Material item group can be selected.';
      }
      return null;
    }

    if (step === 2) {
      // Step 2: Item Details validation (mandatory for all groups)
      if (!formData.itemName.trim()) {
        return 'Item Name is mandatory. Please enter the item name.';
      }
      if (!formData.itemCategory) {
        return 'Item Category is required.';
      }
      if (!formData.inventoryUom) {
        return 'Inventory UOM is required.';
      }
      if (isFilter && !selectedFilterType) {
        return 'Filter Type (NORMAL FILTER, CARTRIDGE FILTER, or COMBINATION FILTER) is required.';
      }
      if (formData.productType === 'RAW_ITEM') {
        const qtyPerPurCheck = validateItemPerPurchaseUnit(formData.itemPerPurchaseUnit);
        if (!qtyPerPurCheck.valid) {
          return qtyPerPurCheck.message;
        }
      }
      if (formData.productType === 'RAW_ITEM') {
        const mustHavePCat = !isEditMode || Boolean(item?.pCatUrl);
        const hasPCatSelection = Boolean(pendingPCatFile) || Boolean(String(formData.pCatUrl || '').trim());
        if (mustHavePCat && !hasPCatSelection) {
          const msg = RAW_MATERIAL_PCAT_REQUIRED_MESSAGE || 'P-Cat document is required to add a Raw Material.';
          setPCatError(msg);
          return msg;
        }
      }
      return null;
    }

    if (step === 3) {
      if (isFilter) {
        if (!formData.temperatureRange && !formData.temperatureRating && !selectedTempRangeId) {
          return 'Operating Temperature Range is required.';
        }
        const allowedConsts = CONSTRUCTION_BY_FILTER_TYPE[selectedFilterType] || ['BOX', 'FLANGE'];
        if (!filterType || !allowedConsts.includes(filterType)) {
          return `Filter Construction Type (${allowedConsts.join(' or ')}) is required for ${FILTER_TYPE_MAP[selectedFilterType]?.label || selectedFilterType}.`;
        }
        if (!formData.gasketMoc) {
          return 'Gasket MOC is required (EPDM or Glass Fiber Pad).';
        }
        if (!formData.bonding?.trim()) {
          return 'Bonding Adhesive is required.';
        }
        if (!formData.moc) {
          return 'Material of Construction (MOC) is required (Aluminium, SS304, or SS316).';
        }

        if (isCombination) {
          for (let i = 0; i < 2; i++) {
            const st = combinationComputed.stages[i];
            if (!st?.filterGrade) {
              return `Stage ${i + 1}: Filter Grade is required.`;
            }
            if ((st.variantOptions || []).length === 0) {
              return `Stage ${i + 1}: No compatible Grade Variant exists for the selected Grade, Temperature, and ${st.stageConst} construction.`;
            }
            if (!st.filterGradeVariant) {
              return `Stage ${i + 1}: Please select a compatible Grade Variant.`;
            }
            if (!String(st.media || '').trim()) {
              return `Stage ${i + 1}: Filter Media is required.`;
            }
            if (!st.outerLength || st.outerLength <= 0 || !st.outerWidth || st.outerWidth <= 0 || !st.outerDepth || st.outerDepth <= 0) {
              return `Stage ${i + 1}: Length, Breadth, and Depth must be positive numbers in MM.`;
            }
            if (st.validationError) {
              return st.validationError;
            }
            if (st.isFetchingFv) {
              return `Stage ${i + 1}: Searching Face Velocity Master configuration... Please wait.`;
            }
            if (st.ambiguityError) {
              return `Stage ${i + 1}: ${st.ambiguityError}`;
            }
            if (!st.matchedFaceVelocityConfig || !st.faceVelocityMaster || !st.faceVelocity) {
              return `Stage ${i + 1}: No matching Face Velocity Master configuration found for the selected Grade and Depth.`;
            }
          }
          if (!formData.drawing) {
            return `A compatible ${filterType || 'Engineering'} Drawing must be selected.`;
          }
          return null;
        }

        // Single-stage (NORMAL or CARTRIDGE) validation
        if (!formData.filterGrade) {
          return 'Filter Grade is required.';
        }
        if (variantOptions.length === 0) {
          return 'No compatible Grade Variant exists for the selected Grade, Temperature, and Construction Type.';
        }
        if (!formData.filterGradeVariant) {
          return 'Please select a compatible Grade Variant before proceeding.';
        }
        if (isCartridge) {
          if (formData.outerDiameter === '' || Number(formData.outerDiameter) <= 0 || isNaN(Number(formData.outerDiameter))) {
            return 'Outer Diameter must be a positive number in MM.';
          }
          if (formData.innerDiameter === '' || Number(formData.innerDiameter) <= 0 || isNaN(Number(formData.innerDiameter))) {
            return 'Inner Diameter / Core Diameter must be a positive number in MM.';
          }
          if (Number(formData.innerDiameter) >= Number(formData.outerDiameter)) {
            return 'Inner Diameter / Core Diameter must be less than Outer Diameter.';
          }
          if (formData.filterLength === '' || Number(formData.filterLength) <= 0 || isNaN(Number(formData.filterLength))) {
            return 'Length / Height must be a positive number in MM.';
          }
          if (formData.faceVelocity !== '' && (Number(formData.faceVelocity) <= 0 || isNaN(Number(formData.faceVelocity)))) {
            return 'Face / Media Velocity must be a positive number in FPM.';
          }
          if (formData.cfm !== '' && (Number(formData.cfm) <= 0 || isNaN(Number(formData.cfm)))) {
            return 'Airflow (CFM) must be a positive number.';
          }
          if (isFetchingFaceVelocity) {
            return 'Searching Face Velocity Master configuration... Please wait.';
          }
          if (faceVelocityAmbiguityError) {
            return faceVelocityAmbiguityError;
          }
        } else {
          if (formData.filterLength === '' || Number(formData.filterLength) <= 0 || isNaN(Number(formData.filterLength))) {
            return 'Outer Filter Length must be a positive number in MM.';
          }
          if (formData.filterWidth === '' || Number(formData.filterWidth) <= 0 || isNaN(Number(formData.filterWidth))) {
            return 'Outer Filter Width must be a positive number in MM.';
          }
          if (formData.filterDepth === '' || Number(formData.filterDepth) <= 0 || isNaN(Number(formData.filterDepth))) {
            return 'Outer Filter Depth must be a positive number in MM.';
          }
          if (isFlange) {
            if (Number(formData.filterLength) <= 60) {
              return 'Outer Length must be greater than 60 mm for FLANGE construction to allow for 30 mm flange on each side.';
            }
            if (Number(formData.filterWidth) <= 60) {
              return 'Outer Width must be greater than 60 mm for FLANGE construction to allow for 30 mm flange on each side.';
            }
          }
          if (isFetchingFaceVelocity) {
            return 'Searching Face Velocity Master configuration... Please wait.';
          }
          if (faceVelocityAmbiguityError) {
            return faceVelocityAmbiguityError;
          }
          if (!matchedFaceVelocityConfig || !formData.faceVelocityMaster || !formData.faceVelocity) {
            return 'No matching Face Velocity Master configuration found for the selected Filter Grade and Depth. Please configure the required depth range.';
          }
        }
        if (!formData.drawing) {
          return `A compatible ${filterType || 'Engineering'} Drawing must be selected.`;
        }
        return null;
      } else {
        // Non-Filter Step 3: Required Category Specifications
        for (const spec of requiredSpecs) {
          let val = specsData[spec._id]?.value;
          if (val === undefined || val === null || String(val).trim() === '') {
            return `Specification '${spec.specificationName}' is required.`;
          }
        }
        return null;
      }
    }

    return null;
  };

  const handleNextStep = () => {
    const error = validateCurrentStep(currentStep);
    if (error) {
      setErrorMessage(error);
      return;
    }
    setErrorMessage('');
    if (currentStep === 1 && !isEditMode && !rawMaterialOnly && !filterOnly && formData.productType === 'AHU') {
      if (onClose) onClose();
      if (onOpenAhuCatalog) {
        onOpenAhuCatalog();
      } else if (typeof window !== 'undefined') {
        window.location.assign('/ahus');
      }
      return;
    }
    if (currentStep === 1 && !isEditMode && !rawMaterialOnly && !filterOnly && formData.productType === 'FILTER' && onOpenFilterCatalog) {
      if (onClose) onClose();
      onOpenFilterCatalog();
      return;
    }
    if (currentStep < 4) {
      setCurrentStep((prev) => prev + 1);
    }
  };

  const handlePrevStep = () => {
    setErrorMessage('');
    if (currentStep > minStep) {
      setCurrentStep((prev) => prev - 1);
    }
  };

  const validate = () => {
    if (!formData.itemName.trim()) {
      return 'Item Name is required.';
    }
    if (!formData.productType) {
      return 'Product Type is required.';
    }
    if (!formData.itemCategory) {
      return 'Item Category is required.';
    }
    if (!formData.inventoryUom) {
      return 'Inventory UOM is required.';
    }
    if (formData.productType === 'RAW_ITEM') {
      if (isEditMode && !String(formData.itemCode || '').trim()) {
        return 'Part Code is required.';
      }
      const mustHavePCat = !isEditMode || Boolean(item?.pCatUrl);
      const hasPCatSelection = Boolean(pendingPCatFile) || Boolean(String(formData.pCatUrl || '').trim());
      if (mustHavePCat && !hasPCatSelection) {
        const msg = RAW_MATERIAL_PCAT_REQUIRED_MESSAGE || 'P-Cat document is required to add a Raw Material.';
        setPCatError(msg);
        return msg;
      }
    }

    if (formData.productType === 'FILTER') {
      if (!selectedFilterType) {
        return 'Filter Type is required.';
      }
      if (!formData.temperatureRange && !formData.temperatureRating && !selectedTempRangeId) {
        return 'Operating Temperature Range is required.';
      }
      const allowedConsts = CONSTRUCTION_BY_FILTER_TYPE[selectedFilterType] || ['BOX', 'FLANGE'];
      if (!filterType && !formData.constructionType) {
        return `Filter Construction Type (${allowedConsts.join(' or ')}) is required.`;
      }
      if (!formData.gasketMoc || (formData.gasketMoc === 'OTHER' && !formData.customGasketMoc?.trim())) {
        return 'Gasket MOC is required.';
      }
      if (!formData.bonding?.trim()) {
        return 'Bonding Adhesive is required.';
      }
      if (formData.moc === 'OTHER' && !formData.customMoc?.trim()) {
        return 'Please specify the custom Material of Construction (MOC).';
      }

      if (isCombination) {
        for (let i = 0; i < 2; i++) {
          const st = combinationComputed.stages[i];
          if (!st?.filterGrade) return `Stage ${i + 1}: Filter Grade is required.`;
          if ((st.variantOptions || []).length === 0) {
            return `Stage ${i + 1}: No compatible Grade Variant exists for this stage configuration.`;
          }
          if (!st.filterGradeVariant) return `Stage ${i + 1}: Please select a compatible Grade Variant.`;
          if (!String(st.media || '').trim()) return `Stage ${i + 1}: Filter Media is required.`;
          if (!st.outerLength || !st.outerWidth || !st.outerDepth) {
            return `Stage ${i + 1}: Length, Breadth, and Depth are required in MM.`;
          }
          if (st.validationError) return st.validationError;
          if (st.ambiguityError) return `Stage ${i + 1}: ${st.ambiguityError}`;
          if (!st.matchedFaceVelocityConfig || !st.faceVelocityMaster || !st.faceVelocity) {
            return `Stage ${i + 1}: No matching Face Velocity Master configuration found for Stage ${i + 1}.`;
          }
        }
      } else {
        if (!formData.filterGrade) {
          return 'Filter Grade is required.';
        }
        if (variantOptions.length === 0) {
          return 'No compatible Grade Variant exists for the selected Grade, Temperature, and Construction Type.';
        }
        if (!formData.filterGradeVariant) {
          return 'Please select a compatible Grade Variant before proceeding.';
        }
        if (isCartridge) {
          if (!formData.outerDiameter || Number(formData.outerDiameter) <= 0 || isNaN(Number(formData.outerDiameter))) {
            return 'Outer Diameter must be a positive number in MM.';
          }
          if (!formData.innerDiameter || Number(formData.innerDiameter) <= 0 || isNaN(Number(formData.innerDiameter))) {
            return 'Inner Diameter / Core Diameter must be a positive number in MM.';
          }
          if (Number(formData.innerDiameter) >= Number(formData.outerDiameter)) {
            return 'Inner Diameter / Core Diameter must be less than Outer Diameter.';
          }
          if (!formData.filterLength || Number(formData.filterLength) <= 0 || isNaN(Number(formData.filterLength))) {
            return 'Length / Height must be a positive number in MM.';
          }
          if (formData.faceVelocity !== '' && (Number(formData.faceVelocity) <= 0 || isNaN(Number(formData.faceVelocity)))) {
            return 'Face / Media Velocity must be a positive number in FPM.';
          }
          if (formData.cfm !== '' && (Number(formData.cfm) <= 0 || isNaN(Number(formData.cfm)))) {
            return 'Airflow (CFM) must be a positive number.';
          }
        } else {
          if (!formData.filterLength || Number(formData.filterLength) <= 0 || isNaN(Number(formData.filterLength))) {
            return 'Outer Filter Length must be a positive number in MM.';
          }
          if (!formData.filterWidth || Number(formData.filterWidth) <= 0 || isNaN(Number(formData.filterWidth))) {
            return 'Outer Filter Width must be a positive number in MM.';
          }
          if (!formData.filterDepth || Number(formData.filterDepth) <= 0 || isNaN(Number(formData.filterDepth))) {
            return 'Outer Filter Depth must be a positive number in MM.';
          }
          if (isFlange) {
            if (Number(formData.filterLength) <= 60) {
              return 'Outer Length must be greater than 60 mm for FLANGE construction to allow for 30 mm flange on each side.';
            }
            if (Number(formData.filterWidth) <= 60) {
              return 'Outer Width must be greater than 60 mm for FLANGE construction to allow for 30 mm flange on each side.';
            }
          }
        }
        if (faceVelocityAmbiguityError) {
          return faceVelocityAmbiguityError;
        }
        if (!isCartridge && (!formData.faceVelocityMaster || !formData.faceVelocity || !matchedFaceVelocityConfig)) {
          return 'No matching Face Velocity Master configuration found for the selected Filter Grade and dimensions/depth. Please update Face Velocity Master or correct the filter dimensions.';
        }
      }
    }

    const qtyPerPurCheck = validateItemPerPurchaseUnit(formData.itemPerPurchaseUnit);
    if (!qtyPerPurCheck.valid) {
      return qtyPerPurCheck.message;
    }
    if (Number(formData.itemPerSalesUnit) <= 0) {
      return 'Item per sales unit must be greater than 0.';
    }

    if (
      formData.productType === 'FILTER' &&
      formData.ratePerUnit !== '' &&
      formData.ratePerUnit !== null &&
      formData.ratePerUnit !== undefined
    ) {
      const parsedFilterRate = Number(formData.ratePerUnit);
      if (!Number.isFinite(parsedFilterRate) || parsedFilterRate <= 0) {
        return 'Rate / Unit (₹) must be a valid number greater than 0.';
      }
    }

    if (
      formData.productType === 'RAW_ITEM' &&
      formData.submittedPurchasePrice !== '' &&
      formData.submittedPurchasePrice !== null &&
      formData.submittedPurchasePrice !== undefined
    ) {
      const parsedPrice = Number(formData.submittedPurchasePrice);
      if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
        return 'Purchase price / amount must be a valid non-negative number.';
      }
    }

    for (const spec of requiredSpecs) {
      let val = specsData[spec._id]?.value;
      if (val === undefined || val === null || String(val).trim() === '') {
        return `Specification '${spec.specificationName}' is required for this category.`;
      }
    }

    return null;
  };

  const buildEffectiveSpecsSnapshot = (effectiveTempRange, effectiveGasketMoc) => {
    const effectiveSpecs = { ...specsData };
    if (formData.productType === 'FILTER') {
      categorySpecs.forEach((spec) => {
        const specId = spec._id;
        const code = (spec.specificationCode || '').toUpperCase().trim();
        const name = (spec.specificationName || '').toUpperCase().trim();

        let autoVal = null;
        if (code === 'SPEC-LENGTH-01' || name === 'LENGTH') autoVal = formData.filterLength;
        else if (code === 'SPEC-WIDTH-01' || name === 'WIDTH') autoVal = formData.filterWidth;
        else if (code === 'DEPTH' || name === 'DEPTH') autoVal = formData.filterDepth;
        else if (code === 'CFM' || name === 'CFM' || name.includes('AIRFLOW')) autoVal = calculatedCfm;
        else if (code === 'FILTER GRADE' || name.includes('FILTER GRADE') || name === 'GRADE') {
          const fg = filterGrades.find(f => String(f._id) === String(formData.filterGrade));
          autoVal = fg ? fg.filterGrade : '';
        }
        else if (code.includes('TEMP') || name.includes('TEMPERATURE') || name.includes('OPERATING TEMP')) {
          autoVal = effectiveTempRange || formData.temperatureRating || '';
        }
        else if (code.includes('GASKET') || name.includes('GASKET')) {
          autoVal = effectiveGasketMoc;
        }
        else if (code.includes('BOND') || name.includes('BONDING') || name.includes('ADHESIVE')) {
          autoVal = formData.bonding || '';
        }
        else if (code.includes('BOX_CONST') || code.includes('OVERALL_BOX') || name.includes('BOX CONSTRUCTION') || name.includes('OVERALL BOX')) {
          autoVal = calculatedOverallDimensions.summary !== '—' ? calculatedOverallDimensions.summary : '';
        }
        else if (code === 'MOC' || code === 'SPEC_MOC' || code.includes('MOC') || name === 'MOC' || name.includes('MATERIAL OF CONSTRUCTION') || name.includes('CASING MATERIAL')) {
          autoVal = formData.moc || '';
        }

        if (autoVal !== null && autoVal !== undefined && autoVal !== '') {
          effectiveSpecs[specId] = {
            ...(effectiveSpecs[specId] || {}),
            value: String(autoVal),
            isApply: true,
            isFix: true,
          };
        }
      });
    }

    const specificationsArray = Object.entries(effectiveSpecs)
      .filter(([, specVal]) => specVal && specVal.value !== undefined && specVal.value !== null && String(specVal.value).trim() !== '')
      .map(([specificationId, specVal]) => ({
        specificationId,
        value: specVal.value,
        isApply: !!specVal.isApply,
        isFix: !!specVal.isFix,
      }));

    return { effectiveSpecs, specificationsArray };
  };

  const executeItemPersistence = async ({ submitPayload, effectiveSpecs, specificationsArray, confirmDuplicate = false }) => {
    let savedItem;
    let specsAlreadySynced = false;

    const requestPayload = isEditMode
      ? submitPayload
      : {
          ...submitPayload,
          ...(specificationsArray.length > 0 ? { specifications: specificationsArray } : {}),
          ...(confirmDuplicate ? { confirmDuplicate: true } : {}),
        };

    const buildMultipartArg = () => {
      if (!pendingPCatFile) return null;
      const multipartBody = new FormData();
      multipartBody.append('pCat', pendingPCatFile);
      multipartBody.append('payload', JSON.stringify(requestPayload));
      return multipartBody;
    };

    const multipartFormData = buildMultipartArg();

    if (isEditMode) {
      const updateArg = multipartFormData
        ? { id: item._id, formData: multipartFormData }
        : { id: item._id, ...submitPayload, ...(confirmDuplicate ? { confirmDuplicate: true } : {}) };
      const res = await updateItemMutation(updateArg).unwrap();
      savedItem = res.item || res;
    } else {
      const createArg = multipartFormData || requestPayload;
      const res = rawMaterialOnly
        ? await createRawMaterialMutation(createArg).unwrap()
        : await createItemMutation(createArg).unwrap();
      savedItem = res.item || res;
      specsAlreadySynced = Boolean(res?.specsSynced);
    }

    setPendingPCatFile(null);

    // Save category specifications to backend when not already persisted atomically by createItem
    const targetItemId = savedItem?._id || savedItem?.id;
    if (targetItemId && (isEditMode || !specsAlreadySynced)) {
      for (const [specId, specVal] of Object.entries(effectiveSpecs)) {
        if (specVal && specVal.value !== undefined && specVal.value !== null && String(specVal.value).trim() !== '') {
          try {
            if (specVal.isExisting && isEditMode) {
              await updateItemSpecMutation({
                itemId: targetItemId,
                specId,
                specData: {
                  value: specVal.value,
                  isApply: !!specVal.isApply,
                  isFix: !!specVal.isFix,
                },
              }).unwrap();
            } else {
              await assignItemSpecMutation({
                itemId: targetItemId,
                specData: {
                  specificationId: specId,
                  value: specVal.value,
                  isApply: !!specVal.isApply,
                  isFix: !!specVal.isFix,
                },
              }).unwrap();
            }
          } catch (specErr) {
            console.error(`Error saving spec ${specId}:`, specErr);
          }
        }
      }
    }

    setDuplicateCheckState({
      open: false,
      duplicates: [],
      incomingSummary: null,
      pendingContext: null,
    });
    if (!isEditMode && savedItem?.itemCode) {
      setCreatedItemCode(savedItem.itemCode);
      setFormData((prev) => ({ ...prev, itemCode: savedItem.itemCode }));
    }
    const displayCreatedCode = formatItemCodeWithCategory(
      savedItem?.itemCode,
      savedItem?.itemCategory?.categoryCode || selectedCategoryCode
    );
    setSuccessMessage(
      isEditMode
        ? 'Item updated successfully!'
        : (displayCreatedCode
          ? `Item created successfully! Assigned Item Code: ${displayCreatedCode}`
          : 'Item created successfully!')
    );
    setTimeout(() => {
      if (typeof onSuccess === 'function') onSuccess(savedItem);
      onClose();
    }, 1000);
  };

  const handleSubmit = async (e) => {
    if (e) e.preventDefault();
    if (submitInFlightRef.current || submitting) return;

    const valError = validate();
    if (valError) {
      setErrorMessage(valError);
      return;
    }

    submitInFlightRef.current = true;
    setSubmitting(true);
    setErrorMessage('');
    setSuccessMessage('');

    let pendingContext = null;
    try {
      const selectedCategoryObj = itemCategories.find((c) => String(c._id) === String(formData.itemCategory));
      const derivedGroupId = selectedCategoryObj?.itemGroup?._id || selectedCategoryObj?.itemGroup || null;

      const resolvedPurchaseUom = formData.purchaseUom || formData.inventoryUom;
      const resolvedSalesUom = formData.salesUom || formData.inventoryUom;

      const effectiveGasketMoc = formData.gasketMoc || 'EPDM';

      const effectiveTempRange = formData.temperatureRange || (typeof formData.temperatureRating === 'string' ? formData.temperatureRating : '') || (selectedTempRangeId ? TEMPERATURE_RANGE_OPTIONS.find(r => r.id === selectedTempRangeId)?.rangeLabel : '');

      const primaryComboStage = isCombination ? (combinationComputed.stages[combinationComputed.primaryIndex] || combinationComputed.stages[0]) : null;
      const comboStagesPayload = isCombination
        ? combinationComputed.stages.map((st, idx) => ({
            stageNumber: idx + 1,
            filterGrade: st.filterGrade || null,
            filterGradeVariant: st.filterGradeVariant || '',
            micronRating: st.selectedMicron || '',
            media: String(st.media || '').trim(),
            constructionType: st.stageConst,
            outerLength: st.outerLength,
            outerWidth: st.outerWidth,
            outerDepth: st.outerDepth,
            innerLength: st.innerLength,
            innerWidth: st.innerWidth,
            innerDepth: st.innerDepth,
            faceVelocity: st.faceVelocity !== '' ? Number(st.faceVelocity) : null,
            faceVelocityMaster: st.faceVelocityMaster || null,
            cfm: st.cfm,
            noOfFolds: st.selectedVariantObj?.noOfFolds || '',
          }))
        : [];

      const trimmedManualRawCode = formData.productType === 'RAW_ITEM'
        ? String(formData.itemCode || '').trim().toUpperCase()
        : '';
      const resolvedSubmitItemCode = isEditMode
        ? String(formData.itemCode || '').trim()
        : formData.productType === 'RAW_ITEM'
          ? (trimmedManualRawCode && trimmedManualRawCode !== 'AUTO' ? trimmedManualRawCode : 'AUTO')
          : (formData.itemCode === 'AUTO' || !formData.itemCode ? 'AUTO' : formData.itemCode);

      const submitPayload = {
        itemCode: resolvedSubmitItemCode,
        ...(!isEditMode && formData.productType === 'RAW_ITEM' && trimmedManualRawCode && trimmedManualRawCode !== 'AUTO'
          ? { isManualItemCode: true }
          : {}),
        itemName: formData.itemName.trim(),
        productType: formData.productType,
        itemCategory: formData.itemCategory,
        itemGroup: derivedGroupId || formData.itemGroup || selectedItemGroupId || null,
        itemType: PRODUCT_TYPE_TO_ITEM_TYPE[formData.productType] || 'raw_material',
        inventoryUom: formData.inventoryUom,
        purchaseUom: resolvedPurchaseUom,
        salesUom: resolvedSalesUom,
        itemPerPurchaseUnit: Number(formData.itemPerPurchaseUnit) || 1,
        itemPerSalesUnit: Number(formData.itemPerSalesUnit) || 1,
        hsnCode: formData.hsnCode?.trim() || '',
        defaultBin: formData.defaultBin || null,
        reorderLevel: Number(formData.reorderLevel) || 0,
        reorderQty: Number(formData.reorderQty) || 0,
        minInventory: Number(formData.minInventory) || 0,
        maxInventory: Number(formData.maxInventory) || 0,
        leadTimeDays: Number(formData.leadTimeDays) || 0,
        description: formData.description?.trim() || '',
        ...(formData.productType === 'FILTER'
          ? {
              ratePerUnit:
                formData.ratePerUnit !== '' &&
                formData.ratePerUnit !== null &&
                formData.ratePerUnit !== undefined
                  ? Number(formData.ratePerUnit)
                  : null,
            }
          : {}),
        status: formData.status || 'active',
        // Filter specific fields
        filterType: formData.productType === 'FILTER' ? selectedFilterType : '',
        constructionType: formData.productType === 'FILTER' ? filterType : '',
        flangeType: (formData.productType === 'FILTER' && effectiveConstruction === 'FLANGE' && formData.flangeType) ? formData.flangeType : null,
        combinationStages: formData.productType === 'FILTER' && isCombination ? comboStagesPayload : [],
        filterGrade: formData.productType === 'FILTER'
          ? (isCombination ? (primaryComboStage?.filterGrade || null) : (formData.filterGrade || null))
          : null,
        filterGradeVariant: formData.productType === 'FILTER'
          ? (isCombination ? (primaryComboStage?.filterGradeVariant || '') : formData.filterGradeVariant)
          : '',
        micronRating: formData.productType === 'FILTER'
          ? (isCombination ? (combinationComputed.combinedMicron || '') : (selectedMicron || ''))
          : '',
        media: formData.productType === 'FILTER'
          ? (isCombination ? (combinationComputed.combinedMedia || '') : (selectedVariantObj?.media || ''))
          : '',
        drawing: formData.productType === 'FILTER' && formData.drawing ? formData.drawing : null,
        drawingSnapshot: formData.productType === 'FILTER' ? formData.drawingSnapshot : null,
        outerDiameter: (formData.productType === 'FILTER' && isCartridge && formData.outerDiameter !== '') ? Number(formData.outerDiameter) : null,
        innerDiameter: (formData.productType === 'FILTER' && isCartridge && formData.innerDiameter !== '') ? Number(formData.innerDiameter) : null,
        outerLength: formData.productType === 'FILTER'
          ? (isCombination ? primaryComboStage?.outerLength ?? null : (formData.filterLength !== '' ? Number(formData.filterLength) : null))
          : null,
        outerWidth: (formData.productType === 'FILTER' && !isCartridge)
          ? (isCombination ? primaryComboStage?.outerWidth ?? null : (formData.filterWidth !== '' ? Number(formData.filterWidth) : null))
          : null,
        outerDepth: (formData.productType === 'FILTER' && !isCartridge)
          ? (isCombination ? primaryComboStage?.outerDepth ?? null : (formData.filterDepth !== '' ? Number(formData.filterDepth) : null))
          : null,
        innerLength: formData.productType === 'FILTER'
          ? (isCombination ? primaryComboStage?.innerLength ?? null : (calculatedInnerDimensions.innerLength !== null ? Number(calculatedInnerDimensions.innerLength) : null))
          : null,
        innerWidth: (formData.productType === 'FILTER' && !isCartridge)
          ? (isCombination ? primaryComboStage?.innerWidth ?? null : (calculatedInnerDimensions.innerWidth !== null ? Number(calculatedInnerDimensions.innerWidth) : null))
          : null,
        innerDepth: (formData.productType === 'FILTER' && !isCartridge)
          ? (isCombination ? primaryComboStage?.innerDepth ?? null : (calculatedInnerDimensions.innerDepth !== null ? Number(calculatedInnerDimensions.innerDepth) : null))
          : null,
        filterLength: formData.productType === 'FILTER'
          ? (isCombination ? primaryComboStage?.innerLength ?? null : (calculatedInnerDimensions.innerLength !== null ? Number(calculatedInnerDimensions.innerLength) : (formData.filterLength !== '' ? Number(formData.filterLength) : null)))
          : null,
        filterWidth: (formData.productType === 'FILTER' && !isCartridge)
          ? (isCombination ? primaryComboStage?.innerWidth ?? null : (calculatedInnerDimensions.innerWidth !== null ? Number(calculatedInnerDimensions.innerWidth) : (formData.filterWidth !== '' ? Number(formData.filterWidth) : null)))
          : null,
        filterDepth: (formData.productType === 'FILTER' && !isCartridge)
          ? (isCombination ? primaryComboStage?.innerDepth ?? null : (calculatedInnerDimensions.innerDepth !== null ? Number(calculatedInnerDimensions.innerDepth) : (formData.filterDepth !== '' ? Number(formData.filterDepth) : null)))
          : null,
        faceVelocity: formData.productType === 'FILTER'
          ? (isCombination ? (primaryComboStage?.faceVelocity !== '' ? Number(primaryComboStage.faceVelocity) : null) : (formData.faceVelocity !== '' ? Number(formData.faceVelocity) : null))
          : null,
        faceVelocityMaster: formData.productType === 'FILTER'
          ? (isCombination ? (primaryComboStage?.faceVelocityMaster || null) : (formData.faceVelocityMaster || null))
          : null,
        pleatsPerFeet: formData.productType === 'FILTER' && formData.pleatsPerFeet !== '' ? Number(formData.pleatsPerFeet) : null,
        filtrationArea: formData.productType === 'FILTER' && formData.filtrationArea !== '' ? Number(formData.filtrationArea) : null,
        cfm: formData.productType === 'FILTER'
          ? (isCombination ? (primaryComboStage?.cfm ?? null) : calculatedCfm)
          : null,
        moc: formData.productType === 'FILTER'
          ? (formData.moc || '')
          : (formData.productType === 'RAW_ITEM' ? (formData.moc || '') : ''),
        mocMaster: formData.productType === 'RAW_ITEM' && formData.mocMaster ? formData.mocMaster : null,
        bonding: formData.productType === 'FILTER' ? (formData.bonding || '') : '',
        gasketMoc: formData.productType === 'FILTER' ? effectiveGasketMoc : '',
        noOfFolds: formData.productType === 'FILTER'
          ? (isCombination ? (primaryComboStage?.selectedVariantObj?.noOfFolds || '') : (selectedVariantObj?.noOfFolds || formData.noOfFolds || ''))
          : '',
        // Store temperature range as the range itself (e.g. 20–70 °C), NOT converted to a number
        temperatureRating: formData.productType === 'FILTER' ? (effectiveTempRange || formData.temperatureRating || '') : null,
        temperatureRange: formData.productType === 'FILTER' ? (effectiveTempRange || '') : '',
        overallLength: formData.productType === 'FILTER'
          ? (isCombination ? primaryComboStage?.outerLength ?? null : (formData.filterLength !== '' ? Number(formData.filterLength) : null))
          : null,
        overallWidth: (formData.productType === 'FILTER' && !isCartridge)
          ? (isCombination ? primaryComboStage?.outerWidth ?? null : (formData.filterWidth !== '' ? Number(formData.filterWidth) : null))
          : null,
        overallDepth: (formData.productType === 'FILTER' && !isCartridge)
          ? (isCombination ? primaryComboStage?.outerDepth ?? null : (formData.filterDepth !== '' ? Number(formData.filterDepth) : null))
          : null,
        overallFlangeLength: (formData.productType === 'FILTER' && filterType === 'FLANGE')
          ? (isCombination ? primaryComboStage?.outerLength ?? null : (formData.filterLength !== '' ? Number(formData.filterLength) : null))
          : null,
        overallFlangeWidth: (formData.productType === 'FILTER' && filterType === 'FLANGE')
          ? (isCombination ? primaryComboStage?.outerWidth ?? null : (formData.filterWidth !== '' ? Number(formData.filterWidth) : null))
          : null,
        overallFlangeDepth: (formData.productType === 'FILTER' && filterType === 'FLANGE')
          ? (isCombination ? primaryComboStage?.outerDepth ?? null : (formData.filterDepth !== '' ? Number(formData.filterDepth) : null))
          : null,
        overallBoxConstruction: formData.productType === 'FILTER'
          ? (isCombination
            ? (combinationComputed.summaryOuter !== '—' ? combinationComputed.summaryOuter : '')
            : (calculatedInnerDimensions.summaryOuter !== '—' ? calculatedInnerDimensions.summaryOuter : ''))
          : '',
        boxConstruction: formData.productType === 'FILTER'
          ? (isCombination
            ? (combinationComputed.summaryOuter !== '—' ? combinationComputed.summaryOuter : '')
            : (calculatedInnerDimensions.summaryOuter !== '—' ? calculatedInnerDimensions.summaryOuter : ''))
          : '',
        imageUrl: formData.imageUrl || '',
        imagePublicId: formData.imagePublicId || '',
        ...(formData.pCatUrl
          ? {
              pCatUrl: formData.pCatUrl,
              pCatPublicId: formData.pCatPublicId || '',
              pCatFileName: formData.pCatFileName || '',
              pCatMimeType: formData.pCatMimeType || 'application/pdf',
              pCatFileSize: formData.pCatFileSize ?? null,
              pCatUploadedAt: formData.pCatUploadedAt || null,
            }
          : {}),
        ...(formData.productType === 'RAW_ITEM' &&
          formData.submittedPurchasePrice !== '' &&
          formData.submittedPurchasePrice !== null &&
          formData.submittedPurchasePrice !== undefined
          ? {
            submittedPurchasePrice: Number(formData.submittedPurchasePrice),
            submittedPurchaseCurrency: formData.submittedPurchaseCurrency || 'INR',
            submittedPurchasePriceUom:
              formData.submittedPurchasePriceUom ||
              resolvedPurchaseUom ||
              formData.inventoryUom ||
              '',
            submittedPriceRemarks: formData.submittedPriceRemarks?.trim() || '',
          }
          : {}),
      };

      const { effectiveSpecs, specificationsArray } = buildEffectiveSpecsSnapshot(effectiveTempRange, effectiveGasketMoc);
      pendingContext = { submitPayload, effectiveSpecs, specificationsArray };

      // Duplicate Detection on Create flow (FILTER & RAW_ITEM only)
      if (!isEditMode && (formData.productType === 'FILTER' || formData.productType === 'RAW_ITEM')) {
        const selectedUomObj = uoms.find((u) => String(u._id) === String(formData.inventoryUom));
        const dupRes = await (rawMaterialOnly ? checkDuplicateRawMaterialMutation : checkDuplicateItemMutation)({
          ...submitPayload,
          itemCategoryName: selectedCategoryObj?.categoryName || '',
          inventoryUomName: selectedUomObj?.uomCode || '',
          specifications: specificationsArray,
        }).unwrap();

        if (dupRes?.hasDuplicates && Array.isArray(dupRes.duplicates) && dupRes.duplicates.length > 0) {
          setDuplicateCheckState({
            open: true,
            duplicates: dupRes.duplicates,
            incomingSummary: dupRes.incomingSummary || null,
            pendingContext,
          });
          return;
        }
      }

      await executeItemPersistence(pendingContext);
    } catch (err) {
      const concurrentDuplicates = err?.data?.duplicates || err?.response?.data?.duplicates;
      const errCode = err?.data?.code || err?.response?.data?.code;
      if (pendingContext && errCode === 'DUPLICATE_ITEM_CONFIGURATION' && Array.isArray(concurrentDuplicates) && concurrentDuplicates.length > 0) {
        setDuplicateCheckState({
          open: true,
          duplicates: concurrentDuplicates,
          incomingSummary: err?.data?.incomingSummary || err?.response?.data?.incomingSummary || null,
          pendingContext,
        });
        return;
      }

      const apiMsg = err.data?.message || err.response?.data?.message || err.message || 'Failed to save item.';
      setErrorMessage(apiMsg);
    } finally {
      setSubmitting(false);
      submitInFlightRef.current = false;
    }
  };

  const handleConfirmDuplicateCreate = async () => {
    if (submitInFlightRef.current || submitting || !duplicateCheckState.pendingContext) return;
    submitInFlightRef.current = true;
    setSubmitting(true);
    setErrorMessage('');
    setSuccessMessage('');

    try {
      await executeItemPersistence({
        ...duplicateCheckState.pendingContext,
        confirmDuplicate: true,
      });
    } catch (err) {
      const apiMsg = err.data?.message || err.response?.data?.message || err.message || 'Failed to save item.';
      setErrorMessage(apiMsg);
      setDuplicateCheckState((prev) => ({ ...prev, open: false }));
    } finally {
      setSubmitting(false);
      submitInFlightRef.current = false;
    }
  };

  const handleCancelDuplicateCreate = () => {
    if (submitting) return;
    setDuplicateCheckState({
      open: false,
      duplicates: [],
      incomingSummary: null,
      pendingContext: null,
    });
  };

  const renderSpecInput = (spec, isRequired = false) => {
    const specId = spec._id;
    const currentData = specsData[specId] || { value: '', isApply: false, isFix: false };
    const unitLabel = spec.unit?.uomCode || spec.unit?.uomName || (typeof spec.unit === 'string' ? spec.unit : '');

    return (
      <div key={specId} className="flex flex-col gap-1">
        <label className="text-xs font-semibold text-slate-700 flex items-center justify-between">
          <span className="flex items-center gap-1">
            {spec.specificationName}
            {isRequired && <span className="text-red-500 font-bold">*</span>}
          </span>
          {unitLabel && (
            <span className="text-[10.5px] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
              {unitLabel}
            </span>
          )}
        </label>

        {spec.dataType === 'select' && Array.isArray(spec.options) ? (
          <Select
            value={currentData.value || ''}
            onChange={(e) => handleSpecChange(specId, 'value', e.target.value)}
            disabled={submitting}
          >
            <option value="">-- Select {spec.specificationName} --</option>
            {spec.options.map((opt, idx) => (
              <option key={idx} value={opt}>
                {opt}
              </option>
            ))}
          </Select>
        ) : spec.dataType === 'number' ? (
          <Input
            type="number"
            step="any"
            placeholder={unitLabel ? `Enter value in ${unitLabel}` : 'Enter numeric value'}
            value={currentData.value || ''}
            onChange={(e) => handleSpecChange(specId, 'value', e.target.value)}
            disabled={submitting}
          />
        ) : spec.dataType === 'boolean' ? (
          <Select
            value={String(currentData.value ?? '')}
            onChange={(e) => handleSpecChange(specId, 'value', e.target.value === 'true')}
            disabled={submitting}
          >
            <option value="">-- Select --</option>
            <option value="true">Yes</option>
            <option value="false">No</option>
          </Select>
        ) : (
          <Input
            placeholder={`Enter ${spec.specificationName.toLowerCase()}`}
            value={currentData.value || ''}
            onChange={(e) => handleSpecChange(specId, 'value', e.target.value)}
            disabled={submitting}
          />
        )}
      </div>
    );
  };

  const isFilter = formData.productType === 'FILTER';
  const totalSteps = 4;

  const stepLabels = useMemo(() => {
    if (rawMaterialOnly) {
      return [
        { num: 2, displayNum: 1, label: 'Raw Material Details' },
        { num: 3, displayNum: 2, label: 'Specifications' },
        { num: 4, displayNum: 3, label: 'Review & Save' }
      ];
    }
    if (filterOnly) {
      return [
        { num: 2, displayNum: 1, label: 'Filter Details' },
        { num: 3, displayNum: 2, label: 'Filter Config' },
        { num: 4, displayNum: 3, label: 'Review & Save' }
      ];
    }
    return [
      { num: 1, displayNum: 1, label: 'Item Group' },
      { num: 2, displayNum: 2, label: 'Item Details' },
      { num: 3, displayNum: 3, label: isFilter ? 'Filter Config' : 'Configuration' },
      { num: 4, displayNum: 4, label: 'Review & Save' }
    ];
  }, [isFilter, rawMaterialOnly, filterOnly]);

  const isNextDisabled = useMemo(() => {
    if (submitting) return true;
    if (currentStep === 1) {
      return !formData.productType || (!isEditMode && isPurchaser && formData.productType !== 'RAW_ITEM');
    }
    if (currentStep === 2) {
      if (!formData.itemName?.trim() || !formData.itemCategory || !formData.inventoryUom) return true;
      if (isFilter && !selectedFilterType) return true;
      return false;
    }
    if (currentStep === 3 && isFilter) {
      if (!filterType) return true;
      if (isCombination) {
        if (combinationComputed.validationError) return true;
        for (let i = 0; i < 2; i++) {
          const st = combinationComputed.stages[i];
          if (!st?.filterGrade) return true;
          if (!st.outerLength || st.outerLength <= 0 || !st.outerWidth || st.outerWidth <= 0 || !st.outerDepth || st.outerDepth <= 0) return true;
          if (st.isFetchingFv || st.ambiguityError) return true;
          if (!st.matchedFaceVelocityConfig || !st.faceVelocityMaster || !st.faceVelocity) return true;
        }
        return false;
      }
      if (!formData.filterGrade) return true;
      if (calculatedInnerDimensions.validationError) return true;
      if (isCartridge) {
        const od = Number(formData.outerDiameter);
        const id = Number(formData.innerDiameter);
        const l = Number(formData.filterLength);
        if (!od || od <= 0 || isNaN(od)) return true;
        if (!id || id <= 0 || isNaN(id)) return true;
        if (id >= od) return true;
        if (!l || l <= 0 || isNaN(l)) return true;
        if (isFetchingFaceVelocity) return true;
        if (faceVelocityAmbiguityError) return true;
      } else {
        const l = Number(formData.filterLength);
        const w = Number(formData.filterWidth);
        const d = Number(formData.filterDepth);
        if (!l || l <= 0 || isNaN(l)) return true;
        if (!w || w <= 0 || isNaN(w)) return true;
        if (!d || d <= 0 || isNaN(d)) return true;
        if (isFlange && (l <= 60 || w <= 60)) return true;
        if (isFetchingFaceVelocity) return true;
        if (faceVelocityAmbiguityError) return true;
        if (!matchedFaceVelocityConfig || !formData.faceVelocityMaster || !formData.faceVelocity) return true;
      }
    }
    return false;
  }, [
    submitting,
    currentStep,
    formData.productType,
    formData.itemName,
    formData.itemCategory,
    formData.inventoryUom,
    isFilter,
    selectedFilterType,
    filterType,
    formData.filterGrade,
    formData.constructionType,
    isCartridge,
    isCombination,
    combinationComputed,
    isFlange,
    calculatedInnerDimensions.validationError,
    formData.outerDiameter,
    formData.innerDiameter,
    formData.filterLength,
    formData.filterWidth,
    formData.filterDepth,
    isFetchingFaceVelocity,
    faceVelocityAmbiguityError,
    matchedFaceVelocityConfig,
    formData.faceVelocityMaster,
    formData.faceVelocity,
    isEditMode,
    isPurchaser
  ]);

  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        isEditMode
          ? `Edit Item — ${displayItemCode}`
          : rawMaterialOnly
            ? 'Add Raw Material'
            : filterOnly
              ? 'Add Filter'
              : 'Add New Item'
      }
      maxWidth="840px"
      footer={
        <div className="flex items-center justify-between w-full">
          <div>
            {currentStep > minStep ? (
              <Button
                variant="outline"
                type="button"
                onClick={handlePrevStep}
                disabled={submitting}
                className="flex items-center gap-1.5"
              >
                <ArrowLeft size={14} /> Back
              </Button>
            ) : (
              <Button variant="secondary" onClick={onClose} disabled={submitting}>
                Cancel
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {currentStep > minStep && (
              <Button variant="ghost" onClick={onClose} disabled={submitting} className="text-slate-500 text-xs">
                Cancel
              </Button>
            )}

            {currentStep < totalSteps ? (
              <Button
                variant="primary"
                type="button"
                onClick={handleNextStep}
                disabled={isNextDisabled}
                className="flex items-center gap-1.5"
              >
                Next <ArrowRight size={14} />
              </Button>
            ) : (
              <Button
                variant="primary"
                type="button"
                onClick={handleSubmit}
                loading={submitting}
                className="bg-emerald-600 hover:bg-emerald-700 font-bold"
              >
                {isEditMode ? 'Update Item' : 'Save Item'}
              </Button>
            )}
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-4 text-xs">
        {/* Step Indicator Header */}
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 shadow-2xs">
          <div className="flex items-center justify-between relative">
            <div className="absolute left-6 right-6 top-1/2 -translate-y-1/2 h-0.5 bg-slate-200 z-0" />
            {stepLabels.map((st) => {
              const isCompleted = currentStep > st.num;
              const isCurrent = currentStep === st.num;
              return (
                <div
                  key={st.num}
                  className="flex flex-col items-center relative z-10 cursor-pointer"
                  onClick={() => {
                    if (isCompleted) setCurrentStep(st.num);
                  }}
                >
                  <div
                    className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs transition-all ${isCompleted
                      ? 'bg-blue-600 text-white shadow-xs'
                      : isCurrent
                        ? 'bg-blue-700 text-white ring-4 ring-blue-100 shadow-sm'
                        : 'bg-white text-slate-400 border border-slate-300'
                      }`}
                  >
                    {isCompleted ? <Check size={14} className="stroke-[3]" /> : (st.displayNum ?? st.num)}
                  </div>
                  <span
                    className={`text-[11px] font-semibold mt-1 transition-colors ${isCurrent ? 'text-blue-700 font-bold' : isCompleted ? 'text-slate-700' : 'text-slate-400'
                      }`}
                  >
                    {st.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {errorMessage && <Alert type="danger" message={errorMessage} onClose={() => setErrorMessage('')} />}
        {successMessage && <Alert type="success" message={successMessage} />}

        {/* ======================================================== */}
        {/* STEP 1: SELECT ITEM GROUP                                */}
        {/* ======================================================== */}
        {currentStep === 1 && (
          <div className="space-y-5 py-2">
            <div className="text-center space-y-1">
              <h3 className="text-base font-bold text-slate-900 tracking-tight">Select Item Group</h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Choose an Item Group to configure specifications and create a new catalog item.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              {ITEM_GROUP_CARDS.map((card) => {
                const isSelected = formData.productType === card.productType;
                const isCardDisabled = !isEditMode && isPurchaser && card.productType !== 'RAW_ITEM';
                const Icon = card.icon;
                return (
                  <button
                    key={card.id}
                    type="button"
                    disabled={isCardDisabled}
                    aria-disabled={isCardDisabled}
                    onClick={() => handleSelectGroupCard(card)}
                    className={`flex flex-col text-left p-5 rounded-xl transition-all duration-150 relative min-h-[148px] justify-between ${isCardDisabled
                      ? 'border border-slate-200 bg-slate-50/70 opacity-50 cursor-not-allowed'
                      : isSelected
                        ? 'border-2 border-blue-600 bg-blue-50/80 shadow-sm ring-2 ring-blue-500/20 cursor-pointer'
                        : 'border border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/80 hover:shadow-2xs cursor-pointer'
                      }`}
                  >
                    {/* Top Row: Icon on left, checkmark only when selected on right */}
                    <div className="flex items-center justify-between w-full mb-3">
                      <div
                        className={`w-11 h-11 rounded-xl flex items-center justify-center transition-colors shrink-0 ${isSelected ? 'bg-blue-600 text-white shadow-xs' : 'bg-slate-100 text-slate-700'
                          }`}
                      >
                        <Icon size={22} />
                      </div>

                      {/* Selected checkmark indicator */}
                      {isSelected && (
                        <div className="w-6 h-6 rounded-full bg-blue-600 text-white flex items-center justify-center shadow-xs">
                          <Check size={14} className="stroke-[3]" />
                        </div>
                      )}
                    </div>

                    {/* Bottom Block: Name + Description */}
                    <div className="space-y-1">
                      <div className={`text-sm font-bold transition-colors ${isSelected ? 'text-blue-900' : 'text-slate-900'
                        }`}>
                        {card.name}
                      </div>
                      <p className="text-[11.5px] text-slate-500 leading-relaxed">
                        {card.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* STEP 2: ITEM DETAILS                                     */}
        {/* ======================================================== */}
        {currentStep === 2 && (
          <div className="space-y-4">
            <div className="flex items-center justify-between bg-slate-50 border border-slate-200 p-2.5 rounded-xl">
              <span className="font-bold text-slate-800 text-xs uppercase tracking-wider">
                Step 2 – Item Details
              </span>
              <span className="text-[10.5px] bg-slate-200 text-slate-700 font-semibold px-2 py-0.5 rounded">
                Group: {formData.productType}
              </span>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs space-y-3.5">
              {/* Item Name (Normal editable input, mandatory, never auto-populated) */}
              <FormField
                label="Item Name"
                required
                fullWidth
                helperText="Enter item name manually. This field is mandatory and is saved directly to Item Master."
              >
                <Input
                  name="itemName"
                  placeholder={
                    isFilter
                      ? 'e.g. SUPER-H13-455X965X150-SS304-350C'
                      : formData.productType === 'RAW_ITEM'
                        ? 'e.g. Stainless Steel Sheet 304 2mm'
                        : formData.productType === 'COIL'
                          ? 'e.g. Chilled Water Cooling Coil 4-Row'
                          : 'e.g. Double Skin Air Handling Unit 5000 CFM'
                  }
                  value={formData.itemName}
                  onChange={handleChange}
                  disabled={submitting}
                  autoFocus
                />
              </FormField>

              {/* Part Code (Optional on Create, Editable on Edit for Raw Material) */}
              {formData.productType === 'RAW_ITEM' && (
                <FormField
                  label="Part Code"
                  required={isEditMode}
                  fullWidth
                  helperText={
                    isEditMode
                      ? 'Unique Part Code / Item Code linked to this Raw Material.'
                      : `Optional. Enter a manual Part Code or leave empty to auto-generate${rawAutoPreviewCode ? ` (${rawAutoPreviewCode})` : ''}.`
                  }
                >
                  <Input
                    name="itemCode"
                    aria-label="Part Code"
                    placeholder={
                      isEditMode
                        ? 'e.g. RM-SS304-2MM'
                        : `Leave empty to auto-generate${rawAutoPreviewCode ? ` (e.g. ${rawAutoPreviewCode})` : ''}`
                    }
                    value={formData.itemCode === 'AUTO' ? '' : formData.itemCode}
                    onChange={handleChange}
                    disabled={submitting}
                  />
                </FormField>
              )}

              {/* 2-Column: Item Category, Inventory UOM */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
                {/* Item Category */}
                <FormField label="Item Category" required helperText="Filtered by selected Item Group.">
                  <Select
                    name="itemCategory"
                    value={formData.itemCategory}
                    onChange={handleCategoryChange}
                    disabled={submitting || loadingData || availableCategories.length === 0}
                  >
                    <option value="">
                      {availableCategories.length === 0 ? '-- No Categories In Group --' : '-- Select Category --'}
                    </option>
                    {availableCategories.map((c) => (
                      <option key={c._id} value={c._id}>
                        {FIXED_CATEGORY_CODES.includes(c.categoryCode?.toUpperCase())
                          ? c.categoryName
                          : `${c.categoryName} (${c.categoryCode})${c.status === 'inactive' ? ' — Inactive' : ''}`}
                      </option>
                    ))}
                  </Select>
                </FormField>

                {/* Inventory UOM (Default NOS for Filter) */}
                <FormField label="Inventory UOM" required helperText={isFilter ? "Defaults to NOS for Filter items." : "Base stocking / inventory unit."}>
                  <Select
                    name="inventoryUom"
                    value={formData.inventoryUom}
                    onChange={handleChange}
                    disabled={submitting || loadingData}
                  >
                    <option value="">-- Select UOM --</option>
                    {uoms.map((u) => (
                      <option key={u._id} value={u._id}>
                        {u.uomCode} — {u.uomName}
                      </option>
                    ))}
                  </Select>
                </FormField>
              </div>

              {/* Filter Type Selection (NORMAL FILTER, CARTRIDGE FILTER, COMBINATION FILTER) */}
              {isFilter && (
                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                      <span>Filter Type</span>
                      <span className="text-red-500 font-bold">*</span>
                    </label>
                    <span className="text-[11px] text-slate-400">
                      Determines construction options & dimensions
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {FILTER_TYPE_OPTIONS.map((ftOpt) => {
                      const isFtSelected = selectedFilterType === ftOpt.id;
                      const FtIcon = ftOpt.id === 'CARTRIDGE' ? Disc : ftOpt.id === 'COMBINATION' ? Layers : Filter;
                      const ftColors = {
                        blue: {
                          activeCard: 'border-blue-600 bg-blue-50/80 shadow-xs ring-1 ring-blue-500/20',
                          activeIcon: 'bg-blue-600 text-white',
                        },
                        purple: {
                          activeCard: 'border-purple-600 bg-purple-50/80 shadow-xs ring-1 ring-purple-500/20',
                          activeIcon: 'bg-purple-600 text-white',
                        },
                        amber: {
                          activeCard: 'border-amber-600 bg-amber-50/80 shadow-xs ring-1 ring-amber-500/20',
                          activeIcon: 'bg-amber-600 text-white',
                        },
                      }[ftOpt.color];

                      return (
                        <button
                          key={ftOpt.id}
                          type="button"
                          disabled={submitting}
                          onClick={() => handleFilterTypeSelect(ftOpt.id)}
                          className={`flex items-start gap-2.5 p-3 rounded-xl border-2 transition-all cursor-pointer text-left ${
                            isFtSelected
                              ? ftColors.activeCard
                              : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          <div
                            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                              isFtSelected ? ftColors.activeIcon : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            <FtIcon size={16} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="font-bold text-[11.5px] text-slate-900 flex items-center justify-between gap-1">
                              <span>{ftOpt.label}</span>
                              {isFtSelected && <CheckCircle2 size={13} className="text-blue-600 shrink-0" />}
                            </div>
                            <p className="text-[10.5px] text-slate-500 leading-snug mt-0.5">
                              {ftOpt.description}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {formData.productType === 'RAW_ITEM' && (
                <RawMaterialFieldsSection
                  item={item}
                  isEditMode={isEditMode}
                  formData={formData}
                  uoms={uoms}
                  submitting={submitting}
                  loadingData={loadingData}
                  handleChange={handleChange}
                  rawMaterialMocOptions={rawMaterialMocOptions}
                  selectedRawMaterialMocSelectValue={selectedRawMaterialMocSelectValue}
                  handleRawMaterialMocSelect={handleRawMaterialMocSelect}
                  canManageRawMaterialMoc={canManageRawMaterialMoc}
                  newMocInput={newMocInput}
                  setNewMocInput={setNewMocInput}
                  handleAddMoc={handleAddMoc}
                  addingMoc={addingMoc}
                  mocError={mocError}
                  setMocError={setMocError}
                  mocSuccess={mocSuccess}
                  setMocSuccess={setMocSuccess}
                  mocsLoadError={mocsLoadError}
                  loadingMocs={loadingMocs}
                  fetchingMocs={fetchingMocs}
                  loadingRawFormData={loadingRawFormData}
                  showConversionAndMoc={true}
                  showPriceSection={false}
                />
              )}

              {/* Optional Description */}
              <div className="pt-2 border-t border-slate-100">
                <FormField label="Description (Optional)" fullWidth helperText="Internal specifications or procurement notes.">
                  <Input
                    name="description"
                    placeholder="e.g. Standard production catalog item"
                    value={formData.description}
                    onChange={handleChange}
                    disabled={submitting}
                  />
                </FormField>
              </div>

              {isFilter && (
                <div className="pt-2 border-t border-slate-100">
                  <FormField
                    label="Rate / Unit (₹)"
                    fullWidth
                    helperText="Catalog selling rate per unit for this Filter (used automatically in Quotations)."
                  >
                    <Input
                      name="ratePerUnit"
                      type="number"
                      min="0"
                      step="any"
                      placeholder="e.g. 2500.00"
                      value={formData.ratePerUnit}
                      onChange={handleChange}
                      disabled={submitting}
                    />
                  </FormField>
                </div>
              )}

              {formData.productType === 'RAW_ITEM' && (
                <>
                  <RawMaterialFieldsSection
                    item={item}
                    isEditMode={isEditMode}
                    formData={formData}
                    uoms={uoms}
                    submitting={submitting}
                    loadingData={loadingData}
                    handleChange={handleChange}
                    showConversionAndMoc={false}
                    showPriceSection={true}
                  />
                  <RawMaterialPCatField
                    isEditMode={isEditMode}
                    existingPCatUrl={item?.pCatUrl || ''}
                    formData={formData}
                    pendingPCatFile={pendingPCatFile}
                    pendingPCatPreviewUrl={pendingPCatPreviewUrl}
                    pCatError={pCatError}
                    submitting={submitting}
                    fileInputRef={pCatFileInputRef}
                    onFileChange={handlePCatFileChange}
                    onPreviewPdf={(url) => window.open(url, '_blank', 'noopener,noreferrer')}
                  />
                </>
              )}

              {/* Product Photo Upload */}
              <ItemImageUploadField
                imageUrl={formData.imageUrl}
                uploadingImage={uploadingImage}
                imageError={imageError}
                submitting={submitting}
                fileInputRef={fileInputRef}
                onFileChange={handleImageFileChange}
                onRemoveImage={handleRemoveImage}
                onOpenPreview={() => setPreviewImageModalOpen(true)}
              />
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* STEP 3: FILTER CONFIG (OR PRODUCT CONFIG FOR NON-FILTER) */}
        {/* ======================================================== */}
        {currentStep === 3 && isFilter && (
          <div className="space-y-4">
            {/* Header info */}
            <div className="flex items-center justify-between bg-blue-50/70 border border-blue-200 p-2.5 rounded-xl">
              <div className="flex items-center gap-2">
                <Wrench size={16} className="text-blue-700" />
                <span className="font-bold text-blue-900 text-xs uppercase tracking-wider">
                  Step 3 – Filter Technical Configuration
                </span>
              </div>
              <span className="text-[10.5px] bg-blue-100 text-blue-800 font-semibold px-2 py-0.5 rounded border border-blue-200">
                {FILTER_TYPE_MAP[selectedFilterType]?.label || 'NORMAL FILTER'}
              </span>
            </div>

            {/* 3.1 Grade / Micron Selection */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <div className="flex items-center gap-1.5 font-bold text-slate-800 text-xs">
                  <ShieldCheck size={15} className="text-blue-600" />
                  <span>
                    {isCombination
                      ? '3.1 Grade & Micron Classification (Two Filter Stages)'
                      : '3.1 Grade & Micron Classification'}
                  </span>
                  <span className="text-red-500 font-bold">*</span>
                </div>
                {isCombination ? (
                  <span className="text-[11px] text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200 font-medium">
                    Independent Stage 1 & Stage 2 Grades
                  </span>
                ) : isGradeMicronLocked && formData.filterGrade && selectedMicron ? (
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 flex items-center gap-1">
                      <Lock size={10} className="text-emerald-600" />
                      Mapping Locked
                    </span>
                    <button
                      type="button"
                      onClick={handleResetGradeMicron}
                      disabled={submitting}
                      className="text-[11px] text-blue-600 hover:text-blue-800 font-semibold flex items-center gap-1 cursor-pointer hover:underline"
                      title="Unlock both fields together to select a different compatible pair"
                    >
                      <RotateCcw size={11} />
                      Reset / Change
                    </button>
                  </div>
                ) : (
                  <span className="text-[11px] text-slate-400">Interconnected selection</span>
                )}
              </div>

              {isCombination ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {combinationStages.map((stage, sIdx) => {
                    const stFg = stage.filterGrade ? filterGrades.find((f) => String(f._id) === String(stage.filterGrade)) : null;
                    return (
                      <div key={sIdx} className="p-3 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2.5">
                        <div className="flex items-center justify-between border-b border-slate-200/70 pb-1.5">
                          <span className="text-[11.5px] font-bold text-slate-800">
                            Stage {sIdx + 1} Grade & Micron
                          </span>
                          {stage.isGradeMicronLocked && stage.filterGrade && stage.selectedMicron ? (
                            <button
                              type="button"
                              onClick={() => handleComboResetGradeMicron(sIdx)}
                              disabled={submitting}
                              className="text-[10.5px] text-blue-600 hover:underline font-semibold flex items-center gap-1 cursor-pointer"
                            >
                              <RotateCcw size={10} /> Change
                            </button>
                          ) : null}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <FormField label={`Stage ${sIdx + 1} Filter Grade`} required>
                            <Select
                              value={stage.filterGrade}
                              onChange={(e) => handleComboGradeSelect(sIdx, e.target.value)}
                              disabled={submitting || loadingData || (stage.isGradeMicronLocked && Boolean(stage.filterGrade && stage.selectedMicron))}
                            >
                              <option value="">-- Select Grade --</option>
                              {filterGrades.map((fg) => {
                                const m = getMicronForGrade(fg._id);
                                return (
                                  <option key={fg._id} value={fg._id}>
                                    {fg.filterGrade} {fg.eurovent ? `(${fg.eurovent})` : ''} {m ? `— ${m} µm` : ''}
                                  </option>
                                );
                              })}
                            </Select>
                          </FormField>

                          <FormField label={`Stage ${sIdx + 1} Micron Rating`} required>
                            <Select
                              value={stage.selectedMicron}
                              onChange={(e) => handleComboMicronSelect(sIdx, e.target.value)}
                              disabled={submitting || loadingData || (stage.isGradeMicronLocked && Boolean(stage.filterGrade && stage.selectedMicron))}
                            >
                              <option value="">-- Select Micron --</option>
                              {availableMicrons.map((m) => (
                                <option key={m} value={m}>
                                  {m} µm
                                </option>
                              ))}
                            </Select>
                          </FormField>
                        </div>
                        {stage.filterGrade && stage.selectedMicron && (
                          <div className="text-[10.5px] text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 rounded-lg font-medium flex items-center gap-1.5">
                            <CheckCircle2 size={12} className="text-emerald-600 shrink-0" />
                            <span>
                              {stFg?.filterGrade || 'Grade'} ({stFg?.eurovent || 'Eurovent'}) ⟷ <strong>{stage.selectedMicron} µm</strong>
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {isGradeMicronLocked && formData.filterGrade && selectedMicron ? (
                      <>
                        <FormField
                          label={
                            <div className="flex items-center justify-between w-full">
                              <span>Filter Grade</span>
                              <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200 flex items-center gap-1">
                                <Lock size={10} className="text-slate-500" /> Locked
                              </span>
                            </div>
                          }
                          required
                          helperText="Filter Grade is locked to verified compatible mapping."
                        >
                          <div className="h-[38px] w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-md text-xs font-semibold text-slate-800 flex items-center justify-between shadow-2xs select-none cursor-not-allowed">
                            <span className="truncate">
                              {selectedFg?.filterGrade || 'Selected Grade'} {selectedFg?.eurovent ? `(${selectedFg.eurovent})` : ''}
                            </span>
                            <Lock size={13} className="text-slate-400 shrink-0 ml-2" />
                          </div>
                        </FormField>

                        <FormField
                          label={
                            <div className="flex items-center justify-between w-full">
                              <span>Micron Rating</span>
                              <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200 flex items-center gap-1">
                                <Lock size={10} className="text-slate-500" /> Locked
                              </span>
                            </div>
                          }
                          required
                          helperText="Micron Rating is locked to verified compatible mapping."
                        >
                          <div className="h-[38px] w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-md text-xs font-semibold text-slate-800 flex items-center justify-between shadow-2xs select-none cursor-not-allowed">
                            <span className="truncate font-mono">
                              {selectedMicron} µm ({selectedMicron} micron)
                            </span>
                            <Lock size={13} className="text-slate-400 shrink-0 ml-2" />
                          </div>
                        </FormField>
                      </>
                    ) : (
                      <>
                        <FormField label="Filter Grade" required helperText="Selecting Grade auto-populates Micron and locks mapping.">
                          <Select
                            name="filterGrade"
                            value={formData.filterGrade}
                            onChange={(e) => handleGradeSelect(e.target.value)}
                            disabled={submitting || loadingData}
                          >
                            <option value="">-- Select Filter Grade --</option>
                            {filterGrades.map((fg) => {
                              const m = getMicronForGrade(fg._id);
                              return (
                                <option key={fg._id} value={fg._id}>
                                  {fg.filterGrade} {fg.eurovent ? `(${fg.eurovent})` : ''} {m ? `— ${m} µm` : ''}
                                </option>
                              );
                            })}
                          </Select>
                        </FormField>

                        <FormField label="Micron Rating" required helperText="Selecting Micron auto-populates Grade and locks mapping.">
                          <Select
                            value={selectedMicron}
                            onChange={(e) => handleMicronSelect(e.target.value)}
                            disabled={submitting || loadingData}
                          >
                            <option value="">-- Select Micron Rating --</option>
                            {availableMicrons.map((m) => (
                              <option key={m} value={m}>
                                {m} µm ({m} micron)
                              </option>
                            ))}
                          </Select>
                        </FormField>
                      </>
                    )}
                  </div>

                  {formData.filterGrade && selectedMicron && (
                    <div className="bg-emerald-50/90 border border-emerald-200 text-emerald-950 rounded-lg p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] shadow-2xs">
                      <span className="font-semibold flex items-center gap-1.5">
                        <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                        Verified Mapping: <strong>{selectedFg?.filterGrade || 'Selected Grade'}</strong> ({selectedFg?.eurovent || 'Eurovent'}) ⟷ <strong>{selectedMicron} µm</strong>
                      </span>
                      <div className="flex items-center gap-2 self-end sm:self-auto">
                        <span className="text-emerald-700 font-mono text-[10.5px] bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded border border-emerald-200 font-semibold flex items-center gap-1">
                          <Lock size={10} /> Verified & Locked
                        </span>
                        <button
                          type="button"
                          onClick={handleResetGradeMicron}
                          disabled={submitting}
                          className="text-[11px] font-semibold text-blue-700 bg-white hover:bg-blue-50 border border-blue-200 px-2.5 py-1 rounded transition-colors flex items-center gap-1 cursor-pointer shadow-2xs"
                          title="Unlock both fields together to select a different compatible pair"
                        >
                          <RotateCcw size={11} className="text-blue-600" />
                          Reset / Change
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* 3.2 Operating Temperature & Bonding Adhesive */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <div className="flex items-center gap-1.5 font-bold text-slate-800 text-xs">
                  <Thermometer size={15} className="text-amber-600" />
                  <span>3.2 Operating Temperature & Bonding Adhesive</span>
                  <span className="text-red-500 font-bold">*</span>
                </div>
                <span className="text-[11px] text-slate-400">Stored as temperature range (e.g. 20–70 °C)</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {TEMPERATURE_RANGE_OPTIONS.map((rng) => {
                  const matchedCurrent = findMatchingTemperatureOption(formData.temperatureRange);
                  const isSelected = selectedTempRangeId === rng.id || matchedCurrent?.id === rng.id;
                  const adhesiveList = rng.adhesiveOptions || [rng.adhesiveName];
                  return (
                    <button
                      key={rng.id}
                      type="button"
                      onClick={() => handleTempRangeSelect(rng.id)}
                      className={`p-3 rounded-lg border text-left transition-all cursor-pointer flex flex-col justify-between ${isSelected
                        ? 'border-blue-600 bg-blue-50/70 font-semibold shadow-2xs ring-1 ring-blue-500/20'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                        }`}
                    >
                      <div className="flex items-center justify-between gap-1.5 mb-1">
                        <span className="font-bold text-xs text-slate-900 whitespace-nowrap">{rng.rangeLabel}</span>
                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded truncate max-w-[140px] ${isSelected ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
                          }`} title={adhesiveList.join(' / ')}>
                          {adhesiveList.length > 1 ? `${rng.adhesiveName} +${adhesiveList.length - 1}` : rng.adhesiveName}
                        </span>
                      </div>
                      <span className="text-[10.5px] text-slate-500">
                        Adhesive: <strong>{adhesiveList.join(' / ')}</strong>
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <FormField
                  label="Operating Temperature Range"
                  required
                  helperText="Temperature range string stored directly in database."
                >
                  <Input
                    name="temperatureRange"
                    placeholder="e.g. 20–70 °C"
                    value={formData.temperatureRange}
                    onChange={handleChange}
                    disabled={submitting}
                  />
                </FormField>

                {(() => {
                  const bondingOptions = getBondingOptionsForTemperature(
                    selectedTempRangeId || formData.temperatureRange || formData.temperatureRating
                  );
                  return (
                    <FormField
                      label="Bonding Adhesive"
                      required
                      helperText={
                        bondingOptions.length > 1
                          ? `Select bonding adhesive (${bondingOptions.join(' or ')}).`
                          : 'Media-to-casing bonding adhesive.'
                      }
                    >
                      <Select
                        name="bonding"
                        value={formData.bonding}
                        onChange={handleChange}
                        disabled={submitting}
                      >
                        <option value="">-- Select Bonding Adhesive --</option>
                        {bondingOptions.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                        {formData.bonding && !bondingOptions.includes(formData.bonding) && (
                          <option value={formData.bonding}>
                            {formData.bonding} (Historical)
                          </option>
                        )}
                      </Select>
                    </FormField>
                  );
                })()}
              </div>
            </div>

            {/* 3.3 Filter Construction Type (Based on selected Filter Type) */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <div className="flex items-center gap-1.5 font-bold text-slate-800 text-xs">
                  <Box size={15} className="text-purple-600" />
                  <span>3.3 Filter Construction Type</span>
                  <span className="text-red-500 font-bold">*</span>
                </div>
                <span className="text-[11px] text-slate-400">Controls drawing views & item code prefix</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {allowedConstructionOptions.map((opt) => {
                  const isSelected = filterType === opt.id;
                  const ConstructionIcon =
                    opt.id === 'FLANGE'
                      ? Maximize2
                      : (opt.id === 'DIN' || opt.id === 'LUG')
                        ? Disc
                        : Box;
                  const colorStyles = {
                    blue: {
                      activeCard: 'border-blue-600 bg-blue-50/80 shadow-xs ring-1 ring-blue-500/20',
                      activeIcon: 'bg-blue-600 text-white',
                      badge: 'text-blue-700 bg-blue-100',
                    },
                    emerald: {
                      activeCard: 'border-emerald-600 bg-emerald-50/80 shadow-xs ring-1 ring-emerald-500/20',
                      activeIcon: 'bg-emerald-600 text-white',
                      badge: 'text-emerald-700 bg-emerald-100',
                    },
                    purple: {
                      activeCard: 'border-purple-600 bg-purple-50/80 shadow-xs ring-1 ring-purple-500/20',
                      activeIcon: 'bg-purple-600 text-white',
                      badge: 'text-purple-700 bg-purple-100',
                    },
                    indigo: {
                      activeCard: 'border-indigo-600 bg-indigo-50/80 shadow-xs ring-1 ring-indigo-500/20',
                      activeIcon: 'bg-indigo-600 text-white',
                      badge: 'text-indigo-700 bg-indigo-100',
                    },
                  }[opt.color];

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleConstructionSelect(opt.id)}
                      className={`flex items-center gap-3 p-3.5 rounded-xl border-2 transition-all cursor-pointer text-left ${
                        isSelected
                          ? colorStyles.activeCard
                          : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <div
                        className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                          isSelected ? colorStyles.activeIcon : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        <ConstructionIcon size={20} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="font-bold text-xs text-slate-900 flex items-center justify-between gap-2">
                          <span>{opt.label}</span>
                          <span className={`font-mono text-[10px] px-1.5 py-0.2 rounded font-bold shrink-0 ${colorStyles.badge}`}>
                            {opt.seriesLabel}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">{opt.description}</p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Generated Item Code Display */}
              {filterType ? (() => {
                const selectedConstOpt = FILTER_CONSTRUCTION_MAP[filterType] || allowedConstructionOptions[0] || FILTER_CONSTRUCTION_OPTIONS[0];
                const previewTheme = {
                  blue: { box: 'bg-blue-50/70 border-blue-200', icon: 'bg-blue-600 text-white', pill: 'bg-blue-100 text-blue-800 border border-blue-200' },
                  emerald: { box: 'bg-emerald-50/70 border-emerald-200', icon: 'bg-emerald-600 text-white', pill: 'bg-emerald-100 text-emerald-800 border border-emerald-200' },
                  purple: { box: 'bg-purple-50/70 border-purple-200', icon: 'bg-purple-600 text-white', pill: 'bg-purple-100 text-purple-800 border border-purple-200' },
                  indigo: { box: 'bg-indigo-50/70 border-indigo-200', icon: 'bg-indigo-600 text-white', pill: 'bg-indigo-100 text-indigo-800 border border-indigo-200' },
                }[selectedConstOpt.color];
                return (
                  <div className={`p-3.5 rounded-xl border transition-all flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${previewTheme.box}`}>
                    <div className="flex items-center gap-3">
                      <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 font-bold shadow-2xs ${previewTheme.icon}`}>
                        <Hash size={20} />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                            Generated Item Code
                          </span>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider ${previewTheme.pill}`}>
                            {`${selectedConstOpt.id} • ${selectedConstOpt.seriesLabel}`}
                          </span>
                        </div>
                        <div className="font-mono font-black text-slate-900 text-lg tracking-wider mt-0.5">
                          {displayItemCode}
                        </div>
                      </div>
                    </div>
                    <div className="text-left sm:text-right text-[11px] text-slate-500 leading-snug">
                      <span className="font-medium text-slate-700">Live sequential code preview</span>
                      <span className="block text-[10.5px] text-slate-400">
                        {`Assigned independently to ${selectedConstOpt.id} series`}
                      </span>
                    </div>
                  </div>
                );
              })() : (
                <div className="p-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 flex items-center gap-2.5 text-slate-500 text-xs">
                  <Info size={16} className="text-blue-500 shrink-0" />
                  <span>
                    {isCartridge ? (
                      <>
                        Select <strong>DIN Construction</strong> or <strong>LUG Construction</strong> above to generate the corresponding sequential item code (<strong>NFD-XXXX</strong> or <strong>NFL-XXXX</strong>).
                      </>
                    ) : (
                      <>
                        Select <strong>BOX Construction</strong> or <strong>FLANGE Construction</strong> above to generate the corresponding sequential item code (<strong>NFB-XXXX</strong> or <strong>NFF-XXXX</strong>).
                      </>
                    )}
                  </span>
                </div>
              )}

              {filterType === 'FLANGE' && (
                <div className="pt-1">
                  <FormField
                    label="Flange Type / Profile (Optional)"
                    helperText="Optional Flange profile specification stored for FLANGE construction."
                  >
                    <Select
                      name="flangeType"
                      value={formData.flangeType}
                      onChange={handleChange}
                      disabled={submitting || loadingFlangeDesigns}
                    >
                      <option value="">-- Select Flange Type (Optional) --</option>
                      {flangeDesigns.map((fd) => (
                        <option key={fd._id} value={fd._id}>
                          {fd.designName || fd.drawingName}{fd.designCode ? ` (${fd.designCode})` : ''}{fd.flangeSize ? ` • ${fd.flangeSize}` : ''}
                        </option>
                      ))}
                    </Select>
                  </FormField>
                </div>
              )}
            </div>

            {/* 3.4 Grade Variant, Media & Engineering Drawing Assignment */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <div className="flex items-center gap-1.5 font-bold text-slate-800 text-xs">
                  <Layers size={15} className="text-indigo-600" />
                  <span>
                    {isCombination
                      ? '3.4 Stage Grade Variants, Combination Media & Engineering Drawing'
                      : '3.4 Grade Variant & Engineering Drawing Assignment'}
                  </span>
                  <span className="text-red-500 font-bold">*</span>
                </div>
                <span className="text-[11px] text-slate-400">
                  {isCombination
                    ? `Temp (${formData.temperatureRange || 'None'}), & ${filterType || 'BOX/FLANGE'} Construction`
                    : `Filtered by Grade, Temperature (${formData.temperatureRange || 'None'}), & Construction (${filterType || 'None'})`}
                </span>
              </div>

              {isCombination ? (
                <div className="space-y-3">
                  <datalist id="combination-media-list">
                    {availableMediaOptions.map((mOpt) => (
                      <option key={mOpt} value={mOpt} />
                    ))}
                  </datalist>

                  {(!combinationStages[0]?.filterGrade || !combinationStages[1]?.filterGrade || !formData.temperatureRange || !filterType) && (
                    <div className="p-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 flex items-center gap-2.5 text-slate-500 text-xs">
                      <Info size={16} className="text-blue-500 shrink-0" />
                      <span>
                        Please complete <strong>Stage 1 & Stage 2 Grades</strong>, <strong>Operating Temperature</strong>, and <strong>Construction Type</strong> above to assign stage Grade Variants and Media.
                      </span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {combinationComputed.stages.map((st, sIdx) => {
                      const canSelectStageVar = Boolean(st?.filterGrade && formData.temperatureRange && filterType && st.variantOptions.length > 0);
                      return (
                        <div key={sIdx} className="p-3 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2.5">
                          <div className="flex items-center justify-between border-b border-slate-200/70 pb-1.5">
                            <span className="text-[11.5px] font-bold text-slate-800">
                              Stage {sIdx + 1}: {st?.fgDoc?.filterGrade || 'Unselected'} {st?.selectedMicron ? `(${st.selectedMicron} µm)` : ''}
                            </span>
                            {filterType && (
                              <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                                st?.stageIsFlange
                                  ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                  : 'bg-blue-100 text-blue-800 border-blue-200'
                              }`}>
                                {st?.stageConst || filterType} Stage
                              </span>
                            )}
                          </div>

                          <FormField label={`Stage ${sIdx + 1} Grade Variant`} required>
                            <Select
                              value={st?.filterGradeVariant || ''}
                              onChange={(e) => updateCombinationStageField(sIdx, 'filterGradeVariant', e.target.value)}
                              disabled={submitting || !canSelectStageVar}
                            >
                              <option value="">
                                {!st?.filterGrade
                                  ? '-- Select Stage Grade First --'
                                  : !formData.temperatureRange
                                    ? '-- Select Temperature First --'
                                    : !filterType
                                      ? '-- Select Construction First --'
                                      : (st.variantOptions || []).length === 0
                                        ? '-- No Compatible Variants --'
                                        : '-- Select Variant --'}
                              </option>
                              {(st?.variantOptions || []).map((vo) => (
                                <option key={vo.key} value={vo.key}>
                                  {vo.label}
                                </option>
                              ))}
                            </Select>
                          </FormField>

                          <FormField
                            label={`Stage ${sIdx + 1} Filter Media`}
                            required
                            helperText="Auto-filled from Grade Variant; select or customize media for this stage."
                          >
                            <Input
                              list="combination-media-list"
                              placeholder="e.g. Fire Retardant Glass Fiber"
                              value={st?.media || ''}
                              onChange={(e) => updateCombinationStageField(sIdx, 'media', e.target.value)}
                              disabled={submitting}
                            />
                          </FormField>
                        </div>
                      );
                    })}
                  </div>

                  {combinationComputed.stages[combinationComputed.primaryIndex]?.filterGrade && (
                    <div>
                      <DrawingSelector
                        filterGradeId={combinationComputed.stages[combinationComputed.primaryIndex].filterGrade}
                        filterGradeName={combinationComputed.stages[combinationComputed.primaryIndex].fgDoc?.filterGrade || ''}
                        constructionType={filterType || formData.constructionType}
                        variantFilterClass={combinationComputed.stages[combinationComputed.primaryIndex].selectedVariantObj?.filterClass || ''}
                        value={formData.drawing}
                        drawingSnapshot={formData.drawingSnapshot}
                        onChange={(drawingId, drawingSnapshot) => {
                          setFormData((prev) => ({
                            ...prev,
                            drawing: drawingId || '',
                            drawingSnapshot: drawingSnapshot || null,
                          }));
                        }}
                        disabled={submitting || loadingData}
                        label="Assigned Engineering Drawing"
                      />
                    </div>
                  )}
                </div>
              ) : (
                <>
                  {/* Warning banner when Grade, Temp, and Construction are selected but NO compatible variants found */}
                  {formData.filterGrade && formData.temperatureRange && filterType && variantOptions.length === 0 && (
                    <div className="bg-amber-50 border border-amber-300 text-amber-950 rounded-xl p-3.5 flex items-start gap-2.5 text-xs shadow-2xs">
                      <AlertTriangle size={18} className="text-amber-600 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <span className="font-bold block text-amber-950">No Compatible Technical Variant Configured</span>
                        <p className="text-amber-900 text-xs leading-relaxed">
                          No matching Technical Variant was found in Filter Grade Master for <strong>{selectedFg?.filterGrade || 'Selected Grade'}</strong> with <strong>{filterType}</strong> construction and <strong>{formData.temperatureRange}</strong>.
                        </p>
                        <div className="pt-0.5">
                          <span className="inline-block text-[11px] font-semibold text-amber-800 bg-amber-100 px-2 py-0.5 rounded border border-amber-200">
                            Please configure a compatible variant in Filter Grade Master or adjust temperature / construction specifications.
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Helper notice if prerequisites not yet selected */}
                  {(!formData.filterGrade || !formData.temperatureRange || !filterType) && (
                    <div className="p-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 flex items-center gap-2.5 text-slate-500 text-xs">
                      <Info size={16} className="text-blue-500 shrink-0" />
                      <span>
                        Please complete <strong>Filter Grade</strong>, <strong>Operating Temperature</strong>, and <strong>Construction Type</strong> above to view compatible Grade Variants.
                      </span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
                    <FormField
                      label="Grade Variant"
                      required={!!formData.filterGrade}
                      helperText={
                        !formData.filterGrade
                          ? 'Requires Filter Grade first.'
                          : !formData.temperatureRange
                            ? 'Requires Operating Temperature Range.'
                            : !filterType
                              ? 'Requires Construction Type selection.'
                              : variantOptions.length === 0
                                ? 'No compatible variant found for this combination.'
                                : 'Select compatible specification variant.'
                      }
                    >
                      <Select
                        name="filterGradeVariant"
                        value={formData.filterGradeVariant}
                        onChange={handleChange}
                        disabled={submitting || !formData.filterGrade || !formData.temperatureRange || !filterType || variantOptions.length === 0}
                      >
                        <option value="">
                          {!formData.filterGrade
                            ? '-- Select Grade First --'
                            : !formData.temperatureRange
                              ? '-- Select Temperature First --'
                              : !filterType
                                ? '-- Select Construction Type First --'
                                : variantOptions.length === 0
                                  ? '-- No Compatible Variants Found --'
                                  : '-- Select Variant --'}
                        </option>
                        {variantOptions.map((vo) => (
                          <option key={vo.key} value={vo.key}>
                            {vo.label}
                          </option>
                        ))}
                      </Select>
                    </FormField>

                    {formData.filterGrade && (
                      <div>
                        <DrawingSelector
                          filterGradeId={formData.filterGrade}
                          filterGradeName={selectedFg?.filterGrade || ''}
                          constructionType={filterType || formData.constructionType}
                          variantFilterClass={selectedVariantObj?.filterClass || ''}
                          value={formData.drawing}
                          drawingSnapshot={formData.drawingSnapshot}
                          onChange={(drawingId, drawingSnapshot) => {
                            setFormData((prev) => ({
                              ...prev,
                              drawing: drawingId || '',
                              drawingSnapshot: drawingSnapshot || null,
                            }));
                          }}
                          disabled={submitting || loadingData}
                          label="Assigned Engineering Drawing"
                        />
                      </div>
                    )}

                    {formData.filterGrade && formData.filterGradeVariant && (
                      <div className="sm:col-span-2 pt-1">
                        {selectedVariantObj?.noOfFolds ? (
                          <div className="bg-slate-50 border border-slate-200 text-slate-800 rounded-lg p-2.5 flex items-center justify-between text-[11px] shadow-2xs">
                            <span className="flex items-center gap-1.5 font-medium">
                              <Layers size={13} className="text-slate-600 shrink-0" />
                              <span>No. of Folds (from Technical Variant):</span>
                              <strong className="text-slate-900 font-semibold">{selectedVariantObj.noOfFolds}</strong>
                            </span>
                            <span className="text-[10px] text-slate-500 bg-white px-2 py-0.5 rounded border border-slate-200 font-medium">
                              Variant Config
                            </span>
                          </div>
                        ) : (
                          <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-lg p-2.5 flex items-center gap-2 text-[11px] shadow-2xs">
                            <AlertTriangle size={14} className="text-amber-600 shrink-0" />
                            <span>
                              ⚠️ <strong>Missing configuration:</strong> No fold value configured for this Technical Variant in Filter Grade Master.
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* 3.5 Gasket MOC (Mandatory Separate Field) */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <div className="flex items-center gap-1.5 font-bold text-slate-800 text-xs">
                  <ShieldCheck size={15} className="text-teal-600" />
                  <span>3.5 Gasket MOC</span>
                  <span className="text-red-500 font-bold">*</span>
                </div>
                <span className="text-[11px] text-teal-700 bg-teal-50 px-2 py-0.5 rounded font-medium border border-teal-200">
                  Auto-mapped from Temperature Range
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {(() => {
                  const gasketOptions = getGasketMocOptionsForTemperature(
                    selectedTempRangeId || formData.temperatureRange || formData.temperatureRating
                  );
                  return (
                    <FormField
                      label="Gasket MOC"
                      required
                      helperText={
                        (formData.temperatureRange?.includes('350–450') || formData.temperatureRange?.includes('350-450'))
                          ? "Automatically set to Glass Fiber Pad for 350–450 °C."
                          : formData.temperatureRange?.includes('250–350')
                            ? "Automatically set to Glass Fiber Pad for 250–350 °C."
                            : "Automatically set to EPDM for temperatures up to 250 °C."
                      }
                    >
                      <Select
                        name="gasketMoc"
                        value={formData.gasketMoc}
                        onChange={handleChange}
                        disabled={submitting}
                      >
                        {gasketOptions.map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                        {formData.gasketMoc && !gasketOptions.includes(formData.gasketMoc) && (
                          <option value={formData.gasketMoc}>
                            {formData.gasketMoc} (Historical)
                          </option>
                        )}
                      </Select>
                    </FormField>
                  );
                })()}
              </div>
            </div>

            {/* 3.6 Material of Construction (MOC) */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <div className="flex items-center gap-1.5 font-bold text-slate-800 text-xs">
                  <Wrench size={15} className="text-slate-600" />
                  <span>3.6 Material of Construction (MOC)</span>
                  <span className="text-red-500 font-bold">*</span>
                </div>
                <span className="text-[11px] text-slate-400">Frame casing material</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <FormField label="Select MOC" required helperText="Options: Aluminium, SS304, SS316">
                  <Select
                    name="moc"
                    value={formData.moc}
                    onChange={handleChange}
                    disabled={submitting}
                  >
                    <option value="">-- Select MOC --</option>
                    {STANDARD_MOC_OPTIONS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                    {formData.moc && !STANDARD_MOC_OPTIONS.includes(formData.moc) && (
                      <option value={formData.moc}>
                        {formData.moc} (Historical)
                      </option>
                    )}
                  </Select>
                </FormField>
              </div>
            </div>

            {/* 3.7 Filter Size: Filter-Type & Construction-Specific Dimensions */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <div className="flex items-center gap-1.5 font-bold text-slate-800 text-xs">
                  <Maximize2 size={15} className="text-indigo-600" />
                  <span>
                    3.7 Filter Size:{' '}
                    {isCartridge
                      ? 'Cartridge Dimensions (MM)'
                      : isCombination
                        ? 'Two-Stage Filter Dimensions (MM)'
                        : isFlange
                          ? 'Custom Filter Box Size (MM)'
                          : 'Filter Dimensions (MM)'}
                  </span>
                  <span className="text-red-500 font-bold">*</span>
                </div>
                <span className="text-[11px] text-blue-700 bg-blue-50 px-2 py-0.5 rounded font-medium border border-blue-200">
                  {isCartridge
                    ? 'Cylindrical Cartridge'
                    : isCombination
                      ? 'Stage 1 & Stage 2 Dimensions'
                      : isFlange
                        ? 'Custom Filter Box Size'
                        : 'Enter Dimensions Only'}
                </span>
              </div>
              {isFlange && !isCombination && (
                <div className="text-[11.5px] text-slate-500 bg-slate-50 border border-slate-200/80 px-3 py-1.5 rounded-lg">
                  Define custom filter/body dimensions (Length, Breadth, Depth). Custom dimensions are stored in Item Master and control inner airflow core, airflow (CFM), and drawing generation.
                </div>
              )}

              {isCombination ? (
                <div className="space-y-3.5">
                  <div className="text-[11.5px] text-slate-600 bg-slate-50 border border-slate-200/80 px-3 py-2 rounded-lg">
                    {isFlange ? (
                      <>
                        <strong>COMBINATION FLANGE Rule:</strong> The stage with the higher Filter Grade (finer micron, e.g. EU-18 vs EU-05) automatically uses <strong>FLANGE Construction</strong> (−60 mm flange allowance), and the lower Filter Grade (larger micron) uses <strong>BOX Construction</strong> (Inner = Outer).
                      </>
                    ) : (
                      <>
                        <strong>COMBINATION BOX Rule:</strong> Enter dimensions for both filter stages. Both stages use <strong>BOX Construction</strong> (Inner = Outer).
                      </>
                    )}
                  </div>

                  {combinationComputed.stages.map((st, sIdx) => (
                    <div key={sIdx} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/40 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 pb-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-slate-900">
                            Stage {sIdx + 1} Filter Dimensions (MM)
                          </span>
                          <span className="text-[11px] text-slate-500">
                            {st?.fgDoc?.filterGrade || 'Select Stage Grade'} {st?.selectedMicron ? `(${st.selectedMicron} µm)` : ''}
                          </span>
                        </div>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                          st?.stageIsFlange
                            ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                            : 'bg-blue-100 text-blue-800 border-blue-200'
                        }`}>
                          {st?.stageConst || 'BOX'} {st?.stageIsFlange ? '(−60 mm Core)' : '(Inner = Outer)'}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 items-end">
                        <FormField label={`Stage ${sIdx + 1} Length (MM)`} required>
                          <Input
                            type="number"
                            step="any"
                            placeholder="e.g. 610"
                            value={st?.filterLength ?? ''}
                            onChange={(e) => updateCombinationStageField(sIdx, 'filterLength', e.target.value)}
                            disabled={submitting}
                          />
                        </FormField>

                        <FormField label={`Stage ${sIdx + 1} Breadth (MM)`} required>
                          <Input
                            type="number"
                            step="any"
                            placeholder="e.g. 610"
                            value={st?.filterWidth ?? ''}
                            onChange={(e) => updateCombinationStageField(sIdx, 'filterWidth', e.target.value)}
                            disabled={submitting}
                          />
                        </FormField>

                        <FormField label={`Stage ${sIdx + 1} Depth (MM)`} required>
                          <Input
                            type="number"
                            step="any"
                            placeholder="e.g. 200"
                            value={st?.filterDepth ?? ''}
                            onChange={(e) => updateCombinationStageField(sIdx, 'filterDepth', e.target.value)}
                            disabled={submitting}
                          />
                        </FormField>

                        <FormField label="Face Velocity (FPM)">
                          <Input
                            type="text"
                            placeholder={st?.isFetchingFv ? 'Searching...' : 'Auto-fetched'}
                            value={st?.faceVelocity ? `${st.faceVelocity} FPM` : ''}
                            readOnly
                            disabled
                            className="bg-slate-50 cursor-not-allowed font-medium text-slate-800"
                          />
                        </FormField>

                        <FormField label="Airflow (CFM)">
                          <div className="h-[38px] flex items-center justify-center bg-blue-50 border border-blue-200 rounded-md font-mono font-bold text-blue-700 text-xs">
                            {st?.cfm !== null && st?.cfm !== undefined ? `${st.cfm} CFM` : '—'}
                          </div>
                        </FormField>
                      </div>

                      {st?.ambiguityError && (
                        <div className="bg-red-50 border border-red-200 text-red-900 rounded-lg p-2 text-[11px] flex items-center gap-2">
                          <AlertTriangle size={14} className="text-red-600 shrink-0" />
                          <span>{st.ambiguityError}</span>
                        </div>
                      )}

                      {!st?.isFetchingFv && st?.lookupAttempted && !st?.matchedFaceVelocityConfig && !st?.ambiguityError && st?.filterGrade && st?.filterDepth && (
                        <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-lg p-2 text-[11px] flex items-center gap-2">
                          <AlertTriangle size={14} className="text-amber-600 shrink-0" />
                          <span>Stage {sIdx + 1}: No matching Face Velocity Master configuration found for Grade and Depth.</span>
                        </div>
                      )}

                      {st?.validationError ? (
                        <div className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-lg p-2 font-medium flex items-center gap-2">
                          <AlertTriangle size={14} className="text-red-600 shrink-0" />
                          <span>{st.validationError}</span>
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                          <div className="bg-white px-2.5 py-1.5 rounded border border-slate-200">
                            <span className="text-[9.5px] text-slate-500 uppercase block">Inner Length</span>
                            <strong className="font-mono text-slate-900">{st?.innerLength ? `${st.innerLength} mm` : '—'}</strong>
                          </div>
                          <div className="bg-white px-2.5 py-1.5 rounded border border-slate-200">
                            <span className="text-[9.5px] text-slate-500 uppercase block">Inner Breadth</span>
                            <strong className="font-mono text-slate-900">{st?.innerWidth ? `${st.innerWidth} mm` : '—'}</strong>
                          </div>
                          <div className="bg-white px-2.5 py-1.5 rounded border border-slate-200">
                            <span className="text-[9.5px] text-slate-500 uppercase block">Inner Depth</span>
                            <strong className="font-mono text-slate-900">{st?.innerDepth ? `${st.innerDepth} mm` : '—'}</strong>
                          </div>
                          <div className="bg-white px-2.5 py-1.5 rounded border border-slate-200">
                            <span className="text-[9.5px] text-slate-500 uppercase block">Core Size</span>
                            <strong className="font-mono text-indigo-700 truncate block">{st?.summaryInner || '—'}</strong>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : isCartridge ? (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 items-end">
                    <FormField label="Outer Diameter (MM)" required>
                      <Input
                        type="number"
                        step="any"
                        name="outerDiameter"
                        placeholder="e.g. 320"
                        value={formData.outerDiameter}
                        onChange={handleChange}
                        disabled={submitting}
                      />
                    </FormField>

                    <FormField label="Inner Diameter / Core Diameter (MM)" required>
                      <Input
                        type="number"
                        step="any"
                        name="innerDiameter"
                        placeholder="e.g. 220"
                        value={formData.innerDiameter}
                        onChange={handleChange}
                        disabled={submitting}
                      />
                    </FormField>

                    <FormField label="Length / Height (MM)" required>
                      <Input
                        type="number"
                        step="any"
                        name="filterLength"
                        placeholder="e.g. 600"
                        value={formData.filterLength}
                        onChange={handleChange}
                        disabled={submitting}
                      />
                    </FormField>

                    <FormField
                      label={
                        <div className="flex items-center justify-between gap-1 w-full">
                          <span>Face / Media Velocity (FPM)</span>
                          <span className="text-[10px] font-semibold text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200">
                            {matchedFaceVelocityConfig ? 'Master Matched' : 'Where applicable'}
                          </span>
                        </div>
                      }
                    >
                      <Input
                        type="number"
                        step="any"
                        name="faceVelocity"
                        placeholder={isFetchingFaceVelocity ? 'Searching...' : 'Optional (FPM)'}
                        value={formData.faceVelocity}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFormData((prev) => ({
                            ...prev,
                            faceVelocity: val,
                            faceVelocityMaster: '',
                          }));
                        }}
                        readOnly={Boolean(matchedFaceVelocityConfig)}
                        disabled={submitting || Boolean(matchedFaceVelocityConfig)}
                        className={matchedFaceVelocityConfig ? 'bg-slate-50 cursor-not-allowed font-medium text-slate-800' : ''}
                      />
                    </FormField>

                    <FormField label="Airflow (CFM)">
                      <Input
                        type="number"
                        step="any"
                        name="cfm"
                        placeholder="Optional (CFM)"
                        value={formData.cfm}
                        onChange={handleChange}
                        disabled={submitting}
                      />
                    </FormField>
                  </div>

                  {/* Face Velocity lookup banners & Cartridge Dimensional Summary */}
                  {formData.productType === 'FILTER' && (
                    <div className="space-y-2.5">
                      {isFetchingFaceVelocity && (
                        <div className="bg-blue-50/90 rounded-xl border border-blue-200 p-3 flex items-center gap-2.5 text-xs text-blue-900 shadow-2xs">
                          <div className="w-4 h-4 border-2 border-blue-600 border-t-transparent rounded-full animate-spin shrink-0" />
                          <span className="font-semibold text-blue-950">Looking up matching Filter Grade and Length/Height range...</span>
                        </div>
                      )}
                      {matchedFaceVelocityConfig && (
                        <div className="bg-emerald-50/90 rounded-xl border border-emerald-200 p-3 flex items-center gap-2.5 text-xs text-emerald-900 shadow-2xs">
                          <Gauge size={16} className="text-emerald-700 shrink-0" />
                          <span>
                            Face Velocity Master Matched: <strong>{matchedFaceVelocityConfig.faceVelocity} FPM</strong> (Length {matchedFaceVelocityConfig.minDepth}–{matchedFaceVelocityConfig.maxDepth} mm)
                          </span>
                        </div>
                      )}
                      {!isFetchingFaceVelocity && faceVelocityAmbiguityError && (
                        <div className="bg-red-50 rounded-xl border border-red-300 p-3 flex items-center gap-2 text-xs text-red-900">
                          <AlertTriangle size={16} className="text-red-600 shrink-0" />
                          <span>{faceVelocityAmbiguityError}</span>
                        </div>
                      )}
                      {!isFetchingFaceVelocity && faceVelocityLookupAttempted && !matchedFaceVelocityConfig && !faceVelocityAmbiguityError && formData.filterGrade && formData.filterLength && (
                        <div className="bg-slate-50 rounded-xl border border-slate-200 p-2.5 flex items-center gap-2 text-[11px] text-slate-600">
                          <Info size={15} className="text-blue-500 shrink-0" />
                          <span>
                            No Face Velocity Master range matched this Cartridge length. You may enter <strong>Face / Media Velocity (FPM)</strong> and <strong>Airflow (CFM)</strong> manually above if applicable.
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  <div className={`p-3.5 rounded-xl border transition-all ${calculatedInnerDimensions.validationError ? 'bg-red-50/70 border-red-200' : 'bg-purple-50/50 border-purple-200'}`}>
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-200/60 pb-2 mb-3">
                      <div className="flex items-center gap-2">
                        <div className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold text-xs ${calculatedInnerDimensions.validationError ? 'bg-red-600 text-white' : 'bg-purple-600 text-white'}`}>
                          <Disc size={14} />
                        </div>
                        <div>
                          <span className="text-xs font-bold text-slate-800">Cartridge Dimensional Summary (MM)</span>
                          <span className="text-[10px] text-slate-500 block">Cylindrical cartridge dimensions ({filterType || 'DIN/LUG'})</span>
                        </div>
                      </div>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-purple-100 text-purple-800 border border-purple-200">
                        {filterType || 'CARTRIDGE'} Construction
                      </span>
                    </div>
                    {calculatedInnerDimensions.validationError ? (
                      <div className="flex items-center gap-2 text-xs text-red-700 bg-red-100/90 px-3 py-2 rounded-lg border border-red-200 font-medium">
                        <AlertTriangle size={16} className="text-red-600 shrink-0" />
                        <span>{calculatedInnerDimensions.validationError}</span>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        <div className="bg-white/80 p-2.5 rounded-lg border border-slate-200/80 shadow-2xs">
                          <span className="text-[10px] text-slate-500 uppercase font-semibold block">Outer Diameter (MM)</span>
                          <strong className="text-sm font-mono font-bold text-slate-900">
                            {calculatedInnerDimensions.outerDiameter ? `${calculatedInnerDimensions.outerDiameter} mm` : '—'}
                          </strong>
                        </div>
                        <div className="bg-white/80 p-2.5 rounded-lg border border-slate-200/80 shadow-2xs">
                          <span className="text-[10px] text-slate-500 uppercase font-semibold block">Inner / Core Dia (MM)</span>
                          <strong className="text-sm font-mono font-bold text-slate-900">
                            {calculatedInnerDimensions.innerDiameter ? `${calculatedInnerDimensions.innerDiameter} mm` : '—'}
                          </strong>
                        </div>
                        <div className="bg-white/80 p-2.5 rounded-lg border border-slate-200/80 shadow-2xs">
                          <span className="text-[10px] text-slate-500 uppercase font-semibold block">Length / Height (MM)</span>
                          <strong className="text-sm font-mono font-bold text-slate-900">{calculatedInnerDimensions.displayInnerL}</strong>
                        </div>
                        <div className="bg-white/80 p-2.5 rounded-lg border border-slate-200/80 shadow-2xs">
                          <span className="text-[10px] text-slate-500 uppercase font-semibold block">Cartridge Size</span>
                          <strong className="text-xs font-mono font-bold text-purple-700 truncate block">{calculatedInnerDimensions.summaryOuter}</strong>
                        </div>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 items-end">
                    <FormField label="Length (MM)" required>
                      <Input
                        type="number"
                        step="any"
                        name="filterLength"
                        placeholder="e.g. 610"
                        value={formData.filterLength}
                        onChange={handleChange}
                        disabled={submitting}
                      />
                    </FormField>

                    <FormField label="Breadth (MM)" required>
                      <Input
                        type="number"
                        step="any"
                        name="filterWidth"
                        placeholder="e.g. 610"
                        value={formData.filterWidth}
                        onChange={handleChange}
                        disabled={submitting}
                      />
                    </FormField>

                    <FormField label="Depth (MM)" required>
                      <Input
                        type="number"
                        step="any"
                        name="filterDepth"
                        placeholder="e.g. 150"
                        value={formData.filterDepth}
                        onChange={handleChange}
                        disabled={submitting}
                      />
                    </FormField>

                    <FormField
                      label={
                        <div className="flex items-center justify-between gap-1 w-full">
                          <span>Face Velocity (FPM)</span>
                          <span className="text-[10px] font-semibold text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200">
                            Fetched from Face Velocity Master
                          </span>
                        </div>
                      }
                    >
                      <Input
                        type="text"
                        name="faceVelocity"
                        placeholder={isFetchingFaceVelocity ? "Searching..." : (matchedFaceVelocityConfig ? `${formData.faceVelocity} FPM` : "Auto-fetched")}
                        value={formData.faceVelocity ? `${formData.faceVelocity} FPM` : ''}
                        readOnly
                        disabled
                        className="bg-slate-50 cursor-not-allowed font-medium text-slate-800"
                      />
                    </FormField>

                    <FormField label="Airflow (CFM)">
                      <div className="h-[38px] flex items-center justify-center bg-blue-50 border border-blue-200 rounded-md font-mono font-bold text-blue-700 text-xs">
                        {calculatedCfm !== null ? `${calculatedCfm} CFM` : '—'}
                      </div>
                    </FormField>
                  </div>

                  {/* Face Velocity Master Lookup Status & Parameters */}
                  {formData.productType === 'FILTER' && (
                    <div className="space-y-2.5">
                      {isFetchingFaceVelocity && (
                        <div className="bg-blue-50/90 rounded-xl border border-blue-200 p-3 flex items-center gap-2.5 text-xs text-blue-900 shadow-2xs">
                          <div className="w-4 h-4 border-2 border-blue-600 border-t-transparent rounded-full animate-spin shrink-0" />
                          <div>
                            <span className="font-semibold block text-blue-950">Searching Face Velocity Master configuration...</span>
                            <span className="text-blue-700 text-[11px]">Looking up matching Filter Grade and Depth range...</span>
                          </div>
                        </div>
                      )}

                      {matchedFaceVelocityConfig && (
                        <div className="bg-emerald-50/90 rounded-xl border border-emerald-200 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                              <Gauge size={16} />
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-bold text-emerald-950">Face Velocity Master Matched</span>
                                <span className="text-[10px] font-semibold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded border border-emerald-200">
                                  Depth {matchedFaceVelocityConfig.minDepth}–{matchedFaceVelocityConfig.maxDepth} mm
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-emerald-900 mt-1 font-medium">
                                <span>Grade: <strong>{selectedFg?.filterGrade || matchedFaceVelocityConfig.filterGrade?.filterGrade || 'Selected'}</strong></span>
                                <span>•</span>
                                <span>Face Velocity: <strong>{matchedFaceVelocityConfig.faceVelocity} FPM</strong></span>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {!isFetchingFaceVelocity && faceVelocityAmbiguityError && (
                        <div className="bg-red-50 rounded-xl border border-red-300 p-3.5 flex items-start gap-2.5 text-xs text-red-950 shadow-2xs">
                          <AlertTriangle size={18} className="text-red-600 shrink-0 mt-0.5" />
                          <div className="space-y-1">
                            <span className="font-bold block text-red-950">Configuration Ambiguity Error</span>
                            <p className="text-red-900 text-xs leading-relaxed">{faceVelocityAmbiguityError}</p>
                          </div>
                        </div>
                      )}

                      {!isFetchingFaceVelocity && faceVelocityLookupAttempted && !matchedFaceVelocityConfig && !faceVelocityAmbiguityError && formData.filterGrade && formData.filterDepth && (
                        <div className="bg-amber-50 rounded-xl border border-amber-300 p-3.5 flex items-start gap-2.5 text-xs text-amber-950 shadow-2xs">
                          <AlertTriangle size={18} className="text-amber-600 shrink-0 mt-0.5" />
                          <div className="space-y-1">
                            <span className="font-bold block text-amber-950">No matching Face Velocity Master configuration found</span>
                            <p className="text-amber-900 text-xs leading-relaxed">
                              No matching Face Velocity Master configuration found for the selected Filter Grade and Depth. Please configure the required depth range.
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Calculated Inner Dimensions Summary */}
                  <div
                    className={`p-3.5 rounded-xl border transition-all ${calculatedInnerDimensions.validationError
                      ? 'bg-red-50/70 border-red-200'
                      : calculatedInnerDimensions.isFlange
                        ? 'bg-emerald-50/60 border-emerald-200'
                        : 'bg-blue-50/60 border-blue-200'
                      }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-200/60 pb-2 mb-3">
                      <div className="flex items-center gap-2">
                        <div
                          className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold text-xs ${calculatedInnerDimensions.validationError
                            ? 'bg-red-600 text-white'
                            : calculatedInnerDimensions.isFlange
                              ? 'bg-emerald-600 text-white'
                              : 'bg-blue-600 text-white'
                            }`}
                        >
                          <Layers size={14} />
                        </div>
                        <div>
                          <span className="text-xs font-bold text-slate-800">Calculated Inner Dimensions (MM)</span>
                          <span className="text-[10px] text-slate-500 block">Auto-calculated in real time from outer dimensions (Read-only)</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {calculatedInnerDimensions.isFlange ? (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200">
                            −60 mm Flange Allowance (30 mm per side)
                          </span>
                        ) : (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-blue-100 text-blue-800 border border-blue-200">
                            BOX Construction (Inner = Outer)
                          </span>
                        )}
                      </div>
                    </div>

                    {calculatedInnerDimensions.validationError ? (
                      <div className="flex items-center gap-2 text-xs text-red-700 bg-red-100/90 px-3 py-2 rounded-lg border border-red-200 font-medium">
                        <AlertTriangle size={16} className="text-red-600 shrink-0" />
                        <span>{calculatedInnerDimensions.validationError}</span>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        <div className="bg-white/80 p-2.5 rounded-lg border border-slate-200/80 shadow-2xs">
                          <span className="text-[10px] text-slate-500 uppercase font-semibold block">Inner Length (MM)</span>
                          <strong className="text-sm font-mono font-bold text-slate-900">{calculatedInnerDimensions.displayInnerL}</strong>
                          {calculatedInnerDimensions.isFlange && calculatedInnerDimensions.innerLength !== null ? (
                            <span className="text-[9.5px] text-emerald-700 block mt-0.5 font-medium">{formData.filterLength} − 60 mm</span>
                          ) : (
                            <span className="text-[9.5px] text-slate-400 block mt-0.5">Equal to outer length</span>
                          )}
                        </div>
                        <div className="bg-white/80 p-2.5 rounded-lg border border-slate-200/80 shadow-2xs">
                          <span className="text-[10px] text-slate-500 uppercase font-semibold block">Inner Width (MM)</span>
                          <strong className="text-sm font-mono font-bold text-slate-900">{calculatedInnerDimensions.displayInnerW}</strong>
                          {calculatedInnerDimensions.isFlange && calculatedInnerDimensions.innerWidth !== null ? (
                            <span className="text-[9.5px] text-emerald-700 block mt-0.5 font-medium">{formData.filterWidth} − 60 mm</span>
                          ) : (
                            <span className="text-[9.5px] text-slate-400 block mt-0.5">Equal to outer width</span>
                          )}
                        </div>
                        <div className="bg-white/80 p-2.5 rounded-lg border border-slate-200/80 shadow-2xs">
                          <span className="text-[10px] text-slate-500 uppercase font-semibold block">Inner Depth (MM)</span>
                          <strong className="text-sm font-mono font-bold text-slate-900">{calculatedInnerDimensions.displayInnerD}</strong>
                          <span className="text-[9.5px] text-slate-400 block mt-0.5">Depth unchanged</span>
                        </div>
                        <div className="bg-white/80 p-2.5 rounded-lg border border-slate-200/80 shadow-2xs">
                          <span className="text-[10px] text-slate-500 uppercase font-semibold block">Inner / Core Size</span>
                          <strong className="text-xs font-mono font-bold text-indigo-700 truncate block">{calculatedInnerDimensions.summaryInner}</strong>
                          <span className="text-[9.5px] text-indigo-600 block mt-0.5">Active airflow area</span>
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* STEP 3 (NON-FILTER): PRODUCT CONFIG & SPECIFICATIONS     */}
        {/* ======================================================== */}
        {
          currentStep === 3 && !isFilter && (
            <div className="space-y-4">
              <div className="flex items-center justify-between bg-slate-50 border border-slate-200 p-2.5 rounded-xl">
                <span className="font-bold text-slate-800 text-xs uppercase tracking-wider">
                  Step 3 – Product Specifications & Configuration
                </span>
                <span className="text-[10.5px] bg-slate-200 text-slate-700 font-semibold px-2 py-0.5 rounded">
                  Group: {formData.productType}
                </span>
              </div>

              {/* Required Category Specifications */}
              {requiredSpecs.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <span className="font-bold text-slate-800 text-xs">Required Category Specifications</span>
                    <span className="text-[10.5px] text-slate-500">Mandatory parameters</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {requiredSpecs.map((spec) => renderSpecInput(spec, true))}
                  </div>
                </div>
              )}

              {/* Optional Category Specifications */}
              {optionalSpecs.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <span className="font-bold text-slate-800 text-xs">Optional Category Specifications</span>
                    <span className="text-[10.5px] text-slate-500">Additional parameters</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {optionalSpecs.map((spec) => renderSpecInput(spec, false))}
                  </div>
                </div>
              )}

              {requiredSpecs.length === 0 && optionalSpecs.length === 0 && (
                <div className="bg-white border border-slate-200 rounded-xl p-6 text-center text-slate-500">
                  <p className="text-xs">No additional category specifications configured for this category.</p>
                  <p className="text-[11px] text-slate-400 mt-1">Click Next to review and save the item.</p>
                </div>
              )}
            </div>
          )
        }

        {/* ======================================================== */}
        {/* STEP 4: REVIEW & SAVE                                    */}
        {/* ======================================================== */}
        {
          currentStep === 4 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between bg-emerald-50 border border-emerald-200 p-2.5 rounded-xl">
                <span className="font-bold text-emerald-950 text-xs uppercase tracking-wider">
                  Step 4 – Review Configuration & Save Item
                </span>
                <span className="text-[10.5px] bg-emerald-100 text-emerald-800 font-semibold px-2 py-0.5 rounded border border-emerald-200">
                  Final Review
                </span>
              </div>

              {/* Final Review Summary Card */}
              <div className="bg-white border border-slate-200 rounded-xl p-4.5 shadow-2xs space-y-3.5">
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider border-b border-slate-100 pb-2">
                  Item Configuration Summary
                </h4>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                    <span className="text-[10px] text-slate-500 uppercase block font-semibold">Item Code</span>
                    <strong className="text-xs font-mono font-bold text-blue-700">{displayItemCode}</strong>
                  </div>

                  <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200 col-span-2 sm:col-span-3">
                    <span className="text-[10px] text-slate-500 uppercase block font-semibold">Item Name</span>
                    <strong className="text-xs font-bold text-slate-900 truncate block">{formData.itemName || '—'}</strong>
                  </div>

                  <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                    <span className="text-[10px] text-slate-500 uppercase block font-semibold">Item Group</span>
                    <strong className="text-xs text-slate-800">{formData.productType}</strong>
                  </div>

                  <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                    <span className="text-[10px] text-slate-500 uppercase block font-semibold">Item Category</span>
                    <strong className="text-xs text-slate-800 truncate block">
                      {itemCategories.find(c => String(c._id) === String(formData.itemCategory))?.categoryName || '—'}
                    </strong>
                  </div>

                  <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                    <span className="text-[10px] text-slate-500 uppercase block font-semibold">Inventory UOM</span>
                    <strong className="text-xs text-slate-800">
                      {uoms.find(u => String(u._id) === String(formData.inventoryUom))?.uomCode || 'NOS'}
                    </strong>
                  </div>

                  {formData.productType === 'RAW_ITEM' && (
                    <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                      <span className="text-[10px] text-slate-500 uppercase block font-semibold">Material (MOC)</span>
                      <strong className="text-xs text-slate-800">
                        {formData.moc || '—'}
                      </strong>
                    </div>
                  )}

                  {formData.productType === 'RAW_ITEM' && (
                    <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                      <span className="text-[10px] text-slate-500 uppercase block font-semibold">No. of Items Per Purchase Unit</span>
                      <strong className="text-xs font-mono text-slate-800">
                        {formData.itemPerPurchaseUnit}
                      </strong>
                    </div>
                  )}

                  {formData.productType === 'RAW_ITEM' && (
                    <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                      <span className="text-[10px] text-slate-500 uppercase block font-semibold">P-Cat Document (PDF)</span>
                      <strong className={`text-xs block truncate ${(pendingPCatFile || formData.pCatUrl) ? 'text-emerald-700' : 'text-red-600'}`}>
                        {pendingPCatFile
                          ? (pendingPCatFile.name || 'Selected PDF (Uploads on Save)')
                          : formData.pCatUrl
                            ? (formData.pCatFileName || 'Uploaded PDF')
                            : 'Missing'}
                      </strong>
                    </div>
                  )}

                  {formData.productType === 'RAW_ITEM' &&
                    formData.submittedPurchasePrice !== '' &&
                    formData.submittedPurchasePrice !== null &&
                    formData.submittedPurchasePrice !== undefined && (
                      <div className="bg-amber-50 p-2.5 rounded-lg border border-amber-200 col-span-2 sm:col-span-4 flex items-center justify-between gap-3">
                        <div>
                          <span className="text-[10px] text-amber-700 uppercase block font-semibold">
                            Submitted Purchase Price (Pending Approval)
                          </span>
                          <strong className="text-xs font-mono font-bold text-slate-900">
                            {formatRawMaterialAmount(
                              formData.submittedPurchasePrice,
                              formData.submittedPurchaseCurrency
                            )}
                            {(() => {
                              const pUomId =
                                formData.submittedPurchasePriceUom ||
                                formData.purchaseUom ||
                                formData.inventoryUom;
                              const pUom = uoms.find((u) => String(u._id) === String(pUomId));
                              return pUom?.uomCode ? ` / ${pUom.uomCode}` : '';
                            })()}
                          </strong>
                          {formData.submittedPriceRemarks && (
                            <span className="text-[11px] text-slate-600 ml-2">
                              ({formData.submittedPriceRemarks})
                            </span>
                          )}
                        </div>
                        <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-amber-100 text-amber-800 border border-amber-300">
                          Pending Approval
                        </span>
                      </div>
                    )}

                  {isFilter && (
                    <>
                      <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                        <span className="text-[10px] text-slate-500 uppercase block font-semibold">Filter Type</span>
                        <strong className="text-xs text-blue-700 font-bold">
                          {FILTER_TYPE_MAP[selectedFilterType]?.label || 'NORMAL FILTER'}
                        </strong>
                      </div>

                      <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                        <span className="text-[10px] text-slate-500 uppercase block font-semibold">Construction</span>
                        <strong className="text-xs text-purple-700 font-bold">{filterType || 'BOX'}</strong>
                      </div>

                      {filterType === 'FLANGE' && formData.flangeType && (
                        <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                          <span className="text-[10px] text-slate-500 uppercase block font-semibold">Flange Type</span>
                          <strong className="text-xs text-emerald-700 font-bold">
                            {(() => {
                              const fd = flangeDesigns.find((f) => String(f._id) === String(formData.flangeType));
                              return fd ? `${fd.designName || fd.drawingName}${fd.designCode ? ` (${fd.designCode})` : ''}` : formData.flangeType;
                            })()}
                          </strong>
                        </div>
                      )}

                      <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                        <span className="text-[10px] text-slate-500 uppercase block font-semibold">Rate / Unit (₹)</span>
                        <strong className="text-xs font-mono font-bold text-emerald-700">
                          {formData.ratePerUnit !== '' &&
                          formData.ratePerUnit !== null &&
                          formData.ratePerUnit !== undefined &&
                          Number(formData.ratePerUnit) > 0
                            ? `₹${Number(formData.ratePerUnit).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                            : 'Not Assigned'}
                        </strong>
                      </div>

                      {!isCombination && (
                        <>
                          <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                            <span className="text-[10px] text-slate-500 uppercase block font-semibold">Grade / Micron</span>
                            <strong className="text-xs text-slate-800">
                              {selectedFg?.filterGrade || 'Grade'} {selectedMicron ? `(${selectedMicron} µm)` : ''}
                            </strong>
                          </div>

                          <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                            <span className="text-[10px] text-slate-500 uppercase block font-semibold">No. of Folds</span>
                            <strong className="text-xs text-slate-800">
                              {selectedVariantObj?.noOfFolds || formData.noOfFolds || <span className="text-amber-600 font-normal italic">Not configured</span>}
                            </strong>
                          </div>
                        </>
                      )}

                      <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                        <span className="text-[10px] text-slate-500 uppercase block font-semibold">Operating Temperature</span>
                        <strong className="text-xs text-slate-800 font-mono">
                          {formData.temperatureRange || (formData.temperatureRating ? (String(formData.temperatureRating).includes('°') ? formData.temperatureRating : `${formData.temperatureRating} °C`) : '—')}
                        </strong>
                      </div>

                      <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                        <span className="text-[10px] text-slate-500 uppercase block font-semibold">Bonding Adhesive</span>
                        <strong className="text-xs text-slate-800">
                          {formData.bonding || 'PU'}
                        </strong>
                      </div>

                      <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                        <span className="text-[10px] text-slate-500 uppercase block font-semibold">Gasket MOC</span>
                        <strong className="text-xs text-teal-700 font-bold">
                          {formData.gasketMoc || 'EPDM'}
                        </strong>
                      </div>

                      <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                        <span className="text-[10px] text-slate-500 uppercase block font-semibold">Material (MOC)</span>
                        <strong className="text-xs text-slate-800">
                          {formData.moc || '—'}
                        </strong>
                      </div>

                      {isCombination ? (
                        <div className="col-span-2 sm:col-span-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {combinationComputed.stages.map((st, sIdx) => (
                            <div key={sIdx} className="bg-amber-50/50 p-3 rounded-lg border border-amber-200 space-y-1">
                              <div className="flex items-center justify-between">
                                <span className="text-[10.5px] font-bold text-slate-800 uppercase">
                                  Stage {sIdx + 1} ({st?.stageConst})
                                </span>
                                <span className="text-[10px] font-mono font-bold text-blue-700">
                                  {st?.cfm ? `${st.cfm} CFM @ ${st.faceVelocity} FPM` : '—'}
                                </span>
                              </div>
                              <div className="text-xs font-semibold text-slate-900">
                                {st?.fgDoc?.filterGrade || 'Grade'} {st?.selectedMicron ? `(${st.selectedMicron} µm)` : ''} • {st?.media || '—'}
                              </div>
                              <div className="text-[11px] font-mono text-slate-700">
                                Outer: {st?.summaryOuter} • Inner: {st?.summaryInner}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : isCartridge ? (
                        <>
                          <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200 col-span-2 sm:col-span-1">
                            <span className="text-[10px] text-slate-500 uppercase block font-semibold">Cartridge Size (OD × ID × L)</span>
                            <strong className="text-xs font-mono font-bold text-slate-900 block truncate">
                              {calculatedInnerDimensions.summaryOuter}
                            </strong>
                          </div>

                          <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                            <span className="text-[10px] text-slate-500 uppercase block font-semibold">Face / Media Velocity</span>
                            <strong className="text-xs text-blue-700 font-bold">
                              {formData.faceVelocity ? `${formData.faceVelocity} FPM` : '—'}
                            </strong>
                          </div>

                          <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                            <span className="text-[10px] text-slate-500 uppercase block font-semibold">Airflow Capacity</span>
                            <strong className="text-xs font-mono font-bold text-blue-700">
                              {calculatedCfm !== null ? `${calculatedCfm} CFM` : '—'}
                            </strong>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200 col-span-2 sm:col-span-1">
                            <span className="text-[10px] text-slate-500 uppercase block font-semibold">Outer Dimensions (L × W × D)</span>
                            <strong className="text-xs font-mono font-bold text-slate-900 block truncate">
                              {calculatedInnerDimensions.summaryOuter}
                            </strong>
                          </div>

                          <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200 col-span-2 sm:col-span-1">
                            <span className="text-[10px] text-slate-500 uppercase block font-semibold">Calculated Inner Dimensions</span>
                            <strong className="text-xs font-mono font-bold text-emerald-800 block truncate">
                              {calculatedInnerDimensions.summaryInner}
                            </strong>
                          </div>

                          <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                            <span className="text-[10px] text-slate-500 uppercase block font-semibold">Face Velocity</span>
                            <strong className="text-xs text-blue-700 font-bold">
                              {formData.faceVelocity ? `${formData.faceVelocity} FPM` : '—'}
                            </strong>
                          </div>

                          <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                            <span className="text-[10px] text-slate-500 uppercase block font-semibold">Airflow Capacity</span>
                            <strong className="text-xs font-mono font-bold text-blue-700">
                              {calculatedCfm !== null ? `${calculatedCfm} CFM` : '—'}
                            </strong>
                          </div>
                        </>
                      )}
                    </>
                  )}
                </div>
              </div>

              {/* Collapsible Advanced Inventory Planning */}
              <div className="border border-slate-200 rounded-xl overflow-hidden bg-white shadow-2xs">
                <button
                  type="button"
                  onClick={() => setShowAdvancedDetails((prev) => !prev)}
                  className="w-full flex items-center justify-between p-3.5 bg-slate-50 hover:bg-slate-100/80 transition-colors text-left font-semibold text-slate-800 text-xs cursor-pointer select-none"
                >
                  <div className="flex items-center gap-2">
                    {showAdvancedDetails ? <ChevronDown size={15} className="text-blue-600" /> : <ChevronRight size={15} className="text-slate-500" />}
                    <span>Advanced Inventory & Storage Controls</span>
                    <span className="text-slate-400 font-normal">
                      (UOM conversions, inventory reorder levels, default bin)
                    </span>
                  </div>
                  <span className="text-[11px] text-blue-600 font-medium">
                    {showAdvancedDetails ? 'Collapse ▲' : 'Expand ▼'}
                  </span>
                </button>

                {showAdvancedDetails && (
                  <div className="p-4 border-t border-slate-200 space-y-4 bg-white">
                    {/* UOM Conversions */}
                    <div>
                      <h5 className="text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-2.5">
                        UOM Conversions & Multipliers
                      </h5>
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                        <FormField label="Purchase UOM" helperText="Unit when purchasing.">
                          <Select
                            name="purchaseUom"
                            value={formData.purchaseUom}
                            onChange={handleChange}
                            disabled={submitting || loadingData}
                          >
                            <option value="">-- Same as Inventory --</option>
                            {uoms.map((u) => (
                              <option key={u._id} value={u._id}>
                                {u.uomCode} — {u.uomName}
                              </option>
                            ))}
                          </Select>
                        </FormField>

                        <FormField label="Sales UOM" helperText="Unit when selling.">
                          <Select
                            name="salesUom"
                            value={formData.salesUom}
                            onChange={handleChange}
                            disabled={submitting || loadingData}
                          >
                            <option value="">-- Same as Inventory --</option>
                            {uoms.map((u) => (
                              <option key={u._id} value={u._id}>
                                {u.uomCode} — {u.uomName}
                              </option>
                            ))}
                          </Select>
                        </FormField>

                        {formData.productType !== 'RAW_ITEM' && (
                          <FormField label="Item / Purchase Unit">
                            <Input
                              type="number"
                              step="any"
                              min="0.000001"
                              name="itemPerPurchaseUnit"
                              value={formData.itemPerPurchaseUnit}
                              onChange={handleChange}
                              disabled={submitting}
                            />
                          </FormField>
                        )}

                        <FormField label="Item / Sales Unit">
                          <Input
                            type="number"
                            step="any"
                            min="0.000001"
                            name="itemPerSalesUnit"
                            value={formData.itemPerSalesUnit}
                            onChange={handleChange}
                            disabled={submitting}
                          />
                        </FormField>
                      </div>
                    </div>

                    {/* Taxation & Storage Controls */}
                    <div className="pt-3 border-t border-slate-100">
                      <h5 className="text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-2.5">
                        Taxation & Storage Location
                      </h5>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <FormField label="HSN / SAC Code">
                          <Input
                            name="hsnCode"
                            placeholder="e.g. 84213920"
                            value={formData.hsnCode}
                            onChange={handleChange}
                            disabled={submitting}
                          />
                        </FormField>

                        <FormField label="Default Storage Bin">
                          <Select
                            name="defaultBin"
                            value={formData.defaultBin}
                            onChange={handleChange}
                            disabled={submitting || loadingData}
                          >
                            <option value="">-- Unassigned --</option>
                            {bins.map((b) => (
                              <option key={b._id} value={b._id}>
                                {b.binCode} {b.zone ? `(${b.zone})` : ''}
                              </option>
                            ))}
                          </Select>
                        </FormField>

                        <FormField label="Catalog Status">
                          <Select
                            name="status"
                            value={formData.status}
                            onChange={handleChange}
                            disabled={submitting}
                          >
                            <option value="active">Active</option>
                            <option value="inactive">Inactive</option>
                          </Select>
                        </FormField>
                      </div>
                    </div>

                    {/* Inventory Levels */}
                    <div className="pt-3 border-t border-slate-100">
                      <h5 className="text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-2.5">
                        Inventory Thresholds & Lead Time
                      </h5>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                        <FormField label="Reorder Level">
                          <Input
                            type="number"
                            name="reorderLevel"
                            value={formData.reorderLevel}
                            onChange={handleChange}
                            disabled={submitting}
                          />
                        </FormField>

                        <FormField label="Reorder Qty">
                          <Input
                            type="number"
                            name="reorderQty"
                            value={formData.reorderQty}
                            onChange={handleChange}
                            disabled={submitting}
                          />
                        </FormField>

                        <FormField label="Min Inventory">
                          <Input
                            type="number"
                            name="minInventory"
                            value={formData.minInventory}
                            onChange={handleChange}
                            disabled={submitting}
                          />
                        </FormField>

                        <FormField label="Max Inventory">
                          <Input
                            type="number"
                            name="maxInventory"
                            value={formData.maxInventory}
                            onChange={handleChange}
                            disabled={submitting}
                          />
                        </FormField>

                        <FormField label="Lead Time (Days)">
                          <Input
                            type="number"
                            name="leadTimeDays"
                            value={formData.leadTimeDays}
                            onChange={handleChange}
                            disabled={submitting}
                          />
                        </FormField>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )
        }
      </div >

      {/* Image Preview Zoom Modal */}
      {
        previewImageModalOpen && formData.imageUrl && (
          <Modal
            isOpen={previewImageModalOpen}
            onClose={() => setPreviewImageModalOpen(false)}
            title="Item Photo Preview"
            maxWidth="500px"
          >
            <div className="flex flex-col items-center justify-center p-2">
              <img
                src={formData.imageUrl}
                alt={formData.itemName}
                className="max-h-[380px] w-auto rounded object-contain border border-slate-200"
              />
              <div className="mt-3 flex justify-end w-full">
                <Button variant="secondary" onClick={() => setPreviewImageModalOpen(false)}>
                  Close
                </Button>
              </div>
            </div>
          </Modal>
        )
      }

      {/* Duplicate Configuration Confirmation Modal */}
      <DuplicateItemConfirmModal
        isOpen={duplicateCheckState.open}
        duplicates={duplicateCheckState.duplicates}
        incomingSummary={duplicateCheckState.incomingSummary}
        submitting={submitting}
        onConfirm={handleConfirmDuplicateCreate}
        onCancel={handleCancelDuplicateCreate}
      />
    </Modal >
  );
};

export default ItemFormModal;
