import React, { useState, useEffect } from 'react';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import StatusBadge from '../../components/ui/StatusBadge';
import Alert from '../../components/ui/Alert';
import {
  getSalesOrderItemDrawing,
  getSalesOrderDrawings,
} from '../../services/salesOrderService';
import { printWorkOrderPdf } from '../../services/workOrderService';
import {
  useGetSalesOrderByIdQuery,
  useGetSalesOrderReferencesQuery,
  useGetSalesOrderAttachmentsQuery,
  useUpdateSalesOrderStatusMutation,
} from '../../features/salesOrders/salesOrdersApi';
import { useGetWorkOrdersQuery } from '../../features/workOrders/workOrdersApi';
import { useAuth } from '../../context/AuthContext';
import {
  FileText,
  Building2,
  Calendar,
  UserCheck,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Edit,
  Layers,
  Package,
  ExternalLink,
  ShieldCheck,
  Ban,
  Image as ImageIcon,
  Printer,
  Paperclip,
  Wrench,
  Eye
} from 'lucide-react';

import TechnicalDrawingModal from './TechnicalDrawingModal';
import SalesOrderDrawingWorkspaceModal from './SalesOrderDrawingWorkspaceModal';
import SalesOrderAttachmentsSection from './components/SalesOrderAttachmentsSection';
import SalesOrderWorkOrderCreateModal from './SalesOrderWorkOrderCreateModal';
import WorkOrderDetailModal from '../work-orders/WorkOrderDetailModal';
import { resolveSalesOrderCurrency } from '../../utils/quotationCurrency';

