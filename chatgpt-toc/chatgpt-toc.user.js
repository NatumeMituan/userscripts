// ==UserScript==
// @name         ChatGPT Table of Contents
// @namespace    https://github.com/NatumeMituan/userscripts
// @version      1.0.1
// @description  Native-feeling, theme-aware Table of Contents rail for ChatGPT (Left/Right dock, virtualized full history, prompts & headings, jump scroll, scrollspy, filter).
// @author       NatumeMituan
// @license      MIT
// @icon         https://www.google.com/s2/favicons?sz=64&domain=chatgpt.com
// @homepageURL  https://github.com/NatumeMituan/userscripts/tree/main/chatgpt-toc
// @supportURL   https://github.com/NatumeMituan/userscripts/issues
// @match        https://chatgpt.com/*
// @match        https://chat.openai.com/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  const ROOT_ID = 'cgpt-toc-root';
  const STYLE_ID = 'cgpt-toc-styles';
  const PREF_PREFIX = 'cgpt_toc_v1_';
  const TOP_PAD = 76;
  const IGNORED_RE = /^(you\s+said|chatgpt\s+said|latest\s+response|projects|recents|chat\s+history)/i;
  const SKIP_TEXT_SEL = 'script,style,button,svg,noscript,.sr-only,[aria-hidden="true"],[role="button"],[role="tooltip"]';

  if (document.getElementById(ROOT_ID)) return;

  // ---------------------------------------------------------------------------
  // Utilities (Preferences, DOM/SVG Builders — Trusted Types safe, no innerHTML)
  // ---------------------------------------------------------------------------
  const pref = {
    get: (k, fb) => { try { const v = localStorage.getItem(PREF_PREFIX + k); return v !== null ? JSON.parse(v) : fb; } catch { return fb; } },
    set: (k, v) => { try { localStorage.setItem(PREF_PREFIX + k, JSON.stringify(v)); } catch {} },
  };

  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const cssEscape = (s) => (window.CSS?.escape ? window.CSS.escape(s) : String(s).replace(/"/g, '\\"'));

  function el(tag, props = {}, ...children) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v == null) continue;
      if (k === 'className') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k === 'dataset') Object.assign(n.dataset, v);
      else if (k === 'on') for (const [ev, fn] of Object.entries(v)) n.addEventListener(ev, fn);
      else n.setAttribute(k, String(v));
    }
    for (const c of children) if (c != null) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    return n;
  }

  function svgIcon(paths, size = 15, rect = null) {
    const NS = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(NS, 'svg');
    for (const [k, v] of Object.entries({
      width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
      'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true',
    })) s.setAttribute(k, String(v));
    if (rect) {
      const r = document.createElementNS(NS, 'rect');
      for (const [k, v] of Object.entries(rect)) r.setAttribute(k, String(v));
      s.appendChild(r);
    }
    for (const d of paths) {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', d);
      s.appendChild(p);
    }
    return s;
  }

  const ICONS = {
    toc: () => svgIcon(['M4 6h16', 'M4 12h11', 'M4 18h14']),
    headings: () => svgIcon(['M4 12h8', 'M4 18V6', 'M12 18V6', 'M17 12l3-2v8']),
    search: () => svgIcon(['M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z', 'M21 21l-4.35-4.35']),
    dockRight: () => svgIcon(['M15 3v18'], 15, { x: 3, y: 3, width: 18, height: 18, rx: 2 }),
    dockLeft: () => svgIcon(['M9 3v18'], 15, { x: 3, y: 3, width: 18, height: 18, rx: 2 }),
    collapseLeft: () => svgIcon(['M15 18l-6-6 6-6']),
    collapseRight: () => svgIcon(['M9 18l6-6-6-6']),
    up: () => svgIcon(['M12 19V5', 'M5 12l7-7 7 7'], 13),
    down: () => svgIcon(['M12 5v14', 'M19 12l-7 7-7-7'], 13),
  };

  // ---------------------------------------------------------------------------
  // Native ChatGPT Styles
  // ---------------------------------------------------------------------------
  const TOC_CSS = `
#${ROOT_ID} {
  --toc-canvas:#fcfcfc; --toc-text:#0d0d0d; --toc-text-2:#5d5d5d; --toc-muted:#8f8f8f;
  --toc-hover:rgba(0,0,0,.045); --toc-active:rgba(0,0,0,.055); --toc-ind:#0d0d0d;
  --toc-line:rgba(0,0,0,.08); --toc-input:rgba(0,0,0,.035); --toc-sb:rgba(0,0,0,.16);
  --toc-shadow:0 4px 20px rgba(0,0,0,.08);
  position:fixed; top:56px; bottom:20px; z-index:40; width:244px;
  font:400 13px/1.4 var(--font-sans,-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,Arial,sans-serif);
  color:var(--toc-text); pointer-events:none; user-select:none; -webkit-font-smoothing:antialiased;
}
#${ROOT_ID}.cgpt-toc-dark {
  --toc-canvas:#212121; --toc-text:#ececec; --toc-text-2:#b4b4b4; --toc-muted:#8e8e8e;
  --toc-hover:rgba(255,255,255,.06); --toc-active:rgba(255,255,255,.09); --toc-ind:#ececec;
  --toc-line:rgba(255,255,255,.1); --toc-input:rgba(255,255,255,.06); --toc-sb:rgba(255,255,255,.2);
  --toc-shadow:0 6px 24px rgba(0,0,0,.45);
}
#${ROOT_ID}.cgpt-toc-hidden { display:none !important; }
#${ROOT_ID}.cgpt-toc-collapsed { width:auto; bottom:auto; }
#${ROOT_ID} * { box-sizing:border-box; }
.cgpt-toc-panel { width:100%; max-height:100%; display:flex; flex-direction:column; background:transparent; overflow:hidden; pointer-events:auto; }
#${ROOT_ID}.cgpt-toc-narrow .cgpt-toc-panel { background:var(--toc-canvas); border:1px solid var(--toc-line); border-radius:10px; box-shadow:var(--toc-shadow); }
#${ROOT_ID}.cgpt-toc-collapsed .cgpt-toc-panel { display:none; }
.cgpt-toc-pill {
  display:none; align-items:center; gap:6px; height:32px; padding:0 9px; background:transparent;
  border:1px solid transparent; border-radius:8px; color:var(--toc-text-2); font:500 12.5px/1 inherit;
  cursor:pointer; pointer-events:auto; transition:background .12s,color .12s,border-color .12s;
}
.cgpt-toc-pill:hover { background:var(--toc-hover); color:var(--toc-text); }
#${ROOT_ID}.cgpt-toc-narrow .cgpt-toc-pill { background:var(--toc-canvas); border-color:var(--toc-line); }
#${ROOT_ID}.cgpt-toc-collapsed .cgpt-toc-pill { display:inline-flex; }
.cgpt-toc-header { display:flex; align-items:center; justify-content:space-between; gap:4px; padding:4px 4px 6px 10px; flex-shrink:0; }
#${ROOT_ID}.cgpt-toc-narrow .cgpt-toc-header { padding:8px 6px 6px 12px; border-bottom:1px solid var(--toc-line); }
.cgpt-toc-title-wrap { display:flex; align-items:baseline; gap:6px; min-width:0; }
.cgpt-toc-title { font-size:12px; font-weight:500; color:var(--toc-muted); }
.cgpt-toc-count { font-size:11px; color:var(--toc-muted); opacity:.8; font-variant-numeric:tabular-nums; }
.cgpt-toc-actions { display:flex; align-items:center; gap:1px; flex-shrink:0; opacity:.72; transition:opacity .14s; }
.cgpt-toc-panel:hover .cgpt-toc-actions, .cgpt-toc-panel:focus-within .cgpt-toc-actions { opacity:1; }
.cgpt-toc-icon-btn {
  display:inline-flex; align-items:center; justify-content:center; width:26px; height:26px; padding:0;
  border:none; border-radius:6px; background:transparent; color:var(--toc-muted); cursor:pointer; transition:background .12s,color .12s;
}
.cgpt-toc-icon-btn:hover { background:var(--toc-hover); color:var(--toc-text); }
.cgpt-toc-icon-btn[aria-pressed="true"] { background:var(--toc-active); color:var(--toc-text); }
.cgpt-toc-search-wrap { padding:2px 6px 8px; flex-shrink:0; }
.cgpt-toc-search-wrap.cgpt-toc-hidden { display:none; }
.cgpt-toc-search {
  width:100%; height:30px; padding:0 10px; border:1px solid var(--toc-line); border-radius:8px;
  background:var(--toc-input); color:var(--toc-text); font:400 12.5px/1 inherit; outline:none; transition:border-color .12s,background .12s;
}
.cgpt-toc-search::placeholder { color:var(--toc-muted); }
.cgpt-toc-search:focus { background:var(--toc-canvas); border-color:var(--toc-muted); }
.cgpt-toc-list {
  flex:1 1 auto; min-height:0; overflow-y:auto; overflow-x:hidden; overscroll-behavior:contain;
  padding:2px 4px 6px 2px; margin:0; list-style:none; scrollbar-width:thin; scrollbar-color:transparent transparent;
}
.cgpt-toc-panel:hover .cgpt-toc-list { scrollbar-color:var(--toc-sb) transparent; }
.cgpt-toc-list::-webkit-scrollbar { width:4px; }
.cgpt-toc-list::-webkit-scrollbar-track, .cgpt-toc-list::-webkit-scrollbar-thumb { background:transparent; border-radius:999px; }
.cgpt-toc-panel:hover .cgpt-toc-list::-webkit-scrollbar-thumb { background:var(--toc-sb); }
.cgpt-toc-item {
  position:relative; display:flex; align-items:flex-start; gap:7px; width:100%; padding:6px 8px 6px 10px;
  margin:1px 0; border:none; border-radius:8px; background:transparent; color:var(--toc-text-2);
  text-align:left; font:400 13px/1.38 inherit; cursor:pointer; transition:background .1s,color .1s;
}
.cgpt-toc-item:hover { background:var(--toc-hover); color:var(--toc-text); }
.cgpt-toc-item.cgpt-toc-active { background:var(--toc-active); color:var(--toc-text); font-weight:500; }
.cgpt-toc-item.cgpt-toc-active::before {
  content:""; position:absolute; left:2px; top:7px; bottom:7px; width:2px; border-radius:999px; background:var(--toc-ind);
}
.cgpt-toc-item-prompt { color:var(--toc-text); font-weight:450; margin-top:4px; }
.cgpt-toc-item-prompt:first-child { margin-top:0; }
.cgpt-toc-num { flex-shrink:0; min-width:15px; margin-top:1px; color:var(--toc-muted); font-size:11.5px; font-weight:500; font-variant-numeric:tabular-nums; text-align:right; }
.cgpt-toc-item.cgpt-toc-active .cgpt-toc-num { color:var(--toc-text); }
.cgpt-toc-item-heading { padding-top:4px; padding-bottom:4px; color:var(--toc-muted); font-size:12.5px; }
.cgpt-toc-item-heading::after { content:""; position:absolute; left:16px; top:0; bottom:0; width:1px; background:var(--toc-line); pointer-events:none; }
.cgpt-toc-item-heading.cgpt-toc-active::after { background:transparent; }
.cgpt-toc-item-heading.cgpt-toc-level-1 { padding-left:24px; color:var(--toc-text-2); }
.cgpt-toc-item-heading.cgpt-toc-level-2 { padding-left:24px; }
.cgpt-toc-item-heading.cgpt-toc-level-3 { padding-left:28px; }
.cgpt-toc-item-heading.cgpt-toc-level-4 { padding-left:34px; font-size:12px; }
.cgpt-toc-label { flex:1 1 auto; min-width:0; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; word-break:break-word; }
.cgpt-toc-empty { padding:12px 10px; color:var(--toc-muted); font-size:12px; }
.cgpt-toc-footer {
  display:flex; align-items:center; gap:4px; padding:6px 4px 2px; margin-top:2px;
  border-top:1px solid var(--toc-line); flex-shrink:0; opacity:.72; transition:opacity .14s;
}
.cgpt-toc-panel:hover .cgpt-toc-footer { opacity:1; }
.cgpt-toc-foot-btn {
  flex:1 1 0; display:inline-flex; align-items:center; justify-content:center; gap:4px; height:26px; padding:0 8px;
  border:none; border-radius:7px; background:transparent; color:var(--toc-muted); font:450 12px/1 inherit; cursor:pointer; transition:background .1s,color .1s;
}
.cgpt-toc-foot-btn:hover { background:var(--toc-hover); color:var(--toc-text); }
@keyframes cgpt-toc-flash {
  0% { box-shadow:0 0 0 3px rgba(128,128,128,.24); background-color:rgba(128,128,128,.1); }
  70% { box-shadow:0 0 0 3px rgba(128,128,128,.1); background-color:rgba(128,128,128,.04); }
  100% { box-shadow:0 0 0 0 rgba(128,128,128,0); background-color:transparent; }
}
.cgpt-toc-target-flash { border-radius:8px; animation:cgpt-toc-flash 1.2s ease-out; }`;

  // ---------------------------------------------------------------------------
  // Text, Theme & Active Conversation Detection
  // ---------------------------------------------------------------------------
  function cleanDomText(node) {
    if (!node) return '';
    const clone = node.cloneNode(true);
    clone.querySelectorAll(SKIP_TEXT_SEL).forEach((n) => n.remove());
    return norm(clone.textContent);
  }

  function parseMarkdownHeadings(md) {
    if (typeof md !== 'string' || !md) return [];
    const out = [];
    let fence = '';
    for (const raw of md.split(/\r?\n/)) {
      const line = raw.trim();
      const fm = line.match(/^(`{3,}|~{3,})/);
      if (fm) { fence = !fence ? fm[1][0] : line[0] === fence ? '' : fence; continue; }
      if (fence) continue;
      const m = line.match(/^(#{1,4})\s+(.+)$/);
      if (!m) continue;
      const text = norm(
        m[2]
          .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
          .replace(/\\([\\`*_{}[\]()#+\-.!])/g, '$1')
          .replace(/`([^`]+)`/g, '$1')
          .replace(/(\*\*|__)(.*?)\1/g, '$2')
          .replace(/(\*|_)(.*?)\1/g, '$2')
          .replace(/\s+#+\s*$/, '')
      );
      if (text && !IGNORED_RE.test(text)) out.push({ level: m[1].length, text });
    }
    return out;
  }

  function parseDilHeadings(v2) {
    const code = typeof v2?.code === 'string' ? v2.code : '';
    const consts = v2?.constants || {};
    const out = [];
    for (const m of code.matchAll(/"title"\s*,\s*\{([^}]*)\}\s*,\s*([^)]+)\)/g)) {
      const sz = /"size"\s*:\s*"([^"]+)"/.exec(m[1])?.[1] || 'md';
      const level = sz === 'xl' || sz === 'lg' ? 2 : sz === 'sm' ? 4 : 3;
      const text = norm([...m[2].matchAll(/__dilConstants\["(\d+)"\]/g)].map((c) => (typeof consts[c[1]] === 'string' ? consts[c[1]] : '')).join(''));
      if (text && !IGNORED_RE.test(text)) out.push({ level, text });
    }
    return out;
  }

  function isDarkTheme() {
    const html = document.documentElement;
    if (html.classList.contains('dark')) return true;
    if (html.classList.contains('light')) return false;
    const attr = (html.getAttribute('data-theme') || '').toLowerCase();
    if (attr === 'dark' || attr === 'light') return attr === 'dark';
    const m = getComputedStyle(document.body || html).backgroundColor.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    return m ? (0.299 * +m[1] + 0.587 * +m[2] + 0.114 * +m[3]) / 255 < 0.5 : matchMedia('(prefers-color-scheme: dark)').matches;
  }

  function isHiddenEl(n) {
    if (!n || n.nodeType !== 1 || n.hidden || n.getAttribute('aria-hidden') === 'true' || n.classList.contains('sr-only')) return true;
    const cs = getComputedStyle(n);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return true;
    const r = n.getBoundingClientRect();
    return r.width <= 1 && r.height <= 1 && cs.overflow === 'hidden';
  }

  function readConversationIds(conv) {
    const domId = conv?.querySelector('[data-chatgpt-conversation-selection-target]')?.getAttribute('data-chatgpt-conversation-selection-target') || null;
    const fk = conv && Object.keys(conv).find((k) => k.startsWith('__reactFiber'));
    let scrollId = null, convId = null;
    if (fk) {
      for (let f = conv[fk], i = 0; i < 24 && f && !(scrollId && convId); i++, f = f.return) {
        const p = f.memoizedProps;
        if (!p || typeof p !== 'object') continue;
        if (!scrollId && typeof p.scrollStateConversationId === 'string' && p.scrollStateConversationId) scrollId = p.scrollStateConversationId;
        if (!convId && typeof p.conversationId === 'string' && p.conversationId) convId = p.conversationId;
      }
    }
    return { domId, scrollId, convId };
  }

  function findConversationRoot() {
    const all = [...document.querySelectorAll('[aria-label="Conversation"]')];
    if (!all.length) return document.querySelector('main') || document.body;

    const visible = all.filter((c) => {
      if (!document.contains(c) || c.getAttribute('data-transcript-hidden') === 'true') return false;
      const cs = getComputedStyle(c);
      const r = c.getBoundingClientRect();
      return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0;
    });
    if (!visible.length) return null;

    const urlId = location.pathname.match(/\/c\/([^/?#]+)/)?.[1];
    if (urlId) {
      const meta = visible.map((c) => ({ c, ...readConversationIds(c) }));
      const exact = meta.find((m) => m.domId === urlId || m.scrollId === urlId || m.convId === urlId);
      if (exact) return exact.c;

      const isLocal = (id) => typeof id === 'string' && id.startsWith('local-');
      const localMatches = meta.filter((m) => isLocal(m.domId) && (!m.scrollId || isLocal(m.scrollId)));
      if (localMatches.length) {
        return (localMatches.find((m) => m.c.getAttribute('data-transcript-hidden') === 'false') || localMatches.at(-1)).c;
      }

      if (meta.some((m) => m.domId)) return null;
    }
    return visible.find((c) => c.getAttribute('data-transcript-hidden') === 'false') || visible.at(-1);
  }

  // ---------------------------------------------------------------------------
  // Virtualized Full-History Extractor + DOM Fallback
  // ---------------------------------------------------------------------------
  function readVirtualizer(conv) {
    const outer = conv?.querySelector('[data-chatgpt-conversation-selection-target] > div.contents > div');
    const fk = outer && Object.keys(outer).find((k) => k.startsWith('__reactFiber'));
    if (!fk) return null;
    let rows = null, layout = null;
    for (let f = outer[fk], i = 0; i < 14 && f && !(rows && layout); i++, f = f.return) {
      if (!rows && Array.isArray(f.memoizedProps?.rows)) rows = f.memoizedProps.rows;
      for (let st = f.memoizedState, s = 0; !layout && s < 16 && st; s++, st = st.next) {
        const v = st.memoizedState;
        if (Array.isArray(v) && v[0] && typeof v[0] === 'object' && 'topOffsetsPx' in v[0]) layout = v[0];
      }
    }
    return rows?.length ? { outer, rows, layout } : null;
  }

  function findMountedTarget(conv, entry) {
    if (!conv || !entry) return null;
    const role = entry.kind === 'prompt' ? 'user' : 'assistant';
    const unit = entry.rowKey ? conv.querySelector(`[data-content-search-unit-key^="${cssEscape(entry.rowKey)}:"][data-content-search-unit-key$=":${role}"]`) : null;
    const target = norm(entry.text).toLowerCase();

    if (entry.kind === 'prompt') {
      if (unit) return unit.querySelector('[data-user-message-bubble="true"]') || unit;
      return [...conv.querySelectorAll('[data-user-message-bubble="true"]')].find((b) => {
        const t = cleanDomText(b).toLowerCase();
        return t === target || t.startsWith(target.slice(0, 60));
      }) || null;
    }

    let count = 0, first = null;
    for (const h of (unit || conv).querySelectorAll('h1,h2,h3,h4,[role="heading"]')) {
      if (h.closest(`pre,code,nav,aside,button,#${ROOT_ID}`) || isHiddenEl(h)) continue;
      if (cleanDomText(h).toLowerCase() === target) {
        first ||= h;
        if (count++ === (entry.occ || 0)) return h;
      }
    }
    return first;
  }

  function collectFromVirtualizer(conv) {
    const vd = readVirtualizer(conv);
    if (!vd) return null;
    const { outer, rows, layout } = vd;
    const entries = [];
    let pIdx = 0;

    rows.forEach((row, rowIdx) => {
      const items = Array.isArray(row?.turn?.items) ? row.turn.items : [];
      const rowKey = row.rowKey || layout?.turnKeys?.[rowIdx] || null;
      const topOff = layout?.topOffsetsPx?.[rowIdx];
      const rowH = layout?.heightsPx?.[rowIdx] || 0;

      for (const it of items) {
        if (it?.type !== 'user-message') continue;
        let text = norm(it.authoredPrompt || (it.responseAnnotations?.length ? it.initialEditMessage : null) || it.message || it.initialEditMessage);
        if (!text && [it.attachments, it.images, it.chatGptFileAttachments, it.chatGptImageAttachments].some((a) => a?.length)) text = '[Attachment]';
        if (!text) continue;
        const e = { id: `p-${++pIdx}`, kind: 'prompt', index: pIdx, level: 0, text, rowIdx, rowKey, outerEl: outer, vOff: typeof topOff === 'number' ? topOff : null, vH: rowH, frac: 0, occ: 0 };
        e.target = findMountedTarget(conv, e);
        entries.push(e);
      }

      const headings = [];
      for (const it of items) {
        if (it?.type !== 'assistant-message') continue;
        let added = 0;
        for (const ref of it.contentReferences || []) {
          if (ref?.type === 'dil' && ref.model_dil_v2) {
            const list = parseMarkdownHeadings(ref.model_dil_v2.fallbackMarkdown);
            const hs = list.length ? list : parseDilHeadings(ref.model_dil_v2);
            headings.push(...hs);
            added += hs.length;
          }
        }
        if (!added && typeof it.content === 'string') headings.push(...parseMarkdownHeadings(it.content));
      }

      const seen = new Map();
      headings.forEach((h, hIdx) => {
        const k = h.text.toLowerCase();
        const occ = seen.get(k) || 0;
        seen.set(k, occ + 1);
        const frac = headings.length ? Math.min(0.88, 0.12 + (0.76 * hIdx) / headings.length) : 0.15;
        const e = { id: `h-${pIdx}-${hIdx}-${h.level}`, kind: 'heading', index: pIdx, level: h.level, text: h.text, rowIdx, rowKey, outerEl: outer, vOff: typeof topOff === 'number' ? topOff + Math.round(rowH * frac) : null, vH: rowH, frac, occ };
        e.target = findMountedTarget(conv, e);
        entries.push(e);
      });
    });
    return entries.length ? entries : null;
  }

  function collectFromDom(root) {
    const sels = ['[data-transcript-key^="user-message"],[data-transcript-key^="assistant-message"]', '[data-message-author-role]', 'article[data-testid^="conversation-turn-"],article'];
    const turns = sels.map((s) => [...root.querySelectorAll(s)].filter((n) => !n.closest(`nav,aside,form,#${ROOT_ID},[data-transcript-hidden="true"]`))).find((a) => a.length) || [];
    const entries = [];
    let pIdx = 0;
    for (const turn of turns) {
      const key = (turn.getAttribute('data-transcript-key') || '').toLowerCase();
      const isUser = key.startsWith('user-message') || turn.getAttribute('data-message-author-role') === 'user' || Boolean(turn.querySelector('[data-user-message-bubble="true"],[data-message-author-role="user"]'));
      if (isUser) {
        const scope = turn.querySelector('[data-user-message-bubble="true"],[data-message-author-role="user"]') || turn;
        const text = cleanDomText(scope.querySelector('.whitespace-pre-wrap') || scope).replace(/^(you\s+said[:：]?\s*you|you\s+said|你说)[:：]?\s*/i, '').trim();
        if (text) entries.push({ id: `p-${++pIdx}`, kind: 'prompt', index: pIdx, level: 0, text, target: scope });
      } else {
        const scopes = [...turn.querySelectorAll('[data-dil-response],.markdown,.prose')];
        const seen = new Set();
        let hIdx = 0;
        for (const sc of scopes.length ? scopes : [turn]) {
          for (const h of sc.querySelectorAll('h1,h2,h3,h4,[role="heading"]')) {
            if (seen.has(h) || h.closest(`pre,code,nav,aside,button,#${ROOT_ID}`) || isHiddenEl(h)) continue;
            seen.add(h);
            const text = cleanDomText(h);
            const level = (/^H([1-6])$/.test(h.tagName) ? +h.tagName[1] : +h.getAttribute('aria-level')) || 2;
            if (text && level <= 4 && !IGNORED_RE.test(text)) entries.push({ id: `h-${pIdx}-${hIdx++}-${level}`, kind: 'heading', index: pIdx, level, text, target: h });
          }
        }
      }
    }
    return entries;
  }

  // ---------------------------------------------------------------------------
  // Scrolling & Two-Stage Virtualized Jump
  // ---------------------------------------------------------------------------
  const isWin = (c) => !c || c === document.documentElement || c === document.body || c === document.scrollingElement;
  const scrollY = (c) => (isWin(c) ? window.scrollY : c.scrollTop);
  const maxScrollY = (c) => Math.max(0, isWin(c) ? document.documentElement.scrollHeight - innerHeight : c.scrollHeight - c.clientHeight);
  const scrollToY = (c, y, behavior = 'auto') => (isWin(c) ? window : c).scrollTo({ top: Math.max(0, y), behavior });
  const outerOffsetIn = (outer, c) => (!outer || !c || !document.contains(outer) ? 0 : scrollY(c) + outer.getBoundingClientRect().top - (isWin(c) ? 0 : c.getBoundingClientRect().top));

  function findScrollContainer(ref) {
    const ok = (n) => /(auto|scroll|overlay)/.test(getComputedStyle(n).overflowY) && n.scrollHeight > n.clientHeight + 20;
    const root = findConversationRoot();
    if (root && root !== document.body && ok(root)) return root;
    for (let n = ref?.parentElement; n && n !== document.body && n !== document.documentElement; n = n.parentElement) if (ok(n)) return n;
    return document.scrollingElement || document.documentElement;
  }

  function flash(n) {
    if (!n || !document.contains(n)) return;
    n.classList.remove('cgpt-toc-target-flash');
    void n.offsetWidth;
    n.classList.add('cgpt-toc-target-flash');
    setTimeout(() => n.classList.remove('cgpt-toc-target-flash'), 1300);
  }

  function alignEl(n, behavior = 'smooth') {
    if (!n || !document.contains(n)) return;
    const c = findScrollContainer(n);
    scrollToY(c, scrollY(c) + n.getBoundingClientRect().top - (isWin(c) ? 0 : c.getBoundingClientRect().top) - TOP_PAD, behavior);
  }

  function resolveTarget(entry) {
    if (!entry) return null;
    if (entry.target && document.contains(entry.target)) return entry.target;
    return (entry.target = findMountedTarget(findConversationRoot(), entry));
  }

  function liveOffset(entry, vd) {
    const tops = vd?.layout?.topOffsetsPx;
    if (typeof entry?.rowIdx === 'number' && typeof tops?.[entry.rowIdx] === 'number') {
      return tops[entry.rowIdx] + Math.round((vd.layout.heightsPx?.[entry.rowIdx] ?? entry.vH ?? 0) * (entry.kind === 'heading' ? entry.frac || 0.15 : 0));
    }
    return typeof entry?.vOff === 'number' ? entry.vOff : null;
  }

  let jumpToken = 0;

  function jumpToEntry(entry) {
    if (!entry) return;
    const token = ++jumpToken;
    const mounted = resolveTarget(entry);
    if (mounted) { alignEl(mounted, 'smooth'); flash(mounted); return; }

    const conv = findConversationRoot();
    const c = findScrollContainer(conv);
    if (!c) return;

    const goVirtual = () => {
      const vd = readVirtualizer(conv);
      const off = liveOffset(entry, vd);
      if (typeof off !== 'number') return null;
      const raw = Math.max(0, outerOffsetIn(vd?.outer || entry.outerEl, c) + off - TOP_PAD);
      const max = maxScrollY(c);
      scrollToY(c, max > 0 ? Math.min(raw, max) : raw, 'auto');
      return raw;
    };
    if (goVirtual() === null) return;

    let attempts = 0, settled = 0;
    const refine = () => {
      if (token !== jumpToken) return;
      attempts += 1;
      const max = maxScrollY(c);
      const target = resolveTarget(entry);

      if (target && max > 40) {
        const rect = target.getBoundingClientRect();
        if (rect.height > 0) {
          const wantTop = (isWin(c) ? 0 : c.getBoundingClientRect().top) + TOP_PAD;
          const aligned = Math.abs(rect.top - wantTop) <= 24 || (max - scrollY(c) < 16 && rect.top > wantTop);
          if (!aligned) { state.lockSpyUntil = Date.now() + 900; alignEl(target, 'auto'); settled = 0; }
          else if (++settled >= 2) { flash(target); return; }
        }
      } else if (max > 40) {
        settled = 0;
        const vd = readVirtualizer(conv);
        const off = liveOffset(entry, vd);
        if (typeof off === 'number') {
          const want = Math.min(Math.max(0, outerOffsetIn(vd?.outer || entry.outerEl, c) + off - TOP_PAD), max);
          if (Math.abs(scrollY(c) - want) > 40) goVirtual();
        }
      }
      if (attempts < 28) setTimeout(refine, 60);
      else if (target && document.contains(target)) flash(target);
    };
    requestAnimationFrame(() => setTimeout(refine, 60));
  }

  function jumpToEdge(edge) {
    const token = ++jumpToken;
    const c = findScrollContainer(findConversationRoot());
    const go = (behavior) => scrollToY(c, edge === 'top' ? 0 : maxScrollY(c) + 1000, behavior);
    go(edge === 'top' ? 'smooth' : 'auto');
    if (edge === 'bottom') {
      let tries = 0;
      const settle = () => {
        if (token !== jumpToken || ++tries > 8) return;
        const max = maxScrollY(c);
        if (max > 40 && max - scrollY(c) > 40) go('auto');
        setTimeout(settle, 80);
      };
      setTimeout(settle, 70);
    }
  }

  // ---------------------------------------------------------------------------
  // State, Dock Layout & UI
  // ---------------------------------------------------------------------------
  const state = {
    side: pref.get('side', 'left') === 'right' ? 'right' : 'left',
    collapsed: pref.get('collapsed', innerWidth < 1220),
    showHeadings: pref.get('showHeadings', true),
    searchOpen: false, searchQuery: '', entries: [], signature: '', activeId: null,
    lockSpyUntil: 0, scrollEl: null, observedConv: null, lastLeft: null, lastRight: null, lastUrl: location.href,
  };

  let ui = null, btnById = new Map(), spyRaf = null, refreshTimer = null, resizeObs = null;

  function updateDockPosition() {
    if (!ui) return;
    const conv = findConversationRoot();
    const convRect = conv && conv !== document.body && conv.getBoundingClientRect().width > 0 ? conv.getBoundingClientRect() : null;
    const threadRect = convRect ? conv.querySelector('[data-chatgpt-conversation-selection-target]')?.getBoundingClientRect() : null;
    const isLeft = state.side === 'left';

    if (isLeft) {
      const sb = document.getElementById('app-shell-sidebar') || document.querySelector('[aria-label="Chat history"]')?.closest('nav,aside,[id*="sidebar"]');
      const px = convRect ? Math.max(12, Math.round(convRect.left) + 12) : state.lastLeft ?? Math.max(12, (sb ? Math.round(sb.getBoundingClientRect().right) : 0) + 12);
      state.lastLeft = px;
      ui.root.style.left = `${px}px`;
      ui.root.style.right = 'auto';
    } else {
      const px = convRect ? Math.max(12, Math.round(innerWidth - convRect.right) + 12) : state.lastRight ?? 12;
      state.lastRight = px;
      ui.root.style.right = `${px}px`;
      ui.root.style.left = 'auto';
    }

    if (convRect) {
      const gutter = threadRect ? (isLeft ? threadRect.left - convRect.left : convRect.right - threadRect.right) : (convRect.width - 768) / 2;
      ui.root.classList.toggle('cgpt-toc-narrow', gutter < 268);
    }
    if (typeof ResizeObserver === 'function' && convRect && conv !== state.observedConv) {
      resizeObs?.disconnect();
      resizeObs = new ResizeObserver(updateDockPosition);
      resizeObs.observe(conv);
      state.observedConv = conv;
    }
  }

  function syncSideControls() {
    if (!ui) return;
    const isLeft = state.side === 'left';
    const label = isLeft ? 'Move Table of Contents to right' : 'Move Table of Contents to left';
    ui.root.dataset.tocSide = state.side;
    ui.sideBtn.replaceChildren(isLeft ? ICONS.dockRight() : ICONS.dockLeft());
    ui.sideBtn.title = `${label} (Alt+Shift+L)`;
    ui.sideBtn.setAttribute('aria-label', label);
    ui.collapseBtn.replaceChildren(isLeft ? ICONS.collapseLeft() : ICONS.collapseRight());
    updateDockPosition();
  }

  const setSide = (next) => { state.side = next === 'right' ? 'right' : 'left'; pref.set('side', state.side); syncSideControls(); };
  const setCollapsed = (next) => { state.collapsed = Boolean(next); pref.set('collapsed', state.collapsed); ui?.root.classList.toggle('cgpt-toc-collapsed', state.collapsed); };
  const syncTheme = () => ui?.root.classList.toggle('cgpt-toc-dark', isDarkTheme());
  const visibleEntries = () => state.entries.filter((e) => (state.showHeadings || e.kind !== 'heading') && (!state.searchQuery || e.text.toLowerCase().includes(state.searchQuery)));

  function buildUI() {
    const iconBtn = (props, child) => el('button', { type: 'button', className: 'cgpt-toc-icon-btn', ...props }, child);
    const pillCount = el('span', { className: 'cgpt-toc-count', text: '0' });
    const countBadge = el('span', { className: 'cgpt-toc-count', text: '0' });
    const pill = el('button', { type: 'button', className: 'cgpt-toc-pill', title: 'Open Table of Contents (Alt+Shift+T)', 'aria-label': 'Open Table of Contents', on: { click: () => setCollapsed(false) } }, ICONS.toc(), el('span', { text: 'Contents' }), pillCount);

    const sideBtn = iconBtn({ on: { click: () => setSide(state.side === 'left' ? 'right' : 'left') } });
    const headingsBtn = iconBtn({
      title: 'Toggle assistant headings', 'aria-label': 'Toggle assistant headings', 'aria-pressed': String(state.showHeadings),
      on: { click: () => { state.showHeadings = !state.showHeadings; pref.set('showHeadings', state.showHeadings); headingsBtn.setAttribute('aria-pressed', String(state.showHeadings)); state.signature = ''; renderList(); updateScrollspy(); } },
    }, ICONS.headings());

    const closeSearch = () => {
      state.searchQuery = ''; searchInput.value = ''; state.searchOpen = false;
      searchBtn.setAttribute('aria-pressed', 'false'); searchWrap.classList.add('cgpt-toc-hidden');
      state.signature = ''; renderList();
    };
    const searchInput = el('input', {
      type: 'search', className: 'cgpt-toc-search', placeholder: 'Filter contents…', 'aria-label': 'Filter table of contents',
      on: { input: () => { state.searchQuery = searchInput.value.trim().toLowerCase(); state.signature = ''; renderList(); }, keydown: (e) => { if (e.key === 'Escape') closeSearch(); } },
    });
    const searchWrap = el('div', { className: 'cgpt-toc-search-wrap cgpt-toc-hidden' }, searchInput);
    const searchBtn = iconBtn({
      title: 'Filter contents', 'aria-label': 'Filter contents', 'aria-pressed': 'false',
      on: { click: () => { if (state.searchOpen) closeSearch(); else { state.searchOpen = true; searchBtn.setAttribute('aria-pressed', 'true'); searchWrap.classList.remove('cgpt-toc-hidden'); searchInput.focus(); } } },
    }, ICONS.search());
    const collapseBtn = iconBtn({ title: 'Collapse Table of Contents (Alt+Shift+T)', 'aria-label': 'Collapse Table of Contents', on: { click: () => setCollapsed(true) } });

    const list = el('div', { className: 'cgpt-toc-list', role: 'list' });
    const panel = el('nav', { className: 'cgpt-toc-panel', 'aria-label': 'Table of Contents' },
      el('div', { className: 'cgpt-toc-header' },
        el('div', { className: 'cgpt-toc-title-wrap' }, el('span', { className: 'cgpt-toc-title', text: 'Contents' }), countBadge),
        el('div', { className: 'cgpt-toc-actions' }, sideBtn, headingsBtn, searchBtn, collapseBtn)
      ),
      searchWrap, list,
      el('div', { className: 'cgpt-toc-footer' },
        el('button', { type: 'button', className: 'cgpt-toc-foot-btn', 'aria-label': 'Scroll to top of conversation', on: { click: () => jumpToEdge('top') } }, ICONS.up(), el('span', { text: 'Top' })),
        el('button', { type: 'button', className: 'cgpt-toc-foot-btn', 'aria-label': 'Scroll to bottom of conversation', on: { click: () => jumpToEdge('bottom') } }, ICONS.down(), el('span', { text: 'Bottom' }))
      )
    );
    const root = el('aside', { id: ROOT_ID, 'aria-label': 'Conversation Table of Contents' }, pill, panel);
    document.body.appendChild(root);

    ui = { root, pillCount, countBadge, sideBtn, collapseBtn, searchInput, list };
    syncTheme();
    syncSideControls();
    ui.root.classList.toggle('cgpt-toc-collapsed', state.collapsed);
  }

  function renderList() {
    if (!ui) return;
    if (!state.entries.length) { ui.root.classList.add('cgpt-toc-hidden'); return; }
    ui.root.classList.remove('cgpt-toc-hidden');

    const items = visibleEntries();
    const sig = `${state.showHeadings}|${state.searchQuery}|` + items.map((e) => `${e.id}:${e.kind}:${e.level}:${e.text}`).join('\n');
    ui.countBadge.textContent = ui.pillCount.textContent = String(items.length);
    if (sig === state.signature) return;
    state.signature = sig;

    const prevTop = ui.list.scrollTop;
    ui.list.textContent = '';
    btnById = new Map();
    if (!items.length) { ui.list.appendChild(el('div', { className: 'cgpt-toc-empty', text: state.searchQuery ? 'No matching items' : 'No sections yet' })); return; }

    const frag = document.createDocumentFragment();
    for (const entry of items) {
      const cls = entry.kind === 'prompt' ? 'cgpt-toc-item cgpt-toc-item-prompt' : `cgpt-toc-item cgpt-toc-item-heading cgpt-toc-level-${Math.min(4, Math.max(1, entry.level))}`;
      const btn = el('button', {
        type: 'button', role: 'listitem', className: entry.id === state.activeId ? `${cls} cgpt-toc-active` : cls,
        dataset: { tocId: entry.id }, title: entry.text.length > 260 ? entry.text.slice(0, 260) + '…' : entry.text,
        on: { click: () => { const fresh = state.entries.find((e) => e.id === entry.id) || entry; state.lockSpyUntil = Date.now() + 900; setActiveId(entry.id, false); jumpToEntry(fresh); } },
      }, entry.kind === 'prompt' ? el('span', { className: 'cgpt-toc-num', text: String(entry.index) }) : null, el('span', { className: 'cgpt-toc-label', text: entry.text }));
      btnById.set(entry.id, btn);
      frag.appendChild(btn);
    }
    ui.list.appendChild(frag);
    ui.list.scrollTop = prevTop;
  }

  function setActiveId(id, scrollIntoToc = true) {
    if (state.activeId === id) return;
    btnById.get(state.activeId)?.classList.remove('cgpt-toc-active');
    state.activeId = id;
    const btn = btnById.get(id);
    if (!btn) return;
    btn.classList.add('cgpt-toc-active');
    if (scrollIntoToc && !state.collapsed && ui?.list) {
      const lr = ui.list.getBoundingClientRect(), br = btn.getBoundingClientRect();
      if (br.top < lr.top + 8 || br.bottom > lr.bottom - 8) btn.scrollIntoView({ block: 'nearest' });
    }
  }

  // ---------------------------------------------------------------------------
  // Scrollspy & Instant SPA Navigation
  // ---------------------------------------------------------------------------
  const onScroll = () => { if (spyRaf === null) spyRaf = requestAnimationFrame(() => { spyRaf = null; updateScrollspy(); }); };

  function updateScrollspy() {
    if (Date.now() < state.lockSpyUntil) return;
    const items = visibleEntries();
    if (!items.length) return;
    const c = state.scrollEl;
    const cTop = isWin(c) ? 0 : c.getBoundingClientRect().top;
    const y = scrollY(c);
    const vd = readVirtualizer(findConversationRoot());
    const base = outerOffsetIn(vd?.outer || items[0].outerEl, c);

    let active = items[0].id;
    for (const e of items) {
      const t = resolveTarget(e);
      if (t) { if (t.getBoundingClientRect().top <= cTop + 130) active = e.id; else break; }
      else { const off = liveOffset(e, vd); if (typeof off === 'number') { if (base + off <= y + 130) active = e.id; else break; } }
    }
    if (c && !isWin(c) && c.scrollHeight - c.scrollTop - c.clientHeight < 24) active = items.at(-1).id;
    setActiveId(active, true);
  }

  function refreshToc() {
    if (!document.getElementById(ROOT_ID)) buildUI();
    syncTheme();
    updateDockPosition();
    const root = findConversationRoot();
    state.entries = root ? collectFromVirtualizer(root) || collectFromDom(root) : [];
    renderList();
    const nextScroll = root ? findScrollContainer(root) : null;
    if (nextScroll !== state.scrollEl) {
      state.scrollEl?.removeEventListener('scroll', onScroll);
      state.scrollEl = nextScroll;
      state.scrollEl?.addEventListener('scroll', onScroll, { passive: true });
    }
    updateScrollspy();
  }

  const scheduleRefresh = (ms = 60) => { clearTimeout(refreshTimer); refreshTimer = setTimeout(refreshToc, ms); };

  function clearStaleToc() {
    state.entries = []; state.activeId = null; state.signature = '';
    if (state.searchQuery) { state.searchQuery = ''; if (ui) ui.searchInput.value = ''; }
    if (ui) { ui.root.classList.add('cgpt-toc-hidden'); ui.list.textContent = ''; btnById = new Map(); }
  }

  function handleUrlChange() {
    if (location.href === state.lastUrl) return;
    state.lastUrl = location.href;
    clearStaleToc();
    requestAnimationFrame(refreshToc);
    for (const ms of [60, 220, 600]) setTimeout(refreshToc, ms);
  }

  function startObservers() {
    if (!window.__cgptTocHistoryPatched) {
      window.__cgptTocHistoryPatched = true;
      for (const fn of ['pushState', 'replaceState']) {
        const orig = history[fn];
        history[fn] = function (...a) { const r = orig.apply(this, a); handleUrlChange(); return r; };
      }
    }
    new MutationObserver((m) => { if (m.some((x) => !x.target?.closest?.(`#${ROOT_ID}`))) scheduleRefresh(60); })
      .observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-transcript-hidden', 'data-chatgpt-conversation-selection-target'] });
    new MutationObserver(syncTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme', 'style'] });

    document.addEventListener('click', (e) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const t = e.target?.closest?.('a[href],button[data-initial-home-action="new-chat"]');
      if (!t || t.getAttribute('target') === '_blank') return;
      if (t.tagName !== 'A') return clearStaleToc();
      const href = t.getAttribute('href') || '';
      if ((href === '/' || href.startsWith('/c/') || /^\/g\/[^/]+\/c\//.test(href)) && href !== location.pathname) {
        clearStaleToc();
      }
    }, true);

    window.navigation?.addEventListener?.('navigate', () => setTimeout(handleUrlChange, 0));
    addEventListener('resize', updateDockPosition, { passive: true });
    addEventListener('popstate', handleUrlChange);
    addEventListener('scroll', onScroll, { passive: true });
    setInterval(handleUrlChange, 350);
    addEventListener('keydown', (e) => {
      if (!e.altKey || !e.shiftKey || !state.entries.length) return;
      const k = e.key.toLowerCase();
      if (k === 't') { e.preventDefault(); setCollapsed(!state.collapsed); }
      else if (k === 'l') { e.preventDefault(); setSide(state.side === 'left' ? 'right' : 'left'); }
    });
  }

  if (!document.getElementById(STYLE_ID)) (document.head || document.documentElement).appendChild(el('style', { id: STYLE_ID, text: TOC_CSS }));
  buildUI();
  startObservers();
  refreshToc();
  setTimeout(refreshToc, 800);
  setTimeout(refreshToc, 2000);
})();
