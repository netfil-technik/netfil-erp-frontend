import React, { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import PageHeader from '../../components/ui/PageHeader';
import DataTable from '../../components/ui/DataTable';
import Button from '../../components/ui/Button';
import { useAuth } from '../../context/AuthContext';
import { useGetEmployeeTrackingSummaryQuery } from '../../features/employeeTracking/employeeTrackingApi';
import { formatCurrencyAmount } from '../../utils/quotationCurrency';
import EmployeeSalesOrdersModal from './EmployeeSalesOrdersModal';
import {
  Activity,
  Users,
  FileText,
  Trophy,
  CheckCircle2,
  IndianRupee,
  Info,
  Search,
  RotateCcw,
  RefreshCw,
  Eye,
} from 'lucide-react';

const formatLastActivity = (value) => {
  if (!value) return 'No Activity Yet';
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const EmployeeTrackingList = () => {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const canViewRequirements = hasPermission('REQUIREMENT_VIEW');

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [status, setStatus] = useState('all');
  const [sortBy, setSortBy] = useState('lastActivity');
  const [sortOrder, setSortOrder] = useState('desc');
  const [page, setPage] = useState(1);
  const [selectedSalesOrderEmployee, setSelectedSalesOrderEmployee] = useState(null);
  const [cachedEmployeeOptions, setCachedEmployeeOptions] = useState([]);

  useEffect(() => {
    const trimmed = search.trim();
    if (trimmed === debouncedSearch) return undefined;
    const timer = setTimeout(() => {
      setDebouncedSearch(trimmed);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search, debouncedSearch]);

  const queryParams = useMemo(() => ({
    ...(debouncedSearch ? { search: debouncedSearch } : {}),
    ...(employeeId ? { employeeId } : {}),
    ...(fromDate ? { fromDate } : {}),
    ...(toDate ? { toDate } : {}),
    status,
    sortBy,
    sortOrder,
    page,
    limit: 20,
    ...(cachedEmployeeOptions.length > 0 ? { includeOptions: 'false' } : {}),
  }), [debouncedSearch, employeeId, fromDate, toDate, status, sortBy, sortOrder, page, cachedEmployeeOptions.length]);

  const {
    data,
    isLoading,
    isFetching,
    error,
    refetch,
  } = useGetEmployeeTrackingSummaryQuery(queryParams);

  useEffect(() => {
    if (Array.isArray(data?.employeeOptions) && data.employeeOptions.length > 0) {
      setCachedEmployeeOptions(data.employeeOptions);
    }
  }, [data?.employeeOptions]);

  const employeeOptions = useMemo(() => {
    if (Array.isArray(data?.employeeOptions) && data.employeeOptions.length > 0) {
      return data.employeeOptions;
    }
    return cachedEmployeeOptions;
  }, [data?.employeeOptions, cachedEmployeeOptions]);

  const summary = data?.summary || {
    totalEmployees: 0,
    totalEnquiries: 0,
    totalWonEnquiries: 0,
    totalCompletedEnquiries: 0,
    totalSalesOrderCount: 0,
    totalSalesOrderCurrencyTotals: [],
  };
  const employees = data?.employees || [];
  const pagination = data?.pagination || { page: 1, limit: 20, total: 0, totalPages: 1 };
  const dateBasisDescription =
    data?.meta?.dateBasisDescription ||
    'From Date and To Date filter Enquiry creation dates (IST). Sales Order totals sum unique valid Sales Orders linked to those matched enquiries.';

  const handleResetFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    setEmployeeId('');
    setFromDate('');
    setToDate('');
    setStatus('all');
    setSortBy('lastActivity');
    setSortOrder('desc');
    setPage(1);
  };

  const handleViewEnquiries = (row) => {
    if (!canViewRequirements) return;
    const params = new URLSearchParams();
    if (row?.employeeId) {
      params.set('employeeId', String(row.employeeId));
    }
    if (row?.employeeCode) {
      params.set('employeeCode', String(row.employeeCode));
    }
    if (row?.employeeName) {
      params.set('employeeName', String(row.employeeName));
    }
    if (status && status !== 'all') {
      params.set('status', status);
    }
    if (fromDate) {
      params.set('fromDate', fromDate);
    }
    if (toDate) {
      params.set('toDate', toDate);
    }
    navigate(`/requirements?${params.toString()}`);
  };

  const columns = [
    {
      key: 'employeeName',
      header: 'Employee Name',
      minWidth: '175px',
      render: (val) => <span className="font-semibold text-slate-900">{val || 'Not Available'}</span>,
    },
    {
      key: 'employeeCode',
      header: 'Employee Code',
      minWidth: '125px',
      render: (val) => (
        <span className="font-mono font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
          {val || 'Not Available'}
        </span>
      ),
    },
    {
      key: 'totalEnquiries',
      header: 'Total Enquiries',
      align: 'right',
      minWidth: '125px',
      render: (val) => <span className="font-semibold text-indigo-700">{val ?? 0}</span>,
    },
    {
      key: 'wonEnquiries',
      header: 'Won Enquiries',
      align: 'right',
      minWidth: '120px',
      render: (val) => (
        <span className="inline-flex items-center justify-center min-w-[28px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 font-semibold border border-amber-200">
          {val ?? 0}
        </span>
      ),
    },
    {
      key: 'completedEnquiries',
      header: 'Completed Enquiries',
      align: 'right',
      minWidth: '145px',
      render: (val) => (
        <span className="inline-flex items-center justify-center min-w-[28px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 font-semibold border border-emerald-200">
          {val ?? 0}
        </span>
      ),
    },
    {
      key: 'salesOrderCurrencyTotals',
      header: 'Sales Order Amount',
      align: 'right',
      minWidth: '175px',
      render: (totals, row) => {
        const list = Array.isArray(totals) ? totals : [];
        if (list.length === 0 || (row?.salesOrderCount || 0) === 0) {
          return <span className="font-mono text-slate-400">₹0.00</span>;
        }
        return (
          <button
            type="button"
            onClick={() => setSelectedSalesOrderEmployee(row)}
            title="View linked Sales Orders"
            className="inline-flex flex-col items-end gap-0.5 text-right bg-emerald-50/70 hover:bg-emerald-100/80 border border-emerald-200 rounded-md px-2.5 py-1 transition-colors cursor-pointer"
          >
            {list.map((ct) => (
              <span key={ct.currency} className="font-mono font-bold text-emerald-800 text-xs whitespace-nowrap">
                {formatCurrencyAmount(ct.amount, ct.currency)}
                <span className="ml-1 text-[10px] font-normal text-emerald-700">
                  ({ct.orderCount})
                </span>
              </span>
            ))}
          </button>
        );
      },
    },
    {
      key: 'lastActivity',
      header: 'Last Activity',
      minWidth: '160px',
      render: (val) => (
        <span className={val ? 'text-slate-700' : 'text-slate-400 italic'}>
          {formatLastActivity(val)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      minWidth: '145px',
      render: (_, row) => (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={!canViewRequirements}
          title={canViewRequirements ? 'View enquiries created by this employee' : 'Requires REQUIREMENT_VIEW permission'}
          onClick={() => handleViewEnquiries(row)}
        >
          <Eye size={14} />
          <span>View Enquiries</span>
        </Button>
      ),
    },
  ];

  const totalSalesOrderCurrencyList = summary.totalSalesOrderCurrencyTotals || [];

  const summaryCards = [
    {
      label: 'Total Employees',
      value: summary.totalEmployees ?? 0,
      icon: Users,
      accent: 'text-blue-700 bg-blue-50 border-blue-200',
    },
    {
      label: 'Total Enquiries Created',
      value: summary.totalEnquiries ?? 0,
      icon: FileText,
      accent: 'text-indigo-700 bg-indigo-50 border-indigo-200',
    },
    {
      label: 'Total Won Enquiries',
      value: summary.totalWonEnquiries ?? 0,
      icon: Trophy,
      accent: 'text-amber-700 bg-amber-50 border-amber-200',
    },
    {
      label: 'Total Completed Enquiries',
      value: summary.totalCompletedEnquiries ?? 0,
      icon: CheckCircle2,
      accent: 'text-emerald-700 bg-emerald-50 border-emerald-200',
    },
    {
      label: 'Total Sales Order Amount',
      currencyTotals: totalSalesOrderCurrencyList,
      icon: IndianRupee,
      accent: 'text-teal-700 bg-teal-50 border-teal-200',
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Employee Tracking"
        subtitle="Monitor employee-wise Commercial & Sales Enquiry creation, Won, and Completed performance."
        actions={
          <Button type="button" variant="outline" size="sm" onClick={refetch} loading={isFetching}>
            <RefreshCw size={14} />
            <span>Refresh</span>
          </Button>
        }
      />

      {/* Dashboard Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {summaryCards.map((card) => {
          const CardIcon = card.icon;
          return (
            <div
              key={card.label}
              className="bg-white border border-slate-200 rounded-lg p-4 shadow-2xs flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  {card.label}
                </div>
                {Array.isArray(card.currencyTotals) ? (
                  <div className="mt-1 space-y-0.5">
                    {card.currencyTotals.length > 0 ? (
                      card.currencyTotals.map((ct) => (
                        <div key={ct.currency} className="text-base font-mono font-bold text-slate-900 leading-tight">
                          {formatCurrencyAmount(ct.amount, ct.currency)}
                        </div>
                      ))
                    ) : (
                      <div className="text-xl font-mono font-bold text-slate-900">₹0.00</div>
                    )}
                  </div>
                ) : (
                  <div className="text-2xl font-bold text-slate-900 mt-1">
                    {Number(card.value).toLocaleString('en-IN')}
                  </div>
                )}
              </div>
              <div className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${card.accent}`}>
                <CardIcon size={19} />
              </div>
            </div>
          );
        })}
      </div>

      {/* Filter Toolbar & Employee-Wise Activity Table */}
      <div className="bg-white border border-slate-200 rounded-lg shadow-2xs p-4 space-y-4">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 border-b border-slate-100 pb-2">
          <Activity size={15} className="text-blue-600" />
          <span>Employee Creation Activity Filters</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          {/* Search by Employee Code or Name */}
          <div className="lg:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Search Employee Code / Name
            </label>
            <div className="relative">
              <Search size={15} className="absolute left-2.5 top-2 text-slate-400" />
              <input
                type="text"
                name="trackingSearch"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                }}
                placeholder="Search EMP code or name..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* Filter by Employee */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Employee</label>
            <select
              name="trackingEmployeeId"
              value={employeeId}
              onChange={(e) => {
                setEmployeeId(e.target.value);
                setPage(1);
              }}
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">All Employees</option>
              {employeeOptions.map((emp) => (
                <option key={emp._id} value={emp._id}>
                  {emp.employeeCode} — {emp.fullName}
                </option>
              ))}
              <option value="unattributed">Not Available (Historical)</option>
            </select>
          </div>

          {/* Enquiry Status */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Enquiry Status</label>
            <select
              name="trackingStatus"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="all">All Enquiries</option>
              <option value="won">Won</option>
              <option value="completed">Completed</option>
              <option value="draft">Draft</option>
              <option value="quotation_pending">Quotation Pending</option>
              <option value="quoted">Quoted</option>
              <option value="under_revision">Under Revision</option>
              <option value="follow_up">Follow Up</option>
              <option value="lost">Lost</option>
              <option value="cancelled">Cancelled</option>
              <option value="closed">Closed</option>
            </select>
          </div>

          {/* Date From */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">From Date</label>
            <input
              type="date"
              name="trackingFromDate"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setPage(1);
              }}
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* Date To */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">To Date</label>
            <input
              type="date"
              name="trackingToDate"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setPage(1);
              }}
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        {/* Sort + Reset Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-slate-600">Sort by:</span>
            <select
              name="trackingSortBy"
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-md"
            >
              <option value="lastActivity">Last Activity Date</option>
              <option value="salesOrderAmount">Sales Order Amount</option>
              <option value="totalEnquiries">Total Enquiries</option>
              <option value="wonEnquiries">Won Enquiries</option>
              <option value="completedEnquiries">Completed Enquiries</option>
              <option value="employeeCode">Employee Code</option>
              <option value="employeeName">Employee Name</option>
            </select>
            <select
              name="trackingSortOrder"
              value={sortOrder}
              onChange={(e) => {
                setSortOrder(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-md"
            >
              <option value="desc">Descending</option>
              <option value="asc">Ascending</option>
            </select>
          </div>

          <Button type="button" variant="ghost" size="sm" onClick={handleResetFilters}>
            <RotateCcw size={13} />
            <span>Reset Filters</span>
          </Button>
        </div>

        <div className="flex items-center gap-1.5 text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-md px-3 py-1.5">
          <Info size={13} className="text-blue-600 shrink-0" />
          <span>{dateBasisDescription}</span>
        </div>

        {/* Main Table */}
        <DataTable
          columns={columns}
          data={employees}
          keyField="employeeId"
          loading={isLoading || isFetching}
          error={error?.data?.message || error?.message || ''}
          onRetry={refetch}
          emptyTitle="No Employee Tracking Data"
          emptyDescription="No matching employees or Enquiry activity found for the selected criteria."
          pagination={{
            currentPage: pagination.page,
            pageSize: pagination.limit,
            totalRecords: pagination.total,
            totalPages: pagination.totalPages,
            onPageChange: setPage,
            recordLabel: 'employees',
          }}
        />
      </div>

      <EmployeeSalesOrdersModal
        isOpen={Boolean(selectedSalesOrderEmployee)}
        employee={selectedSalesOrderEmployee}
        fromDate={fromDate}
        toDate={toDate}
        status={status}
        onClose={() => setSelectedSalesOrderEmployee(null)}
      />
    </div>
  );
};

export default EmployeeTrackingList;
