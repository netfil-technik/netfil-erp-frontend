import React, { useState, useEffect, useRef } from 'react';
import { Outlet, NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useAppDispatch, useAppSelector } from '../app/hooks';
import {
  toggleSidebar as toggleSidebarAction,
  setSidebarCollapsed,
  toggleMobileSidebar,
  setMobileSidebarOpen,
  toggleNavGroup,
  setNavGroups,
  setSearchModalOpen,
  setSearchQuery,
  selectSidebarCollapsed,
  selectSidebarExpandedGroups,
  selectMobileSidebarOpen,
  selectSearchModalOpen,
  selectSearchQuery,
} from '../features/ui/uiSlice';
import {
  HOVER_COLLAPSE_DELAY_MS,
  TOUCH_GHOST_MOUSE_GUARD_MS,
  isDesktopHoverMode,
  isMobileViewport,
  isNodeInsideSidebarArea,
  resolveEffectiveSidebarCollapsed,
  supportsHoverInteraction,
} from '../utils/sidebarHover';
import {
  Users,
  UserCheck,
  Building2,
  LogOut,
  Shield,
  LayoutDashboard,
  Package,
  ShoppingCart,
  FileText,
  X,
  ChevronRight,
  ChevronDown,
  Layers,
  ClipboardList,
  Calculator,
  FileCheck,
  Wrench,
  Search,
  Command,
  User,
  Truck,
  Database,
  ShieldCheck,
  FileImage,
  Gauge,
  History,
  ArrowRightLeft,
  Activity,
  IndianRupee,
  Wind,
  Sliders,
  Filter,
  Award,
} from 'lucide-react';
import { CERTIFICATE_TYPES, CERTIFICATE_TYPE_BY_SLUG } from '../constants/certificateTypes';

