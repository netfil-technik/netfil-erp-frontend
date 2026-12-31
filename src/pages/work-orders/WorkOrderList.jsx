import React, { useState, useEffect, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useGetWorkOrdersQuery } from '../../features/workOrders/workOrdersApi';
import { useGetSalesOrdersQuery } from '../../features/salesOrders/salesOrdersApi';
import { useGetProductsQuery } from '../../features/products/productsApi';
import { useGetPlantsQuery } from '../../features/masterData/masterDataApi';
import { useAuth } from '../../context/AuthContext';
import PageHeader from '../../components/ui/PageHeader';
import DataTable from '../../components/ui/DataTable';
import Button from '../../components/ui/Button';
import StatusBadge from '../../components/ui/StatusBadge';
import Alert from '../../components/ui/Alert';
import { Input, Select } from '../../components/ui/FormField';

import WorkOrderCreateModal from './WorkOrderCreateModal';
import WorkOrderEditModal from './WorkOrderEditModal';
import WorkOrderDetailModal from './WorkOrderDetailModal';
import WorkOrderActionModal from './WorkOrderActionModal';
import MaterialIssueModal from './MaterialIssueModal';
import ProductionExecutionModal from './ProductionExecutionModal';
import FilterBarcodeScannerModal from './FilterBarcodeScannerModal';

import {
  Plus,
  Search,
  RefreshCw,
  Eye,
  Edit3,
  ArrowRight,
  ArrowUpRight,
  Play,
  CheckCircle2,
  XCircle,
  Wrench,
  FileText,
  Printer,
  ScanLine
} from 'lucide-react';
import { printWorkOrderPdf } from '../../services/workOrderService';

