// ==UserScript==
// @name         Gemini Table of Contents
// @namespace    https://github.com/NatumeMituan/userscripts
// @version      1.0.0
// @description  Native-feeling, theme-aware Table of Contents rail for Google Gemini (Left/Right dock, prompts & headings, lazy-history support, jump scroll, scrollspy, filter).
// @author       NatumeMituan
// @license      MIT
// @icon         https://www.google.com/s2/favicons?sz=64&domain=gemini.google.com
// @homepageURL  https://github.com/NatumeMituan/userscripts/tree/main/gemini-toc
// @supportURL   https://github.com/NatumeMituan/userscripts/issues
// @match        https://gemini.google.com/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  const ROOT_ID = 'gem-toc-root';
  const STYLE_ID = 'gem-toc-styles';
  const PREF_PREFIX = 'gem_toc_v1_';
  const TOP_PAD = 72;
  const IGNORED_RE = /^(you\s+said|gemini\s+said|conversation\s+with\s+gemini|show\s+thinking|hide\s+thinking|thinking\b)/i;
  const SKIP_TEXT_SEL = 'script,style,button,svg,noscript,.sr-only,.cdk-visually-hidden,[aria-hidden="true"],[role="button"],[role="tooltip"]';
  const HEADING_EXCLUDE_SEL = `model-thoughts,pre,code,code-block,nav,aside,button,sources-list,follow-up,immersive-entry-chip,.cdk-visually-hidden,.sr-only,#${ROOT_ID}`;
  const SCROLLER_SEL = 'infinite-scroller[data-test-id="chat-history-container"],infinite-scroller.chat-history';
  const GEMINI_ROUTE_RE = /^(?:\/u\/\d+)?\/(?:app(?:\/|$)|gem(?:\/|$)|share(?:\/|$))/;
  const SIDENAV_TAGS = new Set(['BARD-SIDENAV', 'BARD-SIDENAV-CONTENT', 'CHAT-WINDOW']);

  if (document.getElementById(ROOT_ID)) return;

  // ---------------------------------------------------------------------------
  // Utilities (Preferences, DOM/SVG Builders — Trusted Types safe, no innerHTML)
  // ---------------------------------------------------------------------------
  const pref = {
    get: (k, fb) => { try { const v = localStorage.getItem(PREF_PREFIX + k); return v !== null ? JSON.parse(v) : fb; } catch { return fb; } },
    set: (k, v) => { try { localStorage.setItem(PREF_PREFIX + k, JSON.stringify(v)); } catch {} },
  };

  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();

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
    const svgEl = (tag, attrs) => {
      const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
      return n;
    };
    const s = svgEl('svg', {
      width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
      'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true',
    });
    if (rect) s.appendChild(svgEl('rect', rect));
    for (const d of paths) s.appendChild(svgEl('path', { d }));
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
  // Native Gemini Styles (Material 3 / Google Sans Flex monochrome rail)
  // ---------------------------------------------------------------------------
  const TOC_CSS = `
#${ROOT_ID} {
  --toc-canvas:#ffffff; --toc-text:#1f1f1f; --toc-text-2:#444746; --toc-muted:#747775;
  --toc-hover:rgba(31,31,31,.05); --toc-active:rgba(31,31,31,.075); --toc-ind:#1f1f1f;
  --toc-line:rgba(31,31,31,.10); --toc-input:rgba(31,31,31,.04); --toc-sb:rgba(31,31,31,.18);
  --toc-shadow:0 4px 20px rgba(0,0,0,.08);
  position:fixed; top:60px; bottom:20px; z-index:40; width:244px;
  font:400 13px/1.4 "Google Sans Flex","Google Sans","Helvetica Neue",ui-sans-serif,-apple-system,system-ui,"Segoe UI",Roboto,Arial,sans-serif;
  color:var(--toc-text); pointer-events:none; user-select:none; -webkit-font-smoothing:antialiased;
}
#${ROOT_ID}.gem-toc-dark {
  --toc-canvas:#131314; --toc-text:#e3e3e3; --toc-text-2:#c4c7c5; --toc-muted:#8e918f;
  --toc-hover:rgba(255,255,255,.06); --toc-active:rgba(255,255,255,.10); --toc-ind:#e3e3e3;
  --toc-line:rgba(255,255,255,.12); --toc-input:rgba(255,255,255,.06); --toc-sb:rgba(255,255,255,.22);
  --toc-shadow:0 6px 24px rgba(0,0,0,.45);
}
#${ROOT_ID}.gem-toc-hidden { display:none !important; }
#${ROOT_ID}.gem-toc-collapsed { width:auto; bottom:auto !important; }
#${ROOT_ID} * { box-sizing:border-box; }
.gem-toc-panel { width:100%; max-height:100%; display:flex; flex-direction:column; background:transparent; overflow:hidden; pointer-events:auto; }
#${ROOT_ID}.gem-toc-narrow { bottom:148px; }
#${ROOT_ID}.gem-toc-narrow .gem-toc-panel { background:var(--toc-canvas); border:1px solid var(--toc-line); border-radius:12px; box-shadow:var(--toc-shadow); }
#${ROOT_ID}.gem-toc-collapsed .gem-toc-panel { display:none; }
.gem-toc-pill {
  display:none; align-items:center; gap:6px; height:32px; padding:0 10px; background:transparent;
  border:1px solid transparent; border-radius:999px; color:var(--toc-text-2); font:500 12.5px/1 inherit;
  cursor:pointer; pointer-events:auto; transition:background .12s,color .12s,border-color .12s;
}
.gem-toc-pill:hover { background:var(--toc-hover); color:var(--toc-text); }
#${ROOT_ID}.gem-toc-narrow .gem-toc-pill { background:var(--toc-canvas); border-color:var(--toc-line); box-shadow:var(--toc-shadow); }
#${ROOT_ID}.gem-toc-collapsed .gem-toc-pill { display:inline-flex; }
.gem-toc-header { display:flex; align-items:center; justify-content:space-between; gap:4px; padding:4px 4px 6px 10px; flex-shrink:0; }
#${ROOT_ID}.gem-toc-narrow .gem-toc-header { padding:8px 6px 6px 12px; border-bottom:1px solid var(--toc-line); }
.gem-toc-title-wrap { display:flex; align-items:baseline; gap:6px; min-width:0; }
.gem-toc-title { font-size:12px; font-weight:500; color:var(--toc-muted); }
.gem-toc-count { font-size:11px; color:var(--toc-muted); opacity:.85; font-variant-numeric:tabular-nums; }
.gem-toc-actions { display:flex; align-items:center; gap:1px; flex-shrink:0; opacity:.72; transition:opacity .14s; }
.gem-toc-panel:hover .gem-toc-actions, .gem-toc-panel:focus-within .gem-toc-actions { opacity:1; }
.gem-toc-icon-btn {
  display:inline-flex; align-items:center; justify-content:center; width:26px; height:26px; padding:0;
  border:none; border-radius:6px; background:transparent; color:var(--toc-muted); cursor:pointer; transition:background .12s,color .12s;
}
.gem-toc-icon-btn:hover { background:var(--toc-hover); color:var(--toc-text); }
.gem-toc-icon-btn[aria-pressed="true"] { background:var(--toc-active); color:var(--toc-text); }
.gem-toc-search-wrap { padding:2px 6px 8px; flex-shrink:0; }
.gem-toc-search-wrap.gem-toc-hidden { display:none; }
.gem-toc-search {
  width:100%; height:30px; padding:0 10px; border:1px solid var(--toc-line); border-radius:8px;
  background:var(--toc-input); color:var(--toc-text); font:400 12.5px/1 inherit; outline:none; transition:border-color .12s,background .12s;
}
.gem-toc-search::placeholder { color:var(--toc-muted); }
.gem-toc-search:focus { background:var(--toc-canvas); border-color:var(--toc-muted); }
.gem-toc-list {
  flex:1 1 auto; min-height:0; overflow-y:auto; overflow-x:hidden; overscroll-behavior:contain;
  padding:2px 4px 6px 2px; scrollbar-width:thin; scrollbar-color:transparent transparent;
}
.gem-toc-panel:hover .gem-toc-list { scrollbar-color:var(--toc-sb) transparent; }
.gem-toc-list::-webkit-scrollbar { width:4px; }
.gem-toc-list::-webkit-scrollbar-track, .gem-toc-list::-webkit-scrollbar-thumb { background:transparent; border-radius:999px; }
.gem-toc-panel:hover .gem-toc-list::-webkit-scrollbar-thumb { background:var(--toc-sb); }
.gem-toc-item {
  position:relative; display:flex; align-items:flex-start; gap:7px; width:100%; padding:6px 8px 6px 10px;
  margin:1px 0; border:none; border-radius:8px; background:transparent; color:var(--toc-text-2);
  text-align:left; font:400 13px/1.38 inherit; cursor:pointer; transition:background .1s,color .1s;
}
.gem-toc-item:hover { background:var(--toc-hover); color:var(--toc-text); }
.gem-toc-item.gem-toc-active { background:var(--toc-active); color:var(--toc-text); font-weight:500; }
.gem-toc-item.gem-toc-active::before {
  content:""; position:absolute; left:2px; top:7px; bottom:7px; width:2px; border-radius:999px; background:var(--toc-ind);
}
.gem-toc-item-prompt { color:var(--toc-text); font-weight:450; margin-top:4px; }
.gem-toc-item-prompt:first-child { margin-top:0; }
.gem-toc-num { flex-shrink:0; min-width:15px; margin-top:1px; color:var(--toc-muted); font-size:11.5px; font-weight:500; font-variant-numeric:tabular-nums; text-align:right; }
.gem-toc-item.gem-toc-active .gem-toc-num { color:var(--toc-text); }
.gem-toc-item-heading { padding-top:4px; padding-bottom:4px; color:var(--toc-muted); font-size:12.5px; }
.gem-toc-item-heading::after { content:""; position:absolute; left:16px; top:0; bottom:0; width:1px; background:var(--toc-line); pointer-events:none; }
.gem-toc-item-heading.gem-toc-active::after { background:transparent; }
.gem-toc-item-heading.gem-toc-level-1 { padding-left:24px; color:var(--toc-text-2); }
.gem-toc-item-heading.gem-toc-level-2 { padding-left:24px; }
.gem-toc-item-heading.gem-toc-level-3 { padding-left:28px; }
.gem-toc-item-heading.gem-toc-level-4 { padding-left:34px; font-size:12px; }
.gem-toc-label { flex:1 1 auto; min-width:0; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; word-break:break-word; }
.gem-toc-empty { padding:12px 10px; color:var(--toc-muted); font-size:12px; }
.gem-toc-footer {
  display:flex; align-items:center; gap:4px; padding:6px 4px 2px; margin-top:2px;
  border-top:1px solid var(--toc-line); flex-shrink:0; opacity:.72; transition:opacity .14s;
}
.gem-toc-panel:hover .gem-toc-footer { opacity:1; }
.gem-toc-foot-btn {
  flex:1 1 0; display:inline-flex; align-items:center; justify-content:center; gap:4px; height:26px; padding:0 8px;
  border:none; border-radius:7px; background:transparent; color:var(--toc-muted); font:450 12px/1 inherit; cursor:pointer; transition:background .1s,color .1s;
}
.gem-toc-foot-btn:hover { background:var(--toc-hover); color:var(--toc-text); }
@keyframes gem-toc-flash {
  0% { box-shadow:0 0 0 3px rgba(128,128,128,.24); background-color:rgba(128,128,128,.1); }
  70% { box-shadow:0 0 0 3px rgba(128,128,128,.1); background-color:rgba(128,128,128,.04); }
  100% { box-shadow:0 0 0 0 rgba(128,128,128,0); background-color:transparent; }
}
.gem-toc-target-flash { border-radius:8px; animation:gem-toc-flash 1.2s ease-out; }`;

  // ---------------------------------------------------------------------------
  // Text, Theme & Active Conversation Detection
  // ---------------------------------------------------------------------------
  function cleanDomText(node) {
    if (!node) return '';
    const clone = node.cloneNode(true);
    clone.querySelectorAll(SKIP_TEXT_SEL).forEach((n) => n.remove());
    return norm(clone.textContent);
  }

  function extractPromptText(uq) {
    if (!uq) return '';
    const scope = uq.querySelector('.query-text') || uq.querySelector('user-query-content') || uq;
    const lines = [...scope.querySelectorAll('.query-text-line')]
      .map((p) => cleanDomText(p))
      .filter(Boolean);
    let text = lines.length ? norm(lines.join(' ')) : cleanDomText(scope);
    text = text.replace(/^(you\s+said|你说)[:：]?\s*/i, '').trim();
    if (!text && uq.querySelector('user-query-file-carousel, user-query-file-preview, img')) {
      text = '[Attachment]';
    }
    return text;
  }

  function isDarkTheme() {
    for (const node of [document.body, document.documentElement]) {
      if (!node) continue;
      if (node.classList.contains('dark-theme') || node.classList.contains('dark')) return true;
      if (node.classList.contains('light-theme') || node.classList.contains('light')) return false;
      const attr = (node.getAttribute('data-theme') || '').toLowerCase();
      if (attr === 'dark' || attr === 'light') return attr === 'dark';
    }
    const m = getComputedStyle(document.body || document.documentElement).backgroundColor.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    return m ? (0.299 * +m[1] + 0.587 * +m[2] + 0.114 * +m[3]) / 255 < 0.5 : matchMedia('(prefers-color-scheme: dark)').matches;
  }

  function isHiddenEl(n) {
    if (!n || n.nodeType !== 1 || n.hidden || n.getAttribute('aria-hidden') === 'true' || n.closest('.sr-only,.cdk-visually-hidden')) return true;
    const cs = getComputedStyle(n);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return true;
    if (!n.closest('.conversation-container')) {
      const r = n.getBoundingClientRect();
      if (r.width <= 1 && r.height <= 1 && cs.overflow === 'hidden') return true;
    }
    return false;
  }

  function findConversationRoot() {
    return (
      document.querySelector(SCROLLER_SEL) ||
      document.querySelector('chat-window') ||
      document.querySelector('main') ||
      document.body
    );
  }

  // ---------------------------------------------------------------------------
  // DOM Turn & Heading Extractor (uses textContent for content-visibility: auto)
  // ---------------------------------------------------------------------------
  function pushPrompt(entries, uq, turnId, pIdx) {
    const text = extractPromptText(uq);
    if (!text) return pIdx;
    const target = uq.querySelector('.user-query-bubble-with-background, user-query-content') || uq;
    entries.push({ id: `p-${turnId}`, turnId, kind: 'prompt', index: ++pIdx, level: 0, text, target });
    return pIdx;
  }

  function collectHeadings(mr, turnId, pIdx) {
    if (!mr) return [];
    const scopes = [...mr.querySelectorAll('message-content, .markdown-main-panel, .markdown')];
    const seen = new Set();
    const out = [];
    let hIdx = 0;
    for (const sc of scopes.length ? scopes : [mr]) {
      for (const h of sc.querySelectorAll('h1,h2,h3,h4,[role="heading"]')) {
        if (seen.has(h) || h.closest(HEADING_EXCLUDE_SEL) || isHiddenEl(h)) continue;
        seen.add(h);
        const text = cleanDomText(h);
        const level = (/^H([1-6])$/.test(h.tagName) ? +h.tagName[1] : +h.getAttribute('aria-level')) || 2;
        if (text && level <= 4 && !IGNORED_RE.test(text)) {
          out.push({ id: `h-${turnId}-${hIdx++}-${level}`, turnId, kind: 'heading', index: pIdx, level, text, target: h });
        }
      }
    }
    return out;
  }

  function collectFromDom(root) {
    if (!root) return [];
    const entries = [];
    const exclude = `#${ROOT_ID},bard-sidenav`;
    const containers = [...root.querySelectorAll('.conversation-container')].filter((n) => !n.closest(exclude));
    let pIdx = 0;

    if (containers.length) {
      containers.forEach((turn, tIdx) => {
        const turnId = turn.id || `t-${tIdx}`;
        const uq = turn.querySelector('user-query');
        if (uq) pIdx = pushPrompt(entries, uq, turnId, pIdx);
        const mr = turn.querySelector('model-response');
        if (mr) entries.push(...collectHeadings(mr, turnId, pIdx));
      });
      return entries;
    }

    // Fallback: document-order user-query / model-response elements
    const nodes = [...root.querySelectorAll('user-query,model-response')].filter((n) => !n.closest(exclude));
    nodes.forEach((node, idx) => {
      const turnId = `f-${idx}`;
      if (node.tagName === 'USER-QUERY') pIdx = pushPrompt(entries, node, turnId, pIdx);
      else entries.push(...collectHeadings(node, turnId, pIdx));
    });
    return entries;
  }

  // ---------------------------------------------------------------------------
  // Scrolling & Iterative Settle (handles content-visibility: auto resizing)
  // ---------------------------------------------------------------------------
  const isWin = (c) => !c || c === document.documentElement || c === document.body || c === document.scrollingElement;
  const scrollY = (c) => (isWin(c) ? window.scrollY : c.scrollTop);
  const maxScrollY = (c) => Math.max(0, isWin(c) ? document.documentElement.scrollHeight - innerHeight : c.scrollHeight - c.clientHeight);
  const scrollToY = (c, y, behavior = 'auto') => (isWin(c) ? window : c).scrollTo({ top: Math.max(0, y), behavior });

  function findScrollContainer(ref) {
    const ok = (n) => n && /(auto|scroll|overlay)/.test(getComputedStyle(n).overflowY) && n.scrollHeight > n.clientHeight + 20;
    const gemScroller = document.querySelector(SCROLLER_SEL);
    if (ok(gemScroller)) return gemScroller;
    for (let n = ref?.parentElement; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
      if (ok(n)) return n;
    }
    if (gemScroller) return gemScroller;
    return document.scrollingElement || document.documentElement;
  }

  function flash(n) {
    if (!n || !document.contains(n)) return;
    n.classList.remove('gem-toc-target-flash');
    void n.offsetWidth;
    n.classList.add('gem-toc-target-flash');
    setTimeout(() => n.classList.remove('gem-toc-target-flash'), 1300);
  }

  function alignEl(n, behavior = 'smooth', c = findScrollContainer(n)) {
    if (!n || !document.contains(n)) return;
    const cTop = isWin(c) ? 0 : c.getBoundingClientRect().top;
    scrollToY(c, scrollY(c) + n.getBoundingClientRect().top - cTop - TOP_PAD, behavior);
  }

  function offsetDiff(c, target) {
    const cTop = isWin(c) ? 0 : c.getBoundingClientRect().top;
    const diff = target.getBoundingClientRect().top - (cTop + TOP_PAD);
    const clamped = (maxScrollY(c) - scrollY(c) < 16 && diff > 0) || (scrollY(c) <= 1 && diff < 0);
    return { diff, clamped };
  }

  function resolveTarget(entry) {
    if (!entry) return null;
    if (entry.target && document.contains(entry.target)) return entry.target;
    const fresh = state.entries.find((e) => e.id === entry.id);
    if (fresh?.target && document.contains(fresh.target)) {
      entry.target = fresh.target;
      return fresh.target;
    }
    return null;
  }

  let jumpToken = 0;

  function jumpToEntry(entry) {
    if (!entry) return;
    const token = ++jumpToken;
    const initial = resolveTarget(entry);
    if (!initial) return;
    const c = findScrollContainer(initial);
    const { diff: delta } = offsetDiff(c, initial);

    state.lockSpyUntil = Date.now() + 900;

    if (Math.abs(delta) < innerHeight * 1.2) {
      alignEl(initial, 'smooth', c);
      flash(initial);
      setTimeout(() => {
        if (token !== jumpToken) return;
        const t = resolveTarget(entry);
        if (!t) return;
        const { diff, clamped } = offsetDiff(c, t);
        if (!clamped && Math.abs(diff) > 20) {
          state.lockSpyUntil = Date.now() + 300;
          alignEl(t, 'auto', c);
        }
      }, 450);
      return;
    }

    // Distant jump across content-visibility: auto containers: jump instantly and iteratively settle
    alignEl(initial, 'auto', c);
    let attempts = 0, settled = 0;
    const refine = () => {
      if (token !== jumpToken) return;
      attempts += 1;
      const target = resolveTarget(entry);
      if (target) {
        const { diff, clamped } = offsetDiff(c, target);
        if (Math.abs(diff) <= 18 || clamped) {
          if (++settled >= 2) { flash(target); return; }
        } else {
          settled = 0;
          state.lockSpyUntil = Date.now() + 400;
          alignEl(target, 'auto', c);
        }
      }
      if (attempts < 24) setTimeout(refine, 60);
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
        if (token !== jumpToken || ++tries > 10) return;
        const max = maxScrollY(c);
        if (max > 40 && max - scrollY(c) > 24) go('auto');
        setTimeout(settle, 70);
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
    lockSpyUntil: 0, scrollEl: null, observedEls: new Set(), lastLeft: null, lastRight: null, lastUrl: location.href,
    staleSig: '', staleUntil: 0,
  };

  let ui = null, btnById = new Map(), spyRaf = null, refreshTimer = null, resizeObs = null;

  function findThreadColumnRect(conv, convRect) {
    for (const n of conv.querySelectorAll('user-query, .markdown > p, .markdown > h3, .markdown > h2')) {
      const r = n.getBoundingClientRect();
      if (r.width > 120 && r.width < convRect.width - 80 && r.height > 0) return r;
    }
    return null;
  }

  function syncResizeObserver() {
    if (typeof ResizeObserver !== 'function') return;
    if (!resizeObs) resizeObs = new ResizeObserver(updateDockPosition);
    const next = new Set([
      document.querySelector('chat-window'),
      document.querySelector(SCROLLER_SEL),
      document.querySelector('bard-sidenav'),
      document.querySelector('input-container'),
    ].filter(Boolean));
    for (const old of state.observedEls) {
      if (!next.has(old) || !document.contains(old)) { resizeObs.unobserve(old); state.observedEls.delete(old); }
    }
    for (const t of next) {
      if (!state.observedEls.has(t)) { resizeObs.observe(t); state.observedEls.add(t); }
    }
  }

  function updateDockPosition() {
    if (!ui) return;
    const pane = document.querySelector(SCROLLER_SEL) || document.querySelector('chat-window');
    const paneRect = pane?.getBoundingClientRect();
    const convRect = paneRect?.width > 0 ? paneRect : null;
    const isLeft = state.side === 'left';

    if (isLeft) {
      const sb = document.querySelector('bard-sidenav');
      const px = convRect
        ? Math.max(12, Math.round(convRect.left) + 12)
        : state.lastLeft ?? Math.max(12, (sb ? Math.round(sb.getBoundingClientRect().right) : 0) + 12);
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
      const threadRect = findThreadColumnRect(pane, convRect);
      const gutter = threadRect
        ? (isLeft ? threadRect.left - convRect.left : convRect.right - threadRect.right)
        : (convRect.width - 708) / 2;
      const narrow = gutter < 268;
      ui.root.classList.toggle('gem-toc-narrow', narrow);
      const inputH = narrow && !state.collapsed ? (document.querySelector('input-container')?.getBoundingClientRect().height || 0) : 0;
      ui.root.style.bottom = narrow && !state.collapsed ? `${inputH > 40 ? Math.round(inputH) + 16 : 148}px` : '';
    }

    syncResizeObserver();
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
  const setCollapsed = (next) => { state.collapsed = Boolean(next); pref.set('collapsed', state.collapsed); ui?.root.classList.toggle('gem-toc-collapsed', state.collapsed); updateDockPosition(); };
  const syncTheme = () => ui?.root.classList.toggle('gem-toc-dark', isDarkTheme());
  const visibleEntries = () => state.entries.filter((e) => (state.showHeadings || e.kind !== 'heading') && (!state.searchQuery || e.text.toLowerCase().includes(state.searchQuery)));

  function buildUI() {
    const iconBtn = (props, child) => el('button', { type: 'button', className: 'gem-toc-icon-btn', ...props }, child);
    const pillCount = el('span', { className: 'gem-toc-count', text: '0' });
    const countBadge = el('span', { className: 'gem-toc-count', text: '0' });
    const pill = el('button', {
      type: 'button', className: 'gem-toc-pill', title: 'Open Table of Contents (Alt+Shift+T)', 'aria-label': 'Open Table of Contents',
      on: { click: () => setCollapsed(false) },
    }, ICONS.toc(), el('span', { text: 'Contents' }), pillCount);

    const sideBtn = iconBtn({ on: { click: () => setSide(state.side === 'left' ? 'right' : 'left') } });
    const headingsBtn = iconBtn({
      title: 'Toggle assistant headings', 'aria-label': 'Toggle assistant headings', 'aria-pressed': String(state.showHeadings),
      on: { click: () => { state.showHeadings = !state.showHeadings; pref.set('showHeadings', state.showHeadings); headingsBtn.setAttribute('aria-pressed', String(state.showHeadings)); state.signature = ''; renderList(); updateScrollspy(); } },
    }, ICONS.headings());

    const setSearchOpen = (open) => {
      state.searchOpen = open;
      searchBtn.setAttribute('aria-pressed', String(open));
      searchWrap.classList.toggle('gem-toc-hidden', !open);
      if (open) searchInput.focus();
      else { state.searchQuery = ''; searchInput.value = ''; state.signature = ''; renderList(); }
    };
    const searchInput = el('input', {
      type: 'search', className: 'gem-toc-search', placeholder: 'Filter contents…', 'aria-label': 'Filter table of contents',
      on: { input: () => { state.searchQuery = searchInput.value.trim().toLowerCase(); state.signature = ''; renderList(); }, keydown: (e) => { if (e.key === 'Escape') setSearchOpen(false); } },
    });
    const searchWrap = el('div', { className: 'gem-toc-search-wrap gem-toc-hidden' }, searchInput);
    const searchBtn = iconBtn({ title: 'Filter contents', 'aria-label': 'Filter contents', 'aria-pressed': 'false', on: { click: () => setSearchOpen(!state.searchOpen) } }, ICONS.search());
    const collapseBtn = iconBtn({ title: 'Collapse Table of Contents (Alt+Shift+T)', 'aria-label': 'Collapse Table of Contents', on: { click: () => setCollapsed(true) } });

    const list = el('div', { className: 'gem-toc-list', role: 'list' });
    const panel = el('nav', { className: 'gem-toc-panel', 'aria-label': 'Table of Contents' },
      el('div', { className: 'gem-toc-header' },
        el('div', { className: 'gem-toc-title-wrap' }, el('span', { className: 'gem-toc-title', text: 'Contents' }), countBadge),
        el('div', { className: 'gem-toc-actions' }, sideBtn, headingsBtn, searchBtn, collapseBtn)
      ),
      searchWrap, list,
      el('div', { className: 'gem-toc-footer' },
        el('button', { type: 'button', className: 'gem-toc-foot-btn', 'aria-label': 'Scroll to top of conversation', on: { click: () => jumpToEdge('top') } }, ICONS.up(), el('span', { text: 'Top' })),
        el('button', { type: 'button', className: 'gem-toc-foot-btn', 'aria-label': 'Scroll to bottom of conversation', on: { click: () => jumpToEdge('bottom') } }, ICONS.down(), el('span', { text: 'Bottom' }))
      )
    );
    const root = el('aside', { id: ROOT_ID, 'aria-label': 'Conversation Table of Contents' }, pill, panel);
    document.body.appendChild(root);

    ui = { root, pillCount, countBadge, sideBtn, collapseBtn, searchInput, list };
    syncTheme();
    syncSideControls();
    ui.root.classList.toggle('gem-toc-collapsed', state.collapsed);
  }

  function renderList() {
    if (!ui) return;
    if (!state.entries.length) { ui.root.classList.add('gem-toc-hidden'); return; }
    ui.root.classList.remove('gem-toc-hidden');

    const items = visibleEntries();
    const sig = `${state.showHeadings}|${state.searchQuery}|` + items.map((e) => `${e.id}:${e.index}:${e.kind}:${e.level}:${e.text}`).join('\n');
    ui.countBadge.textContent = ui.pillCount.textContent = String(items.length);
    if (sig === state.signature) return;
    state.signature = sig;

    const prevTop = ui.list.scrollTop;
    ui.list.textContent = '';
    btnById = new Map();
    if (!items.length) { ui.list.appendChild(el('div', { className: 'gem-toc-empty', text: state.searchQuery ? 'No matching items' : 'No sections yet' })); return; }

    const frag = document.createDocumentFragment();
    for (const entry of items) {
      const cls = entry.kind === 'prompt' ? 'gem-toc-item gem-toc-item-prompt' : `gem-toc-item gem-toc-item-heading gem-toc-level-${Math.min(4, Math.max(1, entry.level))}`;
      const btn = el('button', {
        type: 'button', role: 'listitem', className: entry.id === state.activeId ? `${cls} gem-toc-active` : cls,
        dataset: { tocId: entry.id }, title: entry.text.length > 260 ? entry.text.slice(0, 260) + '…' : entry.text,
        on: { click: () => { setActiveId(entry.id, false); jumpToEntry(entry); } },
      }, entry.kind === 'prompt' ? el('span', { className: 'gem-toc-num', text: String(entry.index) }) : null, el('span', { className: 'gem-toc-label', text: entry.text }));
      btnById.set(entry.id, btn);
      frag.appendChild(btn);
    }
    ui.list.appendChild(frag);
    ui.list.scrollTop = prevTop;
  }

  function setActiveId(id, scrollIntoToc = true) {
    if (state.activeId === id) return;
    btnById.get(state.activeId)?.classList.remove('gem-toc-active');
    state.activeId = id;
    const btn = btnById.get(id);
    if (!btn) return;
    btn.classList.add('gem-toc-active');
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

    let active = items[0].id;
    for (const e of items) {
      const t = resolveTarget(e);
      if (t) {
        if (t.getBoundingClientRect().top <= cTop + 130) active = e.id;
        else break;
      }
    }
    if (c && !isWin(c) && c.scrollHeight - c.scrollTop - c.clientHeight < 24) active = items.at(-1).id;
    setActiveId(active, true);
  }

  const turnIdsSig = (entries) => [...new Set(entries.map((e) => e.turnId).filter(Boolean))].join('|');

  function refreshToc() {
    if (!document.getElementById(ROOT_ID)) buildUI();
    syncTheme();
    updateDockPosition();
    const root = findConversationRoot();
    const nextEntries = root ? collectFromDom(root) : [];
    if (state.staleSig && Date.now() < state.staleUntil) {
      if (turnIdsSig(nextEntries) === state.staleSig) return;
      state.staleSig = '';
      state.staleUntil = 0;
    }
    state.entries = nextEntries;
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
    const sig = turnIdsSig(state.entries);
    if (sig) { state.staleSig = sig; state.staleUntil = Date.now() + 5000; }
    state.entries = []; state.activeId = null; state.signature = '';
    if (state.searchQuery) { state.searchQuery = ''; if (ui) ui.searchInput.value = ''; }
    if (ui) { ui.root.classList.add('gem-toc-hidden'); ui.list.textContent = ''; btnById = new Map(); }
  }

  function handleUrlChange() {
    if (location.href === state.lastUrl) return;
    state.lastUrl = location.href;
    clearStaleToc();
    requestAnimationFrame(refreshToc);
    for (const ms of [60, 220, 600, 1200]) setTimeout(refreshToc, ms);
  }

  function startObservers() {
    if (!window.__gemTocHistoryPatched) {
      window.__gemTocHistoryPatched = true;
      for (const fn of ['pushState', 'replaceState']) {
        const orig = history[fn];
        history[fn] = function (...a) { const r = orig.apply(this, a); handleUrlChange(); return r; };
      }
    }
    new MutationObserver((m) => { if (m.some((x) => !x.target?.closest?.(`#${ROOT_ID}`))) scheduleRefresh(60); })
      .observe(document.body, { childList: true, subtree: true });
    const themeObs = new MutationObserver(syncTheme);
    for (const node of [document.documentElement, document.body]) {
      themeObs.observe(node, { attributes: true, attributeFilter: ['class', 'data-theme', 'style'] });
    }

    document.addEventListener('transitionend', (e) => {
      if (SIDENAV_TAGS.has(e.target?.tagName)) updateDockPosition();
    }, true);

    document.addEventListener('click', (e) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const t = e.target?.closest?.('a[href],[data-test-id="new-chat-button"]');
      if (!t || t.getAttribute('target') === '_blank') return;
      if (t.tagName !== 'A') return clearStaleToc();
      const href = t.getAttribute('href') || '';
      if (GEMINI_ROUTE_RE.test(href) && href !== location.pathname) {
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
