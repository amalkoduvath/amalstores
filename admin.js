/**
 * AMAL STORES - Admin Dashboard API Client & Helpers
 * Handles backend REST API communication for the admin portal.
 */

const LIVE_BACKEND_URL = 'https://amalstores.onrender.com/api';

function getApiBaseUrl() {
  if (typeof window !== 'undefined') {
    // 1. Custom override from localStorage if set
    const customApi = localStorage.getItem('aura_api_base_url');
    if (customApi) return customApi;

    // 2. Existing window.API_BASE_URL if set by store.js and not default localhost on production
    const proto = window.location.protocol;
    const host = window.location.hostname;

    // 3. Localhost / local file development
    if (proto === 'file:' || !host || host === 'localhost' || host === '127.0.0.1') {
      return 'http://localhost:5000/api';
    }

    // 4. Live production (amalstores.vercel.app):
    // Use relative '/api' proxied via vercel.json rewrites
    return '/api';
  }
  return 'http://localhost:5000/api';
}

const API_BASE_URL = getApiBaseUrl();
if (typeof window !== 'undefined') {
  window.API_BASE_URL = API_BASE_URL;
  window.LIVE_BACKEND_URL = LIVE_BACKEND_URL;
  window.getApiBaseUrl = getApiBaseUrl;
}

// Cache for backend-fetched data
let cachedApiProducts = null;
let cachedApiOrders = null;
let apiReachable = false;

// ── Non-Blocking Server Warmup Banner Helper ─────────────────────────
function showServerWarmupBanner(show, msg) {
  if (typeof document === 'undefined') return;
  const banner = document.getElementById('serverWarmupBanner');
  const text = document.getElementById('serverWarmupText');
  if (!banner) return;
  if (show) {
    if (text && msg) text.textContent = msg;
    banner.classList.remove('hidden');
    banner.style.display = 'flex';
  } else {
    banner.classList.add('hidden');
    banner.style.display = 'none';
  }
}

// ── Timeout & Abort Wrapper (8s Default, 2.5s Warmup Notice) ─────────
async function fetchWithTimeout(url, options = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  let slowWarningTimer = null;
  let hardAbortTimer = null;

  // Render cold start indicator after 2.5s
  slowWarningTimer = setTimeout(() => {
    showServerWarmupBanner(true, 'Connecting to server... (waking cloud backend)');
  }, 2500);

  // Hard timeout at timeoutMs
  hardAbortTimer = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    clearTimeout(slowWarningTimer);
    clearTimeout(hardAbortTimer);
    showServerWarmupBanner(false);
    return res;
  } catch (err) {
    clearTimeout(slowWarningTimer);
    clearTimeout(hardAbortTimer);
    if (err.name === 'AbortError') {
      console.warn(`[Admin API] Request to ${url} timed out after ${timeoutMs}ms.`);
      showServerWarmupBanner(true, 'Server responding slowly – operating in offline cache mode');
      setTimeout(() => showServerWarmupBanner(false), 3500);
    }
    throw err;
  }
}

