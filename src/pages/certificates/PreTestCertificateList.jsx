import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import PageHeader from '../../components/ui/PageHeader';
import DataTable from '../../components/ui/DataTable';
import Button from '../../components/ui/Button';
import StatusBadge from '../../components/ui/StatusBadge';
import Alert from '../../components/ui/Alert';
import { Input, Select } from '../../components/ui/FormField';
import { useGetEligibleCertificateItemsQuery } from '../../features/certificates/certificatesApi';
import { CERTIFICATE_TYPES, formatCertDateDisplay, getCoilWorkflowBadgeMeta } from '../../constants/certificateTypes';
import { downloadCertificatePdf } from '../../services/certificateService';
import { useAuth } from '../../context/AuthContext';
import PreTestCertificateModal from './PreTestCertificateModal';
import CertificateDetailModal from './CertificateDetailModal';
import {
  Award,
  Download,
  Eye,
  FilePlus2,
  RefreshCw,
  RotateCcw,
  Search,
} from 'lucide-react';

const PreTestCertificateList = () => {
  const { hasPermission } = useAuth();
  const canGenerate = hasPermission('CERTIFICATE_CREATE');

  // Filter states
  const [workOrderNo, setWorkOrderNo] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [search, setSearch] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [certificateStatus, setCertificateStatus] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [includeNonEligible, setIncludeNonEligible] = useState('true');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);

  const [actionAlert, setActionAlert] = useState(null);
  const [downloadingCertId, setDownloadingCertId] = useState(null);
  const [debouncedTextFilters, setDebouncedTextFilters] = useState({
    workOrderNo: '',
    customerName: '',
    search: '',
    serialNumber: '',
  });

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedTextFilters({
        workOrderNo: workOrderNo.trim(),
        customerName: customerName.trim(),
        search: search.trim(),
        serialNumber: serialNumber.trim(),
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [workOrderNo, customerName, search, serialNumber]);

  // Modals
  const [generateTarget, setGenerateTarget] = useState(null);
  const [reissueTarget, setReissueTarget] = useState(null);
  const [viewCertificateId, setViewCertificateId] = useState(null);

  const queryParams = useMemo(() => {
    const p = {
      certificateType: 'PRE_TEST',
      includeNonEligible,
      page,
      limit,
    };
    if (debouncedTextFilters.workOrderNo) p.workOrderNo = debouncedTextFilters.workOrderNo;
    if (debouncedTextFilters.customerName) p.customerName = debouncedTextFilters.customerName;
    if (debouncedTextFilters.search) p.search = debouncedTextFilters.search;
    if (debouncedTextFilters.serialNumber) p.serialNumber = debouncedTextFilters.serialNumber;
    if (certificateStatus !== 'all') p.certificateStatus = certificateStatus;
    if (fromDate) p.fromDate = fromDate;
    if (toDate) p.toDate = toDate;
    return p;
  }, [
    debouncedTextFilters,
    certificateStatus,
    fromDate,
    toDate,
    includeNonEligible,
    page,
    limit,
  ]);

  const {
    data,
    isLoading,
    isFetching,
    error,
    refetch,
  } = useGetEligibleCertificateItemsQuery(queryParams);

  const items = data?.items || [];
  const summary = data?.summary || {};
  const total = data?.total || 0;
  const totalPages = data?.totalPages || 0;

  const handleResetFilters = () => {
    setWorkOrderNo('');
    setCustomerName('');
    setSearch('');
    setSerialNumber('');
    setDebouncedTextFilters({
      workOrderNo: '',
      customerName: '',
      search: '',
      serialNumber: '',
    });
    setCertificateStatus('all');
    setFromDate('');
    setToDate('');
    setIncludeNonEligible('true');
    setPage(1);
  };

  const handleDownloadPdf = async (cert) => {
    if (!cert?._id || downloadingCertId === cert._id) return;
    setDownloadingCertId(cert._id);
    try {
      await downloadCertificatePdf(cert._id, cert.certificateNumber);
    } catch (err) {
      setActionAlert({
        type: 'danger',
        message: err?.userMessage || 'Failed to download Certificate PDF',
      });
    } finally {
      setDownloadingCertId((prev) => (prev === cert._id ? null : prev));
    }
  };

  const columns = useMemo(() => [
    {
      key: 'workOrderNo',
      header: 'Work Order No.',
      render: (val, row) => (
        <div>
          <div className="font-mono font-bold text-slate-900">{val}</div>
          <div className="text-[11px] text-slate-500">
            {row.completedAt ? formatCertDateDisplay(row.completedAt) : 'Completed'}
          </div>
        </div>
      ),
    },
    {
      key: 'customerName',
      header: 'Customer',
      render: (val, row) => (
        <div>
          <div className="font-semibold text-slate-900">{val || '—'}</div>
          {row.customerCode && (
            <div className="text-[11px] text-slate-500 font-mono">{row.customerCode}</div>
          )}
        </div>
      ),
    },
    {
      key: 'poNumber',
      header: 'PO No.',
      render: (val) => <span className="font-mono text-slate-700">{val || '—'}</span>,
    },
    {
      key: 'itemName',
      header: 'Item Name',
      render: (val, row) => (
        <div>
          <div className="font-semibold text-slate-900">{val || '—'}</div>
          <div className="text-[11px] text-slate-500">
            {row.isAhuAssignedFilter
              ? `AHU Filter${row.ahuName ? ` • ${row.ahuName}` : ''}`
              : (row.itemCategory || row.applicability?.productType || 'Item')}
            {row.euGrade ? ` • ${row.euGrade}` : ''}
          </div>
        </div>
      ),
    },
    {
      key: 'partCode',
      header: 'Part Code',
      render: (val) => <span className="font-mono text-slate-700">{val || '—'}</span>,
    },
    {
      key: 'size',
      header: 'Size',
      render: (val) => <span className="font-mono text-slate-700">{val || '—'}</span>,
    },
    {
      key: 'serialNumbers',
      header: 'Serial No.',
      render: (vals, row) => {
        if (row.activeCertificates?.length > 0) {
          return (
            <div className="space-y-0.5">
              {row.activeCertificates.map((c) => (
                <div key={c._id || c.serialNumber} className="font-mono text-[11px]">
                  <span className="font-bold text-slate-900">{c.serialNumber}</span>
                  {c.certificateNumber && (
                    <span className="ml-1.5 text-[10px] text-blue-700">({c.certificateNumber})</span>
                  )}
                </div>
              ))}
              {row.isSerialized && row.availableSourceUnits?.length > 0 && (
                <div className="text-[10.5px] text-amber-700">
                  {row.availableSourceUnits.length} unit(s) pending
                </div>
              )}
            </div>
          );
        }
        if (row.isSerialized) {
          return (
            <div className="space-y-0.5">
              <div className="text-[10.5px] font-mono text-slate-600">
                Auto on Save ({row.serialPreviewFormat || 'MMYY/000001'})
              </div>
              <div className="text-[10px] text-slate-500">
                Units: {row.serialStatuses.map((s) => s.sourceUnitRef).join(', ')}
              </div>
            </div>
          );
        }
        return row.isEligible
          ? <span className="font-mono text-[10.5px] text-slate-500">Auto ({row.serialPreviewFormat || 'MMYY/000001'})</span>
          : <span className="text-slate-400 text-[11px]">—</span>;
      },
    },
    {
      key: 'quantity',
      header: 'Quantity',
      align: 'right',
      render: (val, row) => (
        <span className="font-semibold text-slate-800">
          {val} {row.uomCode || 'Nos'}
        </span>
      ),
    },
    {
      key: 'certificateStatus',
      header: 'Workflow / QC Status',
      render: (val, row) => {
        const wf = row.inspectionWorkflow || row.coilWorkflow;
        if (!row.isEligible) {
          return (
            <div className="space-y-1">
              <StatusBadge status="NOT_APPLICABLE" label="Not Applicable" />
              {row.applicableCertificateName && row.applicableCertificateName !== 'Not Applicable' && (
                <div className="text-[10.5px] text-slate-500">
                  Requires {row.applicableCertificateName}
                </div>
              )}
            </div>
          );
        }
        if (val === 'GENERATED') {
          return (
            <div className="space-y-1">
              <StatusBadge status="GENERATED" label="Generated" />
              {row.activeCertificate?.certificateNumber && (
                <div className="font-mono text-[11px] text-blue-700 font-semibold">
                  {row.activeCertificate.certificateNumber}
                </div>
              )}
              {wf?.qcSubmittedByName && (
                <div className="text-[10.5px] text-slate-500">
                  QC: {wf.qcSubmittedByName} ({wf.qcSubmittedAt ? formatCertDateDisplay(wf.qcSubmittedAt) : '—'})
                </div>
              )}
            </div>
          );
        }
        const wfMeta = wf
          ? getCoilWorkflowBadgeMeta(wf.status, wf.overallQcResult)
          : { status: val === 'PARTIAL' ? 'in_progress' : 'draft', label: val === 'PARTIAL' ? 'Partial' : 'Spec Not Started' };
        return (
          <div className="space-y-1">
            <StatusBadge status={wfMeta.status} label={wfMeta.label} />
            {wf?.requestNumber && (
              <div className="font-mono text-[10px] text-slate-600">{wf.requestNumber}</div>
            )}
            {wf?.overallQcResult && wf.overallQcResult !== 'PENDING' && (
              <StatusBadge
                status={wf.overallQcResult === 'PASSED' ? 'active' : 'rejected'}
                label={`QC: ${wf.overallQcResult}`}
              />
            )}
            {wf?.qcSubmittedByName && (
              <div className="text-[10.5px] text-slate-500">
                QC: {wf.qcSubmittedByName} • {wf.qcSubmittedAt ? formatCertDateDisplay(wf.qcSubmittedAt) : ''}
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
      render: (_, row) => {
        const primaryCert = row.activeCertificate;
        const wf = row.inspectionWorkflow || row.coilWorkflow;
        const openWorkflowModal = () => {
          setReissueTarget(null);
          setGenerateTarget({
            workOrderId: row.workOrderId,
            workOrderItemId: row.workOrderItemId,
            ...(row.ahuComponentAssignmentId ? { ahuComponentAssignmentId: row.ahuComponentAssignmentId } : {}),
            ...(row.componentCode ? { componentCode: row.componentCode } : {}),
          });
        };
        const isReadyToGen = Boolean(
          row.canGenerate && wf?.status === 'READY_FOR_CERTIFICATE' && wf?.overallQcResult === 'PASSED'
        );
        const needsSpec = Boolean(
          row.canPrepareSpec
            || (row.isEligible && !primaryCert && (!wf || ['DRAFT', 'RETURNED_FOR_CORRECTION'].includes(wf.status)))
        );
        const hasReview = Boolean(
          row.isEligible && wf && ['PENDING_QC', 'QC_IN_PROGRESS', 'QC_SUBMITTED'].includes(wf.status)
        );

        return (
          <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
            {canGenerate && needsSpec && (
              <Button variant="primary" size="sm" onClick={openWorkflowModal}>
                <FilePlus2 size={13} className="mr-1" />
                {wf?.status === 'RETURNED_FOR_CORRECTION'
                  ? 'Revise & Send to QC'
                  : wf?.status === 'DRAFT'
                    ? 'Continue Spec / Send QC'
                    : 'Prepare Spec / Send to QC'}
              </Button>
            )}
            {hasReview && (
              <Button variant="outline" size="sm" onClick={openWorkflowModal}>
                <Eye size={13} className="mr-1" />
                {wf?.overallQcResult === 'FAILED' ? 'View QC Results (FAILED)' : 'View Status'}
              </Button>
            )}
            {canGenerate && isReadyToGen && (
              <Button variant="primary" size="sm" onClick={openWorkflowModal}>
                <FilePlus2 size={13} className="mr-1" />
                {row.certificateStatus === 'PARTIAL' ? 'Next Serial' : 'Generate Certificate'}
              </Button>
            )}
            {primaryCert && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setViewCertificateId(primaryCert._id)}
                  title={`View ${primaryCert.certificateNumber}`}
                >
                  <Eye size={13} className="mr-1" /> View
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleDownloadPdf(primaryCert)}
                  disabled={downloadingCertId === primaryCert._id}
                  title={`Download ${primaryCert.certificateNumber} PDF`}
                >
                  <Download size={13} className="mr-1" />
                  {downloadingCertId === primaryCert._id ? 'Loading...' : 'PDF'}
                </Button>
              </>
            )}
            {!row.isEligible && (
              <span className="text-[11px] text-slate-400 px-1.5">Not Applicable</span>
            )}
          </div>
        );
      },
    },
  ], [canGenerate, downloadingCertId]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Certificates — Pre-Test Certificate"
        subtitle="Completed Work Order items eligible for Filter Pre-Test Certificate generation"
        actions={
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw size={14} className={`mr-1.5 ${isFetching ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        }
      />

      {/* Extensible Sub-Tab Strip */}
      <div className="flex flex-wrap items-center gap-1.5 bg-white border border-slate-200 rounded-xl p-2">
        {CERTIFICATE_TYPES.map((t) => (
          <Link
            key={t.code}
            to={t.path}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 ${
              t.code === 'PRE_TEST'
                ? 'bg-blue-600 text-white shadow-xs font-semibold'
                : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Award size={13} />
            <span>{t.label}</span>
            {!t.isImplemented && (
              <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-200/80 text-slate-600 font-semibold">
                Planned
              </span>
            )}
          </Link>
        ))}
      </div>

      {/* Compact Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl px-3.5 py-2.5">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Eligible Filter Items</div>
          <div className="text-lg font-bold text-slate-900 mt-0.5">{summary.eligibleItems ?? 0}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-3.5 py-2.5">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Generated</div>
          <div className="text-lg font-bold text-emerald-700 mt-0.5">{summary.generatedCount ?? 0}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-3.5 py-2.5">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Pending Generation</div>
          <div className="text-lg font-bold text-amber-700 mt-0.5">{summary.pendingCount ?? 0}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-3.5 py-2.5">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Other Completed Items</div>
          <div className="text-lg font-bold text-slate-700 mt-0.5">{summary.nonApplicableItems ?? 0}</div>
        </div>
      </div>

      {actionAlert && (
        <Alert
          type={actionAlert.type}
          message={actionAlert.message}
          onClose={() => setActionAlert(null)}
        />
      )}

      {/* Compact Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <Input
            value={workOrderNo}
            onChange={(e) => { setWorkOrderNo(e.target.value); setPage(1); }}
            placeholder="Work Order No..."
          />
          <Input
            value={customerName}
            onChange={(e) => { setCustomerName(e.target.value); setPage(1); }}
            placeholder="Customer Name / Code..."
          />
          <div className="relative">
            <Search size={14} className="absolute left-2.5 top-2.5 text-slate-400 pointer-events-none" />
            <Input
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Item / Part Code / PO..."
              className="pl-8"
            />
          </div>
          <Input
            value={serialNumber}
            onChange={(e) => { setSerialNumber(e.target.value); setPage(1); }}
            placeholder="Serial No..."
          />
          <Select
            value={certificateStatus}
            onChange={(e) => { setCertificateStatus(e.target.value); setPage(1); }}
          >
            <option value="all">All Statuses</option>
            <option value="NOT_GENERATED">Not Generated</option>
            <option value="GENERATED">Generated</option>
            <option value="NOT_APPLICABLE">Not Applicable</option>
          </Select>
          <Select
            value={includeNonEligible}
            onChange={(e) => { setIncludeNonEligible(e.target.value); setPage(1); }}
          >
            <option value="true">All Completed WO Items</option>
            <option value="false">Filter Items Only</option>
          </Select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-500 font-medium">Completed Date:</span>
            <Input
              type="date"
              value={fromDate}
              onChange={(e) => { setFromDate(e.target.value); setPage(1); }}
              className="w-auto"
            />
            <span className="text-slate-400">to</span>
            <Input
              type="date"
              value={toDate}
              onChange={(e) => { setToDate(e.target.value); setPage(1); }}
              className="w-auto"
            />
          </div>
          <Button variant="secondary" size="sm" onClick={handleResetFilters}>
            <RotateCcw size={13} className="mr-1" /> Reset Filters
          </Button>
        </div>
      </div>

      {/* Main Items Table */}
      <DataTable
        columns={columns}
        data={items}
        loading={isLoading}
        fetching={isFetching}
        error={error && !error?.isCancelled ? (error?.data?.message || error?.message || 'Failed to load completed Work Order items') : ''}
        onRetry={refetch}
        keyField="rowKey"
        emptyTitle="No completed Work Order items found"
        emptyDescription="Complete a Work Order with Filter items to make them available here for Pre-Test Certificate generation."
        pagination={{
          currentPage: page,
          pageSize: limit,
          totalRecords: total,
          totalPages,
          onPageChange: setPage,
        }}
      />

      {/* Generate / Reissue Modal */}
      {(Boolean(generateTarget) || Boolean(reissueTarget)) && (
        <PreTestCertificateModal
          isOpen={Boolean(generateTarget) || Boolean(reissueTarget)}
          onClose={() => {
            setGenerateTarget(null);
            setReissueTarget(null);
          }}
          workOrderId={generateTarget?.workOrderId}
          workOrderItemId={generateTarget?.workOrderItemId}
          ahuComponentAssignmentId={generateTarget?.ahuComponentAssignmentId}
          componentCode={generateTarget?.componentCode}
          reissueCertificateData={reissueTarget}
          onSuccess={(createdCert, customMsg) => {
            setActionAlert({
              type: 'success',
              message: customMsg || `Pre-Test Certificate ${createdCert?.certificateNumber || ''} saved successfully.`,
            });
            refetch();
            if (createdCert?._id) {
              setViewCertificateId(createdCert._id);
            }
          }}
        />
      )}

      {/* Detail / PDF View Modal */}
      <CertificateDetailModal
        isOpen={Boolean(viewCertificateId)}
        onClose={() => setViewCertificateId(null)}
        certificateId={viewCertificateId}
        onReissueClick={(certObj) => {
          setViewCertificateId(null);
          setGenerateTarget(null);
          setReissueTarget(certObj);
        }}
      />
    </div>
  );
};

export default PreTestCertificateList;
