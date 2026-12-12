import React, { useState, useMemo } from 'react';
import { 
  useGetClientsQuery, 
  useUpdateClientStatusMutation, 
  useApproveOrRejectClientMutation, 
  useDeleteClientMutation 
} from '../../features/masterData/masterDataApi';
import { useAuth } from '../../context/AuthContext';
import PageHeader from '../../components/ui/PageHeader';
import DataTable from '../../components/ui/DataTable';
import Button from '../../components/ui/Button';
import StatusBadge from '../../components/ui/StatusBadge';
import Alert from '../../components/ui/Alert';
import { Input, Select } from '../../components/ui/FormField';
import ClientFormModal from './ClientFormModal';
import ClientDetailModal from './ClientDetailModal';
import { 
  Plus, 
  Search, 
  Filter, 
  Eye, 
  Edit, 
  RefreshCw,
  Power,
  Phone,
  Mail,
  MapPin,
  CheckCircle,
  XCircle,
  Trash2
} from 'lucide-react';

const ClientList = () => {
  const { hasPermission, isAdmin } = useAuth();

  const canCreate = hasPermission('PARTY_CREATE') || hasPermission('CLIENT_CREATE');
  const canEdit = hasPermission('PARTY_EDIT') || hasPermission('CLIENT_EDIT');
  const canDelete = hasPermission('PARTY_DELETE') || hasPermission('CLIENT_DELETE');

  // RTK Query hooks
  const { data: clientsData, isLoading: loading, error: queryError, refetch } = useGetClientsQuery({ approvalStatus: 'all' });
  const [updateClientStatusMutation] = useUpdateClientStatusMutation();
  const [approveOrRejectMutation] = useApproveOrRejectClientMutation();
  const [deleteClientMutation] = useDeleteClientMutation();

  const clients = clientsData?.clients || [];
  const [error, setError] = useState('');
  const [actionLoading, setActionLoading] = useState(null);

  // Filter states
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [approvalFilter, setApprovalFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('MASTER');

  // Modal states
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingClient, setEditingClient] = useState(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [selectedClient, setSelectedClient] = useState(null);

  const handleStatusToggle = async (client) => {
    const nextStatus = client.status === 'active' ? 'inactive' : 'active';
    const confirmMessage = `Are you sure you want to mark party "${client.companyName}" (${client.clientCode}) as ${nextStatus}?`;
    if (!window.confirm(confirmMessage)) return;

    setActionLoading(client._id);
    try {
      await updateClientStatusMutation({ id: client._id, status: nextStatus }).unwrap();
    } catch (err) {
      console.error("Failed to update party status:", err);
      setError(err?.data?.message || err?.message || 'Failed to update party status');
    } finally {
      setActionLoading(null);
    }
  };

  const filteredClients = useMemo(() => {
    return clients.filter((client) => {
      const code = client.clientCode || '';
      const isSystem = code.startsWith('CL-WO-') || code.startsWith('CL-INV-') || code === 'CL-OBOM';

      if (typeFilter === 'MASTER' && isSystem) return false;
      if (typeFilter === 'SYSTEM' && !isSystem) return false;

      // Status filter
      if (statusFilter !== 'all' && client.status !== statusFilter) return false;

      // Approval filter
      const appStatus = client.approvalStatus || 'APPROVED';
      if (approvalFilter !== 'all' && appStatus !== approvalFilter) return false;

      // Search filter
      if (!searchTerm.trim()) return true;

      const term = searchTerm.toLowerCase();
      const company = (client.companyName || '').toLowerCase();
      const contact = (client.contactPerson || '').toLowerCase();
      const mobile = (client.mobile || '').toLowerCase();
      const email = (client.email || '').toLowerCase();
      const city = (client.city || '').toLowerCase();
      const state = (client.state || '').toLowerCase();
      const country = (client.country || '').toLowerCase();
      const gst = (client.gstNumber || '').toLowerCase();
      const pan = (client.panNumber || '').toLowerCase();

      return (
        code.toLowerCase().includes(term) ||
        company.includes(term) ||
        contact.includes(term) ||
        mobile.includes(term) ||
        email.includes(term) ||
        city.includes(term) ||
        state.includes(term) ||
        country.includes(term) ||
        gst.includes(term) ||
        pan.includes(term)
      );
    });
  }, [clients, searchTerm, statusFilter, approvalFilter, typeFilter]);

  const columns = [
    {
      key: 'clientCode',
      header: 'Party Code',
      width: '140px',
      render: (val) => (
        <span className="font-mono" style={{ fontWeight: 600, color: 'var(--primary-700)' }}>
          {val}
        </span>
      ),
    },
    {
      key: 'companyName',
      header: 'Party Name',
      width: '210px',
      render: (val) => <strong style={{ color: 'var(--neutral-900)' }}>{val}</strong>,
    },
    {
      key: 'contactPerson',
      header: 'Contact Person & Mobile',
      width: '200px',
      render: (_, row) => (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
          <span style={{ fontWeight: 500, color: 'var(--neutral-900)' }}>
            {row.contactPerson || '—'}
          </span>
          {row.mobile && (
            <span style={{ fontSize: '12px', color: 'var(--neutral-600)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <Phone size={12} color="var(--primary-600)" />
              {row.mobile}
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'email',
      header: 'Email / Location',
      width: '200px',
      render: (_, row) => (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
          <span style={{ fontSize: '13px', color: 'var(--neutral-800)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            <Mail size={12} color="var(--primary-600)" />
            {row.email || '—'}
          </span>
          {(row.city || row.state || (row.country && row.country !== 'India')) && (
            <span style={{ fontSize: '11.5px', color: 'var(--neutral-500)', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
              <MapPin size={11} color="var(--neutral-400)" />
              {[row.city, row.state, row.country && row.country !== 'India' ? row.country : null].filter(Boolean).join(', ')}
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'gstNumber',
      header: 'GST / PAN',
      width: '175px',
      render: (_, row) => (
        <div className="font-mono" style={{ display: 'flex', flexDirection: 'column', gap: '2px', fontSize: '12px' }}>
          <span style={{ color: row.gstNumber ? 'var(--neutral-900)' : 'var(--neutral-400)' }}>
            GST: {row.gstNumber || '—'}
          </span>
          <span style={{ color: row.panNumber ? 'var(--neutral-700)' : 'var(--neutral-400)', fontSize: '11.5px' }}>
            PAN: {row.panNumber || '—'}
          </span>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      width: '100px',
      render: (val) => <StatusBadge status={val} />,
    },
    {
      key: 'approvalStatus',
      header: 'Approval',
      width: '130px',
      render: (val) => <StatusBadge status={val || 'APPROVED'} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      width: '180px',
      render: (_, row) => (
        <div style={{ display: 'inline-flex', gap: '4px', alignItems: 'center' }}>
          <Button
            variant="ghost"
            size="sm"
            icon={Eye}
            onClick={() => {
              setSelectedClient(row);
              setIsDetailOpen(true);
            }}
          >
            View
          </Button>

          {isAdmin && row.approvalStatus === 'PENDING_APPROVAL' && (
            <>
              <Button
                variant="ghost"
                size="sm"
                icon={CheckCircle}
                style={{ color: '#059669' }}
                title="Approve Party"
                onClick={async () => {
                  if (!window.confirm(`Approve party "${row.companyName}" (${row.clientCode})?`)) return;
                  try {
                    await approveOrRejectMutation({ id: row._id, action: 'APPROVE' }).unwrap();
                  } catch (e) {
                    setError(e?.data?.message || e?.message || 'Approval failed');
                  }
                }}
              >
                Approve
              </Button>
              <Button
                variant="ghost"
                size="sm"
                icon={XCircle}
                style={{ color: '#dc2626' }}
                title="Reject Party"
                onClick={async () => {
                  const reason = window.prompt(`Enter rejection reason for party "${row.companyName}":`);
                  if (!reason || !reason.trim()) return;
                  try {
                    await approveOrRejectMutation({ id: row._id, action: 'REJECT', rejectionReason: reason.trim() }).unwrap();
                  } catch (e) {
                    setError(e?.data?.message || e?.message || 'Rejection failed');
                  }
                }}
              >
                Reject
              </Button>
            </>
          )}

          {canEdit && (
            <>
              <Button
                variant="ghost"
                size="sm"
                icon={Edit}
                onClick={() => {
                  setEditingClient(row);
                  setIsFormOpen(true);
                }}
              >
                Edit
              </Button>
              <Button
                variant="ghost"
                size="sm"
                icon={Power}
                loading={actionLoading === row._id}
                onClick={() => handleStatusToggle(row)}
                title={row.status === 'active' ? 'Deactivate Party' : 'Activate Party'}
                style={{
                  color: row.status === 'active' ? 'var(--danger-600)' : 'var(--success-600)',
                }}
              >
                {row.status === 'active' ? 'Deactivate' : 'Activate'}
              </Button>
            </>
          )}

          {canDelete && (
            <Button
              variant="ghost"
              size="sm"
              icon={Trash2}
              loading={actionLoading === `delete_${row._id}`}
              onClick={async () => {
                if (!window.confirm(`Are you sure you want to delete party "${row.companyName}" (${row.clientCode})?`)) return;
                setActionLoading(`delete_${row._id}`);
                try {
                  await deleteClientMutation(row._id).unwrap();
                } catch (e) {
                  setError(e?.data?.message || e?.message || 'Delete failed');
                } finally {
                  setActionLoading(null);
                }
              }}
              title="Delete Party"
              style={{ color: 'var(--danger-600)' }}
            >
              Delete
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Party Master"
        description="Manage commercial party accounts, customer profiles, and organization addresses."
        breadcrumbs={[
          { label: 'Home', path: '/dashboard' },
          { label: 'Commercial' },
          { label: 'Party Master' },
        ]}
        actions={
          <>
            <Button variant="secondary" icon={RefreshCw} loading={loading} onClick={refetch}>
              Refresh
            </Button>
            {canCreate && (
              <Button
                variant="primary"
                icon={Plus}
                onClick={() => {
                  setEditingClient(null);
                  setIsFormOpen(true);
                }}
              >
                Add Party
              </Button>
            )}
          </>
        }
      />

      {error && <Alert type="danger" message={error} onClose={() => setError('')} />}

      <div className="bg-white rounded-md border border-slate-200 shadow-sm p-4 md:p-5">
        {/* Toolbar Controls */}
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <div className="relative flex-1 min-w-[220px]">
            <Search size={16} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <Input className="pl-8"
              placeholder="Search by party code, name, GST/PAN, contact, mobile, email, or city..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <Filter size={16} className="text-muted" />

            <Select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              style={{ width: '160px' }}
            >
              <option value="MASTER">Master Parties</option>
              <option value="SYSTEM">System Operational</option>
              <option value="all">All Parties</option>
            </Select>

            <Select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={{ width: '130px' }}
            >
              <option value="all">All Statuses</option>
              <option value="active">Active Only</option>
              <option value="inactive">Inactive Only</option>
            </Select>

            <Select
              value={approvalFilter}
              onChange={(e) => setApprovalFilter(e.target.value)}
              style={{ width: '150px' }}
            >
              <option value="all">All Approvals</option>
              <option value="PENDING_APPROVAL">Pending Approval</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Rejected</option>
            </Select>
          </div>
        </div>

        {/* Data Table Component */}
        <DataTable
          columns={columns}
          data={filteredClients}
          loading={loading}
          emptyTitle="No Party records found"
          emptyDescription={
            searchTerm || statusFilter !== 'all'
              ? 'Try adjusting your search query or status filter.'
              : 'Click "Add Party" above to create your first party account record.'
          }
        />

        {/* Footer Summary */}
        <div className="flex-between text-muted" style={{ marginTop: '12px', fontSize: '12px' }}>
          <span>Showing {filteredClients.length} of {clients.length} total Party accounts</span>
          <span>Access Level: {canEdit ? 'Full Edit Access' : canCreate ? 'Create & View' : 'Read Only'}</span>
        </div>
      </div>

      {/* Modals */}
      <ClientFormModal
        client={editingClient}
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        onSuccess={refetch}
      />

      <ClientDetailModal
        client={selectedClient}
        isOpen={isDetailOpen}
        onClose={() => setIsDetailOpen(false)}
        onEdit={(cl) => {
          setEditingClient(cl);
          setIsFormOpen(true);
        }}
        canEdit={canEdit}
        onStatusUpdate={(updatedClient) => {
          setSelectedClient(updatedClient);
          refetch();
        }}
      />
    </div>
  );
};

export default ClientList;
