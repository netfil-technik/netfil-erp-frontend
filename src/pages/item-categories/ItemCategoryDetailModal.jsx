import React, { useState, useEffect, useMemo } from 'react';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import StatusBadge from '../../components/ui/StatusBadge';
import {
  useGetCategorySpecificationsQuery,
} from '../../features/masterData/masterDataApi';
import { Edit } from 'lucide-react';

const ItemCategoryDetailModal = ({ category, isOpen, onClose, onEdit, canEdit }) => {
  const [activeTab, setActiveTab] = useState('details'); // 'details' | 'specifications'

  const {
    data: categorySpecsData,
    isLoading: loadingSpecs,
  } = useGetCategorySpecificationsQuery(category?._id, { skip: !isOpen || !category?._id });

  const categorySpecs = useMemo(() => {
    return categorySpecsData?.specifications || (Array.isArray(categorySpecsData) ? categorySpecsData : []);
  }, [categorySpecsData]);

  useEffect(() => {
    if (!isOpen || !category) return;
    setActiveTab('details');
  }, [category, isOpen]);

  if (!isOpen || !category) return null;

  const formatDate = (dateString) => {
    if (!dateString) return '—';
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Item Category Details — ${category.categoryCode}`}
      maxWidth="680px"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          {canEdit && (
            <Button
              variant="primary"
              icon={Edit}
              onClick={() => {
                onClose();
                onEdit(category);
              }}
            >
              Edit Category
            </Button>
          )}
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        {/* Navigation Tabs */}
        <div style={{ borderBottom: '1px solid var(--neutral-200)', marginBottom: '4px' }}>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('details')}
              style={{
                padding: '8px 12px',
                border: 'none',
                background: 'none',
                borderBottom: activeTab === 'details' ? '2px solid var(--primary-600)' : '2px solid transparent',
                color: activeTab === 'details' ? 'var(--primary-700)' : 'var(--neutral-600)',
                fontWeight: activeTab === 'details' ? 600 : 500,
                fontSize: '13px',
                cursor: 'pointer'
              }}
            >
              Category Details
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('specifications')}
              style={{
                padding: '8px 12px',
                border: 'none',
                background: 'none',
                borderBottom: activeTab === 'specifications' ? '2px solid var(--primary-600)' : '2px solid transparent',
                color: activeTab === 'specifications' ? 'var(--primary-700)' : 'var(--neutral-600)',
                fontWeight: activeTab === 'specifications' ? 600 : 500,
                fontSize: '13px',
                cursor: 'pointer'
              }}
            >
              Category Specifications {categorySpecs.length > 0 && `(${categorySpecs.length})`}
            </button>
          </div>
        </div>

        {/* TAB 1: CATEGORY DETAILS */}
        {activeTab === 'details' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '12px',
                backgroundColor: 'var(--neutral-50)',
                padding: '12px',
                borderRadius: '6px',
                border: '1px solid var(--neutral-200)',
              }}
            >
              <div>
                <div style={{ fontSize: '11px', color: 'var(--neutral-500)', textTransform: 'uppercase', fontWeight: 600 }}>
                  Category Code
                </div>
                <div className="font-mono" style={{ fontSize: '14px', fontWeight: 700, color: 'var(--primary-700)', marginTop: '2px' }}>
                  {category.categoryCode}
                </div>
              </div>

              <div>
                <div style={{ fontSize: '11px', color: 'var(--neutral-500)', textTransform: 'uppercase', fontWeight: 600 }}>
                  Category Name
                </div>
                <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--neutral-900)', marginTop: '2px' }}>
                  {category.categoryName}
                </div>
              </div>

              <div>
                <div style={{ fontSize: '11px', color: 'var(--neutral-500)', textTransform: 'uppercase', fontWeight: 600 }}>
                  Item Group
                </div>
                <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--neutral-900)', marginTop: '2px' }}>
                  {category.itemGroup?.groupName ? `${category.itemGroup.groupName} (${category.itemGroup.groupCode})` : '—'}
                </div>
              </div>

              <div>
                <div style={{ fontSize: '11px', color: 'var(--neutral-500)', textTransform: 'uppercase', fontWeight: 600, marginBottom: '4px' }}>
                  Status
                </div>
                <StatusBadge status={category.status} />
              </div>
            </div>

            <div>
              <div style={{ fontSize: '12px', color: 'var(--neutral-500)', fontWeight: 600, marginBottom: '4px' }}>
                Description
              </div>
              <div
                style={{
                  fontSize: '13px',
                  color: category.description ? 'var(--neutral-800)' : 'var(--neutral-400)',
                  backgroundColor: '#ffffff',
                  padding: '10px',
                  borderRadius: '4px',
                  border: '1px solid var(--neutral-200)',
                  minHeight: '44px',
                }}
              >
                {category.description || 'No additional description provided.'}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', fontSize: '12px', color: 'var(--neutral-500)', paddingTop: '8px' }}>
              <div>
                <strong>Created:</strong> {formatDate(category.createdAt)}
              </div>
              <div>
                <strong>Last Updated:</strong> {formatDate(category.updatedAt)}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: CATEGORY SPECIFICATIONS (READ-ONLY) */}
        {activeTab === 'specifications' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--neutral-900)' }}>
                Category Specifications ({categorySpecs.length})
              </div>
              <span className="text-[11px] text-slate-500 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
                Read-only view
              </span>
            </div>

            {loadingSpecs ? (
              <div style={{ padding: '16px', textAlign: 'center', color: 'var(--neutral-500)', fontSize: '13px' }}>
                Loading category specifications...
              </div>
            ) : categorySpecs.length === 0 ? (
              <div style={{ padding: '16px', textAlign: 'center', color: 'var(--neutral-500)', fontSize: '13px', backgroundColor: '#fff', border: '1px solid var(--neutral-200)', borderRadius: '6px' }}>
                No specifications currently assigned to this category.
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded bg-white">
                <table className="w-full border-collapse text-left text-[13px] whitespace-nowrap">
                  <thead>
                    <tr>
                      <th style={{ width: '60px' }}>Order</th>
                      <th>Code</th>
                      <th>Specification Name</th>
                      <th>Data Type</th>
                      <th>UOM</th>
                      <th style={{ textAlign: 'center' }}>Required</th>
                    </tr>
                  </thead>
                  <tbody>
                    {categorySpecs.map((cs) => {
                      const spec = cs.specification;
                      if (!spec) return null;
                      return (
                        <tr key={cs._id}>
                          <td style={{ fontWeight: 600 }}>{cs.displayOrder ?? 0}</td>
                          <td className="font-mono" style={{ fontWeight: 600, color: 'var(--primary-700)' }}>
                            {spec.specificationCode}
                          </td>
                          <td style={{ fontWeight: 600, color: 'var(--neutral-900)' }}>
                            {spec.specificationName}
                          </td>
                          <td>
                            <span style={{ fontSize: '11px', textTransform: 'uppercase', padding: '1px 6px', borderRadius: '4px', background: 'var(--neutral-100)', color: 'var(--neutral-700)' }}>
                              {spec.dataType}
                            </span>
                          </td>
                          <td>{spec.unit?.uomCode || '—'}</td>
                          <td style={{ textAlign: 'center' }}>
                            {cs.required ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-[11.5px] font-semibold bg-red-50 text-red-800 border border-red-200">
                                Required
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-[11.5px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                                Optional
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};

export default ItemCategoryDetailModal;
