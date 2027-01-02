import React, { useState, useEffect, useMemo } from 'react';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import Alert from '../../components/ui/Alert';
import StatusBadge from '../../components/ui/StatusBadge';
import { FormField, Input, Select, Textarea } from '../../components/ui/FormField';
import {
  useGetCertificatePrefillQuery,
  useGetCheckerUsersQuery,
  useSaveAhuTestCertificateDraftMutation,
  useGenerateCertificateMutation,
  useReissueCertificateMutation,
} from '../../features/certificates/certificatesApi';
import {
  AHU_TEST_CERTIFICATE_TEMPLATE,
  formatCertDateInput,
} from '../../constants/certificateTypes';
import {
  buildAhuTestResultPayload,
  createEmptyManualEquipmentRow,
  createEmptyMaterialRow,
  mergeAhuEquipmentRows,
  normalizeMaterialRowsState,
} from './ahuTestUtils';
import { useAuth } from '../../context/AuthContext';
import {
  Award,
  Edit3,
  Lock,
  Plus,
  Save,
  Trash2,
  UserCheck,
} from 'lucide-react';

const ReadOnlyAutoCell = ({ value, mono = false, title }) => (
  <div
    title={title || value || 'Unavailable'}
    className={`w-full rounded-md border border-rose-200 bg-rose-50/70 px-2.5 py-1.5 text-xs font-semibold text-slate-900 flex items-center justify-between gap-1.5 ${mono ? 'font-mono' : ''}`}
  >
    <span className="truncate">{value || '—'}</span>
    <Lock size={11} className="text-rose-500 shrink-0" />
  </div>
);

