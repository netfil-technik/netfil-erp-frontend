import React, { useState, useEffect, useRef, useCallback } from 'react';
import { BrowserMultiFormatReader, BarcodeFormat, DecodeHintType } from '@zxing/library';
import {
  Camera,
  CameraOff,
  Search,
  Calendar,
  Package,
  Building2,
  FileCheck2,
  AlertTriangle,
  ExternalLink,
  ScanLine
} from 'lucide-react';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import Alert from '../../components/ui/Alert';
import StatusBadge from '../../components/ui/StatusBadge';
import { Input, FormField } from '../../components/ui/FormField';
import { lookupWorkOrderFilterBySerial } from '../../services/workOrderService';

const formatManufacturingDateTime = (dateVal) => {
  if (!dateVal) return null;
  const parsed = new Date(dateVal);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });
};

const SpecTile = ({ label, value, highlight = false, mono = false }) => (
  <div
    style={{
      padding: '8px 10px',
      borderRadius: '6px',
      border: highlight ? '1px solid #bfdbfe' : '1px solid #e2e8f0',
      background: highlight ? '#eff6ff' : '#ffffff'
    }}
  >
    <div style={{ fontSize: '10.5px', fontWeight: 700, textTransform: 'uppercase', color: '#64748b', marginBottom: '2px' }}>
      {label}
    </div>
    <div
      className={mono ? 'font-mono' : ''}
      style={{
        fontSize: '12.5px',
        fontWeight: 600,
        color: highlight ? '#1e3a8a' : '#0f172a',
        wordBreak: 'break-word'
      }}
    >
      {value || '—'}
    </div>
  </div>
);

