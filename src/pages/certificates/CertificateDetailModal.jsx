import React, { useState } from 'react';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import StatusBadge from '../../components/ui/StatusBadge';
import Alert from '../../components/ui/Alert';
import { useGetCertificateByIdQuery } from '../../features/certificates/certificatesApi';
import { downloadCertificatePdf, openCertificatePdf } from '../../services/certificateService';
import {
  AHU_TEST_CERTIFICATE_TEMPLATE,
  COIL_TEST_TEMPLATE,
  formatCertDateDisplay,
  resolveCoilCertificateTemplate,
} from '../../constants/certificateTypes';
import { useAuth } from '../../context/AuthContext';
import { Download, History, Printer, RefreshCw } from 'lucide-react';

const DetailCell = ({ label, value, mono = false }) => (
  <div className="border border-slate-200 rounded-lg px-3 py-2 bg-white">
    <div className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-500">
      {label}
    </div>
    <div className={`text-xs font-semibold text-slate-900 mt-0.5 ${mono ? 'font-mono' : ''}`}>
      {value || '—'}
    </div>
  </div>
);

const CertificateDetailModal = ({
  isOpen,
  onClose,
  certificateId,
  onReissueClick,
}) => {
  const { hasPermission } = useAuth();
  const canReissue = hasPermission(['CERTIFICATE_REISSUE', 'CERTIFICATE_EDIT']);

  const [pdfError, setPdfError] = useState('');
  const [downloading, setDownloading] = useState(false);

  const { data, isLoading, error } = useGetCertificateByIdQuery(certificateId, {
    skip: !isOpen || !certificateId,
  });

  const cert = data?.certificate || null;
  const revisionHistory = data?.revisionHistory || [];
  const src = cert?.sourceSnapshot || {};
  const tr = cert?.testResults || {};
  const coilTemplate = resolveCoilCertificateTemplate(cert?.coilTypeCode || src?.coilTypeCode, cert);

  const handleOpenPdf = async () => {
    if (!cert?._id) return;
    setPdfError('');
    try {
      await openCertificatePdf(cert._id);
    } catch (err) {
      setPdfError(err?.userMessage || 'Failed to open Certificate PDF');
    }
  };

  const handleDownloadPdf = async () => {
    if (!cert?._id) return;
    setPdfError('');
    setDownloading(true);
    try {
      await downloadCertificatePdf(cert._id, cert.certificateNumber);
    } catch (err) {
      setPdfError(err?.userMessage || 'Failed to download Certificate PDF');
    } finally {
      setDownloading(false);
    }
  };

  const isPao = cert?.certificateType === 'PAO_LEAK_TEST';
  const isCoil = cert?.certificateType === 'COIL_TEST_CERTIFICATE';
  const isAhuTest = cert?.certificateType === 'AHU_TEST_CERTIFICATE';

  const modalHeading = cert
    ? `${
        isAhuTest
          ? 'AHU Test Certificate'
          : isCoil
            ? 'Coil Test Certificate'
            : isPao
              ? 'PAO Leak Test Certificate'
              : 'Pre-Test Certificate'
      }: ${cert.certificateNumber}`
    : 'Certificate Details';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={modalHeading}
      maxWidth="960px"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
          <div className="flex flex-wrap items-center gap-2">
            {cert && (
              <>
                <Button variant="outline" size="sm" onClick={handleOpenPdf}>
                  <Printer size={14} className="mr-1.5" /> View PDF
                </Button>
                <Button variant="primary" size="sm" onClick={handleDownloadPdf} disabled={downloading}>
                  <Download size={14} className="mr-1.5" />
                  {downloading ? 'Downloading...' : 'Download PDF'}
                </Button>
              </>
            )}
            {canReissue && cert?.isActiveVersion && onReissueClick && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => onReissueClick(cert)}
              >
                <RefreshCw size={14} className="mr-1.5" /> Reissue / Revise
              </Button>
            )}
          </div>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        </div>
      }
    >
      {pdfError && <Alert type="danger" message={pdfError} onClose={() => setPdfError('')} />}
      {error && !error?.isCancelled && (
        <Alert
          type="danger"
          message={error?.data?.message || error?.message || 'Failed to load certificate'}
        />
      )}

      {isLoading ? (
        <div className="py-12 text-center text-xs text-slate-500">Loading certificate...</div>
      ) : !cert ? null : (
        <div className="space-y-4">
          {/* Header Banner */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono text-base font-bold text-slate-900">
                  {cert.certificateNumber}
                </span>
                <StatusBadge status={cert.status} />
                {cert.revisionNumber > 0 && (
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                    Rev {String(cert.revisionNumber).padStart(2, '0')}
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                Date Tested: <strong className="text-slate-800">{formatCertDateDisplay(cert.testedDate)}</strong>
                {' • '}
                Generated by <strong className="text-slate-800">{cert.generatedBy?.fullName || cert.generatedBy?.username || 'System'}</strong>
              </div>
            </div>
            <div className="text-right text-xs">
              <div className="text-slate-500">Manufacturer</div>
              <div className="font-bold text-slate-900">{cert.manufacturer}</div>
            </div>
          </div>

          {/* Customer & Work Order */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700 mb-2">
              Customer & Work Order Information
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <DetailCell label="Client Name" value={cert.customerName} />
              <DetailCell label="PO No." value={cert.poNumber} mono />
              <DetailCell label="Wo. No." value={cert.workOrderNo} mono />
              <DetailCell label="Qty." value={`${cert.quantity} ${cert.uomCode || 'Nos'}`} />
            </div>
          </div>

          {/* Filter / Product Details */}
          {isAhuTest ? (
            <>
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700 mb-2">
                  AHU Certificate Summary
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <DetailCell label="Batch No." value={tr.batchNo || src.batchNo || cert.workOrderNo} mono />
                  <DetailCell label="AHU / Product" value={src.ahuName || src.itemName} />
                  <DetailCell label="Sr. No." value={cert.serialNumber} mono />
                  <DetailCell label="Airflow (CFM / CMH)" value={[src.ahuCfm ? `${src.ahuCfm} CFM` : '', src.ahuCmh ? `${src.ahuCmh} CMH` : ''].filter(Boolean).join(' / ')} />
                </div>
              </div>

              <div>
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700 mb-2">
                  1. {AHU_TEST_CERTIFICATE_TEMPLATE.equipmentSectionTitle}
                </h4>
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <table className="w-full border-collapse text-xs">
                    <thead className="bg-slate-50 text-slate-700 border-b border-slate-200">
                      <tr>
                        <th className="px-2.5 py-1.5 text-center w-14">SR.NO.</th>
                        <th className="px-2.5 py-1.5 text-left">EQUIPMENT NAME & SR.NO.</th>
                        <th className="px-2.5 py-1.5 text-left">EQUIPMENT SR.NO.</th>
                        <th className="px-2.5 py-1.5 text-left">TEST CERTIFICATE NO.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(tr.equipmentRows || []).length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-3 py-3 text-center text-slate-500">
                            No equipment entries recorded.
                          </td>
                        </tr>
                      ) : (
                        (tr.equipmentRows || []).map((row, idx) => (
                          <tr key={row.rowKey || idx}>
                            <td className="px-2.5 py-1.5 text-center font-mono text-slate-500">{idx + 1}</td>
                            <td className="px-2.5 py-1.5 font-semibold text-slate-900">{row.equipmentName || '—'}</td>
                            <td className="px-2.5 py-1.5 font-mono text-slate-800">{row.equipmentSerialNo || '—'}</td>
                            <td className="px-2.5 py-1.5 font-mono text-slate-800">{row.testCertificateNo || '—'}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700 mb-2">
                  2. {AHU_TEST_CERTIFICATE_TEMPLATE.materialSectionTitle}
                </h4>
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <table className="w-full border-collapse text-xs">
                    <thead className="bg-slate-50 text-slate-700 border-b border-slate-200">
                      <tr>
                        <th className="px-2.5 py-1.5 text-center w-14">SR.NO.</th>
                        <th className="px-2.5 py-1.5 text-left">EQUIPMENT NAME</th>
                        <th className="px-2.5 py-1.5 text-left">MATERIAL</th>
                        <th className="px-2.5 py-1.5 text-left">THICKNESS</th>
                        <th className="px-2.5 py-1.5 text-left">TEST CERTIFICATE NO.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(tr.materialRows || []).length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-3 py-3 text-center text-slate-500">
                            No material entries recorded.
                          </td>
                        </tr>
                      ) : (
                        (tr.materialRows || []).map((mat, idx) => (
                          <tr key={mat.rowKey || idx}>
                            <td className="px-2.5 py-1.5 text-center font-mono text-slate-500">{idx + 1}</td>
                            <td className="px-2.5 py-1.5 font-semibold text-slate-900">{mat.equipmentName || '—'}</td>
                            <td className="px-2.5 py-1.5 text-slate-800">{mat.material || '—'}</td>
                            <td className="px-2.5 py-1.5 text-slate-800">{mat.thickness || '—'}</td>
                            <td className="px-2.5 py-1.5 font-mono text-slate-800">{mat.testCertificateNo || '—'}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <DetailCell
                  label="Prepared By"
                  value={tr.preparedByName || cert.createdBy?.fullName || cert.createdBy?.username || cert.generatedBy?.fullName || cert.generatedBy?.username}
                />
                <DetailCell
                  label="Checked By"
                  value={tr.checkedByName || tr.checkedByUser?.fullName || tr.checkedByUser?.username}
                />
              </div>
            </>
          ) : isCoil ? (
            <>
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700 mb-2">
                  AHU & Coil Identification Snapshot
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <DetailCell label="Description" value={src.coilDescription || src.coilTypeLabel} />
                  <DetailCell label="Coil Size (Inch)" value={src.coilSizeInch} mono />
                  <DetailCell label="Coil Size (mm)" value={src.coilSizeMm} mono />
                  <DetailCell label="Capacity" value={src.capacityDisplay} />
                  <DetailCell label="Batch No." value={tr.batchNo || src.batchNo || cert.workOrderNo} mono />
                  <DetailCell label="Coil Orientation" value={tr.coilOrientation} />
                  <DetailCell label="Sr.No." value={cert.serialNumber} mono />
                  <DetailCell label="AHU Name" value={src.ahuName || src.itemName} />
                  <DetailCell label="Template Family" value={tr.templateFamily || src.templateFamily || coilTemplate.templateFamily} />
                  <DetailCell label="Tube" value={tr.tube || tr?.mocRows?.tube?.moc || src.tubeMaterial} />
                  <DetailCell label="Fine" value={tr.fine || tr?.mocRows?.coilFins?.moc || src.finMaterial} />
                  <DetailCell label="Utility" value={tr.utility} />
                </div>
              </div>

              <div>
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700 mb-2">
                  Inspection & Measurement Results
                </h4>
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <table className="w-full border-collapse text-xs">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="px-2.5 py-1.5 text-center w-12">{coilTemplate.inspectionColumnLabels?.srNo || 'Sr.No.'}</th>
                        <th className="px-2.5 py-1.5 text-left">{coilTemplate.inspectionColumnLabels?.description || 'Description'}</th>
                        <th className="px-2.5 py-1.5 text-center">{coilTemplate.inspectionColumnLabels?.specification || 'Specification'}</th>
                        <th className="px-2.5 py-1.5 text-center">{coilTemplate.inspectionColumnLabels?.observation || 'Observation'}</th>
                        <th className="px-2.5 py-1.5 text-center">{coilTemplate.inspectionColumnLabels?.remark || 'Remark'}</th>
                        <th className="px-2.5 py-1.5 text-center">{coilTemplate.inspectionColumnLabels?.method || 'Test Method/Instrument'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {coilTemplate.inspectionRows.map((row) => {
                        const r = tr?.inspectionRows?.[row.key] || {};
                        const fallbackSpec =
                          row.key === 'fpi'
                            ? src.fpiSpec
                            : row.key === 'headerConnectionOd' || row.key === 'headerConnInletOd' || row.key === 'headerConnOutletOd'
                              ? src.tubeDia
                              : row.key === 'pressureTest'
                                ? src.coilTesting
                                : '';
                        return (
                          <tr key={row.key}>
                            <td className="px-2.5 py-1.5 text-center font-mono text-slate-500">{row.srNo}</td>
                            <td className="px-2.5 py-1.5 font-semibold text-slate-800">{row.description}</td>
                            <td className="px-2.5 py-1.5 text-center">{r.specification || fallbackSpec || '—'}</td>
                            <td className="px-2.5 py-1.5 text-center font-medium">{r.observation || '—'}</td>
                            <td className="px-2.5 py-1.5 text-center">{r.remark || '—'}</td>
                            <td className="px-2.5 py-1.5 text-center">{r.testMethod || row.defaultMethod}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700 mb-2">
                    {coilTemplate.airSideTitle || 'Air Side Information'}
                  </h4>
                  <div className="grid grid-cols-2 gap-2">
                    {coilTemplate.airSideRows.map((r) => (
                      <DetailCell
                        key={r.key}
                        label={r.uom ? `${r.label} (${r.uom})` : r.label}
                        value={tr?.airSide?.[r.key]}
                      />
                    ))}
                  </div>
                </div>
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700 mb-2">
                    {coilTemplate.liquidSideTitle || 'Liquid Side Information'}
                  </h4>
                  <div className="grid grid-cols-2 gap-2">
                    {coilTemplate.liquidSideRows.map((r, idx) => {
                      const label =
                        idx === 0 && r.key === 'liquidTypePercent' && tr?.utility
                          ? `Liquid Type: ${tr.utility}`
                          : r.label;
                      return (
                      <DetailCell
                        key={r.key}
                        label={r.uom ? `${label} (${r.uom})` : label}
                        value={tr?.liquidSide?.[r.key]}
                      />
                      );
                    })}
                  </div>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700 mb-2">
                  {coilTemplate.mocTitle || 'Material of Construction'}
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {coilTemplate.mocRows.map((mr) => {
                    const entry = tr?.mocRows?.[mr.key] || {};
                    const fallbackMoc =
                      mr.key === 'coilFins' ? src.finMaterial : mr.key === 'tube' ? src.tubeMaterial : '';
                    const val = [entry.moc || fallbackMoc, entry.thickness, entry.uom || mr.defaultUom]
                      .filter(Boolean)
                      .join(' • ');
                    return <DetailCell key={mr.key} label={mr.description} value={val} />;
                  })}
                </div>
                <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700">
                  {src.standardUsed || coilTemplate.standardUsed}
                </div>
              </div>
            </>
          ) : isPao ? (
            <>
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700 mb-2">
                  Equipment & Calibration Snapshot
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <DetailCell label="Batch No." value={src.batchNo || cert.workOrderNo} mono />
                  <DetailCell label="Equipment Used" value={src.equipmentUsed} />
                  <DetailCell label="Calibration Date" value={src.calibrationDate} mono />
                  <DetailCell label="Due / Traceability" value={[src.dueDate, src.traceability].filter(Boolean).join(' • ')} mono />
                </div>
              </div>

              <div>
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700 mb-2">
                  PAO Leak Test Specifications & Measurements
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <DetailCell label="Equipment Code/Area" value={src.equipmentCodeArea} />
                  <DetailCell label="Filter Code" value={[src.filterGradeCode || src.euGrade, src.filterItemCode || src.partCode, cert.serialNumber].filter(Boolean).join(' | ')} mono />
                  <DetailCell label="CFM / CMH" value={src.cfmDisplay} />
                  <DetailCell label="Upstream Conc (%)" value={tr.upstreamConcentration} mono />
                  <DetailCell label="Leakage (%)" value={tr.leakagePercentage} mono />
                  <DetailCell label="PAO Test Result" value={tr.paoTestResult} />
                  <DetailCell label="Remark" value={tr.remark} />
                  <DetailCell label="Test Witnessed By" value={tr.witnessedBy} />
                </div>
                {src.acceptanceCriteria && (
                  <div className="mt-2 rounded-lg border border-slate-300 bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-800">
                    {src.acceptanceCriteria}
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700 mb-2">
                  Filter Details
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <DetailCell label="Size" value={src.size} mono />
                  <DetailCell label="Type" value={src.filterType} />
                  <DetailCell label="Model" value={src.model || src.itemName || src.partCode} />
                  <DetailCell label="Sr. No." value={cert.serialNumber} mono />
                  <DetailCell label="EU Grade" value={src.euGrade} />
                  <DetailCell label="MOC Frame" value={src.mocFrame} />
                  <DetailCell label="MOC Media" value={src.mocMedia} />
                  <DetailCell label="Efficiency" value={src.efficiency} />
                  <DetailCell label="Micron Rating" value={src.micronRating} />
                  <DetailCell label="Capacity (CFM)" value={src.capacityCfm} />
                </div>
              </div>

              <div>
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700 mb-2">
                  Test Results
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <DetailCell label="Initial Pressure Drop" value={tr.initialPressureDrop} />
                  <DetailCell label="Final Pressure Drop" value={tr.finalPressureDrop} />
                  <DetailCell label="Operating Temperature" value={tr.operatingTemperature} />
                  <DetailCell label="Max Operating Temperature" value={tr.maximumOperatingTemperature} />
                  <DetailCell label="Filter Cleaning" value={tr.filterCleaning || src.filterCleaning} />
                  <DetailCell label="Air Filter Tested As Per" value={tr.testedAsPer || src.testedAsPer} />
                </div>
              </div>
            </>
          )}

          {/* Comments */}
          <div className="border border-slate-200 rounded-lg p-3 bg-white">
            <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500 mb-1">
              Comments / Remarks
            </div>
            <div className="text-xs text-slate-800 whitespace-pre-wrap">
              {cert.comments || '—'}
            </div>
          </div>

          {/* Revision History */}
          {revisionHistory.length > 1 && (
            <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/70">
              <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5 mb-2">
                <History size={14} /> Revision History ({revisionHistory.length})
              </div>
              <div className="space-y-1.5">
                {revisionHistory.map((rev) => (
                  <div
                    key={rev._id}
                    className="flex flex-wrap items-center justify-between gap-2 text-xs bg-white border border-slate-200 rounded px-2.5 py-1.5"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-slate-900">{rev.certificateNumber}</span>
                      <StatusBadge status={rev.status} />
                      {rev.revisionReason && (
                        <span className="text-slate-600">— {rev.revisionReason}</span>
                      )}
                    </div>
                    <div className="text-slate-500">
                      {formatCertDateDisplay(rev.generatedAt)} by {rev.generatedBy?.username || 'User'}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
};

export default CertificateDetailModal;
