import React, { useState, useEffect, useMemo } from 'react';
import {
  useCreateItemCategoryMutation,
  useUpdateItemCategoryMutation,
  useGetItemGroupsQuery,
  useGetSpecificationsQuery,
  useGetCategorySpecificationsQuery,
} from '../../features/masterData/masterDataApi';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import Alert from '../../components/ui/Alert';
import { FormField, Input, Select } from '../../components/ui/FormField';
import { isSystemInternalCategoryCode } from '../../utils/itemCategoryHelpers';
import { Layers, Plus, Trash2, Sliders } from 'lucide-react';

const ItemCategoryFormModal = ({ category, isOpen, onClose, onSuccess }) => {
  const isEditMode = !!category;

  const [createItemCategoryMutation] = useCreateItemCategoryMutation();
  const [updateItemCategoryMutation] = useUpdateItemCategoryMutation();

  const { data: groupsRes, isLoading: loadingGroups } = useGetItemGroupsQuery(
    { typeFilter: 'MASTER', status: 'active' },
    { skip: !isOpen }
  );

  const useSpecsHook = useGetSpecificationsQuery || (() => ({ data: null, isLoading: false }));
  const useCatSpecsHook = useGetCategorySpecificationsQuery || (() => ({ data: null, isLoading: false }));

  const { data: masterSpecsRes, isLoading: loadingMasterSpecs } = useSpecsHook(undefined, {
    skip: !isOpen,
  });
  const { data: existingCatSpecsRes, isLoading: loadingCategorySpecs } = useCatSpecsHook(category?._id, {
    skip: !isOpen || !isEditMode || !category?._id,
  });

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

  const masterSpecs = useMemo(() => {
    const list = masterSpecsRes?.specifications || (Array.isArray(masterSpecsRes) ? masterSpecsRes : []);
    return Array.isArray(list) ? list.filter((s) => s.status === 'active') : [];
  }, [masterSpecsRes]);

  const [formData, setFormData] = useState({
    categoryCode: '',
    categoryName: '',
    itemGroup: '',
    description: '',
    status: 'active',
  });

  const [specRows, setSpecRows] = useState([]);
  const [specsModified, setSpecsModified] = useState(false);
  const [selectedSpecId, setSelectedSpecId] = useState('');
  const [specRequired, setSpecRequired] = useState(false);
  const [specOrder, setSpecOrder] = useState(0);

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
    setSpecRows([]);
    setSpecsModified(false);
    setSelectedSpecId('');
    setSpecRequired(false);
    setSpecOrder(0);
    setErrorMessage('');
    setSuccessMessage('');
  }, [category, isOpen]);

  useEffect(() => {
    if (!isOpen || !isEditMode || specsModified) return;
    const list = existingCatSpecsRes?.specifications;
    if (!Array.isArray(list)) return;

    const mapped = list
      .filter((cs) => cs && cs.specification)
      .map((cs, idx) => ({
        specificationId: String(cs.specification._id || cs.specification),
        specificationCode: cs.specification.specificationCode || '',
        specificationName: cs.specification.specificationName || '',
        dataType: cs.specification.dataType || '',
        unitCode: cs.specification.unit?.uomCode || '',
        required: !!cs.required,
        displayOrder: cs.displayOrder ?? idx,
      }));
    setSpecRows(mapped);
    setSpecOrder(mapped.length);
  }, [isOpen, isEditMode, existingCatSpecsRes, specsModified]);

  const availableMasterSpecs = useMemo(() => {
    const selectedSet = new Set(specRows.map((r) => String(r.specificationId)));
    return masterSpecs.filter((ms) => !selectedSet.has(String(ms._id)));
  }, [masterSpecs, specRows]);

  if (!isOpen) return null;

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: name === 'categoryCode' ? value.toUpperCase() : value,
    }));
  };

  const handleAddSpecRow = () => {
    if (!selectedSpecId) {
      setErrorMessage('Please select a specification to add.');
      return;
    }
    const specObj = masterSpecs.find((s) => String(s._id) === String(selectedSpecId));
    if (!specObj) return;

    if (specRows.some((r) => String(r.specificationId) === String(specObj._id))) {
      setErrorMessage('This specification is already added to the category.');
      return;
    }

    const parsedOrder = Number(specOrder);
    const nextRow = {
      specificationId: String(specObj._id),
      specificationCode: specObj.specificationCode || '',
      specificationName: specObj.specificationName || '',
      dataType: specObj.dataType || '',
      unitCode: specObj.unit?.uomCode || '',
      required: !!specRequired,
      displayOrder: Number.isFinite(parsedOrder) ? parsedOrder : specRows.length,
    };

    setSpecRows((prev) => [...prev, nextRow]);
    setSpecsModified(true);
    setSelectedSpecId('');
    setSpecRequired(false);
    setSpecOrder(specRows.length + 1);
    setErrorMessage('');
  };

  const handleUpdateSpecRow = (specId, field, value) => {
    setSpecRows((prev) =>
      prev.map((row) => {
        if (String(row.specificationId) !== String(specId)) return row;
        if (field === 'displayOrder') {
          return { ...row, displayOrder: value === '' ? 0 : Number(value) };
        }
        return { ...row, [field]: value };
      })
    );
    setSpecsModified(true);
  };

  const handleRemoveSpecRow = (specId) => {
    setSpecRows((prev) => prev.filter((row) => String(row.specificationId) !== String(specId)));
    setSpecsModified(true);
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
      ...(specsModified || specRows.length > 0
        ? {
            specifications: specRows.map((row, idx) => ({
              specificationId: row.specificationId,
              required: !!row.required,
              displayOrder: Number.isFinite(Number(row.displayOrder)) ? Number(row.displayOrder) : idx,
            })),
          }
        : {}),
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
      maxWidth="680px"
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
              Add a new Item Category under an Item Group and configure its code, name, status, description, and specifications.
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

        {/* Category Specifications Section */}
        <div style={{ gridColumn: 'span 2' }} className="mt-2 pt-3 border-t border-slate-200 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <Sliders size={14} className="text-blue-600" />
              <span>Category Specifications ({specRows.length})</span>
            </div>
            <span className="text-[11px] text-slate-500">
              Assign and configure technical specifications for items in this category
            </span>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
              <div className="sm:col-span-6">
                <FormField label="Specification Parameter">
                  <Select
                    name="categorySpecificationId"
                    value={selectedSpecId}
                    onChange={(e) => setSelectedSpecId(e.target.value)}
                    disabled={submitting || loadingMasterSpecs || availableMasterSpecs.length === 0}
                  >
                    <option value="">
                      {availableMasterSpecs.length === 0
                        ? (masterSpecs.length === 0 ? '-- No active specifications --' : 'All active specs added')
                        : '-- Select Specification --'}
                    </option>
                    {availableMasterSpecs.map((s) => (
                      <option key={s._id} value={s._id}>
                        {s.specificationCode} — {s.specificationName} ({s.dataType})
                      </option>
                    ))}
                  </Select>
                </FormField>
              </div>

              <div className="sm:col-span-2">
                <FormField label="Order">
                  <Input
                    type="number"
                    name="categorySpecificationOrder"
                    value={specOrder}
                    onChange={(e) => setSpecOrder(e.target.value)}
                    disabled={submitting}
                  />
                </FormField>
              </div>

              <div className="sm:col-span-2">
                <FormField label="Required?">
                  <label className="h-[34px] inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      name="categorySpecificationRequired"
                      checked={specRequired}
                      onChange={(e) => setSpecRequired(e.target.checked)}
                      disabled={submitting}
                    />
                    <span>Required</span>
                  </label>
                </FormField>
              </div>

              <div className="sm:col-span-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  icon={Plus}
                  onClick={handleAddSpecRow}
                  disabled={submitting || !selectedSpecId}
                  className="w-full"
                >
                  Add
                </Button>
              </div>
            </div>
          </div>

          {loadingCategorySpecs ? (
            <div className="text-center py-3 text-xs text-slate-500">
              Loading category specifications...
            </div>
          ) : specRows.length === 0 ? (
            <div className="text-center py-3 text-xs text-slate-500 bg-white border border-slate-200 rounded-lg">
              No specifications assigned yet. Select a specification above to add it.
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-lg bg-white">
              <table className="w-full border-collapse text-left text-xs whitespace-nowrap">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-2.5 py-2 w-20">Order</th>
                    <th className="px-2.5 py-2">Code</th>
                    <th className="px-2.5 py-2">Specification Name</th>
                    <th className="px-2.5 py-2">Type</th>
                    <th className="px-2.5 py-2">UOM</th>
                    <th className="px-2.5 py-2 text-center">Required</th>
                    <th className="px-2.5 py-2 text-right">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {specRows.map((row) => (
                    <tr key={row.specificationId}>
                      <td className="px-2.5 py-1.5">
                        <Input
                          type="number"
                          value={row.displayOrder ?? 0}
                          onChange={(e) => handleUpdateSpecRow(row.specificationId, 'displayOrder', e.target.value)}
                          disabled={submitting}
                          className="w-16 text-xs py-1"
                        />
                      </td>
                      <td className="px-2.5 py-1.5 font-mono font-semibold text-blue-700">
                        {row.specificationCode || '—'}
                      </td>
                      <td className="px-2.5 py-1.5 font-semibold text-slate-900">
                        {row.specificationName || '—'}
                      </td>
                      <td className="px-2.5 py-1.5 uppercase text-[10.5px] text-slate-600">
                        {row.dataType || '—'}
                      </td>
                      <td className="px-2.5 py-1.5 text-slate-600">
                        {row.unitCode || '—'}
                      </td>
                      <td className="px-2.5 py-1.5 text-center">
                        <input
                          type="checkbox"
                          checked={!!row.required}
                          onChange={(e) => handleUpdateSpecRow(row.specificationId, 'required', e.target.checked)}
                          disabled={submitting}
                          aria-label={`Required ${row.specificationName}`}
                        />
                      </td>
                      <td className="px-2.5 py-1.5 text-right">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          icon={Trash2}
                          onClick={() => handleRemoveSpecRow(row.specificationId)}
                          disabled={submitting}
                          style={{ color: 'var(--danger-600)' }}
                          title="Remove Specification"
                        >
                          Remove
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </form>
    </Modal>
  );
};

export default ItemCategoryFormModal;
