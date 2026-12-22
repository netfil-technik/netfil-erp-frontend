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
  PRE_TEST_SAMPLE_COMMENT_TEMPLATE,
  formatCertDateInput,
} from '../../constants/certificateTypes';
import { AlertTriangle, Award, CheckCircle2, FileCheck2, Info, Lock, Sparkles } from 'lucide-react';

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

const PreTestCertificateModal = ({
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
    { workOrderId, workOrderItemId, certificateType: 'PRE_TEST' },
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
        poNumber: reissueCertificateData.poNumber,
        quantity: reissueCertificateData.quantity,
        uomCode: reissueCertificateData.uomCode,
        manufacturer: reissueCertificateData.manufacturer,
        size: snap.size || '',
        filterType: snap.filterType || '',
        model: snap.model || '',
        partCode: snap.partCode || '',
        itemName: snap.itemName || '',
        euGrade: snap.euGrade || '',
        mocFrame: snap.mocFrame || '',
        mocMedia: snap.mocMedia || '',
        efficiency: snap.efficiency || '',
        micronRating: snap.micronRating || '',
        capacityCfm: snap.capacityCfm || '',
        filterCleaning: snap.filterCleaning || '',
        testedAsPer: snap.testedAsPer || '',
        ratedInitialPressureDrop: snap.ratedInitialPressureDrop || '',
        ratedFinalPressureDrop: snap.ratedFinalPressureDrop || '',
        ratedTemperature: snap.ratedTemperature || '',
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
  const [initialPressureDrop, setInitialPressureDrop] = useState('');
  const [finalPressureDrop, setFinalPressureDrop] = useState('');
  const [operatingTemperature, setOperatingTemperature] = useState('');
  const [maximumOperatingTemperature, setMaximumOperatingTemperature] = useState('');
  const [filterCleaning, setFilterCleaning] = useState('');
  const [testedAsPer, setTestedAsPer] = useState('');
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
      setInitialPressureDrop(tr.initialPressureDrop || '');
      setFinalPressureDrop(tr.finalPressureDrop || '');
      setOperatingTemperature(tr.operatingTemperature || '');
      setMaximumOperatingTemperature(tr.maximumOperatingTemperature || '');
      setFilterCleaning(tr.filterCleaning || snap.filterCleaning || '');
      setTestedAsPer(tr.testedAsPer || snap.testedAsPer || '');
      setComments(reissueCertificateData.comments || '');
    } else if (source) {
      setTestedDate(formatCertDateInput());
      setSourceUnitRef(source.isSerialized ? (source.availableSourceUnits?.[0] || '') : '');
      setInitialPressureDrop('');
      setFinalPressureDrop('');
      setOperatingTemperature('');
      setMaximumOperatingTemperature('');
      setFilterCleaning(source.filterCleaning || '');
      setTestedAsPer(source.testedAsPer || '');
      setComments('');
    }
  }, [isOpen, isReissue, reissueCertificateData, source]);

  const hasMasterFilterCleaning = !isReissue && Boolean(source?.filterCleaning && String(source.filterCleaning).trim());
  const hasMasterTestedAsPer = !isReissue && Boolean(source?.testedAsPer && String(source.testedAsPer).trim());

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
      setFormError('Date Tested is required.');
      return;
    }

    if (source.isSerialized && !isReissue && !sourceUnitRef) {
      setFormError('Please select the Work Order unit reference to certify.');
      return;
    }

    if (
      !initialPressureDrop.trim() ||
      !finalPressureDrop.trim() ||
      !operatingTemperature.trim() ||
      !maximumOperatingTemperature.trim()
    ) {
      setFormError(
        'Please enter Initial Pressure Drop, Final Pressure Drop, Operating Temperature, and Maximum Operating Temperature.'
      );
      return;
    }

    if (isReissue && !revisionReason.trim()) {
      setFormError('Please provide a reason for reissuing this certificate.');
      return;
    }

    try {
      const payload = {
        testedDate,
        testResults: {
          initialPressureDrop: initialPressureDrop.trim(),
          finalPressureDrop: finalPressureDrop.trim(),
          operatingTemperature: operatingTemperature.trim(),
          maximumOperatingTemperature: maximumOperatingTemperature.trim(),
          filterCleaning: filterCleaning.trim(),
          testedAsPer: testedAsPer.trim(),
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
          certificateType: 'PRE_TEST',
          ...(source.isSerialized && sourceUnitRef ? { sourceUnitRef } : {}),
          ...payload,
        }).unwrap();
      }

      if (onSuccess) {
        onSuccess(result?.certificate);
      }
      onClose();
    } catch (err) {
      // Preserve all user-entered test inputs when a recoverable API error occurs
      setFormError(
        err?.data?.message || err?.message || 'Failed to save Pre-Test Certificate.'
      );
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

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        isReissue
          ? `Reissue Pre-Test Certificate — ${reissueCertificateData?.certificateNumber || ''}`
          : 'Generate Pre-Test Certificate'
      }
      maxWidth="920px"
      footer={
        <div className="flex items-center justify-between w-full">
          <div className="text-[11px] text-slate-500">
            {source?.workOrderNo ? `Source: ${source.workOrderNo}` : ''}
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
                  : 'Generate Certificate'}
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
          <span>Fetching Work Order & Filter Master specifications...</span>
        </div>
      ) : !source ? null : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {source.missingCriticalFields?.length > 0 && (
            <Alert
              type="danger"
              message={`Cannot generate certificate. Missing required source fields: ${source.missingCriticalFields.join(', ')}`}
            />
          )}

          {source.missingSpecFields?.length > 0 && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-900">
              <AlertTriangle size={15} className="shrink-0 mt-0.5 text-amber-600" />
              <div>
                <span className="font-semibold">Some master specifications are missing:</span>{' '}
                {source.missingSpecFields.join(', ')}. Update Master Data / Work Order if required.
              </div>
            </div>
          )}

          {/* Section A: Compact Read-Only Auto-Fetched ERP Details */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 uppercase tracking-wide">
                <FileCheck2 size={14} className="text-blue-600" />
                Auto-Fetched Work Order & Filter Specifications (Read-Only)
              </div>
              <span className="text-[11px] font-medium text-emerald-700 flex items-center gap-1">
                <CheckCircle2 size={12} /> Fetched from ERP
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
              <SourceSpecRow label="Manufacturer" value={source.manufacturer} />
              <SourceSpecRow label="Client Name" value={source.customerName} />
              <SourceSpecRow label="PO No." value={source.poNumber} mono />
              <SourceSpecRow label="Work Order No." value={source.workOrderNo} mono />
              <SourceSpecRow label="Quantity" value={`${source.quantity || 0} ${source.uomCode || 'Nos'}`} />
              <SourceSpecRow label="Item Name" value={source.itemName} />
              <SourceSpecRow label="Part Code" value={source.partCode} mono />
              <SourceSpecRow label="Model" value={source.model || source.itemName} />
              <SourceSpecRow label="Size" value={source.size} mono />
              <SourceSpecRow label="Type" value={source.filterType} />
              <SourceSpecRow label="EU Grade" value={source.euGrade} />
              <SourceSpecRow label="MOC Frame" value={source.mocFrame} />
              <SourceSpecRow label="MOC Media" value={source.mocMedia} />
              <SourceSpecRow label="Efficiency" value={source.efficiency} />
              <SourceSpecRow label="Micron Rating" value={source.micronRating} />
              <SourceSpecRow label="Capacity (CFM)" value={source.capacityCfm} />
            </div>
          </div>

          {/* Certificate Information: Date Tested + Read-Only Auto-Generated Serial Number */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 rounded-xl border border-slate-200 bg-white p-3.5">
            <FormField label="Date Tested" required>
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
                  ? 'Original certificate serial number preserved across revisions.'
                  : 'Consecutive MMYY/000001 sequence assigned atomically upon saving.'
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

            {source.isSerialized && !isReissue && source.serialNumbers?.length > 0 && (
              <div className="md:col-span-2">
                <FormField
                  label="Work Order Unit Reference"
                  required
                  helper={`${source.availableSourceUnits?.length || 0} of ${source.serialNumbers.length} tracked Work Order unit(s) pending certificate`}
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

          {/* Section B: Measured Test Results & Verification */}
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <div className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                Measured Test Results & Verification (Tester Entry)
              </div>
              {(source.ratedInitialPressureDrop || source.ratedFinalPressureDrop || source.ratedTemperature) && (
                <div className="text-[11px] bg-blue-50 text-blue-800 border border-blue-200 rounded px-2 py-0.5 flex items-center gap-1.5">
                  <Info size={12} className="shrink-0" />
                  <span>
                    Filter Master Reference (not measured):
                    {source.ratedInitialPressureDrop ? ` Init ΔP ${source.ratedInitialPressureDrop}` : ''}
                    {source.ratedFinalPressureDrop ? ` | Final ΔP ${source.ratedFinalPressureDrop}` : ''}
                    {source.ratedTemperature ? ` | Rated Temp ${source.ratedTemperature}` : ''}
                  </span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <FormField label="Initial Pressure Drop" required>
                <Input
                  value={initialPressureDrop}
                  onChange={(e) => setInitialPressureDrop(e.target.value)}
                  placeholder="Enter measured Init ΔP (e.g. 25 mm WC)"
                  required
                />
              </FormField>

              <FormField label="Final Pressure Drop" required>
                <Input
                  value={finalPressureDrop}
                  onChange={(e) => setFinalPressureDrop(e.target.value)}
                  placeholder="Enter measured Final ΔP (e.g. 70 mm WC)"
                  required
                />
              </FormField>

              <FormField label="Operating Temperature" required>
                <Input
                  value={operatingTemperature}
                  onChange={(e) => setOperatingTemperature(e.target.value)}
                  placeholder="Enter measured temp (e.g. 28 °C)"
                  required
                />
              </FormField>

              <FormField label="Maximum Operating Temperature" required>
                <Input
                  value={maximumOperatingTemperature}
                  onChange={(e) => setMaximumOperatingTemperature(e.target.value)}
                  placeholder="Enter max operating temp (e.g. 120 °C)"
                  required
                />
              </FormField>

              <FormField
                label={hasMasterFilterCleaning ? 'Filter Cleaning (Auto-Fetched)' : 'Filter Cleaning'}
              >
                <Input
                  value={filterCleaning}
                  onChange={(e) => setFilterCleaning(e.target.value)}
                  readOnly={hasMasterFilterCleaning}
                  disabled={hasMasterFilterCleaning}
                  className={hasMasterFilterCleaning ? 'bg-slate-100 text-slate-700 cursor-not-allowed' : ''}
                  placeholder="e.g. Non-Cleanable / Cleanable"
                />
              </FormField>

              <FormField
                label={hasMasterTestedAsPer ? 'Air Filter Tested As Per (Auto-Fetched)' : 'Air Filter Tested As Per'}
              >
                <Input
                  value={testedAsPer}
                  onChange={(e) => setTestedAsPer(e.target.value)}
                  readOnly={hasMasterTestedAsPer}
                  disabled={hasMasterTestedAsPer}
                  className={hasMasterTestedAsPer ? 'bg-slate-100 text-slate-700 cursor-not-allowed' : ''}
                  placeholder="e.g. EN 1822 / ASHRAE 52.2"
                />
              </FormField>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-700">Comments / Remarks</label>
                <button
                  type="button"
                  onClick={() => setComments((prev) => prev || PRE_TEST_SAMPLE_COMMENT_TEMPLATE)}
                  className="text-[11px] font-medium text-blue-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Sparkles size={11} /> Insert Sample Comment Wording
                </button>
              </div>
              <Textarea
                rows={2}
                value={comments}
                onChange={(e) => setComments(e.target.value)}
                placeholder="Enter actual test observations or certificate remarks..."
              />
            </div>

            {isReissue && (
              <FormField label="Revision / Reissue Reason" required>
                <Input
                  value={revisionReason}
                  onChange={(e) => setRevisionReason(e.target.value)}
                  placeholder="Explain why this certificate is being revised/reissued"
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

export default PreTestCertificateModal;
