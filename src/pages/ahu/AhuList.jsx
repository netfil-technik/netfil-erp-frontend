import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  useGetAhusQuery,
  useGetAhuMetaQuery,
  useUpdateAhuStatusMutation,
} from '../../features/ahu/ahuApi';
import { useGetUOMsQuery } from '../../features/masterData/masterDataApi';
import { useAuth } from '../../context/AuthContext';
import PageHeader from '../../components/ui/PageHeader';
import DataTable from '../../components/ui/DataTable';
import Button from '../../components/ui/Button';
import StatusBadge from '../../components/ui/StatusBadge';
import Alert from '../../components/ui/Alert';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import { Input, Select } from '../../components/ui/FormField';
import AhuFormModal from './AhuFormModal';
import {
  AHU_TYPE_OPTIONS,
  AHU_CONSTRUCTION_TYPE_OPTIONS,
  AHU_INSULATION_TYPE_OPTIONS,
  getOptionLabel,
  formatSkinSpecLabel,
  extractApiErrorMessage,
} from './ahuConstants';
import {
  Plus,
  Search,
  Eye,
  Edit,
  Power,
  RefreshCw,
  RotateCcw,
  Sliders,
  ArrowLeft,
} from 'lucide-react';

const AhuList = () => {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();

  const canCreate = hasPermission('AHU_CREATE');
  const canEdit = hasPermission('AHU_EDIT');
  const canChangeStatus = hasPermission('AHU_STATUS') || hasPermission('AHU_EDIT');
  const canViewUoms = hasPermission('UOM_VIEW');
  const canViewComponents = hasPermission('AHU_COMPONENT_VIEW') || hasPermission('AHU_VIEW');
  const canViewItems = hasPermission('ITEM_VIEW');

  // Pagination & Filters
  const [page, setPage] = useState(1);
  const [pageSize] = useState(25);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [ahuTypeFilter, setAhuTypeFilter] = useState('all');
  const [constructionFilter, setConstructionFilter] = useState('all');
  const [insulationFilter, setInsulationFilter] = useState('all');
  const [uomFilter, setUomFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('newest');

  // Feedback & Modals
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingAhu, setEditingAhu] = useState(null);
  const [statusTarget, setStatusTarget] = useState(null);
  const [statusUpdating, setStatusUpdating] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchTerm), 350);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, ahuTypeFilter, constructionFilter, insulationFilter, uomFilter, statusFilter, sortBy]);

  const queryParams = useMemo(() => {
    const params = { page, limit: pageSize, sortBy };
    if (debouncedSearch.trim()) params.search = debouncedSearch.trim();
    if (ahuTypeFilter !== 'all') params.ahuType = ahuTypeFilter;
    if (constructionFilter !== 'all') params.constructionType = constructionFilter;
    if (insulationFilter !== 'all') params.insulationType = insulationFilter;
    if (uomFilter !== 'all') params.uom = uomFilter;
    if (statusFilter !== 'all') params.status = statusFilter;
    return params;
  }, [
    page,
    pageSize,
    sortBy,
    debouncedSearch,
    ahuTypeFilter,
    constructionFilter,
    insulationFilter,
    uomFilter,
    statusFilter,
  ]);

  const { data: metaData } = useGetAhuMetaQuery();
  const { data: uomsData } = useGetUOMsQuery(undefined, { skip: !canViewUoms });
  const {
    data: ahusData,
    isLoading,
    isFetching,
    error: queryError,
    refetch,
  } = useGetAhusQuery(queryParams);
  const [updateAhuStatusMutation] = useUpdateAhuStatusMutation();

  const ahuTypeOptions = metaData?.meta?.ahuTypes || AHU_TYPE_OPTIONS;
  const constructionTypeOptions = metaData?.meta?.constructionTypes || AHU_CONSTRUCTION_TYPE_OPTIONS;
  const insulationTypeOptions = metaData?.meta?.insulationTypes || AHU_INSULATION_TYPE_OPTIONS;
  const uoms = uomsData?.uoms || [];

  const ahus = ahusData?.ahus || [];
  const totalRecords = typeof ahusData?.total === 'number' ? ahusData.total : ahus.length;
  const totalPages = ahusData?.totalPages || Math.ceil(totalRecords / pageSize) || 1;
  const loading = isLoading || isFetching;
  const activeError = error || (queryError ? extractApiErrorMessage(queryError, 'Failed to load AHU records.') : '');

  const hasActiveFilters = Boolean(
    searchTerm.trim() ||
      ahuTypeFilter !== 'all' ||
      constructionFilter !== 'all' ||
      insulationFilter !== 'all' ||
      uomFilter !== 'all' ||
      statusFilter !== 'all' ||
      sortBy !== 'newest'
  );

  const resetFilters = () => {
    setSearchTerm('');
    setAhuTypeFilter('all');
    setConstructionFilter('all');
    setInsulationFilter('all');
    setUomFilter('all');
    setStatusFilter('all');
    setSortBy('newest');
    setPage(1);
  };

  const handleConfirmStatusChange = async () => {
    if (!statusTarget) return;
    setStatusUpdating(true);
    setError('');
    setSuccessMessage('');
    try {
      const nextActive = !statusTarget.isActive;
      await updateAhuStatusMutation({ id: statusTarget._id, isActive: nextActive }).unwrap();
      setSuccessMessage(
        `AHU "${statusTarget.name}" ${nextActive ? 'activated' : 'deactivated'} successfully.`
      );
      setStatusTarget(null);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to update AHU status.'));
      setStatusTarget(null);
    } finally {
      setStatusUpdating(false);
    }
  };

  const columns = [
    {
      key: 'name',
      header: 'AHU Name',
      minWidth: '220px',
      render: (val, row) => (
        <div>
          <button
            type="button"
            onClick={() => navigate(`/ahus/${row._id}`)}
            className="font-semibold text-blue-700 hover:text-blue-900 hover:underline text-left cursor-pointer"
          >
            {val}
          </button>
          {row.catalogItem?.itemCode && (
            <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
              Item: {row.catalogItem.itemCode}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'ahuType',
      header: 'AHU Type',
      width: '130px',
      render: (val) => (
        <span className="inline-block px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap">
          {getOptionLabel(ahuTypeOptions, val)}
        </span>
      ),
    },
    {
      key: 'constructionType',
      header: 'Construction & Insulation',
      minWidth: '220px',
      render: (val, row) => {
        const skinSummary =
          val === 'DOUBLE_SKIN'
            ? `Outer: ${formatSkinSpecLabel(row.outerSkinSpecification)} | Inner: ${formatSkinSpecLabel(row.innerSkinSpecification)}`
            : `Single: ${formatSkinSpecLabel(row.singleSkinSpecification)}`;
        return (
          <div className="space-y-0.5">
            <div className="text-xs font-medium text-slate-800">
              {getOptionLabel(constructionTypeOptions, val)} •{' '}
              {getOptionLabel(insulationTypeOptions, row.insulationType)}
            </div>
            <div className="text-[11px] text-slate-500">{skinSummary}</div>
          </div>
        );
      },
    },
    {
      key: 'airflow',
      header: 'Airflow / Static Pressure',
      width: '170px',
      render: (_, row) => {
        const parts = [];
        if (row.cfm !== null && row.cfm !== undefined) parts.push(`${row.cfm} CFM`);
        if (row.cmh !== null && row.cmh !== undefined) parts.push(`${row.cmh} CMH`);
        const sp =
          row.staticPressure !== null && row.staticPressure !== undefined
            ? `SP: ${row.staticPressure}`
            : null;
        return (
          <div className="text-xs text-slate-700 space-y-0.5">
            <div>{parts.length > 0 ? parts.join(' / ') : '—'}</div>
            {sp && <div className="text-[11px] text-slate-500">{sp}</div>}
          </div>
        );
      },
    },
    {
      key: 'uom',
      header: 'UOM',
      width: '100px',
      render: (val) => (
        <span className="font-mono text-xs text-slate-700">
          {val?.uomCode || '—'}
        </span>
      ),
    },
    {
      key: 'componentCount',
      header: 'Components',
      width: '110px',
      align: 'center',
      render: (val, row) => (
        <button
          type="button"
          onClick={() => navigate(`/ahus/${row._id}`)}
          className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 cursor-pointer"
          title="View and configure assigned components"
        >
          {val ?? 0} assigned
        </button>
      ),
    },
    {
      key: 'coilCount',
      header: 'Coils',
      width: '100px',
      align: 'center',
      render: (val, row) => (
        <button
          type="button"
          onClick={() => navigate(`/ahus/${row._id}`)}
          className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 cursor-pointer"
          title="View and configure AHU coils"
        >
          {val ?? 0} assigned
        </button>
      ),
    },
    {
      key: 'isActive',
      header: 'Status',
      width: '100px',
      render: (val) => <StatusBadge status={val ? 'active' : 'inactive'} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      width: '160px',
      render: (_, row) => (
        <div className="inline-flex items-center justify-end gap-1">
          <Button
            variant="ghost"
            size="sm"
            icon={Eye}
            onClick={() => navigate(`/ahus/${row._id}`)}
            title="View & Configure Components"
          >
            View
          </Button>
          {canEdit && (
            <Button
              variant="ghost"
              size="sm"
              icon={Edit}
              onClick={() => {
                setEditingAhu(row);
                setIsFormOpen(true);
              }}
              title="Edit AHU"
            >
              Edit
            </Button>
          )}
          {canChangeStatus && (
            <Button
              variant="ghost"
              size="sm"
              icon={Power}
              className={
                row.isActive
                  ? 'text-amber-600 hover:text-amber-800 hover:bg-amber-50'
                  : 'text-emerald-600 hover:text-emerald-800 hover:bg-emerald-50'
              }
              onClick={() => setStatusTarget(row)}
              title={row.isActive ? 'Deactivate AHU' : 'Activate AHU'}
            />
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="AHU Master"
        description="Manage Air Handling Unit parent configurations, skin specifications, and component setups."
        breadcrumbs={[
          { label: 'Home', path: '/dashboard' },
          { label: 'Master' },
          { label: 'AHU Master' },
        ]}
        actions={
          <>
            <Button
              variant="secondary"
              icon={ArrowLeft}
              onClick={() => (canViewItems ? navigate('/items') : navigate(-1))}
            >
              Items Catalog
            </Button>
            {canViewComponents && (
              <Button
                variant="secondary"
                icon={Sliders}
                onClick={() => navigate('/ahu-components')}
              >
                Component Master
              </Button>
            )}
            <Button variant="secondary" icon={RefreshCw} loading={loading} onClick={refetch}>
              Refresh
            </Button>
            {canCreate && (
              <Button
                variant="primary"
                icon={Plus}
                onClick={() => {
                  setEditingAhu(null);
                  setIsFormOpen(true);
                }}
              >
                Add AHU
              </Button>
            )}
          </>
        }
      />

      {activeError && <Alert type="danger" message={activeError} onClose={() => setError('')} />}
      {successMessage && (
        <Alert type="success" message={successMessage} onClose={() => setSuccessMessage('')} />
      )}

      <div className="bg-white rounded-lg border border-slate-200 p-4 shadow-sm space-y-4">
        {/* Search & Filter Toolbar */}
        <div className="flex flex-wrap items-center gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-md">
          <div className="relative flex-1 min-w-[220px]">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input
              className="pl-9"
              placeholder="Search AHU by name..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          <div className="w-40">
            <Select
              value={ahuTypeFilter}
              onChange={(e) => setAhuTypeFilter(e.target.value || 'all')}
              aria-label="AHU Type Filter"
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
              value={constructionFilter}
              onChange={(e) => setConstructionFilter(e.target.value || 'all')}
              aria-label="Construction Filter"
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
              value={insulationFilter}
              onChange={(e) => setInsulationFilter(e.target.value || 'all')}
              aria-label="Insulation Filter"
            >
              <option value="all">All Insulation</option>
              {insulationTypeOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>
          </div>

          {canViewUoms && (
            <div className="w-36">
              <Select
                value={uomFilter}
                onChange={(e) => setUomFilter(e.target.value || 'all')}
                aria-label="UOM Filter"
              >
                <option value="all">All UOMs</option>
                {uoms.map((u) => (
                  <option key={u._id} value={u._id}>
                    {u.uomCode}
                  </option>
                ))}
              </Select>
            </div>
          )}

          <div className="w-32">
            <Select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value || 'all')}
              aria-label="Status Filter"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </Select>
          </div>

          <div className="w-36">
            <Select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value || 'newest')}
              aria-label="Sort By"
            >
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
              <option value="name_asc">Name A–Z</option>
              <option value="name_desc">Name Z–A</option>
            </Select>
          </div>

          {hasActiveFilters && (
            <Button variant="ghost" size="sm" icon={RotateCcw} onClick={resetFilters}>
              Reset
            </Button>
          )}
        </div>

        <DataTable
          columns={columns}
          data={ahus}
          loading={loading}
          emptyTitle="No AHU records found"
          emptyDescription={
            hasActiveFilters
              ? 'Try adjusting your search or filter criteria.'
              : 'Click "Add AHU" above to create your first Air Handling Unit record.'
          }
          pagination={{
            currentPage: page,
            totalPages,
            totalRecords,
            pageSize,
            onPageChange: setPage,
            recordLabel: 'AHUs',
          }}
        />
      </div>

      <AhuFormModal
        ahu={editingAhu}
        isOpen={isFormOpen}
        onClose={() => {
          setIsFormOpen(false);
          setEditingAhu(null);
        }}
        onSuccess={(savedAhu, msg, openDetailAfter) => {
          setSuccessMessage(msg);
          refetch();
          if (openDetailAfter && savedAhu?._id) {
            navigate(`/ahus/${savedAhu._id}`);
          }
        }}
      />

      <ConfirmDialog
        isOpen={Boolean(statusTarget)}
        onClose={() => setStatusTarget(null)}
        onConfirm={handleConfirmStatusChange}
        loading={statusUpdating}
        variant={statusTarget?.isActive ? 'warning' : 'primary'}
        title={statusTarget?.isActive ? 'Deactivate AHU' : 'Activate AHU'}
        confirmLabel={statusTarget?.isActive ? 'Deactivate' : 'Activate'}
        message={
          statusTarget
            ? `Are you sure you want to ${statusTarget.isActive ? 'deactivate' : 'activate'} AHU "${statusTarget.name}"?`
            : ''
        }
      />
    </div>
  );
};

export default AhuList;
