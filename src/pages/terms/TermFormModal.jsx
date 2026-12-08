import React, { useState, useEffect } from 'react';
import { useCreateTermMutation, useUpdateTermMutation } from '../../features/masterData/masterDataApi';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import Alert from '../../components/ui/Alert';
import { FormField, Input, Select } from '../../components/ui/FormField';
import {
  TAB_DELIVERY,
  TAB_MODE_OF_TRANSPORT,
  TERM_TYPE_LIST,
  getTermTypeMeta,
  normalizeTermType,
} from './termConstants';

const TermFormModal = ({
  term,
  defaultTermType = TAB_DELIVERY,
  isOpen,
  onClose,
  onSuccess,
}) => {
  const isEdit = !!term;

  const [createTermMutation] = useCreateTermMutation();
  const [updateTermMutation] = useUpdateTermMutation();

  const [formData, setFormData] = useState({
    termType: normalizeTermType(defaultTermType),
    termName: '',
    termCode: '',
    description: '',
    isActive: true,
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (term) {
      setFormData({
        termType: normalizeTermType(term.termType),
        termName: term.termName || '',
        termCode: term.termCode || '',
        description: term.description || '',
        isActive: term.isActive !== undefined ? term.isActive : term.status === 'active',
      });
    } else {
      setFormData({
        termType: normalizeTermType(defaultTermType === 'ALL' ? TAB_DELIVERY : defaultTermType),
        termName: '',
        termCode: '',
        description: '',
        isActive: true,
      });
    }
    setError('');
  }, [term, defaultTermType, isOpen]);

  if (!isOpen) return null;

  const currentType = normalizeTermType(formData.termType);
  const isTransportMode = currentType === TAB_MODE_OF_TRANSPORT;
  const typeMeta = getTermTypeMeta(currentType);
  const TypeIcon = typeMeta.icon;

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : (name === 'termCode' ? value.toUpperCase() : value),
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.termName.trim()) {
      setError(isTransportMode ? 'Transport name is required' : 'Term name is required');
      return;
    }
    if (isTransportMode && !formData.termCode.trim()) {
      setError('Transport code is required');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const payload = {
        termType: currentType,
        termName: formData.termName.trim(),
        termCode: isTransportMode ? formData.termCode.trim().toUpperCase() : '',
        description: formData.description.trim(),
        isActive: formData.isActive,
        status: formData.isActive ? 'active' : 'inactive',
      };

      if (isEdit) {
        await updateTermMutation({ id: term._id, ...payload }).unwrap();
      } else {
        await createTermMutation(payload).unwrap();
      }

      onSuccess(
        `${typeMeta.label} "${formData.termName.trim()}" ${
          isEdit ? 'updated' : 'created'
        } successfully.`
      );
      onClose();
    } catch (err) {
      console.error('Error saving term:', err);
      setError(
        err?.data?.message ||
          err?.message ||
          `Failed to ${isEdit ? 'update' : 'create'} term.`
      );
    } finally {
      setLoading(false);
    }
  };

  const titleText = isEdit ? `Edit ${typeMeta.label}` : `Add ${typeMeta.label}`;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={titleText}
      size="md"
      footer={
        <div className="flex items-center justify-end gap-2.5">
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handleSubmit} loading={loading}>
            {isEdit ? 'Save Changes' : `Create ${typeMeta.label}`}
          </Button>
        </div>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <Alert type="danger" message={error} onClose={() => setError('')} />}

        {/* Visual Pill Indicator for Active Term Type */}
        <div className="flex items-center gap-2 p-3 bg-slate-50 border border-slate-200/80 rounded-xl text-xs text-slate-700">
          <div className={`p-1.5 rounded-lg ${typeMeta.pillIconClass}`}>
            <TypeIcon size={16} />
          </div>
          <div className="flex-1">
            <span className="font-semibold text-slate-900">{typeMeta.label}</span>
            <p className="text-[11px] text-slate-500">
              Saved under the unified{' '}
              <code className="text-slate-800 font-medium">terms</code> collection with{' '}
              <span className="font-semibold">{currentType}</span> type.
            </p>
          </div>
        </div>

        {/* Term Type Selector */}
        <FormField label="Term Type" required>
          <Select
            name="termType"
            value={currentType}
            onChange={(e) =>
              setFormData((prev) => ({
                ...prev,
                termType: normalizeTermType(e.target.value),
              }))
            }
          >
            {TERM_TYPE_LIST.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </Select>
        </FormField>

        {/* Term Name / Transport Name */}
        <FormField
          label={isTransportMode ? 'Transport Name' : `${typeMeta.label} Name`}
          required
          helperText={`e.g. ${typeMeta.example}`}
        >
          <Input
            name="termName"
            value={formData.termName}
            onChange={handleChange}
            placeholder={
              isTransportMode
                ? 'e.g. Road Transport'
                : `Enter ${typeMeta.label.toLowerCase()} name...`
            }
            autoFocus
            required
          />
        </FormField>

        {/* Transport Code (only for Mode of Transport) */}
        {isTransportMode && (
          <FormField
            label="Transport Code"
            required
            helperText="Unique uppercase code displayed in quotations and PDFs (e.g. ROAD, AIR, SEA)"
          >
            <Input
              name="termCode"
              value={formData.termCode}
              onChange={handleChange}
              placeholder="e.g. ROAD"
              className="font-mono uppercase"
              required
            />
          </FormField>
        )}

        {/* Description */}
        <FormField
          label="Description / Terms Clause"
          helperText="Detailed specification or contractual clause to print on documents."
        >
          <textarea
            name="description"
            value={formData.description}
            onChange={handleChange}
            rows={3}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500 placeholder-slate-400"
            placeholder="Enter clause or detailed description (optional)..."
          />
        </FormField>

        {/* Status */}
        <FormField label="Status">
          <Select
            name="isActive"
            value={formData.isActive ? 'true' : 'false'}
            onChange={(e) =>
              setFormData((prev) => ({
                ...prev,
                isActive: e.target.value === 'true',
              }))
            }
          >
            <option value="true">Active</option>
            <option value="false">Inactive</option>
          </Select>
        </FormField>
      </form>
    </Modal>
  );
};

export default TermFormModal;
