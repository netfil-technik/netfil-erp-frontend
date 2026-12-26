import React, { useState, useEffect, useMemo, useRef } from 'react';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import Alert from '../../components/ui/Alert';
import StatusBadge from '../../components/ui/StatusBadge';
import { FormField, Input, Select, Textarea } from '../../components/ui/FormField';
import {
  useGetCertificatePrefillQuery,
  useGenerateCertificateMutation,
  useReissueCertificateMutation,
  useSaveCoilInspectionDraftMutation,
  useSendCoilInspectionToQcMutation,
} from '../../features/certificates/certificatesApi';
import {
  PAO_LEAK_TEST_TEMPLATE,
  formatCertDateDisplay,
  formatCertDateInput,
  getCoilWorkflowBadgeMeta,
} from '../../constants/certificateTypes';
import { useAuth } from '../../context/AuthContext';
import {
  Award,
  CheckCircle2,
  FileCheck2,
  Lock,
  Save,
  Send,
  ShieldCheck,
} from 'lucide-react';

const SourceSpecRow = ({ label, value, mono = false }) => (
  <div className="bg-white border border-slate-200/80 rounded-lg px-2.5 py-1.5">
    <div className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-500 flex items-center justify-between gap-1">
      <span>{label}</span>
      <Lock size={10} className="text-slate-400 shrink-0" />
    </div>
    <div
      className={`text-xs font-semibold text-slate-900 mt-0.5 truncate ${mono ? 'font-mono' : ''}`}
      title={value || '—'}
    >
      {value || '—'}
    </div>
  </div>
);

