import React, { useState, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  useGetAhuByIdQuery,
  useUpdateAhuStatusMutation,
} from '../../features/ahu/ahuApi';
import { useAuth } from '../../context/AuthContext';
import PageHeader from '../../components/ui/PageHeader';
import Button from '../../components/ui/Button';
import StatusBadge from '../../components/ui/StatusBadge';
import Alert from '../../components/ui/Alert';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import AhuFormModal from './AhuFormModal';
import AhuComponentSection from './components/AhuComponentSection';
import AhuCoilSection from './components/AhuCoilSection';
import {
  AHU_TYPE_OPTIONS,
  AHU_CONSTRUCTION_TYPE_OPTIONS,
  AHU_INSULATION_TYPE_OPTIONS,
  getOptionLabel,
  formatSkinSpecLabel,
  extractApiErrorMessage,
} from './ahuConstants';
import {
  ArrowLeft,
  Edit,
  Power,
  RefreshCw,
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

  const ahu = data?.ahu || null;
  const assignments = useMemo(() => ahu?.componentAssignments || [], [ahu]);

  const [isEditOpen, setIsEditOpen] = useState(false);
  const [statusConfirmOpen, setStatusConfirmOpen] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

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

      {/* Component Assignments & Technical Details Section (Consistent with Coil Workflow) */}
      <AhuComponentSection
        mode="persisted"
        ahuId={ahu._id}
        isAhuActive={ahu.isActive}
        initialAssignments={assignments}
        canCreateAssignments={canAssignComponents}
        canEditAssignments={canEdit}
        canCreateDetails={canCreateDetail}
        canEditDetails={canEdit}
        onSuccess={(msg) => setSuccessMessage(msg)}
      />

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
    </div>
  );
};

export default AhuDetail;
