import React, { useMemo } from 'react';
import { RefreshCw, RotateCcw, Wind } from 'lucide-react';
import { useGetAhuByIdQuery } from '../../../features/ahu/ahuApi';
import { FormField, Input, Select } from '../../../components/ui/FormField';
import Alert from '../../../components/ui/Alert';
import {
  AHU_TYPE_OPTIONS,
  AHU_CONSTRUCTION_TYPE_OPTIONS,
  AHU_INSULATION_TYPE_OPTIONS,
  AHU_DETAIL_KINDS,
  FILTER_STAGE_LABELS,
  getOptionLabel,
  formatSkinSpecLabel,
  getDetailKindForComponentCode,
  getCoilDisplayLabel,
  extractApiErrorMessage,
} from '../../ahu/ahuConstants';
import {
  convertAirflow,
  isStrictAhuDetailMatching,
} from './requirementFormConstants';

const displayValue = (val) => {
  if (val === null || val === undefined || String(val).trim() === '') return '—';
  return String(val);
};

const SpecCell = ({ label, value }) => (
  <div>
    <div className="text-[11px] text-slate-500">{label}</div>
    <div className="font-semibold text-slate-900 mt-0.5 break-words">{displayValue(value)}</div>
  </div>
);

const buildFilterCatalogSpecs = (catalogItem) => {
  if (!catalogItem || typeof catalogItem !== 'object') return [];

  const specs = [];
  if (catalogItem.itemName) {
    specs.push({
      label: 'Selected Item',
      value: catalogItem.itemCode
        ? `${catalogItem.itemName} (${catalogItem.itemCode})`
        : catalogItem.itemName,
    });
  }

  const gradeObj = catalogItem.filterGrade && typeof catalogItem.filterGrade === 'object'
    ? catalogItem.filterGrade
    : null;
  const gradeLabel = gradeObj
    ? [
        gradeObj.filterGrade,
        gradeObj.eurovent ? `Eurovent: ${gradeObj.eurovent}` : '',
        gradeObj.iso ? `ISO: ${gradeObj.iso}` : '',
      ].filter(Boolean).join(' • ')
    : (typeof catalogItem.filterGrade === 'string' ? catalogItem.filterGrade : '');
  if (gradeLabel) specs.push({ label: 'Filter Grade', value: gradeLabel });
  if (catalogItem.filterGradeVariant) specs.push({ label: 'Grade Variant', value: catalogItem.filterGradeVariant });
  if (catalogItem.filterType) specs.push({ label: 'Filter Type', value: catalogItem.filterType });
  if (catalogItem.constructionType) specs.push({ label: 'Construction', value: catalogItem.constructionType });
  if (catalogItem.moc) specs.push({ label: 'MOC', value: catalogItem.moc });
  if (catalogItem.micronRating) specs.push({ label: 'Micron Rating', value: catalogItem.micronRating });

  const dims = [catalogItem.outerLength, catalogItem.outerWidth, catalogItem.outerDepth]
    .filter((d) => d !== null && d !== undefined && String(d).trim() !== '');
  if (dims.length === 3) {
    specs.push({ label: 'Outer Size (L×W×D)', value: `${dims.join(' × ')} mm` });
  }
  if (catalogItem.cfm !== null && catalogItem.cfm !== undefined && String(catalogItem.cfm).trim() !== '') {
    specs.push({ label: 'CFM', value: catalogItem.cfm });
  }
  if (catalogItem.temperatureRange) {
    specs.push({ label: 'Temp Range', value: catalogItem.temperatureRange });
  }
  if (catalogItem.inventoryUom?.uomCode) {
    specs.push({ label: 'UOM', value: catalogItem.inventoryUom.uomCode });
  }

  return specs;
};

