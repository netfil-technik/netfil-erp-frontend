import React, { useState, useEffect, useMemo } from 'react';
import {
  useCreateQuotationMutation,
  useUpdateQuotationMutation,
  useAddQuotationItemMutation,
  useUpdateQuotationItemMutation,
  useDeleteQuotationItemMutation,
  useGetQuotationByIdQuery,
} from '../../features/quotations/quotationsApi';
import { useLazyGetClientsQuery, useGetUOMsQuery, useGetTermsQuery } from '../../features/masterData/masterDataApi';
import {
  formatMasterTermValue,
  findMatchingMasterTermValue,
  groupActiveTermsByType,
} from '../terms/termConstants';
import { calculateOuterFilterCfm, resolveOuterFilterSize } from '../../utils/filterCfmHelper';
import { useGetRequirementsQuery } from '../../features/requirements/requirementsApi';
import { useGetProductsQuery } from '../../features/products/productsApi';
import { useGetEmployeesQuery } from '../../features/employees/employeesApi';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import Alert from '../../components/ui/Alert';
import { Input, Select, AsyncSelect } from '../../components/ui/FormField';
import { Plus, Trash2, Calculator, Layers, Package, Maximize2, Shield } from 'lucide-react';
import QuotationRateSuggestion from './QuotationRateSuggestion';
import DrawingSelector from '../../components/drawing/DrawingSelector';
import { resolveQuotationCurrency, buildTransportModeOptions } from '../../utils/quotationCurrency';

