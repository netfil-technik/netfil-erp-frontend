import React, { useState, useMemo, useEffect } from 'react';
import {
  useGetRawMaterialPriceSubmissionsQuery,
  useApproveRawMaterialPriceMutation,
  useRejectRawMaterialPriceMutation,
} from '../../features/products/productsApi';
import { useAuth } from '../../context/AuthContext';
import PageHeader from '../../components/ui/PageHeader';
import DataTable from '../../components/ui/DataTable';
import Tabs from '../../components/ui/Tabs';
import Button from '../../components/ui/Button';
import StatusBadge from '../../components/ui/StatusBadge';
import Alert from '../../components/ui/Alert';
import Modal from '../../components/ui/Modal';
import { Input, Textarea } from '../../components/ui/FormField';
import RawMaterialPriceHistoryModal from './RawMaterialPriceHistoryModal';
import { formatRawMaterialAmount } from '../../utils/rawMaterialPriceHelper';
import {
  CheckCircle,
  XCircle,
  History,
  RefreshCw,
  Search,
  IndianRupee,
} from 'lucide-react';

const formatDateTime = (val) => {
  if (!val) return '—';
  return new Date(val).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const RawMaterialPriceApprovals = () => {
  const { hasPermission } = useAuth();
  const canApprovePrice = hasPermission('RAW_MATERIAL_PRICE_APPROVE');

  const [activeTab, setActiveTab] = useState('PENDING_APPROVAL');
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize] = useState(25);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Action Modals State
  const [selectedSubmission, setSelectedSubmission] = useState(null);
  const [isApproveOpen, setIsApproveOpen] = useState(false);
  const [isRejectOpen, setIsRejectOpen] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');
  const [historyTarget, setHistoryTarget] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchTerm), 300);
    return () => clearTimeout(t);
  }, [searchTerm]);

  useEffect(() => {
    setPage(1);
  }, [activeTab, debouncedSearch]);

  const queryArgs = useMemo(
    () => ({
      status: activeTab,
      page,
      limit: pageSize,
      ...(debouncedSearch.trim() ? { search: debouncedSearch.trim() } : {}),
    }),
    [activeTab, page, pageSize, debouncedSearch]
  );

  const {
    data,
    isLoading,
    isFetching,
    error: queryError,
    refetch,
  } = useGetRawMaterialPriceSubmissionsQuery(queryArgs);

  const [approveMutation, { isLoading: isApproving }] = useApproveRawMaterialPriceMutation();
  const [rejectMutation, { isLoading: isRejecting }] = useRejectRawMaterialPriceMutation();
  const actionLoading = isApproving || isRejecting;

  const submissions = data?.submissions || [];
  const total = data?.total || 0;
  const totalPages = data?.totalPages || 1;
  const summary = data?.summary || { pendingCount: 0, approvedCount: 0, rejectedCount: 0 };

  const handleConfirmApprove = async () => {
    if (!selectedSubmission) return;
    setError('');
    setSuccessMsg('');
    try {
      const res = await approveMutation({ submissionId: selectedSubmission._id }).unwrap();
      const rm = selectedSubmission.rawMaterial || res?.item;
      setSuccessMsg(
        `Approved price ${formatRawMaterialAmount(
          selectedSubmission.submittedAmount,
          selectedSubmission.currency
        )} for "${rm?.itemName || ''}" (${rm?.itemCode || ''}). Item Catalog updated.`
      );
      setIsApproveOpen(false);
      setSelectedSubmission(null);
      refetch();
    } catch (err) {
      setError(err?.data?.message || err?.message || 'Failed to approve price submission');
    }
  };

  const handleConfirmReject = async () => {
    if (!selectedSubmission) return;
    if (!rejectionReason.trim()) {
      setError('Please provide a rejection reason.');
      return;
    }
    setError('');
    setSuccessMsg('');
    try {
      const res = await rejectMutation({
        submissionId: selectedSubmission._id,
        rejectionReason: rejectionReason.trim(),
      }).unwrap();
      const rm = selectedSubmission.rawMaterial || res?.item;
      setSuccessMsg(
        `Rejected price submission for "${rm?.itemName || ''}" (${rm?.itemCode || ''}). Approved catalog price remains unchanged.`
      );
      setIsRejectOpen(false);
      setRejectionReason('');
      setSelectedSubmission(null);
      refetch();
    } catch (err) {
      setError(err?.data?.message || err?.message || 'Failed to reject price submission');
    }
  };

  const tabs = [
    { key: 'PENDING_APPROVAL', label: 'Pending Review', count: summary.pendingCount },
    { key: 'APPROVED', label: 'Approved', count: summary.approvedCount },
    { key: 'REJECTED', label: 'Rejected', count: summary.rejectedCount },
    { key: 'all', label: 'All History' },
  ];

  const columns = [
    {
      key: 'rawMaterial',
      header: 'Raw Material',
      minWidth: '220px',
      render: (rm) => (
        <div>
          <div className="font-semibold text-slate-900 text-xs">{rm?.itemName || '—'}</div>
          <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-500">
            <span className="font-mono font-semibold text-blue-700">{rm?.itemCode || '—'}</span>
            {rm?.hsnCode && <span className="font-mono">HSN: {rm.hsnCode}</span>}
          </div>
        </div>
      ),
    },
    {
      key: 'specs',
      header: 'UOM / MOC',
      minWidth: '130px',
      render: (_, row) => {
        const rm = row.rawMaterial || {};
        const uomCode = row.priceUom?.uomCode || rm.inventoryUom?.uomCode || rm.purchaseUom?.uomCode || '—';
        return (
          <div className="text-xs">
            <div className="font-mono font-semibold text-slate-800">{uomCode}</div>
            <div className="text-[11px] text-slate-500">{rm.moc || '—'}</div>
          </div>
        );
      },
    },
    {
      key: 'submittedAmount',
      header: 'Submitted Price',
      minWidth: '150px',
      render: (val, row) => (
        <div>
          <div className="font-mono font-bold text-slate-900 text-xs">
            {formatRawMaterialAmount(val, row.currency)}
            {row.priceUom?.uomCode ? (
              <span className="text-[10.5px] font-normal text-slate-500 ml-1">/ {row.priceUom.uomCode}</span>
            ) : null}
          </div>
          {row.previousApprovedAmount !== null && row.previousApprovedAmount !== undefined && (
            <div className="text-[10.5px] text-slate-500 font-mono">
              Prev: {formatRawMaterialAmount(row.previousApprovedAmount, row.previousApprovedCurrency || row.currency)}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'submittedBy',
      header: 'Submitted By / Date',
      minWidth: '160px',
      render: (user, row) => (
        <div className="text-xs">
          <div className="font-medium font-mono text-slate-800">{user?.employee?.employeeCode || user?.employeeCode || 'System'}</div>
          <div className="text-[11px] text-slate-500">{formatDateTime(row.submissionDate)}</div>
        </div>
      ),
    },
    {
      key: 'remarks',
      header: 'Remarks / Reason',
      minWidth: '170px',
      render: (val, row) => (
        <div className="text-xs max-w-[200px]">
          {val && <div className="text-slate-700">{val}</div>}
          {row.approvalStatus === 'REJECTED' && row.rejectionReason && (
            <div className="text-red-600 font-medium mt-0.5">Reason: {row.rejectionReason}</div>
          )}
          {!val && !(row.approvalStatus === 'REJECTED' && row.rejectionReason) && (
            <span className="text-slate-400">—</span>
          )}
        </div>
      ),
    },
    {
      key: 'approvalStatus',
      header: 'Status',
      width: '130px',
      render: (val) => <StatusBadge status={val} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      minWidth: '230px',
      render: (_, row) => (
        <div className="inline-flex items-center justify-end gap-1.5">
          {canApprovePrice && row.approvalStatus === 'PENDING_APPROVAL' && (
            <>
              <Button
                size="xs"
                className="!bg-emerald-600 hover:!bg-emerald-700 !text-white !border-transparent"
                onClick={() => {
                  setError('');
                  setSelectedSubmission(row);
                  setIsApproveOpen(true);
                }}
              >
                <CheckCircle size={13} />
                <span>Approve</span>
              </Button>
              <Button
                variant="danger"
                size="xs"
                onClick={() => {
                  setError('');
                  setRejectionReason('');
                  setSelectedSubmission(row);
                  setIsRejectOpen(true);
                }}
              >
                <XCircle size={13} />
                <span>Reject</span>
              </Button>
            </>
          )}
          <Button
            variant="secondary"
            size="xs"
            onClick={() => setHistoryTarget(row.rawMaterial)}
            title="View Full Price Approval History"
          >
            <History size={13} />
            <span>History</span>
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Raw Material Price Review & Approval"
        subtitle="Review submitted Raw Material purchase prices, approve active catalog rates, or reject with reasons."
        breadcrumbs={[
          { label: 'Home', path: '/dashboard' },
          { label: 'Administration' },
          { label: 'Raw Material Price Approvals' },
        ]}
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={refetch}
            loading={isLoading || isFetching}
          >
            <RefreshCw size={14} />
            <span>Refresh</span>
          </Button>
        }
      />

      {(error || queryError) && (
        <Alert
          type="danger"
          message={error || queryError?.data?.message || queryError?.message || 'Failed to load price submissions'}
          onClose={() => setError('')}
        />
      )}
      {successMsg && (
        <Alert type="success" message={successMsg} onClose={() => setSuccessMsg('')} />
      )}

      <Tabs tabs={tabs} activeTab={activeTab} onChange={setActiveTab} />

      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4 space-y-3.5">
        <div className="relative w-full sm:w-80">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <Input
            placeholder="Search item code, name, HSN, or remarks..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{ paddingLeft: '30px' }}
          />
        </div>

        <DataTable
          columns={columns}
          data={submissions}
          loading={isLoading || isFetching}
          emptyIcon={IndianRupee}
          emptyTitle="No price submissions found"
          emptyDescription="There are no Raw Material price submissions matching the selected status or search filter."
          pagination={{
            currentPage: page,
            pageSize,
            totalRecords: total,
            totalPages,
            onPageChange: setPage,
            recordLabel: 'submissions',
          }}
        />
      </div>

      {/* Approve Confirmation Modal */}
      {selectedSubmission && isApproveOpen && (
        <Modal
          isOpen={isApproveOpen}
          onClose={() => !actionLoading && setIsApproveOpen(false)}
          title="Approve Raw Material Purchase Price"
          maxWidth="480px"
          footer={
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setIsApproveOpen(false)} disabled={actionLoading}>
                Cancel
              </Button>
              <Button
                className="!bg-emerald-600 hover:!bg-emerald-700 !text-white !border-transparent"
                onClick={handleConfirmApprove}
                loading={actionLoading}
              >
                Confirm Approve
              </Button>
            </div>
          }
        >
          <div className="space-y-3 text-xs">
            <p className="text-slate-700">
              Approve and publish this purchase price to the Item Catalog?
            </p>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1">
              <div className="font-semibold text-slate-900">
                {selectedSubmission.rawMaterial?.itemName} ({selectedSubmission.rawMaterial?.itemCode})
              </div>
              <div className="font-mono font-bold text-emerald-700 text-sm">
                {formatRawMaterialAmount(selectedSubmission.submittedAmount, selectedSubmission.currency)}
                {selectedSubmission.priceUom?.uomCode ? ` / ${selectedSubmission.priceUom.uomCode}` : ''}
              </div>
              {selectedSubmission.remarks && (
                <div className="text-slate-600">Remarks: {selectedSubmission.remarks}</div>
              )}
            </div>
          </div>
        </Modal>
      )}

      {/* Reject Reason Modal */}
      {selectedSubmission && isRejectOpen && (
        <Modal
          isOpen={isRejectOpen}
          onClose={() => !actionLoading && setIsRejectOpen(false)}
          title="Reject Raw Material Purchase Price"
          maxWidth="480px"
          footer={
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setIsRejectOpen(false)} disabled={actionLoading}>
                Cancel
              </Button>
              <Button variant="danger" onClick={handleConfirmReject} loading={actionLoading}>
                Confirm Reject
              </Button>
            </div>
          }
        >
          <div className="space-y-3 text-xs">
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
              <div className="font-semibold text-slate-900">
                {selectedSubmission.rawMaterial?.itemName} ({selectedSubmission.rawMaterial?.itemCode})
              </div>
              <div className="text-slate-600 mt-0.5">
                Submitted Amount:{' '}
                <strong className="font-mono">
                  {formatRawMaterialAmount(selectedSubmission.submittedAmount, selectedSubmission.currency)}
                </strong>
              </div>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Rejection Reason <span className="text-red-500">*</span>
              </label>
              <Textarea
                rows={3}
                placeholder="Explain why this submitted price is rejected..."
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                disabled={actionLoading}
              />
            </div>
          </div>
        </Modal>
      )}

      <RawMaterialPriceHistoryModal
        rawMaterial={historyTarget}
        isOpen={Boolean(historyTarget)}
        onClose={() => setHistoryTarget(null)}
      />
    </div>
  );
};

export default RawMaterialPriceApprovals;
