import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

const DEFAULT_TAB_ICON = '/logo.png';

function resolveTabIconHref(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return DEFAULT_TAB_ICON;
  const trimmed = rawUrl.trim();
  if (!trimmed) return DEFAULT_TAB_ICON;

  // Allow root-relative asset paths like /tab-icon.png
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    // Fall back to default icon on malformed URL
  }

  return DEFAULT_TAB_ICON;
}

function resolveTabIconType(href) {
  const cleanPath = href.split('?')[0].split('#')[0].toLowerCase();
  if (cleanPath.endsWith('.png')) return 'image/png';
  if (cleanPath.endsWith('.jpg') || cleanPath.endsWith('.jpeg')) return 'image/jpeg';
  if (cleanPath.endsWith('.svg')) return 'image/svg+xml';
  if (cleanPath.endsWith('.ico')) return 'image/x-icon';
  if (cleanPath.endsWith('.webp')) return 'image/webp';
  return null;
}

function escapeHtmlAttr(value) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function tabIconHtmlPlugin(tabIconHref) {
  const safeHref = escapeHtmlAttr(tabIconHref);
  const iconType = resolveTabIconType(tabIconHref);
  const typeAttr = iconType ? ` type="${iconType}"` : '';
  const tag = `<link id="app-favicon" rel="icon"${typeAttr} href="${safeHref}" />`;

  return {
    name: 'netfil-tab-icon-html',
    transformIndexHtml(html) {
      return html.replace(/<link\s+[^>]*rel="icon"[^>]*\/?>/i, tag);
    },
  };
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const rawTabIcon =
    env.VITE_TITLE_IMAGE_URL ||
    process.env.VITE_TITLE_IMAGE_URL ||
    env.VITE_FAVICON_URL ||
    process.env.VITE_FAVICON_URL ||
    '';
  const tabIconHref = resolveTabIconHref(rawTabIcon);
  const apiProxyTarget =
    env.VITE_API_PROXY_TARGET ||
    process.env.VITE_API_PROXY_TARGET ||
    'http://localhost:5001';

  return {
    plugins: [react(), tabIconHtmlPlugin(tabIconHref)],
    server: {
      port: 3000,
      proxy: {
        '/api': {
          target: apiProxyTarget,
          changeOrigin: true,
        },
      },
    },
  };
});