const MainLayout = () => {
  const { user, logout, hasPermission, isAdmin } = useAuth();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const location = useLocation();

  // Screen size and pointer capability checks (mobile/touch use click, desktop uses hover)
  const [isMobile, setIsMobile] = useState(() => isMobileViewport());
  const [supportsHover, setSupportsHover] = useState(() => supportsHoverInteraction());
  const [sidebarHovered, setSidebarHovered] = useState(false);

  // Redux-managed UI states
  const reduxCollapsed = useAppSelector(selectSidebarCollapsed);
  const mobileOpen = useAppSelector(selectMobileSidebarOpen);
  const expandedGroups = useAppSelector(selectSidebarExpandedGroups);
  const searchOpen = useAppSelector(selectSearchModalOpen);
  const searchQuery = useAppSelector(selectSearchQuery);

  const hoverMode = isDesktopHoverMode({ isMobile, supportsHover });
  const collapsed = resolveEffectiveSidebarCollapsed({
    isMobile,
    supportsHover,
    sidebarHovered,
    persistedCollapsed: reduxCollapsed,
  });

  // Local dropdown states & sidebar hover refs
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef(null);
  const sidebarRef = useRef(null);
  const triggerRef = useRef(null);
  const collapseTimerRef = useRef(null);
  const lastPointerPosRef = useRef({ x: 0, y: 0 });
  const lastTouchTimestampRef = useRef(0);

  const cancelPendingCollapse = () => {
    if (collapseTimerRef.current) {
      clearTimeout(collapseTimerRef.current);
      collapseTimerRef.current = null;
    }
  };

  // Handle window resize and hover capability updates
  useEffect(() => {
    const syncViewportAndPointerMode = () => {
      const mobile = isMobileViewport();
      const canHover = supportsHoverInteraction();
      setIsMobile(mobile);
      setSupportsHover(canHover);
      if (!mobile) {
        dispatch(setMobileSidebarOpen(false));
      }
      if (!isDesktopHoverMode({ isMobile: mobile, supportsHover: canHover })) {
        cancelPendingCollapse();
        setSidebarHovered(false);
      }
    };

    window.addEventListener('resize', syncViewportAndPointerMode);
    const hoverMedia =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(hover: hover)')
        : null;
    if (hoverMedia && typeof hoverMedia.addEventListener === 'function') {
      hoverMedia.addEventListener('change', syncViewportAndPointerMode);
    }

    return () => {
      window.removeEventListener('resize', syncViewportAndPointerMode);
      if (hoverMedia && typeof hoverMedia.removeEventListener === 'function') {
        hoverMedia.removeEventListener('change', syncViewportAndPointerMode);
      }
    };
  }, [dispatch]);

  // Clear pending hover timers on unmount
  useEffect(() => {
    return () => cancelPendingCollapse();
  }, []);

  // Close popovers on click outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Keyboard shortcut (⌘K or Ctrl+K) to open Quick Search
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        dispatch(setSearchModalOpen(!searchOpen));
      }
      if (e.key === 'Escape') {
        dispatch(setSearchModalOpen(false));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [searchOpen, dispatch]);

  // Auto-expand parent group on route change
  useEffect(() => {
    const path = location.pathname;
    const itemMasterPaths = ['/uoms', '/items', '/filters', '/item-groups', '/item-categories', '/specifications', '/filter-grades', '/face-velocity-master', '/face-velocities', '/flange-designs', '/drawing-master'];
    const isItemMasterChild = itemMasterPaths.some((p) => path.startsWith(p));

    const ahuMasterPaths = ['/ahus', '/ahu-components'];
    const isAhuMasterChild = ahuMasterPaths.some((p) => path.startsWith(p));

    const partyMasterPaths = ['/clients', '/parties', '/terms'];
    const isPartyMasterChild = partyMasterPaths.some((p) => path.startsWith(p));

    const commercialPaths = ['/requirements', '/enquiries', '/enquiry-mis', '/quotations', '/sales-orders'];
    const isCommercialChild = commercialPaths.some((p) => path.startsWith(p));

    const bomPaths = ['/master-boms', '/order-boms'];
    const isBomChild = bomPaths.some((p) => path.startsWith(p));

    const productionPaths = ['/work-orders'];
    const isProductionChild = productionPaths.some((p) => path.startsWith(p));

    const purchasePaths = ['/suppliers', '/purchase-enquiries', '/purchase-orders', '/goods-receipts', '/quality-inspections'];
    const isPurchaseChild = purchasePaths.some((p) => path.startsWith(p));

    const storePaths = ['/purchase-requisitions', '/stores', '/inventory', '/raw-materials'];
    const isStoreChild = storePaths.some((p) => path.startsWith(p));

    const isCertificatesChild = path.startsWith('/certificates');

    const updates = {};
    if (isItemMasterChild) {
      updates['master-module'] = true;
      updates['item-master'] = true;
    }
    if (isAhuMasterChild) {
      updates['master-module'] = true;
      updates['ahu-master'] = true;
    }
    if (isPartyMasterChild) {
      updates['master-module'] = true;
    }
    if (isCommercialChild) {
      updates['commercial-module'] = true;
    }
    if (isBomChild) {
      updates['bom-module'] = true;
    }
    if (isProductionChild) {
      updates['production-module'] = true;
    }
    if (isPurchaseChild) {
      updates['purchase-module'] = true;
    }
    if (isStoreChild) {
      updates['store-module'] = true;
    }
    if (isCertificatesChild) {
      updates['certificates-module'] = true;
    }

    if (Object.keys(updates).length > 0) {
      dispatch(setNavGroups(updates));
    }
    // Close mobile drawer on route navigation
    dispatch(setMobileSidebarOpen(false));
  }, [location.pathname, dispatch]);

  const scheduleSidebarCollapse = () => {
    cancelPendingCollapse();
    collapseTimerRef.current = setTimeout(() => {
      collapseTimerRef.current = null;
      const sidebarEl = sidebarRef.current;
      const triggerEl = triggerRef.current;
      const stillHoveredCss =
        (typeof sidebarEl?.matches === 'function' && sidebarEl.matches(':hover')) ||
        (typeof triggerEl?.matches === 'function' && triggerEl.matches(':hover'));
      if (stillHoveredCss) return;

      const { x, y } = lastPointerPosRef.current;
      if ((x > 0 || y > 0) && typeof document !== 'undefined' && typeof document.elementFromPoint === 'function') {
        const elementUnderPointer = document.elementFromPoint(x, y);
        if (isNodeInsideSidebarArea(elementUnderPointer, sidebarEl, triggerEl)) {
          return;
        }
      }

      setSidebarHovered(false);
    }, HOVER_COLLAPSE_DELAY_MS);
  };

  // Track pointer exits cleanly while desktop sidebar is expanded by hover
  useEffect(() => {
    if (!hoverMode || !sidebarHovered) return undefined;

    const handleWindowMouseMove = (e) => {
      lastPointerPosRef.current = { x: e.clientX, y: e.clientY };
      if (isNodeInsideSidebarArea(e.target, sidebarRef.current, triggerRef.current)) {
        cancelPendingCollapse();
      } else if (!collapseTimerRef.current) {
        scheduleSidebarCollapse();
      }
    };

    window.addEventListener('mousemove', handleWindowMouseMove, { passive: true });
    return () => window.removeEventListener('mousemove', handleWindowMouseMove);
  }, [hoverMode, sidebarHovered]);

  const handleTouchInteraction = () => {
    lastTouchTimestampRef.current = Date.now();
  };

  const handleSidebarAreaMouseEnter = (e) => {
    if (!hoverMode) return;
    if (
      lastTouchTimestampRef.current &&
      Date.now() - lastTouchTimestampRef.current < TOUCH_GHOST_MOUSE_GUARD_MS
    ) {
      return;
    }
    if (e && typeof e.clientX === 'number' && typeof e.clientY === 'number') {
      lastPointerPosRef.current = { x: e.clientX, y: e.clientY };
    }
    cancelPendingCollapse();
    setSidebarHovered(true);
  };

  const handleSidebarAreaMouseLeave = (e) => {
    if (!hoverMode) return;
    if (isNodeInsideSidebarArea(e?.relatedTarget, sidebarRef.current, triggerRef.current)) {
      cancelPendingCollapse();
      return;
    }
    scheduleSidebarCollapse();
  };

  const toggleSidebar = () => {
    if (isMobile) {
      dispatch(toggleMobileSidebar());
    } else if (!hoverMode) {
      dispatch(toggleSidebarAction());
    }
  };

  const toggleGroup = (groupId) => {
    dispatch(toggleNavGroup(groupId));
  };

  const handleNavLinkClick = () => {
    if (isMobile) {
      dispatch(setMobileSidebarOpen(false));
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  // Breadcrumbs generator
  const getBreadcrumbs = () => {
    const path = location.pathname;
    const map = {
      '/dashboard': [{ label: 'Operations' }, { label: 'Dashboard' }],
      '/employees': [{ label: 'Organization' }, { label: 'Employee Master' }],
      '/employee-tracking': [{ label: 'Organization' }, { label: 'Employee Tracking' }],
      '/users': [{ label: 'Security' }, { label: 'User Accounts' }],
      '/roles': [{ label: 'Security' }, { label: 'Role Management' }],
      '/departments': [{ label: 'Organization' }, { label: 'Departments' }],
      '/uoms': [{ label: 'Master' }, { label: 'Item Master' }, { label: 'Units of Measure (UOM)' }],
      '/items': [{ label: 'Master' }, { label: 'Item Master' }, { label: 'Items Catalog' }],
      '/item-groups': [{ label: 'Master' }, { label: 'Item Master' }, { label: 'Item Groups' }],
      '/item-categories': [{ label: 'Master' }, { label: 'Item Master' }, { label: 'Item Categories' }],
      '/specifications': [{ label: 'Master' }, { label: 'Item Master' }, { label: 'Specifications' }],
      '/filter-grades': [{ label: 'Master' }, { label: 'Item Master' }, { label: 'Filter Grades' }],
      '/face-velocity-master': [{ label: 'Master' }, { label: 'Item Master' }, { label: 'Face Velocity Master' }],
      '/face-velocities': [{ label: 'Master' }, { label: 'Item Master' }, { label: 'Face Velocity Master' }],
      '/flange-designs': [{ label: 'Master' }, { label: 'Item Master' }, { label: 'Flange Designs' }],
      '/drawing-master': [{ label: 'Master' }, { label: 'Item Master' }, { label: 'Drawing Master' }],
      '/clients': [{ label: 'Master' }, { label: 'Party Master' }],
      '/parties': [{ label: 'Master' }, { label: 'Party Master' }],
      '/terms': [{ label: 'Master' }, { label: 'Terms Master' }],
      '/requirements': [{ label: 'Commercial' }, { label: 'Client Requirements' }],
      '/enquiries': [{ label: 'Commercial' }, { label: 'Client Enquiries' }],
      '/enquiry-mis': [{ label: 'Commercial' }, { label: 'Enquiry MIS Reports' }],
      '/quotations': [{ label: 'Commercial' }, { label: 'Quotation Register' }],
      '/sales-orders': [{ label: 'Commercial' }, { label: 'Sales Orders' }],
      '/master-boms': [{ label: 'BOM' }, { label: 'Master BOMs' }],
      '/order-boms': [{ label: 'BOM' }, { label: 'Order BOMs' }],
      '/work-orders': [{ label: 'Shop Floor' }, { label: 'Work Orders' }],
      '/stores': [{ label: 'Store' }, { label: 'Store Management' }],
      '/raw-materials': [{ label: 'Store & Inventory' }, { label: 'Add Raw Material' }],
      '/inventory': [{ label: 'Store' }, { label: 'Inventory & Stock On Hand' }],
      '/inventory/transactions': [{ label: 'Store' }, { label: 'Stock Movement Ledger' }],
      '/purchase-requisitions': [{ label: 'Store' }, { label: 'Purchase Requisitions' }],
      '/purchase-enquiries': [{ label: 'Purchase & Procurement' }, { label: 'Purchase Enquiries' }],
      '/purchase-orders': [{ label: 'Purchase & Procurement' }, { label: 'Purchase Orders' }],
      '/goods-receipts': [{ label: 'Purchase & Procurement' }, { label: 'Goods Receipts (GRN)' }],
      '/quality-inspections': [{ label: 'Purchase & Procurement' }, { label: 'Quality Inspections (QA)' }],
      '/qc/coil-inspections': [{ label: 'Quality Control' }, { label: 'Coil Inspections' }],
      '/qc/certificate-inspections': [{ label: 'Quality Control' }, { label: 'Certificate Inspections' }],
      '/admin/approvals': [{ label: 'Administration' }, { label: 'Master Approvals' }],
      '/raw-material-price-approvals': [{ label: 'Administration' }, { label: 'Raw Material Price Approvals' }],
      '/ahus': [{ label: 'Master' }, { label: 'AHU Master' }],
      '/ahu-components': [{ label: 'Master' }, { label: 'AHU Master' }, { label: 'AHU Components' }],
      '/filters': [{ label: 'Master' }, { label: 'Item Master' }, { label: 'Filter Master' }],
    };
    if (path.startsWith('/ahus/')) {
      return [{ label: 'Master' }, { label: 'AHU Master' }, { label: 'AHU Details' }];
    }
    if (path.startsWith('/certificates')) {
      const slug = path.replace('/certificates/', '').split('/')[0];
      const certMeta = CERTIFICATE_TYPE_BY_SLUG.get(slug);
      return [
        { label: 'Certificates' },
        { label: certMeta ? certMeta.label : 'Pre-Test Certificate' },
      ];
    }
    return map[path] || [{ label: 'Workspace' }];
  };

  // Menu structure
  const menuSections = [
    {
      title: 'CORE MODULES',
      items: [
        { label: 'Dashboard', path: '/dashboard', icon: LayoutDashboard, permission: null },
      ],
    },
    {
      title: 'ORGANIZATION & SECURITY',
      items: [
        { label: 'Employees', path: '/employees', icon: Users, permission: 'EMPLOYEE_VIEW' },
        { label: 'Employee Tracking', path: '/employee-tracking', icon: Activity, permission: 'employee_tracking.view' },
        { label: 'User Accounts', path: '/users', icon: UserCheck, permission: 'USER_VIEW' },
        { label: 'Role Management', path: '/roles', icon: Shield, permission: 'ROLE_VIEW' },
        { label: 'Departments', path: '/departments', icon: Building2, permission: 'DEPARTMENT_VIEW' },
        { label: 'Master Approvals', path: '/admin/approvals', icon: ShieldCheck, adminOnly: true },
        { label: 'Raw Material Price Approvals', path: '/raw-material-price-approvals', icon: IndianRupee, permission: 'RAW_MATERIAL_PRICE_APPROVE' },
      ],
    },
    {
      title: 'PURCHASE & PROCUREMENT',
      items: [
        {
          id: 'purchase-module',
          label: 'Purchase',
          icon: ShoppingCart,
          isGroup: true,
          children: [
            { label: 'Supplier Management', path: '/suppliers', icon: Truck, permission: 'SUPPLIER_VIEW' },
            { label: 'Purchase Enquiries', path: '/purchase-enquiries', icon: FileText, permission: 'PURCHASE_ENQUIRY_VIEW' },
            { label: 'Purchase Orders', path: '/purchase-orders', icon: ShoppingCart, permission: 'PURCHASE_ORDER_VIEW' },
            { label: 'Goods Receipts', path: '/goods-receipts', icon: Package, permission: 'GOODS_RECEIPT_VIEW' },
            { label: 'Quality Inspections', path: '/quality-inspections', icon: ShieldCheck, permission: ['QUALITY_INSPECTION_VIEW', 'GOODS_RECEIPT_VIEW'], hidden: true /* Temporarily hidden per change request */ },
          ],
        },
      ],
    },
    {
      title: 'STORE & INVENTORY',
      items: [
        {
          id: 'store-module',
          label: 'Store & Inventory',
          icon: Package,
          isGroup: true,
          children: [
            { label: 'Stock On Hand', path: '/inventory', icon: Package, permission: ['INVENTORY_STOCK_VIEW', 'STORE_VIEW'], hidden: true /* Temporarily hidden per change request */ },
            { label: 'Stock Movement Ledger', path: '/inventory/transactions', icon: History, permission: ['INVENTORY_STOCK_VIEW', 'STORE_VIEW'], hidden: true /* Temporarily hidden per change request */ },
            { label: 'Store Management', path: '/stores', icon: Layers, permission: 'STORE_VIEW' },
            { label: 'Add Raw Material', path: '/raw-materials', icon: Package, permission: 'RAW_MATERIAL_CREATE' },
            { label: 'Purchase Requisitions', path: '/purchase-requisitions', icon: ClipboardList, permission: 'PURCHASE_REQUISITION_VIEW' },
          ],
        },
      ],
    },
    {
      title: 'COMMERCIAL & ENGINEERING',
      items: [
        {
          id: 'master-module',
          label: 'Master',
          icon: Database,
          isGroup: true,
          children: [
            {
              id: 'item-master',
              label: 'Item Master',
              icon: Package,
              isGroup: true,
              children: [
                { label: 'Items Catalog', path: '/items', icon: Package, permission: 'ITEM_VIEW' },
                { label: 'Item Groups', path: '/item-groups', icon: Layers, permission: 'ITEM_GROUP_VIEW' },
                { label: 'Item Categories', path: '/item-categories', icon: Layers, permission: 'ITEM_CATEGORY_VIEW' },
                { label: 'Specifications', path: '/specifications', icon: Layers, permission: 'SPECIFICATION_VIEW' },
                { label: 'Filter Grades', path: '/filter-grades', icon: Layers, permission: 'FILTER_GRADE_VIEW' },
                { label: 'Face Velocity Master', path: '/face-velocity-master', icon: Gauge, permission: 'FILTER_GRADE_VIEW' },
                { label: 'Drawing Master', path: '/drawing-master', icon: FileImage, permission: 'FILTER_GRADE_VIEW' },
                { label: 'Units of Measure', path: '/uoms', icon: Layers, permission: 'UOM_VIEW' },
              ],
            },
            {
              id: 'ahu-master',
              label: 'AHU Master',
              path: '/ahus',
              icon: Wind,
              permission: 'AHU_VIEW',
              isGroup: true,
              children: [
                { label: 'AHU Components', path: '/ahu-components', icon: Sliders, permission: ['AHU_COMPONENT_VIEW', 'AHU_VIEW'] },
              ],
            },
            { label: 'Filter Master', path: '/filters', icon: Filter, permission: 'ITEM_VIEW' },
            { label: 'Party Master', path: '/clients', icon: Users, permission: ['PARTY_VIEW', 'CLIENT_VIEW'] },
            { label: 'Terms Master', path: '/terms', icon: FileText, permission: ['TERM_VIEW', 'TERMS_VIEW', 'QUOTATION_VIEW'] },
          ],
        },
        {
          id: 'commercial-module',
          label: 'Commercial & Sales',
          icon: ShoppingCart,
          isGroup: true,
          children: [
            { label: 'Enquiry & Requirement', path: '/requirements', icon: ClipboardList, permission: 'REQUIREMENT_VIEW' },
            { label: 'Enquiry MIS', path: '/enquiry-mis', icon: FileText, permission: 'REQUIREMENT_VIEW' },
            { label: 'Quotation', path: '/quotations', icon: Calculator, permission: 'QUOTATION_VIEW' },
            { label: 'Sales Orders', path: '/sales-orders', icon: FileCheck, permission: 'SALES_ORDER_VIEW' },
          ],
        },
        {
          id: 'bom-module',
          label: 'BOM',
          icon: Layers,
          isGroup: true,
          children: [
            { label: 'Master BOM', path: '/master-boms', icon: Layers, permission: 'BOM_VIEW' },
            { label: 'Order BOM Routing', path: '/order-boms', icon: ClipboardList, permission: 'ORDER_BOM_VIEW' },
          ],
        },
        {
          id: 'production-module',
          label: 'Production & Shop Floor',
          icon: Wrench,
          isGroup: true,
          children: [
            { label: 'Work Orders', path: '/work-orders', icon: Wrench, permission: 'WORK_ORDER_VIEW' },
          ],
        },
        {
          id: 'qc-module',
          label: 'Quality Control',
          icon: ShieldCheck,
          isGroup: true,
          children: [
            {
              label: 'Certificate Inspections',
              path: '/qc/certificate-inspections',
              icon: ShieldCheck,
              permission: ['QC_CERTIFICATE_VIEW', 'QC_COIL_INSPECTION_VIEW'],
            },
          ],
        },
        {
          id: 'certificates-module',
          label: 'Certificates',
          icon: Award,
          isGroup: true,
          children: CERTIFICATE_TYPES.map((t) => ({
            label: t.label,
            path: t.path,
            icon: Award,
            badge: !t.isImplemented ? 'Planned' : null,
            permission: ['CERTIFICATE_VIEW', 'CERTIFICATE_CREATE'],
          })),
        },
      ],
    },
  ];

  // Quick navigation items for Cmd+K search dialog
  const quickJumpItems = [
    { label: 'Supplier Management', path: '/suppliers', category: 'Purchase', permission: 'SUPPLIER_VIEW' },
    { label: 'Stock On Hand', path: '/inventory', category: 'Store', permission: ['INVENTORY_STOCK_VIEW', 'STORE_VIEW'], hidden: true /* Temporarily hidden per change request */ },
    { label: 'Stock Movement Ledger', path: '/inventory/transactions', category: 'Store', permission: ['INVENTORY_STOCK_VIEW', 'STORE_VIEW'], hidden: true /* Temporarily hidden per change request */ },
    { label: 'Store Management', path: '/stores', category: 'Store', permission: 'STORE_VIEW' },
    { label: 'Add Raw Material', path: '/raw-materials', category: 'Store', permission: 'RAW_MATERIAL_CREATE' },
    { label: 'Purchase Requisitions', path: '/purchase-requisitions', category: 'Store', permission: 'PURCHASE_REQUISITION_VIEW' },
    { label: 'Purchase Enquiries', path: '/purchase-enquiries', category: 'Purchase', permission: 'PURCHASE_ENQUIRY_VIEW' },
    { label: 'Purchase Orders', path: '/purchase-orders', category: 'Purchase', permission: 'PURCHASE_ORDER_VIEW' },
    { label: 'Goods Receipts (GRN)', path: '/goods-receipts', category: 'Purchase', permission: 'GOODS_RECEIPT_VIEW' },
    { label: 'Quality Inspections (QA)', path: '/quality-inspections', category: 'Purchase', permission: ['QUALITY_INSPECTION_VIEW', 'GOODS_RECEIPT_VIEW'], hidden: true /* Temporarily hidden per change request */ },
    { label: 'Items Catalog', path: '/items', category: 'Item Master', permission: 'ITEM_VIEW' },
    { label: 'Item Groups', path: '/item-groups', category: 'Item Master', permission: 'ITEM_GROUP_VIEW' },
    { label: 'Item Categories', path: '/item-categories', category: 'Item Master', permission: 'ITEM_CATEGORY_VIEW' },
    { label: 'Specifications', path: '/specifications', category: 'Item Master', permission: 'SPECIFICATION_VIEW' },
    { label: 'Filter Grades', path: '/filter-grades', category: 'Item Master', permission: 'FILTER_GRADE_VIEW' },
    { label: 'Drawing Master', path: '/drawing-master', category: 'Item Master', permission: 'FILTER_GRADE_VIEW' },
    { label: 'Units of Measure', path: '/uoms', category: 'Item Master', permission: 'UOM_VIEW' },
    { label: 'Party Master', path: '/clients', category: 'Master', permission: ['PARTY_VIEW', 'CLIENT_VIEW'] },
    { label: 'Terms Master', path: '/terms', category: 'Master', permission: ['TERM_VIEW', 'TERMS_VIEW', 'QUOTATION_VIEW'] },
    { label: 'Requirement / Enquiry', path: '/requirements', category: 'Commercial', permission: 'REQUIREMENT_VIEW' },
    { label: 'Quotation Register', path: '/quotations', category: 'Commercial', permission: 'QUOTATION_VIEW' },
    { label: 'Sales Orders', path: '/sales-orders', category: 'Commercial', permission: 'SALES_ORDER_VIEW' },
    { label: 'Master BOMs', path: '/master-boms', category: 'BOM', permission: 'BOM_VIEW' },
    { label: 'Order BOMs', path: '/order-boms', category: 'BOM', permission: 'ORDER_BOM_VIEW' },
    { label: 'Work Orders', path: '/work-orders', category: 'Production', permission: 'WORK_ORDER_VIEW' },
    { label: 'Certificate Inspections (QC)', path: '/qc/certificate-inspections', category: 'Quality Control', permission: ['QC_CERTIFICATE_VIEW', 'QC_COIL_INSPECTION_VIEW'] },
    { label: 'Pre-Test Certificate', path: '/certificates/pre-test', category: 'Certificates', permission: ['CERTIFICATE_VIEW', 'CERTIFICATE_CREATE'] },
    { label: 'Employee Master', path: '/employees', category: 'Organization', permission: 'EMPLOYEE_VIEW' },
    { label: 'Employee Tracking', path: '/employee-tracking', category: 'Organization', permission: 'employee_tracking.view' },
    { label: 'User Accounts', path: '/users', category: 'Security', permission: 'USER_VIEW' },
    { label: 'Role Management', path: '/roles', category: 'Security', permission: 'ROLE_VIEW' },
    { label: 'Raw Material Price Approvals', path: '/raw-material-price-approvals', category: 'Administration', permission: 'RAW_MATERIAL_PRICE_APPROVE' },
  ].filter((item) => !item.hidden && (!item.permission || hasPermission(item.permission)));

const filteredQuickJumps = quickJumpItems.filter((i) =>
  i.label.toLowerCase().includes(searchQuery.toLowerCase()) ||
  i.category.toLowerCase().includes(searchQuery.toLowerCase())
);

// Helper to recursively filter navigation items by user permissions and visibility
const filterMenuItem = (navItem) => {
  if (navItem.hidden) {
    return null;
  }
  if (navItem.isGroup) {
    const visibleChildren = navItem.children
      .map((child) => filterMenuItem(child))
      .filter(Boolean);
    const hasOwnPermission = !navItem.permission || (Array.isArray(navItem.permission) ? navItem.permission.some((p) => hasPermission(p)) : hasPermission(navItem.permission));
    const canViewOwnPath = Boolean(navItem.path) && hasOwnPermission;
    if (visibleChildren.length === 0 && !canViewOwnPath) return null;
    return {
      ...navItem,
      path: canViewOwnPath ? navItem.path : undefined,
      children: visibleChildren,
    };
  }
  if (navItem.adminOnly && !isAdmin) {
    return null;
  }
  if (!navItem.permission || (Array.isArray(navItem.permission) ? navItem.permission.some((p) => hasPermission(p)) : hasPermission(navItem.permission))) {
    return navItem;
  }
  return null;
};

// Helper to determine if a menu item or any of its nested children are active
const isItemActive = (navItem) => {
  if (navItem.isGroup) {
    const childActive = navItem.children?.some((child) => isItemActive(child));
    const ownActive = navItem.path ? location.pathname.startsWith(navItem.path) : false;
    return Boolean(ownActive || childActive);
  }
  if (navItem.path === '/clients') {
    return location.pathname.startsWith('/clients') || location.pathname.startsWith('/parties');
  }
  if (navItem.path === '/requirements') {
    return location.pathname.startsWith('/requirements') || location.pathname.startsWith('/enquiries');
  }
  return location.pathname.startsWith(navItem.path);
};

const breadcrumbs = getBreadcrumbs();
const isSidebarExpanding = isMobile ? mobileOpen : !collapsed;
const sidebarTimingClass = isSidebarExpanding
  ? 'duration-200 ease-out'
  : 'duration-[180ms] ease-out';

return (
  <div className="flex h-screen w-full bg-slate-100 text-slate-800 overflow-hidden font-sans select-none">

    {/* MOBILE BACKDROP OVERLAY */}
    {isMobile && mobileOpen && (
      <div
        className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-40 transition-opacity duration-300"
        onClick={() => dispatch(setMobileSidebarOpen(false))}
      />
    )}

    {/* SIDEBAR CONTAINER */}
    <aside
      ref={sidebarRef}
      onMouseEnter={hoverMode ? handleSidebarAreaMouseEnter : undefined}
      onMouseLeave={hoverMode ? handleSidebarAreaMouseLeave : undefined}
      onTouchStart={handleTouchInteraction}
      data-collapsed={collapsed && !isMobile ? 'true' : 'false'}
      data-hover-mode={hoverMode ? 'true' : 'false'}
      className={`
          fixed lg:static top-0 bottom-0 left-0 z-50
          bg-slate-900 text-slate-200 flex flex-col shrink-0 overflow-hidden
          border-r border-slate-800 shadow-xl lg:shadow-none
          sidebar-smooth will-change-[width,transform]
          transition-[width,transform] ${sidebarTimingClass} motion-reduce:transition-none
          ${isMobile ? (mobileOpen ? 'translate-x-0 w-60' : '-translate-x-full w-60') : (collapsed ? 'w-[60px]' : 'w-60')}
        `}
    >
      {/* Sidebar Brand Header */}
      <div className={`h-14 px-3 border-b border-slate-800/80 flex items-center justify-between overflow-hidden shrink-0 bg-white transition-all ${sidebarTimingClass} motion-reduce:transition-none`}>
        <div className="flex items-center justify-center overflow-hidden py-1 w-full">
          <img
            src="/logo.png"
            alt="Netfil Clean Solutions"
            className={`object-contain transition-[width,height] ${sidebarTimingClass} motion-reduce:transition-none ${collapsed && !isMobile ? 'h-7 w-7' : 'h-8 w-[148px]'}`}
          />
        </div>

        {/* Close button for mobile drawer */}
        {isMobile && (
          <button
            type="button"
            onClick={() => dispatch(setMobileSidebarOpen(false))}
            className="p-1 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors shrink-0"
          >
            <X size={18} />
          </button>
        )}
      </div>

      {/* Sidebar Nav Links */}
      <nav className="p-2 flex-1 overflow-y-auto overflow-x-hidden space-y-3 custom-scrollbar">
        {menuSections.map((section, sIdx) => {
          const visibleItems = section.items
            .map((item) => filterMenuItem(item))
            .filter(Boolean);

          if (visibleItems.length === 0) return null;

          return (
            <div key={sIdx} className="space-y-1">
              {/* Section Title */}
              <div
                className={`
                    text-[10px] uppercase tracking-wider text-slate-400 px-2.5 font-bold font-mono
                    transition-[max-height,opacity,padding] ${sidebarTimingClass} motion-reduce:transition-none overflow-hidden whitespace-nowrap
                    ${collapsed && !isMobile ? 'opacity-0 max-h-0 py-0' : 'opacity-100 max-h-7 py-1'}
                  `}
              >
                {section.title}
              </div>

              {visibleItems.map((item) => {
                if (item.isGroup) {
                  const isExpanded = !!expandedGroups[item.id];
                  const isChildActive = isItemActive(item);
                  const GroupIcon = item.icon;

                  return (
                    <div key={item.id} className="space-y-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          if (collapsed && !isMobile) {
                            if (hoverMode) {
                              setSidebarHovered(true);
                            } else {
                              dispatch(setSidebarCollapsed(false));
                            }
                            dispatch(setNavGroups({ [item.id]: true }));
                          } else {
                            toggleGroup(item.id);
                          }
                        }}
                        title={collapsed && !isMobile ? item.label : undefined}
                        className={`
                            w-full flex items-center justify-between pl-[13px] pr-2.5 py-2 rounded-lg text-xs font-medium
                            transition-[background-color,color,box-shadow] duration-200 ease-out group cursor-pointer overflow-hidden
                            ${isChildActive ? 'text-blue-400 font-semibold bg-slate-800/80 shadow-xs' : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'}
                          `}
                      >
                        <div className="flex items-center min-w-0 overflow-hidden">
                          <GroupIcon size={17} className={`shrink-0 transition-colors duration-200 ${isChildActive ? 'text-blue-400' : 'text-slate-400 group-hover:text-slate-200'}`} />
                          <span
                            className={`
                                ml-2.5 whitespace-nowrap transition-opacity ${sidebarTimingClass} motion-reduce:transition-none
                                ${collapsed && !isMobile ? 'opacity-0' : 'opacity-100'}
                              `}
                          >
                            {item.label}
                          </span>
                        </div>
                        <div
                          className={`
                              transition-[width,opacity,transform] ${sidebarTimingClass} motion-reduce:transition-none shrink-0 overflow-hidden
                              ${collapsed && !isMobile ? 'opacity-0 w-0' : 'opacity-100 w-3.5'}
                              ${isExpanded ? 'rotate-180 text-blue-400' : 'text-slate-500'}
                            `}
                        >
                          <ChevronDown size={14} />
                        </div>
                      </button>

                      {/* Accordion Submenu (CSS grid 0fr -> 1fr with subtle opacity transition) */}
                      <div
                        className={`
                            grid transition-[grid-template-rows,opacity] ${sidebarTimingClass} motion-reduce:transition-none
                            ${collapsed && !isMobile
                            ? 'grid-rows-[0fr] opacity-0 ml-0 mt-0 pointer-events-none'
                            : (isExpanded ? 'grid-rows-[1fr] opacity-100 ml-3 mt-0.5' : 'grid-rows-[0fr] opacity-0 ml-3 mt-0 pointer-events-none')}
                          `}
                      >
                        <div className="min-h-0 overflow-hidden pl-2.5 border-l border-slate-800/80 space-y-0.5">
                        {item.children.map((child) => {
                          if (child.isGroup) {
                            const isSubExpanded = !!expandedGroups[child.id];
                            const isSubChildActive = child.children?.some((subChild) => isItemActive(subChild));
                            const isSubOwnActive = child.path ? location.pathname.startsWith(child.path) : false;
                            const isSubActive = isSubOwnActive || isSubChildActive;
                            const SubGroupIcon = child.icon;

                            return (
                              <div key={child.id} className="space-y-0.5">
                                {child.path ? (
                                  <NavLink
                                    to={child.path}
                                    title={child.label}
                                    onClick={(e) => {
                                      if (location.pathname === child.path) {
                                        e.preventDefault();
                                        toggleGroup(child.id);
                                      } else {
                                        dispatch(setNavGroups({ [child.id]: true }));
                                        handleNavLinkClick();
                                      }
                                    }}
                                    className={`
                                        w-full flex items-center justify-between px-2 py-1.5 rounded-md text-[12px] font-medium
                                        transition-all duration-200 group cursor-pointer overflow-hidden
                                        ${isSubOwnActive
                                        ? 'bg-blue-600 text-white shadow-xs font-semibold'
                                        : (isSubActive ? 'text-blue-400 font-semibold bg-slate-800/80 shadow-xs' : 'text-slate-300 hover:bg-slate-800/60 hover:text-white')}
                                      `}
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      <SubGroupIcon size={14} className={`shrink-0 transition-colors ${isSubOwnActive ? 'text-white' : (isSubActive ? 'text-blue-400' : 'text-slate-400 group-hover:text-slate-200')}`} />
                                      <span className="truncate">{child.label}</span>
                                    </div>
                                    <div
                                      className={`
                                          transition-transform duration-[180ms] ease-out motion-reduce:transition-none shrink-0
                                          ${isSubExpanded ? (isSubOwnActive ? 'rotate-180 text-white' : 'rotate-180 text-blue-400') : (isSubOwnActive ? 'text-white/80' : 'text-slate-500')}
                                        `}
                                    >
                                      <ChevronDown size={13} />
                                    </div>
                                  </NavLink>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => toggleGroup(child.id)}
                                    title={child.label}
                                    className={`
                                        w-full flex items-center justify-between px-2 py-1.5 rounded-md text-[12px] font-medium
                                        transition-all duration-200 group cursor-pointer overflow-hidden
                                        ${isSubActive ? 'text-blue-400 font-semibold bg-slate-800/80 shadow-xs' : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'}
                                      `}
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      <SubGroupIcon size={14} className={`shrink-0 transition-colors ${isSubActive ? 'text-blue-400' : 'text-slate-400 group-hover:text-slate-200'}`} />
                                      <span className="truncate">{child.label}</span>
                                    </div>
                                    <div
                                      className={`
                                          transition-transform duration-[180ms] ease-out motion-reduce:transition-none shrink-0
                                          ${isSubExpanded ? 'rotate-180 text-blue-400' : 'text-slate-500'}
                                        `}
                                    >
                                      <ChevronDown size={13} />
                                    </div>
                                  </button>
                                )}

                                {/* Nested Submenu */}
                                <div
                                  className={`
                                      grid ml-2.5 transition-[grid-template-rows,opacity] ${sidebarTimingClass} motion-reduce:transition-none
                                      ${isSubExpanded ? 'grid-rows-[1fr] opacity-100 mt-0.5' : 'grid-rows-[0fr] opacity-0 mt-0 pointer-events-none'}
                                    `}
                                >
                                  <div className="min-h-0 overflow-hidden pl-2.5 border-l border-slate-800/60 space-y-0.5">
                                    {child.children.map((subChild) => {
                                      const SubChildIcon = subChild.icon;
                                      return (
                                        <NavLink
                                          key={subChild.path}
                                          to={subChild.path}
                                          onClick={handleNavLinkClick}
                                          className={({ isActive }) => `
                                              flex items-center gap-2 px-2 py-1.5 rounded-md text-[12px] font-medium
                                              transition-colors duration-200 relative group whitespace-nowrap
                                              ${isActive
                                              ? 'bg-blue-600 text-white shadow-xs font-semibold'
                                              : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'}
                                            `}
                                        >
                                          <SubChildIcon size={13} className="shrink-0" />
                                          <span className="truncate">{subChild.label}</span>
                                        </NavLink>
                                      );
                                    })}
                                  </div>
                                </div>
                              </div>
                            );
                          }

                          const ChildIcon = child.icon;
                          const isDirectActive = (child.path === '/clients' && (location.pathname.startsWith('/clients') || location.pathname.startsWith('/parties'))) ||
                            (child.path === '/requirements' && (location.pathname.startsWith('/requirements') || location.pathname.startsWith('/enquiries')));

                          return (
                            <NavLink
                              key={child.path}
                              to={child.path}
                              onClick={handleNavLinkClick}
                              className={({ isActive }) => `
                                  flex items-center gap-2 px-2 py-1.5 rounded-md text-[12.5px] font-medium
                                  transition-colors duration-200 relative group whitespace-nowrap
                                  ${(isActive || isDirectActive)
                                  ? 'bg-blue-600 text-white shadow-xs font-semibold'
                                  : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'}
                                `}
                            >
                              <ChildIcon size={14} className="shrink-0" />
                              <span className="truncate flex-1">{child.label}</span>
                              {child.badge && (
                                <span className="text-[9.5px] px-1.5 py-0.2 rounded bg-slate-800 text-slate-400 border border-slate-700 font-semibold shrink-0">
                                  {child.badge}
                                </span>
                              )}
                            </NavLink>
                          );
                        })}
                        </div>
                      </div>
                    </div>
                  );
                }

                // Single NavLink item
                const Icon = item.icon;

                return (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    onClick={handleNavLinkClick}
                    title={collapsed && !isMobile ? item.label : undefined}
                    className={({ isActive }) => `
                        flex items-center pl-[13px] pr-2.5 py-2 rounded-lg text-xs font-medium
                        transition-[background-color,color,box-shadow] duration-200 ease-out group overflow-hidden whitespace-nowrap
                        ${isActive
                        ? 'bg-blue-600 text-white shadow-xs font-semibold'
                        : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'}
                      `}
                  >
                    <Icon size={17} className="shrink-0 text-slate-400 group-hover:text-slate-200 transition-colors duration-200" />
                    <span
                      className={`
                          ml-2.5 whitespace-nowrap transition-opacity ${sidebarTimingClass} motion-reduce:transition-none
                          ${collapsed && !isMobile ? 'opacity-0' : 'opacity-100'}
                        `}
                    >
                      {item.label}
                    </span>
                  </NavLink>
                );
              })}
            </div>
          );
        })}
      </nav>

      {/* Sidebar Footer User Info */}
      <div className="p-2 border-t border-slate-800/80 bg-slate-950/40">
        <div className="flex items-center justify-between p-1.5 rounded-lg bg-slate-900 border border-slate-800 overflow-hidden">
          <div className="flex items-center min-w-0">
            <div className="w-7 h-7 rounded-full bg-blue-600 text-white font-bold flex items-center justify-center text-xs shrink-0">
              {user?.username?.charAt(0).toUpperCase() || 'A'}
            </div>
            <div
              className={`
                  ml-2 transition-opacity ${sidebarTimingClass} motion-reduce:transition-none overflow-hidden whitespace-nowrap min-w-0
                  ${collapsed && !isMobile ? 'opacity-0' : 'opacity-100'}
                `}
            >
              <div className="text-xs font-semibold text-white truncate">
                {user?.employee?.fullName || user?.username || 'Admin'}
              </div>
              <div className="text-[10px] text-slate-400 truncate">NETFIL Workspace</div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Sign Out"
            className={`
                rounded-md text-slate-400 hover:text-red-400 hover:bg-slate-800 transition-[width,opacity,padding,color,background-color] ${sidebarTimingClass} motion-reduce:transition-none cursor-pointer shrink-0 overflow-hidden
                ${collapsed && !isMobile ? 'opacity-0 w-0 p-0 pointer-events-none' : 'opacity-100 w-7 p-1'}
              `}
          >
            <LogOut size={15} />
          </button>
        </div>
      </div>
    </aside>

    {/* MAIN LAYOUT WRAPPER */}
    <div className={`flex-1 flex flex-col min-w-0 h-screen overflow-hidden bg-slate-100 sidebar-smooth transition-[width,margin] ${sidebarTimingClass} motion-reduce:transition-none`}>

      {/* TOP NAVBAR */}
      <header className="h-14 bg-white border-b border-slate-200/90 flex items-center justify-between px-4 lg:px-6 shadow-2xs z-30 shrink-0">

        {/* Left Controls: Hamburger + Breadcrumbs */}
        <div className="flex items-center gap-3">

          {/* Custom Animated Hamburger Button / Desktop Hover Trigger */}
          <button
            ref={triggerRef}
            type="button"
            onClick={toggleSidebar}
            onMouseEnter={hoverMode ? handleSidebarAreaMouseEnter : undefined}
            onMouseLeave={hoverMode ? handleSidebarAreaMouseLeave : undefined}
            onTouchStart={handleTouchInteraction}
            aria-label={isMobile ? (mobileOpen ? 'Close Menu' : 'Open Menu') : (hoverMode ? 'Sidebar Hover Trigger' : (collapsed ? 'Expand Sidebar' : 'Collapse Sidebar'))}
            className={`p-1.5 rounded-lg text-slate-700 bg-slate-100 hover:bg-slate-200/80 hover:text-slate-900 transition-all motion-reduce:transition-none border border-slate-200 shadow-2xs group ${hoverMode ? 'cursor-default' : 'active:scale-95 cursor-pointer'}`}
            title={isMobile ? (mobileOpen ? 'Close Menu' : 'Open Menu') : (hoverMode ? 'Hover to expand sidebar' : (collapsed ? 'Expand Sidebar' : 'Collapse Sidebar'))}
          >
            {/* Morphing Hamburger Icon */}
            <div className="w-5 h-5 flex flex-col justify-center items-center gap-1">
              <span className={`h-0.5 bg-current rounded-full transition-all ${sidebarTimingClass} motion-reduce:transition-none ${collapsed ? 'w-4' : 'w-4'}`} />
              <span className={`h-0.5 bg-current rounded-full transition-all ${sidebarTimingClass} motion-reduce:transition-none ${collapsed ? 'w-2.5' : 'w-3.5'}`} />
              <span className={`h-0.5 bg-current rounded-full transition-all ${sidebarTimingClass} motion-reduce:transition-none ${collapsed ? 'w-3.5' : 'w-2.5'}`} />
            </div>
          </button>

          {/* Breadcrumb Navigation */}
          <nav className="hidden sm:flex items-center gap-2 text-xs">
            <span className="text-slate-400 font-medium">NETFIL</span>
            {breadcrumbs.map((crumb, idx) => (
              <React.Fragment key={idx}>
                <ChevronRight size={13} className="text-slate-300" />
                <span className={idx === breadcrumbs.length - 1 ? 'font-semibold text-slate-900' : 'text-slate-500 font-medium'}>
                  {crumb.label}
                </span>
              </React.Fragment>
            ))}
          </nav>

        </div>

        {/* Center Command Quick Search Trigger */}
        <div className="hidden md:flex items-center flex-1 max-w-sm mx-6">
          <button
            type="button"
            onClick={() => dispatch(setSearchModalOpen(true))}
            className="w-full flex items-center justify-between px-3 py-1.5 rounded-lg bg-slate-100/90 hover:bg-slate-100 border border-slate-200/80 text-xs text-slate-500 transition-all shadow-2xs group cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <Search size={14} className="text-slate-400 group-hover:text-blue-600 transition-colors" />
              <span>Search pages, modules, or BOMs...</span>
            </div>
            <div className="flex items-center gap-1 font-mono text-[10px] text-slate-400 bg-white border border-slate-200 px-1.5 py-0.5 rounded shadow-2xs">
              <Command size={10} /> K
            </div>
          </button>
        </div>

        {/* Right Controls: User Menu */}
        <div className="flex items-center gap-2.5">

          {/* User Profile Pill & Dropdown */}
          <div className="relative" ref={userMenuRef}>
            <button
              type="button"
              onClick={() => setUserMenuOpen(!userMenuOpen)}
              className="flex items-center gap-2 p-1 rounded-lg hover:bg-slate-100 transition-all border border-transparent hover:border-slate-200 cursor-pointer"
            >
              <div className="w-7 h-7 rounded-full bg-blue-600 text-white font-semibold flex items-center justify-center text-xs shadow-2xs">
                {user?.employee?.fullName?.charAt(0).toUpperCase() || user?.username?.charAt(0).toUpperCase() || 'A'}
              </div>
              <div className="hidden sm:flex flex-col text-left leading-tight">
                <span className="font-semibold text-xs text-slate-900">
                  {user?.employee?.fullName || user?.username || 'Admin User'}
                </span>
                <span className="text-[10.5px] text-slate-500">
                  {user?.roles && user.roles.length > 0
                    ? (typeof user.roles[0] === 'string' ? user.roles[0] : user.roles[0].roleName)
                    : 'System Admin'}
                </span>
              </div>
              <ChevronDown size={14} className="text-slate-400 hidden sm:block" />
            </button>

            {/* User Dropdown Popover */}
            {userMenuOpen && (
              <div className="absolute right-0 mt-2 w-56 bg-white border border-slate-200 rounded-2xl shadow-xl z-50 animate-fadeIn p-1.5 text-xs">
                <div className="px-3 py-2 border-b border-slate-100 mb-1">
                  <p className="font-semibold text-slate-900">{user?.employee?.fullName || user?.username}</p>
                  <p className="text-[11px] text-slate-500 truncate">{user?.employee?.email || 'admin@netfil-erp.local'}</p>
                </div>
                <button
                  onClick={() => { setUserMenuOpen(false); navigate('/users'); }}
                  className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 text-slate-700 flex items-center gap-2 cursor-pointer"
                >
                  <User size={14} />
                  <span>User Account & Security</span>
                </button>
                <button
                  onClick={() => { setUserMenuOpen(false); navigate('/employees'); }}
                  className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 text-slate-700 flex items-center gap-2 cursor-pointer"
                >
                  <Building2 size={14} />
                  <span>Organization Matrix</span>
                </button>
                <div className="border-t border-slate-100 my-1" />
                <button
                  onClick={handleLogout}
                  className="w-full text-left px-3 py-2 rounded-lg hover:bg-red-50 text-red-600 flex items-center gap-2 font-medium cursor-pointer"
                >
                  <LogOut size={14} />
                  <span>Sign Out</span>
                </button>
              </div>
            )}
          </div>

        </div>

      </header>

      {/* PAGE CONTENT CONTAINER */}
      <main className="flex-1 overflow-y-auto p-4 lg:p-6">
        <Outlet />
      </main>
    </div>

    {/* QUICK JUMP COMMAND SEARCH DIALOG (⌘K) */}
    {searchOpen && (
      <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs z-50 flex items-start justify-center pt-20 p-4 animate-fadeIn">
        <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden">
          <div className="p-3 border-b border-slate-200 flex items-center gap-2.5">
            <Search size={18} className="text-slate-400" />
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => dispatch(setSearchQuery(e.target.value))}
              placeholder="Jump to page or module..."
              className="w-full text-sm bg-transparent outline-none text-slate-900 placeholder-slate-400"
            />
            <button
              onClick={() => dispatch(setSearchModalOpen(false))}
              className="p-1 rounded text-slate-400 hover:text-slate-600"
            >
              <X size={16} />
            </button>
          </div>
          <div className="p-2 max-h-72 overflow-y-auto space-y-1">
            {filteredQuickJumps.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-400">No matching pages found</div>
            ) : (
              filteredQuickJumps.map((item, idx) => (
                <button
                  key={idx}
                  onClick={() => {
                    dispatch(setSearchModalOpen(false));
                    dispatch(setSearchQuery(''));
                    navigate(item.path);
                  }}
                  className="w-full text-left px-3 py-2 rounded-lg hover:bg-blue-50 hover:text-blue-700 flex items-center justify-between text-xs text-slate-700 transition-colors cursor-pointer group"
                >
                  <span className="font-semibold">{item.label}</span>
                  <span className="text-[10.5px] px-2 py-0.5 rounded bg-slate-100 group-hover:bg-blue-100 text-slate-500 group-hover:text-blue-800">
                    {item.category}
                  </span>
                </button>
              ))
            )}
          </div>
          <div className="p-2.5 bg-slate-50 border-t border-slate-200 text-[11px] text-slate-500 flex justify-between">
            <span>Use <kbd className="font-mono bg-white px-1 border rounded">↑</kbd> <kbd className="font-mono bg-white px-1 border rounded">↓</kbd> to navigate</span>
            <span><kbd className="font-mono bg-white px-1 border rounded">ESC</kbd> to close</span>
          </div>
        </div>
      </div>
    )}

  </div>
);
};

export default MainLayout;