// ── API Helper: Fetch products from backend ───────────────────────────
async function apiFetchProducts() {
  const apiBase = getApiBaseUrl();
  try {
    let res = await fetchWithTimeout(`${apiBase}/products`, {}, 8000);
    // If relative /api failed on live site, attempt direct Render backend fallback
    if (!res.ok && apiBase === '/api') {
      try {
        const fallbackRes = await fetchWithTimeout(`${LIVE_BACKEND_URL}/products`, {}, 8000);
        if (fallbackRes.ok) res = fallbackRes;
      } catch (_) {}
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (json && json.success && Array.isArray(json.data)) {
      cachedApiProducts = json.data;
      apiReachable = true;
      console.log(`[Admin API] Loaded ${json.data.length} products from backend (${json.source})`);
      return json.data;
    }
  } catch (err) {
    console.warn('[Admin API] Backend products unreachable/timed out, using local data:', err.message);
    apiReachable = false;
  }
  return null;
}

// ── API Helper: Fetch orders from backend ─────────────────────────────
async function apiFetchOrders() {
  const apiBase = getApiBaseUrl();
  try {
    let res = await fetchWithTimeout(`${apiBase}/orders`, {}, 8000);
    // If relative /api failed on live site, attempt direct Render backend fallback
    if (!res.ok && apiBase === '/api') {
      try {
        const fallbackRes = await fetchWithTimeout(`${LIVE_BACKEND_URL}/orders`, {}, 8000);
        if (fallbackRes.ok) res = fallbackRes;
      } catch (_) {}
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (json && json.success && Array.isArray(json.data)) {
      cachedApiOrders = json.data;
      console.log(`[Admin API] Loaded ${json.data.length} orders from backend`);
      return json.data;
    }
  } catch (err) {
    console.warn('[Admin API] Backend orders unreachable/timed out, using local data:', err.message);
  }
  return null;
}

// ── API Helper: Create product on backend ─────────────────────────────
async function apiCreateProduct(payload) {
  const apiBase = getApiBaseUrl();
  const targetUrl = `${apiBase}/products`;
  try {
    let res = await fetchWithTimeout(targetUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }, 8000);
    if (!res.ok && apiBase === '/api') {
      try {
        res = await fetchWithTimeout(`${LIVE_BACKEND_URL}/products`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }, 8000);
      } catch (_) {}
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (json && json.success) {
      console.log('[Admin API] Product created on backend:', json.data?.name || payload.name);
      return json.data;
    }
  } catch (err) {
    console.warn(`[Admin API] Failed to POST product to ${targetUrl}:`, err.message);
  }
  return null;
}

// ── API Helper: Update product on backend ─────────────────────────────
async function apiUpdateProduct(id, payload) {
  const apiBase = getApiBaseUrl();
  try {
    let res = await fetchWithTimeout(`${apiBase}/products/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }, 8000);
    if (!res.ok && apiBase === '/api') {
      try {
        res = await fetchWithTimeout(`${LIVE_BACKEND_URL}/products/${id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }, 8000);
      } catch (_) {}
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (json && json.success) {
      console.log('[Admin API] Product updated on backend:', id);
      return json.data;
    }
  } catch (err) {
    console.warn('[Admin API] Failed to PUT product on backend:', err.message);
  }
  return null;
}

// ── API Helper: Delete product on backend ─────────────────────────────
async function apiDeleteProduct(id) {
  const apiBase = getApiBaseUrl();
  try {
    let res = await fetchWithTimeout(`${apiBase}/products/${id}`, {
      method: 'DELETE',
    }, 8000);
    if (!res.ok && apiBase === '/api') {
      try {
        res = await fetchWithTimeout(`${LIVE_BACKEND_URL}/products/${id}`, {
          method: 'DELETE',
        }, 8000);
      } catch (_) {}
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (json && json.success) {
      console.log('[Admin API] Product deleted on backend:', id);
      return true;
    }
  } catch (err) {
    console.warn('[Admin API] Failed to DELETE product on backend:', err.message);
  }
  return false;
}

// ── API Helper: Toggle stock on backend ───────────────────────────────
async function apiToggleStock(id, newStockStatus) {
  const apiBase = getApiBaseUrl();
  try {
    let res = await fetchWithTimeout(`${apiBase}/products/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stockStatus: newStockStatus }),
    }, 8000);
    if (!res.ok && apiBase === '/api') {
      try {
        res = await fetchWithTimeout(`${LIVE_BACKEND_URL}/products/${id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ stockStatus: newStockStatus }),
        }, 8000);
      } catch (_) {}
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (json && json.success) return json.data;
  } catch (err) {
    console.warn('[Admin API] Failed to toggle stock on backend:', err.message);
  }
  return null;
}

