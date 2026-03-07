// @ts-nocheck
/* ============================================================
   dashboard.js — Mobile-first dashboard controller
   ============================================================ */

// ---- Theme (Day / Night) ----

// ============================================================
// AUTO-UPDATE: Listen for new service worker activations
// ============================================================
if ('serviceWorker' in navigator) {
  // When a new SW takes control, show the update banner
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    showUpdateBanner();
  });
  // Also listen for messages from the SW (posted after activate)
  navigator.serviceWorker.addEventListener('message', e => {
    if (e.data && e.data.type === 'APP_UPDATED') {
      showUpdateBanner(e.data.version);
    }
  });
}

function showUpdateBanner(version) {
  // Don't show twice
  if (document.getElementById('appUpdateBanner')) return;
  const banner = document.createElement('div');
  banner.id = 'appUpdateBanner';
  banner.innerHTML = `
    <div style="
      position:fixed;top:0;left:0;right:0;z-index:99999;
      background:linear-gradient(90deg,#6c63ff,#a78bfa);
      color:#fff;padding:0.6rem 1rem;
      display:flex;align-items:center;justify-content:space-between;
      font-size:0.85rem;font-weight:600;box-shadow:0 2px 12px rgba(108,99,255,0.4);
      animation:slideDown 0.3s ease;
    ">
      <span>🎉 App updated with latest changes! Reload to apply.</span>
      <div style="display:flex;gap:0.5rem">
        <button onclick="location.reload()" style="
          background:#fff;color:#6c63ff;border:none;border-radius:8px;
          padding:0.3rem 0.85rem;font-weight:700;cursor:pointer;font-size:0.82rem
        ">Reload Now</button>
        <button onclick="document.getElementById('appUpdateBanner').remove()" style="
          background:rgba(255,255,255,0.2);color:#fff;border:none;border-radius:8px;
          padding:0.3rem 0.5rem;cursor:pointer;font-size:0.82rem
        ">✕</button>
      </div>
    </div>`;
  document.body.prepend(banner);
}

// Register SW update check — runs on every page focus
if ('serviceWorker' in navigator && window.location.port !== '5500') {
  navigator.serviceWorker.ready.then(reg => {
    // Check for updates every 30 seconds
    setInterval(() => reg.update(), 30_000);
    // Fire when the browser tab regains focus (desktop)
    window.addEventListener('focus', () => reg.update());
    // Fire when the user switches BACK to the installed PWA on their phone
    // (covers both Android and iOS home-screen apps)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update();
    });
    // pageshow fires on iOS when the page is restored from bfcache
    window.addEventListener('pageshow', e => {
      if (e.persisted) reg.update();
    });
  });
}
(function () {
  if (localStorage.getItem('theme') === 'light') {
    document.body.classList.add('light-mode');
  }
})();

function toggleTheme() {
  const isLight = document.body.classList.toggle('light-mode');
  localStorage.setItem('theme', isLight ? 'light' : 'dark');
  const btn = document.getElementById('themeToggleBtn');
  if (btn) btn.textContent = isLight ? '\uD83C\uDF19' : '\uD83C\uDF1E';
}

// Apply correct icon on load
window.addEventListener('DOMContentLoaded', () => {
  const btn = document.getElementById('themeToggleBtn');
  if (btn) btn.textContent =
    document.body.classList.contains('light-mode') ? '\uD83C\uDF19' : '\uD83C\uDF1E';
});

// ---- Auth guard ----
(function () {
  if (!isTokenValid()) {
    window.location.href = 'login.html';
  }
})();

// ---- PWA Install Prompt ----
let _deferredInstallPrompt = null;
// Never show install prompt when already running as an installed PWA
const _isStandalone = window.matchMedia('(display-mode: standalone)').matches
                   || window.navigator.standalone === true;
if (!_isStandalone) {
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    _deferredInstallPrompt = e;
    const btn = document.getElementById('installBtn');
    if (btn) btn.classList.remove('hidden');
  });
  window.addEventListener('appinstalled', () => {
    const btn = document.getElementById('installBtn');
    if (btn) btn.classList.add('hidden');
    _deferredInstallPrompt = null;
    toast('App added to your home screen! ✅');
  });
}

// ---- Web Push Notifications (works even when the app is closed) ----
async function initPushNotifications() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
  try {
    // Get VAPID public key
    const res = await fetch('/api/push/public-key');
    if (!res.ok) return;
    const { publicKey } = await res.json();
    if (!publicKey) return;

    const reg = await navigator.serviceWorker.ready;

    // Check existing subscription first
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      // Request permission
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') return;
      // Subscribe
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey)
      });
    }

    // Send subscription to backend
    const token = localStorage.getItem('token');
    if (!token) return;
    await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
      body: JSON.stringify({
        endpoint: sub.endpoint,
        p256dh:   arrayBufferToBase64Url(sub.getKey('p256dh')),
        auth:     arrayBufferToBase64Url(sub.getKey('auth'))
      })
    });
    console.log('[Push] Subscribed ✅');
  } catch (err) {
    console.warn('[Push] Subscription failed:', err.message);
  }
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - base64String.length % 4) % 4);
  const base64  = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw     = atob(base64);
  return Uint8Array.from([...raw].map(c => c.charCodeAt(0)));
}

function arrayBufferToBase64Url(buffer) {
  return btoa(String.fromCharCode(...new Uint8Array(buffer)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

// ---- Service Worker Registration & Auto-Update ----
async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.register('/sw.js');
    console.log('[SW] Registered:', registration.scope);
    
    // Check for updates every 5 minutes
    setInterval(() => registration.update(), 5 * 60 * 1000);
    
    // Listen for new service worker — auto-apply update silently
    registration.addEventListener('updatefound', () => {
      const newWorker = registration.installing;
      if (!newWorker) return;
      newWorker.addEventListener('statechange', () => {
        if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
          // New version installed — skip waiting so it activates immediately.
          // controllerchange listener will do a single page reload.
          console.log('[SW] New version — applying update automatically');
          newWorker.postMessage({ type: 'SKIP_WAITING' });
        }
      });
    });
    // If a new SW is already waiting (e.g. user had the app open during deploy),
    // apply it straight away.
    if (registration.waiting) {
      console.log('[SW] Waiting SW found — applying immediately');
      registration.waiting.postMessage({ type: 'SKIP_WAITING' });
    }
  } catch (err) {
    console.warn('[SW] Registration failed:', err);
  }
}

// Global reference so the banner button can reach the waiting SW
let _pendingSWRegistration = null;

function _applySwUpdate() {
  if (_pendingSWRegistration && _pendingSWRegistration.waiting) {
    _pendingSWRegistration.waiting.postMessage({ type: 'SKIP_WAITING' });
  }
  // controllerchange will reload; fallback in case it doesn't fire
  setTimeout(() => window.location.reload(), 1500);
}

function showUpdateNotification(registration) {
  _pendingSWRegistration = registration;
  const existing = document.getElementById('sw-update-banner');
  if (existing) return; // already showing — no stacking
  const banner = document.createElement('div');
  banner.id = 'sw-update-banner';
  banner.style.cssText = 'position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:99999;' +
    'background:linear-gradient(135deg,#6c63ff,#a855f7);color:#fff;padding:10px 18px;border-radius:14px;' +
    'box-shadow:0 4px 20px rgba(108,99,255,0.5);display:flex;align-items:center;gap:12px;font-size:0.85rem;font-weight:600;';
  banner.innerHTML =
    '<span>🚀 App updated! Reload to apply.</span>' +
    '<button onclick="_applySwUpdate()" style="background:#fff;color:#6c63ff;border:none;padding:5px 12px;border-radius:8px;cursor:pointer;font-weight:700;font-size:0.82rem;">Reload Now</button>' +
    '<button onclick="document.getElementById(\'sw-update-banner\').remove()" style="background:rgba(255,255,255,0.2);border:none;color:#fff;width:24px;height:24px;border-radius:50%;cursor:pointer;font-size:1rem;line-height:1;">×</button>';
  document.body.appendChild(banner);
}

// Reload when new service worker takes control — but only once, using a flag.
// _swReloading prevents any loop: it is module-level so it resets on reload,
// but controllerchange only fires when the controller actually changes (not on every reload).
let _swReloading = false;
navigator.serviceWorker?.addEventListener('controllerchange', () => {
  if (_swReloading) return;
  _swReloading = true;
  console.log('[SW] Controller changed — reloading for latest version');
  // Brief delay so the SW activate/claim cycle completes cleanly
  setTimeout(() => window.location.reload(), 400);
});

// Kick off push subscription once page is ready
window.addEventListener('load', async () => {
  registerServiceWorker();
  // Request browser notification permission early — needed for in-app alarms,
  // clock-based notifications and message alerts (independent of VAPID setup).
  if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
    try { await Notification.requestPermission(); } catch (_) {}
  }
  initPushNotifications();
  // Start polling server version — detects new deploys even when the old SW
  // is still in control (fetch bypasses SW cache via cache:'no-store').
  _startVersionPoller();
});

// ==========================================================================
// MANUAL UPDATE CHECK (called from Settings modal button)
// ==========================================================================
async function checkForUpdates() {
  const btn    = document.getElementById('checkUpdateBtn');
  const status = document.getElementById('updateStatusMsg');
  const verEl  = document.getElementById('appVersionDisplay');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Checking...'; }
  if (status) status.textContent = '';

  try {
    const res = await fetch('/health/version?_=' + Date.now(), {
      cache: 'no-store',
      headers: { 'Accept': 'application/json' }
    });
    if (!res.ok) throw new Error('Server error');
    const { version } = await res.json();
    if (verEl) verEl.textContent = version ? version.slice(-8) : 'unknown';

    if (_knownAppVersion === null) _knownAppVersion = version;

    if (version !== _knownAppVersion) {
      if (status) status.textContent = '🆕 New version found — updating...';
      _knownAppVersion = version;
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.ready;
        await reg.update();
        if (reg.waiting) {
          reg.waiting.postMessage({ type: 'SKIP_WAITING' });
        }
      }
      setTimeout(() => {
        if (!_swReloading) { _swReloading = true; window.location.reload(); }
      }, 2000);
    } else {
      // Same version — but force SW update anyway to pick up any pending worker
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.ready;
        await reg.update();
        if (reg.waiting) {
          if (status) status.textContent = '🆕 New version found — updating...';
          reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          setTimeout(() => {
            if (!_swReloading) { _swReloading = true; window.location.reload(); }
          }, 2000);
        } else {
          if (status) status.textContent = '✅ You are on the latest version!';
          setTimeout(() => { if (status) status.textContent = ''; }, 4000);
        }
      } else {
        if (status) status.textContent = '✅ You are on the latest version!';
        setTimeout(() => { if (status) status.textContent = ''; }, 4000);
      }
    }
  } catch (e) {
    if (status) status.textContent = '❌ Could not reach server. Check your connection.';
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '🔄 Check for Update'; }
  }
}


// Every 30s we hit /health/version directly with cache:'no-store'.
// This request goes straight to the server bypassing both the SW cache and
// the browser HTTP cache, so even a stale installed PWA receives the signal.
// When the version changes it means a new deploy happened → trigger SW update.
let _knownAppVersion = null;
async function _startVersionPoller() {
  // Run once immediately, then every 30s
  await _pollVersion();
  setInterval(_pollVersion, 30_000);
}

async function _pollVersion() {
  try {
    const res = await fetch('/health/version?_=' + Date.now(), {
      cache: 'no-store',
      headers: { 'Accept': 'application/json' }
    });
    if (!res.ok) return;
    const { version } = await res.json();
    if (!version) return;

    if (_knownAppVersion === null) {
      // First call — just remember the current version
      _knownAppVersion = version;
      return;
    }

    if (version !== _knownAppVersion) {
      console.log('[Version] New deploy detected:', _knownAppVersion, '→', version);
      _knownAppVersion = version;
      // Force the SW to fetch the new sw.js and activate immediately
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.ready;
        await reg.update();
        // If new SW is already waiting, skip the wait immediately
        if (reg.waiting) {
          reg.waiting.postMessage({ type: 'SKIP_WAITING' });
        }
        // If not waiting yet, the updatefound listener will handle skipWaiting
        // and controllerchange will reload the page
      }
      // Fallback reload after 4s in case SW update doesn't trigger controllerchange
      setTimeout(() => {
        if (!_swReloading) {
          _swReloading = true;
          window.location.reload();
        }
      }, 4000);
    }
  } catch (_) { /* network offline — silently skip */ }
}


// ---- State ----
let activeChatSessionId = null;
let allTasks = [];
let _taskViewMode = 'today'; // 'today' | 'daily' | 'all'
let allGoals = [];

// ---- Notes state (declared here to avoid TDZ when accessed before line 2300+) ----
let _noteCurrentDate   = null;
let _noteData          = null;
let _noteAutoSaveTimer = null;

// ---- Helpers ----
function toast(msg, type = 'success') {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = `toast ${type}`;
  void el.offsetWidth;
  setTimeout(() => el.classList.add('hidden'), 3500);
}

function formatDate(dt) {
  if (!dt) return '—';
  return new Date(dt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function badgeStatus(status) {
  const cls   = { PENDING: 'badge-pending', IN_PROGRESS: 'badge-progress', COMPLETED: 'badge-completed', DONE: 'badge-done', CANCELLED: 'badge-cancelled' };
  const label = { PENDING: '⭕ Pending', IN_PROGRESS: '🔄 In Progress', COMPLETED: '✅ Completed', DONE: '✅ Done', CANCELLED: '🚫 Cancelled' };
  return `<span class="badge ${cls[status] || ''}">${label[status] || _friendlyEnum(status)}</span>`;
}

function badgePriority(p) {
  const cls   = { HIGH: 'badge-high', URGENT: 'badge-high', MEDIUM: 'badge-medium', LOW: 'badge-low' };
  const label = { HIGH: '🔴 High', URGENT: '🚨 Urgent', MEDIUM: '🟡 Medium', LOW: '🟢 Low' };
  return p ? `<span class="badge ${cls[p] || ''}">${label[p] || _friendlyEnum(p)}</span>` : '';
}

/** Convert UPPER_SNAKE_CASE → Title Case (e.g. IN_PROGRESS → In Progress) */
function _friendlyEnum(s) {
  if (!s) return '';
  return s.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
}

function esc(str) {
  const d = document.createElement('div');
  d.textContent = str || '';
  return d.innerHTML;
}

function fileSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

// ---- Navigation (bottom nav) ----
document.querySelectorAll('.nav-item').forEach(link => {
  link.addEventListener('click', e => {
    e.preventDefault();
    const tab = link.dataset.tab;
    if (!tab) return;
    document.querySelectorAll('.nav-item').forEach(l => l.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
    link.classList.add('active');
    const tabEl = document.getElementById(`tab-${tab}`);
    if (tabEl) tabEl.classList.add('active');

    // Hide fitness FAB when leaving fitness tab
    hideFitFab();
    // Restore AI FAB whenever navigating away from People tab
    document.getElementById('aiFab')?.classList.remove('hidden-fab');
    // Stop task discuss auto-refresh when switching tabs
    if (typeof closeTaskDiscussModal === 'function') closeTaskDiscussModal();

    if (tab === 'tasks')    loadTasks();
    if (tab === 'goals')    loadGoals();
    if (tab === 'workouts') initFitnessTab();
    if (tab === 'files')    loadFiles();
    if (tab === 'notes')    initNotesTab();
    if (tab === 'collab')   loadCollabSection();
    if (tab === 'people')   { loadConversations(); refreshUnreadBadge(); }
  });
});

// ---- Logout ----
document.getElementById('logoutBtn').addEventListener('click', () => {
  localStorage.clear();
  window.location.href = 'login.html';
});

// ---- Install button ----
document.getElementById('installBtn').addEventListener('click', async () => {
  if (!_deferredInstallPrompt) return;
  _deferredInstallPrompt.prompt();
  const { outcome } = await _deferredInstallPrompt.userChoice;
  if (outcome === 'accepted') toast('Installing AI Powered TODO List… ⚡');
  _deferredInstallPrompt = null;
  document.getElementById('installBtn').classList.add('hidden');
});

// ---- User greeting ----
document.getElementById('userGreeting').textContent =
  'Hi, ' + (localStorage.getItem('fullName') || 'User');

// ---- Modal helpers — delegated so it works for dynamically added close buttons too ----
document.addEventListener('click', e => {
  const btn = e.target.closest('.modal-close, [data-modal]');
  if (!btn) return;
  const modalId = btn.dataset.modal;
  if (modalId) {
    document.getElementById(modalId)?.classList.add('hidden');
  }
});
function openModal(id) { document.getElementById(id)?.classList.remove('hidden'); }

// ==========================================================================
// AI FAB + OVERLAY
// ==========================================================================
const aiFab     = document.getElementById('aiFab');
const aiOverlay = document.getElementById('aiChatOverlay');
const closeAiChat = document.getElementById('closeAiChat');

aiFab.addEventListener('click', () => {
  aiOverlay.classList.remove('hidden');
  aiFab.classList.add('open');
  loadChatHistory();
});

closeAiChat.addEventListener('click', () => {
  aiOverlay.classList.add('hidden');
  aiFab.classList.remove('open');
});

aiOverlay.addEventListener('click', e => {
  if (e.target === aiOverlay) {
    aiOverlay.classList.add('hidden');
    aiFab.classList.remove('open');
  }
});

// ---- Daily Summary ----
document.getElementById('dailySummaryBtn').addEventListener('click', async () => {
  const btn   = document.getElementById('dailySummaryBtn');
  const panel = document.getElementById('dailySummaryPanel');
  btn.disabled = true;
  btn.textContent = '⏳…';
  panel.classList.remove('hidden');
  panel.textContent = 'Generating your daily summary…';
  try {
    const res = await apiGet('/api/ai/daily-summary');
    panel.textContent = res.data || 'No summary available.';
  } catch (err) {
    panel.textContent = '⚠ ' + (err.message || 'Error');
  } finally {
    btn.disabled = false;
    btn.textContent = '📊 Summary';
  }
});

// ---- Clear Chat ----
document.getElementById('clearChatBtn').addEventListener('click', async () => {
  if (!activeChatSessionId) return;
  if (!confirm('Clear this chat session?')) return;
  try {
    await apiDelete(`/api/ai/chat/session/${activeChatSessionId}`);
    activeChatSessionId = null;
    document.getElementById('chatWindow').innerHTML = '';
    toast('Chat cleared');
  } catch (err) { toast(err.message, 'error'); }
});

// ---- Chat ----
document.getElementById('sendChatBtn').addEventListener('click', sendChat);
document.getElementById('chatInput').addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChat(); }
});

async function loadChatHistory() {
  try {
    const res = await apiGet('/api/ai/chat/history');
    const messages = res.data || [];
    if (messages.length > 0) {
      activeChatSessionId = messages[0].sessionId;
      renderMessages(messages);
    }
  } catch (_) {}
}

function renderMessages(messages) {
  const win = document.getElementById('chatWindow');
  win.innerHTML = messages.map(m => {
    const ts = m.createdAt
      ? new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : (m.timestamp ? new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '');
    return `
    <div class="chat-bubble ${m.role === 'USER' ? 'user' : 'assistant'}">
      ${esc(m.content)}
      ${ts ? `<span class="bubble-ts">${ts}</span>` : ''}
    </div>`;
  }).join('');
  win.scrollTop = win.scrollHeight;
}

async function sendChat() {
  const input = document.getElementById('chatInput');
  const message = input.value.trim();
  if (!message) return;

  const win = document.getElementById('chatWindow');

  const userBubble = document.createElement('div');
  userBubble.className = 'chat-bubble user';
  userBubble.textContent = message;
  win.appendChild(userBubble);

  const typingBubble = document.createElement('div');
  typingBubble.className = 'chat-bubble assistant typing';
  typingBubble.textContent = 'AI is thinking…';
  win.appendChild(typingBubble);
  win.scrollTop = win.scrollHeight;

  input.value = '';
  document.getElementById('sendChatBtn').disabled = true;

  try {
    const res = await apiPost('/api/ai/chat', { message, sessionId: activeChatSessionId });
    const aiData = res.data;
    const aiMsg  = aiData ? aiData.message : null;
    if (!activeChatSessionId && aiMsg) activeChatSessionId = aiMsg.sessionId;

    typingBubble.remove();
    const aiBubble = document.createElement('div');
    aiBubble.className = 'chat-bubble assistant';
    aiBubble.textContent = aiMsg ? aiMsg.content : '…';
    win.appendChild(aiBubble);
    win.scrollTop = win.scrollHeight;

    if (aiData && aiData.taskCreated) {
      toast(`📌 Task scheduled: "${aiData.taskCreated.title}"`, 'success');
      loadTasks();
    }
    if (aiData && aiData.goalCreated) {
      toast(`🎯 Goal added: "${aiData.goalCreated.title}"`, 'success');
      loadGoals();
    }
    if (aiData && aiData.workoutCreated) {
      toast(`💪 Workout logged: "${aiData.workoutCreated.name}"`, 'success');
      loadWorkouts();
    }
  } catch (err) {
    typingBubble.className = 'chat-bubble assistant';
    typingBubble.textContent = '⚠ ' + (err.message || 'Error');
  } finally {
    document.getElementById('sendChatBtn').disabled = false;
  }
}

// ==========================================================================
// TASKS
// ==========================================================================

document.getElementById('openTaskModal').addEventListener('click', async () => {
  // --- Populate goal dropdown ---
  const sel = document.getElementById('taskGoalId');
  if (allGoals.length === 0) {
    try { const r = await apiGet('/api/goals'); allGoals = r.data || []; } catch (_) {}
  }
  sel.innerHTML = '<option value="">— No goal —</option>' +
    allGoals.map(g => `<option value="${g.id}">${esc(g.title)}</option>`).join('');

  // --- Populate fitness category dropdown ---
  try {
    const cr = await apiGet('/api/fitness/categories');
    const cats = cr.data || [];
    const catSel = document.getElementById('taskFitnessCategoryId');
    catSel.innerHTML = '<option value="">— None —</option>' +
      cats.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  } catch (_) {}

  // --- Populate parent task dropdown ---
  try {
    const tr = await apiGet('/api/tasks');
    const tasks = tr.data || [];
    const parentSel = document.getElementById('taskParentId');
    parentSel.innerHTML = '<option value="">— Top-level task —</option>' +
      tasks.map(t => `<option value="${t.id}">${esc(t.title)}</option>`).join('');
  } catch (_) {}

  // --- Reset all fields ---
  document.getElementById('taskScheduledDate').value = '';
  document.getElementById('taskFitnessCategoryId').value = '';
  document.getElementById('taskCaloriesConsumed').value = '';
  document.getElementById('taskCaloriesBurned').value = '';
  document.getElementById('caloriesRow').style.display = 'none';
  document.getElementById('taskParentId').value = '';
  document.getElementById('taskDuration').value = '';
  document.getElementById('taskAutoComplete').checked = false;
  _setReminderTimes([]); // clear reminder times
  // Reset edit state
  document.getElementById('taskEditId').value = '';
  document.getElementById('taskModalTitle').textContent = 'New Task';
  document.getElementById('taskSubmitBtn').textContent = 'Create Task';
  openModal('taskModal');
});

// Add custom fitness category handler
document.getElementById('addCategoryBtn').addEventListener('click', async () => {
  const name = prompt('Enter custom category name (e.g. YOGA, SWIMMING):');
  if (!name || !name.trim()) return;
  try {
    await apiPost('/api/fitness/categories', { name: name.trim().toUpperCase() });
    toast('Category added!');
    // Refresh category dropdown
    const cr = await apiGet('/api/fitness/categories');
    const cats = cr.data || [];
    const catSel = document.getElementById('taskFitnessCategoryId');
    catSel.innerHTML = '<option value="">— None —</option>' +
      cats.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  } catch (err) { toast(err.message, 'error'); }
});

function getFilteredTasks() {
  const status = document.getElementById('taskStatusFilter')?.value || '';
  const query  = (document.getElementById('taskSearchInput')?.value || '').trim().toLowerCase();
  const todayStr = new Date().toISOString().slice(0, 10);
  const myId = localStorage.getItem('userId') || '';
  const isPureCollab = t => !!(t.collaboratorIds && t.collaboratorIds.includes(myId) && t.userId !== myId);
  let tasks = allTasks;

  // --- View mode filter ---
  if (_taskViewMode === 'today') {
    tasks = tasks.filter(t => {
      if (isPureCollab(t)) return false;
      const due  = (t.dueDate       || '').slice(0, 10);
      const sched= (t.scheduledDate || '').slice(0, 10);
      const created = (t.createdAt  || '').slice(0, 10);
      const updated = (t.updatedAt  || '').slice(0, 10);
      const isDone = t.status === 'DONE' || t.status === 'COMPLETED';
      // Show: scheduled/due today, OR created today, OR recurring daily task, OR completed today
      return due === todayStr || sched === todayStr
          || created === todayStr
          || t.recurring === true
          || (isDone && updated === todayStr);
    });
  } else if (_taskViewMode === 'daily') {
    tasks = tasks.filter(t => t.recurring === true && !isPureCollab(t));
  } else if (_taskViewMode === 'collab') {
    tasks = tasks.filter(t => isPureCollab(t));
  } else {
    // 'all' — exclude pure-collab tasks (they live in the Collab tab)
    tasks = tasks.filter(t => !isPureCollab(t));
  }

  // --- Status filter (secondary) ---
  if (status) {
    if (status === 'COMPLETED') {
      tasks = tasks.filter(t => t.status === 'COMPLETED' || t.status === 'DONE');
    } else {
      tasks = tasks.filter(t => t.status === status);
    }
  }

  // --- Search ---
  if (query) {
    tasks = tasks.filter(t =>
      (t.title || '').toLowerCase().includes(query) ||
      (t.description || '').toLowerCase().includes(query) ||
      (t.section || '').toLowerCase().includes(query)
    );
  }
  return tasks;
}

// View tab clicks
document.addEventListener('click', e => {
  const tab = e.target.closest('.task-view-tab');
  if (!tab) return;
  _taskViewMode = tab.dataset.view || 'today';
  document.querySelectorAll('.task-view-tab').forEach(b => b.classList.remove('active'));
  tab.classList.add('active');
  renderTasks(getFilteredTasks());
});

document.getElementById('taskStatusFilter').addEventListener('change', () => renderTasks(getFilteredTasks()));

