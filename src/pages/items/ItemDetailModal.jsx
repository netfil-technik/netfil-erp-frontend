import React, { useState, useEffect } from 'react';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import StatusBadge from '../../components/ui/StatusBadge';
import Alert from '../../components/ui/Alert';
import {
  useGetItemByIdQuery,
  useGetItemSpecificationsQuery,
  useRemoveItemSpecificationMutation,
  useGetRawMaterialPriceHistoryQuery,
} from '../../features/products/productsApi';
import {
  formatRawMaterialAmount,
  resolveCatalogPriceDisplay,
} from '../../utils/rawMaterialPriceHelper';
import { formatItemCodeWithCategory, getProductTypeLabel } from '../../utils/itemListingFilters';
import { Edit, Sliders, Layers, Package, Scale, ShieldCheck, FileText, History, Maximize2, Wind, Trash2 } from 'lucide-react';

const ItemDetailModal = ({ item: initialItem, isOpen, onClose, onEdit, canEdit }) => {
  const [activeTab, setActiveTab] = useState('general'); // 'general' | 'specifications' | 'uom' | 'inventory' | 'accounting_history'
  const [removeItemSpecMutation] = useRemoveItemSpecificationMutation();
  const [deletingSpecId, setDeletingSpecId] = useState(null);
  const [specError, setSpecError] = useState('');
  const [specSuccess, setSpecSuccess] = useState('');

  const {
    data: itemDetailData,
    isLoading: loadingItemDetails,
    isFetching: fetchingItemDetails,
  } = useGetItemByIdQuery(initialItem?._id, {
    skip: !isOpen || !initialItem?._id
  });

  const item = itemDetailData?.item || initialItem;
  const detailsLoaded = Boolean(itemDetailData?.item);
  const isWaitingForVariantDetails = Boolean(initialItem?._id) && !detailsLoaded && (loadingItemDetails || fetchingItemDetails);

  const { data: specsData, isLoading: loadingSpecs } = useGetItemSpecificationsQuery(item?._id, {
    skip: !isOpen || !item?._id
  });

  const isRawMaterialItem = (item?.productType || (!item?.filterGrade ? 'RAW_ITEM' : 'FILTER')) === 'RAW_ITEM';
  const usePriceHistoryHook = useGetRawMaterialPriceHistoryQuery || (() => ({ data: null, isLoading: false }));
  const { data: priceHistoryData, isLoading: loadingPriceHistory } = usePriceHistoryHook(item?._id, {
    skip: !isOpen || !item?._id || !isRawMaterialItem,
  });

  const specifications = specsData?.specifications || [];
  const priceHistory = priceHistoryData?.history || [];
  const catalogPriceDisplay = resolveCatalogPriceDisplay(item);

  useEffect(() => {
    if (isOpen) {
      setActiveTab('general');
      setSpecError('');
      setSpecSuccess('');
    }
  }, [isOpen]);

  const handleDeleteSpecification = async (specId, specName) => {
    if (!window.confirm(`Are you sure you want to delete "${specName}" from this item?`)) {
      return;
    }

    setDeletingSpecId(specId);
    setSpecError('');
    setSpecSuccess('');

    try {
      await removeItemSpecMutation({
        itemId: item._id,
        specificationId: specId,
      }).unwrap();
      setSpecSuccess(`Specification "${specName}" deleted successfully.`);
    } catch (err) {
      console.error('Delete item specification error:', err);
      setSpecError(err?.data?.message || err?.message || 'Failed to delete specification');
    } finally {
      setDeletingSpecId(null);
    }
  };

  if (!isOpen || !item) return null;

  const displayItemCode = formatItemCodeWithCategory(item.itemCode, item.itemCategory?.categoryCode);

  const formatBondingDisplay = (val) => {
    if (!val) return '—';
    if (val === 'White Adhesive (Ceramic)' || val === 'White Adhesive') {
      return 'Silicon based Ceramic';
    }
    return val;
  };

  const formatTempDisplay = (val) => {
    if (val === null || val === undefined || val === '') return '—';
    const str = String(val).trim();
    return str.includes('°') ? str : `${str} °C`;
  };

  const isFilterItem = item.productType === 'FILTER' || !!item.constructionType || !!item.filterLength || !!item.outerDiameter || !!item.filterGrade;
  const selectedGradeVariant = item.gradeVariant || null;
  const gradeConfigurationsCount = typeof item.gradeConfigurationsCount === 'number'
    ? item.gradeConfigurationsCount
    : (Array.isArray(item.filterGrade?.variants) ? item.filterGrade.variants.length : null);
  const rawItemFt = String(item.filterType || '').toUpperCase();
  const rawItemConst = String(item.constructionType || '').toUpperCase();
  const itemConstType = ['BOX', 'FLANGE', 'DIN', 'LUG'].includes(rawItemConst)
    ? rawItemConst
    : (['BOX', 'FLANGE', 'DIN', 'LUG'].includes(rawItemFt) ? rawItemFt : '');
  const itemFilterCategoryType = (rawItemFt === 'CARTRIDGE' || ['DIN', 'LUG'].includes(itemConstType))
    ? 'CARTRIDGE'
    : (rawItemFt === 'COMBINATION' || (Array.isArray(item.combinationStages) && item.combinationStages.length > 0))
      ? 'COMBINATION'
      : 'NORMAL';
  const itemFilterTypeLabel = itemFilterCategoryType === 'CARTRIDGE'
    ? 'CARTRIDGE FILTER'
    : itemFilterCategoryType === 'COMBINATION'
      ? 'COMBINATION FILTER'
      : 'NORMAL FILTER';
  const isFlangeItem = itemConstType === 'FLANGE';
  const isCartridgeItem = itemFilterCategoryType === 'CARTRIDGE';
  const isCombinationItem = itemFilterCategoryType === 'COMBINATION';
  const itemInnerL = item.innerLength ?? item.filterLength ?? (item.outerLength ? (isFlangeItem ? Number(item.outerLength) - 60 : Number(item.outerLength)) : null);
  const itemInnerW = item.innerWidth ?? item.filterWidth ?? (item.outerWidth ? (isFlangeItem ? Number(item.outerWidth) - 60 : Number(item.outerWidth)) : null);
  const itemInnerD = item.innerDepth ?? item.filterDepth ?? item.outerDepth;

  const itemOverallL = item.outerLength ?? item.overallLength ?? (item.filterLength ? (isFlangeItem ? Number(item.filterLength) + 60 : Number(item.filterLength)) : null);
  const itemOverallW = item.outerWidth ?? item.overallWidth ?? (item.filterWidth ? (isFlangeItem ? Number(item.filterWidth) + 60 : Number(item.filterWidth)) : null);
  const itemOverallD = item.outerDepth ?? item.overallDepth ?? item.filterDepth;

  const filterSpecsList = isFilterItem ? [
    ...(isCombinationItem && Array.isArray(item.combinationStages) && item.combinationStages.length === 2
      ? item.combinationStages.flatMap((st, idx) => ([
          {
            label: `Stage ${idx + 1} (${st.constructionType})`,
            value: `${st.filterGrade?.filterGrade || 'Grade'}${st.micronRating ? ` (${st.micronRating} µm)` : ''} — ${st.outerLength} × ${st.outerWidth} × ${st.outerDepth} mm`
          },
          st.media ? { label: `Stage ${idx + 1} Media`, value: st.media } : null,
          st.cfm ? { label: `Stage ${idx + 1} Airflow`, value: `${st.cfm} CFM @ ${st.faceVelocity || '—'} FPM` } : null,
        ]))
      : isCartridgeItem ? [
        item.outerDiameter ? { label: 'Outer Diameter', value: `${item.outerDiameter} mm` } : null,
        item.innerDiameter ? { label: 'Inner / Core Diameter', value: `${item.innerDiameter} mm` } : null,
        itemOverallL ? { label: 'Length / Height', value: `${itemOverallL} mm` } : null,
      ] : [
        itemInnerL ? { label: 'Inner Body Length', value: `${itemInnerL} mm` } : null,
        itemInnerW ? { label: 'Inner Body Width', value: `${itemInnerW} mm` } : null,
        itemInnerD ? { label: 'Inner Body Depth', value: `${itemInnerD} mm` } : null,
        (itemOverallL && itemOverallW && itemOverallD) ? {
          label: isFlangeItem ? 'Outer Flange Dimensions' : 'Outer Box Dimensions',
          value: `${itemOverallL} × ${itemOverallW} × ${itemOverallD} mm${isFlangeItem ? ' (Flange)' : ' (Box)'}`
        } : ((item.overallBoxConstruction || item.boxConstruction) ? { label: 'Overall Box Dimensions', value: item.overallBoxConstruction || item.boxConstruction } : null),
      ]),
    { label: 'Filter Type', value: itemFilterTypeLabel },
    !isCombinationItem && item.cfm ? { label: 'Airflow Capacity', value: `${item.cfm} CFM` } : null,
    !isCombinationItem && item.faceVelocity ? { label: isCartridgeItem ? 'Face / Media Velocity' : 'Face Velocity', value: `${item.faceVelocity} FPM` } : null,
    item.media ? { label: 'Media', value: item.media } : null,
    itemConstType ? { label: 'Construction', value: itemConstType } : null,
    (item.flangeType && (item.flangeType?.designName || item.flangeType?.drawingName || item.flangeType?.designCode))
      ? { label: 'Flange Profile', value: item.flangeType?.designName || item.flangeType?.drawingName || item.flangeType?.designCode }
      : null,
    item.moc ? { label: 'MOC', value: item.moc } : null,
    item.bonding ? { label: 'Bonding Adhesive', value: formatBondingDisplay(item.bonding) } : null,
    (item.temperatureRange || (item.temperatureRating !== null && item.temperatureRating !== undefined))
      ? { label: 'Rated Operating Temp', value: formatTempDisplay(item.temperatureRange || item.temperatureRating) }
      : null,
    item.filterGrade?.filterGrade ? { label: 'Filter Grade', value: item.filterGrade.filterGrade } : null
  ].filter(Boolean) : [];

  const renderFilterDimensionsCard = () => {
    const rawFt = String(item.filterType || '').toUpperCase();
    const rawCt = String(item.constructionType || '').toUpperCase();
    const constType = ['BOX', 'FLANGE', 'DIN', 'LUG'].includes(rawCt)
      ? rawCt
      : (['BOX', 'FLANGE', 'DIN', 'LUG'].includes(rawFt) ? rawFt : '');
    const isFlange = constType === 'FLANGE';
    const isCartridge = rawFt === 'CARTRIDGE' || ['DIN', 'LUG'].includes(constType);
    const isCombination = rawFt === 'COMBINATION' || (Array.isArray(item.combinationStages) && item.combinationStages.length === 2);
    const filterTypeBadge = isCartridge ? 'CARTRIDGE FILTER' : isCombination ? 'COMBINATION FILTER' : 'NORMAL FILTER';
    const innerL = item.innerLength ?? item.filterLength ?? item.grade_items?.height;
    const innerW = item.innerWidth ?? item.filterWidth ?? item.grade_items?.width;
    const innerD = item.innerDepth ?? item.filterDepth ?? item.grade_items?.length;
    const outerL = item.outerLength ?? item.overallLength ?? item.overallFlangeLength ?? (innerL ? (isFlange ? Number(innerL) + 60 : Number(innerL)) : null);
    const outerW = item.outerWidth ?? item.overallWidth ?? item.overallFlangeWidth ?? (innerW ? (isFlange ? Number(innerW) + 60 : Number(innerW)) : null);
    const outerD = item.outerDepth ?? item.overallDepth ?? (item.overallFlangeDepth !== null && item.overallFlangeDepth !== undefined ? item.overallFlangeDepth : innerD);

    return (
      <div className="border border-blue-200 bg-blue-50/50 rounded-md p-3.5">
        <div className="text-[11px] text-blue-900 uppercase font-bold mb-2.5 flex items-center justify-between flex-wrap gap-1.5">
          <span className="flex items-center gap-1.5">
            <Maximize2 size={14} className="text-blue-700" /> Filter Dimensions & Airflow Specification
          </span>
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-semibold bg-white text-slate-700 border border-slate-200 px-2 py-0.5 rounded uppercase">
              {filterTypeBadge}
            </span>
            <span className="text-[10px] font-semibold bg-blue-100 text-blue-800 border border-blue-200 px-2 py-0.5 rounded uppercase">
              Construction: {constType || 'BOX'}
            </span>
          </div>
        </div>

        {isCombination && Array.isArray(item.combinationStages) && item.combinationStages.length === 2 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            {item.combinationStages.map((st, idx) => (
              <div key={idx} className="bg-white p-3 rounded border border-amber-200 space-y-1.5">
                <div className="flex items-center justify-between border-b border-slate-100 pb-1">
                  <span className="font-bold text-slate-800">
                    Stage {idx + 1}: {st.filterGrade?.filterGrade || 'Grade'} {st.micronRating ? `(${st.micronRating} µm)` : ''}
                  </span>
                  <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${st.constructionType === 'FLANGE' ? 'bg-emerald-100 text-emerald-800' : 'bg-blue-100 text-blue-800'}`}>
                    {st.constructionType}
                  </span>
                </div>
                <div className="text-[11px] text-slate-600">
                  Media: <strong className="text-slate-900">{st.media || '—'}</strong>
                </div>
                <div className="font-mono text-xs font-bold text-slate-900">
                  Outer: {st.outerLength || '—'} × {st.outerWidth || '—'} × {st.outerDepth || '—'} mm
                </div>
                <div className="font-mono text-[11px] text-slate-600">
                  Inner: {st.innerLength || '—'} × {st.innerWidth || '—'} × {st.innerDepth || '—'} mm
                </div>
                <div className="text-[11px] font-mono font-bold text-emerald-800">
                  {st.cfm ? `${st.cfm} CFM` : '—'} @ {st.faceVelocity || '—'} FPM
                </div>
              </div>
            ))}
          </div>
        ) : isCartridge ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="bg-white p-2.5 rounded border border-blue-100">
              <span className="text-[10px] uppercase font-bold text-slate-500 block">Outer Diameter (MM)</span>
              <div className="font-mono font-bold text-sm text-slate-900 mt-0.5">
                {item.outerDiameter ? `${item.outerDiameter} mm` : '—'}
              </div>
            </div>
            <div className="bg-white p-2.5 rounded border border-blue-100">
              <span className="text-[10px] uppercase font-bold text-slate-500 block">Inner / Core Diameter (MM)</span>
              <div className="font-mono font-bold text-sm text-slate-900 mt-0.5">
                {item.innerDiameter ? `${item.innerDiameter} mm` : '—'}
              </div>
            </div>
            <div className="bg-white p-2.5 rounded border border-blue-100">
              <span className="text-[10px] uppercase font-bold text-slate-500 block">Length / Height (MM)</span>
              <div className="font-mono font-bold text-sm text-slate-900 mt-0.5">
                {outerL || innerL ? `${outerL || innerL} mm` : '—'}
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="bg-white p-2.5 rounded border border-blue-100">
              <span className="text-[10px] uppercase font-bold text-slate-500 block">
                Calculated Inner Dimensions (MM)
              </span>
              <div className="font-mono font-bold text-sm text-slate-900 mt-0.5">
                {innerL || '—'} × {innerW || '—'} × {innerD || '—'} mm
              </div>
              <span className="text-[10px] text-slate-400 block mt-0.5">
                {isFlange ? 'Inner Length × Width × Depth (−60 mm)' : 'Inner Body Length × Width × Depth'}
              </span>
            </div>

            {isFlange ? (
              <div className="bg-white p-2.5 rounded border border-blue-200 bg-blue-50/30">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase font-bold text-blue-700">
                    Outer Dimensions (MM)
                  </span>
                  <span className="text-[9.5px] font-semibold text-blue-700 bg-blue-100 px-1.5 py-0.5 rounded">
                    +60 mm Flange
                  </span>
                </div>
                <div className="font-mono font-bold text-sm text-blue-950 mt-0.5">
                  {outerL || '—'} × {outerW || '—'} × {outerD || '—'} mm
                </div>
                <span className="text-[10px] text-blue-600 block mt-0.5">
                  Outer Length × Outer Width × Depth
                </span>
              </div>
            ) : (
              <div className="bg-white p-2.5 rounded border border-slate-200">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase font-bold text-slate-600">
                    Outer Dimensions (MM)
                  </span>
                  <span className="text-[9.5px] font-semibold text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">
                    Equal to Inner (No Flange)
                  </span>
                </div>
                <div className="font-mono font-bold text-sm text-slate-900 mt-0.5">
                  {outerL || innerL || '—'} × {outerW || innerW || '—'} × {outerD || innerD || '—'} mm
                </div>
                <span className="text-[10px] text-slate-400 block mt-0.5">
                  Equal to inner dimensions (no flange)
                </span>
              </div>
            )}
          </div>
        )}

        {!isCombination && (
          <div className="mt-2.5 p-2 bg-emerald-50 border border-emerald-200 rounded flex items-center justify-between text-xs">
            <span className="text-emerald-800 font-semibold flex items-center gap-1.5">
              <Wind size={13} className="text-emerald-700" />
              {isCartridge ? 'Airflow & Velocity:' : 'Airflow Capacity (from Outer Size):'}
            </span>
            <span className="font-mono font-bold text-emerald-900">
              {item.cfm ? `${item.cfm} CFM` : '—'}
              {isCartridge ? (item.faceVelocity ? ` @ ${item.faceVelocity} FPM` : '') : ` @ ${item.faceVelocity || 500} FPM`}
            </span>
          </div>
        )}

        {isFlange && item.flangeType && (
          <div className="mt-2 text-[11px] text-slate-600">
            Flange Profile: <strong className="text-slate-900">{item.flangeType.designCode ? `${item.flangeType.designCode} — ${item.flangeType.designName}` : (item.flangeType.designName || 'Flange Design')}</strong>
          </div>
        )}
      </div>
    );
  };

  const totalSpecsCount = specifications.length > 0 ? specifications.length : filterSpecsList.length;

  const formatDate = (dateString) => {
    if (!dateString) return '—';
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Item Details — ${displayItemCode}`}
      size="2xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          {canEdit && (
            <Button
              variant="primary"
              icon={Edit}
              onClick={() => {
                onClose();
                onEdit(item);
              }}
            >
              Edit Item
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-3.5">
        {/* Navigation Tabs Header */}
        <div className="border-b border-slate-200 mb-1">
          <div className="flex gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setActiveTab('general')}
              className={`px-3 py-2 text-xs font-medium border-b-2 inline-flex items-center gap-1.5 transition-colors cursor-pointer ${activeTab === 'general'
                  ? 'border-primary-600 text-primary-700 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
            >
              <Package size={14} /> General
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('specifications')}
              className={`px-3 py-2 text-xs font-medium border-b-2 inline-flex items-center gap-1.5 transition-colors cursor-pointer ${activeTab === 'specifications'
                  ? 'border-primary-600 text-primary-700 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
            >
              <Sliders size={14} /> Specifications ({totalSpecsCount})
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('uom')}
              className={`px-3 py-2 text-xs font-medium border-b-2 inline-flex items-center gap-1.5 transition-colors cursor-pointer ${activeTab === 'uom'
                  ? 'border-primary-600 text-primary-700 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
            >
              <Scale size={14} /> UOM & Units
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('inventory')}
              className={`px-3 py-2 text-xs font-medium border-b-2 inline-flex items-center gap-1.5 transition-colors cursor-pointer ${activeTab === 'inventory'
                  ? 'border-primary-600 text-primary-700 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
            >
              <Layers size={14} /> Inventory Controls
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('accounting_history')}
              className={`px-3 py-2 text-xs font-medium border-b-2 inline-flex items-center gap-1.5 transition-colors cursor-pointer ${activeTab === 'accounting_history'
                  ? 'border-primary-600 text-primary-700 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
            >
              <History size={14} /> Accounting & History
            </button>
          </div>
        </div>

        {/* TAB 1: GENERAL */}
        {activeTab === 'general' && (
          <div className="flex flex-col gap-3">
            {item.imageUrl && (
              <div className="flex items-center gap-4 bg-slate-900/90 border border-slate-800 p-3 rounded-lg text-white">
                <div className="w-20 h-20 rounded-md overflow-hidden bg-black/40 shrink-0 border border-slate-700">
                  <img
                    src={item.imageUrl}
                    alt={item.itemName}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold tracking-wider text-blue-400 bg-blue-950/60 px-2 py-0.5 rounded border border-blue-800">
                    Product Image
                  </span>
                  <h4 className="text-sm font-semibold mt-1 text-white">{item.itemName}</h4>
                  <p className="text-xs text-slate-400 font-mono mt-0.5">{displayItemCode}</p>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 p-3.5 rounded-md border border-slate-200">
              <div>
                <div className="text-[11px] text-slate-500 uppercase font-semibold">
                  Item Code
                </div>
                <div className="font-mono text-sm font-bold text-primary-700 mt-0.5">
                  {displayItemCode}
                </div>
              </div>

              <div>
                <div className="text-[11px] text-slate-500 uppercase font-semibold">
                  Item Name
                </div>
                <div className="text-sm font-semibold text-slate-900 mt-0.5">
                  {item.itemName}
                </div>
              </div>

              <div>
                <div className="text-[11px] text-slate-500 uppercase font-semibold mb-1">
                  Account Status
                </div>
                <StatusBadge status={item.status} />
              </div>

              {item.filterType && (
                <div>
                  <div className="text-[11px] text-slate-500 uppercase font-semibold">
                    Filter Type
                  </div>
                  <div className="text-xs font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded inline-block mt-0.5">
                    {item.filterType}
                  </div>
                </div>
              )}

              <div>
                <div className="text-[11px] text-slate-500 uppercase font-semibold">
                  Item Group
                </div>
                <div className="text-xs font-semibold text-slate-800 mt-0.5">
                  {item.itemGroup?.groupName ? `${item.itemGroup.groupName} (${item.itemGroup.groupCode})` : '—'}
                </div>
              </div>

              <div>
                <div className="text-[11px] text-slate-500 uppercase font-semibold">
                  Item Category
                </div>
                <div className="text-xs font-semibold text-slate-800 mt-0.5">
                  {item.itemCategory?.categoryName ? `${item.itemCategory.categoryName} (${item.itemCategory.categoryCode})` : '—'}
                </div>
              </div>

              <div>
                <div className="text-[11px] text-slate-500 uppercase font-semibold">
                  Product Type
                </div>
                <div className="text-xs font-bold text-blue-800 mt-0.5">
                  {getProductTypeLabel(item.productType, item)}
                </div>
              </div>

              <div>
                <div className="text-[11px] text-slate-500 uppercase font-semibold">
                  Item Type
                </div>
                <div className="text-xs capitalize text-slate-800 mt-0.5">
                  {item.itemType || 'Standard'}
                </div>
              </div>

              {(item.productType === 'FILTER' || Boolean(item.filterGrade)) && (
                <div>
                  <div className="text-[11px] text-slate-500 uppercase font-semibold">
                    Rate / Unit (₹)
                  </div>
                  <div className="text-xs font-mono font-bold mt-0.5">
                    {item.ratePerUnit !== null && item.ratePerUnit !== undefined && Number(item.ratePerUnit) > 0 ? (
                      <span className="text-emerald-700">
                        ₹{Number(item.ratePerUnit).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                    ) : (
                      <span className="text-amber-700 font-sans font-medium">Not Assigned</span>
                    )}
                  </div>
                </div>
              )}

              {isRawMaterialItem && (
                <div>
                  <div className="text-[11px] text-slate-500 uppercase font-semibold">
                    Approved Purchase Price
                  </div>
                  <div className="text-xs font-bold mt-0.5">
                    {catalogPriceDisplay.hasApprovedPrice ? (
                      <span className="font-mono text-emerald-700">
                        {catalogPriceDisplay.formattedAmount}
                        {catalogPriceDisplay.uomCode ? ` / ${catalogPriceDisplay.uomCode}` : ''}
                      </span>
                    ) : (
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded text-[10.5px] font-semibold border ${catalogPriceDisplay.statusKey === 'PENDING_APPROVAL'
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                      >
                        {catalogPriceDisplay.statusLabel}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {isRawMaterialItem && (
                <div>
                  <div className="text-[11px] text-slate-500 uppercase font-semibold">
                    No. of Items Per Purchase Unit
                  </div>
                  <div className="text-xs font-mono font-bold text-slate-800 mt-0.5">
                    {item.itemPerPurchaseUnit !== undefined &&
                    item.itemPerPurchaseUnit !== null &&
                    Number(item.itemPerPurchaseUnit) > 0
                      ? item.itemPerPurchaseUnit
                      : 1}
                  </div>
                </div>
              )}

              {isRawMaterialItem && (
                <div>
                  <div className="text-[11px] text-slate-500 uppercase font-semibold">
                    P-Cat Document (PDF)
                  </div>
                  <div className="text-xs font-semibold mt-0.5">
                    {item.pCatUrl ? (
                      <a
                        href={item.pCatUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-blue-700 hover:underline font-medium"
                      >
                        <FileText size={13} />
                        <span>{item.pCatFileName || 'View P-Cat PDF'}</span>
                      </a>
                    ) : (
                      <span className="text-slate-400 italic">Not uploaded</span>
                    )}
                  </div>
                </div>
              )}

              {item.filterGrade && (
                <div className="col-span-1 sm:col-span-3 bg-blue-50 border border-blue-100 rounded-md p-3 mt-1">
                  <div className="text-[11px] text-blue-800 uppercase font-bold mb-2 flex items-center gap-1.5">
                    <Layers size={14} /> Filter Standard Grade Reference
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    <div>
                      <div className="text-[10px] text-blue-600 uppercase font-semibold">Grade</div>
                      <div className="text-sm font-bold text-blue-900 mt-0.5">{item.filterGrade.filterGrade || '—'}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-blue-600 uppercase font-semibold">EUROVENT</div>
                      <div className="text-sm font-bold text-blue-900 mt-0.5">{item.filterGrade.eurovent || '—'}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-blue-600 uppercase font-semibold">ISO</div>
                      <div className="text-sm font-bold text-blue-900 mt-0.5">{item.filterGrade.iso || '—'}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-blue-600 uppercase font-semibold">Variants</div>
                      <div className="text-sm font-bold text-blue-900 mt-0.5">
                        {isWaitingForVariantDetails && gradeConfigurationsCount === null
                          ? 'Loading...'
                          : gradeConfigurationsCount !== null
                            ? `${gradeConfigurationsCount} ${gradeConfigurationsCount === 1 ? 'configuration' : 'configurations'}`
                            : '—'}
                      </div>
                    </div>
                  </div>

                  {selectedGradeVariant ? (
                    <div className="mt-3 pt-3 border-t border-blue-100">
                      <div className="text-[11px] text-blue-800 uppercase font-bold mb-2 flex items-center justify-between gap-2 flex-wrap">
                        <span className="flex items-center gap-1.5">Selected Technical Specification</span>
                        {selectedGradeVariant.variantName && (
                          <span className="text-xs font-bold text-blue-900 bg-white border border-blue-200 px-2.5 py-0.5 rounded normal-case">
                            {selectedGradeVariant.variantName}
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-y-3 gap-x-4 bg-white p-3 rounded border border-blue-100">
                        <div>
                          <div className="text-[10px] text-blue-600 uppercase font-semibold">Grade Variant</div>
                          <div className="text-xs font-semibold text-slate-800 mt-0.5">{selectedGradeVariant.variantName || '—'}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-blue-600 uppercase font-semibold">Class</div>
                          <div className="text-xs font-semibold text-slate-800 mt-0.5">{selectedGradeVariant.filterClass || '—'}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-blue-600 uppercase font-semibold">Construction</div>
                          <div className="text-xs font-semibold text-slate-800 mt-0.5">{selectedGradeVariant.construction || selectedGradeVariant.mountingType || selectedGradeVariant.filterType || '—'}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-blue-600 uppercase font-semibold">Temperature</div>
                          <div className="text-xs font-semibold text-slate-800 mt-0.5">{selectedGradeVariant.temperature || '—'}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-blue-600 uppercase font-semibold">Media</div>
                          <div className="text-xs font-semibold text-slate-800 mt-0.5">{selectedGradeVariant.media || '—'}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-blue-600 uppercase font-semibold">Efficiency</div>
                          <div className="text-xs font-semibold text-slate-800 mt-0.5">{selectedGradeVariant.efficiency || '—'}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-blue-600 uppercase font-semibold">Initial PD</div>
                          <div className="text-xs font-semibold text-slate-800 mt-0.5">{selectedGradeVariant.initialPressureDrop || '—'}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-blue-600 uppercase font-semibold">Final PD</div>
                          <div className="text-xs font-semibold text-slate-800 mt-0.5">{selectedGradeVariant.finalPressureDrop || '—'}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-blue-600 uppercase font-semibold">No. of Folds</div>
                          <div className="text-xs font-semibold text-slate-800 mt-0.5">{selectedGradeVariant.foldRange || selectedGradeVariant.noOfFolds || '—'}</div>
                        </div>
                      </div>
                    </div>
                  ) : isWaitingForVariantDetails ? (
                    <div className="mt-3 pt-3 border-t border-blue-100">
                      <div className="text-xs text-slate-500 font-medium">
                        Loading variant details...
                      </div>
                    </div>
                  ) : (
                    <div className="mt-3 pt-3 border-t border-blue-100">
                      <div className="text-xs text-orange-600 font-semibold flex items-center gap-1.5">
                        Variant not selected
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Filter Dimensions & Airflow Specification Card */}
            {(item.productType === 'FILTER' || item.constructionType || item.filterLength || item.outerDiameter) && renderFilterDimensionsCard()}

            {/* Materials & Thermal on Tab 1 */}
              {((item.mocMaster?.mocName || item.moc) || item.bonding || item.overallBoxConstruction || item.boxConstruction || (item.temperatureRating !== null && item.temperatureRating !== undefined)) && (
                <div className="border border-slate-200 rounded-md p-3 bg-white">
                  <div className="text-[11px] text-slate-700 uppercase font-bold mb-2 flex items-center gap-1.5">
                    <ShieldCheck size={14} className="text-slate-600" /> Construction, Materials & Thermal Specifications
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      {(item.mocMaster?.mocName || item.moc) && (
                        <div className="bg-slate-50 p-2 rounded border border-slate-200">
                          <span className="text-[10px] uppercase font-semibold text-slate-500">Material (MOC)</span>
                          <div className="font-bold text-slate-800 mt-0.5">{item.mocMaster?.mocName || item.moc}</div>
                        </div>
                      )}
                    {(item.overallBoxConstruction || item.boxConstruction) && (
                      <div className="bg-slate-50 p-2 rounded border border-slate-200">
                        <span className="text-[10px] uppercase font-semibold text-slate-500">Overall Box Dimensions</span>
                        <div className="font-bold text-slate-800 mt-0.5">{item.overallBoxConstruction || item.boxConstruction}</div>
                      </div>
                    )}
                    {item.bonding && (
                      <div className="bg-slate-50 p-2 rounded border border-slate-200">
                        <span className="text-[10px] uppercase font-semibold text-slate-500">Bonding Adhesive</span>
                        <div className="font-bold text-slate-800 mt-0.5">{formatBondingDisplay(item.bonding)}</div>
                      </div>
                    )}
                    {(item.temperatureRange || (item.temperatureRating !== null && item.temperatureRating !== undefined)) && (
                      <div className="bg-slate-50 p-2 rounded border border-slate-200">
                        <span className="text-[10px] uppercase font-semibold text-slate-500">Rated Operating Temp</span>
                        <div className="font-bold text-slate-800 mt-0.5">{formatTempDisplay(item.temperatureRange || item.temperatureRating)}</div>
                      </div>
                    )}
                  </div>
                </div>
              )}

            <div className="border border-slate-200 rounded-md p-3 bg-white">
              <div className="text-[11px] text-slate-500 uppercase font-semibold mb-1">
                Item Description & Scope
              </div>
              <div className={`text-xs ${item.description ? 'text-slate-800' : 'text-slate-400'}`}>
                {item.description || 'No detailed description specified.'}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: SPECIFICATIONS */}
        {activeTab === 'specifications' && (
          <div className="flex flex-col gap-3.5">
            {/* 1. Filter Dimensions & Airflow Specification Card */}
            {isFilterItem && renderFilterDimensionsCard()}

            {/* 2. Construction, Materials & Thermal Specifications */}
            {isFilterItem && (
              <div className="border border-slate-200 rounded-md p-3.5 bg-white">
                <div className="text-[11px] text-slate-800 uppercase font-bold mb-2.5 flex items-center gap-1.5">
                  <ShieldCheck size={14} className="text-slate-700" /> Construction, Materials & Thermal Specifications
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3 text-xs">
                  <div className="bg-slate-50 p-2.5 rounded border border-slate-200">
                    <span className="text-[10px] uppercase font-semibold text-slate-500">Material (MOC)</span>
                    <div className="font-bold text-slate-800 mt-0.5">{item.moc || '—'}</div>
                  </div>
                  <div className="bg-slate-50 p-2.5 rounded border border-slate-200">
                    <span className="text-[10px] uppercase font-semibold text-slate-500">Gasket MOC</span>
                    <div className="font-bold text-teal-800 mt-0.5">{item.gasketMoc || '—'}</div>
                  </div>
                  <div className="bg-slate-50 p-2.5 rounded border border-slate-200">
                    <span className="text-[10px] uppercase font-semibold text-slate-500">Overall Box Dimensions</span>
                    <div className="font-bold text-slate-800 mt-0.5">{item.overallBoxConstruction || item.boxConstruction || '—'}</div>
                  </div>
                  <div className="bg-slate-50 p-2.5 rounded border border-slate-200">
                    <span className="text-[10px] uppercase font-semibold text-slate-500">Bonding Adhesive</span>
                    <div className="font-bold text-slate-800 mt-0.5">{formatBondingDisplay(item.bonding)}</div>
                  </div>
                  <div className="bg-slate-50 p-2.5 rounded border border-slate-200">
                    <span className="text-[10px] uppercase font-semibold text-slate-500">Rated Operating Temp</span>
                    <div className="font-bold text-slate-800 mt-0.5">
                      {formatTempDisplay(item.temperatureRange || item.temperatureRating)}
                    </div>
                  </div>
                  <div className="bg-slate-50 p-2.5 rounded border border-slate-200">
                    <span className="text-[10px] uppercase font-semibold text-slate-500">Face Velocity</span>
                    <div className="font-bold text-slate-800 mt-0.5">
                      {isCartridgeItem ? (item.faceVelocity ? `${item.faceVelocity} FPM` : '—') : `${item.faceVelocity || 500} FPM`}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 3. Filter Standard Grade & Variant Specification (if present) */}
            {item.filterGrade && (
              <div className="bg-blue-50/70 border border-blue-200 rounded-md p-3.5">
                <div className="text-[11px] text-blue-900 uppercase font-bold mb-2 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Layers size={14} className="text-blue-700" /> Filter Grade Standard & Variant Specifications
                  </span>
                  <span className="text-xs font-bold text-blue-800 bg-blue-100 px-2 py-0.5 rounded">
                    {item.filterGrade.filterGrade || '—'}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs mb-2">
                  <div className="bg-white p-2 rounded border border-blue-100">
                    <span className="text-[10px] text-blue-600 font-semibold uppercase">EUROVENT</span>
                    <div className="font-bold text-slate-900 mt-0.5">{item.filterGrade.eurovent || '—'}</div>
                  </div>
                  <div className="bg-white p-2 rounded border border-blue-100">
                    <span className="text-[10px] text-blue-600 font-semibold uppercase">ISO 16890 / 29463</span>
                    <div className="font-bold text-slate-900 mt-0.5">{item.filterGrade.iso || '—'}</div>
                  </div>
                  <div className="bg-white p-2 rounded border border-blue-100">
                    <span className="text-[10px] text-blue-600 font-semibold uppercase">Grade Name</span>
                    <div className="font-bold text-slate-900 mt-0.5">{item.filterGrade.filterGrade || '—'}</div>
                  </div>
                </div>

                {selectedGradeVariant ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-white p-2.5 rounded border border-blue-100 text-xs">
                    <div>
                      <div className="text-[10px] text-blue-600 uppercase font-semibold">Grade Variant</div>
                      <div className="text-xs font-semibold text-slate-800 mt-0.5">{selectedGradeVariant.variantName || '—'}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-blue-600 uppercase font-semibold">Class</div>
                      <div className="text-xs font-semibold text-slate-800 mt-0.5">{selectedGradeVariant.filterClass || '—'}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-blue-600 uppercase font-semibold">Construction</div>
                      <div className="text-xs font-semibold text-slate-800 mt-0.5">{selectedGradeVariant.construction || selectedGradeVariant.mountingType || selectedGradeVariant.filterType || '—'}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-blue-600 uppercase font-semibold">Temperature</div>
                      <div className="text-xs font-semibold text-slate-800 mt-0.5">{selectedGradeVariant.temperature || '—'}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-blue-600 uppercase font-semibold">Media</div>
                      <div className="text-xs font-semibold text-slate-800 mt-0.5">{selectedGradeVariant.media || '—'}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-blue-600 uppercase font-semibold">Efficiency</div>
                      <div className="text-xs font-semibold text-slate-800 mt-0.5">{selectedGradeVariant.efficiency || '—'}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-blue-600 uppercase font-semibold">Initial PD</div>
                      <div className="text-xs font-semibold text-slate-800 mt-0.5">{selectedGradeVariant.initialPressureDrop || '—'}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-blue-600 uppercase font-semibold">Final PD</div>
                      <div className="text-xs font-semibold text-slate-800 mt-0.5">{selectedGradeVariant.finalPressureDrop || '—'}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-blue-600 uppercase font-semibold">No. of Folds</div>
                      <div className="text-xs font-semibold text-slate-800 mt-0.5">{selectedGradeVariant.foldRange || selectedGradeVariant.noOfFolds || '—'}</div>
                    </div>
                  </div>
                ) : isWaitingForVariantDetails ? (
                  <div className="text-xs text-slate-500 font-medium">Loading variant details...</div>
                ) : (
                  <div className="text-xs text-orange-600 font-semibold">Variant not selected</div>
                )}
              </div>
            )}

            {/* 4. Category Technical Specifications Table */}
            <div className="border border-slate-200 rounded-md p-3.5 bg-white">
              <div className="flex justify-between items-center mb-2">
                <div className="text-xs font-semibold text-primary-800 flex items-center gap-1.5">
                  <Sliders size={14} /> Category Technical Specifications ({specifications.length})
                </div>
                <span className="text-[11.5px] text-slate-500">
                  Category: {item.itemCategory?.categoryName || 'General'}
                </span>
              </div>

              {specError && (
                <div className="mb-2.5">
                  <Alert type="danger" message={specError} onClose={() => setSpecError('')} />
                </div>
              )}
              {specSuccess && (
                <div className="mb-2.5">
                  <Alert type="success" message={specSuccess} onClose={() => setSpecSuccess('')} />
                </div>
              )}

              {loadingSpecs ? (
                <div className="text-xs text-slate-500 p-2">
                  Loading category specifications...
                </div>
              ) : specifications.length === 0 ? (
                <div className="text-xs text-slate-500 p-3 bg-slate-50 rounded border border-slate-100 flex items-center gap-2">
                  <span>ℹ️</span>
                  <span>
                    {isFilterItem
                      ? 'All core filter technical specifications are detailed in the sections above. No additional category-specific custom parameters are configured.'
                      : 'No specification parameters configured for this item.'}
                  </span>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-md border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-xs text-left">
                    <thead className="bg-slate-50 font-semibold text-slate-700">
                      <tr>
                        <th className="px-3 py-2 w-12">Order</th>
                        <th className="px-3 py-2">Code</th>
                        <th className="px-3 py-2">Specification Name</th>
                        <th className="px-3 py-2">Configured Value</th>
                        <th className="px-3 py-2">Unit</th>
                        <th className="px-3 py-2">Flags</th>
                        {canEdit && <th className="px-3 py-2 text-right">Actions</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white">
                      {specifications.map((s, idx) => {
                        const spec = s.specification;
                        const uomCode = spec?.unit?.uomCode || spec?.unit?.uomName || '';
                        const displayVal = typeof s.value === 'boolean' ? (s.value ? 'Yes / True' : 'No / False') : String(s.value);
                        const targetSpecId = spec?._id || s._id;
                        const targetSpecName = spec?.specificationName || 'Specification';
                        return (
                          <tr key={s._id || idx} className="hover:bg-slate-50">
                            <td className="px-3 py-2 font-semibold text-slate-600">{idx + 1}</td>
                            <td className="px-3 py-2 font-mono font-semibold text-primary-700">
                              {spec?.specificationCode || 'N/A'}
                            </td>
                            <td className="px-3 py-2 font-semibold text-slate-900">
                              {spec?.specificationName || 'Specification'}
                            </td>
                            <td className="px-3 py-2">
                              <span className="font-bold text-primary-800 text-xs">
                                {displayVal}
                              </span>
                            </td>
                            <td className="px-3 py-2">
                              {uomCode ? (
                                <span className="text-[11.5px] font-semibold text-slate-700 px-1.5 py-0.5 bg-slate-100 rounded">
                                  {uomCode}
                                </span>
                              ) : '—'}
                            </td>
                            <td className="px-3 py-2">
                              <div className="flex gap-1">
                                {s.isApply && <span className="inline-flex items-center px-1.5 py-0.5 text-[10px] font-medium rounded bg-primary-100 text-primary-800">Apply</span>}
                                {s.isFix && <span className="inline-flex items-center px-1.5 py-0.5 text-[10px] font-medium rounded bg-emerald-100 text-emerald-800">Fix</span>}
                                {!s.isApply && !s.isFix && <span className="text-slate-400 text-xs">—</span>}
                              </div>
                            </td>
                            {canEdit && (
                              <td className="px-3 py-2 text-right">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  icon={Trash2}
                                  loading={deletingSpecId === targetSpecId}
                                  onClick={() => handleDeleteSpecification(targetSpecId, targetSpecName)}
                                  style={{ color: 'var(--danger-600)' }}
                                  title="Delete Specification from Item"
                                >
                                  Delete
                                </Button>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: UOM & UNITS */}
        {activeTab === 'uom' && (
          <div className="border border-slate-200 rounded-md p-3.5 bg-white">
            <div className="text-xs font-semibold text-primary-800 mb-2.5">
              Units of Measure & Conversion Factors
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 text-xs">
              <div className="bg-slate-50 p-2.5 rounded border border-slate-200">
                <span className="text-[11px] uppercase font-semibold text-slate-500">Primary Inventory UOM</span>
                <div className="font-bold text-sm text-primary-800 mt-0.5">
                  {item.inventoryUom?.uomCode} — {item.inventoryUom?.uomName}
                </div>
                <div className="text-[11.5px] text-slate-500 mt-0.5">
                  Dimension: {item.inventoryUom?.dimension || 'COUNT'}
                </div>
              </div>

              <div className="bg-slate-50 p-2.5 rounded border border-slate-200">
                <span className="text-[11px] uppercase font-semibold text-slate-500">Purchase UOM</span>
                <div className="font-bold text-sm text-slate-900 mt-0.5">
                  {item.purchaseUom?.uomCode || item.inventoryUom?.uomCode}
                </div>
                <div className="text-[11.5px] text-slate-600 mt-0.5">
                  Conversion: 1 Purchase Unit = <strong className="font-semibold text-slate-900">{item.itemPerPurchaseUnit || 1}</strong> Inv Units
                </div>
              </div>

              <div className="bg-slate-50 p-2.5 rounded border border-slate-200">
                <span className="text-[11px] uppercase font-semibold text-slate-500">Sales UOM</span>
                <div className="font-bold text-sm text-slate-900 mt-0.5">
                  {item.salesUom?.uomCode || item.inventoryUom?.uomCode}
                </div>
                <div className="text-[11.5px] text-slate-600 mt-0.5">
                  Conversion: 1 Sales Unit = <strong className="font-semibold text-slate-900">{item.itemPerSalesUnit || 1}</strong> Inv Units
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: INVENTORY CONTROLS */}
        {activeTab === 'inventory' && (
          <div className="border border-slate-200 rounded-md p-3.5 bg-white">
            <div className="text-xs font-semibold text-primary-800 mb-2.5">
              Inventory Control Thresholds & Storage Bin
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <span className="text-slate-500 text-[11px]">Reorder Level:</span>
                <div className="font-bold text-sm text-slate-900">{item.reorderLevel ?? 0}</div>
              </div>

              <div>
                <span className="text-slate-500 text-[11px]">Reorder Quantity:</span>
                <div className="font-bold text-sm text-slate-900">{item.reorderQty ?? 0}</div>
              </div>

              <div>
                <span className="text-slate-500 text-[11px]">Minimum Stock:</span>
                <div className="font-bold text-sm text-slate-900">{item.minInventory ?? 0}</div>
              </div>

              <div>
                <span className="text-slate-500 text-[11px]">Maximum Stock:</span>
                <div className="font-bold text-sm text-slate-900">{item.maxInventory ?? 0}</div>
              </div>

              <div>
                <span className="text-slate-500 text-[11px]">Lead Time (Days):</span>
                <div className="font-bold text-sm text-slate-900">{item.leadTimeDays ?? 0} days</div>
              </div>

              <div className="col-span-2 sm:col-span-3">
                <span className="text-slate-500 text-[11px]">Default Storage Location / Bin:</span>
                <div className={`font-semibold ${item.defaultBin ? 'text-primary-800' : 'text-slate-500'}`}>
                  {item.defaultBin?.binCode ? `${item.defaultBin.binCode} — ${item.defaultBin.binName}` : 'Unassigned / Default Warehouse'}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: ACCOUNTING & HISTORY */}
        {activeTab === 'accounting_history' && (
          <div className="flex flex-col gap-3">
            <div className="border border-slate-200 rounded-md p-3.5 bg-white">
              <div className="text-xs font-semibold text-primary-800 mb-2">
                Accounting & Tax Identification
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <span className="text-slate-500 text-[11px]">HSN / SAC Code:</span>
                  <div className="font-mono font-bold text-sm text-primary-700">
                    {item.hsnCode || 'Unassigned'}
                  </div>
                </div>
                {isRawMaterialItem ? (
                  <>
                    <div>
                      <span className="text-slate-500 text-[11px]">Approved Catalog Price:</span>
                      <div className="font-mono font-bold text-sm mt-0.5">
                        {catalogPriceDisplay.hasApprovedPrice ? (
                          <span className="text-emerald-700">
                            {catalogPriceDisplay.formattedAmount}
                            {catalogPriceDisplay.uomCode ? ` / ${catalogPriceDisplay.uomCode}` : ''}
                          </span>
                        ) : (
                          <span className="text-amber-700 text-xs">{catalogPriceDisplay.statusLabel}</span>
                        )}
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-500 text-[11px]">Latest Submission Status:</span>
                      <div className="mt-1">
                        <StatusBadge status={item.priceApprovalStatus || 'NOT_SUBMITTED'} />
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="sm:col-span-2 text-xs text-slate-600 self-center">
                    Harmonized System Nomenclature (HSN) code for GST/customs classification.
                  </div>
                )}
              </div>
            </div>

            {isRawMaterialItem && (
              <div className="border border-slate-200 rounded-md p-3.5 bg-white">
                <div className="text-xs font-semibold text-primary-800 mb-2 flex items-center justify-between">
                  <span>Raw Material Price Approval History</span>
                  <span className="text-[11px] font-normal text-slate-500">
                    {priceHistory.length} {priceHistory.length === 1 ? 'record' : 'records'}
                  </span>
                </div>
                {loadingPriceHistory ? (
                  <div className="text-xs text-slate-500 py-2">Loading price approval history...</div>
                ) : priceHistory.length === 0 ? (
                  <div className="text-xs text-slate-500 bg-slate-50 border border-slate-100 rounded p-2.5">
                    No price submissions recorded yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 rounded">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-[10.5px] uppercase text-slate-600 font-semibold">
                          <th className="px-2.5 py-1.5">Submitted</th>
                          <th className="px-2.5 py-1.5">Prev. Approved</th>
                          <th className="px-2.5 py-1.5">Submitted By</th>
                          <th className="px-2.5 py-1.5">Status</th>
                          <th className="px-2.5 py-1.5">Reviewed By / Reason</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {priceHistory.map((h) => (
                          <tr key={h._id}>
                            <td className="px-2.5 py-1.5 font-mono font-semibold text-slate-900">
                              {formatRawMaterialAmount(h.submittedAmount, h.currency)}
                              {h.priceUom?.uomCode ? ` / ${h.priceUom.uomCode}` : ''}
                            </td>
                            <td className="px-2.5 py-1.5 font-mono text-slate-600">
                              {h.previousApprovedAmount !== null && h.previousApprovedAmount !== undefined
                                ? formatRawMaterialAmount(h.previousApprovedAmount, h.previousApprovedCurrency || h.currency)
                                : '—'}
                            </td>
                            <td className="px-2.5 py-1.5">
                              <div className="font-mono">{h.submittedBy?.employee?.employeeCode || h.submittedBy?.employeeCode || 'System'}</div>
                              <div className="text-[10px] text-slate-500">{formatDate(h.submissionDate)}</div>
                            </td>
                            <td className="px-2.5 py-1.5">
                              <StatusBadge status={h.approvalStatus} />
                            </td>
                            <td className="px-2.5 py-1.5">
                              {h.reviewedBy && (
                                <div className="text-slate-700">
                                  {h.reviewedBy?.employee?.employeeCode || h.reviewedBy?.employeeCode || '—'} ({formatDate(h.reviewDate)})
                                </div>
                              )}
                              {h.rejectionReason && (
                                <div className="text-red-600 font-medium">{h.rejectionReason}</div>
                              )}
                              {!h.reviewedBy && !h.rejectionReason && '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* Audit Timestamps */}
            <div className="border border-slate-200 rounded-md p-3.5 bg-slate-50">
              <div className="text-xs font-semibold text-slate-800 mb-2">
                System Audit Log
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-700">
                <div>
                  <strong>Created At:</strong> {formatDate(item.createdAt)}
                </div>
                <div>
                  <strong>Last Modified At:</strong> {formatDate(item.updatedAt)}
                </div>
              </div>
            </div>

            {/* Backend Capabilities Note */}
            <div className="text-xs text-slate-500 italic px-2 py-1">
              Note: Dedicated Purchase/Sales GL accounts and Item attachments are managed via transaction vouchers in NETFIL ERP.
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};

export default ItemDetailModal;

