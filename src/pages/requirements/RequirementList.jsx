import React, { useState, useMemo, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useGetRequirementsQuery } from '../../features/requirements/requirementsApi';
import { useLazyGetClientsQuery } from '../../features/masterData/masterDataApi';
import { useAuth } from '../../context/AuthContext';
import PageHeader from '../../components/ui/PageHeader';
import DataTable from '../../components/ui/DataTable';
import Button from '../../components/ui/Button';
import StatusBadge from '../../components/ui/StatusBadge';
import Alert from '../../components/ui/Alert';
import { Input, Select, AsyncSelect } from '../../components/ui/FormField';
import RequirementFormModal from './RequirementFormModal';
import RequirementDetailModal from './RequirementDetailModal';
import QuotationFormModal from '../quotations/QuotationFormModal';
import QuotationDetailModal from '../quotations/QuotationDetailModal';
import QuotationAmendmentModal from '../quotations/QuotationAmendmentModal';
import SalesOrderDetailModal from '../sales-orders/SalesOrderDetailModal';
import { 
  Plus, 
  Search, 
  Filter, 
  Eye, 
  Edit, 
  RefreshCw, 
  FileText, 
  FileDiff,
  UserCheck,
  X,
  ArrowLeft
} from 'lucide-react';

const RequirementList = () => {
  const { hasPermission } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const canCreate = hasPermission('REQUIREMENT_CREATE');
  const canEdit = hasPermission('REQUIREMENT_EDIT');
  const canViewSalesOrders = hasPermission('SALES_ORDER_VIEW');

  const urlEmployeeId = searchParams.get('employeeId') || '';
  const urlEmployeeCode = searchParams.get('employeeCode') || '';
  const urlEmployeeName = searchParams.get('employeeName') || '';
  const urlFromDate = searchParams.get('fromDate') || '';
  const urlToDate = searchParams.get('toDate') || '';
  const urlStatus = searchParams.get('status') || 'all';

  // Filter & pagination states
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState(urlStatus || 'all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [partyFilter, setPartyFilter] = useState('all');
  const [page, setPage] = useState(1);
  const pageSize = 25;

  useEffect(() => {
    setStatusFilter(urlStatus || 'all');
    setPage(1);
  }, [urlStatus]);

  useEffect(() => {
    const trimmed = searchTerm.trim();
    if (trimmed === debouncedSearch) return undefined;
    const timer = setTimeout(() => {
      setDebouncedSearch(trimmed);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm, debouncedSearch]);

  const serverQueryArgs = useMemo(() => {
    const args = { page, limit: pageSize };
    if (urlEmployeeId) args.employeeId = urlEmployeeId;
    if (urlFromDate) args.fromDate = urlFromDate;
    if (urlToDate) args.toDate = urlToDate;
    if (statusFilter && statusFilter !== 'all') args.status = statusFilter;
    if (typeFilter && typeFilter !== 'all') args.type = typeFilter;
    if (partyFilter && partyFilter !== 'all') args.client = partyFilter;
    if (debouncedSearch) args.search = debouncedSearch;
    return args;
  }, [page, pageSize, urlEmployeeId, urlFromDate, urlToDate, statusFilter, typeFilter, partyFilter, debouncedSearch]);

  const { data: reqsData, isLoading: reqsLoading, isFetching: reqsFetching, error: reqsError, refetch: refetchReqs } = useGetRequirementsQuery(
    serverQueryArgs,
    {
      refetchOnMountOrArgChange: true,
      refetchOnFocus: true,
      refetchOnReconnect: true,
    }
  );
  const [triggerGetClients] = useLazyGetClientsQuery();

  const loading = reqsLoading || reqsFetching;
  const [error, setError] = useState('');

  const handleClearTrackingFilters = () => {
    setSearchParams({});
    setStatusFilter('all');
    setPage(1);
  };

  // Modal states
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingRequirement, setEditingRequirement] = useState(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [selectedRequirement, setSelectedRequirement] = useState(null);

  // Quotation Modal state
  const [isQuotationFormOpen, setIsQuotationFormOpen] = useState(false);
  const [quotationRequirement, setQuotationRequirement] = useState(null);
  const [selectedQuotationId, setSelectedQuotationId] = useState(null);
  const [isQuotationDetailOpen, setIsQuotationDetailOpen] = useState(false);
  const [amendmentTargetQuotation, setAmendmentTargetQuotation] = useState(null);
  const [isAmendmentOpen, setIsAmendmentOpen] = useState(false);
  const [selectedSalesOrderId, setSelectedSalesOrderId] = useState(null);
  const [isSalesOrderDetailOpen, setIsSalesOrderDetailOpen] = useState(false);

  const requirements = useMemo(() => {
    return reqsData?.requirements || (Array.isArray(reqsData) ? reqsData : []);
  }, [reqsData]);

  const totalRequirements = reqsData?.total ?? requirements.length;
  const totalPages = reqsData?.totalPages || 1;

  const liveSelectedRequirement = useMemo(() => {
    if (!selectedRequirement) return null;
    return requirements.find((r) => String(r._id) === String(selectedRequirement._id)) || selectedRequirement;
  }, [selectedRequirement, requirements]);

  // Client-side fallback filter only needed when API mock returns an unpaginated array without server filtering
  const filteredRequirements = useMemo(() => {
    if (reqsData && reqsData.total !== undefined && reqsData.page !== undefined) {
      return requirements;
    }
    return requirements.filter((req) => {
      // Status filter (supports mutually exclusive Won / Completed lifecycle classification)
      if (statusFilter === 'completed') {
        if (!req.isCompleted && req.status !== 'closed') return false;
      } else if (statusFilter === 'won') {
        if (req.isCompleted || (!req.isWon && req.status !== 'won')) return false;
      } else if (statusFilter !== 'all' && req.status !== statusFilter) {
        return false;
      }

      // Type filter
      if (typeFilter !== 'all' && req.type !== typeFilter) return false;

      // Party filter
      if (partyFilter !== 'all') {
        const partyId = typeof req.client === 'object' ? req.client?._id : req.client;
        if (partyId !== partyFilter) return false;
      }

      // Search term filter
      if (!searchTerm.trim()) return true;

      const term = searchTerm.toLowerCase();
      const reqNo = (req.requirementNo || '').toLowerCase();
      const partyName = typeof req.client === 'object' ? (req.client?.companyName || '').toLowerCase() : '';
      const partyCode = typeof req.client === 'object' ? (req.client?.clientCode || '').toLowerCase() : '';
      const itemName = typeof req.item === 'object' ? (req.item?.itemName || '').toLowerCase() : '';
      const serviceDesc = (req.serviceDescription || '').toLowerCase();
      const remarks = (req.remarks || '').toLowerCase();

      return (
        reqNo.includes(term) ||
        partyName.includes(term) ||
        partyCode.includes(term) ||
        itemName.includes(term) ||
        serviceDesc.includes(term) ||
        remarks.includes(term)
      );
    });
  }, [reqsData, requirements, searchTerm, statusFilter, typeFilter, partyFilter]);

  const loadClientOptions = async (inputValue) => {
    try {
      const term = String(inputValue || '').trim();
      const res = await triggerGetClients({ ...(term ? { search: term } : {}), limit: 25 }, true).unwrap();
      const fetched = res?.clients || (Array.isArray(res) ? res : []);
      return fetched.map((c) => ({
        value: c._id,
        label: c.companyName,
        secondaryLabel: c.clientCode,
      }));
    } catch {
      return [];
    }
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '—';
    try {
      return new Date(dateStr).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    } catch (e) {
      return String(dateStr);
    }
  };

  const getStatusBadgeConfig = (st) => {
    switch (st) {
      case 'draft':
        return { label: 'Draft', badgeStatus: 'draft' };
      case 'quotation_pending':
        return { label: 'Quotation Pending', badgeStatus: 'pending' };
      case 'quoted':
        return { label: 'Quoted', badgeStatus: 'info' };
      case 'under_revision':
        return { label: 'Under Revision', badgeStatus: 'warning' };
      case 'follow_up':
        return { label: 'Follow Up', badgeStatus: 'warning' };
      case 'won':
        return { label: 'Won', badgeStatus: 'active' };
      case 'lost':
        return { label: 'Lost', badgeStatus: 'inactive' };
      case 'cancelled':
        return { label: 'Cancelled', badgeStatus: 'cancelled' };
      case 'closed':
        return { label: 'Closed', badgeStatus: 'neutral' };
      default:
        return { label: st || 'Unknown', badgeStatus: 'neutral' };
    }
  };

  const getQuotationBadgeStatus = (st) => {
    switch (st) {
      case 'draft': return 'draft';
      case 'sent':
      case 'released': return 'info';
      case 'won':
      case 'accepted':
      case 'converted': return 'active';
      case 'lost':
      case 'rejected': return 'inactive';
      case 'cancelled': return 'cancelled';
      case 'completed': return 'success';
      default: return 'neutral';
    }
  };

  const columns = [
    {
      key: 'requirementNo',
      header: 'Enquiry No',
      width: '125px',
      minWidth: '125px',
      render: (val, row) => {
        if (!val) return <span className="text-slate-400 italic text-xs">—</span>;
        return (
          <button
            type="button"
            onClick={() => {
              setSelectedRequirement(row);
              setIsDetailOpen(true);
            }}
            className="font-mono font-bold whitespace-nowrap text-blue-700 hover:text-blue-900 hover:underline cursor-pointer bg-transparent border-0 p-0 text-left text-xs transition-colors focus:outline-none focus:ring-1 focus:ring-blue-500 rounded-sm"
            title={`View Enquiry Details for ${val}`}
          >
            {val}
          </button>
        );
      },
    },
    {
      key: 'requirementDate',
      header: 'Date',
      width: '100px',
      minWidth: '100px',
      render: (val) => (
        <span className="whitespace-nowrap text-slate-600 text-xs">
          {formatDate(val)}
        </span>
      ),
    },
    {
      key: 'client',
      header: 'Party / Customer',
      width: '200px',
      minWidth: '190px',
      render: (val) => {
        const partyObj = typeof val === 'object' ? val : null;
        if (!partyObj) return <span className="text-slate-400 italic text-xs">—</span>;

        return (
          <div className="flex flex-col gap-0.5">
            <span className="text-slate-900 font-semibold text-xs leading-snug">
              {partyObj.companyName}
            </span>
            <div className="flex items-center gap-1.5 flex-wrap text-[11px] text-slate-500 font-mono">
              <span className="whitespace-nowrap">{partyObj.clientCode}</span>
              {partyObj.city && <span className="whitespace-nowrap">• {partyObj.city}</span>}
            </div>
          </div>
        );
      },
    },
    {
      key: 'requirement',
      header: 'Requirement Summary',
      minWidth: '220px',
      render: (_, row) => {
        if (row.type === 'service') {
          return (
            <span className="text-xs text-slate-800 leading-snug font-medium" title={row.serviceDescription || 'Service Enquiry'}>
              {row.serviceDescription || 'Service Enquiry'}
            </span>
          );
        }

        const itemsArr = Array.isArray(row.items) && row.items.length > 0 ? row.items : null;

        if (itemsArr && itemsArr.length > 1) {
          return (
            <div className="flex flex-col gap-1 py-0.5">
              {itemsArr.map((it, idx) => {
                const name = (typeof it.item === 'object' ? it.item?.itemName : null) || it.itemName || it.description || `Item #${idx + 1}`;
                return (
                  <div key={idx} className="flex items-start gap-1.5 text-xs text-slate-800 leading-snug">
                    <span className="font-semibold text-slate-400 shrink-0">{idx + 1}.</span>
                    <span className="font-medium text-slate-900">{name}</span>
                  </div>
                );
              })}
            </div>
          );
        }

        // Single item
        const firstItem = itemsArr ? itemsArr[0] : row;
        const name = (typeof firstItem?.item === 'object' ? firstItem.item?.itemName : null) || firstItem?.itemName || firstItem?.description || (typeof row.item === 'object' ? row.item?.itemName : null) || 'Air Filter Requirement';

        return (
          <span className="text-xs font-medium text-slate-900 leading-snug">
            {name}
          </span>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      width: '115px',
      minWidth: '115px',
      render: (val) => {
        const config = getStatusBadgeConfig(val);
        return (
          <div className="whitespace-nowrap">
            <StatusBadge status={config.badgeStatus} label={config.label} />
          </div>
        );
      },
    },
    {
      key: 'linkedQuotation',
      header: 'Linked Quotation',
      width: '160px',
      minWidth: '160px',
      render: (_, row) => {
        const lq = row.linkedQuotation;
        if (!lq) {
          return <span className="text-slate-400 text-xs whitespace-nowrap italic">— Not Quoted</span>;
        }
        return (
          <div className="flex flex-col gap-1 whitespace-nowrap">
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <button
                type="button"
                onClick={() => {
                  setSelectedQuotationId(lq._id);
                  setIsQuotationDetailOpen(true);
                }}
                className="font-mono font-bold text-blue-600 hover:text-blue-800 hover:underline text-xs cursor-pointer bg-transparent border-0 p-0 text-left whitespace-nowrap inline-block"
                title="View Quotation Details"
              >
                {lq.quotationNo}
              </button>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-slate-100 text-slate-700 border border-slate-300 whitespace-nowrap inline-flex items-center">
                {lq.revisionLabel || 'Rev 00'}
              </span>
            </div>
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <StatusBadge status={getQuotationBadgeStatus(lq.status)} label={lq.status?.toUpperCase()} />
              {lq.salesOrder && (
                <span className="font-mono text-[10px] text-emerald-700 font-semibold whitespace-nowrap bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                  SO: {lq.salesOrder.salesOrderNo}
                </span>
              )}
            </div>
          </div>
        );
      },
    },
    {
      key: 'linkedSalesOrders',
      header: 'Sales Order',
      width: '180px',
      minWidth: '170px',
      render: (_, row) => {
        const orders = Array.isArray(row.linkedSalesOrders) && row.linkedSalesOrders.length > 0
          ? row.linkedSalesOrders
          : row.linkedQuotation?.salesOrder?._id
          ? [row.linkedQuotation.salesOrder]
          : [];

        if (orders.length === 0) {
          return <span className="text-slate-400 text-xs whitespace-nowrap italic">—</span>;
        }

        return (
          <div className="flex flex-col gap-1 whitespace-nowrap">
            {orders.map((so) => (
              <div key={so._id || so.salesOrderNo} className="flex items-center gap-1.5 whitespace-nowrap">
                {canViewSalesOrders ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSalesOrderId(so._id);
                      setIsSalesOrderDetailOpen(true);
                    }}
                    className="font-mono text-[11px] font-bold text-emerald-700 hover:text-emerald-900 hover:underline bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200 cursor-pointer"
                    title="View Sales Order Details (Read-only)"
                  >
                    {so.salesOrderNo || 'Sales Order'}
                  </button>
                ) : (
                  <span className="font-mono text-[11px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                    {so.salesOrderNo || 'Sales Order'}
                  </span>
                )}
                {so.status && (
                  <StatusBadge
                    status={so.status}
                    label={so.status.replace(/_/g, ' ').toUpperCase()}
                  />
                )}
              </div>
            ))}
          </div>
        );
      },
    },
    {
      key: 'employee',
      header: 'Employee',
      width: '150px',
      minWidth: '150px',
      render: (_, row) => {
        const empCode = row.employeeCode || row.employee?.employeeCode;
        const empName = row.employeeName || row.employee?.fullName;
        if (!empCode && !empName) {
          return <span className="text-slate-400 text-xs italic">Not Available</span>;
        }
        return (
          <div className="flex flex-col text-xs leading-tight">
            <span className="font-mono font-semibold text-slate-800">{empCode || 'Not Available'}</span>
            {empName && <span className="text-slate-500 truncate max-w-[140px]">{empName}</span>}
          </div>
        );
      },
    },
    {
      key: 'createdAt',
      header: 'Created Date',
      width: '115px',
      minWidth: '115px',
      render: (val) => <span className="text-xs text-slate-600 whitespace-nowrap">{formatDate(val)}</span>,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      width: '180px',
      minWidth: '180px',
      render: (_, row) => (
        <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
          <Button
            variant="ghost"
            size="sm"
            icon={Eye}
            onClick={() => {
              setSelectedRequirement(row);
              setIsDetailOpen(true);
            }}
          >
            View
          </Button>
          {!row.linkedQuotation && hasPermission('QUOTATION_CREATE') && (
            <Button
              variant="outline"
              size="sm"
              icon={FileText}
              onClick={() => {
                setQuotationRequirement(row);
                setIsQuotationFormOpen(true);
              }}
              title="Create Quotation from this Enquiry"
            >
              Quote
            </Button>
          )}
          {row.linkedQuotation && row.linkedQuotation.status === 'released' && hasPermission('QUOTATION_AMEND') && (
            <Button
              variant="outline"
              size="sm"
              icon={FileDiff}
              onClick={() => {
                setAmendmentTargetQuotation(row.linkedQuotation);
                setIsAmendmentOpen(true);
              }}
              title="Amend Quotation"
            >
              Amend
            </Button>
          )}
          {canEdit && (
            <Button
              variant="ghost"
              size="sm"
              icon={Edit}
              onClick={() => {
                setEditingRequirement(row);
                setIsFormOpen(true);
              }}
            >
              Edit
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Requirement / Enquiry"
        description="Record and track customer air filter requirements, specifications, and quotation eligibility."
        breadcrumbs={[
          { label: 'Home', path: '/dashboard' },
          { label: 'Commercial' },
          { label: 'Requirement / Enquiry' },
        ]}
        actions={
          <>
            <Button variant="secondary" icon={RefreshCw} loading={loading} onClick={refetchReqs}>
              Refresh
            </Button>
            {canCreate && (
              <Button
                variant="primary"
                icon={Plus}
                onClick={() => {
                  setEditingRequirement(null);
                  setIsFormOpen(true);
                }}
              >
                New Enquiry
              </Button>
            )}
          </>
        }
      />

      {error && <Alert type="danger" message={error} onClose={() => setError('')} />}

      <div className="bg-white rounded-md border border-slate-200 shadow-sm p-4 md:p-5">
        {(urlEmployeeId || urlFromDate || urlToDate) && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
            <div className="flex flex-wrap items-center gap-2">
              <UserCheck size={15} className="text-blue-700 shrink-0" />
              <span className="font-semibold">Employee Tracking Filter:</span>
              {urlEmployeeId && (
                <span className="font-mono font-bold bg-white px-2 py-0.5 rounded border border-blue-200">
                  {urlEmployeeId === 'unattributed'
                    ? 'Not Available (Historical)'
                    : [urlEmployeeCode, urlEmployeeName].filter(Boolean).join(' — ') || urlEmployeeId}
                </span>
              )}
              {(urlFromDate || urlToDate) && (
                <span className="bg-white px-2 py-0.5 rounded border border-blue-200">
                  {urlFromDate || '...'} to {urlToDate || '...'}
                </span>
              )}
              {statusFilter !== 'all' && (
                <span className="bg-white px-2 py-0.5 rounded border border-blue-200 capitalize">
                  Status: {statusFilter.replace('_', ' ')}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {hasPermission('employee_tracking.view') && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => navigate('/employee-tracking')}
                >
                  <ArrowLeft size={13} />
                  <span>Employee Tracking</span>
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleClearTrackingFilters}
              >
                <X size={13} />
                <span>Clear Employee Filter</span>
              </Button>
            </div>
          </div>
        )}

        {/* Toolbar Controls & Filtering */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-4">
          <div className="relative flex-1 min-w-[260px]">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <Input
              className="pl-9 h-9 text-xs rounded-md"
              placeholder="Search by Enquiry No, Party name/code, item name, or service description..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          <div className="flex items-center gap-2.5 flex-wrap sm:flex-nowrap shrink-0">
            <Filter size={16} className="text-slate-400 shrink-0 hidden sm:block" />

            {/* Party Filter Dropdown */}
            <div className="w-full sm:w-[220px]">
              <AsyncSelect
                value={partyFilter}
                onChange={(e) => {
                  setPartyFilter(e.target.value || 'all');
                  setPage(1);
                }}
                loadOptions={loadClientOptions}
                placeholder="All Parties"
                initialLabel={partyFilter === 'all' ? 'All Parties' : undefined}
              />
            </div>

            {/* Type Filter */}
            <div className="w-[120px]">
              <Select
                value={typeFilter}
                onChange={(e) => {
                  setTypeFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="all">All Types</option>
                <option value="product">Product</option>
                <option value="service">Service</option>
              </Select>
            </div>

            {/* Status Filter */}
            <div className="w-[140px]">
              <Select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="all">All Statuses</option>
                <option value="draft">Draft</option>
                <option value="quotation_pending">Quotation Pending</option>
                <option value="quoted">Quoted</option>
                <option value="under_revision">Under Revision</option>
                <option value="follow_up">Follow Up</option>
                <option value="won">Won</option>
                <option value="completed">Completed</option>
                <option value="lost">Lost</option>
                <option value="cancelled">Cancelled</option>
                <option value="closed">Closed</option>
              </Select>
            </div>
          </div>
        </div>

        {/* ERP Data Table Component */}
        <DataTable
          columns={columns}
          data={filteredRequirements}
          loading={loading}
          pagination={
            totalPages > 1 || totalRequirements > pageSize
              ? {
                  currentPage: page,
                  totalPages,
                  totalRecords: totalRequirements,
                  pageSize,
                  recordLabel: 'Enquiries',
                  onPageChange: setPage,
                }
              : null
          }
          emptyTitle="No Requirement / Enquiry records found"
          emptyDescription={
            searchTerm || statusFilter !== 'all' || typeFilter !== 'all' || partyFilter !== 'all'
              ? 'Try adjusting your search criteria or filter selections.'
              : 'Click "New Enquiry" above to record customer requirement.'
          }
        />

        {/* Footer Summary */}
        <div className="flex-between text-muted" style={{ marginTop: '12px', fontSize: '12px' }}>
          <span>
            Showing {filteredRequirements.length} of {totalRequirements} total Enquiry records
          </span>
          <span>
            Access Rights: {canEdit ? 'Full Edit & Workflow Control' : canCreate ? 'Create & View Access' : 'Read Only'}
          </span>
        </div>
      </div>

      {/* Modals */}
      <RequirementFormModal
        requirement={editingRequirement}
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        onSuccess={refetchReqs}
      />

      <RequirementDetailModal
        requirement={liveSelectedRequirement}
        isOpen={isDetailOpen}
        onClose={() => setIsDetailOpen(false)}
        onEdit={(req) => {
          setEditingRequirement(req);
          setIsFormOpen(true);
        }}
        onCreateQuotation={(req) => {
          setQuotationRequirement(req);
          setIsQuotationFormOpen(true);
        }}
        onViewQuotation={(quote) => {
          setSelectedQuotationId(quote._id);
          setIsQuotationDetailOpen(true);
        }}
        onAmendQuotation={(quote) => {
          setAmendmentTargetQuotation(quote);
          setIsAmendmentOpen(true);
        }}
        canEdit={canEdit}
      />

      {isQuotationFormOpen && (
        <QuotationFormModal
          isOpen={isQuotationFormOpen}
          initialRequirement={quotationRequirement}
          onClose={() => {
            setIsQuotationFormOpen(false);
            setQuotationRequirement(null);
          }}
          onSuccess={() => {
            setIsQuotationFormOpen(false);
            setQuotationRequirement(null);
            refetchReqs();
          }}
        />
      )}

      {/* Quotation Detail Modal */}
      {isQuotationDetailOpen && selectedQuotationId && (
        <QuotationDetailModal
          isOpen={isQuotationDetailOpen}
          quotationId={selectedQuotationId}
          onClose={() => {
            setIsQuotationDetailOpen(false);
            setSelectedQuotationId(null);
            refetchReqs();
          }}
          onRelease={() => {
            refetchReqs();
          }}
          canEdit={hasPermission('QUOTATION_EDIT')}
          canRelease={hasPermission('QUOTATION_RELEASE')}
          canAmend={hasPermission('QUOTATION_AMEND')}
        />
      )}

      {/* Quotation Amendment Modal */}
      {isAmendmentOpen && amendmentTargetQuotation && (
        <QuotationAmendmentModal
          isOpen={isAmendmentOpen}
          quotation={amendmentTargetQuotation}
          onClose={() => {
            setIsAmendmentOpen(false);
            setAmendmentTargetQuotation(null);
          }}
          onSuccess={() => {
            setIsAmendmentOpen(false);
            setAmendmentTargetQuotation(null);
            refetchReqs();
          }}
        />
      )}

      {/* Read-only Sales Order Detail Modal */}
      {canViewSalesOrders && isSalesOrderDetailOpen && selectedSalesOrderId && (
        <SalesOrderDetailModal
          isOpen={isSalesOrderDetailOpen}
          salesOrderId={selectedSalesOrderId}
          readOnly={true}
          onClose={() => {
            setIsSalesOrderDetailOpen(false);
            setSelectedSalesOrderId(null);
          }}
          onSuccess={() => {
            setIsSalesOrderDetailOpen(false);
            setSelectedSalesOrderId(null);
            refetchReqs();
          }}
        />
      )}
    </div>
  );
};

export default RequirementList;