// Search input — live filter
(function() {
  const searchInput = document.getElementById('taskSearchInput');
  const clearBtn    = document.getElementById('clearTaskSearch');
  let _searchTimer  = null;
  searchInput.addEventListener('input', () => {
    clearTimeout(_searchTimer);
    clearBtn.classList.toggle('hidden', !searchInput.value);
    _searchTimer = setTimeout(() => renderTasks(getFilteredTasks()), 200);
  });
  clearBtn.addEventListener('click', () => {
    searchInput.value = '';
    clearBtn.classList.add('hidden');
    searchInput.focus();
    renderTasks(getFilteredTasks());
  });
})();

// Show/hide calories fields based on fitness category selection
document.getElementById('taskFitnessCategoryId').addEventListener('change', function() {
  const caloriesRow = document.getElementById('caloriesRow');
  caloriesRow.style.display = this.value ? 'flex' : 'none';
  if (!this.value) {
    document.getElementById('taskCaloriesConsumed').value = '';
    document.getElementById('taskCaloriesBurned').value = '';
  }
});

document.getElementById('taskForm').addEventListener('submit', async e => {
  e.preventDefault();
  const editId           = document.getElementById('taskEditId').value;
  const due              = document.getElementById('taskDue').value;
  const scheduledDate    = document.getElementById('taskScheduledDate').value || null;
  const fitnessCatId     = document.getElementById('taskFitnessCategoryId').value || null;
  const calConsumed      = document.getElementById('taskCaloriesConsumed').value;
  const calBurned        = document.getElementById('taskCaloriesBurned').value;
  const parentTaskId     = document.getElementById('taskParentId').value || null;
  const durationRaw      = document.getElementById('taskDuration').value;
  const autoComplete     = document.getElementById('taskAutoComplete').checked || null;
  const payload = {
    title:                document.getElementById('taskTitle').value,
    description:          document.getElementById('taskDesc').value,
    priority:             document.getElementById('taskPriority').value,
    dueDate:              due ? due + ':00' : null,
    category:             document.getElementById('taskCategory').value || null,
    section:              document.getElementById('taskSection').value || null,
    goalId:               document.getElementById('taskGoalId').value || null,
    scheduledDate,
    fitnessCategoryId:    fitnessCatId,
    caloriesConsumed:     calConsumed !== '' ? parseInt(calConsumed, 10) : null,
    caloriesBurned:       calBurned   !== '' ? parseInt(calBurned,   10) : null,
    parentTaskId,
    durationMinutes:      durationRaw ? parseInt(durationRaw, 10) : null,
    autoComplete,
    recurring:            document.getElementById('taskRecurring').checked,
    recurringTime:        document.getElementById('taskRecurringTime').value || null,
    reminderTimes:        _getReminderTimes()
  };
  try {
    if (editId) {
      await apiPut(`/api/tasks/${editId}`, payload);
      toast('Task updated!');
    } else {
      await apiPost('/api/tasks', payload);
      toast('Task created!');
    }
    document.getElementById('taskModal').classList.add('hidden');
    document.getElementById('taskForm').reset();
    document.getElementById('taskEditId').value = '';
    document.getElementById('taskModalTitle').textContent = 'New Task';
    document.getElementById('taskSubmitBtn').textContent = 'Create Task';
    loadTasks();
    loadRecurringTasks();
  } catch (err) { toast(err.message, 'error'); }
});

function populateSectionFilter() {
  // Section filter replaced by view tabs — no-op kept for compatibility
}

async function loadTasks() {
  document.getElementById('taskList').innerHTML = '<div class="loading">Loading tasks\u2026</div>';
  try {
    const res = await apiGet('/api/tasks');
    allTasks = res.data || [];
    populateSectionFilter();
    renderTasks(getFilteredTasks());
    updatePendingBadges();
    _startFrequentNotifyInterval();
    _startClockNotifier();
  } catch (err) { toast(err.message, 'error'); }
}

function updatePendingBadges() {
  const today    = new Date().toISOString().slice(0, 10);
  const myId2 = localStorage.getItem('userId') || '';
  const isPending = t => t.status !== 'DONE' && t.status !== 'COMPLETED' && t.status !== 'CANCELLED';
  const isPureCollab2 = t => !!(t.collaboratorIds && t.collaboratorIds.includes(myId2) && t.userId !== myId2);
  const todayCount = allTasks.filter(t => {
    if (isPureCollab2(t)) return false;
    const d  = (t.dueDate       || '').slice(0, 10);
    const s  = (t.scheduledDate || '').slice(0, 10);
    const cr = (t.createdAt     || '').slice(0, 10);
    const matchToday = d === today || s === today || cr === today;
    // badge counts only pending tasks for today
    return matchToday && isPending(t);
  }).length;
  const dailyCount = allTasks.filter(t => t.recurring && isPending(t) && !isPureCollab2(t)).length;
  const allCount   = allTasks.filter(t => isPending(t) && !isPureCollab2(t)).length;
  const setBadge = (id, n) => {
    const badge = document.getElementById(id);
    if (!badge) return;
    if (n <= 0) { badge.classList.add('hidden'); return; }
    badge.textContent = n > 99 ? '99+' : n;
    badge.classList.remove('hidden');
  };
  setBadge('badge-today', todayCount);
  setBadge('badge-daily', dailyCount);
  setBadge('badge-all',   allCount);
  // Collab badge – only tasks owned by others
  const collabCount = allTasks.filter(t => isPending(t) && isPureCollab2(t)).length;
  setBadge('badge-collab', collabCount);
}

const PRIORITY_ORDER = { URGENT: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };

function renderTasks(tasks) {
  const el = document.getElementById('taskList');
  if (!tasks.length) {
    const msgs = {
      today: 'No tasks for today. Create one or check “All”.',
      daily: 'No daily recurring tasks yet.',
      all:   'No tasks yet. Create your first one!'
    };
    el.innerHTML = `<p class="loading">${msgs[_taskViewMode] || 'No tasks found.'}</p>`;
    return;
  }

  // Group by section (null/empty → "General")
  const groups = {};
  tasks.forEach(t => {
    const sec = (t.section && t.section.trim()) ? t.section.trim() : 'General';
    if (!groups[sec]) groups[sec] = [];
    groups[sec].push(t);
  });

  // Sort tasks within each section: URGENT → HIGH → MEDIUM → LOW, then by title
  Object.values(groups).forEach(arr => arr.sort((a, b) => {
    const pa = PRIORITY_ORDER[a.priority] ?? 4;
    const pb = PRIORITY_ORDER[b.priority] ?? 4;
    return pa !== pb ? pa - pb : (a.title || '').localeCompare(b.title || '');
  }));

  // Sort sections: General last
  const sectionKeys = Object.keys(groups).sort((a, b) => {
    if (a === 'General') return 1;
    if (b === 'General') return -1;
    return a.localeCompare(b);
  });

  // Show section headers only when there are multiple sections
  const showSectionHeaders = sectionKeys.length > 1;

  el.innerHTML = sectionKeys.map(sec => `
    <div class="task-section-group">
      ${showSectionHeaders
        ? `<div class="task-section-label">${esc(sec)}</div>`
        : ''}
      <div class="card-grid">
        ${groups[sec].map(t => renderTaskCard(t)).join('')}
      </div>
    </div>
  `).join('');
}

function renderTaskCard(t) {
  // For recurring tasks: check today's dailyCompletions entry first so the card reflects
  // what was actually done today, even after a midnight status reset.
  const _today = new Date().toISOString().slice(0, 10);
  const _effectiveStatus = (t.recurring && t.dailyCompletions && t.dailyCompletions[_today])
    ? t.dailyCompletions[_today]
    : (t.status || 'PENDING');
  const statusClass = { PENDING: 'pending', IN_PROGRESS: 'progress', DONE: 'done', COMPLETED: 'done' }[_effectiveStatus] || 'pending';
  const statusLabel = { PENDING: '⭕ Pending', IN_PROGRESS: '🔄 In Progress', DONE: '✅ Done', COMPLETED: '✅ Done', CANCELLED: '🚫 Cancelled' }[_effectiveStatus] || _effectiveStatus;
  const isDone = _effectiveStatus === 'DONE' || _effectiveStatus === 'COMPLETED';
  const freqIds = _getFrequentIds();
  const isFrequent = freqIds.includes(t.id);
  const isLongDesc = (t.description || '').length > 100;

  return `
    <div class="card${isDone ? ' task-done' : ''}" data-id="${t.id}" data-priority="${t.priority || 'MEDIUM'}">
      <div class="card-title">
        <span style="${isDone ? 'text-decoration:line-through;opacity:0.6' : ''}">${esc(t.title)}</span>
        ${badgePriority(t.priority)}
        ${t.section && t.section.trim() && t.section.trim() !== 'General' ? `<span class="card-section-chip">${esc(t.section.trim())}</span>` : ''}
      </div>
      ${t.description ? `
        <p class="card-desc" id="card-desc-${t.id}">${esc(t.description)}</p>
        ${isLongDesc ? `<button class="btn-desc-toggle" id="desc-btn-${t.id}" onclick="toggleDescExpand('${t.id}')">▾ Show more</button>` : ''}` : ''}
      <div class="card-meta">
        ${t.dueDate ? `<span>📅 ${formatDate(t.dueDate)}</span>` : ''}
        ${t.reminderTimes && t.reminderTimes.length ? `<span title="Reminders set">⏰ ${t.reminderTimes.length} reminder${t.reminderTimes.length > 1 ? 's' : ''}</span>` : ''}
        ${t.alarmTime && !t.alarmFired ? `<span title="Alarm set: ${t.alarmTime.slice(0,16)}">⏰ ${t.alarmTime.slice(11,16)}</span>` : ''}
        ${t.category ? `<span>🏷 ${esc(t.category)}</span>` : ''}
        ${t.goalId ? `<span>🎯 Goal linked</span>` : ''}
        ${t.collaboratorIds && t.collaboratorIds.length ? `<span>👥 ${t.collaboratorIds.length} collab(s)</span>` : ''}
        ${isFrequent ? `<span style="color:#f59e0b">🔔 Frequent</span>` : ''}
      </div>
      ${t.subTasks && t.subTasks.length ? `
        <div class="subtask-collapse">
          <button class="subtask-toggle-btn" onclick="toggleSubtasks('${t.id}')">
            🤖 AI Breakdown <span class="subtask-count">(${t.subTasks.length})</span>
            <span id="stc-${t.id}" class="subtask-chevron">▾</span>
          </button>
          <ul class="subtask-list" id="stl-${t.id}" style="display:none">
            ${t.subTasks.map(s => `<li class="subtask-item">${esc(s)}</li>`).join('')}
          </ul>
        </div>` : ''}
      <div class="card-actions">
        <button class="btn-status ${statusClass}" onclick="cycleStatus('${t.id}', '${_effectiveStatus}')">${statusLabel}</button>
        <button class="btn-icon" onclick="openEditTask('${t.id}')" title="Edit task">✏️</button>
        <button class="btn-icon" onclick="openTaskCollab('${t.id}')" title="Collaborators">👥</button>
        ${!isDone ? `<button class="btn-icon" onclick="generateBreakdown('${t.id}')" title="AI subtask breakdown">🤖</button>` : ''}
        <button class="btn-icon btn-ai-ask" onclick="openAiWithTask('${t.id}','${esc(t.title)}')" title="Ask AI about this task">✨ AI</button>
        <button class="btn-icon${isFrequent ? ' bell-active' : ''}" onclick="toggleFrequentNotify('${t.id}')" title="${isFrequent ? 'Disable frequent reminders' : 'Notify me frequently'}">🔔</button>
        <button class="btn-icon" onclick="deleteTask('${t.id}')">🗑</button>
      </div>
    </div>
  `;
}

function toggleDescExpand(id) {
  const descEl = document.getElementById('card-desc-' + id);
  const btnEl  = document.getElementById('desc-btn-' + id);
  if (!descEl) return;
  const expanded = descEl.classList.toggle('expanded');
  if (btnEl) btnEl.textContent = expanded ? '▴ Show less' : '▾ Show more';
}

function _getFrequentIds() {
  try { return JSON.parse(localStorage.getItem('freqNotifyIds') || '[]'); } catch { return []; }
}
function _saveFrequentIds(ids) {
  localStorage.setItem('freqNotifyIds', JSON.stringify(ids));
}
function toggleFrequentNotify(taskId) {
  const ids = _getFrequentIds();
  const idx = ids.indexOf(taskId);
  if (idx === -1) { ids.push(taskId); toast('🔔 Frequent reminders ON', 'success'); }
  else            { ids.splice(idx, 1); toast('🔔 Frequent reminders OFF'); }
  _saveFrequentIds(ids);
  const task = allTasks.find(t => t.id === taskId);
  if (task) {
    const cardEl = document.querySelector(`.card[data-id="${taskId}"]`);
    if (cardEl) cardEl.outerHTML = renderTaskCard(task);
  }
}

let _freqNotifyTimer = null;
function _startFrequentNotifyInterval() {
  if (_freqNotifyTimer) clearInterval(_freqNotifyTimer);
  const INTERVAL_MS = 30 * 60 * 1000; // 30 minutes
  _freqNotifyTimer = setInterval(() => {
    const ids = _getFrequentIds();
    if (!ids.length) return;
    const prefs = _loadNotifPrefs();
    if (!prefs.enablePush) return;
    ids.forEach(id => {
      const task = allTasks.find(t => t.id === id);
      if (!task || task.status === 'DONE' || task.status === 'COMPLETED') return;
      if (Notification.permission === 'granted') {
        new Notification('🔔 Reminder: ' + task.title, {
          body: task.description ? task.description.slice(0, 80) : 'Pending task reminder',
          icon: '/assets/todo.icon'
        });
        playNotificationTone(prefs.notifTone || 'chime');
      }
    });
  }, INTERVAL_MS);
}

async function cycleStatus(id, current) {
  const cycle = { PENDING: 'IN_PROGRESS', IN_PROGRESS: 'DONE', DONE: 'PENDING', COMPLETED: 'PENDING' };
  const next = cycle[current] || 'IN_PROGRESS';

  // Optimistic in-place update — no page reload
  const taskIdx = allTasks.findIndex(t => t.id === id);
  if (taskIdx !== -1) {
    allTasks[taskIdx].status = next;
    // For recurring tasks: also update today's dailyCompletions so the card renders correctly
    if (allTasks[taskIdx].recurring) {
      const _tod = new Date().toISOString().slice(0, 10);
      if (!allTasks[taskIdx].dailyCompletions) allTasks[taskIdx].dailyCompletions = {};
      allTasks[taskIdx].dailyCompletions[_tod] = next;
    }
  }

  // Re-render the single card immediately
  const cardEl = document.querySelector(`.card[data-id="${id}"]`);
  if (cardEl && taskIdx !== -1) {
    cardEl.outerHTML = renderTaskCard(allTasks[taskIdx]);
  }

  try {
    await apiPatch(`/api/tasks/${id}/status`, { status: next });
  } catch (err) {
    // Fallback to PUT
    try {
      await apiPut(`/api/tasks/${id}`, { title: allTasks[taskIdx]?.title || 'Task', status: next });
    } catch (err2) {
      // Revert optimistic update on failure
      if (taskIdx !== -1) allTasks[taskIdx].status = current;
      renderTasks(getFilteredTasks());
      toast('Failed to update status', 'error');
    }
  }
}

async function generateBreakdown(id) {
  toast('Generating AI breakdown…');
  try {
    await apiPost(`/api/tasks/${id}/breakdown`, {});
    toast('AI breakdown added!');
    loadTasks();
  } catch (err) { toast(err.message, 'error'); }
}

/**
 * Open the advanced AI chat overlay pre-loaded with context about a specific task.
 * The user can then ask the AI anything — plan, help, suggest, break down, etc.
 */
function openAiWithTask(taskId, taskTitle) {
  const overlay = document.getElementById('aiChatOverlay');
  const fab     = document.getElementById('aiFab');
  const input   = document.getElementById('chatInput');
  if (!overlay) return;
  overlay.classList.remove('hidden');
  if (fab) fab.classList.add('open');
  loadChatHistory();
  // Pre-fill the chat input with task context so the user can immediately ask
  if (input) {
    input.value = `Help me with this task: "${taskTitle}" — `;
    input.focus();
    // Place cursor at the end
    input.setSelectionRange(input.value.length, input.value.length);
  }
}

function toggleSubtasks(taskId) {
  const list    = el(`stl-${taskId}`);
  const chevron = el(`stc-${taskId}`);
  if (!list) return;
  const isOpen = list.style.display !== 'none';
  list.style.display = isOpen ? 'none' : 'block';
  if (chevron) chevron.textContent = isOpen ? '▾' : '▴';
}

async function deleteTask(id) {
  if (!confirm('Delete this task?')) return;
  try {
    await apiDelete(`/api/tasks/${id}`);
    toast('Task deleted');
    loadTasks();
  } catch (err) { toast(err.message, 'error'); }
}

// ==========================================================================
// GOALS
// ==========================================================================

document.getElementById('openGoalModal').addEventListener('click', () => openModal('goalModal'));

document.getElementById('goalForm').addEventListener('submit', async e => {
  e.preventDefault();
  const editId = document.getElementById('goalEditId').value;
  const payload = {
    title:      document.getElementById('goalTitle').value,
    description: document.getElementById('goalDesc').value,
    category:   document.getElementById('goalCategory').value,
    targetDate: document.getElementById('goalTarget').value || null
  };
  try {
    if (editId) {
      await apiPut(`/api/goals/${editId}`, payload);
      toast('Goal updated!');
    } else {
      await apiPost('/api/goals', payload);
      toast('Goal created!');
    }
    document.getElementById('goalModal').classList.add('hidden');
    document.getElementById('goalForm').reset();
    document.getElementById('goalEditId').value = '';
    document.getElementById('goalModalTitle').textContent = 'New Goal';
    document.getElementById('goalSubmitBtn').textContent = 'Create Goal';
    loadGoals();
  } catch (err) { toast(err.message, 'error'); }
});

async function loadGoals() {
  document.getElementById('goalList').innerHTML = '<div class="loading">Loading goals…</div>';
  try {
    const res = await apiGet('/api/goals');
    allGoals = res.data || [];
    renderGoals(allGoals);
  } catch (err) { toast(err.message, 'error'); }
}

function renderGoals(goals) {
  const el = document.getElementById('goalList');
  if (!goals.length) { el.innerHTML = '<p class="loading">No goals yet. Create your first one!</p>'; return; }

  el.innerHTML = goals.map(g => `
    <div class="card">
      <div class="card-title">
        ${esc(g.title)}
        <span class="badge badge-pending">${esc(g.category || '')}</span>
      </div>
      ${g.description ? `<p class="card-desc">${esc(g.description)}</p>` : ''}
      <div class="card-meta">
        <span>${esc(g.status || '')}</span>
        ${g.targetDate ? `<span>🎯 ${formatDate(g.targetDate)}</span>` : ''}
      </div>
      <div class="progress-bar-wrap">
        <div class="progress-bar-fill" style="width:${g.progressPercent || 0}%"></div>
      </div>
      <p style="font-size:0.75rem;color:var(--text-muted);margin-top:0.25rem">${g.progressPercent || 0}% complete</p>
      ${g.aiInsight ? `<div class="ai-insight">🤖 ${esc(g.aiInsight)}</div>` : ''}
      <div class="card-actions">
        <button class="btn-icon" onclick="openEditGoal('${g.id}')">✏️ Edit</button>
        <button class="btn-icon" onclick="openGoalCollab('${g.id}')">👥 Collab</button>
        <button class="btn-icon" onclick="analyzeGoal('${g.id}')">🤖 AI Analyze</button>
        <button class="btn-icon" onclick="deleteGoal('${g.id}')">🗑 Delete</button>
      </div>
    </div>
  `).join('');
}

async function analyzeGoal(id) {
  toast('Analyzing goal with AI…');
  try {
    await apiPost(`/api/goals/${id}/analyze`, {});
    toast('AI insight added!');
    loadGoals();
  } catch (err) { toast(err.message, 'error'); }
}
async function deleteGoal(id) {
  if (!confirm('Delete this goal?')) return;
  try {
    await apiDelete(`/api/goals/${id}`);
    toast('Goal deleted');
    loadGoals();
  } catch (err) { toast(err.message, 'error'); }
}

async function openEditTask(id) {
  const task = allTasks.find(t => t.id === id);
  if (!task) { toast('Task not found', 'error'); return; }

  // Populate dropdowns first (same as openTaskModal)
  const sel = document.getElementById('taskGoalId');
  if (allGoals.length === 0) {
    try { const r = await apiGet('/api/goals'); allGoals = r.data || []; } catch (_) {}
  }
  sel.innerHTML = '<option value="">— No goal —</option>' +
    allGoals.map(g => `<option value="${g.id}">${esc(g.title)}</option>`).join('');
  try {
    const cr = await apiGet('/api/fitness/categories');
    const cats = cr.data || [];
    const catSel = document.getElementById('taskFitnessCategoryId');
    catSel.innerHTML = '<option value="">— None —</option>' +
      cats.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  } catch (_) {}
  try {
    const tr = await apiGet('/api/tasks');
    const tasks = (tr.data || []).filter(t => t.id !== id);
    const parentSel = document.getElementById('taskParentId');
    parentSel.innerHTML = '<option value="">— Top-level task —</option>' +
      tasks.map(t => `<option value="${t.id}">${esc(t.title)}</option>`).join('');
  } catch (_) {}

  // Fill in fields
  document.getElementById('taskEditId').value        = task.id;
  document.getElementById('taskTitle').value          = task.title || '';
  document.getElementById('taskDesc').value           = task.description || '';
  document.getElementById('taskPriority').value       = task.priority || 'MEDIUM';
  document.getElementById('taskDue').value            = task.dueDate ? task.dueDate.slice(0,16) : '';
  if (typeof syncTaskCategorySelect === 'function') {
    syncTaskCategorySelect(task.category || '');
  } else {
    document.getElementById('taskCategory').value     = task.category || '';
  }
  document.getElementById('taskSection').value        = task.section || '';
  document.getElementById('taskGoalId').value         = task.goalId || '';
  document.getElementById('taskScheduledDate').value  = task.scheduledDate || '';
  document.getElementById('taskFitnessCategoryId').value = task.fitnessCategoryId || '';
  document.getElementById('taskCaloriesConsumed').value  = task.caloriesConsumed ?? '';
  document.getElementById('taskCaloriesBurned').value    = task.caloriesBurned ?? '';
  document.getElementById('caloriesRow').style.display  = task.fitnessCategoryId ? 'flex' : 'none';
  document.getElementById('taskParentId').value       = task.parentTaskId || '';
  document.getElementById('taskDuration').value       = task.durationMinutes ?? '';
  document.getElementById('taskAutoComplete').checked = task.autoComplete || false;
  // Recurring fields
  const recCb = document.getElementById('taskRecurring');
  recCb.checked = task.recurring || false;
  document.getElementById('taskRecurringTime').value = task.recurringTime || '08:00';
  document.getElementById('recurringTimeGroup').style.display = task.recurring ? 'block' : 'none';
  // Multi-reminder times
  _setReminderTimes(task.reminderTimes || []);

  // Switch modal to edit mode
  document.getElementById('taskModalTitle').textContent  = 'Edit Task';
  document.getElementById('taskSubmitBtn').textContent   = 'Save Changes';
  openModal('taskModal');
}

async function openEditGoal(id) {
  const goal = allGoals.find(g => g.id === id);
  if (!goal) { toast('Goal not found', 'error'); return; }

  document.getElementById('goalEditId').value   = goal.id;
  document.getElementById('goalTitle').value    = goal.title || '';
  document.getElementById('goalDesc').value     = goal.description || '';
  document.getElementById('goalCategory').value = goal.category || 'OTHER';
  document.getElementById('goalTarget').value   = goal.targetDate || '';

  document.getElementById('goalModalTitle').textContent = 'Edit Goal';
  document.getElementById('goalSubmitBtn').textContent  = 'Save Changes';
  openModal('goalModal');
}

async function openTaskCollab(id) {
  const task = allTasks.find(t => t.id === id);
  if (!task) { toast('Task not found', 'error'); return; }
  const email = prompt(`Add collaborator to "${esc(task.title)}"\nEnter their email address:`);
  if (!email || !email.trim()) return;
  try {
    await apiPost(`/api/tasks/${id}/collaborators`, { email: email.trim().toLowerCase() });
    toast('Collaborator added! They can now see this task.');
    loadTasks();
  } catch (err) { toast(err.message || 'Failed to add collaborator', 'error'); }
}

async function openGoalCollab(id) {
  const goal = allGoals.find(g => g.id === id);
  if (!goal) { toast('Goal not found', 'error'); return; }
  const email = prompt(`Add collaborator to goal "${esc(goal.title)}"\nEnter their email address:`);
  if (!email || !email.trim()) return;
  try {
    await apiPost(`/api/goals/${id}/collaborators`, { email: email.trim().toLowerCase() });
    toast('Collaborator added! They can now see this goal.');
    loadGoals();
  } catch (err) { toast(err.message || 'Failed to add collaborator', 'error'); }
}

// ==========================================================================
// FITNESS — CALORIE SUMMARY
// ==========================================================================

async function loadCalorieSummary() {
  const date = document.getElementById('fitnessSummaryDate').value;
  if (!date) { toast('Please select a date first.', 'error'); return; }
  try {
    const res = await apiGet(`/api/tasks/calories/summary?date=${date}`);
    const d   = res.data || res;
    const consumed = d.totalConsumed || 0;
    const burned   = d.totalBurned   || 0;
    const net      = d.net           != null ? d.net : (consumed - burned);
    document.getElementById('calConsumedDisplay').textContent = `Consumed: ${consumed} kcal`;
    document.getElementById('calBurnedDisplay').textContent   = `Burned: ${burned} kcal`;
    const netEl = document.getElementById('calNetDisplay');
    netEl.textContent = `Net: ${net} kcal`;
    netEl.style.color = net > 0 ? '#e07b54' : net < 0 ? '#4caf96' : '';
    document.getElementById('calorieSummaryBar').style.display = 'flex';
  } catch (err) { toast(err.message, 'error'); }
}

// ==========================================================================
// PERFORMANCE SYSTEM — FITNESS MODULE
// ==========================================================================

// ---- State ----
let _fitSelectedDate = new Date().toISOString().slice(0, 10);
let _fitProfile      = null;
let _activeWorkouts  = [];
let _completedVisible = false;
let _calcOpen        = false;

// ---- Element helper ----
function el(id) { return document.getElementById(id); }

// ---- FAB visibility ----
function showFitFab() {
  const fab = el('fitAddWorkoutFab');
  if (fab) fab.classList.add('visible');
}
function hideFitFab() {
  const fab = el('fitAddWorkoutFab');
  if (fab) fab.classList.remove('visible');
}

