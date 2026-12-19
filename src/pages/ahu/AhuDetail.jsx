import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  useGetAhuByIdQuery,
  useUpdateAhuStatusMutation,
  useUpdateAhuAssignmentsMutation,
  useRemoveAhuAssignmentMutation,
} from '../../features/ahu/ahuApi';
import { useAuth } from '../../context/AuthContext';
import PageHeader from '../../components/ui/PageHeader';
import Button from '../../components/ui/Button';
import StatusBadge from '../../components/ui/StatusBadge';
import Alert from '../../components/ui/Alert';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import AhuFormModal from './AhuFormModal';
import AhuComponentAssignmentModal from './components/AhuComponentAssignmentModal';
import AhuTechnicalDetailForm from './components/AhuTechnicalDetailForm';
import AhuCoilSection from './components/AhuCoilSection';
import {
  AHU_TYPE_OPTIONS,
  AHU_CONSTRUCTION_TYPE_OPTIONS,
  AHU_INSULATION_TYPE_OPTIONS,
  getOptionLabel,
  formatSkinSpecLabel,
  getDetailKindForComponentCode,
  extractApiErrorMessage,
} from './ahuConstants';
import {
  ArrowLeft,
  Edit,
  Power,
  Plus,
  Trash2,
  RefreshCw,
  CheckCircle2,
  Clock,
  Ban,
} from 'lucide-react';

const AhuDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { hasPermission } = useAuth();

  const canCreate = hasPermission('AHU_CREATE');
  const canEdit = hasPermission('AHU_EDIT');
  const canChangeStatus = hasPermission('AHU_STATUS') || hasPermission('AHU_EDIT');
  const canAssignComponents = canEdit || canCreate;
  const canCreateDetail = canCreate || canEdit;

  const { data, isLoading, isFetching, error: queryError, refetch } = useGetAhuByIdQuery(id, {
    skip: !id,
  });

  const [updateAhuStatus] = useUpdateAhuStatusMutation();
  const [updateAhuAssignments] = useUpdateAhuAssignmentsMutation();
  const [removeAhuAssignment] = useRemoveAhuAssignmentMutation();

  const ahu = data?.ahu || null;
  const assignments = useMemo(() => ahu?.componentAssignments || [], [ahu]);

  const [selectedAssignmentId, setSelectedAssignmentId] = useState('');
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [statusConfirmOpen, setStatusConfirmOpen] = useState(false);
  const [removeTarget, setRemoveTarget] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  useEffect(() => {
    if (assignments.length === 0) {
      setSelectedAssignmentId('');
      return;
    }
    const stillExists = assignments.some((a) => String(a._id) === String(selectedAssignmentId));
    if (!stillExists) {
      setSelectedAssignmentId(String(assignments[0]._id));
    }
  }, [assignments, selectedAssignmentId]);

  const selectedAssignment = useMemo(
    () => assignments.find((a) => String(a._id) === String(selectedAssignmentId)) || null,
    [assignments, selectedAssignmentId]
  );

  const handleToggleAhuStatus = async () => {
    if (!ahu) return;
    setActionLoading(true);
    setError('');
    setSuccessMessage('');
    try {
      const nextActive = !ahu.isActive;
      await updateAhuStatus({ id: ahu._id, isActive: nextActive }).unwrap();
      setSuccessMessage(
        `AHU "${ahu.name}" ${nextActive ? 'activated' : 'deactivated'} successfully.`
      );
      setStatusConfirmOpen(false);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to update AHU status.'));
      setStatusConfirmOpen(false);
    } finally {
      setActionLoading(false);
    }
  };

  const handleToggleAssignmentStatus = async (assignment) => {
    if (!ahu || !canEdit) return;
    setError('');
    setSuccessMessage('');
    const compId = String(assignment.component?._id || assignment.component);
    const nextStatus = assignment.status === 'active' ? 'inactive' : 'active';
    try {
      await updateAhuAssignments({
        ahuId: ahu._id,
        updates: [{ componentId: compId, status: nextStatus }],
      }).unwrap();
      setSuccessMessage(
        `${assignment.component?.componentName || 'Component'} assignment marked ${nextStatus}.`
      );
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to update component assignment status.'));
    }
  };

  const handleConfirmRemoveAssignment = async () => {
    if (!ahu || !removeTarget) return;
    setActionLoading(true);
    setError('');
    setSuccessMessage('');
    const compId = String(removeTarget.component?._id || removeTarget.component);
    try {
      await removeAhuAssignment({ ahuId: ahu._id, componentId: compId }).unwrap();
      setSuccessMessage(
        `${removeTarget.component?.componentName || 'Component'} removed from this AHU.`
      );
      setRemoveTarget(null);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to remove component assignment.'));
      setRemoveTarget(null);
    } finally {
      setActionLoading(false);
    }
  };

  const activeError =
    error || (queryError ? extractApiErrorMessage(queryError, 'Failed to load AHU details.') : '');

  if (isLoading) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-xs text-slate-500">
        Loading AHU details...
      </div>
    );
  }

  if (!ahu) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="AHU Details"
          breadcrumbs={[
            { label: 'Home', path: '/dashboard' },
            { label: 'AHU Master', path: '/ahus' },
            { label: 'Details' },
          ]}
          actions={
            <Button variant="secondary" icon={ArrowLeft} onClick={() => navigate('/ahus')}>
              Back to AHU Master
            </Button>
          }
        />
        <Alert type="danger" message={activeError || 'AHU record not found.'} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title={ahu.name}
        description={`${getOptionLabel(AHU_TYPE_OPTIONS, ahu.ahuType)} • ${getOptionLabel(
          AHU_CONSTRUCTION_TYPE_OPTIONS,
          ahu.constructionType
        )} • ${getOptionLabel(AHU_INSULATION_TYPE_OPTIONS, ahu.insulationType)}`}
        breadcrumbs={[
          { label: 'Home', path: '/dashboard' },
          { label: 'AHU Master', path: '/ahus' },
          { label: ahu.name },
        ]}
        actions={
          <>
            <Button variant="secondary" icon={ArrowLeft} onClick={() => navigate('/ahus')}>
              Back
            </Button>
            <Button variant="secondary" icon={RefreshCw} loading={isFetching} onClick={refetch}>
              Refresh
            </Button>
            {canChangeStatus && (
              <Button
                variant="secondary"
                icon={Power}
                onClick={() => setStatusConfirmOpen(true)}
              >
                {ahu.isActive ? 'Deactivate' : 'Activate'}
              </Button>
            )}
            {canEdit && (
              <Button variant="primary" icon={Edit} onClick={() => setIsEditOpen(true)}>
                Edit Parent AHU
              </Button>
            )}
          </>
        }
      />

      {activeError && <Alert type="danger" message={activeError} onClose={() => setError('')} />}
      {successMessage && (
        <Alert type="success" message={successMessage} onClose={() => setSuccessMessage('')} />
      )}

      {/* AHU Parent Summary Card */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-sm space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Parent Configuration & Specifications
          </h2>
          <StatusBadge status={ahu.isActive ? 'active' : 'inactive'} />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
          <div>
            <div className="text-[11px] text-slate-500">AHU Type</div>
            <div className="font-semibold text-slate-900 mt-0.5">
              {getOptionLabel(AHU_TYPE_OPTIONS, ahu.ahuType)}
            </div>
          </div>

          <div>
            <div className="text-[11px] text-slate-500">UOM</div>
            <div className="font-semibold text-slate-900 mt-0.5">
              {ahu.uom ? `${ahu.uom.uomCode} — ${ahu.uom.uomName}` : '—'}
            </div>
          </div>

          <div>
            <div className="text-[11px] text-slate-500">Construction Type</div>
            <div className="font-semibold text-slate-900 mt-0.5">
              {getOptionLabel(AHU_CONSTRUCTION_TYPE_OPTIONS, ahu.constructionType)}
            </div>
          </div>

          <div>
            <div className="text-[11px] text-slate-500">Insulation Type</div>
            <div className="font-semibold text-slate-900 mt-0.5">
              {getOptionLabel(AHU_INSULATION_TYPE_OPTIONS, ahu.insulationType)}
            </div>
          </div>

          <div>
            <div className="text-[11px] text-slate-500">CFM</div>
            <div className="font-semibold text-slate-900 mt-0.5">
              {ahu.cfm !== null && ahu.cfm !== undefined ? ahu.cfm : '—'}
            </div>
          </div>

          <div>
            <div className="text-[11px] text-slate-500">CMH</div>
            <div className="font-semibold text-slate-900 mt-0.5">
              {ahu.cmh !== null && ahu.cmh !== undefined ? ahu.cmh : '—'}
            </div>
          </div>

          <div>
            <div className="text-[11px] text-slate-500">Static Pressure</div>
            <div className="font-semibold text-slate-900 mt-0.5">
              {ahu.staticPressure !== null && ahu.staticPressure !== undefined
                ? ahu.staticPressure
                : '—'}
            </div>
          </div>

          <div>
            <div className="text-[11px] text-slate-500">Linked Catalog Item</div>
            <div className="font-semibold text-slate-900 mt-0.5">
              {ahu.catalogItem
                ? `${ahu.catalogItem.itemCode} — ${ahu.catalogItem.itemName}`
                : '—'}
            </div>
          </div>
        </div>

        {/* Skin Specifications */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100 text-xs">
          {ahu.constructionType === 'DOUBLE_SKIN' ? (
            <>
              <div className="bg-slate-50 border border-slate-200 rounded p-2.5">
                <div className="text-[11px] font-semibold text-slate-500">Outer Skin Specification</div>
                <div className="font-semibold text-slate-900 mt-0.5">
                  {formatSkinSpecLabel(ahu.outerSkinSpecification)}
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded p-2.5">
                <div className="text-[11px] font-semibold text-slate-500">Inner Skin Specification</div>
                <div className="font-semibold text-slate-900 mt-0.5">
                  {formatSkinSpecLabel(ahu.innerSkinSpecification)}
                </div>
              </div>
            </>
          ) : (
            <div className="bg-slate-50 border border-slate-200 rounded p-2.5 sm:col-span-2">
              <div className="text-[11px] font-semibold text-slate-500">Single Skin Specification</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {formatSkinSpecLabel(ahu.singleSkinSpecification)}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Component Assignments & Technical Details Section */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Assigned Components & Technical Details ({assignments.length})
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Select an assigned component to view or edit its technical specification. One assignment
              is supported per component type.
            </p>
          </div>
          {canAssignComponents && (
            <Button
              variant="primary"
              size="sm"
              icon={Plus}
              onClick={() => setIsAssignModalOpen(true)}
            >
              {canEdit ? 'Manage Components' : 'Assign Components'}
            </Button>
          )}
        </div>

        {assignments.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500 space-y-2">
            <div>No components assigned to this AHU yet.</div>
            {canAssignComponents && ahu.isActive && (
              <Button
                variant="outline"
                size="sm"
                icon={Plus}
                onClick={() => setIsAssignModalOpen(true)}
              >
                Assign Components
              </Button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Left Sidebar List of Assigned Components */}
            <div className="lg:col-span-4 space-y-2">
              {assignments.map((assign) => {
                const isSelected = String(assign._id) === String(selectedAssignmentId);
                const comp = assign.component || {};
                const detailKind = getDetailKindForComponentCode(comp.componentCode);
                const hasDetail = Boolean(assign.technicalDetail?._id);

                return (
                  <div
                    key={assign._id}
                    onClick={() => setSelectedAssignmentId(String(assign._id))}
                    className={`p-3 rounded-md border transition-colors cursor-pointer space-y-2 ${
                      isSelected
                        ? 'bg-blue-50/70 border-blue-400 shadow-2xs'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          {comp.componentName || 'Component'}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {comp.componentCode}
                        </div>
                      </div>
                      <StatusBadge status={assign.status || 'active'} />
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
                      <div className="flex items-center gap-1 text-[11px]">
                        {!detailKind ? (
                          <span className="inline-flex items-center gap-1 text-amber-700">
                            <Ban size={12} />
                            <span>Details unavailable</span>
                          </span>
                        ) : hasDetail ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                            <CheckCircle2 size={12} />
                            <span>Details configured</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-slate-500">
                            <Clock size={12} />
                            <span>Details pending</span>
                          </span>
                        )}
                      </div>

                      {canEdit && (
                        <div
                          className="flex items-center gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => handleToggleAssignmentStatus(assign)}
                            className="p-1 rounded hover:bg-slate-200/70 text-slate-500 hover:text-slate-800 cursor-pointer"
                            title={
                              assign.status === 'active'
                                ? 'Mark assignment inactive'
                                : 'Mark assignment active'
                            }
                          >
                            <Power size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setRemoveTarget(assign)}
                            className="p-1 rounded hover:bg-red-50 text-slate-400 hover:text-red-600 cursor-pointer"
                            title="Remove component assignment"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Right Technical Detail Form */}
            <div className="lg:col-span-8">
              <AhuTechnicalDetailForm
                ahuId={ahu._id}
                assignment={selectedAssignment}
                canCreateDetail={canCreateDetail}
                canEditDetail={canEdit}
                onSuccess={(msg) => setSuccessMessage(msg)}
              />
            </div>
          </div>
        )}
      </div>

      {/* Coil Assignments & Technical Details Section (Independent of Components) */}
      <AhuCoilSection
        mode="persisted"
        ahuId={ahu._id}
        initialCoils={ahu.coilAssignments || []}
        canCreateCoils={canAssignComponents}
        canEditCoils={canEdit}
        onSuccess={(msg) => setSuccessMessage(msg)}
      />

      <AhuFormModal
        ahu={ahu}
        isOpen={isEditOpen}
        onClose={() => setIsEditOpen(false)}
        onSuccess={(_, msg) => {
          setSuccessMessage(msg);
          refetch();
        }}
      />

      <AhuComponentAssignmentModal
        isOpen={isAssignModalOpen}
        onClose={() => setIsAssignModalOpen(false)}
        ahu={ahu}
        existingAssignments={assignments}
        canEditAssignments={canEdit}
        canCreateAssignments={canCreate}
        onSuccess={(msg) => {
          setSuccessMessage(msg);
          refetch();
        }}
      />

      <ConfirmDialog
        isOpen={statusConfirmOpen}
        onClose={() => setStatusConfirmOpen(false)}
        onConfirm={handleToggleAhuStatus}
        loading={actionLoading}
        variant={ahu.isActive ? 'warning' : 'primary'}
        title={ahu.isActive ? 'Deactivate AHU' : 'Activate AHU'}
        confirmLabel={ahu.isActive ? 'Deactivate' : 'Activate'}
        message={`Are you sure you want to ${ahu.isActive ? 'deactivate' : 'activate'} AHU "${ahu.name}"?`}
      />

      <ConfirmDialog
        isOpen={Boolean(removeTarget)}
        onClose={() => setRemoveTarget(null)}
        onConfirm={handleConfirmRemoveAssignment}
        loading={actionLoading}
        variant="danger"
        title="Remove Component Assignment"
        confirmLabel="Remove"
        message={
          removeTarget
            ? `Remove "${removeTarget.component?.componentName || 'Component'}" from this AHU? Any saved technical details for this assignment will also be deleted.`
            : ''
        }
      />
    </div>
  );
};

export default AhuDetail;