const FilterBarcodeScannerModal = ({ isOpen, onClose, onOpenWorkOrder }) => {
  const [serialInput, setSerialInput] = useState('');
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');
  const [duplicateMatches, setDuplicateMatches] = useState([]);
  const [lookupResult, setLookupResult] = useState(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');

  const videoRef = useRef(null);
  const readerRef = useRef(null);
  const streamRef = useRef(null);
  const inputRef = useRef(null);

  const stopCamera = useCallback(() => {
    try {
      if (readerRef.current && typeof readerRef.current.reset === 'function') {
        readerRef.current.reset();
      }
    } catch {
      // Ignore reader reset cleanup error
    }
    readerRef.current = null;

    if (streamRef.current) {
      try {
        streamRef.current.getTracks().forEach((t) => t.stop());
      } catch {
        // Ignore track stop cleanup error
      }
      streamRef.current = null;
    }

    if (videoRef.current) {
      try {
        videoRef.current.srcObject = null;
      } catch {
        // Ignore video element cleanup error
      }
    }

    setCameraActive(false);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      return;
    }
    setError('');
    setCameraError('');
    setDuplicateMatches([]);
    if (inputRef.current && typeof inputRef.current.focus === 'function') {
      inputRef.current.focus();
    }
    return () => stopCamera();
  }, [isOpen, stopCamera]);

  const performLookup = useCallback(async (rawSerial) => {
    const cleaned = String(rawSerial ?? '').trim();
    if (!cleaned) {
      setError('Please enter or scan a filter serial number.');
      setLookupResult(null);
      setDuplicateMatches([]);
      return;
    }

    setSearching(true);
    setError('');
    setDuplicateMatches([]);

    try {
      const response = await lookupWorkOrderFilterBySerial(cleaned);
      setLookupResult(response?.data || null);
    } catch (err) {
      setLookupResult(null);
      const serverMsg = err?.response?.data?.message || err?.message || 'Failed to look up filter serial number.';
      const dups = err?.response?.data?.duplicates;
      setDuplicateMatches(Array.isArray(dups) ? dups : []);
      setError(serverMsg);
    } finally {
      setSearching(false);
    }
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError('');
    setError('');

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      setCameraError(
        'Camera scanning is unavailable in this browser context. Please enter the serial number manually below.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false
      });
      streamRef.current = stream;
      setCameraActive(true);
    } catch (err) {
      stopCamera();
      const errName = err?.name || '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setCameraError(
          'Camera access permission was denied. Allow camera access in browser settings or enter the serial number manually below.'
        );
      } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        setCameraError('No camera device found on this device. Use manual serial entry or a handheld USB scanner.');
      } else {
        setCameraError(err?.message || 'Unable to start camera scanner. Please use manual serial entry.');
      }
    }
  }, [stopCamera]);

  useEffect(() => {
    if (!cameraActive || !streamRef.current || !videoRef.current) return;

    let cancelled = false;
    const videoEl = videoRef.current;
    const activeStream = streamRef.current;
    const hints = new Map([[DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.CODE_128]]]);
    const reader = new BrowserMultiFormatReader(hints);
    readerRef.current = reader;

    videoEl.srcObject = activeStream;
    if (typeof videoEl.play === 'function') {
      videoEl.play().catch(() => {});
    }

    reader.decodeFromStream(activeStream, videoEl, (result) => {
      if (cancelled) return;
      if (result && typeof result.getText === 'function') {
        const scannedText = String(result.getText() || '').trim();
        if (scannedText) {
          setSerialInput(scannedText);
          stopCamera();
          performLookup(scannedText);
        }
      }
    });

    return () => {
      cancelled = true;
      try {
        reader.reset();
      } catch {
        // Ignore cleanup reset errors
      }
    };
  }, [cameraActive, performLookup, stopCamera]);

  const handleSubmitManual = (e) => {
    e.preventDefault();
    performLookup(serialInput);
  };

  if (!isOpen) return null;

  const formattedMfgDate = formatManufacturingDateTime(lookupResult?.manufacturingDate);

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        stopCamera();
        onClose();
      }}
      title="Scan Filter Barcode / Lookup Manufacturing Date"
      maxWidth="760px"
      footer={
        <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center' }}>
          <span style={{ fontSize: '11.5px', color: '#64748b' }}>
            Supports Code 128 camera scanning, handheld USB scanners, or manual serial lookup.
          </span>
          <Button
            variant="secondary"
            onClick={() => {
              stopCamera();
              onClose();
            }}
          >
            Close
          </Button>
        </div>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {/* Camera + Manual Lookup Controls */}
        <div
          style={{
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: '8px',
            padding: '14px'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginBottom: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: 700, color: '#0f172a' }}>
              <ScanLine size={16} className="text-blue-600" />
              Filter Serial Identification (Code 128)
            </div>
            {cameraActive ? (
              <Button variant="outline" size="sm" onClick={stopCamera}>
                <CameraOff size={14} style={{ marginRight: '5px' }} /> Stop Camera
              </Button>
            ) : (
              <Button variant="outline" size="sm" onClick={startCamera}>
                <Camera size={14} style={{ marginRight: '5px' }} /> Open Camera Scanner
              </Button>
            )}
          </div>

          {cameraError && (
            <div style={{ marginBottom: '12px' }}>
              <Alert type="warning" message={cameraError} onClose={() => setCameraError('')} />
            </div>
          )}

          {cameraActive && (
            <div
              style={{
                position: 'relative',
                background: '#0f172a',
                borderRadius: '6px',
                overflow: 'hidden',
                marginBottom: '12px',
                border: '1px solid #334155'
              }}
            >
              <video
                ref={videoRef}
                muted
                playsInline
                autoPlay
                style={{ width: '100%', maxHeight: '220px', objectFit: 'cover', display: 'block' }}
              />
              <div
                style={{
                  position: 'absolute',
                  inset: '20% 15%',
                  border: '2px dashed #38bdf8',
                  borderRadius: '6px',
                  pointerEvents: 'none'
                }}
              />
              <div
                style={{
                  padding: '6px 10px',
                  fontSize: '11.5px',
                  color: '#e2e8f0',
                  background: 'rgba(15, 23, 42, 0.85)',
                  textAlign: 'center'
                }}
              >
                Align the physical Code 128 filter sticker barcode inside the frame
              </div>
            </div>
          )}

          <form onSubmit={handleSubmitManual} style={{ display: 'flex', gap: '10px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: '220px' }}>
              <FormField
                label="Physical Filter Serial Number (Manual / USB Scanner Fallback)"
                helper="e.g. 1226/000001, FLT-1226-000011, or HEPA-2026-001"
              >
                <Input
                  ref={inputRef}
                  value={serialInput}
                  onChange={(e) => setSerialInput(e.target.value)}
                  placeholder="Scan or type filter serial number..."
                  className="font-mono"
                />
              </FormField>
            </div>
            <Button type="submit" variant="primary" size="md" disabled={searching}>
              <Search size={14} style={{ marginRight: '5px' }} />
              {searching ? 'Looking up...' : 'Look Up Filter'}
            </Button>
          </form>
        </div>

        {error && <Alert type="error" message={error} onClose={() => setError('')} />}

        {duplicateMatches.length > 0 && (
          <div style={{ border: '1px solid #fed7aa', background: '#fff7ed', borderRadius: '8px', padding: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', fontWeight: 700, color: '#9a3412', marginBottom: '6px' }}>
              <AlertTriangle size={15} /> Duplicate Serial Matches Found
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {duplicateMatches.map((dup, idx) => (
                <div
                  key={`${dup.workOrderId}-${idx}`}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    background: '#ffffff',
                    padding: '6px 10px',
                    borderRadius: '4px',
                    border: '1px solid #ffedd5',
                    fontSize: '12px'
                  }}
                >
                  <span>
                    <strong className="font-mono">{dup.workOrderNo}</strong> — {dup.itemName || dup.itemCode || 'Filter'} ({dup.status})
                  </span>
                  {onOpenWorkOrder && (
                    <Button variant="ghost" size="xs" onClick={() => onOpenWorkOrder(dup.workOrderId)}>
                      Open <ExternalLink size={12} style={{ marginLeft: '4px' }} />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Identified Filter Result */}
        {lookupResult && (
          <div style={{ border: '1px solid #cbd5e1', borderRadius: '8px', padding: '16px', background: '#ffffff', display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px', borderBottom: '1px solid #e2e8f0', paddingBottom: '12px' }}>
              <div>
                <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: '#0369a1' }}>
                  Identified Filter Unit
                </div>
                <div style={{ fontSize: '18px', fontWeight: 700, color: '#0f172a' }} className="font-mono">
                  {lookupResult.serialNumber}
                </div>
                <div style={{ fontSize: '12.5px', color: '#475569', marginTop: '2px' }}>
                  {lookupResult.filter?.filterTitle || lookupResult.filter?.itemName}
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '6px' }}>
                <StatusBadge status={lookupResult.productionStatus} />
                {onOpenWorkOrder && lookupResult.workOrder?._id && (
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={() => onOpenWorkOrder(lookupResult.workOrder._id)}
                  >
                    Open {lookupResult.workOrder.workOrderNo} <ExternalLink size={12} style={{ marginLeft: '4px' }} />
                  </Button>
                )}
              </div>
            </div>

            {/* Authoritative Manufacturing Date Banner */}
            <div
              style={{
                padding: '12px 14px',
                borderRadius: '6px',
                border: lookupResult.manufacturingDateAvailable ? '1px solid #bbf7d0' : '1px solid #fde68a',
                background: lookupResult.manufacturingDateAvailable ? '#f0fdf4' : '#fffbeb',
                display: 'flex',
                alignItems: 'center',
                gap: '10px'
              }}
            >
              <Calendar
                size={18}
                className={lookupResult.manufacturingDateAvailable ? 'text-emerald-700' : 'text-amber-700'}
              />
              <div>
                <div
                  style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    color: lookupResult.manufacturingDateAvailable ? '#166534' : '#92400e'
                  }}
                >
                  Manufacturing Date (Work Order Production Completion)
                </div>
                <div
                  style={{
                    fontSize: '14.5px',
                    fontWeight: 700,
                    color: lookupResult.manufacturingDateAvailable ? '#14532d' : '#78350f'
                  }}
                >
                  {lookupResult.manufacturingDateAvailable && formattedMfgDate
                    ? formattedMfgDate
                    : 'Manufacturing date not available'}
                </div>
                {!lookupResult.manufacturingDateAvailable && (
                  <div style={{ fontSize: '11.5px', color: '#92400e', marginTop: '2px' }}>
                    Work Order {lookupResult.workOrder?.workOrderNo} is in {lookupResult.productionStatus} status and has not completed manufacturing.
                  </div>
                )}
              </div>
            </div>

            {/* Work Order & Customer Context */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px' }}>
              <SpecTile
                label="Work Order Number"
                value={lookupResult.workOrder?.workOrderNo}
                mono
              />
              <SpecTile
                label="Customer"
                value={lookupResult.customer?.name}
              />
              <SpecTile
                label="Production Status"
                value={lookupResult.productionStatus}
              />
            </div>

            {/* Filter Technical Specifications */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 700, color: '#0f172a', marginBottom: '8px' }}>
                <Package size={14} className="text-blue-600" />
                Filter Technical Specifications
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '8px' }}>
                <SpecTile label="Serial Number" value={lookupResult.serialNumber} highlight mono />
                <SpecTile label="Filter Grade / Type" value={lookupResult.filter?.filterGrade !== '—' ? `${lookupResult.filter?.filterGrade}${lookupResult.filter?.filterClass !== '—' ? ` (${lookupResult.filter?.filterClass})` : ''}` : lookupResult.filter?.filterTitle} />
                <SpecTile label="Model" value={lookupResult.filter?.model} />
                <SpecTile label="Dimensions (mm)" value={lookupResult.filter?.dimensions} />
                <SpecTile label="Capacity (CFM)" value={lookupResult.filter?.capacity} />
                <SpecTile label="Efficiency" value={lookupResult.filter?.efficiency} />
              </div>
            </div>

            {/* Linked Certificates (Explicitly Distinguished from Manufacturing Date) */}
            {Array.isArray(lookupResult.certificates) && lookupResult.certificates.length > 0 && (
              <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                  <FileCheck2 size={14} className="text-slate-600" />
                  Linked Test Certificates (Issue Dates Separate from Manufacturing Date)
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {lookupResult.certificates.map((cert) => (
                    <div
                      key={cert._id || cert.certificateNumber}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: '8px',
                        padding: '6px 10px',
                        borderRadius: '4px',
                        background: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        fontSize: '12px'
                      }}
                    >
                      <span>
                        <strong className="font-mono">{cert.certificateNumber}</strong> ({cert.certificateType}) — Cert Serial:{' '}
                        <strong className="font-mono">{cert.certificateSerialNumber}</strong>
                      </span>
                      <span style={{ color: '#475569' }}>
                        Cert Tested/Issue Date: {formatManufacturingDateTime(cert.testedDate || cert.issuedAt) || '—'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};

export default FilterBarcodeScannerModal;
