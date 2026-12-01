/**
 * swap.js — NexaBuilder CMS image/content swap
 * ==============================================
 * Runs on every page after DOM load.
 * Finds elements tagged with data-cms-key attributes,
 * queries the CMS API for published content,
 * and swaps SVG placeholders with real images or copy.
 *
 * Usage: included automatically by build.py in every page
 * Requires: /api/content/{tenant}/{page}/{key} endpoint live on api.nexabuilder.com
 *
 * How it works:
 * 1. Scans the DOM for [data-cms-key] attributes
 * 2. Batches all unique keys for the current page
 * 3. Fetches each from the CMS API in parallel (Promise.all)
 * 4. For image_url blocks: replaces the placeholder div/svg with an <img>
 * 5. For text/html blocks: replaces inner content of the tagged element
 * 6. Graceful fallback: if API returns 404, placeholder stays as-is
 *
 * Content types handled:
 *   image_url → <img src="{value}" alt="{alt_text}" />
 *   text      → element.textContent = value
 *   html      → element.innerHTML = value
 *   json      → element.dataset.cmsValue = value (handled per-element by page JS)
 */

(function () {
  const API_BASE = 'https://api.nexabuilder.com/api/content';
  const TENANT   = document.documentElement.dataset.tenant || 'nexabuilder';

  // Normalize the page slug to match what build.py uses
  // "/" → "/" | "/services/pool-installation/" → "/services/pool-installation/"
  const PAGE_SLUG = window.location.pathname.replace(/\/?$/, '/').replace(/^\/\//, '/');

  async function fetchBlock(key) {
    try {
      const encodedSlug = encodeURIComponent(PAGE_SLUG);
      const url = `${API_BASE}/${TENANT}/${encodedSlug}/${encodeURIComponent(key)}`;
      const res = await fetch(url, { method: 'GET', headers: { 'Accept': 'application/json' } });
      if (!res.ok) return null; // 404 = placeholder stays
      return await res.json();
    } catch {
      return null; // Network error = placeholder stays
    }
  }

  function swapElement(el, block) {
    if (!block || !block.value) return;

    if (block.content_type === 'image_url') {
      // Replace the placeholder div/svg with a real image
      const img = document.createElement('img');
      img.src = block.value;
      img.alt = block.alt_text || el.getAttribute('aria-label') || '';
      img.style.cssText = 'width:100%;height:100%;object-fit:cover;border-radius:inherit;display:block';
      img.loading = 'lazy';
      img.decoding = 'async';
      el.replaceWith(img);

    } else if (block.content_type === 'html') {
      el.innerHTML = block.value;

    } else if (block.content_type === 'text') {
      el.textContent = block.value;

    } else if (block.content_type === 'json') {
      // Store for page-specific handlers — dispatch event so page JS can react
      el.dataset.cmsValue = block.value;
      el.dispatchEvent(new CustomEvent('cms:loaded', { bubbles: true, detail: { key: el.dataset.cmsKey, value: block.value } }));
    }
  }

  async function init() {
    // Find all elements tagged for CMS swap
    const elements = document.querySelectorAll('[data-cms-key]');
    if (!elements.length) return;

    // Deduplicate keys (same key might appear multiple times)
    const keyMap = new Map();
    elements.forEach(el => {
      const key = el.dataset.cmsKey;
      if (!keyMap.has(key)) keyMap.set(key, []);
      keyMap.get(key).push(el);
    });

    // Fetch all blocks in parallel
    const keys = [...keyMap.keys()];
    const results = await Promise.all(keys.map(fetchBlock));

    // Apply swaps
    results.forEach((block, i) => {
      if (!block) return;
      keyMap.get(keys[i]).forEach(el => swapElement(el, block));
    });
  }

  // Run after DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();


// ── Sticky ZIP Bar ────────────────────────────────────────────────────────────
(function () {
  // Skip on /get-quote/ — already a conversion page
  if (window.location.pathname.startsWith('/get-quote')) return;
  // Skip on /es/ paths — NEVER touch those
  if (window.location.pathname.startsWith('/es/')) return;

  var bar = document.querySelector('.sticky-zip-bar');
  if (!bar) return;

  // Respect user dismissal within the session
  var dismissed = sessionStorage.getItem('szb_dismissed');
  if (dismissed) return;

  // Slide in after 3 seconds
  var showTimer = setTimeout(function () {
    bar.classList.add('szb-visible');
    document.body.classList.add('szb-active');
  }, 3000);

  // Close button
  var closeBtn = bar.querySelector('.szb-close');
  if (closeBtn) {
    closeBtn.addEventListener('click', function () {
      bar.classList.remove('szb-visible');
      bar.classList.add('szb-hidden');
      document.body.classList.remove('szb-active');
      sessionStorage.setItem('szb_dismissed', '1');
      clearTimeout(showTimer);
    });
  }

  // Form submission — redirect to /get-quote/ with ZIP pre-filled
  var form = bar.querySelector('.szb-form');
  if (form) {
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var zip = bar.querySelector('.szb-zip').value.trim();
      var url = '/get-quote/';
      if (zip) url += '?zip=' + encodeURIComponent(zip);
      // Tag source so GTM / GA4 can track sticky bar leads
      url += (zip ? '&' : '?') + 'utm_source=sticky_bar&utm_medium=site&utm_campaign=cta_v1';
      window.location.href = url;
    });
  }
})();


// ── Layer 3: Exit-Intent Panel (desktop) ─────────────────────────────────────
(function () {
  if (window.location.pathname.startsWith('/get-quote')) return;
  if (window.location.pathname.startsWith('/es/')) return;
  if (window.innerWidth < 900) return; // desktop only

  var shown = sessionStorage.getItem('eix_shown');
  if (shown) return;

  // Inject panel HTML
  var panel = document.createElement('div');
  panel.id = 'exit-intent-panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-label', 'Find a contractor before you go');
  panel.innerHTML = [
    '<div id="eip-backdrop"></div>',
    '<div id="eip-box">',
    '  <button id="eip-close" aria-label="Close">&times;</button>',
    '  <div id="eip-eyebrow">BEFORE YOU GO</div>',
    '  <h2 id="eip-heading">Get your real project cost — free, in 2 minutes</h2>',
    '  <p id="eip-body">Our estimate engine uses BLS regional wage data + current material costs to give you an actual number — not a range.</p>',
    '  <form id="eip-form" action="/get-quote/" method="get">',
    '    <input type="hidden" name="utm_source" value="exit_intent">',
    '    <input type="hidden" name="utm_medium" value="site">',
    '    <input id="eip-zip" name="zip" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="5" placeholder="Enter your ZIP code" autocomplete="postal-code" aria-label="ZIP code">',
    '    <button id="eip-submit" type="submit">Get My Free Estimate &#9654;</button>',
    '  </form>',
    '  <p id="eip-trust">&#10003; No spam &nbsp;&#10003; No obligation &nbsp;&#10003; CSLB verified before contact</p>',
    '</div>'
  ].join('');
  document.body.appendChild(panel);

  // Styles
  var s = document.createElement('style');
  s.textContent = [
    '#exit-intent-panel{display:none;position:fixed;inset:0;z-index:8000}',
    '#exit-intent-panel.eip-open{display:block}',
    '#eip-backdrop{position:absolute;inset:0;background:rgba(10,22,40,.65);backdrop-filter:blur(3px)}',
    '#eip-box{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);',
    '  background:#fff;border-radius:16px;padding:48px 48px 40px;max-width:520px;width:90%;',
    '  box-shadow:0 24px 64px rgba(10,22,40,.25);text-align:center}',
    '#eip-close{position:absolute;top:14px;right:18px;background:none;border:none;',
    '  font-size:26px;color:#94a3b8;cursor:pointer;line-height:1;padding:4px 8px}',
    '#eip-close:hover{color:#0a1628}',
    '#eip-eyebrow{font-size:11px;font-weight:700;letter-spacing:.1em;color:#f59e0b;margin-bottom:12px}',
    '#eip-heading{font-size:24px;font-weight:800;color:#0a1628;margin:0 0 12px;line-height:1.2}',
    '#eip-body{font-size:14px;color:#64748b;margin:0 0 24px;line-height:1.6}',
    '#eip-form{display:flex;gap:10px;justify-content:center;flex-wrap:wrap}',
    '#eip-zip{padding:13px 16px;border:2px solid #cbd5e1;border-radius:8px;font-size:15px;',
    '  width:160px;outline:none;transition:border-color .2s}',
    '#eip-zip:focus{border-color:#1d4ed8}',
    '#eip-submit{padding:13px 22px;background:#f59e0b;color:#0a1628;border:none;border-radius:8px;',
    '  font-size:14px;font-weight:700;cursor:pointer;transition:background .2s;white-space:nowrap}',
    '#eip-submit:hover{background:#d97706}',
    '#eip-trust{font-size:12px;color:#94a3b8;margin:16px 0 0}'
  ].join('');
  document.head.appendChild(s);

  function openPanel() {
    if (sessionStorage.getItem('eix_shown')) return;
    panel.classList.add('eip-open');
    sessionStorage.setItem('eix_shown', '1');
    var zipEl = document.getElementById('eip-zip');
    if (zipEl) setTimeout(function(){ zipEl.focus(); }, 100);
  }

  function closePanel() {
    panel.classList.remove('eip-open');
  }

  // Trigger: mouse leaves viewport toward top (exit intent)
  document.addEventListener('mouseleave', function(e) {
    if (e.clientY <= 20) openPanel();
  });

  // Close on backdrop click or X button
  document.getElementById('eip-backdrop').addEventListener('click', closePanel);
  document.getElementById('eip-close').addEventListener('click', closePanel);

  // ESC key
  document.addEventListener('keydown', function(e) {
    if (e.key === 'Escape') closePanel();
  });
})();


