/* ═══════════ UI HELPERS ═══════════ */
const UI = (() => {
  function showView(viewId) {
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    const view = document.getElementById(viewId);
    if (view) view.classList.add('active');
  }

  function showToast(text, duration = 3500) {
    const toast = document.getElementById('connected-toast');
    const toastText = toast.querySelector('.toast-text');
    toastText.textContent = text;
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), duration);
  }

  function animateCounter(el, target) {
    const current = parseInt(el.textContent) || 0;
    if (current === target) return;
    const diff = target - current;
    const steps = Math.min(Math.abs(diff), 30);
    const increment = diff / steps;
    let step = 0;
    const interval = setInterval(() => {
      step++;
      el.textContent = Math.round(current + increment * step).toLocaleString() + '+';
      if (step >= steps) {
        el.textContent = target.toLocaleString() + '+';
        clearInterval(interval);
      }
    }, 30);
  }

  function showTyping(containerId) {
    const el = document.getElementById(containerId);
    if (el) el.classList.add('visible');
  }

  function hideTyping(containerId) {
    const el = document.getElementById(containerId);
    if (el) el.classList.remove('visible');
  }

  function showModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) modal.classList.add('show');
  }

  function hideModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) modal.classList.remove('show');
  }

  function setConnectionStatus(statusElId, connected) {
    const el = document.getElementById(statusElId);
    if (!el) return;
    const dot = el.querySelector('.status-dot');
    const text = el.querySelector('.status-text');
    if (connected) {
      dot.className = 'status-dot connected';
      text.textContent = 'Connected';
    } else {
      dot.className = 'status-dot disconnected';
      text.textContent = 'Disconnected';
    }
  }

  // ── Video searching overlay ──
  function showVideoSearching() {
    const overlay = document.getElementById('video-searching-overlay');
    const placeholder = document.getElementById('remote-placeholder');
    if (overlay) overlay.classList.add('active');
    if (placeholder) placeholder.classList.add('hidden');
  }

  function hideVideoSearching() {
    const overlay = document.getElementById('video-searching-overlay');
    if (overlay) overlay.classList.remove('active');
  }

  // ── Theme Toggle ──
  function initTheme() {
    const saved = localStorage.getItem('omegle4u-theme') || 'dark';
    document.documentElement.setAttribute('data-theme', saved);
  }

  function toggleTheme() {
    const html = document.documentElement;
    const current = html.getAttribute('data-theme');
    const next = current === 'dark' ? 'light' : 'dark';
    html.setAttribute('data-theme', next);
    localStorage.setItem('omegle4u-theme', next);
  }

  // Init theme on load
  initTheme();

  return {
    showView, showToast, animateCounter, showTyping, hideTyping,
    showModal, hideModal, setConnectionStatus,
    showVideoSearching, hideVideoSearching, toggleTheme
  };
})();
