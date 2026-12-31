import React, { useState } from 'react';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import StatusBadge from '../../components/ui/StatusBadge';
import { resolveItemTechnicalSpecs } from './components/requirementFormConstants';
import AhuEnquirySection from './components/AhuEnquirySection';
import {
  Building2,
  Calendar,
  User,
  Package,
  FileText,
  Clock,
  Edit,
  Phone,
  Mail,
  MapPin,
  Tag,
  Maximize2,
  Image as ImageIcon,
  ChevronDown,
  ChevronUp,
  FileDiff,
  ExternalLink,
  Eye
} from 'lucide-react';

const RequirementDetailModal = ({
  requirement,
  isOpen,
  onClose,
  onEdit,
  onCreateQuotation,
  onViewQuotation,
  onAmendQuotation,
  canEdit
}) => {
  if (!isOpen || !requirement) return null;

  const party = typeof requirement.client === 'object' ? requirement.client : null;
  const salesPerson = typeof requirement.salesPerson === 'object' ? requirement.salesPerson : null;
  const createdBy = typeof requirement.createdBy === 'object' ? requirement.createdBy : null;
  const updatedBy = typeof requirement.updatedBy === 'object' ? requirement.updatedBy : null;

  // Track expanded state for items in detail view
  const [expandedItems, setExpandedItems] = useState({});

  const toggleExpand = (idx) => {
    setExpandedItems((prev) => ({
      ...prev,
      [idx]: !prev[idx],
    }));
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

  const formatDateTime = (dateStr) => {
    if (!dateStr) return '—';
    try {
      return new Date(dateStr).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch (e) {
      return String(dateStr);
    }
  };

  const getStatusDisplay = (st) => {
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

  const statusInfo = getStatusDisplay(requirement.status);

  // Normalize items array
  const itemList = Array.isArray(requirement.items) && requirement.items.length > 0
    ? requirement.items
    : [{
      itemCategory: requirement.itemCategory,
      item: requirement.item,
      quantity: requirement.quantity,
      uom: requirement.uom,
      constructionType: requirement.constructionType,
      flangeDesign: requirement.flangeDesign,
      flangeDesignSnapshot: requirement.flangeDesignSnapshot,
      dimensions: requirement.dimensions,
      specifications: requirement.specifications,
      remarks: requirement.remarks,
    }];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <span>Requirement Details</span>
          <span className="font-mono" style={{ color: 'var(--primary-700)', fontSize: '15px' }}>
            ({requirement.requirementNo})
          </span>
        </div>
      }
      maxWidth="780px"
      footer={
        <>
          {requirement.linkedQuotation ? (
            <>
              {onViewQuotation && (
                <Button
                  variant="primary"
                  icon={Eye}
                  onClick={() => {
                    onClose();
                    onViewQuotation(requirement.linkedQuotation);
                  }}
                >
                  View Quotation ({requirement.linkedQuotation.quotationNo})
                </Button>
              )}
              {onAmendQuotation && requirement.linkedQuotation.status === 'released' && (
                <Button
                  variant="secondary"
                  icon={FileDiff}
                  onClick={() => {
                    onClose();
                    onAmendQuotation(requirement.linkedQuotation);
                  }}
                >
                  Amend Quotation
                </Button>
              )}
            </>
          ) : (
            onCreateQuotation && (
              <Button
                variant="primary"
                icon={FileText}
                onClick={() => {
                  onClose();
                  onCreateQuotation(requirement);
                }}
              >
                Create Quotation
              </Button>
            )
          )}
          {canEdit && (
            <Button
              variant="secondary"
              icon={Edit}
              onClick={() => {
                onClose();
                onEdit(requirement);
              }}
            >
              Edit Requirement
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {/* SUMMARY BAR */}
        <div
          style={{
            backgroundColor: 'var(--neutral-50)',
            padding: '12px 16px',
            borderRadius: '6px',
            border: '1px solid var(--neutral-200)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px',
          }}
        >
          <div>
            <div style={{ fontSize: '11px', textTransform: 'uppercase', color: 'var(--neutral-500)', fontWeight: 600 }}>
              Enquiry No & Date
            </div>
            <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--neutral-900)' }}>
              {requirement.requirementNo}{' '}
              <span style={{ fontSize: '13px', fontWeight: 400, color: 'var(--neutral-600)' }}>
                ({formatDate(requirement.requirementDate)})
              </span>
            </div>
          </div>

          <div>
            <div style={{ fontSize: '11px', textTransform: 'uppercase', color: 'var(--neutral-500)', fontWeight: 600, marginBottom: '2px' }}>
              Workflow Status
            </div>
            <StatusBadge status={statusInfo.badgeStatus} label={statusInfo.label} />
          </div>

          <div>
            <div style={{ fontSize: '11px', textTransform: 'uppercase', color: 'var(--neutral-500)', fontWeight: 600 }}>
              Enquiry Type
            </div>
            <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--primary-800)', textTransform: 'capitalize' }}>
              {requirement.type || 'Product'} Enquiry ({itemList.length} {itemList.length === 1 ? 'Item' : 'Items'})
            </div>
          </div>
        </div>

        {/* SECTION: LINKED QUOTATION & REVISION (IF GENERATED) */}
        {requirement.linkedQuotation && (
          <div style={{ border: '1px solid #bfdbfe', backgroundColor: '#f8fafc', borderRadius: '6px', overflow: 'hidden' }}>
            <div style={{ backgroundColor: '#eff6ff', padding: '8px 12px', fontSize: '12px', fontWeight: 700, color: '#1e40af', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #dbeafe' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <FileText size={15} color="#2563eb" /> LINKED QUOTATION & REVISION DETAILS
              </div>
              <span className="font-mono" style={{ backgroundColor: '#2563eb', color: '#ffffff', padding: '2px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 700 }}>
                {requirement.linkedQuotation.revisionLabel || 'Rev 00'}
              </span>
            </div>

            <div style={{ padding: '12px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <div>
                <div style={{ fontSize: '11px', color: 'var(--neutral-500)' }}>Quotation Number</div>
                <div className="font-mono" style={{ fontSize: '14px', fontWeight: 700, color: '#1d4ed8' }}>
                  {requirement.linkedQuotation.quotationNo}
                </div>
              </div>

              <div>
                <div style={{ fontSize: '11px', color: 'var(--neutral-500)', marginBottom: '2px' }}>Quotation Status</div>
                <StatusBadge status={getQuotationBadgeStatus(requirement.linkedQuotation.status)} label={requirement.linkedQuotation.status?.toUpperCase()} />
              </div>

              <div>
                <div style={{ fontSize: '11px', color: 'var(--neutral-500)' }}>Quotation Date</div>
                <div style={{ fontSize: '12.5px', color: 'var(--neutral-800)' }}>
                  {formatDate(requirement.linkedQuotation.quotationDate)}
                </div>
              </div>

              {requirement.linkedQuotation.updatedAt && (
                <div>
                  <div style={{ fontSize: '11px', color: 'var(--neutral-500)' }}>Last Revised / Updated</div>
                  <div style={{ fontSize: '12.5px', color: 'var(--neutral-800)' }}>
                    {formatDate(requirement.linkedQuotation.updatedAt)}
                  </div>
                </div>
              )}

              {(Array.isArray(requirement.linkedSalesOrders) && requirement.linkedSalesOrders.length > 0
                ? requirement.linkedSalesOrders
                : requirement.linkedQuotation?.salesOrder
                  ? [requirement.linkedQuotation.salesOrder]
                  : []
              ).map((so) => (
                <div key={so._id || so.salesOrderNo} style={{ gridColumn: 'span 2', marginTop: '6px', padding: '8px 12px', backgroundColor: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '4px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                  <div>
                    <span style={{ fontSize: '11px', color: '#166534', fontWeight: 600, display: 'block' }}>RELATED SALES ORDER</span>
                    <span className="font-mono" style={{ fontSize: '13px', fontWeight: 700, color: '#15803d' }}>
                      {so.salesOrderNo}
                    </span>
                  </div>
                  <StatusBadge status={so.status === 'confirmed' ? 'active' : 'info'} label={so.status?.toUpperCase()} />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* SECTION 1: PARTY / CLIENT INFORMATION */}
        <div style={{ border: '1px solid var(--neutral-200)', borderRadius: '6px', overflow: 'hidden' }}>
          <div style={{ backgroundColor: 'var(--neutral-100)', padding: '8px 12px', fontSize: '12px', fontWeight: 700, color: 'var(--neutral-800)', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Building2 size={14} color="var(--primary-700)" /> PARTY / CUSTOMER INFORMATION
          </div>

          <div style={{ padding: '12px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <div>
              <div style={{ fontSize: '11px', color: 'var(--neutral-500)' }}>Party Name / Company</div>
              <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--neutral-900)' }}>
                {party ? party.companyName : '—'}
              </div>
            </div>

            <div>
              <div style={{ fontSize: '11px', color: 'var(--neutral-500)' }}>Party Code</div>
              <div className="font-mono" style={{ fontSize: '13px', fontWeight: 600, color: 'var(--primary-700)' }}>
                {party ? party.clientCode : '—'}
              </div>
            </div>

            <div>
              <div style={{ fontSize: '11px', color: 'var(--neutral-500)' }}>Contact Person</div>
              <div style={{ fontSize: '12.5px', color: 'var(--neutral-800)' }}>
                {party?.contactPerson || '—'}
              </div>
            </div>

            <div>
              <div style={{ fontSize: '11px', color: 'var(--neutral-500)' }}>Mobile / Email</div>
              <div style={{ fontSize: '12.5px', color: 'var(--neutral-800)', display: 'flex', flexDirection: 'column' }}>
                {party?.mobile && <span>Ph: {party.mobile}</span>}
                {party?.email && <span>Email: {party.email}</span>}
                {!party?.mobile && !party?.email && '—'}
              </div>
            </div>

            {(party?.gstNumber || party?.panNumber) && (
              <>
                <div>
                  <div style={{ fontSize: '11px', color: 'var(--neutral-500)' }}>GST Number</div>
                  <div className="font-mono" style={{ fontSize: '12.5px', color: 'var(--neutral-800)' }}>
                    {party?.gstNumber || '—'}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '11px', color: 'var(--neutral-500)' }}>PAN Card Number</div>
                  <div className="font-mono" style={{ fontSize: '12.5px', color: 'var(--neutral-800)' }}>
                    {party?.panNumber || '—'}
                  </div>
                </div>
              </>
            )}

            {(party?.address || party?.city || party?.state) && (
              <div style={{ gridColumn: 'span 2' }}>
                <div style={{ fontSize: '11px', color: 'var(--neutral-500)' }}>Address / Location</div>
                <div style={{ fontSize: '12.5px', color: 'var(--neutral-800)' }}>
                  {[party.address, party.city, party.state, party.pincode].filter(Boolean).join(', ')}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* SECTION 2: PRODUCT & TECHNICAL SPECIFICATIONS (MULTIPLE ITEMS SUPPORT) */}
        {requirement.type === 'product' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--primary-800)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Package size={14} /> Enquiry Items ({itemList.length})
            </div>

            {itemList.map((reqItem, idx) => {
              const itemObj = typeof reqItem.item === 'object' ? reqItem.item : null;
              const catObj = typeof reqItem.itemCategory === 'object' ? reqItem.itemCategory : null;
              const uomObj = typeof reqItem.uom === 'object' ? reqItem.uom : null;
              const flangeObj = typeof reqItem.flangeDesign === 'object' ? reqItem.flangeDesign : null;
              const isCollapsed = expandedItems[idx] === false;

              const ahuId = reqItem.dimensions?.ahuId || '';
              const isAhuReqItem = Boolean(ahuId) || String(itemObj?.productType || '').toUpperCase() === 'AHU';
              let summaryTitle = reqItem.dimensions?.ahuName || (itemObj ? itemObj.itemName : `Filter Requirement ${idx + 1}`);
              const constTypeStr = (reqItem.constructionType || reqItem.dimensions?.constructionType || 'FLANGE').toUpperCase();
              const dimsStr = !isAhuReqItem && reqItem.dimensions?.bodyWidth
                ? `${reqItem.dimensions.bodyWidth}×${reqItem.dimensions.bodyHeight}×${reqItem.dimensions.depth || '0'}mm`
                : '';

              return (
                <div
                  key={idx}
                  style={{
                    border: '1px solid var(--neutral-300)',
                    borderRadius: '8px',
                    overflow: 'hidden',
                    backgroundColor: '#ffffff',
                  }}
                >
                  {/* ITEM CARD ACCORDION HEADER */}
                  <div
                    style={{
                      padding: '10px 14px',
                      backgroundColor: '#f8fafc',
                      borderBottom: !isCollapsed ? '1px solid var(--neutral-200)' : 'none',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      cursor: 'pointer',
                    }}
                    onClick={() => toggleExpand(idx)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <span style={{ fontSize: '11.5px', fontWeight: 700, padding: '2px 7px', borderRadius: '4px', backgroundColor: '#f1f5f9', color: '#334155', border: '1px solid #cbd5e1', fontFamily: 'monospace' }}>
                        Item #{idx + 1}
                      </span>
                      <span style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--neutral-900)' }}>
                        {summaryTitle}
                      </span>
                      {dimsStr && (
                        <span style={{ fontSize: '11.5px', color: 'var(--neutral-600)', fontFamily: 'monospace' }}>
                          ({dimsStr})
                        </span>
                      )}
                      <span style={{ fontSize: '11px', fontWeight: 600, padding: '2px 6px', borderRadius: '4px', backgroundColor: isAhuReqItem ? '#dbeafe' : constTypeStr === 'FLANGE' ? '#e0f2fe' : '#f3e8ff', color: isAhuReqItem ? '#1e40af' : constTypeStr === 'FLANGE' ? '#0369a1' : '#6b21a8' }}>
                        {isAhuReqItem ? 'AHU' : constTypeStr}
                      </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--primary-800)' }}>
                        Qty: {reqItem.quantity !== null && reqItem.quantity !== undefined ? reqItem.quantity : '—'} {uomObj ? uomObj.uomCode : ''}
                      </span>
                      {isCollapsed ? <ChevronDown size={18} /> : <ChevronUp size={18} />}
                    </div>
                  </div>

                  {/* ITEM CARD EXPANDED DETAILS */}
                  {!isCollapsed && (
                    <div style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                      {/* CATALOG ITEM DETAILS */}
                      {itemObj && (
                        <div style={{ border: '1px solid var(--primary-200)', borderRadius: '6px', overflow: 'hidden', backgroundColor: 'var(--primary-50)' }}>
                          <div style={{ backgroundColor: '#eff6ff', padding: '6px 10px', fontSize: '11.5px', fontWeight: 700, color: 'var(--primary-900)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--primary-200)' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <Package size={13} className="text-blue-700" />
                              <span>CATALOG ITEM REFERENCE</span>
                            </div>
                            <span className="font-mono text-[10px]">Item Master</span>
                          </div>

                          <div style={{ padding: '10px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', backgroundColor: '#ffffff', fontSize: '12px' }}>
                            <div>
                              <span style={{ color: 'var(--neutral-500)', fontSize: '11px', display: 'block' }}>Item Name & Code</span>
                              <strong style={{ color: 'var(--neutral-900)' }}>{itemObj.itemName}</strong> <span className="font-mono text-blue-700">({itemObj.itemCode})</span>
                            </div>
                            <div>
                              <span style={{ color: 'var(--neutral-500)', fontSize: '11px', display: 'block' }}>Category & UOM</span>
                              <span>{catObj?.categoryName || itemObj.itemCategory?.categoryName || '—'} | {uomObj?.uomName || itemObj.salesUom?.uomName || '—'}</span>
                            </div>

                            {itemObj.filterGrade && (
                              <div style={{ gridColumn: 'span 2', paddingTop: '6px', borderTop: '1px dashed var(--neutral-200)' }}>
                                <span style={{ color: 'var(--neutral-500)', fontSize: '11px' }}>Filter Grade: </span>
                                <strong>{typeof itemObj.filterGrade === 'object' ? itemObj.filterGrade.filterGrade : itemObj.filterGrade}</strong>
                                {typeof itemObj.filterGrade === 'object' && itemObj.filterGrade.eurovent ? ` (${itemObj.filterGrade.eurovent})` : ''}
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      {/* TECHNICAL & ENGINEERING DIMENSION SPECIFICATIONS */}
                      {isAhuReqItem ? (
                        <AhuEnquirySection
                          ahuId={ahuId}
                          requiredCmh={reqItem.dimensions?.requiredCmh}
                          requiredCfm={reqItem.dimensions?.requiredCfm}
                          readOnly
                        />
                      ) : (() => {
                        const origL = reqItem.dimensions?.itemLength || reqItem.dimensions?.bodyHeight || reqItem.dimensions?.height || '—';
                        const origW = reqItem.dimensions?.itemBreadth || reqItem.dimensions?.bodyWidth || reqItem.dimensions?.width || '—';
                        const origD = reqItem.dimensions?.itemDepth || reqItem.dimensions?.depth || reqItem.dimensions?.length || '—';
                        const fpm = reqItem.dimensions?.faceVelocity || 500;

                        const numOrigL = Number(origL);
                        const numOrigW = Number(origW);

                        const innerL = reqItem.dimensions?.innerLength || reqItem.dimensions?.bodyHeight || (constTypeStr === 'FLANGE' && !isNaN(numOrigL) && numOrigL > 60 ? numOrigL - 60 : origL);
                        const innerW = reqItem.dimensions?.innerWidth || reqItem.dimensions?.bodyWidth || (constTypeStr === 'FLANGE' && !isNaN(numOrigW) && numOrigW > 60 ? numOrigW - 60 : origW);
                        const innerD = reqItem.dimensions?.innerDepth || origD;

                        const ofl = reqItem.dimensions?.overallFlangeLength || reqItem.dimensions?.overallFlangeHeight || reqItem.dimensions?.flangeHeight || origL;
                        const ofb = reqItem.dimensions?.overallFlangeBreadth || reqItem.dimensions?.overallFlangeWidth || reqItem.dimensions?.flangeWidth || origW;
                        const ofd = reqItem.dimensions?.overallFlangeDepth || origD;

                        const itemObj = typeof reqItem.item === 'object' ? reqItem.item : null;
                        const resolvedSpecs = resolveItemTechnicalSpecs(itemObj, reqItem.dimensions || {});
                        const mocVal = reqItem.dimensions?.moc || resolvedSpecs.moc || '—';
                        const tempRangeVal = reqItem.dimensions?.temperatureRange || reqItem.dimensions?.temperature || resolvedSpecs.temperatureRange || '—';
                        const bondingVal = reqItem.dimensions?.bonding || resolvedSpecs.bonding || '—';
                        const gasketMocVal = reqItem.dimensions?.gasketMoc || resolvedSpecs.gasketMoc || '—';

                        return (
                          <div style={{ padding: '12px', backgroundColor: 'var(--neutral-50)', borderRadius: '6px', border: '1px solid var(--neutral-200)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                            <div style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--primary-800)', textTransform: 'uppercase', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--neutral-200)', paddingBottom: '6px' }}>
                              <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <Maximize2 size={14} /> ENGINEERING DIMENSION & TECHNICAL SPECIFICATIONS
                              </span>
                              <span style={{ fontSize: '10.5px', fontFamily: 'monospace', color: 'var(--neutral-500)', backgroundColor: '#fff', padding: '2px 6px', borderRadius: '3px', border: '1px solid var(--neutral-200)' }}>
                                Unit: mm
                              </span>
                            </div>

                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', fontSize: '12px' }}>
                              {/* Subsection A */}
                              <div style={{ backgroundColor: '#ffffff', padding: '8px 10px', borderRadius: '4px', border: '1px solid var(--neutral-200)' }}>
                                <span style={{ color: 'var(--neutral-500)', fontSize: '11px', display: 'block', fontWeight: 600 }}>A. Original Filter Dimensions (Item Master)</span>
                                <strong style={{ color: 'var(--neutral-900)', fontSize: '13px' }}>
                                  {origL} × {origW} × {origD} mm
                                </strong>
                                <span style={{ fontSize: '10.5px', color: 'var(--neutral-500)', display: 'block', marginTop: '2px' }}>
                                  Face Velocity: {fpm} FPM
                                </span>
                              </div>

                              {/* Subsection B */}
                              <div style={{ backgroundColor: constTypeStr === 'FLANGE' ? '#eff6ff' : '#faf5ff', padding: '8px 10px', borderRadius: '4px', border: constTypeStr === 'FLANGE' ? '1px solid #bfdbfe' : '1px solid #e9d5ff' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                  <span style={{ color: constTypeStr === 'FLANGE' ? '#1e40af' : '#6b21a8', fontSize: '11px', fontWeight: 600 }}>B. Calculated Inner Core</span>
                                  {constTypeStr === 'FLANGE' ? (
                                    <span style={{ fontSize: '10px', color: '#1d4ed8', backgroundColor: '#dbeafe', padding: '1px 6px', borderRadius: '3px' }}>−60 mm Flange</span>
                                  ) : (
                                    <span style={{ fontSize: '10px', color: '#6d28d9', backgroundColor: '#f3e8ff', padding: '1px 6px', borderRadius: '3px' }}>Inner = Outer</span>
                                  )}
                                </div>
                                <strong style={{ color: constTypeStr === 'FLANGE' ? '#1e3a8a' : '#581c87', fontSize: '13px', display: 'block', marginTop: '2px' }}>
                                  {innerL} × {innerW} × {innerD} mm
                                </strong>
                                {reqItem.dimensions?.cfm ? (
                                  <span style={{ fontSize: '11px', color: '#047857', fontWeight: 700, display: 'block', marginTop: '2px' }}>
                                    Airflow: {reqItem.dimensions.cfm} CFM
                                  </span>
                                ) : null}
                              </div>

                              {/* Subsection C */}
                              <div style={{ backgroundColor: '#ffffff', padding: '8px 10px', borderRadius: '4px', border: '1px solid var(--neutral-200)' }}>
                                {constTypeStr === 'FLANGE' ? (
                                  <>
                                    <span style={{ color: 'var(--primary-700)', fontSize: '11px', display: 'block', fontWeight: 600 }}>C. Overall Flange Dimensions (Enquiry)</span>
                                    <strong style={{ color: 'var(--primary-800)', fontSize: '13px' }}>
                                      {ofl} × {ofb} × {ofd} mm
                                    </strong>
                                    <span style={{ fontSize: '10px', color: '#3b82f6', display: 'block', marginTop: '2px' }}>
                                      Outer flange mounting size
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <span style={{ color: 'var(--neutral-600)', fontSize: '11px', display: 'block', fontWeight: 600 }}>C. Overall Dimensions (BOX)</span>
                                    <strong style={{ color: 'var(--neutral-900)', fontSize: '13px' }}>
                                      {origL} × {origW} × {origD} mm
                                    </strong>
                                    <span style={{ fontSize: '10px', color: 'var(--neutral-400)', display: 'block', marginTop: '2px' }}>
                                      No external flange extension
                                    </span>
                                  </>
                                )}
                              </div>

                              {/* Subsection D */}
                              <div style={{ backgroundColor: '#f0fdf4', padding: '8px 10px', borderRadius: '4px', border: '1px solid #bbf7d0' }}>
                                <span style={{ color: '#166534', fontSize: '11px', display: 'block', fontWeight: 600 }}>D. Technical Specifications</span>
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px', fontSize: '11px', color: '#1e293b', marginTop: '3px' }}>
                                  <div>MOC: <strong>{mocVal}</strong></div>
                                  <div>Temp: <strong>{tempRangeVal}</strong></div>
                                  <div>Bonding: <strong>{bondingVal}</strong></div>
                                  <div>Gasket MOC: <strong>{gasketMocVal}</strong></div>
                                </div>
                              </div>
                            </div>

                            {/* Flange Design & Flange Hole Configuration */}
                            {constTypeStr === 'FLANGE' && (
                              <div style={{ marginTop: '2px', paddingTop: '8px', borderTop: '1px dashed var(--neutral-200)' }}>
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', fontSize: '11.5px', color: 'var(--neutral-700)', marginBottom: '4px' }}>
                                  <div>
                                    Flange Design Master: <strong style={{ color: 'var(--neutral-900)' }}>
                                      {reqItem.flangeDesignSnapshot?.designCode || flangeObj?.designCode || 'FLG-001'} — {reqItem.flangeDesignSnapshot?.designName || flangeObj?.designName || 'Flange Design'}
                                    </strong>
                                  </div>
                                  <div>
                                    Flange Hole Configuration: <strong style={{ color: reqItem.flangeHoleConfig || reqItem.holeCount ? '#7c3aed' : 'var(--neutral-600)' }}>
                                      {reqItem.flangeHoleConfig || (reqItem.holeCount ? `${reqItem.holeCount} Holes` : 'Not Specified')}
                                    </strong>
                                  </div>
                                </div>
                                {(() => {
                                  const rawImg = reqItem.flangeDesignSnapshot?.referenceImage || flangeObj?.referenceImage;
                                  const imgSrc = (rawImg && !rawImg.includes('/demo/image/upload/'))
                                    ? rawImg
                                    : (flangeObj?.holeImageUrl || flangeObj?.fileUrl || null);
                                  if (!imgSrc) return null;
                                  return (
                                    <div style={{ display: 'flex', justifyContent: 'center', backgroundColor: '#ffffff', padding: '8px', borderRadius: '4px', border: '1px solid var(--neutral-200)', marginTop: '4px' }}>
                                      <img
                                        src={imgSrc}
                                        alt="Reference Design Preview"
                                        style={{ maxHeight: '140px', objectFit: 'contain' }}
                                        onError={(e) => {
                                          if (flangeObj?.holeImageUrl && e.currentTarget.src !== flangeObj.holeImageUrl) {
                                            e.currentTarget.src = flangeObj.holeImageUrl;
                                          } else {
                                            e.currentTarget.style.display = 'none';
                                          }
                                        }}
                                      />
                                    </div>
                                  );
                                })()}
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {/* Item Specifications */}
                      {Array.isArray(reqItem.specifications) && reqItem.specifications.length > 0 && (
                        <div>
                          <div style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--neutral-700)', marginBottom: '4px' }}>
                            Item Custom Specifications:
                          </div>
                          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px', border: '1px solid var(--neutral-200)' }}>
                            <thead>
                              <tr style={{ backgroundColor: 'var(--neutral-50)' }}>
                                <th style={{ padding: '6px 10px', textAlign: 'left', borderBottom: '1px solid var(--neutral-200)', width: '40%' }}>
                                  Parameter / Feature
                                </th>
                                <th style={{ padding: '6px 10px', textAlign: 'left', borderBottom: '1px solid var(--neutral-200)' }}>
                                  Target Requirement
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {reqItem.specifications.map((spec, specIdx) => {
                                const key = typeof spec === 'object' ? (spec.key || spec.name || 'Spec') : 'Spec';
                                const val = typeof spec === 'object' ? (spec.value || spec.val || '') : String(spec);
                                return (
                                  <tr key={specIdx} style={{ borderBottom: '1px solid var(--neutral-100)' }}>
                                    <td style={{ padding: '5px 10px', fontWeight: 600, color: 'var(--neutral-800)' }}>{key}</td>
                                    <td style={{ padding: '5px 10px', color: 'var(--neutral-700)' }}>{val}</td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {reqItem.remarks && (
                        <div style={{ fontSize: '12px', color: 'var(--neutral-800)', fontStyle: 'italic', backgroundColor: 'var(--neutral-50)', padding: '6px 10px', borderRadius: '4px', border: '1px solid var(--neutral-200)' }}>
                          Item Remarks: "{reqItem.remarks}"
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div style={{ border: '1px solid var(--neutral-200)', borderRadius: '6px', overflow: 'hidden' }}>
            <div style={{ backgroundColor: 'var(--neutral-100)', padding: '8px 12px', fontSize: '12px', fontWeight: 700, color: 'var(--neutral-800)', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Package size={14} color="var(--primary-700)" /> SERVICE ENQUIRY DETAILS
            </div>

            <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div>
                <div style={{ fontSize: '11px', color: 'var(--neutral-500)' }}>Service Description / Scope</div>
                <div style={{ fontSize: '13px', color: 'var(--neutral-800)', whiteSpace: 'pre-wrap', backgroundColor: 'var(--neutral-50)', padding: '8px 10px', borderRadius: '4px', marginTop: '4px', border: '1px solid var(--neutral-200)' }}>
                  {requirement.serviceDescription || '—'}
                </div>
              </div>

              {requirement.remarks && (
                <div>
                  <div style={{ fontSize: '11px', color: 'var(--neutral-500)', marginTop: '4px' }}>Remarks / Internal Notes</div>
                  <div style={{ fontSize: '12.5px', color: 'var(--neutral-800)', fontStyle: 'italic', backgroundColor: 'var(--neutral-50)', padding: '6px 10px', borderRadius: '4px', border: '1px solid var(--neutral-200)' }}>
                    "{requirement.remarks}"
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* OVERALL REMARKS IF PRODUCT TYPE */}
        {requirement.type === 'product' && requirement.remarks && (
          <div style={{ border: '1px solid var(--neutral-200)', borderRadius: '6px', padding: '10px', backgroundColor: 'var(--neutral-50)' }}>
            <div style={{ fontSize: '11px', color: 'var(--neutral-500)', fontWeight: 600 }}>Overall Customer Remarks / Instructions</div>
            <div style={{ fontSize: '12.5px', color: 'var(--neutral-800)', fontStyle: 'italic', marginTop: '2px' }}>
              "{requirement.remarks}"
            </div>
          </div>
        )}

        {/* SECTION 3: ASSIGNMENT & SYSTEM AUDIT */}
        <div style={{ border: '1px solid var(--neutral-200)', borderRadius: '6px', overflow: 'hidden' }}>
          <div style={{ backgroundColor: 'var(--neutral-100)', padding: '8px 12px', fontSize: '12px', fontWeight: 700, color: 'var(--neutral-800)', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Clock size={14} color="var(--primary-700)" /> ASSIGNMENT & AUDIT METADATA
          </div>

          <div style={{ padding: '12px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', fontSize: '12px' }}>
            <div>
              <span style={{ color: 'var(--neutral-500)' }}>Sales Person: </span>
              <strong style={{ color: 'var(--neutral-900)' }} className="font-mono">
                {salesPerson ? (salesPerson.employeeCode || salesPerson.fullName) : 'Unassigned'}
              </strong>
            </div>

            <div>
              <span style={{ color: 'var(--neutral-500)' }}>Follow-up Target Date: </span>
              <strong style={{ color: 'var(--neutral-900)' }}>{formatDate(requirement.followUpDate)}</strong>
            </div>

            <div>
              <span style={{ color: 'var(--neutral-500)' }}>Created By: </span>
              <span className="font-mono font-medium">
                {createdBy ? (createdBy.employee?.employeeCode || createdBy.employeeCode || '—') : 'System'} ({formatDateTime(requirement.createdAt)})
              </span>
            </div>

            <div>
              <span style={{ color: 'var(--neutral-500)' }}>Last Updated: </span>
              <span className="font-mono font-medium">
                {updatedBy ? (updatedBy.employee?.employeeCode || updatedBy.employeeCode || '—') : 'System'} ({formatDateTime(requirement.updatedAt)})
              </span>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
};

export default RequirementDetailModal;
