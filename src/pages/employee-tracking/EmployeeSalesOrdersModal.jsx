import React, { useState } from 'react';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import StatusBadge from '../../components/ui/StatusBadge';
import Alert from '../../components/ui/Alert';
import { useAuth } from '../../context/AuthContext';
import { useGetEmployeeSalesOrdersQuery } from '../../features/employeeTracking/employeeTrackingApi';
import { formatCurrencyAmount } from '../../utils/quotationCurrency';
import SalesOrderDetailModal from '../sales-orders/SalesOrderDetailModal';
import { Eye, Calendar, Info, IndianRupee } from 'lucide-react';

const formatDisplayDate = (value) => {
  if (!value) return '—';
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

const EmployeeSalesOrdersModal = ({
  isOpen,
  employee,
  fromDate = '',
  toDate = '',
  status = 'all',
  onClose,
}) => {
  const { hasPermission } = useAuth();
  const canViewSalesOrderDetail = hasPermission('SALES_ORDER_VIEW');

  const [selectedSalesOrderId, setSelectedSalesOrderId] = useState(null);
  const [isSoDetailOpen, setIsSoDetailOpen] = useState(false);

  const employeeId = employee?.employeeId || '';

  const {
    data,
    isLoading,
    isFetching,
    error,
    refetch,
  } = useGetEmployeeSalesOrdersQuery(
    {
      employeeId,
      ...(fromDate ? { fromDate } : {}),
      ...(toDate ? { toDate } : {}),
      status: status || 'all',
    },
    { skip: !isOpen || !employeeId }
  );

  if (!isOpen || !employee) return null;

  const salesOrders = data?.salesOrders || [];
  const currencyTotals = data?.currencyTotals || employee.salesOrderCurrencyTotals || [];
  const dateBasisDescription =
    data?.meta?.dateBasisDescription ||
    'Shows unique qualifying Sales Orders generated from Enquiries created within the selected date range.';

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title={`Linked Sales Orders — ${employee.employeeName || 'Employee'} (${employee.employeeCode || 'N/A'})`}
        size="xl"
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              Close
            </Button>
          </div>
        }
      >
        <div className="space-y-4 text-xs">
          {/* Date Basis & Totals Summary */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
                <Info size={13} className="text-blue-600 shrink-0" />
                <span>{dateBasisDescription}</span>
              </div>
              {(fromDate || toDate || (status && status !== 'all')) && (
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                  {(fromDate || toDate) && (
                    <span className="inline-flex items-center gap-1 bg-white border border-slate-200 px-2 py-0.5 rounded">
                      <Calendar size={11} className="text-slate-400" />
                      Enquiry Period: {fromDate || '...'} to {toDate || '...'}
                    </span>
                  )}
                  {status && status !== 'all' && (
                    <span className="bg-white border border-slate-200 px-2 py-0.5 rounded capitalize">
                      Enquiry Status: {status.replace('_', ' ')}
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {currencyTotals.length > 0 ? (
                currencyTotals.map((ct) => (
                  <div
                    key={ct.currency}
                    className="bg-emerald-50 border border-emerald-200 rounded-md px-2.5 py-1.5 text-right"
                  >
                    <span className="text-[10px] font-semibold uppercase text-emerald-700 block">
                      Total ({ct.currency}) • {ct.orderCount} {ct.orderCount === 1 ? 'order' : 'orders'}
                    </span>
                    <strong className="font-mono text-sm font-bold text-emerald-900">
                      {formatCurrencyAmount(ct.amount, ct.currency)}
                    </strong>
                  </div>
                ))
              ) : (
                <div className="bg-white border border-slate-200 rounded-md px-2.5 py-1.5 text-right">
                  <span className="text-[10px] font-semibold uppercase text-slate-500 block">Total</span>
                  <strong className="font-mono text-sm font-bold text-slate-700">₹0.00</strong>
                </div>
              )}
            </div>
          </div>

          {!canViewSalesOrderDetail && (
            <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
              Summary view enabled via Employee Tracking permission. Detailed Sales Order inspection requires{' '}
              <span className="font-mono font-semibold">SALES_ORDER_VIEW</span> permission.
            </div>
          )}

          {error && (
            <Alert
              type="danger"
              message={error?.data?.message || error?.message || 'Failed to load linked Sales Orders'}
              onRetry={refetch}
            />
          )}

          {isLoading || isFetching ? (
            <div className="py-10 text-center text-slate-500">
              Loading linked Sales Orders...
            </div>
          ) : salesOrders.length === 0 ? (
            <div className="py-10 text-center bg-slate-50 border border-dashed border-slate-200 rounded-lg text-slate-500">
              <IndianRupee size={22} className="mx-auto mb-2 text-slate-400" />
              <div className="font-semibold text-slate-700">No Qualifying Linked Sales Orders</div>
              <p className="text-[11px] text-slate-500 mt-1">
                Enquiries created by this employee in the selected window have no linked active Sales Orders.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-600 font-semibold">
                    <th className="px-3 py-2.5">Sales Order No</th>
                    <th className="px-3 py-2.5">Sales Order Date</th>
                    <th className="px-3 py-2.5">Customer Name</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5 text-right">Grand Total</th>
                    <th className="px-3 py-2.5">Currency</th>
                    {canViewSalesOrderDetail && <th className="px-3 py-2.5 text-right">Details</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {salesOrders.map((so) => (
                    <tr key={so._id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2.5">
                        {canViewSalesOrderDetail ? (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedSalesOrderId(so._id);
                              setIsSoDetailOpen(true);
                            }}
                            className="font-mono font-bold text-blue-700 hover:text-blue-900 hover:underline bg-transparent border-0 p-0 cursor-pointer"
                          >
                            {so.salesOrderNo}
                          </button>
                        ) : (
                          <span className="font-mono font-bold text-slate-800">{so.salesOrderNo}</span>
                        )}
                        {so.requirementNo && (
                          <div className="text-[10.5px] text-slate-500 font-mono mt-0.5">
                            Enq: {so.requirementNo}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-slate-700 whitespace-nowrap">
                        {formatDisplayDate(so.salesOrderDate)}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-medium text-slate-900">{so.customerName || '—'}</div>
                        {so.customerCode && (
                          <div className="text-[10.5px] font-mono text-slate-500">{so.customerCode}</div>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <StatusBadge status={so.status} />
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                        {formatCurrencyAmount(so.grandTotal, so.currency)}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                          {so.currency || 'INR'}
                        </span>
                      </td>
                      {canViewSalesOrderDetail && (
                        <td className="px-3 py-2.5 text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            onClick={() => {
                              setSelectedSalesOrderId(so._id);
                              setIsSoDetailOpen(true);
                            }}
                          >
                            <Eye size={13} />
                            <span>View</span>
                          </Button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Modal>

      {canViewSalesOrderDetail && isSoDetailOpen && selectedSalesOrderId && (
        <SalesOrderDetailModal
          isOpen={isSoDetailOpen}
          salesOrderId={selectedSalesOrderId}
          readOnly={true}
          onClose={() => {
            setIsSoDetailOpen(false);
            setSelectedSalesOrderId(null);
          }}
        />
      )}
    </>
  );
};

export default EmployeeSalesOrdersModal;