// ── Action Buttons Order Status Handler ──────────────────────────────
async function handleStatusUpdate(orderId, newStatus, btnElement) {
  let originalBtnHTML = '';
  if (btnElement) {
    originalBtnHTML = btnElement.innerHTML;
    btnElement.disabled = true;
    btnElement.classList.add('opacity-75', 'cursor-not-allowed');
    btnElement.innerHTML = '<span>Updating…</span>';
  }

  // 1. Resolve MongoDB _id and clean orderId reference
  let targetId = typeof orderId === 'object' && orderId !== null ? (orderId._id || orderId.orderId || orderId.id) : orderId;
  let mongoId = null;

  const ordersList = Array.isArray(cachedApiOrders) ? cachedApiOrders : (window.AURA_DB ? window.AURA_DB.getOrders() : []);
  const matchedOrder = ordersList.find(o => o._id === targetId || o.orderId === targetId || o.id === targetId);

  if (matchedOrder && matchedOrder._id && /^[0-9a-fA-F]{24}$/.test(String(matchedOrder._id))) {
    mongoId = String(matchedOrder._id);
    targetId = mongoId; // Prioritize MongoDB ObjectId for backend resolution
  } else if (typeof targetId === 'string' && /^[0-9a-fA-F]{24}$/.test(targetId)) {
    mongoId = targetId;
  }

  // 2. Optimistic local update so UI reflects the progression instantly
  if (window.AURA_DB) {
    try { window.AURA_DB.updateOrderStatus(targetId, newStatus); } catch (_) {}
  }

  const payload = {
    status: newStatus,
    _id: mongoId || undefined,
    id: targetId,
    orderId: matchedOrder?.orderId || (!mongoId ? targetId : undefined),
  };

  try {
    const apiBase = getApiBaseUrl();
    const patchPath = `/orders/${encodeURIComponent(targetId)}`;
    let res = await fetchWithTimeout(`${apiBase}${patchPath}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }, 8000);

    // If relative /api returned 404 or failed, retry directly against live Render backend
    if ((res.status === 404 || !res.ok) && apiBase === '/api') {
      try {
        console.warn(`[Admin API] Retrying PATCH on direct backend: ${LIVE_BACKEND_URL}${patchPath}`);
        const fallbackRes = await fetchWithTimeout(`${LIVE_BACKEND_URL}${patchPath}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }, 8000);
        if (fallbackRes.ok) res = fallbackRes;
      } catch (_) {}
    }

    if (res.ok) {
      if (typeof window.showToast === 'function') {
        window.showToast(`${newStatus} ✓`, 'success');
      }
      return true;
    } else {
      console.warn(`[Admin API] PATCH /api/orders/${targetId} responded with status:`, res.status);
      if (typeof window.showToast === 'function') {
        window.showToast(`Updated locally (server sync: ${res.status})`, 'info');
      }
    }
  } catch (err) {
    if (err.name === 'AbortError') {
      console.warn('[Admin API] PATCH request timed out');
      if (typeof window.showToast === 'function') {
        window.showToast('Server slow – updated locally in offline mode', 'info');
      }
    } else {
      console.warn('[Admin API] Failed to update order status on backend:', err.message);
      if (typeof window.showToast === 'function') {
        window.showToast('Saved locally (offline mode)', 'info');
      }
    }
  } finally {
    // Always reset button state – never leave it stuck on "Updating…"
    if (btnElement) {
      btnElement.disabled = false;
      btnElement.classList.remove('opacity-75', 'cursor-not-allowed');
      btnElement.innerHTML = originalBtnHTML;
    }
    if (typeof window.loadLiveOrders === 'function') {
      window.loadLiveOrders();
    } else if (typeof window.loadOrdersData === 'function') {
      window.loadOrdersData();
    }
  }
  return false;
}

// ── Admin PIN Verification Helper ────────────────────────────────────
async function apiVerifyPin(pin) {
  const cleanPin = String(pin || '').trim();
  const apiBase = getApiBaseUrl();
  try {
    let res = await fetchWithTimeout(`${apiBase}/orders/verify-pin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: cleanPin, confirmationPin: cleanPin }),
    }, 8000);
    if (!res.ok && apiBase === '/api') {
      try {
        res = await fetchWithTimeout(`${LIVE_BACKEND_URL}/orders/verify-pin`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pin: cleanPin, confirmationPin: cleanPin }),
        }, 8000);
      } catch (_) {}
    }
    if (res.ok) {
      const json = await res.json();
      if (json && json.success) return json.data;
    }
  } catch (err) {
    console.warn('[Admin API] Failed to verify PIN via backend:', err.message);
  }
  return null;
}

if (typeof window !== 'undefined') {
  window.apiVerifyPin = apiVerifyPin;
}

// Alias for backwards compatibility
const updateOrderStatusAction = handleStatusUpdate;
window.handleStatusUpdate = handleStatusUpdate;
