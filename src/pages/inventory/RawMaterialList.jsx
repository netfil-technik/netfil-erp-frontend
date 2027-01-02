import React, { useState, useEffect, useMemo } from 'react';
import {
  useGetRawMaterialsQuery,
  useGetRawMaterialFormDataQuery,
  useSubmitRawMaterialPriceMutation,
} from '../../features/products/productsApi';
import { useAuth } from '../../context/AuthContext';
import PageHeader from '../../components/ui/PageHeader';
import DataTable from '../../components/ui/DataTable';
import Button from '../../components/ui/Button';
import StatusBadge from '../../components/ui/StatusBadge';
import Alert from '../../components/ui/Alert';
import Modal from '../../components/ui/Modal';
import { FormField, Input, Select } from '../../components/ui/FormField';
import ItemFormModal from '../items/ItemFormModal';
import { formatItemCodeWithCategory } from '../../utils/itemListingFilters';
import RawMaterialPriceHistoryModal from './RawMaterialPriceHistoryModal';
import {
  RAW_MATERIAL_CURRENCY_OPTIONS,
  formatRawMaterialAmount,
  resolveCatalogPriceDisplay,
} from '../../utils/rawMaterialPriceHelper';
import { Package, Plus, RefreshCw, Search, X, IndianRupee, History, FileText } from 'lucide-react';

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

  // Submit / Revise Price Modal State
  const [priceModalItem, setPriceModalItem] = useState(null);
  const [priceAmount, setPriceAmount] = useState('');
  const [priceCurrency, setPriceCurrency] = useState('INR');
  const [priceUomId, setPriceUomId] = useState('');
  const [priceRemarks, setPriceRemarks] = useState('');
  const [priceError, setPriceError] = useState('');

  // Price History Modal State
  const [historyItem, setHistoryItem] = useState(null);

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

  const useRawFormDataHook = useGetRawMaterialFormDataQuery || (() => ({ data: null }));
  const { data: rawFormDataRes } = useRawFormDataHook(undefined, {
    skip: !priceModalItem,
  });
  const [submitRawMaterialPriceMutation, { isLoading: submittingPrice }] =
    (useSubmitRawMaterialPriceMutation ? useSubmitRawMaterialPriceMutation() : [async () => ({}), { isLoading: false }]);

  const availableUoms = useMemo(() => rawFormDataRes?.uoms || [], [rawFormDataRes]);

  const items = rawData?.items || [];
  const total = rawData?.total || 0;
  const totalPages = rawData?.totalPages || 1;

  const openSubmitPriceModal = (row) => {
    setPriceModalItem(row);
    setPriceAmount(
      row.priceApprovalStatus === 'REJECTED' &&
      row.pendingPurchasePrice !== null &&
      row.pendingPurchasePrice !== undefined
        ? String(row.pendingPurchasePrice)
        : ''
    );
    setPriceCurrency(row.pendingPurchaseCurrency || row.purchaseCurrency || 'INR');
    setPriceUomId(
      row.pendingPurchasePriceUom?._id ||
      row.pendingPurchasePriceUom ||
      row.purchasePriceUom?._id ||
      row.purchasePriceUom ||
      row.purchaseUom?._id ||
      row.inventoryUom?._id ||
      ''
    );
    setPriceRemarks('');
    setPriceError('');
  };

  const handleSubmitPrice = async (e) => {
    e.preventDefault();
    if (!priceModalItem) return;
    setPriceError('');

    const parsed = Number(priceAmount);
    if (priceAmount === '' || !Number.isFinite(parsed) || parsed < 0) {
      setPriceError('Please enter a valid non-negative Purchase Price / Amount.');
      return;
    }

    try {
      await submitRawMaterialPriceMutation({
        id: priceModalItem._id,
        submittedPurchasePrice: parsed,
        submittedPurchaseCurrency: priceCurrency || 'INR',
        submittedPurchasePriceUom: priceUomId || undefined,
        submittedPriceRemarks: priceRemarks.trim(),
      }).unwrap();

      setSuccessMessage(
        `Price ${formatRawMaterialAmount(parsed, priceCurrency)} submitted for approval on "${priceModalItem.itemName}" (${priceModalItem.itemCode}).`
      );
      setPriceModalItem(null);
      refetch();
    } catch (err) {
      setPriceError(err?.data?.message || err?.message || 'Failed to submit price for approval');
    }
  };

  const columns = [
    {
      key: 'itemCode',
      header: 'Item Code',
      width: '140px',
      render: (val, row) => (
        <span className="font-mono font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200 text-xs">
          {formatItemCodeWithCategory(val, row?.itemCategory?.categoryCode)}
        </span>
      ),
    },
    {
      key: 'itemName',
      header: 'Raw Material Name',
      minWidth: '210px',
      render: (val) => <span className="font-semibold text-slate-900">{val}</span>,
    },
    {
      key: 'itemCategory',
      header: 'Application / Category',
      minWidth: '160px',
      render: (val) => (
        <span className="text-slate-700 text-xs">
          {val?.categoryName || '—'}
        </span>
      ),
    },
    {
      key: 'inventoryUom',
      header: 'UOM',
      width: '90px',
      render: (val) => (
        <span className="font-mono text-xs text-slate-800">
          {val?.uomCode || '—'}
        </span>
      ),
    },
    {
      key: 'itemPerPurchaseUnit',
      header: 'Items / Pur. Unit',
      width: '125px',
      align: 'right',
      render: (val) => (
        <span className="font-mono text-xs font-semibold text-slate-800">
          {val !== undefined && val !== null && Number(val) > 0 ? val : 1}
        </span>
      ),
    },
    {
      key: 'hsnCode',
      header: 'HSN Code',
      width: '110px',
      render: (val) => (
        <span className="font-mono text-xs text-slate-600">{val || '—'}</span>
      ),
    },
    {
      key: 'moc',
      header: 'MOC',
      minWidth: '120px',
      render: (val, row) => {
        const displayMoc = row?.mocMaster?.mocName || val;
        return (
          <span className="text-xs font-medium text-slate-700">
            {displayMoc || '—'}
          </span>
        );
      },
    },
    {
      key: 'pCatUrl',
      header: 'P-Cat (PDF)',
      minWidth: '130px',
      render: (val, row) =>
        val ? (
          <a
            href={val}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline bg-blue-50 px-2 py-0.5 rounded border border-blue-200"
            title={row?.pCatFileName || 'View P-Cat PDF'}
          >
            <FileText size={12} />
            <span className="truncate max-w-[110px]">{row?.pCatFileName || 'View PDF'}</span>
          </a>
        ) : (
          <span className="text-xs text-slate-400 italic">—</span>
        ),
    },
    {
      key: 'purchasePrice',
      header: 'Approved Price',
      minWidth: '150px',
      render: (_, row) => {
        const display = resolveCatalogPriceDisplay(row);
        if (display.hasApprovedPrice) {
          return (
            <div className="flex flex-col">
              <span className="font-mono font-bold text-emerald-700 text-xs">
                {display.formattedAmount}
                {display.uomCode ? ` / ${display.uomCode}` : ''}
              </span>
              {row.priceApprovalStatus === 'PENDING_APPROVAL' &&
                row.pendingPurchasePrice !== null &&
                row.pendingPurchasePrice !== undefined && (
                  <span className="text-[10.5px] text-amber-700">
                    Pending revision: {formatRawMaterialAmount(row.pendingPurchasePrice, row.pendingPurchaseCurrency)}
                  </span>
                )}
            </div>
          );
        }
        return (
          <span className="text-[11px] font-medium text-slate-500">
            {display.statusLabel}
          </span>
        );
      },
    },
    {
      key: 'priceApprovalStatus',
      header: 'Price Status',
      minWidth: '145px',
      render: (val, row) => (
        <div className="flex flex-col items-start gap-0.5">
          <StatusBadge status={val || 'NOT_SUBMITTED'} />
          {val === 'PENDING_APPROVAL' &&
            row.pendingPurchasePrice !== null &&
            row.pendingPurchasePrice !== undefined && (
              <span className="text-[10.5px] font-mono text-amber-700">
                Sub: {formatRawMaterialAmount(row.pendingPurchasePrice, row.pendingPurchaseCurrency)}
              </span>
            )}
          {val === 'REJECTED' && row.priceRejectionReason && (
            <span
              className="text-[10.5px] text-red-600 truncate max-w-[160px]"
              title={row.priceRejectionReason}
            >
              {row.priceRejectionReason}
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      width: '90px',
      render: (val) => <StatusBadge status={val || 'active'} />,
    },
    {
      key: 'actions',
      header: 'Price Actions',
      align: 'right',
      width: '185px',
      render: (_, row) => (
        <div className="inline-flex items-center justify-end gap-1">
          {canCreateRawMaterial && (
            <Button
              variant="secondary"
              size="xs"
              onClick={() => openSubmitPriceModal(row)}
              title="Submit or revise Raw Material purchase price"
            >
              <IndianRupee size={13} />
              <span>{row.priceApprovalStatus === 'REJECTED' ? 'Revise Price' : 'Submit Price'}</span>
            </Button>
          )}
          <Button
            variant="ghost"
            size="xs"
            onClick={() => setHistoryItem(row)}
            title="View Price Approval History"
          >
            <History size={13} />
            <span>History</span>
          </Button>
        </div>
      ),
    },
  ];

  const handleCreated = (createdItem) => {
    const displayCode = formatItemCodeWithCategory(createdItem?.itemCode, createdItem?.itemCategory?.categoryCode);
    const codeLabel = displayCode ? ` (${displayCode})` : '';
    const hasPendingPrice =
      createdItem?.priceApprovalStatus === 'PENDING_APPROVAL' &&
      createdItem?.pendingPurchasePrice !== null &&
      createdItem?.pendingPurchasePrice !== undefined;
    setSuccessMessage(
      hasPendingPrice
        ? `Raw Material "${createdItem?.itemName || ''}"${codeLabel} created with price submitted for approval.`
        : `Raw Material "${createdItem?.itemName || ''}"${codeLabel} created successfully.`
    );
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
        canManageMoc={canCreateRawMaterial}
      />

      {/* Submit / Revise Purchase Price Modal */}
      {priceModalItem && (
        <Modal
          isOpen={Boolean(priceModalItem)}
          onClose={() => !submittingPrice && setPriceModalItem(null)}
          title={`Submit Purchase Price — ${priceModalItem.itemCode}`}
          maxWidth="540px"
          footer={
            <div className="flex justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => setPriceModalItem(null)}
                disabled={submittingPrice}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={handleSubmitPrice}
                loading={submittingPrice}
              >
                Submit for Approval
              </Button>
            </div>
          }
        >
          <form onSubmit={handleSubmitPrice} className="space-y-3.5 text-xs">
            {priceError && (
              <Alert type="danger" message={priceError} onClose={() => setPriceError('')} />
            )}

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1">
              <div className="font-semibold text-slate-900">{priceModalItem.itemName}</div>
              <div className="text-[11px] text-slate-600 flex flex-wrap gap-3">
                <span>Code: <strong className="font-mono">{priceModalItem.itemCode}</strong></span>
                <span>HSN: <strong className="font-mono">{priceModalItem.hsnCode || '—'}</strong></span>
                <span>
                  Approved Catalog Price:{' '}
                  <strong>
                    {resolveCatalogPriceDisplay(priceModalItem).hasApprovedPrice
                      ? resolveCatalogPriceDisplay(priceModalItem).formattedAmount
                      : resolveCatalogPriceDisplay(priceModalItem).statusLabel}
                  </strong>
                </span>
              </div>
              {priceModalItem.priceApprovalStatus === 'REJECTED' && priceModalItem.priceRejectionReason && (
                <div className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded px-2 py-1 mt-1">
                  Previous Rejection Reason: <strong>{priceModalItem.priceRejectionReason}</strong>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField label="Purchase Price / Amount" required>
                <Input
                  type="number"
                  step="any"
                  min="0"
                  placeholder="e.g. 250.00"
                  value={priceAmount}
                  onChange={(e) => setPriceAmount(e.target.value)}
                  disabled={submittingPrice}
                  required
                />
              </FormField>

              <FormField label="Currency">
                <Select
                  value={priceCurrency}
                  onChange={(e) => setPriceCurrency(e.target.value)}
                  disabled={submittingPrice}
                >
                  {RAW_MATERIAL_CURRENCY_OPTIONS.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </Select>
              </FormField>
            </div>

            <FormField label="Price Unit of Measure">
              <Select
                value={priceUomId}
                onChange={(e) => setPriceUomId(e.target.value)}
                disabled={submittingPrice}
              >
                <option value="">-- Same as Purchase / Inventory UOM --</option>
                {availableUoms.map((u) => (
                  <option key={u._id} value={u._id}>
                    {u.uomCode} — {u.uomName}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField label="Price Description / Remarks (Optional)">
              <Input
                placeholder="e.g. Revised supplier quotation rate"
                value={priceRemarks}
                onChange={(e) => setPriceRemarks(e.target.value)}
                disabled={submittingPrice}
              />
            </FormField>
          </form>
        </Modal>
      )}

      <RawMaterialPriceHistoryModal
        rawMaterial={historyItem}
        isOpen={Boolean(historyItem)}
        onClose={() => setHistoryItem(null)}
      />
    </div>
  );
};

export default RawMaterialList;
