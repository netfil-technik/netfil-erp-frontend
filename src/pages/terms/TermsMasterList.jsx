import React, { useState, useMemo } from 'react';
import {
  useGetTermsQuery,
  useUpdateTermStatusMutation,
  useDeleteTermMutation,
} from '../../features/masterData/masterDataApi';
import { useAuth } from '../../context/AuthContext';
import PageHeader from '../../components/ui/PageHeader';
import DataTable from '../../components/ui/DataTable';
import Button from '../../components/ui/Button';
import StatusBadge from '../../components/ui/StatusBadge';
import Alert from '../../components/ui/Alert';
import { Input, Select } from '../../components/ui/FormField';
import TermFormModal from './TermFormModal';
import TermDetailModal from './TermDetailModal';
import DeleteTermModal from './DeleteTermModal';
import {
  TAB_DELIVERY,
  TAB_PAYMENT,
  TAB_LEAD_TIME,
  TAB_MODE_OF_TRANSPORT,
  TAB_DELIVERY_REQUIREMENT,
  TAB_ALL,
  TERM_TYPE_LIST,
  getTermTypeMeta,
  normalizeTermType,
} from './termConstants';
import {
  Plus,
  Search,
  Edit,
  Eye,
  Power,
  Trash2,
  RefreshCw,
  Layers,
} from 'lucide-react';