// ==========================================================================
// TAB INIT
// ==========================================================================
function initFitnessTab() {
  renderDateScroller();
  loadFitnessProfile().then(() => loadFitnessSummary(_fitSelectedDate));
  loadActiveWorkouts();
  initScheduleSection();
  showFitFab();
}

// ==========================================================================
// DATE SCROLLER
// ==========================================================================
function renderDateScroller() {
  const scroller = el('fitDateScroll');
  if (!scroller) return;
  const today = new Date();
  const DAYS  = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  const items = [];
  for (let i = -3; i <= 3; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    const str      = d.toISOString().slice(0, 10);
    const isActive = str === _fitSelectedDate;
    items.push(`
      <div class="fit-date-item${isActive ? ' active' : ''}" onclick="selectFitDate('${str}')">
        <span class="fit-date-dow">${DAYS[d.getDay()]}</span>
        <span class="fit-date-num">${d.getDate()}</span>
      </div>`);
  }
  scroller.innerHTML = items.join('');
  // Scroll to center (active item)
  const active = scroller.querySelector('.active');
  if (active) active.scrollIntoView({ inline: 'center', behavior: 'smooth' });
}

function selectFitDate(dateStr) {
  _fitSelectedDate = dateStr;
  renderDateScroller();
  loadFitnessSummary(dateStr);
}

// ==========================================================================
// FITNESS PROFILE
// ==========================================================================
async function loadFitnessProfile() {
  try {
    const res = await apiGet('/api/fitness/profile');
    _fitProfile = res.data || null;
    if (_fitProfile && _fitProfile.dailyCalorieGoal > 0 && el('fitSumGoal')) {
      el('fitSumGoal').textContent = _fitProfile.dailyCalorieGoal;
    }
  } catch (_) {}
}

function openProfileEdit() {
  if (_fitProfile) {
    if (el('profAge'))      el('profAge').value      = _fitProfile.age      || '';
    if (el('profWeight'))   el('profWeight').value   = _fitProfile.weightKg || '';
    if (el('profHeight'))   el('profHeight').value   = _fitProfile.heightCm || '';
    if (el('profGender'))   el('profGender').value   = _fitProfile.gender   || 'M';
    if (el('profActivity')) el('profActivity').value = _fitProfile.activityLevel || 'MODERATE';
    if (el('profGoal'))     el('profGoal').value     = _fitProfile.dailyCalorieGoal || '';
  }
  openModal('fitProfileModal');
}

async function saveFitnessProfile(e) {
  e.preventDefault();
  try {
    const res = await apiPut('/api/fitness/profile', {
      age:              parseInt(el('profAge').value)      || 0,
      weightKg:         parseFloat(el('profWeight').value) || 0,
      heightCm:         parseFloat(el('profHeight').value) || 0,
      gender:           el('profGender').value,
      activityLevel:    el('profActivity').value,
      dailyCalorieGoal: parseInt(el('profGoal').value)     || 0
    });
    _fitProfile = res.data;
    el('fitProfileModal').classList.add('hidden');
    toast('Profile saved! ✅', 'success');
    loadFitnessSummary(_fitSelectedDate);
  } catch (err) { toast(err.message, 'error'); }
}

// ==========================================================================
// DAILY SUMMARY + PROGRESS RING
// ==========================================================================
async function loadFitnessSummary(dateStr) {
  try {
    const res      = await apiGet(`/api/calories/summary?date=${dateStr}`);
    const d        = res.data || {};
    const consumed = d.consumed || 0;
    const goal     = (_fitProfile && _fitProfile.dailyCalorieGoal > 0)
                     ? _fitProfile.dailyCalorieGoal : 2000;
    const remaining = Math.max(0, goal - consumed);

    if (el('fitSumConsumed'))  el('fitSumConsumed').textContent  = consumed;
    if (el('fitSumGoal'))      el('fitSumGoal').textContent      = goal;

    const remEl = el('fitSumRemaining');
    if (remEl) {
      if (consumed > goal) {
        remEl.className     = 'fit-sum-val over-goal';
        remEl.textContent   = (consumed - goal) + ' over';
      } else {
        remEl.className     = 'fit-sum-val remaining';
        remEl.textContent   = remaining;
      }
    }
    drawProgressRing(consumed, goal);
  } catch (_) {
    drawProgressRing(0, 2000);
  }
}

function drawProgressRing(consumed, goal) {
  const circumference = 301.6; // 2π × 48
  const pct    = goal > 0 ? Math.min(consumed / goal, 1) : 0;
  const offset = circumference * (1 - pct);
  const fillEl = el('fitRingFill');
  const pctEl  = el('fitRingPct');
  if (fillEl) {
    fillEl.style.strokeDashoffset = offset;
    fillEl.style.stroke = pct >= 1 ? '#f87171' : pct >= 0.75 ? '#fbbf24' : '#6c63ff';
  }
  if (pctEl) pctEl.textContent = Math.round(pct * 100) + '%';
}

// ---- Quick Calorie Log ----
function toggleQuickLog() {
  const row = el('fitQuickLogRow');
  const btn = row ? row.nextElementSibling : null;
  if (!row) return;
  const isVisible = row.style.display !== 'none';
  row.style.display = isVisible ? 'none' : 'flex';
  if (btn) btn.style.display = isVisible ? '' : 'none';
}

async function quickLogCalories() {
  const consumed = parseInt(el('fitQuickConsumed')?.value) || 0;
  const burned   = parseInt(el('fitQuickBurned')?.value)   || 0;
  const mealType = el('fitQuickMeal')?.value || 'SNACK';
  if (!consumed && !burned) { toast('Enter at least one value', 'error'); return; }
  try {
    await apiPost('/api/calories', { date: _fitSelectedDate, consumed, burned, mealType });
    if (el('fitQuickConsumed')) el('fitQuickConsumed').value = '';
    if (el('fitQuickBurned'))   el('fitQuickBurned').value   = '';
    toast('Calories logged! ✅', 'success');
    toggleQuickLog();
    loadFitnessSummary(_fitSelectedDate);
  } catch (err) { toast(err.message, 'error'); }
}

// ==========================================================================
// FOOD CALORIE LOOKUP
// ==========================================================================
// kcal per 100 g (approximate)
const FOOD_DB = {
  // Grains & breads
  'rice':130,'white rice':130,'brown rice':112,'basmati rice':130,
  'bread':265,'white bread':265,'whole wheat bread':247,'chapati':297,'roti':297,
  'naan':310,'paratha':326,'dosa':168,'idli':58,'upma':145,
  'pasta':371,'noodles':138,'oats':389,'poha':110,'quinoa':120,
  // Pulses & legumes
  'dal':116,'lentils':116,'chickpeas':164,'rajma':127,'kidney beans':127,
  'black beans':132,'peas':81,'tofu':76,'paneer':265,'soya':173,
  // Vegetables
  'potato':77,'sweet potato':86,'carrot':41,'spinach':23,'tomato':18,
  'onion':40,'broccoli':34,'cauliflower':25,'cabbage':25,'cucumber':15,
  'beetroot':43,'corn':96,'mushroom':22,'pumpkin':26,'zucchini':17,
  // Fruits
  'apple':52,'banana':89,'mango':60,'orange':47,'grapes':67,
  'watermelon':30,'papaya':43,'pineapple':50,'strawberry':33,'kiwi':61,
  'guava':68,'pomegranate':83,'blueberry':57,'avocado':160,'coconut':354,
  // Proteins
  'chicken':165,'chicken breast':165,'chicken leg':200,'egg':155,
  'boiled egg':155,'omelette':154,'fish':100,'salmon':208,'tuna':130,
  'prawn':99,'shrimp':99,'mutton':250,'beef':250,'pork':242,
  // Dairy
  'milk':61,'whole milk':61,'skim milk':34,'curd':98,'yogurt':59,
  'greek yogurt':97,'cheese':402,'butter':717,'ghee':900,'cream':340,
  'ice cream':207,'whey protein':370,
  // Snacks & fast food
  'pizza':266,'burger':295,'fries':312,'chips':547,'biscuit':502,
  'chocolate':546,'cake':350,'cookie':480,'samosa':252,'vada':290,
  'pakora':260,'bhel puri':175,'pani puri':120,
  // Nuts & seeds
  'almonds':579,'cashews':553,'peanuts':567,'walnuts':654,'pistachios':562,
  'sunflower seeds':584,'chia seeds':486,
  // Beverages (per 100 ml)
  'orange juice':45,'apple juice':46,'coconut water':19,'lassi':75,
  'tea':2,'coffee':5,'green tea':1,
  // Common meals (average)
  'biryani':180,'fried rice':185,'khichdi':130,'sambhar':35,
  'rasam':30,'chole':164,'palak paneer':120,'butter chicken':165,
  'dal makhani':145,'aloo gobi':95
};

function foodSearchLive(query) {
  const box = document.getElementById('foodSuggestions');
  if (!box) return;
  const q = query.toLowerCase().trim();
  if (!q) { box.style.display = 'none'; return; }
  // parse "rice 150g" style
  const parsed = q.match(/^([a-z ]+?)\s*(\d+)?\s*g?$/);
  const foodPart = parsed ? parsed[1].trim() : q;
  const matches = Object.keys(FOOD_DB).filter(k => k.includes(foodPart)).slice(0, 6);
  if (!matches.length) { box.style.display = 'none'; return; }
  box.innerHTML = matches.map(f =>
    `<div class="food-sug-item" onclick="selectFood('${f}')">${f} <span>${FOOD_DB[f]} kcal/100g</span></div>`
  ).join('');
  box.style.display = 'block';
}

function selectFood(name) {
  const inp = document.getElementById('fitFoodSearch');
  if (inp) { const qty = inp.value.match(/(\d+)\s*g?$/); inp.value = qty ? `${name} ${qty[1]}g` : `${name} 100g`; }
  const box = document.getElementById('foodSuggestions');
  if (box) box.style.display = 'none';
  lookupFoodCalories();
}

function lookupFoodCalories() {
  const raw   = (document.getElementById('fitFoodSearch')?.value || '').toLowerCase().trim();
  if (!raw) { toast('Enter a food name', 'error'); return; }
  // Parse "rice 150g" or "banana 2" (treat plain number as grams)
  const m = raw.match(/^([a-z ]+?)\s*(\d+(?:\.\d+)?)\s*g?$/);
  const foodName = m ? m[1].trim() : raw;
  const qty      = m ? parseFloat(m[2]) : 100;
  const per100g  = FOOD_DB[foodName];
  if (per100g === undefined) {
    toast(`\u201C${foodName}\u201D not in database \u2014 enter calories manually`, 'error');
    return;
  }
  const kcal = Math.round(per100g * qty / 100);
  const inp  = document.getElementById('fitQuickConsumed');
  if (inp) inp.value = kcal;
  document.getElementById('foodSuggestions').style.display = 'none';
  toast(`${foodName} ${qty}g \u2248 ${kcal} kcal \u2705`, 'success');
}

// ==========================================================================
// CALORIE CALCULATOR
// ==========================================================================
function toggleCalcForm() {
  _calcOpen = !_calcOpen;
  const body    = el('fitCalcBody');
  const chevron = el('fitCalcChevron');
  if (body)    body.style.display    = _calcOpen ? 'block' : 'none';
  if (chevron) chevron.classList.toggle('open', _calcOpen);
  if (_calcOpen && _fitProfile) {
    if (el('calcAge'))      el('calcAge').value      = _fitProfile.age      || '';
    if (el('calcWeight'))   el('calcWeight').value   = _fitProfile.weightKg || '';
    if (el('calcHeight'))   el('calcHeight').value   = _fitProfile.heightCm || '';
    if (el('calcGender'))   el('calcGender').value   = _fitProfile.gender   || 'M';
    if (el('calcActivity')) el('calcActivity').value = _fitProfile.activityLevel || 'MODERATE';
  }
}

async function calculateAndSave(e) {
  e.preventDefault();
  const age      = parseInt(el('calcAge').value);
  const weight   = parseFloat(el('calcWeight').value);
  const height   = parseFloat(el('calcHeight').value);
  const gender   = el('calcGender').value;
  const activity = el('calcActivity').value;
  if (!age || !weight || !height) { toast('Fill all fields', 'error'); return; }

  // Mifflin-St Jeor formula
  let bmr  = 10 * weight + 6.25 * height - 5 * age;
  bmr     += (gender === 'M') ? 5 : -161;
  const multipliers = { SEDENTARY: 1.2, LIGHT: 1.375, MODERATE: 1.55, ACTIVE: 1.725, VERY_ACTIVE: 1.9 };
  const tdee = Math.round(bmr * (multipliers[activity] || 1.55));

  if (el('fitCalcResultVal')) el('fitCalcResultVal').textContent = tdee;
  if (el('fitCalcResult'))    el('fitCalcResult').style.display   = 'block';

  try {
    const res = await apiPut('/api/fitness/profile', {
      age, weightKg: weight, heightCm: height,
      gender, activityLevel: activity, dailyCalorieGoal: tdee
    });
    _fitProfile = res.data;
    toast(`Goal set: ${tdee} kcal/day ✅`, 'success');
    loadFitnessSummary(_fitSelectedDate);
  } catch (err) { toast('Saved locally. ' + err.message); }
}

// ==========================================================================
// WORKOUT LIST
// ==========================================================================
async function loadActiveWorkouts() {
  const listEl = el('activeWorkoutsList');
  if (!listEl) return;
  try {
    const res      = await apiGet('/api/workouts?archived=false');
    _activeWorkouts = res.data || [];
    const countEl  = el('activeWorkoutsCount');
    if (countEl) countEl.textContent = _activeWorkouts.length;
    if (!_activeWorkouts.length) {
      listEl.innerHTML = '<p class="loading">No active workouts yet. Tap "+ Add Workout" to begin! 💪</p>';
      return;
    }
    listEl.innerHTML = _activeWorkouts.map(w => renderWorkoutCard(w)).join('');
  } catch (err) {
    if (listEl) listEl.innerHTML = `<p class="loading">${esc(err.message)}</p>`;
  }
}

async function loadCompletedWorkouts() {
  const listEl = el('completedWorkoutsList');
  if (!listEl) return;
  listEl.innerHTML = '<div class="loading">Loading…</div>';
  try {
    const res      = await apiGet('/api/workouts/all');
    const all      = res.data || [];
    const completed = all.filter(w => w.status === 'COMPLETED' || w.archived);
    if (!completed.length) {
      listEl.innerHTML = '<p class="loading">No completed workouts yet.</p>';
      return;
    }
    listEl.innerHTML = completed.map(w => renderWorkoutCard(w, true)).join('');
  } catch (err) {
    if (listEl) listEl.innerHTML = `<p class="loading">${esc(err.message)}</p>`;
  }
}

function toggleCompletedSection() {
  _completedVisible = !_completedVisible;
  const listEl    = el('completedWorkoutsList');
  const chevronEl = el('completedChevron');
  if (listEl) {
    listEl.style.display = _completedVisible ? 'flex' : 'none';
    if (_completedVisible) { listEl.style.flexDirection = 'column'; listEl.style.gap = '0.75rem'; }
  }
  if (chevronEl) chevronEl.classList.toggle('open', _completedVisible);
  if (_completedVisible) loadCompletedWorkouts();
}

// ==========================================================================
// WEEKLY EXERCISE SCHEDULE
// ==========================================================================
let _schedCurrentWeekStart = null; // ISO string "YYYY-MM-DD" (always Monday)
let _schedMode             = 'custom'; // 'custom' | 'ai'
let _schedData             = null; // WorkoutSchedule from API
let _schedMonthlyVisible   = false;
let _schedCurrentMonth     = null; // { year, month } 1-based

/** Returns ISO date string for the Monday of the given date. */
function schedMonday(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  const day = d.getDay(); // 0=Sun
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d.toISOString().slice(0, 10);
}

/** Human-readable label: "Mon Feb 24 – Sun Mar 2" */
function schedWeekRangeLabel(mondayStr) {
  const mon = new Date(mondayStr + 'T00:00:00');
  const sun = new Date(mon); sun.setDate(mon.getDate() + 6);
  const fmt = d => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return `${fmt(mon)} – ${fmt(sun)}`;
}

function initScheduleSection() {
  _schedCurrentWeekStart = schedMonday(new Date().toISOString().slice(0, 10));
  const now = new Date();
  _schedCurrentMonth = { year: now.getFullYear(), month: now.getMonth() + 1 };
  setSchedMode('custom');
  loadSchedule();
}

/** Toggle between 'custom' (week grid) and 'ai' (AI prompt) modes. */
function setSchedMode(mode) {
  _schedMode = mode;
  document.querySelectorAll('.sched-mode-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.mode === mode);
  });
  const aiPanel     = el('schedAiPanel');
  const customPanel = el('schedCustomPanel');
  if (aiPanel)     aiPanel.style.display     = mode === 'ai'     ? 'block' : 'none';
  if (customPanel) customPanel.style.display = mode === 'custom' ? 'block' : 'none';
}

function schedWeekPrev() {
  const d = new Date(_schedCurrentWeekStart + 'T00:00:00');
  d.setDate(d.getDate() - 7);
  _schedCurrentWeekStart = d.toISOString().slice(0, 10);
  loadSchedule();
}

function schedWeekNext() {
  const d = new Date(_schedCurrentWeekStart + 'T00:00:00');
  d.setDate(d.getDate() + 7);
  _schedCurrentWeekStart = d.toISOString().slice(0, 10);
  loadSchedule();
}

async function loadSchedule() {
  const labelEl = el('schedWeekLabel');
  if (labelEl) labelEl.textContent = schedWeekRangeLabel(_schedCurrentWeekStart);
  const gridEl = el('schedWeekGrid');
  if (gridEl) gridEl.innerHTML = '<div style="text-align:center;padding:1rem;color:var(--text-muted)">Loading…</div>';
  try {
    const res = await apiGet(`/api/workout-schedule?weekStart=${_schedCurrentWeekStart}`);
    _schedData = res.data;
    renderWeekGrid(_schedData);
  } catch (err) {
    if (gridEl) gridEl.innerHTML = `<p style="color:var(--text-muted);padding:1rem">${esc(err.message)}</p>`;
  }
}

function renderWeekGrid(data) {
  const gridEl = el('schedWeekGrid');
  if (!gridEl) return;
  const days = data && data.days ? data.days : [];
  const todayStr = new Date().toISOString().slice(0, 10);
  gridEl.innerHTML = days.map(day => renderDayCol(day, todayStr)).join('');
}

function renderDayCol(day, todayStr) {
  const DOW_SHORT  = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
  const DOW_ORDER  = {MONDAY:0,TUESDAY:1,WEDNESDAY:2,THURSDAY:3,FRIDAY:4,SATURDAY:5,SUNDAY:6};
  const label = DOW_SHORT[DOW_ORDER[day.dayOfWeek]] ?? day.dayOfWeek;
  const dateNum = day.date ? new Date(day.date + 'T00:00:00').getDate() : '';
  const isToday = day.date === todayStr;
  const workouts = day.workouts || [];
  const pwHtml = workouts.map(pw => renderPlannedWorkout(pw, day.dayOfWeek)).join('');
  return `
<div class="sched-day-col${isToday ? ' today-col' : ''}">
  <div class="sched-day-header">
    <div>${label}</div>
    <div class="sched-day-date">${dateNum}</div>
  </div>
  <div class="sched-day-body" id="sched-day-${day.dayOfWeek}">
    ${pwHtml}
    <button class="sched-add-btn" onclick="addPlannedWorkout('${day.dayOfWeek}')">+ Add</button>
  </div>
</div>`;
}

function renderPlannedWorkout(pw, dayOfWeek) {
  const exCount = (pw.exercises || []).length;
  return `
<div class="sched-planned-workout" id="spw-${pw.planId}">
  <div class="sched-pw-name" title="${esc(pw.name)}">${esc(pw.name)}</div>
  <div class="sched-pw-meta">${pw.type || ''} ${pw.durationMinutes ? pw.durationMinutes + 'min' : ''}</div>
  ${exCount ? `<div class="sched-pw-meta">${exCount} exercise${exCount>1?'s':''}</div>` : ''}
  <div class="sched-pw-actions">
    <button class="sched-pw-btn" onclick="toggleSchedExList('${pw.planId}')">👁 Exercises</button>
    <button class="sched-pw-btn delete" onclick="deletePlannedWorkout('${dayOfWeek}','${pw.planId}')">🗑</button>
  </div>
  <ul class="sched-ex-list" id="scex-${pw.planId}" style="display:none">
    ${(pw.exercises || []).map(e => `<li>${esc(e.name)}${e.sets ? ' ' + e.sets + '×' + (e.reps||'?') : ''}</li>`).join('') || '<li>No exercises</li>'}
  </ul>
</div>`;
}

function toggleSchedExList(planId) {
  const ul = el(`scex-${planId}`);
  if (ul) ul.style.display = ul.style.display === 'none' ? 'block' : 'none';
}

function addPlannedWorkout(dayOfWeek) {
  const dayBody = el(`sched-day-${dayOfWeek}`);
  if (!dayBody || dayBody.querySelector('.sched-add-form')) return;
  const addBtn = dayBody.querySelector('.sched-add-btn');
  const form = document.createElement('div');
  form.className = 'sched-add-form';
  form.id = `sched-add-form-${dayOfWeek}`;
  form.innerHTML = `
    <input type="text" id="spw-name-${dayOfWeek}" placeholder="Workout name *" style="font-weight:600"/>
    <select id="spw-type-${dayOfWeek}">
      <option value="">— Type —</option>
      <option value="STRENGTH">Strength</option>
      <option value="CARDIO">Cardio</option>
      <option value="FLEXIBILITY">Flexibility</option>
      <option value="HIIT">HIIT</option>
      <option value="SPORT">Sport</option>
      <option value="OTHER">Other</option>
    </select>
    <input type="number" id="spw-dur-${dayOfWeek}" placeholder="Duration (min)" min="1"/>
    <div class="sched-add-form-btns">
      <button class="cancel-btn" onclick="cancelPlannedWorkout('${dayOfWeek}')">Cancel</button>
      <button class="save-btn"   onclick="savePlannedWorkout('${dayOfWeek}')">Save</button>
    </div>`;
  if (addBtn) dayBody.insertBefore(form, addBtn); else dayBody.appendChild(form);
  el(`spw-name-${dayOfWeek}`)?.focus();
}

function cancelPlannedWorkout(dayOfWeek) {
  const form = el(`sched-add-form-${dayOfWeek}`);
  if (form) form.remove();
}

async function savePlannedWorkout(dayOfWeek) {
  const name = el(`spw-name-${dayOfWeek}`)?.value?.trim();
  if (!name) { toast('Enter a workout name', 'error'); return; }
  const type = el(`spw-type-${dayOfWeek}`)?.value || undefined;
  const dur  = parseInt(el(`spw-dur-${dayOfWeek}`)?.value) || undefined;

  if (!_schedData) _schedData = { weekStartDate: _schedCurrentWeekStart, days: [] };
  let day = (_schedData.days || []).find(d => d.dayOfWeek === dayOfWeek);
  if (!day) {
    const DOW_OFFSET = {MONDAY:0,TUESDAY:1,WEDNESDAY:2,THURSDAY:3,FRIDAY:4,SATURDAY:5,SUNDAY:6};
    const base = new Date(_schedCurrentWeekStart + 'T00:00:00');
    base.setDate(base.getDate() + (DOW_OFFSET[dayOfWeek] ?? 0));
    day = { dayOfWeek, date: base.toISOString().slice(0, 10), workouts: [] };
    _schedData.days.push(day);
  }
  day.workouts = day.workouts || [];
  day.workouts.push({ name, type, durationMinutes: dur, exercises: [], notes: '' });

  try {
    const res = await apiPut('/api/workout-schedule', {
      weekStartDate: _schedCurrentWeekStart,
      days: _schedData.days
    });
    _schedData = res.data;
    renderWeekGrid(_schedData);
    toast('Workout added to schedule ✅', 'success');
  } catch (err) { toast(err.message, 'error'); }
}

async function deletePlannedWorkout(dayOfWeek, planId) {
  if (!_schedData) return;
  const day = (_schedData.days || []).find(d => d.dayOfWeek === dayOfWeek);
  if (!day) return;
  day.workouts = (day.workouts || []).filter(pw => pw.planId !== planId);
  try {
    const res = await apiPut('/api/workout-schedule', {
      weekStartDate: _schedCurrentWeekStart, days: _schedData.days
    });
    _schedData = res.data;
    renderWeekGrid(_schedData);
  } catch (err) { toast(err.message, 'error'); }
}

async function pushWeekToActive() {
  try {
    const res = await apiPost(`/api/workout-schedule/push?weekStart=${_schedCurrentWeekStart}`, {});
    const msg = res.data?.message || 'Pushed to active workouts';
    toast('✅ ' + msg, 'success');
    loadActiveWorkouts();
  } catch (err) { toast(err.message, 'error'); }
}

function toggleSchedMonthly() {
  _schedMonthlyVisible = !_schedMonthlyVisible;
  const panel = el('schedMonthPanel');
  if (panel) panel.style.display = _schedMonthlyVisible ? 'block' : 'none';
  if (_schedMonthlyVisible) renderMonthGrid();
}

function schedMonthPrev() {
  _schedCurrentMonth.month--;
  if (_schedCurrentMonth.month < 1) { _schedCurrentMonth.month = 12; _schedCurrentMonth.year--; }
  renderMonthGrid();
}

function schedMonthNext() {
  _schedCurrentMonth.month++;
  if (_schedCurrentMonth.month > 12) { _schedCurrentMonth.month = 1; _schedCurrentMonth.year++; }
  renderMonthGrid();
}

async function renderMonthGrid() {
  const labelEl = el('schedMonthLabel');
  if (labelEl) {
    const d = new Date(_schedCurrentMonth.year, _schedCurrentMonth.month - 1, 1);
    labelEl.textContent = d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  }
  const gridEl = el('schedMonthGrid');
  if (!gridEl) return;

  // Fetch all schedules to know which weeks have plans
  let weekStarts = new Set();
  try {
    const res = await apiGet('/api/workout-schedule/all');
    (res.data || []).forEach(s => weekStarts.add(s.weekStartDate));
  } catch (_) {}

  const { year, month } = _schedCurrentMonth;
  const firstDay = new Date(year, month - 1, 1);
  const lastDay  = new Date(year, month, 0);
  const todayStr = new Date().toISOString().slice(0, 10);
  const DOW_HDR  = ['Mo','Tu','We','Th','Fr','Sa','Su'];

  let html = DOW_HDR.map(d => `<div class="sched-month-day-hdr">${d}</div>`).join('');

  // Leading blanks (Mon=1)
  const startDow = firstDay.getDay() === 0 ? 7 : firstDay.getDay();
  for (let i = 1; i < startDow; i++) html += `<div></div>`;

  for (let day = 1; day <= lastDay.getDate(); day++) {
    const d = new Date(year, month - 1, day);
    const dateStr = d.toISOString().slice(0, 10);
    const monday  = schedMonday(dateStr);
    const hasPlan = weekStarts.has(monday);
    const isToday = dateStr === todayStr;
    html += `<div class="sched-month-day${hasPlan ? ' has-plan' : ''}${isToday ? ' today' : ''}"
               onclick="jumpToWeek('${monday}')" title="${dateStr}">${day}
               ${hasPlan ? '<div class="sched-dot"></div>' : ''}
             </div>`;
  }
  gridEl.innerHTML = html;
}

