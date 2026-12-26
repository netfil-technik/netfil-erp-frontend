import React, { useState, useEffect, useMemo } from 'react';
import PageHeader from '../../components/ui/PageHeader';
import DataTable from '../../components/ui/DataTable';
import Button from '../../components/ui/Button';
import StatusBadge from '../../components/ui/StatusBadge';
import Alert from '../../components/ui/Alert';
import { Input, Select } from '../../components/ui/FormField';
import {
  useGetCoilQcQueueQuery,
  useStartCoilQcInspectionMutation,
} from '../../features/certificates/certificatesApi';
import {
  CERTIFICATE_TYPE_BY_CODE,
  formatCertDateDisplay,
  getCoilWorkflowBadgeMeta,
} from '../../constants/certificateTypes';
import { useAuth } from '../../context/AuthContext';
import CoilQcInspectionModal from './CoilQcInspectionModal';
import {
  ClipboardCheck,
  Eye,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
} from 'lucide-react';

const QC_CATEGORIES = [
  { code: 'COIL_TEST_CERTIFICATE', label: 'Coil Inspection' },
  { code: 'PRE_TEST', label: 'Pre-Test Inspection' },
  { code: 'PAO_LEAK_TEST', label: 'PAO Leak Test Inspection' },
];

const CoilQcInspectionList = ({ initialType = 'COIL_TEST_CERTIFICATE' }) => {
  const { hasPermission } = useAuth();
  const canInspect = hasPermission(['QC_CERTIFICATE_INSPECT', 'QC_COIL_INSPECTION_INSPECT']);

  const [activeCategory, setActiveCategory] = useState(initialType || 'COIL_TEST_CERTIFICATE');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [resultFilter, setResultFilter] = useState('ALL');
  const [workOrderNo, setWorkOrderNo] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [actionAlert, setActionAlert] = useState(null);
  const [activeRequestId, setActiveRequestId] = useState(null);
  const [startingId, setStartingId] = useState(null);

  useEffect(() => {
    if (initialType) {
      setActiveCategory(initialType);
      setPage(1);
    }
  }, [initialType]);

  const [debouncedFilters, setDebouncedFilters] = useState({ workOrderNo: '', search: '' });
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedFilters({ workOrderNo: workOrderNo.trim(), search: search.trim() });
    }, 300);
    return () => clearTimeout(t);
  }, [workOrderNo, search]);

  const queryParams = useMemo(() => {
    const p = { certificateType: activeCategory, page, limit };
    if (statusFilter !== 'ALL') p.status = statusFilter;
    if (resultFilter !== 'ALL') p.overallQcResult = resultFilter;
    if (debouncedFilters.workOrderNo) p.workOrderNo = debouncedFilters.workOrderNo;
    if (debouncedFilters.search) p.search = debouncedFilters.search;
    return p;
  }, [activeCategory, statusFilter, resultFilter, debouncedFilters, page, limit]);

  const { data, isLoading, isFetching, error, refetch } = useGetCoilQcQueueQuery(queryParams);
  const [startInspection] = useStartCoilQcInspectionMutation();

  const requests = data?.requests || [];
  const summary = data?.summary || {};
  const byType = data?.byType || {};
  const total = data?.total || 0;
  const totalPages = data?.totalPages || 0;

  const handleReset = () => {
    setStatusFilter('ALL');
    setResultFilter('ALL');
    setWorkOrderNo('');
    setSearch('');
    setDebouncedFilters({ workOrderNo: '', search: '' });
    setPage(1);
  };

  const handleQuickStart = async (row) => {
    if (!row?._id || startingId === row._id) return;
    setStartingId(row._id);
    setActionAlert(null);
    try {
      await startInspection({ requestId: row._id, workOrderId: row.workOrder }).unwrap();
      setActiveRequestId(row._id);
    } catch (err) {
      setActionAlert({
        type: 'danger',
        message: err?.data?.message || err?.message || 'Unable to start QC inspection.',
      });
    } finally {
      setStartingId(null);
    }
  };

  const columns = useMemo(() => [
    {
      key: 'workOrderNo',
      header: 'Work Order / Request',
      render: (val, row) => (
        <div>
          <div className="font-mono font-bold text-slate-900">{val}</div>
          <div className="text-[11px] font-mono text-blue-700">{row.requestNumber}</div>
        </div>
      ),
    },
    {
      key: 'customerName',
      header: 'Customer',
      render: (val, row) => (
        <div>
          <div className="font-semibold text-slate-900">{val || '—'}</div>
          {row.customerCode && <div className="text-[11px] text-slate-500 font-mono">{row.customerCode}</div>}
        </div>
      ),
    },
    {
      key: 'itemIdent',
      header: activeCategory === 'COIL_TEST_CERTIFICATE' ? 'AHU & Coil Identification' : 'Filter Item / Spec',
      render: (_, row) => {
        const src = row.sourceSnapshot || {};
        if (row.certificateType === 'COIL_TEST_CERTIFICATE') {
          return (
            <div>
              <div className="font-semibold text-slate-900">{src.ahuName || src.itemName || '—'}</div>
              <div className="text-[11px] text-blue-700 font-medium">
                {src.coilDescription || row.coilTypeCode || '—'}
                {src.coilSizeMm ? ` • ${src.coilSizeMm}` : ''}
              </div>
            </div>
          );
        }
        return (
          <div>
            <div className="font-semibold text-slate-900">{src.itemName || '—'}</div>
            <div className="text-[11px] text-slate-500 font-mono">
              {[src.filterGradeCode || src.euGrade, src.partCode, src.size].filter(Boolean).join(' • ') || '—'}
            </div>
          </div>
        );
      },
    },
    {
      key: 'certificateType',
      header: 'Certificate & Unit Ref',
      render: (val, row) => {
        const meta = CERTIFICATE_TYPE_BY_CODE.get(val);
        return (
          <div>
            <div className="font-semibold text-slate-800">{meta?.label || val}</div>
            <div className="text-[11px] font-mono text-slate-500">
              {row.sourceUnitRef ? `Unit: ${row.sourceUnitRef}` : `Qty: ${row.quantity} ${row.uomCode || 'Nos'}`}
            </div>
          </div>
        );
      },
    },
    {
      key: 'specSubmitted',
      header: 'Submitted By / Date',
      render: (_, row) => (
        <div className="text-xs">
          <div className="font-medium text-slate-800">
            {row.specSubmittedBy?.fullName || row.specSubmittedBy?.username || '—'}
          </div>
          <div className="text-[11px] text-slate-500">
            {row.specSubmittedAt ? formatCertDateDisplay(row.specSubmittedAt) : '—'}
          </div>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'QC Status',
      render: (val, row) => {
        const meta = getCoilWorkflowBadgeMeta(val, row.qcResults?.overallQcResult);
        const res = row.qcResults?.overallQcResult;
        return (
          <div className="space-y-1">
            <StatusBadge status={meta.status} label={meta.label} />
            {res && res !== 'PENDING' && (
              <div>
                <StatusBadge
                  status={res === 'PASSED' ? 'active' : 'rejected'}
                  label={`Outcome: ${res}`}
                />
              </div>
            )}
          </div>
        );
      },
    },
    {
      key: 'actions',
      header: 'Action',
      align: 'right',
      render: (_, row) => (
        <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
          {canInspect && row.status === 'PENDING_QC' && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => handleQuickStart(row)}
              loading={startingId === row._id}
            >
              <Play size={12} className="mr-1" /> Start Inspection
            </Button>
          )}
          {canInspect && row.status === 'QC_IN_PROGRESS' && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => setActiveRequestId(row._id)}
            >
              <ClipboardCheck size={12} className="mr-1" /> Enter QC Results
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setActiveRequestId(row._id)}
          >
            <Eye size={12} className="mr-1" /> View
          </Button>
        </div>
      ),
    },
  ], [activeCategory, canInspect, startingId]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Quality Control — Certificate Inspections"
        subtitle="Independent QC measurement workbench for Coil Test, Pre-Test, and PAO Leak Test inspection requests"
        actions={
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw size={14} className={`mr-1.5 ${isFetching ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        }
      />

      {/* Category Tabs */}
      <div className="flex flex-wrap items-center gap-2 bg-white border border-slate-200 rounded-xl p-2">
        {QC_CATEGORIES.map((cat) => {
          const isActive = activeCategory === cat.code;
          const activeQueueCount = byType[cat.code] ?? 0;
          return (
            <button
              key={cat.code}
              type="button"
              onClick={() => {
                setActiveCategory(cat.code);
                setPage(1);
              }}
              className={`px-3 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center gap-2 cursor-pointer ${
                isActive
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <ShieldCheck size={14} />
              <span>{cat.label}</span>
              <span
                className={`text-[10.5px] px-1.5 py-0.2 rounded-full font-bold ${
                  isActive ? 'bg-blue-500 text-white' : 'bg-slate-200 text-slate-700'
                }`}
              >
                {activeQueueCount}
              </span>
            </button>
          );
        })}
      </div>

      {/* QC Dashboard Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl px-3.5 py-2.5">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Pending QC</div>
          <div className="text-lg font-bold text-amber-700 mt-0.5">{summary.pendingQc ?? 0}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-3.5 py-2.5">
          <div className="text-[11px] font-semibold uppercase text-slate-500">In Progress</div>
          <div className="text-lg font-bold text-blue-700 mt-0.5">{summary.inProgress ?? 0}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-3.5 py-2.5">
          <div className="text-[11px] font-semibold uppercase text-slate-500">QC Submitted</div>
          <div className="text-lg font-bold text-emerald-700 mt-0.5">{summary.submitted ?? 0}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-3.5 py-2.5">
          <div className="text-[11px] font-semibold uppercase text-slate-500">QC Failed</div>
          <div className="text-lg font-bold text-red-600 mt-0.5">{summary.failedCount ?? 0}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-3.5 py-2.5">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Returned for Correction</div>
          <div className="text-lg font-bold text-slate-700 mt-0.5">{summary.returnedCount ?? 0}</div>
        </div>
      </div>

      {actionAlert && (
        <Alert type={actionAlert.type} message={actionAlert.message} onClose={() => setActionAlert(null)} />
      )}

      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-center">
          <Select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
          >
            <option value="ALL">All QC Statuses</option>
            <option value="PENDING_QC">Pending QC</option>
            <option value="QC_IN_PROGRESS">In Progress</option>
            <option value="QC_SUBMITTED">QC Submitted</option>
            <option value="RETURNED_FOR_CORRECTION">Returned for Correction</option>
            <option value="FAILED">Failed Only</option>
          </Select>

          <Select
            value={resultFilter}
            onChange={(e) => { setResultFilter(e.target.value); setPage(1); }}
          >
            <option value="ALL">All Outcomes</option>
            <option value="PENDING">Pending Outcome</option>
            <option value="PASSED">Passed</option>
            <option value="FAILED">Failed</option>
          </Select>

          <Input
            value={workOrderNo}
            onChange={(e) => { setWorkOrderNo(e.target.value); setPage(1); }}
            placeholder="Work Order No..."
          />

          <div className="relative">
            <Search size={14} className="absolute left-2.5 top-2.5 text-slate-400 pointer-events-none" />
            <Input
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Client / Item / Coil / Unit..."
              className="pl-8"
            />
          </div>

          <div className="flex justify-end">
            <Button variant="secondary" size="sm" onClick={handleReset}>
              <RotateCcw size={13} className="mr-1" /> Reset Filters
            </Button>
          </div>
        </div>
      </div>

      {/* Table */}
      <DataTable
        columns={columns}
        data={requests}
        loading={isLoading}
        fetching={isFetching}
        error={error && !error?.isCancelled ? (error?.data?.message || error?.message || 'Failed to load QC inspection queue') : ''}
        onRetry={refetch}
        keyField="_id"
        emptyTitle="No QC inspection requests in this category"
        emptyDescription="Requests sent to QC by the Certificate Team appear here for inspection."
        pagination={{
          currentPage: page,
          pageSize: limit,
          totalRecords: total,
          totalPages,
          onPageChange: setPage,
        }}
      />

      {Boolean(activeRequestId) && (
        <CoilQcInspectionModal
          isOpen={Boolean(activeRequestId)}
          onClose={() => setActiveRequestId(null)}
          requestId={activeRequestId}
          onSuccess={(updatedReq, msg) => {
            setActionAlert({ type: 'success', message: msg || 'QC inspection updated.' });
            refetch();
          }}
        />
      )}
    </div>
  );
};

export default CoilQcInspectionList;