const PaoLeakTestCertificateModal = ({
  isOpen,
  onClose,
  workOrderId,
  workOrderItemId,
  reissueCertificateData = null,
  onSuccess,
}) => {
  const { hasPermission } = useAuth();
  const canCreateCert = hasPermission('CERTIFICATE_CREATE');
  const isReissue = Boolean(reissueCertificateData?._id);

  const {
    data: prefillResponse,
    isLoading: loadingPrefill,
    error: prefillError,
    refetch: refetchPrefill,
  } = useGetCertificatePrefillQuery(
    { workOrderId, workOrderItemId, certificateType: 'PAO_LEAK_TEST' },
    { skip: !isOpen || isReissue || !workOrderId || !workOrderItemId }
  );

  const [saveDraftMutation, { isLoading: savingDraft }] = useSaveCoilInspectionDraftMutation();
  const [sendToQcMutation, { isLoading: sendingToQc }] = useSendCoilInspectionToQcMutation();
  const [generateCertificate, { isLoading: generating }] = useGenerateCertificateMutation();
  const [reissueCertificate, { isLoading: reissuing }] = useReissueCertificateMutation();
  const submitting = savingDraft || sendingToQc || generating || reissuing;

  const source = useMemo(() => {
    if (isReissue && reissueCertificateData) {
      const snap = reissueCertificateData.sourceSnapshot || {};
      return {
        workOrderId: reissueCertificateData.workOrder?._id || reissueCertificateData.workOrder,
        workOrderItemId: reissueCertificateData.workOrderItem,
        workOrderNo: reissueCertificateData.workOrderNo,
        customerName: reissueCertificateData.customerName,
        customerCode: reissueCertificateData.customerCode,
        quantity: reissueCertificateData.quantity,
        uomCode: reissueCertificateData.uomCode,
        batchNo: snap.batchNo || reissueCertificateData.workOrderNo,
        testCarriedOut: snap.testCarriedOut || PAO_LEAK_TEST_TEMPLATE.testCarriedOut,
        equipmentUsed: snap.equipmentUsed || PAO_LEAK_TEST_TEMPLATE.defaultEquipment.equipmentUsed,
        calibrationDate: snap.calibrationDate || PAO_LEAK_TEST_TEMPLATE.defaultEquipment.calibrationDate,
        dueDate: snap.dueDate || PAO_LEAK_TEST_TEMPLATE.defaultEquipment.dueDate,
        traceability: snap.traceability || PAO_LEAK_TEST_TEMPLATE.defaultEquipment.traceability,
        equipmentCodeArea: snap.equipmentCodeArea || '',
        filterGradeCode: snap.filterGradeCode || snap.euGrade || '',
        filterItemCode: snap.filterItemCode || snap.partCode || '',
        itemName: snap.itemName || '',
        capacityCfm: snap.capacityCfm || '',
        capacityCmh: snap.capacityCmh || '',
        cfmDisplay: snap.cfmDisplay || '',
        acceptanceCriteria: snap.acceptanceCriteria || PAO_LEAK_TEST_TEMPLATE.acceptanceCriteria,
        certificationDeclaration: snap.certificationDeclaration || PAO_LEAK_TEST_TEMPLATE.certificationDeclaration,
        serialNumbers: [],
        isSerialized: false,
        serialStatuses: [],
        availableSourceUnits: [],
        serialPreviewFormat: reissueCertificateData.serialNumber || '',
        missingCriticalFields: [],
        missingSpecFields: [],
        inspectionRequest: null,
      };
    }
    return prefillResponse?.prefill || null;
  }, [isReissue, reissueCertificateData, prefillResponse]);

  const activeRequest = source?.inspectionRequest || null;
  const workflowStatus = activeRequest?.status || '';
  const qcOutcome = activeRequest?.qcResults?.overallQcResult || 'PENDING';
  const isSpecEditable =
    !isReissue &&
    canCreateCert &&
    (!activeRequest || workflowStatus === 'DRAFT' || workflowStatus === 'RETURNED_FOR_CORRECTION');
  const isReviewMode =
    !isReissue &&
    Boolean(activeRequest) &&
    ['PENDING_QC', 'QC_IN_PROGRESS', 'QC_SUBMITTED', 'READY_FOR_CERTIFICATE', 'GENERATED'].includes(workflowStatus);
  const canGenerateFinal = Boolean(
    !isReissue &&
      canCreateCert &&
      activeRequest &&
      workflowStatus === 'READY_FOR_CERTIFICATE' &&
      qcOutcome === 'PASSED'
  );

  const [testedDate, setTestedDate] = useState(formatCertDateInput());
  const [sourceUnitRef, setSourceUnitRef] = useState('');
  const [batchNo, setBatchNo] = useState('');
  const [equipmentCodeArea, setEquipmentCodeArea] = useState('');
  const [upstreamConcentration, setUpstreamConcentration] = useState('');
  const [leakagePercentage, setLeakagePercentage] = useState('');
  const [paoTestResult, setPaoTestResult] = useState('');
  const [remark, setRemark] = useState('');
  const [witnessedBy, setWitnessedBy] = useState('');
  const [comments, setComments] = useState('');
  const [revisionReason, setRevisionReason] = useState('');
  const [formError, setFormError] = useState('');
  const lastInitKeyRef = useRef('');

  useEffect(() => {
    if (!isOpen) {
      lastInitKeyRef.current = '';
      return;
    }

    const reqKey = activeRequest
      ? `${activeRequest._id}:${activeRequest.status}:${activeRequest.updatedAt || activeRequest.specRevisionCount || 0}`
      : 'new';
    const initKey =
      isReissue && reissueCertificateData?._id
        ? `reissue:${reissueCertificateData._id}:${reissueCertificateData.revisionNumber || 0}`
        : source
          ? `create:${source.workOrderId}:${source.workOrderItemId}:${reqKey}`
          : '';

    if (!initKey || lastInitKeyRef.current === initKey) {
      return;
    }
    lastInitKeyRef.current = initKey;

    setFormError('');
    setRevisionReason('');

    if (isReissue && reissueCertificateData) {
      const tr = reissueCertificateData.testResults || {};
      const snap = reissueCertificateData.sourceSnapshot || {};
      setTestedDate(formatCertDateInput(reissueCertificateData.testedDate));
      setSourceUnitRef(snap.sourceUnitRef || '');
      setBatchNo(snap.batchNo || reissueCertificateData.workOrderNo || '');
      setEquipmentCodeArea(snap.equipmentCodeArea || '');
      setUpstreamConcentration(tr.upstreamConcentration || '');
      setLeakagePercentage(tr.leakagePercentage || '');
      setPaoTestResult(tr.paoTestResult || '');
      setRemark(tr.remark || '');
      setWitnessedBy(tr.witnessedBy || '');
      setComments(reissueCertificateData.comments || '');
    } else if (activeRequest) {
      const sp = activeRequest.specificationSnapshot || {};
      const qc = activeRequest.qcResults || {};
      setTestedDate(formatCertDateInput(sp.testedDate));
      setSourceUnitRef(activeRequest.sourceUnitRef || (source?.isSerialized ? (source?.availableSourceUnits?.[0] || '') : ''));
      setBatchNo(sp.batchNo || source?.batchNo || source?.workOrderNo || '');
      setEquipmentCodeArea(source?.equipmentCodeArea || sp.equipmentCodeArea || '');
      setUpstreamConcentration(qc.upstreamConcentration || '');
      setLeakagePercentage(qc.leakagePercentage || '');
      setPaoTestResult(qc.paoTestResult || '');
      setRemark(qc.remark || '');
      setWitnessedBy(qc.witnessedBy || '');
      setComments(qc.comments || qc.qcNotes || '');
    } else if (source) {
      setTestedDate(formatCertDateInput());
      setSourceUnitRef(source.isSerialized ? (source.availableSourceUnits?.[0] || '') : '');
      setBatchNo(source.batchNo || source.workOrderNo || '');
      setEquipmentCodeArea(source.equipmentCodeArea || '');
      setUpstreamConcentration('');
      setLeakagePercentage('');
      setPaoTestResult('');
      setRemark('');
      setWitnessedBy('');
      setComments('');
    }
  }, [isOpen, isReissue, reissueCertificateData, source, activeRequest]);

  const hasErpEquipmentArea = Boolean(source?.equipmentCodeArea && String(source.equipmentCodeArea).trim());

  const handleSaveDraft = async () => {
    if (submitting || !isSpecEditable || !source) return;
    setFormError('');
    if (!testedDate) {
      setFormError('Testing Date is required.');
      return;
    }
    if (source.isSerialized && !activeRequest && !sourceUnitRef) {
      setFormError('Please select the Work Order unit reference.');
      return;
    }
    try {
      const res = await saveDraftMutation({
        ...(activeRequest?._id ? { requestId: activeRequest._id } : {}),
        certificateType: 'PAO_LEAK_TEST',
        workOrderId: source.workOrderId,
        workOrderItemId: source.workOrderItemId,
        ...(source.isSerialized && sourceUnitRef ? { sourceUnitRef } : {}),
        testedDate,
        batchNo: batchNo.trim(),
        equipmentCodeArea: equipmentCodeArea.trim(),
      }).unwrap();
      refetchPrefill();
      if (onSuccess) onSuccess(null, res?.message || 'PAO Leak Test request draft saved.');
    } catch (err) {
      setFormError(err?.data?.message || err?.message || 'Failed to save PAO draft.');
    }
  };

  const handleSendToQc = async () => {
    if (submitting || !isSpecEditable || !source) return;
    setFormError('');
    if (source.missingCriticalFields?.length > 0) {
      setFormError(`Missing required ERP source data: ${source.missingCriticalFields.join(', ')}`);
      return;
    }
    if (!testedDate) {
      setFormError('Testing Date is required.');
      return;
    }
    if (source.isSerialized && !activeRequest && !sourceUnitRef) {
      setFormError('Please select the Work Order unit reference.');
      return;
    }

    try {
      let targetReqId = activeRequest?._id;
      if (!targetReqId) {
        const draftRes = await saveDraftMutation({
          certificateType: 'PAO_LEAK_TEST',
          workOrderId: source.workOrderId,
          workOrderItemId: source.workOrderItemId,
          ...(source.isSerialized && sourceUnitRef ? { sourceUnitRef } : {}),
          testedDate,
          batchNo: batchNo.trim(),
          equipmentCodeArea: equipmentCodeArea.trim(),
        }).unwrap();
        targetReqId = draftRes?.inspectionRequest?._id;
      }
      if (!targetReqId) {
        setFormError('Unable to initialize PAO inspection request.');
        return;
      }
      const qcRes = await sendToQcMutation({
        requestId: targetReqId,
        workOrderId: source.workOrderId,
        testedDate,
        batchNo: batchNo.trim(),
        equipmentCodeArea: equipmentCodeArea.trim(),
      }).unwrap();
      if (onSuccess) {
        onSuccess(null, qcRes?.message || 'PAO Leak Test request sent to Quality Control (PENDING_QC).');
      }
      onClose();
    } catch (err) {
      setFormError(err?.data?.message || err?.message || 'Failed to send PAO request to QC.');
    }
  };

  const handleGenerateFinalCertificate = async () => {
    if (submitting || !canGenerateFinal || !source || !activeRequest) return;
    setFormError('');
    try {
      const result = await generateCertificate({
        workOrderId: source.workOrderId,
        workOrderItemId: source.workOrderItemId,
        certificateType: 'PAO_LEAK_TEST',
        coilInspectionRequestId: activeRequest._id,
        ...(activeRequest.sourceUnitRef ? { sourceUnitRef: activeRequest.sourceUnitRef } : {}),
      }).unwrap();
      if (onSuccess) {
        onSuccess(result?.certificate, `PAO Leak Test Certificate ${result?.certificate?.certificateNumber || ''} generated.`);
      }
      onClose();
    } catch (err) {
      setFormError(err?.data?.message || err?.message || 'Failed to generate PAO Leak Test Certificate.');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setFormError('');

    if (!source) {
      setFormError('Unable to load Work Order source details.');
      return;
    }

    if (!isReissue) {
      if (canGenerateFinal) {
        await handleGenerateFinalCertificate();
      } else if (isSpecEditable) {
        await handleSendToQc();
      }
      return;
    }

    if (source.missingCriticalFields?.length > 0) {
      setFormError(`Missing required ERP source data: ${source.missingCriticalFields.join(', ')}`);
      return;
    }
    if (!testedDate) {
      setFormError('Testing Date is required.');
      return;
    }
    if (!upstreamConcentration.trim() || !leakagePercentage.trim() || !paoTestResult.trim()) {
      setFormError('Please enter measured Upstream Concentration (%), Leakage (%), and PAO Test Result.');
      return;
    }
    const leakNumMatch = leakagePercentage.trim().match(/^(\d+(?:\.\d+)?)\s*%?$/);
    if (!leakNumMatch) {
      setFormError('Leakage (%) must be a valid percentage value (e.g. 0.000%).');
      return;
    }
    const leakNum = Number.parseFloat(leakNumMatch[1]);
    const upperResult = paoTestResult.trim().toUpperCase();
    if ((upperResult === 'OK' || upperResult === 'PASS') && leakNum > PAO_LEAK_TEST_TEMPLATE.maxLeakagePercent) {
      setFormError(
        `Measured leakage (${leakagePercentage}) exceeds ${PAO_LEAK_TEST_TEMPLATE.maxLeakagePercent}% (ISO-14644-1 acceptance limit) and cannot be marked ${upperResult}.`
      );
      return;
    }
    if (!revisionReason.trim()) {
      setFormError('Please provide a reason for reissuing this PAO Leak Test Certificate.');
      return;
    }

    try {
      const result = await reissueCertificate({
        certificateId: reissueCertificateData._id,
        workOrderId: reissueCertificateData.workOrder?._id || reissueCertificateData.workOrder,
        testedDate,
        testResults: {
          upstreamConcentration: upstreamConcentration.trim(),
          leakagePercentage: leakagePercentage.trim(),
          paoTestResult: paoTestResult.trim(),
          remark: remark.trim(),
          witnessedBy: witnessedBy.trim(),
          equipmentCodeArea: equipmentCodeArea.trim(),
          batchNo: batchNo.trim(),
        },
        comments: comments.trim(),
        revisionReason: revisionReason.trim(),
      }).unwrap();

      if (onSuccess) {
        onSuccess(result?.certificate);
      }
      onClose();
    } catch (err) {
      setFormError(err?.data?.message || err?.message || 'Failed to reissue PAO Leak Test Certificate.');
    }
  };

  const prefillErrMsg = (prefillError && !prefillError?.isCancelled)
    ? prefillError?.data?.message || prefillError?.message || 'Failed to fetch Work Order details'
    : '';

  const serialStatusMap = useMemo(() => {
    const map = new Map();
    (source?.serialStatuses || []).forEach((s) => map.set(s.sourceUnitRef, s));
    return map;
  }, [source]);

  const readOnlySerialDisplay = isReissue
    ? (reissueCertificateData?.serialNumber || '—')
    : `Auto-generated on final PDF (${source?.serialPreviewFormat || 'MMYY/000001'})`;

  const filterCodeSummary = [source?.filterGradeCode || source?.euGrade, source?.filterItemCode || source?.partCode]
    .filter(Boolean)
    .join(' | ');

  const wfBadgeMeta = getCoilWorkflowBadgeMeta(workflowStatus, qcOutcome);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        isReissue
          ? `Reissue PAO Leak Test Certificate: ${reissueCertificateData?.certificateNumber}`
          : isReviewMode
            ? `PAO Inspection Review${activeRequest?.requestNumber ? ` — ${activeRequest.requestNumber}` : ''}`
            : 'PAO Leak Test — Prepare & Send to QC'
      }
      maxWidth="900px"
      footer={
        <div className="flex flex-wrap items-center justify-between w-full gap-2">
          <div className="text-[11px] text-slate-500">
            ISO-14644-1 PAO Leak Test • Certificate Team sets metadata; QC Team records leakage & test outcome.
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={onClose} disabled={submitting}>
              Close
            </Button>
            {isReissue && (
              <Button
                variant="primary"
                onClick={handleSubmit}
                disabled={submitting || loadingPrefill || !source}
              >
                <Award size={15} className="mr-1.5" />
                {submitting ? 'Saving...' : 'Confirm Reissue & Save'}
              </Button>
            )}
            {isSpecEditable && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleSaveDraft}
                  loading={savingDraft}
                  disabled={submitting || loadingPrefill || !source}
                >
                  <Save size={14} className="mr-1.5" /> Save Draft
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  onClick={handleSendToQc}
                  loading={sendingToQc}
                  disabled={submitting || loadingPrefill || !source || (source?.missingCriticalFields?.length > 0)}
                >
                  <Send size={14} className="mr-1.5" /> Send to QC
                </Button>
              </>
            )}
            {canGenerateFinal && (
              <Button
                type="button"
                variant="primary"
                onClick={handleGenerateFinalCertificate}
                loading={generating}
                disabled={submitting || loadingPrefill || !source}
              >
                <Award size={15} className="mr-1.5" /> Generate PAO Certificate PDF
              </Button>
            )}
          </div>
        </div>
      }
    >
      {prefillErrMsg && <Alert type="danger" message={prefillErrMsg} />}
      {formError && <Alert type="danger" message={formError} onClose={() => setFormError('')} />}

      {loadingPrefill ? (
        <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
          <div className="w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
          <span>Fetching Work Order, Product Master & PAO calibration configuration...</span>
        </div>
      ) : !source ? null : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {source.missingCriticalFields?.length > 0 && (
            <Alert
              type="danger"
              message={`Cannot proceed. Missing required ERP source fields: ${source.missingCriticalFields.join(', ')}`}
            />
          )}

          {!isReissue && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {activeRequest?.requestNumber && (
                    <span className="font-mono text-xs font-bold text-slate-900">{activeRequest.requestNumber}</span>
                  )}
                  <StatusBadge status={wfBadgeMeta.status} label={wfBadgeMeta.label} />
                  {qcOutcome !== 'PENDING' && (
                    <StatusBadge
                      status={qcOutcome === 'PASSED' ? 'active' : 'rejected'}
                      label={`QC Result: ${qcOutcome}`}
                    />
                  )}
                </div>
                <div className="text-[11px] text-slate-500">
                  {isSpecEditable
                    ? 'Step 1 (Certificate Team): Verify metadata & Send to QC.'
                    : workflowStatus === 'READY_FOR_CERTIFICATE'
                      ? 'QC Passed: Review leakage measurements and generate PAO Certificate PDF.'
                      : 'Read-only status view.'}
                </div>
              </div>
              {activeRequest?.specSubmittedAt && (
                <div className="text-[11px] text-slate-600">
                  Sent to QC by <strong>{activeRequest.specSubmittedBy?.fullName || activeRequest.specSubmittedBy?.username || 'Certificate Team'}</strong> ({formatCertDateDisplay(activeRequest.specSubmittedAt)})
                  {activeRequest.qcSubmittedAt && (
                    <> • QC Completed by <strong>{activeRequest.qcSubmittedBy?.fullName || activeRequest.qcSubmittedBy?.username || 'QC'}</strong> ({formatCertDateDisplay(activeRequest.qcSubmittedAt)})</>
                  )}
                </div>
              )}
            </div>
          )}

          {!isReissue && workflowStatus === 'RETURNED_FOR_CORRECTION' && activeRequest?.returnReason && (
            <Alert
              type="warning"
              message={`Returned by QC (${activeRequest.returnedBy?.fullName || activeRequest.returnedBy?.username || 'QC'}): ${activeRequest.returnReason}. Review & Send to QC again.`}
            />
          )}

          {!isReissue && (workflowStatus === 'PENDING_QC' || workflowStatus === 'QC_IN_PROGRESS') && (
            <Alert
              type="info"
              message="PAO inspection request is currently with Quality Control. Leakage measurements and PAO Test Result must be submitted by QC before PDF generation is enabled."
            />
          )}

          {!isReissue && qcOutcome === 'FAILED' && (
            <Alert
              type="danger"
              message="QC inspection reported FAILED PAO Leak Test result. Final Certificate PDF claiming passing compliance cannot be generated."
            />
          )}

          {/* Section A: Auto-Fetched Dynamic ERP Details (Read-Only) */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 uppercase tracking-wide">
                <FileCheck2 size={14} className="text-blue-600" />
                Work Order & Product Details (Fetched from ERP)
              </div>
              <span className="text-[11px] font-medium text-emerald-700 flex items-center gap-1">
                <CheckCircle2 size={12} /> Fetched from ERP
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
              <SourceSpecRow label="Client" value={source.customerName} />
              <SourceSpecRow label="Work Order No." value={source.workOrderNo} mono />
              <SourceSpecRow label="Test Carried Out" value={source.testCarriedOut} />
              <SourceSpecRow label="Filter Code" value={filterCodeSummary || '—'} mono />
              <SourceSpecRow label="CFM / CMH" value={source.cfmDisplay || '—'} />
              <SourceSpecRow label="Item Name" value={source.itemName} />
              <SourceSpecRow label="Quantity" value={`${source.quantity || 0} ${source.uomCode || 'Nos'}`} />
              <SourceSpecRow label="Equipment Used" value={source.equipmentUsed} />
              <SourceSpecRow label="Calibration Date" value={source.calibrationDate} mono />
              <SourceSpecRow label="Due Date" value={source.dueDate} mono />
              <SourceSpecRow label="Traceability" value={source.traceability} mono />
            </div>
          </div>

          {/* Section B: Testing Date, Serial No., Batch No. & Equipment Code/Area */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 rounded-xl border border-slate-200 bg-white p-3.5">
            <FormField label="Testing Date" required>
              <Input
                type="date"
                value={testedDate}
                onChange={(e) => setTestedDate(e.target.value)}
                disabled={isReviewMode}
                readOnly={isReviewMode}
                required
              />
            </FormField>

            <FormField
              label="Serial Number (Auto-Generated)"
              helper={
                isReissue
                  ? 'Original serial number preserved across PAO revisions.'
                  : 'Consecutive MMYY/000001 sequence assigned atomically on final generation.'
              }
            >
              <Input
                value={readOnlySerialDisplay}
                readOnly
                disabled
                aria-label="Certificate Serial Number"
                className="bg-slate-100 text-slate-700 font-mono font-semibold cursor-not-allowed"
              />
            </FormField>

            <FormField label="Batch No." helper="Fetched from Work Order / Batch if available.">
              <Input
                value={batchNo}
                onChange={(e) => setBatchNo(e.target.value)}
                readOnly={isReissue || isReviewMode}
                disabled={isReissue || isReviewMode}
                placeholder="e.g. XC061 or WO No."
              />
            </FormField>

            <FormField
              label={hasErpEquipmentArea ? 'Equipment Code/Area (Auto-Fetched)' : 'Equipment Code/Area'}
            >
              <Input
                value={equipmentCodeArea}
                onChange={(e) => setEquipmentCodeArea(e.target.value)}
                readOnly={hasErpEquipmentArea || isReissue || isReviewMode}
                disabled={hasErpEquipmentArea || isReissue || isReviewMode}
                className={hasErpEquipmentArea || isReissue || isReviewMode ? 'bg-slate-100 text-slate-700 cursor-not-allowed' : ''}
                placeholder="e.g. AHU FILTER / Room Area (if applicable)"
              />
            </FormField>

            {source.isSerialized && !isReissue && !activeRequest && source.serialNumbers?.length > 0 && (
              <div className="md:col-span-2">
                <FormField
                  label="Work Order Unit Reference"
                  required
                  helper={`${source.availableSourceUnits?.length || 0} of ${source.serialNumbers.length} unit(s) pending PAO Leak Test`}
                >
                  <Select
                    value={sourceUnitRef}
                    onChange={(e) => setSourceUnitRef(e.target.value)}
                    required
                  >
                    <option value="">-- Select Pending Work Order Unit --</option>
                    {source.serialNumbers.map((unitTag) => {
                      const st = serialStatusMap.get(unitTag);
                      const isUsed = Boolean(st?.generated);
                      return (
                        <option key={unitTag} value={unitTag} disabled={isUsed}>
                          {unitTag}{isUsed ? ` (Certified: ${st.certificate?.serialNumber || st.certificate?.certificateNumber})` : ''}
                        </option>
                      );
                    })}
                  </Select>
                </FormField>
              </div>
            )}
          </div>

          {/* Section C: Acceptance Criteria + QC Results (Locked Read-Only on Create/Review; Editable ONLY on Reissue) */}
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
            <div className="flex items-start gap-2 rounded-lg border border-slate-300 bg-slate-100 px-3 py-2 text-xs text-slate-800">
              <ShieldCheck size={15} className="shrink-0 mt-0.5 text-slate-700" />
              <div className="font-semibold">
                {source.acceptanceCriteria}
              </div>
            </div>

            <div className="text-xs font-bold text-slate-800 uppercase tracking-wide border-b border-slate-100 pb-1.5 flex items-center gap-1.5">
              {!isReissue && <Lock size={13} className="text-slate-400" />}
              {isReissue ? 'Measured PAO Leak Test Results (Reissue Edit)' : 'Measured PAO Leak Test Results (QC Team Only — Read-Only)'}
            </div>

            {isReissue ? (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <FormField label="Upstream Conc (%)" required>
                    <Input value={upstreamConcentration} onChange={(e) => setUpstreamConcentration(e.target.value)} required />
                  </FormField>
                  <FormField label="Leakage (%)" required>
                    <Input value={leakagePercentage} onChange={(e) => setLeakagePercentage(e.target.value)} required />
                  </FormField>
                  <FormField label="PAO Test Result" required>
                    <Select value={paoTestResult} onChange={(e) => setPaoTestResult(e.target.value)} required>
                      <option value="">-- Select Result --</option>
                      {PAO_LEAK_TEST_TEMPLATE.resultOptions.map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </Select>
                  </FormField>
                  <FormField label="Remark">
                    <Input value={remark} onChange={(e) => setRemark(e.target.value)} />
                  </FormField>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <FormField label="Test Witnessed By (Optional)">
                    <Input value={witnessedBy} onChange={(e) => setWitnessedBy(e.target.value)} />
                  </FormField>
                  <FormField label="Additional Notes (Optional)">
                    <Input value={comments} onChange={(e) => setComments(e.target.value)} />
                  </FormField>
                </div>
                <FormField label="Revision / Reissue Reason" required>
                  <Textarea
                    rows={2}
                    value={revisionReason}
                    onChange={(e) => setRevisionReason(e.target.value)}
                    placeholder="Specify why a revised PAO Leak Test Certificate is being issued..."
                    required
                  />
                </FormField>
              </>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2" data-cert-pao-qc-locked="true">
                <SourceSpecRow label="Upstream Conc (%)" value={upstreamConcentration || 'Entered by QC'} />
                <SourceSpecRow label="Leakage (%)" value={leakagePercentage || 'Entered by QC'} />
                <SourceSpecRow label="PAO Test Result" value={paoTestResult || 'Selected by QC'} />
                <SourceSpecRow label="Remark" value={remark || 'Entered by QC'} />
                <SourceSpecRow label="Test Witnessed By" value={witnessedBy || 'Entered by QC'} />
                <SourceSpecRow label="Additional Notes" value={comments || 'Entered by QC'} />
              </div>
            )}
          </div>
        </form>
      )}
    </Modal>
  );
};

export default PaoLeakTestCertificateModal;
