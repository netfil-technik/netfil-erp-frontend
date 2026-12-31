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
  COIL_TEST_TEMPLATE,
  formatCertDateDisplay,
  formatCertDateInput,
  getCoilMaterialUtilityConfig,
  getCoilWorkflowBadgeMeta,
  normalizeCoilOptionValue,
  resolveCoilCertificateTemplate,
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

const ALLOWED_COIL_REMARKS = COIL_TEST_TEMPLATE.remarkOptions || ['OK', 'FAILED'];

const normalizeCoilRemarkOption = (val) => {
  const upper = String(val ?? '').trim().toUpperCase();
  return ALLOWED_COIL_REMARKS.includes(upper) ? upper : '';
};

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

const buildInitialInspectionState = (
  defaults = {},
  savedSpecRows = null,
  savedQcRows = null,
  template = COIL_TEST_TEMPLATE
) => {
  const state = {};
  for (const row of template.inspectionRows) {
    const savedSpec = savedSpecRows?.[row.key] || {};
    const savedQc = savedQcRows?.[row.key] || {};
    state[row.key] = {
      specification: savedSpec.specification ?? defaults?.[row.key] ?? '',
      observation: savedQc.observation ?? savedSpec.observation ?? '',
      remark: normalizeCoilRemarkOption(savedQc.remark ?? savedSpec.remark),
      testMethod: savedSpec.testMethod ?? row.defaultMethod ?? '',
    };
  }
  return state;
};

const buildInitialSideState = (rows = [], defaults = {}, savedSide = null) => {
  const state = {};
  for (const r of rows) {
    state[r.key] = savedSide?.[r.key] ?? defaults?.[r.key] ?? '';
  }
  return state;
};

const buildInitialMocState = (defaults = {}, savedMoc = null, template = COIL_TEST_TEMPLATE) => {
  const state = {};
  for (const mr of template.mocRows) {
    const saved = savedMoc?.[mr.key] || {};
    const def = defaults?.[mr.key] || {};
    state[mr.key] = {
      moc: saved.moc ?? def.moc ?? '',
      thickness: saved.thickness ?? def.thickness ?? '',
      uom: saved.uom ?? def.uom ?? mr.defaultUom ?? '',
    };
  }
  return state;
};

