export const DESKTOP_SIDEBAR_BREAKPOINT = 1024;
export const HOVER_COLLAPSE_DELAY_MS = 40;
export const TOUCH_GHOST_MOUSE_GUARD_MS = 600;

/**
 * Determine whether the viewport width falls below the desktop breakpoint.
 */
export function isMobileViewport(width = typeof window !== 'undefined' ? window.innerWidth : DESKTOP_SIDEBAR_BREAKPOINT) {
  return Number(width) < DESKTOP_SIDEBAR_BREAKPOINT;
}

/**
 * Detect whether the active primary pointer supports true hover interactions
 * (desktop mouse / trackpad) rather than touch-only interaction.
 */
export function supportsHoverInteraction(
  matchMediaFn = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia.bind(window)
    : undefined
) {
  if (typeof matchMediaFn !== 'function') {
    return true;
  }
  const hoverQuery = matchMediaFn('(hover: hover)');
  if (hoverQuery && typeof hoverQuery.matches === 'boolean') {
    return hoverQuery.matches;
  }
  return true;
}

/**
 * Hover-based sidebar expand/collapse applies only on non-mobile viewports with hover capability.
 */
export function isDesktopHoverMode({ isMobile, supportsHover }) {
  return Boolean(!isMobile && supportsHover);
}

/**
 * Resolve the effective sidebar collapsed state across desktop hover and click/mobile modes.
 */
export function resolveEffectiveSidebarCollapsed({
  isMobile,
  supportsHover,
  sidebarHovered,
  persistedCollapsed,
}) {
  if (isDesktopHoverMode({ isMobile, supportsHover })) {
    return !sidebarHovered;
  }
  return Boolean(persistedCollapsed);
}

/**
 * Safely check whether a DOM container holds a target node without throwing
 * when browsers emit non-Node targets (e.g. `window` on viewport mouseleave).
 */
function safeContains(container, target) {
  if (!container || typeof container.contains !== 'function') {
    return false;
  }
  if (typeof Node === 'function' && container instanceof Node && !(target instanceof Node)) {
    return false;
  }
  try {
    return Boolean(container.contains(target));
  } catch {
    return false;
  }
}

/**
 * Check if a DOM node belongs to either the sidebar container or its desktop hover trigger.
 */
export function isNodeInsideSidebarArea(node, sidebarEl, triggerEl) {
  if (!node || typeof node !== 'object') return false;
  return safeContains(sidebarEl, node) || safeContains(triggerEl, node);
}