function jumpToWeek(mondayStr) {
  _schedCurrentWeekStart = mondayStr;
  toggleSchedMonthly(); // hide month panel
  loadSchedule();
}

async function schedAiAdd() {
  const input = el('schedAiInput');
  const prompt = input?.value?.trim();
  if (!prompt) { toast('Enter a prompt first', 'error'); return; }

  const btn = document.querySelector('.sched-ai-btn');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Planning…'; }

  try {
    const aiRes = await apiPost('/api/ai/chat', {
      message: `You are a fitness planner. The user wants: "${prompt}".
Return ONLY a JSON array of workout objects, no extra text. Each object must have:
{ "dayOfWeek": 1-7 (1=Monday), "name": string, "type": "STRENGTH|CARDIO|FLEXIBILITY|HIIT|SPORT|OTHER", "durationMinutes": number }.
Plan only the requested days. Example response: [{"dayOfWeek":1,"name":"Push Day","type":"STRENGTH","durationMinutes":60}]`
    });

    // Parse JSON from AI response text. AiChatResponse wraps the reply in message.content
    const text = aiRes.data?.message?.content
              || aiRes.data?.reply
              || (typeof aiRes.data === 'string' ? aiRes.data : '')
              || '';
    const match = text.match(/\[[\s\S]*?\]/);
    if (!match) { toast('AI did not return a valid plan. Check Groq API key.', 'error'); return; }
    const plan = JSON.parse(match[0]);

    if (!_schedData) _schedData = { weekStartDate: _schedCurrentWeekStart, days: [] };
    const base = new Date(_schedCurrentWeekStart + 'T00:00:00');

    for (const item of plan) {
      let day = (_schedData.days || []).find(d => d.dayOfWeek === item.dayOfWeek);
      if (!day) {
        const dayDate = new Date(base);
        dayDate.setDate(base.getDate() + item.dayOfWeek - 1);
        day = { dayOfWeek: item.dayOfWeek, date: dayDate.toISOString().slice(0, 10), workouts: [] };
        _schedData.days.push(day);
      }
      day.workouts = day.workouts || [];
      day.workouts.push({ name: item.name, type: item.type, durationMinutes: item.durationMinutes, exercises: [] });
    }

    const res = await apiPut('/api/workout-schedule', {
      weekStartDate: _schedCurrentWeekStart, days: _schedData.days
    });
    _schedData = res.data;
    renderWeekGrid(_schedData);
    if (input) input.value = '';
    toast('AI planned your week! ✅', 'success');
  } catch (err) {
    toast('AI plan failed: ' + err.message, 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '✨ Plan with AI'; }
  }
}

// ==========================================================================
// WORKOUT CARD RENDER
// ==========================================================================
function renderWorkoutCard(w, isArchived) {
  const statusLower = (w.status || 'draft').toLowerCase().replace('_', '_');
  const statusLabels = {
    draft: '📝 Draft', pending: '⭕ Pending',
    in_progress: '🔄 In Progress', completed: '✅ Completed', archived: '📦 Archived'
  };
  const statusLabel = statusLabels[statusLower] || w.status;

  const dateStr = w.workoutDate
    ? new Date(w.workoutDate + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    : '';
  const exercises = w.exercises || [];
  const exDone    = exercises.filter(e => e.status === 'DONE').length;
  const hasCollab = w.collaboratorIds && w.collaboratorIds.length > 0;

  /* Compact preview list (read-only, status clickable) */
  const previewExHtml = exercises.length
    ? exercises.map((ex, idx) => {
        const sl = (ex.status || 'PENDING').toLowerCase();
        const sl2label = { pending: '⭕', in_progress: '🔄', done: '✅' };
        return `<div class="ex-preview-row">
          <span class="ex-preview-name">${esc(ex.name || 'Exercise ' + (idx+1))}</span>
          ${ex.sets ? `<span class="ex-preview-meta">${ex.sets}×${ex.reps||'?'} ${ex.weightKg ? ex.weightKg+'kg' : ''}</span>` : ''}
          <span class="ex-status ex-status-${sl}" style="cursor:pointer"
                onclick="cycleExerciseStatus('${w.id}',${idx},'${ex.status||'PENDING'}')"
                title="Click to cycle">${sl2label[sl] || ex.status}</span>
        </div>`;
      }).join('')
    : `<p style="font-size:0.8rem;color:var(--text-muted);margin:0">No exercises yet — click ✏️ Edit to add some.</p>`;

  /* Full exercise list in edit body */
  const exListHtml = exercises.length
    ? `<div class="ex-list" id="ex-list-${w.id}">${exercises.map((ex, idx) => renderExerciseItem(w.id, idx, ex)).join('')}</div>`
    : `<p style="font-size:0.82rem;color:var(--text-muted);padding:0 0 0.65rem">No exercises yet. Add one below!</p>`;

  return `
<div class="wk-card${isArchived ? ' wk-completed' : ''}" id="wk-${w.id}" data-id="${w.id}">
  <div class="wk-card-header" onclick="toggleExercisePreview('${w.id}')" title="Click to view exercises">
    <div class="wk-card-left">
      <span class="wk-card-name">${esc(w.name)}</span>
      <div style="display:flex;align-items:center;gap:0.4rem;flex-wrap:wrap;margin-top:0.12rem">
        <span class="wk-status wk-status-${statusLower}">${statusLabel}</span>
        ${w.type ? `<span style="font-size:0.7rem;color:var(--text-muted)">${w.type}</span>` : ''}
        ${dateStr ? `<span class="wk-card-date">${dateStr}</span>` : ''}
        ${exercises.length ? `<span style="font-size:0.7rem;color:var(--text-muted)">${exDone}/${exercises.length} done</span>` : ''}
        ${hasCollab ? `<span class="wk-collab-dot" title="${w.collaboratorIds.length} collaborator(s)"></span>` : ''}
        <span style="font-size:0.65rem;color:var(--text-muted);font-style:italic">▾ exercises</span>
      </div>
    </div>
    <div class="wk-card-right" onclick="event.stopPropagation()">
      <select class="wk-status-select" onchange="updateWorkoutStatus('${w.id}', this.value)">
        <option value="DRAFT"       ${w.status==='DRAFT'       ?'selected':''}>Draft</option>
        <option value="PENDING"     ${w.status==='PENDING'     ?'selected':''}>Pending</option>
        <option value="IN_PROGRESS" ${w.status==='IN_PROGRESS' ?'selected':''}>In Progress</option>
        <option value="COMPLETED"   ${w.status==='COMPLETED'   ?'selected':''}>Completed</option>
      </select>
      <button class="btn-icon" onclick="toggleWorkoutCard('${w.id}')" title="Edit workout">✏️</button>
      <button class="btn-icon" onclick="archiveWorkout('${w.id}')" title="${w.archived ? 'Unarchive' : 'Archive'}">📦</button>
      <button class="btn-icon" onclick="deleteWorkout('${w.id}')" title="Delete">🗑</button>
    </div>
  </div>

  <!-- Quick exercise preview (toggled by header click) -->
  <div id="ex-preview-${w.id}" class="ex-preview-panel" style="display:none">
    ${previewExHtml}
  </div>

  <!-- Full edit body (toggled by ✏️ Edit button) -->
  <div class="wk-card-body" id="wk-body-${w.id}" style="display:none">
    <div style="display:flex;gap:0.6rem;flex-wrap:wrap;margin-bottom:0.85rem">
      <input type="text" id="wk-name-${w.id}" value="${esc(w.name)}"
        style="flex:1;min-width:120px;background:var(--bg);border:1px solid var(--border);border-radius:7px;padding:0.4rem 0.65rem;color:var(--text);font-size:0.88rem;outline:none;font-family:inherit"
        placeholder="Workout name" onblur="renameWorkout('${w.id}',this.value)" onkeydown="if(event.key==='Enter')this.blur()"/>
      <select id="wk-type-${w.id}" onchange="updateWorkoutField('${w.id}')"
        style="background:var(--bg);border:1px solid var(--border);border-radius:7px;padding:0.4rem 0.5rem;color:var(--text);font-size:0.82rem;outline:none">
        <option value="">— Type —</option>
        <option value="STRENGTH"   ${w.type==='STRENGTH'   ?'selected':''}>Strength</option>
        <option value="CARDIO"     ${w.type==='CARDIO'     ?'selected':''}>Cardio</option>
        <option value="FLEXIBILITY"${w.type==='FLEXIBILITY'?'selected':''}>Flexibility</option>
        <option value="HIIT"       ${w.type==='HIIT'       ?'selected':''}>HIIT</option>
        <option value="SPORT"      ${w.type==='SPORT'      ?'selected':''}>Sport</option>
        <option value="OTHER"      ${w.type==='OTHER'      ?'selected':''}>Other</option>
      </select>
      <input type="date" id="wk-date-${w.id}" value="${w.workoutDate || ''}"
        onchange="updateWorkoutField('${w.id}')"
        style="background:var(--bg);border:1px solid var(--border);border-radius:7px;padding:0.4rem 0.5rem;color:var(--text);font-size:0.82rem;outline:none"/>
    </div>
    ${exListHtml}
    <div class="ex-add-form" id="ex-add-form-${w.id}" style="display:none">
      <div class="form-row">
        <div class="form-group"><label>Exercise Name *</label><input type="text" id="ex-name-${w.id}" placeholder="e.g. Bench Press" onkeydown="if(event.key==='Enter'){event.preventDefault();saveExercise('${w.id}')}"/></div>
      </div>
      <div class="form-row">
        <div class="form-group"><label>Sets</label><input type="number" id="ex-sets-${w.id}" min="0" value="3"/></div>
        <div class="form-group"><label>Reps</label><input type="number" id="ex-reps-${w.id}" min="0" value="10"/></div>
        <div class="form-group"><label>Weight (kg)</label><input type="number" id="ex-wt-${w.id}" min="0" step="0.5" value="0"/></div>
      </div>
      <div class="form-group"><label>Notes</label><input type="text" id="ex-notes-${w.id}" placeholder="Optional notes…"/></div>
      <div style="display:flex;gap:0.5rem;margin-top:0.6rem">
        <button class="btn-secondary btn-sm" onclick="hideAddExerciseForm('${w.id}')">Cancel</button>
        <button class="btn-primary btn-sm" onclick="saveExercise('${w.id}')">Add Exercise</button>
      </div>
    </div>
    <button class="btn-secondary btn-sm" id="ex-add-btn-${w.id}" onclick="showAddExerciseForm('${w.id}')" style="margin-bottom:0.7rem">+ Add Exercise</button>
    <div class="wk-meta-row">
      <span>👥 ${hasCollab ? w.collaboratorIds.map(() => '<span class="wk-collab-avatar">C</span>').join('') : 'No collaborators'}</span>
      <button class="btn-icon" onclick="addWorkoutCollaborator('${w.id}')" style="font-size:0.75rem">+ Add Collab</button>
      ${w.durationMinutes ? `<span>⏱ ${w.durationMinutes}min</span>` : ''}
      ${w.caloriesBurned  ? `<span>🔥 ${w.caloriesBurned}kcal</span>` : ''}
    </div>
  </div>
</div>`;
}

function renderExerciseItem(wid, idx, ex) {
  const statusLower  = (ex.status || 'PENDING').toLowerCase();
  const statusLabels = { pending: '⭕ Pending', in_progress: '🔄 In Progress', done: '✅ Done' };
  return `
<div class="ex-item" id="ex-${wid}-${idx}">
  <div class="ex-item-header">
    <span class="ex-item-name">${esc(ex.name || 'Exercise ' + (idx + 1))}</span>
    <span class="ex-status ex-status-${statusLower}"
          onclick="cycleExerciseStatus('${wid}',${idx},'${ex.status||'PENDING'}')"
          title="Click to change status">${statusLabels[statusLower] || ex.status}</span>
  </div>
  <div class="ex-item-details">
    ${ex.sets      ? `<span>Sets: <strong>${ex.sets}</strong></span>`       : ''}
    ${ex.reps      ? `<span>Reps: <strong>${ex.reps}</strong></span>`       : ''}
    ${ex.weightKg  ? `<span>Weight: <strong>${ex.weightKg}kg</strong></span>` : ''}
    ${ex.durationSeconds ? `<span>Duration: <strong>${ex.durationSeconds}s</strong></span>` : ''}
    ${ex.notes     ? `<span style="color:var(--text-muted)">📝 ${esc(ex.notes)}</span>` : ''}
  </div>
  <div class="ex-item-actions">
    <button class="btn-icon" onclick="deleteExercise('${wid}',${idx})" title="Delete">🗑</button>
  </div>
</div>`;
}

function toggleWorkoutCard(id) {
  const body    = el(`wk-body-${id}`);
  if (!body) return;
  const isOpen = body.style.display !== 'none';
  body.style.display = isOpen ? 'none' : 'block';
}

/** Toggle the compact exercise preview panel (triggered by clicking the card header). */
function toggleExercisePreview(id) {
  const preview = el(`ex-preview-${id}`);
  if (!preview) return;
  preview.style.display = preview.style.display === 'none' ? 'block' : 'none';
}

// ==========================================================================
// CREATE WORKOUT (inline — no modal)
// ==========================================================================
function createNewWorkout() {
  if (el('wk-new-form')) { el('newWorkoutNameInput')?.focus(); return; }
  const listEl = el('activeWorkoutsList');
  if (!listEl) return;
  const card = document.createElement('div');
  card.className = 'wk-card wk-card-new';
  card.id = 'wk-new-form';
  card.innerHTML = `
    <div class="wk-name-edit-wrap">
      <input class="wk-name-input" id="newWorkoutNameInput"
             placeholder="Workout name (e.g. Leg Day)…" autofocus
             onkeydown="if(event.key==='Enter'){event.preventDefault();saveNewWorkout()}
                        else if(event.key==='Escape')cancelNewWorkout()"/>
      <button class="btn-primary  btn-sm" onclick="saveNewWorkout()">Create</button>
      <button class="btn-secondary btn-sm" onclick="cancelNewWorkout()">Cancel</button>
    </div>`;
  listEl.insertBefore(card, listEl.firstChild);
  el('newWorkoutNameInput')?.focus();
}

async function saveNewWorkout() {
  const name = (el('newWorkoutNameInput')?.value || '').trim();
  if (!name) { toast('Please enter a workout name', 'error'); return; }
  try {
    await apiPost('/api/workouts', { name, status: 'PENDING', workoutDate: new Date().toISOString().slice(0, 10) });
    cancelNewWorkout();
    toast('Workout created! 💪', 'success');
    loadActiveWorkouts();
  } catch (err) { toast(err.message, 'error'); }
}

function cancelNewWorkout() { el('wk-new-form')?.remove(); }

// ==========================================================================
// WORKOUT UPDATES
// ==========================================================================
async function renameWorkout(id, name) {
  if (!name || !name.trim()) return;
  const w = _activeWorkouts.find(x => x.id === id);
  if (w && w.name === name.trim()) return;
  try {
    await apiPut(`/api/workouts/${id}`, { name: name.trim() });
    if (w) { w.name = name.trim(); }
    const nameEl = document.querySelector(`#wk-${id} .wk-card-name`);
    if (nameEl) nameEl.textContent = name.trim();
  } catch (err) { toast(err.message, 'error'); }
}

async function updateWorkoutField(id) {
  const w    = _activeWorkouts.find(x => x.id === id);
  const name = el(`wk-name-${id}`)?.value || (w ? w.name : '');
  const type = el(`wk-type-${id}`)?.value || undefined;
  const date = el(`wk-date-${id}`)?.value || undefined;
  const prevDate = w ? w.workoutDate : undefined;
  try {
    await apiPut(`/api/workouts/${id}`, { name, type, workoutDate: date });
    if (w) { w.type = type; w.workoutDate = date; }
    /* Re-render list when date changed so grouping stays accurate */
    if (date !== prevDate) await loadActiveWorkouts();
  } catch (err) { toast(err.message, 'error'); }
}

async function updateWorkoutStatus(id, status) {
  try {
    await apiPatch(`/api/workouts/${id}/status`, { status });
    const w      = _activeWorkouts.find(x => x.id === id);
    if (w) w.status = status;
    const badge  = document.querySelector(`#wk-${id} .wk-status`);
    if (badge) {
      badge.className = `wk-status wk-status-${status.toLowerCase()}`;
      const lbl = { DRAFT:'📝 Draft', PENDING:'⭕ Pending', IN_PROGRESS:'🔄 In Progress', COMPLETED:'✅ Completed' };
      badge.textContent = lbl[status] || status;
    }
    if (status === 'COMPLETED') {
      toast('🏆 Workout completed!', 'success');
      loadActiveWorkouts();
      if (_completedVisible) loadCompletedWorkouts();
    }
  } catch (err) { toast(err.message, 'error'); }
}

async function archiveWorkout(id) {
  try {
    const res = await apiPatch(`/api/workouts/${id}/archive`, {});
    toast(res.data?.archived ? '📦 Archived' : '📤 Unarchived');
    loadActiveWorkouts();
    if (_completedVisible) loadCompletedWorkouts();
  } catch (err) { toast(err.message, 'error'); }
}

async function deleteWorkout(id) {
  if (!confirm('Delete this workout? This cannot be undone.')) return;
  try {
    await apiDelete(`/api/workouts/${id}`);
    toast('Workout deleted');
    loadActiveWorkouts();
  } catch (err) { toast(err.message, 'error'); }
}

async function addWorkoutCollaborator(wid) {
  const email = prompt("Enter collaborator's email:");
  if (!email || !email.trim()) return;
  try {
    await apiPost(`/api/workouts/${wid}/collaborators`, { email: email.trim() });
    toast('Collaborator added! 👥', 'success');
    loadActiveWorkouts();
  } catch (err) { toast(err.message, 'error'); }
}

// ==========================================================================
// EXERCISES
// ==========================================================================
function showAddExerciseForm(wid) {
  const form = el(`ex-add-form-${wid}`);
  const btn  = el(`ex-add-btn-${wid}`);
  if (form) form.style.display = 'block';
  if (btn)  btn.style.display  = 'none';
  el(`ex-name-${wid}`)?.focus();
}

function hideAddExerciseForm(wid) {
  const form = el(`ex-add-form-${wid}`);
  const btn  = el(`ex-add-btn-${wid}`);
  if (form) form.style.display = 'none';
  if (btn)  btn.style.display  = '';
}

async function saveExercise(wid) {
  const name  = (el(`ex-name-${wid}`)?.value  || '').trim();
  if (!name) { toast('Exercise name required', 'error'); return; }
  const sets  = parseInt(el(`ex-sets-${wid}`)?.value)  || 0;
  const reps  = parseInt(el(`ex-reps-${wid}`)?.value)  || 0;
  const wt    = parseFloat(el(`ex-wt-${wid}`)?.value)  || 0;
  const notes = (el(`ex-notes-${wid}`)?.value || '').trim() || null;
  try {
    const res = await apiPost(`/api/workouts/${wid}/exercises`, { name, sets, reps, weightKg: wt, notes });
    const w   = res.data;
    const idx = _activeWorkouts.findIndex(x => x.id === wid);
    if (idx !== -1) _activeWorkouts[idx] = w;
    _replaceWorkoutCard(wid, w);
    toggleWorkoutCard(wid);
    toast('Exercise added! ✅', 'success');
    if (w.status === 'COMPLETED') {
      toast('🏆 All exercises done — Workout completed!', 'success');
      loadActiveWorkouts();
      if (_completedVisible) loadCompletedWorkouts();
    }
    const countEl = el('activeWorkoutsCount');
    if (countEl) countEl.textContent = _activeWorkouts.length;
  } catch (err) { toast(err.message, 'error'); }
}

async function cycleExerciseStatus(wid, idx, current) {
  const cycle  = { PENDING: 'IN_PROGRESS', IN_PROGRESS: 'DONE', DONE: 'PENDING' };
  const next   = cycle[current] || 'IN_PROGRESS';
  try {
    const res = await apiPatch(`/api/workouts/${wid}/exercises/${idx}/status`, { status: next });
    const w   = res.data;
    const wIdx = _activeWorkouts.findIndex(x => x.id === wid);
    if (wIdx !== -1) _activeWorkouts[wIdx] = w;

    // Update exercise badge in-place
    const exEl  = el(`ex-${wid}-${idx}`);
    if (exEl) {
      const badge  = exEl.querySelector('.ex-status');
      const labels = { PENDING: '⭕ Pending', IN_PROGRESS: '🔄 In Progress', DONE: '✅ Done' };
      if (badge) {
        badge.className   = `ex-status ex-status-${next.toLowerCase()}`;
        badge.textContent = labels[next] || next;
        badge.setAttribute('onclick', `cycleExerciseStatus('${wid}',${idx},'${next}')`);
      }
    }
    // Update workout status badge in-place
    const wkBadge = document.querySelector(`#wk-${wid} .wk-status`);
    if (wkBadge) {
      const sl = { DRAFT:'📝 Draft', PENDING:'⭕ Pending', IN_PROGRESS:'🔄 In Progress', COMPLETED:'✅ Completed' };
      wkBadge.className   = `wk-status wk-status-${w.status.toLowerCase()}`;
      wkBadge.textContent = sl[w.status] || w.status;
    }
    // Update progress counter in card header
    const exercises = w.exercises || [];
    const done      = exercises.filter(e => e.status === 'DONE').length;
    const doneTxt   = document.querySelector(`#wk-${wid} [data-progress]`);
    // (progress text update is minor; full re-render on completion)
    if (w.status === 'COMPLETED') {
      toast('🏆 All done — Workout completed!', 'success');
      loadActiveWorkouts();
      if (_completedVisible) loadCompletedWorkouts();
    }
  } catch (err) { toast(err.message, 'error'); }
}

async function deleteExercise(wid, idx) {
  if (!confirm('Delete this exercise?')) return;
  try {
    const res = await apiDelete(`/api/workouts/${wid}/exercises/${idx}`);
    const w   = res.data;
    const wIdx = _activeWorkouts.findIndex(x => x.id === wid);
    if (wIdx !== -1) _activeWorkouts[wIdx] = w;
    _replaceWorkoutCard(wid, w);
    toggleWorkoutCard(wid);
    toast('Exercise deleted');
  } catch (err) { toast(err.message, 'error'); }
}

/** Replace a workout card in the DOM with a freshly rendered one */
function _replaceWorkoutCard(id, w) {
  const oldCard = el(`wk-${id}`);
  if (!oldCard) return;
  const tmp = document.createElement('div');
  tmp.innerHTML = renderWorkoutCard(w);
  oldCard.replaceWith(tmp.firstElementChild);
}

// ==========================================================================
// FILES
// ==========================================================================

const uploadZone = document.getElementById('uploadZone');
const fileInput  = document.getElementById('fileInput');

if (uploadZone && fileInput) {
  uploadZone.addEventListener('click', () => fileInput.click());
  uploadZone.addEventListener('dragover',  e => { e.preventDefault(); uploadZone.classList.add('drag-over'); });
  uploadZone.addEventListener('dragleave', ()  => uploadZone.classList.remove('drag-over'));
  uploadZone.addEventListener('drop', e => {
    e.preventDefault();
    uploadZone.classList.remove('drag-over');
    const file = e.dataTransfer.files[0];
    if (file) uploadFile(file);
  });
  fileInput.addEventListener('change', e => {
    if (e.target.files[0]) uploadFile(e.target.files[0]);
  });
}

async function uploadFile(file) {
  toast('Uploading…');
  const form = new FormData();
  form.append('file', file);
  try {
    await apiUpload('/api/files', form);
    toast('File uploaded!');
    loadFiles();
  } catch (err) { toast(err.message, 'error'); }
}

async function loadFiles() {
  document.getElementById('fileList').innerHTML = '<div class="loading">Loading files…</div>';
  try {
    const res = await apiGet('/api/files');
    renderFiles(res.data || []);
  } catch (err) { toast(err.message, 'error'); }
}

function renderFiles(files) {
  const el = document.getElementById('fileList');
  if (!files.length) { el.innerHTML = '<p class="loading">No files uploaded yet.</p>'; return; }

  el.innerHTML = files.map(f => {
    const name        = esc(f.originalFilename);
    const ct          = (f.contentType || '').toLowerCase();
    const isImg       = ct.startsWith('image/');
    const isPdf       = ct === 'application/pdf';
    const downloadUrl = `/api/files/${f.id}/download`;
    const previewUrl  = `/api/files/${f.id}/preview`;

    let preview = '';
    if (isImg) {
      preview = `<div class="file-preview"><img src="${previewUrl}" alt="${name}" loading="lazy"/></div>`;
    } else if (isPdf) {
      preview = `<div class="file-preview"><iframe src="${previewUrl}" title="${name}"></iframe></div>`;
    }

    return `
      <div class="file-card">
        <div class="file-card-header">
          <span class="file-name">${isImg ? '🖼 ' : isPdf ? '📄 ' : '📎 '}${name}</span>
          <div style="display:flex;gap:0.4rem;flex-shrink:0;">
            <button class="btn-icon" title="Preview" onclick="window.open('${previewUrl}','_blank')">👁</button>
            <a href="${downloadUrl}" class="btn-icon" style="text-decoration:none" download="${name}" title="Download">⬇</a>
            <button class="btn-icon" onclick="deleteFile('${f.id}')" title="Delete">🗑</button>
          </div>
        </div>
        <div class="file-meta">${fileSize(f.fileSize)} · ${formatDate(f.uploadedAt)}</div>
        ${preview}
      </div>
    `;
  }).join('');
}

async function deleteFile(id) {
  if (!confirm('Delete this file?')) return;
  try {
    await apiDelete(`/api/files/${id}`);
    toast('File deleted');
    loadFiles();
  } catch (err) { toast(err.message, 'error'); }
}

// ==========================================================================
// PATCH helper — add to api.js if missing; graceful fallback handled in cycleStatus
// ==========================================================================
if (typeof apiPatch === 'undefined') {
  window.apiPatch = function(path, body) {
    return apiFetch(path, { method: 'PATCH', body: JSON.stringify(body) });
  };
}

// ==========================================================================
// PEOPLE / P2P CHAT COLLABORATION
// ==========================================================================

let currentPeerId   = null;
let currentPeerName = null;
let threadPollTimer = null;

async function searchUsers() {
  const q = (document.getElementById('userSearchInput').value || '').trim();
  if (!q) return;
  const resEl = document.getElementById('userSearchResults');
  resEl.innerHTML = '<div class="loading">Searching&hellip;</div>';
  resEl.classList.remove('hidden');
  try {
    const res = await apiGet(`/api/messages/users/search?q=${encodeURIComponent(q)}`);
    renderUserSearchResults(res.data || []);
  } catch (err) {
    resEl.innerHTML = `<div class="loading">Error: ${esc(err.message)}</div>`;
  }
}

function renderUserSearchResults(users) {
  const el = document.getElementById('userSearchResults');
  if (!users.length) { el.innerHTML = '<div class="ppl-search-empty">No users found</div>'; return; }
  el.innerHTML = users.map(u => `
    <div class="ppl-user-row" onclick="openThread('${esc(u.id)}','${esc(u.name || u.email)}')">
      <div class="ppl-user-avatar">${esc((u.name || u.email || '?').charAt(0).toUpperCase())}</div>
      <div class="ppl-user-info">
        <div class="ppl-user-name">${esc(u.name || u.email)}</div>
        <div class="ppl-user-email">${esc(u.email)}</div>
      </div>
      <button class="ppl-chat-btn">Chat ↗</button>
    </div>`).join('');
}

async function loadConversations() {
  const listEl = document.getElementById('conversationsList');
  listEl.innerHTML = '<div class="loading">Loading&hellip;</div>';
  try {
    const res = await apiGet('/api/messages/conversations');
    renderConversations(res.data || []);
  } catch (err) {
    listEl.innerHTML = `<div class="loading">Could not load conversations</div>`;
  }
}

function renderConversations(convs) {
  const listEl = document.getElementById('conversationsList');
  if (!convs.length) {
    listEl.innerHTML = `
      <div class="ppl-empty">
        <div class="ppl-empty-icon">💬</div>
        <p class="ppl-empty-title">No conversations yet</p>
        <p class="ppl-empty-hint">Tap <strong>+</strong> to find people and start chatting</p>
      </div>`;
    return;
  }
  listEl.innerHTML = convs.map(c => {
    // Guard: if peerName looks like a hex MongoDB ID, fall back to '?'
    const safeName = (c.peerName && !/^[0-9a-f]{20,}$/i.test(c.peerName)) ? c.peerName : '?';
    const initials = safeName.trim().charAt(0).toUpperCase();
    const preview  = (c.lastMessage || '').slice(0, 55);
    const colorIdx = Math.abs((c.peerId || '').charCodeAt(0) % 6);
    const colors   = ['#6c63ff','#22c55e','#f59e0b','#ec4899','#06b6d4','#a855f7'];
    const clr      = colors[colorIdx];
    return `
    <div class="ppl-convo-row" onclick="openThread('${esc(c.peerId)}','${esc(safeName)}')">
      <div class="ppl-convo-avatar" style="background:${clr}22;color:${clr};border:2px solid ${clr}44">${initials}</div>
      <div class="ppl-convo-body">
        <div class="ppl-convo-top">
          <span class="ppl-convo-name">${esc(safeName)}</span>
          ${c.unread > 0 ? `<span class="ppl-unread-badge">${c.unread > 9 ? '9+' : c.unread}</span>` : ''}
        </div>
        <div class="ppl-convo-preview ${c.unread > 0 ? 'unread' : ''}">${preview ? esc(preview) : '<em>Say hi! 👋</em>'}</div>
      </div>
      <svg class="ppl-convo-arrow" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M9 18l6-6-6-6"/></svg>
    </div>`;
  }).join('');
}

function togglePeopleSearch() {
  const wrap = document.getElementById('peopleSearchWrap');
  if (!wrap) return;
  const hidden = wrap.classList.toggle('hidden');
  if (!hidden) document.getElementById('userSearchInput')?.focus();
  else {
    document.getElementById('userSearchResults')?.classList.add('hidden');
  }
}

async function openThread(peerId, peerName) {
  currentPeerId   = peerId;
  currentPeerName = peerName;
  // Update header
  document.getElementById('chatThreadTitle').textContent = peerName;
  const avatar = document.getElementById('chatPeerAvatar');
  if (avatar) avatar.textContent = (peerName || '?').charAt(0).toUpperCase();
  const statusEl = document.getElementById('chatPeerStatus');
  if (statusEl) statusEl.textContent = '';
  // Instagram-style: hide list, show chat (full-screen)
  document.getElementById('peopleListView').classList.add('hidden');
  document.getElementById('chatThread').classList.remove('hidden');
  // Hide AI FAB so it doesn't overlap the chat send button
  document.getElementById('aiFab')?.classList.add('hidden-fab');
  await refreshThread();
  if (threadPollTimer) clearInterval(threadPollTimer);
  threadPollTimer = setInterval(refreshThread, 5000);
}

function closeThread() {
  if (threadPollTimer) { clearInterval(threadPollTimer); threadPollTimer = null; }
  currentPeerId   = null;
  currentPeerName = null;
  document.getElementById('chatThread').classList.add('hidden');
  document.getElementById('peopleListView').classList.remove('hidden');
  // Restore AI FAB
  document.getElementById('aiFab')?.classList.remove('hidden-fab');
  loadConversations();
}

async function deleteCurrentChat() {
  if (!currentPeerId) return;
  if (!confirm('Delete all messages in this conversation? This cannot be undone.')) return;
  try {
    // Backend endpoint: DELETE /api/messages/conversation/{peerId}
    await apiDelete(`/api/messages/conversation/${currentPeerId}`);
    toast('Conversation deleted', 'success');
    closeThread();
  } catch (err) {
    toast(err.message || 'Could not delete conversation', 'error');
  }
}

async function removeCurrentConnection() {
  if (!currentPeerId) return;
  if (!confirm('Remove this connection? They will no longer be able to message you.')) return;
  try {
    await apiDelete(`/api/messages/conversation/${currentPeerId}`);
    toast('Connection removed', 'success');
    closeThread();
  } catch (err) {
    toast(err.message || 'Could not remove connection', 'error');
  }
}

async function refreshThread() {
  if (!currentPeerId) return;
  try {
    const res  = await apiGet(`/api/messages/conversation/${currentPeerId}`);
    const myId = localStorage.getItem('userId') || '';
    const containerEl = document.getElementById('threadMessages');
    const wasAtBottom = containerEl.scrollHeight - containerEl.scrollTop <= containerEl.clientHeight + 60;
    // Filter out task-specific discussion messages — they belong in the task discuss modal only
    const dmMessages = (res.data || []).filter(m => !m.taskId);
    renderCollabMessages(dmMessages, myId, containerEl);
    if (wasAtBottom || dmMessages.length < 5) containerEl.scrollTop = containerEl.scrollHeight;
    refreshUnreadBadge();
  } catch (_) {}
}

/** Open People chat with a specific peer — used from Collab "Discuss" button */
async function openTaskDiscussion(peerId, taskTitle, taskId) {
  // If taskId is provided, open task-specific discussion modal
  if (taskId) {
    await resolveUserName(peerId);
    openTaskDiscussModal(taskId, taskTitle, peerId);
    return;
  }
  // Fallback: open People tab direct message
  await resolveUserName(peerId);
  const peerName = _userNameCache[peerId] || peerId.slice(-6);
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
  const peopleNav = document.querySelector('.nav-item[data-tab="people"]');
  if (peopleNav) peopleNav.classList.add('active');
  const peopleTab = document.getElementById('tab-people');
  if (peopleTab) peopleTab.classList.add('active');
  setTimeout(() => openThread(peerId, peerName), 100);
}

async function sendThreadMessage() {
  const inp = document.getElementById('threadInput');
  const content = (inp.value || '').trim();
  if (!content || !currentPeerId) return;
  inp.value = '';
  inp.style.height = 'auto';
  try {
    await apiPost('/api/messages', { recipientId: currentPeerId, content });
    await refreshThread();
  } catch (err) { toast(err.message, 'error'); }
}

// Allow Enter (without Shift) to send in thread
document.getElementById('threadInput').addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendThreadMessage(); }
});

