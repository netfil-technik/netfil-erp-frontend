import React from 'react';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import StatusBadge from '../../components/ui/StatusBadge';
import { getTermTypeMeta, normalizeTermType } from './termConstants';
import { Calendar, User } from 'lucide-react';

const TermDetailModal = ({ isOpen, onClose, term, onEdit }) => {
  if (!isOpen || !term) return null;

  const normalizedType = normalizeTermType(term.termType);
  const meta = getTermTypeMeta(normalizedType);
  const TypeIcon = meta.icon;
  const isCurrentActive =
    term.isActive !== undefined ? term.isActive : term.status === 'active';

  const formatDateTime = (val) => {
    if (!val) return '—';
    return new Date(val).toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Term Details"
      size="md"
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          {onEdit && (
            <Button
              variant="primary"
              onClick={() => {
                onClose();
                onEdit(term);
              }}
            >
              Edit {meta.label}
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3 p-3.5 bg-slate-50 border border-slate-200/80 rounded-xl">
          <div className="flex items-start gap-3 min-w-0">
            <div className={`p-2 rounded-lg shrink-0 ${meta.pillIconClass}`}>
              <TypeIcon size={18} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium border ${meta.badgeClass}`}
                >
                  {meta.label}
                </span>
                {term.termCode && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-mono font-bold bg-slate-100 text-slate-800 border border-slate-300">
                    Code: {term.termCode}
                  </span>
                )}
                <StatusBadge status={isCurrentActive ? 'active' : 'inactive'} />
              </div>
              <h3 className="text-sm font-bold text-slate-900 mt-1.5 break-words">
                {term.termName}
              </h3>
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Description / Terms Clause
          </label>
          <div className="rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-700 whitespace-pre-wrap min-h-[72px]">
            {term.description ? (
              term.description
            ) : (
              <span className="text-slate-400 italic">No description provided.</span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-xs">
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/70">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 font-medium mb-1">
              <User size={12} />
              <span>Created By</span>
            </div>
            <div className="font-medium text-slate-800">
              {term.createdBy?.employee?.employeeCode || term.createdBy?.employeeCode || '—'}
            </div>
            <div className="flex items-center gap-1 text-[11px] text-slate-500 mt-1">
              <Calendar size={11} />
              <span>{formatDateTime(term.createdAt)}</span>
            </div>
          </div>

          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/70">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 font-medium mb-1">
              <User size={12} />
              <span>Last Updated By</span>
            </div>
            <div className="font-medium text-slate-800">
              {term.updatedBy?.employee?.employeeCode || term.updatedBy?.employeeCode || '—'}
            </div>
            <div className="flex items-center gap-1 text-[11px] text-slate-500 mt-1">
              <Calendar size={11} />
              <span>{formatDateTime(term.updatedAt)}</span>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
};

export default TermDetailModal;