const CoilTestCertificateModal = ({
  isOpen,
  onClose,
  workOrderId,
  workOrderItemId,
  ahuCoilAssignmentId = '',
  coilTypeCode = '',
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
    {
      workOrderId,
      workOrderItemId,
      certificateType: 'COIL_TEST_CERTIFICATE',
      ahuCoilAssignmentId,
      coilTypeCode,
    },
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
        quantityDisplay: snap.quantityDisplay || `${reissueCertificateData.quantity || 1} ${reissueCertificateData.uomCode || 'Nos'}`,
        uomCode: reissueCertificateData.uomCode,
        batchNo: snap.batchNo || reissueCertificateData.workOrderNo,
        ahuId: snap.ahuId || reissueCertificateData.ahu || null,
        ahuName: snap.ahuName || snap.itemName || '',
        ahuCoilAssignmentId: snap.ahuCoilAssignmentId || reissueCertificateData.ahuCoilAssignment || null,
        coilTypeCode: snap.coilTypeCode || reissueCertificateData.coilTypeCode || '',
        coilDescription: snap.coilDescription || snap.coilTypeLabel || '',
        coilSizeInch: snap.coilSizeInch || '',
        coilSizeMm: snap.coilSizeMm || '',
        capacityDisplay: snap.capacityDisplay || '',
        fpiSpec: snap.fpiSpec || '',
        tubeDia: snap.tubeDia || '',
        coilTesting: snap.coilTesting || '',
        finMaterial: snap.finMaterial || '',
        tubeMaterial: snap.tubeMaterial || '',
        standardUsed: snap.standardUsed || resolveCoilCertificateTemplate(snap.coilTypeCode || reissueCertificateData.coilTypeCode, reissueCertificateData).standardUsed,
        templateCode: snap.templateCode || '',
        specSourceType: snap.specSourceType || '',
        specSourceLabel: snap.specSourceLabel || '',
        inspectionDefaults: {
          fpi: snap.fpiSpec || '',
          headerConnectionOd: snap.tubeDia || '',
          headerConnInletOd: snap.tubeDia || '',
          headerConnOutletOd: snap.tubeDia || '',
          pressureTest: snap.coilTesting || '',
        },
        airSideDefaults: {},
        liquidSideDefaults: {},
        mocDefaults: {
          coilFins: { moc: snap.finMaterial || '', thickness: '', uom: 'mm' },
          tube: { moc: snap.tubeMaterial || '', thickness: '', uom: 'mm' },
          casing: { moc: '', thickness: '', uom: 'mm' },
          header: { moc: '', thickness: '', uom: '-' },
        },
        serialNumbers: [],
        isSerialized: false,
        serialStatuses: [],
        availableSourceUnits: [],
        serialPreviewFormat: reissueCertificateData.serialNumber || '',
        missingCriticalFields: [],
        inspectionRequest: null,
      };
    }
    return prefillResponse?.prefill || null;
  }, [isReissue, reissueCertificateData, prefillResponse]);

  const activeRequest = source?.inspectionRequest || null;
  const activeTemplate = useMemo(() => {
    if (!isReissue && source?.coilTemplate?.inspectionRows?.length) {
      return source.coilTemplate;
    }
    return resolveCoilCertificateTemplate(
      source?.coilTypeCode || reissueCertificateData?.coilTypeCode || activeRequest?.coilTypeCode,
      isReissue ? reissueCertificateData : (activeRequest || source)
    );
  }, [isReissue, source, reissueCertificateData, activeRequest]);
  const materialUtilityConfig = useMemo(() => {
    const coilCode =
      source?.coilTypeCode || reissueCertificateData?.coilTypeCode || activeRequest?.coilTypeCode || '';
    if (!isReissue && source?.materialUtilityOptions?.coilTypeKey) {
      return source.materialUtilityOptions;
    }
    return getCoilMaterialUtilityConfig(
      coilCode,
      isReissue ? reissueCertificateData : (activeRequest || source)
    );
  }, [isReissue, source, reissueCertificateData, activeRequest]);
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
  const [coilOrientation, setCoilOrientation] = useState('');
  const [tube, setTube] = useState('');
  const [fine, setFine] = useState('');
  const [utility, setUtility] = useState('');
  const [inspectionRows, setInspectionRows] = useState(() => buildInitialInspectionState());
  const [airSide, setAirSide] = useState(() => buildInitialSideState(COIL_TEST_TEMPLATE.airSideRows));
  const [liquidSide, setLiquidSide] = useState(() => buildInitialSideState(COIL_TEST_TEMPLATE.liquidSideRows));
  const [mocRows, setMocRows] = useState(() => buildInitialMocState());
  const [preparedBy, setPreparedBy] = useState('');
  const [checkedBy, setCheckedBy] = useState('');
  const [approvedBy, setApprovedBy] = useState('');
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
          ? `create:${source.workOrderId}:${source.workOrderItemId}:${source.ahuCoilAssignmentId || source.coilTypeCode}:${reqKey}`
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
      const hasSavedTube = tr.tube !== undefined && String(tr.tube).trim() !== '';
      const hasSavedFine = tr.fine !== undefined && String(tr.fine).trim() !== '';
      const hasSavedUtility = tr.utility !== undefined && String(tr.utility).trim() !== '';
      const nextTube = hasSavedTube
        ? normalizeCoilOptionValue(tr.tube, materialUtilityConfig.tubeOptions)
        : (normalizeCoilOptionValue(tr.mocRows?.tube?.moc ?? snap.tubeMaterial, materialUtilityConfig.tubeOptions) ||
          (materialUtilityConfig.tubeOptions[0] || ''));
      const nextFine = hasSavedFine
        ? normalizeCoilOptionValue(tr.fine, materialUtilityConfig.fineOptions)
        : (normalizeCoilOptionValue(tr.mocRows?.coilFins?.moc ?? snap.finMaterial, materialUtilityConfig.fineOptions) ||
          (materialUtilityConfig.fineOptions[0] || ''));
      const nextUtility = hasSavedUtility
        ? (normalizeCoilOptionValue(tr.utility, materialUtilityConfig.utilityOptions) ||
          (materialUtilityConfig.utilityOptions.length === 0 ? tr.utility : ''))
        : (materialUtilityConfig.utilityOptions[0] || snap.utilityDefault || '');
      const initialMoc = buildInitialMocState(source?.mocDefaults, tr.mocRows, activeTemplate);
      if (materialUtilityConfig.hasTubeOptions) {
        initialMoc.tube = { ...(initialMoc.tube || {}), moc: nextTube };
      }
      if (materialUtilityConfig.hasFineOptions) {
        initialMoc.coilFins = { ...(initialMoc.coilFins || {}), moc: nextFine };
      }

      setTestedDate(formatCertDateInput(reissueCertificateData.testedDate));
      setSourceUnitRef(snap.sourceUnitRef || '');
      setBatchNo(tr.batchNo || snap.batchNo || reissueCertificateData.workOrderNo || '');
      setCoilOrientation(tr.coilOrientation || '');
      setTube(nextTube);
      setFine(nextFine);
      setUtility(nextUtility);
      setInspectionRows(buildInitialInspectionState(source?.inspectionDefaults, tr.inspectionRows, tr.inspectionRows, activeTemplate));
      setAirSide(buildInitialSideState(activeTemplate.airSideRows, source?.airSideDefaults, tr.airSide));
      setLiquidSide(buildInitialSideState(activeTemplate.liquidSideRows, source?.liquidSideDefaults, tr.liquidSide));
      setMocRows(initialMoc);
      setPreparedBy(tr.preparedBy || '');
      setCheckedBy(tr.checkedBy || '');
      setApprovedBy(tr.approvedBy || '');
      setComments(reissueCertificateData.comments || '');
    } else if (activeRequest) {
      const sp = activeRequest.specificationSnapshot || {};
      const qc = activeRequest.qcResults || {};
      const hasSavedTube = sp.tube !== undefined && String(sp.tube).trim() !== '';
      const hasSavedFine = sp.fine !== undefined && String(sp.fine).trim() !== '';
      const hasSavedUtility = sp.utility !== undefined && String(sp.utility).trim() !== '';
      const nextTube = hasSavedTube
        ? normalizeCoilOptionValue(sp.tube, materialUtilityConfig.tubeOptions)
        : (normalizeCoilOptionValue(sp.mocRows?.tube?.moc ?? source?.tubeDefault, materialUtilityConfig.tubeOptions) ||
          (materialUtilityConfig.tubeOptions[0] || ''));
      const nextFine = hasSavedFine
        ? normalizeCoilOptionValue(sp.fine, materialUtilityConfig.fineOptions)
        : (normalizeCoilOptionValue(sp.mocRows?.coilFins?.moc ?? source?.fineDefault, materialUtilityConfig.fineOptions) ||
          (materialUtilityConfig.fineOptions[0] || ''));
      const nextUtility = hasSavedUtility
        ? (normalizeCoilOptionValue(sp.utility, materialUtilityConfig.utilityOptions) ||
          (materialUtilityConfig.utilityOptions.length === 0 ? sp.utility : ''))
        : (normalizeCoilOptionValue(source?.utilityDefault, materialUtilityConfig.utilityOptions) ||
          materialUtilityConfig.utilityOptions[0] ||
          source?.utilityDefault ||
          '');
      const initialMoc = buildInitialMocState(source?.mocDefaults, sp.mocRows, activeTemplate);
      if (materialUtilityConfig.hasTubeOptions) {
        initialMoc.tube = { ...(initialMoc.tube || {}), moc: nextTube };
      }
      if (materialUtilityConfig.hasFineOptions) {
        initialMoc.coilFins = { ...(initialMoc.coilFins || {}), moc: nextFine };
      }

      setTestedDate(formatCertDateInput(sp.testedDate));
      setSourceUnitRef(activeRequest.sourceUnitRef || (source?.isSerialized ? (source?.availableSourceUnits?.[0] || '') : ''));
      setBatchNo(sp.batchNo || source?.batchNo || source?.workOrderNo || '');
      setCoilOrientation(sp.coilOrientation || source?.coilOrientation || '');
      setTube(nextTube);
      setFine(nextFine);
      setUtility(nextUtility);
      setInspectionRows(buildInitialInspectionState(source?.inspectionDefaults, sp.inspectionRows, qc.inspectionRows, activeTemplate));
      setAirSide(buildInitialSideState(activeTemplate.airSideRows, source?.airSideDefaults, sp.airSide));
      setLiquidSide(buildInitialSideState(activeTemplate.liquidSideRows, source?.liquidSideDefaults, sp.liquidSide));
      setMocRows(initialMoc);
      setPreparedBy(sp.preparedBy || '');
      setCheckedBy(sp.checkedBy || '');
      setApprovedBy(sp.approvedBy || '');
      setComments(sp.comments || '');
    } else if (source) {
      const nextTube =
        normalizeCoilOptionValue(source.tubeDefault || source.tubeMaterial, materialUtilityConfig.tubeOptions) ||
        (materialUtilityConfig.tubeOptions[0] || '');
      const nextFine =
        normalizeCoilOptionValue(source.fineDefault || source.finMaterial, materialUtilityConfig.fineOptions) ||
        (materialUtilityConfig.fineOptions[0] || '');
      const nextUtility =
        normalizeCoilOptionValue(source.utilityDefault, materialUtilityConfig.utilityOptions) ||
        materialUtilityConfig.utilityOptions[0] ||
        (materialUtilityConfig.utilityOptions.length === 0 ? (source.utilityDefault || '') : '');
      const initialMoc = buildInitialMocState(source.mocDefaults, null, activeTemplate);
      if (materialUtilityConfig.hasTubeOptions) {
        initialMoc.tube = { ...(initialMoc.tube || {}), moc: nextTube };
      } else {
        initialMoc.tube = { ...(initialMoc.tube || {}), moc: '' };
      }
      if (materialUtilityConfig.hasFineOptions) {
        initialMoc.coilFins = { ...(initialMoc.coilFins || {}), moc: nextFine };
      } else {
        initialMoc.coilFins = { ...(initialMoc.coilFins || {}), moc: '' };
      }

      setTestedDate(formatCertDateInput());
      setSourceUnitRef(source.isSerialized ? (source.availableSourceUnits?.[0] || '') : '');
      setBatchNo(source.batchNo || source.workOrderNo || '');
      setCoilOrientation(source.coilOrientation || '');
      setTube(nextTube);
      setFine(nextFine);
      setUtility(nextUtility);
      setInspectionRows(buildInitialInspectionState(source.inspectionDefaults, null, null, activeTemplate));
      setAirSide(buildInitialSideState(activeTemplate.airSideRows, source.airSideDefaults));
      setLiquidSide(buildInitialSideState(activeTemplate.liquidSideRows, source.liquidSideDefaults));
      setMocRows(initialMoc);
      setPreparedBy('');
      setCheckedBy('');
      setApprovedBy('');
      setComments('');
    }
  }, [isOpen, isReissue, reissueCertificateData, source, activeRequest, activeTemplate, materialUtilityConfig]);

  // Clear incompatible Tube / Fine / Utility selections automatically if coil type changes
  useEffect(() => {
    if (!isOpen) return;
    setTube((prev) => {
      if (!materialUtilityConfig.hasTubeOptions) return '';
      if (!prev) return '';
      return normalizeCoilOptionValue(prev, materialUtilityConfig.tubeOptions);
    });
    setFine((prev) => {
      if (!materialUtilityConfig.hasFineOptions) return '';
      if (!prev) return '';
      return normalizeCoilOptionValue(prev, materialUtilityConfig.fineOptions);
    });
    setUtility((prev) => {
      if (!materialUtilityConfig.hasUtilityOptions) {
        return prev && source?.utilityDefault && prev.toUpperCase() === String(source.utilityDefault).trim().toUpperCase()
          ? prev
          : '';
      }
      if (!prev) return '';
      return normalizeCoilOptionValue(prev, materialUtilityConfig.utilityOptions);
    });
  }, [isOpen, materialUtilityConfig, source?.utilityDefault]);

  const handleTubeChange = (val) => {
    setTube(val);
    setMocRows((prev) => ({
      ...prev,
      tube: { ...(prev.tube || {}), moc: val },
    }));
  };

  const handleFineChange = (val) => {
    setFine(val);
    setMocRows((prev) => ({
      ...prev,
      coilFins: { ...(prev.coilFins || {}), moc: val },
    }));
  };

  const handleInspectionChange = (rowKey, field, val) => {
    setInspectionRows((prev) => ({
      ...prev,
      [rowKey]: {
        ...(prev[rowKey] || {}),
        [field]: val,
      },
    }));
  };

  const handleMocChange = (rowKey, field, val) => {
    setMocRows((prev) => ({
      ...prev,
      [rowKey]: {
        ...(prev[rowKey] || {}),
        [field]: val,
      },
    }));
  };

  // Build strict Certificate-Team-only Specification payload (NEVER includes QC observation or remark)
  const buildSpecOnlyPayload = () => {
    const specInspection = {};
    for (const r of activeTemplate.inspectionRows) {
      const entry = inspectionRows[r.key] || {};
      specInspection[r.key] = {
        specification: String(entry.specification ?? '').trim(),
        testMethod: String(entry.testMethod ?? '').trim(),
      };
    }

    const cleanAir = {};
    for (const r of activeTemplate.airSideRows) {
      cleanAir[r.key] = String(airSide[r.key] ?? '').trim();
    }

    const cleanLiq = {};
    for (const r of activeTemplate.liquidSideRows) {
      cleanLiq[r.key] = String(liquidSide[r.key] ?? '').trim();
    }

    const cleanMoc = {};
    for (const mr of activeTemplate.mocRows) {
      const entry = mocRows[mr.key] || {};
      const syncedMoc =
        mr.key === 'tube' && materialUtilityConfig.hasTubeOptions
          ? tube
          : (mr.key === 'coilFins' && materialUtilityConfig.hasFineOptions ? fine : entry.moc);
      cleanMoc[mr.key] = {
        moc: String(syncedMoc ?? '').trim(),
        thickness: String(entry.thickness ?? '').trim(),
        uom: String(entry.uom ?? '').trim(),
      };
    }

    return {
      testedDate,
      batchNo: batchNo.trim(),
      coilOrientation: coilOrientation.trim(),
      templateFamily: materialUtilityConfig.templateFamily,
      tube: materialUtilityConfig.hasTubeOptions ? tube.trim() : '',
      fine: materialUtilityConfig.hasFineOptions ? fine.trim() : '',
      utility: utility.trim(),
      inspectionRows: specInspection,
      airSide: cleanAir,
      liquidSide: cleanLiq,
      mocRows: cleanMoc,
      preparedBy: preparedBy.trim(),
      checkedBy: checkedBy.trim(),
      approvedBy: approvedBy.trim(),
      comments: comments.trim(),
    };
  };

  const validateSpecBeforeSendToQc = () => {
    if (!source) return 'Unable to load Work Order AHU coil details.';
    if (source.missingCriticalFields?.length > 0) {
      return `Missing required ERP source fields: ${source.missingCriticalFields.join(', ')}`;
    }
    if (!testedDate) return 'Test Date is required.';
    if (source.isSerialized && !sourceUnitRef) {
      return 'Please select the Work Order unit reference to inspect.';
    }
    const reqRow = activeTemplate.inspectionRows.find((r) => r.required || r.key === 'pressureTest');
    const ptSpec = reqRow ? String(inspectionRows[reqRow.key]?.specification || '').trim() : '';
    if (reqRow && !ptSpec) {
      return `Please enter Specification for ${reqRow.description} before sending to QC.`;
    }
    if (materialUtilityConfig.hasTubeOptions && !normalizeCoilOptionValue(tube, materialUtilityConfig.tubeOptions)) {
      return 'Please select a valid Tube option.';
    }
    if (materialUtilityConfig.hasFineOptions && !normalizeCoilOptionValue(fine, materialUtilityConfig.fineOptions)) {
      return 'Please select a valid Fine option.';
    }
    if (materialUtilityConfig.hasUtilityOptions && !normalizeCoilOptionValue(utility, materialUtilityConfig.utilityOptions)) {
      return 'Please select a valid Utility option.';
    }
    return '';
  };

  const handleSaveDraft = async () => {
    if (submitting || !isSpecEditable || !source) return;
    setFormError('');
    if (!testedDate) {
      setFormError('Test Date is required.');
      return;
    }
    if (source.isSerialized && !activeRequest && !sourceUnitRef) {
      setFormError('Please select the Work Order unit reference.');
      return;
    }

    try {
      const specBody = buildSpecOnlyPayload();
      const res = await saveDraftMutation({
        ...(activeRequest?._id ? { requestId: activeRequest._id } : {}),
        workOrderId: source.workOrderId,
        workOrderItemId: source.workOrderItemId,
        ...(source.ahuCoilAssignmentId ? { ahuCoilAssignmentId: source.ahuCoilAssignmentId } : {}),
        ...(source.coilTypeCode ? { coilTypeCode: source.coilTypeCode } : {}),
        ...(source.isSerialized && sourceUnitRef ? { sourceUnitRef } : {}),
        ...specBody,
      }).unwrap();

      refetchPrefill();
      if (onSuccess) onSuccess(null, res?.message || 'Coil specification draft saved.');
    } catch (err) {
      setFormError(err?.data?.message || err?.message || 'Failed to save coil specification draft.');
    }
  };

  const handleSendToQc = async () => {
    if (submitting || !isSpecEditable || !source) return;
    setFormError('');
    const errMsg = validateSpecBeforeSendToQc();
    if (errMsg) {
      setFormError(errMsg);
      return;
    }

    try {
      const specBody = buildSpecOnlyPayload();
      let targetReqId = activeRequest?._id;
      if (!targetReqId) {
        const draftRes = await saveDraftMutation({
          workOrderId: source.workOrderId,
          workOrderItemId: source.workOrderItemId,
          ...(source.ahuCoilAssignmentId ? { ahuCoilAssignmentId: source.ahuCoilAssignmentId } : {}),
          ...(source.coilTypeCode ? { coilTypeCode: source.coilTypeCode } : {}),
          ...(source.isSerialized && sourceUnitRef ? { sourceUnitRef } : {}),
          ...specBody,
        }).unwrap();
        targetReqId = draftRes?.inspectionRequest?._id;
      }

      if (!targetReqId) {
        setFormError('Unable to initialize inspection request before sending to QC.');
        return;
      }

      const qcRes = await sendToQcMutation({
        requestId: targetReqId,
        workOrderId: source.workOrderId,
        ...specBody,
      }).unwrap();

      if (onSuccess) {
        onSuccess(null, qcRes?.message || 'Specification sent to Quality Control (PENDING_QC).');
      }
      onClose();
    } catch (err) {
      setFormError(err?.data?.message || err?.message || 'Failed to send coil specifications to QC.');
    }
  };

  const handleGenerateFinalCertificate = async () => {
    if (submitting || !canGenerateFinal || !source || !activeRequest) return;
    setFormError('');
    try {
      const result = await generateCertificate({
        workOrderId: source.workOrderId,
        workOrderItemId: source.workOrderItemId,
        certificateType: 'COIL_TEST_CERTIFICATE',
        coilInspectionRequestId: activeRequest._id,
        ...(source.ahuCoilAssignmentId ? { ahuCoilAssignmentId: source.ahuCoilAssignmentId } : {}),
        ...(source.coilTypeCode ? { coilTypeCode: source.coilTypeCode } : {}),
        ...(activeRequest.sourceUnitRef ? { sourceUnitRef: activeRequest.sourceUnitRef } : {}),
        comments: comments.trim(),
      }).unwrap();

      if (onSuccess) {
        onSuccess(result?.certificate, `Coil Test Certificate ${result?.certificate?.certificateNumber || ''} generated.`);
      }
      onClose();
    } catch (err) {
      setFormError(err?.data?.message || err?.message || 'Failed to generate Coil Test Certificate.');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setFormError('');

    if (!source) {
      setFormError('Unable to load Work Order AHU coil details.');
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

    // Existing Reissue flow for previously generated Coil Test Certificates
    if (source.missingCriticalFields?.length > 0) {
      setFormError(`Missing required ERP source fields: ${source.missingCriticalFields.join(', ')}`);
      return;
    }
    if (!testedDate) {
      setFormError('Test Date is required.');
      return;
    }
    const reqRow = activeTemplate.inspectionRows.find((r) => r.required || r.key === 'pressureTest');
    const ptRow = reqRow ? (inspectionRows[reqRow.key] || {}) : {};
    if (reqRow && (!String(ptRow.observation || '').trim() || !normalizeCoilRemarkOption(ptRow.remark))) {
      setFormError(`Please enter measured Observation and Remark (OK or FAILED) for ${reqRow.description}.`);
      return;
    }
    for (const r of activeTemplate.inspectionRows) {
      const rawRem = String(inspectionRows[r.key]?.remark ?? '').trim();
      if (rawRem && !ALLOWED_COIL_REMARKS.includes(rawRem.toUpperCase())) {
        setFormError(`Invalid remark for ${r.description}. Allowed values: ${ALLOWED_COIL_REMARKS.join(', ')}.`);
        return;
      }
    }
    if (!revisionReason.trim()) {
      setFormError('Please provide a reason for reissuing this Coil Test Certificate.');
      return;
    }
    if (materialUtilityConfig.hasTubeOptions && !normalizeCoilOptionValue(tube, materialUtilityConfig.tubeOptions)) {
      setFormError('Please select a valid Tube option.');
      return;
    }
    if (materialUtilityConfig.hasFineOptions && !normalizeCoilOptionValue(fine, materialUtilityConfig.fineOptions)) {
      setFormError('Please select a valid Fine option.');
      return;
    }
    if (materialUtilityConfig.hasUtilityOptions && !normalizeCoilOptionValue(utility, materialUtilityConfig.utilityOptions)) {
      setFormError('Please select a valid Utility option.');
      return;
    }

    try {
      const cleanInspection = {};
      for (const r of activeTemplate.inspectionRows) {
        const entry = inspectionRows[r.key] || {};
        cleanInspection[r.key] = {
          specification: String(entry.specification ?? '').trim(),
          observation: String(entry.observation ?? '').trim(),
          remark: normalizeCoilRemarkOption(entry.remark),
          testMethod: String(entry.testMethod ?? '').trim(),
        };
      }
      const specBase = buildSpecOnlyPayload();
      const result = await reissueCertificate({
        certificateId: reissueCertificateData._id,
        workOrderId: reissueCertificateData.workOrder?._id || reissueCertificateData.workOrder,
        testedDate,
        testResults: {
          templateFamily: specBase.templateFamily,
          tube: specBase.tube,
          fine: specBase.fine,
          utility: specBase.utility,
          batchNo: specBase.batchNo,
          coilOrientation: specBase.coilOrientation,
          inspectionRows: cleanInspection,
          airSide: specBase.airSide,
          liquidSide: specBase.liquidSide,
          mocRows: specBase.mocRows,
          preparedBy: specBase.preparedBy,
          checkedBy: specBase.checkedBy,
          approvedBy: specBase.approvedBy,
        },
        comments: comments.trim(),
        revisionReason: revisionReason.trim(),
      }).unwrap();

      if (onSuccess) {
        onSuccess(result?.certificate);
      }
      onClose();
    } catch (err) {
      setFormError(err?.data?.message || err?.message || 'Failed to reissue Coil Test Certificate.');
    }
  };

  const prefillErrMsg = (prefillError && !prefillError?.isCancelled)
    ? prefillError?.data?.message || prefillError?.message || 'Failed to fetch Work Order AHU coil details'
    : '';

  const serialStatusMap = useMemo(() => {
    const map = new Map();
    (source?.serialStatuses || []).forEach((s) => map.set(s.sourceUnitRef, s));
    return map;
  }, [source]);

  const readOnlySerialDisplay = isReissue
    ? (reissueCertificateData?.serialNumber || '—')
    : `Auto-generated on final PDF (${source?.serialPreviewFormat || 'MMYY/000001'})`;

  const wfBadgeMeta = getCoilWorkflowBadgeMeta(workflowStatus, qcOutcome);

  const modalTitle = isReissue
    ? `Reissue Coil Test Certificate: ${reissueCertificateData?.certificateNumber}`
    : isReviewMode
      ? `Coil Inspection Review${activeRequest?.requestNumber ? ` — ${activeRequest.requestNumber}` : ''}`
      : `Prepare Coil Specifications${source?.coilDescription ? ` — ${source.coilDescription}` : ''}`;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={modalTitle}
      maxWidth="1040px"
      footer={
        <div className="flex flex-wrap items-center justify-between w-full gap-2">
          <div className="text-[11px] text-slate-500">
            {source?.standardUsed || activeTemplate.standardUsed} • Certificate Team sets specifications; QC Team records observations & remarks.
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
                <Award size={15} className="mr-1.5" /> Generate Coil Certificate PDF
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
          <span>Fetching Work Order, AHU & Coil technical configuration...</span>
        </div>
      ) : !source ? null : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {source.missingCriticalFields?.length > 0 && (
            <Alert
              type="danger"
              message={`Cannot proceed. Missing required ERP source fields: ${source.missingCriticalFields.join(', ')}`}
            />
          )}

          {/* Workflow Status & Audit Strip */}
          {!isReissue && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {activeRequest?.requestNumber && (
                    <span className="font-mono text-xs font-bold text-slate-900">{activeRequest.requestNumber}</span>
                  )}
                  <StatusBadge status={wfBadgeMeta.status} label={wfBadgeMeta.label} />
                  {activeRequest?.qcResults?.overallQcResult && activeRequest.qcResults.overallQcResult !== 'PENDING' && (
                    <StatusBadge
                      status={activeRequest.qcResults.overallQcResult === 'PASSED' ? 'active' : 'rejected'}
                      label={`QC Result: ${activeRequest.qcResults.overallQcResult}`}
                    />
                  )}
                </div>
                <div className="text-[11px] text-slate-500">
                  {isSpecEditable
                    ? 'Step 1 (Certificate Team): Enter Specification details & click Send to QC.'
                    : workflowStatus === 'READY_FOR_CERTIFICATE'
                      ? 'QC Passed: Review specifications & QC measurements and generate final Certificate PDF.'
                      : 'Read-only view.'}
                </div>
              </div>

              {activeRequest && (
                <div className="text-[11px] text-slate-600 flex flex-wrap gap-x-3 gap-y-0.5">
                  {activeRequest.specSubmittedAt && (
                    <span>
                      Sent to QC by <strong>{activeRequest.specSubmittedBy?.fullName || activeRequest.specSubmittedBy?.username || 'Certificate Team'}</strong> ({formatCertDateDisplay(activeRequest.specSubmittedAt)})
                    </span>
                  )}
                  {activeRequest.qcSubmittedAt && (
                    <span>
                      • QC Completed by <strong>{activeRequest.qcSubmittedBy?.fullName || activeRequest.qcSubmittedBy?.username || 'QC'}</strong> ({formatCertDateDisplay(activeRequest.qcSubmittedAt)})
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {!isReissue && workflowStatus === 'RETURNED_FOR_CORRECTION' && activeRequest?.returnReason && (
            <Alert
              type="warning"
              message={`Returned by QC (${activeRequest.returnedBy?.fullName || activeRequest.returnedBy?.username || 'QC'}): ${activeRequest.returnReason}. Revise specifications below and click Send to QC.`}
            />
          )}

          {!isReissue && (workflowStatus === 'PENDING_QC' || workflowStatus === 'QC_IN_PROGRESS') && (
            <Alert
              type="info"
              message="Inspection request is currently in the Quality Control queue. Final certificate generation remains locked until QC submits observations & remarks."
            />
          )}

          {!isReissue && qcOutcome === 'FAILED' && (
            <Alert
              type="danger"
              message={`QC inspection recorded FAILED parameter(s): ${(activeRequest?.qcResults?.failedParameters || []).join(', ') || 'See table below'}. A passing Coil Test Certificate cannot be generated until QC returns the request or re-inspects.`}
            />
          )}

          {/* Section A: Locked ERP Source Snapshot */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 uppercase tracking-wide">
                <FileCheck2 size={14} className="text-blue-600" />
                Work Order, AHU & Coil Details (Fetched from ERP)
              </div>
              <span className="text-[11px] font-medium text-emerald-700 flex items-center gap-1">
                <CheckCircle2 size={12} /> {source.specSourceLabel || 'Fetched from ERP'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
              <SourceSpecRow label="Client Name" value={source.customerName} />
              <SourceSpecRow label="Description (Coil Type)" value={source.coilDescription} />
              <SourceSpecRow label="Coil Size (Inch)" value={source.coilSizeInch} mono />
              <SourceSpecRow label="Coil Size (mm)" value={source.coilSizeMm} mono />
              <SourceSpecRow label="Capacity" value={source.capacityDisplay} />
              <SourceSpecRow label="Quantity" value={source.quantityDisplay} />
              <SourceSpecRow label="AHU Name" value={source.ahuName || source.itemName} />
              <SourceSpecRow label="Work Order No." value={source.workOrderNo} mono />
              <SourceSpecRow label="Template Family" value={`${materialUtilityConfig.templateFamilyLabel} TEMPLATE`} />
            </div>
          </div>

          {/* Section B: Header Test Meta */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
            <FormField label="Test Date" required>
              <Input
                type="date"
                value={testedDate}
                onChange={(e) => setTestedDate(e.target.value)}
                disabled={isReviewMode}
                required
              />
            </FormField>

            <FormField label="Sr.No. (Auto-Generated)">
              <Input
                value={readOnlySerialDisplay}
                readOnly
                disabled
                className="bg-slate-100 text-slate-700 font-mono font-semibold cursor-not-allowed"
              />
            </FormField>

            <FormField label="Batch No.">
              <Input
                value={batchNo}
                onChange={(e) => setBatchNo(e.target.value)}
                readOnly={isReissue || isReviewMode}
                disabled={isReissue || isReviewMode}
                placeholder="e.g. XC061 or WO No."
              />
            </FormField>

            <FormField label="Coil Orientation">
              <Select
                value={coilOrientation}
                onChange={(e) => setCoilOrientation(e.target.value)}
                disabled={isReviewMode}
              >
                <option value="">-- Select Orientation --</option>
                {COIL_TEST_TEMPLATE.orientationOptions.map((opt) => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </Select>
            </FormField>

            <FormField label="Tube" required={materialUtilityConfig.hasTubeOptions}>
              {materialUtilityConfig.hasTubeOptions ? (
                <Select
                  value={tube}
                  onChange={(e) => handleTubeChange(e.target.value)}
                  disabled={isReviewMode}
                  data-coil-select="tube"
                  required
                >
                  <option value="">-- Select Tube --</option>
                  {materialUtilityConfig.tubeOptions.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </Select>
              ) : (
                <Select value="-" disabled data-coil-select="tube" aria-label="Tube">
                  <option value="-">- (Not Configured)</option>
                </Select>
              )}
            </FormField>

            <FormField label="Fine" required={materialUtilityConfig.hasFineOptions}>
              {materialUtilityConfig.hasFineOptions ? (
                <Select
                  value={fine}
                  onChange={(e) => handleFineChange(e.target.value)}
                  disabled={isReviewMode}
                  data-coil-select="fine"
                  required
                >
                  <option value="">-- Select Fine --</option>
                  {materialUtilityConfig.fineOptions.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </Select>
              ) : (
                <Select value="-" disabled data-coil-select="fine" aria-label="Fine">
                  <option value="-">- (Not Configured)</option>
                </Select>
              )}
            </FormField>

            <FormField label="Utility" required={materialUtilityConfig.hasUtilityOptions}>
              {materialUtilityConfig.hasUtilityOptions ? (
                <Select
                  value={utility}
                  onChange={(e) => setUtility(e.target.value)}
                  disabled={isReviewMode}
                  data-coil-select="utility"
                  required
                >
                  <option value="">-- Select Utility --</option>
                  {materialUtilityConfig.utilityOptions.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </Select>
              ) : (
                <Select value={utility || '-'} disabled data-coil-select="utility" aria-label="Utility">
                  <option value={utility || '-'}>{utility || '- (Follows Business Config)'}</option>
                </Select>
              )}
            </FormField>

            {source.isSerialized && !isReissue && !activeRequest && source.serialNumbers?.length > 0 && (
              <div className="sm:col-span-2 lg:col-span-4">
                <FormField
                  label="Work Order AHU Unit Reference"
                  required
                  helper={`${source.availableSourceUnits?.length || 0} of ${source.serialNumbers.length} unit(s) pending`}
                >
                  <Select
                    value={sourceUnitRef}
                    onChange={(e) => setSourceUnitRef(e.target.value)}
                    required
                  >
                    <option value="">-- Select Pending AHU Unit --</option>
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

          {/* Section C: 9-Row Inspection Table */}
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="bg-slate-50 px-3.5 py-2 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wide text-slate-800">
                Coil Inspection & Test Measurements
              </span>
              <span className="text-[11px] text-slate-500">
                {isReissue
                  ? 'Pressure Test Observation & Remark are required'
                  : 'Specifications owned by Certificate Team • Observations & OK/FAILED Remarks owned by QC Team'}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead className="bg-slate-50/70 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-2.5 py-2 text-center w-12">{activeTemplate.inspectionColumnLabels?.srNo || 'Sr.No.'}</th>
                    <th className="px-2.5 py-2 text-left min-w-[170px]">{activeTemplate.inspectionColumnLabels?.description || 'Description'}</th>
                    <th className="px-2.5 py-2 text-left min-w-[140px]">{activeTemplate.inspectionColumnLabels?.specification || 'Specification'}</th>
                    <th className="px-2.5 py-2 text-left min-w-[140px]">{activeTemplate.inspectionColumnLabels?.observation || 'Observation'} (QC)</th>
                    <th className="px-2.5 py-2 text-left min-w-[120px]">{activeTemplate.inspectionColumnLabels?.remark || 'Remark'} (QC)</th>
                    <th className="px-2.5 py-2 text-left min-w-[130px]">{activeTemplate.inspectionColumnLabels?.method || 'Test Method/Instrument'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeTemplate.inspectionRows.map((row) => {
                    const entry = inspectionRows[row.key] || {};
                    const isPressure = Boolean(row.required || row.key === 'pressureTest');
                    return (
                      <tr key={row.key} className="hover:bg-slate-50/50">
                        <td className="px-2.5 py-1.5 text-center font-mono text-slate-500 font-semibold">
                          {row.srNo}
                        </td>
                        <td className="px-2.5 py-1.5 font-semibold text-slate-800">
                          {row.description}
                          {isPressure && <span className="text-red-500 ml-0.5">*</span>}
                          {row.uom && <span className="text-[10.5px] font-normal text-slate-400 ml-1">({row.uom})</span>}
                        </td>
                        <td className="px-2 py-1.5">
                          <Input
                            value={entry.specification || ''}
                            onChange={(e) => handleInspectionChange(row.key, 'specification', e.target.value)}
                            placeholder={isPressure ? 'Required spec *' : (row.uom ? `Spec (${row.uom})` : 'Specification')}
                            disabled={isReviewMode}
                            readOnly={isReviewMode}
                            required={isPressure && isSpecEditable}
                            data-cert-spec-row={row.key}
                            className={`h-8 text-xs ${isReviewMode ? 'bg-slate-100 text-slate-700 cursor-not-allowed' : ''}`}
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          {isReissue ? (
                            <Input
                              value={entry.observation || ''}
                              onChange={(e) => handleInspectionChange(row.key, 'observation', e.target.value)}
                              placeholder={isPressure ? 'Measured pressure *' : (row.uom ? `Observed (${row.uom})` : 'Observation')}
                              className="h-8 text-xs"
                              required={isPressure}
                            />
                          ) : (
                            <div
                              data-cert-qc-obs-locked={row.key}
                              className="h-8 px-2.5 flex items-center rounded border border-slate-200 bg-slate-50 text-xs text-slate-600 font-medium"
                              title="Only Quality Control can enter measured observations"
                            >
                              {entry.observation || (
                                <span className="text-slate-400 italic text-[11px] flex items-center gap-1">
                                  <Lock size={10} /> QC Team Only
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="px-2 py-1.5">
                          {isReissue ? (
                            <select
                              value={entry.remark || ''}
                              onChange={(e) => handleInspectionChange(row.key, 'remark', e.target.value)}
                              required={isPressure}
                              aria-label={`${row.description} Remark`}
                              data-remark-row={row.key}
                              className={`w-full h-8 px-2.5 py-1 border border-slate-300 rounded text-xs bg-white outline-none transition-all focus:border-blue-600 focus:ring-2 focus:ring-blue-100 cursor-pointer ${
                                entry.remark === 'OK'
                                  ? 'text-emerald-700 font-semibold'
                                  : entry.remark === 'FAILED'
                                    ? 'text-red-600 font-semibold'
                                    : 'text-slate-500'
                              }`}
                            >
                              <option value="">{isPressure ? 'Select *' : 'Select'}</option>
                              {ALLOWED_COIL_REMARKS.map((opt) => (
                                <option key={opt} value={opt} className="text-slate-800 font-medium">
                                  {opt}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <div
                              data-cert-qc-remark-locked={row.key}
                              className="h-8 px-2.5 flex items-center justify-center rounded border border-slate-200 bg-slate-50 text-xs font-semibold"
                              title="Only Quality Control can select OK / FAILED remark"
                            >
                              {entry.remark ? (
                                <span className={entry.remark === 'FAILED' ? 'text-red-600' : 'text-emerald-700'}>
                                  {entry.remark}
                                </span>
                              ) : (
                                <span className="text-slate-400 font-normal italic text-[11px] flex items-center gap-1">
                                  <Lock size={10} /> QC Only
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="px-2 py-1.5">
                          <Input
                            value={entry.testMethod || ''}
                            onChange={(e) => handleInspectionChange(row.key, 'testMethod', e.target.value)}
                            placeholder={row.defaultMethod}
                            disabled={isReviewMode}
                            readOnly={isReviewMode}
                            className={`h-8 text-xs ${isReviewMode ? 'bg-slate-100 text-slate-600 cursor-not-allowed' : ''}`}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Section D: Air Side & Liquid/Steam Side Information */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="bg-slate-50 px-3.5 py-2 border-b border-slate-200 text-xs font-bold uppercase tracking-wide text-slate-800">
                {activeTemplate.airSideTitle || 'Air Side Information'}
              </div>
              <div className="p-3 space-y-2">
                {activeTemplate.airSideRows.map((r) => (
                  <div key={r.key} className="grid grid-cols-12 items-center gap-2 text-xs">
                    <div className="col-span-6 font-medium text-slate-700">{r.label}</div>
                    <div className="col-span-4">
                      <Input
                        value={airSide[r.key] || ''}
                        onChange={(e) => setAirSide((prev) => ({ ...prev, [r.key]: e.target.value }))}
                        placeholder="Value"
                        disabled={isReviewMode}
                        readOnly={isReviewMode}
                        className="h-8 text-xs"
                      />
                    </div>
                    <div className="col-span-2 text-center font-mono text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded py-1.5">
                      {r.uom || '—'}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="bg-slate-50 px-3.5 py-2 border-b border-slate-200 text-xs font-bold uppercase tracking-wide text-slate-800">
                {activeTemplate.liquidSideTitle || 'Liquid Side Information'}
              </div>
              <div className="p-3 space-y-2">
                {activeTemplate.liquidSideRows.map((r, idx) => {
                  const rowLabel =
                    idx === 0 && r.key === 'liquidTypePercent' && utility
                      ? `Liquid Type: ${utility}`
                      : r.label;
                  return (
                  <div key={r.key} className="grid grid-cols-12 items-center gap-2 text-xs">
                    <div className="col-span-6 font-medium text-slate-700">{rowLabel}</div>
                    <div className="col-span-4">
                      <Input
                        value={liquidSide[r.key] || ''}
                        onChange={(e) => setLiquidSide((prev) => ({ ...prev, [r.key]: e.target.value }))}
                        placeholder="Value"
                        disabled={isReviewMode}
                        readOnly={isReviewMode}
                        className="h-8 text-xs"
                      />
                    </div>
                    <div className="col-span-2 text-center font-mono text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded py-1.5">
                      {r.uom || '—'}
                    </div>
                  </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Section E: Material of Construction & Signatories */}
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="bg-slate-50 px-3.5 py-2 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wide text-slate-800">
                {activeTemplate.mocTitle || 'Material of Construction'}
              </span>
              <span className="text-[11px] font-semibold text-slate-700 flex items-center gap-1">
                <ShieldCheck size={13} className="text-blue-600" />
                {source?.standardUsed || activeTemplate.standardUsed}
              </span>
            </div>
            <div className="p-3">
              <table className="w-full border-collapse text-xs">
                <thead className="text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-1.5 px-2 text-left">{activeTemplate.mocColumns?.description || 'Description'}</th>
                    <th className="py-1.5 px-2 text-left">{activeTemplate.mocColumns?.moc || 'MOC'}</th>
                    <th className="py-1.5 px-2 text-left">{activeTemplate.mocColumns?.thickness || 'Thickness / Size'}</th>
                    <th className="py-1.5 px-2 text-left w-24">{activeTemplate.mocColumns?.uom || 'UOM'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeTemplate.mocRows.map((mr) => {
                    const entry = mocRows[mr.key] || {};
                    const isControlledByDropdown =
                      (mr.key === 'tube' && materialUtilityConfig.hasTubeOptions) ||
                      (mr.key === 'coilFins' && materialUtilityConfig.hasFineOptions) ||
                      ((mr.key === 'tube' || mr.key === 'coilFins') && materialUtilityConfig.coilTypeKey === 'DY');
                    const displayMocValue =
                      mr.key === 'tube'
                        ? (materialUtilityConfig.hasTubeOptions ? tube : (materialUtilityConfig.coilTypeKey === 'DY' ? '-' : entry.moc || ''))
                        : (mr.key === 'coilFins'
                          ? (materialUtilityConfig.hasFineOptions ? fine : (materialUtilityConfig.coilTypeKey === 'DY' ? '-' : entry.moc || ''))
                          : (entry.moc || ''));
                    return (
                      <tr key={mr.key}>
                        <td className="py-1.5 px-2 font-semibold text-slate-800">{mr.description}</td>
                        <td className="py-1.5 px-2">
                          <Input
                            value={displayMocValue}
                            onChange={(e) => handleMocChange(mr.key, 'moc', e.target.value)}
                            placeholder="MOC"
                            disabled={isReviewMode || isControlledByDropdown}
                            readOnly={isReviewMode || isControlledByDropdown}
                            className={`h-8 text-xs ${isControlledByDropdown ? 'bg-slate-100 text-slate-700 cursor-not-allowed' : ''}`}
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <Input
                            value={entry.thickness || ''}
                            onChange={(e) => handleMocChange(mr.key, 'thickness', e.target.value)}
                            placeholder="Thickness / size"
                            disabled={isReviewMode}
                            readOnly={isReviewMode}
                            className="h-8 text-xs"
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <Input
                            value={entry.uom || ''}
                            onChange={(e) => handleMocChange(mr.key, 'uom', e.target.value)}
                            placeholder={mr.defaultUom}
                            disabled={isReviewMode}
                            readOnly={isReviewMode}
                            className="h-8 text-xs"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Section F: Signatories & Notes */}
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <FormField label="Prepared By (Optional)">
                <Input
                  value={preparedBy}
                  onChange={(e) => setPreparedBy(e.target.value)}
                  disabled={isReviewMode}
                  readOnly={isReviewMode}
                  placeholder="Engineer / Spec author"
                />
              </FormField>
              <FormField label="Checked By (Optional)">
                <Input
                  value={checkedBy}
                  onChange={(e) => setCheckedBy(e.target.value)}
                  disabled={isReviewMode}
                  readOnly={isReviewMode}
                  placeholder="QC / Checker name"
                />
              </FormField>
              <FormField label="Approved By (Optional)">
                <Input
                  value={approvedBy}
                  onChange={(e) => setApprovedBy(e.target.value)}
                  disabled={isReviewMode}
                  readOnly={isReviewMode}
                  placeholder="Approver name"
                />
              </FormField>
            </div>

            <FormField label="Additional Notes (Optional)">
              <Input
                value={comments}
                onChange={(e) => setComments(e.target.value)}
                disabled={isReviewMode && !canGenerateFinal}
                placeholder="Optional certificate note"
              />
            </FormField>

            {isReissue && (
              <FormField label="Revision / Reissue Reason" required>
                <Textarea
                  rows={2}
                  value={revisionReason}
                  onChange={(e) => setRevisionReason(e.target.value)}
                  placeholder="Specify why a revised Coil Test Certificate is being issued..."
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

export default CoilTestCertificateModal;
