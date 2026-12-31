import React, { useState, useEffect } from 'react';
import {
  useGetQuotationAmendmentsQuery,
  useCreateQuotationAmendmentMutation,
} from '../../features/quotations/quotationsApi';
import { useGetTermsQuery } from '../../features/masterData/masterDataApi';
import { groupActiveTermsByType } from '../terms/termConstants';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import Alert from '../../components/ui/Alert';
import { Input, Select } from '../../components/ui/FormField';
import { FileDiff, History, Plus } from 'lucide-react';
import {
  resolveQuotationCurrency,
  buildTransportModeOptions,
  isGstApplicableForQuotation,
} from '../../utils/quotationCurrency';

const MAX_AMENDMENT_DISCOUNT_PERCENT = 15;

const QuotationAmendmentModal = ({ isOpen, onClose, onSuccess, quotation }) => {
  const [activeTab, setActiveTab] = useState('create');
  const [error, setError] = useState('');

  // Calculate initial discount rate from quotation
  const getInitialDiscountRate = () => {
    if (quotation?.discountRate !== undefined && quotation?.discountRate !== null) {
      return quotation.discountRate;
    }
    if (quotation?.discountAmount > 0 && quotation?.subtotal > 0) {
      return Number(((quotation.discountAmount / quotation.subtotal) * 100).toFixed(2));
    }
    return 0;
  };

  // Form Data for Amendment
  const [reason, setReason] = useState('');
  const [amendmentRemarks, setAmendmentRemarks] = useState('');
  const [discountRate, setDiscountRate] = useState(getInitialDiscountRate());
  const [pfAmount, setPfAmount] = useState(quotation?.pfAmount || 0);
  const [freightAmount, setFreightAmount] = useState(quotation?.freightAmount || 0);
  const isGstApplicableAmendment = isGstApplicableForQuotation(quotation);
  const [taxRate, setTaxRate] = useState(
    isGstApplicableAmendment ? (quotation?.taxRate ?? 18) : 0
  );
  const [paymentTerms, setPaymentTerms] = useState(quotation?.paymentTerms || '');
  const [deliveryTerms, setDeliveryTerms] = useState(quotation?.deliveryTerms || '');
  const [leadTimeTerms, setLeadTimeTerms] = useState(quotation?.leadTimeTerms || '');
  const [generalTerms, setGeneralTerms] = useState(quotation?.generalTerms || '');
  const [modeOfTransportTerm, setModeOfTransportTerm] = useState(
    quotation?.modeOfTransportTerm?._id || (typeof quotation?.modeOfTransportTerm === 'string' ? quotation.modeOfTransportTerm : '') || ''
  );
  const [modeOfTransportCode, setModeOfTransportCode] = useState(
    quotation?.modeOfTransportCode || quotation?.modeOfTransportTerm?.termCode || quotation?.modeOfTransport || ''
  );
  const [modeOfTransportName, setModeOfTransportName] = useState(
    quotation?.modeOfTransportName || quotation?.modeOfTransportTerm?.termName || ''
  );
  const [syncRequirementItems, setSyncRequirementItems] = useState(true);
  const isExportQuotation = String(quotation?.quotationType || '').trim().toLowerCase() === 'export';
  const currencySymbol = resolveQuotationCurrency(quotation).symbol;

  const { data: termsData } = useGetTermsQuery({ status: 'active' }, { skip: !isOpen || !isExportQuotation });
  const { transportModeTermsList } = groupActiveTermsByType(termsData);
  const { options: transportModeOptions, selectedValue: selectedTransportValue } = buildTransportModeOptions(
    transportModeTermsList,
    { modeOfTransportTerm, modeOfTransportCode, modeOfTransportName }
  );

  const subtotal = quotation?.subtotal || quotation?.subTotal || 0;
  const rawDiscountNum = discountRate === '' || discountRate === null || discountRate === undefined ? 0 : Number(discountRate);
  const isDiscountInvalid = !Number.isFinite(rawDiscountNum) || rawDiscountNum < 0 || rawDiscountNum > MAX_AMENDMENT_DISCOUNT_PERCENT;
  const numDiscountRate = Math.min(MAX_AMENDMENT_DISCOUNT_PERCENT, Math.max(0, Number.isFinite(rawDiscountNum) ? rawDiscountNum : 0));
  const calculatedDiscountAmount = subtotal > 0 && numDiscountRate > 0 ? (subtotal * numDiscountRate) / 100 : 0;

  const {
    data: amendmentsData,
    isLoading: loadingHistory,
  } = useGetQuotationAmendmentsQuery(quotation?._id, {
    skip: !isOpen || !quotation?._id,
  });

  const [createQuotationAmendmentMutation, { isLoading: submitting }] = useCreateQuotationAmendmentMutation();

  const amendmentHistory = amendmentsData?.amendments || [];

  useEffect(() => {
    if (isOpen && quotation?._id) {
      setReason('');
      setAmendmentRemarks('');
      setDiscountRate(getInitialDiscountRate());
      setPfAmount(quotation.pfAmount || 0);
      setFreightAmount(quotation.freightAmount || 0);
      setTaxRate(isGstApplicableForQuotation(quotation) ? (quotation.taxRate ?? 18) : 0);
      setPaymentTerms(quotation.paymentTerms || '');
      setDeliveryTerms(quotation.deliveryTerms || '');
      setLeadTimeTerms(quotation.leadTimeTerms || '');
      setGeneralTerms(quotation.generalTerms || '');
      setModeOfTransportTerm(
        quotation.modeOfTransportTerm?._id || (typeof quotation.modeOfTransportTerm === 'string' ? quotation.modeOfTransportTerm : '') || ''
      );
      setModeOfTransportCode(
        quotation.modeOfTransportCode || quotation.modeOfTransportTerm?.termCode || quotation.modeOfTransport || ''
      );
      setModeOfTransportName(
        quotation.modeOfTransportName || quotation.modeOfTransportTerm?.termName || ''
      );
      setError('');
    }
  }, [isOpen, quotation?._id]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!reason.trim()) {
      setError('Amendment reason is required');
      return;
    }

    if (!Number.isFinite(rawDiscountNum) || rawDiscountNum < 0) {
      setError('Discount percentage cannot be negative');
      return;
    }
    if (rawDiscountNum > MAX_AMENDMENT_DISCOUNT_PERCENT) {
      setError(`Discount percentage cannot exceed ${MAX_AMENDMENT_DISCOUNT_PERCENT}%`);
      return;
    }

    try {
      const payload = {
        reason: reason.trim(),
        remarks: amendmentRemarks,
        syncRequirementItems,
        headerUpdates: {
          discountRate: numDiscountRate,
          discountAmount: calculatedDiscountAmount,
          pfAmount: Number(pfAmount) || 0,
          freightAmount: Number(freightAmount) || 0,
          taxRate: isGstApplicableAmendment ? (Number(taxRate) || 0) : 0,
          paymentTerms: paymentTerms.trim(),
          deliveryTerms: deliveryTerms.trim(),
          leadTimeTerms: leadTimeTerms.trim(),
          generalTerms: generalTerms.trim(),
          ...(isExportQuotation
            ? {
              modeOfTransportTerm: modeOfTransportTerm || null,
              modeOfTransportCode: modeOfTransportCode || '',
              modeOfTransportName: modeOfTransportName || '',
              modeOfTransport: modeOfTransportCode || '',
            }
            : {}),
        },
      };

      const res = await createQuotationAmendmentMutation({
        id: quotation._id,
        data: payload,
      }).unwrap();

      if (res.success || res.amendment) {
        onSuccess();
      } else {
        setError(res.message || 'Failed to create amendment');
      }
    } catch (err) {
      console.error('Create amendment error:', err);
      setError(err?.data?.message || err?.message || 'Failed to create quotation amendment');
    }
  };

  if (!isOpen || !quotation) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <FileDiff size={18} color="var(--primary-600)" />
          <span>Quotation Amendment ({quotation.quotationNo})</span>
        </div>
      }
      maxWidth="700px"
    >
      {/* Sub Tabs */}
      <div style={{ display: 'flex', gap: '8px', borderBottom: '1px solid var(--gray-200)', marginBottom: '16px' }}>
        <button
          type="button"
          onClick={() => setActiveTab('create')}
          style={{
            padding: '8px 16px',
            fontSize: '13px',
            fontWeight: 500,
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            borderBottom: activeTab === 'create' ? '2px solid var(--primary-600)' : '2px solid transparent',
            color: activeTab === 'create' ? 'var(--primary-600)' : 'var(--gray-600)',
          }}
        >
          <Plus size={14} style={{ display: 'inline', marginRight: '4px' }} /> Create New Amendment
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('history')}
          style={{
            padding: '8px 16px',
            fontSize: '13px',
            fontWeight: 500,
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            borderBottom: activeTab === 'history' ? '2px solid var(--primary-600)' : '2px solid transparent',
            color: activeTab === 'history' ? 'var(--primary-600)' : 'var(--gray-600)',
          }}
        >
          <History size={14} style={{ display: 'inline', marginRight: '4px' }} /> Amendment History ({amendmentHistory.length})
        </button>
      </div>

      {error && <Alert type="error" message={error} onClose={() => setError('')} />}

      {activeTab === 'create' ? (
        <form onSubmit={handleSubmit}>
          <div className="mb-4">
            <label className="form-label">Amendment Reason *</label>
            <Input
              type="text"
              placeholder="e.g. Revised tax rate, updated discount, terms modification"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
            />
          </div>

          <div className="mb-4">
            <h5 style={{ fontSize: '13px', fontWeight: 600, color: 'var(--primary-700)', marginBottom: '8px' }}>
              Header Commercial Updates (Optional)
            </h5>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div>
                <label className="form-label">Discount Rate (%)</label>
                <Input
                  type="number"
                  min="0"
                  max={MAX_AMENDMENT_DISCOUNT_PERCENT}
                  step="any"
                  placeholder="0.00"
                  value={discountRate === 0 || discountRate === '0' ? '' : discountRate}
                  onWheel={(e) => e.currentTarget.blur()}
                  onChange={(e) => {
                    setDiscountRate(e.target.value);
                  }}
                />
                {isDiscountInvalid ? (
                  <div style={{ fontSize: '11px', color: '#dc2626', marginTop: '3px', fontWeight: 600 }}>
                    {rawDiscountNum < 0
                      ? 'Discount percentage cannot be negative.'
                      : `Discount cannot exceed ${MAX_AMENDMENT_DISCOUNT_PERCENT}%.`}
                  </div>
                ) : numDiscountRate > 0 && subtotal > 0 ? (
                  <div style={{ fontSize: '11px', color: 'var(--amber-700, #b45309)', marginTop: '3px', fontWeight: 500 }}>
                    = -{currencySymbol}{calculatedDiscountAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} off subtotal
                  </div>
                ) : null}
              </div>

              <div>
                <label className="form-label">P&F Amount ({currencySymbol})</label>
                <Input
                  type="number"
                  min="0"
                  value={pfAmount}
                  onChange={(e) => setPfAmount(e.target.value)}
                />
              </div>

              <div>
                <label className="form-label">Freight Amount ({currencySymbol})</label>
                <Input
                  type="number"
                  min="0"
                  value={freightAmount}
                  onChange={(e) => setFreightAmount(e.target.value)}
                />
              </div>

                { isGstApplicableAmendment && (
                  <div>
                    <label className="form-label">Tax Rate (%)</label>
                    <Input
                      type="number"
                      min="0"
                      step="any"
                      value={taxRate}
                      onChange={(e) => setTaxRate(e.target.value)}
                    />
                  </div>
                )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginTop: '12px' }}>
              <div>
                <label className="form-label">Payment Terms</label>
                <Input
                  type="text"
                  placeholder="e.g. 100% against PI"
                  value={paymentTerms}
                  onChange={(e) => setPaymentTerms(e.target.value)}
                />
              </div>
              <div>
                <label className="form-label">Delivery Term</label>
                <Input
                  type="text"
                  placeholder="e.g. Ex-Works"
                  value={deliveryTerms}
                  onChange={(e) => setDeliveryTerms(e.target.value)}
                />
              </div>
            </div>

            <div
              style={{
                display: isExportQuotation ? 'grid' : 'block',
                gridTemplateColumns: isExportQuotation ? '1fr 1fr' : undefined,
                gap: isExportQuotation ? '12px' : undefined,
                marginTop: '12px',
              }}
            >
              <div>
                <label className="form-label">Lead Time</label>
                <Input
                  type="text"
                  placeholder="e.g. 3-4 Weeks"
                  value={leadTimeTerms}
                  onChange={(e) => setLeadTimeTerms(e.target.value)}
                />
              </div>
              {isExportQuotation && (
                <div>
                  <label className="form-label">Mode of Transport</label>
                  <Select
                    value={selectedTransportValue}
                    onChange={(e) => {
                      const chosenVal = e.target.value;
                      if (!chosenVal) {
                        setModeOfTransportTerm('');
                        setModeOfTransportCode('');
                        setModeOfTransportName('');
                        return;
                      }
                      const matched = transportModeOptions.find((opt) => opt.value === chosenVal);
                      if (matched) {
                        setModeOfTransportTerm(matched._id || '');
                        setModeOfTransportCode(matched.termCode || '');
                        setModeOfTransportName(matched.termName || '');
                      }
                    }}
                  >
                    <option value="">-- Select Mode of Transport --</option>
                    {transportModeOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.termCode || opt.termName}
                        {opt.isInactive ? ' (Inactive)' : ''}
                      </option>
                    ))}
                  </Select>
                </div>
              )}
            </div>
          </div>

          <div style={{ marginBottom: '20px' }}>
            <label className="form-label">Amendment Remarks</label>
            <Input
              type="text"
              placeholder="Internal notes for this amendment version"
              value={amendmentRemarks}
              onChange={(e) => setAmendmentRemarks(e.target.value)}
            />
          </div>

          <div style={{ marginBottom: '16px', padding: '10px 12px', background: '#eff6ff', borderRadius: '6px', border: '1px solid #bfdbfe' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px', fontWeight: 500, color: '#1e40af' }}>
              <input
                type="checkbox"
                checked={syncRequirementItems}
                onChange={(e) => setSyncRequirementItems(e.target.checked)}
                style={{ width: '16px', height: '16px' }}
              />
              <span>Automatically include newly added items from linked Enquiry in this revision</span>
            </label>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', borderTop: '1px solid var(--gray-200)', paddingTop: '12px' }}>
            <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={submitting}>
              {submitting ? 'Creating Amendment...' : 'Create Amendment'}
            </Button>
          </div>
        </form>
      ) : (
        <div>
          {loadingHistory ? (
            <div style={{ padding: '30px', textAlign: 'center' }}>Loading amendment history...</div>
          ) : amendmentHistory.length === 0 ? (
            <div style={{ padding: '30px', textAlign: 'center', color: 'var(--gray-500)' }}>
              No amendments created yet for this quotation.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', maxHeight: '400px', overflowY: 'auto' }}>
              {amendmentHistory.map((am) => (
                <div
                  key={am._id}
                  style={{
                    padding: '12px',
                    border: '1px solid var(--gray-300)',
                    borderRadius: '6px',
                    background: 'var(--gray-50)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                    <span className="font-mono" style={{ fontWeight: 700, color: 'var(--primary-700)' }}>
                      {am.amendmentNo}
                    </span>
                    <span style={{ fontSize: '12px', color: 'var(--gray-500)' }}>
                      {new Date(am.createdAt).toLocaleString('en-GB')}
                    </span>
                  </div>
                  <div style={{ fontSize: '13px', color: 'var(--gray-900)' }}>
                    <strong>Reason:</strong> {am.reason}
                  </div>
                  {am.remarks && (
                    <div style={{ fontSize: '12px', color: 'var(--gray-600)', marginTop: '2px' }}>
                      <strong>Remarks:</strong> {am.remarks}
                    </div>
                  )}
                  <div style={{ fontSize: '11px', color: 'var(--gray-500)', marginTop: '4px' }}>
                    Created by: {am.createdBy?.employee?.employeeCode || am.createdBy?.employeeCode || '—'}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
};

export default QuotationAmendmentModal;
