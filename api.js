/**
 * AMAL STORES - Centralized API Service (api.js)
 * Guarantees all API requests target the backend (https://amalstores.onrender.com)
 * Prevents 404 routing errors on Vercel deployments.
 */

const API_BASE = (function() {
  if (typeof window !== 'undefined') {
    const custom = localStorage.getItem('aura_api_base_url');
    if (custom) return custom.replace(/\/api\/?$/, '').replace(/\/$/, '');

    const host = window.location.hostname;
    const proto = window.location.protocol;
    // Allow local development server when running locally
    if (proto === 'file:' || host === 'localhost' || host === '127.0.0.1') {
      return 'http://localhost:5000';
    }
  }
  return 'https://amalstores.onrender.com';
})();

if (typeof window !== 'undefined') {
  window.API_BASE = API_BASE;
  window.API_BASE_URL = `${API_BASE}/api`;
}

/**
 * Global API Fetch Wrapper
 * Automatically prepends API_BASE to every request so no relative /api/...
 * call ever hits the Vercel frontend host by mistake.
 */
async function apiFetch(endpoint, options = {}) {
  let cleanEndpoint = String(endpoint || '').trim();

  // Strip duplicate API_BASE if already present
  if (cleanEndpoint.startsWith(API_BASE)) {
    cleanEndpoint = cleanEndpoint.slice(API_BASE.length);
  }

  // Ensure leading slash
  if (!cleanEndpoint.startsWith('/')) {
    cleanEndpoint = '/' + cleanEndpoint;
  }

  // Auto-prepend /api if missing (except root health route)
  if (!cleanEndpoint.startsWith('/api') && cleanEndpoint !== '/health') {
    cleanEndpoint = '/api' + cleanEndpoint;
  }

  const fullUrl = `${API_BASE}${cleanEndpoint}`;
  return fetch(fullUrl, options);
}

/**
 * apiFetchWithTimeout(endpoint, options, timeoutMs)
 * AbortController-wrapped fetch to prevent UI freezing.
 */
async function apiFetchWithTimeout(endpoint, options = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await apiFetch(endpoint, { ...options, signal: controller.signal });
    clearTimeout(timer);
    return res;
  } catch (err) {
    clearTimeout(timer);
    throw err;
  }
}

/**
 * Immediate ping to /api/health on load so Render wakes up right away.
 */
function pingBackendHealth() {
  apiFetch('/api/health')
    .then(r => r.json())
    .then(data => {
      console.log('⚡ [Backend Awake] Server instance is online:', data);
      if (typeof window !== 'undefined') {
        window.isBackendAwake = true;
        const banner = document.getElementById('serverWarmupBanner');
        if (banner) banner.style.display = 'none';
      }
    })
    .catch(() => {
      console.log('⚡ [Backend Ping] Waking up Render server instance...');
    });
}

if (typeof window !== 'undefined') {
  window.apiFetch = apiFetch;
  window.apiFetchWithTimeout = apiFetchWithTimeout;
  window.pingBackendHealth = pingBackendHealth;
  // Trigger ping immediately on load
  pingBackendHealth();
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { API_BASE, apiFetch, apiFetchWithTimeout, pingBackendHealth };
}