const renderComponentSpecs = (assignment) => {
  const comp = assignment?.component || {};
  const code = String(comp.componentCode || '').trim().toUpperCase();
  const detailKind = getDetailKindForComponentCode(code);
  const td = assignment?.technicalDetail || null;

  if (!detailKind) {
    return (
      <div className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-1.5">
        Technical details are not configured separately for {comp.componentName || code || 'this component'}.
      </div>
    );
  }

  if (!td) {
    return (
      <div className="text-[11px] text-slate-500">
        No technical details saved for this component yet.
      </div>
    );
  }

  if (detailKind === AHU_DETAIL_KINDS.MOTOR) {
    return (
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5 text-xs">
        <SpecCell label="Make" value={td.make} />
        <SpecCell label="Type" value={td.type} />
        <SpecCell label="Rated Output" value={td.ratedOutput} />
        <SpecCell label="RPM" value={td.rpm} />
        <SpecCell label="Supply Size" value={td.supplySize} />
      </div>
    );
  }

  if (detailKind === AHU_DETAIL_KINDS.BLOWER) {
    return (
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5 text-xs">
        <SpecCell label="Make" value={td.make} />
        <SpecCell label="Model" value={td.model} />
        <SpecCell label="Static Pressure" value={td.staticPressure} />
        <SpecCell label="Efficiency" value={td.efficiency} />
        <SpecCell label="Capacity" value={td.capacity} />
      </div>
    );
  }

  if (detailKind === AHU_DETAIL_KINDS.ELECTRIC_HEATER) {
    return (
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5 text-xs">
        <SpecCell label="Type" value={td.type} />
        <SpecCell label="Make" value={td.make} />
        <SpecCell label="Size" value={td.size} />
        <SpecCell label="MOC" value={td.moc} />
        <SpecCell label="Rating" value={td.rating} />
      </div>
    );
  }

  if (detailKind === AHU_DETAIL_KINDS.FILTER) {
    const filterSpecs = buildFilterCatalogSpecs(td.catalogItem);
    const stageLabel = td.filterCategory ? (FILTER_STAGE_LABELS[td.filterCategory] || td.filterCategory) : '';
    return (
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 text-xs">
        {stageLabel && <SpecCell label="Filter Category" value={stageLabel} />}
        {filterSpecs.length > 0 ? (
          filterSpecs.map((spec) => (
            <SpecCell key={spec.label} label={spec.label} value={spec.value} />
          ))
        ) : (
          <div className="text-[11px] text-slate-500 col-span-full">
            No catalog item linked for this filter component.
          </div>
        )}
      </div>
    );
  }

  return null;
};

export const AhuEnquiryFilterBar = ({
  filters = {},
  onFilterChange,
  onResetFilters,
  ahuTypeOptions = AHU_TYPE_OPTIONS,
  constructionTypeOptions = AHU_CONSTRUCTION_TYPE_OPTIONS,
  insulationTypeOptions = AHU_INSULATION_TYPE_OPTIONS,
  uoms = [],
  totalMatched = null,
  loading = false,
  disabled = false,
}) => {
  const hasActiveFilters = Boolean(
    filters.ahuType || filters.constructionType || filters.insulationType || filters.uom
  );

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-700">AHU Catalog Filters</span>
        <span className="text-[11px] text-slate-500">
          {loading
            ? 'Loading AHUs...'
            : totalMatched !== null && totalMatched !== undefined
              ? `${totalMatched} matching active AHU${totalMatched === 1 ? '' : 's'}`
              : ''}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-md">
        <div className="w-40">
          <Select
            value={filters.ahuType || 'all'}
            onChange={(e) => onFilterChange('ahuType', e.target.value === 'all' ? '' : (e.target.value || ''))}
            aria-label="AHU Type Filter"
            disabled={disabled}
          >
            <option value="all">All AHU Types</option>
            {ahuTypeOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </Select>
        </div>

        <div className="w-40">
          <Select
            value={filters.constructionType || 'all'}
            onChange={(e) => onFilterChange('constructionType', e.target.value === 'all' ? '' : (e.target.value || ''))}
            aria-label="Construction Type Filter"
            disabled={disabled}
          >
            <option value="all">All Construction</option>
            {constructionTypeOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </Select>
        </div>

        <div className="w-36">
          <Select
            value={filters.insulationType || 'all'}
            onChange={(e) => onFilterChange('insulationType', e.target.value === 'all' ? '' : (e.target.value || ''))}
            aria-label="Insulation Type Filter"
            disabled={disabled}
          >
            <option value="all">All Insulation</option>
            {insulationTypeOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </Select>
        </div>

        <div className="w-36">
          <Select
            value={filters.uom || 'all'}
            onChange={(e) => onFilterChange('uom', e.target.value === 'all' ? '' : (e.target.value || ''))}
            aria-label="AHU UOM Filter"
            disabled={disabled}
          >
            <option value="all">All UOMs</option>
            {uoms.map((u) => (
              <option key={u._id} value={u._id}>
                {u.uomCode}
              </option>
            ))}
          </Select>
        </div>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={onResetFilters}
            disabled={disabled}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
          >
            <RotateCcw size={12} />
            <span>Reset</span>
          </button>
        )}
      </div>
    </div>
  );
};

