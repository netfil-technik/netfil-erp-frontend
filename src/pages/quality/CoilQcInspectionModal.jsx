import React, { useState, useEffect, useMemo } from 'react';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import Alert from '../../components/ui/Alert';
import StatusBadge from '../../components/ui/StatusBadge';
import { FormField, Input, Select, Textarea } from '../../components/ui/FormField';
import {
  useGetCoilInspectionByIdQuery,
  useStartCoilQcInspectionMutation,
  useSubmitCoilQcInspectionMutation,
  useReturnCoilQcInspectionMutation,
} from '../../features/certificates/certificatesApi';
import {
  CERTIFICATE_TYPE_BY_CODE,
  COIL_TEST_TEMPLATE,
  PAO_LEAK_TEST_TEMPLATE,
  PRE_TEST_SAMPLE_COMMENT_TEMPLATE,
  formatCertDateDisplay,
  getCoilWorkflowBadgeMeta,
  resolveCoilCertificateTemplate,
} from '../../constants/certificateTypes';
import { useAuth } from '../../context/AuthContext';
import {
  ClipboardCheck,
  Clock,
  Info,
  Lock,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';

const ALLOWED_REMARKS = COIL_TEST_TEMPLATE.remarkOptions || ['OK', 'FAILED'];

const buildInitialQcRows = (savedQcRows = null, template = COIL_TEST_TEMPLATE) => {
  const out = {};
  for (const row of template.inspectionRows) {
    const saved = savedQcRows?.[row.key] || {};
    const remUpper = String(saved.remark ?? '').trim().toUpperCase();
    out[row.key] = {
      observation: saved.observation ?? '',
      remark: ALLOWED_REMARKS.includes(remUpper) ? remUpper : '',
    };
  }
  return out;
};

const SpecReadOnlyCell = ({ label, value, mono = false }) => (
  <div className="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
    <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 flex items-center justify-between gap-1">
      <span>{label}</span>
      <Lock size={10} className="text-slate-400 shrink-0" />
    </div>
    <div className={`text-xs font-semibold text-slate-900 mt-0.5 truncate ${mono ? 'font-mono' : ''}`} title={value || '—'}>
      {value || '—'}
    </div>
  </div>
);

const CoilQcInspectionModal = ({ isOpen, onClose, requestId, onSuccess }) => {
  const { hasPermission } = useAuth();
  const canInspect = hasPermission(['QC_CERTIFICATE_INSPECT', 'QC_COIL_INSPECTION_INSPECT']);

  const { data, isLoading, error, refetch } = useGetCoilInspectionByIdQuery(requestId, {
    skip: !isOpen || !requestId,
  });

  const [startInspection, { isLoading: starting }] = useStartCoilQcInspectionMutation();
  const [submitInspection, { isLoading: submitting }] = useSubmitCoilQcInspectionMutation();
  const [returnInspection, { isLoading: returning }] = useReturnCoilQcInspectionMutation();

  const reqDoc = data?.inspectionRequest || null;
  const certType = reqDoc?.certificateType || 'COIL_TEST_CERTIFICATE';
  const isCoil = certType === 'COIL_TEST_CERTIFICATE';
  const isPreTest = certType === 'PRE_TEST';
  const isPao = certType === 'PAO_LEAK_TEST';

  const src = reqDoc?.sourceSnapshot || {};
  const spec = reqDoc?.specificationSnapshot || {};
  const specRows = spec?.inspectionRows || {};
  const savedQc = reqDoc?.qcResults || {};
  const activeTemplate = useMemo(
    () => resolveCoilCertificateTemplate(reqDoc?.coilTypeCode || src?.coilTypeCode, reqDoc),
    [reqDoc, src?.coilTypeCode]
  );

  // Coil QC state
  const [qcRows, setQcRows] = useState(() => buildInitialQcRows());
  const [qcNotes, setQcNotes] = useState('');

  // Pre-Test QC state
  const [initialPressureDrop, setInitialPressureDrop] = useState('');
  const [finalPressureDrop, setFinalPressureDrop] = useState('');
  const [operatingTemperature, setOperatingTemperature] = useState('');
  const [maximumOperatingTemperature, setMaximumOperatingTemperature] = useState('');
  const [filterCleaning, setFilterCleaning] = useState('');
  const [testedAsPer, setTestedAsPer] = useState('');
  const [preTestResult, setPreTestResult] = useState('');
  const [preTestComments, setPreTestComments] = useState('');

  // PAO Leak Test QC state
  const [upstreamConcentration, setUpstreamConcentration] = useState('');
  const [leakagePercentage, setLeakagePercentage] = useState('');
  const [paoTestResult, setPaoTestResult] = useState('');
  const [paoRemark, setPaoRemark] = useState('');
  const [witnessedBy, setWitnessedBy] = useState('');
  const [paoComments, setPaoComments] = useState('');

  const [showReturnBox, setShowReturnBox] = useState(false);
  const [returnReason, setReturnReason] = useState('');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!isOpen || !reqDoc) return;
    const qc = reqDoc.qcResults || {};
    const sSnap = reqDoc.sourceSnapshot || {};

    setQcRows(buildInitialQcRows(qc.inspectionRows, activeTemplate));
    setQcNotes(qc.qcNotes || '');

    setInitialPressureDrop(qc.initialPressureDrop || '');
    setFinalPressureDrop(qc.finalPressureDrop || '');
    setOperatingTemperature(qc.operatingTemperature || '');
    setMaximumOperatingTemperature(qc.maximumOperatingTemperature || '');
    setFilterCleaning(qc.filterCleaning || sSnap.filterCleaning || '');
    setTestedAsPer(qc.testedAsPer || sSnap.testedAsPer || '');
    setPreTestResult(qc.preTestResult || '');
    setPreTestComments(qc.comments || qc.qcNotes || '');

    setUpstreamConcentration(qc.upstreamConcentration || '');
    setLeakagePercentage(qc.leakagePercentage || '');
    setPaoTestResult(qc.paoTestResult || '');
    setPaoRemark(qc.remark || '');
    setWitnessedBy(qc.witnessedBy || '');
    setPaoComments(qc.comments || qc.qcNotes || '');

    setShowReturnBox(false);
    setReturnReason('');
    setFormError('');
  }, [isOpen, reqDoc?._id, reqDoc?.status, reqDoc?.updatedAt, activeTemplate]);

  const isInProgress = reqDoc?.status === 'QC_IN_PROGRESS';
  const canEditQcFields = Boolean(canInspect && isInProgress);
  const canReturn = Boolean(
    canInspect &&
      ['PENDING_QC', 'QC_IN_PROGRESS', 'QC_SUBMITTED', 'READY_FOR_CERTIFICATE'].includes(reqDoc?.status)
  );

  const hasMasterFilterCleaning = Boolean(src?.filterCleaning && String(src.filterCleaning).trim());
  const hasMasterTestedAsPer = Boolean(src?.testedAsPer && String(src.testedAsPer).trim());

  const liveOutcome = useMemo(() => {
    if (isCoil) {
      const failedList = [];
      for (const r of activeTemplate.inspectionRows) {
        const entry = qcRows[r.key] || {};
        if (entry.remark === 'FAILED') failedList.push(r.description);
      }
      const reqRow = activeTemplate.inspectionRows.find((r) => r.required || r.key === 'pressureTest');
      const pt = reqRow ? (qcRows[reqRow.key] || {}) : {};
      const ptReady = Boolean(String(pt.observation || '').trim() && ALLOWED_REMARKS.includes(pt.remark));
      if (failedList.length > 0) return { verdict: 'FAILED', failedList };
      if (ptReady) return { verdict: 'PASSED', failedList: [] };
      return { verdict: 'PENDING', failedList: [] };
    }
    if (isPreTest) {
      if (preTestResult === 'FAILED') return { verdict: 'FAILED', failedList: ['Pre-Test Inspection'] };
      if (preTestResult === 'OK') return { verdict: 'PASSED', failedList: [] };
      return { verdict: 'PENDING', failedList: [] };
    }
    if (isPao) {
      const up = paoTestResult.trim().toUpperCase();
      if (up === 'FAIL' || up === 'NOT OK') return { verdict: 'FAILED', failedList: [`PAO Test Result (${paoTestResult})`] };
      if (up === 'OK' || up === 'PASS') return { verdict: 'PASSED', failedList: [] };
      return { verdict: 'PENDING', failedList: [] };
    }
    return { verdict: 'PENDING', failedList: [] };
  }, [isCoil, isPreTest, isPao, qcRows, preTestResult, paoTestResult, activeTemplate]);

  const handleQcRowChange = (rowKey, field, val) => {
    setQcRows((prev) => ({
      ...prev,
      [rowKey]: {
        ...(prev[rowKey] || {}),
        [field]: val,
      },
    }));
  };

  const handleStart = async () => {
    if (!reqDoc?._id || starting) return;
    setFormError('');
    try {
      const res = await startInspection({ requestId: reqDoc._id, workOrderId: reqDoc.workOrder }).unwrap();
      refetch();
      if (onSuccess) onSuccess(res?.inspectionRequest, 'QC inspection started.');
    } catch (err) {
      setFormError(err?.data?.message || err?.message || 'Failed to start QC inspection.');
    }
  };

  const handleSubmitQc = async (e) => {
    e.preventDefault();
    if (!reqDoc?._id || submitting || !canEditQcFields) return;
    setFormError('');

    let submitBody = {};

    if (isCoil) {
      const reqRow = activeTemplate.inspectionRows.find((r) => r.required || r.key === 'pressureTest');
      const pt = reqRow ? (qcRows[reqRow.key] || {}) : {};
      if (reqRow && (!String(pt.observation || '').trim() || !ALLOWED_REMARKS.includes(pt.remark))) {
        setFormError(`Please enter measured Observation and select OK or FAILED Remark for ${reqRow.description}.`);
        return;
      }

      const cleanInspectionRows = {};
      for (const r of activeTemplate.inspectionRows) {
        const entry = qcRows[r.key] || {};
        const obs = String(entry.observation ?? '').trim();
        const rem = String(entry.remark ?? '').trim().toUpperCase();
        if (rem && !ALLOWED_REMARKS.includes(rem)) {
          setFormError(`Invalid remark for ${r.description}. Only OK or FAILED allowed.`);
          return;
        }
        if (obs && !rem) {
          setFormError(`Please select OK or FAILED Remark for ${r.description} after entering an observation.`);
          return;
        }
        cleanInspectionRows[r.key] = { observation: obs, remark: rem };
      }
      submitBody = {
        inspectionRows: cleanInspectionRows,
        qcNotes: qcNotes.trim(),
      };
    } else if (isPreTest) {
      if (
        !initialPressureDrop.trim() ||
        !finalPressureDrop.trim() ||
        !operatingTemperature.trim() ||
        !maximumOperatingTemperature.trim() ||
        !ALLOWED_REMARKS.includes(preTestResult)
      ) {
        setFormError(
          'Please enter Initial Pressure Drop, Final Pressure Drop, Operating Temperature, Maximum Operating Temperature, and select Inspection Outcome (OK / FAILED).'
        );
        return;
      }
      submitBody = {
        initialPressureDrop: initialPressureDrop.trim(),
        finalPressureDrop: finalPressureDrop.trim(),
        operatingTemperature: operatingTemperature.trim(),
        maximumOperatingTemperature: maximumOperatingTemperature.trim(),
        filterCleaning: filterCleaning.trim(),
        testedAsPer: testedAsPer.trim(),
        preTestResult,
        comments: preTestComments.trim(),
      };
    } else if (isPao) {
      if (!upstreamConcentration.trim() || !leakagePercentage.trim() || !paoTestResult.trim()) {
        setFormError('Please enter measured Upstream Concentration (%), Leakage (%), and PAO Test Result.');
        return;
      }
      const leakMatch = leakagePercentage.trim().match(/^(\d+(?:\.\d+)?)\s*%?$/);
      if (!leakMatch) {
        setFormError('Leakage (%) must be a valid percentage value (e.g. 0.000%).');
        return;
      }
      const leakNum = Number.parseFloat(leakMatch[1]);
      const upResult = paoTestResult.trim().toUpperCase();
      if ((upResult === 'OK' || upResult === 'PASS') && leakNum > PAO_LEAK_TEST_TEMPLATE.maxLeakagePercent) {
        setFormError(
          `Measured leakage (${leakagePercentage}) exceeds ${PAO_LEAK_TEST_TEMPLATE.maxLeakagePercent}% (ISO-14644-1 acceptance limit) and cannot be marked ${upResult}.`
        );
        return;
      }
      submitBody = {
        upstreamConcentration: upstreamConcentration.trim(),
        leakagePercentage: leakagePercentage.trim(),
        paoTestResult: paoTestResult.trim(),
        remark: paoRemark.trim(),
        witnessedBy: witnessedBy.trim(),
        comments: paoComments.trim(),
      };
    }

    try {
      const res = await submitInspection({
        requestId: reqDoc._id,
        workOrderId: reqDoc.workOrder,
        ...submitBody,
      }).unwrap();
      if (onSuccess) onSuccess(res?.inspectionRequest, res?.message || 'QC inspection submitted.');
      onClose();
    } catch (err) {
      setFormError(err?.data?.message || err?.message || 'Failed to submit QC inspection.');
    }
  };

  const handleReturnToCert = async () => {
    if (!reqDoc?._id || returning) return;
    setFormError('');
    if (!returnReason.trim()) {
      setFormError('Please provide a clear reason for returning this inspection to Certificate Team.');
      return;
    }
    try {
      const res = await returnInspection({
        requestId: reqDoc._id,
        workOrderId: reqDoc.workOrder,
        returnReason: returnReason.trim(),
      }).unwrap();
      if (onSuccess) onSuccess(res?.inspectionRequest, res?.message || 'Returned to Certificate Team.');
      onClose();
    } catch (err) {
      setFormError(err?.data?.message || err?.message || 'Failed to return inspection request.');
    }
  };

  const statusMeta = getCoilWorkflowBadgeMeta(reqDoc?.status, reqDoc?.qcResults?.overallQcResult);
  const certTypeMeta = CERTIFICATE_TYPE_BY_CODE.get(certType);
  const busy = starting || submitting || returning;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={reqDoc ? `QC ${certTypeMeta?.shortLabel || ''} Inspection — ${reqDoc.requestNumber}` : 'QC Inspection'}
      maxWidth="1040px"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
          <div className="flex items-center gap-2 text-[11.5px] text-slate-500">
            <Lock size={13} className="text-slate-400" />
            Source specifications & metadata are locked read-only for QC.
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canReturn && !showReturnBox && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setFormError('');
                  setShowReturnBox(true);
                }}
                disabled={busy}
              >
                <RotateCcw size={13} className="mr-1" /> Return for Correction
              </Button>
            )}
            <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
              Close
            </Button>
            {canInspect && reqDoc?.status === 'PENDING_QC' && (
              <Button type="button" variant="primary" onClick={handleStart} loading={starting} disabled={busy}>
                <Play size={14} className="mr-1.5" /> Start Inspection
              </Button>
            )}
            {canEditQcFields && (
              <Button
                type="submit"
                form="cert-qc-inspection-form"
                variant="primary"
                loading={submitting}
                disabled={busy}
              >
                <ClipboardCheck size={14} className="mr-1.5" /> Submit QC Inspection
              </Button>
            )}
          </div>
        </div>
      }
    >
      {isLoading ? (
        <div className="py-12 text-center text-xs text-slate-500">Loading inspection request...</div>
      ) : (error && !error?.isCancelled) ? (
        <Alert type="danger" message={error?.data?.message || error?.message || 'Unable to load inspection request'} />
      ) : !reqDoc ? null : (
        <form id="cert-qc-inspection-form" onSubmit={handleSubmitQc} className="space-y-4">
          {formError && <Alert type="danger" message={formError} onClose={() => setFormError('')} />}

          {/* Workflow Banner */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm font-bold text-slate-900">{reqDoc.requestNumber}</span>
                <StatusBadge status={statusMeta.status} label={statusMeta.label} />
                {savedQc?.overallQcResult && savedQc.overallQcResult !== 'PENDING' && (
                  <StatusBadge
                    status={savedQc.overallQcResult === 'PASSED' ? 'active' : 'rejected'}
                    label={`QC Result: ${savedQc.overallQcResult}`}
                  />
                )}
              </div>
              <div className="text-[11.5px] text-slate-600 mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
                <span>
                  Submitted to QC by <strong>{reqDoc.specSubmittedBy?.fullName || reqDoc.specSubmittedBy?.username || 'Certificate Team'}</strong>
                  {reqDoc.specSubmittedAt ? ` on ${formatCertDateDisplay(reqDoc.specSubmittedAt)}` : ''}
                </span>
                {reqDoc.qcStartedBy && (
                  <span>
                    • Claimed by <strong>{reqDoc.qcStartedBy?.fullName || reqDoc.qcStartedBy?.username}</strong>
                  </span>
                )}
                {reqDoc.qcSubmittedBy && (
                  <span>
                    • QC Submitted by <strong>{reqDoc.qcSubmittedBy?.fullName || reqDoc.qcSubmittedBy?.username}</strong>
                    {reqDoc.qcSubmittedAt ? ` on ${formatCertDateDisplay(reqDoc.qcSubmittedAt)}` : ''}
                  </span>
                )}
              </div>
            </div>
          </div>

          {reqDoc.status === 'PENDING_QC' && (
            <Alert
              type="info"
              message="Click 'Start Inspection' to claim this request and enter actual QC test measurements."
            />
          )}

          {reqDoc.returnReason && (
            <Alert
              type="warning"
              message={`Returned Reason (${reqDoc.returnedBy?.fullName || reqDoc.returnedBy?.username || 'QC'}): ${reqDoc.returnReason}`}
            />
          )}

          {showReturnBox && canReturn && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2">
              <div className="text-xs font-bold text-amber-900">
                Return Inspection Request to Certificate Team
              </div>
              <Textarea
                rows={2}
                value={returnReason}
                onChange={(e) => setReturnReason(e.target.value)}
                placeholder="Enter mandatory reason for returning for correction..."
              />
              <div className="flex items-center justify-end gap-2">
                <Button type="button" variant="secondary" size="sm" onClick={() => setShowReturnBox(false)} disabled={returning}>
                  Cancel
                </Button>
                <Button type="button" variant="danger" size="sm" onClick={handleReturnToCert} loading={returning}>
                  Confirm Return
                </Button>
              </div>
            </div>
          )}

          {/* Read-only Source Metadata by Certificate Type */}
          {isCoil && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <SpecReadOnlyCell label="Work Order No." value={reqDoc.workOrderNo} mono />
              <SpecReadOnlyCell label="Client Name" value={reqDoc.customerName} />
              <SpecReadOnlyCell label="AHU Name" value={src.ahuName || src.itemName} />
              <SpecReadOnlyCell label="Coil Type" value={src.coilDescription || reqDoc.coilTypeCode} />
              <SpecReadOnlyCell label="Coil Size (Inch)" value={src.coilSizeInch} mono />
              <SpecReadOnlyCell label="Coil Size (mm)" value={src.coilSizeMm} mono />
              <SpecReadOnlyCell label="Batch No." value={spec.batchNo || src.batchNo} mono />
              <SpecReadOnlyCell label="Coil Orientation" value={spec.coilOrientation || '—'} />
              <SpecReadOnlyCell label="Template Family" value={spec.templateFamily || src.templateFamily || '—'} />
              <SpecReadOnlyCell label="Tube" value={spec.tube || spec.mocRows?.tube?.moc || '—'} />
              <SpecReadOnlyCell label="Fine" value={spec.fine || spec.mocRows?.coilFins?.moc || '—'} />
              <SpecReadOnlyCell label="Utility" value={spec.utility || '—'} />
            </div>
          )}

          {isPreTest && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
              <div className="text-xs font-bold uppercase tracking-wide text-slate-700 flex items-center gap-1.5">
                <ShieldCheck size={14} className="text-blue-600" />
                Locked Filter Master & Work Order Specifications
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <SpecReadOnlyCell label="Client" value={reqDoc.customerName} />
                <SpecReadOnlyCell label="Work Order No." value={reqDoc.workOrderNo} mono />
                <SpecReadOnlyCell label="Item Name" value={src.itemName} />
                <SpecReadOnlyCell label="Part Code" value={src.partCode} mono />
                <SpecReadOnlyCell label="Size" value={src.size} mono />
                <SpecReadOnlyCell label="Type" value={src.filterType} />
                <SpecReadOnlyCell label="EU Grade" value={src.euGrade} />
                <SpecReadOnlyCell label="MOC Frame / Media" value={[src.mocFrame, src.mocMedia].filter(Boolean).join(' / ') || '—'} />
                <SpecReadOnlyCell label="Efficiency" value={src.efficiency} />
                <SpecReadOnlyCell label="Micron Rating" value={src.micronRating} />
                <SpecReadOnlyCell label="Capacity (CFM)" value={src.capacityCfm} />
                <SpecReadOnlyCell label="Date Tested / Unit" value={`${spec.testedDate ? formatCertDateDisplay(spec.testedDate) : '—'}${reqDoc.sourceUnitRef ? ` • ${reqDoc.sourceUnitRef}` : ''}`} />
              </div>
              {(src.ratedInitialPressureDrop || src.ratedFinalPressureDrop || src.ratedTemperature) && (
                <div className="text-[11px] bg-blue-50 text-blue-800 border border-blue-200 rounded px-2.5 py-1 flex items-center gap-1.5">
                  <Info size={12} className="shrink-0" />
                  <span>
                    Filter Master Reference (not measured):
                    {src.ratedInitialPressureDrop ? ` Init ΔP ${src.ratedInitialPressureDrop}` : ''}
                    {src.ratedFinalPressureDrop ? ` | Final ΔP ${src.ratedFinalPressureDrop}` : ''}
                    {src.ratedTemperature ? ` | Rated Temp ${src.ratedTemperature}` : ''}
                  </span>
                </div>
              )}
            </div>
          )}

          {isPao && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
              <div className="text-xs font-bold uppercase tracking-wide text-slate-700 flex items-center gap-1.5">
                <ShieldCheck size={14} className="text-blue-600" />
                Locked Filter, Equipment & Certificate Metadata
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <SpecReadOnlyCell label="Client" value={reqDoc.customerName} />
                <SpecReadOnlyCell label="Work Order No." value={reqDoc.workOrderNo} mono />
                <SpecReadOnlyCell label="Filter Code" value={[src.filterGradeCode || src.euGrade, src.filterItemCode || src.partCode].filter(Boolean).join(' | ') || '—'} mono />
                <SpecReadOnlyCell label="CFM / CMH" value={src.cfmDisplay} />
                <SpecReadOnlyCell label="Equipment Used" value={src.equipmentUsed} />
                <SpecReadOnlyCell label="Calibration / Due" value={`${src.calibrationDate || '—'} → ${src.dueDate || '—'}`} mono />
                <SpecReadOnlyCell label="Batch No." value={spec.batchNo || src.batchNo} mono />
                <SpecReadOnlyCell label="Equipment Code/Area" value={src.equipmentCodeArea || spec.equipmentCodeArea} />
              </div>
            </div>
          )}

          {/* COIL QC FORM */}
          {isCoil && (
            <>
              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="bg-slate-50 px-3.5 py-2 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wide text-slate-800 flex items-center gap-1.5">
                    <ShieldCheck size={14} className="text-blue-600" />
                    Coil Inspection & Test Measurements
                  </span>
                  {isInProgress && (
                    <span
                      className={`font-semibold text-[11px] px-2 py-0.5 rounded border ${
                        liveOutcome.verdict === 'FAILED'
                          ? 'bg-red-50 text-red-700 border-red-200'
                          : liveOutcome.verdict === 'PASSED'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                      }`}
                    >
                      {liveOutcome.verdict === 'FAILED'
                        ? `Preview Outcome: FAILED (${liveOutcome.failedList.join(', ')})`
                        : liveOutcome.verdict === 'PASSED'
                          ? 'Preview Outcome: PASSED'
                          : 'Complete Pressure Test Observation & Remark *'}
                    </span>
                  )}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead className="bg-slate-50/70 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="px-2.5 py-2 text-center w-12">{activeTemplate.inspectionColumnLabels?.srNo || 'Sr.No.'}</th>
                        <th className="px-2.5 py-2 text-left min-w-[170px]">{activeTemplate.inspectionColumnLabels?.description || 'Description'}</th>
                        <th className="px-2.5 py-2 text-left min-w-[140px]">{activeTemplate.inspectionColumnLabels?.specification || 'Specification'} (Locked)</th>
                        <th className="px-2.5 py-2 text-left min-w-[145px]">{activeTemplate.inspectionColumnLabels?.observation || 'Observation'} (QC)</th>
                        <th className="px-2.5 py-2 text-left min-w-[120px]">{activeTemplate.inspectionColumnLabels?.remark || 'Remark'} (QC)</th>
                        <th className="px-2.5 py-2 text-left min-w-[120px]">{activeTemplate.inspectionColumnLabels?.method || 'Test Method/Instrument'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activeTemplate.inspectionRows.map((row) => {
                        const specEntry = specRows[row.key] || {};
                        const qcEntry = qcRows[row.key] || {};
                        const isPressure = Boolean(row.required || row.key === 'pressureTest');
                        return (
                          <tr key={row.key} className="hover:bg-slate-50/40">
                            <td className="px-2.5 py-1.5 text-center font-mono text-slate-500 font-semibold">{row.srNo}</td>
                            <td className="px-2.5 py-1.5 font-semibold text-slate-800">
                              {row.description}
                              {isPressure && <span className="text-red-500 ml-0.5">*</span>}
                              {row.uom && <span className="text-[10.5px] font-normal text-slate-400 ml-1">({row.uom})</span>}
                            </td>
                            <td className="px-2 py-1.5">
                              <Input
                                value={specEntry.specification || ''}
                                readOnly
                                disabled
                                placeholder="—"
                                data-qc-spec-row={row.key}
                                className="h-8 text-xs bg-slate-100 text-slate-700 cursor-not-allowed"
                              />
                            </td>
                            <td className="px-2 py-1.5">
                              {canEditQcFields ? (
                                <Input
                                  value={qcEntry.observation || ''}
                                  onChange={(e) => handleQcRowChange(row.key, 'observation', e.target.value)}
                                  placeholder={isPressure ? 'Measured pressure *' : 'Actual observed'}
                                  required={isPressure}
                                  data-qc-obs-row={row.key}
                                  className="h-8 text-xs"
                                />
                              ) : (
                                <Input
                                  value={qcEntry.observation || '—'}
                                  readOnly
                                  disabled
                                  className="h-8 text-xs bg-slate-50 text-slate-700 cursor-not-allowed"
                                />
                              )}
                            </td>
                            <td className="px-2 py-1.5">
                              {canEditQcFields ? (
                                <select
                                  value={qcEntry.remark || ''}
                                  onChange={(e) => handleQcRowChange(row.key, 'remark', e.target.value)}
                                  required={isPressure}
                                  aria-label={`${row.description} QC Remark`}
                                  data-qc-remark-row={row.key}
                                  className={`w-full h-8 px-2.5 py-1 border border-slate-300 rounded text-xs bg-white outline-none transition-all focus:border-blue-600 focus:ring-2 focus:ring-blue-100 cursor-pointer ${
                                    qcEntry.remark === 'OK'
                                      ? 'text-emerald-700 font-semibold'
                                      : qcEntry.remark === 'FAILED'
                                        ? 'text-red-600 font-semibold'
                                        : 'text-slate-500'
                                  }`}
                                >
                                  <option value="">{isPressure ? 'Select *' : 'Select'}</option>
                                  {ALLOWED_REMARKS.map((opt) => (
                                    <option key={opt} value={opt} className="text-slate-800 font-medium">
                                      {opt}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <div className="px-2 py-1 text-center font-semibold">
                                  {qcEntry.remark ? (
                                    <span className={qcEntry.remark === 'FAILED' ? 'text-red-600' : 'text-emerald-700'}>
                                      {qcEntry.remark}
                                    </span>
                                  ) : (
                                    <span className="text-slate-400 font-normal">—</span>
                                  )}
                                </div>
                              )}
                            </td>
                            <td className="px-2 py-1.5">
                              <Input
                                value={specEntry.testMethod || row.defaultMethod || ''}
                                readOnly
                                disabled
                                className="h-8 text-xs bg-slate-100 text-slate-600 cursor-not-allowed"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <div className="text-xs font-semibold text-slate-700 mb-1">QC Inspection Notes (Optional)</div>
                <Textarea
                  rows={2}
                  value={qcNotes}
                  onChange={(e) => setQcNotes(e.target.value)}
                  disabled={!canEditQcFields}
                  readOnly={!canEditQcFields}
                  placeholder={canEditQcFields ? 'Enter QC findings, hold observations, or measurement remarks...' : 'No QC notes recorded'}
                />
              </div>
            </>
          )}

          {/* PRE-TEST QC FORM */}
          {isPreTest && (
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
              <div className="text-xs font-bold uppercase tracking-wide text-slate-800 border-b border-slate-100 pb-2">
                Pre-Test Measured Results & Observations (QC Entry)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <FormField label="Initial Pressure Drop" required>
                  <Input
                    value={initialPressureDrop}
                    onChange={(e) => setInitialPressureDrop(e.target.value)}
                    disabled={!canEditQcFields}
                    readOnly={!canEditQcFields}
                    data-qc-pretest="initialPressureDrop"
                    placeholder="Enter measured Init ΔP (e.g. 25 mm WC)"
                    required
                  />
                </FormField>
                <FormField label="Final Pressure Drop" required>
                  <Input
                    value={finalPressureDrop}
                    onChange={(e) => setFinalPressureDrop(e.target.value)}
                    disabled={!canEditQcFields}
                    readOnly={!canEditQcFields}
                    data-qc-pretest="finalPressureDrop"
                    placeholder="Enter measured Final ΔP (e.g. 70 mm WC)"
                    required
                  />
                </FormField>
                <FormField label="Operating Temperature" required>
                  <Input
                    value={operatingTemperature}
                    onChange={(e) => setOperatingTemperature(e.target.value)}
                    disabled={!canEditQcFields}
                    readOnly={!canEditQcFields}
                    data-qc-pretest="operatingTemperature"
                    placeholder="Enter measured temp (e.g. 28 °C)"
                    required
                  />
                </FormField>
                <FormField label="Maximum Operating Temperature" required>
                  <Input
                    value={maximumOperatingTemperature}
                    onChange={(e) => setMaximumOperatingTemperature(e.target.value)}
                    disabled={!canEditQcFields}
                    readOnly={!canEditQcFields}
                    data-qc-pretest="maximumOperatingTemperature"
                    placeholder="Enter max operating temp (e.g. 120 °C)"
                    required
                  />
                </FormField>
                <FormField label={hasMasterFilterCleaning ? 'Filter Cleaning (Auto-Fetched)' : 'Filter Cleaning'}>
                  <Input
                    value={filterCleaning}
                    onChange={(e) => setFilterCleaning(e.target.value)}
                    readOnly={!canEditQcFields || hasMasterFilterCleaning}
                    disabled={!canEditQcFields || hasMasterFilterCleaning}
                    placeholder="e.g. Non-Cleanable"
                  />
                </FormField>
                <FormField label={hasMasterTestedAsPer ? 'Air Filter Tested As Per (Auto-Fetched)' : 'Air Filter Tested As Per'}>
                  <Input
                    value={testedAsPer}
                    onChange={(e) => setTestedAsPer(e.target.value)}
                    readOnly={!canEditQcFields || hasMasterTestedAsPer}
                    disabled={!canEditQcFields || hasMasterTestedAsPer}
                    placeholder="e.g. EN 1822 / ASHRAE 52.2"
                  />
                </FormField>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <FormField label="Inspection Outcome" required>
                  {canEditQcFields ? (
                    <select
                      value={preTestResult}
                      onChange={(e) => setPreTestResult(e.target.value)}
                      data-qc-pretest="preTestResult"
                      required
                      className={`w-full h-9 px-2.5 py-1 border border-slate-300 rounded text-xs bg-white outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 ${
                        preTestResult === 'OK' ? 'text-emerald-700 font-semibold' : preTestResult === 'FAILED' ? 'text-red-600 font-semibold' : 'text-slate-600'
                      }`}
                    >
                      <option value="">Select Outcome *</option>
                      {ALLOWED_REMARKS.map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  ) : (
                    <Input value={preTestResult || '—'} readOnly disabled />
                  )}
                </FormField>
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700">Comments / Remarks</label>
                    {canEditQcFields && (
                      <button
                        type="button"
                        onClick={() => setPreTestComments((prev) => prev || PRE_TEST_SAMPLE_COMMENT_TEMPLATE)}
                        className="text-[11px] font-medium text-blue-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Sparkles size={11} /> Insert Sample Comment Wording
                      </button>
                    )}
                  </div>
                  <Textarea
                    rows={2}
                    value={preTestComments}
                    onChange={(e) => setPreTestComments(e.target.value)}
                    disabled={!canEditQcFields}
                    readOnly={!canEditQcFields}
                    placeholder="Enter actual Pre-Test observations or remarks..."
                  />
                </div>
              </div>
            </div>
          )}

          {/* PAO LEAK TEST QC FORM */}
          {isPao && (
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
              <div className="flex items-start gap-2 rounded-lg border border-slate-300 bg-slate-100 px-3 py-2 text-xs text-slate-800">
                <ShieldCheck size={15} className="shrink-0 mt-0.5 text-slate-700" />
                <div className="font-semibold">
                  {src.acceptanceCriteria || PAO_LEAK_TEST_TEMPLATE.acceptanceCriteria}
                </div>
              </div>

              <div className="text-xs font-bold uppercase tracking-wide text-slate-800 border-b border-slate-100 pb-1.5">
                PAO Leak Test Measured Results (QC Entry)
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <FormField label="Upstream Conc (%)" required>
                  <Input
                    value={upstreamConcentration}
                    onChange={(e) => setUpstreamConcentration(e.target.value)}
                    disabled={!canEditQcFields}
                    readOnly={!canEditQcFields}
                    data-qc-pao="upstreamConcentration"
                    placeholder="Enter measured e.g. 100%"
                    required
                  />
                </FormField>
                <FormField label="Leakage (%)" required>
                  <Input
                    value={leakagePercentage}
                    onChange={(e) => setLeakagePercentage(e.target.value)}
                    disabled={!canEditQcFields}
                    readOnly={!canEditQcFields}
                    data-qc-pao="leakagePercentage"
                    placeholder="Enter measured e.g. 0.000%"
                    required
                  />
                </FormField>
                <FormField label="PAO Test Result" required>
                  {canEditQcFields ? (
                    <Select
                      value={paoTestResult}
                      onChange={(e) => setPaoTestResult(e.target.value)}
                      data-qc-pao="paoTestResult"
                      required
                    >
                      <option value="">-- Select Result --</option>
                      {PAO_LEAK_TEST_TEMPLATE.resultOptions.map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </Select>
                  ) : (
                    <Input value={paoTestResult || '—'} readOnly disabled />
                  )}
                </FormField>
                <FormField label="Remark">
                  <Input
                    value={paoRemark}
                    onChange={(e) => setPaoRemark(e.target.value)}
                    disabled={!canEditQcFields}
                    readOnly={!canEditQcFields}
                    data-qc-pao="remark"
                    placeholder="e.g. Passes"
                  />
                </FormField>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <FormField label="Test Witnessed By (Optional)">
                  <Input
                    value={witnessedBy}
                    onChange={(e) => setWitnessedBy(e.target.value)}
                    disabled={!canEditQcFields}
                    readOnly={!canEditQcFields}
                    placeholder="Witness person name"
                  />
                </FormField>
                <FormField label="Additional Notes (Optional)">
                  <Input
                    value={paoComments}
                    onChange={(e) => setPaoComments(e.target.value)}
                    disabled={!canEditQcFields}
                    readOnly={!canEditQcFields}
                    placeholder="Optional QC note"
                  />
                </FormField>
              </div>
            </div>
          )}

          {liveOutcome.verdict === 'FAILED' && canEditQcFields && (
            <Alert
              type="warning"
              message={`Attention: Inspection outcome is FAILED${liveOutcome.failedList.length ? ` (${liveOutcome.failedList.join(', ')})` : ''}. Submitting will place final Certificate PDF generation ON HOLD.`}
            />
          )}

          {/* Audit Timeline */}
          {Array.isArray(reqDoc.auditHistory) && reqDoc.auditHistory.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="text-xs font-bold uppercase tracking-wide text-slate-700 mb-2 flex items-center gap-1.5">
                <Clock size={13} /> Inspection Audit History
              </div>
              <div className="space-y-1.5 max-h-36 overflow-y-auto text-[11px]">
                {reqDoc.auditHistory.map((h, i) => (
                  <div key={i} className="flex flex-wrap items-center justify-between gap-2 border-l-2 border-blue-400 pl-2.5 py-0.5">
                    <div>
                      <strong className="text-slate-800">{h.action}</strong>
                      <span className="text-slate-500"> ({h.fromStatus ? `${h.fromStatus} -> ` : ''}{h.toStatus})</span>
                      {h.overallQcResult && (
                        <span className={`ml-1.5 font-semibold ${h.overallQcResult === 'FAILED' ? 'text-red-600' : 'text-emerald-700'}`}>
                          [{h.overallQcResult}]
                        </span>
                      )}
                      {h.reason && <span className="text-amber-700 ml-1">— "{h.reason}"</span>}
                    </div>
                    <div className="text-slate-500">
                      {h.performedByName || 'User'} • {formatCertDateDisplay(h.performedAt)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </form>
      )}
    </Modal>
  );
};

export default CoilQcInspectionModal;
