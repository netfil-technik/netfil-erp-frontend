import React from 'react';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import StatusBadge from '../../components/ui/StatusBadge';
import Alert from '../../components/ui/Alert';
import { useGetRawMaterialPriceHistoryQuery } from '../../features/products/productsApi';
import { formatRawMaterialAmount, resolveCatalogPriceDisplay } from '../../utils/rawMaterialPriceHelper';
import { History } from 'lucide-react';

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

const RawMaterialPriceHistoryModal = ({ rawMaterial, isOpen, onClose }) => {
  const rawMaterialId = rawMaterial?._id || rawMaterial;
  const { data, isLoading, error } = useGetRawMaterialPriceHistoryQuery(rawMaterialId, {
    skip: !isOpen || !rawMaterialId,
  });

  if (!isOpen || !rawMaterialId) return null;

  const rmSummary = data?.rawMaterial || (typeof rawMaterial === 'object' ? rawMaterial : {});
  const history = data?.history || [];
  const catalogDisplay = resolveCatalogPriceDisplay(rmSummary);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Price Approval History${rmSummary?.itemCode ? ` — ${rmSummary.itemCode}` : ''}`}
      maxWidth="780px"
      footer={
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div className="space-y-4 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3">
          <div>
            <span className="text-[10.5px] uppercase font-semibold text-slate-500">Raw Material</span>
            <div className="font-semibold text-slate-900 mt-0.5">{rmSummary?.itemName || '—'}</div>
            <div className="font-mono text-[11px] text-blue-700">{rmSummary?.itemCode || '—'}</div>
          </div>
          <div>
            <span className="text-[10.5px] uppercase font-semibold text-slate-500">Approved Catalog Price</span>
            <div className="font-bold text-slate-900 mt-0.5">
              {catalogDisplay.hasApprovedPrice ? (
                <span>
                  {catalogDisplay.formattedAmount}
                  {catalogDisplay.uomCode ? ` / ${catalogDisplay.uomCode}` : ''}
                </span>
              ) : (
                <span className="text-amber-700">{catalogDisplay.statusLabel}</span>
              )}
            </div>
          </div>
          <div>
            <span className="text-[10.5px] uppercase font-semibold text-slate-500">Latest Status</span>
            <div className="mt-1">
              <StatusBadge status={rmSummary?.priceApprovalStatus || 'NOT_SUBMITTED'} />
            </div>
          </div>
        </div>

        {error && (
          <Alert
            type="danger"
            message={error?.data?.message || error?.message || 'Failed to load price history'}
          />
        )}

        {isLoading ? (
          <div className="py-8 text-center text-slate-500">Loading price approval history...</div>
        ) : history.length === 0 ? (
          <div className="py-8 text-center text-slate-500 bg-slate-50 border border-slate-200 rounded-lg">
            <History size={22} className="mx-auto mb-2 text-slate-400" />
            <p className="font-medium text-slate-700">No price submissions recorded yet.</p>
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-600 font-semibold">
                  <th className="px-3 py-2">Submitted Amount</th>
                  <th className="px-3 py-2">Prev. Approved</th>
                  <th className="px-3 py-2">Submitted By / Date</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Reviewed By / Date</th>
                  <th className="px-3 py-2">Remarks / Rejection Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {history.map((entry) => (
                  <tr key={entry._id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-mono font-bold text-slate-900 whitespace-nowrap">
                      {formatRawMaterialAmount(entry.submittedAmount, entry.currency)}
                      {entry.priceUom?.uomCode ? (
                        <span className="text-[10.5px] font-normal text-slate-500 ml-1">/ {entry.priceUom.uomCode}</span>
                      ) : null}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                      {entry.previousApprovedAmount !== null && entry.previousApprovedAmount !== undefined
                        ? formatRawMaterialAmount(
                            entry.previousApprovedAmount,
                            entry.previousApprovedCurrency || entry.currency
                          )
                        : '—'}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium font-mono text-slate-800">
                        {entry.submittedBy?.employee?.employeeCode || entry.submittedBy?.employeeCode || 'System'}
                      </div>
                      <div className="text-[10.5px] text-slate-500">{formatDateTime(entry.submissionDate)}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      <StatusBadge status={entry.approvalStatus} />
                    </td>
                    <td className="px-3 py-2.5">
                      {entry.reviewedBy ? (
                        <>
                          <div className="font-medium font-mono text-slate-800">
                            {entry.reviewedBy?.employee?.employeeCode || entry.reviewedBy?.employeeCode || '—'}
                          </div>
                          <div className="text-[10.5px] text-slate-500">{formatDateTime(entry.reviewDate)}</div>
                        </>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 max-w-[220px]">
                      {entry.remarks && <div className="text-slate-700">{entry.remarks}</div>}
                      {entry.rejectionReason && (
                        <div className="text-red-600 font-medium mt-0.5">
                          Rejected: {entry.rejectionReason}
                        </div>
                      )}
                      {!entry.remarks && !entry.rejectionReason && <span className="text-slate-400">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Modal>
  );
};

export default RawMaterialPriceHistoryModal;
