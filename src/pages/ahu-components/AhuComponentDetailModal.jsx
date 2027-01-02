import React from 'react';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import StatusBadge from '../../components/ui/StatusBadge';
import { getDetailKindForComponentCode } from '../ahu/ahuConstants';
import { Edit } from 'lucide-react';

const DETAIL_KIND_LABELS = {
  BLOWER_DETAIL: 'Blower Technical Form (Make, Model, Static Pressure, Efficiency, Capacity)',
  MOTOR_DETAIL: 'Motor Technical Form (Make, Type, Rated Output, RPM, Supply Size)',
  ELECTRIC_HEATER_DETAIL: 'Electric Heater Technical Form (Type, Make, Size, MOC, Rating)',
  FILTER_DETAIL: 'Item Catalog Filter Reference (productType: FILTER)',
};

const formatDate = (value) => {
  if (!value) return '—';
  return new Date(value).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const AhuComponentDetailModal = ({ component, isOpen, onClose, onEdit, canEdit }) => {
  if (!isOpen || !component) return null;

  const detailKind = getDetailKindForComponentCode(component.componentCode);
  const detailStatusText = detailKind
    ? DETAIL_KIND_LABELS[detailKind]
    : 'Not configured in backend (component assignment only)';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Component Details — ${component.componentName}`}
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          {canEdit && (
            <Button
              variant="primary"
              icon={Edit}
              onClick={() => {
                onClose();
                onEdit(component);
              }}
            >
              Edit Component
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-md border border-slate-200">
          <div>
            <div className="text-[11px] text-slate-500 uppercase font-semibold">Component Code</div>
            <div className="font-mono text-sm font-bold text-blue-700 mt-0.5">
              {component.componentCode}
            </div>
          </div>

          <div>
            <div className="text-[11px] text-slate-500 uppercase font-semibold">Component Name</div>
            <div className="text-sm font-semibold text-slate-900 mt-0.5">
              {component.componentName}
            </div>
          </div>

          <div>
            <div className="text-[11px] text-slate-500 uppercase font-semibold mb-1">Status</div>
            <StatusBadge status={component.isActive ? 'active' : 'inactive'} />
          </div>

          <div>
            <div className="text-[11px] text-slate-500 uppercase font-semibold mb-1">
              Technical Schema
            </div>
            <span
              className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold border ${
                detailKind
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              {detailKind ? 'Configured' : 'Unavailable'}
            </span>
          </div>
        </div>

        <div>
          <div className="text-xs text-slate-500 font-semibold mb-1">Description</div>
          <div className="text-xs bg-white p-2.5 rounded border border-slate-200 text-slate-800 min-h-[44px]">
            {component.description || 'No description provided.'}
          </div>
        </div>

        <div>
          <div className="text-xs text-slate-500 font-semibold mb-1">Technical Detail Support</div>
          <div className="text-xs bg-slate-50 p-2.5 rounded border border-slate-200 text-slate-700">
            {detailStatusText}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs text-slate-500 pt-2 border-t border-slate-100">
          <div>
            <strong>Created:</strong> {formatDate(component.createdAt)}
          </div>
          <div>
            <strong>Updated:</strong> {formatDate(component.updatedAt)}
          </div>
        </div>
      </div>
    </Modal>
  );
};

export default AhuComponentDetailModal;
