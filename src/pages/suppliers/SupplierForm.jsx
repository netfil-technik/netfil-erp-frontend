import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  useGetSupplierByIdQuery,
  useCreateSupplierMutation,
  useUpdateSupplierMutation
} from '../../features/suppliers/suppliersApi';
import { useLazyGetItemsQuery } from '../../features/products/productsApi';
import PageHeader from '../../components/ui/PageHeader';
import Button from '../../components/ui/Button';
import Alert from '../../components/ui/Alert';
import { FormField, Input, Select, Textarea, AsyncMultiSelect } from '../../components/ui/FormField';
import {
  ArrowLeft,
  Save,
  Building2,
  UserCheck,
  CreditCard,
  Building,
  FileText,
  Truck,
  Package
} from 'lucide-react';

const toRawMaterialOption = (item) => {
  if (!item || typeof item !== 'object') return null;
  const idVal = String(item._id || item.value || '');
  if (!idVal) return null;
  const code = item.itemCode || '';
  const name = item.itemName || '';
  const isInactive = item.status === 'inactive';
  const uom = item.inventoryUom?.uomCode || '';
  const category = item.itemCategory?.categoryName || '';
  const metaParts = [];
  if (code) metaParts.push(code);
  if (category) metaParts.push(category);
  if (uom) metaParts.push(`UOM: ${uom}`);

  return {
    value: idVal,
    label: code && name ? `${code} — ${name}` : (name || code || idVal),
    chipLabel: code && name ? `${code} — ${name}` : (name || code || idVal),
    secondaryLabel: metaParts.join(' • '),
    isInactive,
    productType: item.productType || 'RAW_ITEM',
  };
};