// Auto-resize textarea as user types
document.getElementById('threadInput').addEventListener('input', function() {
  this.style.height = 'auto';
  this.style.height = Math.min(this.scrollHeight, 120) + 'px';
});

let _lastUnreadCount = 0;
async function refreshUnreadBadge() {
  try {
    const res = await apiGet('/api/messages/unread-count');
    const count = res.data || 0;
    const badge = document.getElementById('peopleBadge');
    if (badge) {
      badge.textContent = count > 9 ? '9+' : String(count);
      if (count > 0) badge.classList.remove('hidden');
      else badge.classList.add('hidden');
    }
    // Fire a native notification when unread count grows
    if (count > _lastUnreadCount && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      const _mp = _loadNotifPrefs();
      playNotificationTone(_mp.notifTone || 'chime');
      new Notification('💬 New message received', {
        body: `You have ${count} unread message${count > 1 ? 's' : ''}`,
        icon: '/assets/todo.icon'
      });
    }
    _lastUnreadCount = count;
  } catch (e) { /* silent */ }
}

// Poll unread badge every 15s
setInterval(refreshUnreadBadge, 15000);
refreshUnreadBadge();

// Load conversations when People tab is activated
document.querySelectorAll('.nav-item[data-tab="people"]').forEach(el => {
  el.addEventListener('click', () => {
    loadConversations();
    refreshUnreadBadge();
  });
});

// ==========================================================================
// Initial load
// ==========================================================================
loadTasks();
loadRecurringTasks();
loadStreaks();

// ==========================================================================
// INNER SUB-TAB SWITCHING (delegates for Fitness & Collab tab bars)
// ==========================================================================
document.addEventListener('click', e => {
  const btn = e.target.closest('.inner-tab');
  if (!btn) return;
  const itab = btn.dataset.itab;
  if (!itab) return;
  // Find sibling tabs and contents in the same parent
  const bar = btn.closest('.inner-tab-bar');
  if (!bar) return;
  bar.querySelectorAll('.inner-tab').forEach(t => t.classList.remove('active'));
  btn.classList.add('active');
  // Find content containers in the same section parent
  const section = bar.closest('section') || bar.parentElement;
  section.querySelectorAll('.inner-tab-content').forEach(c => {
    c.classList.remove('active');
    c.style.display = 'none';
  });
  const target = document.getElementById(`itab-${itab}`);
  if (target) {
    target.classList.add('active');
    target.style.display = 'block';
  }
  // Lazy loads
  if (itab === 'fitMain')       { initFitnessTab(); }
  if (itab === 'fitCategories') loadFitnessCategories();
  if (itab === 'fitCalendar')   { hideFitFab(); initFitCalendar(); }
  if (itab === 'collabTasks')   loadCollabTasks();
  if (itab === 'collabGoals')    loadCollabGoals();
  if (itab === 'collabFiles')    loadCollabFiles();
  if (itab === 'collabWorkouts') loadCollabWorkouts();
});

// ==========================================================================
// COLLABORATION SECTION
// ==========================================================================
async function loadCollabSection() {
  loadCollabTasks();
  loadCollabGoals();
  loadCollabFiles();
  loadCollabWorkouts();
}

// Cache for resolved user names: { userId → "Name" }
const _userNameCache = {};
async function resolveUserName(uid) {
  if (!uid) return 'Unknown';
  if (_userNameCache[uid]) return _userNameCache[uid];
  try {
    const r = await apiGet(`/api/users/${uid}/public`);
    const name = (r.data && r.data.name) ? r.data.name : (r.data && r.data.email ? r.data.email : uid.slice(-6));
    _userNameCache[uid] = name;
    return name;
  } catch (_) { return uid.slice(-6); }
}