const WorkOrderList = () => {
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('WORK_ORDER_CREATE');
  const canEdit = hasPermission('WORK_ORDER_EDIT');
  const canRelease = hasPermission('WORK_ORDER_RELEASE');
  const canStart = hasPermission('WORK_ORDER_START');
  const canComplete = hasPermission('WORK_ORDER_COMPLETE');
  const canCancel = hasPermission('WORK_ORDER_CANCEL');

  const location = useLocation();
  const navigate = useNavigate();
  const queryParams = new URLSearchParams(location.search);
  const urlStatus = queryParams.get('status')?.toUpperCase();

  // Filter States
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState(urlStatus || 'all');
  const [salesOrderFilter, setSalesOrderFilter] = useState('all');
  const [parentItemFilter, setParentItemFilter] = useState('all');
  const [plantFilter, setPlantFilter] = useState('all');

  // Pagination States
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);

  // RTK Query parameters
  const queryArgs = useMemo(() => {
    const params = { page, limit };
    if (statusFilter !== 'all') params.status = statusFilter;
    if (salesOrderFilter !== 'all') params.salesOrder = salesOrderFilter;
    if (parentItemFilter !== 'all') params.parentItem = parentItemFilter;
    if (plantFilter !== 'all') params.plant = plantFilter;
    if (searchTerm.trim()) params.search = searchTerm.trim();
    return params;
  }, [page, limit, statusFilter, salesOrderFilter, parentItemFilter, plantFilter, searchTerm]);

  // RTK Query Hooks
  const {
    data: woData,
    isLoading: loadingWO,
    isFetching: fetchingWO,
    error: woQueryError,
    refetch: fetchWorkOrdersData
  } = useGetWorkOrdersQuery(queryArgs);

  const { data: soData } = useGetSalesOrdersQuery({ limit: 100 });
  const { data: prodData } = useGetProductsQuery({ all: true });
  const { data: plantData } = useGetPlantsQuery({ status: 'active' });

  const workOrders = useMemo(() => woData?.workOrders || [], [woData]);
  const totalRecords = woData?.total || 0;
  const salesOrders = useMemo(() => soData?.salesOrders || [], [soData]);
  const parentItems = useMemo(() => prodData?.items || prodData?.products || [], [prodData]);
  const plants = useMemo(() => plantData?.plants || [], [plantData]);

  const loading = loadingWO || fetchingWO;
  const error = woQueryError ? (woQueryError.data?.message || woQueryError.message || 'Failed to load Work Orders') : '';

  // Modal States
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [initialOrderBOM, setInitialOrderBOM] = useState(null);

  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [selectedWorkOrderId, setSelectedWorkOrderId] = useState(null);
  const [detailInitialTab, setDetailInitialTab] = useState('overview');

  const [isEditOpen, setIsEditOpen] = useState(false);
  const [selectedWorkOrderForEdit, setSelectedWorkOrderForEdit] = useState(null);

  const [isActionOpen, setIsActionOpen] = useState(false);
  const [actionType, setActionType] = useState(null);
  const [selectedWorkOrderForAction, setSelectedWorkOrderForAction] = useState(null);

  const [isMaterialIssueOpen, setIsMaterialIssueOpen] = useState(false);
  const [isExecutionOpen, setIsExecutionOpen] = useState(false);
  const [selectedWorkOrderForExecution, setSelectedWorkOrderForExecution] = useState(null);
  const [isScannerOpen, setIsScannerOpen] = useState(false);

  // Handle location state navigation from Order BOM page
  useEffect(() => {
    if (location.state?.createFromOrderBOM) {
      setInitialOrderBOM(location.state.createFromOrderBOM);
      setIsCreateOpen(true);
      // Clear location state to prevent modal reopening on refresh
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, [location.state, navigate, location.pathname]);

  // Client-side search filtering fallback
  const filteredWorkOrders = useMemo(() => {
    if (!searchTerm.trim()) return workOrders;
    const term = searchTerm.toLowerCase();
    return workOrders.filter((w) => {
      const woNo = (w.workOrderNo || '').toLowerCase();
      const ahuNo = (w.ahuNo || '').toLowerCase();
      const obomCode = (w.orderBOM?.orderBOMCode || '').toLowerCase();
      const soNo = (w.salesOrder?.salesOrderNo || '').toLowerCase();
      const custPo = (w.customerPoNumber || w.salesOrder?.customerPoNumber || '').toLowerCase();
      const custName = (w.customerName || w.salesOrder?.client?.companyName || '').toLowerCase();
      const parentCode = (w.parentItem?.itemCode || '').toLowerCase();
      const parentName = (w.parentItem?.itemName || '').toLowerCase();
      const remarks = (w.remarks || '').toLowerCase();
      return (
        woNo.includes(term) ||
        ahuNo.includes(term) ||
        obomCode.includes(term) ||
        soNo.includes(term) ||
        custPo.includes(term) ||
        custName.includes(term) ||
        parentCode.includes(term) ||
        parentName.includes(term) ||
        remarks.includes(term)
      );
    });
  }, [workOrders, searchTerm]);

  const handleOpenActionModal = (wo, type) => {
    setSelectedWorkOrderForAction(wo);
    setActionType(type);
    setIsActionOpen(true);
  };

  // Work Order List Table Columns
  const columns = useMemo(
    () => [
      {
        key: 'workOrderNo',
        header: 'Work Order No.',
        sortable: true,
        render: (val, row) => (
          <div>
            <button
              type="button"
              onClick={() => {
                setSelectedWorkOrderId(row._id);
                setIsDetailOpen(true);
              }}
              style={{
                background: 'none',
                border: 'none',
                padding: 0,
                cursor: 'pointer',
                fontWeight: 700,
                color: 'var(--primary-700)',
                textAlign: 'left'
              }}
              className="font-mono hover:underline"
              title="View Work Order Details & Component Requirements"
            >
              {val}
            </button>
            {row.ahuNo && (
              <div style={{ fontSize: '11px', fontWeight: 700, color: '#4338ca', marginTop: '2px' }} className="font-mono">
                {row.ahuNo}
              </div>
            )}
          </div>
        )
      },
      {
        key: 'orderBOM',
        header: 'Source / BOM',
        sortable: true,
        render: (_, row) => (
          row.source === 'SALES_ORDER' ? (
            <span
              style={{
                fontSize: '11px',
                padding: '2px 7px',
                borderRadius: '4px',
                background: '#e0f2fe',
                color: '#0369a1',
                fontWeight: 600
              }}
              title="Generated directly from Sales Order without mandatory BOM"
            >
              Direct SO
            </span>
          ) : (
            <span style={{ fontWeight: 600, color: 'var(--neutral-900)' }} className="font-mono">
              {row.orderBOM?.orderBOMCode || 'N/A'}
            </span>
          )
        )
      },
      {
        key: 'salesOrder',
        header: 'Sales Order',
        sortable: true,
        render: (_, row) => (
          <div>
            <span style={{ fontWeight: 600, color: 'var(--neutral-900)' }}>
              {row.salesOrder?.salesOrderNo || 'N/A'}
            </span>
            {(row.customerName || row.salesOrder?.client?.companyName) && (
              <div style={{ fontSize: '11.5px', color: 'var(--neutral-500)', maxWidth: '140px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {row.customerName || row.salesOrder?.client?.companyName}
              </div>
            )}
          </div>
        )
      },
      {
        key: 'customerPo',
        header: 'Customer PO',
        sortable: true,
        render: (_, row) => {
          const poNo = row.customerPoNumber || row.salesOrder?.customerPoNumber;
          return poNo ? (
            <div>
              <div style={{ fontWeight: 600, color: 'var(--neutral-900)' }} className="font-mono">
                {poNo}
              </div>
              {row.customerPoDate && (
                <div style={{ fontSize: '11px', color: 'var(--neutral-500)' }}>
                  {new Date(row.customerPoDate).toLocaleDateString('en-GB')}
                </div>
              )}
            </div>
          ) : (
            <span style={{ color: 'var(--neutral-400)' }}>—</span>
          );
        }
      },
      {
        key: 'parentItem',
        header: 'Products / Items',
        sortable: true,
        render: (_, row) => {
          const itemCount = Array.isArray(row.items) ? row.items.length : 0;
          const mainName = row.parentItem?.itemName || (itemCount > 0 ? row.items[0]?.itemName : 'Direct SO Items');
          const mainCode = row.parentItem?.itemCode || (itemCount > 0 ? row.items[0]?.itemCode : '');

          return (
            <div>
              <div style={{ fontWeight: 600, color: 'var(--neutral-900)' }}>
                {mainName}
                {itemCount > 1 && (
                  <span
                    style={{
                      fontSize: '10.5px',
                      padding: '1px 5px',
                      borderRadius: '4px',
                      background: '#f1f5f9',
                      color: '#475569',
                      marginLeft: '5px',
                      fontWeight: 700
                    }}
                  >
                    +{itemCount - 1} more
                  </span>
                )}
              </div>
              {mainCode && (
                <div style={{ fontSize: '11.5px', color: 'var(--neutral-500)' }} className="font-mono">
                  {mainCode}
                </div>
              )}
            </div>
          );
        }
      },
      {
        key: 'productionQuantity',
        header: 'Planned Qty',
        sortable: true,
        render: (val) => (
          <span style={{ fontWeight: 700, color: 'var(--neutral-900)' }}>
            {val}
          </span>
        )
      },
      {
        key: 'uom',
        header: 'UOM',
        sortable: true,
        render: (_, row) => row.uom?.uomCode || row.uom?.uomName || '-'
      },
      {
        key: 'plant',
        header: 'Factory Plant',
        sortable: true,
        render: (_, row) => (
          <span style={{ fontSize: '12px', color: 'var(--neutral-800)' }}>
            {row.plant?.plantName || row.plant?.plantCode || 'Unassigned'}
          </span>
        )
      },
      {
        key: 'status',
        header: 'Status',
        sortable: true,
        render: (val) => <StatusBadge status={val} />
      },
      {
        key: 'createdAt',
        header: 'Created Date',
        sortable: true,
        render: (val) => (val ? new Date(val).toLocaleDateString('en-GB') : '-')
      },
      {
        key: 'actions',
        header: 'Actions',
        align: 'right',
        width: '280px',
        render: (_, row) => (
          <div style={{ display: 'inline-flex', gap: '4px', alignItems: 'center' }}>
            <Button
              variant="ghost"
              size="xs"
              onClick={() => {
                setSelectedWorkOrderId(row._id);
                setDetailInitialTab('overview');
                setIsDetailOpen(true);
              }}
              title="View Work Order Detail"
            >
              <Eye size={14} style={{ marginRight: '3px' }} /> View
            </Button>

            <Button
              variant="ghost"
              size="xs"
              onClick={() => printWorkOrderPdf(row._id, row.workOrderNo)}
              title="Download or Print Client Work Order PDF"
            >
              <Printer size={14} style={{ marginRight: '3px' }} /> PDF
            </Button>

            <Button
              variant="ghost"
              size="xs"
              onClick={() => {
                setSelectedWorkOrderId(row._id);
                setDetailInitialTab('documents');
                setIsDetailOpen(true);
              }}
              title="View & Upload Work Order Documents / Invoices"
            >
              <FileText size={14} style={{ marginRight: '3px' }} /> Docs
            </Button>

            {/* DRAFT Actions */}
            {canEdit && row.status === 'DRAFT' && (
              <Button
                variant="outline"
                size="xs"
                onClick={() => {
                  setSelectedWorkOrderForEdit(row);
                  setIsEditOpen(true);
                }}
                title="Edit Draft Work Order"
              >
                <Edit3 size={13} style={{ marginRight: '3px' }} /> Edit
              </Button>
            )}

            {canRelease && row.status === 'DRAFT' && (
              <Button
                variant="outline"
                size="xs"
                onClick={() => handleOpenActionModal(row, 'RELEASE')}
                title="Release Work Order to Production"
              >
                <ArrowRight size={13} style={{ marginRight: '3px' }} /> Release
              </Button>
            )}

            {/* RELEASED Actions */}
            {canStart && row.status === 'RELEASED' && (
              <Button
                variant="outline"
                size="xs"
                onClick={() => handleOpenActionModal(row, 'START')}
                title="Start Production"
              >
                <Play size={13} style={{ marginRight: '3px' }} color="var(--primary-600)" /> Start
              </Button>
            )}

            {/* Material Issue (RELEASED or IN_PROGRESS) */}
            {['RELEASED', 'IN_PROGRESS'].includes(row.status) && (
              <Button
                variant="ghost"
                size="xs"
                onClick={() => {
                  setSelectedWorkOrderId(row._id);
                  setIsMaterialIssueOpen(true);
                }}
                title="Issue Materials from Store"
              >
                <ArrowUpRight size={13} style={{ marginRight: '3px' }} color="var(--primary-600)" /> Issue Mat
              </Button>
            )}

            {/* Shop Floor Production Execution (RELEASED, IN_PROGRESS, COMPLETED) */}
            {['RELEASED', 'IN_PROGRESS', 'COMPLETED'].includes(row.status) && (
              <Button
                variant="ghost"
                size="xs"
                onClick={() => {
                  setSelectedWorkOrderForExecution(row);
                  setIsExecutionOpen(true);
                }}
                title="Track Shop Floor Execution & Output"
              >
                <Wrench size={13} style={{ marginRight: '3px' }} color="var(--warning-600)" /> Execution
              </Button>
            )}

            {/* IN_PROGRESS Actions */}
            {canComplete && row.status === 'IN_PROGRESS' && (
              <Button
                variant="outline"
                size="xs"
                onClick={() => handleOpenActionModal(row, 'COMPLETE')}
                title="Complete Work Order"
              >
                <CheckCircle2 size={13} style={{ marginRight: '3px' }} color="var(--success-600)" /> Complete
              </Button>
            )}

            {/* Cancel Action */}
            {canCancel && ['DRAFT', 'RELEASED'].includes(row.status) && (
              <Button
                variant="ghost"
                size="xs"
                onClick={() => handleOpenActionModal(row, 'CANCEL')}
                style={{ color: 'var(--danger-600)' }}
                title="Cancel Work Order"
              >
                <XCircle size={13} style={{ marginRight: '3px' }} /> Cancel
              </Button>
            )}
          </div>
        )
      }
    ],
    [canEdit, canRelease, canStart, canComplete, canCancel]
  );

  return (
    <div className="w-full space-y-4">
      <PageHeader
        title="Work Order Management (Manufacturing Jobs)"
        subtitle="Manage and track manufacturing execution jobs derived from factory-received Order BOMs."
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsScannerOpen(true)}
              title="Scan Physical Filter Code 128 Barcode"
            >
              <ScanLine size={14} style={{ marginRight: '6px' }} />
              Scan Filter Barcode
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={fetchWorkOrdersData}
              disabled={loading}
            >
              <RefreshCw size={14} className={loading ? 'spin' : ''} style={{ marginRight: '6px' }} />
              Refresh
            </Button>
            {canCreate && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setInitialOrderBOM(null);
                  setIsCreateOpen(true);
                }}
              >
                <Plus size={14} style={{ marginRight: '6px' }} /> Create Work Order
              </Button>
            )}
          </>
        }
      />

      {error && <Alert type="error" message={error} onClose={() => setError('')} />}

      <div className="bg-white rounded-md border border-slate-200 shadow-sm p-4 md:p-5">
        {/* Toolbar & Filter Controls */}
        <div className="flex flex-wrap items-center gap-3 mb-4" style={{ padding: '16px', gap: '12px' }}>
          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', width: '100%' }}>
            <div className="relative flex-1 min-w-[220px]" style={{ flex: '1', minWidth: '220px' }}>
              <Search size={16} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <Input className="pl-8"
                placeholder="Search by WO No, Order BOM, Sales Order, Item..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') fetchWorkOrdersData();
                }}
              />
            </div>

            <Select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              style={{ width: '170px' }}
            >
              <option value="all">All Statuses</option>
              <option value="DRAFT">Draft</option>
              <option value="RELEASED">Released</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="COMPLETED">Completed</option>
              <option value="CANCELLED">Cancelled</option>
            </Select>

            <Select
              value={salesOrderFilter}
              onChange={(e) => {
                setSalesOrderFilter(e.target.value);
                setPage(1);
              }}
              style={{ width: '200px' }}
            >
              <option value="all">All Sales Orders</option>
              {salesOrders.map((so) => (
                <option key={so._id} value={so._id}>
                  {so.salesOrderNo} ({so.client?.companyName || 'Party'})
                </option>
              ))}
            </Select>

            <Select
              value={parentItemFilter}
              onChange={(e) => {
                setParentItemFilter(e.target.value);
                setPage(1);
              }}
              style={{ width: '200px' }}
            >
              <option value="all">All Parent Finished Items</option>
              {parentItems.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.itemCode} — {p.itemName}
                </option>
              ))}
            </Select>

            <Select
              value={plantFilter}
              onChange={(e) => {
                setPlantFilter(e.target.value);
                setPage(1);
              }}
              style={{ width: '180px' }}
            >
              <option value="all">All Plants</option>
              {plants.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.plantCode} — {p.plantName}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {/* Data Table */}
        <DataTable
          columns={columns}
          data={filteredWorkOrders}
          loading={loading}
          emptyTitle="No Work Orders found"
          emptyDescription="Click '+ Create Work Order' to generate a manufacturing job from a factory-received Order BOM."
        />
      </div>

      {/* Creation Modal */}
      {isCreateOpen && (
        <WorkOrderCreateModal
          isOpen={isCreateOpen}
          initialOrderBOM={initialOrderBOM}
          onClose={() => {
            setIsCreateOpen(false);
            setInitialOrderBOM(null);
          }}
          onSuccess={() => {
            setIsCreateOpen(false);
            setInitialOrderBOM(null);
            fetchWorkOrdersData();
          }}
        />
      )}

      {/* Detail Modal */}
      {isDetailOpen && selectedWorkOrderId && (
        <WorkOrderDetailModal
          isOpen={isDetailOpen}
          workOrderId={selectedWorkOrderId}
          initialTab={detailInitialTab}
          onClose={() => {
            setIsDetailOpen(false);
            setSelectedWorkOrderId(null);
          }}
          onWorkOrderUpdated={fetchWorkOrdersData}
        />
      )}

      {/* Edit Modal */}
      {isEditOpen && selectedWorkOrderForEdit && (
        <WorkOrderEditModal
          isOpen={isEditOpen}
          workOrder={selectedWorkOrderForEdit}
          onClose={() => {
            setIsEditOpen(false);
            setSelectedWorkOrderForEdit(null);
          }}
          onSuccess={() => {
            setIsEditOpen(false);
            setSelectedWorkOrderForEdit(null);
            fetchWorkOrdersData();
          }}
        />
      )}

      {/* Action Modal */}
      {isActionOpen && selectedWorkOrderForAction && actionType && (
        <WorkOrderActionModal
          isOpen={isActionOpen}
          actionType={actionType}
          workOrder={selectedWorkOrderForAction}
          onClose={() => {
            setIsActionOpen(false);
            setSelectedWorkOrderForAction(null);
            setActionType(null);
          }}
          onSuccess={() => {
            setIsActionOpen(false);
            setSelectedWorkOrderForAction(null);
            setActionType(null);
            fetchWorkOrdersData();
          }}
        />
      )}

      {/* Material Issue Modal */}
      {isMaterialIssueOpen && selectedWorkOrderId && (
        <MaterialIssueModal
          isOpen={isMaterialIssueOpen}
          workOrderId={selectedWorkOrderId}
          onClose={() => {
            setIsMaterialIssueOpen(false);
            setSelectedWorkOrderId(null);
          }}
          onSuccess={() => {
            fetchWorkOrdersData();
          }}
        />
      )}

      {/* Production Execution Modal */}
      {isExecutionOpen && selectedWorkOrderForExecution && (
        <ProductionExecutionModal
          isOpen={isExecutionOpen}
          workOrder={selectedWorkOrderForExecution}
          onClose={() => {
            setIsExecutionOpen(false);
            setSelectedWorkOrderForExecution(null);
          }}
          onSuccess={() => {
            fetchWorkOrdersData();
          }}
        />
      )}

      {/* Filter Barcode Scanner & Manufacturing Date Lookup Modal */}
      {isScannerOpen && (
        <FilterBarcodeScannerModal
          isOpen={isScannerOpen}
          onClose={() => setIsScannerOpen(false)}
          onOpenWorkOrder={(woId) => {
            setIsScannerOpen(false);
            setSelectedWorkOrderId(woId);
            setDetailInitialTab('overview');
            setIsDetailOpen(true);
          }}
        />
      )}
    </div>
  );
};

export default WorkOrderList;