// ── Layer 3: Scroll-Depth Toast (mobile) ────────────────────────────────────
(function () {
  if (window.location.pathname.startsWith('/get-quote')) return;
  if (window.location.pathname.startsWith('/es/')) return;
  if (window.innerWidth >= 900) return; // mobile only

  var shown = sessionStorage.getItem('sdt_shown');
  if (shown) return;

  // Inject toast HTML
  var toast = document.createElement('div');
  toast.id = 'scroll-depth-toast';
  toast.setAttribute('role', 'status');
  toast.setAttribute('aria-live', 'polite');
  toast.innerHTML = [
    '<button id="sdt-close" aria-label="Dismiss">&times;</button>',
    '<div id="sdt-icon">&#128274;</div>',
    '<div id="sdt-text">',
    '  <strong>Unlock your free estimate</strong>',
    '  <span>Match with a CSLB-verified contractor in 2 min</span>',
    '</div>',
    '<a id="sdt-cta" href="/get-quote/?utm_source=scroll_toast&utm_medium=site">Start Free &rarr;</a>'
  ].join('');
  document.body.appendChild(toast);

  // Styles
  var s = document.createElement('style');
  s.textContent = [
    '#scroll-depth-toast{',
    '  position:fixed;bottom:-120px;left:12px;right:12px;z-index:7900;',
    '  background:#0a1628;color:#fff;border-radius:14px;',
    '  padding:14px 14px 14px 16px;display:flex;align-items:center;gap:12px;',
    '  box-shadow:0 8px 32px rgba(10,22,40,.35);',
    '  transition:bottom .4s cubic-bezier(.34,1.56,.64,1)}',
    '#scroll-depth-toast.sdt-visible{bottom:72px}', /* above sticky bar */
    '#sdt-close{position:absolute;top:8px;right:10px;background:none;border:none;',
    '  color:rgba(255,255,255,.5);font-size:18px;cursor:pointer;line-height:1;padding:2px 6px}',
    '#sdt-icon{font-size:22px;flex-shrink:0}',
    '#sdt-text{flex:1;min-width:0}',
    '#sdt-text strong{display:block;font-size:14px;font-weight:700;margin-bottom:2px}',
    '#sdt-text span{display:block;font-size:12px;color:rgba(255,255,255,.65);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '#sdt-cta{flex-shrink:0;background:#f59e0b;color:#0a1628;font-size:13px;font-weight:700;',
    '  padding:9px 14px;border-radius:8px;text-decoration:none;white-space:nowrap}'
  ].join('');
  document.head.appendChild(s);

  function showToast() {
    if (sessionStorage.getItem('sdt_shown')) return;
    toast.classList.add('sdt-visible');
    sessionStorage.setItem('sdt_shown', '1');
  }

  function hideToast() {
    toast.classList.remove('sdt-visible');
  }

  // Trigger at 60% scroll depth
  var fired = false;
  window.addEventListener('scroll', function() {
    if (fired) return;
    var scrolled = window.scrollY + window.innerHeight;
    var total = document.documentElement.scrollHeight;
    if (scrolled / total >= 0.60) {
      fired = true;
      showToast();
    }
  }, { passive: true });

  document.getElementById('sdt-close').addEventListener('click', function() {
    hideToast();
    sessionStorage.setItem('sdt_shown', '1');
  });
})();