const SupplierForm = () => {
  const navigate = useNavigate();
  const { id } = useParams();
  const isEditMode = !!id;

  const { data: supplierData, isLoading: initialLoading } = useGetSupplierByIdQuery(id, { skip: !id });
  const [createSupplierMutation] = useCreateSupplierMutation();
  const [updateSupplierMutation] = useUpdateSupplierMutation();
  const [triggerGetItems] = useLazyGetItemsQuery();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Form State
  const [supplierCode, setSupplierCode] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [legalName, setLegalName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [alternatePhone, setAlternatePhone] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [country, setCountry] = useState('India');
  const [pincode, setPincode] = useState('');
  const [gstin, setGstin] = useState('');
  const [pan, setPan] = useState('');
  const [paymentTerms, setPaymentTerms] = useState('');
  const [creditDays, setCreditDays] = useState(0);
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [ifsc, setIfsc] = useState('');
  const [status, setStatus] = useState('active');
  const [remarks, setRemarks] = useState('');
  const [selectedRawMaterials, setSelectedRawMaterials] = useState([]);

  useEffect(() => {
    if (supplierData?.supplier) {
      const s = supplierData.supplier;
      setSupplierCode(s.supplierCode || '');
      setSupplierName(s.supplierName || '');
      setLegalName(s.legalName || '');
      setContactPerson(s.contactPerson || '');
      setEmail(s.email || '');
      setPhone(s.phone || '');
      setAlternatePhone(s.alternatePhone || '');
      setAddress(s.address || '');
      setCity(s.city || '');
      setState(s.state || '');
      setCountry(s.country || 'India');
      setPincode(s.pincode || '');
      setGstin(s.gstin || '');
      setPan(s.pan || '');
      setPaymentTerms(s.paymentTerms || '');
      setCreditDays(s.creditDays || 0);
      setBankName(s.bankName || '');
      setAccountNumber(s.accountNumber || '');
      setIfsc(s.ifsc || '');
      setStatus(s.status || 'active');
      setRemarks(s.remarks || '');
      const mapped = Array.isArray(s.rawMaterials)
        ? s.rawMaterials.map(toRawMaterialOption).filter(Boolean)
        : [];
      setSelectedRawMaterials(mapped);
    }
  }, [supplierData]);

  const loadRawMaterialOptions = useCallback(async (inputValue) => {
    const trimmed = String(inputValue || '').trim();
    const res = await triggerGetItems({
      productType: 'RAW_ITEM',
      status: 'active',
      limit: 25,
      ...(trimmed ? { search: trimmed } : {}),
    }).unwrap();
    const items = res?.items || [];
    return items
      .filter((item) => item.productType === 'RAW_ITEM' && item.status !== 'inactive')
      .map(toRawMaterialOption)
      .filter(Boolean);
  }, [triggerGetItems]);

  const handleRawMaterialsChange = (nextOptions) => {
    const seen = new Set();
    const deduped = [];
    for (const opt of nextOptions || []) {
      if (opt?.value && !seen.has(opt.value)) {
        seen.add(opt.value);
        deduped.push(opt);
      }
    }
    setSelectedRawMaterials(deduped);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!supplierName.trim()) {
      setError('Supplier Name is required.');
      return;
    }

    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }

    const payload = {
      supplierCode: supplierCode.trim() || undefined,
      supplierName: supplierName.trim(),
      legalName: legalName.trim(),
      contactPerson: contactPerson.trim(),
      email: email.trim().toLowerCase(),
      phone: phone.trim(),
      alternatePhone: alternatePhone.trim(),
      address: address.trim(),
      city: city.trim(),
      state: state.trim(),
      country: country.trim() || 'India',
      pincode: pincode.trim(),
      gstin: gstin.trim().toUpperCase(),
      pan: pan.trim().toUpperCase(),
      paymentTerms: paymentTerms.trim(),
      creditDays: Number(creditDays) || 0,
      bankName: bankName.trim(),
      accountNumber: accountNumber.trim(),
      ifsc: ifsc.trim().toUpperCase(),
      status,
      remarks: remarks.trim(),
      rawMaterials: selectedRawMaterials.map((opt) => opt.value),
    };

    setLoading(true);
    try {
      let res;
      if (isEditMode) {
        res = await updateSupplierMutation({ id, ...payload }).unwrap();
      } else {
        res = await createSupplierMutation(payload).unwrap();
      }

      const savedSupplier = res.supplier || res;
      setSuccess(res.message || 'Supplier record saved successfully.');
      setTimeout(() => {
        navigate(`/suppliers/${savedSupplier._id || id}`);
      }, 600);
    } catch (err) {
      console.error('Save supplier error:', err);
      setError(err?.data?.message || err?.message || 'Error saving supplier. Please check inputs.');
    } finally {
      setLoading(false);
    }
  };

  if (initialLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-3">
        <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
        <span className="text-slate-500 text-xs font-semibold">Loading supplier details...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={isEditMode ? `Edit Supplier (${supplierCode})` : 'Register New Supplier'}
        subtitle={isEditMode ? 'Update master contact, compliance, tax and bank details for this procurement vendor.' : 'Create a dedicated procurement supplier master for purchase orders and material receipts.'}
        actions={
          <Button variant="secondary" size="sm" onClick={() => navigate('/suppliers')}>
            <ArrowLeft size={14} className="mr-1.5" />
            Back to Suppliers
          </Button>
        }
      />

      {error && <Alert type="danger" message={error} onClose={() => setError('')} />}
      {success && <Alert type="success" message={success} onClose={() => setSuccess('')} />}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* SECTION 1: PRIMARY IDENTIFICATION */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs space-y-4">
          <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider border-b border-slate-100 pb-2.5 flex items-center gap-2">
            <Building2 size={16} className="text-blue-600" />
            Basic Supplier Details
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {isEditMode && (
              <FormField label="Supplier Code">
                <Input
                  type="text"
                  value={supplierCode}
                  onChange={(e) => setSupplierCode(e.target.value)}
                  placeholder="Auto-generated (e.g. SUP-000001)"
                  className="font-mono bg-slate-50"
                  disabled
                />
              </FormField>
            )}

            <FormField label="Supplier Name (Display Name)" required className={isEditMode ? '' : 'md:col-span-2'}>
              <Input
                type="text"
                placeholder="e.g. Zenith Industrial Supplies Pvt Ltd"
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                required
              />
            </FormField>

            <FormField label="Legal Registered Name">
              <Input
                type="text"
                placeholder="Full registered company name"
                value={legalName}
                onChange={(e) => setLegalName(e.target.value)}
              />
            </FormField>

            <FormField label="Primary Contact Person">
              <Input
                type="text"
                placeholder="e.g. Rajiv Malhotra"
                value={contactPerson}
                onChange={(e) => setContactPerson(e.target.value)}
              />
            </FormField>

            <FormField label="Primary Phone Number">
              <Input
                type="text"
                placeholder="e.g. +91 98765 43210"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </FormField>

            <FormField label="Alternate Phone Number">
              <Input
                type="text"
                placeholder="e.g. 020-27483920"
                value={alternatePhone}
                onChange={(e) => setAlternatePhone(e.target.value)}
              />
            </FormField>

            <FormField label="Email Address">
              <Input
                type="email"
                placeholder="sales@supplier.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </FormField>

            <FormField label="Account Status" required>
              <Select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                required
              >
                <option value="active">Active (Selectable in PO)</option>
                <option value="inactive">Inactive (Disabled)</option>
              </Select>
            </FormField>
          </div>
        </div>

        {/* SECTION 2: ADDRESS & LOCATION */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs space-y-4">
          <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider border-b border-slate-100 pb-2.5 flex items-center gap-2">
            <Building size={16} className="text-blue-600" />
            Address & Location Information
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <FormField label="Street Address" className="md:col-span-2">
              <Input
                type="text"
                placeholder="Plot no, Factory address, Street name..."
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />
            </FormField>

            <FormField label="City">
              <Input
                type="text"
                placeholder="City"
                value={city}
                onChange={(e) => setCity(e.target.value)}
              />
            </FormField>

            <FormField label="State">
              <Input
                type="text"
                placeholder="State / Region"
                value={state}
                onChange={(e) => setState(e.target.value)}
              />
            </FormField>

            <FormField label="Country">
              <Input
                type="text"
                placeholder="Country"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
              />
            </FormField>

            <FormField label="Postal Code (Pincode)">
              <Input
                type="text"
                placeholder="Pincode"
                value={pincode}
                onChange={(e) => setPincode(e.target.value)}
              />
            </FormField>
          </div>
        </div>

        {/* SECTION 3: TAXATION & FINANCIAL TERMS */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs space-y-4">
          <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider border-b border-slate-100 pb-2.5 flex items-center gap-2">
            <CreditCard size={16} className="text-blue-600" />
            Taxation, Compliance & Payment Terms
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <FormField label="GSTIN Number">
              <Input
                type="text"
                placeholder="27AAACA1234A1Z5"
                value={gstin}
                onChange={(e) => setGstin(e.target.value.toUpperCase())}
                className="font-mono uppercase"
              />
            </FormField>

            <FormField label="PAN Number">
              <Input
                type="text"
                placeholder="AAACA1234A"
                value={pan}
                onChange={(e) => setPan(e.target.value.toUpperCase())}
                className="font-mono uppercase"
              />
            </FormField>

            <FormField label="Default Payment Terms">
              <Input
                type="text"
                placeholder="e.g. Net 30 Days from GRN"
                value={paymentTerms}
                onChange={(e) => setPaymentTerms(e.target.value)}
              />
            </FormField>

            <FormField label="Credit Period (Days)">
              <Input
                type="number"
                min="0"
                placeholder="30"
                value={creditDays}
                onChange={(e) => setCreditDays(e.target.value)}
              />
            </FormField>

            <FormField label="Bank Name">
              <Input
                type="text"
                placeholder="Bank Name"
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
              />
            </FormField>

            <FormField label="Bank Account Number">
              <Input
                type="text"
                placeholder="Account number"
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value)}
                className="font-mono"
              />
            </FormField>

            <FormField label="IFSC Code">
              <Input
                type="text"
                placeholder="HDFC0001234"
                value={ifsc}
                onChange={(e) => setIfsc(e.target.value.toUpperCase())}
                className="font-mono uppercase"
              />
            </FormField>

            <FormField label="General Notes / Remarks" className="lg:col-span-4">
              <Textarea
                placeholder="Quality certifications, ISO standards, vendor ratings..."
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                rows={2}
              />
            </FormField>
          </div>
        </div>

        {/* SECTION 4: ASSOCIATED RAW MATERIALS */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
              <Package size={16} className="text-blue-600" />
              Associated Raw Materials
            </h3>
            <span className="text-[11px] font-semibold text-slate-500">
              {selectedRawMaterials.length} selected
            </span>
          </div>

          <FormField
            label="Associated Raw Materials"
            helperText="Search active Raw Material items by Item Code or Item Name. Leave empty if not applicable."
          >
            <AsyncMultiSelect
              name="rawMaterials"
              value={selectedRawMaterials}
              onChange={handleRawMaterialsChange}
              loadOptions={loadRawMaterialOptions}
              placeholder="Search raw material by item code or name..."
            />
          </FormField>

          {selectedRawMaterials.some((opt) => opt.isInactive) && (
            <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
              Materials highlighted in amber are currently inactive in Item Master. You can keep existing mappings or click × to remove them.
            </p>
          )}
        </div>

        {/* SUBMIT BUTTONS */}
        <div className="flex items-center justify-end gap-3 pt-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() => navigate('/suppliers')}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            loading={loading}
          >
            <Save size={14} className="mr-1.5" />
            {isEditMode ? 'Update Supplier' : 'Save Supplier Master'}
          </Button>
        </div>
      </form>
    </div>
  );
};

export default SupplierForm;