const AhuEnquirySection = ({
  ahuId = '',
  airflowInputUnit = 'CMH',
  airflowInputValue = '',
  onAirflowChange,
  onAhuDetailLoaded,
  disabled = false,
  readOnly = false,
}) => {
  const normalizedUnit = String(airflowInputUnit || 'CMH').trim().toUpperCase() === 'CFM' ? 'CFM' : 'CMH';

  const {
    data: ahuDetailData,
    isFetching,
    isError,
    error,
  } = useGetAhuByIdQuery(ahuId, {
    skip: !ahuId,
  });

  const matchedAhu = useMemo(() => {
    const detail = ahuDetailData?.ahu;
    return isStrictAhuDetailMatching(detail, ahuId) ? detail : null;
  }, [ahuDetailData, ahuId]);

  React.useEffect(() => {
    if (matchedAhu && onAhuDetailLoaded) {
      onAhuDetailLoaded(matchedAhu);
    }
  }, [matchedAhu, onAhuDetailLoaded]);

  const airflowCalc = useMemo(
    () => convertAirflow(airflowInputValue, normalizedUnit),
    [airflowInputValue, normalizedUnit]
  );

  if (!ahuId) {
    return null;
  }

  const activeComponents = matchedAhu && Array.isArray(matchedAhu.componentAssignments)
    ? matchedAhu.componentAssignments.filter(
        (entry) => String(entry?.status || 'active').toLowerCase() !== 'inactive'
      )
    : [];

  const hasBackendCoilsSupport = Boolean(matchedAhu && Array.isArray(matchedAhu.coilAssignments));
  const activeCoils = hasBackendCoilsSupport
    ? matchedAhu.coilAssignments.filter(
        (entry) => String(entry?.status || 'active').toLowerCase() !== 'inactive'
      )
    : [];

  const handleUnitSelect = (nextUnit) => {
    if (disabled || !onAirflowChange) return;
    const calc = convertAirflow(airflowInputValue, nextUnit);
    onAirflowChange({
      unit: nextUnit,
      value: airflowInputValue === null || airflowInputValue === undefined ? '' : String(airflowInputValue),
      converted: calc,
    });
  };

  const handleAirflowInputChange = (e) => {
    if (disabled || !onAirflowChange) return;
    const raw = e.target.value;
    if (raw !== '' && Number(raw) < 0) {
      return;
    }
    const calc = convertAirflow(raw, normalizedUnit);
    onAirflowChange({
      unit: normalizedUnit,
      value: raw,
      converted: calc,
    });
  };

  const handleUseMasterAirflow = () => {
    if (!matchedAhu || disabled || !onAirflowChange) return;
    const sourceVal = normalizedUnit === 'CFM' ? matchedAhu.cfm : matchedAhu.cmh;
    if (sourceVal === null || sourceVal === undefined || sourceVal === '') return;
    const nextStr = String(sourceVal);
    const calc = convertAirflow(nextStr, normalizedUnit);
    onAirflowChange({
      unit: normalizedUnit,
      value: nextStr,
      converted: calc,
    });
  };

  return (
    <div className="space-y-3 pt-2 border-t border-slate-200">
      {/* CFM / CMH Conversion Controls */}
      {readOnly ? (
        airflowCalc.isValid && !airflowCalc.isEmpty ? (
          <div className="bg-slate-50 border border-slate-200 rounded-md px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
              <Wind size={14} className="text-blue-600" />
              Entered Airflow Requirement
            </span>
            <span className="font-semibold text-slate-900">
              {airflowCalc.inputUnit === 'CMH'
                ? `${airflowCalc.cmh} CMH = ${airflowCalc.cfm} CFM`
                : `${airflowCalc.cfm} CFM = ${airflowCalc.cmh} CMH`}
            </span>
          </div>
        ) : null
      ) : (
        <div className="bg-slate-50 border border-slate-200 rounded-md p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
              <Wind size={14} className="text-blue-600" />
              <span>Airflow Requirement &amp; CFM / CMH Conversion</span>
            </div>

            <div className="flex items-center gap-2">
              {matchedAhu &&
                ((normalizedUnit === 'CMH' && matchedAhu.cmh !== null && matchedAhu.cmh !== undefined) ||
                  (normalizedUnit === 'CFM' && matchedAhu.cfm !== null && matchedAhu.cfm !== undefined)) && (
                  <button
                    type="button"
                    onClick={handleUseMasterAirflow}
                    disabled={disabled}
                    className="text-[11px] font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded px-2 py-1 hover:bg-blue-100 cursor-pointer disabled:opacity-50"
                  >
                    Use AHU {normalizedUnit} ({normalizedUnit === 'CFM' ? matchedAhu.cfm : matchedAhu.cmh})
                  </button>
                )}

              <div className="inline-flex rounded border border-slate-300 bg-white overflow-hidden" role="group" aria-label="Airflow Unit Selector">
                {['CMH', 'CFM'].map((unitOpt) => {
                  const isActive = normalizedUnit === unitOpt;
                  return (
                    <button
                      key={unitOpt}
                      type="button"
                      aria-pressed={isActive}
                      disabled={disabled}
                      onClick={() => handleUnitSelect(unitOpt)}
                      className={`px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                        isActive
                          ? 'bg-blue-600 text-white'
                          : 'bg-white text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {unitOpt}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <FormField
              label={`Required Airflow (${normalizedUnit})`}
              error={airflowCalc.error}
            >
              <Input
                type="number"
                min="0"
                step="any"
                placeholder={`Enter ${normalizedUnit} value`}
                value={airflowInputValue ?? ''}
                onChange={handleAirflowInputChange}
                onKeyDown={(e) => {
                  if (e.key === '-' || e.key === 'e' || e.key === 'E') {
                    e.preventDefault();
                  }
                }}
                hasError={Boolean(airflowCalc.error)}
                disabled={disabled}
              />
            </FormField>

            <div className="bg-white border border-slate-200 rounded px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2 min-h-[38px]">
              <span className="text-slate-500">
                Converted ({airflowCalc.convertedUnit}):
              </span>
              {airflowCalc.isValid && !airflowCalc.isEmpty ? (
                <span className="font-semibold text-slate-900">
                  {airflowCalc.inputUnit === 'CMH'
                    ? `${airflowCalc.cmh} CMH = ${airflowCalc.cfm} CFM`
                    : `${airflowCalc.cfm} CFM = ${airflowCalc.cmh} CMH`}
                </span>
              ) : (
                <span className="text-slate-400">—</span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Selected AHU Details / Loading / Error */}
      {!matchedAhu && isFetching ? (
        <div className="flex items-center gap-2 p-4 bg-white border border-slate-200 rounded-md text-xs text-slate-600">
          <RefreshCw size={14} className="animate-spin text-blue-600" />
          <span>Loading AHU specifications, assigned components, and assigned coils...</span>
        </div>
      ) : isError && !matchedAhu ? (
        <Alert
          type="danger"
          message={extractApiErrorMessage(error, 'Failed to load selected AHU configuration.')}
        />
      ) : matchedAhu ? (
        <div className="space-y-3">
          {/* AHU Information */}
          <div className="bg-white border border-slate-200 rounded-md p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                AHU Specifications
              </h4>
              {isFetching && (
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                  <RefreshCw size={11} className="animate-spin" />
                  Updating...
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3 text-xs">
              <SpecCell label="AHU Name" value={matchedAhu.name} />
              <SpecCell
                label="AHU Type"
                value={getOptionLabel(AHU_TYPE_OPTIONS, matchedAhu.ahuType)}
              />
              <SpecCell
                label="Construction Type"
                value={getOptionLabel(AHU_CONSTRUCTION_TYPE_OPTIONS, matchedAhu.constructionType)}
              />
              <SpecCell
                label="Insulation Type"
                value={getOptionLabel(AHU_INSULATION_TYPE_OPTIONS, matchedAhu.insulationType)}
              />
              <SpecCell
                label="UOM"
                value={
                  matchedAhu.uom
                    ? matchedAhu.uom.uomName
                      ? `${matchedAhu.uom.uomCode} — ${matchedAhu.uom.uomName}`
                      : matchedAhu.uom.uomCode
                    : '—'
                }
              />
              <SpecCell label="CFM" value={matchedAhu.cfm} />
              <SpecCell label="CMH" value={matchedAhu.cmh} />
              <SpecCell label="Static Pressure" value={matchedAhu.staticPressure} />
              {matchedAhu.constructionType === 'DOUBLE_SKIN' ? (
                <>
                  <SpecCell
                    label="Outer Skin Specification"
                    value={formatSkinSpecLabel(matchedAhu.outerSkinSpecification)}
                  />
                  <SpecCell
                    label="Inner Skin Specification"
                    value={formatSkinSpecLabel(matchedAhu.innerSkinSpecification)}
                  />
                </>
              ) : (
                <SpecCell
                  label="Single Skin Specification"
                  value={formatSkinSpecLabel(matchedAhu.singleSkinSpecification)}
                />
              )}
            </div>
          </div>

          {/* Assigned AHU Components */}
          <div className="bg-white border border-slate-200 rounded-md p-3 space-y-2.5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Assigned AHU Components ({activeComponents.length})
              </h4>
            </div>

            {activeComponents.length === 0 ? (
              <div className="text-xs text-slate-500 py-2">
                No components assigned to this AHU.
              </div>
            ) : (
              <div className="space-y-2">
                {activeComponents.map((assign) => {
                  const comp = assign.component || {};
                  return (
                    <div
                      key={assign._id || comp._id || comp.componentCode}
                      className="border border-slate-200 rounded p-2.5 bg-slate-50/60 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900">
                          {comp.componentName || comp.componentCode || 'Component'}
                        </span>
                        {comp.componentCode && (
                          <span className="text-[11px] font-mono text-slate-500">
                            {comp.componentCode}
                          </span>
                        )}
                      </div>
                      {renderComponentSpecs(assign)}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Assigned AHU Coils */}
          <div className="bg-white border border-slate-200 rounded-md p-3 space-y-2.5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Assigned AHU Coils{hasBackendCoilsSupport ? ` (${activeCoils.length})` : ''}
              </h4>
            </div>

            {!hasBackendCoilsSupport ? (
              <div className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded px-2.5 py-2">
                AHU-Coil assignment retrieval is not available in the current backend AHU API.
              </div>
            ) : activeCoils.length === 0 ? (
              <div className="text-xs text-slate-500 py-2">
                No coils assigned to this AHU.
              </div>
            ) : (
              <div className="space-y-2">
                {activeCoils.map((coilAssign) => {
                  const coilType = coilAssign.coilType || {};
                  const code = String(coilType.code || '').trim().toUpperCase();
                  const label = coilAssign.coilTypeLabel || getCoilDisplayLabel(coilType);
                  const parentLabel = coilType.parentType
                    ? getCoilDisplayLabel(coilType.parentType)
                    : '';
                  const td = coilAssign.technicalDetail || null;

                  return (
                    <div
                      key={coilAssign._id || coilType._id || code}
                      className="border border-slate-200 rounded p-2.5 bg-slate-50/60 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold text-slate-900">
                            {parentLabel ? `${parentLabel} — ${label}` : label}
                          </span>
                          {code === 'WIRE_WOUND_STEAM' && (
                            <span className="px-1.5 py-0.5 bg-purple-100 text-purple-800 rounded text-[10px] font-medium">
                              Steam Subtype
                            </span>
                          )}
                        </div>
                        {code && (
                          <span className="text-[11px] font-mono text-slate-500">
                            {code}
                          </span>
                        )}
                      </div>

                      {td ? (
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5 text-xs">
                          <SpecCell label="Type" value={td.type} />
                          <SpecCell label="Make" value={td.make} />
                          <SpecCell label="Coil Size (INCH)" value={td.coilSizeInch} />
                          <SpecCell label="Coil Size (MM)" value={td.coilSizeMm} />
                          <SpecCell label="No. of Fin" value={td.noOfFin} />
                          <SpecCell label="Tube Expansion" value={td.tubeExpansion} />
                          <SpecCell label="Tube Material" value={td.tubeMaterial} />
                          <SpecCell label="Fin Material" value={td.finMaterial} />
                          <SpecCell label="Tube Dia" value={td.tubeDia} />
                          <SpecCell label="Coil Testing" value={td.coilTesting} />
                        </div>
                      ) : (
                        <div className="text-[11px] text-slate-500">
                          No coil technical specifications configured yet.
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
};

export default AhuEnquirySection;