const SalesOrderDetailModal = ({ isOpen, salesOrderId, onClose, onEdit, onStatusUpdated, initialTab = 'details', readOnly = false }) => {
  const { hasPermission } = useAuth();
  const canConfirm = !readOnly && hasPermission('SALES_ORDER_CONFIRM');
  const canEdit = !readOnly && hasPermission('SALES_ORDER_EDIT');
  const canCreateWO = !readOnly && hasPermission('WORK_ORDER_CREATE');

  const [activeTab, setActiveTab] = useState(initialTab || 'details'); // 'details' | 'attachments' | 'traceability' | 'work-orders'

  const [isDrawingModalOpen, setIsDrawingModalOpen] = useState(false);
  const [drawingTargetItem, setDrawingTargetItem] = useState(null);
  const [isDrawingWorkspaceOpen, setIsDrawingWorkspaceOpen] = useState(false);
  const [drawingWorkspaceInitialItemId, setDrawingWorkspaceInitialItemId] = useState(null);

  // Direct Work Order Creation & Detail Modals
  const [isCreateWOOpen, setIsCreateWOOpen] = useState(false);
  const [selectedWOId, setSelectedWOId] = useState(null);
  const [isWODetailOpen, setIsWODetailOpen] = useState(false);

  const [actionError, setActionError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const {
    data: soRes,
    isLoading: loading,
    error: soError,
    refetch: refetchSalesOrder,
  } = useGetSalesOrderByIdQuery(salesOrderId, {
    skip: !isOpen || !salesOrderId,
  });

  const fetchDetails = () => {
    refetchSalesOrder?.();
  };

  const {
    data: refRes,
  } = useGetSalesOrderReferencesQuery(salesOrderId, {
    skip: !isOpen || !salesOrderId,
  });

  const {
    data: attRes,
    isLoading: attachmentsLoading,
    refetch: refreshAttachments,
  } = useGetSalesOrderAttachmentsQuery(
    { id: salesOrderId },
    { skip: !isOpen || !salesOrderId }
  );

  const {
    data: woRes,
    refetch: refetchWorkOrders,
  } = useGetWorkOrdersQuery(
    { salesOrder: salesOrderId },
    { skip: !isOpen || !salesOrderId }
  );

  const [updateStatusMutation, { isLoading: statusLoading }] = useUpdateSalesOrderStatusMutation();

  const salesOrder = soRes?.salesOrder || null;
  const items = soRes?.items || [];
  const references = refRes?.references || null;
  const attachments = attRes?.attachments || [];
  const workOrders = woRes?.workOrders || [];
  const error = actionError || (soError ? (soError?.data?.message || 'Failed to load Sales Order details') : '');
  const setError = setActionError;

  useEffect(() => {
    if (isOpen && initialTab) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  const handleStatusTransition = async (targetStatus) => {
    if (!salesOrder) return;

    const confirmText = targetStatus === 'confirmed'
      ? `Are you sure you want to CONFIRM Sales Order "${salesOrder.salesOrderNo}"? This will lock commercial snapshot totals.`
      : targetStatus === 'cancelled'
        ? `Are you sure you want to CANCEL Sales Order "${salesOrder.salesOrderNo}"? This action cannot be undone.`
        : `Are you sure you want to change status to ${targetStatus.toUpperCase()}?`;

    if (!window.confirm(confirmText)) return;

    setError('');
    setSuccessMsg('');
    try {
      const res = await updateStatusMutation({ id: salesOrderId, status: targetStatus }).unwrap();
      if (res.success || res.salesOrder) {
        setSuccessMsg(res.message || `Status updated to ${targetStatus}`);
        if (onStatusUpdated) onStatusUpdated();
      } else {
        setError(res.message || 'Failed to update status');
      }
    } catch (err) {
      console.error('Status transition error:', err);
      setError(err?.data?.message || err?.message || 'Failed to change status');
    }
  };

  const checkDrawingEligible = (item) => {
    if (!item) return false;
    const desc = (item.description || item.item?.itemName || '').toLowerCase();
    if (desc.includes('motor') || desc.includes('gasket') || desc.includes('fastener') || desc.includes('service charge')) {
      return false;
    }
    return true;
  };

  const handleGenerateItemDrawing = async (item) => {
    try {
      const candidateGuard = (item.guard?.hasGuard || item.guard?.material) ? item.guard : (item.dimensions?.guard || item.guard || {});
      const hasGuard = Boolean(candidateGuard?.hasGuard || candidateGuard?.enabled || (candidateGuard?.material && candidateGuard.material !== 'NO') || (item.protectionGuardMoc && item.protectionGuardMoc !== 'NO Protection Grid'));
      const rawMat = candidateGuard?.material || 'SS304';
      const mat = rawMat === 'SS304' ? 'SS 304' : (rawMat === 'Alu' ? 'Aluminum' : rawMat);
      const rawSides = candidateGuard?.sides || 'One side';
      const sides = rawSides.toLowerCase().includes('both') ? 'Both Sides' : 'One Side';
      const protMoc = hasGuard
        ? (item.protectionGuardMoc && item.protectionGuardMoc !== 'NO Protection Grid' ? item.protectionGuardMoc : `${mat} (${sides})`)
        : undefined;
      const blob = await getSalesOrderItemDrawing(salesOrderId, item._id, false, {
        ...(protMoc ? { protectionGuardMoc: protMoc } : {})
      });
      const url = window.URL.createObjectURL(blob);
      window.open(url, '_blank');
    } catch (err) {
      alert('Failed to generate drawing: ' + (err.message || 'Validation error'));
    }
  };

  const handleGenerateOrderDrawings = async () => {
    try {
      const blob = await getSalesOrderDrawings(salesOrderId);
      const url = window.URL.createObjectURL(blob);
      window.open(url, '_blank');
    } catch (err) {
      alert('Failed to generate order drawings. Ensure items have correct dimensions.');
    }
  };

  const hasEligibleDrawings = items.some(checkDrawingEligible);

  if (!isOpen) return null;

  const { code: soCurrencyCode, symbol: soCurrencySymbol } = resolveSalesOrderCurrency(salesOrder || {});

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={salesOrder ? `Sales Order — ${salesOrder.salesOrderNo}` : 'Sales Order Details'}
      size="xl"
    >
      {error && <Alert type="error" message={error} onClose={() => setError('')} />}
      {successMsg && <Alert type="success" message={successMsg} onClose={() => setSuccessMsg('')} />}

      {loading ? (
        <div style={{ padding: '30px', textAlign: 'center', color: 'var(--neutral-500)' }}>
          Loading Sales Order information...
        </div>
      ) : !salesOrder ? (
        <div style={{ padding: '20px', color: 'var(--danger-600)' }}>
          Sales Order record not found.
        </div>
      ) : (
        <div>
          {/* Header Card */}
          <div className="bg-white rounded-md border border-slate-200 shadow-sm p-4 md:p-5" style={{ padding: '16px', marginBottom: '16px', background: '#f8fafc', borderLeft: '4px solid var(--primary-600)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <h3 style={{ margin: 0, fontSize: '18px', color: 'var(--primary-800)' }} className="font-mono">
                    {salesOrder.salesOrderNo}
                  </h3>
                  <StatusBadge status={salesOrder.status} />
                  <span className="inline-flex items-center px-2 py-0.5 rounded text-[11.5px] font-semibold bg-slate-100 text-slate-700 border border-slate-200" style={{ textTransform: 'capitalize' }}>
                    {salesOrder.orderType} / {salesOrder.orderCategory}
                  </span>
                </div>

                <div style={{ display: 'flex', gap: '16px', marginTop: '6px', fontSize: '12.5px', color: 'var(--neutral-600)' }}>
                  <span>
                    <strong>Date:</strong> {salesOrder.salesOrderDate ? new Date(salesOrder.salesOrderDate).toLocaleDateString('en-GB') : '-'}
                  </span>
                  <span>
                    <strong>Party:</strong> {salesOrder.client?.companyName || 'N/A'} ({salesOrder.client?.clientCode || '-'})
                  </span>
                  <span>
                    <strong>Quotation Ref:</strong> <span className="font-mono">{salesOrder.quotation?.quotationNo || '-'}</span>
                  </span>
                </div>
              </div>

              {/* Status Action Buttons */}
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                {salesOrder.status === 'draft' && canConfirm && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => handleStatusTransition('confirmed')}
                    disabled={statusLoading}
                  >
                    <CheckCircle2 size={14} style={{ marginRight: '6px' }} /> Confirm Order
                  </Button>
                )}

                {salesOrder.status === 'confirmed' && canConfirm && (
                  <>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleStatusTransition('in_progress')}
                      disabled={statusLoading}
                    >
                      <Clock size={14} style={{ marginRight: '6px' }} /> Mark In Progress
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => handleStatusTransition('completed')}
                      disabled={statusLoading}
                    >
                      <CheckCircle2 size={14} style={{ marginRight: '6px' }} /> Mark Completed
                    </Button>
                  </>
                )}

                {salesOrder.status === 'in_progress' && canConfirm && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => handleStatusTransition('completed')}
                    disabled={statusLoading}
                  >
                    <CheckCircle2 size={14} style={{ marginRight: '6px' }} /> Mark Completed
                  </Button>
                )}

                {['draft', 'confirmed', 'in_progress'].includes(salesOrder.status) && canConfirm && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleStatusTransition('cancelled')}
                    disabled={statusLoading}
                    style={{ color: 'var(--danger-600)' }}
                  >
                    <Ban size={14} style={{ marginRight: '4px' }} /> Cancel
                  </Button>
                )}

                {canEdit && salesOrder.status !== 'cancelled' && salesOrder.status !== 'completed' && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      onClose();
                      if (onEdit) onEdit(salesOrder);
                    }}
                  >
                    <Edit size={14} style={{ marginRight: '6px' }} /> Edit Order
                  </Button>
                )}

                {hasEligibleDrawings && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setDrawingWorkspaceInitialItemId(null);
                      setIsDrawingWorkspaceOpen(true);
                    }}
                    title="Open Engineering Drawing Printing Workspace"
                    className="border-blue-300 text-blue-700 bg-blue-50/70 hover:bg-blue-100"
                  >
                    <Printer size={14} style={{ marginRight: '6px' }} /> Drawing Print
                  </Button>
                )}

                {canCreateWO && salesOrder.status === 'confirmed' && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => setIsCreateWOOpen(true)}
                    title="Generate Direct Work Order from this Sales Order"
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold shadow-sm"
                  >
                    <Wrench size={14} style={{ marginRight: '6px' }} /> Create Work Order
                  </Button>
                )}
              </div>
            </div>
          </div>

          {/* Navigation Tabs */}
          <div style={{ display: 'flex', borderBottom: '1px solid var(--neutral-200)', marginBottom: '16px' }}>
            <button
              type="button"
              onClick={() => setActiveTab('details')}
              style={{
                padding: '8px 16px',
                border: 'none',
                background: 'none',
                borderBottom: activeTab === 'details' ? '2px solid var(--primary-600)' : 'none',
                fontWeight: activeTab === 'details' ? 600 : 400,
                color: activeTab === 'details' ? 'var(--primary-700)' : 'var(--neutral-600)',
                cursor: 'pointer'
              }}
            >
              Order & Commercial Details
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('attachments')}
              style={{
                padding: '8px 16px',
                border: 'none',
                background: 'none',
                borderBottom: activeTab === 'attachments' ? '2px solid var(--primary-600)' : 'none',
                fontWeight: activeTab === 'attachments' ? 600 : 400,
                color: activeTab === 'attachments' ? 'var(--primary-700)' : 'var(--neutral-600)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <span>Documents & Attachments</span>
              <span
                style={{
                  fontSize: '11px',
                  padding: '1px 6px',
                  borderRadius: '10px',
                  fontWeight: 'bold',
                  background: attachments.length > 0 ? '#eff6ff' : '#f1f5f9',
                  color: attachments.length > 0 ? '#1d4ed8' : '#64748b',
                  border: attachments.length > 0 ? '1px solid #bfdbfe' : '1px solid #e2e8f0'
                }}
              >
                {attachments.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('traceability')}
              style={{
                padding: '8px 16px',
                border: 'none',
                background: 'none',
                borderBottom: activeTab === 'traceability' ? '2px solid var(--primary-600)' : 'none',
                fontWeight: activeTab === 'traceability' ? 600 : 400,
                color: activeTab === 'traceability' ? 'var(--primary-700)' : 'var(--neutral-600)',
                cursor: 'pointer'
              }}
            >
              Traceability & References
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('work-orders')}
              style={{
                padding: '8px 16px',
                border: 'none',
                background: 'none',
                borderBottom: activeTab === 'work-orders' ? '2px solid var(--primary-600)' : 'none',
                fontWeight: activeTab === 'work-orders' ? 600 : 400,
                color: activeTab === 'work-orders' ? 'var(--primary-700)' : 'var(--neutral-600)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <span>Work Orders</span>
              <span
                style={{
                  fontSize: '11px',
                  padding: '1px 6px',
                  borderRadius: '10px',
                  fontWeight: 'bold',
                  background: workOrders.length > 0 ? '#ecfdf5' : '#f1f5f9',
                  color: workOrders.length > 0 ? '#047857' : '#64748b',
                  border: workOrders.length > 0 ? '1px solid #a7f3d0' : '1px solid #e2e8f0'
                }}
              >
                {workOrders.length}
              </span>
            </button>
          </div>

          {/* TAB 1: ORDER & COMMERCIAL DETAILS */}
          {activeTab === 'details' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>

              {/* Customer PO & Terms Card */}
              <div className="bg-white rounded-md border border-slate-200 shadow-sm p-4 md:p-5" style={{ padding: '14px', background: 'white' }}>
                <h4 style={{ margin: '0 0 10px 0', fontSize: '13px', color: 'var(--neutral-800)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  Customer PO & Delivery Terms
                </h4>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', fontSize: '12px' }}>
                  <div>
                    <div style={{ color: 'var(--neutral-500)' }}>Customer PO No</div>
                    <strong style={{ color: 'var(--neutral-900)' }} className="font-mono">
                      {salesOrder.customerPoNumber || 'N/A'}
                    </strong>
                  </div>
                  <div>
                    <div style={{ color: 'var(--neutral-500)' }}>Customer PO Date</div>
                    <strong>{salesOrder.customerPoDate ? new Date(salesOrder.customerPoDate).toLocaleDateString('en-GB') : 'N/A'}</strong>
                  </div>
                  <div>
                    <div style={{ color: 'var(--neutral-500)' }}>Expected Delivery Date</div>
                    <strong>{salesOrder.expectedDeliveryDate ? new Date(salesOrder.expectedDeliveryDate).toLocaleDateString('en-GB') : 'N/A'}</strong>
                  </div>
                  <div>
                    <div style={{ color: 'var(--neutral-500)' }}>Sales Person</div>
                    <strong style={{ color: 'var(--neutral-900)' }} className="font-mono">
                      {salesOrder.salesPerson?.employeeCode || salesOrder.salesPerson?.fullName || 'Unassigned'}
                    </strong>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginTop: '10px', fontSize: '12px', borderTop: '1px solid var(--neutral-100)', paddingTop: '10px' }}>
                  <div>
                    <span style={{ color: 'var(--neutral-500)' }}>Payment Terms: </span>
                    <span>{salesOrder.paymentTerms || 'Standard'}</span>
                  </div>
                  <div>
                    <span style={{ color: 'var(--neutral-500)' }}>Delivery Term: </span>
                    <span>{salesOrder.deliveryTerms || 'Standard'}</span>
                  </div>
                  <div>
                    <span style={{ color: 'var(--neutral-500)' }}>Lead Time: </span>
                    <span>{salesOrder.leadTimeTerms || '3–4 Weeks'}</span>
                  </div>
                  {salesOrder.modelTerms && (
                    <div>
                      <span style={{ color: 'var(--neutral-500)' }}>Model: </span>
                      <span>{salesOrder.modelTerms}</span>
                    </div>
                  )}
                </div>

                {salesOrder.remarks && (
                  <div style={{ marginTop: '8px', fontSize: '12px', color: 'var(--neutral-700)', background: 'var(--neutral-50)', padding: '6px 10px', borderRadius: '4px' }}>
                    <strong>Remarks: </strong> {salesOrder.remarks}
                  </div>
                )}
              </div>

              {/* Snapshotted Line Items Table */}
              <div className="bg-white rounded-md border border-slate-200 shadow-sm p-4 md:p-5" style={{ padding: '0', overflow: 'hidden' }}>
                <div style={{ padding: '12px 16px', background: 'var(--neutral-50)', borderBottom: '1px solid var(--neutral-200)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h4 style={{ margin: 0, fontSize: '13px', color: 'var(--neutral-800)', textTransform: 'uppercase' }}>
                    Sales Order Items (Snapshot)
                  </h4>
                  <span className="text-xs text-slate-500">
                    Total Quantity: <strong>{salesOrder.totalQuantity || 0}</strong>
                  </span>
                </div>

                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                  <thead>
                    <tr style={{ background: 'var(--neutral-100)', textTransform: 'uppercase', fontSize: '10.5px', color: 'var(--neutral-600)', textAlign: 'left' }}>
                      <th style={{ padding: '8px 12px' }}>#</th>
                      <th style={{ padding: '8px 12px' }}>Item / Description</th>
                      <th style={{ padding: '8px 12px', textAlign: 'right' }}>Qty</th>
                      <th style={{ padding: '8px 12px' }}>UOM</th>
                      <th style={{ padding: '8px 12px', textAlign: 'right' }}>Unit Price ({soCurrencySymbol})</th>
                      <th style={{ padding: '8px 12px', textAlign: 'right' }}>Line Total ({soCurrencySymbol})</th>
                      <th style={{ padding: '8px 12px', textAlign: 'center' }}>Drawing</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.length === 0 ? (
                      <tr>
                        <td colSpan={6} style={{ padding: '16px', textAlign: 'center', color: 'var(--neutral-500)' }}>
                          No line items attached to this Sales Order.
                        </td>
                      </tr>
                    ) : (
                      items.map((it, idx) => (
                        <tr key={it._id || idx} style={{ borderBottom: '1px solid var(--neutral-100)' }}>
                          <td style={{ padding: '8px 12px', color: 'var(--neutral-500)' }}>{idx + 1}</td>
                          <td style={{ padding: '8px 12px' }}>
                            <div style={{ fontWeight: 600, color: 'var(--neutral-900)' }}>
                              {it.description}
                            </div>
                            {it.item?.itemCode && (
                              <div style={{ fontSize: '11px', color: 'var(--neutral-500)' }} className="font-mono">
                                Code: {it.item.itemCode} {it.hsnCode ? `| HSN: ${it.hsnCode}` : ''}
                              </div>
                            )}
                            {Boolean((it.protectionGuardMoc && it.protectionGuardMoc !== 'NO Protection Grid') || it.guard?.hasGuard || it.dimensions?.guard?.hasGuard) && (
                              <div style={{ fontSize: '11px', color: '#1d4ed8' }} className="font-semibold flex items-center gap-1 mt-0.5">
                                {(() => {
                                  const g = (it.guard?.hasGuard || it.guard?.material) ? it.guard : (it.dimensions?.guard || it.guard || {});
                                  const mat = g.material === 'SS304' ? 'SS 304' : (g.material === 'Alu' ? 'Aluminum' : (g.material || 'SS 304'));
                                  const sides = g.sides ? (g.sides.toLowerCase().includes('both') ? 'Both Sides' : 'One Side') : 'One Side';
                                  const label = (it.protectionGuardMoc && it.protectionGuardMoc !== 'NO Protection Grid') ? it.protectionGuardMoc : `${mat} (${sides})`;
                                  return <span>Guard: {label}</span>;
                                })()}
                              </div>
                            )}
                          </td>
                          <td style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 600 }}>{it.quantity}</td>
                          <td style={{ padding: '8px 12px', color: 'var(--neutral-600)' }}>
                            {typeof it.uom === 'object' ? it.uom?.uomCode || it.uom?.uomName || it.uom?.unitSymbol || it.uom?.unitName : 'Units'}
                          </td>
                          <td style={{ padding: '8px 12px', textAlign: 'right' }}>
                            {soCurrencySymbol}{(it.unitPrice || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </td>
                          <td style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 700, color: 'var(--neutral-900)' }}>
                            {soCurrencySymbol}{(it.lineTotal || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </td>
                          <td style={{ padding: '8px 12px', textAlign: 'center' }}>
                            {checkDrawingEligible(it) ? (
                              <button
                                onClick={() => {
                                  setDrawingWorkspaceInitialItemId(it._id);
                                  setIsDrawingWorkspaceOpen(true);
                                }}
                                title="Open Engineering Drawing Workspace & Confirm Hole Details"
                                className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 px-2 py-1 rounded transition-colors"
                              >
                                <Printer size={13} className="text-blue-600" />
                                <span>{it.drawingSnapshot?.drawingCode || it.drawing?.drawingCode || 'Drawing Print'}</span>
                              </button>
                            ) : (
                              <span className="text-slate-400 text-xs">—</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Commercial Breakdown Card */}
              <div className="bg-white rounded-md border border-slate-200 shadow-sm p-4 md:p-5" style={{ padding: '16px', background: '#f8fafc', border: '1px solid var(--neutral-300)' }}>
                <h4 style={{ margin: '0 0 12px 0', fontSize: '13px', color: 'var(--neutral-800)', textTransform: 'uppercase', display: 'flex', justifyContent: 'space-between' }}>
                  <span>Commercial Summary (Historical Snapshot)</span>
                  <span style={{ fontSize: '11px', color: 'var(--neutral-500)', textTransform: 'none', fontWeight: 400 }}>
                    Currency: {soCurrencyCode}
                  </span>
                </h4>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', fontSize: '12.5px' }}>
                  <div style={{ background: 'white', padding: '8px 12px', borderRadius: '4px', border: '1px solid var(--neutral-200)' }}>
                    <span style={{ color: 'var(--neutral-500)', display: 'block', fontSize: '11px' }}>Subtotal</span>
                    <strong>{soCurrencySymbol}{(salesOrder.subtotal || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
                  </div>

                  <div style={{ background: 'white', padding: '8px 12px', borderRadius: '4px', border: '1px solid var(--neutral-200)' }}>
                    <span style={{ color: 'var(--neutral-500)', display: 'block', fontSize: '11px' }}>P&F Amount</span>
                    <strong>{soCurrencySymbol}{(salesOrder.pfAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
                  </div>

                  <div style={{ background: 'white', padding: '8px 12px', borderRadius: '4px', border: '1px solid var(--neutral-200)' }}>
                    <span style={{ color: 'var(--neutral-500)', display: 'block', fontSize: '11px' }}>Freight Amount</span>
                    <strong>{soCurrencySymbol}{(salesOrder.freightAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
                  </div>

                  <div style={{ background: 'white', padding: '8px 12px', borderRadius: '4px', border: '1px solid var(--neutral-200)' }}>
                    <span style={{ color: 'var(--neutral-500)', display: 'block', fontSize: '11px' }}>Discount Amount</span>
                    <strong>{soCurrencySymbol}{(salesOrder.discountAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
                  </div>

                  <div style={{ background: 'white', padding: '8px 12px', borderRadius: '4px', border: '1px solid var(--neutral-200)' }}>
                    <span style={{ color: 'var(--neutral-500)', display: 'block', fontSize: '11px' }}>Taxable Amount</span>
                    <strong>{soCurrencySymbol}{(salesOrder.taxableAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
                  </div>

                  <div style={{ background: 'white', padding: '8px 12px', borderRadius: '4px', border: '1px solid var(--neutral-200)', gridColumn: 'span 2' }}>
                    <span style={{ color: 'var(--neutral-500)', display: 'block', fontSize: '11px' }}>
                      Tax ({salesOrder.taxName || 'GST'} @ {salesOrder.taxRate || 0}%)
                    </span>
                    <strong>{soCurrencySymbol}{(salesOrder.taxAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
                  </div>

                  <div style={{ background: 'var(--success-50)', padding: '10px 14px', borderRadius: '4px', border: '1px solid var(--success-200)', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                    <span style={{ color: 'var(--success-800)', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase' }}>
                      Grand Total
                    </span>
                    <strong style={{ fontSize: '16px', color: 'var(--success-800)' }}>
                      {soCurrencySymbol}{(salesOrder.grandTotal || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </strong>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: WORK ORDERS TAB */}
          {activeTab === 'work-orders' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="flex justify-between items-center bg-slate-50 border border-slate-200 p-3 rounded-lg">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Wrench size={16} className="text-blue-600" />
                    Work Orders for Sales Order {salesOrder.salesOrderNo}
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Customer PO Reference: <strong className="text-slate-700">{salesOrder.customerPoNumber || 'N/A'}</strong>
                  </p>
                </div>
                {canCreateWO && salesOrder.status === 'confirmed' && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => setIsCreateWOOpen(true)}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                  >
                    <Wrench size={14} className="mr-1.5" /> Create Work Order
                  </Button>
                )}
              </div>

              {workOrders.length === 0 ? (
                <div className="py-12 px-4 text-center border-2 border-dashed border-slate-200 rounded-lg">
                  <Wrench size={32} className="mx-auto text-slate-300 mb-2" />
                  <div className="font-semibold text-slate-700 text-sm">No Work Orders Generated Yet</div>
                  <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1 mb-4">
                    Create a direct Work Order from this Sales Order and customer PO reference without needing a BOM.
                  </p>
                  {canCreateWO && salesOrder.status === 'confirmed' && (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => setIsCreateWOOpen(true)}
                      className="bg-emerald-600 hover:bg-emerald-700"
                    >
                      <Wrench size={14} className="mr-1.5" /> Create First Work Order
                    </Button>
                  )}
                </div>
              ) : (
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase font-bold text-[11px]">
                      <tr>
                        <th className="p-2.5">Work Order No</th>
                        <th className="p-2.5">Date</th>
                        <th className="p-2.5">Customer PO No</th>
                        <th className="p-2.5 text-center">Items</th>
                        <th className="p-2.5 text-center">Production Qty</th>
                        <th className="p-2.5 text-center">Status</th>
                        <th className="p-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {workOrders.map((wo) => {
                        const itemsCount = Array.isArray(wo.items) && wo.items.length > 0 ? wo.items.length : 1;
                        return (
                          <tr key={wo._id} className="hover:bg-slate-50 transition-colors">
                            <td className="p-2.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedWOId(wo._id);
                                  setIsWODetailOpen(true);
                                }}
                                className="font-mono font-bold text-blue-700 hover:underline flex items-center gap-1"
                              >
                                {wo.workOrderNo}
                              </button>
                            </td>
                            <td className="p-2.5 text-slate-600">
                              {new Date(wo.workOrderDate || wo.createdAt).toLocaleDateString('en-GB')}
                            </td>
                            <td className="p-2.5 font-semibold text-slate-800">
                              {wo.customerPoNumber || salesOrder.customerPoNumber || '—'}
                            </td>
                            <td className="p-2.5 text-center">
                              <span className="bg-slate-100 text-slate-700 font-semibold px-2 py-0.5 rounded text-[11px]">
                                {itemsCount} {itemsCount === 1 ? 'item' : 'items'}
                              </span>
                            </td>
                            <td className="p-2.5 text-center font-bold text-slate-900">
                              {wo.productionQuantity} Nos
                            </td>
                            <td className="p-2.5 text-center">
                              <StatusBadge status={wo.status} />
                            </td>
                            <td className="p-2.5 text-right whitespace-nowrap">
                              <div className="flex items-center justify-end gap-1.5">
                                <Button
                                  variant="ghost"
                                  size="xs"
                                  onClick={() => printWorkOrderPdf(wo._id, wo.workOrderNo)}
                                  title="Print Client-Format Work Order PDF"
                                  className="text-blue-700 hover:bg-blue-50"
                                >
                                  <Printer size={13} className="mr-1" /> Print PDF
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="xs"
                                  onClick={() => {
                                    setSelectedWOId(wo._id);
                                    setIsWODetailOpen(true);
                                  }}
                                  title="View Work Order Details"
                                >
                                  <Eye size={13} className="mr-1" /> View
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: DOCUMENTS & ATTACHMENTS */}
          {activeTab === 'attachments' && (
            <SalesOrderAttachmentsSection
              salesOrderId={salesOrderId}
              salesOrderNo={salesOrder.salesOrderNo}
              attachments={attachments}
              loading={attachmentsLoading}
              canEdit={canEdit && salesOrder.status !== 'cancelled'}
              currencySymbol={soCurrencySymbol}
              onRefresh={refreshAttachments}
            />
          )}

          {/* TAB 3: TRACEABILITY & REFERENCES */}
          {activeTab === 'traceability' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="bg-white rounded-md border border-slate-200 shadow-sm p-4 md:p-5">
                <h4 style={{ margin: '0 0 12px 0', fontSize: '14px', color: 'var(--neutral-800)' }}>
                  Document Flow & Origin Traceability
                </h4>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '14px' }}>
                  {/* Party Reference */}
                  <div style={{ border: '1px solid var(--neutral-200)', borderRadius: '6px', padding: '12px', background: 'white' }}>
                    <div style={{ fontSize: '11px', color: 'var(--neutral-500)', textTransform: 'uppercase', marginBottom: '4px' }}>
                      1. Party / Client Master
                    </div>
                    <div style={{ fontWeight: 700, color: 'var(--neutral-900)', fontSize: '14px' }}>
                      {references?.client?.companyName || salesOrder.client?.companyName || 'N/A'}
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--neutral-600)', marginTop: '4px' }} className="font-mono">
                      Code: {references?.client?.clientCode || salesOrder.client?.clientCode || '-'}
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--neutral-500)', marginTop: '4px' }}>
                      Contact: {references?.client?.contactPerson || '-'}
                    </div>
                    {(references?.client?.gstNumber || salesOrder.client?.gstNumber) && (
                      <div style={{ fontSize: '11.5px', color: 'var(--neutral-600)', marginTop: '3px' }} className="font-mono">
                        GSTIN: {references?.client?.gstNumber || salesOrder.client?.gstNumber}
                      </div>
                    )}
                    {(references?.client?.panNumber || salesOrder.client?.panNumber) && (
                      <div style={{ fontSize: '11.5px', color: 'var(--neutral-600)', marginTop: '2px' }} className="font-mono">
                        PAN: {references?.client?.panNumber || salesOrder.client?.panNumber}
                      </div>
                    )}
                  </div>

                  {/* Requirement Reference */}
                  <div style={{ border: '1px solid var(--neutral-200)', borderRadius: '6px', padding: '12px', background: 'white' }}>
                    <div style={{ fontSize: '11px', color: 'var(--neutral-500)', textTransform: 'uppercase', marginBottom: '4px' }}>
                      2. Source Requirement / Enquiry
                    </div>
                    <div style={{ fontWeight: 700, color: 'var(--primary-700)', fontSize: '14px' }} className="font-mono">
                      {references?.requirement?.requirementNo || salesOrder.requirement?.requirementNo || 'N/A'}
                    </div>
                    {references?.requirement?.status && (
                      <div style={{ marginTop: '6px' }}>
                        <StatusBadge status={references.requirement.status} />
                      </div>
                    )}
                  </div>

                  {/* Quotation Reference */}
                  <div style={{ border: '1px solid var(--neutral-200)', borderRadius: '6px', padding: '12px', background: 'white' }}>
                    <div style={{ fontSize: '11px', color: 'var(--neutral-500)', textTransform: 'uppercase', marginBottom: '4px' }}>
                      3. Source Quotation
                    </div>
                    <div style={{ fontWeight: 700, color: 'var(--primary-700)', fontSize: '14px' }} className="font-mono">
                      {references?.quotation?.quotationNo || salesOrder.quotation?.quotationNo || 'N/A'}
                    </div>
                    {references?.quotation?.status && (
                      <div style={{ marginTop: '6px' }}>
                        <StatusBadge status={references.quotation.status} />
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: WORK ORDERS TAB */}
          {activeTab === 'work-orders' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="flex justify-between items-center bg-slate-50 border border-slate-200 p-3 rounded-lg">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Wrench size={16} className="text-blue-600" />
                    Work Orders for Sales Order {salesOrder.salesOrderNo}
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Customer PO Reference: <strong className="text-slate-700">{salesOrder.customerPoNumber || 'N/A'}</strong>
                  </p>
                </div>
                {canCreateWO && salesOrder.status === 'confirmed' && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => setIsCreateWOOpen(true)}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                  >
                    <Wrench size={14} className="mr-1.5" /> Create Work Order
                  </Button>
                )}
              </div>

              {workOrders.length === 0 ? (
                <div className="py-12 px-4 text-center border-2 border-dashed border-slate-200 rounded-lg">
                  <Wrench size={32} className="mx-auto text-slate-300 mb-2" />
                  <div className="font-semibold text-slate-700 text-sm">No Work Orders Generated Yet</div>
                  <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1 mb-4">
                    Create a direct Work Order from this Sales Order and customer PO reference without needing a BOM.
                  </p>
                  {canCreateWO && salesOrder.status === 'confirmed' && (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => setIsCreateWOOpen(true)}
                      className="bg-emerald-600 hover:bg-emerald-700"
                    >
                      <Wrench size={14} className="mr-1.5" /> Create First Work Order
                    </Button>
                  )}
                </div>
              ) : (
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase font-bold text-[11px]">
                      <tr>
                        <th className="p-2.5">Work Order No</th>
                        <th className="p-2.5">Date</th>
                        <th className="p-2.5">Customer PO No</th>
                        <th className="p-2.5 text-center">Items</th>
                        <th className="p-2.5 text-center">Production Qty</th>
                        <th className="p-2.5 text-center">Status</th>
                        <th className="p-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {workOrders.map((wo) => {
                        const itemsCount = Array.isArray(wo.items) && wo.items.length > 0 ? wo.items.length : 1;
                        return (
                          <tr key={wo._id} className="hover:bg-slate-50 transition-colors">
                            <td className="p-2.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedWOId(wo._id);
                                  setIsWODetailOpen(true);
                                }}
                                className="font-mono font-bold text-blue-700 hover:underline flex items-center gap-1"
                              >
                                {wo.workOrderNo}
                              </button>
                            </td>
                            <td className="p-2.5 text-slate-600">
                              {new Date(wo.workOrderDate || wo.createdAt).toLocaleDateString('en-GB')}
                            </td>
                            <td className="p-2.5 font-semibold text-slate-800">
                              {wo.customerPoNumber || salesOrder.customerPoNumber || '—'}
                            </td>
                            <td className="p-2.5 text-center">
                              <span className="bg-slate-100 text-slate-700 font-semibold px-2 py-0.5 rounded text-[11px]">
                                {itemsCount} {itemsCount === 1 ? 'item' : 'items'}
                              </span>
                            </td>
                            <td className="p-2.5 text-center font-bold text-slate-900">
                              {wo.productionQuantity} Nos
                            </td>
                            <td className="p-2.5 text-center">
                              <StatusBadge status={wo.status} />
                            </td>
                            <td className="p-2.5 text-right whitespace-nowrap">
                              <div className="flex items-center justify-end gap-1.5">
                                <Button
                                  variant="ghost"
                                  size="xs"
                                  onClick={() => printWorkOrderPdf(wo._id, wo.workOrderNo)}
                                  title="Print Client-Format Work Order PDF"
                                  className="text-blue-700 hover:bg-blue-50"
                                >
                                  <Printer size={13} className="mr-1" /> Print PDF
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="xs"
                                  onClick={() => {
                                    setSelectedWOId(wo._id);
                                    setIsWODetailOpen(true);
                                  }}
                                  title="View Work Order Details"
                                >
                                  <Eye size={13} className="mr-1" /> View
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Footer Close */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '20px', paddingTop: '12px', borderTop: '1px solid var(--neutral-200)' }}>
            <Button variant="secondary" onClick={onClose}>
              Close
            </Button>
          </div>

          {/* Technical Drawing Selection & Generation Modal */}
          {isDrawingModalOpen && drawingTargetItem && (
            <TechnicalDrawingModal
              isOpen={isDrawingModalOpen}
              salesOrderId={salesOrderId}
              item={drawingTargetItem}
              onClose={() => {
                setIsDrawingModalOpen(false);
                setDrawingTargetItem(null);
                fetchDetails();
              }}
            />
          )}

          {/* Dedicated Engineering Drawing Printing Workspace */}
          {isDrawingWorkspaceOpen && (
            <SalesOrderDrawingWorkspaceModal
              isOpen={isDrawingWorkspaceOpen}
              salesOrderId={salesOrderId}
              initialItemId={drawingWorkspaceInitialItemId}
              onClose={() => {
                setIsDrawingWorkspaceOpen(false);
                setDrawingWorkspaceInitialItemId(null);
                fetchDetails();
              }}
            />
          )}

          {/* Direct Sales Order Work Order Create Modal */}
          {isCreateWOOpen && (
            <SalesOrderWorkOrderCreateModal
              isOpen={isCreateWOOpen}
              salesOrderId={salesOrderId}
              onClose={() => setIsCreateWOOpen(false)}
              onSuccess={() => {
                refetchWorkOrders();
              }}
            />
          )}

          {/* Work Order Detail Modal */}
          {isWODetailOpen && selectedWOId && (
            <WorkOrderDetailModal
              isOpen={isWODetailOpen}
              workOrderId={selectedWOId}
              onClose={() => {
                setIsWODetailOpen(false);
                setSelectedWOId(null);
                refetchWorkOrders();
              }}
              onWorkOrderUpdated={refetchWorkOrders}
            />
          )}
        </div>
      )}
    </Modal>
  );
};

export default SalesOrderDetailModal;
