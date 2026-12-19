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
    var nav = [['/', 'Home'], ['/doors/', 'Doors'], ['/hardware/', 'Hardware'], ['/mouldings/', 'Timber'], ['/gallery/', 'Our work'], ['/where-to-buy/', 'Where to buy'], ['/contact/', 'Contact us'], ['/about/', 'About us']];
    var main = side === false ? '<div class="wrap"><main id="main">' + crumbs(crumb) + body + '</main></div>'
      : '<div class="wrap cols"><div class="side">' + sidebar(active) + (festive(s) && window.RDA_XMAS ? window.RDA_XMAS('side', played()) : '') + '</div><main id="main">' + crumbs(crumb) + body + '</main></div>';
    var addr = esc(s.address || '').replace(', ', '<br>');
    var xmas = festive(s);
    document.body.classList.toggle('xmas', xmas);
    snow(xmas);
    app.innerHTML = '<a class="skip" href="#main">Skip to content</a>' +
      (xmas ? '<div class="xmas-bar" role="note"><img src="' + u('/static/img/holly.svg') + '" alt="">' + esc(s.season_message || 'Merry Christmas and a happy New Year from all of us at Royal Doors Australia') + '<img src="' + u('/static/img/holly.svg') + '" alt=""></div>' : '') +
      '<header class="top"><div class="wrap top-in"><a class="logo" href="' + u('/') + '" aria-label="Royal Doors Australia, home"><span class="logo-mark">rda</span><span class="logo-text">ROYAL DOORS<small>AUSTRALIA</small></span></a>' +
      '<form class="search" action="' + u('/search/') + '" method="get" role="search"><input name="q" type="search" placeholder="Search doors, codes, timbers" aria-label="Search"><button aria-label="Search"><svg viewBox="0 0 24 24" width="18" height="18"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M15.5 15.5 21 21" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button></form>' +
      '<a class="qbtn" href="' + u('/quote/') + '"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M5 3h10l4 4v14H5z M15 3v4h4 M8 12h8 M8 16h8" fill="none" stroke="currentColor" stroke-width="2"/></svg> Quote list (<span id="qcount">0</span>)</a>' +
      '<a class="phone" href="tel:' + esc(tel(s.phone)) + '">' + esc(s.phone) + '</a></div>' +
      '<nav class="wrap mainnav" aria-label="Main">' + nav.map(function (n) { return '<a href="' + u(n[0]) + '">' + n[1] + '</a>'; }).join('') + '</nav></header>' + main +
      '<footer class="foot"><div class="wrap foot-in">' +
      '<div><h3>Contact</h3><p>Warehouse:<br>' + addr + '</p><p>Phone <a href="tel:' + esc(tel(s.phone)) + '">' + esc(s.phone) + '</a><br>Email <a href="mailto:' + esc(s.email) + '">' + esc(s.email) + '</a></p></div>' +
      '<div><h3>Our doors</h3><p>' + cats('doors').map(function (k) { return '<a href="' + u('/doors/' + esc(k.id) + '/') + '">' + esc(k.name) + '</a>'; }).join('<br>') + '<br><a href="' + u('/hardware/') + '">Hardware</a><br><a href="' + u('/mouldings/') + '">Timber: architraves &amp; skirting</a><br><a href="' + u('/timbers/') + '">Timber species</a><br><a href="' + u('/gallery/') + '">Our work</a></p></div>' +
      '<div><h3>Customer service</h3><p><a href="' + u('/about/') + '">About us</a><br><a href="' + u('/delivery/') + '">Delivery</a><br><a href="' + u('/trade-account/') + '">Trade enquiries</a><br><a href="' + u('/where-to-buy/') + '">Where to buy</a><br><a href="' + u('/terms/') + '">Terms &amp; warranty</a></p></div>' +
      '</div><div class="wrap foot-b"><span>© ' + esc(s.company) + ' ' + new Date().getFullYear() + '. All rights reserved.</span><span>' + esc(s.prices_note) + '</span></div></footer>';
    count();
  }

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
    var s = S(), ds = doors();
    var pop = ds.filter(function (d) { return d.popular; }).slice(0, 8); pop = pop.length > 4 ? pop.slice(0, pop.length - pop.length % 4) : pop; var nw = ds.filter(function (d) { return d.new; }).slice(0, 4);
    var tims = C.timbers || [], work = (C.gallery || []).slice(0, 3);
    var head = function (title, link, label) { return '<div class="sec-h"><h2>' + esc(title) + '</h2>' + (link ? '<a href="' + u(link) + '">' + esc(label) + ' ›</a>' : '') + '</div>'; };
    var facts = [s.years_in_trade ? [s.years_in_trade + ' years', 'in the timber door trade'] : null, ['Made to order', 'in your size and timber'], [tims.length + ' timbers', 'from oak to merbau'], [s.lead_time || '', 'from order to delivery']]
      .filter(function (f) { return f && f[0]; });
    var step = function (n, icon, t, d) { return '<li><span class="step-i">' + icon + '</span><b><i>' + n + '</i>' + esc(t) + '</b><span>' + esc(d) + '</span></li>'; };
    var ic = function (p) { return '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="' + p + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'; };
    frame('', '<h1 class="sr">' + esc(s.short) + '</h1>' +
      '<section class="hero2"><img src="' + esc(img(s.hero_photo || '/static/img/hero-entry.jpg')) + '" alt="" width="1200" height="675"><div class="hero2-txt">' +
      '<p class="eyebrow">Royal Doors Australia · Girraween, Sydney</p><h2>' + esc(s.hero_title) + '</h2><p>' + esc(s.hero_text) + '</p>' +
      '<p class="hero2-btns"><a class="btn" href="' + u('/doors/') + '">View our doors</a> <a class="btn ghost" href="' + u('/quote/') + '">Get a quote</a></p></div></section>' +
      '<ul class="facts">' + facts.map(function (f) { return '<li><b>' + esc(f[0]) + '</b><span>' + esc(f[1]) + '</span></li>'; }).join('') + '</ul>' +
      (festive(s) && window.RDA_XMAS ? window.RDA_XMAS('inline', played()) : '') +
      '<section class="panel">' + head('Most popular doors', '/doors/', 'See all doors') + grid(pop) + '</section>' +
      (tims.length ? '<section class="panel">' + head('Choose your timber', '/timbers/', 'About our timbers') + '<div class="swatches">' + tims.map(function (t) { return '<a href="' + u('/timbers/') + '"><img src="' + esc(img(t.photo)) + '" alt="" width="84" height="84" loading="lazy"><span>' + esc(t.name) + '</span></a>'; }).join('') + '</div></section>' : '') +
      '<section class="panel steps-p">' + head('How ordering works') + '<ol class="steps">' +
      step(1, ic('M4 20V6l8-3 8 3v14M9 20v-6h6v6'), 'Pick a door', 'Browse the range and add the doors you like to your quote list.') +
      step(2, ic('M4 7h16M4 12h16M4 17h10'), 'Choose size and timber', 'Standard sizes or made to measure, in the timber you want.') +
      step(3, ic('M4 5h16v12H8l-4 4z'), 'Send your quote list', 'We reply with prices and a delivery date.') +
      step(4, ic('M3 17h13V7H3zM16 10h4l1 3v4h-5M7 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4z'), 'Made and delivered', (s.lead_time ? s.lead_time + ' from order. ' : '') + 'Pick up from Girraween or ask about delivery.') +
      '</ol></section>' +
      (nw.length ? '<section class="panel">' + head('New in the range', '/doors/', 'See all doors') + grid(nw) + '</section>' : '') +
      (work.length ? '<section class="panel">' + head('Our work', '/gallery/', 'See more') + '<div class="gal">' + work.map(fig).join('') + '</div></section>' : '') +
      '<section class="duo"><div class="duo-a"><h2>Trade enquiries</h2><p>Builders, resellers and joiners: ask about trade pricing and ordering.</p><a class="btn" href="' + u('/trade-account/') + '">Find out more</a></div>' +
      '<div class="duo-b"><h2>About us</h2>' + paras(String(s.about || '').split(/\n\s*\n/)[0]) + '<p><a href="' + u('/about/') + '">More about Royal Doors Australia ›</a></p></div></section>');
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
    var p = location.pathname;
    if (BASE && p.indexOf(BASE) === 0) p = p.slice(BASE.length);
    p = p.replace(/index\.html$/, '').replace(/\/+$/, '') + '/';
    var m;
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
  fetchLive().catch(function () { return fetchBundled(); }).then(function (r) {
    if (cached && JSON.stringify(cached.data) === JSON.stringify(r.data)) return;
    C = r.data; try { localStorage.setItem(CACHE, JSON.stringify(r)); } catch (e) {}
    var y = window.scrollY; render(); window.scrollTo(0, y);
  }).catch(function () { if (!C) app.innerHTML = '<div class="wrap"><main id="main"><h1>Sorry</h1><p>The website could not load. Please refresh, or call us.</p></main></div>'; });
})();