const QuotationFormModal = ({ isOpen, onClose, onSuccess, quotation = null, initialRequirement = null }) => {
  const isEdit = Boolean(quotation && quotation._id);

  const [error, setError] = useState('');
  const [initialItemIds, setInitialItemIds] = useState([]);

  // RTK Query Master Data and Mutations
  const { data: requirementsData, isLoading: loadingReqs } = useGetRequirementsQuery(
    { all: true },
    { skip: !isOpen }
  );
  const { data: itemsData, isLoading: loadingItems } = useGetProductsQuery(
    { typeFilter: 'MASTER', all: true },
    { skip: !isOpen }
  );
  const { data: uomsData, isLoading: loadingUoms } = useGetUOMsQuery(undefined, { skip: !isOpen });
  const { data: employeesData, isLoading: loadingEmps } = useGetEmployeesQuery(
    { all: true },
    { skip: !isOpen }
  );
  const { data: termsData, isLoading: loadingTerms } = useGetTermsQuery(
    { status: 'active' },
    { skip: !isOpen }
  );
  const [triggerGetClients] = useLazyGetClientsQuery();

  const { data: quotationDetailData, isLoading: loadingDetail } = useGetQuotationByIdQuery(quotation?._id, {
    skip: !isOpen || !isEdit || !quotation?._id,
  });

  const [createQuotationMutation, { isLoading: creating }] = useCreateQuotationMutation();
  const [updateQuotationMutation, { isLoading: updating }] = useUpdateQuotationMutation();
  const [addQuotationItemMutation] = useAddQuotationItemMutation();
  const [updateQuotationItemMutation] = useUpdateQuotationItemMutation();
  const [deleteQuotationItemMutation] = useDeleteQuotationItemMutation();

  const isSystemCode = (code) => {
    if (!code) return false;
    const u = String(code).toUpperCase();
    return u.startsWith('ITEM-WO-') || u.startsWith('ITEM-INV-') || u.startsWith('ITEM-OBOM-');
  };

  const requirements = useMemo(() => {
    return (requirementsData?.requirements && Array.isArray(requirementsData.requirements))
      ? requirementsData.requirements
      : (Array.isArray(requirementsData) ? requirementsData : []);
  }, [requirementsData]);

  const items = useMemo(() => {
    const list = (itemsData?.items && Array.isArray(itemsData.items))
      ? itemsData.items
      : (Array.isArray(itemsData?.data) ? itemsData.data : (Array.isArray(itemsData) ? itemsData : []));
    return list.filter((i) => !isSystemCode(i.itemCode));
  }, [itemsData]);

  const uoms = useMemo(() => {
    return (uomsData?.uoms && Array.isArray(uomsData.uoms))
      ? uomsData.uoms
      : (Array.isArray(uomsData?.data) ? uomsData.data : (Array.isArray(uomsData) ? uomsData : []));
  }, [uomsData]);

  const salesPersons = useMemo(() => {
    return (employeesData?.employees && Array.isArray(employeesData.employees))
      ? employeesData.employees
      : (Array.isArray(employeesData?.data) ? employeesData.data : (Array.isArray(employeesData) ? employeesData : []));
  }, [employeesData]);

  const { deliveryTermsList, paymentTermsList, leadTimeTermsList, transportModeTermsList } = useMemo(
    () => groupActiveTermsByType(termsData),
    [termsData]
  );

  const loading = loadingReqs || loadingItems || loadingUoms || loadingEmps || loadingTerms || (isEdit && loadingDetail);
  const [customSubmitting, setCustomSubmitting] = useState(false);
  const submitting = creating || updating || customSubmitting;

  // Initial Requirement Resolution
  const initialReqObj = typeof initialRequirement === 'object' ? initialRequirement : null;
  const initialReqId = initialReqObj?._id || (typeof initialRequirement === 'string' ? initialRequirement : '');
  const initialClientObj = typeof initialReqObj?.client === 'object' ? initialReqObj.client : null;
  const initialClientId = initialClientObj?._id || initialReqObj?.client || '';
  const initialClientName = initialClientObj?.companyName || '';
  const initialClientCode = initialClientObj?.clientCode || '';

  // Form Header Data
  const [formData, setFormData] = useState({
    client: initialClientId,
    clientName: initialClientName,
    clientCode: initialClientCode,
    requirement: initialReqId,
    quotationType: 'domestic',
    quotationCategory: 'product',
    attentionPerson: initialReqObj?.client?.contactPerson || '',
    salesPerson: initialReqObj?.salesPerson?._id || initialReqObj?.salesPerson || '',
    quotationDate: new Date().toISOString().split('T')[0],
    validTill: '',
    deadline: '',
    nextFollowUpDate: initialReqObj?.followUpDate ? new Date(initialReqObj.followUpDate).toISOString().split('T')[0] : '',
    currency: 'INR',
    pfAmount: 0,
    freightAmount: 0,
    discountRate: 0,
    taxName: 'GST',
    taxRate: 18,
    paymentTerms: '',
    deliveryTerms: '',
    leadTimeTerms: '',
    generalTerms: '',
    modeOfTransportTerm: '',
    modeOfTransportCode: '',
    modeOfTransportName: '',
    modeOfTransport: '',
    remarks: '',
  });

  // Line Items List
  const [lineItems, setLineItems] = useState([
    {
      item: '',
      itemCategory: '',
      description: '',
      quantity: 1,
      uom: '',
      unitPrice: 0,
      hsnCode: '',
      filterGrade: null,
      filterGradeName: '',
      filterGradeVariant: '',
      drawing: null,
      drawingSnapshot: null,
      remarks: '',
      guard: {
        hasGuard: false,
        material: 'SS304',
        sides: 'One side',
      },
    },
  ]);

  // Maps a single Requirement item to Quotation line item structure
  const mapReqItemToLineItem = (reqItem, idx, selectedReq, allItems = items, allUoms = uoms) => {
    const itemRef = reqItem.item || selectedReq?.item;
    const itemObj = (typeof itemRef === 'object' ? itemRef : allItems.find((i) => i._id === itemRef)) || null;

    const itemId = itemObj?._id || (typeof itemRef === 'string' ? itemRef : null) || '';
    const itemCatId = reqItem.itemCategory?._id || reqItem.itemCategory || itemObj?.itemCategory?._id || itemObj?.itemCategory || selectedReq?.itemCategory?._id || selectedReq?.itemCategory || '';
    const uomRef = reqItem.uom || selectedReq?.uom || itemObj?.salesUom || itemObj?.inventoryUom;
    const uomId = (typeof uomRef === 'object' ? uomRef?._id : uomRef) || allUoms[0]?._id || '';
    const hsnCode = reqItem.hsnCode || selectedReq?.hsnCode || itemObj?.hsnCode || '';

    let description = reqItem.description || '';
    if (!description) {
      if (itemObj) {
        description = itemObj.itemName;
      } else if (selectedReq?.type === 'service' && selectedReq?.serviceDescription) {
        description = selectedReq.serviceDescription;
      } else if (reqItem.constructionType) {
        description = `Item #${idx + 1} - ${reqItem.constructionType} Filter`;
      } else {
        description = `Item #${idx + 1} - Custom Air Filter Requirement`;
      }
    }

    const qty = reqItem.quantity !== null && reqItem.quantity !== undefined ? Number(reqItem.quantity) : (selectedReq?.quantity !== null && selectedReq?.quantity !== undefined ? Number(selectedReq.quantity) : 1);
    const dims = reqItem.dimensions || selectedReq?.dimensions || {};
    const specs = Array.isArray(reqItem.specifications) && reqItem.specifications.length > 0 ? reqItem.specifications : (Array.isArray(selectedReq?.specifications) ? selectedReq.specifications : []);
    const flangeDesignId = reqItem.flangeDesign?._id || reqItem.flangeDesign || selectedReq?.flangeDesign?._id || selectedReq?.flangeDesign || null;
    const constructionTypeVal = reqItem.constructionType || selectedReq?.constructionType || 'FLANGE';

    // Detailed Technical Snapshot in remarks
    let remarksText = reqItem.remarks || selectedReq?.remarks || '';
    if (itemObj?.filterGrade) {
      const fg = typeof itemObj.filterGrade === 'object' ? itemObj.filterGrade : null;
      const fgName = fg ? fg.filterGrade : itemObj.filterGrade;
      const eurovent = fg?.eurovent || '';
      const iso = fg?.iso || '';
      const fgStr = [fgName ? `Grade: ${fgName}` : '', eurovent ? `EU: ${eurovent}` : '', iso ? `ISO: ${iso}` : ''].filter(Boolean).join(' / ');
      if (fgStr && !remarksText.includes('Grade:')) {
        remarksText = remarksText ? `${fgStr} | ${remarksText}` : fgStr;
      }
    }

    const isFlange = constructionTypeVal === 'FLANGE';
    const bw = Number(dims.bodyWidth || dims.width) || 0;
    const bh = Number(dims.bodyHeight || dims.height) || 0;
    const bd = Number(dims.depth || dims.length) || 0;
    const ofw = isFlange ? (Number(dims.overallFlangeWidth || dims.flangeWidth) || (bw > 0 ? bw + 60 : undefined)) : undefined;
    const ofh = isFlange ? (Number(dims.overallFlangeHeight || dims.flangeHeight) || (bh > 0 ? bh + 60 : undefined)) : undefined;
    const fpm = Number(dims.faceVelocity || 500);

    let computedCfm = dims.cfm;
    const cfmOuterW = isFlange ? (ofw || bw) : (Number(dims.outerWidth) || bw);
    const cfmOuterH = isFlange ? (ofh || bh) : (Number(dims.outerLength) || bh);
    const recalculated = calculateOuterFilterCfm(cfmOuterW, cfmOuterH, fpm, dims.unit || 'mm');
    if (recalculated !== null) {
      computedCfm = recalculated;
    }

    const cleanDims = {
      ...dims,
      constructionType: constructionTypeVal,
      bodyWidth: bw || undefined,
      bodyHeight: bh || undefined,
      depth: bd || undefined,
      width: bw || dims.width,
      height: bh || dims.height,
      length: bd || dims.length,
      overallFlangeWidth: ofw,
      overallFlangeHeight: ofh,
      overallFlangeDepth: isFlange ? bd : undefined,
      flangeWidth: ofw,
      flangeHeight: ofh,
      flangeDepth: isFlange ? bd : undefined,
      faceVelocity: fpm,
      cfm: computedCfm,
    };

    if (isFlange && bw && bh && bd) {
      const dimStr = `BOX: ${bw}×${bh}×${bd} mm | Flange: ${ofw}×${ofh}×${bd} mm`;
      if (!remarksText.includes('BOX:')) {
        remarksText = remarksText ? `${remarksText} (${dimStr})` : dimStr;
      }
    } else if (bw && bh && bd) {
      const dimStr = `BOX: ${bw}×${bh}×${bd} mm`;
      if (!remarksText.includes('BOX:')) {
        remarksText = remarksText ? `${remarksText} (${dimStr})` : dimStr;
      }
    } else if (dims && (dims.length || dims.width || dims.outerDiameter)) {
      const dimStr = (dims.length || dims.width)
        ? `Dim: ${dims.length || '—'}×${dims.width || '—'}${dims.height ? `×${dims.height}` : ''} ${dims.unit || 'mm'}`
        : `OD: ${dims.outerDiameter || '—'} ID: ${dims.innerDiameter || '—'} H: ${dims.height || '—'} ${dims.unit || 'mm'}`;
      if (!remarksText.includes('Dim:') && !remarksText.includes('OD:')) {
        remarksText = remarksText ? `${remarksText} (${dimStr})` : dimStr;
      }
    }

    const filterGradeRef = reqItem.filterGrade || itemObj?.filterGrade || selectedReq?.filterGrade || null;
    const filterGradeId = typeof filterGradeRef === 'object' ? filterGradeRef?._id : filterGradeRef;
    const filterGradeName = typeof filterGradeRef === 'object' ? filterGradeRef?.filterGrade : '';
    const filterGradeVariant = reqItem.filterGradeVariant || reqItem.dimensions?.filterGradeVariant || itemObj?.gradeVariant?.variantId || itemObj?.filterGradeVariant || '';

    return {
      item: itemId,
      itemCategory: itemCatId,
      description: description,
      quantity: qty,
      uom: uomId,
      unitPrice: 0,
      hsnCode: hsnCode,
      filterGrade: filterGradeId || null,
      filterGradeName: filterGradeName,
      filterGradeVariant,
      drawing: reqItem.drawing?._id || reqItem.drawing || itemObj?.drawing?._id || itemObj?.drawing || null,
      drawingSnapshot: reqItem.drawingSnapshot || itemObj?.drawingSnapshot || null,
      constructionType: constructionTypeVal,
      holeCount: isFlange ? (reqItem.holeCount || selectedReq?.holeCount || null) : null,
      flangeHoleConfig: isFlange ? (reqItem.flangeHoleConfig || selectedReq?.flangeHoleConfig || (reqItem.holeCount ? `${reqItem.holeCount} Holes` : null)) : null,
      flangeDesign: flangeDesignId,
      flangeDesignSnapshot: reqItem.flangeDesignSnapshot || selectedReq?.flangeDesignSnapshot || null,
      dimensions: cleanDims,
      specifications: specs,
      faceVelocity: fpm,
      remarks: remarksText,
      guard: (reqItem.guard || reqItem.dimensions?.guard) ? {
        hasGuard: Boolean(reqItem.guard?.hasGuard ?? reqItem.dimensions?.guard?.hasGuard),
        material: reqItem.guard?.material || reqItem.dimensions?.guard?.material || 'SS304',
        sides: reqItem.guard?.sides || reqItem.dimensions?.guard?.sides || 'One side',
      } : {
        hasGuard: false,
        material: 'SS304',
        sides: 'One side',
      },
    };
  };

  // Robust Enquiry Line Item Auto-Population Handler
  const populateLineItemsFromRequirement = (selectedReq, allItems = items, allUoms = uoms) => {
    if (!selectedReq) return;

    const reqClient = selectedReq.client;
    const reqClientObj = typeof reqClient === 'object' && reqClient !== null ? reqClient : null;
    const clientId = reqClientObj?._id || (typeof reqClient === 'string' ? reqClient : '');
    const clientName = reqClientObj?.companyName || '';
    const clientCode = reqClientObj?.clientCode || '';
    const salesPersonId = typeof selectedReq.salesPerson === 'object' ? selectedReq.salesPerson?._id : selectedReq.salesPerson;

    setFormData((prev) => ({
      ...prev,
      client: clientId || prev.client,
      clientName: clientName || prev.clientName,
      clientCode: clientCode || prev.clientCode,
      requirement: selectedReq._id || prev.requirement,
      salesPerson: salesPersonId || prev.salesPerson,
      attentionPerson: reqClientObj?.contactPerson || prev.attentionPerson,
      deadline: selectedReq.deadline ? new Date(selectedReq.deadline).toISOString().split('T')[0] : (selectedReq.targetDate ? new Date(selectedReq.targetDate).toISOString().split('T')[0] : prev.deadline),
      nextFollowUpDate: selectedReq.followUpDate ? new Date(selectedReq.followUpDate).toISOString().split('T')[0] : prev.nextFollowUpDate,
    }));

    const reqItemsList = (Array.isArray(selectedReq.items) && selectedReq.items.length > 0)
      ? selectedReq.items
      : [selectedReq]; // Fallback to single top-level fields for legacy data

    const mappedLineItems = reqItemsList.map((reqItem, idx) => mapReqItemToLineItem(reqItem, idx, selectedReq, allItems, allUoms));
    setLineItems(mappedLineItems);
  };

  const linkedReq = useMemo(() => {
    if (!quotationDetailData?.quotation?.requirement) return null;
    const reqObj = quotationDetailData.quotation.requirement;
    if (typeof reqObj === 'object' && reqObj._id) return reqObj;
    return requirements.find((r) => r._id === reqObj) || null;
  }, [quotationDetailData, requirements]);

  const missingReqItemsCount = useMemo(() => {
    if (!isEdit || !linkedReq || !Array.isArray(linkedReq.items)) return 0;
    return Math.max(0, linkedReq.items.length - lineItems.length);
  }, [isEdit, linkedReq, lineItems.length]);

  const handleSyncMissingRequirementItems = () => {
    if (!linkedReq || !Array.isArray(linkedReq.items)) return;
    const startIndex = lineItems.length;
    const newReqItems = linkedReq.items.slice(startIndex);
    if (newReqItems.length === 0) return;

    const newlyMapped = newReqItems.map((reqItem, offsetIdx) =>
      mapReqItemToLineItem(reqItem, startIndex + offsetIdx, linkedReq, items, uoms)
    );
    setLineItems((prev) => [...prev, ...newlyMapped]);
  };

  // Populate Edit Data or Default Terms
  useEffect(() => {
    if (!isOpen) return;

    if (isEdit && quotationDetailData?.quotation) {
      const q = quotationDetailData.quotation;
      if (Array.isArray(quotationDetailData.items) && quotationDetailData.items.length > 0) {
        setInitialItemIds(quotationDetailData.items.map((it) => it._id));
        const loadedLineItems = quotationDetailData.items.map((it) => ({
          _id: it._id,
          item: it.item?._id || it.item || '',
          itemCategory: it.itemCategory?._id || it.itemCategory || '',
          description: it.description || '',
          quantity: it.quantity || 1,
          uom: it.uom?._id || it.uom || '',
          unitPrice: it.unitPrice || 0,
          hsnCode: it.hsnCode || '',
          constructionType: it.constructionType || 'FLANGE',
          flangeDesign: it.flangeDesign?._id || it.flangeDesign || null,
          flangeDesignSnapshot: it.flangeDesignSnapshot || null,
          filterGrade: it.filterGrade?._id || it.filterGrade || it.item?.filterGrade?._id || it.item?.filterGrade || null,
          filterGradeName: it.filterGrade?.filterGrade || it.item?.filterGrade?.filterGrade || it.drawingSnapshot?.filterGradeName || '',
          filterGradeVariant: it.filterGradeVariant || it.item?.gradeVariant?.variantId || it.item?.filterGradeVariant || '',
          drawing: it.drawing?._id || it.drawing || null,
          drawingSnapshot: it.drawingSnapshot || null,
          dimensions: it.dimensions || {},
          specifications: it.specifications || [],
          faceVelocity: it.dimensions?.faceVelocity || '',
          remarks: it.remarks || '',
          guard: (it.guard || it.dimensions?.guard) ? {
            hasGuard: Boolean(it.guard?.hasGuard ?? it.dimensions?.guard?.hasGuard ?? it.guard?.enabled ?? it.dimensions?.guard?.enabled),
            material: it.guard?.material || it.dimensions?.guard?.material || 'SS304',
            sides: it.guard?.sides || it.dimensions?.guard?.sides || 'One side',
          } : {
            hasGuard: false,
            material: 'SS304',
            sides: 'One side',
          },
        }));
        let mergedLineItems = [...loadedLineItems];
        const reqObj = q.requirement;
        const linkedReqDoc = typeof reqObj === 'object' && reqObj?._id ? reqObj : requirements.find((r) => r._id === reqObj);
        if (linkedReqDoc && Array.isArray(linkedReqDoc.items) && linkedReqDoc.items.length > loadedLineItems.length) {
          const newReqItems = linkedReqDoc.items.slice(loadedLineItems.length);
          const newlyMapped = newReqItems.map((reqItem, offsetIdx) =>
            mapReqItemToLineItem(reqItem, loadedLineItems.length + offsetIdx, linkedReqDoc, items, uoms)
          );
          mergedLineItems = [...loadedLineItems, ...newlyMapped];
        }
        setLineItems(mergedLineItems);

        const loadedSubtotal = loadedLineItems.reduce(
          (sum, it) => sum + (Number(it.quantity) || 0) * (Number(it.unitPrice) || 0),
          0
        );
        const qDiscountAmount = q.discountAmount || 0;
        const calcRate =
          loadedSubtotal > 0 && qDiscountAmount > 0
            ? Number(((qDiscountAmount / loadedSubtotal) * 100).toFixed(2))
            : 0;

        setFormData({
          client: q.client?._id || q.client || '',
          clientName: q.client?.companyName || '',
          clientCode: q.client?.clientCode || '',
          requirement: q.requirement?._id || q.requirement || '',
          quotationType: q.quotationType || 'domestic',
          quotationCategory: q.quotationCategory || 'product',
          attentionPerson: q.attentionPerson || '',
          salesPerson: q.salesPerson?._id || q.salesPerson || '',
          quotationDate: q.quotationDate ? new Date(q.quotationDate).toISOString().split('T')[0] : '',
          validTill: q.validTill ? new Date(q.validTill).toISOString().split('T')[0] : '',
          deadline: (q.deadline || q.validTill) ? new Date(q.deadline || q.validTill).toISOString().split('T')[0] : '',
          nextFollowUpDate: (q.nextFollowUpDate || q.requirement?.followUpDate) ? new Date(q.nextFollowUpDate || q.requirement?.followUpDate).toISOString().split('T')[0] : '',
          currency: resolveQuotationCurrency(q).code,
          pfAmount: q.pfAmount || 0,
          freightAmount: q.freightAmount || 0,
          discountRate: calcRate,
          taxName: q.taxName || 'GST',
          taxRate: q.taxRate || 0,
          paymentTerms: q.paymentTerms || '',
          deliveryTerms: q.deliveryTerms || '',
          leadTimeTerms: q.leadTimeTerms || '',
          generalTerms: q.generalTerms || '',
          modeOfTransportTerm: q.modeOfTransportTerm?._id || (typeof q.modeOfTransportTerm === 'string' ? q.modeOfTransportTerm : '') || '',
          modeOfTransportCode: q.modeOfTransportCode || q.modeOfTransportTerm?.termCode || q.modeOfTransport || '',
          modeOfTransportName: q.modeOfTransportName || q.modeOfTransportTerm?.termName || '',
          modeOfTransport: q.modeOfTransportCode || q.modeOfTransportTerm?.termCode || q.modeOfTransport || '',
          remarks: q.remarks || '',
        });
      } else {
        setFormData({
          client: q.client?._id || q.client || '',
          clientName: q.client?.companyName || '',
          clientCode: q.client?.clientCode || '',
          requirement: q.requirement?._id || q.requirement || '',
          quotationType: q.quotationType || 'domestic',
          quotationCategory: q.quotationCategory || 'product',
          attentionPerson: q.attentionPerson || '',
          salesPerson: q.salesPerson?._id || q.salesPerson || '',
          quotationDate: q.quotationDate ? new Date(q.quotationDate).toISOString().split('T')[0] : '',
          validTill: q.validTill ? new Date(q.validTill).toISOString().split('T')[0] : '',
          deadline: (q.deadline || q.validTill) ? new Date(q.deadline || q.validTill).toISOString().split('T')[0] : '',
          nextFollowUpDate: (q.nextFollowUpDate || q.requirement?.followUpDate) ? new Date(q.nextFollowUpDate || q.requirement?.followUpDate).toISOString().split('T')[0] : '',
          currency: resolveQuotationCurrency(q).code,
          pfAmount: q.pfAmount || 0,
          freightAmount: q.freightAmount || 0,
          discountRate: 0,
          taxName: q.taxName || 'GST',
          taxRate: q.taxRate || 0,
          paymentTerms: q.paymentTerms || '',
          deliveryTerms: q.deliveryTerms || '',
          leadTimeTerms: q.leadTimeTerms || '',
          generalTerms: q.generalTerms || '',
          modeOfTransportTerm: q.modeOfTransportTerm?._id || (typeof q.modeOfTransportTerm === 'string' ? q.modeOfTransportTerm : '') || '',
          modeOfTransportCode: q.modeOfTransportCode || q.modeOfTransportTerm?.termCode || q.modeOfTransport || '',
          modeOfTransportName: q.modeOfTransportName || q.modeOfTransportTerm?.termName || '',
          modeOfTransport: q.modeOfTransportCode || q.modeOfTransportTerm?.termCode || q.modeOfTransport || '',
          remarks: q.remarks || '',
        });
      }
    } else if (!isEdit) {
      // If creating a new quotation with a pre-selected requirement or initialRequirement
      const targetReqId = initialReqId || formData.requirement;
      const matchedReq = initialReqObj || requirements.find((r) => r._id === targetReqId);
      if (matchedReq) {
        populateLineItemsFromRequirement(matchedReq, items, uoms);
      }

      // Automatically default terms from Terms Master if creating a new quotation
      setFormData((prev) => ({
        ...prev,
        paymentTerms: prev.paymentTerms || formatMasterTermValue(paymentTermsList[0]),
        deliveryTerms: prev.deliveryTerms || formatMasterTermValue(deliveryTermsList[0]),
        leadTimeTerms: prev.leadTimeTerms || formatMasterTermValue(leadTimeTermsList[0]),
      }));
    }
  }, [isOpen, isEdit, quotationDetailData, requirements, items, uoms, paymentTermsList, deliveryTermsList, leadTimeTermsList]);

  // Client Selection Async Handler
  const loadClientOptions = async (inputValue) => {
    try {
      const res = await triggerGetClients({
        search: inputValue,
        limit: 15,
        status: 'active',
        approvalStatus: 'APPROVED',
      }).unwrap();
      const clientList = res?.clients || res?.data || (Array.isArray(res) ? res : []);
      return clientList.map((c) => ({
        value: c._id,
        label: c.companyName,
        secondaryLabel: c.clientCode,
        contactPerson: c.contactPerson,
      }));
    } catch {
      return [];
    }
  };

  const handleClientChange = (e, selectedOption) => {
    const clientId = e?.target?.value || '';
    const clientName = selectedOption?.label || '';
    const clientCode = selectedOption?.secondaryLabel || '';
    const contactPerson = selectedOption?.contactPerson || '';

    if (!clientId) {
      setFormData((prev) => ({
        ...prev,
        client: '',
        clientName: '',
        clientCode: '',
        requirement: '',
      }));
      setError('');
      return;
    }

    // If a requirement was already selected, verify if it belongs to this newly selected client
    if (formData.requirement) {
      const currentReq = requirements.find((r) => r._id === formData.requirement);
      const reqClientId = typeof currentReq?.client === 'object' ? currentReq?.client?._id : currentReq?.client;
      if (reqClientId && String(reqClientId) !== String(clientId)) {
        // Requirement belongs to a different client; reset requirement & prompt user
        setFormData((prev) => ({
          ...prev,
          client: clientId,
          clientName: clientName,
          clientCode: clientCode,
          requirement: '',
          attentionPerson: contactPerson || prev.attentionPerson,
        }));
        setLineItems([
          {
            item: '',
            itemCategory: '',
            description: '',
            quantity: 1,
            uom: '',
            unitPrice: 0,
            hsnCode: '',
            filterGrade: null,
            filterGradeName: '',
            drawing: null,
            drawingSnapshot: null,
            remarks: '',
            guard: {
              hasGuard: false,
              material: 'SS304',
              sides: 'One side',
            },
          },
        ]);
        setError(`Previous enquiry reference belonged to a different customer and was deselected. Please select an enquiry for ${clientName || 'the selected customer'}.`);
        return;
      }
    }

    setError('');
    setFormData((prev) => ({
      ...prev,
      client: clientId,
      clientName: clientName,
      clientCode: clientCode,
      attentionPerson: contactPerson || prev.attentionPerson,
    }));
  };

  // Filter available requirements for selected client
  const selectedRequirementObj = useMemo(() => {
    return requirements.find((r) => r._id === formData.requirement) || initialReqObj;
  }, [requirements, formData.requirement, initialReqObj]);

  const isRequirementAlreadyQuoted = useMemo(() => {
    if (isEdit) return false;
    return Boolean(selectedRequirementObj?.linkedQuotation);
  }, [isEdit, selectedRequirementObj]);

  useEffect(() => {
    if (isOpen && !isEdit && initialReqObj?.linkedQuotation) {
      setError("A quotation has already been generated for this enquiry. Please use the Amend Quotation option to make changes.");
    }
  }, [isOpen, isEdit, initialReqObj]);

  const availableRequirements = useMemo(() => {
    if (!formData.client) return requirements;
    return requirements.filter((r) => {
      const clientId = typeof r.client === 'object' ? r.client?._id : r.client;
      return String(clientId) === String(formData.client);
    });
  }, [requirements, formData.client]);

  // Handle Requirement Selection from dropdown: automatically fetch and select linked Party / Customer
  const handleRequirementChange = (reqId) => {
    if (!reqId) {
      setFormData((prev) => ({
        ...prev,
        requirement: '',
      }));
      setError('');
      return;
    }

    const targetReq = requirements.find((r) => r._id === reqId);
    if (!targetReq) {
      setFormData((prev) => ({ ...prev, requirement: reqId }));
      return;
    }

    if (!isEdit && targetReq?.linkedQuotation) {
      setError("A quotation has already been generated for this enquiry. Please use the Amend Quotation option to make changes.");
    } else {
      setError('');
    }

    const reqClient = targetReq.client;
    const reqClientObj = typeof reqClient === 'object' && reqClient !== null ? reqClient : null;
    const reqClientId = reqClientObj?._id || (typeof reqClient === 'string' ? reqClient : '');
    const reqClientName = reqClientObj?.companyName || '';
    const reqClientCode = reqClientObj?.clientCode || '';
    const reqContact = reqClientObj?.contactPerson || '';

    if (!reqClientId) {
      setError("The selected Enquiry/Requirement has no associated Party/Customer. Please assign a customer to the enquiry before creating a quotation.");
      setFormData((prev) => ({
        ...prev,
        requirement: reqId,
        client: '',
        clientName: '',
        clientCode: '',
      }));
      return;
    }

    setFormData((prev) => ({
      ...prev,
      requirement: reqId,
      client: reqClientId,
      clientName: reqClientName,
      clientCode: reqClientCode,
      attentionPerson: reqContact || prev.attentionPerson,
      deadline: targetReq.deadline ? new Date(targetReq.deadline).toISOString().split('T')[0] : (targetReq.targetDate ? new Date(targetReq.targetDate).toISOString().split('T')[0] : prev.deadline),
      nextFollowUpDate: targetReq.followUpDate ? new Date(targetReq.followUpDate).toISOString().split('T')[0] : prev.nextFollowUpDate,
      salesPerson: (typeof targetReq.salesPerson === 'object' ? targetReq.salesPerson?._id : targetReq.salesPerson) || prev.salesPerson,
    }));

    if (reqClientId && !reqClientName) {
      triggerGetClients({ limit: 100, status: 'all' })
        .unwrap()
        .then((res) => {
          const list = res?.clients || res?.data || (Array.isArray(res) ? res : []);
          const match = list.find((c) => c._id === reqClientId);
          if (match) {
            setFormData((prev) => ({
              ...prev,
              clientName: match.companyName,
              clientCode: match.clientCode,
              attentionPerson: prev.attentionPerson || match.contactPerson || '',
            }));
          }
        })
        .catch(() => {});
    }

    populateLineItemsFromRequirement(targetReq, items, uoms);
  };

  // Ensure clientName and clientCode are populated whenever client is set
  useEffect(() => {
    if (!isOpen) return;

    if (formData.client && !formData.clientName) {
      const reqWithClient = requirements.find((r) => {
        const cId = typeof r.client === 'object' ? r.client?._id : r.client;
        return cId === formData.client && typeof r.client === 'object' && r.client?.companyName;
      });

      if (reqWithClient && reqWithClient.client) {
        setFormData((prev) => ({
          ...prev,
          clientName: reqWithClient.client.companyName,
          clientCode: reqWithClient.client.clientCode || prev.clientCode,
          attentionPerson: prev.attentionPerson || reqWithClient.client.contactPerson || '',
        }));
      } else {
        triggerGetClients({ limit: 100, status: 'all' })
          .unwrap()
          .then((res) => {
            const list = res?.clients || res?.data || (Array.isArray(res) ? res : []);
            const match = list.find((c) => c._id === formData.client);
            if (match) {
              setFormData((prev) => ({
                ...prev,
                clientName: match.companyName,
                clientCode: match.clientCode,
                attentionPerson: prev.attentionPerson || match.contactPerson || '',
              }));
            }
          })
          .catch(() => {});
      }
    }
  }, [isOpen, formData.client, formData.clientName, requirements, triggerGetClients]);

  // Line Item Handlers
  const handleItemSelect = (index, itemId) => {
    const targetItem = items.find((i) => i._id === itemId);
    const fgRef = targetItem?.filterGrade;
    const fgId = typeof fgRef === 'object' ? fgRef?._id : fgRef;
    const fgName = typeof fgRef === 'object' ? fgRef?.filterGrade : '';
    const resolvedVariant = targetItem?.gradeVariant?.variantId || targetItem?.filterGradeVariant || '';
    const resolvedConstruction = targetItem?.constructionType || targetItem?.filterType || '';
    setLineItems((prev) => {
      const next = [...prev];
      next[index] = {
        ...next[index],
        item: itemId,
        filterGrade: fgId || null,
        filterGradeName: fgName,
        filterGradeVariant: resolvedVariant,
        ...(resolvedConstruction ? { constructionType: resolvedConstruction.toUpperCase() } : {}),
        drawing: targetItem?.drawing?._id || targetItem?.drawing || null,
        drawingSnapshot: targetItem?.drawingSnapshot || null,
        itemCategory: targetItem ? targetItem.itemCategory?._id || targetItem.itemCategory : '',
        description: targetItem ? targetItem.itemName : next[index].description,
        uom: targetItem ? targetItem.inventoryUom?._id || targetItem.inventoryUom : next[index].uom,
        hsnCode: targetItem?.hsnCode ? targetItem.hsnCode : next[index].hsnCode,
      };
      return next;
    });
  };

  const sanitizeNumberInput = (val) => {
    if (val === null || val === undefined) return '';
    let str = String(val).trim();
    if (str.includes(',')) {
      str = str.replace(/,/g, '');
    }
    if (str.length > 1 && str.startsWith('0') && !str.startsWith('0.')) {
      const cleaned = str.replace(/^0+/, '');
      return cleaned === '' ? '0' : cleaned;
    }
    return str;
  };

  const calculateLineCFM = (line) => {
    const dims = line.dimensions || {};
    const { outerWidth, outerHeight } = resolveOuterFilterSize(dims, line.constructionType);
    let w = outerWidth || 0;
    let h = outerHeight || 0;
    const unit = dims.unit || 'mm';

    if (!w || !h) {
      const text = `${line.description || ''} ${line.remarks || ''}`;
      const m = text.match(/(\d+(?:\.\d+)?)\s*[*×x]\s*(\d+(?:\.\d+)?)/i);
      if (m) {
        w = w || Number(m[1]);
        h = h || Number(m[2]);
      }
    }

    const fpm = Number(line.faceVelocity || dims.faceVelocity) || 0;
    return calculateOuterFilterCfm(w, h, fpm, unit) || 0;
  };

  const handleFaceVelocityChange = (index, value) => {
    setLineItems((prev) => {
      const next = [...prev];
      const sanitizedFpm = sanitizeNumberInput(value);
      const updatedLine = {
        ...next[index],
        faceVelocity: sanitizedFpm,
        dimensions: {
          ...(next[index].dimensions || {}),
          faceVelocity: sanitizedFpm,
        },
      };
      const calculatedCfm = calculateLineCFM(updatedLine);
      updatedLine.dimensions.cfm = calculatedCfm;
      updatedLine.dimensions.capacity = calculatedCfm;
      next[index] = updatedLine;
      return next;
    });
  };

  const handleLineItemChange = (index, field, value) => {
    setLineItems((prev) => {
      const next = [...prev];
      let cleanVal = value;
      if (field === 'unitPrice' || field === 'quantity') {
        cleanVal = sanitizeNumberInput(value);
      }
      const updatedLine = { ...next[index], [field]: cleanVal };
      const calculatedCfm = calculateLineCFM(updatedLine);
      if (calculatedCfm > 0) {
        updatedLine.dimensions = {
          ...(updatedLine.dimensions || {}),
          cfm: calculatedCfm,
          capacity: calculatedCfm,
        };
      }
      next[index] = updatedLine;
      return next;
    });
  };

  const handleAddLineItem = () => {
    setLineItems((prev) => [
      ...prev,
      {
        item: '',
        itemCategory: '',
        description: '',
        quantity: 1,
        uom: uoms[0]?._id || '',
        unitPrice: 0,
        hsnCode: '',
        remarks: '',
        guard: {
          hasGuard: false,
          material: 'SS304',
          sides: 'One side',
        },
      },
    ]);
  };

  const handleGuardToggle = (index, hasGuard) => {
    setLineItems((prev) => {
      const next = [...prev];
      const currentGuard = next[index].guard || {};
      next[index] = {
        ...next[index],
        guard: {
          hasGuard: Boolean(hasGuard),
          material: currentGuard.material || 'SS304',
          sides: currentGuard.sides || 'One side',
        },
      };
      return next;
    });
  };

  const handleGuardChange = (index, field, value) => {
    setLineItems((prev) => {
      const next = [...prev];
      const currentGuard = next[index].guard || { hasGuard: true, material: 'SS304', sides: 'One side' };
      next[index] = {
        ...next[index],
        guard: {
          ...currentGuard,
          hasGuard: true,
          [field]: value,
        },
      };
      return next;
    });
  };

  const handleRemoveLineItem = (index) => {
    if (lineItems.length === 1) {
      alert('Quotation must contain at least 1 line item.');
      return;
    }
    setLineItems((prev) => prev.filter((_, i) => i !== index));
  };

  // Dynamic Commercial Totals Calculation
  const totals = React.useMemo(() => {
    const subtotal = lineItems.reduce((sum, item) => {
      const q = Number(item.quantity) || 0;
      const p = Number(item.unitPrice) || 0;
      return sum + q * p;
    }, 0);

    const dRate = Number(formData.discountRate) || 0;
    const discountRate = Math.min(100, Math.max(0, dRate));
    const discountAmount = subtotal > 0 && discountRate > 0 ? (subtotal * discountRate) / 100 : 0;

    const pf = Number(formData.pfAmount) || 0;
    const freight = Number(formData.freightAmount) || 0;
    const tRate = Number(formData.taxRate) || 0;

    const taxableAmount = Math.max(0, subtotal - discountAmount + pf + freight);
    const taxAmount = tRate > 0 ? (taxableAmount * tRate) / 100 : 0;
    const grandTotal = Math.max(0, taxableAmount + taxAmount);

    return { subtotal, discountRate, discountAmount, taxableAmount, taxAmount, grandTotal };
  }, [lineItems, formData.pfAmount, formData.freightAmount, formData.discountRate, formData.taxRate]);

  // Form Submit Handler
  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    // Field Validations
    if (!formData.client) {
      setError('Please select a Party / Client');
      return;
    }
    if (!formData.requirement) {
      setError('Please select a Requirement reference');
      return;
    }
    if (!isEdit && isRequirementAlreadyQuoted) {
      setError("A quotation has already been generated for this enquiry. Please use the Amend Quotation option to make changes.");
      return;
    }

    if (lineItems.length === 0) {
      setError('At least 1 line item is required');
      return;
    }

    for (let i = 0; i < lineItems.length; i++) {
      const it = lineItems[i];
      if (!it.uom) {
        setError(`Line item #${i + 1}: UOM is required`);
        return;
      }
      if (!it.description.trim()) {
        setError(`Line item #${i + 1}: Description is required`);
        return;
      }
      if (Number(it.quantity) <= 0) {
        setError(`Line item #${i + 1}: Quantity must be greater than 0`);
        return;
      }
      if (Number(it.unitPrice) < 0) {
        setError(`Line item #${i + 1}: Unit price cannot be negative`);
        return;
      }
    }

    setCustomSubmitting(true);
    try {
      const lineItemsPayload = lineItems.map((item) => ({
        _id: item._id || undefined,
        item: item.item || null,
        itemCategory: item.itemCategory || null,
        description: item.description,
        quantity: Number(item.quantity),
        uom: item.uom,
        unitPrice: Number(item.unitPrice),
        hsnCode: item.hsnCode,
        constructionType: item.constructionType || 'FLANGE',
        flangeDesign: item.flangeDesign || null,
        flangeDesignSnapshot: item.flangeDesignSnapshot || null,
        filterGrade: item.filterGrade || null,
        filterGradeVariant: item.filterGradeVariant || '',
        drawing: item.drawing || null,
        drawingSnapshot: item.drawingSnapshot || null,
        dimensions: {
          ...(item.dimensions || {}),
          guard: item.guard && item.guard.hasGuard ? {
            hasGuard: true,
            material: item.guard.material || 'SS304',
            sides: item.guard.sides || 'One side',
          } : undefined,
        },
        guard: item.guard && item.guard.hasGuard ? {
          hasGuard: true,
          material: item.guard.material || 'SS304',
          sides: item.guard.sides || 'One side',
        } : { hasGuard: false, material: null, sides: null },
        specifications: item.specifications || [],
        remarks: item.remarks || '',
      }));

      const isExportPayload = String(formData.quotationType || '').trim().toLowerCase() === 'export';
      const headerPayload = {
        client: formData.client,
        requirement: formData.requirement,
        quotationType: formData.quotationType,
        quotationCategory: formData.quotationCategory,
        attentionPerson: formData.attentionPerson,
        salesPerson: formData.salesPerson || null,
        quotationDate: formData.quotationDate,
        validTill: formData.validTill || null,
        deadline: formData.deadline || null,
        nextFollowUpDate: formData.nextFollowUpDate || null,
        currency: resolveQuotationCurrency(formData.quotationType, formData.currency).code,
        pfAmount: Number(formData.pfAmount) || 0,
        freightAmount: Number(formData.freightAmount) || 0,
        discountAmount: Number(totals.discountAmount) || 0,
        taxName: formData.taxName,
        taxRate: Number(formData.taxRate) || 0,
        paymentTerms: formData.paymentTerms,
        deliveryTerms: formData.deliveryTerms,
        leadTimeTerms: formData.leadTimeTerms,
        generalTerms: formData.generalTerms,
        ...(isExportPayload
          ? {
              modeOfTransportTerm: formData.modeOfTransportTerm || null,
              modeOfTransportCode: formData.modeOfTransportCode || '',
              modeOfTransportName: formData.modeOfTransportName || '',
              modeOfTransport: formData.modeOfTransportCode || formData.modeOfTransport || '',
            }
          : {}),
        remarks: formData.remarks,
        items: lineItemsPayload,
      };

      let savedQuotationId;

      if (isEdit) {
        savedQuotationId = quotation._id;
        await updateQuotationMutation({ id: savedQuotationId, data: headerPayload }).unwrap();

        // Delete items that were removed in the UI form
        const currentFormIds = new Set(
          lineItemsPayload.filter((it) => it._id).map((it) => String(it._id))
        );
        for (const oldId of initialItemIds) {
          if (!currentFormIds.has(String(oldId))) {
            await deleteQuotationItemMutation({ id: savedQuotationId, itemId: oldId }).catch((err) =>
              console.error('Failed to delete quotation item:', err)
            );
          }
        }

        // Update existing items or add new items
        for (const item of lineItemsPayload) {
          if (item._id) {
            await updateQuotationItemMutation({ id: savedQuotationId, itemId: item._id, data: item }).unwrap();
          } else {
            await addQuotationItemMutation({ id: savedQuotationId, data: item }).unwrap();
          }
        }
      } else {
        // Create Header and Line Items atomically
        const createRes = await createQuotationMutation(headerPayload).unwrap();
        if (!createRes.success && !createRes.quotation && !createRes._id) {
          throw new Error(createRes.message || 'Failed to create quotation header');
        }
      }

      onSuccess();
    } catch (err) {
      console.error('Failed to save Quotation:', err);
      setError(err?.data?.message || err.message || 'Failed to save quotation');
    } finally {
      setCustomSubmitting(false);
    }
  };

  const isExportQuotation = String(formData.quotationType || '').trim().toLowerCase() === 'export';
  const currencySymbol = resolveQuotationCurrency(formData.quotationType, formData.currency).symbol;
  const { options: transportModeOptions, selectedValue: selectedTransportValue } = buildTransportModeOptions(
    transportModeTermsList,
    formData
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEdit ? `Edit Quotation (${quotation?.quotationNo})` : 'Create New Quotation'}
      maxWidth="900px"
    >
      {loading ? (
        <div className="text-center p-10">Loading quotation form data...</div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-6">
          {error && <Alert type="error" message={error} onClose={() => setError('')} />}

          {/* Section 1: Header Information */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs space-y-4">
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider border-b border-slate-100 pb-2">
              1. Commercial & Party Header Information
            </h4>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="form-label">Party / Customer *</label>
                <AsyncSelect
                  value={formData.client}
                  onChange={handleClientChange}
                  loadOptions={loadClientOptions}
                  initialLabel={formData.clientName}
                  initialSecondaryLabel={formData.clientCode}
                  placeholder="Search and select party..."
                  required
                />
              </div>

              <div>
                <label className="form-label">Requirement Reference *</label>
                <Select
                  value={formData.requirement}
                  onChange={(e) => handleRequirementChange(e.target.value)}
                  required
                >
                  <option value="">
                    {availableRequirements.length > 0 ? 'Select Requirement Reference' : 'No Enquiries Available'}
                  </option>
                  {availableRequirements.map((r) => {
                    const clientName = typeof r.client === 'object' ? r.client?.companyName : '';
                    const alreadyQuoted = !isEdit && Boolean(r.linkedQuotation);
                    return (
                      <option key={r._id} value={r._id} disabled={alreadyQuoted}>
                        {r.requirementNo}{clientName ? ` — ${clientName}` : ''} ({r.type === 'product' ? 'Product' : 'Service'})
                        {alreadyQuoted ? ` — [Quotation ${r.linkedQuotation.quotationNo} Already Generated]` : ''}
                      </option>
                    );
                  })}
                </Select>
              </div>

              <div>
                <label className="form-label">Quotation Type</label>
                <Select
                  value={formData.quotationType}
                  onChange={(e) => {
                    const nextType = e.target.value;
                    setFormData((prev) => ({
                      ...prev,
                      quotationType: nextType,
                      currency: resolveQuotationCurrency(nextType).code,
                    }));
                  }}
                >
                  <option value="domestic">Domestic</option>
                  <option value="export">Export</option>
                </Select>
              </div>

              <div>
                <label className="form-label">Quotation Category</label>
                <Select
                  value={formData.quotationCategory}
                  onChange={(e) => setFormData({ ...formData, quotationCategory: e.target.value })}
                >
                  <option value="product">Product</option>
                  <option value="service">Service</option>
                  <option value="spare">Spare</option>
                </Select>
              </div>

              <div>
                <label className="form-label">Attention Person</label>
                <Input
                  type="text"
                  placeholder="Contact Person Name"
                  value={formData.attentionPerson}
                  onChange={(e) => setFormData({ ...formData, attentionPerson: e.target.value })}
                />
              </div>

              <div>
                <label className="form-label">Sales Person</label>
                <Select
                  value={formData.salesPerson}
                  onChange={(e) => setFormData({ ...formData, salesPerson: e.target.value })}
                >
                  <option value="">Select Sales Person</option>
                  {salesPersons.map((emp) => (
                    <option key={emp._id} value={emp._id}>
                      {emp.fullName} ({emp.employeeCode})
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <label className="form-label">Quotation Date</label>
                <Input
                  type="date"
                  value={formData.quotationDate}
                  onChange={(e) => setFormData({ ...formData, quotationDate: e.target.value })}
                  required
                />
              </div>

              <div>
                <label className="form-label">Valid Till Date</label>
                <Input
                  type="date"
                  value={formData.validTill}
                  onChange={(e) => setFormData({ ...formData, validTill: e.target.value })}
                />
              </div>

              <div>
                <label className="form-label" title="Operational date by which quotation requires internal decision or attention">
                  Attention Deadline
                </label>
                <Input
                  type="date"
                  value={formData.deadline}
                  onChange={(e) => setFormData({ ...formData, deadline: e.target.value })}
                />
              </div>

              <div>
                <label className="form-label" title="Scheduled date for customer follow-up">
                  Next Follow-up Date
                </label>
                <Input
                  type="date"
                  value={formData.nextFollowUpDate}
                  onChange={(e) => setFormData({ ...formData, nextFollowUpDate: e.target.value })}
                />
              </div>
            </div>
          </div>

          {/* Section 2: Quotation Line Items (Manual Unit Rate Entry) */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-2.5">
              <div className="flex items-center space-x-2">
                <Package size={16} className="text-indigo-600" />
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider m-0">
                  2. Quotation Line Items (Manual Rate Entry)
                </h4>
              </div>
              <div className="flex items-center gap-2">
                {isEdit && missingReqItemsCount > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={handleSyncMissingRequirementItems}
                    className="text-amber-700 border-amber-300 bg-amber-50 hover:bg-amber-100"
                  >
                    <Plus size={14} className="mr-1" /> Sync {missingReqItemsCount} New Item(s) from Enquiry
                  </Button>
                )}
                <Button type="button" variant="outline" size="xs" onClick={handleAddLineItem} className="text-indigo-700 border-indigo-200 hover:bg-indigo-50">
                  <Plus size={14} className="mr-1" /> Add Line Item
                </Button>
              </div>
            </div>

            <div className="flex flex-col gap-4">
              {lineItems.map((line, idx) => (
                <div
                  key={idx}
                  className="p-4 border border-slate-200 rounded-xl bg-white shadow-xs hover:border-slate-300 transition-all space-y-3 relative overflow-hidden"
                >
                  <div className="flex justify-between items-center bg-slate-50 -mx-4 -mt-4 px-4 py-2.5 rounded-t-xl border-b border-slate-200/80 mb-2">
                    <div className="flex items-center space-x-2">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-100 text-indigo-800 border border-indigo-200">
                        Line #{idx + 1}
                      </span>
                      {line.item && (
                        <span className="text-[10px] font-medium text-slate-500 bg-slate-200/60 px-2 py-0.5 rounded">
                          Catalog Item
                        </span>
                      )}
                    </div>
                    {lineItems.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => handleRemoveLineItem(idx)}
                        className="text-red-600 hover:text-red-700 hover:bg-red-50 text-xs px-2 py-0.5"
                      >
                        <Trash2 size={13} className="mr-1" /> Remove Line
                      </Button>
                    )}
                  </div>

                  <div className="grid grid-cols-12 gap-3 items-start">
                    {/* Item Master Select */}
                    <div className="col-span-12 md:col-span-6 lg:col-span-4">
                      <label className="form-label text-[11px] font-medium text-slate-700">Item Master</label>
                      <Select
                        value={line.item}
                        onChange={(e) => handleItemSelect(idx, e.target.value)}
                        className="w-full text-xs"
                      >
                        <option value="">Custom Item / Service</option>
                        {items.map((it) => (
                          <option key={it._id} value={it._id}>
                            {it.itemName} ({it.itemCode})
                          </option>
                        ))}
                      </Select>
                    </div>

                    {/* Description */}
                    <div className="col-span-12 md:col-span-6 lg:col-span-5">
                      <label className="form-label text-[11px] font-medium text-slate-700">Description *</label>
                      <Input
                        type="text"
                        placeholder="Item Description"
                        value={line.description}
                        onChange={(e) => handleLineItemChange(idx, 'description', e.target.value)}
                        className="w-full text-xs"
                        required
                      />
                    </div>

                    {/* HSN Code */}
                    <div className="col-span-12 sm:col-span-6 md:col-span-4 lg:col-span-3">
                      <label className="form-label text-[11px] font-medium text-slate-700">HSN Code</label>
                      <Input
                        type="text"
                        placeholder="HSN Code"
                        value={line.hsnCode}
                        onChange={(e) => handleLineItemChange(idx, 'hsnCode', e.target.value)}
                        className="w-full text-xs font-mono"
                      />
                    </div>

                    {/* Quantity */}
                    <div className="col-span-6 sm:col-span-3 md:col-span-3 lg:col-span-2">
                      <label className="form-label text-[11px] font-medium text-slate-700">Quantity *</label>
                      <Input
                        type="number"
                        min="0.01"
                        step="any"
                        value={line.quantity}
                        onChange={(e) => handleLineItemChange(idx, 'quantity', e.target.value)}
                        className="w-full text-xs font-medium"
                        required
                      />
                    </div>

                    {/* UOM */}
                    <div className="col-span-6 sm:col-span-3 md:col-span-3 lg:col-span-2">
                      <label className="form-label text-[11px] font-medium text-slate-700">UOM *</label>
                      <Select
                        value={line.uom}
                        onChange={(e) => handleLineItemChange(idx, 'uom', e.target.value)}
                        className="w-full text-xs"
                        required
                      >
                        <option value="">Select UOM</option>
                        {uoms.map((u) => (
                          <option key={u._id} value={u._id}>
                            {u.uomCode}
                          </option>
                        ))}
                      </Select>
                    </div>

                    {/* Rate / Unit */}
                    <div className="col-span-12 sm:col-span-6 md:col-span-6 lg:col-span-4 bg-indigo-50/50 p-2.5 rounded-lg border border-indigo-100/80">
                      <label className="form-label text-[11px] text-indigo-900 font-bold flex items-center justify-between">
                        <span>Rate / Unit ({currencySymbol}) *</span>
                      </label>
                      <Input
                        type="number"
                        min="0"
                        step="any"
                        placeholder="0.00"
                        value={line.unitPrice === 0 || line.unitPrice === '0' ? '' : line.unitPrice}
                        onChange={(e) => handleLineItemChange(idx, 'unitPrice', e.target.value)}
                        className="font-bold text-slate-900 border-indigo-300 focus:border-indigo-500 focus:ring-indigo-200 text-sm bg-white"
                        required
                      />
                      {formData.client && line.item && (
                        <QuotationRateSuggestion
                          customerId={formData.client}
                          itemId={line.item}
                          onSelectRate={(rate) => handleLineItemChange(idx, 'unitPrice', rate)}
                        />
                      )}
                    </div>

                    {/* Item Remarks */}
                    <div className="col-span-12 lg:col-span-4">
                      <label className="form-label text-[11px] font-medium text-slate-700">Item Remarks / Specs</label>
                      <Input
                        type="text"
                        placeholder="Remarks, Grade, Dims, Specs..."
                        value={line.remarks}
                        onChange={(e) => handleLineItemChange(idx, 'remarks', e.target.value)}
                        className="w-full text-xs"
                      />
                    </div>

                    {/* Engineering Dimensions Snapshot */}
                    {line.dimensions && (line.dimensions.bodyWidth || line.dimensions.width) && (
                      <div className="col-span-12 bg-blue-50/70 p-2.5 rounded-lg border border-blue-200/90 flex flex-wrap items-center gap-3 text-xs">
                        <div className="flex items-center space-x-1.5 font-semibold text-blue-900">
                          <Maximize2 size={13} className="text-blue-600 shrink-0" />
                          <span>Dimensions:</span>
                        </div>
                        <div className="flex items-center space-x-1">
                          <span className="text-slate-600 font-medium">BOX Size:</span>
                          <span className="font-mono font-bold text-slate-900 bg-white px-1.5 py-0.5 rounded border border-blue-200">
                            {line.dimensions.bodyWidth || line.dimensions.width} × {line.dimensions.bodyHeight || line.dimensions.height} × {line.dimensions.depth || line.dimensions.length || 0} mm
                          </span>
                        </div>
                        {line.constructionType === 'FLANGE' ? (
                          <>
                            <div className="flex items-center space-x-1">
                              <span className="text-blue-700 font-medium">Overall Flange:</span>
                              <span className="font-mono font-bold text-blue-950 bg-white px-1.5 py-0.5 rounded border border-blue-200">
                                {line.dimensions.overallFlangeWidth || line.dimensions.flangeWidth || ((Number(line.dimensions.bodyWidth || line.dimensions.width) || 0) + 60)} × {line.dimensions.overallFlangeHeight || line.dimensions.flangeHeight || ((Number(line.dimensions.bodyHeight || line.dimensions.height) || 0) + 60)} × {line.dimensions.depth || line.dimensions.length || 0} mm
                              </span>
                            </div>
                            <span className="text-[10px] text-blue-600 font-medium bg-blue-100/80 px-1.5 py-0.5 rounded">
                              +60 mm Flange Applied
                            </span>
                          </>
                        ) : (
                          <div className="flex items-center space-x-1">
                            <span className="text-slate-600 font-medium">Overall Size:</span>
                            <span className="font-mono font-bold text-slate-800 bg-white px-1.5 py-0.5 rounded border border-slate-200">
                              {line.dimensions.bodyWidth || line.dimensions.width} × {line.dimensions.bodyHeight || line.dimensions.height} × {line.dimensions.depth || line.dimensions.length || 0} mm
                            </span>
                            <span className="text-[10px] text-slate-500 font-normal">
                              (Equal to BOX, no flange)
                            </span>
                          </div>
                        )}
                        {(line.flangeDesignSnapshot?.designCode || line.flangeDesign?.designCode) && (
                          <div className="flex items-center space-x-1 ml-auto text-[11px] text-slate-600">
                            <span>Flange Design:</span>
                            <span className="font-semibold text-slate-800">
                              {line.flangeDesignSnapshot?.designCode || line.flangeDesign?.designCode}
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Airflow / CFM Calculator Bar */}
                    <div className="col-span-12 bg-slate-50/80 p-2.5 rounded-lg border border-slate-200/80 grid grid-cols-12 gap-3 items-center mt-1">
                      <div className="col-span-12 sm:col-span-4 lg:col-span-4 flex items-center space-x-1.5 text-xs font-semibold text-slate-800">
                        <Calculator size={14} className="text-indigo-600 shrink-0" />
                        <span>Airflow CFM Calculator</span>
                      </div>
                      <div className="col-span-6 sm:col-span-4 lg:col-span-4">
                        <label className="form-label text-[10px] font-medium text-slate-600">Face Velocity (FPM) *</label>
                        <Input
                          type="number"
                          min="0"
                          placeholder="e.g. 500"
                          value={line.faceVelocity || line.dimensions?.faceVelocity || ''}
                          onChange={(e) => handleFaceVelocityChange(idx, e.target.value)}
                          className="w-full text-xs bg-white font-medium"
                        />
                      </div>
                      <div className="col-span-6 sm:col-span-4 lg:col-span-4">
                        <label className="form-label text-[10px] font-medium text-slate-600">Calculated Airflow (CFM)</label>
                        <div className="h-8 px-2.5 bg-indigo-50/80 border border-indigo-200 rounded-md flex items-center justify-between font-mono font-bold text-indigo-950 text-xs">
                          <span>{calculateLineCFM(line) || line.dimensions?.cfm || 0} CFM</span>
                          <span className="text-[10px] font-normal text-indigo-600">H(ft) × W(ft) × FPM</span>
                        </div>
                      </div>
                    </div>

                    {/* Protection Guard Add-on Option */}
                    <div className={`col-span-12 rounded-xl border p-3 transition-all ${
                      line.guard?.hasGuard 
                        ? 'bg-blue-50/70 border-blue-200 shadow-2xs' 
                        : 'bg-slate-50/60 border-slate-200/80 hover:border-slate-300'
                    }`}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="flex items-center gap-2.5 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(line.guard?.hasGuard)}
                            onChange={(e) => handleGuardToggle(idx, e.target.checked)}
                            className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 border-slate-300 cursor-pointer"
                          />
                          <div className="flex items-center gap-1.5">
                            <Shield size={15} className={line.guard?.hasGuard ? 'text-blue-600' : 'text-slate-400'} />
                            <span className="text-xs font-bold text-slate-800">
                              Protection Guard (Add-on Option)
                            </span>
                          </div>
                        </label>

                        {line.guard?.hasGuard ? (
                          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-100 text-blue-900 border border-blue-200">
                            <Shield size={12} className="text-blue-700" />
                            <span>Guard: <strong className="font-bold">{line.guard.material || 'SS304'}</strong> • {line.guard.sides || 'One side'}</span>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400 font-medium italic">
                            Click checkbox to add Guard (SS304 / Alu, One side / Both side)
                          </span>
                        )}
                      </div>

                      {/* Revealed options when Guard option is checked */}
                      {line.guard?.hasGuard && (
                        <div className="mt-3 pt-3 border-t border-blue-200/80 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                          {/* Option 1: Material (SS304 / Alu) */}
                          <div>
                            <div className="flex items-center justify-between mb-1.5">
                              <span className="text-[11px] font-bold text-slate-700">
                                1. Guard Material
                              </span>
                              <span className="text-[10px] text-slate-400">
                                Selected: <strong className="text-blue-700">{line.guard.material || 'SS304'}</strong>
                              </span>
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              {['SS304', 'Alu'].map((mat) => {
                                const isSelected = (line.guard.material || 'SS304') === mat;
                                return (
                                  <button
                                    key={mat}
                                    type="button"
                                    onClick={() => handleGuardChange(idx, 'material', mat)}
                                    className={`py-1.5 px-3 rounded-lg text-xs font-semibold border transition-all flex items-center justify-center gap-1.5 ${
                                      isSelected
                                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                                    }`}
                                  >
                                    <span>{mat === 'SS304' ? 'SS304' : 'Alu'}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {/* Option 2: Sides (One side / Both side) */}
                          <div>
                            <div className="flex items-center justify-between mb-1.5">
                              <span className="text-[11px] font-bold text-slate-700">
                                2. Guard Placement
                              </span>
                              <span className="text-[10px] text-slate-400">
                                Selected: <strong className="text-blue-700">{line.guard.sides || 'One side'}</strong>
                              </span>
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              {['One side', 'Both side'].map((side) => {
                                const isSelected = (line.guard.sides || 'One side') === side;
                                return (
                                  <button
                                    key={side}
                                    type="button"
                                    onClick={() => handleGuardChange(idx, 'sides', side)}
                                    className={`py-1.5 px-3 rounded-lg text-xs font-semibold border transition-all flex items-center justify-center gap-1.5 ${
                                      isSelected
                                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                                    }`}
                                  >
                                    <span>{side}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Engineering Drawing Assignment (Drawing Master) */}
                    <div className="col-span-12 mt-1">
                      <DrawingSelector
                        filterGradeId={line.filterGrade}
                        filterGradeName={line.filterGradeName}
                        constructionType={line.constructionType || line.item?.constructionType || ''}
                        value={line.drawing}
                        drawingSnapshot={line.drawingSnapshot}
                        onChange={(drawingId, snapshot) => {
                          setLineItems((prev) => {
                            const next = [...prev];
                            next[idx] = {
                              ...next[idx],
                              drawing: drawingId,
                              drawingSnapshot: snapshot,
                            };
                            return next;
                          });
                        }}
                        compact={false}
                        label="Item Catalog Drawing (Drawing Master)"
                      />
                    </div>
                  </div>

                  {/* Computed Line Total Footer */}
                  <div className="mt-3 pt-2 border-t border-slate-100 flex items-center justify-between bg-emerald-50/60 -mx-4 -mb-4 px-4 py-2 rounded-b-xl">
                    <span className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider">
                      Computed Line Total
                    </span>
                    <div className="flex items-center space-x-1.5">
                      <span className="text-xs text-emerald-700">Line Total:</span>
                      <span className="text-sm font-bold text-emerald-950 font-mono">
                        {currencySymbol}{((Number(line.quantity) || 0) * (Number(line.unitPrice) || 0)).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Section 3: Commercial Adjustments & Tax Calculations */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs space-y-4">
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider border-b border-slate-100 pb-2">
              3. Commercial Charges & Dynamic Tax Calculations
            </h4>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <label className="form-label">P&F Amount ({currencySymbol})</label>
                <Input
                  type="number"
                  min="0"
                  placeholder="0.00"
                  value={formData.pfAmount === 0 || formData.pfAmount === '0' ? '' : formData.pfAmount}
                  onChange={(e) => setFormData({ ...formData, pfAmount: sanitizeNumberInput(e.target.value) })}
                />
              </div>

              <div>
                <label className="form-label">Freight Amount ({currencySymbol})</label>
                <Input
                  type="number"
                  min="0"
                  placeholder="0.00"
                  value={formData.freightAmount === 0 || formData.freightAmount === '0' ? '' : formData.freightAmount}
                  onChange={(e) => setFormData({ ...formData, freightAmount: sanitizeNumberInput(e.target.value) })}
                />
              </div>

              {/* Discount Input (%) */}
              <div>
                <label className="form-label text-[11px] font-medium text-slate-700">
                  Discount (%)
                </label>
                <Input
                  type="number"
                  min="0"
                  max="100"
                  step="any"
                  placeholder="e.g. 5"
                  value={formData.discountRate === 0 || formData.discountRate === '0' ? '' : formData.discountRate}
                  onChange={(e) => {
                    const val = sanitizeNumberInput(e.target.value);
                    if (Number(val) > 100) return;
                    setFormData({ ...formData, discountRate: val });
                  }}
                />
                {Number(formData.discountRate) > 0 && (
                  <div className="text-[10px] text-indigo-600 mt-1 font-medium">
                    = {currencySymbol}{totals.discountAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} off
                  </div>
                )}
              </div>

              <div>
                <label className="form-label">Tax Name</label>
                <Input
                  type="text"
                  placeholder="e.g. GST, IGST"
                  value={formData.taxName}
                  onChange={(e) => setFormData({ ...formData, taxName: e.target.value })}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-center mt-2">
              <div className="lg:col-span-1">
                <label className="form-label">Tax Rate (%)</label>
                <Input
                  type="number"
                  min="0"
                  step="any"
                  placeholder="e.g. 18"
                  value={formData.taxRate === 0 || formData.taxRate === '0' ? '' : formData.taxRate}
                  onChange={(e) => setFormData({ ...formData, taxRate: sanitizeNumberInput(e.target.value) })}
                />
              </div>

              {/* Real-time calculated Commercial Summary Box */}
              <div className="lg:col-span-2 grid grid-cols-2 md:grid-cols-5 gap-2 text-xs">
                <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                  <span className="text-slate-500 text-[10px] block font-medium">Subtotal:</span>
                  <div className="text-xs font-bold text-slate-800 mt-0.5">{currencySymbol}{totals.subtotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                </div>
                <div className="p-2.5 bg-amber-50/70 rounded-lg border border-amber-100">
                  <span className="text-amber-700 text-[10px] block font-medium">Discount:</span>
                  <div className="text-xs font-bold text-amber-900 mt-0.5">-{currencySymbol}{totals.discountAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                </div>
                <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                  <span className="text-slate-500 text-[10px] block font-medium">Taxable:</span>
                  <div className="text-xs font-bold text-slate-800 mt-0.5">{currencySymbol}{totals.taxableAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                </div>
                <div className="p-2.5 bg-sky-50 rounded-lg border border-sky-100">
                  <span className="text-sky-700 text-[10px] block font-medium">Tax Amount:</span>
                  <div className="text-xs font-bold text-sky-800 mt-0.5">{currencySymbol}{totals.taxAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                </div>
                <div className="p-2.5 bg-emerald-50 rounded-lg border border-emerald-100 col-span-2 md:col-span-1">
                  <span className="text-emerald-700 text-[10px] block font-medium">Grand Total:</span>
                  <div className="text-xs font-bold text-emerald-950 mt-0.5">
                    {currencySymbol}{totals.grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Section 4: Terms & Notes */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs space-y-4">
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider border-b border-slate-100 pb-2">
              4. Terms & Remarks
            </h4>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[
                {
                  key: 'paymentTerms',
                  label: 'Payment Terms',
                  placeholder: 'Payment terms...',
                  selectPlaceholder: '-- Choose Master Payment Term --',
                  list: paymentTermsList,
                },
                {
                  key: 'deliveryTerms',
                  label: 'Delivery Term',
                  placeholder: 'Delivery term...',
                  selectPlaceholder: '-- Choose Master Delivery Term --',
                  list: deliveryTermsList,
                },
                {
                  key: 'leadTimeTerms',
                  label: 'Lead Time',
                  placeholder: 'e.g. 3-4 Weeks...',
                  selectPlaceholder: '-- Choose Master Lead Time --',
                  list: leadTimeTermsList,
                },
              ].map((termCfg) => (
                <div key={termCfg.key}>
                  <div className="flex items-center justify-between mb-1">
                    <label className="form-label mb-0">{termCfg.label}</label>
                    {termCfg.list.length > 0 && (
                      <span className="text-[11px] text-blue-600 font-medium">
                        Terms Master ({termCfg.list.length} available)
                      </span>
                    )}
                  </div>
                  {termCfg.list.length > 0 && (
                    <Select
                      className="mb-1.5 text-xs bg-slate-50 border-slate-200"
                      value={findMatchingMasterTermValue(termCfg.list, formData[termCfg.key])}
                      onChange={(e) => {
                        if (e.target.value) {
                          setFormData({ ...formData, [termCfg.key]: e.target.value });
                        }
                      }}
                    >
                      <option value="">{termCfg.selectPlaceholder}</option>
                      {termCfg.list.map((t) => {
                        const displayVal = formatMasterTermValue(t);
                        return (
                          <option key={t._id} value={displayVal}>
                            {t.termName} {t.description ? `(${t.description})` : ''}
                          </option>
                        );
                      })}
                    </Select>
                  )}
                  <Input
                    type="text"
                    placeholder={termCfg.placeholder}
                    value={formData[termCfg.key]}
                    onChange={(e) => setFormData({ ...formData, [termCfg.key]: e.target.value })}
                  />
                </div>
              ))}

              <div>
                <label className="form-label">General Terms</label>
                <Input
                  type="text"
                  value={formData.generalTerms}
                  onChange={(e) => setFormData({ ...formData, generalTerms: e.target.value })}
                />
              </div>

              {isExportQuotation && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="form-label mb-0">Mode of Transport</label>
                    {transportModeTermsList.length > 0 && (
                      <span className="text-[11px] text-blue-600 font-medium">
                        Terms Master ({transportModeTermsList.length} available)
                      </span>
                    )}
                  </div>
                  <Select
                    value={selectedTransportValue}
                    onChange={(e) => {
                      const chosenVal = e.target.value;
                      if (!chosenVal) {
                        setFormData((prev) => ({
                          ...prev,
                          modeOfTransportTerm: '',
                          modeOfTransportCode: '',
                          modeOfTransportName: '',
                          modeOfTransport: '',
                        }));
                        return;
                      }
                      const matched = transportModeOptions.find((opt) => opt.value === chosenVal);
                      if (matched) {
                        setFormData((prev) => ({
                          ...prev,
                          modeOfTransportTerm: matched._id || '',
                          modeOfTransportCode: matched.termCode || '',
                          modeOfTransportName: matched.termName || '',
                          modeOfTransport: matched.termCode || '',
                        }));
                      }
                    }}
                  >
                    <option value="">-- Select Mode of Transport --</option>
                    {transportModeOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.termCode || opt.termName}
                        {opt.isInactive ? ' (Inactive)' : ''}
                      </option>
                    ))}
                  </Select>
                </div>
              )}

              <div>
                <label className="form-label">Remarks</label>
                <Input
                  type="text"
                  value={formData.remarks}
                  onChange={(e) => setFormData({ ...formData, remarks: e.target.value })}
                />
              </div>
            </div>
          </div>

          {/* Footer Actions */}
          <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
            <Button type="button" variant="secondary" onClick={onClose} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={submitting || (!isEdit && isRequirementAlreadyQuoted)}>
              {submitting ? 'Saving...' : isEdit ? 'Update Quotation' : 'Create Quotation'}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
};

export default QuotationFormModal;
