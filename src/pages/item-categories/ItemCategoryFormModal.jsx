import React, { useState, useEffect, useMemo } from 'react';
import {
  useCreateItemCategoryMutation,
  useUpdateItemCategoryMutation,
  useGetItemGroupsQuery,
} from '../../features/masterData/masterDataApi';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import Alert from '../../components/ui/Alert';
import { FormField, Input, Select } from '../../components/ui/FormField';
import { isSystemInternalCategoryCode } from '../../utils/itemCategoryHelpers';
import { Layers } from 'lucide-react';

const ItemCategoryFormModal = ({ category, isOpen, onClose, onSuccess }) => {
  const isEditMode = !!category;

  const [createItemCategoryMutation] = useCreateItemCategoryMutation();
  const [updateItemCategoryMutation] = useUpdateItemCategoryMutation();

  const { data: groupsRes, isLoading: loadingGroups } = useGetItemGroupsQuery(
    { typeFilter: 'MASTER', status: 'active' },
    { skip: !isOpen }
  );

  const itemGroups = useMemo(() => {
    const list = groupsRes?.itemGroups || groupsRes?.groups || [];
    const active = Array.isArray(list) ? list.filter((g) => g.status === 'active') : [];
    const existingGroup = category?.itemGroup;
    if (
      isEditMode &&
      existingGroup &&
      typeof existingGroup === 'object' &&
      existingGroup._id &&
      !active.some((g) => String(g._id) === String(existingGroup._id))
    ) {
      return [...active, existingGroup];
    }
    return active;
  }, [groupsRes, isEditMode, category]);

  const [formData, setFormData] = useState({
    categoryCode: '',
    categoryName: '',
    itemGroup: '',
    description: '',
    status: 'active',
  });

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  useEffect(() => {
    if (category) {
      setFormData({
        categoryCode: category.categoryCode || '',
        categoryName: category.categoryName || '',
        itemGroup: category.itemGroup?._id || category.itemGroup || '',
        description: category.description || '',
        status: category.status || 'active',
      });
    } else {
      setFormData({
        categoryCode: '',
        categoryName: '',
        itemGroup: '',
        description: '',
        status: 'active',
      });
    }
    setErrorMessage('');
    setSuccessMessage('');
  }, [category, isOpen]);

  if (!isOpen) return null;

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: name === 'categoryCode' ? value.toUpperCase() : value,
    }));
  };

  const validate = () => {
    const trimmedCode = formData.categoryCode.trim().toUpperCase();
    if (!trimmedCode) {
      return 'Category Code is required.';
    }
    if (isSystemInternalCategoryCode(trimmedCode)) {
      return `Category Code '${trimmedCode}' is reserved for an internal system sequence.`;
    }
    if (!formData.categoryName.trim()) {
      return 'Category Name is required.';
    }
    if (!formData.itemGroup) {
      return 'Please select an Item Group.';
    }
    if (!['active', 'inactive'].includes(formData.status)) {
      return 'Status must be active or inactive.';
    }
    return null;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const valError = validate();
    if (valError) {
      setErrorMessage(valError);
      return;
    }

    const payload = {
      categoryCode: formData.categoryCode.trim().toUpperCase(),
      categoryName: formData.categoryName.trim(),
      itemGroup: formData.itemGroup,
      description: (formData.description || '').trim(),
      status: formData.status,
    };

    setSubmitting(true);
    setErrorMessage('');
    setSuccessMessage('');

    try {
      if (isEditMode) {
        await updateItemCategoryMutation({ id: category._id, ...payload }).unwrap();
        setSuccessMessage('Item category updated successfully!');
        setTimeout(() => {
          if (onSuccess) onSuccess();
          onClose();
        }, 800);
      } else {
        await createItemCategoryMutation(payload).unwrap();
        setSuccessMessage('Item category created successfully!');
        setTimeout(() => {
          if (onSuccess) onSuccess();
          onClose();
        }, 800);
      }
    } catch (err) {
      const apiMsg = err?.data?.message || err?.message || 'Failed to save item category.';
      setErrorMessage(apiMsg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditMode ? `Edit Item Category (${formData.categoryCode})` : 'Add Item Category'}
      maxWidth="520px"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handleSubmit} loading={submitting}>
            {isEditMode ? 'Update Category' : 'Create Category'}
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="form-grid">
        {errorMessage && (
          <div style={{ gridColumn: 'span 2' }}>
            <Alert type="danger" message={errorMessage} onClose={() => setErrorMessage('')} />
          </div>
        )}

        {successMessage && (
          <div style={{ gridColumn: 'span 2' }}>
            <Alert type="success" message={successMessage} />
          </div>
        )}

        {/* Informational note on category setup */}
        {!isEditMode && (
          <div style={{ gridColumn: 'span 2' }} className="mb-1 p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <Layers size={14} className="text-blue-600" />
              <span>Item Category Setup</span>
            </div>
            <p className="text-[11.5px] text-slate-600 mt-1">
              Add a new Item Category under an Item Group and configure its code, name, status, and description.
            </p>
          </div>
        )}

        {/* Item Group Select */}
        <FormField label="Item Group" required fullWidth helperText="Assign this category to an Item Group (Raw, Filter, Coil, AHU)">
          <Select
            name="itemGroup"
            value={formData.itemGroup}
            onChange={handleChange}
            disabled={submitting || loadingGroups}
          >
            <option value="">-- Select Item Group --</option>
            {itemGroups.map((g) => (
              <option key={g._id} value={g._id}>
                {g.groupName} ({g.groupCode}){g.status === 'inactive' ? ' — Inactive' : ''}
              </option>
            ))}
          </Select>
        </FormField>

        {/* Category Code Input */}
        <FormField
          label="Category Code"
          required
          fullWidth
          helperText={
            isEditMode
              ? 'Unique code identifier. Code changes are blocked if items or orders depend on this category.'
              : 'Unique uppercase code identifier (e.g. PRE_FILTER, GASKET)'
          }
        >
          <Input
            name="categoryCode"
            placeholder="e.g. PRE_FILTER"
            value={formData.categoryCode}
            onChange={handleChange}
            disabled={submitting}
            autoFocus={!isEditMode}
          />
        </FormField>

        {/* Category Name Input */}
        <FormField label="Category Name" required fullWidth helperText="Unique descriptive name (e.g. Pre-Filters, Aluminum Media)">
          <Input
            name="categoryName"
            placeholder="e.g. Pre-Filters"
            value={formData.categoryName}
            onChange={handleChange}
            disabled={submitting}
          />
        </FormField>

        {/* Status Select */}
        <FormField label="Status" required fullWidth>
          <Select
            name="status"
            value={formData.status}
            onChange={handleChange}
            disabled={submitting}
          >
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </Select>
        </FormField>

        {/* Description Field */}
        <FormField label="Description" fullWidth helperText="Optional usage details or scope for this category">
          <Input
            name="description"
            placeholder="e.g. Custom category for pre-filtration components"
            value={formData.description}
            onChange={handleChange}
            disabled={submitting}
          />
        </FormField>
      </form>
    </Modal>
  );
};

export default ItemCategoryFormModal;