const AhuTestCertificateModal = ({
  isOpen,
  onClose,
  workOrderId,
  workOrderItemId,
  reissueCertificateData = null,
  onSuccess,
}) => {
  const { user, hasPermission } = useAuth();
  const canCreateCert = hasPermission('CERTIFICATE_CREATE');
  const isReissue = Boolean(reissueCertificateData?._id);

  const {
    data: prefillResponse,
    isLoading: loadingPrefill,
    error: prefillError,
  } = useGetCertificatePrefillQuery(
    { workOrderId, workOrderItemId, certificateType: 'AHU_TEST_CERTIFICATE' },
    { skip: !isOpen || isReissue || !workOrderId || !workOrderItemId }
  );

  const {
    data: checkerData,
    isLoading: loadingCheckers,
    error: checkerError,
  } = useGetCheckerUsersQuery(undefined, {
    skip: !isOpen,
  });

  const [saveDraft, { isLoading: savingDraft }] = useSaveAhuTestCertificateDraftMutation();
  const [generateCertificate, { isLoading: generating }] = useGenerateCertificateMutation();
  const [reissueCertificate, { isLoading: reissuing }] = useReissueCertificateMutation();
  const submitting = savingDraft || generating || reissuing;

  const source = useMemo(() => {
    if (isReissue && reissueCertificateData) {
      const snap = reissueCertificateData.sourceSnapshot || {};
      const existingAuto = Array.isArray(snap.autoEquipmentRows) && snap.autoEquipmentRows.length > 0
        ? snap.autoEquipmentRows
        : (reissueCertificateData.testResults?.equipmentRows || []).filter((r) => r.sourceType === 'AUTO');
      return {
        workOrderId: reissueCertificateData.workOrder?._id || reissueCertificateData.workOrder,
        workOrderItemId: reissueCertificateData.workOrderItem,
        workOrderNo: reissueCertificateData.workOrderNo,
        customerName: reissueCertificateData.customerName,
        customerCode: reissueCertificateData.customerCode,
        poNumber: reissueCertificateData.poNumber,
        ahuName: snap.ahuName || snap.itemName,
        itemName: snap.itemName,
        partCode: snap.partCode,
        batchNo: snap.batchNo || reissueCertificateData.testResults?.batchNo || reissueCertificateData.workOrderNo,
        isBatchAutoFetched: Boolean(snap.isBatchAutoFetched ?? snap.batchNo),
        autoEquipmentRows: existingAuto,
        hasDraft: false,
        draftCertificate: null,
      };
    }
    return prefillResponse?.prefill || null;
  }, [isReissue, reissueCertificateData, prefillResponse]);

  const [testedDate, setTestedDate] = useState(formatCertDateInput(new Date()));
  const [batchNo, setBatchNo] = useState('');
  const [equipmentRows, setEquipmentRows] = useState([]);
  const [materialRows, setMaterialRows] = useState([]);
  const [checkedByUserId, setCheckedByUserId] = useState('');
  const [comments, setComments] = useState('');
  const [revisionReason, setRevisionReason] = useState('');
  const [formError, setFormError] = useState('');
  const [draftNotice, setDraftNotice] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setFormError('');
    setDraftNotice('');
    setRevisionReason('');

    if (isReissue && reissueCertificateData) {
      const tr = reissueCertificateData.testResults || {};
      const snap = reissueCertificateData.sourceSnapshot || {};
      const autoBaseline = Array.isArray(snap.autoEquipmentRows) && snap.autoEquipmentRows.length > 0
        ? snap.autoEquipmentRows
        : (tr.equipmentRows || []).filter((r) => r.sourceType === 'AUTO');
      setTestedDate(formatCertDateInput(reissueCertificateData.testedDate || new Date()));
      setBatchNo(snap.batchNo || tr.batchNo || reissueCertificateData.workOrderNo || '');
      setEquipmentRows(mergeAhuEquipmentRows(autoBaseline, tr.equipmentRows || []));
      setMaterialRows(normalizeMaterialRowsState(tr.materialRows || []));
      setCheckedByUserId(tr.checkedByUser ? String(tr.checkedByUser) : '');
      setComments(reissueCertificateData.comments || '');
      return;
    }

    if (prefillResponse?.prefill) {
      const p = prefillResponse.prefill;
      const draft = p.draftCertificate || null;
      const draftTr = draft?.testResults || {};
      setTestedDate(formatCertDateInput(draft?.testedDate || new Date()));
      setBatchNo(p.batchNo || draftTr.batchNo || p.workOrderNo || '');
      setEquipmentRows(mergeAhuEquipmentRows(p.autoEquipmentRows || [], draftTr.equipmentRows || []));
      setMaterialRows(normalizeMaterialRowsState(draftTr.materialRows || []));
      setCheckedByUserId(draftTr.checkedByUser ? String(draftTr.checkedByUser) : '');
      setComments(draft?.comments || '');
    }
  }, [isOpen, isReissue, reissueCertificateData, prefillResponse]);

  const checkerUsers = checkerData?.users || [];
  const preparedByDisplay = isReissue
    ? (reissueCertificateData?.testResults?.preparedByName ||
      reissueCertificateData?.createdBy?.employee?.fullName ||
      reissueCertificateData?.createdBy?.fullName ||
      reissueCertificateData?.createdBy?.username ||
      user?.employee?.fullName ||
      user?.fullName ||
      user?.username ||
      'Current User')
    : (user?.employee?.fullName || user?.fullName || user?.username || 'Current User');

  const handleEquipmentFieldChange = (rowKey, field, val) => {
    setEquipmentRows((prev) =>
      prev.map((r) => (r.rowKey === rowKey ? { ...r, [field]: val } : r))
    );
  };

  const handleAddManualEquipmentRow = () => {
    setEquipmentRows((prev) => [...prev, createEmptyManualEquipmentRow(prev.length + 1)]);
  };

  const handleRemoveManualEquipmentRow = (rowKey) => {
    setEquipmentRows((prev) => prev.filter((r) => r.rowKey !== rowKey || r.sourceType === 'AUTO'));
  };

  const handleAddMaterialRow = () => {
    setMaterialRows((prev) => [...prev, createEmptyMaterialRow(prev.length + 1)]);
  };

  const handleMaterialFieldChange = (rowKey, field, val) => {
    setMaterialRows((prev) =>
      prev.map((m) => (m.rowKey === rowKey ? { ...m, [field]: val } : m))
    );
  };

  const handleRemoveMaterialRow = (rowKey) => {
    setMaterialRows((prev) => prev.filter((m) => m.rowKey !== rowKey));
  };

  const handleSaveDraft = async () => {
    setFormError('');
    setDraftNotice('');
    try {
      const payload = buildAhuTestResultPayload({
        batchNo: source?.isBatchAutoFetched ? source.batchNo : batchNo,
        equipmentRows,
        materialRows,
        checkedByUserId,
      });
      await saveDraft({
        workOrderId,
        workOrderItemId,
        testedDate,
        testResults: payload,
        comments,
      }).unwrap();
      setDraftNotice('Draft saved successfully. You can return anytime to finish and generate.');
      if (onSuccess) onSuccess(null, { isDraft: true });
    } catch (err) {
      setFormError(err?.data?.message || err?.message || 'Failed to save AHU Test Certificate draft.');
    }
  };

  const handleSubmitFinal = async (e) => {
    e.preventDefault();
    setFormError('');
    setDraftNotice('');

    if (!checkedByUserId) {
      setFormError('Please select a Checked By user before generating the certificate.');
      return;
    }

    const activeEq = equipmentRows.filter(
      (r) => r.sourceType === 'AUTO' || r.equipmentName?.trim() || r.equipmentSerialNo?.trim() || r.testCertificateNo?.trim()
    );
    const activeMat = materialRows.filter(
      (m) => m.equipmentName?.trim() || m.material?.trim() || m.thickness?.trim() || m.testCertificateNo?.trim()
    );
    if (activeEq.length === 0 && activeMat.length === 0) {
      setFormError('At least one Equipment or Material row is required.');
      return;
    }

    for (let i = 0; i < equipmentRows.length; i++) {
      const r = equipmentRows[i];
      if (r.sourceType === 'MANUAL') {
        const hasAny = Boolean(r.equipmentName?.trim() || r.equipmentSerialNo?.trim() || r.testCertificateNo?.trim());
        if (hasAny && !r.equipmentName?.trim()) {
          setFormError(`Manual Equipment row #${i + 1} requires an Equipment Name.`);
          return;
        }
      }
    }

    for (let i = 0; i < materialRows.length; i++) {
      const m = materialRows[i];
      const hasAny = Boolean(m.equipmentName?.trim() || m.material?.trim() || m.thickness?.trim() || m.testCertificateNo?.trim());
      if (hasAny) {
        if (!m.equipmentName?.trim()) {
          setFormError(`Material row #${i + 1} requires an Equipment Name.`);
          return;
        }
        if (!m.material?.trim()) {
          setFormError(`Material row #${i + 1} requires a Material.`);
          return;
        }
      }
    }

    if (isReissue && !revisionReason.trim()) {
      setFormError('Revision Reason is required when reissuing a certificate.');
      return;
    }

    const testResultsPayload = buildAhuTestResultPayload({
      batchNo: source?.isBatchAutoFetched ? source.batchNo : batchNo,
      equipmentRows,
      materialRows,
      checkedByUserId,
    });

    try {
      let res;
      if (isReissue) {
        res = await reissueCertificate({
          certificateId: reissueCertificateData._id,
          testedDate,
          testResults: testResultsPayload,
          comments,
          revisionReason: revisionReason.trim(),
        }).unwrap();
      } else {
        res = await generateCertificate({
          workOrderId,
          workOrderItemId,
          certificateType: 'AHU_TEST_CERTIFICATE',
          testedDate,
          testResults: testResultsPayload,
          comments,
        }).unwrap();
      }
      if (onSuccess) onSuccess(res?.certificate || null, { isDraft: false });
      onClose();
    } catch (err) {
      setFormError(err?.data?.message || err?.message || 'Failed to save AHU Test Certificate.');
    }
  };

  const title = isReissue
    ? `Reissue AHU Test Certificate: ${reissueCertificateData?.certificateNumber || ''}`
    : AHU_TEST_CERTIFICATE_TEMPLATE.title;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      maxWidth="1040px"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            {!isReissue && canCreateCert && source && (
              <Button
                type="button"
                variant="outline"
                onClick={handleSaveDraft}
                disabled={submitting || loadingPrefill}
              >
                <Save size={14} className="mr-1.5" />
                {savingDraft ? 'Saving Draft...' : 'Save Draft'}
              </Button>
            )}
            <Button
              type="submit"
              form="ahu-test-certificate-form"
              variant="primary"
              disabled={submitting || loadingPrefill || !source}
            >
              <Award size={14} className="mr-1.5" />
              {generating
                ? 'Generating...'
                : reissuing
                  ? 'Reissuing...'
                  : isReissue
                    ? 'Confirm Reissue & Generate'
                    : 'Generate Certificate'}
            </Button>
          </div>
        </div>
      }
    >
      {prefillError && !isReissue && (
        <Alert
          type="danger"
          message={prefillError?.data?.message || prefillError?.message || 'Failed to load AHU Test prefill'}
        />
      )}
      {formError && (
        <Alert type="danger" message={formError} onClose={() => setFormError('')} className="mb-3" />
      )}
      {draftNotice && (
        <Alert type="success" message={draftNotice} onClose={() => setDraftNotice('')} className="mb-3" />
      )}

      {loadingPrefill && !isReissue ? (
        <div className="py-10 text-center text-xs text-slate-500">
          Loading AHU equipment & coil assignments...
        </div>
      ) : !source ? null : (
        <form id="ahu-test-certificate-form" onSubmit={handleSubmitFinal} className="space-y-4">
          {/* Header Metadata Bar */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold uppercase tracking-wide text-slate-800">
                  {AHU_TEST_CERTIFICATE_TEMPLATE.title}
                </span>
                {source.hasDraft && !isReissue && (
                  <StatusBadge status="draft" label={`Draft: ${source.draftCertificate?.certificateNumber || 'Saved'}`} />
                )}
                {isReissue && (
                  <StatusBadge status="GENERATED" label={`Reissuing Rev ${reissueCertificateData?.revisionNumber || 0}`} />
                )}
              </div>
              <div className="flex items-center gap-3 text-[11px]">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 font-semibold">
                  <Lock size={10} /> Auto-Fetched (Read-Only)
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
                  <Edit3 size={10} /> Manual Entry (Editable)
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              <div className="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
                <div className="text-[10px] font-semibold uppercase text-slate-500">Client Name</div>
                <div className="text-xs font-semibold text-slate-900 truncate" title={source.customerName}>
                  {source.customerName || '—'}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
                <div className="text-[10px] font-semibold uppercase text-slate-500">Work Order</div>
                <div className="text-xs font-mono font-bold text-slate-900">{source.workOrderNo || '—'}</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
                <div className="text-[10px] font-semibold uppercase text-slate-500">AHU / Product</div>
                <div className="text-xs font-semibold text-slate-900 truncate" title={source.ahuName || source.itemName}>
                  {source.ahuName || source.itemName || '—'}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
                <div className="text-[10px] font-semibold uppercase text-slate-500 mb-0.5 flex items-center justify-between">
                  <span>{AHU_TEST_CERTIFICATE_TEMPLATE.batchPrefix}</span>
                  {source.isBatchAutoFetched && <Lock size={10} className="text-rose-500" />}
                </div>
                {source.isBatchAutoFetched ? (
                  <div className="text-xs font-mono font-bold text-rose-800">{source.batchNo}</div>
                ) : (
                  <Input
                    value={batchNo}
                    onChange={(e) => setBatchNo(e.target.value)}
                    placeholder="Enter Batch No."
                    className="h-7 text-xs font-mono border-emerald-300 bg-emerald-50/30"
                  />
                )}
              </div>
              <div className="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
                <div className="text-[10px] font-semibold uppercase text-slate-500 mb-0.5">Test Date</div>
                <Input
                  type="date"
                  value={testedDate}
                  onChange={(e) => setTestedDate(e.target.value)}
                  className="h-7 text-xs"
                />
              </div>
            </div>
          </div>

          {/* FIRST TABLE: EQUIPMENT DETAILS */}
          <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
            <div className="bg-slate-800 text-white px-3.5 py-2 flex items-center justify-between gap-2">
              <div className="text-xs font-bold tracking-wide uppercase">
                1. {AHU_TEST_CERTIFICATE_TEMPLATE.equipmentSectionTitle}
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleAddManualEquipmentRow}
                className="bg-white/10 text-white border-white/25 hover:bg-white/20 text-[11px] h-7 px-2.5"
              >
                <Plus size={12} className="mr-1" /> Add Equipment Row
              </Button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                  <tr>
                    <th className="px-2.5 py-2 w-14 text-center">SR.NO.</th>
                    <th className="px-2.5 py-2 min-w-[210px]">EQUIPMENT NAME & SR.NO.</th>
                    <th className="px-2.5 py-2 min-w-[180px]">EQUIPMENT SR.NO.</th>
                    <th className="px-2.5 py-2 min-w-[180px]">TEST CERTIFICATE NO.</th>
                    <th className="px-2.5 py-2 w-12 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {equipmentRows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-5 text-center text-slate-500">
                        No auto-fetched components found on this AHU. Click &ldquo;Add Equipment Row&rdquo; to enter manual equipment rows.
                      </td>
                    </tr>
                  ) : (
                    equipmentRows.map((row, idx) => {
                      const isAuto = row.sourceType === 'AUTO';
                      return (
                        <tr key={row.rowKey} className="hover:bg-slate-50/70">
                          <td className="px-2.5 py-2 text-center font-mono font-semibold text-slate-600">
                            {idx + 1}
                          </td>
                          <td className="px-2.5 py-2">
                            {isAuto && row.isEquipmentNameAutoFetched ? (
                              <ReadOnlyAutoCell value={row.equipmentName} />
                            ) : (
                              <Input
                                value={row.equipmentName}
                                onChange={(e) => handleEquipmentFieldChange(row.rowKey, 'equipmentName', e.target.value)}
                                placeholder="e.g. ACTUATOR, FLP LAMP"
                                className="h-8 text-xs border-emerald-300 bg-emerald-50/30"
                              />
                            )}
                          </td>
                          <td className="px-2.5 py-2">
                            {row.isSerialAutoFetched ? (
                              <ReadOnlyAutoCell value={row.equipmentSerialNo} mono />
                            ) : (
                              <Input
                                value={row.equipmentSerialNo}
                                onChange={(e) => handleEquipmentFieldChange(row.rowKey, 'equipmentSerialNo', e.target.value)}
                                placeholder="Enter Serial No."
                                className="h-8 text-xs font-mono border-emerald-300 bg-emerald-50/30"
                              />
                            )}
                          </td>
                          <td className="px-2.5 py-2">
                            {row.isCertNoAutoFetched ? (
                              <ReadOnlyAutoCell value={row.testCertificateNo} mono />
                            ) : (
                              <Input
                                value={row.testCertificateNo}
                                onChange={(e) => handleEquipmentFieldChange(row.rowKey, 'testCertificateNo', e.target.value)}
                                placeholder="Enter Test Certificate No."
                                className="h-8 text-xs font-mono border-emerald-300 bg-emerald-50/30"
                              />
                            )}
                          </td>
                          <td className="px-2.5 py-2 text-center">
                            {!isAuto ? (
                              <button
                                type="button"
                                onClick={() => handleRemoveManualEquipmentRow(row.rowKey)}
                                className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                                title="Remove manual row"
                              >
                                <Trash2 size={14} />
                              </button>
                            ) : (
                              <span className="text-[10px] text-slate-400 font-medium" title="Auto ERP row">
                                ERP
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* SECOND TABLE: MATERIAL DETAILS */}
          <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
            <div className="bg-slate-800 text-white px-3.5 py-2 flex items-center justify-between gap-2">
              <div className="text-xs font-bold tracking-wide uppercase">
                2. {AHU_TEST_CERTIFICATE_TEMPLATE.materialSectionTitle}
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleAddMaterialRow}
                className="bg-white/10 text-white border-white/25 hover:bg-white/20 text-[11px] h-7 px-2.5"
              >
                <Plus size={12} className="mr-1" /> Add Material Row
              </Button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                  <tr>
                    <th className="px-2.5 py-2 w-14 text-center">SR.NO.</th>
                    <th className="px-2.5 py-2 min-w-[170px]">EQUIPMENT NAME</th>
                    <th className="px-2.5 py-2 min-w-[150px]">MATERIAL</th>
                    <th className="px-2.5 py-2 min-w-[120px]">THICKNESS</th>
                    <th className="px-2.5 py-2 min-w-[160px]">TEST CERTIFICATE NO.</th>
                    <th className="px-2.5 py-2 w-12 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {materialRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-3 py-5 text-center text-slate-500">
                        No material rows added yet. Click &ldquo;Add Material Row&rdquo; to enter material details manually.
                      </td>
                    </tr>
                  ) : (
                    materialRows.map((mat, idx) => (
                      <tr key={mat.rowKey} className="hover:bg-slate-50/70">
                        <td className="px-2.5 py-2 text-center font-mono font-semibold text-slate-600">
                          {idx + 1}
                        </td>
                        <td className="px-2.5 py-2">
                          <Input
                            value={mat.equipmentName}
                            onChange={(e) => handleMaterialFieldChange(mat.rowKey, 'equipmentName', e.target.value)}
                            placeholder="Equipment / Section"
                            className="h-8 text-xs border-emerald-300 bg-emerald-50/30"
                          />
                        </td>
                        <td className="px-2.5 py-2">
                          <Input
                            value={mat.material}
                            onChange={(e) => handleMaterialFieldChange(mat.rowKey, 'material', e.target.value)}
                            placeholder="Material Grade / MOC"
                            className="h-8 text-xs border-emerald-300 bg-emerald-50/30"
                          />
                        </td>
                        <td className="px-2.5 py-2">
                          <Input
                            value={mat.thickness}
                            onChange={(e) => handleMaterialFieldChange(mat.rowKey, 'thickness', e.target.value)}
                            placeholder="Thickness"
                            className="h-8 text-xs border-emerald-300 bg-emerald-50/30"
                          />
                        </td>
                        <td className="px-2.5 py-2">
                          <Input
                            value={mat.testCertificateNo}
                            onChange={(e) => handleMaterialFieldChange(mat.rowKey, 'testCertificateNo', e.target.value)}
                            placeholder="Material TC No."
                            className="h-8 text-xs font-mono border-emerald-300 bg-emerald-50/30"
                          />
                        </td>
                        <td className="px-2.5 py-2 text-center">
                          <button
                            type="button"
                            onClick={() => handleRemoveMaterialRow(mat.rowKey)}
                            className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                            title="Remove material row"
                          >
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Signatories & Remarks */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50/70 border border-slate-200 rounded-xl p-3.5">
            <FormField label="Prepared By (Auto-Populated)">
              <div className="h-9 rounded-lg border border-rose-200 bg-rose-50/70 px-3 text-xs font-semibold text-slate-900 flex items-center justify-between">
                <span className="truncate">{preparedByDisplay}</span>
                <Lock size={12} className="text-rose-500 shrink-0" />
              </div>
            </FormField>

            <FormField label="Checked By *" required>
              <div className="relative">
                <Select
                  value={checkedByUserId}
                  onChange={(e) => setCheckedByUserId(e.target.value)}
                  disabled={loadingCheckers}
                >
                  <option value="">
                    {loadingCheckers
                      ? 'Loading ERP users...'
                      : checkerError
                        ? 'Failed to load ERP users'
                        : 'Select Checked By user...'}
                  </option>
                  {checkerUsers.map((u) => (
                    <option key={u._id} value={String(u._id)}>
                      {u.displayName || u.username}
                      {u.employeeCode ? ` (${u.employeeCode})` : ''}
                      {u.roleName ? ` — ${u.roleName}` : ''}
                    </option>
                  ))}
                </Select>
              </div>
            </FormField>

            {isReissue && (
              <FormField label="Revision Reason *" required className="sm:col-span-2">
                <Input
                  value={revisionReason}
                  onChange={(e) => setRevisionReason(e.target.value)}
                  placeholder="Enter reason for certificate revision..."
                />
              </FormField>
            )}

            <FormField label="Comments / Remarks" className="sm:col-span-2">
              <Textarea
                rows={2}
                value={comments}
                onChange={(e) => setComments(e.target.value)}
                placeholder="Optional certificate comments or remarks..."
              />
            </FormField>
          </div>
        </form>
      )}
    </Modal>
  );
};

export default AhuTestCertificateModal;
