import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  useGetItemsQuery,
  useGetItemFilterOptionsQuery,
  useDeleteItemMutation,
} from '../../features/products/productsApi';
import { useAuth } from '../../context/AuthContext';
import PageHeader from '../../components/ui/PageHeader';
import DataTable from '../../components/ui/DataTable';
import Button from '../../components/ui/Button';
import StatusBadge from '../../components/ui/StatusBadge';
import Alert from '../../components/ui/Alert';
import ItemFormModal from '../items/ItemFormModal';
import ItemDetailModal from '../items/ItemDetailModal';
import DeleteItemModal from '../items/DeleteItemModal';
import { buildItemListingQueryArgs } from '../../utils/itemListingFilters';
import {
  Plus,
  Search,
  Eye,
  Edit,
  Trash2,
  RefreshCw,
  RotateCcw,
  ArrowLeft,
  X,
} from 'lucide-react';

/**
 * Filter Master Page (/filters).
 * Mirrors AhuList UX while reusing the existing Item Catalog API & components (productType: "FILTER").
 */
const FilterMasterList = () => {
  const navigate = useNavigate();
  const { hasPermission, user = null, isAdmin = false } = useAuth();

  const canCreate = hasPermission('ITEM_CREATE');
  const canEdit = hasPermission('ITEM_EDIT');
  const canDelete = hasPermission('ITEM_DELETE') || hasPermission('ITEM_EDIT');

  const [page, setPage] = useState(1);
  const [pageSize] = useState(25);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [filterGrade, setFilterGrade] = useState('all');
  const [constructionType, setConstructionType] = useState('all');
  const [moc, setMoc] = useState('all');
  const [temperatureRange, setTemperatureRange] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('code_asc');

  const [localError, setLocalError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState(null);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [itemToDelete, setItemToDelete] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  useEffect(() => {
    const handler = setTimeout(() => setDebouncedSearch(searchTerm), 350);
    return () => clearTimeout(handler);
  }, [searchTerm]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, filterGrade, constructionType, moc, temperatureRange, statusFilter, sortBy]);

  const queryArgs = useMemo(
    () =>
      buildItemListingQueryArgs({
        page,
        pageSize,
        debouncedSearch,
        statusFilter,
        sortBy,
        filters: {
          productType: 'FILTER',
          filterGrade,
          constructionType,
          moc,
          temperatureRange,
          inventoryUom: 'all',
        },
      }),
    [page, pageSize, debouncedSearch, filterGrade, constructionType, moc, temperatureRange, statusFilter, sortBy]
  );

  const {
    data: itemsData,
    isLoading: loadingItems,
    isFetching: fetchingItems,
    error: itemsQueryError,
    refetch,
  } = useGetItemsQuery(queryArgs);

  const { data: filterOptionsData } = useGetItemFilterOptionsQuery({ typeFilter: 'MASTER' });
  const [deleteItemMutation] = useDeleteItemMutation();

  const filterOptions = useMemo(
    () =>
      filterOptionsData?.filterOptions || {
        grades: [],
        constructionTypes: [],
        mocOptions: [],
        temperatureOptions: [],
      },
    [filterOptionsData]
  );

  const filters = useMemo(() => itemsData?.items || [], [itemsData]);
  const totalRecords = typeof itemsData?.total === 'number' ? itemsData.total : filters.length;
  const totalPages = itemsData?.totalPages || Math.ceil(totalRecords / pageSize) || 1;
  const loading = loadingItems || fetchingItems;
  const error =
    localError ||
    (itemsQueryError ? itemsQueryError?.data?.message || itemsQueryError?.message || 'Failed to load filters.' : '');

  const hasActiveFilters = Boolean(
    searchTerm.trim() ||
      filterGrade !== 'all' ||
      constructionType !== 'all' ||
      moc !== 'all' ||
      temperatureRange !== 'all' ||
      statusFilter !== 'all' ||
      sortBy !== 'code_asc'
  );

  const resetFilters = () => {
    setSearchTerm('');
    setDebouncedSearch('');
    setFilterGrade('all');
    setConstructionType('all');
    setMoc('all');
    setTemperatureRange('all');
    setStatusFilter('all');
    setSortBy('code_asc');
    setPage(1);
  };

  const handleConfirmDelete = async () => {
    if (!itemToDelete) return;
    setDeleteLoading(true);
    setLocalError('');
    setSuccessMessage('');
    try {
      const res = await deleteItemMutation(itemToDelete._id).unwrap();
      setSuccessMessage(
        res?.message || `Filter "${itemToDelete.itemName}" (${itemToDelete.itemCode}) deleted successfully.`
      );
      setIsDeleteDialogOpen(false);
      setItemToDelete(null);
    } catch (err) {
      setLocalError(err?.data?.message || err?.message || 'Failed to delete filter item.');
      setIsDeleteDialogOpen(false);
    } finally {
      setDeleteLoading(false);
    }
  };

  const columns = [
    {
      key: 'itemCode',
      header: 'Filter Code',
      width: '130px',
      render: (val) => (
        <span className="font-mono text-xs font-bold text-blue-700 bg-blue-50/80 px-2.5 py-1 rounded border border-blue-200/80 inline-block">
          {val}
        </span>
      ),
    },
    {
      key: 'itemName',
      header: 'Filter Name',
      minWidth: '220px',
      render: (val, row) => (
        <div className="flex flex-col">
          <button
            type="button"
            onClick={() => {
              setSelectedItem(row);
              setIsDetailOpen(true);
            }}
            className="text-left font-semibold text-xs text-slate-900 hover:text-blue-700 hover:underline cursor-pointer"
          >
            {val}
          </button>
          {row.hsnCode && (
            <span className="text-[10.5px] text-slate-400 font-mono mt-0.5">HSN: {row.hsnCode}</span>
          )}
        </div>
      ),
    },
    {
      key: 'filterGrade',
      header: 'Grade',
      width: '140px',
      render: (fg) =>
        fg?.filterGrade ? (
          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-indigo-50 text-indigo-800 border border-indigo-200">
            {fg.filterGrade}
            {fg.eurovent ? ` (${fg.eurovent})` : ''}
          </span>
        ) : (
          <span className="text-slate-400 text-xs">—</span>
        ),
    },
    {
      key: 'constructionType',
      header: 'Construction / MOC',
      width: '170px',
      render: (_, row) => {
        const rawFt = String(row.filterType || '').toUpperCase();
        const rawCt = String(row.constructionType || '').toUpperCase();
        const constr = ['BOX', 'FLANGE', 'DIN', 'LUG'].includes(rawCt) ? rawCt : (['BOX', 'FLANGE', 'DIN', 'LUG'].includes(rawFt) ? rawFt : '');
        const fTypeLabel = (rawFt === 'CARTRIDGE' || ['DIN', 'LUG'].includes(constr))
          ? 'CARTRIDGE'
          : (rawFt === 'COMBINATION' || (Array.isArray(row.combinationStages) && row.combinationStages.length > 0))
            ? 'COMBINATION'
            : 'NORMAL';
        return (
          <div className="text-xs text-slate-700 space-y-0.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-slate-100 text-slate-700 border border-slate-200">
                {fTypeLabel}
              </span>
              {constr ? (
                <span className="font-semibold text-slate-800">{constr}</span>
              ) : (
                <span className="text-slate-400">—</span>
              )}
              {row.moc ? <span className="text-slate-500">• {row.moc}</span> : null}
            </div>
            {(row.temperatureRange || row.temperatureRating) && (
              <div className="text-[11px] text-slate-500">{row.temperatureRange || row.temperatureRating}</div>
            )}
          </div>
        );
      },
    },
    {
      key: 'dimensions',
      header: 'Dimensions / CFM',
      width: '170px',
      render: (_, row) => {
        const rawFt = String(row.filterType || '').toUpperCase();
        const constr = String(row.constructionType || row.filterType || '').toUpperCase();
        const l = row.filterLength ?? row.outerLength;
        const w = row.filterWidth ?? row.outerWidth;
        const d = row.filterDepth ?? row.outerDepth;
        const isCart = rawFt === 'CARTRIDGE' || ['DIN', 'LUG'].includes(constr);
        const isCombo = (rawFt === 'COMBINATION' || (Array.isArray(row.combinationStages) && row.combinationStages.length === 2));
        const hasDims = isCart ? (row.outerDiameter && row.innerDiameter && l) : (l && w && d);
        return (
          <div className="text-xs text-slate-700">
            <div className="font-mono text-[11px]">
              {isCombo && Array.isArray(row.combinationStages) && row.combinationStages.length === 2
                ? row.combinationStages
                    .map((st, idx) => `S${idx + 1}: ${st.outerLength}×${st.outerWidth}×${st.outerDepth} (${st.constructionType})`)
                    .join(' + ')
                : hasDims
                  ? isCart
                    ? `OD ${row.outerDiameter} × ID ${row.innerDiameter} × L ${l} mm`
                    : `${l} × ${w} × ${d} mm`
                  : '—'}
            </div>
            {row.cfm ? (
              <div className="text-[11px] text-blue-700 font-semibold">{row.cfm} CFM</div>
            ) : null}
          </div>
        );
      },
    },
    {
      key: 'ratePerUnit',
      header: 'Rate / Unit (₹)',
      width: '130px',
      align: 'right',
      render: (val) =>
        val !== null && val !== undefined && Number(val) > 0 ? (
          <span className="font-mono text-xs font-bold text-emerald-700">
            ₹{Number(val).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
        ) : (
          <span className="text-[11px] text-slate-400 italic">Not set</span>
        ),
    },
    {
      key: 'status',
      header: 'Status',
      width: '100px',
      render: (val) => <StatusBadge status={val} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      width: '180px',
      render: (_, row) => (
        <div className="inline-flex items-center justify-end gap-1">
          <Button
            variant="ghost"
            size="sm"
            icon={Eye}
            onClick={() => {
              setSelectedItem(row);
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
                setEditingItem(row);
                setIsFormOpen(true);
              }}
            >
              Edit
            </Button>
          )}
          {canDelete && (
            <Button
              variant="ghost"
              size="sm"
              icon={Trash2}
              className="text-slate-500 hover:text-red-600 hover:bg-red-50"
              onClick={() => {
                setItemToDelete(row);
                setIsDeleteDialogOpen(true);
              }}
              title="Delete Filter"
            />
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Filter Master"
        description="Manage Air Filter catalog records, filter grades, construction types, and engineering specifications."
        breadcrumbs={[
          { label: 'Home', path: '/dashboard' },
          { label: 'Items Catalog', path: '/items' },
          { label: 'Filter Master' },
        ]}
        actions={
          <>
            <Button variant="secondary" icon={ArrowLeft} onClick={() => navigate('/items')}>
              Items Catalog
            </Button>
            <Button variant="secondary" icon={RefreshCw} loading={loading} onClick={refetch}>
              Refresh
            </Button>
            {canCreate && (
              <Button
                variant="primary"
                icon={Plus}
                onClick={() => {
                  setEditingItem(null);
                  setIsFormOpen(true);
                }}
              >
                Add Filter
              </Button>
            )}
          </>
        }
      />

      {error && <Alert type="danger" message={error} onClose={() => setLocalError('')} />}
      {successMessage && (
        <Alert type="success" message={successMessage} onClose={() => setSuccessMessage('')} />
      )}

      <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs p-4 space-y-3.5">
        <div className="bg-slate-50/80 rounded-xl border border-slate-200/80 p-3.5 space-y-3">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[240px] max-w-xl">
              <Search
                size={15}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
              />
              <input
                type="text"
                placeholder="Search filters by code, name, HSN..."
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

            <div className="flex items-center gap-2 flex-wrap">
              <select
                aria-label="Sort"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="text-xs bg-white border border-slate-300 rounded-lg px-2.5 py-2 text-slate-800 font-medium"
              >
                <option value="code_asc">Code: A to Z</option>
                <option value="code_desc">Code: Z to A</option>
                <option value="name_asc">Name: A to Z</option>
                <option value="name_desc">Name: Z to A</option>
                <option value="newest">Recently Added</option>
                <option value="oldest">Oldest Added</option>
              </select>

              <select
                aria-label="Status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="text-xs bg-white border border-slate-300 rounded-lg px-2.5 py-2 text-slate-800 font-medium"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active Only</option>
                <option value="inactive">Inactive Only</option>
              </select>

              {hasActiveFilters && (
                <Button variant="ghost" size="sm" icon={RotateCcw} onClick={resetFilters}>
                  Reset
                </Button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-200/70">
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Grade"
                value={filterGrade}
                onChange={(e) => setFilterGrade(e.target.value)}
                className="text-xs bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-800"
              >
                <option value="all">All Grades</option>
                {(filterOptions.grades || []).map((g) => (
                  <option key={g._id} value={g._id}>
                    {g.filterGrade}
                    {g.eurovent ? ` (${g.eurovent})` : ''}
                  </option>
                ))}
              </select>

              <select
                aria-label="Construction"
                value={constructionType}
                onChange={(e) => setConstructionType(e.target.value)}
                className="text-xs bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-800"
              >
                <option value="all">All Constructions</option>
                {(filterOptions.constructionTypes || []).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                aria-label="MOC"
                value={moc}
                onChange={(e) => setMoc(e.target.value)}
                className="text-xs bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-800"
              >
                <option value="all">All MOCs</option>
                {(filterOptions.mocOptions || []).map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>

              <select
                aria-label="Temp"
                value={temperatureRange}
                onChange={(e) => setTemperatureRange(e.target.value)}
                className="text-xs bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-800"
              >
                <option value="all">All Temps</option>
                {(filterOptions.temperatureOptions || []).map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div className="text-[11.5px] text-slate-500">
              Total: <strong className="text-slate-900 font-mono">{totalRecords}</strong> filters
            </div>
          </div>
        </div>

        <DataTable
          columns={columns}
          data={filters}
          loading={loading}
          emptyTitle="No Filter records found"
          emptyDescription={
            hasActiveFilters
              ? 'Try adjusting your search query or filter criteria.'
              : 'Click "Add Filter" above to create your first Filter record.'
          }
          pagination={{
            currentPage: page,
            totalPages,
            totalRecords,
            pageSize,
            recordLabel: 'filters',
            onPageChange: (next) => {
              if (next >= 1 && next <= totalPages && next !== page) setPage(next);
            },
          }}
        />
      </div>

      <ItemFormModal
        item={editingItem}
        initialProductType="FILTER"
        filterOnly={true}
        currentUser={user}
        isAdminUser={isAdmin}
        isOpen={isFormOpen}
        onClose={() => {
          setIsFormOpen(false);
          setEditingItem(null);
        }}
        onSuccess={(savedItem) => {
          setSuccessMessage(
            savedItem?.itemCode
              ? `Filter "${savedItem.itemName}" (${savedItem.itemCode}) saved successfully.`
              : 'Filter saved successfully.'
          );
          refetch();
        }}
      />

      <ItemDetailModal
        item={selectedItem}
        isOpen={isDetailOpen}
        onClose={() => setIsDetailOpen(false)}
        onEdit={(itm) => {
          setEditingItem(itm);
          setIsFormOpen(true);
        }}
        canEdit={canEdit}
      />

      <DeleteItemModal
        isOpen={isDeleteDialogOpen}
        onClose={() => {
          if (!deleteLoading) {
            setIsDeleteDialogOpen(false);
            setItemToDelete(null);
          }
        }}
        onConfirm={handleConfirmDelete}
        item={itemToDelete}
        loading={deleteLoading}
      />
    </div>
  );
};

export default FilterMasterList;