async function loadCollabTasks() {
  const listEl = document.getElementById('collabTaskList');
  if (!listEl) return;
  listEl.innerHTML = '<div class="loading">Loading…</div>';
  try {
    const res  = await apiGet('/api/tasks');
    const myId = localStorage.getItem('userId') || '';
    const allT = res.data || [];

    // Tasks shared WITH me (I am a collaborator, not the owner)
    const sharedTasks = allT.filter(t =>
      t.collaboratorIds && t.collaboratorIds.includes(myId) && t.userId !== myId
    );

    // My tasks that have collaborators (for progress overview)
    const myOwnedWithCollabs = allT.filter(t =>
      t.userId === myId && t.collaboratorIds && t.collaboratorIds.length > 0
    );

    if (!sharedTasks.length && !myOwnedWithCollabs.length) {
      listEl.innerHTML = '<p class="loading">No collaborative tasks yet.</p>';
      return;
    }

    // Collect all unique user IDs that need name resolution
    const idsToResolve = new Set();
    sharedTasks.forEach(t => {
      idsToResolve.add(t.userId);
      if (t.collaboratorProgress) Object.keys(t.collaboratorProgress).forEach(id => idsToResolve.add(id));
    });
    myOwnedWithCollabs.forEach(t => {
      t.collaboratorIds.forEach(id => idsToResolve.add(id));
      if (t.collaboratorProgress) Object.keys(t.collaboratorProgress).forEach(id => idsToResolve.add(id));
    });
    // Resolve all names in parallel
    await Promise.all([...idsToResolve].map(id => resolveUserName(id)));

    const statusLabels = { PENDING: '⭕ Pending', IN_PROGRESS: '🔄 In Progress', DONE: '✅ Done', COMPLETED: '✅ Done', CANCELLED: '🚫 Cancelled' };
    const _sl = s => statusLabels[s] || _friendlyEnum(s);
    const name = id => id === myId ? 'You' : (_userNameCache[id] || id.slice(-6));

    let html = '';

    // ── Tasks shared WITH me ─────────────────────────────────────
    if (sharedTasks.length) {
      html += `<div style="font-weight:600;font-size:0.82rem;color:var(--text-muted);margin-bottom:0.4rem;padding:0 0.25rem">📋 SHARED WITH ME</div>`;
      html += sharedTasks.map(t => {
        const ownerName = name(t.userId);
        const myProg  = (t.collaboratorProgress && t.collaboratorProgress[myId]) || null;
        const pct     = myProg ? myProg.completionPct : null;
        const note    = myProg ? (myProg.note || '') : '';
        const progBar = pct != null
          ? `<div style="height:4px;border-radius:2px;background:var(--border);margin:0.3rem 0.5rem">
               <div style="height:100%;border-radius:2px;background:#7c3aed;width:${pct}%"></div>
             </div>`
          : '';
        const safeNote = (note || '').replace(/'/g, "&#39;");
        // Other collaborators on this task
        const otherCollabs = (t.collaboratorIds || []).filter(id => id !== myId);
        const collabNames = otherCollabs.map(id => name(id)).join(', ');
        return `
        <div class="task-card" style="margin-bottom:0.65rem" data-collab-task="${t.id}">
          <div class="task-card-header">
            <span class="task-title">${esc(t.title)}</span>
            <button class="btn-status status-${(t.status||'pending').toLowerCase()}"
                    onclick="collabCycleTaskStatus('${t.id}','${t.status||'PENDING'}')"
                    title="Click to cycle status">
              ${_sl(t.status)}
            </button>
          </div>
          ${progBar}
          <div class="task-meta">
            <span>👤 Owner: <strong>${esc(ownerName)}</strong></span>
            ${collabNames ? `<span>👥 Also: ${esc(collabNames)}</span>` : ''}
            ${t.priority ? `<span>${esc(t.priority)}</span>` : ''}
            ${t.dueDate  ? `<span>Due: ${t.dueDate.slice(0,10)}</span>` : ''}
            ${pct != null ? `<span style="color:#7c3aed;font-weight:600">My progress: ${pct}%</span>` : '<span style="color:var(--text-muted)">No progress logged</span>'}
            ${note ? `<span title="${esc(note)}">📝 ${esc(note.length > 30 ? note.slice(0,30)+'…' : note)}</span>` : ''}
          </div>
          <div style="padding:0.25rem 0.5rem 0.35rem;display:flex;gap:0.4rem;flex-wrap:wrap">
            <button class="btn-primary btn-xs" onclick="openProgressModal('${t.id}',${pct != null ? pct : 0},'${safeNote}')">📊 My Progress</button>
            <button class="btn-ghost btn-xs" onclick="openTaskDiscussion('${t.userId}','${esc(t.title)}','${t.id}')">💬 Discuss</button>
            <button class="btn-ghost btn-xs" style="color:#ef4444" onclick="removeTaskCollab('${t.id}','${myId}')">🚪 Leave</button>
          </div>
        </div>`;
      }).join('');
    }

    // ── My tasks with collaborators: show their progress ─────────
    if (myOwnedWithCollabs.length) {
      html += `<div style="font-weight:600;font-size:0.82rem;color:var(--text-muted);margin:0.8rem 0 0.4rem;padding:0 0.25rem">👥 MY TASKS — COLLABORATOR PROGRESS</div>`;
      html += myOwnedWithCollabs.map(t => {
        const collabNames = t.collaboratorIds.map(id => name(id)).join(', ');
        const progEntries = t.collaboratorProgress ? Object.entries(t.collaboratorProgress) : [];
        const progSummary = progEntries.length
          ? progEntries.map(([uid, p]) =>
              `<div style="display:flex;align-items:center;gap:0.4rem;padding:0.25rem 0;border-bottom:1px solid var(--border)">
                 <span style="font-weight:600;color:var(--text);font-size:0.82rem">👤 ${esc(name(uid))}</span>
                 <span style="font-size:0.78rem;color:#7c3aed;font-weight:600">${p.completionPct}%</span>
                 <div style="flex:1;height:5px;border-radius:3px;background:var(--border);overflow:hidden">
                   <div style="height:100%;border-radius:3px;background:#7c3aed;width:${p.completionPct}%"></div>
                 </div>
                 ${p.note ? `<span style="font-size:0.75rem;color:var(--text-muted)" title="${esc(p.note)}">📝 ${esc(p.note.length>20?p.note.slice(0,20)+'…':p.note)}</span>` : ''}
               </div>`
            ).join('')
          : '<span style="color:var(--text-muted);font-size:0.78rem">No progress logged yet</span>';
        return `
        <div class="task-card" style="margin-bottom:0.65rem;border-left:3px solid #059669">
          <div class="task-card-header">
            <span class="task-title">${esc(t.title)}</span>
            <span class="task-status status-${(t.status||'pending').toLowerCase()}">${_sl(t.status)}</span>
          </div>
          <div style="padding:0.25rem 0.5rem;font-size:0.78rem;color:var(--text-muted)">👥 Collaborators: <strong style="color:var(--text)">${esc(collabNames)}</strong></div>
          <div style="padding:0.1rem 0.5rem 0.4rem">
            ${progSummary}
          </div>
          <div style="padding:0.25rem 0.5rem 0.35rem;display:flex;gap:0.4rem;flex-wrap:wrap">
            ${t.collaboratorIds.map(cid => cid !== myId
              ? `<button class="btn-ghost btn-xs" onclick="openTaskDiscussion('${cid}','${esc(t.title)}','${t.id}')">💬 Discuss with ${esc(name(cid))}</button>
                 <button class="btn-ghost btn-xs" style="color:#ef4444" onclick="removeTaskCollab('${t.id}','${cid}')">❌ Remove ${esc(name(cid))}</button>`
              : '').join('')}
          </div>
        </div>`;
      }).join('');
    }

    listEl.innerHTML = html;
  } catch (err) { listEl.innerHTML = `<p class="loading">${esc(err.message)}</p>`; }
}

async function collabCycleTaskStatus(id, current) {
  const cycle = { PENDING: 'IN_PROGRESS', IN_PROGRESS: 'DONE', DONE: 'PENDING', COMPLETED: 'PENDING' };
  const next  = cycle[current] || 'IN_PROGRESS';
  try {
    await apiPatch(`/api/tasks/${id}/status`, { status: next });
    loadCollabTasks(); // refresh the list
  } catch (err) { toast(err.message || 'Failed to update status', 'error'); }
}

async function loadCollabGoals() {
  const el = document.getElementById('collabGoalList');
  if (!el) return;
  el.innerHTML = '<div class="loading">Loading…</div>';
  try {
    const res = await apiGet('/api/goals');
    const myId = localStorage.getItem('userId') || '';
    // Show goals where the current user is a COLLABORATOR (not the owner)
    const goals = (res.data || []).filter(g =>
      g.collaboratorIds && g.collaboratorIds.includes(myId) && g.userId !== myId
    );
    if (!goals.length) { el.innerHTML = '<p class="loading">No goals shared with you yet.</p>'; return; }
    el.innerHTML = goals.map(g => `
      <div class="goal-card">
        <div class="goal-card-header">
          <span class="goal-title">${esc(g.title)}</span>
          <span class="goal-category">${esc(g.category||'')}</span>
        </div>
        <div class="task-meta">
          <span>🎯 Shared with you</span>
          <span>Progress: ${g.progressPercent||0}%</span>
          ${g.targetDate ? `<span>Target: ${g.targetDate.slice(0,10)}</span>` : ''}
        </div>
        <div style="padding:0.25rem 0.5rem 0.35rem;display:flex;gap:0.4rem;flex-wrap:wrap">
          <button class="btn-ghost btn-xs" onclick="openTaskDiscussion('${g.userId}','${esc(g.title)}','goal:${g.id}')">💬 Discuss</button>
          <button class="btn-ghost btn-xs" style="color:#ef4444" onclick="removeGoalCollab('${g.id}','${myId}')">🚪 Leave</button>
        </div>
      </div>`).join('');
  } catch (err) { el.innerHTML = `<p class="loading">${esc(err.message)}</p>`; }
}

async function loadCollabWorkouts() {
  const listEl = document.getElementById('collabWorkoutList');
  if (!listEl) return;
  listEl.innerHTML = '<div class="loading">Loading…</div>';
  try {
    const res = await apiGet('/api/workouts/all');
    // Show workouts where the current user is a collaborator (not the owner)
    const userId = (localStorage.getItem('userId') || '').toLowerCase();
    const shared = (res.data || []).filter(w =>
      w.collaboratorIds && w.collaboratorIds.some(cid => cid.toLowerCase() === userId)
    );
    if (!shared.length) {
      listEl.innerHTML = '<p class="loading">No workouts shared with you yet.</p>';
      return;
    }
    listEl.innerHTML = shared.map(w => {
      const statusLower = (w.status || 'draft').toLowerCase();
      const statusLabels = { draft: '📝 Draft', pending: '⭕ Pending', in_progress: '🔄 In Progress', completed: '✅ Completed', archived: '📦 Archived' };
      const exercises = w.exercises || [];
      const done = exercises.filter(e => e.status === 'DONE').length;
      return `
        <div class="wk-card" style="border-left:3px solid #6c63ff">
          <div class="wk-card-header">
            <div class="wk-card-left">
              <span class="wk-card-name">${esc(w.name)}</span>
              <div style="display:flex;gap:0.4rem;flex-wrap:wrap;margin-top:0.1rem">
                <span class="wk-status wk-status-${statusLower}">${statusLabels[statusLower] || w.status}</span>
                ${w.type ? `<span style="font-size:0.7rem;color:var(--text-muted)">${w.type}</span>` : ''}
                ${exercises.length ? `<span style="font-size:0.7rem;color:var(--text-muted)">${done}/${exercises.length} done</span>` : ''}
              </div>
            </div>
            <div style="padding:0.25rem 0.5rem 0.35rem;display:flex;gap:0.4rem">
              <button class="btn-ghost btn-xs" style="color:#ef4444" onclick="removeWorkoutCollab('${w.id}','${userId}')">🚪 Leave</button>
            </div>
          </div>
          ${exercises.length ? `
            <div class="ex-list" style="padding:0.5rem 0.75rem">
              ${exercises.map((ex, idx) => `
                <div class="ex-item">
                  <div class="ex-item-header">
                    <span class="ex-item-name">${esc(ex.name || 'Exercise ' + (idx+1))}</span>
                    <span class="ex-status ex-status-${(ex.status||'PENDING').toLowerCase()}"
                          onclick="cycleExerciseStatus('${w.id}',${idx},'${ex.status||'PENDING'}')"
                          title="Click to update status">${{PENDING:'⭕ Pending', IN_PROGRESS:'🔄 In Progress', DONE:'✅ Done'}[ex.status] || ex.status}</span>
                  </div>
                </div>`).join('')}
            </div>` : ''}
        </div>`;
    }).join('');
  } catch (err) {
    if (listEl) listEl.innerHTML = `<p class="loading">${esc(err.message)}</p>`;
  }
}

async function removeTaskCollab(taskId, collabId) {
  if (!confirm('Remove yourself / this collaborator from the task?')) return;
  try {
    await apiDelete(`/api/tasks/${taskId}/collaborators/${collabId}`);
    toast('Removed from task', 'success');
    loadCollabTasks();
  } catch (err) { toast(err.message || 'Failed to remove collaborator', 'error'); }
}

async function removeGoalCollab(goalId, collabId) {
  if (!confirm('Leave / remove collaborator from this goal?')) return;
  try {
    await apiDelete(`/api/goals/${goalId}/collaborators/${collabId}`);
    toast('Removed from goal', 'success');
    loadCollabGoals();
  } catch (err) { toast(err.message || 'Failed to remove collaborator', 'error'); }
}

async function removeWorkoutCollab(workoutId, collabId) {
  if (!confirm('Leave this shared workout?')) return;
  try {
    await apiDelete(`/api/workouts/${workoutId}/collaborators/${collabId}`);
    toast('Left workout', 'success');
    loadCollabWorkouts();
  } catch (err) { toast(err.message || 'Failed to leave workout', 'error'); }
}

async function loadCollabFiles() {
  const el = document.getElementById('collabFileList');
  if (!el) return;
  el.innerHTML = '<div class="loading">Loading…</div>';
  try {
    const res = await apiGet('/api/files');
    const files = (res.data || []).filter(f => f.collaboratorIds && f.collaboratorIds.length > 0);
    if (!files.length) { el.innerHTML = '<p class="loading">No shared files yet.</p>'; return; }
    el.innerHTML = files.map(f => {
      const name = esc(f.originalFilename);
      const ct = (f.contentType||'').toLowerCase();
      const isImg = ct.startsWith('image/');
      const isPdf = ct === 'application/pdf';
      const icon  = isImg ? '🖼' : isPdf ? '📄' : '📎';
      return `<div class="file-card">
        <div class="file-card-header">
          <span class="file-name">${icon} ${name}</span>
          <div style="display:flex;gap:0.4rem">
            <a href="/api/files/${f.id}/preview" target="_blank" class="btn-icon" title="Preview">👁</a>
            <a href="/api/files/${f.id}/download" download="${name}" class="btn-icon" title="Download">⬇</a>
          </div>
        </div>
        <div class="file-meta">👥 ${f.collaboratorIds.length} collaborator(s) · ${fileSize(f.fileSize)}</div>
      </div>`;
    }).join('');
  } catch (err) { el.innerHTML = `<p class="loading">${esc(err.message)}</p>`; }
}

// ==========================================================================
// FITNESS CATEGORIES MANAGEMENT
// ==========================================================================
async function loadFitnessCategories() {
  const el = document.getElementById('fitCategoryList');
  if (!el) return;
  el.innerHTML = '<div class="loading">Loading categories…</div>';
  try {
    const res = await apiGet('/api/fitness/categories');
    const cats = res.data || [];
    if (!cats.length) { el.innerHTML = '<p class="loading">No categories yet.</p>'; return; }
    el.innerHTML = cats.map(c => `
      <div class="cat-item">
        <div style="display:flex;align-items:center;gap:0.5rem;flex:1">
          <span class="cat-item-name">${esc(c.name)}</span>
          ${c.userId === null ? '<span class="cat-item-tag">System</span>' : '<span class="cat-item-tag" style="color:#6c63ff">Custom</span>'}
        </div>
        ${c.editable ? `<button class="btn-icon" onclick="deleteFitnessCategory('${c.id}')" title="Delete">🗑</button>` : ''}
      </div>`).join('');
  } catch (err) { el.innerHTML = `<p class="loading">${esc(err.message)}</p>`; }
}

async function promptAddFitnessCategory() {
  const name = prompt('Enter new category name (e.g. YOGA, SWIMMING, PILATES):');
  if (!name || !name.trim()) return;
  try {
    await apiPost('/api/fitness/categories', { name: name.trim().toUpperCase() });
    toast('Category added!');
    loadFitnessCategories();
  } catch (err) { toast(err.message, 'error'); }
}

async function deleteFitnessCategory(id) {
  if (!confirm('Delete this category?')) return;
  try {
    await apiDelete(`/api/fitness/categories/${id}`);
    toast('Category deleted');
    loadFitnessCategories();
  } catch (err) { toast(err.message, 'error'); }
}

// ==========================================================================
// CALENDAR ENGINE  (shared between Universal + Fitness mini-calendar)
// ==========================================================================

// State
let _uniCalYear = new Date().getFullYear();
let _uniCalMonth = new Date().getMonth(); // 0-indexed
let _fitCalYear = new Date().getFullYear();
let _fitCalMonth = new Date().getMonth();

const MONTH_NAMES = ['January','February','March','April','May','June',
                     'July','August','September','October','November','December'];

/**
 * Build a calendar grid for the given month/year.
 * activityMap = Map of "YYYY-MM-DD" → Set of activity types ('task','note','workout')
 */
function buildCalendarGrid(year, month, activityMap, gridId, labelId, onClickDate) {
  const labelEl = document.getElementById(labelId);
  const gridEl  = document.getElementById(gridId);
  if (!labelEl || !gridEl) return;

  labelEl.textContent = `${MONTH_NAMES[month]} ${year}`;

  const today     = new Date();
  const todayStr  = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;
  const firstDay  = new Date(year, month, 1).getDay(); // 0=Sun
  const daysInMon = new Date(year, month+1, 0).getDate();

  let html = '';
  // Empty leading cells
  for (let i = 0; i < firstDay; i++) html += '<div class="cal-cell empty"></div>';
  // Day cells
  for (let d = 1; d <= daysInMon; d++) {
    const dateStr   = `${year}-${String(month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const isToday   = dateStr === todayStr;
    const types     = activityMap instanceof Map ? (activityMap.get(dateStr) || new Set()) : new Set();
    const hasAny    = types.size > 0;
    const dotHtml   = hasAny
      ? [...types].map(t => `<span class="cal-dot cal-dot-${t}"></span>`).join('')
      : '';
    const cls = ['cal-cell', isToday ? 'today' : '', hasAny ? 'has-tasks' : ''].filter(Boolean).join(' ');
    const click = hasAny || isToday ? `onclick="${onClickDate}('${dateStr}')"` : '';
    html += `<div class="${cls}" ${click}>${d}${dotHtml ? `<div class="cal-dots">${dotHtml}</div>` : ''}</div>`;
  }
  gridEl.innerHTML = html;
}

/** Fetch tasks, notes, workouts and return an activityMap: Map<dateStr, Set<type>> */
async function fetchActivityMap() {
  const map = new Map();
  const addDate = (dateStr, type) => {
    if (!dateStr) return;
    const key = dateStr.slice(0, 10);
    if (!map.has(key)) map.set(key, new Set());
    map.get(key).add(type);
  };

  try {
    const [tasksRes, workoutsRes, notesRes, goalsRes] = await Promise.allSettled([
      apiGet('/api/tasks'),
      apiGet('/api/workouts'),
      apiGet('/api/keep-notes'),
      apiGet('/api/goals'),
    ]);

    if (tasksRes.status === 'fulfilled') {
      (tasksRes.value.data || []).forEach(t => {
        if (t.scheduledDate) addDate(t.scheduledDate, 'task');
        if (t.dueDate)       addDate(t.dueDate, 'task');
        if (t.createdAt)     addDate(t.createdAt.slice(0,10), 'task');
      });
    }
    if (workoutsRes.status === 'fulfilled') {
      (workoutsRes.value.data || []).forEach(w => {
        const wDate = w.date || w.workoutDate || (w.createdAt ? w.createdAt.slice(0, 10) : null);
        if (wDate) addDate(wDate, 'workout');
      });
    }
    if (notesRes.status === 'fulfilled') {
      (notesRes.value.data || []).forEach(n => {
        if (n.createdAt) addDate(n.createdAt.slice(0, 10), 'note');
      });
    }
    if (goalsRes.status === 'fulfilled') {
      (goalsRes.value.data || []).forEach(g => {
        if (g.targetDate) addDate(_localDateStr(g.targetDate), 'goal');
      });
    }
  } catch (_) {}

  return map;
}

/** Convert LocalDate (array or string) to "YYYY-MM-DD" string */
function _localDateStr(v) {
  if (!v) return '';
  if (typeof v === 'string') return v.slice(0, 10);
  if (Array.isArray(v)) return `${v[0]}-${String(v[1]).padStart(2,'0')}-${String(v[2]).padStart(2,'0')}`;
  return String(v).slice(0, 10);
}

/** Legacy shim used by fitness calendar — returns {dates, tasks} */
async function fetchTaskDatesSet() {
  try {
    const res   = await apiGet('/api/tasks');
    const tasks = res.data || [];
    const dates = new Set();
    tasks.forEach(t => {
      if (t.scheduledDate) dates.add(t.scheduledDate.slice(0,10));
      if (t.dueDate)       dates.add(t.dueDate.slice(0,10));
    });
    return { dates, tasks };
  } catch (_) { return { dates: new Set(), tasks: [] }; }
}

// ---- UNIVERSAL CALENDAR ----
async function openCalendarOverlay() {
  document.getElementById('calendarOverlay').classList.remove('hidden');
  _calAllTasks = []; // reset cache so fresh data loads
  const map = await fetchActivityMap();
  buildCalendarGrid(_uniCalYear, _uniCalMonth, map, 'uniCalGrid', 'uniCalMonthLabel', 'openDayPopup');
  renderCalTaskPanel('today');
}
function closeCalendarOverlay() {
  document.getElementById('calendarOverlay').classList.add('hidden');
}
async function uniCalPrev() {
  _uniCalMonth--;
  if (_uniCalMonth < 0) { _uniCalMonth = 11; _uniCalYear--; }
  const map = await fetchActivityMap();
  buildCalendarGrid(_uniCalYear, _uniCalMonth, map, 'uniCalGrid', 'uniCalMonthLabel', 'openDayPopup');
}
async function uniCalNext() {
  _uniCalMonth++;
  if (_uniCalMonth > 11) { _uniCalMonth = 0; _uniCalYear++; }
  const map = await fetchActivityMap();
  buildCalendarGrid(_uniCalYear, _uniCalMonth, map, 'uniCalGrid', 'uniCalMonthLabel', 'openDayPopup');
}

// ---- FITNESS MINI CALENDAR ----
async function initFitCalendar() {
  const { dates } = await fetchTaskDatesSet();
  buildCalendarGrid(_fitCalYear, _fitCalMonth, new Map([...dates].map(d => [d, new Set(['task'])])), 'fitCalGrid', 'fitCalMonthLabel', 'openDayPopup');
}
async function fitCalPrev() {
  _fitCalMonth--;
  if (_fitCalMonth < 0) { _fitCalMonth = 11; _fitCalYear--; }
  const { dates } = await fetchTaskDatesSet();
  buildCalendarGrid(_fitCalYear, _fitCalMonth, new Map([...dates].map(d => [d, new Set(['task'])])), 'fitCalGrid', 'fitCalMonthLabel', 'openDayPopup');
}
async function fitCalNext() {
  _fitCalMonth++;
  if (_fitCalMonth > 11) { _fitCalMonth = 0; _fitCalYear++; }
  const { dates } = await fetchTaskDatesSet();
  buildCalendarGrid(_fitCalYear, _fitCalMonth, new Map([...dates].map(d => [d, new Set(['task'])])), 'fitCalGrid', 'fitCalMonthLabel', 'openDayPopup');
}

// ---- DAY DETAIL POPUP ----
async function openDayPopup(dateStr) {
  const popup   = document.getElementById('calDayPopup');
  const titleEl = document.getElementById('calDayPopupTitle');
  const bodyEl  = document.getElementById('calDayPopupBody');
  if (!popup) return;

  // Safely extract a "YYYY-MM-DD" string from any date format Jackson might return:
  // ISO string "2026-03-07T15:30:00", plain "2026-03-07", or array [2026,3,7,...]
  function _ds(val) {
    if (!val) return '';
    if (Array.isArray(val)) {
      // [year, month, day, ...]  — month is 1-based in Java LocalDate/LocalDateTime
      const y = val[0], m = String(val[1]).padStart(2,'0'), d = String(val[2]).padStart(2,'0');
      return `${y}-${m}-${d}`;
    }
    return String(val).slice(0, 10);
  }

  const d = new Date(dateStr + 'T00:00:00');
  titleEl.textContent = d.toLocaleDateString(undefined, { weekday:'long', year:'numeric', month:'long', day:'numeric' });
  bodyEl.innerHTML = '<div class="loading">Loading activity…</div>';
  popup.classList.remove('hidden');

  try {
    const [tasksRes, workoutsRes, notesRes, goalsRes] = await Promise.allSettled([
      apiGet('/api/tasks'),
      apiGet('/api/workouts'),
      apiGet('/api/keep-notes'),
      apiGet('/api/goals'),
    ]);

    let html = '';

    // Tasks
    const tasks = (tasksRes.status === 'fulfilled' ? (tasksRes.value.data || []) : [])
      .filter(t => _ds(t.scheduledDate) === dateStr
                || _ds(t.dueDate)       === dateStr
                || _ds(t.createdAt)     === dateStr
                || _ds(t.completedAt)   === dateStr);
    if (tasks.length) {
      html += `<div class="cal-popup-section-hd">✅ Tasks</div>`;
      html += tasks.map(t => {
        // === Historical status reconstruction ===
        // Priority 1: recurring tasks have a dailyCompletions map → use that date's record
        // Priority 2: completedAt / startTime timestamps for non-recurring tasks
        // Priority 3: fallback to live status
        let status;
        if (t.recurring && t.dailyCompletions && t.dailyCompletions[dateStr]) {
          // Per-day record exists — use it (immune to midnight resets and today's changes)
          status = t.dailyCompletions[dateStr].toUpperCase();
        } else {
          const completedOnDate = _ds(t.completedAt);
          const startedOnDate   = _ds(t.startTime);
          if (completedOnDate && completedOnDate <= dateStr) {
            status = 'DONE';
          } else if (completedOnDate && completedOnDate > dateStr) {
            status = 'PENDING';
          } else if ((t.status === 'IN_PROGRESS') && startedOnDate && startedOnDate > dateStr) {
            status = 'PENDING';
          } else {
            status = (t.status || 'PENDING').toUpperCase();
          }
        }
        const isDone = status === 'DONE' || status === 'COMPLETED';
        const isInProg = status === 'IN_PROGRESS';
        const dotCls = isDone ? 'done' : isInProg ? 'inprog' : '';
        const statusColor = isDone ? '#22c55e' : isInProg ? '#6c63ff' : '#f59e0b';
        const priColor = (t.priority||'MEDIUM') === 'HIGH' || (t.priority||'MEDIUM') === 'URGENT' ? '#ef4444'
                       : (t.priority||'MEDIUM') === 'LOW' ? '#94a3b8' : '#f59e0b';
        const dueStr = t.dueDate ? `<span style="color:var(--text-muted);font-size:0.7rem">📅 Due: ${_ds(t.dueDate)}</span>` : '';
        const remStr = (t.reminderTimes && t.reminderTimes.length) ? `<span style="color:#f59e0b;font-size:0.7rem">⏰ ${t.reminderTimes.length} reminder(s)</span>` : '';
        const descStr = t.description ? `<div style="font-size:0.72rem;color:var(--text-secondary);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:200px">${esc(t.description.slice(0,60))}${t.description.length>60?'…':''}</div>` : '';
        return `<div class="cal-popup-task" onclick="closeDayPopup();closeCalendarOverlay();openEditTask('${t.id}')" style="cursor:pointer">
          <div class="cal-popup-task-dot ${dotCls}"></div>
          <div class="cal-popup-task-info" style="${isDone?'opacity:0.65':''}">
            <div class="cal-popup-task-title" style="${isDone?'text-decoration:line-through':''}">${esc(t.title)}</div>
            <div style="display:flex;gap:0.4rem;align-items:center;flex-wrap:wrap;margin-top:2px">
              <span style="font-size:0.68rem;font-weight:700;padding:1px 6px;border-radius:10px;background:${statusColor}22;color:${statusColor};border:1px solid ${statusColor}55">${status.replace(/_/g,' ')}</span>
              <span style="font-size:0.68rem;font-weight:700;padding:1px 6px;border-radius:10px;background:${priColor}22;color:${priColor};border:1px solid ${priColor}55">${t.priority||'MEDIUM'}</span>
              ${dueStr}${remStr}
            </div>
            ${descStr}
          </div>
        </div>`;
      }).join('');
    }

    // Workouts
    const workouts = (workoutsRes.status === 'fulfilled' ? (workoutsRes.value.data || []) : [])
      .filter(w => _ds(w.date || w.workoutDate) === dateStr
                || _ds(w.createdAt)             === dateStr);
    if (workouts.length) {
      html += `<div class="cal-popup-section-hd" style="margin-top:0.75rem">💪 Workouts</div>`;
      html += workouts.map(w => {
        const cal = w.caloriesBurned ? `🔥 ${w.caloriesBurned} kcal` : '';
        const sets = w.sets ? ` · ${w.sets} sets` : '';
        const reps = w.reps ? ` · ${w.reps} reps` : '';
        return `
        <div class="cal-popup-task">
          <div class="cal-popup-task-dot inprog"></div>
          <div class="cal-popup-task-info">
            <div class="cal-popup-task-title">${esc(w.name || w.workoutName || w.exerciseName || 'Workout')}</div>
            <div style="display:flex;gap:0.4rem;align-items:center;flex-wrap:wrap;margin-top:2px">
              ${w.category||w.type ? `<span style="font-size:0.68rem;padding:1px 6px;border-radius:10px;background:rgba(108,99,255,0.15);color:#6c63ff;border:1px solid rgba(108,99,255,0.3)">${esc(w.category||w.type||'')}</span>` : ''}
              ${w.duration ? `<span style="font-size:0.68rem;color:var(--text-muted)">⏱ ${w.duration} min</span>` : ''}
              ${cal ? `<span style="font-size:0.68rem;color:#f59e0b">${cal}</span>` : ''}
              ${sets ? `<span style="font-size:0.68rem;color:var(--text-muted)">${sets}${reps}</span>` : ''}
            </div>
          </div>
        </div>`;
      }).join('');
    }

    // Notes
    const notes = (notesRes.status === 'fulfilled' ? (notesRes.value.data || []) : [])
      .filter(n => _ds(n.createdAt) === dateStr || _ds(n.updatedAt) === dateStr);
    if (notes.length) {
      html += `<div class="cal-popup-section-hd" style="margin-top:0.75rem">📝 Notes</div>`;
      html += notes.map(n => `
        <div class="cal-popup-task" onclick="openNoteEditor('${n.id}')" style="cursor:pointer">
          <div class="cal-popup-task-dot" style="background:#a78bfa"></div>
          <div class="cal-popup-task-info">
            <div class="cal-popup-task-title">${esc(n.title || 'Untitled note')}</div>
            <div class="cal-popup-task-status">${esc((n.content||'').slice(0,50))}${(n.content||'').length > 50 ? '…' : ''}</div>
          </div>
        </div>`).join('');
    }

    // Goals
    const goals = (goalsRes.status === 'fulfilled' ? (goalsRes.value.data || []) : [])
      .filter(g => _ds(g.targetDate) === dateStr);
    if (goals.length) {
      html += `<div class="cal-popup-section-hd" style="margin-top:0.75rem">🎯 Goals</div>`;
      html += goals.map(g => {
        const gStatus = esc((g.status||'IN_PROGRESS').replace(/_/g,' '));
        const gColor = (g.status||'') === 'COMPLETED' ? '#22c55e' : '#f59e0b';
        const progPct = g.progressPercentage != null ? g.progressPercentage : (g.progress != null ? g.progress : null);
        const progBar = progPct != null ? `<div style="height:3px;border-radius:3px;background:var(--border);margin-top:4px;overflow:hidden"><div style="height:100%;width:${Math.min(100,progPct)}%;background:#f59e0b;border-radius:3px"></div></div>` : '';
        return `
        <div class="cal-popup-task">
          <div class="cal-popup-task-dot" style="background:#f59e0b"></div>
          <div class="cal-popup-task-info" style="flex:1">
            <div class="cal-popup-task-title">${esc(g.title || g.name || 'Goal')}</div>
            <div style="display:flex;gap:0.4rem;align-items:center;flex-wrap:wrap;margin-top:2px">
              <span style="font-size:0.68rem;font-weight:700;padding:1px 6px;border-radius:10px;background:${gColor}22;color:${gColor};border:1px solid ${gColor}55">${gStatus}</span>
              ${progPct != null ? `<span style="font-size:0.68rem;color:var(--text-muted)">${progPct}%</span>` : ''}
              <span style="font-size:0.68rem;color:var(--text-muted)">📅 ${_ds(g.targetDate)}</span>
            </div>
            ${progBar}
          </div>
        </div>`;
      }).join('');
    }

    if (!html) {
      html = '<p style="color:var(--text-secondary);font-size:0.9rem;text-align:center;padding:1rem 0">No activity on this day.</p>';
    }

    // Set Reminder section — only for today and future dates
    const todayStr2 = new Date().toISOString().slice(0,10);
    if (dateStr >= todayStr2) {
      html += `
        <div class="cal-reminder-section">
          <div class="cal-popup-section-hd" style="margin-top:0.75rem">⏰ Set a Reminder</div>
          <div class="cal-reminder-form">
            <input type="text" id="calReminderTitle" class="form-control" placeholder="What to remind you about?" style="margin-bottom:0.5rem"/>
            <input type="time" id="calReminderTime" class="form-control" style="margin-bottom:0.5rem" value="09:00"/>
            <button class="btn-primary btn-sm" onclick="saveCalendarReminder('${dateStr}')">⏰ Save Reminder</button>
          </div>
        </div>`;
    }

    bodyEl.innerHTML = html;
  } catch (err) {
    bodyEl.innerHTML = `<p style="color:#ef4444;font-size:0.9rem">${esc(err.message)}</p>`;
  }
}

function closeDayPopup() {
  document.getElementById('calDayPopup').classList.add('hidden');
}

/** Save a reminder as a task with alarmTime set */
async function saveCalendarReminder(dateStr) {
  const titleEl = document.getElementById('calReminderTitle');
  const timeEl  = document.getElementById('calReminderTime');
  const title   = (titleEl?.value || '').trim();
  if (!title) { toast('Please enter a reminder title', 'error'); return; }
  const time    = timeEl?.value || '09:00';
  const alarmTime = `${dateStr}T${time}:00`;
  try {
    await apiPost('/api/tasks', {
      title,
      status: 'PENDING',
      priority: 'MEDIUM',
      dueDate: dateStr,
      alarmTime,
    });
    toast('⏰ Reminder saved!');
    if (titleEl) titleEl.value = '';
    closeDayPopup();
    // Refresh task panel
    renderCalTaskPanel(document.querySelector('.cal-task-tab.active')?.dataset.tab || 'today');
  } catch (err) { toast(err.message, 'error'); }
}

let _calAllTasks = [];

/** Switch calendar task panel tab */
async function switchCalTab(tab, btn) {
  document.querySelectorAll('.cal-task-tab').forEach(b => b.classList.remove('active'));
  if (btn) { btn.classList.add('active'); btn.dataset.tab = tab; }
  await renderCalTaskPanel(tab);
}

/** Render task list panel in calendar overlay */
async function renderCalTaskPanel(tab) {
  const listEl = document.getElementById('calTaskList');
  if (!listEl) return;
  listEl.innerHTML = '<div class="loading">Loading…</div>';

  try {
    if (!_calAllTasks.length) {
      const res   = await apiGet('/api/tasks');
      _calAllTasks = res.data || [];
    }
    const today = new Date().toISOString().slice(0,10);

    let tasks;
    if (tab === 'today') {
      tasks = _calAllTasks.filter(t =>
        (t.scheduledDate||'').slice(0,10) === today || (t.dueDate||'').slice(0,10) === today);
    } else if (tab === 'upcoming') {
      tasks = _calAllTasks
        .filter(t => {
          const d = (t.dueDate||t.scheduledDate||'').slice(0,10);
          return d > today && (t.status === 'PENDING' || t.status === 'IN_PROGRESS');
        })
        .sort((a,b) => {
          const da = (a.dueDate||a.scheduledDate||'9999');
          const db = (b.dueDate||b.scheduledDate||'9999');
          return da.localeCompare(db);
        })
        .slice(0, 30);
    } else {
      tasks = [..._calAllTasks].sort((a,b) => {
        const da = (a.dueDate||a.scheduledDate||'9999');
        const db = (b.dueDate||b.scheduledDate||'9999');
        return da.localeCompare(db);
      });
    }

    if (!tasks.length) {
      listEl.innerHTML = `<p class="cal-task-empty">${
        tab === 'today' ? 'No tasks scheduled for today.' :
        tab === 'upcoming' ? 'No upcoming tasks.' : 'No tasks found.'
      }</p>`;
      return;
    }

    listEl.innerHTML = tasks.map(t => {
      const status  = (t.status||'PENDING').toUpperCase();
      const isDone  = status === 'DONE' || status === 'COMPLETED';
      const date    = (t.dueDate||t.scheduledDate||'').slice(0,10);
      const dotColor= isDone ? '#22c55e' : status === 'IN_PROGRESS' ? '#3b82f6' : '#6b7280';
      return `<div class="cal-tl-row" onclick="closeCalendarOverlay();openEditTask('${t.id}')" style="cursor:pointer">
        <span class="cal-tl-dot" style="background:${dotColor}"></span>
        <div class="cal-tl-info">
          <div class="cal-tl-title${isDone ? ' cal-tl-done' : ''}">${esc(t.title)}</div>
          ${date ? `<div class="cal-tl-date">${date} · ${t.priority||'MEDIUM'}</div>` : ''}
        </div>
        ${t.alarmTime && !t.alarmFired ? `<span class="cal-tl-alarm">⏰ ${t.alarmTime.slice(11,16)}</span>` : ''}
      </div>`;
    }).join('');
  } catch (err) {
    listEl.innerHTML = `<p style="color:#ef4444;font-size:0.9rem">${esc(err.message)}</p>`;
  }
}

// Close calendar/popup on backdrop click
document.getElementById('calendarOverlay').addEventListener('click', e => {
  if (e.target === document.getElementById('calendarOverlay')) closeCalendarOverlay();
});
document.getElementById('calDayPopup').addEventListener('click', e => {
  if (e.target === document.getElementById('calDayPopup')) closeDayPopup();
});

// ==========================================================================
// GOOGLE KEEP-STYLE MULTI-NOTE SYSTEM
// ==========================================================================

let _keepNotes          = [];   // full list from server
let _keepEditingId      = null; // note being edited (null = new)
let _keepEditingColor   = '';
let _keepAutoSaveTimer  = null;
let _keepDirty          = false;

/** Called when the Notes tab is activated */
function initNotesTab() {
  loadKeepNotes();
}

/** Fetch all notes from server and render */
async function loadKeepNotes() {
  try {
    const res   = await apiGet('/api/keep-notes');
    _keepNotes  = res.data || [];
    renderKeepNotes(_keepNotes);
  } catch (_) {
    const grid = el('notesGrid');
    if (grid) grid.innerHTML = '<p class="loading">Could not load notes.</p>';
  }
}

/** Render notes into pinned + all grids */
function renderKeepNotes(notes) {
  const pinned  = notes.filter(n => n.pinned);
  const others  = notes.filter(n => !n.pinned);

  const pinnedSection = el('keepPinnedSection');
  const pinnedGrid    = el('keepPinnedGrid');
  const othersSection = el('keepOthersSection');
  const othersGrid    = el('notesGrid');
  const emptyState    = el('keepEmptyState');
  const sectionLabel  = el('keepSectionLabel');

  if (pinnedSection) pinnedSection.classList.toggle('hidden', !pinned.length);
  if (pinnedGrid)    pinnedGrid.innerHTML  = pinned.map(n => keepNoteCardHTML(n)).join('');

  if (sectionLabel)  sectionLabel.textContent = pinned.length ? '📋 Others' : '📋 Notes';
  if (othersGrid)    othersGrid.innerHTML   = others.length
    ? others.map(n => keepNoteCardHTML(n)).join('')
    : '<p class="loading" style="display:none"></p>';

  if (othersSection) othersSection.classList.toggle('hidden', !notes.length);
  if (emptyState)    emptyState.classList.toggle('hidden', !!notes.length);
}

/** Build HTML for a single note card */
function keepNoteCardHTML(n) {
  const title   = n.title   ? `<div class="keep-card-title">${esc(n.title)}</div>` : '';
  const preview = (n.content || '').slice(0, 200);
  const ts      = n.updatedAt
    ? new Date(n.updatedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    : n.createdAt
      ? new Date(n.createdAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
      : '';
  const style   = n.color
    ? `style="background:${n.color};${_isLightColor(n.color) ? 'color:#1a1a2e' : ''}"`
    : '';
  return `
    <div class="note-card keep-note-card" ${style} onclick="viewNote('${n.id}')">
      ${title}
      <div class="note-card-preview">${esc(preview)}${preview.length >= 200 ? '…' : ''}</div>
      <div class="keep-card-footer">
        <span class="keep-card-ts">${ts}</span>
        <div class="keep-card-actions" onclick="event.stopPropagation()">
          <button class="btn-icon btn-xs" onclick="keepTogglePin('${n.id}')" title="${n.pinned ? 'Unpin' : 'Pin'}">
            ${n.pinned ? '📌' : '📍'}
          </button>
          <button class="btn-icon btn-xs" onclick="keepDeleteNote('${n.id}')" title="Delete">🗑</button>
        </div>
      </div>
    </div>`;
}

/* ======================================================
   FULL-PAGE NOTE VIEWER
   ====================================================== */
let _viewingNoteId = null;

/** Returns true if a CSS color string is perceptually light (needs dark text) */
function _isLightColor(color) {
  try {
    // Handle named colors & hex via a temporary canvas
    const cvs = document.createElement('canvas');
    cvs.width = cvs.height = 1;
    const ctx = cvs.getContext('2d');
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    // Perceived luminance (ITU-R BT.709)
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) > 150;
  } catch { return false; }
}

function viewNote(noteId) {
  const note = _keepNotes.find(n => n.id === noteId);
  if (!note) { openNoteEditor(noteId); return; }
  _viewingNoteId = noteId;
  document.getElementById('noteViewerTitle').textContent = note.title || '(Untitled)';
  document.getElementById('noteViewerBody').textContent  = note.content || '';
  const ts = (note.updatedAt || note.createdAt)
    ? new Date(note.updatedAt || note.createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
    : '';
  document.getElementById('noteViewerTs').textContent = ts ? 'Last updated ' + ts : '';
  const card = document.getElementById('noteViewerCard');
  if (card) {
    const bg = note.color || '';
    card.style.background = bg;
    // Determine if background is light → use dark text, else keep light text
    const isLight = bg ? _isLightColor(bg) : false;
    card.style.color              = isLight ? '#1a1a2e' : '';
    card.style.setProperty('--note-text', isLight ? '#1a1a2e' : '');
    // Apply to title, body, timestamp
    ['noteViewerTitle','noteViewerBody','noteViewerTs'].forEach(id => {
      const el2 = document.getElementById(id);
      if (el2) el2.style.color = isLight ? '#1a1a2e' : '';
    });
  }
  document.getElementById('noteViewerOverlay').classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}

function closeNoteViewer() {
  document.getElementById('noteViewerOverlay')?.classList.add('hidden');
  document.body.style.overflow = '';
  _viewingNoteId = null;
}

function handleNoteViewerOverlayClick(e) {
  if (e.target === document.getElementById('noteViewerOverlay')) closeNoteViewer();
}

function noteViewerEdit() {
  if (!_viewingNoteId) return;
  const id = _viewingNoteId;
  closeNoteViewer();
  // Switch to notes tab first
  document.querySelectorAll('.nav-item').forEach(l => l.classList.remove('active'));
  document.querySelectorAll('.tab-content').forEach(s => s.classList.remove('active'));
  const notesTab = document.getElementById('tab-notes');
  if (notesTab) notesTab.classList.add('active');
  const navLink = document.querySelector('.nav-item[data-tab="notes"]');
  if (navLink) navLink.classList.add('active');
  setTimeout(() => openNoteEditor(id), 100);
}

async function noteViewerPin() {
  if (!_viewingNoteId) return;
  await keepTogglePin(_viewingNoteId);
  const note = _keepNotes.find(n => n.id === _viewingNoteId);
  closeNoteViewer();
}

async function noteViewerDelete() {
  if (!_viewingNoteId) return;
  if (!confirm('Delete this note? This cannot be undone.')) return;
  const id = _viewingNoteId;
  closeNoteViewer();
  await keepDeleteNote(id);
}

/** Filter notes by search keyword (client-side) */
function filterKeepNotes(query) {
  if (!query.trim()) {
    renderKeepNotes(_keepNotes);
    return;
  }
  const q = query.toLowerCase();
  const filtered = _keepNotes.filter(n =>
    (n.title   || '').toLowerCase().includes(q) ||
    (n.content || '').toLowerCase().includes(q)
  );
  renderKeepNotes(filtered);
}

/** Open inline editor for new note */
function openNewNoteEditor() {
  _keepEditingId    = null;
  _keepEditingColor = '';
  _keepDirty       = false;
  clearTimeout(_keepAutoSaveTimer);
  const titleEl   = el('keepNoteTitle');
  const contentEl = el('keepNoteContent');
  const cardEl    = el('keepEditorCard');
  if (titleEl)   titleEl.value   = '';
  if (contentEl) contentEl.value = '';
  if (cardEl)    cardEl.style.background = '';
  document.querySelectorAll('.color-dot').forEach(d => d.classList.remove('selected'));
  const wrap = el('keepNoteEditorWrap');
  if (wrap) {
    wrap.classList.remove('hidden');
    wrap.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  setTimeout(() => el('keepNoteTitle')?.focus(), 100);
}

/** Open inline editor to edit existing note */
async function openNoteEditor(noteId) {
  const note = _keepNotes.find(n => n.id === noteId);
  if (!note) return;
  _keepEditingId    = noteId;
  _keepEditingColor = note.color || '';
  _keepDirty       = false;
  clearTimeout(_keepAutoSaveTimer);
  const titleEl   = el('keepNoteTitle');
  const contentEl = el('keepNoteContent');
  const cardEl    = el('keepEditorCard');
  if (titleEl)   titleEl.value   = note.title   || '';
  if (contentEl) contentEl.value = note.content || '';
  if (cardEl)    cardEl.style.background = note.color || '';
  // highlight active color dot
  document.querySelectorAll('.color-dot').forEach(d => {
    const c = d.style.background.replace(/\s/g,'');
    const ec = (note.color || 'rgb(255,255,255)').replace(/\s/g,'');
    d.classList.toggle('selected', c === ec || (!note.color && d.style.background === 'rgb(255, 255, 255)'));
  });
  const wrap = el('keepNoteEditorWrap');
  if (wrap) {
    wrap.classList.remove('hidden');
    wrap.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  setTimeout(() => el('keepNoteContent')?.focus(), 100);
}

/** Called on any input change — trigger debounced auto-save */
function onKeepNoteInput() {
  _keepDirty = true;
  clearTimeout(_keepAutoSaveTimer);
  _keepAutoSaveTimer = setTimeout(keepAutoSave, 1200);
}

/** Auto-save on debounce */
async function keepAutoSave() {
  if (!_keepDirty) return;
  const title   = el('keepNoteTitle')?.value   || '';
  const content = el('keepNoteContent')?.value || '';
  if (!title && !content) return; // nothing to save yet
  try {
    let note;
    if (_keepEditingId) {
      const res = await apiPut(`/api/keep-notes/${_keepEditingId}`,
        { title, content, color: _keepEditingColor || null });
      note = res.data;
    } else {
      const res = await apiPost('/api/keep-notes',
        { title, content, color: _keepEditingColor || null });
      note = res.data;
      _keepEditingId = note.id;
    }
    _keepDirty = false;
    // Update local cache
    const idx = _keepNotes.findIndex(n => n.id === note.id);
    if (idx >= 0) _keepNotes[idx] = note; else _keepNotes.unshift(note);
    renderKeepNotes(_keepNotes);
    // Show saved badge
    const ind = el('keepNoteSaveIndicator');
    if (ind) { ind.style.opacity = '1'; setTimeout(() => { ind.style.opacity = '0'; }, 1800); }
  } catch (_) {}
}

/** Set background color from palette click */
function setNoteColor(color, btn) {
  _keepEditingColor = color;
  _keepDirty = true;
  const cardEl = el('keepEditorCard');
  if (cardEl) cardEl.style.background = color || '';
  document.querySelectorAll('.color-dot').forEach(d => d.classList.remove('selected'));
  if (btn) btn.classList.add('selected');
  clearTimeout(_keepAutoSaveTimer);
  _keepAutoSaveTimer = setTimeout(keepAutoSave, 400);
}

/** Close inline editor (saves first if dirty) */
async function closeNoteEditor() {
  if (_keepDirty) await keepAutoSave();
  const wrap = el('keepNoteEditorWrap');
  if (wrap) wrap.classList.add('hidden');
  _keepEditingId    = null;
  _keepEditingColor = '';
  _keepDirty       = false;
  clearTimeout(_keepAutoSaveTimer);
}

/** Toggle pin on a note card */
async function keepTogglePin(noteId) {
  try {
    const res  = await apiPost(`/api/keep-notes/${noteId}/pin`, {});
    const note = res.data;
    const idx  = _keepNotes.findIndex(n => n.id === noteId);
    if (idx >= 0) _keepNotes[idx] = note;
    renderKeepNotes(_keepNotes);
  } catch (err) { toast(err.message, 'error'); }
}

/** Delete a note from the card */
async function keepDeleteNote(noteId) {
  if (!confirm('Delete this note?')) return;
  // If currently editing this note, close editor first
  if (_keepEditingId === noteId) {
    const wrap = el('keepNoteEditorWrap');
    if (wrap) wrap.classList.add('hidden');
    _keepEditingId = null;
    _keepDirty     = false;
    clearTimeout(_keepAutoSaveTimer);
  }
  try {
    await apiDelete(`/api/keep-notes/${noteId}`);
    _keepNotes = _keepNotes.filter(n => n.id !== noteId);
    renderKeepNotes(_keepNotes);
    toast('Note deleted', 'success');
  } catch (err) { toast(err.message, 'error'); }
}

/** Kept for backward compat */
async function loadNotesListing() { /* no-op — replaced by loadKeepNotes */ }
function showNoteSavedBadge() { /* no-op */ }
/** Helper for _localDateStr used elsewhere — accepts Date object, ISO string, or array */
function _localDateStr(d) {
  if (!d) return '';
  if (typeof d === 'string') return d.slice(0, 10);
  if (Array.isArray(d)) {
    // Spring LocalDate as [year, month, day]
    const [y, m, day] = d;
    return `${y}-${String(m).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
  }
  return d.getFullYear() + '-'
    + String(d.getMonth() + 1).padStart(2, '0') + '-'
    + String(d.getDate()).padStart(2, '0');
}



// ==========================================================================
// PHASE 1: STREAKS WIDGET
// ==========================================================================

async function loadStreaks() {
  try {
    const res = await apiGet('/api/analytics/streaks');
    if (!res.data) return;
    const s = res.data;
    const widget = el('streakWidget');
    if (el('streakTaskVal'))  el('streakTaskVal').textContent  = s.taskStreak    || 0;
    if (el('streakWkVal'))    el('streakWkVal').textContent    = s.workoutStreak || 0;
    if (el('streakCalVal'))   el('streakCalVal').textContent   = s.calorieStreak || 0;
    if (el('streakNoteVal'))  el('streakNoteVal').textContent  = s.noteStreak    || 0;
    if (widget) widget.style.display = '';
  } catch (_) {}
}

// ==========================================================================
// PHASE 8: FOCUS MODE
// ==========================================================================

let _focusTimer          = null;
let _focusEndTime        = null;
let _focusSessionId      = null;

async function openFocusModal() {
  el('focusModal')?.classList.remove('hidden');
  el('focusPreStart').style.display = '';
  el('focusTimerUI').style.display  = 'none';
  // Populate pending tasks
  const taskSel = el('focusTaskLink');
  if (taskSel && taskSel.options.length <= 1) {
    try {
      const res = await apiGet('/api/tasks');
      const tasks = (res.data || []).filter(t =>
          t.status === 'PENDING' || t.status === 'IN_PROGRESS');
      taskSel.innerHTML = '<option value="">— No linked task —</option>'
          + tasks.slice(0, 30).map(t =>
              `<option value="${esc(t.id)}">${esc(t.title)}</option>`).join('');
    } catch (_) {}
  }
}

function closeFocusModal() {
  el('focusModal')?.classList.add('hidden');
}

async function startFocusSession() {
  const duration     = parseInt(el('focusDuration')?.value) || 25;
  const linkedTaskId = el('focusTaskLink')?.value || null;
  const startBtn = el('focusStartBtn');
  if (startBtn) { startBtn.disabled = true; startBtn.textContent = 'Starting…'; }
  try {
    const res = await apiPost('/api/focus', { durationMinutes: duration, linkedTaskId });
    const session = res.data;
    _focusSessionId = session.id;
    // endTime may be ISO string or array [Y,M,D,H,Min,S] from LocalDateTime
    _focusEndTime = _parseLocalDateTime(session.endTime);
    el('focusPreStart').style.display = 'none';
    el('focusTimerUI').style.display  = '';
    _startFocusCountdown();
    toast('Focus session started! Get in the zone 🎯', 'success');
  } catch (e) {
    toast(e.message || 'Failed to start focus session', 'error');
  } finally {
    if (startBtn) { startBtn.disabled = false; startBtn.textContent = 'Start Focus'; }
  }
}

/** Parse either ISO string or LocalDateTime array from Spring */
function _parseLocalDateTime(v) {
  if (!v) return new Date();
  if (typeof v === 'string') {
    // Spring Boot serialises LocalDateTime with nanoseconds e.g. "2026-03-07T14:04:00.000000000"
    // which browsers reject → Invalid Date → timer fires instantly.
    // Strip any sub-millisecond digits so we keep only up to 3 decimal places.
    const sanitized = v.replace(/(\.\d{3})\d+/, '$1');
    return new Date(sanitized);
  }
  if (Array.isArray(v)) {
    // [year, month(1-indexed), day, hour, min, sec?, nano?]
    return new Date(v[0], v[1]-1, v[2], v[3]||0, v[4]||0, v[5]||0);
  }
  return new Date(v);
}

function _startFocusCountdown() {
  if (_focusTimer) clearInterval(_focusTimer);
  _focusTimer = setInterval(() => {
    const remaining = Math.max(0, Math.round((_focusEndTime - Date.now()) / 1000));
    const m = Math.floor(remaining / 60);
    const s = remaining % 60;
    if (el('focusTimerDisplay'))
      el('focusTimerDisplay').textContent = `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
    if (remaining === 0) {
      clearInterval(_focusTimer);
      _focusTimer = null;
      toast('Focus session complete! 🧠 Great work!', 'success');
      _onFocusComplete();
    }
  }, 1000);
}

async function endFocusEarly() {
  if (_focusSessionId) {
    try {
      await apiPost(`/api/focus/${_focusSessionId}/complete`, {});
    } catch (_) {}
  }
  _onFocusComplete();
}

function _onFocusComplete() {
  if (_focusTimer) clearInterval(_focusTimer);
  _focusTimer = null;
  _focusSessionId = null;
  closeFocusModal();
  loadStreaks();
  loadTasks();
}

// ==========================================================================
// PHASE 3: WEEKLY / MONTHLY REPORT
// ==========================================================================

let _reportTab      = 'weekly'; // 'weekly' | 'monthly'
let _reportRefDate  = null;     // LocalDate string YYYY-MM-DD

function openWeeklyReport() {
  _reportTab     = 'weekly';
  _reportRefDate = _localDateStr(new Date());
  el('weeklyReportModal')?.classList.remove('hidden');
  _syncReportTabs();
  _loadReport();
}

function switchReportTab(tab) {
  _reportTab = tab;
  // Reset date to today when switching
  _reportRefDate = _localDateStr(new Date());
  _syncReportTabs();
  _loadReport();
}

function reportPrev() {
  const d = new Date(_reportRefDate + 'T00:00:00');
  if (_reportTab === 'weekly') d.setDate(d.getDate() - 7);
  else d.setMonth(d.getMonth() - 1);
  _reportRefDate = _localDateStr(d);
  _loadReport();
}

function reportNext() {
  const d = new Date(_reportRefDate + 'T00:00:00');
  if (_reportTab === 'weekly') d.setDate(d.getDate() + 7);
  else d.setMonth(d.getMonth() + 1);
  _reportRefDate = _localDateStr(d);
  _loadReport();
}

function _syncReportTabs() {
  el('reportTabWeekly' )?.classList.toggle('active', _reportTab === 'weekly');
  el('reportTabMonthly')?.classList.toggle('active', _reportTab === 'monthly');
}

async function _loadReport() {
  const bodyEl = el('weeklyReportBody');
  if (!bodyEl) return;
  bodyEl.innerHTML = '<div class="loading">Generating report…</div>';
  try {
    if (_reportTab === 'weekly') {
      const res = await apiGet(`/api/analytics/weekly?weekDate=${_reportRefDate}`);
      const r   = res.data;
      if (!r) { bodyEl.innerHTML = '<p>No data yet.</p>'; return; }
      el('reportPeriodLabel').textContent = `${r.weekStart} → ${r.weekEnd}`;
      bodyEl.innerHTML = _renderWeekBlock(r);
    } else {
      const res   = await apiGet(`/api/analytics/monthly?monthDate=${_reportRefDate}`);
      const weeks = res.data || [];
      if (!weeks.length) { bodyEl.innerHTML = '<p>No data yet.</p>'; return; }
      const d = new Date(_reportRefDate + 'T00:00:00');
      el('reportPeriodLabel').textContent =
        d.toLocaleDateString('en', { month: 'long', year: 'numeric' });
      // Monthly totals
      const totalTasks    = weeks.reduce((s, w) => s + (w.totalTasksCompleted    || 0), 0);
      const totalWorkouts = weeks.reduce((s, w) => s + (w.totalWorkoutsCompleted || 0), 0);
      const avgConsistency = Math.round(weeks.reduce((s,w) => s + (w.consistencyPercent||0), 0) / weeks.length);
      const maxStreak     = Math.max(...weeks.map(w => w.currentStreak || 0));
      bodyEl.innerHTML = `
        <div class="wr-grid">
          <div class="wr-stat"><div class="wr-num">${totalTasks}</div><div class="wr-lbl">Tasks Done</div></div>
          <div class="wr-stat"><div class="wr-num">${totalWorkouts}</div><div class="wr-lbl">Workouts</div></div>
          <div class="wr-stat"><div class="wr-num">${avgConsistency}%</div><div class="wr-lbl">Avg Consistency</div></div>
          <div class="wr-stat"><div class="wr-num">${maxStreak}</div><div class="wr-lbl">Best Streak</div></div>
        </div>
        <div style="margin-top:1rem">
          ${weeks.map((w, i) => `
            <div class="wr-week-row">
              <div class="wr-week-label">Week ${i+1} <span style="color:var(--text-muted);font-size:0.75rem">${w.weekStart}</span></div>
              ${_renderWeekBlock(w, true)}
            </div>`).join('')}
        </div>`;
    }
  } catch (e) {
    if (bodyEl) bodyEl.innerHTML = `<p class="loading">${esc(e.message)}</p>`;
  }
}

function _renderWeekBlock(r, compact) {
  const days    = r.dailyScores || [];
  const dayLbls = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
  const heatCells = (days.length === 7 ? days : Array.from({length:7}, (_,i) => days[i] || {date:'',score:0}))
    .map((d, i) => {
      const cls = !d.score ? 'no-data' : d.score >= 75 ? 'score-high' : d.score >= 40 ? 'score-mid' : 'score-low';
      const emoji = !d.score ? '😴' : d.score >= 75 ? '🔥' : d.score >= 40 ? '👍' : '💤';
      return `<div class="wr-heat-cell ${cls}" title="${d.date||dayLbls[i]}: ${d.score||0} pts">${emoji}</div>`;
    }).join('');
  const heatLabels = dayLbls.map(l => `<span>${l}</span>`).join('');
  if (compact) return `
    <div class="wr-day-labels">${heatLabels}</div>
    <div class="wr-heatmap">${heatCells}</div>`;
  const pct      = Math.round(r.consistencyPercent || 0);
  const tasksD   = r.totalTasksCompleted  || 0;
  const workoutsD= r.totalWorkoutsCompleted || 0;
  const streak   = r.currentStreak || 0;
  const tasksTotal   = r.totalTasksTracked   || tasksD || 0;
  const workoutsTotal= r.totalWorkoutsTracked || workoutsD || 0;
  const bar = n => '█'.repeat(Math.min(n,10)) + '░'.repeat(Math.max(0,10-Math.min(n,10)));
  const pctCol = pct >= 75 ? '#22c55e' : pct >= 40 ? '#f59e0b' : '#ef4444';
  return `
    <div class="wr-summary-banner" style="background:linear-gradient(135deg,rgba(108,99,255,0.18),rgba(108,99,255,0.05));border:1px solid rgba(108,99,255,0.25);border-radius:12px;padding:0.85rem 1rem;margin-bottom:0.75rem">
      <div style="font-size:0.7rem;color:var(--text-muted);text-transform:uppercase;letter-spacing:.05em;margin-bottom:0.4rem">📊 Weekly Summary</div>
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:0.5rem;text-align:center">
        <div><div style="font-size:1.4rem;font-weight:800;color:var(--accent)">${tasksD}${tasksTotal > tasksD ? '<span style="font-size:0.75rem;opacity:0.6;">/' + tasksTotal + '</span>' : ''}</div><div style="font-size:0.65rem;color:var(--text-muted)">✅ Tasks<br/>Done</div></div>
        <div><div style="font-size:1.4rem;font-weight:800;color:#22c55e">${workoutsD}${workoutsTotal > workoutsD ? '<span style="font-size:0.75rem;opacity:0.6;">/' + workoutsTotal + '</span>' : ''}</div><div style="font-size:0.65rem;color:var(--text-muted)">💪 Workouts<br/>Done</div></div>
        <div><div style="font-size:1.4rem;font-weight:800;color:${pctCol}">${pct}%</div><div style="font-size:0.65rem;color:var(--text-muted)">🎯 Consis-<br/>tency</div></div>
        <div><div style="font-size:1.4rem;font-weight:800;color:#f59e0b">${streak}</div><div style="font-size:0.65rem;color:var(--text-muted)">🔥 Day<br/>Streak</div></div>
      </div>
    </div>
    <div style="margin-bottom:0.5rem">
      <div style="font-size:0.72rem;color:var(--text-muted);margin-bottom:3px">Tasks <span style="color:var(--text);font-weight:600">${tasksD}${tasksTotal > tasksD ? ' / ' + tasksTotal : (tasksD ? '' : ' — none completed yet')}</span></div>
      <div style="font-family:monospace;font-size:0.8rem;color:#6c63ff;letter-spacing:1px">${bar(tasksD)}</div>
    </div>
    <div style="margin-bottom:0.75rem">
      <div style="font-size:0.72rem;color:var(--text-muted);margin-bottom:3px">Workouts <span style="color:var(--text);font-weight:600">${workoutsD}${workoutsTotal > workoutsD ? ' / ' + workoutsTotal : (workoutsD ? '' : ' — none completed yet')}</span></div>
      <div style="font-family:monospace;font-size:0.8rem;color:#22c55e;letter-spacing:1px">${bar(workoutsD)}</div>
    </div>
    <div style="font-size:0.72rem;color:var(--text-muted);margin-bottom:4px">Daily Activity</div>
    <div class="wr-day-labels">${heatLabels}</div>
    <div class="wr-heatmap" style="font-size:0.75rem">${heatCells}</div>
    <div class="wr-completion-bar" style="margin-top:0.7rem" title="Weekly consistency ${pct}%">
      <div class="wr-completion-fill" style="width:${pct}%;background:${pctCol}"></div>
    </div>
    <p style="font-size:0.72rem;color:${pctCol};text-align:right;margin:0.2rem 0 0;font-weight:600">${pct}% weekly consistency</p>
    ${r.highestProductivityDay ? `<div class="wr-note" style="background:rgba(34,197,94,0.1);border-left:3px solid #22c55e">🏆 Best day: <strong>${r.highestProductivityDay}</strong> — ${r.highestDayScore||0} pts</div>` : ''}
    ${r.lowestProductivityDay  ? `<div class="wr-note" style="background:rgba(239,68,68,0.08);border-left:3px solid #ef4444">📉 Lowest: <strong>${r.lowestProductivityDay}</strong></div>` : ''}`;
}

function closeWeeklyReport() {
  el('weeklyReportModal')?.classList.add('hidden');
}

function _scoreColor(score) {
  if (score >= 80) return '#22c55e';
  if (score >= 50) return '#eab308';
  return '#ef4444';
}


// ==========================================================================
// PHASE 10: ACHIEVEMENT TOAST
// ==========================================================================

function showAchievementToast(name, icon) {
  const toast = el('achievementToast');
  if (!toast) return;
  if (el('achievementToastIcon')) el('achievementToastIcon').textContent = icon || '🏆';
  if (el('achievementToastName')) el('achievementToastName').textContent = name || 'New Achievement';
  toast.classList.remove('hidden');
  setTimeout(() => toast.classList.add('hidden'), 4000);
}

// ==========================================================================
// DAILY RECURRING TASKS
// ==========================================================================

function toggleDailyRoutines() {
  const panel = document.getElementById('dailyRoutinesSection');
  const btn   = document.getElementById('dailyRoutineStreakBtn');
  if (!panel) return;
  const isOpen = panel.style.display !== 'none';
  panel.style.display = isOpen ? 'none' : 'block';
  if (btn) btn.style.opacity = isOpen ? '1' : '0.65';
}

function toggleRecurringTime() {
  const cb  = document.getElementById('taskRecurring');
  const grp = document.getElementById('recurringTimeGroup');
  if (grp) grp.style.display = cb && cb.checked ? 'block' : 'none';
}

// ==========================================================================
// MULTI-REMINDER TIMES — Task form helpers
// ==========================================================================

/** In-memory list of reminder datetimes added in the task form */
let _pendingReminderTimes = [];

/** Render current reminder times chips in the form */
function _renderReminderChips() {
  const listEl = document.getElementById('reminderTimesList');
  if (!listEl) return;
  if (!_pendingReminderTimes.length) {
    listEl.innerHTML = '<span style="font-size:0.78rem;color:var(--text-muted)">No reminders added yet.</span>';
    return;
  }
  listEl.innerHTML = _pendingReminderTimes.map((dt, i) => `
    <div class="reminder-chip">
      <span>⏰ ${dt.replace('T', ' ').slice(0, 16)}</span>
      <button type="button" class="reminder-chip-del" onclick="removeReminderTime(${i})" title="Remove">&#x2715;</button>
    </div>
  `).join('');
}

/** Add a reminder time from the datetime-local input */
function addReminderTime() {
  const inp = document.getElementById('reminderTimeInput');
  const val = inp?.value;
  if (!val) { toast('Please pick a date and time', 'error'); return; }
  if (_pendingReminderTimes.includes(val)) { toast('Already added', 'error'); return; }
  _pendingReminderTimes.push(val);
  inp.value = '';
  _renderReminderChips();
}

/** Remove a reminder by index */
function removeReminderTime(idx) {
  _pendingReminderTimes.splice(idx, 1);
  _renderReminderChips();
}

/** Return ISO strings with seconds, ready for backend */
function _getReminderTimes() {
  return _pendingReminderTimes.map(v => v.includes('T') ? v + ':00' : v);
}

/** Load task's existing reminderTimes into the form */
function _setReminderTimes(times) {
  _pendingReminderTimes = (times || []).map(v => {
    // v may be array [y,m,d,h,min] or string
    if (Array.isArray(v)) {
      const [y,mo,d,h=0,mi=0] = v;
      return `${y}-${String(mo).padStart(2,'0')}-${String(d).padStart(2,'0')}T${String(h).padStart(2,'0')}:${String(mi).padStart(2,'0')}`;
    }
    return typeof v === 'string' ? v.slice(0,16) : '';
  }).filter(Boolean);
  _renderReminderChips();
}

// ==========================================================================
// TASK DISCUSS MODAL — task-scoped discussion threads
// ==========================================================================

let _discussTaskId    = null;
let _discussPeerId    = null;
let _discussTaskTitle = '';
let _discussRefreshTimer = null;

/** Open the task discuss modal — only shows messages for this specific task */
async function openTaskDiscussModal(taskId, taskTitle, peerId) {
  _discussTaskId    = taskId;
  _discussPeerId    = peerId;
  _discussTaskTitle = taskTitle;

  const titleEl    = document.getElementById('taskDiscussTitle');
  const subtitleEl = document.getElementById('taskDiscussSubtitle');
  const msgEl      = document.getElementById('taskDiscussMessages');
  const inputEl    = document.getElementById('taskDiscussInput');

  if (titleEl)    titleEl.textContent    = `💬 ${taskTitle}`;
  if (subtitleEl) subtitleEl.textContent = peerId ? 'Task-specific discussion' : 'Team discussion thread';
  if (msgEl)      msgEl.innerHTML        = '<div class="loading">Loading…</div>';
  if (inputEl)    inputEl.value          = '';

  openModal('taskDiscussModal');
  await _loadTaskDiscussMessages();

  // Auto-refresh every 5 seconds
  clearInterval(_discussRefreshTimer);
  _discussRefreshTimer = setInterval(_loadTaskDiscussMessages, 5000);
}

document.getElementById('taskDiscussModal')?.addEventListener('click', e => {
  if (e.target === document.getElementById('taskDiscussModal')) closeTaskDiscussModal();
});

function closeTaskDiscussModal() {
  clearInterval(_discussRefreshTimer);
  document.getElementById('taskDiscussModal')?.classList.add('hidden');
  _discussTaskId = null;
  _discussPeerId = null;
}

async function _loadTaskDiscussMessages() {
  if (!_discussTaskId) return;
  const msgEl = document.getElementById('taskDiscussMessages');
  if (!msgEl) return;
  const myId = localStorage.getItem('userId') || '';
  try {
    const res  = await apiGet(`/api/messages/task/${_discussTaskId}`);
    const msgs = res.data || [];
    const wasAtBottom = msgEl.scrollHeight - msgEl.scrollTop - msgEl.clientHeight < 60;
    renderCollabMessages(msgs, myId, msgEl);
    if (wasAtBottom) msgEl.scrollTop = msgEl.scrollHeight;
  } catch (_) {}
}

async function sendTaskDiscussMessage() {
  if (!_discussTaskId || !_discussPeerId) return;
  const inp = document.getElementById('taskDiscussInput');
  const content = (inp?.value || '').trim();
  if (!content) return;
  inp.value = '';
  try {
    await apiPost('/api/messages', {
      recipientId: _discussPeerId,
      content,
      taskId:    _discussTaskId,
      taskTitle: _discussTaskTitle,
    });
    await _loadTaskDiscussMessages();
  } catch (err) { toast(err.message, 'error'); }
}

async function loadRecurringTasks() {
  try {
    const res = await apiGet('/api/tasks');
    // Explicitly filter only recurring=true tasks client-side
    const tasks = (res.data || []).filter(t => t.recurring === true);
    const btn    = document.getElementById('dailyRoutineStreakBtn');
    if (btn) btn.style.display = 'none'; // panel removed from UI
    if (!tasks.length) return;
    // Update the view-mode if we have daily tasks — just keep sidebar-free; tasks visible via Daily tab
  } catch (_err) { /* silent */ }
}

// ==========================================================================
// COLLABORATOR PROGRESS
// ==========================================================================

function openProgressModal(taskId, currentPct, currentNote) {
  const pidEl  = document.getElementById('progressTaskId');
  const pctEl  = document.getElementById('progressPct');
  const noteEl = document.getElementById('progressNote');
  if (pidEl)  pidEl.value  = taskId;
  if (pctEl)  pctEl.value  = currentPct != null ? currentPct : 0;
  if (noteEl) noteEl.value = currentNote || '';
  openModal('collabProgressModal');
}

async function submitCollabProgress() {
  const taskId = document.getElementById('progressTaskId')?.value;
  const pct    = parseInt(document.getElementById('progressPct')?.value || '0', 10);
  const note   = document.getElementById('progressNote')?.value?.trim() || '';
  if (!taskId) return;
  try {
    await apiPatch(`/api/tasks/${taskId}/my-progress`, { completionPct: pct, note });
    document.getElementById('collabProgressModal').classList.add('hidden');
    toast('Progress saved ✅', 'success');
    loadCollabTasks();

    // ---- Issue #9: Sync collab % update back to main task ----
    // Reload main task list so the owner's task card reflects collaborator progress
    if (typeof loadTasks === 'function') loadTasks();
  } catch (err) { toast(err.message || 'Failed to save progress', 'error'); }
}

// ==========================================================================
// SETTINGS MODAL — Issue #13 (Notification settings, Share, Delete Account)
// ==========================================================================

function openSettingsModal() {
  // Pre-populate current preferences from localStorage
  const prefs = _loadNotifPrefs();
  const dailyEl = document.getElementById('settingsDailySummaryTime');
  const pushEl  = document.getElementById('settingsEnablePush');
  const emailEl = document.getElementById('settingsEnableEmail');
  const toneEl  = document.getElementById('settingsNotifTone');
  if (dailyEl) dailyEl.value   = prefs.dailySummaryTime || '08:00';
  if (pushEl)  pushEl.checked  = prefs.enablePush  !== false;
  if (emailEl) emailEl.checked = prefs.enableEmail !== false;
  if (toneEl)  toneEl.value    = prefs.notifTone   || 'chime';
  _settingsNotifTimes = prefs.notifTimes && prefs.notifTimes.length ? [...prefs.notifTimes] : [prefs.dailySummaryTime || '08:00'];
  _renderSettingsNotifTimes();
  // Show current known version in the update section
  const verEl = document.getElementById('appVersionDisplay');
  if (verEl) verEl.textContent = _knownAppVersion ? _knownAppVersion.slice(-8) : 'checking...';
  openModal('settingsModal');
}

function _loadNotifPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem('notifPrefs') || '{}');
    // Spread defaults so enablePush/notifTone are always truthy even on first load
    return { enablePush: true, notifTone: 'chime', notifTimes: [], ...saved };
  } catch {
    return { enablePush: true, notifTone: 'chime', notifTimes: [] };
  }
}

async function saveNotificationSettings() {
  const prefs = {
    dailySummaryTime: (_settingsNotifTimes[0] || document.getElementById('settingsDailySummaryTime')?.value || '08:00'),
    notifTimes:       [..._settingsNotifTimes],
    enablePush:       document.getElementById('settingsEnablePush')?.checked ?? true,
    enableEmail:      document.getElementById('settingsEnableEmail')?.checked ?? true,
    notifTone:        document.getElementById('settingsNotifTone')?.value || 'chime',
  };
  localStorage.setItem('notifPrefs', JSON.stringify(prefs));
  _startFrequentNotifyInterval();
  _startClockNotifier();
  try {
    await apiPatch('/api/users/me/notification-prefs', prefs);
  } catch (_) { /* best-effort */ }
  toast('Notification preferences saved \u2705', 'success');
}

let _settingsNotifTimes = [];
function _renderSettingsNotifTimes() {
  const listEl = document.getElementById('settingsNotifTimesList');
  if (!listEl) return;
  if (!_settingsNotifTimes.length) {
    listEl.innerHTML = '<span style="font-size:0.78rem;color:var(--text-muted)">No times set \u2014 click "+ Add Time"</span>';
    return;
  }
  listEl.innerHTML = _settingsNotifTimes.map((t, i) => {
    return '<div class="notif-time-row"><input type="time" value="' + t + '" oninput="_settingsNotifTimes[' + i + ']=this.value"/><button class="btn-ghost btn-sm" style="color:#ef4444" onclick="removeSettingsNotifTime(' + i + ')">\u2715</button></div>';
  }).join('');
}
function addSettingsNotifTime() {
  _settingsNotifTimes.push('09:00');
  _renderSettingsNotifTimes();
}
function removeSettingsNotifTime(i) {
  _settingsNotifTimes.splice(i, 1);
  _renderSettingsNotifTimes();
}

// ==========================================================================
// CLOCK-BASED ALARM & SCHEDULED NOTIFICATION CHECKER
// ==========================================================================
let _clockNotifTimer = null;
let _notifiedTimeKeys = {}; // prevent double-firing per HH:MM per day

function _startClockNotifier() {
  if (_clockNotifTimer) clearInterval(_clockNotifTimer);
  _checkClockNotifications(); // run immediately
  _clockNotifTimer = setInterval(_checkClockNotifications, 30000); // every 30s
}

async function _checkClockNotifications() {
  const prefs = _loadNotifPrefs();
  if (!prefs.enablePush) return;
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;

  const now  = new Date();
  const HH   = String(now.getHours()).padStart(2, '0');
  const MM   = String(now.getMinutes()).padStart(2, '0');
  const hhmm = `${HH}:${MM}`;
  const today = now.toDateString();

  // --- 1. Fire task alarms ---
  if (allTasks && allTasks.length) {
    for (const task of allTasks) {
      if (!task.alarmTime || task.alarmFired) continue;
      const alarmDt = new Date(task.alarmTime);
      if (now >= alarmDt) {
        playNotificationTone(prefs.notifTone || 'chime');
        try {
          new Notification('⏰ Task Alarm: ' + task.title, {
            body: (task.description || 'Your task alarm is ringing!').slice(0, 100),
            icon: '/assets/todo.icon'
          });
        } catch (_) {}
        task.alarmFired = true; // optimistic local update
        try { await apiPatch(`/api/tasks/${task.id}/alarm-fired`, {}); } catch (_) {}
      }
    }
  }

  // --- 2. Fire scheduled daily notification times ---
  const notifTimes = prefs.notifTimes || (prefs.dailySummaryTime ? [prefs.dailySummaryTime] : []);
  for (const t of notifTimes) {
    const key = `${today}|${t}`;
    if (t === hhmm && !_notifiedTimeKeys[key]) {
      _notifiedTimeKeys[key] = true;
      playNotificationTone(prefs.notifTone || 'chime');
      const pending = allTasks.filter(tk => tk.status === 'PENDING' || tk.status === 'IN_PROGRESS');
      try {
        new Notification('📋 Daily Task Reminder', {
          body: pending.length
            ? `You have ${pending.length} pending task${pending.length > 1 ? 's' : ''}. Stay on track! 🔥`
            : 'All caught up! Great work today! 🎉',
          icon: '/assets/todo.icon'
        });
      } catch (_) {}
    }
  }

  // Purge old keys (only keep today)
  Object.keys(_notifiedTimeKeys).forEach(k => { if (!k.startsWith(today)) delete _notifiedTimeKeys[k]; });
}

// ==========================================================================
// NOTIFICATION TONE PLAYER (Web Audio API)
// ==========================================================================
function playNotificationTone(tone) {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const play = (freq, type, start, duration, gain) => {
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();
      osc.connect(gainNode); gainNode.connect(ctx.destination);
      osc.type = type; osc.frequency.value = freq;
      gainNode.gain.setValueAtTime(gain, ctx.currentTime + start);
      gainNode.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + start + duration);
      osc.start(ctx.currentTime + start); osc.stop(ctx.currentTime + start + duration);
    };
    switch (tone || 'chime') {
      case 'chime':
        play(523, 'sine', 0,    0.35, 0.4);
        play(659, 'sine', 0.18, 0.35, 0.35);
        play(784, 'sine', 0.36, 0.45, 0.3);
        break;
      case 'bell':
        play(880, 'sine', 0, 1.0, 0.5);
        play(440, 'sine', 0, 1.0, 0.2);
        break;
      case 'pop':
        play(900, 'sine', 0, 0.08, 0.6);
        play(600, 'sine', 0.06, 0.12, 0.3);
        break;
      case 'alert':
        play(880, 'square', 0,    0.12, 0.3);
        play(880, 'square', 0.16, 0.12, 0.3);
        play(880, 'square', 0.32, 0.18, 0.3);
        break;
      case 'fanfare':
        play(523, 'triangle', 0,    0.2, 0.4);
        play(659, 'triangle', 0.15, 0.2, 0.4);
        play(784, 'triangle', 0.3,  0.2, 0.4);
        play(1047,'triangle', 0.45, 0.4, 0.5);
        break;
      case 'none': default: break;
    }
    setTimeout(() => { try { ctx.close(); } catch(_){} }, 2000);
  } catch(e) { /* AudioContext not supported */ }
}
function previewNotifTone() {
  const tone = document.getElementById('settingsNotifTone')?.value || 'chime';
  playNotificationTone(tone);
}

// ==========================================================================
// SHARE WITH FRIENDS — Issue #5 (Web Share API + Referral Link)
// ==========================================================================

async function shareApp() {
  const shareUrl  = window.location.origin;
  const shareText = 'Check out SMART TODO LIST — AI-powered tasks, goals, fitness & more!';
  if (navigator.share) {
    try {
      await navigator.share({ title: 'SMART TODO LIST', text: shareText, url: shareUrl });
      toast('Shared! 🎉', 'success');
    } catch (err) {
      if (err.name !== 'AbortError') copyReferralLink();
    }
  } else {
    copyReferralLink();
  }
}

function copyReferralLink() {
  const userId  = localStorage.getItem('userId') || '';
  const base    = window.location.origin;
  const link    = userId ? `${base}/register.html?ref=${userId}` : `${base}/register.html`;
  const boxEl   = document.getElementById('referralLinkBox');
  const textEl  = document.getElementById('referralLinkText');
  if (textEl) textEl.textContent = link;
  if (boxEl)  boxEl.classList.remove('hidden');
  navigator.clipboard.writeText(link)
    .then(() => toast('Invite link copied! 📋', 'success'))
    .catch(() => toast('Link: ' + link));
}

// ==========================================================================
// DELETE ACCOUNT — Issue #2
// ==========================================================================

function openDeleteAccountModal() {
  // close settings first
  document.getElementById('settingsModal')?.classList.add('hidden');
  document.getElementById('deleteAccountPassword').value = '';
  document.getElementById('deleteAccountPhrase').value   = '';
  openModal('deleteAccountModal');
}

async function confirmDeleteAccount() {
  const password = document.getElementById('deleteAccountPassword')?.value || '';
  const phrase   = document.getElementById('deleteAccountPhrase')?.value?.trim() || '';
  const btn      = document.getElementById('confirmDeleteAccountBtn');

  if (!password) { toast('Please enter your password.', 'error'); return; }
  if (phrase !== 'DELETE MY ACCOUNT') {
    toast("Type exactly: DELETE MY ACCOUNT", 'error');
    return;
  }

  if (!confirm('⚠️ This PERMANENTLY deletes your account and all data.\nAre you absolutely sure?')) return;

  btn.disabled = true;
  btn.textContent = 'Deleting…';
  try {
    const token = localStorage.getItem('token');
    const res = await fetch('/api/users/me', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
      body: JSON.stringify({ password, confirmPhrase: phrase })
    });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.message || 'Deletion failed');
    toast('Account deleted. Goodbye! 👋', 'success');
    setTimeout(() => { localStorage.clear(); window.location.href = 'register.html'; }, 1800);
  } catch (err) {
    toast(err.message || 'Failed to delete account.', 'error');
    btn.disabled = false;
    btn.textContent = 'Delete Permanently';
  }
}

// ==========================================================================
// COMPLETED TASKS — Issue #10 (auto-separate section)
// ==========================================================================

// Patch renderTasks to split active vs completed
const _originalRenderTasks = renderTasks;
function renderTasks(tasks) {
  const doneTasks   = tasks.filter(t => t.status === 'DONE' || t.status === 'COMPLETED');
  const activeTasks = tasks.filter(t => t.status !== 'DONE' && t.status !== 'COMPLETED');

  // Render active tasks normally in the existing container
  const el = document.getElementById('taskList');
  if (!tasks.length) {
    const msgs = { today: 'No tasks for today. Create one or switch to \u201cAll\u201d.', daily: 'No daily recurring tasks yet.', all: 'No tasks yet. Create your first one!' };
    el.innerHTML = `<p class="loading">${msgs[_taskViewMode] || 'No tasks found.'}</p>`;
    return;
  }

  // Group active by section
  const groups = {};
  activeTasks.forEach(t => {
    const sec = (t.section && t.section.trim()) ? t.section.trim() : 'General';
    if (!groups[sec]) groups[sec] = [];
    groups[sec].push(t);
  });

  Object.values(groups).forEach(arr => arr.sort((a, b) => {
    const pa = PRIORITY_ORDER[a.priority] ?? 4;
    const pb = PRIORITY_ORDER[b.priority] ?? 4;
    return pa !== pb ? pa - pb : (a.title || '').localeCompare(b.title || '');
  }));

  const sectionKeys = Object.keys(groups).sort((a, b) => {
    if (a === 'General') return 1;
    if (b === 'General') return -1;
    return a.localeCompare(b);
  });

  // Flat grid – section shown as chip inside each card
  const orderedActive = sectionKeys.flatMap(sec => groups[sec]);
  let html = activeTasks.length === 0
    ? '<p class="loading" style="color:var(--text-muted)">All tasks are completed! 🎉</p>'
    : '<div class="card-grid">' + orderedActive.map(t => renderTaskCard(t)).join('') + '</div>';

  // Completed section (collapsible)
  if (doneTasks.length) {
    const isOpen = localStorage.getItem('completedOpen') !== 'false';
    html += `
      <div class="completed-tasks-section">
        <div class="section-toggle-hd" onclick="toggleCompletedSection(this)">
          <span>${isOpen ? '▾' : '▸'}</span>
          <span>Completed</span>
          <span class="completed-count-badge">${doneTasks.length}</span>
        </div>
        <div id="completedTasksBody" style="display:${isOpen ? 'block' : 'none'}">
          <div class="card-grid">${doneTasks.map(t => renderTaskCard(t)).join('')}</div>
        </div>
      </div>`;
  }

  el.innerHTML = html;
}

function toggleCompletedSection(hd) {
  const body  = document.getElementById('completedTasksBody');
  const arrow = hd.querySelector('span:first-child');
  if (!body) return;
  const open = body.style.display !== 'none';
  body.style.display = open ? 'none' : 'block';
  if (arrow) arrow.textContent = open ? '▸' : '▾';
  localStorage.setItem('completedOpen', String(!open));
}

// ==========================================================================
// TASK CATEGORY DROPDOWN — Issue #12 (defaults + "Other" freeform)
// ==========================================================================

const TASK_CATEGORY_DEFAULTS = [
  'Work', 'Personal', 'Health & Fitness', 'Education', 'Finance',
  'Shopping', 'Home', 'Social', 'Creative', 'Travel'
];

function upgradeTaskCategoryInput() {
  const oldInput = document.getElementById('taskCategory');
  if (!oldInput || oldInput.tagName === 'SELECT') return; // already upgraded

  const parent  = oldInput.parentElement;
  const wrapper = document.createElement('div');
  wrapper.className = 'task-category-wrap';

  const select = document.createElement('select');
  select.id = 'taskCategorySelect';
  select.innerHTML =
    `<option value="">— Select Category —</option>` +
    TASK_CATEGORY_DEFAULTS.map(c => `<option value="${c}">${c}</option>`).join('') +
    `<option value="__OTHER__">Other…</option>`;

  const freeInput = document.createElement('input');
  freeInput.type        = 'text';
  freeInput.id          = 'taskCategory';         // keep original ID for form handler
  freeInput.placeholder = 'Enter custom category…';
  freeInput.className   = 'form-control';
  freeInput.id          = 'taskCategoryOtherInput';
  freeInput.style.cssText = 'display:none';

  select.addEventListener('change', () => {
    if (select.value === '__OTHER__') {
      freeInput.style.display = 'block';
      freeInput.focus();
    } else {
      freeInput.style.display = 'none';
      // Mirror value into freeInput so form handler still reads "taskCategory"
      freeInput.value = select.value;
    }
  });

  // Intercept form submission to resolve final category value
  document.getElementById('taskForm')?.addEventListener('submit', () => {
    if (select.value !== '__OTHER__') {
      freeInput.value = select.value || '';
    }
    // rename freeInput to "taskCategory" for the existing form handler
    freeInput.id = 'taskCategory';
    select.id    = 'taskCategorySelect_hidden';
  }, { once: false });

  wrapper.appendChild(select);
  wrapper.appendChild(freeInput);
  parent.replaceChild(wrapper, oldInput);
}

// Sync category select when editing an existing task
function syncTaskCategorySelect(categoryValue) {
  const sel = document.getElementById('taskCategorySelect');
  if (!sel) return;
  const match = TASK_CATEGORY_DEFAULTS.includes(categoryValue);
  if (match) {
    sel.value = categoryValue;
    const fi = document.getElementById('taskCategoryOtherInput') || document.getElementById('taskCategory');
    fi.style.display = 'none';
    fi.value = categoryValue;
  } else if (categoryValue) {
    sel.value = '__OTHER__';
    const fi = document.getElementById('taskCategoryOtherInput') || document.getElementById('taskCategory');
    fi.style.display = 'block';
    fi.value = categoryValue;
  } else {
    sel.value = '';
  }
}

// Initialize on DOM ready
document.addEventListener('DOMContentLoaded', () => {
  upgradeTaskCategoryInput();
});

// ==========================================================================
// IMPROVED COLLAB MESSAGE RENDERING — Issue #7 & #12
// ==========================================================================

function renderCollabMessages(messages, currentUserId, containerEl) {
  if (!containerEl) return;
  if (!messages || !messages.length) {
    containerEl.innerHTML = `
      <div class="dm-empty">
        <div class="dm-empty-icon">👋</div>
        <p class="dm-empty-text">No messages yet</p>
        <p class="dm-empty-hint">Say hi and start the conversation!</p>
      </div>`;
    return;
  }

  let lastSenderId = null;
  let lastDate     = null;

  containerEl.innerHTML = messages.map(m => {
    const isMe    = m.senderId === currentUserId;
    const displayName = m.senderName && !/^[0-9a-f]{20,}$/i.test(m.senderName)
      ? m.senderName
      : (!isMe ? (currentPeerName || 'User') : 'Me');
    const initials= (displayName.trim().charAt(0)).toUpperCase();
    const showAvatar = m.senderId !== lastSenderId && !isMe;
    lastSenderId  = m.senderId;

    // Parse timestamp
    let displayTime = '';
    let msgDate     = '';
    if (m.createdAt) {
      let d;
      if (Array.isArray(m.createdAt)) {
        d = new Date(m.createdAt[0], m.createdAt[1]-1, m.createdAt[2], m.createdAt[3]||0, m.createdAt[4]||0);
      } else {
        d = new Date(String(m.createdAt).replace(/(\.\d{3})\d+/,'$1'));
      }
      displayTime = d.toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' });
      msgDate     = d.toLocaleDateString();
    }

    // Date separator
    let separator = '';
    if (msgDate && msgDate !== lastDate) {
      lastDate  = msgDate;
      const now = new Date().toLocaleDateString();
      const yesterday = new Date(Date.now()-86400000).toLocaleDateString();
      const label = msgDate === now ? 'Today' : msgDate === yesterday ? 'Yesterday' : msgDate;
      separator = `<div class="dm-date-sep"><span>${label}</span></div>`;
    }

    return `${separator}
      <div class="dm-msg-row ${isMe ? 'me' : 'them'}">
        ${!isMe ? `<div class="dm-msg-avatar ${showAvatar ? '' : 'invisible'}">${esc(initials)}</div>` : ''}
        <div class="dm-msg-group">
          ${showAvatar && !isMe ? `<div class="dm-msg-sender">${esc(displayName)}</div>` : ''}
          <div class="dm-bubble ${isMe ? 'sent' : 'recv'}">
            <span class="dm-bubble-text">${esc(m.content || '')}</span>
            <span class="dm-bubble-time">${displayTime}</span>
          </div>
        </div>
      </div>`;
  }).join('');
  containerEl.scrollTop = containerEl.scrollHeight;
}

// ==========================================================================
// PWA INSTALL BANNER FIX — Issue #4
// ==========================================================================
// The banner is already correctly hidden when standalone. Additionally check
// localStorage so if user dismissed it previously, never show again.
(function patchInstallBanner() {
  const dismissed = localStorage.getItem('pwaInstallDismissed') === 'true';
  if (dismissed || _isStandalone) {
    const btn = document.getElementById('installBtn');
    if (btn) btn.classList.add('hidden');
  }

  // Also listen for install prompt dismissal by user
  const origInstallClick = document.getElementById('installBtn');
  if (origInstallClick) {
    origInstallClick.addEventListener('click', async function handler() {
      if (!_deferredInstallPrompt) return;
      _deferredInstallPrompt.prompt();
      const { outcome } = await _deferredInstallPrompt.userChoice;
      if (outcome === 'dismissed') {
        localStorage.setItem('pwaInstallDismissed', 'true');
        origInstallClick.classList.add('hidden');
      }
      _deferredInstallPrompt = null;
    }, { once: true }); // replace original listener
  }
})();
