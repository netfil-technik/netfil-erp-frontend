import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  useGetAhuComponentsQuery,
  useUpdateAhuComponentStatusMutation,
  useDeleteAhuComponentMutation,
} from '../../features/ahu/ahuApi';
import { useAuth } from '../../context/AuthContext';
import PageHeader from '../../components/ui/PageHeader';
import DataTable from '../../components/ui/DataTable';
import Button from '../../components/ui/Button';
import StatusBadge from '../../components/ui/StatusBadge';
import Alert from '../../components/ui/Alert';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import { Input, Select } from '../../components/ui/FormField';
import AhuComponentFormModal from './AhuComponentFormModal';
import AhuComponentDetailModal from './AhuComponentDetailModal';
import { getDetailKindForComponentCode, extractApiErrorMessage } from '../ahu/ahuConstants';
import {
  Plus,
  Search,
  Eye,
  Edit,
  Power,
  Trash2,
  RefreshCw,
  RotateCcw,
  ArrowLeft,
} from 'lucide-react';

const AhuComponentList = () => {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();

  const canViewAhus = hasPermission('AHU_VIEW');
  const canCreate = hasPermission('AHU_COMPONENT_CREATE');
  const canEdit = hasPermission('AHU_COMPONENT_EDIT');
  const canChangeStatus = hasPermission('AHU_COMPONENT_STATUS') || hasPermission('AHU_COMPONENT_EDIT');

  const [page, setPage] = useState(1);
  const [pageSize] = useState(25);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('code_asc');

  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingComponent, setEditingComponent] = useState(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [viewingComponent, setViewingComponent] = useState(null);
  const [statusTarget, setStatusTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchTerm), 350);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, statusFilter, sortBy]);

  const queryParams = useMemo(() => {
    const params = { page, limit: pageSize, sortBy };
    if (debouncedSearch.trim()) params.search = debouncedSearch.trim();
    if (statusFilter !== 'all') params.status = statusFilter;
    return params;
  }, [page, pageSize, sortBy, debouncedSearch, statusFilter]);

  const {
    data: componentsData,
    isLoading,
    isFetching,
    error: queryError,
    refetch,
  } = useGetAhuComponentsQuery(queryParams);
  const [updateComponentStatus] = useUpdateAhuComponentStatusMutation();
  const [deleteComponent] = useDeleteAhuComponentMutation();

  const components = componentsData?.components || [];
  const totalRecords =
    typeof componentsData?.total === 'number' ? componentsData.total : components.length;
  const totalPages = componentsData?.totalPages || Math.ceil(totalRecords / pageSize) || 1;
  const loading = isLoading || isFetching;
  const activeError =
    error ||
    (queryError ? extractApiErrorMessage(queryError, 'Failed to load AHU components.') : '');

  const hasActiveFilters = Boolean(searchTerm.trim() || statusFilter !== 'all' || sortBy !== 'code_asc');

  const handleConfirmStatusChange = async () => {
    if (!statusTarget) return;
    setActionLoading(true);
    setError('');
    setSuccessMessage('');
    try {
      const nextActive = !statusTarget.isActive;
      await updateComponentStatus({ id: statusTarget._id, isActive: nextActive }).unwrap();
      setSuccessMessage(
        `Component "${statusTarget.componentName}" ${nextActive ? 'activated' : 'deactivated'} successfully.`
      );
      setStatusTarget(null);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to update component status.'));
      setStatusTarget(null);
    } finally {
      setActionLoading(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setActionLoading(true);
    setError('');
    setSuccessMessage('');
    try {
      const res = await deleteComponent(deleteTarget._id).unwrap();
      setSuccessMessage(
        res?.message || `Component "${deleteTarget.componentName}" deleted successfully.`
      );
      setDeleteTarget(null);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to delete component.'));
      setDeleteTarget(null);
    } finally {
      setActionLoading(false);
    }
  };

  const columns = [
    {
      key: 'componentCode',
      header: 'Component Code',
      width: '180px',
      render: (val) => (
        <span className="font-mono font-semibold text-blue-700">{val}</span>
      ),
    },
    {
      key: 'componentName',
      header: 'Component Name',
      width: '200px',
      render: (val, row) => (
        <button
          type="button"
          onClick={() => {
            setViewingComponent(row);
            setIsDetailOpen(true);
          }}
          className="font-semibold text-slate-900 hover:text-blue-700 hover:underline text-left cursor-pointer"
        >
          {val}
        </button>
      ),
    },
    {
      key: 'description',
      header: 'Description',
      minWidth: '220px',
      render: (val) => (
        <span className={`text-xs ${val ? 'text-slate-700' : 'text-slate-400'}`}>
          {val || '—'}
        </span>
      ),
    },
    {
      key: 'technicalSchema',
      header: 'Technical Details',
      width: '160px',
      render: (_, row) => {
        const detailKind = getDetailKindForComponentCode(row.componentCode);
        return detailKind ? (
          <span className="inline-block px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
            Supported
          </span>
        ) : (
          <span className="inline-block px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
            Not Configured
          </span>
        );
      },
    },
    {
      key: 'isActive',
      header: 'Status',
      width: '110px',
      render: (val) => <StatusBadge status={val ? 'active' : 'inactive'} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      width: '190px',
      render: (_, row) => (
        <div className="inline-flex items-center justify-end gap-1">
          <Button
            variant="ghost"
            size="sm"
            icon={Eye}
            onClick={() => {
              setViewingComponent(row);
              setIsDetailOpen(true);
            }}
          >
            View
          </Button>
          {canEdit && (
            <Button
              variant="ghost"
              size="sm"
              icon={Edit}
              onClick={() => {
                setEditingComponent(row);
                setIsFormOpen(true);
              }}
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
              title={row.isActive ? 'Deactivate Component' : 'Activate Component'}
            />
          )}
          {canEdit && (
            <Button
              variant="ghost"
              size="sm"
              icon={Trash2}
              className="text-slate-400 hover:text-red-600 hover:bg-red-50"
              onClick={() => setDeleteTarget(row)}
              title="Delete Component"
            />
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="AHU Component Master"
        description="Manage AHU component parent types used for AHU configuration."
        breadcrumbs={[
          { label: 'Home', path: '/dashboard' },
          { label: 'Master' },
          { label: 'AHU Components' },
        ]}
        actions={
          <>
            {canViewAhus && (
              <Button variant="secondary" icon={ArrowLeft} onClick={() => navigate('/ahus')}>
                Back to AHU Master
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
                  setEditingComponent(null);
                  setIsFormOpen(true);
                }}
              >
                Add Component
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
        <div className="flex flex-wrap items-center gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-md">
          <div className="relative flex-1 min-w-[220px]">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input
              className="pl-9"
              placeholder="Search by component code or name..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          <div className="w-36">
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

          <div className="w-40">
            <Select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value || 'code_asc')}
              aria-label="Sort By"
            >
              <option value="code_asc">Code A–Z</option>
              <option value="code_desc">Code Z–A</option>
              <option value="name_asc">Name A–Z</option>
              <option value="name_desc">Name Z–A</option>
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
            </Select>
          </div>

          {hasActiveFilters && (
            <Button
              variant="ghost"
              size="sm"
              icon={RotateCcw}
              onClick={() => {
                setSearchTerm('');
                setStatusFilter('all');
                setSortBy('code_asc');
                setPage(1);
              }}
            >
              Reset
            </Button>
          )}
        </div>

        <DataTable
          columns={columns}
          data={components}
          loading={loading}
          emptyTitle="No AHU components found"
          emptyDescription={
            hasActiveFilters
              ? 'Try adjusting your search or filter criteria.'
              : 'No AHU component records found.'
          }
          pagination={{
            currentPage: page,
            totalPages,
            totalRecords,
            pageSize,
            onPageChange: setPage,
            recordLabel: 'components',
          }}
        />
      </div>

      <AhuComponentFormModal
        component={editingComponent}
        isOpen={isFormOpen}
        onClose={() => {
          setIsFormOpen(false);
          setEditingComponent(null);
        }}
        onSuccess={(msg) => {
          setSuccessMessage(msg);
          refetch();
        }}
      />

      <AhuComponentDetailModal
        component={viewingComponent}
        isOpen={isDetailOpen}
        onClose={() => {
          setIsDetailOpen(false);
          setViewingComponent(null);
        }}
        onEdit={(comp) => {
          setEditingComponent(comp);
          setIsFormOpen(true);
        }}
        canEdit={canEdit}
      />

      <ConfirmDialog
        isOpen={Boolean(statusTarget)}
        onClose={() => setStatusTarget(null)}
        onConfirm={handleConfirmStatusChange}
        loading={actionLoading}
        variant={statusTarget?.isActive ? 'warning' : 'primary'}
        title={statusTarget?.isActive ? 'Deactivate Component' : 'Activate Component'}
        confirmLabel={statusTarget?.isActive ? 'Deactivate' : 'Activate'}
        message={
          statusTarget
            ? `Are you sure you want to ${statusTarget.isActive ? 'deactivate' : 'activate'} "${statusTarget.componentName}"? Historical AHU assignments will remain preserved.`
            : ''
        }
      />

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        loading={actionLoading}
        variant="danger"
        title="Delete AHU Component"
        confirmLabel="Delete"
        message={
          deleteTarget
            ? `Are you sure you want to permanently delete "${deleteTarget.componentName}" (${deleteTarget.componentCode})? Components referenced by existing AHUs cannot be deleted.`
            : ''
        }
      />
    </div>
  );
};

export default AhuComponentList;
