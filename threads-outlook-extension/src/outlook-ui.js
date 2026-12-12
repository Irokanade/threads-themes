(() => {
  'use strict';

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // Replace innerHTML only when the markup actually changed. Every scrape
  // (each Threads DOM mutation / SPA navigation) used to rebuild the list,
  // folders and ribbon, which drops hover state and causes visible flashing.
  function setHtml(el, html) {
    if (el.__toHtml === html) return false;
    el.__toHtml = html;
    el.innerHTML = html;
    return true;
  }

  // Minimal keyed reconciler. blocks: [{ key, html }], each html = one root element.
  // Unchanged blocks keep their DOM node; changed ones are swapped individually.
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // Ctrl / ⌘ + Enter submits a textarea (not mid-IME composition).
  function bindSubmitShortcut(el, submit) {
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.isComposing) {
        e.preventDefault();
        submit();
      }
    });
  }

  function setSendButtonBusy(btn, busy) {
    if (!btn) return;
    btn.disabled = busy;
    const label = btn.querySelector('span');
    if (label) label.textContent = busy ? '傳送中…' : '傳送';
  }

  function patchKeyedChildren(container, blocks) {
    container.__toHtml = null; // invalidate setHtml cache for this container
    const existing = new Map();
    for (const el of Array.from(container.children)) {
      const k = el.dataset?.toKey;
      if (k && !existing.has(k)) existing.set(k, el);
      else el.remove();
    }

    const build = (key, html) => {
      const tpl = document.createElement('template');
      tpl.innerHTML = html.trim();
      const el = tpl.content.firstElementChild;
      if (el) {
        el.dataset.toKey = key;
        el.__toHtml = html;
      }
      return el;
    };

    let cursor = container.firstElementChild;
    for (const { key, html } of blocks) {
      let el = existing.get(key);
      if (el) {
        existing.delete(key);
        if (el.__toHtml !== html) {
          // Content changed (selected / read / like count…): swap in place.
          const fresh = build(key, html);
          if (!fresh) continue;
          el.replaceWith(fresh);
          if (cursor === el) cursor = fresh;
          el = fresh;
        }
      } else {
        el = build(key, html);
        if (!el) continue;
      }
      if (el === cursor) {
        cursor = cursor.nextElementSibling;
      } else {
        container.insertBefore(el, cursor);
      }
    }
    // Nodes no longer in the list (deleted / filtered out).
    for (const el of existing.values()) el.remove();
  }

  function linkifyText(text) {
    const escaped = escapeHtml(text);
    return escaped.replace(
      /(https?:\/\/[^\s<]+)/g,
      '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>'
    );
  }

  function formatVideoTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const total = Math.floor(sec);
    const m = Math.floor(total / 60);
    const s = String(total % 60).padStart(2, '0');
    return `${m}:${s}`;
  }

  const ICONS = {
    hamburger: `<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M2 3.5h12v1.2H2V3.5zm0 4h12v1.2H2V7.5zm0 4h12v1.2H2v-1.2z"/></svg>`,
    search: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="7" cy="7" r="4.8"/><path d="M10.8 10.8L14 14"/></svg>`,
    mailRail: `<svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor"><path d="M2.5 5A1.5 1.5 0 0 1 4 3.5h12A1.5 1.5 0 0 1 17.5 5v10a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 15V5zm1.5.2v.4l6 4.1 6-4.1v-.4H4zm12 2.2l-5.6 3.8a.7.7 0 0 1-.8 0L4 7.4V15h12V7.4z"/></svg>`,
    calendarRail: `<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="#4da3ff" stroke-width="1.4"><rect x="3" y="4" width="14" height="13" rx="2"/><path d="M3 8h14M6.5 2.5v3M13.5 2.5v3"/><circle cx="7" cy="11.5" r="0.9" fill="#4da3ff"/><circle cx="10" cy="11.5" r="0.9" fill="#4da3ff"/><circle cx="13" cy="11.5" r="0.9" fill="#4da3ff"/></svg>`,
    copilot: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><defs><linearGradient id="cp1" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#33c5ff"/><stop offset="50%" stop-color="#6b69ff"/><stop offset="100%" stop-color="#f25092"/></linearGradient><linearGradient id="cp2" x1="0" y1="1" x2="1" y2="0"><stop offset="0%" stop-color="#22c55e"/><stop offset="50%" stop-color="#38bdf8"/><stop offset="100%" stop-color="#facc15"/></linearGradient></defs><path d="M6.5 8.2C7.4 5.6 9.5 4.5 12 4.5s4.6 1.1 5.5 3.7l1.8 5.2c.6 1.7-.4 3.6-2.1 4.1l-3.1.9c-1.4.4-2.8.4-4.2 0l-3.1-.9c-1.7-.5-2.7-2.4-2.1-4.1l1.8-5.2z" fill="url(#cp1)"/><path d="M8.5 10.5c0-1.9 1.6-3.5 3.5-3.5s3.5 1.6 3.5 3.5v2.2c0 1.4-1.1 2.5-2.5 2.5h-2c-1.4 0-2.5-1.1-2.5-2.5v-2.2z" fill="#182032"/><rect x="9.6" y="10.2" width="1.5" height="3.2" rx="0.75" fill="url(#cp2)"/><rect x="12.9" y="10.2" width="1.5" height="3.2" rx="0.75" fill="url(#cp2)"/></svg>`,
    peopleRail: `<svg width="20" height="20" viewBox="0 0 20 20" fill="#4da3ff"><circle cx="8" cy="7" r="2.7"/><path d="M3.2 15.2c0-2.4 2.1-4 4.8-4s4.8 1.6 4.8 4v.8H3.2v-.8z"/><circle cx="14.2" cy="8.2" r="2" opacity="0.75"/><path d="M13.6 11.4c1.9.2 3.4 1.4 3.4 3.4v1.2h-3.1v-1.2c0-1.3-.4-2.5-1.2-3.4h.9z" opacity="0.75"/></svg>`,
    todoRail: `<svg width="20" height="20" viewBox="0 0 20 20" fill="none"><path d="M3.5 10.5l4.2 4.2 8.8-9.2" stroke="#36a3ff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    notesRail: `<svg width="19" height="19" viewBox="0 0 20 20" fill="#4da3ff"><rect x="4" y="3" width="12" height="14" rx="2" opacity="0.88"/><path d="M7 7h6M7 10.5h6M7 14h4" stroke="#101824" stroke-width="1.4" stroke-linecap="round"/></svg>`,
    cloudRail: `<svg width="20" height="20" viewBox="0 0 20 20" fill="#37a6f8"><path d="M6.4 15.2h8.2a3.1 3.1 0 0 0 .6-6.1 4.4 4.4 0 0 0-8.4-1.2A3.6 3.6 0 0 0 6.4 15.2z"/></svg>`,
    appsRail: `<svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor"><rect x="2" y="2" width="3.5" height="3.5" rx="0.8"/><rect x="7.2" y="2" width="3.5" height="3.5" rx="0.8"/><rect x="12.5" y="2" width="3.5" height="3.5" rx="0.8"/><rect x="2" y="7.2" width="3.5" height="3.5" rx="0.8"/><rect x="7.2" y="7.2" width="3.5" height="3.5" rx="0.8"/><rect x="12.5" y="7.2" width="3.5" height="3.5" rx="0.8"/><rect x="2" y="12.5" width="3.5" height="3.5" rx="0.8"/><rect x="7.2" y="12.5" width="3.5" height="3.5" rx="0.8"/><rect x="12.5" y="12.5" width="3.5" height="3.5" rx="0.8"/></svg>`,
    compose: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M11.8 2.2l2 2-7.4 7.4-2.6.6.6-2.6 7.4-7.4z"/><path d="M2.5 13.5h11" stroke-linecap="round"/></svg>`,
    caretDown: `<svg width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2.5 4.2L6 7.8l3.5-3.6"/></svg>`,
    caretRight: `<svg width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4.2 2.5L7.8 6l-3.6 3.5"/></svg>`,
    trash: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M2.8 4.2h10.4M6 4.2V2.8h4v1.4M4.3 4.2l.6 9h6.2l.6-9M6.8 6.8v4.2M9.2 6.8v4.2"/></svg>`,
    archive: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="#6ccb5f" stroke-width="1.3"><rect x="2" y="3" width="12" height="3" rx="0.8"/><path d="M3.2 6v7.2h9.6V6M6.4 9h3.2"/></svg>`,
    sweep: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M12.5 2.5l-5 5M4 9.5l2.5-2.5 3 3L7 12.5 4 9.5zM2.5 13.5h7"/></svg>`,
    reply: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="#a68bf5" stroke-width="1.4"><path d="M6.5 4L2.5 7.5 6.5 11M3 7.5h6.5a4 4 0 0 1 4 4v1"/></svg>`,
    forward: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="#4da3ff" stroke-width="1.4"><path d="M9.5 4l4 3.5-4 3.5M13 7.5H6.5a4 4 0 0 0-4 4v1"/></svg>`,
    bolt: `<svg width="15" height="15" viewBox="0 0 16 16" fill="#f7c948"><path d="M9.2 1.5L3.8 8.8h3.8L6.8 14.5l5.4-7.3H8.4l.8-5.7z"/></svg>`,
    markRead: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><rect x="2" y="3.5" width="12" height="9" rx="1.2"/><path d="M2.5 4.2l5.5 4 5.5-4"/></svg>`,
    flag: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="#e56b6f" stroke-width="1.35"><path d="M3.5 2.5v11M3.5 3h8.5l-1.8 2.8 1.8 2.8H3.5"/></svg>`,
    flagFilled: `<svg width="14" height="14" viewBox="0 0 16 16" fill="#e56b6f"><path d="M3.5 2.5v11M3.5 3h8.5l-1.8 2.8 1.8 2.8H3.5"/></svg>`,
    inbox: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><rect x="2" y="3" width="12" height="10" rx="1.5"/><path d="M2 9h3.4l1.2 1.8h2.8L10.6 9H14"/></svg>`,
    sent: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M2.2 3l11.6 5-11.6 5 2.2-5-2.2-5zM4.4 8h4.5"/></svg>`,
    draft: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M11.2 2.6l2.2 2.2-6.8 6.8-2.8.6.6-2.8 6.8-6.8z"/><path d="M2.5 13.5h11"/></svg>`,
    folder: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M2 4.2A1.2 1.2 0 0 1 3.2 3h3.2l1.4 1.5h5A1.2 1.2 0 0 1 14 5.7v6.6a1.2 1.2 0 0 1-1.2 1.2H3.2A1.2 1.2 0 0 1 2 12.3V4.2z"/></svg>`,
    folderPink: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="#d45b9d" stroke-width="1.35"><path d="M2 4.2A1.2 1.2 0 0 1 3.2 3h3.2l1.4 1.5h5A1.2 1.2 0 0 1 14 5.7v6.6a1.2 1.2 0 0 1-1.2 1.2H3.2A1.2 1.2 0 0 1 2 12.3V4.2z"/></svg>`,
    star: `<svg width="14" height="14" viewBox="0 0 16 16" fill="#c8c8c8"><path d="M8 1.6l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.4l-3.8 2 .7-4.3-3.1-3 4.3-.6L8 1.6z"/></svg>`,
    clip: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35"><path d="M11.8 4.8L6.2 10.4a1.8 1.8 0 0 1-2.5-2.5l6.2-6.2a3 3 0 0 1 4.2 4.2l-6.4 6.4a4.2 4.2 0 0 1-5.9-5.9l5.5-5.5"/></svg>`,
    smile: `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><circle cx="8" cy="8" r="6"/><circle cx="6" cy="6.6" r="0.7" fill="currentColor"/><circle cx="10" cy="6.6" r="0.7" fill="currentColor"/><path d="M5.4 9.7c.7 1.1 1.6 1.6 2.6 1.6s1.9-.5 2.6-1.6" stroke-linecap="round"/></svg>`,
    info: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35"><circle cx="8" cy="8" r="6.2"/><path d="M8 7.2v3.6M8 5v.4" stroke-linecap="round"/></svg>`,
    summary: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><rect x="2.5" y="2.5" width="11" height="11" rx="1.5"/><path d="M5 6h6M5 8.5h6M5 11h3.8"/></svg>`,
    filter: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M2.5 4h11M4.5 8h7M6.5 12h3" stroke-linecap="round"/></svg>`,
    sort: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M5 3v10M5 13l-2.2-2.2M5 13l2.2-2.2M11 13V3M11 3L8.8 5.2M11 3l2.2 2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    refresh: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M13 8a5 5 0 1 1-1.4-3.5M13 2.8v2.7h-2.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    external: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M9.5 2.5h4v4M13.5 2.5L7 9M6.5 3.5H3.5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-3" stroke-linecap="round"/></svg>`,
    close: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 4l8 8M12 4l-8 8" stroke-linecap="round"/></svg>`,
    play: `<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M4.2 2.8l9.2 5.2-9.2 5.2V2.8z"/></svg>`,
    pause: `<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><rect x="3.5" y="2.8" width="3.2" height="10.4" rx="0.8"/><rect x="9.3" y="2.8" width="3.2" height="10.4" rx="0.8"/></svg>`,
    volumeOn: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 6h2.8l3.4-2.8v9.6L5.3 10H2.5V6z" fill="currentColor" stroke="none"/><path d="M11 5.6a3.5 3.5 0 0 1 0 4.8M12.8 3.8a6 6 0 0 1 0 8.4"/></svg>`,
    volumeOff: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 6h2.8l3.4-2.8v9.6L5.3 10H2.5V6z" fill="currentColor" stroke="none"/><path d="M11 6l3.4 4M14.4 6L11 10"/></svg>`,
    fullscreen: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10"/></svg>`
  };

  // ---- Gmail theme icons (Material-style, 20px) ----
  const GM = {
    logo: `<svg width="34" height="26" viewBox="0 0 34 26"><path d="M2 6v16a2 2 0 0 0 2 2h5V11z" fill="#4285f4"/><path d="M25 24h5a2 2 0 0 0 2-2V6l-7 5z" fill="#34a853"/><path d="M25 4v7l7-5V5a3.2 3.2 0 0 0-5.1-2.6z" fill="#fbbc04"/><path d="M9 11V4l8 6 8-6v7l-8 6z" fill="#ea4335"/><path d="M2 5v1l7 5V4L7.1 2.4A3.2 3.2 0 0 0 2 5z" fill="#c5221f"/></svg>`,
    help: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M9.6 9.3a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.2-2.4 3.8"/><circle cx="12" cy="17.2" r=".6" fill="currentColor"/></svg>`,
    gear: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>`,
    sparkle: `<svg width="22" height="22" viewBox="0 0 24 24"><defs><linearGradient id="to-gm-spk" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4285f4"/><stop offset=".6" stop-color="#9b72cb"/><stop offset="1" stop-color="#d96570"/></linearGradient></defs><path d="M12 2c.6 5.2 4.8 9.4 10 10-5.2.6-9.4 4.8-10 10-.6-5.2-4.8-9.4-10-10 5.2-.6 9.4-4.8 10-10z" fill="url(#to-gm-spk)"/></svg>`,
    apps: `<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="5" r="2"/><circle cx="12" cy="5" r="2"/><circle cx="19" cy="5" r="2"/><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/><circle cx="5" cy="19" r="2"/><circle cx="12" cy="19" r="2"/><circle cx="19" cy="19" r="2"/></svg>`,
    tune: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 6h10M17 6h4M3 12h4M11 12h10M3 18h12M19 18h2"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/></svg>`,
    pencil: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>`,
    checkbox: `<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="2" y="2" width="14" height="14" rx="2"/></svg>`,
    star: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg>`,
    starOn: `<svg width="18" height="18" viewBox="0 0 24 24" fill="#f4b400" stroke="#f4b400" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg>`,
    important: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M4 6h11l5 6-5 6H4l4-6z"/></svg>`,
    refresh: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20 12a8 8 0 1 1-2.3-5.7L20 8.6"/><path d="M20 3v5.6h-5.6"/></svg>`,
    moreVert: `<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg>`,
    chevLeft: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M15 6l-6 6 6 6"/></svg>`,
    chevRight: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 6l6 6-6 6"/></svg>`,
    inbox: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 14h5l1.5 2.5h5L16 14h5"/></svg>`,
    clock: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>`,
    send: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M4 4l17 8-17 8 3-8z"/><path d="M7 12h14"/></svg>`,
    draft: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5"/></svg>`,
    trash: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>`,
    tag: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.3"/></svg>`,
    people: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="9" cy="8" r="3.2"/><path d="M3 19c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5"/><circle cx="17" cy="9" r="2.4"/><path d="M16.5 13.6c2.6.2 4.5 2 4.5 4.9"/></svg>`,
    info: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><circle cx="12" cy="7.6" r=".7" fill="currentColor"/></svg>`,
    caretDown: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M7 10l5 5 5-5"/></svg>`,
    plus: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 5v14M5 12h14"/></svg>`,
    labelDot: (color) => `<svg width="20" height="20" viewBox="0 0 24 24"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h11.2l5.3 7-5.3 7H4.5A1.5 1.5 0 0 1 3 17.5z" fill="${color}"/></svg>`,
    railCalendar: `<svg width="20" height="20" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="17" rx="2.5" fill="#1a73e8"/><rect x="5" y="8.5" width="14" height="10.5" rx="1" fill="#fff"/><text x="12" y="17.3" font-size="8" font-family="Arial" font-weight="700" text-anchor="middle" fill="#1a73e8">31</text></svg>`,
    railKeep: `<svg width="20" height="20" viewBox="0 0 24 24"><path d="M6 3h9l4 4v14H6z" fill="#fbbc04"/><path d="M15 3v4h4z" fill="#f29900"/><circle cx="12.5" cy="12" r="2.6" fill="#fff"/><rect x="11.4" y="14.6" width="2.2" height="2.2" fill="#fff"/></svg>`,
    railTasks: `<svg width="20" height="20" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="#1a73e8"/><path d="M8 12.2l2.6 2.6L16 9.4" fill="none" stroke="#fff" stroke-width="2.2"/></svg>`,
    railContacts: `<svg width="20" height="20" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4" fill="#1a73e8"/><path d="M4 20c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5z" fill="#4285f4"/></svg>`
  };

  class OutlookUI {
    constructor(settings) {
      this.settings = { ...settings };
      this.root = null;
      this.toastTimer = null;

      this.feedPosts = new Map();
      this.feedOrder = [];
      this.repliesByPostId = new Map();

      // Right-sidebar data from Threads, shown in their own folders.
      this.sidebarTrending = [];
      this.sidebarSuggested = [];
      this.selectedSideId = null;
      // When a trending topic is opened: show only posts loaded after that point.
      this.topicFilter = null; // { label, knownIds: Set }

      // Threads direct messages (/messages), shown in the 05_即時通訊 folder.
      this.dmConversations = [];
      this.dmThreadId = null; // conversation open on the Threads page
      this.dmThread = null;
      this.dmOpeningId = null; // clicked, Threads not there yet
      this.dmDrafts = new Map(); // threadId -> unsent reply text
      this.dmRevealed = new Set(); // `${threadId}:${messageKey}` with images unblurred
      this.dmReplyTo = null; // { threadId, key, name, preview }: the message being replied to
      this._pendingPostActions = new Set(); // `${type}:${postId}` clicks still being carried out
      this.dmSending = false;
      this._dmStickBottom = true;

      // 轉寄: sending a post to someone through Threads' share dialog.
      // { postId, query, note, recipients, selected: { username, displayName }, loading, sending }
      this.forward = null;
      this._fwdPoll = null;
      this._fwdSearchTimer = null;

      this.selectedPostId = null;
      this.bossSelectedId = 'boss-2';
      this.bossMode = false;
      this.folderCollapsed = false;
      this.activeFolder = 'inbox';
      this.activeRail = 'mail';
      this.filterMode = 'all';
      this.sortMode = 'default';
      this.searchQuery = '';
      this.authorFilter = '';

      this.readIds = new Set();
      this.flaggedIds = new Set();
      this.deletedIds = new Set();
      this.revealedMediaIds = new Set();
      this.summaryOpenIds = new Set();
      this.expandedRepliesIds = new Set();
      this.loadingMore = false;
      this.loadingRepliesId = null;
      this.navigatedDetailFromFeed = false;

      this.lightbox = null;
      this.helpOpen = false;
      this.dropdown = null;
      this.activeLiveVideo = null;

      this._lastScrollTrigger = 0;
      this._autoLoadMisses = 0;
      this._lastReadingFp = '';
      this._lastListFp = '';
      // Reading pane is rendered in two layers (main card / replies slot) so
      // streamed-in replies only patch the slot instead of rewriting the pane.
      this._lastMainFp = '';
      this._lastRepliesFp = '';
      // Auto-load of the native "顯示更多回覆" button, keyed by post id.
      this._autoMorePostId = null;
      this._autoMoreAttempts = 0;
      // Bounded retry state for threads that opened but scraped zero replies.
      this._emptyReplyRetries = null;
      this._boundKeydown = this.handleKeydown.bind(this);
      this._boundDocClick = this.handleDocClick.bind(this);
    }

    // Invalidate the two-layer fingerprints (called when leaving the mail view
    // so the next mail re-renders from scratch instead of patching a stale slot).
    _invalidateReadingLayers() {
      this._lastMainFp = '';
      this._lastRepliesFp = '';
    }

    mount() {
      if (this.root && document.contains(this.root)) return;
      const root = document.createElement('div');
      root.id = 'to-outlook-root';
      root.innerHTML = this.buildSkeletonHtml();
      document.body.appendChild(root);
      this.root = root;

      this.bindStaticEvents();
      document.addEventListener('keydown', this._boundKeydown, true);
      document.addEventListener('click', this._boundDocClick, true);
      this.renderAll();
    }

    unmount() {
      this.stopActiveLiveVideo();
      clearInterval(this._fwdPoll);
      clearTimeout(this._fwdSearchTimer);
      document.removeEventListener('keydown', this._boundKeydown, true);
      document.removeEventListener('click', this._boundDocClick, true);
      if (this.root) {
        this.root.remove();
        this.root = null;
      }
    }

    updateSettings(nextSettings) {
      this.settings = { ...this.settings, ...nextSettings };
      if (this.root) {
        this.renderAll();
      }
    }

    buildSkeletonHtml() {
      return `
        <header class="to-menubar">
          <div class="to-menubar-left">
            <button class="to-hamburger-btn" data-action="toggle-folders" title="展開/摺疊資料夾窗格">${ICONS.hamburger}</button>
            <div class="to-gm-brand to-gm-only">${GM.logo}<span>Gmail</span></div>
            <button class="to-menu-tab to-ol-only" data-action="menu-file">檔案</button>
            <button class="to-menu-tab active to-ol-only" data-action="menu-home">首頁</button>
            <button class="to-menu-tab to-ol-only" data-action="menu-view">檢視</button>
            <button class="to-menu-tab to-ol-only" data-action="menu-help">說明</button>
          </div>
          <div class="to-menubar-center">
            <div class="to-search-wrap">
              ${ICONS.search}
              <input class="to-search-input" type="text" placeholder="搜尋郵件、寄件者或主題..." />
              <button class="to-search-clear" data-action="clear-search" style="display:none" title="清除搜尋">✕</button>
              <button class="to-gm-search-tune to-gm-only" data-action="list-filter" data-has-dropdown="1" title="顯示搜尋選項">${GM.tune}</button>
            </div>
          </div>
          <div class="to-menubar-right">
            <span class="to-subtle-status to-ol-only" id="to-status-badge">已連線</span>
            <div class="to-gm-topicons to-gm-only">
              <button class="to-gm-iconbtn" data-action="menu-help" title="支援">${GM.help}</button>
              <button class="to-gm-iconbtn" data-action="menu-view" data-has-dropdown="1" title="設定">${GM.gear}</button>
              <button class="to-gm-iconbtn" data-action="boss-toggle" title="詢問 Gemini (Esc)">${GM.sparkle}</button>
              <button class="to-gm-iconbtn" data-action="menu-file" data-has-dropdown="1" title="Google 應用程式">${GM.apps}</button>
              <button class="to-gm-avatar" id="to-gm-avatar" data-action="rail-switch" data-rail="apps" data-has-dropdown="1" title="Google 帳戶">W</button>
            </div>
          </div>
        </header>

        <div class="to-shell">
          <nav class="to-app-rail" id="to-app-rail"></nav>
          <div class="to-main-area">
            <div class="to-ribbon-row" id="to-ribbon-row"></div>
            <div class="to-panes">
              <div class="to-left-dock">
                <aside class="to-folder-pane" id="to-folder-pane"></aside>
                <section class="to-list-pane" id="to-list-pane">
                  <div class="to-list-header" id="to-list-header"></div>
                  <div class="to-list-scroll" id="to-list-scroll"></div>
                </section>
              </div>
              <main class="to-reading-pane empty-wallpaper" id="to-reading-pane"></main>
            </div>
          </div>
        </div>

        <div id="to-modal-slot"></div>
        <div id="to-dropdown-slot"></div>
        <div class="to-toast" id="to-toast"></div>
      `;
    }

    bindStaticEvents() {
      const searchInput = this.root.querySelector('.to-search-input');
      const clearBtn = this.root.querySelector('.to-search-clear');

      searchInput.addEventListener('input', (e) => {
        this.searchQuery = e.target.value.trim();
        clearBtn.style.display = this.searchQuery ? 'inline-block' : 'none';
        this.renderMailList();
      });

      const listScroll = this.root.querySelector('#to-list-scroll');
      listScroll.addEventListener('scroll', () => {
        // A user scroll gets another round of retries after the feed stopped growing.
        this._autoLoadMisses = 0;
        this.checkAutoLoad();
      });

      this.root.addEventListener('click', (e) => {
        const target = e.target.closest('[data-action]');
        if (!target) return;
        const action = target.dataset.action;
        this.handleAction(action, target, e);
      });
    }

    handleDocClick(e) {
      if (this.dropdown && !e.target.closest('#to-dropdown-slot') && !e.target.closest('[data-has-dropdown]')) {
        this.dropdown = null;
        this.renderDropdown();
      }
    }

    handleKeydown(e) {
      if (!this.root) return;
      const inInput = ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName);

      if (e.key === 'Escape') {
        if (document.fullscreenElement) return;
        e.preventDefault();
        e.stopPropagation();
        if (this.lightbox) {
          this.lightbox = null;
          this.renderModal();
          return;
        }
        if (this.helpOpen) {
          this.helpOpen = false;
          this.renderModal();
          return;
        }
        if (this.dropdown) {
          this.dropdown = null;
          this.renderDropdown();
          return;
        }
        this.toggleBossMode();
        return;
      }

      if (this.lightbox) {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          this.stepLightbox(1);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          this.stepLightbox(-1);
        }
        return;
      }

      if (inInput) return;

      if (e.key === 'ArrowDown' || e.key === 'j') {
        e.preventDefault();
        this.stepSelection(1);
      } else if (e.key === 'ArrowUp' || e.key === 'k') {
        e.preventDefault();
        this.stepSelection(-1);
      } else if (e.key === ' ' && !this.bossMode && this.selectedPostId) {
        const post = this.getSelectedPost();
        const replies = post ? (this.repliesByPostId.get(post.id) || []) : [];
        const hasAnyVisual = post && (
          post.hasMedia ||
          (post.linkCards || []).some((c) => Boolean(c.thumb)) ||
          replies.some((r) => r.hasMedia || (r.linkCards || []).some((c) => Boolean(c.thumb)))
        );
        if (hasAnyVisual) {
          e.preventDefault();
          this.toggleRevealMedia(post.id);
        }
      }
    }

    ingestScrapedData(scraped) {
      if (!scraped) return;
      if (scraped.mode === 'detail-loading') return;
      // Threads briefly switches the URL to /messages while its share dialog is
      // open: don't let that flip the folder during a forward.
      if (this.forward && scraped.mode === 'messages') return;

      let listChanged = scraped.mode !== this.lastScrapedMode;
      let readingChanged = false;
      this.lastScrapedMode = scraped.mode;

      if (scraped.mode === 'messages') {
        this.ingestMessages(scraped, listChanged);
        return;
      }

      if (scraped.mode === 'detail') {
        if (scraped.mainPost) {
          const prev = this.feedPosts.get(scraped.mainPost.id);
          const mergedMain = this.mergePreservedPostMedia(prev, scraped.mainPost);
          if (!prev || this.postChanged(prev, mergedMain)) {
            this.feedPosts.set(mergedMain.id, mergedMain);
            if (!this.feedOrder.includes(mergedMain.id)) {
              this.feedOrder.unshift(mergedMain.id);
            }
            listChanged = true;
            if (this.selectedPostId === mergedMain.id) readingChanged = true;
          }
          if (!this.selectedPostId || this.loadingRepliesId === mergedMain.id) {
            if (this.selectedPostId !== mergedMain.id) readingChanged = true;
            this.selectedPostId = mergedMain.id;
            this.readIds.add(mergedMain.id);
          }
          const prevReplies = this.repliesByPostId.get(mergedMain.id) || [];
          const prevRepliesById = new Map(prevReplies.map((r) => [r.id, r]));
          const mergedReplies = scraped.replies.map((r) =>
            this.mergePreservedPostMedia(prevRepliesById.get(r.id), r)
          );
          const repliesDiffer =
            mergedReplies.length !== prevReplies.length ||
            mergedReplies.some((r, idx) => {
              const p = prevReplies[idx];
              return (
                !p ||
                p.id !== r.id ||
                p.replyDepth !== r.replyDepth ||
                p.hasExpandReplies !== r.hasExpandReplies ||
                p.expandRepliesLabel !== r.expandRepliesLabel ||
                p.likeCount !== r.likeCount ||
                p.isLiked !== r.isLiked ||
                (p.linkCards?.length || 0) !== (r.linkCards?.length || 0)
              );
            });
          if (repliesDiffer || this.loadingRepliesId === mergedMain.id) {
            this.repliesByPostId.set(mergedMain.id, mergedReplies);
            this.expandedRepliesIds.add(mergedMain.id);
            if (this.loadingRepliesId === mergedMain.id) {
              this.loadingRepliesId = null;
            }
            if (scraped.replies.length && this._emptyReplyRetries?.postId === scraped.mainPost.id) {
              this._emptyReplyRetries = null;
            }
            readingChanged = true;
          }

          // Auto-load the remaining replies: once a thread is opened, tap the
          // native "顯示更多回覆" button for the user — no manual "載入更多回覆".
          if (
            this._autoMorePostId !== scraped.mainPost.id &&
            this.expandedRepliesIds.has(scraped.mainPost.id)
          ) {
            this._autoMorePostId = scraped.mainPost.id;
            this._autoMoreAttempts = 0;
            this._autoLoadMoreReplies(scraped.mainPost.id);
          }

          // Self-heal: an open thread that reports replies but scraped none
          // usually means the replies weren't in the DOM yet at scrape time —
          // retry instead of leaving the "目前尚無可顯示的回覆內容" state up.
          if (
            this.expandedRepliesIds.has(scraped.mainPost.id) &&
            !scraped.replies.length &&
            scraped.mainPost.replyCount > 0 &&
            this.selectedPostId === scraped.mainPost.id
          ) {
            this._retryEmptyReplies(scraped.mainPost.id);
          }
        }
      } else if (scraped.mode === 'feed') {
        for (const p of scraped.posts) {
          const existing = this.feedPosts.get(p.id);
          if (!existing) {
            this.feedPosts.set(p.id, p);
            this.feedOrder.push(p.id);
            listChanged = true;
          } else {
            const merged = this.mergePreservedPostMedia(existing, p);
            if (this.postChanged(existing, merged)) {
              this.feedPosts.set(p.id, merged);
              listChanged = true;
              if (this.selectedPostId === p.id) readingChanged = true;
            }
          }
        }
        if (this.loadingMore && listChanged) {
          this.loadingMore = false;
        }
      }

      const sideChanged = this.ingestSidebar(scraped.sidebar);
      const inSideFolder = this.isSideFolder();

      if (this.root) {
        if (listChanged || sideChanged) {
          this.renderFolders();
          this.renderMailList();
          this.renderRibbon();
        }
        if (readingChanged || (sideChanged && inSideFolder)) {
          this.renderReadingPane();
        }
        // A list too short to scroll never fires a scroll event: start loading here.
        if (listChanged) this.checkAutoLoad();
      }
    }

    // Click Threads' native "顯示更多回覆" button on its own a moment after the
    // detail page settles, so all replies stream in without a manual tap.
    // Retries briefly in case the button renders after the first scrape.
    _autoLoadMoreReplies(postId) {
      if (
        this._autoMorePostId !== postId ||
        this.selectedPostId !== postId ||
        !this.expandedRepliesIds.has(postId)
      ) return;
      if (window.TO_PARSER?.hasMoreRepliesButton()) {
        window.TO_PARSER.loadMoreReplies();
        this.showToast('正在自動載入更多回覆…');
        return;
      }
      if (++this._autoMoreAttempts < 3) {
        setTimeout(() => this._autoLoadMoreReplies(postId), 1200);
      }
    }

    // Bounded retry for a thread that opened but scraped zero replies: Threads
    // often renders the replies a moment after the first scrape lands, so
    // re-scrape a few times before showing the empty state.
    _retryEmptyReplies(postId) {
      if (!this._emptyReplyRetries || this._emptyReplyRetries.postId !== postId) {
        this._emptyReplyRetries = { postId, count: 0 };
      }
      const state = this._emptyReplyRetries;
      if (state.count >= 4) {
        // Out of retries: drop the "loading" state so the pane shows the
        // empty-replies message instead of loading forever.
        if (!state.done) {
          state.done = true;
          this.renderReadingPane();
        }
        return;
      }
      state.count += 1;
      setTimeout(() => {
        if (
          this.selectedPostId === postId &&
          this.expandedRepliesIds.has(postId) &&
          !(this.repliesByPostId.get(postId) || []).length
        ) {
          window.TO_CONTENT?.forceRescrape();
        }
      }, 1200 * state.count);
    }

    isGmail() {
      return this.settings.theme === 'gmail';
    }

    isSideFolder() {
      return !this.bossMode && this.activeRail === 'mail' &&
        (this.activeFolder === 'trending' || this.activeFolder === 'suggested');
    }

    // Clicks the post's like / repost button in Threads, scrolling Threads'
    // feed back to the post first if it was unmounted. Clicks on a post whose
    // action is still on its way are dropped, so a like can't toggle twice.
    async runPostAction(postId, type, okMsg, failMsg) {
      const key = `${type}:${postId}`;
      if (!postId || this._pendingPostActions.has(key)) return;
      this._pendingPostActions.add(key);
      try {
        const res = await window.TO_PARSER?.triggerAction(postId, type, this.feedOrder);
        if (res?.ok) {
          this.showToast(okMsg);
          setTimeout(() => window.TO_CONTENT?.forceRescrape(), 400);
        } else {
          this.showToast(res?.reason === 'detached' ? '這篇貼文已不在 Threads 頁面上，請重新整理後再試' : failMsg);
        }
      } finally {
        this._pendingPostActions.delete(key);
      }
    }

    async startForward(postId) {
      if (this.bossMode || !postId || !window.TO_PARSER) return;
      if (this.forward?.postId === postId) return;
      await this.cancelForward();
      const f = { postId, query: '', note: '', recipients: [], selected: null, loading: true, sending: false };
      this.forward = f;
      this.renderReadingPane();
      const res = await window.TO_PARSER.openShareDialog(postId, this.feedOrder);
      if (this.forward !== f) {
        // Cancelled while Threads was opening the dialog.
        if (!this.forward) window.TO_PARSER.closeShareDialog();
        return;
      }
      if (!res.ok) {
        this.forward = null;
        this.showToast({
          detached: '這篇貼文已不在 Threads 頁面上，請重新整理後再試',
          'no-share-button': '找不到這篇貼文的分享按鈕',
          'no-dialog': 'Threads 的分享視窗沒有開啟，請稍後再試'
        }[res.reason] || '無法開啟轉寄，請稍後再試');
        this.renderReadingPane();
        return;
      }
      clearInterval(this._fwdPoll);
      this._fwdPoll = setInterval(() => this.pollForwardRecipients(), 400);
      this.pollForwardRecipients();
    }

    pollForwardRecipients() {
      const f = this.forward;
      if (!f) {
        clearInterval(this._fwdPoll);
        return;
      }
      const list = window.TO_PARSER?.getShareRecipients();
      if (!list) {
        // Threads closed its dialog (not by us sending).
        if (!f.sending) {
          this.forward = null;
          clearInterval(this._fwdPoll);
          this.showToast('轉寄已取消');
          this.renderReadingPane();
        }
        return;
      }
      const json = JSON.stringify(list);
      if (json === f.listJson) return;
      f.listJson = json;
      f.recipients = list;
      f.loading = false;
      this.renderForwardRecipients();
    }

    async cancelForward() {
      if (!this.forward) return;
      this.forward = null;
      clearInterval(this._fwdPoll);
      clearTimeout(this._fwdSearchTimer);
      await window.TO_PARSER?.closeShareDialog();
    }

    async sendForward() {
      const f = this.forward;
      const P = window.TO_PARSER;
      if (!f || f.sending || !P) return;
      if (!f.selected) {
        this.showToast('請先選擇收件者');
        return;
      }
      const target = f.selected;
      f.sending = true;
      this.updateForwardState();
      let res;
      try {
        // The pick may be hidden by a later search: search for it again.
        const has = () => (P.getShareRecipients() || []).some((r) => r.username === target.username);
        if (!has()) {
          P.searchShareRecipients(target.username);
          for (let i = 0; i < 30 && !has(); i++) await sleep(100);
        }
        res = await P.sendShareToRecipient(target.username, f.note);
      } catch (_) {
        res = { ok: false, reason: 'error' };
      }
      if (this.forward !== f) return;
      f.sending = false;
      if (res.ok) {
        this.forward = null;
        clearInterval(this._fwdPoll);
        this.showToast(`已轉寄給 ${target.displayName || target.username}`);
        this.renderReadingPane();
        return;
      }
      const reasons = {
        'no-recipient': '找不到這位收件者，請重新搜尋',
        'recipient-mismatch': '收件者不一致，郵件未傳送',
        'text-mismatch': '無法輸入附加訊息，郵件未傳送',
        'dialog-changed': 'Threads 的分享視窗已變更，郵件未傳送',
        'not-confirmed': '無法確認是否已傳送，請先查看「05_即時通訊」再重試'
      };
      this.showToast(reasons[res.reason] || '轉寄失敗，郵件未傳送');
      this.updateForwardState();
    }

    updateForwardState() {
      setSendButtonBusy(this.root?.querySelector('.to-fwd-send'), Boolean(this.forward?.sending));
    }

    renderForwardPane(pane) {
      const f = this.forward;
      const fp = `fwd:${f.postId}`;
      if (this._lastReadingFp !== fp) {
        this._lastReadingFp = fp;
        this._invalidateReadingLayers();
        this.stopActiveLiveVideo();
        pane.classList.remove('empty-wallpaper');
        const post = this.feedPosts.get(f.postId);
        const subject = post ? this.formatSubject(post) : '';
        const body = post?.bodyText || post?.preview || '';
        pane.innerHTML = `
          <div class="to-reading-card to-fwd-card">
            <div class="to-reading-subject-bar to-fwd-head">
              <div class="to-reading-subject">轉寄：${escapeHtml(subject)}</div>
              <button class="to-outline-btn" data-action="forward-cancel">捨棄</button>
            </div>
            <div class="to-reading-scroll">
              <div class="to-compose-field to-fwd-to">
                <label>收件者</label>
                <span id="to-fwd-chip"></span>
                <input id="to-fwd-search" type="text" autocomplete="off" placeholder="搜尋 Threads 使用者…" />
              </div>
              <div class="to-fwd-results" id="to-fwd-results"></div>
              <textarea class="to-dm-input to-fwd-note" id="to-fwd-note" rows="3" placeholder="附加訊息（選填）"></textarea>
              <div class="to-dm-composer-bar">
                <span class="to-dm-hint">以 Threads 私訊傳送這篇貼文 · Ctrl / ⌘ + Enter 傳送</span>
                <button class="to-dm-send to-fwd-send" data-action="forward-send">${ICONS.sent}<span>傳送</span></button>
              </div>
              <div class="to-fwd-quoted">
                <div>---------- 轉寄的郵件 ----------</div>
                ${post ? `
                  <div>寄件者：${escapeHtml(post.author)} &lt;${escapeHtml(post.email)}&gt;</div>
                  <div>日期：${escapeHtml(post.fullTimeLabel)}</div>
                  <div>主旨：${escapeHtml(subject)}</div>
                  <div class="to-fwd-quoted-body">${escapeHtml(body)}</div>
                ` : ''}
              </div>
            </div>
          </div>
        `;
        const search = pane.querySelector('#to-fwd-search');
        const note = pane.querySelector('#to-fwd-note');
        search.value = f.query;
        note.value = f.note;
        search.addEventListener('input', () => {
          f.query = search.value;
          clearTimeout(this._fwdSearchTimer);
          this._fwdSearchTimer = setTimeout(() => {
            if (this.forward === f) window.TO_PARSER?.searchShareRecipients(f.query.trim());
          }, 300);
        });
        note.addEventListener('input', () => {
          f.note = note.value;
        });
        bindSubmitShortcut(note, () => this.sendForward());
        search.focus();
      }
      this.renderForwardRecipients();
      this.updateForwardState();
    }

    renderForwardRecipients() {
      const f = this.forward;
      const chip = this.root?.querySelector('#to-fwd-chip');
      const results = this.root?.querySelector('#to-fwd-results');
      if (!f || !chip || !results) return;
      setHtml(chip, f.selected ? `
        <span class="to-fwd-chip">
          ${escapeHtml(f.selected.displayName || f.selected.username)} &lt;${escapeHtml(f.selected.username)}@threads.mail&gt;
          <button class="to-fwd-chip-x" data-action="forward-unpick" title="移除收件者">✕</button>
        </span>` : '');
      if (f.loading) {
        setHtml(results, `<div class="to-fwd-empty">正在從 Threads 載入連絡人…</div>`);
        return;
      }
      if (!f.recipients.length) {
        setHtml(results, `<div class="to-fwd-empty">找不到符合的使用者</div>`);
        return;
      }
      patchKeyedChildren(results, f.recipients.map((r) => ({
        key: `u:${r.username}`,
        html: `
          <div class="to-fwd-row ${f.selected?.username === r.username ? 'selected' : ''}" data-action="forward-pick" data-username="${escapeHtml(r.username)}">
            <span class="to-reply-avatar" style="background:${r.avatarColor}">${escapeHtml(r.avatarLetter)}</span>
            <span class="to-fwd-name">${escapeHtml(r.displayName || r.username)}</span>
            <span class="to-fwd-user">${escapeHtml(r.username)}@threads.mail</span>
          </div>`
      })));
    }

    isMessagesFolder() {
      return !this.bossMode && this.activeRail === 'mail' && this.activeFolder === 'messages';
    }

    ingestMessages(scraped, modeChanged) {
      const convs = scraped.conversations || [];
      // The list can be briefly empty while Threads re-renders: keep the last one.
      const convJson = convs.length ? JSON.stringify(convs) : this._dmConvJson;
      const convChanged = convJson !== this._dmConvJson;
      if (convChanged) {
        this.dmConversations = convs;
        this._dmConvJson = convJson;
      }

      const prevThreadId = this.dmThreadId;
      const prevThread = this.dmThread;
      this.dmThreadId = scraped.threadId || null;
      // Keep the last scrape of the same thread while Threads hydrates it again.
      if (scraped.thread || this.dmThread?.id !== this.dmThreadId) {
        this.dmThread = scraped.thread || null;
      }
      if (this.dmOpeningId && this.dmOpeningId === this.dmThreadId && this.dmThread) {
        this.dmOpeningId = null;
      }
      const threadJson = this.dmThread === prevThread ? this._dmThreadJson : JSON.stringify(this.dmThread);
      const threadChanged = prevThreadId !== this.dmThreadId || threadJson !== this._dmThreadJson;
      this._dmThreadJson = threadJson;

      if (!this.root) return;
      // Arriving on /messages (folder click or a direct link): show the folder.
      if (modeChanged && this.activeFolder !== 'messages') {
        this.showMessagesFolder();
        return;
      }
      if (convChanged || modeChanged) {
        this.renderFolders();
        if (this.isMessagesFolder()) this.renderMailList();
      }
      if ((threadChanged || modeChanged) && this.isMessagesFolder()) this.renderReadingPane();
    }

    getVisibleDmConversations() {
      if (!this.searchQuery) return this.dmConversations;
      const q = this.searchQuery.toLowerCase();
      return this.dmConversations.filter((c) => `${c.name} ${c.preview}`.toLowerCase().includes(q));
    }

    showMessagesFolder() {
      this.activeRail = 'mail';
      this.activeFolder = 'messages';
      this.authorFilter = '';
      this.topicFilter = null;
      this.renderAll();
    }

    openMessagesFolder() {
      this.showMessagesFolder();
      if (window.TO_PARSER && !window.TO_PARSER.isMessagesPage()) {
        if (window.TO_PARSER.navigateToMessages()) this.showToast('正在同步即時通訊…');
        setTimeout(() => window.TO_CONTENT?.forceRescrape(), 900);
      }
    }

    selectDmConversation(id) {
      if (!id) return;
      if (id !== this.dmThreadId) {
        this.dmReplyTo = null;
        this.dmOpeningId = id;
        if (!window.TO_PARSER?.openDmConversation(id)) {
          this.dmOpeningId = null;
          this.showToast('對話已不在頁面上，請重新同步');
          return;
        }
        setTimeout(() => window.TO_CONTENT?.forceRescrape(), 700);
        setTimeout(() => window.TO_CONTENT?.forceRescrape(), 1800);
        // Give up the loading state if Threads never opens it.
        setTimeout(() => {
          if (this.dmOpeningId === id) {
            this.dmOpeningId = null;
            if (this.root && this.isMessagesFolder()) this.renderReadingPane();
          }
        }, 8000);
      }
      this._dmStickBottom = true;
      this.renderMailList();
      this.renderReadingPane();
    }

    async sendDm() {
      const input = this.root?.querySelector('#to-dm-input');
      const threadId = this.dmThreadId;
      const text = (input?.value || '').trim();
      if (!input || !text || this.dmSending) return;
      if (!threadId || this.dmOpeningId || !window.TO_PARSER) {
        this.showToast('對話尚未載入完成，請稍候再傳送');
        return;
      }
      this.dmSending = true;
      this.updateDmComposerState();
      let res;
      try {
        const replyKey = this.dmReplyTo?.threadId === threadId ? this.dmReplyTo.key : null;
        res = await window.TO_PARSER.sendDmMessage(text, threadId, replyKey);
      } catch (_) {
        res = { ok: false, reason: 'error' };
      }
      this.dmSending = false;
      if (res.ok) {
        this.dmDrafts.delete(threadId);
        if (this.dmReplyTo?.threadId === threadId) {
          this.dmReplyTo = null;
          this.renderDmReplying();
        }
        if (input.isConnected) {
          input.value = '';
          input.focus();
        }
        this._dmStickBottom = true;
        this.showToast('郵件已傳送');
        setTimeout(() => window.TO_CONTENT?.forceRescrape(), 400);
        setTimeout(() => window.TO_CONTENT?.forceRescrape(), 1500);
      } else {
        const reasons = {
          'thread-changed': '對話已切換，訊息未傳送',
          'no-composer': '找不到回覆框，訊息未傳送',
          'composer-busy': '回覆框內有其他內容，訊息未傳送',
          'no-send-button': '無法輸入訊息，訊息未傳送',
          'text-mismatch': '無法輸入訊息，訊息未傳送',
          'not-confirmed': '無法確認是否已傳送，請先查看對話再重試',
          'reply-target-missing': '要回覆的郵件已不在畫面上，請重新選擇，訊息未傳送',
          'no-reply-banner': '無法設定回覆對象，訊息未傳送',
          'reply-mismatch': '回覆對象不一致，訊息未傳送'
        };
        this.showToast(reasons[res.reason] || '傳送失敗，訊息未傳送');
      }
      this.updateDmComposerState();
    }

    updateDmComposerState() {
      setSendButtonBusy(this.root?.querySelector('#to-dm-input ~ .to-dm-composer-bar .to-dm-send'), this.dmSending);
    }

    startDmReply(key) {
      const m = this.dmThread?.messages.find((x) => x.key === key);
      if (!m || !this.dmThreadId) return;
      const conv = this.dmConversations.find((c) => c.id === this.dmThreadId);
      const name = m.isMine ? '自己' : (this.dmThread.title || conv?.name || '對方');
      const preview = m.text
        || (m.sharedPosts.length ? '轉寄的貼文' : m.images.length ? '圖片附件' : m.videoCount ? '影片附件' : '郵件');
      this.dmReplyTo = { threadId: this.dmThreadId, key, name, preview };
      this.renderDmReplying();
      this.root?.querySelector('#to-dm-input')?.focus();
    }

    renderDmReplying() {
      const strip = this.root?.querySelector('#to-dm-replying');
      if (!strip) return;
      const r = this.dmReplyTo?.threadId === this.dmThreadId ? this.dmReplyTo : null;
      strip.hidden = !r;
      setHtml(strip, r ? `
        <span class="to-dm-replying-label">↩ 回覆給 ${escapeHtml(r.name)}：</span>
        <span class="to-dm-replying-text">${escapeHtml(r.preview)}</span>
        <button class="to-dm-replying-x" data-action="dm-reply-cancel" title="取消回覆">✕</button>` : '');
    }

    formatDmTime(ts, fallback) {
      return ts ? this.gmailTimeLabel({ timestamp: ts }) : (fallback || '');
    }

    getSideItems() {
      return this.activeFolder === 'trending' ? this.sidebarTrending : this.sidebarSuggested;
    }

    getSelectedSideItem() {
      if (!this.selectedSideId) return null;
      return this.getSideItems().find((i) => i.id === this.selectedSideId) || null;
    }

    ingestSidebar(sidebar) {
      if (!sidebar) return false;
      let changed = false;
      // Threads hides the sidebar on narrow windows / sub-pages; keep the last
      // non-empty list instead of blanking the folder.
      for (const [key, prop] of [['trending', 'sidebarTrending'], ['suggested', 'sidebarSuggested']]) {
        const next = sidebar[key] || [];
        if (!next.length) continue;
        if (JSON.stringify(next) !== JSON.stringify(this[prop])) {
          this[prop] = next;
          changed = true;
        }
      }
      return changed;
    }

    mergePreservedPostMedia(prev, next) {
      if (!prev || !next) return next;
      const mergeVideos = (oldList, newList) => {
        if (!oldList?.length || !newList?.length) return newList;
        const byKey = new Map(oldList.map((v) => [v.videoKey, v]));
        return newList.map((v) => {
          if (v.poster) return v;
          const old = byKey.get(v.videoKey);
          return old?.poster ? { ...v, poster: old.poster } : v;
        });
      };
      const videos = mergeVideos(prev.videos, next.videos);
      const quotedPost = next.quotedPost && prev.quotedPost
        ? { ...next.quotedPost, videos: mergeVideos(prev.quotedPost.videos, next.quotedPost.videos) }
        : next.quotedPost;
      return { ...next, videos, quotedPost };
    }

    postChanged(a, b) {
      return (
        a.likeCount !== b.likeCount ||
        a.replyCount !== b.replyCount ||
        a.repostCount !== b.repostCount ||
        a.isLiked !== b.isLiked ||
        a.bodyText !== b.bodyText ||
        a.images.length !== b.images.length ||
        a.videos.length !== b.videos.length ||
        (a.linkCards?.length || 0) !== (b.linkCards?.length || 0)
      );
    }

    toggleBossMode(forceValue) {
      this.bossMode = typeof forceValue === 'boolean' ? forceValue : !this.bossMode;
      if (this.bossMode) {
        this.stopActiveLiveVideo();
        this.cancelForward();
      }
      this.dropdown = null;
      this.renderAll();
      this.showToast(this.bossMode ? '已切換至工作郵件檢視 (按 Esc 返回)' : '已返回郵件同步檢視');
    }

    // Load more while the list is at (or near) its bottom. Called on scroll, after
    // each load and after keyboard selection: a scroll event alone fires once, so
    // a reader who stays at the bottom would otherwise get only one batch.
    checkAutoLoad() {
      if (!this.root || this.bossMode || this.activeRail !== 'mail' || this.loadingMore) return;
      if (window.TO_PARSER && !window.TO_PARSER.isOnHomeFeed()) return;
      // Stop after 3 loads in a row that added nothing (end of feed / no response).
      if (this._autoLoadMisses >= 3) return;
      const el = this.root.querySelector('#to-list-scroll');
      if (!el) return;
      // Preload while less than one screen (at least 600px) is left below, so the
      // next batch is usually in before the reader reaches the last mail.
      const preload = Math.max(600, el.clientHeight);
      const nearBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - preload;
      if (!nearBottom) return;
      const now = Date.now();
      if (now - this._lastScrollTrigger <= 1600) return;
      this._lastScrollTrigger = now;
      this.requestMoreFeedPosts({ auto: true });
    }

    requestMoreFeedPosts({ auto = false } = {}) {
      if (window.TO_PARSER && !window.TO_PARSER.isOnHomeFeed()) {
        this.goHomeFeed();
        return;
      }
      if (this.loadingMore) return;
      if (!auto) this._autoLoadMisses = 0;
      const countBefore = this.feedPosts.size;
      this.loadingMore = true;
      this.renderMailList();
      window.TO_PARSER?.triggerFeedScrollLoad();
      setTimeout(() => {
        if (this.loadingMore) {
          this.loadingMore = false;
          if (this.root) this.renderMailList();
        }
        this._autoLoadMisses = this.feedPosts.size > countBefore ? 0 : this._autoLoadMisses + 1;
        this.checkAutoLoad();
      }, 3200);
    }

    goHomeFeed() {
      this.bossMode = false;
      this.navigatedDetailFromFeed = false;
      this.loadingRepliesId = null;
      this.activeRail = 'mail';
      this.activeFolder = 'inbox';
      this.authorFilter = '';
      this.loadingMore = true;
      this.renderAll();

      const ok = window.TO_PARSER?.navigateToHomeFeed();
      if (ok) {
        this.showToast('正在切回「為你推薦」載入完整郵件…');
        setTimeout(() => window.TO_CONTENT?.forceRescrape(), 450);
        setTimeout(() => window.TO_CONTENT?.forceRescrape(), 1300);
        setTimeout(() => {
          this.loadingMore = false;
          window.TO_CONTENT?.forceRescrape();
          if (this.root) this.renderMailList();
        }, 2600);
      } else {
        this.loadingMore = false;
        this.renderMailList();
      }
    }

    formatSubject(post) {
      if (post.isBossMock) return post.subject;
      // Gmail has no [External] subject tag; it would look wrong there.
      const prefix = this.settings.externalPrefix && !this.isGmail() ? '[外部郵件]' : '';
      return `${prefix}${post.subjectBase}`;
    }

    // Gmail zh-TW list dates: 「上午10:44」 today, 「12月10日」 this year, else 「2025/12/10」.
    gmailTimeLabel(p) {
      if (!p.timestamp || p.isBossMock) return p.timeLabel || '';
      const d = new Date(p.timestamp);
      const now = new Date();
      if (d.toDateString() === now.toDateString()) {
        const h = d.getHours();
        return `${h < 12 ? '上午' : '下午'}${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`;
      }
      if (d.getFullYear() === now.getFullYear()) return `${d.getMonth() + 1}月${d.getDate()}日`;
      return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
    }

    buildGmailHeaderHtml(titleText) {
      const visibleCount =
        this.isSideFolder() ? this.getSideItems().length :
        this.isMessagesFolder() ? this.getVisibleDmConversations().length :
        this.getVisiblePosts().length;
      const hasFilter = Boolean(this.authorFilter || this.topicFilter);
      const tabFolders = ['inbox', 'external', 'suggested', 'trending'];
      const showTabs = this.activeRail === 'mail' && !hasFilter && tabFolders.includes(this.activeFolder);
      const showCrumb = !showTabs;

      let tabs = '';
      if (showTabs) {
        const media = this.feedOrder.map((id) => this.feedPosts.get(id))
          .filter((p) => p && !this.deletedIds.has(p.id) && (p.hasMedia || p.linkCards.length > 0));
        const tab = (id, icon, label, badge, badgeColor, sub) => `
          <button class="to-gm-tab ${this.activeFolder === id ? 'active' : ''}" data-action="select-folder" data-folder="${id}">
            <span class="to-gm-tab-icon">${icon}</span>
            <span class="to-gm-tab-text">
              <span class="to-gm-tab-label">${label}${badge ? ` <span class="to-gm-tab-badge" style="background:${badgeColor}">${badge} 則新郵件</span>` : ''}</span>
              ${sub ? `<span class="to-gm-tab-sub">${escapeHtml(sub)}</span>` : ''}
            </span>
          </button>`;
        tabs = `
          <div class="to-gm-tabs">
            ${tab('inbox', GM.inbox, '主要', 0, '', '')}
            ${tab('external', GM.tag, '促銷內容', media.length, '#188038', media[0] ? `${media[0].author} — ${media[0].subjectBase}` : '')}
            ${tab('suggested', GM.people, '社交網路', this.sidebarSuggested.length, '#1a73e8', this.sidebarSuggested.map((s) => s.username).slice(0, 3).join('、'))}
            ${tab('trending', GM.info, '最新快訊', this.sidebarTrending.length, '#e8710a', this.sidebarTrending[0]?.title || '')}
          </div>`;
      }

      return `
        <div class="to-gm-toolbar">
          <button class="to-gm-iconbtn small to-gm-selectall" data-action="mark-read-toggle" title="選取">${GM.checkbox}${GM.caretDown}</button>
          <button class="to-gm-iconbtn" data-action="list-refresh" title="重新整理">${GM.refresh}</button>
          <button class="to-gm-iconbtn ${this.sortMode !== 'default' || this.filterMode !== 'all' ? 'active' : ''}" data-action="list-sort" data-has-dropdown="1" title="更多">${GM.moreVert}</button>
          ${showCrumb ? `<span class="to-gm-crumb">${escapeHtml(titleText)}</span>` : ''}
          ${hasFilter ? `<button class="to-gm-clear" data-action="clear-author-filter">顯示全部</button>` : ''}
          <div class="to-gm-spacer"></div>
          <span class="to-gm-range">${visibleCount ? `第 1-${visibleCount} 封，共 ${visibleCount} 封` : ''}</span>
          <button class="to-gm-iconbtn" disabled title="較新">${GM.chevLeft}</button>
          <button class="to-gm-iconbtn" data-action="load-more" title="較舊">${GM.chevRight}</button>
        </div>
        ${tabs}
      `;
    }

    buildGmailRowHtml(p, isSelected) {
      const isUnread = p.isBossMock ? Boolean(p.unread) : !this.readIds.has(p.id);
      const isFlagged = !p.isBossMock && this.flaggedIds.has(p.id);
      const chip = p.topicTag ? `<span class="to-gm-chip">${escapeHtml(p.topicTag)}</span>` : '';
      return `
        <div class="to-mail-row to-gm-row ${isUnread ? 'unread' : ''} ${isSelected ? 'selected' : ''}" data-action="select-mail" data-post-id="${escapeHtml(p.id)}">
          <span class="to-gm-row-icons">
            <span class="to-gm-cb">${GM.checkbox}</span>
            <button class="to-gm-star ${isFlagged ? 'on' : ''}" data-action="flag-selected" data-post-id="${escapeHtml(p.id)}" title="${isFlagged ? '已加星號' : '未加星號'}">${isFlagged ? GM.starOn : GM.star}</button>
            <span class="to-gm-imp">${GM.important}</span>
          </span>
          <span class="to-mail-sender">${escapeHtml(p.author)}</span>
          <span class="to-gm-snippet">${chip}<span class="to-gm-subject">${escapeHtml(this.formatSubject(p))}</span><span class="to-gm-preview"> - ${escapeHtml(p.preview)}</span></span>
          <span class="to-mail-badges">${p.hasMedia ? ICONS.clip : ''}</span>
          <span class="to-mail-time">${escapeHtml(this.gmailTimeLabel(p))}</span>
        </div>
      `;
    }

    getVisiblePosts() {
      if (this.bossMode) {
        const list = window.TO_FAKE_EMAILS || [];
        if (!this.searchQuery) return list;
        const q = this.searchQuery.toLowerCase();
        return list.filter((m) =>
          (m.author + m.subject + m.preview).toLowerCase().includes(q)
        );
      }

      if (this.isSideFolder() || this.isMessagesFolder()) return [];

      const ids = this.topicFilter
        ? this.feedOrder.filter((id) => !this.topicFilter.knownIds.has(id))
        : this.feedOrder;
      let list = ids
        .map((id) => this.feedPosts.get(id))
        .filter(Boolean);

      if (this.activeRail === 'todo') {
        list = list.filter((p) => this.flaggedIds.has(p.id) && !this.deletedIds.has(p.id));
      } else if (this.activeFolder === 'deleted') {
        list = list.filter((p) => this.deletedIds.has(p.id));
      } else {
        list = list.filter((p) => !this.deletedIds.has(p.id));
        if (this.activeFolder === 'external') {
          list = list.filter((p) => p.hasMedia || p.linkCards.length > 0);
        } else if (this.activeFolder === 'hot') {
          list = list.filter((p) => this.flaggedIds.has(p.id) || p.likeCountNum >= 100 || p.hasReplyCountNum >= 20);
        } else if (this.activeFolder === 'sent') {
          list = list.filter((p) => p.isLiked);
        }
      }

      if (this.authorFilter) {
        list = list.filter((p) => p.author === this.authorFilter);
      }

      if (this.filterMode === 'unread') {
        list = list.filter((p) => !this.readIds.has(p.id));
      } else if (this.filterMode === 'media') {
        list = list.filter((p) => p.hasMedia);
      }

      if (this.searchQuery) {
        const q = this.searchQuery.toLowerCase();
        list = list.filter((p) =>
          `${p.author} ${p.topicTag} ${p.bodyText} ${p.subjectBase}`.toLowerCase().includes(q)
        );
      }

      if (this.sortMode === 'likes') {
        list = [...list].sort((a, b) => b.likeCountNum - a.likeCountNum);
      } else if (this.sortMode === 'replies') {
        list = [...list].sort((a, b) => b.hasReplyCountNum - a.hasReplyCountNum);
      }

      return list;
    }

    getSelectedPost() {
      if (this.bossMode) {
        const list = window.TO_FAKE_EMAILS || [];
        return list.find((m) => m.id === this.bossSelectedId) || null;
      }
      if (!this.selectedPostId) return null;
      return this.feedPosts.get(this.selectedPostId) || null;
    }

    stepSelection(delta) {
      const list = this.getVisiblePosts();
      if (!list.length) return;
      const curId = this.bossMode ? this.bossSelectedId : this.selectedPostId;
      const idx = list.findIndex((p) => p.id === curId);
      const nextIdx = idx < 0 ? 0 : Math.max(0, Math.min(list.length - 1, idx + delta));
      this.selectPost(list[nextIdx].id);
      // Keep the keyboard selection in view; at the end of the list this also
      // reaches the bottom, so checkAutoLoad() fetches the next batch.
      const row = this.root?.querySelector(`#to-list-scroll .to-mail-row[data-post-id="${CSS.escape(list[nextIdx].id)}"]`);
      row?.scrollIntoView({ block: 'nearest' });
      if (delta > 0) this.checkAutoLoad();
    }

    selectPost(postId) {
      if (this.bossMode) {
        this.bossSelectedId = postId;
        this.renderMailList();
        this.renderReadingPane();
        return;
      }

      if (this.navigatedDetailFromFeed && window.TO_PARSER?.getPostDetailIdFromUrl() && postId !== this.selectedPostId) {
        this.navigatedDetailFromFeed = false;
        this.loadingRepliesId = null;
        window.TO_PARSER.navigateBackToFeed();
      }

      if (this.forward && this.forward.postId !== postId) this.cancelForward();
      this.activeRail = 'mail';
      this.selectedPostId = postId;
      this.readIds.add(postId);
      this._autoMorePostId = null;
      this._autoMoreAttempts = 0;
      this.renderRail();
      this.renderFolders();
      this.renderRibbon();
      this.renderMailList();
      this.renderReadingPane();
    }

    toggleRevealMedia(postId) {
      if (this.revealedMediaIds.has(postId)) {
        this.revealedMediaIds.delete(postId);
      } else {
        this.revealedMediaIds.add(postId);
      }
      this.renderReadingPane();
    }

    stepLightbox(delta) {
      if (!this.lightbox) return;
      const len = this.lightbox.images.length;
      if (!len) return;
      this.lightbox.index = (this.lightbox.index + delta + len) % len;
      this.renderModal();
    }

    handleAction(action, el, e) {
      switch (action) {
        case 'toggle-folders':
          this.folderCollapsed = !this.folderCollapsed;
          this.renderFolders();
          break;
        case 'clear-search': {
          this.searchQuery = '';
          const inp = this.root.querySelector('.to-search-input');
          if (inp) inp.value = '';
          el.style.display = 'none';
          this.renderMailList();
          break;
        }
        case 'menu-file':
          this.openDropdown(el, [
            { label: '重新同步貼文清單', onClick: () => { window.TO_CONTENT?.forceRescrape(); this.showToast('已同步最新郵件'); } },
            { label: '載入更多貼文', onClick: () => this.requestMoreFeedPosts() },
            { label: '切換至原版 Threads 介面', onClick: () => window.TO_CONTENT?.setEnabled(false) }
          ]);
          break;
        case 'menu-home':
          if (!this.bossMode && window.TO_PARSER && !window.TO_PARSER.isOnHomeFeed()) {
            this.goHomeFeed();
            return;
          }
          this.activeRail = 'mail';
          this.authorFilter = '';
          this.renderAll();
          break;
        case 'go-home-feed':
          this.goHomeFeed();
          break;
        case 'menu-view':
          this.openDropdown(el, [
            { label: `${this.settings.blurMedia ? '✓ ' : ''}預設模糊圖片與影片`, onClick: () => window.TO_CONTENT?.updateOption('blurMedia', !this.settings.blurMedia) },
            { label: `${this.settings.hoverPeek ? '✓ ' : ''}滑鼠懸停微預覽圖片`, onClick: () => window.TO_CONTENT?.updateOption('hoverPeek', !this.settings.hoverPeek) },
            { label: `${this.settings.externalPrefix ? '✓ ' : ''}主旨顯示 [外部郵件] 前綴`, onClick: () => window.TO_CONTENT?.updateOption('externalPrefix', !this.settings.externalPrefix) },
            { label: `${this.folderCollapsed ? '' : '✓ '}顯示左側資料夾窗格`, onClick: () => { this.folderCollapsed = !this.folderCollapsed; this.renderFolders(); } }
          ]);
          break;
        case 'menu-help':
          this.helpOpen = true;
          this.renderModal();
          break;
        case 'close-modal':
          if (el.classList.contains('to-modal-backdrop') && e.target !== el) return;
          this.helpOpen = false;
          this.lightbox = null;
          this.renderModal();
          break;
        case 'boss-toggle':
          this.toggleBossMode();
          break;
        case 'rail-switch': {
          const view = el.dataset.rail;
          if (view === 'boss') {
            this.toggleBossMode();
            return;
          }
          if (view === 'apps') {
            this.openDropdown(el, [
              { label: '切換回原版 Threads', onClick: () => window.TO_CONTENT?.setEnabled(false) },
              { label: '快速鍵說明', onClick: () => { this.helpOpen = true; this.renderModal(); } }
            ]);
            return;
          }
          this.activeRail = view;
          if (view === 'mail') {
            this.authorFilter = '';
            if (!this.bossMode && window.TO_PARSER && !window.TO_PARSER.isOnHomeFeed()) {
              this.goHomeFeed();
              return;
            }
          }
          this.renderAll();
          break;
        }
        case 'select-side':
          this.selectedSideId = el.dataset.sideId;
          this.renderMailList();
          this.renderReadingPane();
          break;
        case 'side-open': {
          const item = this.getSelectedSideItem();
          if (!item) break;
          const ok = window.TO_PARSER?.openSidebarItem(item.id);
          if (!ok) {
            this.showToast('項目已不在頁面上，請重新同步');
            break;
          }
          this.activeFolder = 'inbox';
          if (item.kind === 'suggested') {
            this.topicFilter = null;
            this.authorFilter = item.username;
          } else {
            this.authorFilter = '';
            this.topicFilter = { label: item.title, knownIds: new Set(this.feedOrder) };
          }
          this.renderAll();
          this.showToast(item.kind === 'suggested' ? `正在載入 ${item.username} 的郵件…` : `正在載入「${item.title}」相關郵件…`);
          setTimeout(() => window.TO_CONTENT?.forceRescrape(), 600);
          setTimeout(() => window.TO_CONTENT?.forceRescrape(), 1600);
          break;
        }
        case 'side-follow': {
          const item = this.getSelectedSideItem();
          if (!item) break;
          if (window.TO_PARSER?.followSidebarSuggestion(item.id)) {
            this.showToast(item.isFollowing ? '已更新追蹤狀態' : `已將 ${item.username} 加入連絡人`);
            setTimeout(() => window.TO_CONTENT?.forceRescrape(), 600);
          } else {
            this.showToast('找不到原始追蹤按鈕，請重新同步');
          }
          break;
        }
        case 'select-folder':
          this.cancelForward();
          if (el.dataset.folder === 'messages' && !this.bossMode) {
            this.openMessagesFolder();
            return;
          }
          this.activeRail = 'mail';
          this.activeFolder = el.dataset.folder;
          this.authorFilter = '';
          this.topicFilter = null;
          if (el.dataset.folder === 'inbox' && !this.bossMode && window.TO_PARSER && !window.TO_PARSER.isOnHomeFeed()) {
            this.goHomeFeed();
            return;
          }
          this.renderAll();
          break;
        case 'select-mail':
          this.selectPost(el.dataset.postId);
          break;
        case 'select-dm':
          this.selectDmConversation(el.dataset.dmId);
          break;
        case 'forward-post':
          this.startForward(el.dataset.postId || this.selectedPostId);
          break;
        case 'forward-cancel':
          this.cancelForward();
          this.renderReadingPane();
          break;
        case 'forward-pick': {
          const f = this.forward;
          const r = f?.recipients.find((x) => x.username === el.dataset.username);
          if (!r) break;
          f.selected = { username: r.username, displayName: r.displayName };
          this.renderForwardRecipients();
          this.root.querySelector('#to-fwd-note')?.focus();
          break;
        }
        case 'forward-unpick':
          if (this.forward) {
            this.forward.selected = null;
            this.renderForwardRecipients();
          }
          break;
        case 'forward-send':
          this.sendForward();
          break;
        case 'dm-send':
          this.sendDm();
          break;
        case 'dm-load-older':
          this.moveDmWindow('older');
          break;
        case 'dm-latest':
          this._dmStickBottom = true;
          this.moveDmWindow('latest');
          break;
        case 'dm-reply-to':
          this.startDmReply(el.dataset.dmKey);
          break;
        case 'dm-reply-cancel':
          this.dmReplyTo = null;
          this.renderDmReplying();
          this.root?.querySelector('#to-dm-input')?.focus();
          break;
        case 'dm-jump':
          if (e.target.closest('a[href]')) break; // 開啟貼文 link inside the quote
          this.jumpToDmOriginal(el.dataset.dmKey);
          break;
        case 'dm-reveal':
          this.dmRevealed.add(`${this.dmThreadId}:${el.dataset.dmKey}`);
          this.renderReadingPane();
          break;
        case 'close-reading':
          if (this.navigatedDetailFromFeed && window.TO_PARSER?.getPostDetailIdFromUrl()) {
            this.navigatedDetailFromFeed = false;
            window.TO_PARSER.navigateBackToFeed();
          }
          if (this.bossMode) this.bossSelectedId = null;
          else this.selectedPostId = null;
          this.renderRibbon();
          this.renderMailList();
          this.renderReadingPane();
          break;
        case 'new-mail':
          this.activeRail = 'compose';
          this.renderReadingPane();
          break;
        case 'new-mail-menu':
          this.openDropdown(el, [
            { label: '開啟偽裝撰寫草稿（工作筆記）', onClick: () => { this.activeRail = 'compose'; this.renderReadingPane(); } },
            { label: '切換至原版 Threads 發文', onClick: () => { window.TO_CONTENT?.setEnabled(false); setTimeout(() => window.TO_PARSER?.triggerNativeCreate(), 200); } }
          ]);
          break;
        case 'quick-steps':
          this.openDropdown(el, [
            { label: '⚡ 立即同步 / 載入更多貼文', onClick: () => this.requestMoreFeedPosts() },
            { label: '🛡️ 立即啟用老闆鍵 (Esc)', onClick: () => this.toggleBossMode(true) },
            { label: '👁️ 切換全部圖片模糊設定', onClick: () => window.TO_CONTENT?.updateOption('blurMedia', !this.settings.blurMedia) },
            { label: '↩️ 暫時關閉 Outlook 模式', onClick: () => window.TO_CONTENT?.setEnabled(false) }
          ]);
          break;
        case 'mark-read-toggle': {
          const sel = this.getSelectedPost();
          if (this.bossMode) {
            this.showToast('已更新讀取狀態');
            return;
          }
          if (sel) {
            if (this.readIds.has(sel.id)) {
              this.readIds.delete(sel.id);
              this.showToast('已標記為未讀取');
            } else {
              this.readIds.add(sel.id);
              this.showToast('已標記為已讀取');
            }
          } else {
            this.getVisiblePosts().forEach((p) => this.readIds.add(p.id));
            this.showToast('已將目前清單全部標記為已讀取');
          }
          this.renderFolders();
          this.renderMailList();
          break;
        }
        case 'delete-selected': {
          const sel = this.getSelectedPost();
          if (!sel || this.bossMode) return;
          if (this.activeFolder === 'deleted') {
            this.deletedIds.delete(sel.id);
            this.showToast('已還原至收件匣');
          } else {
            this.deletedIds.add(sel.id);
            this.selectedPostId = null;
            this.showToast('已移至「已刪除的項目」');
          }
          this.renderAll();
          break;
        }
        case 'flag-selected': {
          const postId = el.dataset.postId || this.selectedPostId;
          if (!postId || this.bossMode) return;
          if (this.flaggedIds.has(postId)) {
            this.flaggedIds.delete(postId);
            this.showToast('已取消旗標');
          } else {
            this.flaggedIds.add(postId);
            this.showToast('已加上重點旗標');
          }
          this.renderFolders();
          this.renderMailList();
          this.renderReadingPane();
          break;
        }
        case 'toggle-summary': {
          const postId = el.dataset.postId;
          if (this.summaryOpenIds.has(postId)) this.summaryOpenIds.delete(postId);
          else this.summaryOpenIds.add(postId);
          this.renderReadingPane();
          break;
        }
        case 'toggle-reveal-media':
          this.toggleRevealMedia(el.dataset.postId);
          break;
        case 'open-lightbox': {
          const postId = el.dataset.postId;
          const idx = Number(el.dataset.index || 0);
          const post = this.feedPosts.get(postId) ||
            Array.from(this.repliesByPostId.values()).flat().find((r) => r.id === postId);
          if (post && post.images?.length) {
            this.lightbox = { images: post.images, index: idx };
            this.renderModal();
          }
          break;
        }
        case 'lightbox-prev':
          e.stopPropagation();
          this.stepLightbox(-1);
          break;
        case 'lightbox-next':
          e.stopPropagation();
          this.stepLightbox(1);
          break;
        case 'like-post':
          if (!this.bossMode) {
            this.runPostAction(el.dataset.postId, 'like', '已同步讚狀態至 Threads', '請確認已在 Threads 登入後再互動');
          }
          break;
        case 'repost-post':
          if (!this.bossMode) {
            this.runPostAction(el.dataset.postId, 'repost', '已觸發 Threads 轉發', '請先開啟原始貼文或登入 Threads');
          }
          break;
        case 'load-replies': {
          const postId = el.dataset.postId;
          const post = this.feedPosts.get(postId);
          if (!post) return;
          if (this.expandedRepliesIds.has(postId) && this.repliesByPostId.has(postId)) {
            this.expandedRepliesIds.delete(postId);
            if (this.navigatedDetailFromFeed && window.TO_PARSER?.getPostDetailIdFromUrl() === postId) {
              this.navigatedDetailFromFeed = false;
              window.TO_PARSER.navigateBackToFeed();
            }
            this.renderReadingPane();
            return;
          }
          this.expandedRepliesIds.add(postId);
          if (window.TO_PARSER?.getPostDetailIdFromUrl() === postId) {
            window.TO_CONTENT?.forceRescrape();
            this.renderReadingPane();
            return;
          }
          this.loadingRepliesId = postId;
          this.navigatedDetailFromFeed = true;
          this.renderReadingPane();
          window.TO_PARSER?.navigateToPostDetail(post);
          setTimeout(() => {
            if (this.loadingRepliesId === postId) {
              this.loadingRepliesId = null;
              window.TO_CONTENT?.forceRescrape();
              this.renderReadingPane();
            }
          }, 4200);
          break;
        }
        case 'filter-author': {
          const author = el.dataset.author;
          this.authorFilter = this.authorFilter === author ? '' : author;
          this.activeRail = 'mail';
          this.renderAll();
          if (this.authorFilter) this.showToast(`僅顯示來自 ${author} 的郵件`);
          break;
        }
        case 'clear-author-filter':
          this.authorFilter = '';
          this.topicFilter = null;
          this.renderMailList();
          break;
        case 'list-refresh':
          this.requestMoreFeedPosts();
          window.TO_CONTENT?.forceRescrape();
          break;
        case 'list-filter':
          this.openDropdown(el, [
            { label: `${this.filterMode === 'all' ? '✓ ' : ''}全部郵件`, onClick: () => { this.filterMode = 'all'; this.renderMailList(); } },
            { label: `${this.filterMode === 'unread' ? '✓ ' : ''}僅顯示未讀取`, onClick: () => { this.filterMode = 'unread'; this.renderMailList(); } },
            { label: `${this.filterMode === 'media' ? '✓ ' : ''}僅顯示含附件 (圖片/影片)`, onClick: () => { this.filterMode = 'media'; this.renderMailList(); } }
          ]);
          break;
        case 'list-sort':
          this.openDropdown(el, [
            { label: `${this.sortMode === 'default' ? '✓ ' : ''}依原始時間順序`, onClick: () => { this.sortMode = 'default'; this.renderMailList(); } },
            { label: `${this.sortMode === 'likes' ? '✓ ' : ''}依熱門度 (讚數)`, onClick: () => { this.sortMode = 'likes'; this.renderMailList(); } },
            { label: `${this.sortMode === 'replies' ? '✓ ' : ''}依討論度 (回覆數)`, onClick: () => { this.sortMode = 'replies'; this.renderMailList(); } }
          ]);
          break;
        case 'load-more':
          this.requestMoreFeedPosts();
          break;
        case 'expand-sub-replies': {
          const replyId = el.dataset.replyId;
          const res = window.TO_PARSER?.triggerExpandSubReplies(replyId);
          if (res?.ok) {
            this.showToast('正在展開樓中樓回覆…');
            setTimeout(() => window.TO_CONTENT?.forceRescrape(), 450);
            setTimeout(() => window.TO_CONTENT?.forceRescrape(), 1300);
          } else {
            const replyObj = Array.from(this.repliesByPostId.values()).flat().find((r) => r.id === replyId);
            if (replyObj) {
              this.navigatedDetailFromFeed = true;
              this.loadingRepliesId = replyObj.id;
              this.selectedPostId = replyObj.id;
              window.TO_PARSER?.navigateToPostDetail(replyObj);
              this.showToast('正在開啟子討論串…');
            }
          }
          break;
        }
        case 'open-reply-thread': {
          const replyId = el.dataset.replyId;
          const replyObj = Array.from(this.repliesByPostId.values()).flat().find((r) => r.id === replyId);
          if (!replyObj) return;
          const inlineRes = window.TO_PARSER?.triggerExpandSubReplies(replyId);
          if (inlineRes?.ok) {
            this.showToast('正在展開子回覆…');
            setTimeout(() => window.TO_CONTENT?.forceRescrape(), 500);
            setTimeout(() => window.TO_CONTENT?.forceRescrape(), 1300);
            return;
          }
          this.navigatedDetailFromFeed = true;
          this.loadingRepliesId = replyObj.id;
          this.selectedPostId = replyObj.id;
          window.TO_PARSER?.navigateToPostDetail(replyObj);
          this.showToast('正在開啟此留言的子回覆串…');
          break;
        }
        case 'load-more-replies':
          window.TO_PARSER?.loadMoreReplies();
          this.showToast('正在載入更多回覆…');
          setTimeout(() => window.TO_CONTENT?.forceRescrape(), 700);
          setTimeout(() => window.TO_CONTENT?.forceRescrape(), 1700);
          break;
        case 'copy-link': {
          const url = el.dataset.url;
          if (url && navigator.clipboard) {
            navigator.clipboard.writeText(url).then(() => this.showToast('已複製貼文連結')).catch(() => {});
          }
          break;
        }
        case 'discard-compose':
          this.activeRail = 'mail';
          this.renderReadingPane();
          break;
        case 'save-draft':
          this.showToast('已將草稿儲存至「草稿」資料夾');
          break;
        case 'live-video-toggle': {
          e.stopPropagation();
          const videoKey = el.dataset.videoKey;
          const wrap = el.closest('.to-live-video');
          if (videoKey && wrap) this.startOrToggleLiveVideo(videoKey, wrap);
          break;
        }
        case 'live-video-mute': {
          e.stopPropagation();
          const videoKey = el.dataset.videoKey;
          const wrap = el.closest('.to-live-video');
          if (videoKey && wrap) this.toggleLiveVideoMute(videoKey, wrap);
          break;
        }
        case 'live-video-fullscreen': {
          e.stopPropagation();
          const wrap = el.closest('.to-live-video');
          if (wrap) this.toggleLiveVideoFullscreen(wrap);
          break;
        }
      }
    }

    openDropdown(anchorEl, items) {
      const rect = anchorEl.getBoundingClientRect();
      this.dropdown = {
        top: Math.min(window.innerHeight - 160, rect.bottom + 4),
        left: Math.min(window.innerWidth - 220, Math.max(8, rect.left)),
        items
      };
      this.renderDropdown();
    }

    showToast(msg) {
      if (!this.root) return;
      const el = this.root.querySelector('#to-toast');
      if (!el) return;
      el.textContent = msg;
      el.classList.add('show');
      clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
    }

    renderAll() {
      if (!this.root) return;
      this._lastReadingFp = '';
      this._lastListFp = '';
      this._invalidateReadingLayers();
      const searchInput = this.root.querySelector('.to-search-input');
      if (searchInput) {
        searchInput.placeholder = this.isGmail() ? '搜尋郵件' : '搜尋郵件、寄件者或主題...';
      }
      const avatar = this.root.querySelector('#to-gm-avatar');
      if (avatar) {
        const acct = this.settings.accountEmail || 'work@company.com.tw';
        avatar.textContent = (acct[0] || 'W').toUpperCase();
        avatar.title = `Google 帳戶\n${acct}`;
      }
      const badge = this.root.querySelector('#to-status-badge');
      if (badge) {
        badge.textContent = this.bossMode ? '工作模式 (Esc 返回)' : '已同步';
        badge.classList.toggle('boss-on', this.bossMode);
      }
      this.renderRail();
      this.renderRibbon();
      this.renderFolders();
      this.renderMailList();
      this.renderReadingPane();
      this.renderModal();
      this.renderDropdown();
    }

    renderRail() {
      const rail = this.root.querySelector('#to-app-rail');
      if (!rail) return;
      if (this.isGmail()) {
        // Gmail's right-hand side panel (Calendar / Keep / Tasks / Contacts).
        setHtml(rail, `
          <button class="to-rail-btn ${this.activeRail === 'calendar' ? 'active' : ''}" data-action="rail-switch" data-rail="calendar" title="日曆">${GM.railCalendar}</button>
          <button class="to-rail-btn" data-action="select-folder" data-folder="hot" title="Keep">${GM.railKeep}</button>
          <button class="to-rail-btn ${this.activeRail === 'todo' ? 'active' : ''}" data-action="rail-switch" data-rail="todo" title="Tasks">${GM.railTasks}</button>
          <button class="to-rail-btn ${this.activeRail === 'contacts' ? 'active' : ''}" data-action="rail-switch" data-rail="contacts" title="聯絡人">${GM.railContacts}</button>
          <div class="to-gm-rail-sep"></div>
          <button class="to-rail-btn" data-action="rail-switch" data-rail="apps" data-has-dropdown="1" title="取得外掛程式">${GM.plus}</button>
        `);
        return;
      }
      setHtml(rail, `
        <button class="to-rail-btn ${this.activeRail === 'mail' ? 'active' : ''}" data-action="rail-switch" data-rail="mail" title="郵件">${ICONS.mailRail}</button>
        <button class="to-rail-btn ${this.activeRail === 'calendar' ? 'active' : ''}" data-action="rail-switch" data-rail="calendar" title="行事曆">${ICONS.calendarRail}</button>
        <button class="to-rail-btn" data-action="rail-switch" data-rail="boss" title="Copilot / 老闆鍵 (Esc)">${ICONS.copilot}</button>
        <button class="to-rail-btn ${this.activeRail === 'contacts' ? 'active' : ''}" data-action="rail-switch" data-rail="contacts" title="連絡人">${ICONS.peopleRail}</button>
        <button class="to-rail-btn ${this.activeRail === 'todo' ? 'active' : ''}" data-action="rail-switch" data-rail="todo" title="To Do (已標記旗標)">${ICONS.todoRail}</button>
        <button class="to-rail-btn" data-action="select-folder" data-folder="hot" title="重點討論">${ICONS.notesRail}</button>
        <button class="to-rail-btn" data-action="select-folder" data-folder="external" title="OneDrive (含附件貼文)">${ICONS.cloudRail}</button>
        <div class="to-rail-spacer"></div>
        <button class="to-rail-btn" data-action="rail-switch" data-rail="apps" data-has-dropdown="1" title="更多應用程式與設定">${ICONS.appsRail}</button>
      `);
    }

    renderRibbon() {
      const row = this.root.querySelector('#to-ribbon-row');
      if (!row) return;
      const sel = this.getSelectedPost();
      const hasSel = Boolean(sel);
      const isFlagged = sel && !this.bossMode && this.flaggedIds.has(sel.id);

      setHtml(row, `
        <div class="to-ribbon">
          <div class="to-new-mail-group">
            <button class="to-new-mail-btn" data-action="new-mail">${ICONS.compose}<span>新郵件</span></button>
            <button class="to-new-mail-caret" data-action="new-mail-menu" data-has-dropdown="1" title="更多選項">${ICONS.caretDown}</button>
          </div>
          <div class="to-ribbon-sep"></div>
          <button class="to-ribbon-btn" data-action="delete-selected" ${hasSel ? '' : 'disabled'} title="${this.activeFolder === 'deleted' ? '還原項目' : '刪除 / 隱藏此貼文'}">${ICONS.trash}</button>
          <button class="to-ribbon-btn" data-action="delete-selected" ${hasSel ? '' : 'disabled'} title="封存">${ICONS.archive}</button>
          <button class="to-ribbon-btn" data-action="mark-read-toggle" title="清理">${ICONS.sweep}</button>
          <div class="to-ribbon-sep"></div>
          <button class="to-ribbon-btn" data-action="load-replies" data-post-id="${sel?.id || ''}" ${hasSel && !this.bossMode ? '' : 'disabled'} title="展開回覆串">${ICONS.reply}</button>
          <button class="to-ribbon-btn" data-action="forward-post" data-post-id="${sel?.id || ''}" ${hasSel && !this.bossMode ? '' : 'disabled'} title="轉寄（以私訊傳送給連絡人）">${ICONS.forward}</button>
          <div class="to-ribbon-sep"></div>
          <button class="to-ribbon-btn" data-action="quick-steps" data-has-dropdown="1">${ICONS.bolt}<span>快速步驟</span>${ICONS.caretDown}</button>
          <div class="to-ribbon-sep"></div>
          <button class="to-ribbon-btn" data-action="mark-read-toggle">${ICONS.markRead}<span>${hasSel ? '已讀取/未讀取' : '全部標記為已讀取'}</span></button>
          <button class="to-ribbon-btn ${isFlagged ? 'active' : ''}" data-action="flag-selected" data-post-id="${sel?.id || ''}" ${hasSel && !this.bossMode ? '' : 'disabled'} title="標記旗標">${isFlagged ? ICONS.flagFilled : ICONS.flag}</button>
          <div class="to-ribbon-sep"></div>
          <button class="to-ribbon-btn" data-action="list-refresh" title="同步最新郵件">${ICONS.refresh}<span>同步</span></button>
        </div>
        <button class="to-copilot-orb ${this.bossMode ? 'boss-active' : ''}" data-action="boss-toggle" title="Copilot / 老闆鍵 (Esc)">
          ${ICONS.copilot}
        </button>
      `);
    }

    renderFolders() {
      const pane = this.root.querySelector('#to-folder-pane');
      if (!pane) return;
      pane.classList.toggle('collapsed', this.folderCollapsed);

      const allActive = this.feedOrder
        .map((id) => this.feedPosts.get(id))
        .filter((p) => p && !this.deletedIds.has(p.id));

      const unreadCount = this.bossMode
        ? (window.TO_FAKE_EMAILS || []).filter((m) => m.unread).length
        : allActive.filter((p) => !this.readIds.has(p.id)).length;
      const mediaCount = this.bossMode ? 142 : allActive.filter((p) => p.hasMedia || p.linkCards.length > 0).length;
      const hotCount = this.bossMode ? 18 : allActive.filter((p) => this.flaggedIds.has(p.id) || p.likeCountNum >= 100 || p.hasReplyCountNum >= 20).length;
      const delCount = this.bossMode ? 6 : this.deletedIds.size;
      const dmUnread = this.dmConversations.filter((c) => c.unread).length;
      const accountLabel = escapeHtml(this.settings.accountEmail || 'work@company.com.tw');

      if (this.isGmail()) {
        const onMail = this.activeRail === 'mail';
        const nav = (opts) => `
          <button class="to-folder-item ${opts.active ? 'active' : ''} ${opts.bold ? 'bold' : ''}" data-action="${opts.action}" ${opts.attrs || ''}>
            ${opts.icon}
            <span class="to-folder-name">${opts.label}</span>
            <span class="to-folder-count">${opts.count || ''}</span>
          </button>`;
        const folder = (id) => `data-folder="${id}"`;
        setHtml(pane, `
          <button class="to-gm-compose" data-action="new-mail">${GM.pencil}<span>撰寫</span></button>
          ${nav({ label: '收件匣', icon: GM.inbox, action: 'select-folder', attrs: folder('inbox'), active: onMail && this.activeFolder === 'inbox', count: unreadCount, bold: unreadCount > 0 })}
          ${nav({ label: '已加星號', icon: GM.star, action: 'rail-switch', attrs: 'data-rail="todo"', active: this.activeRail === 'todo' })}
          ${nav({ label: '已延後', icon: GM.clock, action: 'select-folder', attrs: folder('hot'), active: onMail && this.activeFolder === 'hot' })}
          ${nav({ label: '寄件備份', icon: GM.send, action: 'select-folder', attrs: folder('sent'), active: onMail && this.activeFolder === 'sent' })}
          ${nav({ label: '草稿', icon: GM.draft, action: 'new-mail', active: this.activeRail === 'compose', count: 1 })}
          ${nav({ label: '垃圾桶', icon: GM.trash, action: 'select-folder', attrs: folder('deleted'), active: onMail && this.activeFolder === 'deleted', count: delCount })}
          <div class="to-gm-labels-head"><span>標籤</span><button class="to-gm-iconbtn small" data-action="menu-view" data-has-dropdown="1" title="建立新標籤">${GM.plus}</button></div>
          ${nav({ label: '01_重點追蹤', icon: GM.labelDot('#f28b82'), action: 'select-folder', attrs: folder('hot'), count: hotCount })}
          ${nav({ label: '02_專案通知', icon: GM.labelDot('#fdcfe8'), action: 'select-folder', attrs: folder('external'), active: onMail && this.activeFolder === 'external', count: mediaCount })}
          ${this.bossMode ? '' : nav({ label: '03_最新趨勢話題', icon: GM.labelDot('#aecbfa'), action: 'select-folder', attrs: folder('trending'), active: onMail && this.activeFolder === 'trending', count: this.sidebarTrending.length })}
          ${this.bossMode ? '' : nav({ label: '04_追蹤建議', icon: GM.labelDot('#a8dab5'), action: 'select-folder', attrs: folder('suggested'), active: onMail && this.activeFolder === 'suggested', count: this.sidebarSuggested.length })}
          ${this.bossMode ? '' : nav({ label: '05_即時通訊', icon: GM.labelDot('#d7aefb'), action: 'select-folder', attrs: folder('messages'), active: onMail && this.activeFolder === 'messages', count: dmUnread, bold: dmUnread > 0 })}
          ${nav({ label: '99_noreply', icon: GM.labelDot('#8ab4f8'), action: 'boss-toggle', count: 5 })}
        `);
        return;
      }

      setHtml(pane, `
        <div class="to-folder-section-title">${ICONS.caretDown}<span>我的最愛</span></div>
        <button class="to-folder-item ${this.activeFolder === 'inbox' && this.activeRail === 'mail' ? 'active' : ''}" data-action="select-folder" data-folder="inbox">
          ${ICONS.inbox}
          <span class="to-folder-name">收件匣</span>
          <span class="to-folder-count">${unreadCount || ''}</span>
        </button>
        <button class="to-folder-item ${this.activeFolder === 'sent' ? 'active' : ''}" data-action="select-folder" data-folder="sent">
          ${ICONS.sent}
          <span class="to-folder-name">寄件備份</span>
        </button>
        <button class="to-folder-item ${this.activeFolder === 'deleted' ? 'active' : ''}" data-action="select-folder" data-folder="deleted">
          ${ICONS.trash}
          <span class="to-folder-name">已刪除的項目</span>
          <span class="to-folder-count">${delCount || ''}</span>
        </button>
        <button class="to-folder-item ${this.activeFolder === 'hot' ? 'active' : ''}" data-action="select-folder" data-folder="hot">
          ${ICONS.folder}
          <span class="to-folder-name">01_重點追蹤</span>
          <span class="to-folder-count">${hotCount || ''}</span>
        </button>
        <button class="to-folder-item ${this.activeFolder === 'external' ? 'active' : ''}" data-action="select-folder" data-folder="external">
          ${ICONS.folderPink}
          <span class="to-folder-name">02_專案通知</span>
          <span class="to-folder-count">${mediaCount || ''}</span>
        </button>
        ${this.bossMode ? '' : `
        <button class="to-folder-item ${this.activeFolder === 'trending' ? 'active' : ''}" data-action="select-folder" data-folder="trending">
          ${ICONS.folder}
          <span class="to-folder-name">03_最新趨勢話題</span>
          <span class="to-folder-count">${this.sidebarTrending.length || ''}</span>
        </button>
        <button class="to-folder-item ${this.activeFolder === 'suggested' ? 'active' : ''}" data-action="select-folder" data-folder="suggested">
          ${ICONS.folder}
          <span class="to-folder-name">04_追蹤建議</span>
          <span class="to-folder-count">${this.sidebarSuggested.length || ''}</span>
        </button>
        <button class="to-folder-item ${this.activeFolder === 'messages' ? 'active' : ''}" data-action="select-folder" data-folder="messages">
          ${ICONS.folder}
          <span class="to-folder-name">05_即時通訊</span>
          <span class="to-folder-count">${dmUnread || ''}</span>
        </button>`}

        <div class="to-folder-divider"></div>

        <div class="to-folder-section-title">${ICONS.caretDown}<span title="${accountLabel}">${accountLabel}</span></div>
        <button class="to-folder-item ${this.activeFolder === 'inbox' && this.activeRail === 'mail' ? 'active' : ''}" data-action="select-folder" data-folder="inbox">
          ${ICONS.inbox}
          <span class="to-folder-name">收件匣</span>
          <span class="to-folder-count">${unreadCount || ''}</span>
        </button>
        <button class="to-folder-item ${this.activeRail === 'compose' ? 'active' : ''}" data-action="new-mail">
          ${ICONS.draft}
          <span class="to-folder-name">草稿</span>
          <span class="to-folder-count muted">[1]</span>
        </button>
        <button class="to-folder-item ${this.activeFolder === 'sent' ? 'active' : ''}" data-action="select-folder" data-folder="sent">
          ${ICONS.sent}
          <span class="to-folder-name">寄件備份</span>
        </button>
        <button class="to-folder-item ${this.activeFolder === 'deleted' ? 'active' : ''}" data-action="select-folder" data-folder="deleted">
          ${ICONS.trash}
          <span class="to-folder-name">已刪除的項目</span>
          <span class="to-folder-count">${delCount || ''}</span>
        </button>
        <button class="to-folder-item" data-action="boss-toggle">
          ${ICONS.folder}
          <span class="to-folder-name">00_系統公告</span>
          <span class="to-folder-count muted">5</span>
        </button>
      `);
    }

    renderMailList() {
      const header = this.root.querySelector('#to-list-header');
      const scrollEl = this.root.querySelector('#to-list-scroll');
      if (!header || !scrollEl) return;

      const folderTitles = {
        inbox: '收件匣',
        external: '02_專案通知',
        hot: '01_重點追蹤',
        trending: '03_最新趨勢話題',
        suggested: '04_追蹤建議',
        messages: '05_即時通訊',
        sent: '寄件備份',
        deleted: '已刪除的項目'
      };
      const titleText =
        this.activeRail === 'todo' ? '已標記旗標' :
        this.activeRail === 'contacts' ? '聯絡人清單' :
        this.authorFilter ? `@${this.authorFilter}` :
        this.topicFilter ? `# ${this.topicFilter.label}` :
        folderTitles[this.activeFolder] || '收件匣';

      setHtml(header, this.isGmail() ? this.buildGmailHeaderHtml(titleText) : `
        <div class="to-list-title-wrap">
          <span class="to-list-title">${escapeHtml(titleText)}</span>
          ${ICONS.star}
          ${this.authorFilter || this.topicFilter ? `<button class="to-outline-btn" data-action="clear-author-filter" style="height:22px;font-size:11px">全部</button>` : ''}
        </div>
        <div class="to-list-actions">
          <button class="to-icon-btn" data-action="list-refresh" title="載入最新/更多郵件">${ICONS.refresh}</button>
          <button class="to-icon-btn ${this.filterMode !== 'all' ? 'active' : ''}" data-action="list-filter" data-has-dropdown="1" title="篩選郵件">${ICONS.filter}</button>
          <button class="to-icon-btn ${this.sortMode !== 'default' ? 'active' : ''}" data-action="list-sort" data-has-dropdown="1" title="排序方式">${ICONS.sort}</button>
        </div>
      `);

      if (this.isMessagesFolder()) {
        this.renderDmList(scrollEl);
        return;
      }

      if (this.isSideFolder()) {
        const items = this.getSideItems();
        if (!items.length) {
          setHtml(scrollEl, `
            <div class="to-empty-list">
              <div>${this.activeFolder === 'trending' ? '尚未同步到趨勢話題' : '尚未同步到追蹤建議'}</div>
              <div style="margin-top:8px;font-size:12px;color:var(--to-text-muted)">請回到「收件匣」首頁並將視窗放寬，Threads 才會載入右側資訊</div>
            </div>
          `);
          return;
        }
        patchKeyedChildren(scrollEl, items.map((it) => {
          const isSelected = it.id === this.selectedSideId;
          const sender = it.kind === 'trending' ? it.title : it.username;
          const subject = it.kind === 'trending' ? it.summary : (it.displayName || it.username);
          const preview = it.kind === 'trending' ? '' : it.bio;
          const meta = it.kind === 'trending' ? it.countLabel : (it.isFollowing ? '追蹤中' : it.followersLabel);
          return {
            key: it.id,
            html: `
              <div class="to-mail-row ${isSelected ? 'selected' : ''}" data-action="select-side" data-side-id="${escapeHtml(it.id)}">
                <div class="to-mail-chevron">${ICONS.caretRight}</div>
                <div class="to-mail-content">
                  <div class="to-mail-top">
                    <span class="to-mail-sender">${escapeHtml(sender)}</span>
                  </div>
                  <div class="to-mail-mid">
                    <span class="to-mail-subject">${escapeHtml(subject)}</span>
                    <span class="to-mail-time">${escapeHtml(meta)}</span>
                  </div>
                  ${preview ? `<div class="to-mail-preview">${escapeHtml(preview)}</div>` : ''}
                </div>
              </div>
            `
          };
        }));
        return;
      }

      if (this.activeRail === 'contacts' && !this.bossMode) {
        const authors = new Map();
        for (const id of this.feedOrder) {
          const p = this.feedPosts.get(id);
          if (!p) continue;
          authors.set(p.author, (authors.get(p.author) || 0) + 1);
        }
        const entries = Array.from(authors.entries());
        setHtml(scrollEl, entries.length
          ? entries.map(([name, cnt]) => `
              <div class="to-mail-row" data-action="filter-author" data-author="${escapeHtml(name)}">
                <div class="to-reply-avatar" style="background:${this.feedPosts.get(this.feedOrder.find(i => this.feedPosts.get(i)?.author === name))?.avatarColor || '#1b4d7a'}">${escapeHtml((name[0] || 'U').toUpperCase())}</div>
                <div class="to-mail-content">
                  <div class="to-mail-top">
                    <span class="to-mail-sender">${escapeHtml(name)}</span>
                    <span class="to-mail-time">${cnt} 封</span>
                  </div>
                  <div class="to-mail-preview">${escapeHtml(name)}@threads.mail</div>
                </div>
              </div>
            `).join('')
          : `<div class="to-empty-list">尚未同步到任何聯絡人</div>`);
        return;
      }

      const posts = this.getVisiblePosts();
      if (!posts.length) {
        setHtml(scrollEl, `
          <div class="to-empty-list">
            <div>${this.feedOrder.length === 0 ? '正在從伺服器同步郵件中…' : '此資料夾目前沒有符合條件的郵件'}</div>
            <div style="margin-top:12px">
              <button class="to-load-more-btn" data-action="load-more">重新同步 / 載入更多</button>
            </div>
          </div>
        `);
        return;
      }

      const bucketsOrder = ['今天', '昨天', '本週', '更早'];
      const normBucket = (p) => (bucketsOrder.includes(p.bucket) ? p.bucket : '今天');

      // groups: [{ bucket, items }]
      let groups;
      if (!this.bossMode && this.sortMode === 'default') {
        // Feed order ("stack"): Threads' For-you feed isn't chronological, so
        // fixed date buckets would insert newly loaded posts into the top
        // groups and shove the whole list around. Keep feed order and start a
        // new header only when the bucket changes, so new posts append at the end.
        groups = [];
        for (const p of posts) {
          const b = normBucket(p);
          const last = groups[groups.length - 1];
          if (last && last.bucket === b) last.items.push(p);
          else groups.push({ bucket: b, items: [p] });
        }
      } else {
        const grouped = new Map(bucketsOrder.map((b) => [b, []]));
        for (const p of posts) grouped.get(normBucket(p)).push(p);
        groups = bucketsOrder
          .map((b) => ({ bucket: b, items: grouped.get(b) }))
          .filter((g) => g.items.length);
      }

      const selectedId = this.bossMode ? this.bossSelectedId : this.selectedPostId;
      const isOffHome = !this.bossMode && Boolean(window.TO_PARSER && !window.TO_PARSER.isOnHomeFeed());
      const blocks = [];

      if (isOffHome) {
        blocks.push({
          key: 'banner',
          html: `
          <div class="to-subpage-banner">
            <span>目前位於單一討論串／子頁面</span>
            <button class="to-subpage-btn" data-action="go-home-feed">返回收件匣載入全部</button>
          </div>
        `
        });
      }

      const gmail = this.isGmail();
      for (const { bucket: bucketName, items } of groups) {
        // Gmail's inbox has no date group headers.
        if (!gmail) {
          // Keyed by the first post of the group so the header node survives appends.
          blocks.push({
            key: `h:${bucketName}:${items[0].id}`,
            html: `<div class="to-bucket-header">${ICONS.caretDown}<span>${bucketName}</span></div>`
          });
        }

        for (const p of items) {
          if (gmail) {
            blocks.push({ key: `p:${p.id}`, html: this.buildGmailRowHtml(p, p.id === selectedId) });
            continue;
          }
          const isUnread = p.isBossMock ? Boolean(p.unread) : !this.readIds.has(p.id);
          const isSelected = p.id === selectedId;
          const isFlagged = !p.isBossMock && this.flaggedIds.has(p.id);
          const subject = this.formatSubject(p);

          blocks.push({
            key: `p:${p.id}`,
            html: `
            <div class="to-mail-row ${isUnread ? 'unread' : ''} ${isSelected ? 'selected' : ''}" data-action="select-mail" data-post-id="${escapeHtml(p.id)}">
              <div class="to-mail-chevron">${ICONS.caretRight}</div>
              <div class="to-mail-content">
                <div class="to-mail-top">
                  <span class="to-mail-sender">${escapeHtml(p.author)}</span>
                  <span class="to-mail-badges">
                    ${p.hasMedia ? ICONS.clip : ''}
                    ${isFlagged ? ICONS.flagFilled : ''}
                  </span>
                </div>
                <div class="to-mail-mid">
                  <span class="to-mail-subject">${escapeHtml(subject)}</span>
                  <span class="to-mail-time">${escapeHtml(p.timeLabel)}</span>
                </div>
                <div class="to-mail-preview">${escapeHtml(p.preview)}</div>
              </div>
            </div>
          `
          });
        }
      }

      if (!this.bossMode) {
        blocks.push({
          key: 'footer',
          html: `
          <div class="to-list-footer">
            <button class="to-load-more-btn" data-action="${isOffHome ? 'go-home-feed' : 'load-more'}">
              ${
                this.loadingMore
                  ? '正在從伺服器同步更多郵件…'
                  : isOffHome
                    ? '返回「收件匣」載入其他郵件'
                    : '載入更多郵件'
              }
            </button>
          </div>
        `
        });
      }

      // Patch rows in place instead of rewriting innerHTML: appended posts are
      // just inserted at the end, so scroll position / momentum is untouched.
      patchKeyedChildren(scrollEl, blocks);
    }

    renderReadingPane() {
      const pane = this.root.querySelector('#to-reading-pane');
      if (!pane) return;

      if (this.activeRail === 'calendar') {
        const fp = 'rail:calendar';
        if (this._lastReadingFp === fp) return;
        this._lastReadingFp = fp;
        this._invalidateReadingLayers();
        this.stopActiveLiveVideo();
        pane.classList.remove('empty-wallpaper');
        const items = window.TO_FAKE_CALENDAR || [];
        pane.innerHTML = `
          <div class="to-reading-card">
            <div class="to-reading-subject-bar">
              <div class="to-reading-subject">今日行事曆排程 — ${new Date().toLocaleDateString('zh-TW', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' })}</div>
            </div>
            <div class="to-calendar-view">
              ${items.map((ev) => `
                <div class="to-cal-item">
                  <div class="to-cal-bar" style="background:${ev.color}"></div>
                  <div>
                    <div style="font-size:12px;color:var(--to-text-muted)">${escapeHtml(ev.time)}</div>
                    <div style="font-size:14.5px;font-weight:600;margin:2px 0">${escapeHtml(ev.title)}</div>
                    <div style="font-size:12.5px;color:var(--to-text-secondary)">${escapeHtml(ev.location)}</div>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        `;
        return;
      }

      if (this.activeRail === 'compose') {
        const fp = 'rail:compose';
        if (this._lastReadingFp === fp) return;
        this._lastReadingFp = fp;
        this._invalidateReadingLayers();
        this.stopActiveLiveVideo();
        pane.classList.remove('empty-wallpaper');
        pane.innerHTML = `
          <div class="to-reading-card">
            <div class="to-reading-subject-bar" style="display:flex;justify-content:space-between;align-items:center">
              <div class="to-reading-subject">新郵件草稿</div>
              <div style="display:flex;gap:8px">
                <button class="to-outline-btn" data-action="save-draft">儲存草稿</button>
                <button class="to-outline-btn" data-action="discard-compose">關閉</button>
              </div>
            </div>
            <div class="to-compose-view">
              <div class="to-compose-field"><label>收件者</label><input type="text" placeholder="輸入收件者信箱..." /></div>
              <div class="to-compose-field"><label>副本</label><input type="text" placeholder="選填" /></div>
              <div class="to-compose-field"><label>主旨</label><input type="text" placeholder="新增主旨" /></div>
              <textarea class="to-compose-textarea" placeholder="在此輸入郵件內容或工作筆記..."></textarea>
            </div>
          </div>
        `;
        return;
      }

      if (this.forward && !this.bossMode && this.activeRail === 'mail') {
        this.renderForwardPane(pane);
        return;
      }

      if (this.isMessagesFolder()) {
        this.renderDmPane(pane);
        return;
      }

      if (this.isSideFolder()) {
        const item = this.getSelectedSideItem();
        const fp = item ? `side:${JSON.stringify(item)}` : 'empty';
        if (this._lastReadingFp === fp) return;
        this._lastReadingFp = fp;
        this._invalidateReadingLayers();
        this.stopActiveLiveVideo();
        if (!item) {
          pane.classList.add('empty-wallpaper');
          pane.innerHTML = '';
          return;
        }
        pane.classList.remove('empty-wallpaper');
        const isTopic = item.kind === 'trending';
        const name = isTopic ? '趨勢摘要通知' : item.username;
        const letter = isTopic ? '#' : item.avatarLetter;
        const color = isTopic ? '#1e6091' : item.avatarColor;
        const subject = isTopic ? item.title : `連絡人建議：${item.displayName || item.username}`;
        const body = isTopic
          ? `<p>${escapeHtml(item.summary || '（無摘要）')}</p><p style="color:var(--to-text-muted)">${escapeHtml(item.countLabel)}</p>`
          : `<p><b>${escapeHtml(item.displayName || item.username)}</b> (@${escapeHtml(item.username)})</p>
             ${item.bio ? `<p style="white-space:pre-line">${escapeHtml(item.bio)}</p>` : ''}
             ${item.followersLabel ? `<p style="color:var(--to-text-muted)">${escapeHtml(item.followersLabel)}</p>` : ''}`;
        pane.innerHTML = `
          <div class="to-reading-card">
            <div class="to-reading-subject-bar">
              <div class="to-reading-subject-line">
                <span class="to-reading-subject">${escapeHtml(subject)}</span>
              </div>
            </div>
            <div class="to-reading-scroll">
              <div class="to-sender-card">
                <div class="to-sender-header">
                  <div class="to-sender-left">
                    <div class="to-avatar-circle" style="background:${color}">${escapeHtml(letter)}</div>
                    <div class="to-sender-meta">
                      <div class="to-sender-name-row">
                        <span class="to-sender-name">${escapeHtml(name)}</span>
                        ${isTopic ? '' : `<span class="to-sender-email">&lt;${escapeHtml(item.username)}@threads.mail&gt;</span>`}
                      </div>
                    </div>
                  </div>
                </div>
                <div class="to-email-body">
                  ${body}
                  <div style="display:flex;gap:8px;margin-top:16px">
                    <button class="to-outline-btn" data-action="side-open">${isTopic ? '載入相關郵件' : '檢視此寄件者的郵件'}</button>
                    ${isTopic ? '' : `<button class="to-outline-btn" data-action="side-follow">${item.isFollowing ? '追蹤中 ✓' : '加入連絡人 (追蹤)'}</button>`}
                  </div>
                </div>
              </div>
            </div>
          </div>
        `;
        return;
      }

      const post = this.getSelectedPost();
      if (!post) {
        const fp = 'empty';
        if (this._lastReadingFp === fp) return;
        this._lastReadingFp = fp;
        this._invalidateReadingLayers();
        this.stopActiveLiveVideo();
        pane.classList.add('empty-wallpaper');
        pane.innerHTML = '';
        return;
      }

      const subject = this.formatSubject(post);
      const recipient = escapeHtml(this.settings.recipientName || '目前使用者');

      if (post.isBossMock) {
        const fp = `boss:${post.id}:${recipient}`;
        if (this._lastReadingFp === fp) return;
        this._lastReadingFp = fp;
        this._invalidateReadingLayers();
        this.stopActiveLiveVideo();
        pane.classList.remove('empty-wallpaper');
        pane.innerHTML = `
          <div class="to-reading-card">
            <div class="to-reading-subject-bar">
              <div class="to-reading-subject-line">
                <span class="to-reading-subject">${escapeHtml(subject)}</span>
                <button class="to-summary-pill" data-action="boss-toggle">${ICONS.summary}<span>摘要此電子郵件</span></button>
              </div>
            </div>
            <div class="to-reading-scroll">
              <div class="to-sender-card">
                <div class="to-sender-header">
                  <div class="to-sender-left">
                    <div class="to-avatar-circle" style="background:${post.avatarColor}">${escapeHtml(post.avatarLetter)}</div>
                    <div class="to-sender-meta">
                      <div class="to-sender-name-row">
                        <span class="to-sender-name">${escapeHtml(post.author)}</span>
                        <span class="to-sender-email">&lt;${escapeHtml(post.email)}&gt;</span>
                      </div>
                      <div class="to-recipient-row">
                        <span>收件者:</span>
                        <span class="to-online-dot"></span>
                        <span>${recipient}</span>
                      </div>
                    </div>
                  </div>
                  <div class="to-sender-right">
                    <div class="to-mail-actions-row">
                      <button class="to-action-pill" title="反應">${ICONS.smile}</button>
                      <button class="to-action-pill" title="回覆">${ICONS.reply}</button>
                      <button class="to-action-pill" title="轉寄">${ICONS.forward}</button>
                      <button class="to-action-pill" data-action="close-reading" title="關閉預覽窗格">${ICONS.close}</button>
                    </div>
                    <div class="to-sender-date">${escapeHtml(post.fullTimeLabel)}</div>
                  </div>
                </div>
                ${post.blockedBanner ? `
                  <div class="to-blocked-banner">
                    <div class="to-blocked-banner-left">${ICONS.info}<span>已封鎖影像和指令碼。</span></div>
                    <div class="to-blocked-banner-btns">
                      <button class="to-outline-btn">顯示內容</button>
                      <button class="to-outline-btn">報告 ${ICONS.caretDown}</button>
                    </div>
                  </div>
                ` : ''}
                ${post.bodyHtml}
              </div>
            </div>
          </div>
        `;
        return;
      }

      const isRevealed = !this.settings.blurMedia || this.revealedMediaIds.has(post.id);
      const isSummaryOpen = this.summaryOpenIds.has(post.id);
      const isFlagged = this.flaggedIds.has(post.id);
      const replies = this.repliesByPostId.get(post.id) || [];
      const isRepliesOpen = this.expandedRepliesIds.has(post.id);
      // Still "loading" while the empty-replies retry loop is pending, so the
      // pane shows the loading message instead of a premature empty state.
      const isLoadingReplies = this.loadingRepliesId === post.id ||
        (isRepliesOpen && !replies.length && this._emptyReplyRetries?.postId === post.id && !this._emptyReplyRetries.done);

      const replySig = isRepliesOpen
        ? replies.map((r) => `${r.id}:${r.replyDepth}:${r.likeCount}:${r.isLiked}:${r.hasExpandReplies}:${r.linkCards?.length || 0}`).join('|')
        : '';
      // Two-layer fingerprint: the main card and the replies slot change on
      // different schedules. While Threads streams replies in batches, only
      // the slot is patched — rewriting the whole pane on every pass was the
      // visible flicker.
      const mainFp = [
        post.id,
        subject,
        recipient,
        post.bodyText,
        post.images.map((i) => i.src).join(','),
        post.videos.map((v) => v.src || v.videoKey || '').join(','),
        (post.linkCards || []).map((c) => c.url).join(','),
        post.likeCount,
        post.replyCount,
        post.repostCount,
        post.isLiked,
        isRevealed,
        this.settings.hoverPeek,
        isSummaryOpen,
        isFlagged,
        isRepliesOpen
      ].join('§');
      const repliesFp = isRepliesOpen ? `${isLoadingReplies ? 'L' : ''}${replySig}` : '';

      // The mail view is tracked by the two layers above; still move
      // _lastReadingFp off the previous screen's value, or returning to that
      // screen (close-reading -> 'empty', new-mail -> 'rail:compose') would be
      // skipped as "unchanged".
      this._lastReadingFp = 'mail';

      if (this._lastMainFp === mainFp) {
        if (this._lastRepliesFp === repliesFp) return;
        // Only the replies changed: patch the slot in place, keep scroll.
        this._lastRepliesFp = repliesFp;
        const scrollEl = pane.querySelector('.to-reading-scroll');
        const prevTop = scrollEl ? scrollEl.scrollTop : 0;
        const slot = pane.querySelector('#to-replies-slot');
        if (slot) {
          setHtml(slot, this.renderRepliesHtml(replies, isLoadingReplies, isRevealed, post.id));
        }
        if (scrollEl) scrollEl.scrollTop = prevTop;
        return;
      }
      this._lastMainFp = mainFp;
      this._lastRepliesFp = repliesFp;
      pane.classList.remove('empty-wallpaper');

      const prevReadingScrollEl = pane.querySelector('.to-reading-scroll');
      const samePost = this._lastRenderedReadingId === post.id;
      const prevReadingScrollTop =
        prevReadingScrollEl && samePost
          ? prevReadingScrollEl.scrollTop
          : 0;

      // Preserve an actively playing live video across same-post re-renders
      // (e.g. liking or toggling summary); stop & mute it on post change or re-blur.
      let resumeLiveSession = null;
      if (this.activeLiveVideo) {
        if (samePost && isRevealed) {
          resumeLiveSession = this.detachLiveVideoForRerender();
        } else {
          this.stopActiveLiveVideo();
        }
      }

      this._lastRenderedReadingId = post.id;
      const postHasLinkThumbs = (post.linkCards || []).some((c) => Boolean(c.thumb));
      const repliesHaveVisualMedia = replies.some(
        (r) => r.hasMedia || (r.linkCards || []).some((c) => Boolean(c.thumb))
      );
      const showMediaBanner = post.hasMedia || postHasLinkThumbs || (isRepliesOpen && repliesHaveVisualMedia);

      const mediaSummaryParts = [];
      if (post.images.length) mediaSummaryParts.push(`${post.images.length} 張圖片`);
      if (post.videos.length) mediaSummaryParts.push(`${post.videos.length} 段影片`);
      if (postHasLinkThumbs || (isRepliesOpen && repliesHaveVisualMedia)) {
        mediaSummaryParts.push('外部縮圖／回覆附件');
      }

      pane.innerHTML = `
        <div class="to-reading-card">
          <div class="to-reading-subject-bar">
            <div class="to-reading-subject-line">
              <span class="to-reading-subject">${escapeHtml(subject)}</span>
              <button class="to-summary-pill" data-action="toggle-summary" data-post-id="${escapeHtml(post.id)}">
                ${ICONS.summary}<span>摘要此電子郵件</span>
              </button>
            </div>
            ${isSummaryOpen ? `
              <div class="to-summary-box">
                <span>👍 讚數：<strong>${escapeHtml(post.likeCount || '0')}</strong></span>
                <span>💬 回覆：<strong>${escapeHtml(post.replyCount || '0')}</strong></span>
                <span>🔁 轉發：<strong>${escapeHtml(post.repostCount || '0')}</strong></span>
                ${post.topicTag ? `<span>🏷️ 分類：<strong>${escapeHtml(post.topicTag)}</strong></span>` : ''}
                <a href="${escapeHtml(post.url)}" target="_blank" rel="noopener noreferrer">在新分頁開啟原文 ↗</a>
              </div>
            ` : ''}
          </div>

          <div class="to-reading-scroll">
            <div class="to-sender-card">
              <div class="to-sender-header">
                <div class="to-sender-left">
                  <div class="to-avatar-circle" style="background:${post.avatarColor}">${escapeHtml(post.avatarLetter)}</div>
                  <div class="to-sender-meta">
                    <div class="to-sender-name-row">
                      <button class="to-sender-name" data-action="filter-author" data-author="${escapeHtml(post.author)}" title="篩選此作者的貼文">${escapeHtml(post.author)}</button>
                      <span class="to-sender-email">&lt;${escapeHtml(post.email)}&gt;</span>
                    </div>
                    <div class="to-recipient-row">
                      <span>收件者:</span>
                      <span class="to-online-dot"></span>
                      <span>${recipient}</span>
                    </div>
                  </div>
                </div>
                <div class="to-sender-right">
                  <div class="to-mail-actions-row">
                    <button class="to-action-pill ${post.isLiked ? 'liked' : ''}" data-action="like-post" data-post-id="${escapeHtml(post.id)}" title="按讚">
                      ${ICONS.smile}${post.likeCount ? `<span>${escapeHtml(post.likeCount)}</span>` : ''}
                    </button>
                    <button class="to-action-pill" data-action="load-replies" data-post-id="${escapeHtml(post.id)}" title="檢視回覆串">
                      ${ICONS.reply}${post.replyCount ? `<span>${escapeHtml(post.replyCount)}</span>` : ''}
                    </button>
                    <button class="to-action-pill" data-action="repost-post" data-post-id="${escapeHtml(post.id)}" title="轉發">
                      ${ICONS.forward}${post.repostCount ? `<span>${escapeHtml(post.repostCount)}</span>` : ''}
                    </button>
                    <button class="to-action-pill" data-action="forward-post" data-post-id="${escapeHtml(post.id)}" title="轉寄（以私訊傳送給連絡人）">
                      ${ICONS.sent}
                    </button>
                    <button class="to-action-pill ${isFlagged ? 'flagged' : ''}" data-action="flag-selected" data-post-id="${escapeHtml(post.id)}" title="標記旗標">
                      ${isFlagged ? ICONS.flagFilled : ICONS.flag}
                    </button>
                    <button class="to-action-pill" data-action="copy-link" data-url="${escapeHtml(post.url)}" title="複製連結">
                      ${ICONS.external}
                    </button>
                    <button class="to-action-pill" data-action="close-reading" title="關閉預覽窗格 (返回桌布)">
                      ${ICONS.close}
                    </button>
                  </div>
                  <div class="to-sender-date">${escapeHtml(post.fullTimeLabel)}</div>
                </div>
              </div>

              ${showMediaBanner ? `
                <div class="to-blocked-banner">
                  <div class="to-blocked-banner-left">
                    ${ICONS.info}
                    <span>${isRevealed ? `已顯示附件內容（${mediaSummaryParts.join('、')}）。` : `已封鎖影像和指令碼。（含 ${mediaSummaryParts.join('、')}，按空白鍵或點擊顯示）`}</span>
                  </div>
                  <div class="to-blocked-banner-btns">
                    <button class="to-outline-btn" data-action="toggle-reveal-media" data-post-id="${escapeHtml(post.id)}">
                      ${isRevealed ? '隱藏內容' : '顯示內容'}
                    </button>
                    ${post.images.length ? `
                      <button class="to-outline-btn" data-action="open-lightbox" data-post-id="${escapeHtml(post.id)}" data-index="0">
                        燈箱檢視
                      </button>
                    ` : ''}
                  </div>
                </div>
              ` : ''}

              <div class="to-email-body">
                ${post.topicTag ? `<div><span class="to-tag-pill"># ${escapeHtml(post.topicTag)}</span></div>` : ''}
                <div class="to-email-text">${post.bodyText ? linkifyText(post.bodyText) : '<span style="color:var(--to-text-muted)">（此貼文無文字內容）</span>'}</div>
                ${this.renderMediaHtml(post, isRevealed, post.id)}
                ${this.renderQuotedHtml(post.quotedPost, isRevealed, post.id)}
                ${this.renderLinkCardsHtml(post.linkCards, isRevealed)}

                <div class="to-thread-controls">
                  <button class="to-thread-btn" data-action="load-replies" data-post-id="${escapeHtml(post.id)}">
                    ${ICONS.reply}
                    <span>${
                      isLoadingReplies
                        ? '正在載入回覆串…'
                        : isRepliesOpen && replies.length
                          ? `收合回覆串 (${replies.length} 則)`
                          : `檢視回覆串${post.replyCount ? ` (${escapeHtml(post.replyCount)} 則)` : ''}`
                    }</span>
                  </button>
                  <button class="to-thread-btn" data-action="forward-post" data-post-id="${escapeHtml(post.id)}">
                    ${ICONS.sent}<span>轉寄</span>
                  </button>
                  <a href="${escapeHtml(post.url)}" target="_blank" rel="noopener noreferrer" style="font-size:12px;color:var(--to-text-muted)">開啟原文 ↗</a>
                </div>
              </div>
            </div>

            ${isRepliesOpen ? `<div id="to-replies-slot">${this.renderRepliesHtml(replies, isLoadingReplies, isRevealed, post.id)}</div>` : ''}
          </div>
        </div>
      `;

      const nextReadingScrollEl = pane.querySelector('.to-reading-scroll');
      if (nextReadingScrollEl && prevReadingScrollTop > 0) {
        nextReadingScrollEl.scrollTop = prevReadingScrollTop;
      }

      if (resumeLiveSession) {
        const nextWrap = Array.from(pane.querySelectorAll('.to-live-video'))
          .find((el) => el.dataset.videoKey === resumeLiveSession.videoKey);
        if (nextWrap) {
          this.bindLiveVideoSession(resumeLiveSession, nextWrap);
        } else {
          this.activeLiveVideo = resumeLiveSession;
          this.stopActiveLiveVideo();
        }
      }
    }

    renderDmList(scrollEl) {
      const convs = this.getVisibleDmConversations();
      if (!convs.length) {
        const onPage = Boolean(window.TO_PARSER?.isMessagesPage());
        setHtml(scrollEl, `
          <div class="to-empty-list">
            <div>${this.dmConversations.length ? '沒有符合搜尋條件的對話' : onPage ? '正在同步即時通訊…' : '尚未同步即時通訊'}</div>
            ${onPage ? '' : `<div style="margin-top:12px"><button class="to-load-more-btn" data-action="select-folder" data-folder="messages">同步即時通訊</button></div>`}
          </div>
        `);
        return;
      }
      const selectedId = this.dmOpeningId || this.dmThreadId;
      const gmail = this.isGmail();
      patchKeyedChildren(scrollEl, convs.map((c) => {
        const time = escapeHtml(this.formatDmTime(c.timestamp, c.timeLabel));
        const cls = `to-mail-row ${gmail ? 'to-gm-row' : ''} ${c.unread ? 'unread' : ''} ${c.id === selectedId ? 'selected' : ''}`;
        const attrs = `data-action="select-dm" data-dm-id="${escapeHtml(c.id)}"`;
        if (gmail) {
          return {
            key: `dm:${c.id}`,
            html: `
              <div class="${cls}" ${attrs}>
                <span class="to-gm-row-icons">
                  <span class="to-gm-cb">${GM.checkbox}</span>
                  <span class="to-gm-star">${GM.star}</span>
                  <span class="to-gm-imp">${GM.important}</span>
                </span>
                <span class="to-mail-sender">${escapeHtml(c.name)}</span>
                <span class="to-gm-snippet"><span class="to-gm-subject">即時通訊</span><span class="to-gm-preview"> - ${escapeHtml(c.preview)}</span></span>
                <span class="to-mail-badges"></span>
                <span class="to-mail-time">${time}</span>
              </div>`
          };
        }
        return {
          key: `dm:${c.id}`,
          html: `
            <div class="${cls}" ${attrs}>
              <div class="to-mail-chevron">${ICONS.caretRight}</div>
              <div class="to-mail-content">
                <div class="to-mail-top">
                  <span class="to-mail-sender">${escapeHtml(c.name)}</span>
                </div>
                <div class="to-mail-mid">
                  <span class="to-mail-subject">即時通訊</span>
                  <span class="to-mail-time">${time}</span>
                </div>
                <div class="to-mail-preview">${escapeHtml(c.preview)}</div>
              </div>
            </div>`
        };
      }));
    }

    // The pane is a fixed frame (header, message list, reply box) built once per
    // conversation; scrapes only patch the message list, so a reply being typed
    // (IME composition included) is never wiped by incoming messages.
    renderDmPane(pane) {
      const threadId = this.dmOpeningId || this.dmThreadId;
      if (!threadId) {
        const fp = 'dm:none';
        if (this._lastReadingFp === fp) return;
        this._lastReadingFp = fp;
        this._invalidateReadingLayers();
        this.stopActiveLiveVideo();
        pane.classList.add('empty-wallpaper');
        pane.innerHTML = '';
        return;
      }

      const frameFp = `dm:${threadId}`;
      if (this._lastReadingFp !== frameFp) {
        this._lastReadingFp = frameFp;
        this._invalidateReadingLayers();
        this.stopActiveLiveVideo();
        this._dmStickBottom = true;
        pane.classList.remove('empty-wallpaper');
        pane.innerHTML = `
          <div class="to-reading-card to-dm-card">
            <div class="to-reading-subject-bar">
              <div class="to-reading-subject-line">
                <span class="to-reading-subject" id="to-dm-subject"></span>
              </div>
              <div class="to-dm-subline" id="to-dm-subline"></div>
            </div>
            <div class="to-reading-scroll" id="to-dm-scroll">
              <div class="to-replies-section to-dm-list" id="to-dm-list"></div>
            </div>
            <div class="to-dm-composer">
              <button class="to-dm-latest" data-action="dm-latest" hidden>↓ 最新郵件</button>
              <div class="to-dm-replying" id="to-dm-replying" hidden></div>
              <textarea class="to-dm-input" id="to-dm-input" rows="3" placeholder="輸入回覆內容…"></textarea>
              <div class="to-dm-composer-bar">
                <span class="to-dm-hint">Ctrl / ⌘ + Enter 傳送</span>
                <button class="to-dm-send" data-action="dm-send">${ICONS.sent}<span>傳送</span></button>
              </div>
            </div>
          </div>
        `;
        const input = pane.querySelector('#to-dm-input');
        input.value = this.dmDrafts.get(threadId) || '';
        input.addEventListener('input', () => {
          if (input.value) this.dmDrafts.set(threadId, input.value);
          else this.dmDrafts.delete(threadId);
        });
        bindSubmitShortcut(input, () => this.sendDm());
        pane.querySelector('#to-dm-scroll').addEventListener('scroll', () => this.onDmScroll(), { passive: true });
        this.updateDmComposerState();
        this.renderDmReplying();
      }

      const conv = this.dmConversations.find((c) => c.id === threadId);
      const thread = !this.dmOpeningId && this.dmThread?.id === threadId ? this.dmThread : null;
      const title = thread?.title || conv?.name || '對話';
      setHtml(pane.querySelector('#to-dm-subject'), escapeHtml(`與 ${title} 的對話`));
      setHtml(pane.querySelector('#to-dm-subline'), thread?.handle
        ? `收件者：${escapeHtml(title)} &lt;${escapeHtml(thread.handle)}@threads.mail&gt;`
        : '');

      const scroller = pane.querySelector('#to-dm-scroll');
      const list = pane.querySelector('#to-dm-list');
      const nearBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 80;
      const anchor = this.dmScrollAnchor(scroller, list);

      if (!thread) {
        setHtml(list, `<div class="to-reply-card" style="color:var(--to-text-muted)">正在從伺服器擷取對話內容，請稍候…</div>`);
      } else if (!thread.messages.length) {
        setHtml(list, `<div class="to-reply-card" style="color:var(--to-text-muted)">此對話目前沒有可顯示的郵件。</div>`);
      } else {
        const blocks = [{
          key: 'older',
          html: `<div class="to-dm-older"><button class="to-expand-sub-btn" data-action="dm-load-older">${thread.isLoadingOlder ? '正在載入較早的郵件…' : '載入較早的郵件'}</button></div>`
        }];
        this._dmAvatarColor = conv?.avatarColor;
        for (const m of thread.messages) {
          blocks.push({ key: `m:${m.key}`, html: this.renderDmMessageHtml(m, thread, title) });
        }
        patchKeyedChildren(list, blocks);
      }

      const atLatest = !thread || thread.atLatest !== false;
      if (this._dmStickBottom || (nearBottom && atLatest)) {
        scroller.scrollTop = scroller.scrollHeight;
        if (thread && atLatest) this._dmStickBottom = false;
      } else if (anchor) {
        // Threads swapped messages in or out around the window: keep the one
        // being read where it was.
        const el = list.querySelector(`[data-to-key="${CSS.escape(anchor.key)}"]`);
        if (el) scroller.scrollTop += el.getBoundingClientRect().top - anchor.top;
      }
      this.updateDmLatestButton();
    }

    // The first message visible at the top of the pane, and where it sits.
    dmScrollAnchor(scroller, list) {
      const top = scroller.getBoundingClientRect().top;
      for (const el of list.children) {
        if (!el.dataset.toKey?.startsWith('m:')) continue;
        const r = el.getBoundingClientRect();
        if (r.bottom > top) return { key: el.dataset.toKey, top: r.top };
      }
      return null;
    }

    // Our pane shows the messages Threads currently renders, so reaching
    // either end of it moves Threads' chat window that way.
    onDmScroll() {
      const s = this.root?.querySelector('#to-dm-scroll');
      const thread = this.dmThread;
      this.updateDmLatestButton();
      if (!s || !thread || this._dmMoving) return;
      const fromBottom = s.scrollHeight - s.scrollTop - s.clientHeight;
      if (s.scrollTop < 120) this.moveDmWindow('older');
      else if (fromBottom < 120 && thread.atLatest === false) this.moveDmWindow('newer');
    }

    moveDmWindow(direction) {
      if (this._dmMoving || !window.TO_PARSER?.scrollDmThread(direction)) return;
      this._dmMoving = true;
      setTimeout(() => {
        this._dmMoving = false;
        window.TO_CONTENT?.forceRescrape();
      }, 350);
    }

    updateDmLatestButton() {
      const btn = this.root?.querySelector('.to-dm-latest');
      const s = this.root?.querySelector('#to-dm-scroll');
      if (!btn || !s) return;
      const awayFromEnd = s.scrollHeight - s.scrollTop - s.clientHeight > s.clientHeight;
      btn.hidden = !this.dmThread || (this.dmThread.atLatest !== false && !awayFromEnd);
    }

    // Finds the message a reply quotes, scrolls to it and flashes it. If it
    // isn't among the loaded messages, the parser scrolls Threads' chat back
    // until it is rendered, and we look again after a rescrape.
    async jumpToDmOriginal(key) {
      const thread = this.dmThread;
      if (!thread || !this.isMessagesFolder() || this._dmJumping) return;
      const idx = thread.messages.findIndex((m) => m.key === key);
      const q = thread.messages[idx]?.replyTo;
      if (!q) return;
      if (this.flashDmOriginal(q, idx)) return;

      if (q.post) {
        // Most replies to a post are about a post from the feed, never sent in this chat.
        this.showToast('原始郵件是一則貼文，請點「開啟貼文」檢視');
        return;
      }
      this._dmJumping = true;
      this.showToast('正在尋找原始郵件…');
      try {
        const threadId = thread.id;
        const found = await window.TO_PARSER?.revealDmOriginal(q);
        if (this.dmThreadId !== threadId) return;
        window.TO_CONTENT?.forceRescrape();
        await sleep(300);
        // The reply itself may have scrolled out of Threads' window by now, so search everything.
        if (!(found && this.flashDmOriginal(q, -1))) this.showToast('找不到原始郵件');
      } finally {
        this._dmJumping = false;
      }
    }

    // Searches backwards from the reply at beforeIdx (-1: from the newest).
    flashDmOriginal(q, beforeIdx) {
      const msgs = this.dmThread?.messages || [];
      const isOriginal = (m) => window.TO_PARSER?.isDmOriginalOf(m, q);
      let target = null;
      for (let i = (beforeIdx < 0 ? msgs.length : beforeIdx) - 1; i >= 0 && !target; i--) {
        if (isOriginal(msgs[i])) target = msgs[i];
      }
      const el = target && this.root.querySelector(`#to-dm-list > [data-to-key="m:${CSS.escape(target.key)}"]`);
      if (!el) return false;
      this._dmStickBottom = false;
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el.classList.remove('to-dm-flash');
      void el.offsetWidth; // restart the animation
      el.classList.add('to-dm-flash');
      return true;
    }

    renderDmMessageHtml(m, thread, title) {
      const name = m.isMine ? (this.settings.recipientName || '目前使用者') : title;
      const email = m.isMine
        ? (this.settings.accountEmail || 'work@company.com.tw')
        : `${thread.handle || 'contact'}@threads.mail`;
      const isRevealed = !this.settings.blurMedia || this.dmRevealed.has(`${thread.id}:${m.key}`);
      const blurClass = isRevealed ? '' : `blurred ${this.settings.hoverPeek ? 'hover-peek' : ''}`;

      const q = m.replyTo;
      const reply = q ? `
        <div class="to-dm-reply" data-action="dm-jump" data-dm-key="${escapeHtml(m.key)}" title="跳至原始郵件">
          <div class="to-dm-reply-head">↩ ${escapeHtml(m.replyLabel || '回覆')} · 原始郵件${q.post?.author ? ` · ${escapeHtml(q.post.author)} 的貼文` : ''}</div>
          ${q.post
            ? `${q.post.text ? `<div class="to-dm-reply-text">${escapeHtml(q.post.text)}</div>` : ''}
               ${q.post.url ? `<a class="to-dm-reply-open" href="${escapeHtml(q.post.url)}">開啟貼文</a>` : ''}`
            : `<div class="to-dm-reply-text">${escapeHtml(q.text || '（附件）')}</div>`}
        </div>` : '';

      const shared = m.sharedPosts.map((p) => `
        <a class="to-dm-quote" href="${escapeHtml(p.url)}">
          <div class="to-dm-quote-head">轉寄的郵件${p.author ? ` · ${escapeHtml(p.author)}` : ''}</div>
          ${p.text ? `<div class="to-dm-quote-text">${escapeHtml(p.text)}</div>` : ''}
        </a>`).join('');
      const cards = m.linkCards.map((c) => `
        <a class="to-dm-quote" href="${escapeHtml(c.href)}" target="_blank" rel="noopener noreferrer">
          <div class="to-dm-quote-head">外部連結</div>
          <div class="to-dm-quote-text">${escapeHtml(c.title)}</div>
        </a>`).join('');
      const images = m.images.length ? `
        <div class="to-media-grid">
          ${m.images.map((img, idx) => `
            <div class="to-media-item ${blurClass}" ${isRevealed ? '' : `data-action="dm-reveal" data-dm-key="${escapeHtml(m.key)}" title="點擊解除模糊"`}>
              <img src="${escapeHtml(img.src)}" alt="${escapeHtml(img.alt)}" loading="lazy" />
              ${isRevealed ? '' : `<div class="to-media-badge"><span>圖片附件 #${idx + 1}（點擊顯示）</span></div>`}
            </div>`).join('')}
        </div>` : '';

      return `
        <div class="to-dm-item">
          ${m.dateLabel ? `<div class="to-dm-sep">${escapeHtml(m.dateLabel)}</div>` : ''}
          <div class="to-reply-card to-dm-msg ${m.isMine ? 'mine' : ''}">
            <div class="to-reply-header">
              <div class="to-reply-author">
                <span class="to-reply-avatar" style="background:${m.isMine ? '#0f6cbd' : (this._dmAvatarColor || '#1b4d7a')}">${escapeHtml((name[0] || 'U').toUpperCase())}</span>
                <div class="to-reply-author-meta">
                  <span class="to-sender-name" style="font-size:13px">${escapeHtml(name)}</span>
                  <span class="to-sender-email" style="font-size:12px">&lt;${escapeHtml(email)}&gt;</span>
                </div>
              </div>
              <button class="to-dm-reply-btn" data-action="dm-reply-to" data-dm-key="${escapeHtml(m.key)}" title="回覆這封郵件">↩ 回覆</button>
            </div>
            <div class="to-reply-body">
              ${reply}
              ${m.text ? `<div class="to-email-text">${linkifyText(m.text)}</div>` : ''}
              ${shared}
              ${cards}
              ${images}
              ${m.videoCount ? `<div class="to-dm-note">影片附件 ×${m.videoCount}（請在原版 Threads 檢視）</div>` : ''}
            </div>
            ${m.statusLabel ? `<div class="to-dm-status">${escapeHtml(m.statusLabel)}</div>` : ''}
          </div>
        </div>
      `;
    }

    renderMediaHtml(post, isRevealed, revealTargetId) {
      if (!post.images?.length && !post.videos?.length) return '';
      const blurClass = isRevealed ? '' : `blurred ${this.settings.hoverPeek ? 'hover-peek' : ''}`;
      const revealId = revealTargetId || post.id;

      const imgHtml = (post.images || []).map((img, idx) => `
        <div class="to-media-item ${blurClass}"
             data-action="${isRevealed ? 'open-lightbox' : 'toggle-reveal-media'}"
             data-post-id="${escapeHtml(isRevealed ? post.id : revealId)}"
             data-index="${idx}"
             title="${isRevealed ? '點擊放大檢視 (← → 切換)' : '點擊解除模糊'}">
          <img src="${escapeHtml(img.src)}" alt="${escapeHtml(img.alt)}" loading="lazy" />
          ${!isRevealed ? `<div class="to-media-badge"><span>圖片附件 #${idx + 1}（點擊顯示）</span></div>` : ''}
        </div>
      `).join('');

      const vidHtml = (post.videos || []).map((v, idx) => {
        if (v.src && !v.isLiveStream) {
          return `
            <div class="to-media-item ${blurClass}"
                 ${!isRevealed ? `data-action="toggle-reveal-media" data-post-id="${escapeHtml(revealId)}"` : ''}>
              <video src="${escapeHtml(v.src)}" ${v.poster ? `poster="${escapeHtml(v.poster)}"` : ''} controls muted playsinline preload="metadata"></video>
              ${!isRevealed ? `<div class="to-media-badge"><span>影片附件 #${idx + 1}（預設靜音）</span></div>` : ''}
            </div>
          `;
        }
        const vKey = escapeHtml(v.videoKey || '');
        return `
          <div class="to-media-item to-live-video ${blurClass}"
               data-video-key="${vKey}"
               ${!isRevealed ? `data-action="toggle-reveal-media" data-post-id="${escapeHtml(revealId)}"` : ''}>
            <video class="to-live-video-el" autoplay muted playsinline ${v.poster ? `poster="${escapeHtml(v.poster)}"` : ''} ${isRevealed ? `data-action="live-video-toggle" data-video-key="${vKey}"` : ''}></video>
            ${isRevealed ? `
              <div class="to-live-controls">
                <button class="to-live-ctrl-btn" data-action="live-video-toggle" data-video-key="${vKey}" data-role="play-btn" title="播放 / 暫停">${ICONS.play}</button>
                <input class="to-live-seek" type="range" min="0" max="1000" value="0" step="1" data-role="seek" aria-label="播放進度" disabled />
                <span class="to-live-time" data-role="time">0:00</span>
                <button class="to-live-ctrl-btn" data-action="live-video-mute" data-video-key="${vKey}" data-role="mute-btn" title="靜音 / 取消靜音">${ICONS.volumeOff}</button>
                <button class="to-live-ctrl-btn" data-action="live-video-fullscreen" data-video-key="${vKey}" title="全螢幕">${ICONS.fullscreen}</button>
              </div>
            ` : `<div class="to-media-badge"><span>影片附件 #${idx + 1}（預設靜音）</span></div>`}
          </div>
        `;
      }).join('');

      return `<div class="to-media-grid">${imgHtml}${vidHtml}</div>`;
    }

    startOrToggleLiveVideo(videoKey, containerEl) {
      const cur = this.activeLiveVideo;
      if (cur && cur.videoKey === videoKey && cur.containerEl === containerEl) {
        if (!cur.origVideo || !document.contains(cur.origVideo)) {
          this.stopActiveLiveVideo();
        } else {
          if (cur.origVideo.paused || cur.origVideo.ended) {
            cur.wantPlay = true;
            try { cur.origVideo.scrollIntoView({ block: 'center', behavior: 'instant' }); } catch (_) {}
            if (cur.origVideo.ended) {
              try { cur.origVideo.currentTime = 0; } catch (_) {}
            }
            cur.attachStream?.();
            cur.origVideo.play().catch(() => {});
            cur.mirrorVideo?.play().catch(() => {});
          } else {
            cur.wantPlay = false;
            cur.origVideo.pause();
          }
          cur.syncUI?.();
          return;
        }
      }

      this.stopActiveLiveVideo();

      const origVideo = window.TO_PARSER?.getLiveVideo(videoKey);
      if (!origVideo) {
        this.showToast('原始影片已不在目前頁面，請點擊「開啟原文」觀看');
        return;
      }

      const captureFn = origVideo.captureStream || origVideo.mozCaptureStream;
      if (typeof captureFn !== 'function') {
        this.showToast('瀏覽器不支援串流鏡像，請點擊「開啟原文」觀看');
        return;
      }

      try {
        origVideo.scrollIntoView({ block: 'center', behavior: 'instant' });
      } catch (_) {}

      // Default muted for office/stealth safety; user can unmute via the control bar.
      origVideo.muted = true;
      if (origVideo.readyState >= 1 && !origVideo.paused && origVideo.currentTime > 0.5) {
        try { origVideo.currentTime = 0; } catch (_) {}
      }

      const session = {
        videoKey,
        origVideo,
        captureFn,
        stream: null,
        mirrorVideo: null,
        containerEl: null,
        wantPlay: true,
        seeking: false,
        attachStream: null,
        syncUI: null,
        cleanup: null
      };

      const ok = this.bindLiveVideoSession(session, containerEl);
      if (!ok) {
        this.stopActiveLiveVideo();
        this.showToast('此影片無法直接鏡像播放，請點擊「開啟原文」觀看');
        return;
      }

      origVideo.play().catch(() => {});
      session.syncUI?.();
    }

    bindLiveVideoSession(session, containerEl) {
      const mirrorVideo = containerEl.querySelector('.to-live-video-el');
      if (!mirrorVideo) return false;

      const playBtn = containerEl.querySelector('[data-role="play-btn"]');
      const muteBtn = containerEl.querySelector('[data-role="mute-btn"]');
      const seekEl = containerEl.querySelector('[data-role="seek"]');
      const timeEl = containerEl.querySelector('[data-role="time"]');
      const { origVideo, captureFn } = session;

      session.containerEl = containerEl;
      session.mirrorVideo = mirrorVideo;
      this.activeLiveVideo = session;

      const attachStream = () => {
        const hasLiveTrack =
          session.stream &&
          session.stream.getVideoTracks().some((t) => t.readyState === 'live');
        if (hasLiveTrack && mirrorVideo.srcObject === session.stream) {
          if (mirrorVideo.paused) mirrorVideo.play().catch(() => {});
          return true;
        }
        try {
          if (session.stream && !hasLiveTrack) {
            session.stream.getTracks().forEach((t) => t.stop());
            session.stream = null;
          }
          if (!session.stream) {
            session.stream = captureFn.call(origVideo);
            session.stream.addEventListener?.('addtrack', () => {
              session.mirrorVideo?.play().catch(() => {});
            });
          }
          // Always keep mirror muted; audio plays once directly from origVideo.
          mirrorVideo.muted = true;
          mirrorVideo.srcObject = session.stream;
          mirrorVideo.play().catch(() => {});
          return true;
        } catch (_) {
          return false;
        }
      };

      const syncUI = () => {
        const isPlaying = !origVideo.paused && !origVideo.ended;
        if (playBtn) {
          playBtn.innerHTML = isPlaying ? ICONS.pause : ICONS.play;
          playBtn.title = isPlaying ? '暫停' : '播放';
        }
        if (muteBtn) {
          const muted = origVideo.muted || origVideo.volume === 0;
          muteBtn.innerHTML = muted ? ICONS.volumeOff : ICONS.volumeOn;
          muteBtn.title = muted ? '取消靜音' : '靜音';
        }
        const dur = origVideo.duration;
        const curTime = origVideo.currentTime || 0;
        const hasDur = Number.isFinite(dur) && dur > 0;
        if (seekEl) {
          seekEl.disabled = !hasDur;
          if (!session.seeking && hasDur) {
            seekEl.value = String(Math.min(1000, Math.max(0, Math.round((curTime / dur) * 1000))));
          }
        }
        if (timeEl) {
          timeEl.textContent = hasDur
            ? `${formatVideoTime(curTime)} / ${formatVideoTime(dur)}`
            : formatVideoTime(curTime);
        }
      };

      const onMediaReady = () => {
        attachStream();
        if (session.wantPlay && origVideo.paused && !origVideo.ended) {
          origVideo.play().catch(() => {});
        }
        syncUI();
      };

      const onPlay = () => {
        attachStream();
        syncUI();
      };

      const onEnded = () => {
        if (!origVideo.loop) session.wantPlay = false;
        syncUI();
      };

      const onSeekStart = () => { session.seeking = true; };
      const onSeekEnd = () => { session.seeking = false; };
      const onSeekInput = () => {
        const dur = origVideo.duration;
        if (!Number.isFinite(dur) || dur <= 0) return;
        const nextTime = (Number(seekEl.value) / 1000) * dur;
        try { origVideo.currentTime = nextTime; } catch (_) {}
        if (timeEl) {
          timeEl.textContent = `${formatVideoTime(nextTime)} / ${formatVideoTime(dur)}`;
        }
      };

      origVideo.addEventListener('loadedmetadata', onMediaReady);
      origVideo.addEventListener('loadeddata', onMediaReady);
      origVideo.addEventListener('canplay', onMediaReady);
      origVideo.addEventListener('playing', onPlay);
      origVideo.addEventListener('play', onPlay);
      origVideo.addEventListener('pause', syncUI);
      origVideo.addEventListener('ended', onEnded);
      origVideo.addEventListener('timeupdate', syncUI);
      origVideo.addEventListener('durationchange', syncUI);
      origVideo.addEventListener('volumechange', syncUI);

      if (seekEl) {
        seekEl.addEventListener('pointerdown', onSeekStart);
        seekEl.addEventListener('pointerup', onSeekEnd);
        seekEl.addEventListener('pointercancel', onSeekEnd);
        seekEl.addEventListener('input', onSeekInput);
        seekEl.addEventListener('change', onSeekEnd);
      }

      session.attachStream = attachStream;
      session.syncUI = syncUI;
      session.cleanup = () => {
        origVideo.removeEventListener('loadedmetadata', onMediaReady);
        origVideo.removeEventListener('loadeddata', onMediaReady);
        origVideo.removeEventListener('canplay', onMediaReady);
        origVideo.removeEventListener('playing', onPlay);
        origVideo.removeEventListener('play', onPlay);
        origVideo.removeEventListener('pause', syncUI);
        origVideo.removeEventListener('ended', onEnded);
        origVideo.removeEventListener('timeupdate', syncUI);
        origVideo.removeEventListener('durationchange', syncUI);
        origVideo.removeEventListener('volumechange', syncUI);
        if (seekEl) {
          seekEl.removeEventListener('pointerdown', onSeekStart);
          seekEl.removeEventListener('pointerup', onSeekEnd);
          seekEl.removeEventListener('pointercancel', onSeekEnd);
          seekEl.removeEventListener('input', onSeekInput);
          seekEl.removeEventListener('change', onSeekEnd);
        }
      };

      const attached = attachStream();
      syncUI();
      return attached;
    }

    detachLiveVideoForRerender() {
      const s = this.activeLiveVideo;
      if (!s) return null;
      this.activeLiveVideo = null;
      try { s.cleanup?.(); } catch (_) {}
      try {
        if (s.mirrorVideo) {
          s.mirrorVideo.pause();
          s.mirrorVideo.srcObject = null;
        }
      } catch (_) {}
      s.cleanup = null;
      s.mirrorVideo = null;
      s.containerEl = null;
      return s;
    }

    stopActiveLiveVideo() {
      const s = this.activeLiveVideo;
      if (!s) return;
      this.activeLiveVideo = null;
      try { s.cleanup?.(); } catch (_) {}
      try {
        s.origVideo?.pause();
        if (s.origVideo) s.origVideo.muted = true;
      } catch (_) {}
      try {
        if (s.stream) {
          s.stream.getTracks().forEach((t) => t.stop());
        }
      } catch (_) {}
      try {
        if (s.mirrorVideo) {
          s.mirrorVideo.pause();
          s.mirrorVideo.srcObject = null;
        }
      } catch (_) {}
      if (s.containerEl) {
        const playBtn = s.containerEl.querySelector('[data-role="play-btn"]');
        const muteBtn = s.containerEl.querySelector('[data-role="mute-btn"]');
        const seekEl = s.containerEl.querySelector('[data-role="seek"]');
        const timeEl = s.containerEl.querySelector('[data-role="time"]');
        if (playBtn) {
          playBtn.innerHTML = ICONS.play;
          playBtn.title = '播放 / 暫停';
        }
        if (muteBtn) {
          muteBtn.innerHTML = ICONS.volumeOff;
          muteBtn.title = '靜音 / 取消靜音';
        }
        if (seekEl) {
          seekEl.value = '0';
          seekEl.disabled = true;
        }
        if (timeEl) timeEl.textContent = '0:00';
      }
    }

    toggleLiveVideoMute(videoKey, containerEl) {
      if (!this.activeLiveVideo || this.activeLiveVideo.videoKey !== videoKey) {
        this.startOrToggleLiveVideo(videoKey, containerEl);
      }
      const s = this.activeLiveVideo;
      if (!s || s.videoKey !== videoKey || !s.origVideo) return;
      s.origVideo.muted = !s.origVideo.muted;
      if (!s.origVideo.muted && s.origVideo.volume === 0) {
        s.origVideo.volume = 1;
      }
      s.syncUI?.();
    }

    toggleLiveVideoFullscreen(containerEl) {
      if (document.fullscreenElement === containerEl) {
        document.exitFullscreen?.().catch(() => {});
      } else {
        containerEl.requestFullscreen?.().catch(() => {});
      }
    }

    renderQuotedHtml(quoted, isRevealed, revealTargetId) {
      if (!quoted) return '';
      return `
        <div class="to-quoted-card">
          <div class="to-quoted-meta">
            轉寄自 <strong>${escapeHtml(quoted.author)}</strong> &lt;${escapeHtml(quoted.email)}&gt; · ${escapeHtml(quoted.fullTimeLabel)}
          </div>
          <div class="to-email-text">${linkifyText(quoted.bodyText || '（引用內容）')}</div>
          ${this.renderMediaHtml(quoted, isRevealed, revealTargetId)}
        </div>
      `;
    }

    renderLinkCardsHtml(cards, isRevealed = true) {
      if (!cards?.length) return '';
      const blurClass = isRevealed ? '' : `blurred ${this.settings.hoverPeek ? 'hover-peek' : ''}`;
      return cards.map((c) => `
        <a class="to-link-card" href="${escapeHtml(c.url)}" target="_blank" rel="noopener noreferrer">
          ${c.thumb ? `
            <div class="to-link-card-thumb ${blurClass}">
              <img src="${escapeHtml(c.thumb)}" alt="" loading="lazy" />
            </div>
          ` : ''}
          <div class="to-link-card-info">
            <div class="to-link-card-domain">${escapeHtml(c.domain)}</div>
            <div class="to-link-card-title">${escapeHtml(c.title)}</div>
            ${c.subtitle ? `<div class="to-link-card-sub">${escapeHtml(c.subtitle)}</div>` : ''}
          </div>
        </a>
      `).join('');
    }

    renderRepliesHtml(replies, isLoading, isRevealed, rootPostId) {
      if (isLoading && !replies.length) {
        return `<div class="to-replies-section"><div class="to-reply-card" style="color:var(--to-text-muted)">正在從伺服器擷取郵件回覆串，請稍候…</div></div>`;
      }
      if (!replies.length) {
        return `<div class="to-replies-section"><div class="to-reply-card" style="color:var(--to-text-muted)">目前尚無可顯示的回覆內容。</div></div>`;
      }

      return `
        <div class="to-replies-section">
          ${replies.map((r) => `
            <div class="to-reply-card ${r.replyDepth > 0 ? 'nested' : ''}">
              ${r.replyDepth > 0 && r.parentAuthor ? `
                <div class="to-reply-parent-hint">↳ 回覆 @${escapeHtml(r.parentAuthor)}</div>
              ` : ''}
              <div class="to-reply-header">
                <div class="to-reply-author">
                  <span class="to-reply-avatar" style="background:${r.avatarColor}">${escapeHtml(r.avatarLetter)}</span>
                  <div class="to-reply-author-meta">
                    <span class="to-sender-name" style="font-size:13px">${escapeHtml(r.author)}</span>
                    ${r.isAuthor ? `<span class="to-author-badge">作者</span>` : ''}
                    <span class="to-sender-email" style="font-size:12px">&lt;${escapeHtml(r.email)}&gt;</span>
                  </div>
                </div>
                <div style="display:flex;align-items:center;gap:6px">
                  <button class="to-action-pill ${r.isLiked ? 'liked' : ''}" data-action="like-post" data-post-id="${escapeHtml(r.id)}" title="按讚">
                    ${ICONS.smile}${r.likeCount ? `<span>${escapeHtml(r.likeCount)}</span>` : ''}
                  </button>
                  ${r.replyCount ? `
                    <button class="to-action-pill" data-action="open-reply-thread" data-reply-id="${escapeHtml(r.id)}" title="查看此留言的子回覆">
                      ${ICONS.reply}<span>${escapeHtml(r.replyCount)}</span>
                    </button>
                  ` : ''}
                  <span class="to-sender-date">${escapeHtml(r.fullTimeLabel)}</span>
                </div>
              </div>
              <div class="to-reply-body">
                <div class="to-email-text">${linkifyText(r.bodyText || '（無文字）')}</div>
                ${this.renderMediaHtml(r, isRevealed, rootPostId)}
                ${this.renderQuotedHtml(r.quotedPost, isRevealed, rootPostId)}
                ${this.renderLinkCardsHtml(r.linkCards, isRevealed)}
                ${r.hasExpandReplies ? `
                  <div class="to-expand-sub-wrap">
                    <button class="to-expand-sub-btn" data-action="expand-sub-replies" data-reply-id="${escapeHtml(r.id)}">
                      ↳ ${escapeHtml(r.expandRepliesLabel || '顯示回覆')}
                    </button>
                  </div>
                ` : ''}
              </div>
            </div>
          `).join('')}
          <div class="to-replies-footer">
            <button class="to-load-more-btn" data-action="load-more-replies">載入更多回覆</button>
          </div>
        </div>
      `;
    }

    renderModal() {
      const slot = this.root.querySelector('#to-modal-slot');
      if (!slot) return;

      if (this.lightbox) {
        const { images, index } = this.lightbox;
        const cur = images[index];
        slot.innerHTML = `
          <div class="to-modal-backdrop" data-action="close-modal">
            <div class="to-lightbox-wrap">
              <img class="to-lightbox-img" src="${escapeHtml(cur.src)}" alt="${escapeHtml(cur.alt)}" />
              <div class="to-lightbox-bar">
                ${images.length > 1 ? `<button class="to-outline-btn" data-action="lightbox-prev">← 上一張</button>` : ''}
                <span>${index + 1} / ${images.length}</span>
                ${images.length > 1 ? `<button class="to-outline-btn" data-action="lightbox-next">下一張 →</button>` : ''}
                <button class="to-outline-btn" data-action="close-modal">關閉 (Esc)</button>
              </div>
            </div>
          </div>
        `;
        return;
      }

      if (this.helpOpen) {
        slot.innerHTML = `
          <div class="to-modal-backdrop" data-action="close-modal">
            <div class="to-help-dialog">
              <h3>鍵盤快速鍵與操作說明</h3>
              <div class="to-shortcut-list">
                <div class="to-shortcut-row"><span>老闆鍵（切換為模擬工作郵件 / 返回）</span><span class="to-kbd">Esc</span></div>
                <div class="to-shortcut-row"><span>上一封 / 下一封郵件</span><span class="to-kbd">↑ / ↓</span></div>
                <div class="to-shortcut-row"><span>顯示或隱藏目前郵件的圖片與影片</span><span class="to-kbd">Space</span></div>
                <div class="to-shortcut-row"><span>燈箱內切換上下張圖片</span><span class="to-kbd">← / →</span></div>
                <div class="to-shortcut-row"><span>全站開關 Outlook 模式</span><span class="to-kbd">Alt + Shift + O</span></div>
              </div>
              <div style="text-align:right">
                <button class="to-outline-btn" data-action="close-modal">知道了</button>
              </div>
            </div>
          </div>
        `;
        return;
      }

      slot.innerHTML = '';
    }

    renderDropdown() {
      const slot = this.root.querySelector('#to-dropdown-slot');
      if (!slot) return;
      if (!this.dropdown) {
        slot.innerHTML = '';
        return;
      }
      const { top, left, items } = this.dropdown;
      slot.innerHTML = `
        <div class="to-dropdown-menu" style="top:${top}px;left:${left}px">
          ${items.map((it, i) => `<button class="to-dropdown-item" data-dd-idx="${i}">${escapeHtml(it.label)}</button>`).join('')}
        </div>
      `;
      slot.querySelectorAll('[data-dd-idx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const idx = Number(btn.dataset.ddIdx);
          const item = items[idx];
          this.dropdown = null;
          this.renderDropdown();
          item?.onClick?.();
        });
      });
    }
  }

  window.TO_OUTLOOK_UI = OutlookUI;
})();
