import React, { useState, useEffect } from 'react';
import {
  useCreateAhuComponentMutation,
  useUpdateAhuComponentMutation,
} from '../../features/ahu/ahuApi';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import Alert from '../../components/ui/Alert';
import { FormField, Input, Select, Textarea } from '../../components/ui/FormField';
import { extractApiErrorMessage } from '../ahu/ahuConstants';

const normalizeCodeInput = (val) =>
  String(val || '')
    .toUpperCase()
    .replace(/\s+/g, '_');

const AhuComponentFormModal = ({ component, isOpen, onClose, onSuccess }) => {
  const isEditMode = Boolean(component?._id);

  const [createComponent] = useCreateAhuComponentMutation();
  const [updateComponent] = useUpdateAhuComponentMutation();

  const [formData, setFormData] = useState({
    componentCode: '',
    componentName: '',
    description: '',
    isActive: true,
  });
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    if (component) {
      setFormData({
        componentCode: component.componentCode || '',
        componentName: component.componentName || '',
        description: component.description || '',
        isActive: component.isActive !== undefined ? Boolean(component.isActive) : true,
      });
    } else {
      setFormData({
        componentCode: '',
        componentName: '',
        description: '',
        isActive: true,
      });
    }
    setErrorMessage('');
  }, [isOpen, component]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');

    const code = normalizeCodeInput(formData.componentCode).trim();
    const name = String(formData.componentName || '').trim().replace(/\s+/g, ' ');

    if (!code) {
      setErrorMessage('Component Code is required.');
      return;
    }
    if (!name) {
      setErrorMessage('Component Name is required.');
      return;
    }

    const payload = {
      componentCode: code,
      componentName: name,
      description: String(formData.description || '').trim(),
      isActive: Boolean(formData.isActive),
    };

    setSubmitting(true);
    try {
      if (isEditMode) {
        await updateComponent({ id: component._id, ...payload }).unwrap();
      } else {
        await createComponent(payload).unwrap();
      }
      if (onSuccess) {
        onSuccess(
          isEditMode
            ? `Component "${name}" updated successfully.`
            : `Component "${name}" created successfully.`
        );
      }
      onClose();
    } catch (err) {
      setErrorMessage(extractApiErrorMessage(err, 'Failed to save AHU component.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditMode ? `Edit Component — ${component.componentName}` : 'Add AHU Component'}
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handleSubmit} loading={submitting}>
            {isEditMode ? 'Update Component' : 'Create Component'}
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {errorMessage && (
          <Alert type="danger" message={errorMessage} onClose={() => setErrorMessage('')} />
        )}

        <FormField
          label="Component Code"
          required
          helperText="Uppercase identifier (e.g. MOTOR, BLOWER). Changing code is blocked if already assigned to an AHU."
        >
          <Input
            name="componentCode"
            value={formData.componentCode}
            onChange={(e) =>
              setFormData((prev) => ({
                ...prev,
                componentCode: normalizeCodeInput(e.target.value),
              }))
            }
            placeholder="e.g. PRE_FILTER"
            disabled={submitting}
            autoFocus={!isEditMode}
          />
        </FormField>

        <FormField label="Component Name" required>
          <Input
            name="componentName"
            value={formData.componentName}
            onChange={(e) =>
              setFormData((prev) => ({ ...prev, componentName: e.target.value }))
            }
            placeholder="e.g. Pre Filter"
            disabled={submitting}
            autoFocus={isEditMode}
          />
        </FormField>

        <FormField label="Status" required>
          <Select
            name="isActive"
            value={formData.isActive ? 'active' : 'inactive'}
            onChange={(e) =>
              setFormData((prev) => ({ ...prev, isActive: e.target.value === 'active' }))
            }
            disabled={submitting}
            required
          >
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </Select>
        </FormField>

        <FormField label="Description">
          <Textarea
            name="description"
            value={formData.description}
            onChange={(e) =>
              setFormData((prev) => ({ ...prev, description: e.target.value }))
            }
            placeholder="Optional description of component role in AHU"
            rows={3}
            disabled={submitting}
          />
        </FormField>
      </form>
    </Modal>
  );
};

export default AhuComponentFormModal;
