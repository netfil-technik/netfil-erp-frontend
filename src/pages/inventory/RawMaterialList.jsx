import React, { useState, useEffect, useMemo } from 'react';
import { useGetRawMaterialsQuery } from '../../features/products/productsApi';
import { useAuth } from '../../context/AuthContext';
import PageHeader from '../../components/ui/PageHeader';
import DataTable from '../../components/ui/DataTable';
import Button from '../../components/ui/Button';
import StatusBadge from '../../components/ui/StatusBadge';
import Alert from '../../components/ui/Alert';
import ItemFormModal from '../items/ItemFormModal';
import { Package, Plus, RefreshCw, Search, X } from 'lucide-react';

const RawMaterialList = () => {
  const { hasPermission } = useAuth();
  const canCreateRawMaterial = hasPermission('RAW_MATERIAL_CREATE');

  const [page, setPage] = useState(1);
  const [pageSize] = useState(25);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, statusFilter]);

  const queryArgs = useMemo(() => ({
    page,
    limit: pageSize,
    ...(debouncedSearch.trim() ? { search: debouncedSearch.trim() } : {}),
    ...(statusFilter !== 'all' ? { status: statusFilter } : {}),
  }), [page, pageSize, debouncedSearch, statusFilter]);

  const {
    data: rawData,
    isLoading,
    isFetching,
    error,
    refetch,
  } = useGetRawMaterialsQuery(queryArgs);

  const items = rawData?.items || [];
  const total = rawData?.total || 0;
  const totalPages = rawData?.totalPages || 1;

  const columns = [
    {
      key: 'itemCode',
      header: 'Item Code',
      width: '140px',
      render: (val) => (
        <span className="font-mono font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200 text-xs">
          {val}
        </span>
      ),
    },
    {
      key: 'itemName',
      header: 'Raw Material Name',
      minWidth: '220px',
      render: (val) => <span className="font-semibold text-slate-900">{val}</span>,
    },
    {
      key: 'itemCategory',
      header: 'Application / Category',
      minWidth: '170px',
      render: (val) => (
        <span className="text-slate-700 text-xs">
          {val?.categoryName || '—'}
        </span>
      ),
    },
    {
      key: 'inventoryUom',
      header: 'UOM',
      width: '110px',
      render: (val) => (
        <span className="font-mono text-xs text-slate-800">
          {val?.uomCode || '—'}
        </span>
      ),
    },
    {
      key: 'hsnCode',
      header: 'HSN Code',
      width: '120px',
      render: (val) => (
        <span className="font-mono text-xs text-slate-600">{val || '—'}</span>
      ),
    },
    {
      key: 'defaultBin',
      header: 'Default Bin',
      width: '120px',
      render: (val) => (
        <span className="font-mono text-xs text-slate-600">{val?.binCode || '—'}</span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      width: '100px',
      render: (val) => <StatusBadge status={val || 'active'} />,
    },
  ];

  const handleCreated = (createdItem) => {
    const codeLabel = createdItem?.itemCode ? ` (${createdItem.itemCode})` : '';
    setSuccessMessage(`Raw Material "${createdItem?.itemName || ''}"${codeLabel} created successfully.`);
    refetch();
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Add Raw Material"
        subtitle="Create and manage Raw Material items under Store & Inventory."
        breadcrumbs={[
          { label: 'Home', path: '/dashboard' },
          { label: 'Store & Inventory' },
          { label: 'Add Raw Material' },
        ]}
        actions={
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={refetch} loading={isLoading || isFetching}>
              <RefreshCw size={14} />
              <span>Refresh</span>
            </Button>
            {canCreateRawMaterial && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setSuccessMessage('');
                  setIsFormOpen(true);
                }}
              >
                <Plus size={14} />
                <span>Add Raw Material</span>
              </Button>
            )}
          </div>
        }
      />

      {successMessage && (
        <Alert type="success" message={successMessage} onClose={() => setSuccessMessage('')} />
      )}
      {error && (
        <Alert
          type="danger"
          message={error?.data?.message || error?.message || 'Failed to load raw materials'}
        />
      )}

      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4 space-y-3.5">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[240px] max-w-lg">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              placeholder="Search raw material by code, name, HSN, or MOC..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-8 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded-full"
                title="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <div className="flex items-center bg-white border border-slate-300 rounded-lg px-2.5 py-1.5">
            <span className="text-[11.5px] text-slate-500 font-medium mr-1.5">Status:</span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="text-xs text-slate-800 bg-transparent font-medium focus:outline-none cursor-pointer"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active Only</option>
              <option value="inactive">Inactive Only</option>
            </select>
          </div>
        </div>

        <DataTable
          columns={columns}
          data={items}
          loading={isLoading || isFetching}
          emptyIcon={Package}
          emptyTitle="No raw materials found"
          emptyDescription='Click "Add Raw Material" above to register a new Raw Material record.'
          pagination={{
            currentPage: page,
            pageSize,
            totalRecords: total,
            totalPages,
            onPageChange: setPage,
            recordLabel: 'raw materials',
          }}
        />
      </div>

      <ItemFormModal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        onSuccess={handleCreated}
        initialProductType="RAW_ITEM"
        rawMaterialOnly={true}
      />
    </div>
  );
};

export default RawMaterialList;
