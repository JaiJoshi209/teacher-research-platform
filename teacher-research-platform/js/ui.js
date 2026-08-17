/**
 * ui.js — shared UI primitives used across every feature module:
 * toasts, modal dialogs, confirm dialogs, and small formatting helpers.
 */

const UI = (() => {

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function toast(message, type = 'info') {
    const stack = document.getElementById('toastStack');
    const el = document.createElement('div');
    el.className = `toast toast-${type}`;
    el.innerHTML = `<span>${escapeHtml(message)}</span>`;
    stack.appendChild(el);
    setTimeout(() => {
      el.style.transition = 'opacity .2s ease, transform .2s ease';
      el.style.opacity = '0';
      el.style.transform = 'translateX(16px)';
      setTimeout(() => el.remove(), 220);
    }, 3200);
  }

  function openModal(html, opts = {}) {
    document.querySelectorAll('.modal-overlay').forEach(el => el.remove());
    const root = document.getElementById('modalRoot');
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `<div class="modal ${opts.wide ? 'modal-wide' : ''}">${html}</div>`;
    root.appendChild(overlay);
    overlay.addEventListener('mousedown', (e) => {
      if (e.target === overlay && opts.dismissable !== false) closeModal(overlay);
    });
    document.addEventListener('keydown', function escHandler(e) {
      if (e.key === 'Escape') { closeModal(overlay); document.removeEventListener('keydown', escHandler); }
    });
    return overlay;
  }

  function closeModal(overlayEl) {
    const overlay = overlayEl || document.querySelector('.modal-overlay:last-child');
    if (overlay) overlay.remove();
  }

  function confirmDialog({ title, message, confirmText = 'Confirm', danger = true, onConfirm }) {
    const overlay = openModal(`
      <div class="modal-head"><h3>${escapeHtml(title)}</h3></div>
      <div class="modal-body"><p style="font-size:13.5px;color:var(--text-600);line-height:1.6;">${escapeHtml(message)}</p></div>
      <div class="modal-foot">
        <button class="btn btn-outline" data-act="cancel">Cancel</button>
        <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-act="confirm">${escapeHtml(confirmText)}</button>
      </div>
    `);
    overlay.querySelector('[data-act="cancel"]').onclick = () => closeModal(overlay);
    overlay.querySelector('[data-act="confirm"]').onclick = () => { closeModal(overlay); onConfirm && onConfirm(); };
  }

  function fmtDate(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    return d.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' }) +
      ' · ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  }

  function fmtPct(n) {
    if (n === null || n === undefined || isNaN(n)) return '—';
    return Math.round(n) + '%';
  }

  const CATEGORY_META = {
    Knowledge: { cls: 'knowledge' },
    Attitude: { cls: 'attitude' },
    Perspective: { cls: 'perspective' },
    Confidence: { cls: 'confidence' },
    'Teaching Practice': { cls: 'practice' },
    Custom: { cls: 'custom' }
  };
  function catClass(cat) { return (CATEGORY_META[cat] || CATEGORY_META.Custom).cls; }

  function badge(text, kind) {
    return `<span class="badge badge-${kind}">${escapeHtml(text)}</span>`;
  }

  function debounce(fn, ms = 250) {
    let t;
    return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
  }

  function emptyState(iconSvg, title, sub, actionHtml = '') {
    return `<div class="empty-state">
      <div class="es-icon">${iconSvg}</div>
      <h4>${escapeHtml(title)}</h4>
      <p>${escapeHtml(sub)}</p>
      ${actionHtml}
    </div>`;
  }

  const ICONS = {
    inbox: '<svg viewBox="0 0 24 24" fill="none" width="48" height="48"><path d="M4 12h4l2 3h4l2-3h4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 12l1.5-6.5A2 2 0 017.4 4h9.2a2 2 0 011.9 1.5L20 12v6a2 2 0 01-2 2H6a2 2 0 01-2-2v-6z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };

  return { escapeHtml, toast, openModal, closeModal, confirmDialog, fmtDate, fmtPct, catClass, badge, debounce, emptyState, ICONS };
})();
