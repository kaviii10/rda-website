/* Royal Doors Australia: public website. Reads the catalogue from Supabase (falls back to the bundled copy)
   and draws every page in the browser. */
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
  function img(p) { p = String(p || ''); return /^https:\/\//i.test(p) ? p : /^\/(?!\/)/.test(p) ? u(p) : u('/static/img/no-photo.svg'); }
  // A picture or clip named in the settings: only a path on this site, or an https file in our own Supabase storage.
  var SBO = (function () { try { return CFG.supabaseUrl ? new URL(CFG.supabaseUrl).origin : ''; } catch (e) { return ''; } })();
  function mediaUrl(p) {
    p = String(p || '').trim(); if (/^\/(?!\/)/.test(p) && !/[\s"'<>\\]/.test(p)) return u(p);
    try { var x = new URL(p); return x.protocol === 'https:' && SBO && x.origin === SBO ? x.href : ''; } catch (e) { return ''; }
  }
  function tel(s) { return String(s || '').replace(/[^0-9+]/g, ''); }
  // WhatsApp needs the number in international form with no plus: 0412 … or +61 412 … becomes 61412…. Only mobiles.
  function wa(s, text) { var n = tel(s && s.phone).replace(/^\+/, '').replace(/^0/, '61'); return /^614\d{8}$/.test(n) ? 'https://wa.me/' + n + (text ? '?text=' + encodeURIComponent(text) : '') : ''; }
  function paras(t) { return String(t || '').split(/\n\s*\n/).filter(function (p) { return p.trim(); }).map(function (p) { return '<p>' + esc(p).replace(/\n/g, '<br>') + '</p>'; }).join(''); }
  function S() { return C.settings || {}; }
  // A line Bala typed in the admin: plain text, trimmed to its limit (it is escaped where it is shown).
  function txt(v, max) { return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : ''; }
  // Days are Sydney days, written YYYY-MM-DD.
  function isDay(v) { if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false; var t = new Date(v + 'T12:00:00Z'); return !isNaN(t) && t.toISOString().slice(0, 10) === v; }
  function sydToday() { var t = sydDate(); return t.y + '-' + (t.m < 10 ? '0' : '') + t.m + '-' + (t.d < 10 ? '0' : '') + t.d; }
  function addDays(day, n) { var d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function dayName(day) { return new Date(day + 'T12:00:00Z').toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }); }
  // The pages a link set in the admin may point to: these, a range, or a door.
  var PAGES = { '/': 'Home', '/doors/': 'Doors', '/hardware/': 'Hardware', '/mouldings/': 'Timber & mouldings', '/timbers/': 'Timber species', '/gallery/': 'Our work', '/about/': 'About us',
    '/delivery/': 'Delivery & lead times', '/terms/': 'Terms & warranty', '/contact/': 'Contact us', '/trade-account/': 'Trade enquiries', '/where-to-buy/': 'Where to buy', '/quote/': 'Your quote list' };
  function pageLink(p) {
    p = typeof p === 'string' ? p : ''; if (PAGES[p]) return [p, PAGES[p]];
    var m = p.match(/^\/doors\/([a-z0-9-]+)\/$/), k = m && findCat(m[1]); if (k) return [p, k.name];
    m = p.match(/^\/door\/([a-z0-9-]+)\/$/); var d = m && findDoor(m[1]); return d ? [p, d.name] : null;
  }
  // A door is "New" while Bala leaves the tag on, up to its end date if he set one.
  function isNew(d) { return !!d.new && (!isDay(d.new_until) || sydToday() <= d.new_until); }
  // Closed for the holidays (Notices in the admin): said from 14 days before until the last closed day.
  function closure(s) {
    var c = s.closure; if (!c || !isDay(c.from) || !isDay(c.to) || c.to < c.from) return null;
    var t = sydToday(); if (t > c.to || t < addDays(c.from, -14)) return null;
    return { now: t >= c.from, from: c.from, to: c.to, back: addDays(c.to, 1), note: txt(c.note, 160) };
  }
  function closedLine(c) { return c.now ? 'We\u2019re closed until ' + dayName(c.to) + ', back on ' + dayName(c.back) + '.' : 'We\u2019re closed from ' + dayName(c.from) + ' to ' + dayName(c.to) + '.'; }
  function closedNote(s) {
    var c = closure(s); if (!c) return '';
    return '<p class="cz" role="note"><b>' + esc(closedLine(c)) + '</b>' + (c.note ? ' ' + esc(c.note) : '') + ' Messages and quote lists still reach us; we will reply from ' + esc(dayName(c.back)) + '.</p>';
  }
  // Announcements (Notices in the admin): up to five, each only between its dates.
  function notices(s) {
    var t = sydToday();
    return (Array.isArray(s.announcements) ? s.announcements : []).slice(0, 5).filter(function (a) { return a && isDay(a.from) && isDay(a.to) && a.from <= t && t <= a.to && (txt(a.title, 40) || txt(a.line, 120)); })
      .map(function (a) { var l = pageLink(a.link); return [txt(a.title, 40), txt(a.line, 120) || txt(a.title, 40), l ? l[0] : '', l ? l[1] : '']; });
  }
  // Settings shown before they are saved: the admin's "Preview" puts them here for an hour, for this browser only.
  var PV = null;
  try { if (/[?&]preview=1(&|$)/.test(location.search)) { var pv0 = JSON.parse(localStorage.getItem('rda-preview') || 'null'); if (pv0 && pv0.t > Date.now() - 36e5 && pv0.s && typeof pv0.s === 'object') PV = pv0.s; } } catch (e) {}
  function withPV(d) { if (!PV || !d || typeof d !== 'object') return d; var x = {}, k; for (k in d) x[k] = d[k]; x.settings = {}; for (k in (d.settings || {})) x.settings[k] = d.settings[k]; for (k in PV) x.settings[k] = PV[k]; return x; }
  function doors(cat) {
    return (C.doors || []).filter(function (d) { return !d.hidden && (cat == null || d.category === cat); })
      .sort(function (a, b) { return (a.order || 0) - (b.order || 0) || String(a.code).localeCompare(b.code); });
  }
  // The Royal Doors "rda" logo, drawn as lines so it stays sharp at any size and takes the text colour.
  // The Royal Doors logo: white "rda" stitched on navy, like the embroidered badge on Bala's jacket.
  // The letters are drawn twice: a soft shadow under them (raised thread) and fine cross-lines along each stroke (satin stitch).
  var RDA = '<path d="M32.25 63V43a15.75 15.75 0 0 1 31.5 0M55.75 43a15.75 15.75 0 0 0 31.5 0M71.5 27.25A15.75 15.75 0 0 1 87.25 43M87.25 3.25V63M131.75 43V63"/><circle cx="116" cy="43" r="15.75"/>';
  // Each stroke is laid as a base and then fine cross threads, stems last, so they sit on top like real embroidery.
  var LOGO = '<svg class="lg" viewBox="0 0 100 64" aria-hidden="true" focusable="false"><rect width="100" height="64" rx="10" fill="#14264a"/><g transform="translate(15.5 10.5) scale(.64) translate(-28 -3.25)" fill="none" stroke-width="9">' +
    '<g stroke="#0b1528" stroke-opacity=".6" stroke-width="9.8" transform="translate(.3 1.5)">' + RDA + '</g><path d="M32.25 63V43a15.75 15.75 0 0 1 31.5 0" stroke="#d9dee7"/><path d="M32.25 63V43a15.75 15.75 0 0 1 31.5 0" stroke="#fff" stroke-dasharray=".95 .5"/><path d="M55.75 43a15.75 15.75 0 0 0 31.5 0" stroke="#d9dee7"/><path d="M55.75 43a15.75 15.75 0 0 0 31.5 0" stroke="#fff" stroke-dasharray=".95 .5"/><path d="M71.5 27.25A15.75 15.75 0 0 1 87.25 43" stroke="#d9dee7"/><path d="M71.5 27.25A15.75 15.75 0 0 1 87.25 43" stroke="#fff" stroke-dasharray=".95 .5"/><circle cx="116" cy="43" r="15.75" stroke="#d9dee7"/><circle cx="116" cy="43" r="15.75" stroke="#fff" stroke-dasharray=".95 .5"/><path d="M87.25 3.25V63" stroke="#d9dee7"/><path d="M87.25 3.25V63" stroke="#fff" stroke-dasharray=".95 .5"/><path d="M131.75 43V63" stroke="#d9dee7"/><path d="M131.75 43V63" stroke="#fff" stroke-dasharray=".95 .5"/></g></svg>';
  var LOGO_LINE = '<svg class="lg" viewBox="28 3.25 108 59.75" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="8.5">' + RDA + '</g></svg>';
  var ARR = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var ARL = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var DPR = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
  var REDUCE = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  // The strip under the header turns over by itself (only true, standing facts; no countdowns or "only 2 left").
  function promos(s) {
    var cz = closure(s);
    var sd = function (d) { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' }); }; // phones show only the title, so it carries the dates
    return [cz ? [cz.now ? 'Closed until ' + sd(cz.to) : 'Closed ' + sd(cz.from) + '\u2013' + sd(cz.to), closedLine(cz).replace(/\.$/, '') + (cz.note ? '. ' + cz.note : '.'), '/contact/', 'Contact us'] : null].concat([
      festive(s) === 'xmas' ? ['Merry Christmas', String(s.season_message || 'And a happy New Year from all of us at Royal Doors Australia.').replace(/^Merry Christmas,? (and )?/i, function (m, a) { return a ? 'And ' : ''; }), '', '', 'xm'] :
      festive(s) === 'ny' ? ['Happy New Year', String(s.newyear_message || 'All the best for ' + sydDate().y + ' from all of us at Royal Doors Australia.').replace(/^Happy New Year,? /i, ''), '', '', 'xm'] : null], notices(s), [
      /^\/door\//.test(path()) ? null : ['Made to order', 'Every door is made for your job' + (s.lead_time ? ', ' + s.lead_time + ' from your purchase order.' : '.'), '/delivery/', 'Delivery & lead times'], // a door page says it once, in its specifications
      ['Builders & resellers', 'Ask us about trade pricing and ordering.', '/trade-account/', 'Trade enquiries'],
      ['One list, one quote', 'Add doors and hardware as you browse, then send us the list.', '/quote/', 'Your quote list'],
      ['Visit the warehouse', s.address || '', '/contact/', 'Find us'],
      s.warranty_years ? [s.warranty_years + '-year warranty', 'Against manufacturing defects.', '/terms/', 'Terms & warranty'] : null
    ]).filter(function (x) { return x && x[1]; });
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
  // The bundled copy is fetched once; the first draw and the Supabase fallback share the same request.
  var bundled = null;
  function fetchBundled() { return bundled || (bundled = fetch(u('/data/catalogue.json')).then(function (r) { return r.json(); }).then(function (d) { return { data: d, updated_at: '' }; })); }

  // ── page frame ───────────────────────────────────────────────────────────────
  var CHEV = '<svg class="chev" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var XI = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  var MENU = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4 7h16M7 12h10M10 17h4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  function norm(s) { return String(s || '').toLowerCase().replace(/^rda\s+/, '').replace(/[^a-z0-9]/g, ''); }
  // The code, only when it adds something to the name: "RDA 1L" for "Full Lite", but not "RDA CEDAR 1" for "Cedar 1"
  // or "RDA DURAL SEMI" for "Dural" (the range already says semi-solid).
  function codeTag(d) { var c = norm(d.code), n = norm(d.name); return c && n.indexOf(c) < 0 && c.indexOf(n) < 0 ? d.code : ''; }
  function unit(g, n) { return '<span class="num">' + n + '</span> ' + (g === 'doors' ? 'design' : g === 'timber' ? 'profile' : 'item') + (n === 1 ? '' : 's'); }
  function openGroup(active) { var ad = findDoor(active), open = ad ? ad.category : active, k = findCat(open); return [open, k ? grp(k) : active === 'timbers' ? 'timber' : 'doors', ad]; }
  // The product range: one calm list of ranges (the designs themselves are in the grid), each group folds open.
  // Each range has its own dot colour, close to how its doors look. Under the list, the quote list in a small navy panel.
  // Sticky on wide screens; on phones it becomes a sheet that slides up from the "All ranges" chip.
  function sidebar(active) {
    var og = openGroup(active), open = og[0], ad = og[2];
    var h = '<aside class="range" id="range" aria-label="Product range"><div class="range-hd"><p class="range-t">Product range</p><button type="button" class="range-x" data-range="0" aria-label="Close the product range">' + XI + '</button></div><nav class="range-sc">';
    GROUPS.forEach(function (g) {
      var ks = cats(g[0]); if (!ks.length) return;
      var n = 0; ks.forEach(function (k) { n += doors(k.id).length; });
      h += '<details class="rx-g"' + (og[1] === g[0] ? ' open' : '') + '><summary><span>' + g[1] + '</span><small>' + n + '</small>' + CHEV + '</summary><div class="rx-b">';
      ks.forEach(function (k) {
        var ds = doors(k.id), on = open === k.id;
        h += '<a class="rx-k ' + toneOf(k) + (on ? ' on' : '') + '" href="' + u('/doors/' + esc(k.id) + '/') + '"' + (on && !ad ? ' aria-current="page"' : '') + '><i class="rx-dot ' + dotOf(k) + '"></i><span>' + esc(k.name) + '</span><small>' + ds.length + '</small></a>';
      });
      if (g[0] === 'timber') h += '<a class="rx-k t-cedar' + (active === 'timbers' ? ' on' : '') + '" href="' + u('/timbers/') + '"' + (active === 'timbers' ? ' aria-current="page"' : '') + '><i class="rx-dot dc-species"></i><span>Timber species</span><small>' + (C.timbers || []).length + '</small></a>';
      h += '</div></details>';
    });
    return h + '</nav><a class="rq" href="' + u('/quote/') + '"><span class="rq-t">Your quote list</span><span class="rq-n"><b class="qn">0</b> <span class="rq-u">on your list</span></span><span class="rq-p">Add doors as you browse. Send one list; we reply with prices.</span><span class="rq-go">Review and send <i>' + ARR + '</i></span></a></aside>';
  }
  // Dot colours per range (sidebar): close to how the doors in that range look. Painted and primed ranges share a
  // pale primer dot; hardware is navy; mouldings sage. Ranges added later fall back to their group's colour.
  var DOTS = { cedar: 'cedar', premium: 'premium', entrance: 'entrance', builder: 'builder', barn: 'barn', 'glass-lite': 'primed', grooved: 'primed', 'solid-core': 'primed',
    'semi-solid': 'primed', brand: 'primed', laundry: 'primed', fibreglass: 'fibre', feature: 'feature', interior: 'interior', french: 'french', moda: 'moda' };
  function dotOf(k) { return 'dc-' + (DOTS[k.id] || (grp(k) === 'hardware' ? 'hw' : grp(k) === 'timber' ? 'mould' : 'stone')); }
  // Phones: the ranges next to this one as a row of chips, and a chip that opens the whole range.
  function chips(active) {
    var og = openGroup(active), list = cats(og[1]).map(function (k) { return '<a class="chip' + (og[0] === k.id ? ' on' : '') + '" href="' + u('/doors/' + esc(k.id) + '/') + '">' + esc(k.name) + '</a>'; });
    if (og[1] === 'timber') list.push('<a class="chip' + (active === 'timbers' ? ' on' : '') + '" href="' + u('/timbers/') + '">Timber species</a>');
    return '<div class="rchips"><button type="button" class="chip chip-all" data-range="1" aria-controls="range" aria-expanded="false">' + MENU + 'All ranges</button><div class="rchips-sc">' + list.join('') + '</div></div>';
  }
  function crumbs(items) {
    if (!items) return '';
    return '<nav class="crumbs" aria-label="Breadcrumb">' + ['<a href="' + u('/') + '">Home</a>'].concat(items.map(function (x) { return x[1] ? '<a href="' + esc(u(x[1])) + '">' + esc(x[0]) + '</a>' : '<span aria-current="page">' + esc(x[0]) + '</span>'; })).join('<i aria-hidden="true"></i>') + '</nav>';
  }
  // The head of every inner page, in the home page's voice: a small label, a large title, a calm line under it.
  function head(ey, title, lead, aside) {
    return '<header class="pg-h" data-rv>' + (ey ? '<p class="pg-ey">' + ey + '</p>' : '') + '<h1>' + title + '</h1>' + (lead ? '<p class="pg-l">' + lead + '</p>' : '') + (aside || '') + '</header>';
  }
  var HINGES = '<i class="hgx hgx1" aria-hidden="true"></i><i class="hgx hgx2" aria-hidden="true"></i>';
  var PHONE = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6.6 3.5 9 3l1.6 4.2-2 1.4a11 11 0 0 0 5.8 5.8l1.4-2L20 14v2.4c0 1-.8 1.7-1.8 1.6C10.5 17.4 6 12.9 5 5.3 4.9 4.3 5.6 3.5 6.6 3.5z" fill="currentColor"/></svg>';
  var LENS = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M15.5 15.5 21 21" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
  // band: an optional full-width head that sits above the sidebar and the page (range pages).
  // The browser bar takes the colour of the range you are in (navy elsewhere).
  var THEME = { merbau: '#8e2c17', redoak: '#f4631e', whiteoak: '#e3b56a', walnut: '#3a2a1f', cedar: '#f4631e', stone: '#655d50', grey: '#2f3237', navy: '#14264a', sage: '#2e6b4f', brass: '#b8862b' };
  // Counts and sizes are set in the tall sign face: wrap the numbers of a piece of (already escaped) text.
  function nums(h) { return String(h).replace(/\d[\d,.]*(?:[–-]\d+)?\+?/g, '<span class="num">$&</span>'); }
  // Signwriter capitals are for short headings only: a heading whose main words run past about 40 characters is set
  // in sentence case instead (class "lc"), and so are product names on the door page (they are names, not signs).
  function caseFix() {
    var hs = app.querySelectorAll('h1, h2, .jb-t b, .tc b'); for (var i = 0; i < hs.length; i++) {
      var h = hs[i], t = ''; for (var c = h.firstChild; c; c = c.nextSibling) if (c.nodeType === 3 || (c.nodeType === 1 && c.tagName !== 'SPAN' && c.tagName !== 'SMALL')) t += c.textContent;
      if (t.replace(/\s+/g, ' ').trim().length > 40) h.classList.add('lc');
    }
  }
  function theme(c) { var m = document.querySelector('meta[name="theme-color"]'); if (!m) { m = document.createElement('meta'); m.name = 'theme-color'; document.head.appendChild(m); } m.content = c; }
  function frame(title, body, crumb, active, side, band) {
    var s = S(); document.documentElement.classList.remove('sb-on');
    // The tab and search title say what the page is ("Timber mouldings", not just "Timber"); the page heading stays short.
    var dt = { Doors: 'Timber doors', Hardware: 'Door hardware', Timber: 'Timber mouldings' }[title] || title;
    document.title = dt ? dt + ' | ' + (s.short || 'Royal Doors Australia') : (s.short || 'Royal Doors Australia') + ' | ' + (s.tagline || '');
    var nav = [['/doors/', 'Doors'], ['/hardware/', 'Hardware'], ['/mouldings/', 'Timber'], ['/gallery/', 'Our work'], ['/about/', 'About us'], ['/contact/', 'Contact us']];
    var withSide = side !== 'full' && side !== false;
    body = body.replace('<!--chips-->', withSide ? chips(active) : '');
    // An inner page's title sits in its own lit panel in the kraft frame, under the seasonal strip.
    if (!band && side !== 'full' && body.indexOf('<header class="pg-h"') === 0) {
      var he = body.indexOf('</header>') + 9;
      band = '<div class="phw"><div class="phx"><i class="lt lt-t" aria-hidden="true"></i>' + crumbs(crumb) + body.slice(0, he) + '</div>' + HINGES + '</div>';
      body = body.slice(he);
    }
    var main = side === 'full' ? '<main id="main" class="home">' + body + '</main>' : !withSide ? (band ? '<main id="main">' + band.replace('<!--crumbs-->', crumbs(crumb)) + '<div class="wx pg pg-a">' + body + '</div></main>' : '<div class="wx pg"><main id="main">' + crumbs(crumb) + body + '</main></div>')
      : (band ? band.replace('<!--crumbs-->', crumbs(crumb)) : '') + '<div class="wx pg cols' + (band ? ' pg-b' : '') + '"><div class="side">' + sidebar(active) + '</div><div class="rx-bd" data-range="0" aria-hidden="true"></div><main id="main">' + (band ? '' : crumbs(crumb)) + body + '</main></div>';
    var addr = esc(s.address || '').replace(', ', '<br>');
    document.documentElement.classList.remove('range-open', 'menu-open');
    var oldXs = app.querySelector('.promo .xs'); clearInterval(heroT); document.documentElement.classList.remove('hq-on', 'cs-on', 'cs-paper', 'cs-kraft', 'cs-oxide', 'cs-ink');
    app.innerHTML = '<a class="skip" href="#main">Skip to content</a>' + (PV ? '<p class="pvb" role="status"><b>Preview</b> These changes are not on the website yet. Press Save in the admin to put them live.</p>' : '') +
      '<div class="util"><div class="wx util-in"><span class="util-t"><span class="util-s">Trade &amp; wholesale</span><span class="util-l"><span class="util-x">Timber doors, made</span><span class="util-y">Made</span> to order in ' + esc(suburb(s.address)) + '</span></span><span class="util-r"><a class="util-w" href="' + u('/where-to-buy/') + '">Where to buy</a><a class="util-w" href="' + u('/trade-account/') + '">Trade enquiries</a><a href="' + u('/contact/') + '">Contact</a>' + (ACC_ON ? '<a class="acc-l" href="' + u('/account/') + '">' + (hasSession() ? 'My orders' : 'Sign in') + '</a>' : '') + '<a class="util-p" href="tel:' + esc(tel(s.phone)) + '"><svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path d="M6.6 3.5 9 3l1.6 4.2-2 1.4a11 11 0 0 0 5.8 5.8l1.4-2L20 14v2.4c0 1-.8 1.7-1.8 1.6C10.5 17.4 6 12.9 5 5.3 4.9 4.3 5.6 3.5 6.6 3.5z" fill="currentColor"/></svg>' + esc(localTel(s.phone)) + '</a></span></div></div>' +
      '<header class="top"><div class="wx top-in"><a class="logo" href="' + u('/') + '" aria-label="Royal Doors Australia, home"><span class="logo-mk">' + LOGO + '</span><span class="logo-text">ROYAL DOORS <span>AUSTRALIA</span></span></a>' +
      '<nav class="mainnav" aria-label="Main">' + nav.map(function (n) { return '<a href="' + u(n[0]) + '"' + (here(n[0]) ? ' class="on" aria-current="page"' : '') + '>' + n[1] + '</a>'; }).join('') + '</nav>' +
      '<form class="search" action="' + u('/search/') + '" method="get" role="search"><input name="q" type="search" placeholder="Search doors" aria-label="Search doors, codes, timbers"><button aria-label="Search"><svg viewBox="0 0 24 24" width="18" height="18"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M15.5 15.5 21 21" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button></form>' +
      hpills(s) + '<a class="svh" href="' + u('/saved/') + '" aria-label="Saved">' + HEART + '<span class="svn">0</span></a><a class="qbtn" href="' + u('/quote/') + '">Quote list <span id="qcount">0</span></a><button type="button" class="m-srch" data-menu="1" aria-label="Search and menu">' + LENS + '</button></div></header>' +
      (function (p) { return p ? '<div class="pw">' + p + '</div>' : ''; })(promoStrip(s)) + main +
      closing(s) + '<footer class="foot cf" data-bg="ink"><div class="wx cf-g"><div class="cf-ld"><h2>Trade account?</h2><p>Builders, resellers and joiners: ask us about trade pricing and ordering.</p>' +
      '<p class="cf-bt"><a class="pill cf-t" href="' + u('/trade-account/') + '">Trade enquiries <i>' + ARR + '</i></a><a class="pill cf-o" href="' + u('/where-to-buy/') + '">Where to buy</a></p></div>' +
      '<div class="cf-sm"><div><h3>The site</h3><p>' + nav.map(function (n) { return '<a href="' + u(n[0]) + '">' + n[1] + '</a>'; }).join('<br>') + '</p></div>' +
      '<div><h3>Shop by range</h3><p>' + rgList().map(function (g) { return '<a href="' + esc(g.href) + '">' + esc(g.name) + '</a>'; }).join('<br>') + '</p></div>' +
      '<div><h3>Customer service</h3><p><a href="' + u('/quote/') + '">Your quote list</a><br><a href="' + u('/delivery/') + '">Delivery</a><br><a href="' + u('/trade-account/') + '">Trade enquiries</a><br><a href="' + u('/where-to-buy/') + '">Where to buy</a><br><a href="' + u('/terms/') + '">Terms &amp; warranty</a><br><a href="' + u('/timbers/') + '">Timber species</a></p></div>' +
      '<div class="cf-wh"><h3>Warehouse</h3><p>' + addr + '</p><p><a href="tel:' + esc(tel(s.phone)) + '">' + esc(s.phone) + '</a><br>' + (wa(s) ? '<a href="' + esc(wa(s)) + '" target="_blank" rel="noopener">WhatsApp us</a><br>' : '') + '<a href="mailto:' + esc(s.email) + '">' + esc(s.email) + '</a></p><p><a class="tl" href="' + esc(directions(s.company || '', s.address || '')) + '" target="_blank" rel="noopener">Get directions <i>' + ARR + '</i></a></p></div></div>' +
      '<p class="cf-b"><span>' + esc(s.company) + ' © ' + new Date().getFullYear() + '</span><a href="' + u('/terms/') + '">Terms &amp; warranty</a><span class="cf-pn">' + esc(s.prices_note) + '</span></p></div></footer>' +
      // Phones: a bar under the thumb (call, menu, quote list) and the menu sheet it opens.
      '<nav class="tbar" aria-label="Quick links"><a class="tb" href="tel:' + esc(tel(s.phone)) + '">' + PHONE + 'Call</a><button type="button" class="tb" data-menu="1" aria-controls="msheet" aria-expanded="false">' + MENU + 'Menu</button><a class="tb tb-q" href="' + u('/quote/') + '">Quote list <span class="tb-n qn">0</span><span class="tb-tr" aria-hidden="true"><i></i><i></i><i></i><i></i></span></a></nav>' +
      '<div class="sbd" data-menu="0" aria-hidden="true"></div><div class="msheet" id="msheet" role="dialog" aria-modal="true" aria-label="Menu"><div class="range-hd"><p class="range-t">Menu</p><button type="button" class="range-x" data-menu="0" aria-label="Close the menu">' + XI + '</button></div>' +
      '<form class="search big" action="' + u('/search/') + '" role="search"><input name="q" type="search" placeholder="Search doors, codes, timbers" aria-label="Search doors, codes, timbers"><button aria-label="Search">' + LENS + '</button></form>' +
      '<nav class="ms-n" aria-label="Menu">' + nav.map(function (n) { return '<a href="' + u(n[0]) + '"' + (here(n[0]) ? ' class="on"' : '') + '>' + n[1] + ARR + '</a>'; }).join('') + '</nav>' +
      '<p class="ms-s">' + (ACC_ON ? '<a class="acc-l" href="' + u('/account/') + '">' + (hasSession() ? 'My orders' : 'Sign in') + '</a>' : '') + '<a href="' + u('/where-to-buy/') + '">Where to buy</a><a href="' + u('/trade-account/') + '">Trade enquiries</a><a href="' + u('/delivery/') + '">Delivery</a><a href="' + u('/terms/') + '">Terms &amp; warranty</a></p>' +
      '<p class="ms-c"><a href="tel:' + esc(tel(s.phone)) + '">' + esc(s.phone) + '</a><br><a href="mailto:' + esc(s.email) + '">' + esc(s.email) + '</a></p></div>';
    xsMount(oldXs); caseFix(); count(); scount(); reveal(); films(); glides(); theme(THEME[(band || body).match(/\bt-([a-z]+)\b/) && withSide ? (band || body).match(/\bt-([a-z]+)\b/)[1] : ''] || '#141210');
    var l = document.querySelectorAll('.sc'); for (var i = 0; i < l.length; i++) scEdges(l[i]);
    var ims = app.querySelectorAll('img.pi'); for (i = 0; i < ims.length; i++) if (ims[i].complete) tone(ims[i]);
    // Bring the current range (or door) into view inside the sticky list and the chip row, without moving the page.
    var rs = app.querySelector('.range-sc'), ro = rs && rs.querySelector('.rx-k.on');
    if (ro) rs.scrollTop = Math.max(0, ro.offsetTop - rs.clientHeight / 3);
    var rc = app.querySelector('.rchips-sc .on'); if (rc) rc.parentNode.scrollLeft = Math.max(0, rc.offsetLeft - 14);
  }
  // Door pictures sit on a warm studio backdrop. Drawings on plain white melt into it; drawings on black get a dark
  // backdrop; studio renders (already on the warm tone) are shown as they are. Each picture fades in once it is ready.
  // Painted and primed doors are drawn off-white on white: multiplied into the wall they would vanish. Those are cut
  // out instead (the white around the door becomes see-through, its soft shadow kept) and shown on a darker well.
  function tone(im) {
    if (im._cut) { im._cut = 0; im.classList.add('t'); return; }
    if (im.classList.contains('t')) return;
    var fr = im.parentNode;
    try {
      var c = document.createElement('canvas'); c.width = 2; c.height = 1; var x = c.getContext('2d');
      x.drawImage(im, 0, 0, 6, 6, 0, 0, 1, 1); x.drawImage(im, im.naturalWidth - 6, 0, 6, 6, 1, 0, 1, 1);
      var p = x.getImageData(0, 0, 2, 1).data, lo = Math.min(p[0], p[1], p[2], p[4], p[5], p[6]), hi = Math.max(p[0], p[1], p[2], p[4], p[5], p[6]);
      // A studio backdrop a shade off white (246) is lifted to white before it is multiplied, so it leaves no light or dark box.
      if (lo > 244) { if ((fr.classList.contains('pf-job') || pale(im, lo)) && cutOut(im)) { fr.classList.add('pf-p'); return; } fr.classList.add('pf-w'); if (lo < 252) fr.classList.add('pf-lift'); } else if (hi < 40) { if ((fr.closest('.pr,.og,.hpi') || /\/mouldings\//.test(im.currentSrc || im.src)) && cutDark(im)) { fr.classList.add('pf-kc'); return; } fr.classList.add('pf-k'); }
    } catch (e) {}
    im.classList.add('t');
  }
  // Is the door itself pale? Count light and dark pixels that are not the white page around it.
  function pale(im, bg) {
    var w = 40, h = 52, c = document.createElement('canvas'); c.width = w; c.height = h; var x = c.getContext('2d');
    x.drawImage(im, 0, 0, w, h); var p = x.getImageData(0, 0, w, h).data, li = 0, dk = 0;
    for (var i = 0; i < p.length; i += 4) { var v = Math.min(p[i], p[i + 1], p[i + 2]); if (v >= Math.min(248, (bg || 255) - 4)) continue; if (v >= 205) li++; else dk++; }
    return li > 120 && li > dk * 2.5;
  }
  // The white page around a drawn door becomes see-through, its soft shadow kept. With crop, the picture is also
  // trimmed to the door's own width, so a stage can stand it on a floor and draw things beside it.
  function cutCanvas(im, crop, door) {
    var w = im.naturalWidth, h = im.naturalHeight, sc = Math.min(1, 1000 / Math.max(w, h)); w = Math.round(w * sc); h = Math.round(h * sc);
    var c = document.createElement('canvas'); c.width = w; c.height = h; var x = c.getContext('2d'); x.drawImage(im, 0, 0, w, h);
    var d = x.getImageData(0, 0, w, h), p = d.data, n = w * h, v = new Uint8Array(n), seen = new Uint8Array(n), st = new Int32Array(n), sp = 0, i, k, q;
    for (i = 0; i < n; i++) v[i] = Math.min(p[i * 4], p[i * 4 + 1], p[i * 4 + 2]);
    // The backdrop's own level, from the four corners: pure white (255) or a studio grey-white (246) both work.
    var bg = 255, cs = [0, w - 6, n - 6 * w, n - 6 * w + w - 6].map(function (o) { var t = 0; for (var a = 0; a < 6; a++) for (var b = 0; b < 6; b++) t += v[o + a * w + b]; return t / 36; });
    bg = Math.min(255, Math.round(Math.min.apply(null, cs))); var T1 = bg - (bg > 251 ? 8 : 5), T2 = bg - (bg > 251 ? 19 : 10);
    function push(j, t) { if (!seen[j] && v[j] >= t) { seen[j] = 1; st[sp++] = j; } }
    for (i = 0; i < w; i++) { push(i, T1); push(n - w + i, T1); }
    for (i = 0; i < h; i++) { push(i * w, T1); push(i * w + w - 1, T1); }
    while (sp) { k = st[--sp]; q = k % w; if (q > 0) push(k - 1, T1); if (q < w - 1) push(k + 1, T1); if (k >= w) push(k - w, T1); if (k < n - w) push(k + w, T1); }
    for (var r = 2; r < 4; r++) { // reach two pixels further into the soft edge, never through the door's outline
      for (k = 0; k < n; k++) if (seen[k] === r - 1 || (r === 2 && seen[k] === 1)) { q = k % w; [q > 0 ? k - 1 : -1, q < w - 1 ? k + 1 : -1, k >= w ? k - w : -1, k < n - w ? k + w : -1].forEach(function (j) { if (j > -1 && !seen[j] && v[j] >= T2) seen[j] = r; }); }
    }
    if (crop === 2) { // hardware: follow a soft drop shadow down its gradient, and stop at the item's own edge
      sp = 0; for (k = 0; k < n; k++) if (seen[k]) st[sp++] = k;
      var sat = function (j) { var a = j * 4; return Math.max(p[a], p[a + 1], p[a + 2]) - v[j]; };
      while (sp) { k = st[--sp]; q = k % w; [q > 0 ? k - 1 : -1, q < w - 1 ? k + 1 : -1, k >= w ? k - w : -1, k < n - w ? k + w : -1].forEach(function (j) { if (j > -1 && !seen[j] && v[j] >= bg - 70 && v[j] >= v[k] - 3 && sat(j) < 12) { seen[j] = 4; st[sp++] = j; } }); }
    }
    for (k = 0; k < n; k++) if (seen[k]) { i = k * 4; p[i] = 40; p[i + 1] = 28; p[i + 2] = 18; p[i + 3] = Math.max(0, Math.min(255, (bg - v[k]) * 1.6)); }
    var lo = w, hi = -1, y, top = -1, base = -1, cnt;
    if (crop === 1 || door) { // a door: its width from the middle rows, its top where a row is mostly door
      for (y = Math.round(h * .15); y < h * .85; y += 2) for (q = 0; q < w; q++) if (!seen[y * w + q]) { if (q < lo) lo = q; if (q > hi) hi = q; }
      if (hi - lo >= 8) {
        for (y = 0; y < h && top < 0; y++) { cnt = 0; for (q = lo; q <= hi; q++) if (!seen[y * w + q]) cnt++; if (cnt > (hi - lo) * .5) top = y; }
        // The base: a contact shadow fades smoothly, a door ends at an edge. Going up from the bottom of the picture,
        // the first sharp step in the door's columns is where the door meets the floor.
        var ca = lo + Math.round((hi - lo) * .15), cb = hi - Math.round((hi - lo) * .15), m = [];
        for (y = 0; y < h; y++) { cnt = 0; for (q = ca; q <= cb; q++) cnt += v[y * w + q]; m[y] = cnt / (cb - ca + 1); }
        for (y = h - 2; y > h * .5; y--) if (Math.abs(m[y] - m[y + 1]) > 12 && m[y + 1] > bg - 60) { base = y; break; }
      }
      if (top > -1 && base - top >= 20) {
        // Everything under the base, and beside the door just above it, is floor and shadow: make it see-through shadow,
        // so a darker contact shadow never shows as a grey puddle.
        var sh = function (k2) { var i2 = k2 * 4; p[i2] = 40; p[i2 + 1] = 28; p[i2 + 2] = 18; p[i2 + 3] = Math.max(0, Math.min(255, (bg - v[k2]) * 1.6)); };
        for (y = base + 1; y < h; y++) for (q = 0; q < w; q++) sh(y * w + q);
        for (y = Math.max(0, base - Math.round((base - top) * .08)); y <= base; y++) for (q = 0; q < w; q++) if (q < lo - 1 || q > hi + 1) sh(y * w + q);
      } else base = -1;
    }
    x.putImageData(d, 0, 0);
    if (!crop) return c;
    if (crop === 2) { // tight: everything that is not backdrop (hardware)
      lo = w; hi = -1; top = -1; base = -1;
      for (y = 0; y < h; y++) { cnt = 0; for (q = 0; q < w; q++) if (!seen[y * w + q]) { cnt++; if (q < lo) lo = q; if (q > hi) hi = q; } if (cnt > 1) { if (top < 0) top = y; base = y; } }
      if (hi - lo < 4 || base - top < 4) return c;
    } else {
      if (base < 0) return c;
      base = Math.min(h - 1, base + Math.round((base - top + 1) * .06)); // keep the soft shadow under the door: 6% of its height
    }
    var cw = hi - lo + 1, ch = base - top + 1, c2 = document.createElement('canvas'); c2.width = cw; c2.height = ch; c2.getContext('2d').drawImage(c, lo, top, cw, ch, 0, 0, cw, ch);
    c2._crop = crop; return c2;
  }
  // Each cut-out is made once and shared: the copies in a gliding row, a page drawn again and a finish picked again all
  // reuse it. At most CUTMAX are kept; past that, the oldest ones no longer on the page are released.
  var CUTS = {}, CUTQ = [], CUTMAX = 60;
  function cutShare(key, make, done) {
    var hit = CUTS[key];
    if (hit) { if (hit.wait) hit.wait.push(done); else done(hit.url); return true; }
    var c; try { c = make(); } catch (e) { return false; }
    if (!c) { CUTS[key] = { url: '' }; done(''); return true; } // nothing to cut: show it as it is
    if (!c.toBlob) return false;
    hit = CUTS[key] = { url: '', wait: [done] };
    c.toBlob(function (b) {
      var w = hit.wait; hit.wait = null;
      if (b) { hit.url = URL.createObjectURL(b); CUTQ.push(key); } else delete CUTS[key];
      for (var i = 0; CUTQ.length > CUTMAX && i < CUTQ.length;) {
        var k = CUTQ[i], o = CUTS[k] && CUTS[k].url;
        if (o && k !== key && !document.querySelector('img[src="' + o + '"]')) { URL.revokeObjectURL(o); delete CUTS[k]; CUTQ.splice(i, 1); } else i++;
      }
      w.forEach(function (f) { f(b ? hit.url : ''); });
    }, 'image/png');
    return true;
  }
  function cutShow(im) { return function (url) { if (!url) { im.classList.add('t'); return; } im._cut = 1; im.src = url; }; }
  function cutOut(im) {
    var door = !!im.closest('.pf-door,.pf-band,.jb,.tc');
    return cutShare((im.currentSrc || im.src) + '|o' + (door ? 1 : 0), function () { return cutCanvas(im, 0, door); }, cutShow(im));
  }
  // A profile shot on a black studio backdrop: the black becomes see-through, so the moulding sits on the page's own tone.
  function cutDark(im) {
    return cutShare((im.currentSrc || im.src) + '|k', function () {
      var w = im.naturalWidth, h = im.naturalHeight, sc = Math.min(1, 700 / Math.max(w, h)); w = Math.round(w * sc); h = Math.round(h * sc);
      var c = document.createElement('canvas'); c.width = w; c.height = h; var x = c.getContext('2d'); x.drawImage(im, 0, 0, w, h);
      var d = x.getImageData(0, 0, w, h), p = d.data, n = w * h, v = new Uint8Array(n), seen = new Uint8Array(n), st = new Int32Array(n), sp = 0, i, k, q, bg = 0, a;
      for (i = 0; i < n; i++) v[i] = Math.max(p[i * 4], p[i * 4 + 1], p[i * 4 + 2]);
      [0, w - 1, n - w, n - 1].forEach(function (o) { bg = Math.max(bg, v[o]); });
      var T = bg + 14, E = bg + 48;
      var push = function (j) { if (!seen[j] && v[j] <= T) { seen[j] = 1; st[sp++] = j; } };
      for (i = 0; i < w; i++) { push(i); push(n - w + i); }
      for (i = 0; i < h; i++) { push(i * w); push(i * w + w - 1); }
      while (sp) { k = st[--sp]; q = k % w; if (q > 0) push(k - 1); if (q < w - 1) push(k + 1); if (k >= w) push(k - w); if (k < n - w) push(k + w); }
      for (k = 0; k < n; k++) {
        i = k * 4; if (seen[k]) { p[i + 3] = 0; continue; }
        q = k % w; // one ring of soft edge, taken off the black it was blended with
        if (v[k] < E && ((q > 0 && seen[k - 1]) || (q < w - 1 && seen[k + 1]) || (k >= w && seen[k - w]) || (k < n - w && seen[k + w]))) {
          a = Math.max(1, v[k] - bg) / (E - bg); p[i + 3] = Math.round(255 * a); p[i] = Math.min(255, p[i] / a); p[i + 1] = Math.min(255, p[i + 1] / a); p[i + 2] = Math.min(255, p[i + 2] / a);
        }
      }
      x.putImageData(d, 0, 0);
      return c;
    }, cutShow(im));
  }
  // Load a door picture and hand back a see-through copy trimmed to the door (or null, to show it as it is).
  function cutTo(src, cb, mode) {
    var key = src + '|t' + (mode || 1), done = function (u2) { cb(u2 || null); };
    if (CUTS[key]) return cutShare(key, null, done);
    var i = new Image(); if (/^https?:/.test(src) && src.indexOf(location.origin) !== 0) i.crossOrigin = 'anonymous';
    i.onload = function () { if (!cutShare(key, function () { var c = cutCanvas(i, mode || 1); return c._crop ? c : null; }, done)) cb(null); };
    i.onerror = function () { cb(null); }; i.src = src;
  }
  function cutReady(src, mode) { var h = CUTS[src + '|t' + (mode || 1)]; return !!h && !h.wait; }
  document.addEventListener('load', function (e) { if (e.target.classList && e.target.classList.contains('pi')) tone(e.target); }, true);
  document.addEventListener('error', function (e) { if (e.target.classList && e.target.classList.contains('pi')) e.target.classList.add('t'); }, true);
  // The phone sheet with the whole product range.
  function rangeSheet(open) {
    var r = document.documentElement; r.classList.toggle('range-open', open);
    var b = app.querySelectorAll('.chip-all'); for (var i = 0; i < b.length; i++) b[i].setAttribute('aria-expanded', open ? 'true' : 'false');
    var t = open ? app.querySelector('.range-x') : app.querySelector('.chip-all'); if (t) t.focus({ preventScroll: true });
  }
  document.addEventListener('toggle', function (e) { if (e.target.classList && e.target.classList.contains('rx-g')) e.target.classList.add('tg'); }, true);
  // The phone menu: the main links and search, in a sheet from the bottom.
  function menuSheet(open) {
    document.documentElement.classList.toggle('menu-open', open);
    var b = app.querySelectorAll('.tbar [data-menu]'); for (var i = 0; i < b.length; i++) b[i].setAttribute('aria-expanded', open ? 'true' : 'false');
    var t = open ? app.querySelector('.msheet input') : app.querySelector('.tbar [data-menu]'); if (t) t.focus({ preventScroll: true });
  }
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if (document.documentElement.classList.contains('range-open')) rangeSheet(false);
    if (document.documentElement.classList.contains('menu-open')) menuSheet(false);
  });
  function path() { var p = location.pathname; if (BASE && p.indexOf(BASE) === 0) p = p.slice(BASE.length); return p.replace(/index\.html$/, '').replace(/\/+$/, '') + '/'; }
  function here(n) {
    var p = path(), d = findDoor((p.match(/^\/door\/([a-z0-9-]+)\/$/) || [])[1]), k = findCat(d ? d.category : (p.match(/^\/doors\/([a-z0-9-]+)\/$/) || [])[1]);
    if (k) return gtop(grp(k))[2] === n;
    return p === n || (n === '/mouldings/' && p === '/timbers/');
  }
  function promoStrip(s) {
    var m = promos(s); if (!m.length) return '';
    promoAt = promoAt % m.length;
    var xs = xsOn(s);
    return '<div class="promo' + (m[0][4] && promoAt === 0 ? ' is-xm' : '') + (xs ? ' xs-on' : '') + '" role="region" aria-label="Good to know">' + (xs ? '<span class="xs" aria-hidden="true"></span>' : '') + '<button class="promo-b promo-l" data-promo="-1" aria-label="Previous message">' + ARL + '</button><div class="promo-in" aria-live="polite">' +
      m.map(function (x, i) { var on = i === promoAt; return '<p class="promo-m' + (on ? ' on' : '') + (x[4] ? ' pm-xm' : '') + '"' + (on ? '' : ' aria-hidden="true"') + '><b' + (x[4] ? ' data-t="' + esc(x[0]) + '"' : '') + '>' + esc(x[0]) + '</b><span class="pm-t"><span class="pm-x">' + esc(x[1]) + '</span>' +
        (x[2] ? ' <a href="' + u(x[2]) + '"' + (on ? '' : ' tabindex="-1"') + '>' + esc(x[3]) + '</a>' : '') + '</span></p>'; }).join('') +
      '</div><button class="promo-b promo-r" data-promo="1" aria-label="Next message">' + ARR + '</button>' + (xs && !CALM ? '<div class="promo-k">' : '') + '<i class="lt lt-b" aria-hidden="true"></i><span class="promo-p" aria-hidden="true">' + m.map(function (x, i) { return '<i' + (i === promoAt ? ' class="on"' : '') + '><b></b></i>'; }).join('') + '</span>' +
      (xs && !CALM ? '<button type="button" class="xs-p' + (xsUser ? ' off' : '') + '" aria-label="' + (xsUser ? 'Play' : 'Pause') + ' the ' + (seasonNow() === 'ny' ? 'New Year' : 'Christmas') + ' scene">' + PAUSE + PLAY + '</button></div>' : '') + '</div>';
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
  // A small marker 40 px down the page is watched instead of reading the scroll position on every scroll event, which
  // would make the browser work out the page's styles again in the middle of each frame.
  var lifted = false;
  if (window.IntersectionObserver) {
    var liftM = document.createElement('div'); liftM.className = 'lift-m'; liftM.setAttribute('aria-hidden', 'true'); document.body.appendChild(liftM);
    new IntersectionObserver(function (es) { var t = !es[0].isIntersecting && es[0].boundingClientRect.top < 0; if (t !== lifted) { lifted = t; document.documentElement.classList.toggle('lifted', t); } }).observe(liftM);
  } else window.addEventListener('scroll', function () { var t = window.scrollY > 40; if (t !== lifted) { lifted = t; document.documentElement.classList.toggle('lifted', t); } }, { passive: true });

  // Nothing waits to appear while you scroll: every section is there as soon as it is on screen.
  function reveal() {}
  // Rows that scroll sideways: the round arrow buttons, and greying out an arrow at the end of its row.
  function scEdges(sc) {
    var w = sc.closest('section'); if (!w) return;
    var b = w.querySelectorAll('[data-sc]'), end = sc.scrollWidth - sc.clientWidth - 4;
    for (var i = 0; i < b.length; i++) b[i].disabled = b[i].getAttribute('data-dir') < 0 ? sc.scrollLeft <= 4 : sc.scrollLeft >= end;
  }
  document.addEventListener('scroll', function (e) { if (e.target.classList && e.target.classList.contains('sc')) scEdges(e.target); }, true);
  window.addEventListener('resize', function () { var l = document.querySelectorAll('.sc'); for (var i = 0; i < l.length; i++) scEdges(l[i]); });

  // Seasons, Sydney time. "auto" (default): Christmas from 1 to 31 December, New Year from 1 to 7 January.
  // "on" keeps the greeting up all year (Christmas, or New Year in early January); "off" hides both.
  var SYDF = null;
  function sydDate() {
    var d = new Date(); if (sydDate.c && d - sydDate.t < 60000) return sydDate.c;
    var mo, dy, yr;
    try { (SYDF || (SYDF = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', year: 'numeric', month: 'numeric', day: 'numeric' }))).formatToParts(d).forEach(function (x) { if (x.type === 'month') mo = +x.value; if (x.type === 'day') dy = +x.value; if (x.type === 'year') yr = +x.value; }); } catch (e) {}
    if (!mo) { mo = d.getMonth() + 1; dy = d.getDate(); yr = d.getFullYear(); }
    sydDate.t = d; return (sydDate.c = { m: mo, d: dy, y: yr });
  }
  function seasonNow() { var t = sydDate(); return t.m === 12 ? 'xmas' : t.m === 1 && t.d <= 7 ? 'ny' : ''; }
  function xmasNow() { return seasonNow() === 'xmas'; }
  function festive(s) { var m = s.season || 'auto'; return m === 'off' ? '' : seasonNow() || (m === 'on' ? 'xmas' : ''); }
  // The scene behind the strip (made in Blender, see the credits): only inside its season, never when the greeting
  // is switched off, and only if its loop is on the site. Outside it the strip is the plain navy.
  function xsDir() { return seasonNow() === 'ny' ? 'newyear/ny-strip-' : 'xmas/xmas-strip-'; }
  function xsOn(s) { return s.season !== 'off' && !!seasonNow() && !!MF[xsDir() + 'tall.mp4']; }
  // One loop, picked by width (the phone cut has no sleigh; it would be too small to read). Muted, looping, inline;
  // only the still for "reduce motion" or Save-Data; it stops only for its pause button or while the tab is hidden.
  // The video is carried over from page to page, so it does not reload or restart when you click around.
  var xsUser = false;
  function xsKind() { return (window.innerWidth || 1024) < 700 ? 'phone' : 'tall'; }
  function xsHTML(k) {
    var V = u('/static/video/' + xsDir() + k), w = k === 'phone' ? '780" height="132' : '2880" height="200';
    return CALM ? '<img class="xs-v" src="' + V + '.jpg" alt="" width="' + w + '" decoding="async">' :
      '<video class="xs-v" muted loop playsinline' + (xsUser ? ' preload="metadata"' : ' autoplay preload="auto"') + ' poster="' + V + '.jpg" width="' + w + '">' +
        (WEBM ? '<source src="' + V + '.webm" type="video/webm"><source src="' + V + '.mp4" type="video/mp4">' : '<source src="' + V + '.mp4" type="video/mp4">') + '</video>';
  }
  function xsPlay(v) { if (!v || CALM) return; if (xsUser || document.hidden || v._away) { if (!v.paused) v.pause(); return; } v.muted = true; var pr = v.play(); if (pr && pr.catch) pr.catch(vBlocked); }
  function xsMount(old) {
    var box = app.querySelector('.promo .xs'); if (!box) return;
    var k = xsKind();
    if (old && old.getAttribute('data-k') === k) { box.parentNode.replaceChild(old, box); box = old; }
    else { box.setAttribute('data-k', k); box.innerHTML = xsHTML(k); }
    var xv = box.querySelector('video'); xsPlay(xv); if (xv && filmOut) filmOut.observe(xv);
  }
  document.addEventListener('visibilitychange', function () { xsPlay(app && app.querySelector('.xs video')); filmsWake(); });
  var xsT; window.addEventListener('resize', function () { clearTimeout(xsT); xsT = setTimeout(function () { var b = app && app.querySelector('.promo .xs'); if (b && b.getAttribute('data-k') !== xsKind()) { b.removeAttribute('data-k'); xsMount(null); } }, 200); });
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.xs-p'); if (!b) return;
    var v = app.querySelector('.xs video'); xsUser = !xsUser;
    b.classList.toggle('off', xsUser); b.setAttribute('aria-label', (xsUser ? 'Play' : 'Pause') + ' the ' + (seasonNow() === 'ny' ? 'New Year' : 'Christmas') + ' scene');
    xsPlay(v);
  });
  var STOCK = { in_stock: 'In stock', made_to_order: 'Made to order', unavailable: 'Currently unavailable' };
  // A picture on the studio backdrop (cards, the door page, thumbnails).
  // Every range has a tone: a deep and a tint colour that run through its band, card wells, rings and dots. Ranges
  // are toned by how their doors look, not by a timber claim; hardware is navy, mouldings sage, mixed ranges stone.
  var TONES = { premium: 'merbau', entrance: 'redoak', builder: 'whiteoak', 'glass-lite': 'stone', feature: 'whiteoak', cedar: 'cedar', fibreglass: 'grey', interior: 'walnut', french: 'whiteoak', moda: 'whiteoak', barn: 'whiteoak',
    'pulls-300': 'grey', 'pulls-400': 'grey', 'pulls-600': 'grey', 'pulls-800': 'grey', 'pulls-1000': 'grey', 'pulls-1200': 'grey', 'pulls-1500': 'grey', 'pulls-1800': 'grey',
    'plate-pulls': 'brass', 'lever-sets': 'navy', hinges: 'stone', 'cavity-sliders': 'sage' };
  function toneOf(k) { return 't-' + (k && TONES[k.id] || (k && grp(k) === 'hardware' ? 'navy' : k && grp(k) === 'timber' ? 'sage' : 'stone')); }
  // ── Footage ──
  // Every clip slot on the site, in one place. To swap a clip, change its name here: static/video/<name>.webm and/or
  // .mp4 with a <name>.jpg still, and for phones a 720×900 <name>-phone.mp4 with its <name>-phone.jpg still. A slot
  // lists names to try in order and uses the first one the build found on disk, so a clip dropped into static/video
  // takes over its slot by itself. 'heritage' is the black and white photo from Business details (heritage_photo),
  // a slide only when there is one. No clip plays twice on one page.
  var MEDIA = {
    hero: [['hero-1', 'people/timber-warehouse-stacks'], 'heritage', ['hero-2', 'people/forklift-timber-packs'], ['hero-3', 'people/joiner-planing-bench']],
    cedar5: ['loops/cedar5-swing'],   // Cedar 5 opening a few degrees (Blender); the render on its stage until then
    madrid: ['loops/pull-handle'],    // the Blender pull-handle loop; the catalogue render on its stage until then
    closing: ['closing', 'people/joiner-plough-plane-detail'],
    about: ['people/timber-warehouse-stacks', 'people/workshop-panel-saw', 'people/joiner-planing-bench'],
    delivery: ['people/forklift-timber-packs'],   // the Delivery page's header film
    how: ['people/joiner-planing-window'],
    band: ['people/timber-boards-stacked-light'],   // behind the dark lead-time band on the home page, dimmed
    // Timber at work: three big footage tiles, each a way into a page (IKEA's inspiration block).
    floor: ['people/forklift-wrapped-packs', 'people/hallway-timber-door', 'people/timber-through-rollers'],
    // Cut, planed, sanded: tall clips gliding sideways on Ink.
    reel: ['people/panel-stapling', 'people/boards-on-bench', 'people/board-hand-planing', 'people/boards-into-machine', 'people/slab-sanding', 'people/plank-into-machine']
  };
  var REELCAP = { 'people/panel-stapling': 'Stapling a panel', 'people/boards-on-bench': 'Laying out boards', 'people/board-hand-planing': 'Planing a board',
    'people/boards-into-machine': 'Feeding the machine', 'people/slab-sanding': 'Sanding it smooth', 'people/plank-into-machine': 'Down the line' };
  // Free stock clips (Pexels, see the credits) carry a "Mood footage" tag; RDA's own footage carries none.
  function isStock(n) { return /^people\//.test(n); }
  // Bala's own clip, uploaded in the admin, takes over its slot: named "own:<url>", labelled "Our footage".
  function isOwn(n) { return /^own:/.test(n); }
  function ownClip(url) { var m = mediaUrl(url); return m ? 'own:' + m : ''; }
  // Bala's own photo or clip for a slot (Home page in the admin): { v: 'own:<url>' } for a clip, { im: <url> } for a
  // photo, or null for the default. The first opening clip and the closing film were set the older way, too.
  function own(s, k) {
    var sl = s.slots && typeof s.slots === 'object' ? s.slots : {};
    var raw = typeof sl[k] === 'string' ? sl[k] : k === 'hero_1' ? s.clip_hero : k === 'closing' ? s.clip_closing : '';
    var m = mediaUrl(raw); if (!m) return null;
    return /\.(mp4|mov)$/i.test(m.split(/[?#]/)[0]) || /\/clips\//.test(m) ? { v: 'own:' + m } : { im: m };
  }
  // A footage slot: his photo (labelled "Our photo"), his clip ("Our footage"), else the stock clip.
  function slotFilm(s, k, list, cls, nobtn, eager) {
    var o = own(s, k);
    if (o && o.im) return '<span class="film fm-p ' + (cls || '') + '"><img class="fm-i" src="' + esc(o.im) + '" alt=""' + (eager === true ? '' : ' loading="lazy"') + '><span class="mood mood-own">Our photo</span></span>';
    var n = o ? o.v : vPick(list);
    return n ? film(n, cls, nobtn, eager) : '';
  }
  var MF = {}; (CFG.media || []).forEach(function (f) { MF[f] = 1; });
  function vHas(n) { return !!(MF[n + '.webm'] || MF[n + '.mp4']); }
  function vPick(list) { for (var i = 0; i < list.length; i++) if (typeof list[i] === 'string' && vHas(list[i])) return list[i]; return ''; }
  // WebM only where it plays smoothly: desktop Chrome, Edge and Firefox. Phones, iPads and Safari get the MP4, which
  // their video chip plays (newer iPhones accept WebM but decode it in software: choppy, and hard on the battery).
  var WEBM = (function () {
    try {
      var ua = navigator.userAgent, apple = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) || (/Safari/.test(ua) && !/Chrome|Chromium|CriOS|Edg|Firefox|FxiOS/.test(ua));
      var touch = window.matchMedia && matchMedia('(pointer: coarse)').matches;
      return !apple && !touch && !!document.createElement('video').canPlayType('video/webm; codecs="vp9"');
    } catch (e) { return false; }
  })();
  function vPhone(n) { return !isOwn(n) && (window.innerWidth || 1024) < 700 && vHas(n + '-phone') ? n + '-phone' : n; }
  // The file to play: the 720×900 cut on phones, WebM where the browser plays it, else MP4.
  function vSrc(n) { if (isOwn(n)) return n.slice(4); var b = vPhone(n); return u('/static/video/' + b + (WEBM && MF[b + '.webm'] || !MF[b + '.mp4'] ? '.webm' : '.mp4')); }
  // Clips play by themselves, muted, looping and inline, as soon as they can, and are never tied to scrolling.
  // Only three things stop one: its pause button, the tab being hidden, and "reduce motion" or Save-Data (the still only).
  // A clip's file starts loading a screen ahead of it; the opening clip loads at once.
  var CALM = REDUCE || !!(navigator.connection && navigator.connection.saveData);
  var PAUSE = '<svg class="i-pa" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M8.5 5.5v13M15.5 5.5v13" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>';
  var PLAY = '<svg class="i-pl" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg>';
  // Each pause button names its clip, so two on one page are told apart.
  var FILMN = { 'ib-v': 'the band footage', 'cl-v': 'the closing film', 'fl-v': 'this footage' };
  function filmBtn(cls) { var n = FILMN[cls] || 'the footage'; return CALM ? '' : '<button type="button" class="film-p" data-n="' + n + '" aria-label="Pause ' + n + '">' + PAUSE + PLAY + '</button>'; }
  // eager: load at once (the opening clip); 'held': load only when told to (later hero slides).
  function film(n, cls, nobtn, eager) {
    var pb = vPhone(n), pos = isOwn(n) ? '' : MF[pb + '.jpg'] ? pb : MF[n + '.jpg'] ? n : '';
    // The still, too, waits until the clip is near (only the opening clip shows its still at once).
    return '<span class="film ' + (cls || '') + '"><video muted loop playsinline' + (pos ? (eager === true ? ' poster="' : ' data-poster="') + u('/static/video/' + pos + '.jpg') + '"' : '') + ' data-v="' + esc(n) + '"' +
      (eager === 'held' ? ' data-held="1"' : '') + (eager === true && !CALM ? ' autoplay preload="auto" src="' + vSrc(n) + '"' : ' preload="none"') + ' aria-hidden="true"></video>' +
      (isStock(n) ? '<span class="mood">Mood footage</span>' : isOwn(n) ? '<span class="mood mood-own">Our footage</span>' : /^loops\//.test(n) ? '<span class="mood">Visualisation</span>' : '') + (nobtn ? '' : filmBtn(cls)) + '</span>';
  }
  function vPoster(v) { var p = v.getAttribute('data-poster'); if (p) { v.setAttribute('poster', p); v.removeAttribute('data-poster'); } }
  function vGo(v) {
    vPoster(v);
    if (CALM || v._user || document.hidden) return;
    if (!v.getAttribute('src')) v.src = vSrc(v.getAttribute('data-v'));
    if (filmOut && !v._obs && !v.closest('.gl')) { v._obs = 1; filmOut.observe(v); }
    if (v._away) return;
    v.muted = true; var pr = v.play(); if (pr && pr.catch) pr.catch(vBlocked);
  }
  // A clip that has started pauses while it is well out of view and carries on as it comes back, so a phone only
  // decodes the clips on screen. Clips still start by themselves; nothing follows the scroll.
  var filmOut = window.IntersectionObserver ? new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      var v = e.target; if (!v.isConnected) { filmOut.unobserve(v); return; }
      v._away = !e.isIntersecting;
      if (v._away) { if (!v.paused) v.pause(); }
      else if (v.classList.contains('xs-v')) xsPlay(v);
      else if (v.getAttribute('src') && !v._off && !v.closest('.ih-sl:not(.on)')) vGo(v);
    });
  }, { rootMargin: '50% 0px' }) : null;
  // iPhones in Low Power Mode will not start a clip by itself. Then the first tap anywhere starts the clips in view.
  var vKicked = false;
  function vBlocked() {
    if (vKicked) return; vKicked = true;
    var kick = function () {
      document.removeEventListener('touchend', kick, true); document.removeEventListener('click', kick, true); vKicked = false;
      Array.prototype.forEach.call(document.querySelectorAll('video'), function (v) {
        if (!v.paused || v._user || v._off || v._away || CALM || !(v.getAttribute('src') || v.querySelector('source'))) return;
        if (v.classList.contains('xs-v')) { if (!xsUser) xsPlay(v); return; }
        if (!v.closest('.ih-sl:not(.on)')) { var pr = v.play(); if (pr && pr.catch) pr.catch(function () {}); }
      });
    };
    document.addEventListener('touchend', kick, true); document.addEventListener('click', kick, true);
  }
  var filmSeen = window.IntersectionObserver ? new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { filmSeen.unobserve(e.target); vGo(e.target); } });
  }, { rootMargin: '100% 0px' }) : null;
  // Clips in a gliding row play only while they are in view (a row holds a dozen of them, counting the copies).
  var filmIn = window.IntersectionObserver ? new IntersectionObserver(function (es) {
    es.forEach(function (e) { var v = e.target; if (!v.isConnected) { filmIn.unobserve(v); return; } v._off = !e.isIntersecting; if (v._off) { if (v.getAttribute('src')) v.pause(); } else vGo(v); });
  }, { rootMargin: '0px 120px' }) : null;
  function films() {
    Array.prototype.forEach.call(app.querySelectorAll('.film video:not([data-held])'), function (v) {
      if (filmIn && v.closest('.gl')) { v._off = 1; filmIn.observe(v); return; }
      if (v.getAttribute('src')) vGo(v); else if (filmSeen) filmSeen.observe(v); else vGo(v);
    });
  }
  function filmsWake() {
    if (!app) return;
    Array.prototype.forEach.call(app.querySelectorAll('.film video[src]'), function (v) { if (document.hidden) v.pause(); else if (!v._off && !v.closest('.ih-sl:not(.on)')) vGo(v); });
  }
  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('.tk-p, .mq-p'); if (!t) return;
    var n = t.getAttribute('data-n') || 'the moving line', on = t.parentNode.classList.toggle('tk-off'); t.classList.toggle('off', on); t.setAttribute('aria-label', (on ? 'Play ' : 'Pause ') + n);
  });
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.film-p'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    var v = b.parentNode.querySelector('video'), stop = !v._user;
    if (stop) { v._user = 1; v.pause(); } else { v._user = 0; vGo(v); }
    b.classList.toggle('off', stop); b.setAttribute('aria-label', (stop ? 'Play ' : 'Pause ') + (b.getAttribute('data-n') || 'the footage'));
  });
  function pic(p, alt, extra) { return '<span class="pf' + (extra ? ' ' + extra : '') + '"><img class="pi" src="' + esc(img(p)) + '" alt="' + esc(alt) + '" loading="lazy" width="400" height="520"></span>'; }
  // A door card: the picture on its backdrop, the name under it, the code small beside it when it says something new.
  // Under the name: the finishes as small colour dots, and the door type (only what the catalogue says).
  function card(d) {
    var c = codeTag(d), k = findCat(d.category), fins = (Array.isArray(d.finishes) ? d.finishes : []).filter(Boolean);
    var meta = [d.type, fins.length > 1 ? fins.length + ' finishes' : fins[0]].filter(Boolean).map(esc).join(' · ');
    var dots = fins.slice(0, 4).map(function (f) { return swatch(f).replace('class="dot ', 'class="dot dot-s '); }).join('');
    return '<a class="card ' + toneOf(k) + '" href="' + u('/door/' + esc(d.id) + '/') + '" data-rv="c" data-type="' + esc(d.type || '') + '" data-glass="' + (d.glass && !/^(none|no)$/i.test(d.glass) ? 1 : 0) + '">' + pic(d.photo, d.name + (c ? ', ' + c : ''), grp(k) === 'doors' ? 'pf-door' : '') + (isNew(d) ? '<span class="tag">New</span>' : '') +
      '<span class="cd-t"><b>' + esc(d.name) + '</b>' + (c ? '<small>' + esc(c) + '</small>' : '') + '</span>' + (meta ? '<span class="cd-m">' + (dots ? '<span class="cd-d">' + dots + '</span>' : '') + meta + '</span>' : '') +
      (STOCK[d.stock] ? '<span class="cd-s">' + STOCK[d.stock] + '</span>' : '') + '<i class="cd-go" aria-hidden="true">' + ARR + '</i></a>';
  }
  // Mouldings as a calm profile row: the picture, the name, the sizes it is made in, and its finishes.
  function profRow(d) {
    var fins = (Array.isArray(d.finishes) ? d.finishes : []).filter(Boolean), sz = (d.sizes || []).filter(Boolean);
    return '<a class="card pr" href="' + u('/door/' + esc(d.id) + '/') + '" data-rv="c" data-type="' + esc(d.type || '') + '" data-glass="0">' + pic(d.photo, d.name + ', ' + d.code, 'pr-i') +
      '<span class="pr-t"><b>' + esc(d.name) + '</b><small>' + esc(d.code) + '</small>' + (d.description ? '<span class="pr-d">' + esc(String(d.description).replace(/\.\s[\s\S]*$/, '.')) + '</span>' : '') + '</span>' +
      '<span class="pr-z" aria-label="Sizes">' + (sz.length ? sz.map(function (x) { return '<i>' + esc(x.replace(/\s*mm$/, '')) + '</i>'; }).join('') + '<small>mm, width × thickness</small>' : '<small>Sizes on request</small>') + '</span>' +
      '<span class="pr-f">' + fins.map(function (f) { return '<span>' + swatch(f).replace('class="dot ', 'class="dot dot-s ') + esc(f) + '</span>'; }).join('') + '</span><i class="cd-go" aria-hidden="true">' + ARR + '</i></a>';
  }
  // One tile among the cards: a real RDA handle on its stage, linking to the hardware.
  function moodTile() {
    var h = (doors('pulls-600')[0] || doors('lever-sets')[0] || doors('pulls-400')[0]);
    return '<a class="card mtile mt-hw" href="' + u('/hardware/') + '" data-rv="c"><span class="mt-i">' + (h ? pic(h.photo, '', 'pf-job') : '') + '</span>' +
      '<span class="mt-t"><span class="pg-ey">In the hand</span><b>The part you touch every day.</b><span class="tl">See handles and locks <i>' + ARR + '</i></span></span></a>';
  }
  function grid(ds, empty) { return ds.length ? '<div class="grid">' + ds.map(card).join('') + '</div>' : '<p class="empty">' + (empty || 'Nothing here yet. Call us and we can tell you what we have.') + '</p>'; }
  function fig(g) {
    var d = findDoor(g.door);
    return '<figure data-rv="c"><a class="gf" href="' + esc(img(g.photo)) + '"><img src="' + esc(img(g.photo)) + '" alt="' + esc(g.caption) + '" loading="lazy" width="600" height="450">' + (g.render ? '<span class="rtag">Render</span>' : '') + '</a><figcaption>' +
      esc(g.caption) + (d ? ' <a href="' + u('/door/' + esc(d.id) + '/') + '">' + esc(d.name) + '</a>' : '') + (g.date ? ' <time>' + esc(g.date) + '</time>' : '') + '</figcaption></figure>';
  }
  function form(kind, extra, button) {
    return '<form class="form" data-kind="' + esc(kind) + '"><div class="two"><label>Your name<input name="name" required autocomplete="name" maxlength="200"></label><label>Phone<input name="phone" required autocomplete="tel" maxlength="60"></label></div>' +
      '<div class="two"><label>Email<input name="email" type="email" autocomplete="email" maxlength="200"></label><label>Suburb<input name="suburb" autocomplete="address-level2" maxlength="200"></label></div>' + (extra || '') +
      '<label>How did you hear about us? (optional)<select name="heard"><option value="">Choose one</option>' +
      ['Google search', 'Google Maps', 'A builder or a friend', 'Saw the warehouse or a delivery', 'Facebook or Instagram', 'I have ordered before', 'Other'].map(function (x) { return '<option>' + x + '</option>'; }).join('') + '</select></label>' +
      '<label>Message<textarea name="message" rows="5" maxlength="3000"></textarea></label><input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">' +
      '<p class="err" role="alert" hidden></p><button class="pill pk">' + esc(button || 'Send') + ' <i>' + ARR + '</i></button></form>';
  }
  function link(href, text) { return '<a class="tl" href="' + u(href) + '">' + esc(text) + ' <i>' + ARR + '</i></a>'; }

  // ── pages ────────────────────────────────────────────────────────────────────
  var P = {};
  // The copper tile on the opening photo: how buying works here, in a few words, and the list once it has items.
  function qtile(s) {
    var n = qget().reduce(function (a, x) { return a + (parseInt(x.qty, 10) || 1); }, 0);
    return n ? '<a class="qtile" href="' + u('/quote/') + '"><span class="qt-ey">Your quote list</span><b>' + n + ' item' + (n === 1 ? '' : 's') + ' on your list</b><span class="qt-p">Review it and send it when you are ready. We reply with prices.</span><span class="qt-go">Review and send <i>' + ARR + '</i></span></a>'
      : '<a class="qtile" href="' + u('/doors/') + '"><span class="qt-ey">Quote list, not a cart</span><b>Start a quote</b><span class="qt-p">Add doors as you browse, send us one list, and we reply with prices.</span><span class="qt-go">Start with the doors <i>' + ARR + '</i></span>' +
        (s.address ? '<span class="qtl-f">Warehouse: ' + esc(s.address.replace(/,.*/, '')) + ', Girraween</span>' : '') + '</a>';
  }
  // Shop by job: a range for each room, as a flat colour block holding one real door from it.
  // Shop by job: [range, label, block colour, door to show (else the range's first)].
  var JOBS = [['entrance', 'Front entry', 'merbau', 'rda-1l'], ['grooved', 'Hallways & bedrooms', 'sage', 'rda-int-minto'], ['laundry', 'Laundry & back doors', 'navy', 'rda-laundry-belrose'], ['barn', 'Sliding & barn', 'sand'], ['french', 'Patio & garden', 'cedar', 'rda-fr-french-8-lite']];
  function jobBlocks(max) {
    return JOBS.map(function (j) {
      var k = findCat(j[0]), ds = k ? doors(k.id) : []; if (!ds.length) return '';
      var d = (j[3] && ds.filter(function (x) { return x.id === j[3]; })[0]) || ds[0];
      return '<a class="jb jb-' + j[2] + '" href="' + u('/doors/' + k.id + '/') + '"><span class="jb-t"><b>' + esc(j[1]) + '</b><small>' + esc(k.name) + ' · ' + unit('doors', ds.length) + '</small></span>' + pic(d.photo, '', 'pf-job') + '<span class="pill pw">See the range <i>' + ARR + '</i></span></a>';
    }).filter(Boolean).slice(0, max || 9);
  }
  // The picture for a finish (and option), where the catalogue has one; and the stain drawn over the natural
  // picture for the few pairs where that looks true. Shared by the door page and the quote list.
  var LOOKS = { 'cedar-dark': 1, 'cedar-raw': 1, 'oak-white': 1 };
  function vphoto(d, fn, on) { var vp = d.variant_photos && typeof d.variant_photos === 'object' ? d.variant_photos : {}; return [fn + ' | ' + on, fn, on].map(function (k) { return typeof vp[k] === 'string' ? vp[k] : ''; }).filter(Boolean)[0] || ''; }
  function lookOf(d, fn, on) {
    var fins = (Array.isArray(d.finishes) ? d.finishes : []).filter(Boolean);
    if (!fins.length || !fn || fn === fins[0] || vphoto(d, fn, on)) return '';
    var b = fkey(fins[0]), k = fkey(fn); return LOOKS[b + '-' + k] ? 'lk-' + b + '-' + k : '';
  }
  // ── home ─────────────────────────────────────────────────────────────────────
  // The ranges as a shopper looks for them: each group links to its range, or to the doors page filtered to it.
  var RG = [['entrance', 'Entrance doors', ['premium', 'entrance', 'builder', 'feature', 'fibreglass']], ['cedar', 'Cedar doors', ['cedar']], ['glass', 'Glass & French doors', ['glass-lite', 'french']],
    ['interior', 'Interior doors', ['interior', 'grooved', 'solid-core', 'semi-solid', 'moda', 'brand']], ['barn', 'Barn doors', ['barn']], ['laundry', 'Laundry & back doors', ['laundry']],
    ['hardware', 'Hardware', null, '/hardware/'], ['timber', 'Timber & mouldings', null, '/mouldings/']];
  function rgList() {
    return RG.map(function (r) {
      var ks = (r[2] ? r[2].map(findCat) : cats(r[0])).filter(Boolean), ds = [];
      ks.forEach(function (k) { ds = ds.concat(doors(k.id)); }); if (!ds.length) return null;
      return { id: r[0], name: r[1], ks: ks, ds: ds, n: ds.length, href: r[3] ? u(r[3]) : ks.length === 1 ? u('/doors/' + ks[0].id + '/') : u('/doors/?g=' + r[0]),
        unit: r[0] === 'hardware' ? 'items' : r[0] === 'timber' ? 'profiles' : 'designs' };
    }).filter(Boolean);
  }
  // A plain descriptor, built only from catalogue fields: "Pivot entrance door, western red cedar",
  // "Pull handle, stainless steel, sold as a pair".
  // An Australian number the way people here write it: +61 412 634 322 -> 0412 634 322.
  function localTel(p) { p = String(p || '').trim(); return /^\+61\s*\d/.test(p) ? '0' + p.replace(/^\+61\s*/, '') : p; }
  function suburb(a) { var m = String(a || '').match(/([A-Za-z' ]+)\s+NSW/); return m ? m[1].trim().split(/\s+/).slice(-2).join(' ') : 'Girraween'; }
  function lc1(t) { t = String(t || '').trim(); return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase(); }
  function descr(d) {
    var k = findCat(d.category), g = grp(k), det = {}, out = [];
    (d.details || []).forEach(function (r) { if (r && r[0]) det[String(r[0]).toLowerCase()] = r[1]; });
    if (g === 'doors') {
      var r = RG.filter(function (x) { return x[2] && k && x[2].indexOf(k.id) > -1; })[0], noun = { entrance: 'entrance door', cedar: 'entrance door', glass: 'glass door', interior: 'internal door', barn: 'barn door', laundry: 'laundry door' }[r && r[0]] || 'door';
      out.push(d.type && /barn|sidelight/i.test(d.type) ? lc1(d.type) : lc1((d.type ? d.type + ' ' : '') + noun));
      if (det.timber) out.push(String(det.timber).toLowerCase());
      if (d.glass && !/^(none|no)$/i.test(d.glass)) out.push(String(d.glass).toLowerCase() + ' glass');
    } else {
      out.push(lc1(String(k ? k.name : d.type || '').replace(/\b(under\s+)?\d+\s*mm\b/gi, '').replace(/\s+/g, ' ').trim().replace(/s$/, '')));
      var f = (d.finishes || [])[0]; if (f) out.push(String(f).toLowerCase());
      if (/^sold as$/i.test(d.options_label || '') && /^pair$/i.test((d.options || [])[0] || '')) out.push('sold as a pair');
    }
    return out.filter(Boolean).join(', ');
  }
  // The short name for a big sign: "Madrid 1800 mm pull handle" becomes "Madrid 1800".
  function dname(d) { return String(d.name || '').replace(/\s*mm\s+pull handle$/i, '').replace(/\s+pull handle$/i, ''); }
  // Sideways rows glide by themselves in a seamless loop (the set is drawn twice) and can be dragged or swiped by
  // hand; they glide on again 3 seconds after you let go. They hold while the pointer or keyboard is on them, and a
  // small button stops them. No arrows, no scrollbar, no progress bar. "Reduce motion": a plain wrapped grid.
  function glideRow(items, cls, label, secs) {
    var dup = items.map(function (h) { return h.replace(/^<(\w+) /, '<$1 data-dup aria-hidden="true" ').replace(/<(a|button) /g, '<$1 tabindex="-1" ').replace(/ (id|aria-controls)="([^"]+)"/g, ' $1="$2-d"'); });
    return '<div class="gl ' + (cls || '') + (REDUCE ? ' gl-w' : '') + '" data-s="' + (secs || 50) + '" role="region" aria-label="' + esc(label) + '"><div class="gl-sc"><div class="gl-t">' + items.join('') + (REDUCE ? '' : dup.join('')) + '</div></div>' +
      (REDUCE ? '' : '<button type="button" class="gl-p" aria-label="Pause the moving row">' + PAUSE + PLAY + '</button>') + '</div>';
  }
  var GL = [], glRun = 0, glLast = 0;
  var glSeen = window.IntersectionObserver ? new IntersectionObserver(function (es) {
    es.forEach(function (e) { var g = e.target._g; if (!g) return; g.vis = e.isIntersecting ? 1 : 0; if (g.vis) g.set(); if (!e.target.isConnected) glSeen.unobserve(e.target); });
  }, { rootMargin: '80px 0px' }) : null;
  function now() { return window.performance ? performance.now() : Date.now(); }
  function glides() {
    GL = GL.filter(function (g) { return g.box.isConnected; });
    Array.prototype.forEach.call(app.querySelectorAll('.gl'), function (b) { if (!b._g) glideOn(b); });
  }
  function glMeasure(g) {
    g.box.classList.remove('gl-off'); var d = g.t.querySelector('[data-dup]'); g.W = d ? d.offsetLeft - g.t.firstElementChild.offsetLeft : 0;
    g.off = !g.W || g.W < g.sc.clientWidth + 40; g.box.classList.toggle('gl-off', g.off); if (g.off) { g.pos = 0; } g.set();
  }
  function glideOn(box) {
    var sc = box.querySelector('.gl-sc'), t = box.querySelector('.gl-t');
    var g = { box: box, sc: sc, t: t, pos: 0, W: 0, v: 0, hold: 0, user: 0, until: 0, drag: null, shown: null, vis: 1, dur: +box.getAttribute('data-s') || 50 };
    // A row off the screen keeps gliding (its place moves on), but is only drawn there once it is back in view.
    g.set = function () {
      if (g.W && !g.off) g.pos = ((g.pos % g.W) + g.W) % g.W; else g.pos = Math.max(0, Math.min(g.pos, t.scrollWidth - sc.clientWidth));
      if (!g.vis) return;
      // whole screen pixels: half-pixel steps make photos and text shimmer on phones
      var x = Math.round(g.pos * DPR) / DPR; if (x !== g.shown) { g.shown = x; t.style.transform = 'translate3d(' + (-x) + 'px,0,0)'; }
    };
    box._g = g; if (REDUCE) return;
    GL.push(g); glMeasure(g); if (glSeen) glSeen.observe(box);
    Array.prototype.forEach.call(t.querySelectorAll('img'), function (im) { if (!im.complete) im.addEventListener('load', function () { glMeasure(g); }, { once: true }); });
    box.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') g.hold = 1; });
    box.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') g.hold = 0; });
    // A card that takes the keyboard focus is brought into view (a transformed row cannot be scrolled back to it).
    box.addEventListener('focusin', function (e) {
      g.hold = 1; if (g.off || !t.contains(e.target)) return;
      var r = e.target.getBoundingClientRect(), b = sc.getBoundingClientRect();
      // (aimed at the card itself, not its copy: the place stays inside the first set, so the loop does not wrap it)
      if (r.left < b.left || r.right > b.right) { g.v = 0; g.vis = 1; g.pos = Math.max(0, r.left - t.getBoundingClientRect().left - Math.max(0, Math.min(40, (b.width - r.width) / 2))); g.set(); }
    });
    box.addEventListener('focusout', function (e) { if (!box.contains(e.relatedTarget)) g.hold = 0; });
    // Focus moving to a card off to the side scrolls the clipped row; hand that over to the glide.
    sc.addEventListener('scroll', function () { if (sc.scrollLeft) { g.pos += sc.scrollLeft; sc.scrollLeft = 0; g.set(); } });
    t.addEventListener('dragstart', function (e) { e.preventDefault(); });
    t.addEventListener('pointerdown', function (e) { if (e.button) return; g.v = 0; g.drag = { x: e.clientX, y: e.clientY, p: g.pos, lx: e.clientX, lt: now(), moved: 0, id: e.pointerId }; g.until = Infinity; });
    t.addEventListener('pointermove', function (e) {
      var d = g.drag; if (!d || e.pointerId !== d.id) return;
      var dx = e.clientX - d.x;
      if (!d.moved) { if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(e.clientY - d.y)) return; d.moved = 1; try { t.setPointerCapture(e.pointerId); } catch (er) {} box.classList.add('gl-drag'); }
      var tn = now(); if (tn > d.lt) { g.v = -(e.clientX - d.lx) / (tn - d.lt); d.lx = e.clientX; d.lt = tn; }
      g.pos = d.p - dx; g.set();
    });
    function up(e) {
      var d = g.drag; if (!d || e.pointerId !== d.id) return; g.drag = null; box.classList.remove('gl-drag');
      if (d.moved) { g.noclick = 1; setTimeout(function () { g.noclick = 0; }, 0); g.v = Math.max(-3, Math.min(3, g.v)); } else g.v = 0;
      g.until = now() + 3000;
    }
    t.addEventListener('pointerup', up); t.addEventListener('pointercancel', up);
    t.addEventListener('click', function (e) { if (g.noclick) { e.preventDefault(); e.stopPropagation(); g.noclick = 0; } }, true);
    t.addEventListener('wheel', function (e) { if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { e.preventDefault(); g.v = 0; g.pos += e.deltaX; g.set(); g.until = now() + 3000; } }, { passive: false });
    if (!glRun) { glRun = 1; glLast = 0; requestAnimationFrame(glLoop); }
  }
  function glLoop(ts) {
    var dt = glLast ? Math.min(50, ts - glLast) : 0; glLast = ts;
    GL = GL.filter(function (g) { return g.box.isConnected; });
    if (!GL.length) { glRun = 0; return; }
    GL.forEach(function (g) {
      if (g.drag || g.off) return;
      if (g.v) { g.pos += g.v * dt; g.v *= Math.pow(0.94, dt / 16); if (Math.abs(g.v) < 0.02) g.v = 0; g.set(); }
      else if (!g.hold && !g.user && !document.hidden && ts > g.until) { g.pos += g.W / g.dur * dt / 1000; g.set(); }
    });
    requestAnimationFrame(glLoop);
  }
  // Phones send a resize each time the address bar slides in or out mid-scroll: only a new width moves the rows.
  var glW = window.innerWidth;
  window.addEventListener('resize', function () { if (window.innerWidth === glW) return; glW = window.innerWidth; GL.forEach(glMeasure); });
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.gl-p'); if (!b) return;
    var g = b.parentNode._g; if (!g) return; g.user = !g.user;
    b.classList.toggle('off', g.user); b.setAttribute('aria-label', g.user ? 'Play the moving row' : 'Pause the moving row');
    // The row's button stops its clips too.
    Array.prototype.forEach.call(b.parentNode.querySelectorAll('.film video'), function (v) { v._user = g.user ? 1 : 0; if (g.user) v.pause(); else if (!v._off) vGo(v); });
  });

  // The warehouse, in a few lines: for the quote card's foot and the header's "Girraween" pill.
  function whBody(s) {
    return '<p>' + esc(s.address || '').replace(', ', '<br>') + '</p><p><a href="tel:' + esc(tel(s.phone)) + '">' + esc(s.phone) + '</a></p>' +
      '<p><a class="pill pk" href="' + esc(directions(s.company || '', s.address || '')) + '" target="_blank" rel="noopener">Get directions <i>' + ARR + '</i></a></p>';
  }
  var BAR = '<svg class="bar" viewBox="0 0 40 28" aria-hidden="true"><path d="M2 14h34M24 3l12 11-12 11" fill="none" stroke="currentColor" stroke-width="4.5" stroke-linecap="square"/></svg>';
  // Once the quote card has scrolled away, the header carries it as two pills (home page only).
  function hpills(s) {
    return '<span class="hpl"><a class="hp-q" href="' + u('/quote/') + '">Start a quote <i>' + ARR + '</i></a><details class="hp-w"><summary>' + esc(suburb(s.address)) + ' ' + CHEV + '</summary><div class="hp-wd">' + whBody(s) + '</div></details></span>';
  }
  // The close of every page: footage, and the rda letters cut out of a Paper plate so the film shows through them.
  function closing(s) {
    return '<section class="cl" data-bg="ink">' + slotFilm(s, 'closing', MEDIA.closing, 'cl-v') +
      '<svg class="cl-pl" viewBox="0 0 420 290" role="img" aria-label="rda, the Royal Doors Australia mark"><defs><mask id="cl-ko" maskUnits="userSpaceOnUse" x="0" y="0" width="420" height="290"><rect width="420" height="290" fill="#fff"/>' +
      '<g transform="translate(66 62) scale(2.62) translate(-28 -3.25)" fill="none" stroke="#000" stroke-width="8.5">' + RDA + '</g></mask></defs>' +
      '<path class="cl-sh" d="M408 12h12v278H12v-12h396z"/><rect class="cl-pt" width="408" height="278" mask="url(#cl-ko)"/></svg></section>';
  }
  // Hero slides: footage where there is a clip, a still otherwise; Bala's banner photo first when he has set one.
  // The order is his (Home page in the admin): his banner photo, the three footage slots and the story photo.
  var HERO_KEYS = ['photo', 'h1', 'story', 'h2', 'h3'];
  function heroSlides(s) {
    var by = {}, hp = mediaUrl(s.hero_photo), hh = mediaUrl(s.heritage_photo), fi = 0;
    if (hp) by.photo = { im: hp };
    if (hh) by.story = { im: hh, bw: 1, cap: s.years_in_trade ? s.years_in_trade + ' years in the trade' : 'Our story', href: '/about/' };
    MEDIA.hero.forEach(function (x) {
      if (x === 'heritage') return; fi++;
      var o = own(s, 'hero_' + fi), n = o ? o.v : vPick(typeof x === 'string' ? [x] : x);
      if (o && o.im) by['h' + fi] = { im: o.im, mine: 1 }; else if (n) by['h' + fi] = { v: n };
    });
    var order = (Array.isArray(s.hero_order) ? s.hero_order : []).filter(function (k, i, a) { return HERO_KEYS.indexOf(k) > -1 && a.indexOf(k) === i; });
    HERO_KEYS.forEach(function (k) { if (order.indexOf(k) < 0) order.push(k); });
    var sl = order.map(function (k) { return by[k]; }).filter(Boolean);
    if (!sl.length) sl.push({ im: u('/static/img/home/cedar5-3d.jpg') });
    return sl;
  }
  function heroMs(s) { var n = parseInt(s.hero_secs, 10); return (n >= 5 && n <= 12 ? n : 7) * 1000; }
  var heroT = 0, homeIO = [];
  // In-situ scenes: each hotspot is data (whole per cent across and down the picture, drawn by the hx-N / hy-N classes). A Blender scene is tagged "Visualisation".
  var SCENES = [
    { img: '/static/img/home/scene-cedar-entry.jpg', w: 1000, h: 1250, tag: 'Visualisation', alt: 'A cedar pivot entrance door in an off-form concrete entry, late sun, a 3D visualisation', spots: [{ door: 'rda-ent-cedar18', x: 47, y: 57 }] },
    { img: '/static/img/home/scene-barn-living.jpg', w: 1000, h: 1250, tag: 'Visualisation', alt: 'A timber barn door on its track in a living room, a 3D visualisation', spots: [{ door: 'rda-barn-bd-2p', x: 49, y: 58 }] },
    { img: '/static/img/home/scene-merbau-porch.jpg', w: 1000, h: 1250, tag: 'Visualisation', alt: 'A dark timber entrance door with glass panes on a brick porch, a 3D visualisation', spots: [{ door: 'rda-ent-hav6-solid-timber-finish-door', x: 45, y: 37 }, { door: 'rda-hw-milton-round', x: 55, y: 55 }] },
    { img: '/static/img/home/scene-white-hallway.jpg', w: 1000, h: 1250, tag: 'Visualisation', alt: 'A white interior door standing open in a hallway with oak floors, a 3D visualisation', spots: [{ door: 'rda-hume-ham10', x: 38, y: 36 }, { door: 'rda-hw-milton-round', x: 48, y: 51 }] }];
  function sceneSpot(p, i) {
    var d = p.door && findDoor(p.door), k = p.range && findCat(p.range), t, l, href;
    if (d) { t = d.name; l = descr(d); href = u('/door/' + esc(d.id) + '/'); } else if (k && doors(k.id).length) { t = k.name; l = unit(grp(k), doors(k.id).length).replace(/<[^>]+>/g, ''); href = u('/doors/' + k.id + '/'); } else return '';
    var cl = function (v) { return Math.max(0, Math.min(100, Math.round(+v || 0))); };
    return '<span class="hs hx-' + cl(p.x) + ' hy-' + cl(p.y) + (p.y > 55 ? ' hs-u' : '') + '"><button type="button" class="hs-d" aria-expanded="false" aria-controls="hs-' + i + '" aria-label="' + esc(t) + '"><i></i></button>' +
      '<a class="hs-c' + (p.x > 55 ? ' hs-l' : '') + '" id="hs-' + i + '" href="' + href + '"><b>' + esc(t) + '</b><span>' + esc(l) + '</span><i>' + ARR + '</i></a></span>';
  }
  // The product row's filters: only facets the catalogue really has.
  var HF = [['entrance', 'Entrance', function (d) { var k = findCat(d.category); return k && ['premium', 'entrance', 'builder', 'feature', 'fibreglass', 'cedar'].indexOf(k.id) > -1; }],
    ['interior', 'Interior', function (d) { var k = findCat(d.category); return k && ['interior', 'grooved', 'solid-core', 'semi-solid', 'moda', 'brand'].indexOf(k.id) > -1; }],
    ['glass', 'With glass', function (d) { return grp(findCat(d.category)) === 'doors' && d.glass && !/^(none|no)$/i.test(d.glass); }],
    ['cedar', 'Cedar', function (d) { return d.category === 'cedar'; }], ['barn', 'Barn', function (d) { return d.category === 'barn'; }]];
  var HROWS = {};
  // Eight doors for a facet, taken in turn from each of its ranges so the row shows variety.
  function facetDoors(test) {
    var by = {}, order = [], out = [];
    doors().forEach(function (d) { if (!d.photo || !test(d)) return; if (!by[d.category]) { by[d.category] = []; order.push(d.category); } by[d.category].push(d); });
    for (var i = 0; out.length < 8 && i < 40; i++) order.forEach(function (c) { if (out.length < 8 && by[c][i]) out.push(by[c][i]); });
    return out;
  }
  // Why builders order from us: true facts already on the site, each over a picture with a carpenter's-crayon mark
  // drawn on it by hand (it draws itself once, the first time the card comes on screen; "reduce motion": already drawn).
  var MK = {
    bench: ['M241 303C246 302 259 296 269 295C278 293 287 293 297 293C306 294 316 293 325 295C335 297 345 299 353 303C362 307 369 313 375 319C381 325 385 333 388 340C390 347 393 356 392 363C390 370 384 377 380 384C375 391 371 396 365 403C360 409 355 416 348 421C340 426 330 430 320 432C311 435 299 438 289 437C279 437 268 433 259 429C250 425 241 420 234 415C228 409 224 402 219 396C214 389 208 383 204 376C201 369 197 361 197 353C197 345 199 336 203 329C207 321 213 313 220 308C227 302 237 297 247 294C257 292 268 292 278 291C288 290 303 289 308 288'],
    saw: ['M74 323C79 321 93 315 105 312C116 309 129 307 141 306C154 305 169 305 181 307C194 309 206 313 216 318C226 322 235 328 241 335C246 341 246 348 248 355C250 362 254 368 255 374C256 381 257 389 255 395C252 402 246 409 238 415C231 421 222 428 210 431C199 435 184 435 171 436C157 437 144 438 132 437C120 436 108 433 96 430C85 427 73 425 62 421C52 417 40 413 33 407C25 401 20 394 17 387C13 380 11 372 13 365C15 358 21 351 27 345C33 339 40 332 49 327C58 322 69 318 80 315C91 311 104 309 116 307C129 305 150 302 156 301'],
    shav: ['M120 394C126 393 142 389 155 387C168 385 183 383 196 384C209 384 223 387 235 389C247 391 259 393 269 396C279 399 288 402 296 406C303 410 310 414 316 418C322 422 330 427 331 432C332 437 328 442 324 447C320 452 314 457 305 460C296 464 282 467 271 469C259 471 247 473 234 474C222 476 209 477 196 478C183 479 168 479 154 478C141 477 127 475 116 472C104 469 93 465 84 461C76 457 70 452 66 447C62 442 61 437 62 432C64 427 68 422 73 418C77 413 83 409 89 404C96 400 102 394 113 391C123 388 139 386 153 384C167 382 189 381 196 380'],
    door: ['M128 352C128 341 128 308 129 286C130 265 133 243 133 221C133 199 130 177 130 155C129 133 130 111 130 90C131 68 127 36 132 24C137 12 151 20 162 19C172 19 184 22 195 22C206 23 217 23 228 23C240 23 257 13 262 24C267 35 259 68 258 90C258 111 260 133 259 155C259 177 257 199 257 221C258 243 262 265 262 286C263 308 258 341 261 352C264 363 277 354 280 354',
      'M239 193C240 193 244 190 246 191C248 191 250 193 252 195C253 197 253 200 253 202C252 205 250 207 248 208C246 209 243 209 241 208C239 208 236 206 235 204C234 202 234 198 235 196C236 194 240 192 241 191'],
    lever: ['M212 334C216 333 228 328 236 327C245 326 254 326 263 327C271 327 280 329 287 330C295 332 303 334 310 336C318 339 327 341 333 345C339 348 345 353 347 358C350 363 350 369 349 374C348 379 345 384 340 389C336 393 330 397 324 400C318 404 312 406 305 409C298 412 291 415 283 417C275 419 265 421 256 421C247 421 237 419 229 418C220 416 211 413 204 410C198 406 195 401 191 396C188 391 185 387 183 382C181 377 181 373 180 368C180 363 178 357 180 352C182 347 188 342 194 337C200 333 208 329 217 327C225 325 236 324 245 324C254 323 268 326 272 326'],
    grain: ['M76 208C81 205 96 196 108 192C120 188 133 184 146 181C159 179 173 179 187 177C200 176 214 172 228 172C243 172 258 173 272 175C287 178 302 181 313 186C324 191 333 199 340 205C346 212 351 220 354 227C357 235 358 242 357 249C357 257 353 264 349 271C346 278 344 286 338 292C331 299 322 305 312 311C301 316 289 322 276 326C263 330 248 334 233 334C218 335 201 333 187 331C172 329 159 325 146 322C133 318 120 314 109 309C99 304 89 298 81 292C73 286 66 279 59 272C53 264 44 256 43 248C41 240 46 232 51 224C56 216 65 209 75 202C84 196 98 191 110 187C122 182 142 177 149 175'],
    pin: ['M201 402C193 388 178 367 168 349C160 335 154 322 155 308C156 292 166 279 179 272C192 265 209 264 222 270C236 276 246 290 247 305C248 321 240 336 231 351C222 366 210 385 203 398C202 401 199 404 197 407',
      'M201 296C208 295 214 300 215 307C216 314 211 320 204 321C197 322 190 318 189 311C188 304 193 297 201 296C203 296 206 297 208 299',
      'M168 414C178 418 192 420 205 420C218 420 230 418 238 414'],
    tick: ['M268 300C271 303 278 311 284 318C290 324 296 340 302 338C308 336 314 317 321 304C328 292 338 276 344 264C351 252 360 240 362 235']
  };
  function mark(k) {
    return '<svg class="wy-k" viewBox="0 0 400 500" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' + MK[k].map(function (d) {
      return '<path class="wy-k1" pathLength="1" d="' + d + '"/><path class="wy-k2" pathLength="1" transform="translate(3 2)" d="' + d + '"/>';
    }).join('') + '</svg>';
  }
  // Bala can retitle a card, point it at another page, switch it off or give it his own photo (Home page in the
  // admin); the small tag on the picture stays one of these.
  var WHY_TAGS = ['Made to order', 'Warranty', 'Trade', 'Timber', 'Buy direct'];
  function whyCards(s) {
    var P0 = function (n) { return MF[n + '-phone.jpg'] ? u('/static/video/' + n + '-phone.jpg') : ''; };
    var ts = (C.timbers || []).length;
    var gr = !!P0('people/timber-grain-macro');
    // [id, tag, title, page, page label, picture, mark, alt, label on a still that is not stock]
    var l = [['made', 'Made to order', 'Made to your size and timber', '/delivery/', 'Delivery & lead times', P0('people/joiner-planing-bench'), 'bench', 'A joiner planing timber at a bench'],
      s.warranty_years ? ['warranty', 'Warranty', s.warranty_years + '-year warranty', '/terms/', 'Terms & warranty', u('/static/img/home/cedar5-door.jpg'), 'tick', 'Cedar 5 door, front view', 'Visualisation'] : null,
      ['trade', 'Trade', 'Trade enquiries welcome', '/trade-account/', 'Trade', P0('people/workshop-panel-saw'), 'saw', 'A joiner cutting a timber panel in a workshop'],
      ts ? ['timber', 'Timber', ts + ' timbers', '/timbers/', 'Timber species', gr ? P0('people/timber-grain-macro') : P0('people/joiner-plough-plane-detail'), gr ? 'grain' : 'shav', gr ? 'Timber grain, close up' : 'Timber shavings under a plough plane'] : null,
      ['where', 'Buy direct', 'Where to buy', '/where-to-buy/', 'Girraween, and resellers', P0('people/timber-warehouse-stacks'), 'pin', 'Stacks of timber door blanks in a warehouse']];
    var cf = {}; (Array.isArray(s.why) ? s.why : []).forEach(function (c) { if (c && typeof c.id === 'string') cf[c.id] = c; });
    return l.filter(Boolean).map(function (x) {
      var c = cf[x[0]] || {}; if (c.on === false) return '';
      var o = own(s, 'why_' + x[0]), mine = !!(o && o.im), src = mine ? o.im : x[5]; if (!src) return '';
      var tag = WHY_TAGS.indexOf(c.tag) > -1 ? c.tag : x[1], title = txt(c.title, 40) || x[2], pl = pageLink(c.link), href = pl ? pl[0] : x[3], small = pl ? pl[1] : x[4];
      var still = mine || !x[8];
      return '<a class="wy-c" href="' + u(href) + '"><span class="wy-f' + (still ? '' : ' wy-v') + '"><img src="' + esc(src) + '" alt="' + esc(mine ? '' : x[7]) + '" loading="lazy" width="' + (still ? 720 : 326) + '" height="' + (still ? 900 : 635) + '">' + mark(x[6]) +
        '<span class="wy-g">' + esc(tag) + '</span><span class="mood">' + (mine ? 'Our photo' : still ? 'Mood footage' : esc(x[8])) + '</span></span><b class="wy-t"><span>' + nums(esc(title)) + '</span><i>' + ARR + '</i></b><small>' + esc(small) + '</small></a>';
    }).filter(Boolean);
  }
  // Help and services: the customer-service pages, each in a line of the site's own words.
  var IC = {
    truck: '<path d="M4 12h22v18H4zM26 17h8l5 7v6H26"/><circle cx="11" cy="32" r="3.5"/><circle cx="31" cy="32" r="3.5"/>',
    trade: '<path d="M6 34V14h28v20zM15 14V9h10v5M6 22h28M18 20v5h4v-5"/>',
    pin: '<path d="M20 37s-11-11-11-20a11 11 0 0 1 22 0c0 9-11 20-11 20z"/><circle cx="20" cy="17" r="4"/>',
    tick: '<path d="M20 4 7 9v10c0 8 6 14 13 17 7-3 13-9 13-17V9z"/><path d="m14 20 4.5 4.5L27 16"/>',
    grain: '<rect x="6" y="6" width="28" height="28"/><path d="M6 14c6 0 8-4 14-4s8 4 14 4M6 22c7 0 7 5 14 5s7-5 14-5M15 6c0 6 4 10 4 16s-3 8-3 12"/>',
    talk: '<path d="M6 8h28v19H17l-7 6v-6H6z"/><path d="M12 15h16M12 20h10"/>'
  };
  function helpCards(s) {
    var rs = (Array.isArray(s.resellers) ? s.resellers : []).filter(function (r) { return r && r.name; }), ts = (C.timbers || []).length, dl = plist(s.delivery);
    return [['truck', 'Delivery & lead times', dl[0] || 'Talk to us about delivery or pick-up from our Girraween warehouse.', '/delivery/'],
      ['trade', 'Trade enquiries', 'Ask us about trade pricing and ordering.', '/trade-account/'],
      ['pin', 'Where to buy', 'Buy direct from our Girraween warehouse' + (rs.length ? ', or from ' + rs.length + ' resellers in Sydney.' : '.'), '/where-to-buy/'],
      ['tick', 'Terms & warranty', s.warranty_years ? 'Doors carry a ' + s.warranty_years + '-year warranty against manufacturing defects.' : 'Prices are quoted on request.', '/terms/'],
      ts ? ['grain', 'Timber species', 'Our doors are made in ' + ts + ' timbers. Ask to see a sample.', '/timbers/'] : null,
      ['talk', 'Contact us', 'Visit the warehouse in Girraween, call, or send us a message.', '/contact/']].filter(Boolean).map(function (x) {
      return '<a class="hl-c" href="' + u(x[3]) + '"><svg class="hl-i" viewBox="0 0 40 40" width="44" height="44" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">' + IC[x[0]] + '</g></svg>' +
        '<b>' + esc(x[1]) + '</b><span>' + esc(x[2]) + '</span><i class="hl-go" aria-hidden="true">' + ARR + '</i></a>';
    });
  }
  // A scene in a gliding row (when there is more than one): the picture at its own shape, its hotspots on top.
  function sceneCard(sc, n) {
    return '<div class="sx-c"><div class="sx-l"><img src="' + esc(img(sc.img)) + '" alt="' + esc(sc.alt) + '" loading="lazy" width="' + sc.w + '" height="' + sc.h + '">' + sc.spots.map(function (p, i) { return sceneSpot(p, n + '-' + i); }).join('') + '</div><span class="sn-tag">' + esc(sc.tag) + '</span></div>';
  }
  // The home page's sections, in their first order; Bala can switch each off and move it (Home page in the admin).
  var HOME_SECS = ['range', 'some', 'mto', 'jobs', 'why', 'floor', 'scene', 'panels', 'reel', 'help', 'band'];
  function homeOrder(s) {
    var seen = {}, out = [];
    (Array.isArray(s.home_layout) ? s.home_layout : []).forEach(function (x) { if (x && HOME_SECS.indexOf(x.id) > -1 && !seen[x.id]) { seen[x.id] = 1; out.push({ id: x.id, on: x.on !== false }); } });
    HOME_SECS.forEach(function (id, i) { if (!seen[id]) out.splice(Math.min(i, out.length), 0, { id: id, on: id !== 'range' }); }); // the big range row is off until he turns it on: Shop by job lists the ranges
    return out;
  }
  // His heading (h) and line (k) for a section; empty means the site's own words.
  function hcopy(s, id) { var c = s.home_copy && typeof s.home_copy === 'object' && s.home_copy[id] || {}; return { h: txt(c.h, 40), k: txt(c.k, 140) }; }
  // The scenes with his choices: which door each dot opens, or his own picture (then without dots: they were placed on the render).
  function scenes(s) {
    var ids = Array.isArray(s.scene_spots) ? s.scene_spots : [], n = 0, o = own(s, 'scene');
    return SCENES.map(function (sc, si) {
      var spots = sc.spots.map(function (p) { var id = ids[n++], d = typeof id === 'string' && id && findDoor(id); return d ? { door: d.id, x: p.x, y: p.y } : p; });
      if (si === 0 && o && o.im) return { img: o.im, mine: 1, w: 1000, h: 1250, tag: 'Our photo', alt: '', spots: [] };
      return { img: sc.img, w: sc.w, h: sc.h, tag: sc.tag, alt: sc.alt, spots: spots };
    });
  }
  function hcard(d) { return card(d).replace(' data-rv="c"', '').replace('<span class="tag">New</span>', '').replace('class="card ', 'class="card hcd '); }
  P.home = function () {
    var s = S(), all = doors(), H = u('/static/img/home/');
    // 1. The opening: full-width footage slides, the quote card, and the sign.
    var sl = heroSlides(s), first = 1;
    var slides = sl.map(function (x, i) {
      var m = x.v ? film(x.v, 'ih-f', 1, first ? !(first = 0) : 'held') : '<img class="ih-i' + (x.bw ? ' ih-bw' : '') + '" src="' + esc(x.im) + '" alt=""' + (i ? ' loading="lazy"' : ' fetchpriority="high"') + '>';
      return '<div class="ih-sl' + (i ? '' : ' on') + '" aria-hidden="' + (i ? 'true' : 'false') + '">' + m + (x.cap ? '<a class="ih-cap" href="' + u(x.href) + '"' + (i ? ' tabindex="-1"' : '') + '>' + esc(x.cap) + ' <i>' + ARR + '</i></a>' : '') + '</div>';
    }).join('');
    var hc = hcopy(s, 'hero'), title = hc.h ? esc(hc.h) : s.hero_title && s.hero_title !== 'Entrance Doors' ? esc(s.hero_title) : 'Made for<br>your job.';
    var ihk = hc.k ? esc(hc.k) : 'Timber doors · ' + esc(suburb(s.address)) + ', Sydney';
    var qn = qget().reduce(function (a, x) { return a + (parseInt(x.qty, 10) || 1); }, 0);
    var cta = '<div class="ih-c"><a class="ih-q" href="' + u('/quote/') + '"><span class="k">' + (qn ? 'Your quote list' : 'Quote list, not a cart') + '</span><b>' + (qn ? 'Review and send' : 'Start a quote') + BAR + '</b>' +
      '<span class="d">' + (qn ? '<span class="num">' + qn + '</span> item' + (qn === 1 ? '' : 's') + ' on your list. Send it when you are ready; we reply with prices.' : 'Add doors as you browse. Send one list. We reply with prices.') + '</span></a>' +
      '<details class="ih-w"><summary>Warehouse: ' + esc(suburb(s.address)) + ' ' + CHEV + '</summary><div class="ih-wd">' + whBody(s) + '</div></details></div>';
    var hero = '<div class="ihw"><section class="ih" data-bg="paper" aria-label="Royal Doors Australia">' + '<i class="lt lt-t" aria-hidden="true"></i><div class="ih-s">' + slides + '</div><span class="ih-sh" aria-hidden="true"></span>' +
      '<div class="ih-l"><p class="ih-k" aria-hidden="true">' + ihk + '</p><h1><span class="sr">' + ihk + ': </span>' + BAR + title + '</h1></div>' + cta +
      (sl.length > 1 || !CALM ? '<div class="ih-ctl">' + (sl.length > 1 ? '<span class="ih-ds">' + sl.map(function (x, i) { return '<button type="button" class="ih-dt' + (i ? '' : ' on') + '" aria-label="Show slide ' + (i + 1) + ' of ' + sl.length + '"' + (i ? '' : ' aria-current="true"') + '></button>'; }).join('') + '</span>' : '') +
        (REDUCE && CALM ? '' : '<button type="button" class="ih-p" aria-label="Pause the slides and footage">' + PAUSE + PLAY + '</button>') + '</div>' : '') + '</section>' + HINGES + '</div>';

    // 2. Shop by range: a flat colour tile for each group, gliding sideways.
    var used = {}, rg = rgList(), rc = hcopy(s, 'range');
    var tiles = rg.map(function (g) {
      var d = g.ks[0] && grp(g.ks[0]) === 'doors' ? repDoor(g.ds, used) : (g.id === 'hardware' ? (doors('pulls-600')[0] || g.ds[0]) : g.ds[0]);
      return '<a class="rgt rgt-' + g.id + '" href="' + esc(g.href) + '"><b>' + esc(g.name) + '</b><span class="rgt-n"><span class="num">' + g.n + '</span> ' + g.unit + '</span>' + pic(d && d.photo, '', 'pf-job rgt-i') + '<i class="rgt-go" aria-hidden="true">' + ARR + '</i></a>';
    });
    var range = '<section class="hz hz-r" data-bg="paper"><div class="wx hz-h"><h2>' + (rc.h ? esc(rc.h) : 'Shop by range.') + ' <span>' + (rc.k ? nums(esc(rc.k)) : '<span class="num">' + all.length + '</span> listings, doors to hardware.') + '</span></h2></div>' + glideRow(tiles, 'gl-rg', 'Shop by range', 46) + '</section>';

    // 3. Some of our doors: pill filters from real facets, the row cross-fading between them.
    HROWS = {}; var pills = HF.filter(function (f) { var l = facetDoors(f[2]); if (l.length >= 3) HROWS[f[0]] = l.map(hcard); return HROWS[f[0]]; });
    // Bala's own picks (Business details, Home page), when he has chosen at least three: shown first.
    var picks = (Array.isArray(s.home_doors) ? s.home_doors : []).slice(0, 12).map(function (id) { var d = findDoor(String(id)); return d && d.photo ? d : null; }).filter(Boolean);
    if (picks.length >= 3) { HROWS.picks = picks.map(hcard); pills.unshift(['picks', 'Our picks']); }
    var some = pills.length ? '<section class="hz hz-p" data-bg="paper"><div class="wx hz-h"><h2>' + esc(hcopy(s, 'some').h || 'Some of our doors.') + '</h2><div class="pt-r" role="group" aria-label="Show doors">' +
      pills.map(function (f, i) { return '<button type="button" class="pt" data-f="' + f[0] + '" aria-pressed="' + (i ? 'false' : 'true') + '">' + f[1] + '</button>'; }).join('') + '</div></div>' +
      '<div class="pt-w">' + glideRow(HROWS[pills[0][0]], 'gl-pd', 'Some of our doors', 56) + '</div><p class="wx hz-a"><a class="pill pc" href="' + u('/doors/') + '">See all the doors <i>' + ARR + '</i></a></p></section>' : '';

    // 4. A slow sign on an orange band, then Shop by job on Kraft.
    var mw = txt(hcopy(s, 'mto').h, 24), tn = (C.timbers || []).map(function (t) { return t && t.name; }).filter(Boolean).slice(0, 10),
      mq = mw || !tn.length ? '<span>' + esc(mw || 'Made to order') + ' · </span>'.repeat(3) : tn.map(function (n) { return '<span>' + esc(n) + ' · </span>'; }).join('');
    var jobs = jobBlocks(4), jc = hcopy(s, 'jobs'), rgOn = homeOrder(s).some(function (x) { return x.id === 'range' && x.on; });
    var mqH = '<div class="mq"><div class="mq-t" aria-hidden="true">' + mq + mq + '</div>' + (REDUCE ? '' : '<button type="button" class="mq-p" data-n="the moving sign" aria-label="Pause the moving sign">' + PAUSE + PLAY + '</button>') + '</div>';
    var jobsH = jobs.length ? '<div class="wx kr-b"><div class="kr-h"><h2>' + esc(jc.h || 'Shop by job.') + '</h2><p>' + esc(jc.k || 'Start with the room you\u2019re working on.') + ' Every door is made to order in your choice of timber and size' + (s.lead_time ? ', ' + esc(s.lead_time) + ' from your purchase order.' : '.') + '</p></div><div class="kr-j">' + jobs.join('') + '</div>' +
      (rgOn ? '' : '<nav class="kr-r" aria-label="Every range"><p>Or go straight to a range</p><div class="kr-l">' + rgList().map(function (g) { return '<a class="pill" href="' + esc(g.href) + '">' + esc(g.name) + ' <span class="num">' + g.n + '</span></a>'; }).join('') + '</div></nav>') + '</div>' : '';

    // 5. Why builders order from us: a gliding row of true facts, each with a hand-drawn mark.
    var wy = whyCards(s);
    var why = wy.length ? '<section class="hz wy" data-bg="kraft"><div class="wx hz-h"><h2>' + esc(hcopy(s, 'why').h || 'Why builders order from us.') + '</h2></div>' + glideRow(wy, 'gl-wy', 'Why builders order from us', 44) +
      '<svg class="wy-defs" aria-hidden="true" focusable="false"><filter id="wy-cr" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="1.6" numOctaves="2" seed="4"/><feDisplacementMap in="SourceGraphic" scale="3"/></filter></svg></section>' : '';

    // 6. See them in place: scenes with hotspots on the doors in them. One scene sits beside an orange panel; more
    // than one glide by in a row.
    var scene, scs = scenes(s), snc = hcopy(s, 'scene');
    if (scs.length > 1 && scs.length < 4) scene = '<section class="sn sn-n sn-' + scs.length + '" data-bg="kraft"><a class="sn-o" href="' + u('/doors/') + '"><h2>' + (snc.h ? esc(snc.h) : 'See them<br>in place.') + '</h2><p>' + esc(snc.k || 'Tap a dot for the door. Every one is made in your size, in your timber.') + '</p><i class="sn-go" aria-hidden="true">' + BAR + '</i></a>' +
      scs.map(function (sc, si) { return '<div class="sn-s"><div class="sn-l"><img src="' + esc(sc.mine ? sc.img : img(sc.img)) + '" alt="' + esc(sc.alt) + '" loading="lazy" width="' + sc.w + '" height="' + sc.h + '"' + (sc.mine ? ' class="sn-own"' : '') + '>' + sc.spots.map(function (p, i) { return sceneSpot(p, si + '-' + i); }).join('') + '</div><span class="sn-tag">' + esc(sc.tag) + '</span></div>'; }).join('') + '</section>';
    else if (scs.length > 1) scene = '<section class="hz sx" data-bg="kraft"><div class="wx hz-h"><h2>' + esc(snc.h || 'See them in place.') + ' <span>' + esc(snc.k || 'Tap a dot for the door.') + '</span></h2></div>' + glideRow(scs.map(sceneCard), 'gl-sx', 'See them in place', 70) + '</section>';
    else {
      var sc0 = scs[0], spots = sc0.spots.map(sceneSpot).join('');
      scene = '<section class="sn" data-bg="kraft"><a class="sn-o" href="' + u('/doors/') + '"><h2>' + (snc.h ? esc(snc.h) : 'See them<br>in place.') + '</h2><p>' + esc(snc.k || (spots ? 'Tap a dot for the door. Every one is made in your size, in your timber.' : 'Every door is made in your size, in your timber.')) + '</p><i class="sn-go" aria-hidden="true">' + BAR + '</i></a>' +
        '<div class="sn-s"><div class="sn-l"><img src="' + esc(sc0.mine ? sc0.img : img(sc0.img)) + '" alt="' + esc(sc0.alt) + '" loading="lazy" width="' + sc0.w + '" height="' + sc0.h + '"' + (sc0.mine ? ' class="sn-own"' : '') + '>' + spots + '</div><span class="sn-tag">' + esc(sc0.tag) + '</span></div></section>';
    }

    // 7. Two products, each half colour and half moving picture: Cedar 5 on Navy, the Madrid 1800 pull on Red Oxide.
    // The two featured items are chosen in the admin (Business details, Home page); Cedar 5 and the Madrid 1800 by default.
    var pick = function (id) { return id ? findDoor(String(id)) : null; };
    var c5 = pick(s.feature_1) || findDoor('rda-ent-5cedar'), md = pick(s.feature_2) || findDoor('rda-hw-madrid-pull-1800');
    var still = function (d) { return d ? '<img class="sp2-hw" src="' + esc(img(d.photo)) + '" alt="' + esc(d.name) + '" loading="lazy" width="500" height="650">' : ''; };
    var panel = function (d, cls, slot, still, word) {
      if (!d) return '';
      var k = findCat(d.category), n = slot ? vPick(MEDIA[slot]) : '';
      var media = n ? film(n, 'sp-f') : still;
      return '<section class="sp2 ' + cls + '" data-bg="oxide"><div class="sp2-t"><p class="k">' + nums(esc(k ? k.name : '')) + '</p><h2>' + nums(esc(dname(d))) + '</h2><p class="ds">' + esc(descr(d)) + '</p>' +
        '<a class="op" href="' + u('/door/' + esc(d.id) + '/') + '">' + word + ' <i>' + ARR + '</i></a></div><div class="sp2-m' + (n ? '' : ' sp2-st') + '">' + media + '</div></section>';
    };
    var c5d = c5 && c5.id === 'rda-ent-5cedar', mdd = md && md.id === 'rda-hw-madrid-pull-1800';
    var word = function (d) { var k = d && findCat(d.category); return k && grp(k) === 'hardware' ? 'See the handle' : k && grp(k) === 'timber' ? 'See the profile' : 'See the door'; };
    var splits = panel(c5, 'sp2-navy', c5d ? 'cedar5' : '', c5d ? '<img class="sp2-door" src="' + H + 'cedar5-door.jpg" alt="Cedar 5, front view" loading="lazy" width="326" height="635"><span class="sp2-fl" aria-hidden="true"></span>' : still(c5), word(c5)) +
      panel(md, 'sp2-oxide sp2-rev', mdd ? 'madrid' : '', still(md), word(md));

    // 7b. Timber at work: one big footage tile and two beside it, each a way into a page, words on a white plate.
    var flc = hcopy(s, 'floor');
    var FLT = [['Delivery & lead times', 'Pick-up or delivery.', '/delivery/'], ['All the doors', 'Find your door.', '/doors/'], ['Timber species', 'See the timbers.', '/timbers/']];
    var fl = MEDIA.floor.map(function (n, i) { return vHas(n) ? [n].concat(FLT[i]) : null; }).filter(Boolean);
    var floor = fl.length === 3 ? '<section class="fl" data-bg="paper"><div class="wx hz-h"><h2>' + esc(flc.h || 'Timber at work.') + '</h2></div><div class="wx fl-g">' +
      fl.map(function (x, i) { return '<div class="fl-c fl-c' + (i + 1) + '"><a class="fl-a" href="' + u(x[3]) + '">' + film(x[0], 'fl-v', 1) + '<span class="fl-b"><small>' + esc(x[1]) + '</small><b>' + nums(esc(x[2])) + '</b><i aria-hidden="true">' + ARR + '</i></span></a>' + filmBtn('fl-v') + '</div>'; }).join('') + '</div></section>' : '';
    // 7c. Cut, planed, sanded: tall clips gliding sideways on Ink, a few words under each.
    var rlc = hcopy(s, 'reel'), rl = MEDIA.reel.filter(vHas).map(function (n) { return '<figure class="rl-c">' + film(n, 'rl-v', 1) + '<figcaption>' + esc(REELCAP[n] || '') + '</figcaption></figure>'; });
    var reel = rl.length >= 3 ? '<section class="hz rl" data-bg="ink"><div class="wx hz-h"><h2>' + esc(rlc.h || 'Cut, planed, sanded.') + '</h2></div>' + glideRow(rl, 'gl-rl', 'Timber being worked, in short clips', 64) + '</section>' : '';

    // 8. Help and services, then a dark band with the lead time just above the closing film.
    var help = '<section class="hz hl" data-bg="paper"><div class="wx hz-h"><h2>' + esc(hcopy(s, 'help').h || 'Help and services.') + '</h2><a class="pill hl-all" href="' + u('/contact/') + '">See all <i>' + ARR + '</i></a></div>' + glideRow(helpCards(s), 'gl-hl', 'Help and services', 52) + '</section>';
    var bf = slotFilm(s, 'band', MEDIA.band, 'ib-v');
    var band = s.lead_time ? '<section class="ib' + (bf ? ' ib-f' : '') + '" data-bg="ink">' + bf + '<div class="wx ib-in"><p>' + esc(txt(hcopy(s, 'band').h, 30) || 'Made to order:') + ' <span>' + esc(s.lead_time) + ' from your purchase order.</span></p><a class="pill ib-p" href="' + u('/delivery/') + '">Delivery &amp; lead times <i>' + ARR + '</i></a></div></section>' : '';

    // The sections in Bala's order (Home page in the admin); the opening stays first, the closing film and footer last.
    var secs = { range: range, some: some, why: why, floor: floor, scene: scene, panels: splits, reel: reel, help: help, band: band }, on = homeOrder(s).filter(function (x) { return x.on; }).map(function (x) { return x.id; });
    var body = on.map(function (id, i) {
      if (id === 'mto') return on[i + 1] === 'jobs' && jobsH ? '<section class="kr" data-bg="kraft">' + mqH + jobsH + '</section>' : '<section class="kr kr-m" data-bg="kraft">' + mqH + '</section>';
      if (id === 'jobs') return on[i - 1] === 'mto' || !jobsH ? '' : '<section class="kr" data-bg="kraft">' + jobsH + '</section>';
      return secs[id] || '';
    }).join('');
    frame('', hero + body, null, null, 'full');
    homeMotion();
  };
  // The home page's moving parts: slides, the header pills, the page colour as you scroll.
  function homeMotion() {
    homeIO.forEach(function (o) { o.disconnect(); }); homeIO = [];
    var h = app.querySelector('.ih'), de = document.documentElement; if (!h) return;
    var sl = h.querySelectorAll('.ih-sl'), dt = h.querySelectorAll('.ih-dt'), at = 0, el = 0, hms = heroMs(S());
    // A later slide's clip loads only when it is about to show: 2.5 s before its turn, or when its dot is pressed.
    var wake = function (i) { var v = sl[i] && sl[i].querySelector('video[data-held]'); if (v) { v.removeAttribute('data-held'); if (h._user) { v._user = 1; vPoster(v); } else vGo(v); } };
    h._go = function (i) {
      at = (i + sl.length) % sl.length; el = 0; wake(at);
      for (var j = 0; j < sl.length; j++) {
        var on = j === at; sl[j].classList.toggle('on', on); sl[j].setAttribute('aria-hidden', on ? 'false' : 'true');
        var sv = sl[j].querySelector('video[src]'); // a slide's clip stops 0.9 s after it has faded out, and goes on when it is back
        if (sv) { if (on) vGo(sv); else setTimeout(function (v, k) { return function () { if (k !== at) v.pause(); }; }(sv, j), 900); }
        var c = sl[j].querySelector('.ih-cap'); if (c) { if (on) c.removeAttribute('tabindex'); else c.setAttribute('tabindex', '-1'); }
        if (dt[j]) { dt[j].classList.toggle('on', on); if (on) dt[j].setAttribute('aria-current', 'true'); else dt[j].removeAttribute('aria-current'); }
      }
    };
    clearInterval(heroT);
    if (sl.length > 1 && !REDUCE) heroT = setInterval(function () {
      if (!h.isConnected) { clearInterval(heroT); return; }
      if (h._user || document.hidden || h.matches(':focus-within')) return;
      el += 500; if (el === hms - 2500) wake((at + 1) % sl.length); if (el >= hms) h._go(at + 1);
    }, 500);
    if (!window.IntersectionObserver) return;
    var wy = app.querySelector('.wy');
    if (wy && !REDUCE) {
      wy.classList.add('wy-a');
      var o3 = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); o3.unobserve(e.target); } }); }, { threshold: 0.6 });
      Array.prototype.forEach.call(wy.querySelectorAll('.wy-f'), function (x) { o3.observe(x); }); homeIO.push(o3);
    }
    var cta = h.querySelector('.ih-c');
    var o1 = new IntersectionObserver(function (es) { es.forEach(function (e) { de.classList.toggle('hq-on', !e.isIntersecting && e.boundingClientRect.top < 0); }); });
    o1.observe(cta); homeIO.push(o1);
    if (!REDUCE) {
      de.classList.remove('cs-paper', 'cs-kraft', 'cs-oxide', 'cs-ink'); de.classList.add('cs-on'); var cur = ''; // a colour left from an earlier visit never sticks
      var o2 = new IntersectionObserver(function (es) {
        es.forEach(function (e) { if (!e.isIntersecting) return; var c = e.target.getAttribute('data-bg'); if (c === cur) return; if (cur) de.classList.remove('cs-' + cur); cur = c; de.classList.add('cs-' + c); });
      }, { rootMargin: '-50% 0px -50% 0px' });
      Array.prototype.forEach.call(app.querySelectorAll('[data-bg]'), function (x) { o2.observe(x); }); homeIO.push(o2);
    }
  }
  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('.ih-dt, .ih-p, .pt, .hs-d'), h = app.querySelector('.ih');
    if (!t) { var op = document.querySelectorAll('.hs.on, details.ih-w[open], details.hp-w[open]'); for (var i = 0; i < op.length; i++) if (!op[i].contains(e.target)) { if (op[i].tagName === 'DETAILS') op[i].open = false; else hsSet(op[i], 0); } return; }
    if (t.classList.contains('ih-dt')) { var dts = h.querySelectorAll('.ih-dt'); h._go(Array.prototype.indexOf.call(dts, t)); return; }
    if (t.classList.contains('ih-p')) {
      h._user = !h._user; t.classList.toggle('off', h._user); t.setAttribute('aria-label', (h._user ? 'Play' : 'Pause') + ' the slides and footage');
      Array.prototype.forEach.call(h.querySelectorAll('video:not([data-held])'), function (v) { v._user = h._user ? 1 : 0; if (h._user) v.pause(); else if (!v.closest('.ih-sl:not(.on)')) vGo(v); });
      return;
    }
    if (t.classList.contains('hs-d')) { var hs = t.parentNode, was = hs.classList.contains('on'); Array.prototype.forEach.call(app.querySelectorAll('.hs.on'), function (x) { hsSet(x, 0); }); hsSet(hs, !was); return; }
    // Pill filters: the row fades out, changes, and fades back in (at once for "reduce motion").
    var f = t.getAttribute('data-f'), w = app.querySelector('.pt-w'); if (!HROWS[f] || !w || t.getAttribute('aria-pressed') === 'true') return;
    Array.prototype.forEach.call(t.parentNode.children, function (b) { b.setAttribute('aria-pressed', b === t ? 'true' : 'false'); });
    var swap = function () { w.innerHTML = glideRow(HROWS[f], 'gl-pd', 'Some of our doors', 56); glides(); var ims = w.querySelectorAll('img.pi'); for (var i = 0; i < ims.length; i++) if (ims[i].complete) tone(ims[i]); w.classList.remove('fo'); };
    if (REDUCE) swap(); else { w.classList.add('fo'); setTimeout(swap, 200); }
  });
  function hsSet(hs, on) {
    hs.classList.toggle('on', !!on); var b = hs.querySelector('.hs-d'); if (b) b.setAttribute('aria-expanded', on ? 'true' : 'false');
    var g = hs.closest('.gl'); if (g && g._g) g._g.until = on ? Infinity : now() + 3000; // a scene in a gliding row holds still while its card is open
    // An open card is nudged to stay inside the picture on narrow screens (and off its own dot when it has to move sideways).
    hsPos(hs, on);
  }
  function hsPos(hs, on) {
    var b = hs.querySelector('.hs-d'), c = hs.querySelector('.hs-c'), s = hs.closest('.sn-s') || hs.closest('.sn-l'); if (!c || !s || !b) return;
    c.style.translate = ''; if (!on) return;
    var a = c.getBoundingClientRect(), r = s.getBoundingClientRect(), d = b.getBoundingClientRect(), m = 12;
    // The opening animation still has the card a few pixels up; measure where it will come to rest.
    var tf = getComputedStyle(c).transform, oy = tf && tf !== 'none' && window.DOMMatrixReadOnly ? new DOMMatrixReadOnly(tf).m42 : 0;
    if (oy) a = { left: a.left, right: a.right, top: a.top - oy, bottom: a.bottom - oy };
    var dx = Math.max(r.left + m - a.left, Math.min(0, r.right - m - a.right)), dy = 0;
    if (dx && a.left + dx < d.right && a.right + dx > d.left) dy = hs.classList.contains('hs-u') ? d.top - 6 - a.bottom : d.bottom + 6 - a.top;
    dy = Math.max(r.top + m - a.top, Math.min(dy, r.bottom - m - a.bottom));
    if (dx || dy) c.style.translate = Math.round(dx) + 'px ' + Math.round(dy) + 'px';
  }
  // A card shown by mouse hover gets the same nudge as a tapped one, so it never runs off its picture.
  document.addEventListener('mouseover', function (e) { var hs = e.target.closest && e.target.closest('.hs'); if (hs && !hs.classList.contains('on') && !hs.contains(e.relatedTarget)) hsPos(hs, 1); });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var o = document.querySelector('.hs.on'); if (o) { hsSet(o, 0); o.querySelector('.hs-d').focus(); }
    var ad = document.getElementById('ads'); if (ad && ad._close) ad._close();
    var w = document.querySelector('details.ih-w[open], details.hp-w[open]'); if (w) { w.open = false; w.querySelector('summary').focus(); }
  });
  // A range card: the first design's picture, the range name and how many designs it has.
  // The door that shows a range best: glass, a colour, or the busiest groove pattern, and never a design another
  // range on the same page already shows (the internal ranges share their groove designs).
  function repDoor(ds, used) {
    var best = ds[0], bs = -1e9;
    ds.forEach(function (x, i) {
      if (!x.photo) return;
      var f = (Array.isArray(x.finishes) ? x.finishes : [])[0] || '', t = String(x.description || ''), key = String(x.id).split('-').slice(2).join('-') || x.id;
      var sc = (x.glass && !/^none$/i.test(x.glass) ? 3 : 0) + (f ? (/white|primed|paint/i.test(f) ? 0 : 2) : (/primed/i.test(t) ? 0 : 1)) +
        Math.min(2.5, (t.match(/cross|grid|band|four|pairs?|fields?|frame|panel/gi) || []).length * .5) - (used[x.photo] || used[key] ? 10 : 0) - i * .001;
      if (sc > bs) { bs = sc; best = x; }
    });
    if (best) { used[best.photo] = 1; used[String(best.id).split('-').slice(2).join('-')] = 1; }
    return best;
  }
  // How the three internal cores differ, drawn as a door's cross-section.
  var CORE = { grooved: ['Hollow core', 'h'], 'semi-solid': ['Semi-solid core', 'm'], 'solid-core': ['Solid core', 's'], laundry: ['Solid core, external grade', 's'] };
  function coreTag(id) {
    var c = CORE[id]; if (!c) return '';
    return '<span class="core core-' + c[1] + '"><svg viewBox="0 0 40 12" aria-hidden="true"><rect x=".75" y=".75" width="38.5" height="10.5" rx="1"/><path d="' + (c[1] === 'h' ? 'M8 1v10M16 1v10M24 1v10M32 1v10' : c[1] === 'm' ? 'M4 3h32v6H4z' : 'M2 2h36v8H2z') + '"/></svg>' + c[0] + '</span>';
  }
  function rangeGrid(g, only) {
    var used = {};
    return '<div class="grid cats">' + cats(g).filter(function (k) { return !only || only.indexOf(k.id) > -1; }).map(function (k) { var ds = doors(k.id), rp = g === 'doors' ? repDoor(ds, used) : ds[0]; return '<a class="card cat ' + toneOf(k) + '" href="' + u('/doors/' + esc(k.id) + '/') + '" data-rv="c" data-k="' + esc(k.id) + '">' + pic(rp && rp.photo, '', g === 'doors' ? 'pf-door' : /^pulls-\d+$/.test(k.id) ? 'pf-pl pl-' + k.id.slice(6) : '') +
      '<span class="cd-t"><b>' + esc(k.name) + '</b><small>' + unit(g, ds.length) + '</small>' + (g === 'doors' ? coreTag(k.id) : '') + '</span><i class="cd-go" aria-hidden="true">' + ARR + '</i></a>'; }).map(function (x, i) { return i < 2 ? x.replace(' loading="lazy"', i ? '' : ' fetchpriority="high"') : x; }).join('') + '</div>'; // the first row loads at once
  }
  // Hardware, grouped by what it is, each group on its own tone band. Pulls, plates and levers are drawn on the same
  // door face (2040 mm tall) and centred on one hand-height line, so their sizes compare at a glance.
  function cavity(v) { // v: '' plain, 'sl' shadow line, 'ar' architrave, the three kinds in the range
    return '<svg class="cav" viewBox="0 0 200 260" aria-hidden="true"><path class="cv-w" d="M14 30h172v206H14z"/>' + (v === 'ar' ? '<path class="cv-r" d="M50 236V36h104v200"/>' : '') +
      '<path class="cv-p" d="M22 44h78v192"/><path class="cv-t" d="M22 44h156"/><rect class="cv-d" x="62" y="50" width="76" height="186" rx="1.5"/>' + (v === 'sl' ? '<path class="cv-s" d="M142 50v186"/>' : '') +
      '<path class="cv-h" d="M128 132v18"/><path class="cv-a" d="M96 98H76m0 0 7-6m-7 6 7 6"/><path class="cv-f" d="M4 236h192"/></svg>';
  }
  var HWG = [['pulls', 'Pull handles', /^pulls-\d+$/], ['plates', 'Plate pulls', /^plate-pulls$/], ['levers', 'Lever sets', /^lever-sets$/], ['hinges', 'Hinges', /^hinges$/], ['cavity', 'Cavity sliders', /^cavity-sliders$/]];
  function hwTile(k, ds, cls) {
    var face = /^pulls-\d+$/.test(k.id) ? 'pf-pl pl-' + k.id.slice(6) : k.id === 'plate-pulls' ? 'pf-pl pl-plate' : k.id === 'lever-sets' ? 'pf-pl pl-lever' : '';
    var media = k.id === 'cavity-sliders' ? '<span class="pf pf-draw">' + cavity('') + '</span>' : pic(ds[0] && ds[0].photo, '', face);
    // Short pulls stay at the band's one scale, with a close-up beside them so they read at tile size.
    var len = +(k.id.match(/^pulls-(\d+)$/) || [])[1];
    if (len && len <= 600 && ds[0]) media = media.replace(/<\/span>$/, '<span class="pf-zi" aria-hidden="true"><img src="' + esc(img(ds[0].photo)) + '" alt="" loading="lazy" width="400" height="520"></span></span>');
    return '<a class="card cat ' + toneOf(k) + (cls || '') + '" href="' + u('/doors/' + esc(k.id) + '/') + '" data-rv="c">' + media +
      '<span class="cd-t"><b>' + esc(k.name) + '</b><small>' + unit('hardware', ds.length) + '</small></span><i class="cd-go" aria-hidden="true">' + ARR + '</i></a>';
  }
  function hwGroups() {
    var ks = cats('hardware');
    return '<div class="hgs">' + HWG.map(function (gp) {
      var mine = ks.filter(function (k) { return gp[2].test(k.id) && doors(k.id).length; }); if (!mine.length) return '';
      var n = 0; mine.forEach(function (k) { n += doors(k.id).length; });
      var tiles = mine.map(function (k) { return hwTile(k, doors(k.id)); }), all1 = '';
      // A group with one range: four of its items, all the same kind of picture, and a link to the whole range
      // (the drawn sliders stay drawn, not flat renders). Each item page shows it on a door.
      if (mine.length === 1) {
        tiles = doors(mine[0].id).slice(0, 4).map(function (x) {
          var c2 = card(x).replace(' data-rv="c"', ''); if (mine[0].id !== 'cavity-sliders') return c2;
          return c2.replace(/<span class="pf[^"]*"><img[^>]*><\/span>/, '<span class="pf pf-draw">' + cavity(/shadow/.test(x.id) ? 'sl' : /architrave/.test(x.name) ? 'ar' : '') + '</span>');
        });
        all1 = '<a class="tl hg-a" href="' + u('/doors/' + esc(mine[0].id) + '/') + '">See all ' + n + ' <i>' + ARR + '</i></a>';
      }
      var note = gp[0] === 'pulls' ? mine.length + ' lengths, drawn on one door face at one scale' : '';
      return '<section class="hg ' + toneOf(mine[0]) + '" id="hw-' + gp[0] + '" data-rv><div class="hg-h"><h2>' + gp[1] + '</h2><p>' + unit('hardware', n) + (note ? ' <i></i> ' + note : '') + '</p>' + all1 + '</div><div class="grid cats hg-g">' + tiles.join('') + '</div></section>';
    }).join('') + '</div>';
  }
  // The other two groups, as two quiet tiles at the foot of a group page.
  function otherGroups(g) {
    var t = { doors: ['Doors', 'Entrance, internal, barn and laundry doors.'], hardware: ['Hardware', 'Pull handles, locks, hinges and cavity sliders.'], timber: ['Timber', 'Architraves, skirting and mouldings.'] };
    var tiles = GROUPS.filter(function (x) { return x[0] !== g && cats(x[0]).length; }).map(function (x) {
      var n = 0, ph = ''; cats(x[0]).forEach(function (k) { var ds = doors(k.id); n += ds.length; if (!ph && ds[0]) ph = ds[0].photo; });
      return '<a class="og" href="' + u(x[2]) + '" data-rv="c"><span class="og-t"><span class="pg-ey">' + unit(x[0], n) + '</span><b>' + t[x[0]][0] + '</b><span class="og-p">' + t[x[0]][1] + '</span><span class="tl">See the range <i>' + ARR + '</i></span></span>' + pic(ph, '') + '</a>';
    });
    return tiles.length ? '<section class="pg-sec"><h2 class="pg-h2">Finish the job.</h2><div class="ogs">' + tiles.join('') + '</div></section>' : '';
  }
  // Underlined text tabs: each filters the tiles under it in place, and the address keeps the choice (?g= or ?r=).
  function tabsNav(label, key, tabs, cur) {
    return '<nav class="tabs" aria-label="' + esc(label) + '">' + tabs.map(function (t) {
      return '<a href="' + esc(t.href) + '" data-tab="' + esc(t.id) + '" data-tk="' + key + '"' + (t.id === cur ? ' aria-current="true"' : '') + '>' + esc(t.name) + ' <small class="num">' + t.n + '</small></a>';
    }).join('') + '</nav>';
  }
  // The doors index: tabs for Entrance, Interior and Specialty, a featured door for each, and the range tiles.
  var DTABS = [['entry', 'Entrance', ['premium', 'entrance', 'builder', 'feature', 'fibreglass', 'cedar']], ['interior', 'Interior', ['interior', 'grooved', 'solid-core', 'semi-solid', 'moda', 'brand']], ['specialty', 'Specialty', ['glass-lite', 'french', 'barn', 'laundry']]];
  function tabCats(id) { var t = DTABS.filter(function (x) { return x[0] === id; })[0] || RG.filter(function (x) { return x[0] === id && x[2]; })[0]; return t ? t[2] : null; }
  function doorsIndex(title, h) {
    var used = {}, gq = new URLSearchParams(location.search).get('g') || '', n0 = 0;
    cats('doors').forEach(function (k) { n0 += doors(k.id).length; });
    var tabs = [{ id: '', name: 'All ranges', n: n0, href: u('/doors/') }].concat(DTABS.map(function (t) {
      var n = 0; t[2].forEach(function (id) { n += doors(id).length; }); return { id: t[0], name: t[1], n: n, href: u('/doors/?g=' + t[0]), cats: t[2] };
    }).filter(function (t) { return t.n; }));
    var feat = function (t) {
      var ds = []; (t.cats || cats('doors').map(function (k) { return k.id; })).forEach(function (id) { ds = ds.concat(doors(id)); });
      var d = (!t.id && findDoor('rda-ent-5cedar')) || repDoor(ds.filter(function (x) { return !used[x.id]; }), {}); if (!d) return ''; used[d.id] = 1;
      var k = findCat(d.category) || {};
      return '<section class="ftd ' + toneOf(k) + '" data-ft="' + esc(t.id) + '" hidden>' +
        '<a class="ftd-i" href="' + u('/door/' + esc(d.id) + '/') + '" tabindex="-1" aria-hidden="true">' + pic(d.photo, '', 'pf-door') + '</a>' +
        '<div class="ftd-t"><p class="pg-ey">Featured · ' + esc(k.name || '') + '</p><h2>' + esc(d.name) + '</h2><p class="ftd-d">' + esc(descr(d)) + '</p>' +
        (d.description ? '<p>' + esc(String(d.description).replace(/\.\s[\s\S]*$/, '.')) + '</p>' : '') + '<p class="pills"><a class="pill pk" href="' + u('/door/' + esc(d.id) + '/') + '">See the ' + esc(d.name) + ' <i>' + ARR + '</i></a></p></div></section>';
    };
    var curTab = DTABS.some(function (x) { return x[0] === gq; }) ? gq : '';
    var rgOnly = !curTab && gq && tabCats(gq) ? RG.filter(function (r) { return r[0] === gq; })[0] : null;
    var body = h + tabsNav('Door ranges', 'g', tabs, rgOnly ? null : curTab) + (rgOnly ? '<p class="pg-f">Showing ' + esc(rgOnly[1].toLowerCase()) + ' <a class="tl" href="' + u('/doors/') + '" data-tab="" data-tk="g">Show every range <i>' + ARR + '</i></a></p>' : '') +
      tabs.map(feat).join('') + rangeGrid('doors') + otherGroups('doors');
    frame(title, body, [[title]], null, false);
    tabApply('g', gq);
  }
  // Show the tiles (and featured door) for a tab; hide the rest.
  function tabApply(key, id) {
    var only = key === 'g' ? tabCats(id) : null;
    Array.prototype.forEach.call(app.querySelectorAll('.tabs a[data-tk="' + key + '"]'), function (a) { if (a.getAttribute('data-tab') === id) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
    if (key === 'g') {
      Array.prototype.forEach.call(app.querySelectorAll('.cats .card[data-k]'), function (c) { c.hidden = !!only && only.indexOf(c.getAttribute('data-k')) < 0; });
      var fs = app.querySelectorAll('.ftd'), any = 0; Array.prototype.forEach.call(fs, function (x) { var on = x.getAttribute('data-ft') === id; x.hidden = !on; any = any || on; });
      if (!any && fs[0] && !id) fs[0].hidden = false;
    } else Array.prototype.forEach.call(app.querySelectorAll('.gal figure[data-k]'), function (f) { f.hidden = !!id && f.getAttribute('data-k') !== id; });
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[data-tk]'); if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault(); e.stopPropagation();
    var key = a.getAttribute('data-tk'), id = a.getAttribute('data-tab');
    var q = new URLSearchParams(location.search); if (id) q.set(key, id); else q.delete(key);
    history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : ''));
    var pf = app.querySelector('.pg-f'); if (pf) pf.remove();
    tabApply(key, id);
  });
  function groupPage(g, title, lead) {
    var n = 0, ks = cats(g); ks.forEach(function (k) { n += doors(k.id).length; });
    var h = head('The range', esc(title), lead, '<p class="pg-n">' + ks.length + ' ranges <i></i> ' + unit(g, n) + '</p>');
    if (g === 'doors') return doorsIndex(title, h);
    frame(title, h + (g === 'hardware' ? hwGroups() : rangeGrid(g)) + otherGroups(g), [[title]], null, false);
  }
  P.doors = function () { groupPage('doors', 'Doors', 'Entrance, internal and brand-name doors, made to order in your choice of finish and size. Choose a range to see the designs.'); };
  P.mouldings = function () { groupPage('timber', 'Timber', 'Architraves, skirting and mouldings. Standard profiles, and profiles made to order to match period and modern homes.'); };
  P.hardware = function () { groupPage('hardware', 'Hardware', 'Pull handles, lever sets, hinges and cavity slider kits to finish your doors. Ask us about hardware when you order.'); };
  function uniq(a) { return a.filter(function (x, i) { return x && a.indexOf(x) === i; }); }
  function orList(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' or ' + a[a.length - 1].toLowerCase(); }
  P.category = function (id) {
    var k = findCat(id); if (!k) return P.notfound();
    var s = S(), g = grp(k), gt = gtop(g), ds = doors(id), tn = toneOf(k);
    var types = uniq(ds.map(function (d) { return d.type || ''; })), glass = ds.filter(function (d) { return d.glass && !/^(none|no)$/i.test(d.glass); }).length;
    var fins = uniq([].concat.apply([], ds.map(function (d) { return Array.isArray(d.finishes) ? d.finishes : []; })));
    // The facts under the title, all read from the catalogue.
    var facts = [unit(g, ds.length).replace(/<[^>]+>/g, ''), types.length ? orList(types) : '', g === 'doors' ? (glass === ds.length ? 'All with glass' : glass ? 'With or without glass' : 'Solid, no glass') : '',
      g !== 'doors' && fins.length > 1 ? fins.length + ' finishes' : '', g === 'doors' && s.lead_time ? s.lead_time + ' lead time' : ''].filter(Boolean);
    var pick = ds.length > 2 ? [ds[0], ds[Math.floor(ds.length / 2)], ds[ds.length - 1]] : ds;
    var band = '<section class="band ' + tn + ' band-' + g + (g === 'doors' && pick.length ? ' band-fl' : '') + '"><div class="wx band-in"><div class="band-t"><!--crumbs--><p class="pg-ey"><a href="' + u(gt[2]) + '">' + gt[1] + '</a></p><h1>' + esc(k.name) + '</h1>' +
      (k.intro ? '<p class="pg-l">' + esc(k.intro) + '</p>' : '') + '<ul class="band-f">' + facts.map(function (f) { return '<li>' + nums(esc(f)) + '</li>'; }).join('') + '</ul></div>' +
      (g === 'timber' ? '' : '<div class="band-d" aria-hidden="true">' + pick.map(function (d) { return pic(d.photo, '', 'pf-band'); }).join('') + '</div>') + '</div></section>';
    // Filters, only where the range really differs: by type, and by glass.
    var fl = [];
    if (types.length > 1) types.forEach(function (t) { fl.push(['type', t, t]); });
    if (g === 'doors' && glass && glass < ds.length) fl.push(['glass', '1', 'With glass'], ['glass', '0', 'No glass']);
    var filt = fl.length ? '<div class="flt" role="group" aria-label="Show"><button type="button" class="chip on" data-f="" aria-pressed="true">All ' + ds.length + '</button>' + fl.map(function (f) { return '<button type="button" class="chip" data-f="' + f[0] + ':' + esc(f[1]) + '" aria-pressed="false">' + esc(f[2]) + '</button>'; }).join('') + '<span class="flt-n" aria-live="polite"></span></div>' : '';
    var cards = ds.map(card); if (g === 'doors' && ds.length >= 8) cards.splice(5, 0, moodTile());
    if (g === 'timber' && ds.length) cards = ds.map(profRow);
    frame(k.name, '<!--chips-->' + filt + (ds.length ? '<div class="' + (g === 'timber' ? 'grid prs' : 'grid') + '">' + cards.join('') + '</div>' : grid(ds)), [[gt[1], gt[2]], [k.name]], id, undefined, band);
    var box = app.querySelector('.flt'); if (!box) return;
    box.addEventListener('click', function (e) {
      var b = e.target.closest('[data-f]'); if (!b) return;
      var f = b.getAttribute('data-f').split(':'), n = 0, list = app.querySelectorAll('.grid .card:not(.mtile)');
      Array.prototype.forEach.call(box.querySelectorAll('[data-f]'), function (x) { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
      Array.prototype.forEach.call(list, function (c) { var ok = !f[0] || c.getAttribute('data-' + f[0]) === f.slice(1).join(':'); c.classList.toggle('off', !ok); if (ok) n++; });
      var mt = app.querySelector('.mtile'); if (mt) mt.classList.toggle('off', !!f[0]);
      box.querySelector('.flt-n').textContent = f[0] ? 'Showing ' + n + ' of ' + list.length : '';
    });
  };

  // Finish swatches: a small colour chip guessed from the finish's name (a hint, not a sample), or the timber's own photo.
  var SW = [[/timber and|with timber/i, 'mix'], [/brass|marigold/i, 'brass'], [/copper/i, 'copper'], [/gun ?metal|charcoal|graphite/i, 'grey'], [/black/i, 'black'], [/stainless|chrome|silver|nickel|steel/i, 'steel'],
    [/white|primed|paint/i, 'white'], [/raw/i, 'raw'], [/stained|walnut|dark/i, 'dark'], [/oak/i, 'oak'], [/cedar|natural|oil/i, 'cedar'], [/timber/i, 'timber']];
  function swatch(name, photo) {
    if (photo) return '<span class="dot dot-img"><img src="' + esc(img(photo)) + '" alt="" loading="lazy" width="28" height="28"></span>';
    for (var i = 0; i < SW.length; i++) if (SW[i][0].test(name)) return '<span class="dot dot-' + SW[i][1] + '"></span>';
    return '<span class="dot dot-none"></span>';
  }
  // A set of choices drawn as buttons (radio buttons underneath, so the keyboard and the form work as before).
  function choice(name, label, note, items) {
    return '<fieldset class="ch"><legend>' + esc(label) + (note ? ' <small>' + esc(note) + '</small>' : '') + '</legend><div class="ch-o">' +
      items.map(function (it, i) { return '<label class="ch-b' + (it[2] ? ' ch-sw' : '') + '"><input type="radio" name="' + name + '" value="' + esc(it[0]) + '"' + (i ? '' : ' checked') + '><i class="ch-r"></i>' + (it[2] || '') + '<span>' + esc(it[1]) + '</span></label>'; }).join('') + '</div></fieldset>';
  }
  var PLUS = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  var MINUS = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M5 12h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  var CHECK = '<svg class="ck" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  // Finish names to a tone pair for the stage wall, the chip ring, the focus ring and the browser bar.
  var FK = [[/not sure/i, 'none'], [/with timber|timber and/i, 'mix'], [/brass|marigold/i, 'brass'], [/copper/i, 'copper'], [/gun ?metal|charcoal|graphite/i, 'grey'], [/black/i, 'black'],
    [/stainless|chrome|silver|nickel|steel/i, 'steel'], [/raw|white oak|white meranti|alder/i, 'raw'], [/merbau|walnut|stained|dark/i, 'dark'], [/oak/i, 'oak'], [/cedar|red meranti|natural|oil/i, 'cedar'],
    [/white|primed|paint/i, 'white'], [/./, 'timber']];
  var FXH = { none: '#A0522D', raw: '#a8875a', dark: '#5e3823', oak: '#a67c48', cedar: '#b5673c', mix: '#8f6a45', brass: '#9c7430', copper: '#A0522D', grey: '#4b4d50', black: '#2c2826', steel: '#6d7176', white: '#7d7268', timber: '#9f6a3d' };
  function fkey(name) { for (var i = 0; i < FK.length; i++) if (FK[i][0].test(name || '')) return FK[i][1]; return 'none'; }
  var STAGES = ['Door only', 'With a person', 'In a wall'];
  P.door = function (id) {
    var d = findDoor(id); if (!d) return P.notfound();
    var s = S(), k = findCat(d.category) || { id: '', name: '' }, g = grp(k), hw = g !== 'doors', noun = hw ? 'item' : 'door';
    var tims = (C.timbers || []).filter(function (t) { return !(d.timbers || []).length || d.timbers.indexOf(t.id) > -1; });
    var sizes = d.sizes || [], c = codeTag(d);
    var fins = (Array.isArray(d.finishes) ? d.finishes : []).filter(Boolean), opts = (Array.isArray(d.options) ? d.options : []).filter(Boolean);
    var optSel = opts.length ? choice('option', d.options_label || 'Option', '', opts.map(function (t) { return [t, t]; })) : '';
    var sizeSel = sizes.length ? choice('size', 'Size', hw ? '' : 'height × width × thickness', sizes.map(function (x) { return [x, x]; }).concat([hw ? ['Other: tell us in the quote', 'Other'] : ['Custom size: tell us in the quote', 'Custom size']]))
      : hw ? '' : '<label class="ch-in"><span>Your opening <small>made to your size</small></span><input name="size" placeholder="My opening is … × … mm (height × width)" autocomplete="off"></label>';
    // Finishes as small door tiles: the catalogue's own picture in that finish where there is one, else the door
    // tinted towards the finish as a guide. The chosen finish is named above them.
    var ftile = function (t, i) {
      var own = vphoto(d, t, ''), ph = own || d.photo;
      if (hw && !own) return swatch(t);
      return '<span class="ftl' + (!own && i && fkey(t) !== fkey(fins[0]) ? ' tn fk-' + fkey(t) : '') + '"><img src="' + esc(img(ph)) + '" alt="" loading="lazy" width="60" height="78"></span>';
    };
    var timSel = fins.length ? choice('timber', 'Finish', '', fins.map(function (t, i) { return [t, t, ftile(t, i)]; })).replace('<fieldset class="ch">', '<fieldset class="ch ch-ft">').replace('<legend>Finish', '<legend>Finish: <b class="ch-v">' + esc(fins[0]) + '</b>')
      : hw ? '' : choice('timber', 'Timber', '', tims.map(function (t) { return [t.name, t.name, swatch(t.name, t.photo)]; }).concat([['Not sure yet', 'Not sure yet', '<span class="dot dot-none"></span>']]));
    // Specifications: each fact once. The lead time lives here and nowhere else on the page.
    var rows = [['Code', esc(d.code)], ['Range', '<a href="' + u('/doors/' + esc(k.id) + '/') + '">' + esc(k.name) + '</a>']];
    if (d.type) rows.push(['Type', esc(d.type)]);
    if (!hw) rows.push(['Glass', esc(d.glass || 'None')]);
    if (fins.length || !hw) rows.push(fins.length ? ['Finishes', fins.map(esc).join('<br>')] : ['Timbers', esc(tims.map(function (t) { return t.name; }).join(', '))]);
    if (opts.length) rows.push([esc(d.options_label || 'Options'), opts.map(esc).join('<br>')]);
    rows.push(['Sizes', sizes.map(esc).join('<br>') || (hw ? 'Ask us' : 'Made to your size: ask us')]);
    if (!hw && s.lead_time) rows.push(['Lead time', esc(s.lead_time) + ' from your purchase order']);
    if (!hw) rows.push(['Warranty', esc((s.warranty_years || '1') + ' year') + ', against manufacturing defects']);
    (Array.isArray(d.details) ? d.details : []).forEach(function (x) { if (Array.isArray(x) && x[0]) rows.push([esc(x[0]), esc(x[1])]); });
    if (d.photo_note) rows.push(['Picture', /^illustration$/i.test(d.photo_note) ? 'Illustration of the design' : esc(d.photo_note)]);
    var pics = [d.photo].concat(Array.isArray(d.photos) ? d.photos : []).filter(Boolean);
    var work = (C.gallery || []).filter(function (x) { return x.door === d.id; });
    var all = doors(d.category), at = all.indexOf(d), rel = all.slice(at + 1).concat(all.slice(0, Math.max(0, at))).slice(0, 12);
    var arrows = function (sc) { return '<div class="arw"><button class="sc-b" data-sc="' + sc + '" data-dir="-1" aria-label="Scroll back" disabled>' + ARL + '</button><button class="sc-b" data-sc="' + sc + '" data-dir="1" aria-label="Scroll on">' + ARR + '</button></div>'; };
    var hgt = function (v) { var m = String(v || '').match(/^\s*(\d{4})\s*[×x]/); return m ? +m[1] : 0; };
    var hasH = !hw && sizes.some(hgt);
    // The stage: a wall and a floor in the finish's tone, the door standing on the floor line.
    // Hardware that goes on a door face (pulls, plate pulls, levers) can also be shown on a 2040 mm door, at hand height.
    // The door's views, as a thumbnail column beside the stage: the front, with a person, in a wall, a close-up, each
    // finish that has its own picture, any extra photos, and any scene the door stands in.
    var glass = d.glass && !/^(none|no)$/i.test(d.glass), gviews = [];
    if (!hw) {
      gviews.push({ t: 'front', l: 'The door on its own', s: 'Front', ph: d.photo }, { t: 'person', l: 'With a person, for scale', s: 'With a person', ph: d.photo }, { t: 'wall', l: 'In a wall', s: 'In a wall', ph: d.photo },
        { t: 'zoom', l: glass ? 'The glass, close up' : 'The timber, close up', s: 'Close up', ph: d.photo });
      fins.forEach(function (fn) { var own = vphoto(d, fn, ''); if (own && own !== d.photo) gviews.push({ t: 'fin', l: 'In ' + fn, s: fn, ph: own, fn: fn }); });
      pics.slice(1).forEach(function (p2, i) { gviews.push({ t: 'pic', l: 'Picture ' + (i + 2), s: 'Picture', ph: p2 }); });
      SCENES.forEach(function (sc) { if (sc.spots.some(function (x) { return x.door === d.id; })) gviews.push({ t: 'scene', l: sc.alt, s: sc.tag, ph: sc.img }); });
    }
    var hk = /^pulls-\d+$/.test(k.id) ? 'pull' : k.id === 'plate-pulls' ? 'plate' : k.id === 'lever-sets' ? 'lever' : '';
    var onDoor = hw && g === 'hardware' && hk ? '<div class="pst hst hk-' + hk + '" id="hst"><span class="pst-f" aria-hidden="true"></span><div class="hst-o"><span class="hst-dr"><span class="hst-ln" aria-hidden="true"><b>Hand height</b></span><img class="hst-i" alt="' + esc(d.name + ' on a door') + '"></span></div>' +
      '<p class="pst-nt">' + (hk === 'lever' ? 'On a 2040 mm door at hand height. The lever’s size is not given, so it is not to scale.' : 'Drawn to scale on a 2040 mm door, centred at hand height.') + '</p></div>' : '';
    var media = hw ? '<div class="pd-media"><div class="hwv" id="hwv"><div class="pst hpi"><span class="pst-f" aria-hidden="true"></span><div class="pf pst-hw"><img class="pi" id="mainpic" src="' + esc(img(d.photo)) + '" alt="' + esc(d.name + ', ' + d.code) + '" width="800" height="1040" fetchpriority="high"></div></div>' + onDoor + '</div>' +
      (onDoor ? '<div class="pst-tg" role="group" aria-label="How to show it"><button type="button" data-hv="0" aria-pressed="true">Picture</button><button type="button" data-hv="1" aria-pressed="false">On a door</button></div>' : '')
      : '<div class="pd-media gm"><div class="gm-st"><div class="pst ms-0' + (hasH ? '' : ' nh') + '" id="pst"><span class="pst-f" aria-hidden="true"></span><span class="pst-sw" aria-hidden="true"></span>' +
        '<div class="pst-o"><span class="pst-d"><span class="pst-fr" aria-hidden="true"></span><img class="pst-i" id="mainpic" alt="' + esc(d.name + ', ' + d.code) + '" width="300" height="650"><span class="pst-lt" aria-hidden="true"></span></span>' +
        '<span class="pst-dim" aria-hidden="true"><b>2040 mm</b></span>' + FIG.replace('<svg ', '<svg class="pst-fig" ') + '<span class="pst-fd" aria-hidden="true"><b>1.7 m</b></span></div>' +
        '<p class="pst-nt">Drawn at 2040 mm high, for scale</p><p class="pst-fn" hidden></p><span class="pst-ov" hidden><img alt=""><span class="pst-ovt"></span></span></div>' +
        '<button type="button" class="gm-nx" aria-label="Next view">' + ARR + '</button><button type="button" class="gm-all">All media</button></div>' +
        '<div class="gm-th" role="group" aria-label="Views of the door">' + gviews.map(function (v, i) {
          return '<button type="button" class="gt gt-' + v.t + '" data-gv="' + i + '" aria-pressed="' + (i ? 'false' : 'true') + '" aria-label="' + esc(v.l) + '"><span class="gt-i">' + (v.t === 'person' ? FIG.replace('<svg ', '<svg class="gt-fig" ') : '') +
            '<img src="' + esc(img(v.ph)) + '" alt="" loading="lazy" width="60" height="78"></span><span class="gt-l">' + esc(v.s) + '</span></button>';
        }).join('') + '</div>';
    // On a phone: the rest of the range as a strip under the stage, with where this door sits in it. The chosen finish carries over.
    if (!hw && all.length > 1) media += '<nav class="rs" aria-label="' + esc(k.name) + '"><p class="rs-h"><b>' + (at + 1) + ' of ' + all.length + '</b> in ' + esc(k.name) + '</p><div class="rs-sc" id="rs-sc">' +
      all.map(function (x) { return '<a class="rs-k' + (x === d ? ' on" aria-current="page' : '') + '" href="' + u('/door/' + esc(x.id) + '/') + '">' + pic(x.photo, x.name, 'pf-door') + '</a>'; }).join('') + '</div></nav>';
    media += (hw && pics.length > 1 ? '<div class="pthumbs">' + pics.map(function (p2, i) { return '<button type="button" data-pic="' + esc(img(p2)) + '"' + (i ? '' : ' class="on"') + ' aria-label="Picture ' + (i + 1) + ' of ' + pics.length + '">' + pic(p2, '') + '</button>'; }).join('') + '</div>' : '') + '</div>';
    // Pairs well with: the first item of the three hardware ranges a door like this needs first.
    var inside = /grooved|solid-core|semi-solid|interior|brand|moda|barn/.test(k.id);
    var pair = hw ? [] : (inside ? ['lever-sets', 'hinges', 'cavity-sliders'] : ['pulls-600', 'plate-pulls', 'hinges']).map(function (h) { return doors(h)[0]; }).filter(Boolean);
    var pairs = pair.length ? '<section class="pg-sec pd-pair"><div class="sh" data-rv><h2>Pairs well with. <span>' + (inside ? 'Locks, hinges and sliders.' : 'Handles and hinges.') + '</span></h2></div><div class="pp-g" data-rv>' +
      pair.map(function (x) { return card(x).replace(' data-rv="c"', ''); }).join('') + moodTile().replace('card mtile mt-hw', 'card mtile mt-hw mt-s').replace(' data-rv="c"', '').replace('See handles and locks', 'All hardware') + '</div></section>' : '';
    var more = rel.length ? '<section class="pg-sec pd-more"><div class="sh" data-rv><h2>More from ' + esc(k.name) + '. <span>' + unit(g, all.length) + '.</span></h2>' + (rel.length > 3 ? arrows('sc-more') : '') + '</div><div class="sc sc-in" id="sc-more" data-rv>' +
      rel.map(function (x) { return card(x).replace(/ data-rv="c"/g, '').replace('class="pf pf-door"', 'class="pf pf-door pf-job pf-stg"'); }).join('') + '</div></section>' : '';
    var callBtn = '<a class="pill pl" href="tel:' + esc(tel(s.phone)) + '">' + PHONE + 'Call ' + esc(s.contact_name || 'us') + '</a>';
    frame(d.name + (c ? ' (' + d.code + ')' : ''), '<!--chips--><div class="pd ' + toneOf(k) + (hw ? ' pd-hw' : '') + ' fx-none">' + media +
      '<div class="pd-info"><div class="pd-in"><div class="pd-hd"><h1>' + esc(d.name) + '</h1>' + heart(d) + '</div><p class="pd-ds">' + esc(descr(d)) + '</p>' +
      '<p class="pd-r"><i class="rx-dot ' + dotOf(k) + '"></i><a href="' + u('/doors/' + esc(k.id) + '/') + '">' + esc(k.name) + '</a><span class="pd-cd">' + esc(d.code) + ' <i></i> ' + esc(d.price || 'Price on request') + (STOCK[d.stock] ? ' <i></i> ' + STOCK[d.stock] : '') + (d.new ? ' <i></i> New' : '') + '</span></p>' +
      '<form class="addq" id="addq">' + optSel + timSel + sizeSel +
      '<div class="pd-buy"><div class="qty"><button type="button" data-q="-1" aria-label="One fewer">' + MINUS + '</button><input name="qty" type="number" min="1" max="999" value="1" inputmode="numeric" aria-label="Quantity"><button type="button" data-q="1" aria-label="One more">' + PLUS + '</button></div>' +
      '<button class="add" type="submit"><span class="add-a">' + PLUS + 'Add to quote list</span><span class="add-b" aria-hidden="true">' + CHECK + 'Added to your list</span></button></div>' +
      '<p class="added sr" role="status"></p></form>' +
      '<div class="pd-call">' + callBtn + (wa(s) ? '<a class="pill pl" href="' + esc(wa(s, 'Hi ' + (s.contact_name || '') + ', about the ' + d.name + (d.code ? ' (' + d.code + ')' : '') + ': ')) + '" target="_blank" rel="noopener">WhatsApp</a>' : '') + '<a class="pill pl" href="' + u('/contact/') + '?about=' + encodeURIComponent(d.name + ' (' + d.code + ')') + '">Ask about this ' + noun + '</a></div>' +
      htg(d, hw) + '<div class="pd-d">' + paras(d.description) + '</div>' +
      (hw ? '<dl class="pd-sx" aria-label="Specifications">' + rows.map(function (r) { return '<div><dt>' + r[0] + '</dt><dd>' + r[1] + '</dd></div>'; }).join('') + '</dl>' : '') + '</div></div></div>' +
      (hw ? '' : '<section class="pd-spec" data-rv><h2 class="pg-h2">Specifications.</h2><dl>' + rows.map(function (r) { return '<div><dt>' + r[0] + '</dt><dd>' + r[1] + '</dd></div>'; }).join('') + '</dl></section>') +
      (work.length ? '<section class="pg-sec"><h2 class="pg-h2">Our work. <span>' + esc(d.name) + ', made and fitted.</span></h2><div class="gal">' + work.map(fig).join('') + '</div></section>' : '') +
      pairs + more +
      '<div class="pd-sb" aria-hidden="true"><span class="pd-sb-n"><b>' + esc(d.name) + '</b><small></small></span><button class="add" type="submit" form="addq" tabindex="-1">' + PLUS + 'Add to quote list</button></div><div class="pd-sp"></div>' +
      '<div class="ads" id="ads" role="dialog" aria-modal="false" aria-labelledby="ads-h" hidden><div class="ads-c"><span class="ads-i"><img alt="" width="60" height="80"></span>' +
      '<div class="ads-t"><p class="ads-h" id="ads-h" tabindex="-1">' + CHECK + 'Added to your quote list</p><p class="ads-m"></p></div>' +
      '<button type="button" class="ads-x" data-keep aria-label="Close">' + '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>' +
      '<div class="ads-a"><button type="button" class="pill pl" data-keep>Keep browsing</button><a class="pill pk" href="' + u('/quote/') + '"><span>Review list (<span class="ads-n">0</span>)</span></a></div></div></div>',
      [[gtop(g)[1], gtop(g)[2]], [k.name, '/doors/' + k.id + '/'], [d.name]], d.id);
    // In search results a name like "Titan" doesn't say door, so the title names the range too.
    document.title = d.name + (c ? ' (' + d.code + ')' : '') + ' · ' + k.name + ' | ' + (s.short || 'Royal Doors Australia');
    var f = app.querySelector('form.addq'), vp = d.variant_photos && typeof d.variant_photos === 'object' ? d.variant_photos : {}, cur = d.photo, el = f.elements;
    var val = function (n) { var x = el[n]; if (!x) return ''; if (x.length && !x.tagName) { for (var i = 0; i < x.length; i++) if (x[i].checked) return x[i].value; return ''; } return x.value; };
    var pd = app.querySelector('.pd'), st = app.querySelector('#pst'), stImg = st && st.querySelector('.pst-i');
    // The finish tints the page: the stage wall, the chosen chip's ring, the focus ring and the browser bar.
    function tint() {
      var cv = app.querySelector('.ch-v'); if (cv) cv.textContent = val('timber');
      if (g === 'timber') return;
      var key = fkey(val('timber')); pd.className = pd.className.replace(/\bfx-[a-z]+\b/, 'fx-' + key); theme(FXH[key]);
    }
    // Height from the chosen size, where the catalogue gives one; otherwise the 2040 tick is hidden.
    function height() {
      if (!st) return;
      var hv = hgt(val('size')) || (sizes.length && !val('size') ? hgt(sizes[0]) : 0);
      st.classList.toggle('nh', !hv); st.classList.toggle('dh-2340', hv === 2340);
      st.querySelector('.pst-dim b').textContent = (hv || 2040) + ' mm';
    }
    // Show a picture on the stage, cut out and cross-faded (220 ms) over the one before. The first picture shows as it
    // is straight away and the cut-out fades in over it when it is ready. Cut-outs are shared (cutTo), never released here.
    function stage(src) {
      if (!st) return;
      var t = stage.n = (stage.n || 0) + 1;
      if (!stImg.getAttribute('src') && !cutReady(src)) {
        st.classList.add('raw'); stImg.addEventListener('load', function first() { stImg.removeEventListener('load', first); if (stImg.getAttribute('src') === src) st.classList.add('on'); }); stImg.src = src;
      }
      cutTo(src, function (u2) {
        if (t !== stage.n || (!u2 && stImg.getAttribute('src') === src)) return;
        var old = stImg.getAttribute('src'), gh = null;
        if (old) { gh = stImg.cloneNode(false); gh.removeAttribute('id'); gh.className = 'pst-i pst-gh' + (st.classList.contains('raw') ? ' pst-gr' : ''); stImg.parentNode.insertBefore(gh, stImg); }
        stImg.classList.add('in0'); st.classList.toggle('raw', !u2);
        var shown = function () { stImg.removeEventListener('load', shown); void stImg.offsetWidth; stImg.classList.remove('in0'); st.classList.add('on'); if (gh) { gh.classList.add('out'); setTimeout(function () { gh.remove(); }, REDUCE ? 0 : 260); } };
        stImg.addEventListener('load', shown); stImg.src = u2 || src;
      });
    }
    function setPic(src) {
      if (hw) {
        var im = app.querySelector('#mainpic'); if (!im || im.getAttribute('src') === src) return;
        im.classList.add('fade');
        setTimeout(function () { var done = function () { im.removeEventListener('load', done); im.removeEventListener('error', done); im.parentNode.classList.remove('pf-w', 'pf-k', 'pf-p', 'pf-kc', 'pf-lift'); im.classList.remove('t'); tone(im); im.classList.remove('fade'); }; im.addEventListener('load', done); im.addEventListener('error', done); im.src = src; }, REDUCE ? 0 : 180);
      } else if (src !== setPic.cur) { setPic.cur = src; stage(src); }
      Array.prototype.forEach.call(app.querySelectorAll('[data-pic]'), function (x) { x.classList.toggle('on', x.getAttribute('data-pic') === src); });
    }
    Array.prototype.forEach.call(app.querySelectorAll('[data-pic]'), function (bt) { bt.addEventListener('click', function () { setPic(bt.getAttribute('data-pic')); }); });
    function vpic() { // the picture for the chosen finish and option, if there is one
      var fn = val('timber'), on = val('option');
      return [fn + ' | ' + on, fn, on].map(function (key) { return typeof vp[key] === 'string' ? vp[key] : ''; }).filter(Boolean)[0] || (Object.keys(vp).length ? d.photo : '');
    }
    function swap() { var p2 = vpic(); if (p2) cur = p2; setPic(img(cur)); }
    f.addEventListener('change', function (e) { if (e.target.name === 'timber' || e.target.name === 'option') { swap(); tint(); } if (e.target.name === 'size') height(); });
    f.addEventListener('input', function (e) { if (e.target.name === 'size') height(); });
    var CK = 'rda-carry', carry = ''; try { carry = sessionStorage.getItem(CK) || ''; sessionStorage.removeItem(CK); } catch (e) {}
    if (carry && el.timber) Array.prototype.forEach.call(el.timber.length ? el.timber : [el.timber], function (x) { if (x.value === carry) x.checked = true; });
    var rs = app.querySelector('#rs-sc');
    if (rs) {
      var rk = rs.querySelector('.on'); if (rk) rs.scrollLeft = Math.max(0, rk.offsetLeft - (rs.clientWidth - rk.offsetWidth) / 2);
      rs.addEventListener('click', function (e) { if (e.target.closest('a') && val('timber')) try { sessionStorage.setItem(CK, val('timber')); } catch (x) {} });
    }
    // The finish on the door itself. Where the catalogue has no picture in that finish, a stain is drawn over the
    // natural picture for the few pairs where that looks true (cedar stained or raw, oak primed) and labelled a guide;
    // otherwise the stage says which finish the picture shows.
    var fnEl = st && st.querySelector('.pst-fn'), base = fkey(fins[0] || ''), LOOK = { 'cedar-dark': 1, 'cedar-raw': 1, 'oak-white': 1 };
    function look() {
      if (!st) return;
      var fn = val('timber'), key = fkey(fn), own = vpic(), cls = '', note = '';
      if (fins.length && fn && fn !== fins[0] && !(own && own !== d.photo) && key !== base) {
        if (LOOK[base + '-' + key]) { cls = 'lk-' + base + '-' + key; note = fn + ': colour shown as a guide'; }
        else note = 'Pictured: ' + fins[0];
      } else if (!fins.length && fn && tims.length > 1 && !/not sure/i.test(fn) && fn !== (tims[0] || {}).name) note = 'Pictured in one timber. Yours is made in ' + fn.toLowerCase();
      st.className = st.className.replace(/\s*lk-[a-z]+-[a-z]+/g, '') + (cls ? ' ' + cls : '');
      fnEl.textContent = note; fnEl.hidden = !note;
    }
    f.addEventListener('change', function (e) { if (e.target.name === 'timber' || e.target.name === 'option') look(); });
    swap(); tint(); height(); look();
    // Picture / On a door, for hardware: the item cut out tight and drawn at its length on a door face.
    var hv = app.querySelector('#hwv'), hst = app.querySelector('#hst');
    function onDoorPic() {
      if (!hst || !hv.classList.contains('v1')) return;
      var L = hk === 'lever' ? 'lever' : (String(val('size') || '').match(/^(\d{2,4})\s*mm/) || String(sizes[0] || '').match(/^(\d{2,4})\s*mm/) || [])[1] || '';
      var hi2 = hst.querySelector('.hst-i'); hi2.className = 'hst-i' + (L ? ' L-' + L : '');
      if (onDoorPic.src === cur) return; onDoorPic.src = cur;
      cutTo(img(cur), function (u2) { if (onDoorPic.src !== cur) return; hst.classList.toggle('raw', !u2); hi2.src = u2 || img(cur); hst.classList.add('on'); }, 2);
    }
    if (hv && hst) {
      var HVK = 'rda-hwv', hvn = 0; try { hvn = +localStorage.getItem(HVK) || 0; } catch (e) {}
      var setHv = function (n) { hv.classList.toggle('v1', n === 1); Array.prototype.forEach.call(app.querySelectorAll('[data-hv]'), function (b) { b.setAttribute('aria-pressed', +b.getAttribute('data-hv') === n ? 'true' : 'false'); }); onDoorPic(); };
      setHv(hvn === 1 ? 1 : 0);
      app.querySelector('[data-hv]').parentNode.addEventListener('click', function (e) { var b = e.target.closest('[data-hv]'); if (!b) return; var n = +b.getAttribute('data-hv'); setHv(n); try { localStorage.setItem(HVK, n); } catch (x) {} });
      f.addEventListener('change', function () { setTimeout(onDoorPic, 0); });
    }
    // Door only / With a person / In a wall, remembered for the next door.
    if (st) {
      var MSK = 'rda-stage', ms = 0; try { ms = +localStorage.getItem(MSK) || 0; } catch (e) {}
      var setMs = function (n) { st.className = st.className.replace(/\bms-\d\b/, 'ms-' + n); };
      // The views: front, person and wall are the stage's own modes (remembered for the next door); a close-up, a
      // scene or an extra photo lies over the stage; a finish with its own picture picks that finish.
      var ov = st.querySelector('.pst-ov'), ovImg = ov.querySelector('img'), ovT = ov.querySelector('.pst-ovt'), gvAt = 0, gbs = app.querySelectorAll('[data-gv]');
      var MSV = { front: 0, person: 1, wall: 2 };
      var showView = function (i, keep) {
        var v = gviews[i]; if (!v) return; gvAt = i;
        Array.prototype.forEach.call(gbs, function (b) { b.setAttribute('aria-pressed', +b.getAttribute('data-gv') === i ? 'true' : 'false'); });
        if (v.t in MSV) { ov.hidden = true; setMs(MSV[v.t]); if (!keep) try { localStorage.setItem(MSK, MSV[v.t]); } catch (x) {} return; }
        if (v.t === 'fin') { ov.hidden = true; Array.prototype.forEach.call(el.timber.length ? el.timber : [el.timber], function (x) { if (x.value === v.fn) { x.checked = true; f.dispatchEvent(new Event('change')); } }); return; }
        ov.className = 'pst-ov ov-' + v.t; ovImg.src = img(v.t === 'zoom' ? cur : v.ph); ovImg.alt = v.l;
        ovT.textContent = v.t === 'zoom' ? (glass ? 'Close up: the glass' : 'Close up: the timber') + ', from the catalogue picture' : v.t === 'scene' ? v.s : ''; ov.hidden = false;
      };
      setMs(ms > 2 ? 0 : ms); showView(ms > 2 ? 0 : ms, 1);
      app.querySelector('.gm-th').addEventListener('click', function (e) { var b = e.target.closest('[data-gv]'); if (b) showView(+b.getAttribute('data-gv')); });
      app.querySelector('.gm-nx').addEventListener('click', function () { showView((gvAt + 1) % gviews.length); });
      app.querySelector('.gm-all').addEventListener('click', function () { allMedia(d, gviews, this); });
      f.addEventListener('change', function (e) { if (e.target && e.target.name === 'timber' && !ov.hidden && gviews[gvAt].t === 'zoom') ovImg.src = img(cur); });
      // Once a visit, the door opens a few degrees on its hinge and settles, with warm light on the floor. Never under reduced motion.
      var SWK = 'rda-swing', seen = 1; try { seen = sessionStorage.getItem(SWK); sessionStorage.setItem(SWK, 1); } catch (e) {}
      if (!REDUCE && !seen) setTimeout(function () { st.classList.add('swg'); }, 900);
    }
    f.addEventListener('click', function (e) {
      var b = e.target.closest('[data-q]'); if (!b) return;
      var q = el.qty; q.value = Math.min(999, Math.max(1, (parseInt(q.value, 10) || 1) + +b.getAttribute('data-q')));
    });
    // After an add: a small sheet with the door, and two ways on. It stays until it is closed.
    var ads = app.querySelector('#ads'), adsB = null;
    function closeAds() { if (ads.hidden) return; ads.classList.remove('on'); document.documentElement.classList.remove('ads-on'); setTimeout(function () { ads.hidden = true; }, REDUCE ? 0 : 260); if (adsB) adsB.focus({ preventScroll: true }); }
    ads.addEventListener('click', function (e) { if (e.target.closest('[data-keep]')) closeAds(); });
    ads._close = closeAds; // Escape: the one module-level handler below finds it on the page, so nothing holds an old page
    var tm;
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var qty = Math.max(1, parseInt(val('qty'), 10) || 1), l = qget(), sb = e.submitter;
      l.push({ code: d.code, name: d.name, photo: cur, size: val('size'), timber: val('timber'), option: val('option'), qty: qty });
      qset(l);
      var b = f.querySelector('.add'); b.classList.remove('done'); void b.offsetWidth; b.classList.add('done');
      var n = l.reduce(function (a, x) { return a + (parseInt(x.qty, 10) || 1); }, 0);
      f.querySelector('.added').textContent = qty + ' added. Your list has ' + n + ' item' + (n === 1 ? '' : 's') + '.';
      ads.querySelector('.ads-i img').src = (st && stImg.getAttribute('src')) || img(cur);
      ads.querySelector('.ads-m').textContent = [qty + ' × ' + d.name, val('timber'), val('size')].filter(Boolean).join(' · ');
      ads.querySelector('.ads-n').textContent = n;
      adsB = sb && sb.closest('.pd-sb') ? f.querySelector('.add') : b;
      ads.hidden = false; void ads.offsetWidth; ads.classList.add('on'); document.documentElement.classList.add('ads-on');
      ads.querySelector('.ads-h').focus({ preventScroll: true });
      flashQ(toneOf(k));
      clearTimeout(tm); tm = setTimeout(function () { b.classList.remove('done'); }, 2400);
    });
    // Phone: a slim add bar above the thumb bar, while the form's own button is off screen.
    var sbar = app.querySelector('.pd-sb'), buy = f.querySelector('.pd-buy');
    sbar.querySelector('small').textContent = [val('timber')].filter(Boolean).join('');
    f.addEventListener('change', function () { sbar.querySelector('small').textContent = val('timber'); });
    if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { var on = !es[0].isIntersecting && es[0].boundingClientRect.top < 0 && document.body.contains(sbar); sbar.classList.toggle('on', on); document.documentElement.classList.toggle('sb-on', on); }, { threshold: 0 }).observe(buy);
  };
  // The path to a price, shown where a price would be: the current step is marked, nothing counts down.
  function steps(cur, hw) {
    var s = S(), l = ['Pick your ' + (hw ? 'items' : 'doors'), 'Send one list', 'We reply with prices', hw ? 'Pick up or delivery' : s.lead_time ? 'Made in ' + s.lead_time : 'Made to order'];
    return '<ol class="steps" aria-label="How a quote works">' + l.map(function (x, i) { return '<li class="' + (i < cur ? 'done' : i === cur ? 'now' : '') + '"' + (i === cur ? ' aria-current="step"' : '') + '><i>' + (i < cur ? CHECK : i + 1) + '</i><span>' + esc(x) + '</span></li>'; }).join('') + '</ol>';
  }
  // Under a door: the hardware ranges, in the order a front door or an inside door needs them.
  function hwRow(k) {
    var inside = /grooved|solid-core|semi-solid|interior|brand|moda|barn/.test(k.id), ks = cats('hardware').filter(function (h) { return doors(h.id).length; });
    if (!ks.length) return '';
    var first = inside ? /lever|hinge|cavity/ : /pull|plate|lever/;
    ks = ks.filter(function (h) { return first.test(h.id); }).concat(ks.filter(function (h) { return !first.test(h.id); })).slice(0, 8);
    var arrows = '<div class="arw"><button class="sc-b" data-sc="sc-hw" data-dir="-1" aria-label="Scroll back" disabled>' + ARL + '</button><button class="sc-b" data-sc="sc-hw" data-dir="1" aria-label="Scroll on">' + ARR + '</button></div>';
    return '<section class="pg-sec pd-hw"><div class="sh" data-rv><h2>' + (inside ? 'Finish the room.' : 'Finish the entrance.') + ' <span>' + (inside ? 'Locks, hinges and sliders.' : 'Handles, locks and hinges.') + '</span></h2>' + arrows + '</div><div class="sc sc-in" id="sc-hw" data-rv>' +
      moodTile().replace('card mtile mt-hw', 'card mtile mt-hw mt-s').replace(' data-rv="c"', '').replace('See handles and locks', 'All hardware') +
      ks.map(function (h) { var ds = doors(h.id); return '<a class="card cat ' + toneOf(h) + '" href="' + u('/doors/' + esc(h.id) + '/') + '">' + pic(ds[0].photo, '') + '<span class="cd-t"><b>' + esc(h.name) + '</b><small>' + unit('hardware', ds.length) + '</small></span><i class="cd-go" aria-hidden="true">' + ARR + '</i></a>'; }).join('') + '</div></section>';
  }
  // The timber species, as a swatch library: each sample at its own size (never blown up), its tone, its note, and
  // the doors you can order in it. The catalogue does not tie a species to particular designs: every door that offers
  // a timber choice offers all of them, so those ranges are listed once, below, and each species points there.
  P.timbers = function () {
    var ts = C.timbers || [], byR = {}, nd = 0;
    (C.doors || []).forEach(function (d) {
      var k = findCat(d.category); if (d.hidden || !k || grp(k) !== 'doors' || (Array.isArray(d.finishes) && d.finishes.filter(Boolean).length)) return;
      (byR[k.id] = byR[k.id] || { k: k, ds: [] }).ds.push(d); nd++;
    });
    var rs = cats('doors').map(function (k) { return byR[k.id]; }).filter(Boolean);
    var forT = function (t) { return rs.filter(function (r) { return r.ds.some(function (d) { return !(d.timbers || []).length || d.timbers.indexOf(t.id) > -1; }); }); };
    frame('Timber species', head('Timber', 'Timber species', 'Our doors are made in these timbers. Colours vary from board to board and with the finish you choose, so ask to see a sample.', '<p class="pg-n">' + ts.length + ' timbers</p>') + '<!--chips-->' +
      '<nav class="sp-j" aria-label="Jump to a timber">' + ts.map(function (t) { return '<a class="tm-' + esc(t.id) + '" href="#' + esc(t.id) + '"><i></i>' + esc(t.name) + '</a>'; }).join('') + '</nav>' +
      '<div class="sps">' + ts.map(function (t) {
        var r = forT(t), n = 0; r.forEach(function (x) { n += x.ds.length; });
        return '<article class="sp tm-' + esc(t.id) + '" id="' + esc(t.id) + '" data-rv="c"><div class="sp-w"><span class="sp-s"><img src="' + esc(img(t.photo)) + '" alt="' + esc(t.name) + ' sample" width="165" height="161" loading="lazy"></span></div>' +
          '<div class="sp-t"><h2>' + esc(t.name) + '</h2><p>' + esc(t.note) + '</p>' +
          (n ? '<a class="sp-l" href="#doors-in-timber">Ranges where you choose the timber <span>ask us which designs come in ' + esc(t.name.toLowerCase()) + '</span> <i>' + ARR + '</i></a>' : '') + '</div></article>';
      }).join('') + '</div>' +
      (rs.length ? '<section class="sp-r" id="doors-in-timber" data-rv><h2 class="pg-h2">Doors in your choice of timber. <span>' + nd + ' designs where you pick the species.</span></h2><div class="sp-rg">' +
        rs.map(function (x) { return '<a class="sp-rc ' + toneOf(x.k) + '" href="' + u('/doors/' + esc(x.k.id) + '/') + '">' + pic(x.ds[0].photo, '', 'pf-door') + '<span><b>' + esc(x.k.name) + '</b><small>' + x.ds.length + (x.ds.length === 1 ? ' design' : ' designs') + '</small></span></a>'; }).join('') +
        '</div></section>' : ''), [['Timber species']], 'timbers');
  };
  P.gallery = function () {
    var gs = C.gallery || [], by = {}, order = [], rq = new URLSearchParams(location.search).get('r') || '';
    // Tabs by range, only where a picture is linked to a door (the catalogue says which range that door is in).
    gs.forEach(function (x) { var d = findDoor(x.door), k = d && findCat(d.category); if (k) { if (!by[k.id]) { by[k.id] = 0; order.push(k); } by[k.id]++; } });
    var tabs = order.length ? tabsNav('Our work by range', 'r', [{ id: '', name: 'All work', n: gs.length, href: u('/gallery/') }].concat(order.map(function (k) { return { id: k.id, name: k.name, n: by[k.id], href: u('/gallery/?r=' + k.id) }; })), by[rq] ? rq : '') : '';
    frame('Our work', head('Our work', 'Our work. <span>Orders as they go out.</span>', esc(S().gallery_intro)) + tabs + '<div class="gal">' + gs.map(function (x) { var d = findDoor(x.door), k = d && findCat(d.category); return fig(x).replace('<figure ', '<figure data-k="' + esc(k ? k.id : '') + '" '); }).join('') + '</div>' +
      (gs.some(function (x) { return x.render; }) ? '<p class="fine">Pictures marked “Render” are computer illustrations. They are replaced with photos of real orders as they go out.</p>' : ''), [['Our work']], null, false);
    if (by[rq]) tabApply('r', rq);
  };
  function plist(t) { return String(t || '').split(/\n\s*\n/).map(function (x) { return x.trim(); }).filter(Boolean); }
  // A card of ways to reach us, for the side of the text pages.
  function reach(title) {
    var s = S();
    return '<aside class="reach" data-rv><p class="pg-ey">' + esc(title || 'Talk to us') + '</p><p class="reach-n"><a href="tel:' + esc(tel(s.phone)) + '">' + esc(s.phone) + '</a></p><p><a href="mailto:' + esc(s.email) + '">' + esc(s.email) + '</a></p><p class="muted">' + esc(s.address) + '</p>' +
      (s.hours ? '<p class="muted">' + esc(s.hours) + '</p>' : '') + '<p class="pills"><a class="pill pk" href="' + u('/contact/') + '">Contact us <i>' + ARR + '</i></a></p></aside>';
  }

  // Terms: the text exactly as written, one section per paragraph, with a contents list that stays in view.
  P.terms = function () {
    var ps = plist(S().terms), used = {};
    var lab = function (x, i) { var t = /warrant/i.test(x) ? 'Warranty' : /lead time|made to order/i.test(x) ? 'Lead time' : /price/i.test(x) ? 'Prices' : /deliver|pick/i.test(x) ? 'Delivery' : 'Note ' + (i + 1); if (used[t]) t += ' ' + (i + 1); used[t] = 1; return t; };
    var sec = ps.map(function (x, i) { var t = lab(x, i); return { id: 't-' + t.toLowerCase().replace(/[^a-z0-9]+/g, '-'), t: t, x: x }; });
    frame('Terms & warranty', head('Customer service', 'Terms &amp; warranty', '') +
      '<div class="tms"><nav class="tms-n" aria-label="On this page"><p class="pg-ey">On this page</p><ol>' + sec.map(function (x) { return '<li><a href="#' + x.id + '">' + esc(x.t) + '</a></li>'; }).join('') + '<li><a href="#privacy">Privacy</a></li><li><a href="#t-credits">Photo credits</a></li></ol></nav>' +
      '<div class="tms-b">' + sec.map(function (x) { return '<section class="tms-s" id="' + x.id + '"><h2>' + esc(x.t) + '</h2><p>' + esc(x.x).replace(/\n/g, '<br>') + '</p></section>'; }).join('') +
      '<section class="tms-s" id="privacy"><h2>Privacy</h2>' + PRIVACY + '</section>' +
      '<section class="tms-s" id="t-credits"><h2>Photo credits</h2>' + CREDITS + '</section><p class="pills">' + link('/delivery/', 'Delivery and lead times') + '</p></div>' + reach() + '</div>', [['Terms & warranty']], null, false);
  };
  // Delivery: the three things that happen after you order, on one line, then the warehouse. Only what the settings say.
  P.delivery = function () {
    var s = S(), ps = plist(s.delivery), lt = s.lead_time;
    var st = [['You order', 'Send your list and we reply with prices. Your purchase order starts the job.'],
      ['Made for your job', 'Every door is made to order' + (lt ? '. ' + lt + ' from your purchase order.' : '.')],
      ['Pick up or delivery', 'Collect from our Girraween warehouse, or talk to us about delivery.']];
    frame('Delivery', head('Customer service', 'Delivery. <span>' + (lt ? esc(lt) + ' from order to door.' : 'Made to order.') + '</span>', esc(ps[0] || '')) +
      (function (f) { return f ? '<div class="dv-f">' + f + '</div>' : ''; })(slotFilm(s, 'delivery', MEDIA.delivery, 'dv-v')) +
      '<ol class="dtl" data-rv>' + st.map(function (x, i) { return '<li><i>' + (i + 1) + '</i><b>' + esc(x[0]) + '</b><span>' + esc(x[1]) + '</span></li>'; }).join('') + '</ol>' +
      '<div class="doc"><div class="prose" data-rv>' + (ps.length > 1 ? '<ul class="pts pts-l">' + ps.slice(1).map(function (x) { return '<li>' + esc(x).replace(/\n/g, '<br>') + '</li>'; }).join('') + '</ul>' : '') +
      '<p class="pills">' + link('/terms/', 'Terms and warranty') + link('/quote/', 'Your quote list') + '</p></div>' + reach() + '</div>' + faq(s) + visit(s, 'The warehouse'), [['Delivery']], null, false);
  };
  // Before you order: the questions builders ask, answered only from the settings and the catalogue (nothing made up).
  function faq(s) {
    var hs = {}, wmin = 0, wmax = 0;
    (C.doors || []).forEach(function (d) {
      if (d.hidden || grp(findCat(d.category)) !== 'doors') return;
      (d.sizes || []).forEach(function (z) { var m = String(z).match(/^\s*(\d{4})\s*[×x]\s*(\d{3,4})/); if (!m) return; hs[m[1]] = 1; var w = +m[2]; if (!wmin || w < wmin) wmin = w; if (w > wmax) wmax = w; });
    });
    var hl = Object.keys(hs).sort(), lt = s.lead_time, tn = (C.timbers || []).length;
    var q = [
      lt ? ['How long does a door take?', 'Every door is made to order: ' + esc(lt) + ' from your purchase order. Builders, put the doors on your schedule early, at frame stage if you can.'] : null,
      ['How do I get a price?', 'Add doors and hardware to your <a href="' + u('/quote/') + '">quote list</a> as you browse, then send it. We reply with prices and a delivery date.' + (s.prices_note ? ' ' + esc(s.prices_note) : '')],
      hl.length ? ['What sizes do the doors come in?', 'Heights of ' + hl.join(' and ') + ' mm' + (wmin ? ', widths from ' + wmin + ' to ' + wmax + ' mm' : '') + '. Each door page lists its own sizes. Need something else? Ask us.'] : null,
      ['Can I pick up, or do you deliver?', 'Pick up from our warehouse at ' + esc(s.address || 'Girraween') + ', or talk to us about delivery.'],
      tn ? ['Which timbers can I choose?', 'Our doors are made in ' + tn + ' timbers. <a href="' + u('/timbers/') + '">See them all</a>, or come in and see samples.'] : null,
      s.warranty_years ? ['Is there a warranty?', s.warranty_years + '-year warranty against manufacturing defects. <a href="' + u('/terms/') + '">Terms and warranty</a>.'] : null,
      ['I am a builder. Can I get a trade account?', 'Yes. Send us a <a href="' + u('/trade-account/') + '">trade enquiry</a> with your business name and ABN.'],
      wa(s) ? ['Can I message you instead of calling?', 'Yes, <a href="' + esc(wa(s)) + '" target="_blank" rel="noopener">WhatsApp us</a> on ' + esc(s.phone) + '.'] : null
    ].filter(Boolean);
    return '<section class="faq" data-rv><h2 class="pg-h2">Before you order.</h2>' + q.map(function (x) {
      return '<details class="rx-g faq-q"><summary><span>' + x[0] + '</span>' + CHEV + '</summary><div class="rx-b"><p>' + x[1] + '</p></div></details>';
    }).join('') + '</section>';
  }
  // What happens to people's details: only what the site really does.
  var PRIVACY = '<p>Royal Doors Australia uses your details only to price, make, deliver and bill your orders. We do not sell them, and we do not use them for advertising.</p>' +
    '<p><b>What we keep.</b> When you send a quote list: your name, phone, email, business, suburb, message and the items. With a trade account, also: the email you sign in with, your job sites, your orders and change requests, and the invoices and delivery dockets for them. ' +
    'If you sign in with Google, we receive only your name and email address from Google, never your password.</p>' +
    '<p><b>Who sees it.</b> Only Royal Doors Australia. When you are signed in, you see only your own orders and papers.</p>' +
    '<p><b>Where it is kept.</b> In our database with Supabase, on servers in Ireland (EU), sent over encrypted connections. Your quote list and saved doors stay in your own browser until you send them. This website does not use advertising or tracking cookies.</p>' +
    '<p><b>Deleting your account.</b> Tap <b>Delete my account</b> on your account page. That removes your sign-in and your job sites. Orders, invoices and dockets are business records, so we keep them. To see or correct what we hold about you, call or email us.</p>';
  // Who made the mood photos and footage: stock, not RDA's work. Shown on About and on Terms.
  var CREDITS = '<p class="credits">Photos and footage tagged “Mood photo” or “Mood footage” are free stock, used to set the scene: they show other people’s homes and workshops, not Royal Doors Australia’s work. ' +
    'Footage from Pexels (Pexels Licence), trimmed, looped, cropped and colour graded: ' +
    '<a href="https://www.pexels.com/video/a-man-working-at-a-carpentry-workshop-7492602/" rel="noopener" target="_blank">A Man Working at a Carpentry Workshop</a> by cottonbro studio; ' +
    '<a href="https://www.pexels.com/video/5972622/" rel="noopener" target="_blank">a joiner planing at a bench</a>, ' +
    '<a href="https://www.pexels.com/video/5972641/" rel="noopener" target="_blank">a joiner planing by a window</a> and ' +
    '<a href="https://www.pexels.com/video/5973233/" rel="noopener" target="_blank">a plough plane, close up</a>, by a Pexels contributor. ' +
    'Footage from Mixkit (Mixkit Stock Video Free License), trimmed, looped, cropped and colour graded: ' +
    '<a href="https://mixkit.co/free-stock-video/large-wooden-boards-stacked-in-a-carpentry-39696/" rel="noopener" target="_blank">Large wooden boards stacked in a carpentry</a> and ' +
    '<a href="https://mixkit.co/free-stock-video/detailed-tour-of-the-surface-of-a-wooden-board-34496/" rel="noopener" target="_blank">Detailed tour of the surface of a wooden board</a>, by a Mixkit contributor; ' +
    '<a href="https://mixkit.co/free-stock-video/hand-of-a-carpenter-leveling-a-wooden-board-39684/" rel="noopener" target="_blank">Hand of a carpenter leveling a wooden board</a> and ' +
    '<a href="https://mixkit.co/free-stock-video/carpenter-sanding-a-piece-of-lumber-776/" rel="noopener" target="_blank">Carpenter sanding a piece of lumber</a>, by Mixkit. ' +
    'Footage from Coverr (Coverr License), trimmed, looped, cropped and colour graded: ' +
    '<a href="https://coverr.co/videos/woodpiles-in-storage-jioqzosyer" rel="noopener" target="_blank">Woodpiles in storage</a> and ' +
    '<a href="https://coverr.co/videos/forklift-carrying-wood-zzyjdp7q2v" rel="noopener" target="_blank">Forklift carrying wood</a>, by a Coverr contributor; ' +
    '<a href="https://coverr.co/videos/forklift-in-a-factory-skmg7cxcwx" rel="noopener" target="_blank">Forklift in a factory</a>, ' +
    '<a href="https://coverr.co/videos/old-man-closing-a-door-9iczkgfkmu" rel="noopener" target="_blank">Old man closing a door</a>, ' +
    '<a href="https://coverr.co/videos/wood-processing-xivmon1nqs" rel="noopener" target="_blank">Wood processing</a>, ' +
    '<a href="https://coverr.co/videos/stapling-wood-atwtzyqbxa" rel="noopener" target="_blank">Stapling wood</a>, ' +
    '<a href="https://coverr.co/videos/carpenter-cuts-piece-of-wood-r7jiz3cqch" rel="noopener" target="_blank">Carpenter cuts piece of wood</a>, ' +
    '<a href="https://coverr.co/videos/putting-wood-on-a-machine-m50djxrkos" rel="noopener" target="_blank">Putting wood on a machine</a> and ' +
    '<a href="https://coverr.co/videos/wood-entering-a-factory-machine-nzrnseqtrg" rel="noopener" target="_blank">Wood entering a factory machine</a>, by Coverr.</p>' +
    '<p class="credits">The Christmas scene in the strip at the top of the page was made in Blender with: <a href="https://sketchfab.com/3d-models/christmas-sleigh-52df21b7acba42b5b9ba97d2f228210a" rel="noopener" target="_blank">Christmas Sleigh</a> by Phil Gornall, ' +
    '<a href="https://sketchfab.com/3d-models/seated-santa-claus-89c5ba2f64a74798b66ce8790ed212f2" rel="noopener" target="_blank">Seated Santa Claus</a> by restore50, ' +
    '<a href="https://sketchfab.com/3d-models/realistic-animated-elk-3d-model-787834f9caa2474d9f1814b807c072d7" rel="noopener" target="_blank">Realistic Animated Elk 3D Model</a> by WildMesh 3D ' +
    '(<a href="https://creativecommons.org/licenses/by/4.0/" rel="noopener" target="_blank">CC BY 4.0</a>, via Sketchfab). The sleigh was recoloured, and the elk was reshaped into reindeer.</p>';
  // The navy block with the warehouse address, a line drawing of a door, and directions.
  function visit(s, ey) {
    return '<div class="nv" data-rv><p class="pg-ey">' + (ey || 'Come and see the doors') + '</p><h2>' + esc(s.address || '').replace(', ', ',<br>') + '</h2><p>Touch the timber before you choose it.</p>' +
      '<a class="pill pw" href="' + esc(directions(s.company || '', s.address || '')) + '" target="_blank" rel="noopener">Get directions <i>' + ARR + '</i></a>' +
      '<svg class="nv-d" viewBox="0 0 240 180" aria-hidden="true"><path d="M8 178h232M60 178V62h70v116M130 178V22h80v156M82 178v-78h32v78" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="108" cy="140" r="3" fill="currentColor"/></svg></div>';
  }
  P.about = function () {
    var s = S(), ps = plist(s.about), n = C.doors ? doors().length : 0;
    var facts = [s.years_in_trade ? [s.years_in_trade, 'years in the timber door trade'] : null, n ? [String(n), 'listings: doors, hardware, mouldings'] : null,
      s.lead_time ? (/\s*weeks$/.test(s.lead_time) ? [s.lead_time.replace(/\s*weeks$/, ''), 'weeks from purchase order'] : [s.lead_time, 'from purchase order']) : null,
      s.warranty_years ? [s.warranty_years + ' year' + (+s.warranty_years === 1 ? '' : 's'), 'warranty against manufacturing defects'] : null].filter(Boolean);
    var tims = (C.timbers || []);
    var abv = slotFilm(s, 'about', MEDIA.about, 'abf-v', 1, true);
    var band = '<section class="abf">' + abv + '<div class="wx abf-t"><!--crumbs--><p class="pg-ey">About Royal Doors</p>' +
      '<h1>Behind the door. <span>Timber doors from Girraween.</span></h1>' + (ps[0] ? '<p class="abf-p">' + esc(ps[0]) + '</p>' : '') +
      '<p class="pills"><a class="pill pw" href="' + u('/doors/') + '">Browse the range <i>' + ARR + '</i></a><a class="pill po" href="' + u('/contact/') + '">Visit the warehouse</a></p></div>' + (/<video/.test(abv) ? filmBtn() : '') +
      (facts.length ? '<div class="wx"><dl class="abf-n">' + facts.map(function (x) { return '<div><dt>' + esc(x[0]) + '</dt><dd>' + esc(x[1]) + '</dd></div>'; }).join('') + '</dl></div>' : '') + '</section>';
    var stepsHow = [['Choose your design and timber', tims.length ? tims.slice(0, 4).map(function (t) { return t.name; }).join(', ') + ' and more, depending on the design. Every design in the catalogue, with its finishes and sizes.' : 'Every design in the catalogue, with its finishes and sizes.', 1],
      ['Made to order', (ps[1] || 'Every door is made for your opening.') + (s.lead_time ? ' Lead time is ' + s.lead_time + ' from your purchase order.' : ''), 2],
      ['Collect, or talk to us about delivery', 'Pick up from the warehouse on Gilba Road, Girraween, or ask us about delivery to your job.', 3]];
    var TRUCK = '<svg viewBox="0 0 32 32" width="26" height="26" aria-hidden="true"><path d="M3 9h16v13H3zM19 13h6l4 5v4h-10M8 25.5a2.5 2.5 0 1 0 0-.1M24 25.5a2.5 2.5 0 1 0 0-.1" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';
    var SHED = '<svg viewBox="0 0 32 32" width="26" height="26" aria-hidden="true"><path d="M4 28V13l12-8 12 8v15M10 28V17h12v11M10 21h12M10 25h12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';
    var extra = { 3: '<span class="ab3-ic"><span>' + SHED + 'Pick up<small>Gilba Road, Girraween</small></span><span>' + TRUCK + 'Delivery<small>Ask us about your job</small></span></span>' };
    var hw = slotFilm(s, 'how', MEDIA.how, 'ab3-v');
    var how = '<section class="ab3"><h2 class="pg-h2" data-rv>How a door gets to your job. <span>Three steps.</span></h2>' + (hw ? '<div class="ab3-f">' + hw + '</div>' : '') + '<ol class="ab3-l">' + stepsHow.map(function (x, i) {
      return '<li data-rv="c"><i>' + (i + 1) + '</i><b>' + esc(x[0]) + '</b><p>' + esc(x[1]) + '</p>' + (extra[x[2]] || '') + (x[2] === 1 && tims.length ? '<span class="ab3-sw">' + tims.slice(0, 6).filter(function (t) { return t.photo; }).map(function (t) { return '<img src="' + esc(img(t.photo)) + '" alt="' + esc(t.name) + '" title="' + esc(t.name) + '" width="44" height="44" loading="lazy">'; }).join('') + '</span>' : '') + '</li>';
    }).join('') + '</ol></section>';
    var more = ps.length > 2 ? '<section class="ab-more" data-rv><div class="prose">' + paras(ps.slice(2).join('\n\n')) + '</div></section>' : '';
    var who = '<div class="ab2"><div class="sand" data-rv><span class="sand-i"><img src="' + u('/static/img/brand/logo-front-720.jpg') + '" alt="The Royal Doors Australia badge, stitched" loading="lazy" width="720" height="450"></span><p class="pg-ey">Who you’ll talk to</p><h2>Call ' + esc(s.contact_name || 'us') + ' directly.</h2><p>Ask about a design, a size or a timber' + (s.contact_name ? '; ' + esc(s.contact_name) + ' can tell you what suits your job.' : '.') + '</p>' +
      '<a class="pill pk" href="tel:' + esc(tel(s.phone)) + '">' + PHONE + esc(s.phone) + '</a></div>' + visit(s) + '</div>';
    frame('About us', how + more + who + CREDITS, [['About us']], null, false, band);
  };
  function directions(name, addr) { return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(name + ', ' + addr); }
  // What happens after a message or a list: the same three steps on Contact and on the thank-you page.
  function nextUp(s, cls) {
    var next = [['We read your message or list', 'Tell us the doors, sizes and timber you have in mind, or just the job.'], ['We call or email you with prices', 'Prices for exactly what you asked for. Ask us anything along the way.'],
      ['Your doors are made', 'Every door is made to order' + (s.lead_time ? ', ' + s.lead_time + ' from your purchase order.' : '.')]];
    return '<section class="nx' + (cls ? ' ' + cls : '') + '" data-rv><h2 class="pg-h2">What happens next.</h2><ol>' + next.map(function (x, i) { return '<li><i>' + (i + 1) + '</i><b>' + esc(x[0]) + '</b><span>' + esc(x[1]) + '</span></li>'; }).join('') + '</ol></section>';
  }
  P.contact = function () {
    var s = S();
    var info = [['Phone', '<a href="tel:' + esc(tel(s.phone)) + '">' + esc(s.phone) + '</a>' + (s.contact_name ? '<br><span class="muted">Ask for ' + esc(s.contact_name) + '</span>' : '')], ['Email', '<a href="mailto:' + esc(s.email) + '">' + esc(s.email) + '</a>']];
    if (wa(s)) info.splice(1, 0, ['WhatsApp', '<a href="' + esc(wa(s)) + '" target="_blank" rel="noopener">Message us on WhatsApp</a>']);
    if (s.hours) info.push(['Hours', esc(s.hours)]);
frame('Contact us', head('Contact us', 'Come and see the doors.', 'Visit the warehouse in Girraween, call, or send us a message.') +
      '<div class="two-col ctc"><div>' + nextUp(s) + visit(s, 'The warehouse') + '</div>' +
      '<div class="ctc-r"><div class="fcard" data-rv><h2>Send us a message</h2>' + closedNote(s) + form('Contact') + '</div>' +
      '<a class="mapc" data-rv href="' + esc(directions(s.company || '', s.address || '')) + '" target="_blank" rel="noopener"><span class="mapc-p" aria-hidden="true"><svg viewBox="0 0 24 32" width="24" height="32"><path d="M12 1C6 1 1.5 5.4 1.5 11.2 1.5 19 12 31 12 31s10.5-12 10.5-19.8C22.5 5.4 18 1 12 1z"/><circle cx="12" cy="11.5" r="4" /></svg></span>' +
      '<span class="mapc-t"><b>' + esc((s.address || '').replace(/,.*/, '')) + '</b><span>' + esc((s.address || '').replace(/^[^,]*,\s*/, '')) + '</span></span><span class="tl">Open in maps <i>' + ARR + '</i></span></a>' +
      '<dl class="ct" data-rv>' + info.map(function (x) { return '<div><dt>' + x[0] + '</dt><dd>' + x[1] + '</dd></div>'; }).join('') + '</dl></div></div>', [['Contact us']], null, false);
    wireForm();
    var ab = new URLSearchParams(location.search).get('about'), ta = app.querySelector('.fcard textarea');
    if (ab && ta && !ta.value) ta.value = 'About ' + ab.slice(0, 120) + ': ';
  };
  P.trade = function () {
    var s = S(), ps = plist(s.trade), first = ps[0] || '';
    // Who it is for, in the trade text's own words (the part before the colon), and what to send.
    var who = (first.match(/^([^:]+):/) || [])[1] || '';
    var whoL = who ? who.split(/,\s*|\s+and\s+/).map(function (x) { return x.trim(); }).filter(Boolean) : [];
    var send = [['Your business', 'Business name and ABN.'], ['How to reach you', 'A phone number, and an email if you prefer.'], ['The job', 'The doors, sizes and quantities you need, or a list from the catalogue.']];
    var pts = [['Made to order', 'Every door is made for your job' + (s.lead_time ? ', ' + s.lead_time + ' from your purchase order.' : '.')], ['One list, one quote', 'Add doors and hardware as you browse, then send us the list.'],
      ['Pick up in Girraween', 'Collect from the warehouse, or talk to us about delivery.'], s.warranty_years ? [s.warranty_years + '-year warranty', 'Against manufacturing defects.'] : null].filter(Boolean);
    frame('Trade enquiries', head('For the trade', 'Trade enquiries', esc(first.replace(/^[^:]+:\s*/, '').replace(/^./, function (c) { return c.toUpperCase(); }))) +
      '<div class="two-col tr"><div data-rv>' +
      (whoL.length ? '<section class="tr-w"><p class="pg-ey">Who it is for</p><ul class="tr-who">' + whoL.map(function (x) { return '<li>' + esc(x.replace(/^./, function (c) { return c.toUpperCase(); })) + '</li>'; }).join('') + '</ul></section>' : '') +
      paras(ps.slice(1).join('\n\n')) +
      '<section class="tr-s"><p class="pg-ey">What to send</p><ol class="tr-sl">' + send.map(function (x, i) { return '<li><i>' + (i + 1) + '</i><b>' + esc(x[0]) + '</b><span>' + esc(x[1]) + '</span></li>'; }).join('') + '</ol></section>' +
      '<ul class="pts">' + pts.map(function (x) { return '<li><b>' + esc(x[0]) + '</b><span>' + esc(x[1]) + '</span></li>'; }).join('') + '</ul></div>' +
      '<div class="fcard" data-rv><h2>Your details</h2>' + closedNote(s) + form('Trade enquiry', '<div class="two"><label>Business name<input name="business" autocomplete="organization" maxlength="200"></label><label>ABN<input name="abn" maxlength="40" inputmode="numeric"></label></div>', 'Send enquiry') + '</div></div>' +
      '<section class="trb" data-rv>' + BADGE + '<div class="trb-t"><p class="pg-ey">Rather talk?</p><h2>Ask for ' + esc(s.contact_name || 'us') + '.</h2><p><a href="tel:' + esc(tel(s.phone)) + '">' + esc(s.phone) + '</a><span>' + esc(s.address || '') + '</span></p></div></section>', [['Trade enquiries']], null, false);
    wireForm();
  };
  P.where = function () {
    var s = S(), rs = (Array.isArray(s.resellers) ? s.resellers : []).filter(function (r) { return r && r.name; });
    var sub = function (a) { var m = String(a || '').match(/([A-Za-z' ]+)\s+NSW/); return m ? m[1].trim().split(/\s+/).slice(-2).join(' ') : ''; };
    var PIN = '<svg viewBox="0 0 24 32" width="16" height="21" aria-hidden="true"><path d="M12 1C6 1 1.5 5.4 1.5 11.2 1.5 19 12 31 12 31s10.5-12 10.5-19.8C22.5 5.4 18 1 12 1z" fill="currentColor"/><circle cx="12" cy="11.5" r="4" fill="#fff"/></svg>';
    frame('Where to buy', head('Where to buy', 'Where to buy', rs.length ? 'Buy direct from our Girraween warehouse, or from these resellers.' : 'Buy direct from our Girraween warehouse.') +
      '<div class="wb">' + visit(s, 'Buy direct') +
      '<section class="wb-r"><h2 class="pg-h2">Resellers. <span>' + (rs.length ? rs.length + ' in Sydney.' : 'Ask us.') + '</span></h2>' +
      (rs.length ? '<div class="ress">' + rs.map(function (r) {
        return '<div class="res" data-rv="c"><p class="res-s">' + PIN + esc(sub(r.address) || 'Reseller') + '</p><h3>' + esc(r.name) + '</h3><p>' + esc(r.address || '') + '</p>' + (r.phone ? '<p><a href="tel:' + esc(tel(r.phone)) + '">' + esc(r.phone) + '</a></p>' : '') + '<a class="tl" href="' + esc(directions(r.name, r.address || '')) + '" target="_blank" rel="noopener">Get directions <i>' + ARR + '</i></a></div>';
      }).join('') + '</div>' : '<div class="res res-a"><h3>Resellers: ask us.</h3><p>Call ' + esc(s.contact_name || 'us') + ' on <a href="tel:' + esc(tel(s.phone)) + '">' + esc(s.phone) + '</a> to find a reseller near your job.</p></div>') +
      '</section></div>', [['Where to buy']], null, false);
  };
  // The quote list: each line on a small stage in its range's tone, its finish, size and quantity as chips you can
  // change, a running count by kind, and the form beside it. Empty, it offers the rooms to start from.
  function byCode(x) { return (C.doors || []).filter(function (d) { return d.code === x.code && d.name === x.name; })[0] || (C.doors || []).filter(function (d) { return d.code === x.code; })[0]; }
  P.quote = function () {
    var s = S();
    frame('Quote list', '<div class="qh" id="qh">' + head('Quote list', 'Your quote list', 'Add doors from the catalogue, then send us the list. We will reply with prices and a delivery date.', '<p class="pg-n" id="qn"></p>') +
      steps(1).replace('class="steps"', 'class="steps steps-l"') + '</div><div class="qt" id="qt"><div id="qlist"></div><div class="qt-f"><div class="qsum" id="qsum" aria-live="polite"></div><div class="fcard" data-rv><h2>Send the list</h2>' + closedNote(s) + form('Quote request', '', 'Send quote request') + '</div></div></div>', [['Quote list']], null, false);
    var box = document.getElementById('qlist'), qt = document.getElementById('qt'), qh = document.getElementById('qh');
    var chip = function (f, i, label, val, opts) {
      if (opts.length > 1) return '<label class="qc"><span>' + esc(label) + '</span><select data-f="' + f + '" data-i="' + i + '">' + (opts.indexOf(val) < 0 && val ? '<option selected>' + esc(val) + '</option>' : '') + opts.map(function (o) { return '<option' + (o === val ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('') + '</select></label>';
      if (f === 'size') return '<label class="qc"><span>' + esc(label) + '</span><input data-f="size" data-i="' + i + '" value="' + esc(val || '') + '" placeholder="Height × width, mm" maxlength="120"></label>';
      return val ? '<span class="qc qc-s"><span>' + label + '</span><b>' + esc(val) + '</b></span>' : '';
    };
    function summary(l) {
      var n = { doors: 0, hardware: 0, timber: 0 };
      l.forEach(function (x) { var d = byCode(x), k = d && findCat(d.category); n[k ? grp(k) : 'doors'] += parseInt(x.qty, 10) || 1; });
      var all = n.doors + n.hardware + n.timber;
      document.getElementById('qn').textContent = all ? all + ' item' + (all === 1 ? '' : 's') + ' on your list' : '';
      document.getElementById('qsum').innerHTML = !all ? '' : '<p class="pg-ey">On your list</p><p class="qsum-n">' + [[n.doors, 'door', 'doors'], [n.hardware, 'hardware', 'hardware'], [n.timber, 'moulding', 'mouldings']].map(function (x) { return '<span' + (x[0] ? '' : ' class="z"') + '><b>' + x[0] + '</b> ' + (x[0] === 1 ? x[1] : x[2]) + '</span>'; }).join('<i></i>') + '</p>' +
        '<p class="qsum-f">' + esc(s.prices_note || 'Prices on request.') + '</p>';
      count();
    }
    function draw() {
      var l = qget(), last = l.length && byCode(l[l.length - 1]), lk = last && findCat(last.category);
      qh.className = 'qh' + (lk ? ' ' + toneOf(lk) : '');
      qt.classList.toggle('q0', !l.length);
      box.innerHTML = !l.length ? '<div class="qempty"><p class="qempty-t">Your list is empty.</p><p>Open any door and choose “Add to quote list”. It stays here while you browse. Start with a room:</p></div><div class="jbs-g">' + jobBlocks(4).join('') + '</div>'
        : '<ul class="ql">' + l.map(function (x, i) {
          var d = byCode(x), k = d && findCat(d.category), g = k ? grp(k) : 'doors', c = codeTag(x);
          var fins = d ? (Array.isArray(d.finishes) ? d.finishes : []).filter(Boolean) : [];
          var fopts = fins.length ? fins : d && g === 'doors' ? (C.timbers || []).filter(function (t) { return !(d.timbers || []).length || d.timbers.indexOf(t.id) > -1; }).map(function (t) { return t.name; }).concat(['Not sure yet']) : [];
          var sz = d ? (d.sizes || []).filter(Boolean) : [], sopts = sz.length ? sz.concat([g === 'doors' ? 'Custom size: tell us in the quote' : 'Other: tell us in the quote']) : [];
          var opts = d ? (Array.isArray(d.options) ? d.options : []).filter(Boolean) : [], lkc = d ? lookOf(d, x.timber, x.option) : '';
          return '<li class="qrow">' + (d ? '<a class="qst ' + toneOf(k) + (lkc ? ' ' + lkc : '') + '" href="' + u('/door/' + esc(d.id) + '/') + '" aria-label="' + esc(x.name) + '">' : '<span class="qst">') + pic(x.photo, '', g === 'doors' ? 'pf-door' : '') + (d ? '</a>' : '</span>') +
            '<div class="qrow-t"><b>' + esc(x.name) + '</b>' + (c ? '<small>' + esc(x.code) + '</small>' : '') + (lkc ? '<em>Colour shown as a guide</em>' : '') +
            '<div class="qcs">' + chip('option', i, d && d.options_label || 'Option', x.option, opts) + chip('timber', i, fins.length ? 'Finish' : 'Timber', x.timber, fopts) + (g === 'doors' || sopts.length ? chip('size', i, 'Size', x.size, sopts) : '') + '</div></div>' +
            '<div class="qq"><button type="button" data-q="-1" data-i="' + i + '" aria-label="One fewer ' + esc(x.name) + '">' + MINUS + '</button><input data-f="qty" data-i="' + i + '" type="number" min="1" max="999" inputmode="numeric" value="' + esc(x.qty) + '" aria-label="Quantity of ' + esc(x.name) + '"><button type="button" data-q="1" data-i="' + i + '" aria-label="One more ' + esc(x.name) + '">' + PLUS + '</button></div>' +
            '<button type="button" class="qrow-x" data-x="' + i + '" aria-label="Remove ' + esc(x.name) + '">' + XI + '</button></li>';
        }).join('') + '</ul>';
      var ims = box.querySelectorAll('img.pi'); for (var j = 0; j < ims.length; j++) if (ims[j].complete) tone(ims[j]);
      summary(l);
    }
    function set(i, f, v, redraw) {
      var l = qget(), x = l[i]; if (!x) return;
      if (f === 'qty') v = Math.min(999, Math.max(1, parseInt(v, 10) || 1));
      x[f] = v;
      if (f === 'timber' || f === 'option') { var d = byCode(x); if (d) x.photo = vphoto(d, x.timber, x.option) || d.photo; }
      qset(l); if (redraw) draw(); else summary(l);
    }
    box.addEventListener('click', function (e) {
      var r = e.target.closest('[data-x]'); if (r) { var l = qget(); l.splice(+r.getAttribute('data-x'), 1); qset(l); draw(); return; }
      var q = e.target.closest('[data-q]'); if (!q) return;
      var i = +q.getAttribute('data-i'), inp = box.querySelector('input[data-f="qty"][data-i="' + i + '"]'), v = Math.min(999, Math.max(1, (parseInt(inp.value, 10) || 1) + +q.getAttribute('data-q')));
      inp.value = v; set(i, 'qty', v);
    });
    box.addEventListener('change', function (e) { var t = e.target, f = t.getAttribute('data-f'); if (!f) return; set(+t.getAttribute('data-i'), f, t.value, f === 'timber' || f === 'option'); });
    draw(); wireForm(); quoteAccount(app.querySelector('.qt-f .fcard'));
  };
  // Search: results as you type, grouped into doors, hardware and mouldings, the matched words underlined.
  // The last five searches are kept on this device, and can be cleared.
  P.search = function () {
    var q0 = (new URLSearchParams(location.search).get('q') || '').trim(), RK = 'rda-recent', s = S();
    var tn = {}; (C.timbers || []).forEach(function (t) { tn[t.id] = t.name; });
    var G = [['doors', 'Doors'], ['hardware', 'Hardware'], ['timber', 'Mouldings']];
    frame('Search', head('Search', 'Search the range', '', '<p class="pg-n" id="sn"></p>') +
      '<form class="search big" id="sq" action="' + u('/search/') + '" role="search"><input name="q" value="' + esc(q0) + '" type="search" aria-label="Search doors, codes, timbers" placeholder="Try a code, a range or a finish" autocomplete="off"><button aria-label="Search">' + LENS + '</button></form>' +
      '<div class="srec" id="srec"></div><div id="sres" aria-live="polite"></div>', [['Search']], null, false);
    var inp = app.querySelector('#sq input'), box = document.getElementById('sres'), rec = document.getElementById('srec'), sn = document.getElementById('sn');
    function find(words) {
      // Only what is written about each item: a door with no timbers listed does not match every timber name.
      return doors().map(function (d) {
        var k = findCat(d.category) || {}, name = (d.name + ' ' + d.code + ' ' + String(d.code).replace(/^RDA /, '')).toLowerCase();
        var hay = [name, d.description, d.category, k.name, d.type, d.glass, (d.sizes || []).join(' '), (d.finishes || []).join(' '), (d.options || []).join(' '),
          (d.timbers || []).map(function (x) { return tn[x] || ''; }).join(' '), (Array.isArray(d.details) ? d.details : []).map(function (x) { return Array.isArray(x) ? x.join(' ') : ''; }).join(' ')].join(' ').toLowerCase();
        if (!words.every(function (w) { return hay.indexOf(w) > -1; })) return null;
        var sc = 0; words.forEach(function (w) { if (name.indexOf(w) > -1) sc += 3; if (String(k.name || '').toLowerCase().indexOf(w) > -1) sc += 2; });
        return [sc, d];
      }).filter(Boolean).sort(function (a, b) { return b[0] - a[0]; }).map(function (x) { return x[1]; });
    }
    var reEsc = function (w) { return w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); };
    function hl(html, words) { // underline the matched words in the card's name (text only, never inside markup)
      var re = new RegExp('(' + words.map(function (w) { return reEsc(esc(w)); }).join('|') + ')', 'gi');
      return html.replace(/(<span class="cd-t"><b>)([^<]*)(<\/b>)/, function (m, a, b, c) { return a + b.replace(re, '<mark class="hl">$1</mark>') + c; });
    }
    function recent() { try { return JSON.parse(localStorage.getItem(RK)) || []; } catch (e) { return []; } }
    function remember(q) { if (!q) return; var l = recent().filter(function (x) { return x.toLowerCase() !== q.toLowerCase(); }); l.unshift(q); try { localStorage.setItem(RK, JSON.stringify(l.slice(0, 5))); } catch (e) {} }
    function drawRecent() {
      var l = recent();
      rec.innerHTML = l.length ? '<span class="srec-l">Recent</span>' + l.map(function (x) { return '<a class="chip" href="' + u('/search/?q=' + encodeURIComponent(x)) + '">' + esc(x) + '</a>'; }).join('') + '<button type="button" class="srec-x" data-clear>Clear</button>' : '';
    }
    var browse = '<div class="pg-sec"><h2 class="pg-h2">Or browse a range.</h2><div class="chipset">' + cats('doors').concat(cats('hardware'), cats('timber')).map(function (k) { return '<a class="chip" href="' + u('/doors/' + esc(k.id) + '/') + '">' + esc(k.name) + '</a>'; }).join('') + '</div></div>';
    function run(q) {
      var words = q.toLowerCase().split(/\s+/).filter(Boolean);
      if (!words.length) { sn.textContent = ''; box.innerHTML = browse; return; }
      var res = find(words), by = {};
      res.forEach(function (d) { var g = grp(findCat(d.category)); (by[g] = by[g] || []).push(d); });
      sn.textContent = res.length + ' result' + (res.length === 1 ? '' : 's') + ' for “' + q + '”';
      if (!res.length) {
        // A timber name that no door lists: point to the timbers rather than a bare "no results".
        var tim = (C.timbers || []).filter(function (t) { return words.some(function (w) { return w.length > 2 && t.name.toLowerCase().indexOf(w) > -1; }); })[0];
        box.innerHTML = '<div class="s0"><p class="s0-t">' + (tim ? esc(tim.name) + ' is one of the timbers we work with.' : 'Nothing matches “' + esc(q) + '”.') + '</p><p>' + (tim ? 'No design is listed under it by name, so ask us which doors suit it. ' + link('/timbers/', 'See the timbers') : 'Try fewer words, or a door code such as 1L. Or start from a room, or ask ' + esc(s.contact_name || 'us') + '.') + '</p>' +
          '<p class="pills"><a class="pill pk" href="tel:' + esc(tel(s.phone)) + '">' + PHONE + 'Call ' + esc(s.contact_name || 'us') + '</a></p></div><div class="jbs-g">' + jobBlocks(4).join('') + '</div>';
        return;
      }
      box.innerHTML = '<nav class="sg-j" aria-label="Result groups">' + G.map(function (g) { var n = (by[g[0]] || []).length; return n ? '<a class="chip" href="#sg-' + g[0] + '">' + g[1] + ' <small>' + n + '</small></a>' : '<span class="chip chip-0">' + g[1] + ' <small>0</small></span>'; }).join('') + '</nav>' +
        G.map(function (g) { var l = by[g[0]] || []; return l.length ? '<section class="sg" id="sg-' + g[0] + '"><h2 class="sg-h">' + g[1] + ' <span>' + l.length + '</span></h2><div class="grid">' + l.map(function (d) { return hl(card(d).replace(' data-rv="c"', ''), words); }).join('') + '</div></section>' : ''; }).join('');
    }
    var t1, t2;
    inp.addEventListener('input', function () {
      clearTimeout(t1); clearTimeout(t2); var q = inp.value.trim();
      t1 = setTimeout(function () { run(q); history.replaceState(null, '', u('/search/' + (q ? '?q=' + encodeURIComponent(q) : ''))); }, 160);
      t2 = setTimeout(function () { remember(q); drawRecent(); }, 1500);
    });
    rec.addEventListener('click', function (e) { if (!e.target.closest('[data-clear]')) return; try { localStorage.removeItem(RK); } catch (x) {} drawRecent(); });
    if (q0) remember(q0);
    drawRecent(); run(q0);
  };
  // A person 1.7 m tall, drawn at the same scale as the door beside it (viewBox height 200 = 1.7 m). Soft, not a pictogram.
  var FIG = '<svg viewBox="0 0 60 200" aria-hidden="true"><g class="fg"><ellipse cx="30.4" cy="11.6" rx="8.2" ry="10.4"/>' +
    '<path d="M26.6 19.5C26.4 25 24.4 27.6 19.6 29 13.8 30.6 11.2 33.8 10.8 39.2L9.2 67C8.8 79 9.4 91.5 10.3 101.6 10.7 106.6 15.1 106.4 15.1 101.8L15.6 71.5C15.9 61.5 16.5 52.5 17.7 46.5L18.4 63C18.8 75.6 18 87.5 17.9 98L19.1 148C19.5 166 20.5 181.5 21 192.6 21.2 196.4 17.6 197.4 15.6 198.3 14.4 199.4 15.2 200 17.2 200H26.4C27.6 200 28 199 28 197.6L28.7 150C28.9 133 29.5 118.5 30.3 110.4 31.2 118.5 32 132.5 32.5 149.5L35 195.8C35.2 198.4 36 199.6 37.6 199.6H47.4C49.2 199.6 49.3 197.8 47.6 196.9 45.4 195.6 44 194.4 43.8 191.4 43.2 179 42.6 163.5 42 147.6L42.4 98C42.2 87.5 41.4 75.6 41.8 63L42.4 46.5C43.6 52.5 44.3 61.5 44.6 71.5L45.1 101.8C45.1 106.4 49.5 106.6 49.9 101.6 50.8 91.5 51.4 79 51 67L49.4 39.2C49 33.8 46.4 30.6 40.6 29 35.8 27.6 33.8 25 33.6 19.5Z"/></g></svg>';
  var BADGE = '<span class="badge-l"><img src="' + u('/static/img/brand/logo-front-720.jpg') + '" alt="The Royal Doors Australia badge, stitched in white on navy" width="720" height="450"></span>';
  P.thanks = function () {
    var k = new URLSearchParams(location.search).get('k') || 'enquiry'; if (['contact', 'enquiry', 'quote request', 'trade enquiry'].indexOf(k.toLowerCase()) < 0) k = 'enquiry';
    frame('Thank you', '<div class="done-pg">' + BADGE +
      '<h1>Thank you.</h1><p class="pg-l">We have your ' + esc(k.toLowerCase()) + (closure(S()) && closure(S()).now ? ' and will reply when we are back, on ' + esc(dayName(closure(S()).back)) + '.' : ' and will be in touch soon.') + '</p>' + nextUp(S(), 'nx-t') + '<p class="nx-ph">Rather talk? Call ' + esc(S().contact_name || 'us') + ' on <a href="tel:' + esc(tel(S().phone)) + '">' + esc(S().phone) + '</a></p><p class="pills"><a class="pill pk" href="' + u('/doors/') + '">Back to the doors <i>' + ARR + '</i></a><a class="pill pl" href="' + u('/') + '">Home</a></p></div>', null, null, false);
  };
  P.notfound = function () {
    frame('Page not found', '<div class="done-pg">' + BADGE + '<p class="pg-ey">Page not found</p><h1>We can’t find that page.</h1><p class="pg-l">Search the range, or start from the doors.</p>' +
      '<form class="search big" action="' + u('/search/') + '" role="search"><input name="q" type="search" aria-label="Search doors, codes, timbers" placeholder="Search doors"><button aria-label="Search"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M15.5 15.5 21 21" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button></form>' +
      '<p class="pills"><a class="pill pk" href="' + u('/doors/') + '">See all doors <i>' + ARR + '</i></a><a class="pill pl" href="' + u('/') + '">Home</a></p></div>', null, null, false);
  };

  // ── quote list and forms ─────────────────────────────────────────────────────
  function qget() { try { return JSON.parse(localStorage.getItem(QKEY)) || []; } catch (e) { return []; } }

  // ── saved (the heart) ───────────────────────────────────────────────────────
  // Doors saved on this device, by id. The header shows how many; /saved/ lists them and adds them all to the quote list.
  var SKEY = 'rda-saved';
  var HEART = '<svg class="ht" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-7.5-10.3A4.2 4.2 0 0 1 12 7.6a4.2 4.2 0 0 1 7.5 2.6c0 5.7-7.5 10.3-7.5 10.3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';
  function sget() { try { var l = JSON.parse(localStorage.getItem(SKEY)); return Array.isArray(l) ? l.filter(function (x) { return typeof x === 'string'; }) : []; } catch (e) { return []; } }
  function sset(l) { try { localStorage.setItem(SKEY, JSON.stringify(l)); } catch (e) {} scount(); }
  function scount() {
    var n = sget().filter(function (id) { return !C || findDoor(id); }).length;
    Array.prototype.forEach.call(document.querySelectorAll('.svh'), function (a) { a.querySelector('.svn').textContent = n; a.classList.toggle('has', n > 0); a.setAttribute('aria-label', 'Saved, ' + n + ' item' + (n === 1 ? '' : 's')); });
  }
  function heart(d) {
    var on = sget().indexOf(d.id) > -1;
    return '<button type="button" class="sv' + (on ? ' on' : '') + '" data-sv="' + esc(d.id) + '" aria-pressed="' + on + '" aria-label="Save ' + esc(d.name) + '">' + HEART + '</button>';
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-sv]'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    var id = b.getAttribute('data-sv'), l = sget(), i = l.indexOf(id), on = i < 0;
    if (on) l.push(id); else l.splice(i, 1); sset(l);
    Array.prototype.forEach.call(document.querySelectorAll('[data-sv="' + id.replace(/"/g, '') + '"]'), function (x) { x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
    var st = app.querySelector('.sv-st'); if (st) st.textContent = on ? 'Saved.' : 'Removed from your saved list.';
    if (!on && b.closest('.svc') && path() === '/saved/') { var c = b.closest('.svc'); c.parentNode.removeChild(c); if (!app.querySelector('.svc')) P.saved(); }
  });
  P.saved = function () {
    var ds = sget().map(findDoor).filter(Boolean);
    frame('Saved', head('Saved on this device', 'Saved. <span>' + (ds.length ? '<span class="num">' + ds.length + '</span> ' + (ds.length === 1 ? 'item' : 'items') : 'Nothing yet') + '.</span>',
      ds.length ? 'Doors and hardware you saved with the heart. Add them all to your quote list in one go: each goes in with its first finish and size, and you can tell us what you want in your message.' : 'Tap the heart on any door or handle to keep it here while you decide. Saved items stay on this device only.') +
      (ds.length ? '<p class="pills sv-a"><button type="button" class="pill pk" id="sv-all">Add all to quote list <i>' + ARR + '</i></button><a class="pill pl" href="' + u('/quote/') + '">Your quote list</a></p><p class="sv-st" role="status"></p>' +
        '<div class="grid">' + ds.map(function (d) { return '<div class="svc">' + card(d).replace(' data-rv="c"', '') + heart(d) + '</div>'; }).join('') + '</div>'
        : '<p class="pills"><a class="pill pk" href="' + u('/doors/') + '">Browse the doors <i>' + ARR + '</i></a><a class="pill pl" href="' + u('/hardware/') + '">Hardware</a></p>'), [['Saved']], null, false);
    var all = app.querySelector('#sv-all');
    if (all) all.addEventListener('click', function () {
      var l = qget(), have = {}; l.forEach(function (x) { have[x.code] = 1; }); var n = 0;
      sget().map(findDoor).filter(Boolean).forEach(function (d) {
        if (have[d.code]) return; n++;
        l.push({ code: d.code, name: d.name, photo: d.photo, size: (d.sizes || [])[0] || '', timber: ((Array.isArray(d.finishes) ? d.finishes : [])[0]) || '', option: ((Array.isArray(d.options) ? d.options : [])[0]) || '', qty: 1 });
      });
      qset(l);
      app.querySelector('.sv-st').innerHTML = (n ? n + ' added to your quote list.' : 'They are all on your quote list already.') + ' <a href="' + u('/quote/') + '">Review your list</a>';
    });
  };
  // How to get it: only standing facts. Doors are made to order; hardware availability is a question for us.
  function htg(d, hw) {
    var s = S(), dir = directions(s.company || '', s.address || '');
    var first = !hw ? '<b>Made to order</b>' + (s.lead_time ? '<span>' + esc(s.lead_time) + ' from your purchase order</span>' : '')
      : STOCK[d.stock] ? '<b>' + STOCK[d.stock] + '</b>' : '<b>Availability: ask us</b><span>We will tell you with your quote</span>';
    return '<section class="htg" aria-labelledby="htg-h"><h2 id="htg-h">How to get it</h2><ul>' +
      '<li><i aria-hidden="true"></i><p>' + first + '</p></li>' +
      '<li><i aria-hidden="true"></i><p><b>Pick up from our ' + esc(suburb(s.address)) + ' warehouse</b><span>' + esc(s.address || '') + ' · <a href="' + esc(dir) + '" target="_blank" rel="noopener">Get directions</a></span></p></li>' +
      '<li><i aria-hidden="true"></i><p><b>Delivery: talk to us</b><span><a href="' + u('/delivery/') + '">About delivery</a> · <a href="tel:' + esc(tel(s.phone)) + '">' + esc(s.phone) + '</a></span></p></li></ul></section>';
  }
  // All media: every picture of the door, large, in a full-screen viewer. Escape or the close button returns you.
  function allMedia(d, views, opener) {
    var seen = {}, items = views.filter(function (v) { var k = v.t === 'zoom' ? 'zoom' : v.ph; if (v.t === 'person' || v.t === 'wall' || seen[k]) return false; seen[k] = 1; return true; });
    var box = document.createElement('div'); box.className = 'amv'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'All media: ' + d.name);
    box.innerHTML = '<div class="amv-h"><p><b>' + esc(d.name) + '</b> All media</p><button type="button" class="amv-x" aria-label="Close">' + XI + '</button></div><div class="amv-g">' +
      items.map(function (v) { return '<figure class="amv-f amv-' + v.t + '"><span class="amv-i"><img src="' + esc(img(v.ph)) + '" alt="' + esc(v.l) + '" loading="lazy"></span><figcaption>' + esc(v.t === 'front' ? 'Front, from the catalogue' : v.t === 'zoom' ? v.l + ' (2.5× crop)' : v.t === 'scene' ? v.l + ' · ' + v.s : v.l) + '</figcaption></figure>'; }).join('') + '</div>';
    document.body.appendChild(box); document.documentElement.classList.add('amv-on');
    var x = box.querySelector('.amv-x'); x.focus();
    var close = function () { document.removeEventListener('keydown', key); box.remove(); document.documentElement.classList.remove('amv-on'); if (opener) opener.focus(); };
    var key = function (e) { if (e.key === 'Escape') close(); if (e.key === 'Tab') { e.preventDefault(); x.focus(); } };
    document.addEventListener('keydown', key); x.addEventListener('click', close);
  }
  function qset(l) { try { localStorage.setItem(QKEY, JSON.stringify(l)); } catch (e) {} count(); }
  // The number on the header's quote button; it gives a small pulse when something is added.
  // After an add, the quote list button takes the colour of the door's range for two seconds, once.
  function flashQ(tn) {
    var l = document.querySelectorAll('.qbtn,.tb-q,.rq'); for (var i = 0; i < l.length; i++) { var x = l[i]; x.classList.remove('qf'); x.className = x.className.replace(/\bt-[a-z]+\b/g, '').trim(); void x.offsetWidth; x.classList.add(tn, 'qf'); }
    clearTimeout(flashQ.t); flashQ.t = setTimeout(function () { for (var j = 0; j < l.length; j++) l[j].classList.remove('qf', tn); }, 2100);
  }
  function count() {
    var el = document.getElementById('qcount'); if (!el) return;
    var n = qget().reduce(function (a, x) { return a + (parseInt(x.qty, 10) || 1); }, 0), was = el.getAttribute('data-n');
    el.textContent = n; el.setAttribute('data-n', n);
    var tn = document.querySelectorAll('.qn'); for (var i = 0; i < tn.length; i++) { tn[i].textContent = n; tn[i].classList.toggle('z', !n); }
    var tq = document.querySelectorAll('.tb-q'); for (var j = 0; j < tq.length; j++) tq[j].classList.toggle('has', n > 0);
    if (was !== null && n > +was) { [el].concat([].slice.call(tn)).forEach(function (x) { x.classList.remove('bump'); void x.offsetWidth; x.classList.add('bump'); }); }
  }
  function wireForm() {
    var f = app.querySelector('form.form'); if (!f) return;
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      if (f.website.value) return;
      var kind = f.getAttribute('data-kind'), isQuote = kind === 'Quote request';
      var v = function (n) { return f[n] ? f[n].value.trim() : ''; };
      var row = { kind: kind, name: v('name'), phone: v('phone'), email: v('email') || null, suburb: v('suburb') || null, business: v('business') || null, abn: v('abn') || null, message: ((v('heard') ? 'Heard about us: ' + v('heard') + '\n\n' : '') + v('message')).slice(0, 3000) || null,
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

  // ── builder accounts ─────────────────────────────────────────────────────────
  // Sign in with Google or an emailed 6-digit code. Everything a builder sees comes from the acct_* database functions,
  // which only ever return their own orders. The sign-in library is loaded only when it is needed.
  var ACC = CFG.accounts || {}, ACC_ON = !!(SB && (ACC.google || ACC.email));
  var VQ = (function () { var s = document.currentScript && document.currentScript.src || ''; var i = s.indexOf('?'); return i > -1 ? s.slice(i) : ''; })();
  var SREF = (function () { try { return new URL(CFG.supabaseUrl).hostname.split('.')[0]; } catch (e) { return ''; } })();
  var AUTH = null, AUTHP = null;
  function auth() {
    if (AUTH) return Promise.resolve(AUTH);
    if (AUTHP) return AUTHP;
    AUTHP = new Promise(function (ok, no) {
      if (window.supabase) return ok();
      var sc = document.createElement('script'); sc.src = u('/static/js/vendor/supabase.js') + VQ; sc.onload = ok; sc.onerror = function () { AUTHP = null; no(new Error('Could not load sign-in')); };
      document.head.appendChild(sc);
    }).then(function () {
      AUTH = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' } });
      return AUTH;
    });
    return AUTHP;
  }
  function hasSession() { try { return !!(SREF && localStorage.getItem('sb-' + SREF + '-auth-token')); } catch (e) { return false; } }
  function rpc(n, a) { return auth().then(function (c) { return c.rpc(n, a || {}); }).then(function (r) { if (r.error) throw r.error; return r.data; }); }
  function errText(e) { var m = String(e && e.message || e || ''); return /^[A-Z][^<>]{2,120}$/.test(m) && !/JWT|token|fetch|network|relation|permission|function/i.test(m) ? m : 'Something went wrong. Please try again, or call us.'; }
  var ASTEP = [['new', 'Sent'], ['quoted', 'Priced'], ['ordered', 'Ordered'], ['making', 'Being made'], ['ready', 'Ready'], ['delivered', 'Delivered']];
  var ANAME = { closed: 'Done' }; ASTEP.forEach(function (x) { ANAME[x[0]] = x[1]; });
  function aSteps(st, cls) {
    var i = -1; ASTEP.forEach(function (x, j) { if (x[0] === st) i = j; }); if (st === 'closed') i = ASTEP.length;
    return '<span class="ast' + (cls ? ' ' + cls : '') + '" aria-hidden="true">' + ASTEP.map(function (x, j) { return '<i' + (j < i ? ' class="on"' : j === i ? ' class="on now"' : '') + '></i>'; }).join('') + '</span>';
  }
  function aDay(t) { var d = new Date(t); return isNaN(d) ? '' : d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }); }
  function aWhen(t) { var d = new Date(t); return isNaN(d) ? '' : d.toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); }
  function aMoney(n) { n = +n || 0; return '$' + n.toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  // Orders are made plain before they are shown: items become flat text with a whole-number quantity.
  function sv(v) { return v == null || typeof v === 'object' ? '' : String(v).slice(0, 300); }
  function cleanOrders(os) {
    return (Array.isArray(os) ? os : []).filter(function (o) { return o && typeof o === 'object'; }).map(function (o) {
      o.items = (Array.isArray(o.items) ? o.items : []).slice(0, 100).map(function (x) { x = x && typeof x === 'object' ? x : {}; var q = parseInt(sv(x.qty), 10); return { code: sv(x.code), name: sv(x.name), option: sv(x.option), size: sv(x.size), timber: sv(x.timber), qty: q >= 1 && q <= 999 ? q : 1 }; });
      ['address', 'need_by', 'message', 'status', 'kind'].forEach(function (k) { if (o[k] != null && typeof o[k] !== 'string') o[k] = ''; });
      return o;
    });
  }
  function aItems(o) { var l = Array.isArray(o.items) ? o.items : []; var n = l.reduce(function (a, x) { return a + (parseInt(x && x.qty, 10) || 1); }, 0); return n ? n + (n === 1 ? ' item' : ' items') : ''; }
  function aTag(st) { return '<span class="atag at-' + esc(st) + '">' + esc(ANAME[st] || st) + '</span>'; }
  function aTabs(on) {
    return '<nav class="atabs" aria-label="Your account">' + [['', 'Orders'], ['me', 'Me & job sites']].map(function (t) {
      return '<a href="' + u('/account/' + (t[0] ? '?v=' + t[0] : '')) + '"' + (t[0] === on ? ' class="on" aria-current="page"' : '') + '>' + t[1] + '</a>'; }).join('') +
      '<a href="' + u('/quote/') + '">Quote list <b class="qn">0</b></a></nav>';
  }
  function aFrame(title, body, crumb) { frame(title, head('Trade account', title, '') + body, crumb || [['Your account']], null, false); count(); }
  function signedOut(msg) {
    if (!ACC_ON) return aFrame('Your account', '<p class="lead-s">Trade accounts are coming soon. For now, send your quote list or call us.</p><p class="pills"><a class="pill pk" href="' + u('/quote/') + '">Your quote list</a></p>');
    aFrame('Your orders, in one place', '<div class="acard asi">' + (msg ? '<p class="amsg" role="status">' + esc(msg) + '</p>' : '') +
      '<p class="lead-s">See every order, its invoice and when it is coming. No password to remember.</p>' +
      (ACC.google ? '<button type="button" class="gbtn" id="ag"><svg viewBox="0 0 48 48" width="22" height="22" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.6 10.7l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/></svg>Continue with Google</button>' : '') +
      (ACC.google && ACC.email ? '<p class="aor"><span>or</span></p>' : '') +
      (ACC.email ? '<form class="aform" id="ae"><label>Email<input name="email" type="email" required maxlength="200" autocomplete="email" placeholder="you@yourbusiness.com.au"></label><button class="pill pk">Email me a code</button></form>' +
        '<form class="aform" id="ac" hidden><p class="amsg" id="acm"></p><label>6-digit code<input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6,8}" maxlength="8" required></label><button class="pill pk">Sign in</button><button type="button" class="alink" id="acb">Use a different email</button></form>' : '') +
      '<p class="aerr" id="aerr" role="alert" hidden></p><p class="afine">New here? Signing in makes your account. Royal Doors only uses your details for your orders. <a href="' + u('/terms/') + '#privacy">Privacy</a></p></div>');
    var er = document.getElementById('aerr'), bad = function (e) { er.textContent = errText(e); er.hidden = false; };
    var g = document.getElementById('ag');
    if (g) g.onclick = function () { g.disabled = true; auth().then(function (c) { return c.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + u('/account/') } }); }).then(function (r) { if (r.error) throw r.error; }).catch(function (e) { g.disabled = false; bad(e); }); };
    var fe = document.getElementById('ae'), fc = document.getElementById('ac'), mail = '';
    if (fe) fe.onsubmit = function (e) {
      e.preventDefault(); var b = fe.querySelector('button'); b.disabled = true; er.hidden = true; mail = fe.email.value.trim();
      auth().then(function (c) { return c.auth.signInWithOtp({ email: mail, options: { shouldCreateUser: true } }); }).then(function (r) {
        b.disabled = false; if (r.error) throw r.error;
        fe.hidden = true; fc.hidden = false; document.getElementById('acm').textContent = 'We emailed a code to ' + mail + '. It can take a minute; check spam too.'; fc.code.focus();
      }).catch(function (x) { b.disabled = false; bad(/rate|seconds/i.test(String(x && x.message)) ? 'Please wait a minute before asking for another code.' : x); });
    };
    if (fc) {
      fc.onsubmit = function (e) {
        e.preventDefault(); var b = fc.querySelector('button'); b.disabled = true; er.hidden = true;
        auth().then(function (c) { return c.auth.verifyOtp({ email: mail, token: fc.code.value.trim(), type: 'email' }); }).then(function (r) {
          if (r.error) throw r.error; var back = sessionStorage.getItem('rda-acct-back'); sessionStorage.removeItem('rda-acct-back'); go(back === '/quote/' ? '/quote/' : '/account/');
        }).catch(function () { b.disabled = false; bad('That code did not work. Check it, or ask for a new one.'); });
      };
      document.getElementById('acb').onclick = function () { fc.hidden = true; fe.hidden = false; };
    }
  }
  P.account = function () {
    if (window.top !== window.self) { app.innerHTML = ''; return; } // the account page never works inside another site's frame
    var q = new URLSearchParams(location.search), v = q.get('v') || '', oid = q.get('o') || '';
    if (!SB) return signedOut();
    frame('Your account', head('Trade account', 'Your account', '') + '<p class="loading">Loading…</p>', [['Your account']], null, false);
    auth().then(function (c) {
      return c.auth.getSession().then(function (r) {
        // Back from Google: the library finishes the sign-in from the address, then the page is shown without the code in it.
        if (/[?&]code=/.test(location.search)) history.replaceState(null, '', u('/account/'));
        if (!r.data.session) return signedOut(q.get('error_description') ? 'Sign-in did not finish. Please try again.' : '');
        return rpc('acct_me').then(function (me) {
          if (me.admin) return aFrame('You are the admin', '<div class="acard"><p class="lead-s">This is the Royal Doors admin login, not a builder account.</p><p class="pills"><a class="pill pk" href="' + u('/admin/') + '">Open the admin</a><button type="button" class="pill pl" id="aso">Sign out</button></p></div>'), wireOut();
          if (v === 'me') return aMe(me);
          if (/^\d{1,12}$/.test(oid)) return aOrder(me, +oid);
          return aOrders(me);
        });
      });
    }).catch(function (e) { aFrame('Your account', '<div class="acard"><p class="aerr">' + esc(errText(e)) + '</p><p class="pills"><a class="pill pk" href="' + u('/account/') + '">Try again</a></p></div>'); });
  };
  function wireOut() {
    var b = document.getElementById('aso'); if (b) b.onclick = function () { auth().then(function (c) { return c.auth.signOut(); }).then(function () { acctLinks(); go('/account/'); }); };
  }
  function needPhone(me) { return !me.phone || !me.name; }
  function profileForm(me, first) {
    return '<form class="aform aprof" id="ap">' + (first ? '<p class="lead-s">One time only: so Bala knows who you are and can call you about your order.</p>' : '') +
      '<label>Your name<input name="name" required maxlength="200" autocomplete="name" value="' + esc(me.name || '') + '"></label>' +
      '<label>Mobile<input name="phone" type="tel" required maxlength="60" autocomplete="tel" value="' + esc(me.phone || '') + '"></label>' +
      '<label>Business <small>optional</small><input name="business" maxlength="200" autocomplete="organization" value="' + esc(me.business || '') + '"></label>' +
      '<label>ABN <small>optional</small><input name="abn" inputmode="numeric" maxlength="40" value="' + esc(me.abn || '') + '"></label>' +
      '<p class="aerr" hidden role="alert"></p><button class="pill pk">' + (first ? 'Save and continue' : 'Save') + '</button></form>';
  }
  function wireProfile(after) {
    var f = document.getElementById('ap'); if (!f) return;
    f.onsubmit = function (e) {
      e.preventDefault(); var b = f.querySelector('button'), er = f.querySelector('.aerr'); b.disabled = true; er.hidden = true;
      var ph = f.phone.value.replace(/[^0-9+]/g, '');
      if (ph.length < 8) { b.disabled = false; er.textContent = 'Please check the mobile number.'; er.hidden = false; return; }
      rpc('acct_save', { p: { name: f.name.value, phone: f.phone.value, business: f.business.value, abn: f.abn.value } }).then(after).catch(function (x) { b.disabled = false; er.textContent = errText(x); er.hidden = false; });
    };
  }
  function aOrders(me) {
    if (needPhone(me)) { aFrame('Welcome', '<div class="acard">' + profileForm(me, true) + '</div>'); return wireProfile(function () { render(); }); }
    rpc('acct_orders').then(function (os) { os = cleanOrders(os);
      var open = os.filter(function (o) { return ['delivered', 'closed'].indexOf(o.status) < 0; }), past = os.filter(function (o) { return open.indexOf(o) < 0; });
      var card = function (o, big) {
        var inv = (o.invoices || []).filter(function (i) { return !i.paid; }), late = inv.some(function (i) { return i.due_date && i.due_date < sydToday(); });
        return '<a class="aord' + (big ? ' big' : '') + ' at-' + esc(o.status) + '" href="' + u('/account/?o=' + o.id) + '"><span class="aord-h">' + aTag(o.status) + '<span class="aord-n">#' + o.id + (aItems(o) ? ' · ' + aItems(o) : '') + '</span></span>' +
          '<b class="aord-t">' + esc(o.status === 'ready' ? 'Ready in the warehouse' : o.status === 'making' ? 'Being made' : o.status === 'ordered' ? 'Ordered' : o.status === 'quoted' ? 'Priced: check your messages' : o.status === 'new' ? 'Sent to Royal Doors' : ANAME[o.status] || '') + '</b>' +
          '<span class="aord-m">' + esc(o.address || 'Address to confirm') + (o.need_by ? ' · need: ' + esc(o.need_by) : '') + (o.due_date ? ' · due about ' + esc(aDay(o.due_date + 'T12:00:00')) : '') + '</span>' +
          aSteps(o.status) + (inv.length ? '<span class="aord-i' + (late ? ' late' : '') + '">Invoice ' + aMoney(inv[0].amount) + (inv[0].due_date ? ' · due ' + esc(aDay(inv[0].due_date + 'T12:00:00')) : '') + '</span>' : '') + '</a>';
      };
      aFrame('Your orders', aTabs('') +
        (open.length ? '<section class="asec"><h2 class="pg-h2">On the way. <span>' + open.length + ' open</span></h2><div class="aords">' + open.map(function (o) { return card(o, true); }).join('') + '</div></section>'
          : '<div class="acard"><p class="lead-s">No open orders. Build a quote list and send it from here, or tell Bala on WhatsApp: he can add it to your account.</p><p class="pills"><a class="pill pk" href="' + u('/doors/') + '">Browse doors</a></p></div>') +
        (past.length ? '<section class="asec"><h2 class="pg-h2">Past orders.</h2><div class="aords past">' + past.map(function (o) { return card(o, false); }).join('') + '</div></section>' : '') +
        (me.linked ? '' : '<form class="acard aform aclaim" id="acl"><h2 class="pg-h2">Ordered from us before?</h2><p class="afine">Ask Bala for an invite code. He sends it to the number he has for you. Type it here and your past orders, invoices and job sites join this account.</p>' +
          '<label>Invite code<input name="code" required maxlength="20" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX"></label><p class="aerr" hidden role="alert"></p><button class="pill pk">Add my past orders</button></form>'));
      var cf = document.getElementById('acl');
      if (cf) cf.onsubmit = function (e) {
        e.preventDefault(); var b = cf.querySelector('button'), er = cf.querySelector('.aerr'); b.disabled = true; er.hidden = true;
        rpc('acct_claim', { p_code: cf.code.value }).then(function (ok) {
          if (ok) return go('/account/');
          b.disabled = false; er.textContent = 'That code did not work. Check it, or ask Bala for a new one. (5 tries a day.)'; er.hidden = false;
        }).catch(function (x) { b.disabled = false; er.textContent = errText(x); er.hidden = false; });
      };
    }).catch(function (e) { aFrame('Your orders', aTabs('') + '<p class="aerr">' + esc(errText(e)) + '</p>'); });
  }
  function openDoc(path, btn) {
    var w = window.open('', '_blank'); btn.disabled = true;
    auth().then(function (c) { return c.storage.from('docs').createSignedUrl(path, 300); }).then(function (r) {
      btn.disabled = false; if (r.error || !r.data) throw r.error || new Error('no url');
      var url = r.data.signedUrl; if (new URL(url).origin !== SBO) throw new Error('bad url');
      if (w) { w.opener = null; w.location = url; } else location.href = url;
    }).catch(function () { btn.disabled = false; if (w) w.close(); alert('Could not open that file. Please try again.'); });
  }
  function aOrder(me, id) {
    rpc('acct_orders').then(function (os) { os = cleanOrders(os);
      var o = os.filter(function (x) { return x.id === id; })[0];
      if (!o) return aFrame('Order not found', aTabs('') + '<p class="lead-s">That order is not on your account.</p>', [['Your account', '/account/'], ['Order']]);
      var seen = {}, tl = (Array.isArray(o.log) ? o.log.slice().reverse() : []).filter(function (x) { if (seen[x.status]) return false; seen[x.status] = 1; return true; }).reverse();
      var docs = (o.invoices || []).map(function (i) {
        return '<div class="adoc"><span class="adoc-i pdf">INV</span><span class="adoc-t"><b>Invoice ' + aMoney(i.amount) + '</b><span>' + (i.paid ? '<em class="ok">Paid</em>' : i.due_date ? 'Due ' + esc(aDay(i.due_date + 'T12:00:00')) : 'Not paid yet') + '</span></span>' +
          (i.file_path ? '<button type="button" class="pill pl" data-doc="' + esc(i.file_path) + '">Open</button>' : '') + '</div>';
      }).join('') + (o.docket && o.docket_path ? '<div class="adoc"><span class="adoc-i dk"></span><span class="adoc-t"><b>Signed docket</b><span>Photo taken on delivery</span></span><button type="button" class="pill pl" data-doc="' + esc(o.docket_path) + '">Open</button></div>' : '');
      var items = (Array.isArray(o.items) ? o.items : []).map(function (x) { x = x || {}; return '<li><b>' + esc(x.qty || 1) + ' ×</b> ' + esc(String((x.code || '') + ' ' + (x.name || '')).trim()) + '<span>' + esc([x.option, x.size, x.timber].filter(Boolean).join(' · ')) + '</span></li>'; }).join('');
      var canChange = ['delivered', 'closed'].indexOf(o.status) < 0;
      aFrame('Order #' + o.id, aTabs('') + '<div class="aod">' +
        '<div class="acard"><p class="aod-h">' + aTag(o.status) + '<span>' + ({ whatsapp: 'Ordered on WhatsApp · ', phone: 'Ordered by phone · ', 'in person': 'Ordered in person · ', email: 'Ordered by email · ' }[o.via] || '') + esc(aDay(o.created_at)) + '</span></p>' + aSteps(o.status, 'big') +
          '<ol class="atl">' + tl.map(function (x) { return '<li><b>' + esc(ANAME[x.status] || x.status) + '</b><span>' + esc(aWhen(x.at)) + '</span></li>'; }).join('') + '</ol></div>' +
        (docs ? '<div class="adocs">' + docs + '</div>' : '') +
        '<section class="asec"><h2 class="pg-h2">In this order.</h2>' + (items ? '<ul class="ait">' + items + '</ul>' : '<p class="lead-s">' + esc(o.message || 'Details with Bala.') + '</p>') +
          '<p class="aod-a"><b>' + (/pick-up/i.test(o.address || '') ? 'Pick-up' : 'Deliver to') + '</b> ' + esc(o.address || 'To confirm with Bala') + (o.need_by ? '<br><b>Needed</b> ' + esc(o.need_by) : '') + '</p></section>' +
        ((o.changes || []).length ? '<section class="asec"><h2 class="pg-h2">Changes you asked for.</h2><ul class="ach">' + o.changes.map(function (c) { return '<li><span>' + esc(aWhen(c.at)) + (c.done ? ' · <em class="ok">done</em>' : ' · waiting for Bala') + '</span>' + esc(c.message) + '</li>'; }).join('') + '</ul></section>' : '') +
        (canChange ? '<form class="aform acard" id="acg"><h2 class="pg-h2">Need a change?</h2><label>What should change?<textarea name="m" rows="3" maxlength="1000" required placeholder="e.g. Make it 3 doors, not 2. Or: deliver Friday instead."></textarea></label><p class="aerr" hidden role="alert"></p><button class="pill pk">Send to Bala</button><p class="afine">Bala gets an alert on his phone. For anything urgent, call ' + esc(S().phone || '') + '.</p></form>' : '') +
        ((o.items || []).length ? '<p class="pills"><button type="button" class="pill pl" id="aga">Order these again</button></p>' : '') + '</div>', [['Your account', '/account/'], ['Order #' + o.id]]);
      app.querySelectorAll('[data-doc]').forEach(function (b) { b.onclick = function () { openDoc(b.getAttribute('data-doc'), b); }; });
      var g = document.getElementById('aga');
      if (g) g.onclick = function () {
        var l = qget(); (o.items || []).forEach(function (x) { if (x && x.name) l.push({ code: String(x.code || ''), name: String(x.name), option: x.option || '', size: String(x.size || ''), timber: String(x.timber || ''), qty: Math.min(999, Math.max(1, parseInt(x.qty, 10) || 1)) }); });
        qset(l.slice(0, 100)); go('/quote/');
      };
      var f = document.getElementById('acg');
      if (f) f.onsubmit = function (e) {
        e.preventDefault(); var b = f.querySelector('button'), er = f.querySelector('.aerr'); b.disabled = true; er.hidden = true;
        rpc('acct_change', { p_order: o.id, p_message: f.m.value }).then(function () { render(); }).catch(function (x) { b.disabled = false; er.textContent = errText(x); er.hidden = false; });
      };
    }).catch(function (e) { aFrame('Your order', aTabs('') + '<p class="aerr">' + esc(errText(e)) + '</p>'); });
  }
  function aMe(me) {
    var ads = me.addresses || [];
    aFrame('Me & job sites', aTabs('me') + '<div class="ame"><section class="acard"><h2 class="pg-h2">Your details.</h2><p class="afine">Signed in as ' + esc(me.email || '') + (me.terms_days ? ' · payment terms ' + me.terms_days + ' days' : '') + '</p>' + profileForm(me, false) + '</section>' +
      '<section class="acard"><h2 class="pg-h2">Job sites.</h2><ul class="asites">' + ads.map(function (a) {
        return '<li><span><b>' + esc(a.label || 'Job site') + '</b>' + (a.is_default ? ' <em class="atag">Default</em>' : '') + '<br>' + esc(a.line) + '</span><span class="asb">' + '<button type="button" class="alink" data-ed="' + a.id + '">Edit</button>' + (a.is_default ? '' : '<button type="button" class="alink" data-def="' + a.id + '">Make default</button>') + '<button type="button" class="alink" data-del="' + a.id + '">Remove</button></span></li>';
      }).join('') + '</ul><form class="aform" id="asf"><label>Name <small>e.g. Blacktown site</small><input name="label" maxlength="60"></label><label>Address<input name="line" required maxlength="300" autocomplete="street-address" placeholder="Street, suburb"></label><p class="aerr" hidden role="alert"></p><button class="pill pk">Add job site</button></form></section>' +
      '<section class="acard"><p class="pills"><button type="button" class="pill pl" id="aso">Sign out</button><button type="button" class="alink adel" id="adl">Delete my account</button></p><p class="afine">Deleting removes your login and job sites. Royal Doors keeps a record of past orders and invoices for the business, as the law requires.</p></section></div>', [['Your account', '/account/'], ['Me']]);
    wireProfile(function () { render(); }); wireOut();
    var addr = function (p, el) { el && (el.disabled = true); rpc('acct_address', { p: p }).then(function () { render(); }).catch(function (x) { el && (el.disabled = false); alert(errText(x)); }); };
    app.querySelectorAll('[data-def]').forEach(function (b) { var a = ads.filter(function (x) { return String(x.id) === b.getAttribute('data-def'); })[0]; b.onclick = function () { addr({ id: a.id, label: a.label, line: a.line, is_default: true }, b); }; });
    app.querySelectorAll('[data-del]').forEach(function (b) { b.onclick = function () { if (confirm('Remove this job site?')) addr({ id: b.getAttribute('data-del'), delete: 'true' }, b); }; });
    var sf = document.getElementById('asf');
    app.querySelectorAll('[data-ed]').forEach(function (b) { var a = ads.filter(function (x) { return String(x.id) === b.getAttribute('data-ed'); })[0]; b.onclick = function () {
      sf.dataset.id = a.id; sf.label.value = a.label || ''; sf.line.value = a.line || ''; sf.querySelector('button').textContent = 'Save job site'; sf.line.focus(); sf.scrollIntoView({ block: 'center' });
    }; });
    sf.onsubmit = function (e) { e.preventDefault(); var id = sf.dataset.id, a = id && ads.filter(function (x) { return String(x.id) === id; })[0]; addr({ id: id || '', label: sf.label.value, line: sf.line.value, is_default: !!(a && a.is_default) }, sf.querySelector('button')); };
    document.getElementById('adl').onclick = function () {
      if (!confirm('Delete your account? You will be signed out and your job sites removed.')) return;
      rpc('acct_delete').then(function () { return auth().then(function (c) { return c.auth.signOut(); }); }).then(function () { acctLinks(); go('/account/'); }).catch(function (x) { alert(errText(x)); });
    };
  }
  // The quote list, when signed in: send it in two taps to a saved job site.
  function quoteAccount(card) {
    if (!ACC_ON) return;
    if (!hasSession()) {
      var p = document.createElement('p'); p.className = 'qacc';
      p.innerHTML = 'Have a trade account? <a href="' + u('/account/') + '" id="qsi">Sign in</a> to send it in two taps and track it.';
      card.insertBefore(p, card.firstChild.nextSibling);
      document.getElementById('qsi').onclick = function () { try { sessionStorage.setItem('rda-acct-back', '/quote/'); } catch (e) {} };
      return;
    }
    rpc('acct_me').then(function (me) {
      if (me.admin || !document.body.contains(card)) return;
      if (needPhone(me)) { card.insertAdjacentHTML('afterbegin', '<p class="qacc">Signed in. <a href="' + u('/account/') + '">Add your mobile number</a> to send from your account.</p>'); return; }
      var ads = me.addresses || [];
      card.innerHTML = '<h2>Send the list</h2><p class="qacc">Signed in as <b>' + esc(me.name) + '</b>' + (me.business ? ', ' + esc(me.business) : '') + ' · ' + esc(me.phone) + '</p>' +
        '<form class="aform" id="qa"><fieldset><legend>Where is it going?</legend>' + ads.map(function (a, i) { return '<label class="aopt"><input type="radio" name="ad" value="' + a.id + '"' + (a.is_default || i === 0 ? ' checked' : '') + '><span><b>' + esc(a.label || 'Job site') + '</b>' + esc(a.line) + '</span></label>'; }).join('') +
        '<label class="aopt"><input type="radio" name="ad" value="pickup"' + (ads.length ? '' : ' checked') + '><span><b>I will pick it up</b>From the ' + esc(suburb(S().address)) + ' warehouse</span></label><a class="alink" href="' + u('/account/?v=me') + '">+ Add a job site</a></fieldset>' +
        '<fieldset><legend>When do you need it?</legend><div class="achips">' + ['ASAP', 'Within a month', 'In 2–3 months', 'Not sure yet'].map(function (x, i) { return '<label><input type="radio" name="nb" value="' + x + '"' + (i === 1 ? ' checked' : '') + '><span>' + x + '</span></label>'; }).join('') + '</div></fieldset>' +
        '<label>Anything else? <small>optional</small><textarea name="m" rows="2" maxlength="3000"></textarea></label><p class="aerr" hidden role="alert"></p><button class="pill pk">Send to Royal Doors</button>' +
        '<p class="afine">Bala replies with prices. You can follow it in <a href="' + u('/account/') + '">your orders</a>.</p></form>';
      var f = document.getElementById('qa');
      f.onsubmit = function (e) {
        e.preventDefault(); var b = f.querySelector('button.pill'), er = f.querySelector('.aerr'), l = qget(); er.hidden = true;
        if (!l.length) { er.textContent = 'Your quote list is empty.'; er.hidden = false; return; }
        var ad = (f.querySelector('input[name="ad"]:checked') || {}).value || 'pickup', nb = (f.querySelector('input[name="nb"]:checked') || {}).value || '';
        b.disabled = true;
        rpc('acct_send', { p: { items: l.map(function (x) { return { code: x.code, name: x.name, option: x.option || undefined, size: x.size, timber: x.timber, qty: x.qty }; }), address_id: ad === 'pickup' ? '' : ad, pickup: ad === 'pickup' ? 'true' : 'false', need_by: nb, message: f.m.value } })
          .then(function (id) { qset([]); go('/account/?o=' + id); }).catch(function (x) { b.disabled = false; er.textContent = errText(x); er.hidden = false; });
      };
    }).catch(function () {});
  }
  // Header and menu: "Sign in" or "My orders", once accounts are switched on.
  function acctLinks() {
    if (!ACC_ON) return;
    var t = hasSession() ? 'My orders' : 'Sign in';
    app.querySelectorAll('.acc-l').forEach(function (a) { a.textContent = t; });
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
    var simple = { '/account/': 'account', '/saved/': 'saved', '/timbers/': 'timbers', '/gallery/': 'gallery', '/about/': 'about', '/delivery/': 'delivery', '/terms/': 'terms', '/contact/': 'contact', '/trade-account/': 'trade', '/where-to-buy/': 'where', '/quote/': 'quote', '/search/': 'search', '/thanks/': 'thanks' };
    return simple[p] ? P[simple[p]]() : P.notfound();
  }
  function go(path) { history.pushState(null, '', u(path)); window.scrollTo(0, 0); render(); }
  function render() { if (C) { route(); var a = location.hash && document.getElementById(location.hash.slice(1)); if (a) a.scrollIntoView(); } }
  // Links inside the site change the page without a reload, so pages added later (new doors) work on any host.
  document.addEventListener('click', function (e) {
    var pb = e.target.closest && e.target.closest('[data-promo]'); if (pb) return promoGo(+pb.getAttribute('data-promo'));
    var rb = e.target.closest && e.target.closest('[data-range]'); if (rb) return rangeSheet(rb.getAttribute('data-range') === '1');
    var mb = e.target.closest && e.target.closest('[data-menu]'); if (mb) return menuSheet(mb.getAttribute('data-menu') === '1');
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
  // (the page asks for the bundled copy early; a repeat visit takes that request up without reading it, so nothing is left waiting)
  if (cached) { C = withPV(cached.data); render(); if (window.fetch) fetch(u('/data/catalogue.json')).catch(function () {}); }
  else fetchBundled().then(function (r) { if (!C) { C = withPV(r.data); render(); } }).catch(function () {});
  // Supabase hands the catalogue back with its keys in another order, so the copies are compared by value, not as text:
  // an unchanged catalogue is not drawn a second time.
  function same(a, b) {
    if (a === b) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
    var ka = Object.keys(a); if (ka.length !== Object.keys(b).length) return false;
    for (var i = 0; i < ka.length; i++) if (!Object.prototype.hasOwnProperty.call(b, ka[i]) || !same(a[ka[i]], b[ka[i]])) return false;
    return true;
  }
  fetchLive().catch(function () { return fetchBundled(); }).then(function (r) {
    var keep = !cached && r.updated_at, nx = withPV(r.data);
    if (C && (C === nx || same(C, nx))) { if (keep) try { localStorage.setItem(CACHE, JSON.stringify(r)); } catch (e) {} return; }
    C = nx; try { localStorage.setItem(CACHE, JSON.stringify(r)); } catch (e) {}
    // A newer catalogue redraws the page: what was typed in a search box, and where the cursor was, carry over.
    var qs = Array.prototype.map.call(document.querySelectorAll('form.search input[name="q"]'), function (x) { return x.value; }),
      fi = Array.prototype.indexOf.call(document.querySelectorAll('form.search input[name="q"]'), document.activeElement);
    var y = window.scrollY; render(); window.scrollTo(0, y);
    Array.prototype.forEach.call(document.querySelectorAll('form.search input[name="q"]'), function (x, i) { if (qs[i] && !x.value) x.value = qs[i]; if (i === fi) x.focus({ preventScroll: true }); });
  }).catch(function () { if (!C) app.innerHTML = '<div class="wrap"><main id="main"><h1>Sorry</h1><p>The website could not load. Please refresh, or call us.</p></main></div>'; });
})();
