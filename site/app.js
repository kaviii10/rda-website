/* Royal Doors Australia: public website. Reads the catalogue from Supabase (falls back to the bundled copy)
   and draws every page in the browser. No animations. */
(function () {
  'use strict';
  var CFG = window.RDA_CONFIG || {};
  var BASE = (CFG.base || '').replace(/\/$/, '');
  var SB = CFG.supabaseUrl && CFG.supabaseKey;
  var CACHE = 'rda-cat-v1', QKEY = 'rda-quote';
  var app = document.getElementById('app');
  var C = null; // the catalogue

  // ── helpers ──────────────────────────────────────────────────────────────────
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function u(p) { return BASE + p; } // site link
  function img(p) { return !p ? u('/static/img/no-photo.svg') : /^https?:/.test(p) ? p : u(p); }
  function tel(s) { return String(s || '').replace(/[^0-9+]/g, ''); }
  function paras(t) { return String(t || '').split(/\n\s*\n/).filter(function (p) { return p.trim(); }).map(function (p) { return '<p>' + esc(p).replace(/\n/g, '<br>') + '</p>'; }).join(''); }
  function S() { return C.settings || {}; }
  function doors(cat) {
    return (C.doors || []).filter(function (d) { return !d.hidden && (cat == null || d.category === cat); })
      .sort(function (a, b) { return (a.order || 0) - (b.order || 0) || String(a.code).localeCompare(b.code); });
  }
  // The Royal Doors "rda" logo, drawn as lines so it stays sharp at any size and takes the text colour.
  // The Royal Doors logo: white "rda" stitched on navy, like the embroidered badge on Bala's jacket.
  // The letters are drawn twice: a soft shadow under them (raised thread) and fine cross-lines along each stroke (satin stitch).
  var RDA = '<path d="M32.25 63V43a15.75 15.75 0 0 1 31.5 0M55.75 43a15.75 15.75 0 0 0 31.5 0M71.5 27.25A15.75 15.75 0 0 1 87.25 43M87.25 3.25V63M131.75 43V63"/><circle cx="116" cy="43" r="15.75"/>';
  // Each stroke is laid as a base and then fine cross threads, stems last, so they sit on top like real embroidery.
  var LOGO = '<svg class="lg" viewBox="0 0 100 64" aria-hidden="true" focusable="false"><rect width="100" height="64" rx="10" fill="#1d2f4e"/><g transform="translate(15.5 10.5) scale(.64) translate(-28 -3.25)" fill="none" stroke-width="9">' +
    '<g stroke="#0b1528" stroke-opacity=".6" stroke-width="9.8" transform="translate(.3 1.5)">' + RDA + '</g><path d="M32.25 63V43a15.75 15.75 0 0 1 31.5 0" stroke="#d9dee7"/><path d="M32.25 63V43a15.75 15.75 0 0 1 31.5 0" stroke="#fff" stroke-dasharray=".95 .5"/><path d="M55.75 43a15.75 15.75 0 0 0 31.5 0" stroke="#d9dee7"/><path d="M55.75 43a15.75 15.75 0 0 0 31.5 0" stroke="#fff" stroke-dasharray=".95 .5"/><path d="M71.5 27.25A15.75 15.75 0 0 1 87.25 43" stroke="#d9dee7"/><path d="M71.5 27.25A15.75 15.75 0 0 1 87.25 43" stroke="#fff" stroke-dasharray=".95 .5"/><circle cx="116" cy="43" r="15.75" stroke="#d9dee7"/><circle cx="116" cy="43" r="15.75" stroke="#fff" stroke-dasharray=".95 .5"/><path d="M87.25 3.25V63" stroke="#d9dee7"/><path d="M87.25 3.25V63" stroke="#fff" stroke-dasharray=".95 .5"/><path d="M131.75 43V63" stroke="#d9dee7"/><path d="M131.75 43V63" stroke="#fff" stroke-dasharray=".95 .5"/></g></svg>';
  var LOGO_LINE = '<svg class="lg" viewBox="28 3.25 108 59.75" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="8.5">' + RDA + '</g></svg>';
  var ARR = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var ARL = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var REDUCE = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  // The strip under the header turns over by itself (only true, standing facts; no countdowns or "only 2 left").
  function promos(s) {
    return [
      festive(s) ? ['Merry Christmas', String(s.season_message || 'And a happy New Year from all of us at Royal Doors Australia.').replace(/^Merry Christmas,? (and )?/i, function (m, a) { return a ? 'And ' : ''; }), '', '', 'xm'] : null,
      ['Made to order', 'Every door is made for your job' + (s.lead_time ? ', ' + s.lead_time + ' from your purchase order.' : '.'), '/delivery/', 'Delivery & lead times'],
      ['Builders & resellers', 'Ask us about trade pricing and ordering.', '/trade-account/', 'Trade enquiries'],
      ['One list, one quote', 'Add doors and hardware as you browse, then send us the list.', '/quote/', 'Your quote list'],
      ['Visit the warehouse', s.address || '', '/contact/', 'Find us'],
      s.warranty_years ? [s.warranty_years + '-year warranty', 'Against manufacturing defects.', '/terms/', 'Terms & warranty'] : null
    ].filter(function (x) { return x && x[1]; });
  }
  var promoAt = 0;
  var GROUPS = [['doors', 'Doors', '/doors/'], ['hardware', 'Hardware', '/hardware/'], ['timber', 'Timber', '/mouldings/']];
  function grp(k) { return k && (k.group === 'hardware' || k.group === 'timber') ? k.group : 'doors'; }
  function gtop(g) { return GROUPS.filter(function (x) { return x[0] === g; })[0]; }
  function cats(g) { return (C.categories || []).filter(function (k) { return grp(k) === g; }); }
  function findCat(id) { return (C.categories || []).filter(function (k) { return k.id === id; })[0]; }
  function findDoor(id) { return (C.doors || []).filter(function (d) { return d.id === id && !d.hidden; })[0]; }

  // ── data ─────────────────────────────────────────────────────────────────────
  function fromCache() { try { var c = JSON.parse(localStorage.getItem(CACHE)); return c && c.data ? c : null; } catch (e) { return null; } }
  function fetchLive() {
    if (!SB) return Promise.reject(new Error('no supabase'));
    return fetch(CFG.supabaseUrl + '/rest/v1/site?id=eq.1&select=data,updated_at', { headers: { apikey: CFG.supabaseKey } })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (rows) { if (!rows.length) throw new Error('empty'); return rows[0]; });
  }
  function fetchBundled() { return fetch(u('/data/catalogue.json')).then(function (r) { return r.json(); }).then(function (d) { return { data: d, updated_at: '' }; }); }

  // ── page frame ───────────────────────────────────────────────────────────────
  function sidebar(active) {
    var ad = findDoor(active), open = ad ? ad.category : active;
    var h = '<aside class="range"><h2 class="range-h">Product range</h2><nav>';
    GROUPS.forEach(function (g) {
      var ks = cats(g[0]); if (!ks.length) return;
      h += '<p class="range-g">' + g[1] + '</p>';
      ks.forEach(function (k) {
        var ds = doors(k.id);
        h += '<a' + (open === k.id ? ' class="on"' : '') + ' href="' + u('/doors/' + esc(k.id) + '/') + '"><b>' + esc(k.name) + '</b> <small>' + ds.length + '</small></a>';
        if (open === k.id) h += '<ul>' + ds.map(function (d) { return '<li><a' + (active === d.id ? ' class="on"' : '') + ' href="' + u('/door/' + esc(d.id) + '/') + '">' + esc(d.code) + ' <span>' + esc(d.name) + '</span></a></li>'; }).join('') + '</ul>';
      });
    });
    return h + '<a href="' + u('/timbers/') + '"' + (active === 'timbers' ? ' class="on"' : '') + '><b>Timber species</b></a></nav></aside>';
  }
  function crumbs(items) {
    if (!items) return '';
    return '<nav class="crumbs" aria-label="Breadcrumb">' + ['<a href="' + u('/') + '">Home</a>'].concat(items.map(function (x) { return x[1] ? '<a href="' + u(x[1]) + '">' + esc(x[0]) + '</a>' : '<span>' + esc(x[0]) + '</span>'; })).join(' <i>›</i> ') + '</nav>';
  }
  function frame(title, body, crumb, active, side) {
    var s = S();
    document.title = title ? title + ' | ' + (s.short || 'Royal Doors Australia') : (s.short || 'Royal Doors Australia') + ' | ' + (s.tagline || '');
    var nav = [['/doors/', 'Doors'], ['/hardware/', 'Hardware'], ['/mouldings/', 'Timber'], ['/gallery/', 'Our work'], ['/about/', 'About us'], ['/contact/', 'Contact us']];
    var main = side === 'full' ? '<main id="main" class="home">' + body + '</main>' : side === false ? '<div class="wrap"><main id="main">' + crumbs(crumb) + body + '</main></div>'
      : '<div class="wrap cols"><div class="side">' + sidebar(active) + (festive(s) && window.RDA_XMAS ? window.RDA_XMAS('side', played()) : '') + '</div><main id="main">' + crumbs(crumb) + body + '</main></div>';
    var addr = esc(s.address || '').replace(', ', '<br>');
    var xmas = festive(s);
    document.body.classList.toggle('xmas', xmas);
    snow(xmas);
    app.innerHTML = '<a class="skip" href="#main">Skip to content</a>' +
      '<div class="util"><div class="wx util-in"><span class="util-t">' + esc(s.tagline) + '</span><span class="util-r"><a class="util-w" href="' + u('/where-to-buy/') + '">Where to buy</a><a class="util-w" href="' + u('/trade-account/') + '">Trade enquiries</a><a href="' + u('/contact/') + '">Contact</a><a class="util-p" href="tel:' + esc(tel(s.phone)) + '"><svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path d="M6.6 3.5 9 3l1.6 4.2-2 1.4a11 11 0 0 0 5.8 5.8l1.4-2L20 14v2.4c0 1-.8 1.7-1.8 1.6C10.5 17.4 6 12.9 5 5.3 4.9 4.3 5.6 3.5 6.6 3.5z" fill="currentColor"/></svg>' + esc(s.phone) + '</a></span></div></div>' +
      '<header class="top"><div class="wx top-in"><a class="logo" href="' + u('/') + '" aria-label="Royal Doors Australia, home"><span class="logo-mk">' + LOGO + '</span><span class="logo-text">ROYAL DOORS <span>AUSTRALIA</span></span></a>' +
      '<nav class="mainnav" aria-label="Main">' + nav.map(function (n) { return '<a href="' + u(n[0]) + '"' + (here(n[0]) ? ' class="on" aria-current="page"' : '') + '>' + n[1] + '</a>'; }).join('') + '</nav>' +
      '<form class="search" action="' + u('/search/') + '" method="get" role="search"><input name="q" type="search" placeholder="Search doors" aria-label="Search doors, codes, timbers"><button aria-label="Search"><svg viewBox="0 0 24 24" width="18" height="18"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M15.5 15.5 21 21" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button></form>' +
      '<a class="qbtn" href="' + u('/quote/') + '">Quote list <span id="qcount">0</span></a></div></header>' +
      promoStrip(s) + main +
      '<footer class="foot"><div class="wrap foot-in">' +
      '<div><h3>Contact</h3><p>Warehouse:<br>' + addr + '</p><p>Phone <a href="tel:' + esc(tel(s.phone)) + '">' + esc(s.phone) + '</a><br>Email <a href="mailto:' + esc(s.email) + '">' + esc(s.email) + '</a></p></div>' +
      '<div><h3>Our doors</h3><p>' + cats('doors').map(function (k) { return '<a href="' + u('/doors/' + esc(k.id) + '/') + '">' + esc(k.name) + '</a>'; }).join('<br>') + '<br><a href="' + u('/hardware/') + '">Hardware</a><br><a href="' + u('/mouldings/') + '">Timber: architraves &amp; skirting</a><br><a href="' + u('/timbers/') + '">Timber species</a><br><a href="' + u('/gallery/') + '">Our work</a></p></div>' +
      '<div><h3>Customer service</h3><p><a href="' + u('/about/') + '">About us</a><br><a href="' + u('/delivery/') + '">Delivery</a><br><a href="' + u('/trade-account/') + '">Trade enquiries</a><br><a href="' + u('/where-to-buy/') + '">Where to buy</a><br><a href="' + u('/terms/') + '">Terms &amp; warranty</a></p></div>' +
      '</div><div class="wrap foot-b"><span>© ' + esc(s.company) + ' ' + new Date().getFullYear() + '. All rights reserved.</span><span>' + esc(s.prices_note) + '</span></div></footer>';
    count(); reveal();
    var l = document.querySelectorAll('.sc'); for (var i = 0; i < l.length; i++) scEdges(l[i]);
  }
  function path() { var p = location.pathname; if (BASE && p.indexOf(BASE) === 0) p = p.slice(BASE.length); return p.replace(/index\.html$/, '').replace(/\/+$/, '') + '/'; }
  function here(n) {
    var p = path(), d = findDoor((p.match(/^\/door\/([a-z0-9-]+)\/$/) || [])[1]), k = findCat(d ? d.category : (p.match(/^\/doors\/([a-z0-9-]+)\/$/) || [])[1]);
    if (k) return gtop(grp(k))[2] === n;
    return p === n || (n === '/mouldings/' && p === '/timbers/');
  }
  function promoStrip(s) {
    var m = promos(s); if (!m.length) return '';
    promoAt = promoAt % m.length;
    var star = '<svg class="pm-star" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M12 2.5l2.6 6.1 6.6.6-5 4.4 1.5 6.5L12 16.7l-5.7 3.4 1.5-6.5-5-4.4 6.6-.6z" fill="currentColor"/></svg>';
    return '<div class="promo' + (m[0][4] && promoAt === 0 ? ' is-xm' : '') + '" role="region" aria-label="Good to know"><button class="promo-b promo-l" data-promo="-1" aria-label="Previous message">' + ARL + '</button><div class="promo-in" aria-live="polite">' +
      m.map(function (x, i) { var on = i === promoAt; return '<p class="promo-m' + (on ? ' on' : '') + (x[4] ? ' pm-xm' : '') + '"' + (on ? '' : ' aria-hidden="true"') + '><b>' + (x[4] ? star : '') + esc(x[0]) + (x[4] ? star : '') + '</b><span class="pm-t"><span class="pm-x">' + esc(x[1]) + '</span>' +
        (x[2] ? ' <a href="' + u(x[2]) + '"' + (on ? '' : ' tabindex="-1"') + '>' + esc(x[3]) + '</a>' : '') + '</span></p>'; }).join('') +
      '</div><button class="promo-b promo-r" data-promo="1" aria-label="Next message">' + ARR + '</button><span class="promo-p" aria-hidden="true">' + m.map(function (x, i) { return '<i' + (i === promoAt ? ' class="on"' : '') + '><b></b></i>'; }).join('') + '</span></div>';
  }
  // Slides to the next message (or back): the old one leaves one way, the new one comes in from the other side.
  function promoGo(step) {
    var box = document.querySelector('.promo'); if (!box) return;
    var ms = box.querySelectorAll('.promo-m'), ps = box.querySelectorAll('.promo-p i'), n = ms.length; if (n < 2) return;
    var old = ms[promoAt]; promoAt = (promoAt + step + n) % n; var nu = ms[promoAt];
    nu.classList.add('still'); nu.classList.toggle('from-l', step < 0); void nu.offsetWidth; nu.classList.remove('still');
    old.classList.remove('on'); old.classList.toggle('to-r', step < 0); old.classList.toggle('to-l', step > 0);
    nu.classList.remove('to-l', 'to-r', 'from-l'); nu.classList.add('on');
    box.classList.toggle('is-xm', nu.classList.contains('pm-xm'));
    box.classList.remove('sweep'); void box.offsetWidth; if (!REDUCE) box.classList.add('sweep');
    for (var i = 0; i < n; i++) {
      var on = i === promoAt; if (ps[i]) ps[i].classList.toggle('on', on);
      if (on) ms[i].removeAttribute('aria-hidden'); else ms[i].setAttribute('aria-hidden', 'true');
      var a = ms[i].querySelector('a'); if (a) { if (on) a.removeAttribute('tabindex'); else a.setAttribute('tabindex', '-1'); }
    }
  }
  // The little bar under the messages fills over 6 seconds, then the strip moves on. It holds while the pointer
  // or keyboard is on the strip (CSS pauses the bar), and there is no timer at all for "reduce motion".
  document.addEventListener('animationend', function (e) { if (e.animationName === 'pm-fill' && e.target.closest('.promo-p i.on')) promoGo(1); });
  // The header lifts with a soft shadow once the page scrolls under it.
  var lifted = false;
  window.addEventListener('scroll', function () { var t = window.scrollY > 40; if (t !== lifted) { lifted = t; document.documentElement.classList.toggle('lifted', t); } }, { passive: true });

  // Sections ease into place as they come into view (once). Off for "reduce motion" and old browsers: then everything simply shows.
  var seen = window.IntersectionObserver && !REDUCE ? new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); seen.unobserve(e.target); } });
  }, { rootMargin: '0px 0px -8% 0px' }) : null;
  function reveal() {
    if (!seen) return;
    document.documentElement.classList.add('rv-on');
    var els = document.querySelectorAll('[data-rv]'); for (var i = 0; i < els.length; i++) seen.observe(els[i]);
  }
  // Rows that scroll sideways: the round arrow buttons, and greying out an arrow at the end of its row.
  function scEdges(sc) {
    var w = sc.closest('section'); if (!w) return;
    var b = w.querySelectorAll('[data-sc]'), end = sc.scrollWidth - sc.clientWidth - 4;
    for (var i = 0; i < b.length; i++) b[i].disabled = b[i].getAttribute('data-dir') < 0 ? sc.scrollLeft <= 4 : sc.scrollLeft >= end;
  }
  document.addEventListener('scroll', function (e) { if (e.target.classList && e.target.classList.contains('sc')) scEdges(e.target); }, true);
  window.addEventListener('resize', function () { var l = document.querySelectorAll('.sc'); for (var i = 0; i < l.length; i++) scEdges(l[i]); });

  // The Christmas scene (site/xmas.js) sits under the product range. The door opens once per visit;
  // pages opened later show it already open (the snow keeps falling).
  var loadedAt = Date.now();
  // Snow falling across the whole page (behind nothing, clicks pass through). Off for "reduce motion" (CSS).
  function snow(on) {
    var el = document.querySelector('.snowfall');
    if (!on) { if (el) el.remove(); return; }
    if (el) return;
    el = document.createElement('div'); el.className = 'snowfall'; el.setAttribute('aria-hidden', 'true');
    var h = ''; for (var i = 0; i < 48; i++) h += '<i class="sf s' + i + '"></i>';
    el.innerHTML = h; document.body.appendChild(el);
  }
  function played() {
    try { if (sessionStorage.getItem('rda-xmas-played')) return true; } catch (e) {}
    if (Date.now() - loadedAt > 6000) { try { sessionStorage.setItem('rda-xmas-played', '1'); } catch (e) {} return true; }
    return false;
  }
  // Christmas theme: "auto" (default) shows it from 1 December to 6 January; "on" or "off" force it.
  function festive(s) {
    var m = s.season || 'auto', d = new Date();
    return m === 'on' || (m === 'auto' && (d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 6)));
  }
  var STOCK = { in_stock: 'In stock', made_to_order: 'Made to order', unavailable: 'Currently unavailable' };
  function card(d) {
    return '<a class="card" href="' + u('/door/' + esc(d.id) + '/') + '">' + (d.new ? '<span class="tag">New</span>' : '') + (STOCK[d.stock] ? '<span class="stk stk-' + esc(d.stock) + '">' + STOCK[d.stock] + '</span>' : '') +
      '<span class="ph"><img src="' + esc(img(d.photo)) + '" alt="' + esc(d.code + ' ' + d.name) + '" loading="lazy" width="250" height="325"></span><span class="nm"><b>' + esc(d.code) + '</b> ' + esc(d.name) + '</span></a>';
  }
  function grid(ds) { return ds.length ? '<div class="grid">' + ds.map(card).join('') + '</div>' : '<p class="muted">No doors here yet.</p>'; }
  function fig(g) {
    var d = findDoor(g.door);
    return '<figure>' + (g.render ? '<span class="rtag">Render</span>' : '') + '<a href="' + esc(img(g.photo)) + '"><img src="' + esc(img(g.photo)) + '" alt="' + esc(g.caption) + '" loading="lazy" width="600" height="450"></a><figcaption>' +
      esc(g.caption) + (d ? ' · <a href="' + u('/door/' + esc(d.id) + '/') + '">' + esc(d.code) + '</a>' : '') + (g.date ? ' <time>' + esc(g.date) + '</time>' : '') + '</figcaption></figure>';
  }
  function form(kind, extra, button) {
    return '<form class="form" data-kind="' + esc(kind) + '"><div class="two"><label>Your name<input name="name" required autocomplete="name" maxlength="200"></label><label>Phone<input name="phone" required autocomplete="tel" maxlength="60"></label></div>' +
      '<div class="two"><label>Email<input name="email" type="email" autocomplete="email" maxlength="200"></label><label>Suburb<input name="suburb" maxlength="200"></label></div>' + (extra || '') +
      '<label>Message<textarea name="message" rows="5" maxlength="4000"></textarea></label><input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">' +
      '<p class="err" role="alert" hidden></p><button class="btn">' + esc(button || 'Send') + '</button></form>';
  }

  // ── pages ────────────────────────────────────────────────────────────────────
  var P = {};
  P.home = function () {
    var s = S(), all = doors(), H = u('/static/img/home/'), RV = ' data-rv';
    var paraList = String(s.about || '').split(/\n\s*\n/).map(function (x) { return x.trim(); }).filter(Boolean);
    var arrows = function (id) { return '<div class="arw"><button class="sc-b" data-sc="' + id + '" data-dir="-1" aria-label="Scroll back" disabled>' + ARL + '</button><button class="sc-b" data-sc="' + id + '" data-dir="1" aria-label="Scroll on">' + ARR + '</button></div>'; };
    var sh = function (t, m, id) { return '<div class="sh"' + RV + '><h2>' + esc(t) + ' <span>' + esc(m) + '</span></h2>' + (id ? arrows(id) : '') + '</div>'; };
    var ic = function (p) { return '<svg viewBox="0 0 34 34" aria-hidden="true"><path d="' + p + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'; };

    // 1. Opening photo. Bala's own banner photo and heading (admin, Business details) replace the standard ones.
    var title = s.hero_title && s.hero_title !== 'Entrance Doors' ? esc(s.hero_title) : 'Timber doors,<br>made for your job.';
    var pic = s.hero_photo ? '<img src="' + esc(img(s.hero_photo)) + '" alt="" fetchpriority="high">'
      : '<picture><source media="(max-width:700px)" srcset="' + H + 'hero-s.jpg"><img src="' + H + 'hero.jpg" alt="" width="2000" height="1334" fetchpriority="high"></picture>';
    var hero = '<section class="hh"><div class="hh-img">' + pic + '</div><div class="wx hh-t"><p class="ey">Girraween, Sydney' + (s.years_in_trade ? ' · ' + esc(s.years_in_trade) + ' years in the trade' : '') + '</p>' +
      '<h1>' + title + '</h1><p class="hh-p">' + esc(s.hero_text) + '</p>' +
      '<p class="pills"><a class="pill pw" href="' + u('/doors/') + '">Browse the range <i>' + ARR + '</i></a><a class="pill po" href="' + u('/contact/') + '">Visit the warehouse</a></p></div></section>';

    // 2. Every range, as a row of small door pictures with how many designs each has.
    var rows = cats('doors').map(function (k) { var ds = doors(k.id); return ds.length && [u('/doors/' + k.id + '/'), ds[0].photo, k.name, ds.length + (ds.length === 1 ? ' design' : ' designs')]; }).filter(Boolean);
    [['hardware', 'Handles, locks & hinges', '/hardware/', ' items'], ['timber', 'Architraves & mouldings', '/mouldings/', ' profiles']].forEach(function (g) {
      var ks = cats(g[0]), n = 0, ph = ''; ks.forEach(function (k) { var ds = doors(k.id); n += ds.length; if (!ph && ds[0]) ph = ds[0].photo; });
      if (n) rows.push([u(g[2]), ph, g[1], n + g[3]]);
    });
    var range = '<section class="wx hsec">' + sh('Find your door.', all.length + ' designs across every range.', 'sc-range') +
      '<div class="sc" id="sc-range"' + RV + '>' + rows.map(function (r) { return '<a class="rg" href="' + esc(r[0]) + '"><span class="rg-i"><img src="' + esc(img(r[1])) + '" alt="" loading="lazy" width="250" height="325"></span><b>' + esc(r[2]) + '</b><small>' + esc(r[3]) + '</small></a>'; }).join('') + '</div></section>';

    // 3. Shop by the job you're doing (photos of rooms; free-to-use stock, not RDA jobs).
    var jobs = [['entrance', 'job-entry', 'Front entry'], ['grooved', 'job-hall', 'Hallways & bedrooms'], ['laundry', 'job-laundry', 'Laundry & back doors'], ['barn', 'job-barn', 'Sliding & barn'], ['french', 'job-patio', 'Patio & garden']]
      .map(function (j) { var k = findCat(j[0]); return k && doors(k.id).length && '<a class="job" href="' + u('/doors/' + k.id + '/') + '"><img src="' + H + j[1] + '.jpg" alt="" loading="lazy" width="800" height="533"><em>' + esc(k.name) + '</em><span class="pill pw">' + esc(j[2]) + ' <i>' + ARR + '</i></span></a>'; }).filter(Boolean);
    var job = jobs.length ? '<section class="wx hsec">' + sh('Shop by job.', 'Start with the room you\u2019re working on.', 'sc-job') + '<div class="sc" id="sc-job"' + RV + '>' + jobs.join('') + '</div></section>' : '';

    // 4. A few doors worth a closer look, on soft colour cards.
    var feat = [['rda-ent-5cedar', 'Cedar pivot door, made to your opening', H + 'cedar5-3d.jpg'], ['rda-moda-1', 'Shaker frame, one full-height panel'], ['rda-hpk', 'Hardwood slats, long stainless pull'], ['rda-fr-french-10-lite', 'Ten clear panes, two across and five down']]
      .map(function (f) { var d = findDoor(f[0]); return d && [d, f[1], f[2]]; }).filter(Boolean);
    if (feat.length < 2) feat = all.filter(function (d) { return d.popular; }).slice(0, 4).map(function (d) { return [d, '']; });
    var ndoors = 0; cats('doors').forEach(function (k) { ndoors += doors(k.id).length; });
    var featured = feat.length ? '<section class="wx hsec">' + sh('Featured.', 'A few doors worth a closer look.', 'sc-ft') + '<div class="sc" id="sc-ft"' + RV + '>' +
      feat.map(function (f, i) { var d = f[0], k = findCat(d.category); return '<a class="ft ft' + i % 4 + '" href="' + u('/door/' + esc(d.id) + '/') + '"><span class="ft-ey">' + esc(k ? k.name : '') + '</span><b>' + esc(d.name) + '</b>' + (f[1] ? '<span class="ft-s">' + esc(f[1]) + '</span>' : '') +
        '<img' + (f[2] ? ' class="ft-3d"' : '') + ' src="' + esc(f[2] || img(d.photo)) + '" alt="' + esc(d.code + ' ' + d.name) + '" loading="lazy" width="500" height="650"><i class="go">' + ARR + '</i></a>'; }).join('') +
      '<a class="ft ftx" href="' + u('/doors/') + '"><span class="ft-ey">The full range</span><b>See all ' + ndoors + ' doors</b><span class="ft-s">Entrance, internal, barn, laundry and more.</span><i class="go">' + ARR + '</i></a></div></section>' : '';

    var xm = festive(s) && window.RDA_XMAS ? '<div class="wx">' + window.RDA_XMAS('inline', played()) + '</div>' : '';

    // 5. The story: who we are and how it works (stock photos set the mood; Bala's own photo belongs on About us).
    var tims = (C.timbers || []).map(function (t) { return t.name; });
    var story = '<section class="story"><div class="wx"><div class="st-top"' + RV + '><h2>Inside Royal Doors. <span>From a warehouse in Girraween.</span></h2><p>' +
      (s.years_in_trade ? 'More than ' + esc(String(s.years_in_trade).replace(/\+$/, '')) + ' years in the timber door trade. ' : '') + esc(paraList[1] || paraList[0] || '') + '</p></div><div class="st-row"' + RV + '>' +
      [['/timbers/', 'story-timber', 'Choose your timber', tims.length ? tims.slice(0, 3).join(', ') + ' and more, depending on the design.' : 'A choice of hardwoods, depending on the design.'],
       ['/delivery/', 'story-made', 'Made to order', 'Every door is made for your job.' + (s.lead_time ? ' Lead time is ' + s.lead_time + ' from your purchase order.' : '')],
       ['/contact/', 'story-yard', 'Pick up in Girraween', 'Collect from our warehouse on Gilba Road, or talk to us about delivery.']]
        .map(function (c) { return '<a class="st" href="' + u(c[0]) + '"><span class="st-i"><img src="' + H + c[1] + '.jpg" alt="" loading="lazy" width="900" height="600"></span><b>' + esc(c[2]) + '</b><span class="st-p">' + esc(c[3]) + '</span></a>'; }).join('') +
      '</div><p class="st-more"' + RV + '><a class="pill pc" href="' + u('/about/') + '">About Royal Doors <i>' + ARR + '</i></a></p></div></section>';

    // 6. Buying from us is easy: four plain facts.
    var easy = '<section class="wx"><div class="easy"' + RV + '>' +
      [[ic('M7 9h20M7 17h20M7 25h13'), 'One list, one quote', 'Add doors and hardware as you browse. Send the list once and we reply with prices.'],
       [ic('M5 15 17 6l12 9v14H5zM14 29v-9h6v9'), 'See it in Girraween', 'Unit ' + (s.address || '').replace(/,.*/, '') + '. Pick up from the warehouse, or ask about delivery.'],
       s.lead_time ? [ic('M17 5a12 12 0 1 0 0 24 12 12 0 0 0 0-24zM17 10v7l5 3'), s.lead_time, 'Every door is made to order, from your purchase order.'] : null,
       s.warranty_years ? [ic('M17 4 28 9v8c0 7-5 11-11 13C11 28 6 24 6 17V9z'), s.warranty_years + '-year warranty', 'Against manufacturing defects. Ask us for the full conditions.'] : null]
        .filter(Boolean).map(function (e) { return '<div>' + e[0] + '<b>' + esc(e[1]) + '</b><p>' + esc(e[2]) + '</p></div>'; }).join('') + '</div></section>';

    // 7. The ending: come and see the doors, through a doorway with the logo on the glass.
    var map = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent((s.company || '') + ', ' + (s.address || ''));
    var end = '<section class="end"><div class="wx end-g"><div' + RV + '><h2>Come and see<br>the doors.</h2><p class="end-a">' + esc(s.address) + '<br><a href="tel:' + esc(tel(s.phone)) + '">' + esc(s.phone) + '</a> · <a href="mailto:' + esc(s.email) + '">' + esc(s.email) + '</a></p>' +
      '<p class="pills"><a class="pill pw" href="' + esc(map) + '" target="_blank" rel="noopener">Get directions <i>' + ARR + '</i></a><a class="pill po" href="tel:' + esc(tel(s.phone)) + '">Call ' + esc(s.contact_name || 'us') + '</a></p></div>' +
      '<div class="arch"' + RV + '><img src="' + H + 'end.jpg" alt="" loading="lazy" width="1000" height="562">' + LOGO_LINE + '</div></div></section>';

    frame('', hero + range + xm + job + featured + story + easy + end, null, null, 'full');
  };
  function rangeGrid(g) {
    return '<div class="grid cats">' + cats(g).map(function (k) { var ds = doors(k.id); return '<a class="cat" href="' + u('/doors/' + esc(k.id) + '/') + '"><span class="ph"><img src="' + esc(img(ds[0] && ds[0].photo)) + '" alt="" loading="lazy" width="250" height="325"></span><span class="cat-n">' + esc(k.name) + ' <small>' + ds.length + (g === 'doors' ? ' designs' : g === 'timber' ? ' profiles' : ' items') + '</small></span></a>'; }).join('') + '</div>';
  }
  P.doors = function () {
    frame('Doors', '<h1>Doors</h1><p class="lead">Entrance, internal and brand-name doors, made to order in your choice of finish and size. Choose a range to see the designs.</p>' + rangeGrid('doors') +
      (cats('hardware').length ? '<p class="more-l"><a href="' + u('/hardware/') + '">Handles, locks and hardware to match ›</a></p>' : ''), [['Doors']]);
  };
  P.mouldings = function () {
    frame('Timber', '<h1>Timber: architraves, skirting & mouldings</h1><p class="lead">Standard architraves and skirting, and profiles made to order to match period and modern homes. Pick a style to see the profiles.</p>' + rangeGrid('timber'), [['Timber']]);
  };
  P.hardware = function () {
    frame('Hardware', '<h1>Hardware</h1><p class="lead">Pull handles, lever sets, hinges and cavity slider kits to finish your doors. Ask us to fit them when you order.</p>' + rangeGrid('hardware'), [['Hardware']]);
  };
  P.category = function (id) {
    var k = findCat(id); if (!k) return P.notfound();
    var gt = gtop(grp(k)), top = [gt[1], gt[2]];
    frame(k.name, '<h1>' + esc(k.name) + '</h1><p class="lead">' + esc(k.intro) + '</p>' + grid(doors(id)), [top, [k.name]], id);
  };
  P.door = function (id) {
    var d = findDoor(id); if (!d) return P.notfound();
    var s = S(), k = findCat(d.category) || { id: '', name: '' };
    var tims = (C.timbers || []).filter(function (t) { return !(d.timbers || []).length || d.timbers.indexOf(t.id) > -1; });
    var sizes = d.sizes || [];
    var sizeSel = sizes.length ? '<label>Size (height × width × thickness)<select name="size">' + sizes.map(function (x) { return '<option>' + esc(x) + '</option>'; }).join('') + '<option>Custom size: tell us in the quote</option></select></label>' : '<label>Size<input name="size" placeholder="e.g. 2040 × 820 × 40 mm"></label>';
    var fins = (Array.isArray(d.finishes) ? d.finishes : []).filter(Boolean), opts = (Array.isArray(d.options) ? d.options : []).filter(Boolean), hw = grp(k) !== 'doors';
    var timSel = '<label>' + (fins.length ? 'Finish' : 'Timber') + '<select name="timber">' + (fins.length ? fins : tims.map(function (t) { return t.name; })).map(function (t) { return '<option>' + esc(t) + '</option>'; }).join('') + '<option>Not sure yet</option></select></label>';
    var optSel = opts.length ? '<label>' + esc(d.options_label || 'Option') + '<select name="option">' + opts.map(function (t) { return '<option>' + esc(t) + '</option>'; }).join('') + '</select></label>' : '';
    if (hw) sizeSel = sizes.length ? sizeSel.replace('Size (height × width × thickness)', 'Size').replace('Custom size: tell us in the quote', 'Other: tell us in the quote') : '';
    if (hw && !fins.length) timSel = '';
    var rows = [['Code', esc(d.code)], ['Range', esc(k.name)]];
    if (d.type) rows.push(['Type', esc(d.type)]);
    if (!hw) rows.push(['Glass', esc(d.glass || '—')]);
    if (fins.length || !hw) rows.push(fins.length ? ['Finishes', fins.map(esc).join(', ')] : ['Timbers', esc(tims.map(function (t) { return t.name; }).join(', '))]);
    if (opts.length) rows.push([esc(d.options_label || 'Options'), opts.map(esc).join('<br>')]);
    rows.push(['Sizes', sizes.map(esc).join('<br>') || (hw ? 'Ask us' : 'Made to your size: ask us')]);
    if (!hw) rows.push(['Lead time', esc(s.lead_time)], ['Warranty', esc((s.warranty_years || '1') + ' year')]);
    (Array.isArray(d.details) ? d.details : []).forEach(function (x) { if (Array.isArray(x) && x[0]) rows.push([esc(x[0]), esc(x[1])]); });
    var pics = [d.photo].concat(Array.isArray(d.photos) ? d.photos : []).filter(Boolean);
    var work = (C.gallery || []).filter(function (g) { return g.door === d.id; });
    var rel = doors(d.category).filter(function (x) { return x.id !== d.id; }).slice(0, 3);
    frame(d.code + ' ' + d.name, '<div class="prod"><div class="prod-img"><img id="mainpic" src="' + esc(img(d.photo)) + '" alt="' + esc(d.code + ' ' + d.name) + '" width="500" height="650">' + (d.photo_note ? '<p class="ph-note">' + esc(d.photo_note) + ': actual ' + (hw ? 'product' : 'door') + ' may differ</p>' : '') +
      (pics.length > 1 ? '<div class="pthumbs">' + pics.map(function (p2, i) { return '<button type="button" data-pic="' + esc(img(p2)) + '"' + (i ? '' : ' class="on"') + ' aria-label="Photo ' + (i + 1) + '"><img src="' + esc(img(p2)) + '" alt="" loading="lazy"></button>'; }).join('') + '</div>' : '') + '</div>' +
      '<div class="prod-info"><p class="code">' + esc(d.code) + '</p><h1>' + esc(d.name) + '</h1><p class="price">' + esc(d.price || 'Price on request') + '</p>' + (STOCK[d.stock] ? '<p class="stk stk-' + esc(d.stock) + '">' + STOCK[d.stock] + '</p>' : '') + paras(d.description) +
      '<form class="addq">' + optSel + sizeSel + timSel + '<label>Quantity<input name="qty" type="number" min="1" value="1"></label><button class="btn" type="submit">Add to quote list</button><p class="added" role="status" hidden>Added. <a href="' + u('/quote/') + '">View quote list ›</a></p></form>' +
      '<p class="small">Questions? Call <a href="tel:' + esc(tel(s.phone)) + '">' + esc(s.phone) + '</a> or <a href="' + u('/contact/') + '">send us a message</a>.</p></div></div>' +
      '<h2>Specifications</h2><table class="spec">' + rows.map(function (r) { return '<tr><th>' + r[0] + '</th><td>' + r[1] + '</td></tr>'; }).join('') + '</table>' +
      (work.length ? '<section class="panel"><h2>Our work: ' + esc(d.code) + '</h2><div class="gal">' + work.map(fig).join('') + '</div></section>' : '') +
      (rel.length ? '<section class="panel"><h2>More ' + esc(k.name.toLowerCase()) + '</h2>' + grid(rel) + '</section>' : ''),
      [[gtop(grp(k))[1], gtop(grp(k))[2]], [k.name, '/doors/' + k.id + '/'], [d.code]], d.id);
    Array.prototype.forEach.call(app.querySelectorAll('[data-pic]'), function (bt) {
      bt.addEventListener('click', function () { app.querySelector('#mainpic').src = bt.getAttribute('data-pic'); Array.prototype.forEach.call(app.querySelectorAll('[data-pic]'), function (x) { x.classList.toggle('on', x === bt); }); });
    });
    var f = app.querySelector('form.addq'), vp = d.variant_photos && typeof d.variant_photos === 'object' ? d.variant_photos : {}, cur = d.photo;
    function vpic() { // the picture for the chosen finish and option, if there is one
      var fn = f.timber ? f.timber.value : '', on = f.option ? f.option.value : '';
      return [fn + ' | ' + on, fn, on].map(function (key) { return typeof vp[key] === 'string' ? vp[key] : ''; }).filter(Boolean)[0] || (Object.keys(vp).length ? d.photo : '');
    }
    function swap() {
      var p2 = vpic(); if (!p2) return;
      cur = p2; app.querySelector('#mainpic').src = img(p2);
      Array.prototype.forEach.call(app.querySelectorAll('[data-pic]'), function (x) { x.classList.toggle('on', x.getAttribute('data-pic') === img(p2)); });
    }
    if (f.timber) f.timber.addEventListener('change', swap);
    if (f.option) f.option.addEventListener('change', swap);
    swap();
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var l = qget(); l.push({ code: d.code, name: d.name, photo: cur, size: f.size ? f.size.value : '', timber: f.timber ? f.timber.value : '', option: f.option ? f.option.value : '', qty: Math.max(1, parseInt(f.qty.value, 10) || 1) });
      qset(l); f.querySelector('.added').hidden = false;
    });
  };
  P.timbers = function () {
    frame('Timber species', '<h1>Timber species</h1><p class="lead">Our doors are made in these timbers. Colours vary from board to board and with the finish you choose, so ask to see a sample.</p><div class="tims">' +
      (C.timbers || []).map(function (t) { return '<div class="tim"><img src="' + esc(img(t.photo)) + '" alt="" width="165" height="161" loading="lazy"><h3>' + esc(t.name) + '</h3><p>' + esc(t.note) + '</p></div>'; }).join('') + '</div>', [['Timber species']], 'timbers');
  };
  P.gallery = function () {
    var gs = C.gallery || [];
    frame('Our work', '<h1>Our work</h1><p class="lead">' + esc(S().gallery_intro) + '</p><div class="gal">' + gs.map(fig).join('') + '</div>' +
      (gs.some(function (g) { return g.render; }) ? '<p class="small muted">Pictures marked “Render” are computer illustrations. They are replaced with photos of real orders as they go out.</p>' : ''), [['Our work']]);
  };
  function textPage(key, title) { return function () { frame(title, '<h1>' + esc(title) + '</h1>' + paras(S()[key]), [[title]]); }; }
  P.about = textPage('about', 'About us'); P.delivery = textPage('delivery', 'Delivery'); P.terms = textPage('terms', 'Terms & warranty');
  P.contact = function () {
    var s = S();
    frame('Contact us', '<h1>Contact us</h1><div class="contact"><p><b>' + esc(s.company) + '</b><br>' + esc(s.address) + '</p><p>Phone <a href="tel:' + esc(tel(s.phone)) + '">' + esc(s.phone) + '</a><br>Email <a href="mailto:' + esc(s.email) + '">' + esc(s.email) + '</a></p>' + (s.hours ? '<p>' + esc(s.hours) + '</p>' : '') + '</div><h2>Send us a message</h2>' + form('Contact'), [['Contact us']]);
    wireForm();
  };
  P.trade = function () {
    frame('Trade enquiries', '<h1>Trade enquiries</h1>' + paras(S().trade) + form('Trade enquiry', '<div class="two"><label>Business name<input name="business" maxlength="200"></label><label>ABN<input name="abn" maxlength="40"></label></div>'), [['Trade enquiries']]);
    wireForm();
  };
  P.where = function () {
    frame('Where to buy', '<h1>Where to buy</h1><p class="lead">Buy direct from our Girraween warehouse, or from these resellers.</p><div class="ress">' +
      (S().resellers || []).map(function (r) { return '<div class="res"><h3>' + esc(r.name) + '</h3><p>' + esc(r.address) + '<br>' + esc(r.phone) + '</p></div>'; }).join('') + '</div>', [['Where to buy']]);
  };
  P.quote = function () {
    frame('Quote list', '<h1>Quote list</h1><p class="lead">Add doors from the catalogue, then send us the list. We will reply with prices and a delivery date.</p><div id="qlist"></div>' + form('Quote request', '', 'Send quote request'), [['Quote list']]);
    var box = document.getElementById('qlist');
    function draw() {
      var l = qget();
      box.innerHTML = !l.length ? '<p class="muted">Your quote list is empty. <a href="' + u('/doors/') + '">Browse the doors ›</a></p>' : l.map(function (x, i) {
        return '<div class="qrow"><img src="' + esc(img(x.photo)) + '" alt=""><p><b>' + esc(x.qty) + ' × ' + esc(x.code) + '</b> ' + esc(x.name) + '<br>' + [x.option, x.size, x.timber].filter(Boolean).map(esc).join('<br>') + '</p><button type="button" data-i="' + i + '">Remove</button></div>';
      }).join('');
    }
    box.addEventListener('click', function (e) { var i = e.target.getAttribute('data-i'); if (i === null) return; var l = qget(); l.splice(+i, 1); qset(l); draw(); });
    draw(); wireForm();
  };
  P.search = function () {
    var q = (new URLSearchParams(location.search).get('q') || '').trim(), words = q.toLowerCase().split(/\s+/).filter(Boolean);
    var tn = {}; (C.timbers || []).forEach(function (t) { tn[t.id] = t.name; });
    var res = !words.length ? [] : doors().filter(function (d) {
      var hay = [d.code, String(d.code).replace('RDA ', ''), d.name, d.description, d.category, (findCat(d.category) || {}).name, d.type, d.glass, (d.sizes || []).join(' '), (d.finishes || []).join(' '), (d.options || []).join(' '), ((d.timbers || []).length ? d.timbers.map(function (x) { return tn[x] || ''; }) : Object.keys(tn).map(function (k) { return tn[k]; })).join(' ')].join(' ').toLowerCase();
      return words.every(function (w) { return hay.indexOf(w) > -1; });
    });
    frame('Search', '<h1>Search</h1><form class="search big" action="' + u('/search/') + '"><input name="q" value="' + esc(q) + '" type="search" aria-label="Search"><button class="btn">Search</button></form>' +
      (q ? '<p>' + res.length + ' result' + (res.length === 1 ? '' : 's') + ' for “' + esc(q) + '”.</p>' + grid(res) : ''), [['Search']]);
  };
  P.thanks = function () {
    var k = new URLSearchParams(location.search).get('k') || 'enquiry';
    frame('Thank you', '<h1>Thank you</h1><p>We have your ' + esc(k.toLowerCase()) + ' and will be in touch soon.</p><p><a class="btn" href="' + u('/doors/') + '">Back to the doors</a></p>', [['Thank you']]);
  };
  P.notfound = function () { frame('Page not found', '<h1>Page not found</h1><p>That page has moved or does not exist. <a href="' + u('/doors/') + '">See all doors ›</a></p>'); };

  // ── quote list and forms ─────────────────────────────────────────────────────
  function qget() { try { return JSON.parse(localStorage.getItem(QKEY)) || []; } catch (e) { return []; } }
  function qset(l) { try { localStorage.setItem(QKEY, JSON.stringify(l)); } catch (e) {} count(); }
  function count() { var el = document.getElementById('qcount'); if (el) el.textContent = qget().reduce(function (a, x) { return a + (parseInt(x.qty, 10) || 1); }, 0); }
  function wireForm() {
    var f = app.querySelector('form.form'); if (!f) return;
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      if (f.website.value) return;
      var kind = f.getAttribute('data-kind'), isQuote = kind === 'Quote request';
      var v = function (n) { return f[n] ? f[n].value.trim() : ''; };
      var row = { kind: kind, name: v('name'), phone: v('phone'), email: v('email') || null, suburb: v('suburb') || null, business: v('business') || null, abn: v('abn') || null, message: v('message') || null,
        items: isQuote ? qget().map(function (x) { return { code: x.code, name: x.name, option: x.option || undefined, size: x.size, timber: x.timber, qty: x.qty }; }) : [] };
      var btn = f.querySelector('button'), err = f.querySelector('.err'); btn.disabled = true; err.hidden = true;
      var done = function () { if (isQuote) qset([]); go('/thanks/?k=' + encodeURIComponent(kind)); };
      var byEmail = function () {
        var lines = ['Name: ' + row.name, 'Phone: ' + row.phone, 'Email: ' + (row.email || ''), 'Suburb: ' + (row.suburb || '')];
        if (row.business) lines.push('Business: ' + row.business, 'ABN: ' + (row.abn || ''));
        if (row.items.length) { lines.push('', 'Doors:'); row.items.forEach(function (x) { lines.push('  ' + x.qty + ' x ' + x.code + ' ' + x.name + ': ' + [x.option, x.size, x.timber].filter(Boolean).join(', ')); }); }
        lines.push('', row.message || '');
        location.href = 'mailto:' + S().email + '?subject=' + encodeURIComponent('Website: ' + kind + ' from ' + row.name) + '&body=' + encodeURIComponent(lines.join('\n'));
        btn.disabled = false;
      };
      if (!SB) return byEmail();
      fetch(CFG.supabaseUrl + '/rest/v1/enquiries', { method: 'POST', headers: { apikey: CFG.supabaseKey, 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(row) })
        .then(function (r) { if (!r.ok) throw new Error(r.status); done(); })
        .catch(function () { err.textContent = 'Sorry, that did not send. Your email app will open with the details instead.'; err.hidden = false; byEmail(); });
    });
  }

  // ── router ───────────────────────────────────────────────────────────────────
  function route() {
    var p = path(), m;
    if (p === '/') return P.home();
    if (p === '/doors/') return P.doors();
    if (p === '/hardware/') return P.hardware();
    if (p === '/mouldings/') return P.mouldings();
    if ((m = p.match(/^\/doors\/([a-z0-9-]+)\/$/))) return P.category(m[1]);
    if ((m = p.match(/^\/door\/([a-z0-9-]+)\/$/))) return P.door(m[1]);
    var simple = { '/timbers/': 'timbers', '/gallery/': 'gallery', '/about/': 'about', '/delivery/': 'delivery', '/terms/': 'terms', '/contact/': 'contact', '/trade-account/': 'trade', '/where-to-buy/': 'where', '/quote/': 'quote', '/search/': 'search', '/thanks/': 'thanks' };
    return simple[p] ? P[simple[p]]() : P.notfound();
  }
  function go(path) { history.pushState(null, '', u(path)); render(); window.scrollTo(0, 0); }
  function render() { if (C) { route(); var a = location.hash && document.getElementById(location.hash.slice(1)); if (a) a.scrollIntoView(); } }
  // Links inside the site change the page without a reload, so pages added later (new doors) work on any host.
  document.addEventListener('click', function (e) {
    var pb = e.target.closest && e.target.closest('[data-promo]'); if (pb) return promoGo(+pb.getAttribute('data-promo'));
    var sb = e.target.closest && e.target.closest('[data-sc]');
    if (sb) { var sc = document.getElementById(sb.getAttribute('data-sc')); if (sc) sc.scrollBy({ left: sb.getAttribute('data-dir') * Math.max(240, sc.clientWidth * 0.8), behavior: REDUCE ? 'auto' : 'smooth' }); return; }
    var a = e.target.closest && e.target.closest('a'); if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || a.target) return;
    var href = a.getAttribute('href') || '';
    if (href.indexOf(BASE + '/') !== 0 || /\.(jpg|jpeg|png|webp|svg|pdf)$/i.test(href) || href.indexOf('/admin') === BASE.length) return;
    e.preventDefault(); go(href.slice(BASE.length));
  });
  document.addEventListener('submit', function (e) {
    var f = e.target; if (!f.classList.contains('search')) return;
    e.preventDefault(); go('/search/?q=' + encodeURIComponent(f.q.value));
  });
  window.addEventListener('popstate', render);

  // Draw at once from the last copy this browser saw, then check Supabase for anything newer.
  var cached = fromCache();
  if (cached) { C = cached.data; render(); }
  else fetchBundled().then(function (r) { if (!C) { C = r.data; render(); } }).catch(function () {});
  fetchLive().catch(function () { return fetchBundled(); }).then(function (r) {
    if (C && JSON.stringify(C) === JSON.stringify(r.data)) return;
    C = r.data; try { localStorage.setItem(CACHE, JSON.stringify(r)); } catch (e) {}
    var y = window.scrollY; render(); window.scrollTo(0, y);
  }).catch(function () { if (!C) app.innerHTML = '<div class="wrap"><main id="main"><h1>Sorry</h1><p>The website could not load. Please refresh, or call us.</p></main></div>'; });
})();
