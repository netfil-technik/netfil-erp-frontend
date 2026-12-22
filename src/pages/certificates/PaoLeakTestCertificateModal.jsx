import React, { useState, useEffect, useMemo, useRef } from 'react';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import Alert from '../../components/ui/Alert';
import { FormField, Input, Select, Textarea } from '../../components/ui/FormField';
import {
  useGetCertificatePrefillQuery,
  useGenerateCertificateMutation,
  useReissueCertificateMutation,
} from '../../features/certificates/certificatesApi';
import {
  PAO_LEAK_TEST_TEMPLATE,
  formatCertDateInput,
} from '../../constants/certificateTypes';
import { Award, CheckCircle2, FileCheck2, Lock, ShieldCheck } from 'lucide-react';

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
  const isReissue = Boolean(reissueCertificateData?._id);

  const {
    data: prefillResponse,
    isLoading: loadingPrefill,
    error: prefillError,
  } = useGetCertificatePrefillQuery(
    { workOrderId, workOrderItemId, certificateType: 'PAO_LEAK_TEST' },
    { skip: !isOpen || isReissue || !workOrderId || !workOrderItemId }
  );

  const [generateCertificate, { isLoading: generating }] = useGenerateCertificateMutation();
  const [reissueCertificate, { isLoading: reissuing }] = useReissueCertificateMutation();
  const submitting = generating || reissuing;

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
      };
    }
    return prefillResponse?.prefill || null;
  }, [isReissue, reissueCertificateData, prefillResponse]);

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

    const initKey =
      isReissue && reissueCertificateData?._id
        ? `reissue:${reissueCertificateData._id}:${reissueCertificateData.revisionNumber || 0}`
        : source
          ? `create:${source.workOrderId}:${source.workOrderItemId}`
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
  }, [isOpen, isReissue, reissueCertificateData, source]);

  const hasErpEquipmentArea = Boolean(source?.equipmentCodeArea && String(source.equipmentCodeArea).trim());

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setFormError('');

    if (!source) {
      setFormError('Unable to load Work Order source details.');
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

    if (source.isSerialized && !isReissue && !sourceUnitRef) {
      setFormError('Please select the Work Order unit reference to certify.');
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

    if (isReissue && !revisionReason.trim()) {
      setFormError('Please provide a reason for reissuing this PAO Leak Test Certificate.');
      return;
    }

    try {
      const payload = {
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
      };

      let result;
      if (isReissue) {
        result = await reissueCertificate({
          certificateId: reissueCertificateData._id,
          workOrderId: reissueCertificateData.workOrder?._id || reissueCertificateData.workOrder,
          ...payload,
          revisionReason: revisionReason.trim(),
        }).unwrap();
      } else {
        result = await generateCertificate({
          workOrderId: source.workOrderId,
          workOrderItemId: source.workOrderItemId,
          certificateType: 'PAO_LEAK_TEST',
          ...(source.isSerialized && sourceUnitRef ? { sourceUnitRef } : {}),
          ...payload,
        }).unwrap();
      }

      if (onSuccess) {
        onSuccess(result?.certificate);
      }
      onClose();
    } catch (err) {
      setFormError(err?.data?.message || err?.message || 'Failed to save PAO Leak Test Certificate.');
    }
  };

  const prefillErrMsg = prefillError
    ? prefillError?.data?.message || prefillError?.message || 'Failed to fetch Work Order details'
    : '';

  const serialStatusMap = useMemo(() => {
    const map = new Map();
    (source?.serialStatuses || []).forEach((s) => map.set(s.sourceUnitRef, s));
    return map;
  }, [source]);

  const readOnlySerialDisplay = isReissue
    ? (reissueCertificateData?.serialNumber || '—')
    : `Auto-generated on save (${source?.serialPreviewFormat || 'MMYY/000001'})`;

  const filterCodeSummary = [source?.filterGradeCode || source?.euGrade, source?.filterItemCode || source?.partCode]
    .filter(Boolean)
    .join(' | ');

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        isReissue
          ? `Reissue PAO Leak Test Certificate: ${reissueCertificateData?.certificateNumber}`
          : 'Generate PAO Leak Test Certificate'
      }
      maxWidth="900px"
      footer={
        <div className="flex items-center justify-between w-full gap-2">
          <div className="text-[11px] text-slate-500">
            ISO-14644-1 PAO Leak Test snapshots dynamic ERP data & equipment calibration on generation.
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={onClose} disabled={submitting}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={handleSubmit}
              disabled={submitting || loadingPrefill || !source || (source?.missingCriticalFields?.length > 0)}
            >
              <Award size={15} className="mr-1.5" />
              {submitting
                ? 'Saving...'
                : isReissue
                  ? 'Confirm Reissue & Save'
                  : 'Generate PAO Certificate'}
            </Button>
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
              message={`Cannot generate PAO Certificate. Missing required ERP source fields: ${source.missingCriticalFields.join(', ')}`}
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
                required
              />
            </FormField>

            <FormField
              label="Serial Number (Auto-Generated)"
              helper={
                isReissue
                  ? 'Original serial number preserved across PAO revisions.'
                  : 'Consecutive MMYY/000001 sequence assigned atomically on save.'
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
                readOnly={isReissue}
                disabled={isReissue}
                placeholder="e.g. XC061 or WO No."
              />
            </FormField>

            <FormField
              label={hasErpEquipmentArea ? 'Equipment Code/Area (Auto-Fetched)' : 'Equipment Code/Area'}
            >
              <Input
                value={equipmentCodeArea}
                onChange={(e) => setEquipmentCodeArea(e.target.value)}
                readOnly={hasErpEquipmentArea || isReissue}
                disabled={hasErpEquipmentArea || isReissue}
                className={hasErpEquipmentArea || isReissue ? 'bg-slate-100 text-slate-700 cursor-not-allowed' : ''}
                placeholder="e.g. AHU FILTER / Room Area (if applicable)"
              />
            </FormField>

            {source.isSerialized && !isReissue && source.serialNumbers?.length > 0 && (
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

          {/* Section C: Fixed Acceptance Criteria + Verified PAO Measurements */}
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
            <div className="flex items-start gap-2 rounded-lg border border-slate-300 bg-slate-100 px-3 py-2 text-xs text-slate-800">
              <ShieldCheck size={15} className="shrink-0 mt-0.5 text-slate-700" />
              <div className="font-semibold">
                {source.acceptanceCriteria}
              </div>
            </div>

            <div className="text-xs font-bold text-slate-800 uppercase tracking-wide border-b border-slate-100 pb-1.5">
              Measured PAO Leak Test Results (Tester Verification Required)
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <FormField label="Upstream Conc (%)" required>
                <Input
                  value={upstreamConcentration}
                  onChange={(e) => setUpstreamConcentration(e.target.value)}
                  placeholder="Enter measured e.g. 100%"
                  required
                />
              </FormField>

              <FormField label="Leakage (%)" required>
                <Input
                  value={leakagePercentage}
                  onChange={(e) => setLeakagePercentage(e.target.value)}
                  placeholder="Enter measured e.g. 0.000%"
                  required
                />
              </FormField>

              <FormField label="PAO Test Result" required>
                <Select
                  value={paoTestResult}
                  onChange={(e) => setPaoTestResult(e.target.value)}
                  required
                >
                  <option value="">-- Select Result --</option>
                  {PAO_LEAK_TEST_TEMPLATE.resultOptions.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </Select>
              </FormField>

              <FormField label="Remark">
                <Input
                  value={remark}
                  onChange={(e) => setRemark(e.target.value)}
                  placeholder="Enter observation e.g. Passes"
                />
              </FormField>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField label="Test Witnessed By (Optional)">
                <Input
                  value={witnessedBy}
                  onChange={(e) => setWitnessedBy(e.target.value)}
                  placeholder="Witness person name (optional)"
                />
              </FormField>

              <FormField label="Additional Notes (Optional)">
                <Input
                  value={comments}
                  onChange={(e) => setComments(e.target.value)}
                  placeholder="Optional certificate note"
                />
              </FormField>
            </div>

            {isReissue && (
              <FormField label="Revision / Reissue Reason" required>
                <Textarea
                  rows={2}
                  value={revisionReason}
                  onChange={(e) => setRevisionReason(e.target.value)}
                  placeholder="Specify why a revised PAO Leak Test Certificate is being issued..."
                  required
                />
              </FormField>
            )}
          </div>
        </form>
      )}
    </Modal>
  );
};

export default PaoLeakTestCertificateModal;