const TermsMasterList = () => {
  const { hasPermission } = useAuth();

  const canCreate = hasPermission('TERM_CREATE');
  const canEdit = hasPermission('TERM_EDIT');
  const canDelete = hasPermission('TERM_DELETE');

  // Active Tab state ('DELIVERY' | 'PAYMENT' | 'LEAD_TIME' | 'ALL')
  const [activeTab, setActiveTab] = useState(TAB_DELIVERY);

  // RTK Query hooks
  const { data: termsData, isLoading: loading, refetch } = useGetTermsQuery();
  const [updateTermStatusMutation] = useUpdateTermStatusMutation();
  const [deleteTermMutation] = useDeleteTermMutation();

  const terms = termsData?.terms || [];
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');

  // Modals state
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingTerm, setEditingTerm] = useState(null);

  const [viewingTerm, setViewingTerm] = useState(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);

  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [termToDelete, setTermToDelete] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // Tab counts
  const countsByType = useMemo(() => {
    const counts = {
      [TAB_DELIVERY]: 0,
      [TAB_PAYMENT]: 0,
      [TAB_LEAD_TIME]: 0,
      [TAB_MODE_OF_TRANSPORT]: 0,
      [TAB_DELIVERY_REQUIREMENT]: 0,
      [TAB_ALL]: 0,
    };
    for (const term of terms) {
      const normalized = normalizeTermType(term.termType);
      if (
        normalized === TAB_DELIVERY ||
        normalized === TAB_PAYMENT ||
        normalized === TAB_LEAD_TIME ||
        normalized === TAB_MODE_OF_TRANSPORT ||
        normalized === TAB_DELIVERY_REQUIREMENT
      ) {
        counts[normalized] += 1;
        counts[TAB_ALL] += 1;
      }
    }
    return counts;
  }, [terms]);

  // Filtered terms for the currently active tab
  const tabFilteredTerms = useMemo(() => {
    const list = terms.filter((term) => {
      const normalized = normalizeTermType(term.termType);
      if (
        normalized !== TAB_DELIVERY &&
        normalized !== TAB_PAYMENT &&
        normalized !== TAB_LEAD_TIME &&
        normalized !== TAB_MODE_OF_TRANSPORT &&
        normalized !== TAB_DELIVERY_REQUIREMENT
      ) {
        return false;
      }

      if (activeTab !== TAB_ALL) {
        if (normalized !== activeTab) return false;
      } else if (typeFilter !== 'all' && normalized !== typeFilter) {
        return false;
      }

      if (statusFilter !== 'all') {
        const isTermActive = term.isActive !== undefined ? term.isActive : term.status === 'active';
        if (statusFilter === 'active' && !isTermActive) return false;
        if (statusFilter === 'inactive' && isTermActive) return false;
      }

      if (!searchTerm.trim()) return true;

      const termLower = searchTerm.toLowerCase();
      const name = (term.termName || '').toLowerCase();
      const code = (term.termCode || '').toLowerCase();
      const desc = (term.description || '').toLowerCase();
      const typeLabel = getTermTypeMeta(normalized).label.toLowerCase();

      return name.includes(termLower) || code.includes(termLower) || desc.includes(termLower) || typeLabel.includes(termLower);
    });

    return [...list].sort((a, b) =>
      (a.termName || '').localeCompare(b.termName || '', undefined, {
        numeric: true,
        sensitivity: 'base',
      })
    );
  }, [terms, activeTab, typeFilter, statusFilter, searchTerm]);

  const activeMeta = activeTab === TAB_ALL ? null : getTermTypeMeta(activeTab);

  // Fast toggle status (activate / deactivate)
  const handleToggleStatus = async (term) => {
    try {
      const newActiveState = !(term.isActive !== undefined ? term.isActive : term.status === 'active');
      await updateTermStatusMutation({ id: term._id, statusOrIsActive: newActiveState }).unwrap();
      const meta = getTermTypeMeta(term.termType);
      setSuccessMessage(
        `${meta.label} "${term.termName}" ${newActiveState ? 'activated' : 'deactivated'} successfully.`
      );
    } catch (err) {
      console.error('Failed to toggle term status:', err);
      setError(err?.data?.message || err?.message || 'Failed to update term status');
    }
  };

  // Open view modal
  const handleViewClick = (term) => {
    setViewingTerm(term);
    setIsDetailOpen(true);
  };

  // Open delete modal
  const handleDeleteClick = (term) => {
    setError('');
    setSuccessMessage('');
    setTermToDelete(term);
    setIsDeleteDialogOpen(true);
  };

  // Confirm delete
  const handleConfirmDelete = async () => {
    if (!termToDelete) return;
    setDeleteLoading(true);
    setError('');
    setSuccessMessage('');
    try {
      const res = await deleteTermMutation(termToDelete._id).unwrap();
      const meta = getTermTypeMeta(termToDelete.termType);
      setSuccessMessage(
        res?.message || `${meta.label} "${termToDelete.termName}" deleted successfully.`
      );
      setIsDeleteDialogOpen(false);
      setTermToDelete(null);
    } catch (err) {
      console.error('Failed to delete term:', err);
      setError(err?.data?.message || err?.message || 'Failed to delete term');
      setIsDeleteDialogOpen(false);
    } finally {
      setDeleteLoading(false);
    }
  };

  // Open form modal for new term
  const handleAddNewTerm = () => {
    setError('');
    setSuccessMessage('');
    setEditingTerm(null);
    setIsFormOpen(true);
  };

  // Open form modal for editing term
  const handleEditClick = (term) => {
    setError('');
    setSuccessMessage('');
    setEditingTerm(term);
    setIsFormOpen(true);
  };

  const columns = [
    {
      key: 'termName',
      header: 'Term Name',
      width: '240px',
      render: (val, row) => (
        <div>
          <button
            type="button"
            onClick={() => handleViewClick(row)}
            className="text-left font-semibold text-primary-700 hover:text-primary-800 hover:underline transition-colors"
          >
            {val}
          </button>
          <div className="text-[10.5px] text-slate-400 font-mono mt-0.5 flex items-center gap-2">
            {row.termCode && (
              <span className="px-1.5 py-0.2 rounded bg-cyan-50 text-cyan-800 border border-cyan-200 font-semibold">
                {row.termCode}
              </span>
            )}
            <span>ID: {row._id ? String(row._id).slice(-6) : '—'}</span>
          </div>
        </div>
      ),
    },
    {
      key: 'description',
      header: 'Description / Contractual Clause',
      render: (val) =>
        val ? (
          <span className="text-slate-700 line-clamp-2 max-w-xl text-xs">{val}</span>
        ) : (
          <span className="text-slate-400 italic text-[11px]">— No description —</span>
        ),
    },
    {
      key: 'termType',
      header: 'Term Type',
      width: '150px',
      render: (val) => {
        const meta = getTermTypeMeta(val);
        const TypeIcon = meta.icon;
        return (
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium border ${meta.badgeClass}`}
          >
            <TypeIcon size={12} />
            {meta.label}
          </span>
        );
      },
    },
    {
      key: 'isActive',
      header: 'Status',
      width: '110px',
      render: (val, row) => {
        const isCurrentActive = val !== undefined ? val : row.status === 'active';
        return <StatusBadge status={isCurrentActive ? 'active' : 'inactive'} />;
      },
    },
    {
      key: 'createdAt',
      header: 'Created Date',
      width: '130px',
      render: (val) => (
        <span className="text-slate-500 text-[11px]">
          {val
            ? new Date(val).toLocaleDateString('en-GB', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              })
            : '—'}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      width: '160px',
      render: (_, row) => {
        const isCurrentActive = row.isActive !== undefined ? row.isActive : row.status === 'active';
        return (
          <div className="flex justify-end gap-1">
            <Button
              variant="ghost"
              size="sm"
              icon={Eye}
              onClick={() => handleViewClick(row)}
              title="View Details"
            />
            {canEdit && (
              <Button
                variant="ghost"
                size="sm"
                icon={Edit}
                onClick={() => handleEditClick(row)}
                title="Edit Term"
              />
            )}
            {canEdit && (
              <Button
                variant="ghost"
                size="sm"
                icon={Power}
                className={
                  isCurrentActive
                    ? 'text-amber-500 hover:text-amber-700 hover:bg-amber-50'
                    : 'text-green-600 hover:text-green-800 hover:bg-green-50'
                }
                onClick={() => handleToggleStatus(row)}
                title={isCurrentActive ? 'Deactivate Term' : 'Activate Term'}
              />
            )}
            {canDelete && (
              <Button
                variant="ghost"
                size="sm"
                icon={Trash2}
                className="text-slate-400 hover:text-slate-800 hover:bg-slate-100"
                onClick={() => handleDeleteClick(row)}
                title="Delete Term"
              />
            )}
          </div>
        );
      },
    },
  ];

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    if (tab !== TAB_ALL) {
      setTypeFilter('all');
    }
  };

  return (
    <div className="space-y-4">
      {/* Page Header */}
      <PageHeader
        title="Terms Master"
        description="Unified master management for Delivery Term, Payment Term, Lead Time, Mode of Transport, and Delivery Requirement."
        breadcrumbs={[
          { label: 'Home', path: '/dashboard' },
          { label: 'Master' },
          { label: 'Terms Master' },
        ]}
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              icon={RefreshCw}
              loading={loading}
              onClick={refetch}
            >
              Refresh
            </Button>
            {canCreate && (
              <Button
                variant="primary"
                icon={Plus}
                onClick={handleAddNewTerm}
              >
                {activeMeta ? `Add ${activeMeta.label}` : 'Add Term'}
              </Button>
            )}
          </div>
        }
      />

      {/* Global Alerts */}
      {error && <Alert type="danger" message={error} onClose={() => setError('')} />}
      {successMessage && (
        <Alert type="success" message={successMessage} onClose={() => setSuccessMessage('')} />
      )}

      {/* Main Container Card */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 md:p-5">
        {/* Top Tab Bar Navigation */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 mb-4">
          <div className="flex flex-wrap items-center gap-2">
            {TERM_TYPE_LIST.map((item) => {
              const IconComp = item.icon;
              const isSelected = activeTab === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => handleTabChange(item.value)}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all ${
                    isSelected
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                  }`}
                >
                  <IconComp size={15} />
                  <span>{item.pluralLabel}</span>
                  <span
                    className={`ml-1 px-1.5 py-0.5 rounded-full text-[10.5px] font-bold ${
                      isSelected
                        ? 'bg-slate-800 text-slate-200'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {countsByType[item.value] || 0}
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => handleTabChange(TAB_ALL)}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all ${
                activeTab === TAB_ALL
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
              }`}
            >
              <Layers size={15} />
              <span>All Terms</span>
              <span
                className={`ml-1 px-1.5 py-0.5 rounded-full text-[10.5px] font-bold ${
                  activeTab === TAB_ALL
                    ? 'bg-slate-800 text-slate-200'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {countsByType[TAB_ALL] || 0}
              </span>
            </button>
          </div>

          <div className="text-[11px] text-slate-400 hidden sm:block">
            Collection: <code className="font-mono text-slate-600 font-semibold">terms</code> ({activeTab})
          </div>
        </div>

        {/* Search & Filter Toolbar */}
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <div className="relative flex-1 min-w-[240px]">
            <Search
              size={16}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            />
            <Input
              type="text"
              placeholder={`Search ${
                activeMeta ? activeMeta.label.toLowerCase() : 'all'
              } terms by name or clause...`}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-8 text-xs"
            />
          </div>

          {activeTab === TAB_ALL && (
            <div className="w-44">
              <Select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="text-xs"
              >
                <option value="all">All Term Types</option>
                {TERM_TYPE_LIST.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </Select>
            </div>
          )}

          <div className="w-40">
            <Select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="text-xs"
            >
              <option value="all">All Status</option>
              <option value="active">Active Only</option>
              <option value="inactive">Inactive Only</option>
            </Select>
          </div>
        </div>

        {/* Data Table */}
        <DataTable
          columns={columns}
          data={tabFilteredTerms}
          loading={loading}
          keyField="_id"
          emptyTitle={`No ${activeMeta ? activeMeta.pluralLabel : 'Terms'} Found`}
          emptyDescription={
            searchTerm || statusFilter !== 'all' || typeFilter !== 'all'
              ? 'No matching records match the current filter criteria.'
              : `Create standard ${
                  activeMeta ? activeMeta.label.toLowerCase() : 'term'
                } entries using the button above.`
          }
        />
      </div>

      {/* Shared Create / Edit Form Modal */}
      <TermFormModal
        term={editingTerm}
        defaultTermType={activeTab === TAB_ALL ? TAB_DELIVERY : activeTab}
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        onSuccess={(msg) => {
          setSuccessMessage(msg);
          refetch();
        }}
      />

      {/* View Details Modal */}
      <TermDetailModal
        term={viewingTerm}
        isOpen={isDetailOpen}
        onClose={() => {
          setIsDetailOpen(false);
          setViewingTerm(null);
        }}
        onEdit={canEdit ? handleEditClick : undefined}
      />

      {/* Shared Delete Confirmation Modal */}
      <DeleteTermModal
        term={termToDelete}
        isOpen={isDeleteDialogOpen}
        onClose={() => {
          setIsDeleteDialogOpen(false);
          setTermToDelete(null);
        }}
        onConfirm={handleConfirmDelete}
        loading={deleteLoading}
      />
    </div>
  );
};

export default TermsMasterList;