// ── Nav Patch: Cost Guide → Guides ───────────────────────────────────────────
// Runs on every page via swap.js (single source of truth for the nav link).
// NEVER touches /es/ paths — preserved per site constraint.
(function () {
  if (window.location.pathname.startsWith('/es/')) return;

  function patchNav() {
    // Update every anchor that points to /cost-guide/ → /guides/
    // Also rename the visible label from "Cost Guide" to "Guides"
    document.querySelectorAll('a[href="/cost-guide/"]').forEach(function (a) {
      a.href = '/guides/';
      if (a.textContent.trim() === 'Cost Guide') {
        a.textContent = 'Guides';
      }
    });

    // Mark the active nav item based on current path
    var path = window.location.pathname;
    document.querySelectorAll('.nav-desktop a, .nav-drawer a').forEach(function (a) {
      try {
        var linkPath = new URL(a.href, window.location.origin).pathname;
        // Active if path starts with the link's path (and link path isn't just "/")
        if (linkPath !== '/' && path.startsWith(linkPath)) {
          a.classList.add('active');
        } else if (linkPath === '/' && path === '/') {
          a.classList.add('active');
        } else {
          a.classList.remove('active');
        }
      } catch (e) {}
    });
  }

  // Run after DOM ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', patchNav);
  } else {
    patchNav();
  }
})();
