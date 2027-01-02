import React, { useState, useEffect } from 'react';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import Alert from '../../components/ui/Alert';
import { FormField, Input, Textarea } from '../../components/ui/FormField';
import {
  useReleaseWorkOrderMutation,
  useStartWorkOrderMutation,
  useCompleteWorkOrderMutation,
  useCancelWorkOrderMutation
} from '../../features/workOrders/workOrdersApi';

const WorkOrderActionModal = ({ isOpen, actionType, workOrder, onClose, onSuccess }) => {
  const [remarks, setRemarks] = useState('');
  const [serialMap, setSerialMap] = useState({});
  const [error, setError] = useState('');

  const [releaseWorkOrder, { isLoading: releasing }] = useReleaseWorkOrderMutation();
  const [startWorkOrder, { isLoading: starting }] = useStartWorkOrderMutation();
  const [completeWorkOrder, { isLoading: completing }] = useCompleteWorkOrderMutation();
  const [cancelWorkOrder, { isLoading: cancelling }] = useCancelWorkOrderMutation();

  const loading = releasing || starting || completing || cancelling;

  useEffect(() => {
    if (!isOpen || !actionType) return;
    setError('');
    setRemarks('');
    if (actionType === 'COMPLETE' && Array.isArray(workOrder?.items)) {
      const init = {};
      workOrder.items.forEach((it) => {
        if (it?._id) {
          init[String(it._id)] = Array.isArray(it.serialNumbers) ? it.serialNumbers.join(', ') : '';
        }
      });
      setSerialMap(init);
    } else {
      setSerialMap({});
    }
  }, [isOpen, actionType, workOrder]);

  const getModalConfig = () => {
    switch (actionType) {
      case 'RELEASE':
        return {
          title: `Release Work Order ${workOrder?.workOrderNo || ''}`,
          submitText: 'Release Work Order',
          variant: 'primary',
          confirmMsg: 'Release this Work Order to the production shop floor?'
        };
      case 'START':
        return {
          title: `Start Work Order ${workOrder?.workOrderNo || ''}`,
          submitText: 'Start Production',
          variant: 'primary',
          confirmMsg: 'Start physical production on this Work Order?'
        };
      case 'COMPLETE':
        return {
          title: `Complete Work Order ${workOrder?.workOrderNo || ''}`,
          submitText: 'Complete Work Order',
          variant: 'primary',
          confirmMsg: 'Mark this Work Order as COMPLETED?'
        };
      case 'CANCEL':
        return {
          title: `Cancel Work Order ${workOrder?.workOrderNo || ''}`,
          submitText: 'Confirm Cancellation',
          variant: 'danger',
          confirmMsg: 'Are you sure you want to cancel this Work Order?'
        };
      default:
        return {
          title: 'Work Order Action',
          submitText: 'Submit',
          variant: 'primary',
          confirmMsg: ''
        };
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!workOrder?._id) return;
    setError('');

    try {
      let res;
      if (actionType === 'RELEASE') {
        res = await releaseWorkOrder({ id: workOrder._id, data: { remarks } }).unwrap();
      } else if (actionType === 'START') {
        res = await startWorkOrder({ id: workOrder._id, data: { remarks } }).unwrap();
      } else if (actionType === 'COMPLETE') {
        const itemSerialNumbers = Object.entries(serialMap)
          .filter(([, val]) => String(val || '').trim() !== '')
          .map(([workOrderItemId, val]) => ({
            workOrderItemId,
            serialNumbers: String(val)
              .split(/[\n,;]+/)
              .map((s) => s.trim())
              .filter(Boolean),
          }));
        res = await completeWorkOrder({
          id: workOrder._id,
          data: { remarks, ...(itemSerialNumbers.length > 0 ? { itemSerialNumbers } : {}) },
        }).unwrap();
      } else if (actionType === 'CANCEL') {
        res = await cancelWorkOrder({ id: workOrder._id, data: { remarks } }).unwrap();
      }

      if (res && (res.success || res.workOrder || res.message)) {
        onSuccess(res.workOrder || res.message || res);
      } else {
        setError(res?.message || 'Failed to complete action');
      }
    } catch (err) {
      console.error('Work Order action error:', err);
      setError(err.data?.message || err.message || 'Error processing request');
    }
  };

  const config = getModalConfig();

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={config.title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button variant={config.variant} onClick={handleSubmit} disabled={loading}>
            {loading ? 'Processing...' : config.submitText}
          </Button>
        </>
      }
    >
      {error && <Alert type="error" message={error} onClose={() => setError('')} />}

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <p style={{ fontSize: '13.5px', color: 'var(--neutral-700)' }}>{config.confirmMsg}</p>

        {actionType === 'COMPLETE' && Array.isArray(workOrder?.items) && workOrder.items.length > 0 && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
            <div className="text-xs font-semibold text-slate-800">
              Item Serial Numbers (Optional — used for Certificate traceability)
            </div>
            {workOrder.items.map((it, idx) => (
              <FormField
                key={it._id || idx}
                label={`${it.itemName || it.description || `Item ${idx + 1}`} (Qty: ${it.productionQuantity})`}
              >
                <Input
                  value={serialMap[String(it._id)] || ''}
                  onChange={(e) =>
                    setSerialMap((prev) => ({ ...prev, [String(it._id)]: e.target.value }))
                  }
                  placeholder="Comma-separated Sr. Nos. (e.g. SN-001, SN-002)"
                  disabled={loading}
                />
              </FormField>
            ))}
          </div>
        )}

        <FormField label="Remarks / Action Comments">
          <Textarea
            rows={3}
            placeholder="Add action notes or shop floor comments..."
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            disabled={loading}
          />
        </FormField>
      </form>
    </Modal>
  );
};

export default WorkOrderActionModal;
