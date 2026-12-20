/* Royal Doors Australia: website admin. Bala logs in with his email and password (Supabase Auth),
   then tracks orders and quotes, edits the catalogue and uploads photos. Changes show on the website straight away. */
(function () {
  'use strict';
  var RDA = '<path d="M32.25 63V43a15.75 15.75 0 0 1 31.5 0M55.75 43a15.75 15.75 0 0 0 31.5 0M71.5 27.25A15.75 15.75 0 0 1 87.25 43M87.25 3.25V63M131.75 43V63"/><circle cx="116" cy="43" r="15.75"/>';
  // The navy badge with white stitched letters (same as the website header).
  // Each stroke is laid as a base and then fine cross threads, stems last, so they sit on top like real embroidery.
  var LOGO = '<svg class="lg" viewBox="0 0 100 64" aria-hidden="true" focusable="false"><rect width="100" height="64" rx="10" fill="#1d2f4e"/><g transform="translate(15.5 10.5) scale(.64) translate(-28 -3.25)" fill="none" stroke-width="9">' +
    '<g stroke="#0b1528" stroke-opacity=".6" stroke-width="9.8" transform="translate(.3 1.5)">' + RDA + '</g><path d="M32.25 63V43a15.75 15.75 0 0 1 31.5 0" stroke="#d9dee7"/><path d="M32.25 63V43a15.75 15.75 0 0 1 31.5 0" stroke="#fff" stroke-dasharray=".95 .5"/><path d="M55.75 43a15.75 15.75 0 0 0 31.5 0" stroke="#d9dee7"/><path d="M55.75 43a15.75 15.75 0 0 0 31.5 0" stroke="#fff" stroke-dasharray=".95 .5"/><path d="M71.5 27.25A15.75 15.75 0 0 1 87.25 43" stroke="#d9dee7"/><path d="M71.5 27.25A15.75 15.75 0 0 1 87.25 43" stroke="#fff" stroke-dasharray=".95 .5"/><circle cx="116" cy="43" r="15.75" stroke="#d9dee7"/><circle cx="116" cy="43" r="15.75" stroke="#fff" stroke-dasharray=".95 .5"/><path d="M87.25 3.25V63" stroke="#d9dee7"/><path d="M87.25 3.25V63" stroke="#fff" stroke-dasharray=".95 .5"/><path d="M131.75 43V63" stroke="#d9dee7"/><path d="M131.75 43V63" stroke="#fff" stroke-dasharray=".95 .5"/></g></svg>';
  var CFG = window.RDA_CONFIG || {};
  var BASE = (CFG.base || '').replace(/\/$/, '');
  var root = document.getElementById('admin');
  if (window.top !== window.self) { root.innerHTML = ''; return; } // never run inside another site's frame
  if (!CFG.supabaseUrl || !CFG.supabaseKey || !window.supabase) {
    root.innerHTML = '<main class="am"><h1>Admin not connected</h1><p>Supabase is not set up for this website yet. See README, “Supabase”.</p></main>'; return;
  }
  var sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
  var C = null, updatedAt = null, me = null, flash = '', recovering = false;

  // ── helpers ──────────────────────────────────────────────────────────────────
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function img(p) { p = String(p || ''); return /^https:\/\//i.test(p) ? p : /^\/(?!\/)/.test(p) ? BASE + p : BASE + '/static/img/no-photo.svg'; }
  // A clip or photo saved in the settings is shown only if it is a path on this site or an https file in our own storage.
  var SBO = (function () { try { return new URL(CFG.supabaseUrl).origin; } catch (e) { return ''; } })();
  function safeSrc(p) {
    p = String(p || '').trim(); if (/^\/(?!\/)/.test(p) && !/[\s"'<>\\]/.test(p)) return BASE + p;
    try { var x = new URL(p); return x.protocol === 'https:' && SBO && x.origin === SBO ? x.href : ''; } catch (e) { return ''; }
  }
  function slug(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item'; }
  function $(sel) { return root.querySelector(sel); }
  function $$(sel) { return Array.prototype.slice.call(root.querySelectorAll(sel)); }
  function val(f, n) { return f.elements[n] ? String(f.elements[n].value).trim() : ''; }
  function checked(f, n) { return !!(f.elements[n] && f.elements[n].checked); }
  function ck(b) { return b ? ' checked' : ''; }
  function goTo(h) { if (location.hash === h) route(); else location.hash = h; } // hashchange draws the page once
  function fail(e) { alert(e && e.plain ? e.message : 'That did not work: ' + (e && (e.message || e.error_description) || e) + '\n\nCheck the internet connection and try again.'); }
  function plain(m) { var e = new Error(m); e.plain = 1; return e; } // a problem with what was chosen, not with the connection
  function busy(btn, on) { if (btn) { btn.disabled = on; if (on) { btn.dataset.t = btn.textContent; btn.textContent = 'Saving…'; } else if (btn.dataset.t) btn.textContent = btn.dataset.t; } }

  function shell(body) {
    var nav = me ? '<nav class="anav" id="anav"><a href="#today">Today</a><a href="#orders">Orders</a><a href="#customers">Customers</a><a href="#numbers">Numbers</a><a href="#doors">Doors</a><a href="#home">Home page</a><a href="#notices">Notices</a><a href="#work">Our work</a><a href="#settings">Business details</a><a href="#ranges">Ranges</a><a href="#timbers">Timbers</a><a href="#history">History</a><a href="#password">Password</a><a href="' + BASE + '/" target="_blank">View website ↗</a><button id="logout">Log out</button></nav>' : '';
    var bar = me ? '<nav class="abar" aria-label="Quick menu"><a href="#today"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16v14H4zM4 10h16M8 3v5M16 3v5"/></svg>Today</a><a href="#orders"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 13l2-8h12l2 8v6H4zM4 13h5l1 2h4l1-2h5"/></svg>Orders</a><a href="#doors"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 21V3h12v18M3 21h18M14 12h1"/></svg>Doors</a><button type="button" id="amore" aria-expanded="false" aria-controls="anav"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>More</button></nav>' : '';
    root.innerHTML = '<header class="ah"><a href="#today" class="alogo"><span class="alg">' + LOGO + '</span> Website admin</a>' + nav + '</header>' + bar + '<main class="am">' + (flash ? '<p class="msg" role="status">' + esc(flash) + '</p>' : '') + body + '</main>';
    flash = '';
    var here = '#' + (location.hash.replace(/^#/, '').split('/')[0] || 'today').replace(/^(order|quote)$/, 'orders').replace(/^door$/, 'doors');
    $$('.anav a[href^="#"], .abar a').forEach(function (a) { if (a.getAttribute('href') === here) a.setAttribute('aria-current', 'page'); });
    var mo = $('#amore'), ah = $('.ah');
    if (mo) {
      if (['#today', '#orders', '#doors'].indexOf(here) < 0) mo.setAttribute('aria-current', 'page');
      var setOpen = function (o) { ah.classList.toggle('open', o); mo.setAttribute('aria-expanded', String(o)); };
      mo.onclick = function () { setOpen(!ah.classList.contains('open')); };
      $$('.anav a').forEach(function (a) { a.addEventListener('click', function () { setOpen(false); }); });
    }
    var lo = $('#logout'); if (lo) lo.onclick = function () { sb.auth.signOut().then(function () { history.replaceState(null, '', location.pathname); start(); }); };
    window.scrollTo(0, 0);
  }

  // ── data ─────────────────────────────────────────────────────────────────────
  function load() {
    return sb.from('site').select('data,updated_at').eq('id', 1).maybeSingle().then(function (r) {
      if (r.error) throw r.error;
      if (r.data) { C = r.data.data; updatedAt = r.data.updated_at; return; }
      // First time: copy the starting catalogue into Supabase.
      return fetch(BASE + '/data/catalogue.json').then(function (x) { return x.json(); }).then(function (d) {
        return sb.from('site').insert({ id: 1, data: d }).select('data,updated_at').single();
      }).then(function (r2) { if (r2.error) throw r2.error; C = r2.data.data; updatedAt = r2.data.updated_at; });
    });
  }
  // Apply a change to the newest copy, so two phones editing at once do not undo each other.
  function save(change, message) {
    return sb.from('site').select('data').eq('id', 1).single().then(function (r) {
      if (r.error) throw r.error;
      var d = r.data.data; change(d);
      return sb.from('site').update({ data: d }).eq('id', 1).select('data,updated_at').single();
    }).then(function (r) {
      if (r.error) throw r.error;
      C = r.data.data; updatedAt = r.data.updated_at; flash = message || 'Saved. The website is updated.';
    });
  }
  // Shrink a photo on the phone before upload (max 1600 px, JPEG), then store it in Supabase.
  function upload(file, folder) {
    return new Promise(function (ok, no) {
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () {
        var k = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight)), cv = document.createElement('canvas');
        cv.width = Math.round(im.naturalWidth * k); cv.height = Math.round(im.naturalHeight * k);
        var g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(im, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(url);
        cv.toBlob(function (b) { b ? ok(b) : no(new Error('Could not read that photo.')); }, 'image/jpeg', 0.85);
      };
      im.onerror = function () { no(new Error('That file is not a photo this browser can read. Try a JPG.')); };
      im.src = url;
    }).then(function (blob) {
      var path = folder + '/' + Date.now() + '-' + Math.random().toString(36).slice(2, 7) + '.jpg';
      return sb.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' }).then(function (r) {
        if (r.error) throw r.error;
        return sb.storage.from('photos').getPublicUrl(path).data.publicUrl;
      });
    });
  }

  // Bala's own short clips (home opening, closing film): checked here, then stored as they are in the "clips" bucket.
  var CLIP_MAX = 12 * 1024 * 1024, CLIP_SECS = 20;
  function clipCheck(file) {
    var ok = /^video\/(mp4|quicktime)$/.test(file.type) || /\.(mp4|mov)$/i.test(file.name);
    if (!ok) return Promise.reject(plain('That file is not an MP4 or MOV video.'));
    if (file.size > CLIP_MAX) return Promise.reject(plain('That clip is ' + Math.round(file.size / 1048576) + ' MB. The most is 12 MB: trim it to about 10 seconds, or film at 1080p instead of 4K.'));
    return new Promise(function (ok2, no) {
      var v = document.createElement('video'), url = URL.createObjectURL(file); v.preload = 'metadata'; v.muted = true;
      v.onloadedmetadata = function () { var d = v.duration; URL.revokeObjectURL(url); if (d && isFinite(d) && d > CLIP_SECS) no(plain('That clip is ' + Math.round(d) + ' seconds long. Keep it to about 10 seconds.')); else ok2(file); };
      v.onerror = function () { URL.revokeObjectURL(url); ok2(file); }; // some phones' MOV files cannot be read here; the size check still applies
      v.src = url;
    });
  }
  function uploadClip(file, slot) {
    return clipCheck(file).then(function () {
      var mov = /quicktime/.test(file.type) || /\.mov$/i.test(file.name);
      var path = slot + '/' + Date.now() + '-' + Math.random().toString(36).slice(2, 7) + (mov ? '.mov' : '.mp4');
      return sb.storage.from('clips').upload(path, file, { contentType: mov ? 'video/quicktime' : 'video/mp4', cacheControl: '31536000' }).then(function (r) {
        if (r.error) throw r.error;
        return sb.storage.from('clips').getPublicUrl(path).data.publicUrl;
      });
    });
  }

  // ── log in ───────────────────────────────────────────────────────────────────
  function vLogin(err, note) {
    shell('<form class="aform login" id="f"><h1>Log in</h1>' + (err ? '<p class="err">' + esc(err) + '</p>' : '') + (note ? '<p class="msg">' + esc(note) + '</p>' : '') +
      '<label>Email<input type="email" name="email" required autocomplete="username"></label><label>Password<input type="password" name="pw" required autocomplete="current-password"></label>' +
      '<div class="actions"><button class="primary">Log in</button></div><p><a href="#" id="forgot">Forgot your password?</a></p></form>');
    $('#f').onsubmit = function (e) {
      e.preventDefault(); var b = this.querySelector('button'); busy(b, true);
      sb.auth.signInWithPassword({ email: val(this, 'email'), password: this.elements.pw.value }).then(function (r) {
        busy(b, false); if (r.error) return vLogin(/too many|rate/i.test(r.error.message) ? 'Too many tries. Wait a few minutes, then try again.' : 'That email or password is not right.'); start();
      });
    };
    $('#forgot').onclick = function (e) { e.preventDefault(); vForgot(); };
  }
  // Reset with the recovery code Bala saved when he chose his password (no email needed).
  function vForgot(err) {
    shell('<form class="aform login" id="f"><h1>Forgot your password?</h1><p>Use the <b>recovery code</b> you saved when you chose your password (it looks like <code>ABCD-EFGH-JKLM-NPQR</code>).</p>' +
      (err ? '<p class="err">' + esc(err) + '</p>' : '') +
      '<label>Email<input type="email" name="email" required autocomplete="username"></label><label>Recovery code<input name="code" required autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX"></label>' +
      '<label>New password <small>at least 8 characters</small><input type="password" name="pw" required minlength="8" autocomplete="new-password"></label><label>Type it again<input type="password" name="pw2" required autocomplete="new-password"></label>' +
      '<div class="actions"><button class="primary">Set new password</button><a href="#" id="back">Back to log in</a></div>' +
      '<p class="muted">Lost the code too? Ask the person who set up the website to reset it for you.</p></form>');
    var f = $('#f');
    f.onsubmit = function (e) {
      e.preventDefault();
      if (f.elements.pw.value !== f.elements.pw2.value) return alert('The two passwords are different.');
      var b = f.querySelector('button'); busy(b, true);
      fetch(CFG.supabaseUrl + '/functions/v1/reset-password', { method: 'POST', headers: { apikey: CFG.supabaseKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: val(f, 'email'), code: val(f, 'code'), password: f.elements.pw.value }) })
        .then(function (r) { return r.json().catch(function () { return {}; }); })
        .then(function (j) { busy(b, false); if (!j.ok) return vForgot(j.error || 'That did not work. Try again.'); vLogin('', 'Password changed. Log in with your new password. You will get a new recovery code.'); })
        .catch(function () { busy(b, false); vForgot('No internet connection. Try again.'); });
    };
    $('#back').onclick = function (e) { e.preventDefault(); vLogin(); };
  }
  // A new recovery code: 16 letters and digits (no look-alikes), shown once, only its hash is stored.
  function vRecoveryCode(why) {
    var abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', r = new Uint8Array(16), code = '';
    crypto.getRandomValues(r);
    for (var i = 0; i < 16; i++) code += abc[r[i] % 32] + (i % 4 === 3 && i < 15 ? '-' : '');
    shell('<h1>Your recovery code</h1><p class="muted">Saving…</p>');
    sb.rpc('set_recovery_code', { code: code }).then(function (res) {
      if (res.error) return fail(res.error);
      shell('<div class="aform login"><h1>Your recovery code</h1>' + (why ? '<p>' + esc(why) + '</p>' : '') +
        '<p class="rcode" id="code">' + esc(code) + '</p>' +
        '<p>If you ever forget your password, this code lets you choose a new one. <b>Take a screenshot or write it down now.</b> It is shown only once, and it works only once.</p>' +
        '<div class="actions"><button class="btnl" id="copy" type="button">Copy code</button></div>' +
        '<label class="chk"><input type="checkbox" id="ok"> I have saved my recovery code</label>' +
        '<div class="actions"><button class="primary" id="go" disabled>Continue</button></div></div>');
      $('#copy').onclick = function () { if (navigator.clipboard) navigator.clipboard.writeText(code).then(function () { $('#copy').textContent = 'Copied'; }); };
      $('#ok').onchange = function () { $('#go').disabled = !this.checked; };
      $('#go').onclick = function () { history.replaceState(null, '', location.pathname + '#today'); route(); };
    });
  }
  function vPassword(first) {
    shell('<form class="aform login" id="f"><h1>' + (first ? 'Choose your password' : 'Change password') + '</h1><label>New password <small>at least 8 characters</small><input type="password" name="pw" required minlength="8" autocomplete="new-password"></label>' +
      '<label>Type it again<input type="password" name="pw2" required autocomplete="new-password"></label><div class="actions"><button class="primary">Save password</button></div></form>' +
      (first ? '' : '<div class="aform login"><h2>Recovery code</h2><p>Lost your recovery code? Make a new one. The old one stops working.</p><div class="actions"><button class="btnl" id="newcode" type="button">Make a new recovery code</button></div></div>'));
    var nc = $('#newcode'); if (nc) nc.onclick = function () { if (confirm('Make a new recovery code? The old one will stop working.')) vRecoveryCode(); };
    $('#f').onsubmit = function (e) {
      e.preventDefault(); var f = this;
      if (f.elements.pw.value !== f.elements.pw2.value) return alert('The two passwords are different.');
      var b = f.querySelector('button'); busy(b, true);
      sb.auth.updateUser({ password: f.elements.pw.value, data: { must_change_password: false } }).then(function (r) {
        busy(b, false); if (r.error) return fail(r.error);
        flash = 'Password saved.'; recovering = false; if (r.data && r.data.user) me = r.data.user; history.replaceState(null, '', location.pathname + '#today'); start();
      });
    };
  }

  // ── doors ────────────────────────────────────────────────────────────────────
  function vDoors(sel, keep) {
    var ko = {}; C.categories.forEach(function (k, i) { ko[k.id] = i; });
    var kn = {}; C.categories.forEach(function (k) { kn[k.id] = k.name; });
    var all = C.doors.slice().sort(function (a, b) { return ((ko[a.category] == null ? 99 : ko[a.category]) - (ko[b.category] == null ? 99 : ko[b.category])) || byOrder(a, b); });
    sel = typeof sel === 'string' && kn[sel] ? sel : '';
    shell('<div class="bar"><h1>Doors & hardware <small>' + all.length + '</small></h1><a class="primary" href="#door/new">+ Add a product</a></div>' +
      '<div class="tools"><select id="rf" aria-label="Range"><option value="">All ranges</option>' + C.categories.map(function (k) { return '<option value="' + esc(k.id) + '"' + (k.id === sel ? ' selected' : '') + '>' + esc(k.name) + ' (' + all.filter(function (d) { return d.category === k.id; }).length + ')</option>'; }).join('') + '</select>' +
      '<input class="search" id="q" type="search" placeholder="Search code or name" aria-label="Search"></div><div id="dl"></div>' + priceTool() + csvTool());
    var t0 = sydToday();
    function draw() {
      var r = $('#rf').value, t = $('#q').value.trim().toLowerCase(), canMove = !!r && !t;
      var ds = all.filter(function (d) { return (!r || d.category === r) && (!t || (d.code + ' ' + d.name).toLowerCase().indexOf(t) > -1); });
      $('#dl').innerHTML = '<p class="muted">' + ds.length + ' shown' + (canMove ? '. Up and Down set the order on the website.' : '. Choose a range to change the order.') + '</p><div class="dlist">' +
      ds.map(function (d, i) {
        var nw = d.new && (!d.new_until || d.new_until >= t0);
        var flags = [nw && '<span class="flag f-new">New' + (d.new_until ? ' until ' + esc(day(d.new_until)) : '') + '</span>', d.hidden && '<span class="flag f-hid">Hidden</span>', d.popular && '<span class="flag">Popular</span>',
          { in_stock: 'In stock', made_to_order: 'Made to order', unavailable: 'Unavailable' }[d.stock] && '<span class="flag">' + esc({ in_stock: 'In stock', made_to_order: 'Made to order', unavailable: 'Unavailable' }[d.stock]) + '</span>'].filter(Boolean).join('');
        return '<div class="dr' + (d.hidden ? ' hid' : '') + '" data-id="' + esc(d.id) + '"><img src="' + esc(img(d.photo)) + '" alt="" class="mini" loading="lazy"><div class="dr-t"><a href="#door/' + esc(d.id) + '"><b>' + esc(d.code) + '</b></a> ' + esc(d.name) +
          '<small>' + esc(kn[d.category] || d.category) + ' · ' + ((d.sizes || []).length ? (d.sizes.length === 1 ? '1 size' : d.sizes.length + ' sizes') + ' · ' : '') + (d.price ? esc(d.price) : 'Price on request') + '</small>' + (flags ? '<span class="flags">' + flags + '</span>' : '') + '</div>' +
          '<div class="dr-a">' + (canMove ? '<button type="button" class="btnl" data-act="up" aria-label="Move ' + esc(d.code) + ' up"' + (i ? '' : ' disabled') + '>↑</button><button type="button" class="btnl" data-act="dn" aria-label="Move ' + esc(d.code) + ' down"' + (i < ds.length - 1 ? '' : ' disabled') + '>↓</button>' : '') +
          '<button type="button" class="btnl" data-act="hide" aria-pressed="' + !!d.hidden + '">' + (d.hidden ? 'Show' : 'Hide') + '</button><button type="button" class="btnl" data-act="new" aria-pressed="' + !!d.new + '">' + (d.new ? 'Not new' : 'Mark new') + '</button>' +
          '<button type="button" class="btnl" data-act="dup">Duplicate</button><a class="btnl" href="#door/' + esc(d.id) + '">Edit</a><a class="btnl" href="' + BASE + '/door/' + esc(d.id) + '/" target="_blank">View ↗</a></div></div>';
      }).join('') + '</div>';
    }
    $('#rf').onchange = function () { history.replaceState(null, '', this.value ? '#doors/' + this.value : '#doors'); draw(); };
    $('#q').oninput = draw;
    $('#dl').onclick = function (e) {
      var b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
      var id = b.closest('.dr').dataset.id, act = b.dataset.act, y = window.scrollY, q = $('#q').value, r = $('#rf').value; b.disabled = true;
      doorAct(act, id, r).then(function (away) {
        if (away === 'away') return;
        vDoors(r, { q: q }); window.scrollTo(0, y);
        var nb = $('.dr[data-id="' + id + '"] [data-act="' + act + '"]'); if (nb && !nb.disabled) nb.focus();
      }).catch(function (e2) { b.disabled = false; fail(e2); });
    };
    if (keep && keep.q) $('#q').value = keep.q;
    draw(); priceWire(); csvWire();
  }
  function vDoor(id) {
    var isNew = id === 'new';
    var d = isNew ? { code: '', name: '', category: (C.categories[0] || {}).id, description: '', sizes: [], timbers: [], glass: '', type: '', details: [], photos: [], price: '', photo: '', photo_note: '', popular: false, new: true, hidden: false, order: C.doors.length } :
      C.doors.filter(function (x) { return x.id === id; })[0];
    if (!d) { flash = 'That door was not found.'; goTo('#doors'); return; }
    shell('<h1>' + (isNew ? 'Add a door' : 'Edit ' + esc(d.code)) + '</h1><form class="aform" id="f">' +
      '<div class="two"><label>Code <small>shown on the site, e.g. RDA 3V</small><input name="code" required value="' + esc(d.code) + '"></label><label>Name<input name="name" required value="' + esc(d.name) + '"></label></div>' +
      '<div class="two"><div class="stack"><label>Range<select name="category">' + C.categories.map(function (k) { return '<option value="' + esc(k.id) + '"' + (k.id === d.category ? ' selected' : '') + '>' + esc(k.name) + '</option>'; }).join('') + '<option value="__new">+ New range…</option></select></label>' +
        '<label id="newcat" hidden>New range name<input name="new_category" maxlength="60" placeholder="e.g. Barn Doors"></label></div>' +
      '<label>Price <small>leave empty to show “Price on request”</small><input name="price" value="' + esc(d.price) + '" placeholder="e.g. From $1,250 + GST"></label></div>' +
      '<label>Description<textarea name="description" rows="4">' + esc(d.description) + '</textarea></label>' +
      '<div class="two"><label>Sizes <small>one per line: height × width × thickness</small><textarea name="sizes" rows="6" placeholder="2040 × 820 × 40 mm">' + esc((d.sizes || []).join('\n')) + '</textarea></label>' +
      '<div class="stack"><label>Type <small>pick one or type your own</small><input name="type" list="types" maxlength="60" value="' + esc(d.type) + '" placeholder="e.g. Pivot"></label>' +
        '<label>Glass <small>pick one or type your own. Empty if none</small><input name="glass" list="glasses" maxlength="60" value="' + esc(d.glass) + '"></label></div></div>' +
      '<datalist id="types">' + ['Hinged', 'Pivot', 'Sliding', 'Cavity slider', 'Barn', 'Bi-fold', 'French (pair)', 'Stacker'].map(function (x) { return '<option value="' + x + '">'; }).join('') + '</datalist>' +
      '<datalist id="glasses">' + ['Frosted', 'Clear', 'Tinted', 'Laminated', 'Double glazed', 'Leadlight', 'Reeded'].map(function (x) { return '<option value="' + x + '">'; }).join('') + '</datalist>' +
      '<label>Extra details <small>one per line: label | value, e.g. Fire rating | 30 minutes. Shown under Specifications</small><textarea name="details" rows="3" placeholder="Hardware | Stainless pull handle, 1200 mm">' + esc((d.details || []).map(function (x) { return x[0] + ' | ' + x[1]; }).join('\n')) + '</textarea></label>' +
      '<div class="two"><label>Finishes <small>one per line, e.g. Paint grade, Matt black. Leave empty to offer the timbers below</small><textarea name="finishes" rows="4">' + esc((d.finishes || []).join('\n')) + '</textarea></label>' +
        '<div class="stack"><label>Options <small>one per line, e.g. Hollow core, Solid core. Customers pick one</small><textarea name="options" rows="3">' + esc((d.options || []).join('\n')) + '</textarea></label>' +
        '<label>Options heading <small>e.g. Core, Function</small><input name="options_label" maxlength="40" value="' + esc(d.options_label) + '" placeholder="Option"></label></div></div>' +
      '<fieldset><legend>Timbers available <small>tick none to offer all timbers</small></legend>' + C.timbers.map(function (t) { return '<label class="chk"><input type="checkbox" name="timbers" value="' + esc(t.id) + '"' + ck((d.timbers || []).indexOf(t.id) > -1) + '> ' + esc(t.name) + '</label>'; }).join('') +
        '<label>A timber that is not listed? <small>type its name and it is added (add a swatch photo later under Timbers)</small><input name="new_timber" maxlength="60" placeholder="e.g. Spotted Gum"></label></fieldset>' +
      '<fieldset><legend>Photo</legend><img class="thumb" id="prev" src="' + esc(img(d.photo)) + '" alt=""><label>Take or choose a new photo <small>a straight-on shot on a plain background looks best</small><input type="file" name="photo" accept="image/*"></label>' +
      '<label>Photo note <small>“Illustration” for a computer render. Clear it when you upload a real photo</small><input name="photo_note" value="' + esc(d.photo_note) + '"></label>' +
        '<div class="gis small">' + (d.photos || []).map(function (u2, i) { return '<div class="gi"><img src="' + esc(img(u2)) + '" alt=""><label class="chk"><input type="checkbox" name="rmphoto" value="' + i + '"> Remove</label></div>'; }).join('') + '</div>' +
        '<label>More photos <small>other angles, inside, details. Up to 8 in all</small><input type="file" name="more" accept="image/*" multiple></label></fieldset>' +
      '<fieldset><legend>Show on the website</legend><label class="short2">Stock label <small>shown on the door</small><select name="stock">' + [['', 'No label'], ['in_stock', 'In stock'], ['made_to_order', 'Made to order'], ['unavailable', 'Currently unavailable']].map(function (o) { return '<option value="' + o[0] + '"' + ((d.stock || '') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label><label class="chk"><input type="checkbox" name="popular"' + ck(d.popular) + '> Most popular (home page)</label><label class="chk"><input type="checkbox" name="new"' + ck(d.new) + '> Tag it “New” on the website</label><label class="short2">Take the New tag off after <small>optional, the last day it shows</small><input type="date" name="new_until" value="' + esc(d.new_until || '') + '"></label><label class="chk"><input type="checkbox" name="hidden"' + ck(d.hidden) + '> Hide from the website</label>' +
      '<label class="short">Order in lists <small>lower numbers first</small><input name="order" type="number" value="' + esc(d.order || 0) + '"></label></fieldset>' +
      '<div class="actions"><button class="primary">' + (isNew ? 'Add door' : 'Save changes') + '</button><a href="#doors">Cancel</a></div></form>' +
      (isNew ? '' : '<button class="danger" id="del">Delete this door</button>'));
    var f = $('#f');
    f.elements.category.onchange = function () { $('#newcat').hidden = this.value !== '__new'; if (this.value === '__new') f.elements.new_category.focus(); };
    f.elements.photo.onchange = function () { if (this.files[0]) { $('#prev').src = URL.createObjectURL(this.files[0]); if (/illustration/i.test(f.elements.photo_note.value)) f.elements.photo_note.value = ''; } };
    f.onsubmit = function (e) {
      e.preventDefault(); var b = f.querySelector('button.primary'); busy(b, true);
      var file = f.elements.photo.files[0], newCat = val(f, 'new_category'), newTim = val(f, 'new_timber');
      var back = '#doors';
      if (val(f, 'category') === '__new' && !newCat) { busy(b, false); return alert('Type a name for the new range.'); }
      var keep = (d.photos || []).filter(function (x, i) { return !$$('input[name=rmphoto]:checked').some(function (c) { return +c.value === i; }); });
      var more = Array.prototype.slice.call(f.elements.more.files).slice(0, Math.max(0, 8 - keep.length));
      Promise.all([file ? upload(file, 'doors') : null].concat(more.map(function (m) { return upload(m, 'doors'); }))).then(function (urls) {
        var photoUrl = urls[0], extra = keep.concat(urls.slice(1));
        var fields = { code: val(f, 'code'), name: val(f, 'name'), category: val(f, 'category'), description: val(f, 'description'), price: val(f, 'price'), glass: val(f, 'glass'),
          sizes: val(f, 'sizes').split('\n').map(function (x) { return x.trim(); }).filter(Boolean),
          timbers: $$('input[name=timbers]:checked').map(function (x) { return x.value; }), photo_note: val(f, 'photo_note'),
          popular: checked(f, 'popular'), new: checked(f, 'new'), new_until: checked(f, 'new') && isDay(val(f, 'new_until')) ? val(f, 'new_until') : '', hidden: checked(f, 'hidden'), stock: val(f, 'stock'), order: parseInt(val(f, 'order'), 10) || 0,
          type: val(f, 'type'), photos: extra, options_label: val(f, 'options_label'),
          finishes: val(f, 'finishes').split('\n').map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 40),
          options: val(f, 'options').split('\n').map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 40),
          details: val(f, 'details').split('\n').map(function (l) { var i = l.indexOf('|'); return i < 0 ? [l.trim(), ''] : [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }).filter(function (x) { return x[0]; }).slice(0, 30) };
        if (photoUrl) { fields.photo = photoUrl; fields.variant_photos = {}; } // a real photo replaces the per-finish illustrations
        return save(function (data) {
          var x;
          if (fields.category === '__new') { // a new range typed in the door form
            var cid = slug(newCat), same = data.categories.filter(function (k) { return k.id === cid || k.name.toLowerCase() === newCat.toLowerCase(); })[0];
            if (!same) data.categories.push({ id: cid, name: newCat, intro: '' });
            fields.category = same ? same.id : cid;
          }
          if (newTim) { // a new timber typed in the door form
            var tid = slug(newTim), t = data.timbers.filter(function (y) { return y.id === tid || y.name.toLowerCase() === newTim.toLowerCase(); })[0];
            if (!t) { t = { id: tid, name: newTim, note: '', photo: '' }; data.timbers.push(t); }
            if (fields.timbers.length && fields.timbers.indexOf(t.id) < 0) fields.timbers.push(t.id);
            if (!fields.timbers.length) fields.timbers = [t.id];
          }
          if (isNew) {
            var nid = slug(fields.code), n = 2, base = nid;
            while (data.doors.some(function (y) { return y.id === nid; })) nid = base + '-' + n++;
            x = { id: nid, photo: '' }; data.doors.push(x);
          } else {
            x = data.doors.filter(function (y) { return y.id === id; })[0];
            if (!x) throw new Error('This door was deleted on another device.');
          }
          Object.keys(fields).forEach(function (k) { x[k] = fields[k]; });
          back = '#doors/' + fields.category;
        }, (isNew ? 'Added ' : 'Saved ') + fields.code + '. The website is updated.');
      }).then(function () { goTo(back); }).catch(function (e2) { busy(b, false); fail(e2); });
    };
    var del = $('#del');
    if (del) del.onclick = function () {
      if (!confirm('Delete ' + d.code + ' for good? (You can bring it back from History.)')) return;
      save(function (data) { data.doors = data.doors.filter(function (y) { return y.id !== id; }); }, 'Deleted ' + d.code + '.')
        .then(function () { goTo('#doors'); }).catch(fail);
    };
  }

  // ── our work (photos of real orders) ─────────────────────────────────────────
  function doorOptions(sel) {
    return '<option value="">Not linked to a door</option>' + C.doors.slice().sort(function (a, b) { return String(a.code).localeCompare(b.code); })
      .map(function (d) { return '<option value="' + esc(d.id) + '"' + (d.id === sel ? ' selected' : '') + '>' + esc(d.code + ' ' + d.name) + '</option>'; }).join('');
  }
  function vWork() {
    var gs = C.gallery || [];
    shell('<div class="bar"><h1>Our work <small>photos of real orders</small></h1></div>' +
      '<form class="aform" id="add"><fieldset class="add"><legend>Add photos of an order</legend><p class="muted">On a phone you can take the photo straight from here.</p>' +
      '<label>Photos <small>you can pick several</small><input type="file" name="photos" accept="image/*" multiple required></label>' +
      '<div class="two"><label>Caption<input name="caption" placeholder="e.g. HPK in merbau, Baulkham Hills"></label><label>Which door?<select name="door">' + doorOptions('') + '</select></label></div>' +
      '<label>Date <small>optional</small><input name="date" placeholder="e.g. March 2027"></label>' +
      (gs.some(function (g) { return g.render; }) ? '<label class="chk"><input type="checkbox" name="replace"> Remove the computer renders now that I am adding real photos</label>' : '') +
      '<div class="actions"><button class="primary">Add to the website</button></div></fieldset></form>' +
      '<h2>On the website now</h2><form id="list"><div class="gis">' + gs.map(function (g, i) {
        return '<div class="gi">' + (g.render ? '<span class="rtag">Render</span>' : '') + '<img src="' + esc(img(g.photo)) + '" alt=""><label>Caption<input name="caption" data-i="' + i + '" value="' + esc(g.caption) + '"></label>' +
          '<label>Door<select name="door" data-i="' + i + '">' + doorOptions(g.door) + '</select></label><label>Date<input name="date" data-i="' + i + '" value="' + esc(g.date) + '"></label>' +
          '<label class="chk"><input type="checkbox" name="remove" data-i="' + i + '"> Remove</label></div>';
      }).join('') + '</div><div class="actions"><button class="primary">Save changes</button></div></form>');
    var add = $('#add');
    add.onsubmit = function (e) {
      e.preventDefault(); var b = add.querySelector('button'); busy(b, true);
      var files = Array.prototype.slice.call(add.elements.photos.files);
      b.textContent = 'Uploading ' + files.length + ' photo' + (files.length > 1 ? 's' : '') + '…';
      Promise.all(files.map(function (f) { return upload(f, 'orders'); })).then(function (urls) {
        var items = urls.map(function (url) { return { photo: url, caption: val(add, 'caption'), door: val(add, 'door'), date: val(add, 'date'), render: false }; });
        var replace = checked(add, 'replace');
        return save(function (data) {
          data.gallery = items.concat((data.gallery || []).filter(function (g) { return !(replace && g.render); }));
        }, 'Added ' + urls.length + ' photo' + (urls.length > 1 ? 's' : '') + '. The website is updated.');
      }).then(route).catch(function (e2) { busy(b, false); fail(e2); });
    };
    var list = $('#list');
    list.onsubmit = function (e) {
      e.preventDefault(); var b = list.querySelector('button'); busy(b, true);
      var edits = gs.map(function (g, i) {
        var q = function (n) { return list.querySelector('[name=' + n + '][data-i="' + i + '"]'); };
        return { photo: g.photo, render: !!g.render, caption: q('caption').value.trim(), door: q('door').value, date: q('date').value.trim(), remove: q('remove').checked };
      });
      save(function (data) {
        var byPhoto = {}; edits.forEach(function (x) { byPhoto[x.photo] = x; });
        data.gallery = (data.gallery || []).filter(function (g) { return !(byPhoto[g.photo] && byPhoto[g.photo].remove); }).map(function (g) {
          var x = byPhoto[g.photo]; return x ? { photo: g.photo, caption: x.caption, door: x.door, date: x.date, render: x.render } : g;
        });
      }).then(route).catch(function (e2) { busy(b, false); fail(e2); });
    };
  }

  // ── orders: every enquiry and quote request, tracked from New to Delivered ────
  var STATUS = [['new', 'New'], ['quoted', 'Quoted'], ['ordered', 'Ordered'], ['making', 'Being made'], ['ready', 'Ready'], ['delivered', 'Delivered'], ['closed', 'Closed']];
  var SNAME = {}; STATUS.forEach(function (x) { SNAME[x[0]] = x[1]; });
  var OPEN = ['new', 'quoted', 'ordered', 'making', 'ready'], WON = ['ordered', 'making', 'ready', 'delivered'];
  var ECOLS = 'id, created_at, kind, name, phone, email, suburb, business, abn, message, items, status, status_at, notes, due_date, quote, log';
  function when(t) { return new Date(t).toLocaleString('en-AU', { dateStyle: 'medium', timeStyle: 'short' }); }
  function day(t) { return new Date(t).toLocaleDateString('en-AU', { dateStyle: 'medium' }); }
  function today() { var d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); }
  function money(n) { n = Math.round((+n || 0) * 100) / 100; return (n < 0 ? '−$' : '$') + Math.abs(n).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function num(v, max, neg) { // "$1,250.50" → 1250.5. Anything unclear counts as 0; only prices may be negative (a discount line)
    var t = String(v == null ? '' : v).replace(/[$,\s]/g, ''); if (!/^-?\d*\.?\d+$/.test(t)) return 0;
    var n = parseFloat(t); if (!isFinite(n) || (n < 0 && !neg)) return 0; max = max || 1e7; return Math.max(-max, Math.min(n, max)); }
  function qtot(q) { var sub = (q.lines || []).reduce(function (a, l) { return a + num(l.qty, 9999) * num(l.unit, 0, true); }, 0) + num(q.delivery); sub = Math.round(sub * 100) / 100; var gst = Math.round(sub * 10) / 100; return { sub: sub, gst: gst, total: Math.round((sub + gst) * 100) / 100 }; }
  // One customer = same phone number (or email, if no phone).
  function ckey(e) { var p = String(e.phone || '').replace(/\D/g, ''); if (/^61\d{9}$/.test(p)) p = '0' + p.slice(2); return p || String(e.email || '').toLowerCase().trim() || ('name:' + String(e.name || '').toLowerCase().trim()); }
  function isOpen(e) { return OPEN.indexOf(e.status) > -1; }
  function overdue(e) { return isOpen(e) && e.due_date && e.due_date < today(); }
  function loadEnq(then) {
    shell('<p class="loading">Loading…</p>'); var at = location.hash;
    sb.from('enquiries').select(ECOLS).order('created_at', { ascending: false }).limit(2000).then(function (r) {
      if (location.hash !== at) return; // moved to another page while this was loading
      if (r.error) { shell('<h1>Orders</h1><p class="err">Could not load the orders: ' + esc(r.error.message) + '</p><p><button class="primary" id="retry">Try again</button></p>'); $('#retry').onclick = route; return; }
      then(r.data || []);
    });
  }
  function pill(s) { return '<span class="pill st-' + esc(s) + '">' + esc(SNAME[s] || s) + '</span>'; }
  // The order list: one short row per order. Tap it to open the order; call or WhatsApp straight from the row.
  function orow(e) {
    var ph = String(e.phone || '').replace(/[^0-9+]/g, ''), wa = waNum(e.phone), lt = late(e);
    var its = Array.isArray(e.items) ? e.items : [], n = its.reduce(function (a, x) { return a + (+(x && x.qty) || 1); }, 0);
    var what = its.length ? n + (n === 1 ? ' item: ' : ' items: ') + its.slice(0, 2).map(function (x) { return x && (x.name || x.code) || ''; }).filter(Boolean).join(', ') + (its.length > 2 ? '…' : '') : String(e.message || '').slice(0, 90);
    return '<article class="or st-' + esc(e.status) + (lt ? ' late' : '') + '"><a class="or-a" href="#order/' + e.id + '"><span class="or-h"><b>' + esc(e.name) + '</b>' + pill(e.status) + (lt ? '<span class="pill late">Overdue</span>' : '') + '</span>' +
      '<span class="or-m">#' + e.id + ' · ' + esc(day(e.created_at)) + (e.suburb ? ' · ' + esc(e.suburb) : '') + (e.due_date ? ' · due ' + esc(day(e.due_date)) : '') + '</span>' +
      (what ? '<span class="or-w">' + esc(what) + '</span>' : '') + steps(e.status, 'sm') + '</a>' +
      '<div class="or-b">' + (ph ? '<a class="act" href="tel:' + esc(ph) + '">Call</a>' : '') + (wa ? '<a class="act" href="https://wa.me/' + wa + '" target="_blank" rel="noopener">WhatsApp</a>' : '') + '<a class="act act-o" href="#order/' + e.id + '">Open</a></div></article>';
  }
  var FLOW = ['new', 'quoted', 'ordered', 'making', 'ready', 'delivered'];
  function steps(st, cls) {
    var i = FLOW.indexOf(st); if (st === 'closed') i = FLOW.length;
    return '<span class="stp' + (cls ? ' stp-' + cls : '') + '" aria-hidden="true">' + FLOW.map(function (x, j) { return '<i' + (j < i ? ' class="on"' : j === i ? ' class="on now"' : '') + '></i>'; }).join('') + '</span>';
  }
  function nextOf(st) { var i = FLOW.indexOf(st); return i > -1 && i < FLOW.length - 1 ? FLOW[i + 1] : ''; }
  function enqCard(e) {
    var rows = [['Name', esc(e.name)], ['Phone', e.phone ? '<a href="tel:' + esc(String(e.phone).replace(/[^0-9+]/g, '')) + '">' + esc(e.phone) + '</a>' : ''], ['Email', e.email ? '<a href="mailto:' + esc(encodeURIComponent(e.email)) + '">' + esc(e.email) + '</a>' : ''], ['Suburb', esc(e.suburb)], ['Business', esc(e.business)], ['ABN', esc(e.abn)]]
      .filter(function (x) { return x[1]; }).map(function (x) { return '<tr><th>' + x[0] + '</th><td>' + x[1] + '</td></tr>'; }).join('');
    var items = (Array.isArray(e.items) ? e.items : []).map(function (x) { x = x || {}; return '<li>' + esc(x.qty || 1) + ' × ' + esc([String((x.code || '') + ' ' + (x.name || '')).trim(), x.option, x.size, x.timber].filter(Boolean).join(', ')) + '</li>'; }).join('');
    var tl = (Array.isArray(e.log) ? e.log : []).map(function (x) { return esc(SNAME[x.status] || x.status) + ' <span>' + esc(day(x.at)) + '</span>'; }).join(' → ');
    var q = e.quote && e.quote.lines ? qtot(e.quote) : null;
    return '<article class="enq st-' + esc(e.status) + '" id="e' + e.id + '"><div class="eh"><h2>' + esc(e.kind) + ' <small>#' + e.id + ' · ' + esc(when(e.created_at)) + '</small></h2>' + pill(e.status) +
      (overdue(e) ? '<span class="pill late">Overdue</span>' : '') + '</div>' +
      '<div class="nx-s">' + steps(e.status, 'big') + '<p class="nx-n">Now: <b>' + esc(SNAME[e.status] || e.status) + '</b></p>' + (nextOf(e.status) ? '<button type="button" class="nx-b" data-next="' + e.id + '" data-to="' + nextOf(e.status) + '">Next: ' + esc(SNAME[nextOf(e.status)]) + ' <span aria-hidden="true">›</span></button>' : '') + '</div>' +
      '<table>' + rows + '</table>' + (items ? '<ul>' + items + '</ul>' : '') +
      (e.message ? '<p class="emsg">' + esc(e.message).replace(/\n/g, '<br>') + '</p>' : '') +
      (q ? '<p class="qline">Quote ' + esc(e.quote.no) + ': <b>' + money(q.total) + '</b> inc GST</p>' : '') +
      '<form class="track" data-id="' + e.id + '"><div class="two tight"><label>Status<select name="status">' + STATUS.map(function (x) { return '<option value="' + x[0] + '"' + (x[0] === e.status ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select></label>' +
      '<label>Due date <small>optional</small><input type="date" name="due" value="' + esc(e.due_date || '') + '"></label></div>' +
      '<details' + (e.notes ? ' open' : '') + '><summary>' + (e.notes ? 'Notes' : 'Add a note') + ' <small>only you see these</small></summary><textarea name="notes" rows="2" maxlength="4000" aria-label="Notes">' + esc(e.notes || '') + '</textarea></details>' +
      '<div class="actions wrap"><button class="primary sm">Save</button><a class="btnl" href="#quote/' + e.id + '">' + (e.quote ? 'Open quote' : 'Make a quote') + '</a>' +
      '<a class="btnl" href="#orders/c/' + encodeURIComponent(ckey(e)) + '">Customer history</a><button type="button" class="btnl" data-del="' + e.id + '">Delete</button></div></form>' +
      (tl ? '<p class="tl">' + tl + '</p>' : '') + '</article>';
  }
  function wireCards() {
    $$('form.track').forEach(function (f) {
      f.onsubmit = function (ev) {
        ev.preventDefault(); var b = f.querySelector('button.primary'); busy(b, true);
        sb.from('enquiries').update({ status: val(f, 'status'), due_date: val(f, 'due') || null, notes: val(f, 'notes') || null }).eq('id', f.dataset.id).then(function (r) {
          busy(b, false); if (r.error) return fail(r.error); flash = 'Saved order #' + f.dataset.id + '.'; route();
        });
      };
    });
    $$('[data-next]').forEach(function (b) {
      b.onclick = function () { busy(b, true); sb.from('enquiries').update({ status: b.dataset.to }).eq('id', b.dataset.next).then(function (r) { busy(b, false); if (r.error) return fail(r.error); flash = 'Order #' + b.dataset.next + ' is now ' + (SNAME[b.dataset.to] || b.dataset.to) + '.'; route(); }); };
    });
    $$('[data-del]').forEach(function (b) {
      b.onclick = function () { if (confirm('Delete this enquiry for good?')) sb.from('enquiries').delete().eq('id', b.dataset.del).then(function (r) { if (r.error) return fail(r.error); flash = 'Deleted.'; route(); }); };
    });
  }
  function vOrders(filter) {
    filter = filter || 'open';
    loadEnq(function (es) {
      var count = function (f) { return es.filter(f).length; };
      var tabs = [['open', 'Open', count(isOpen)]].concat(STATUS.map(function (x) { return [x[0], x[1], count(function (e) { return e.status === x[0]; })]; }), [['all', 'All', es.length]]);
      var title = 'Orders', list, cm = filter.match(/^c\/(.+)$/), im = filter.match(/^id\/(\d+)$/);
      if (cm) { list = es.filter(function (e) { return ckey(e) === cm[1]; }); title = 'Customer: ' + esc(list[0] ? list[0].name : 'not found'); }
      else if (im) { list = es.filter(function (e) { return String(e.id) === im[1]; }); title = 'Order #' + im[1]; }
      else list = es.filter(filter === 'open' ? isOpen : filter === 'all' ? function () { return true; } : function (e) { return e.status === filter; });
      if (filter === 'open') list.sort(function (a, b) { return (overdue(b) - overdue(a)) || ((a.status === 'new') ? -1 : 0) - ((b.status === 'new') ? -1 : 0) || String(a.due_date || '9999').localeCompare(String(b.due_date || '9999')); });
      shell('<div class="bar"><h1>' + title + '</h1>' + (cm || im ? '<a class="btnl" href="#orders">All open orders</a>' : '') + '</div>' +
        (cm || im ? '' : '<div class="alerts" id="alerts"></div>') +
        (cm || im ? '' : '<nav class="tabs">' + tabs.map(function (t) { return '<a href="#orders/' + t[0] + '"' + (t[0] === filter ? ' class="on"' : '') + '>' + t[1] + ' <b>' + t[2] + '</b></a>'; }).join('') + '</nav>' +
          '<input class="search" id="q" type="search" placeholder="Search name, phone, suburb, door…">') +
        '<div id="elist">' + (list.length ? list.map(im ? enqCard : orow).join('') : '<p class="muted">' + (es.length ? 'Nothing here.' : 'No enquiries yet. Messages and quote requests from the website appear here.') + '</p>') + '</div>');
      wireCards(); alertsBox();
      var qi = $('#q');
      if (qi) qi.oninput = function () {
        var t = qi.value.trim().toLowerCase();
        var hit = !t ? list : es.filter(function (e) { return [e.name, e.phone, e.email, e.suburb, e.business, e.message, JSON.stringify(e.items || []), '#' + e.id].join(' ').toLowerCase().indexOf(t) > -1; });
        $('#elist').innerHTML = hit.length ? hit.map(orow).join('') : '<p class="muted">No match.</p>'; wireCards();
      };
    });
  }

  // ── customers ────────────────────────────────────────────────────────────────
  function vCustomers() {
    loadEnq(function (es) {
      var by = Object.create(null), order = [];
      es.forEach(function (e) { var k = ckey(e); if (!by[k]) { by[k] = []; order.push(k); } by[k].push(e); });
      var rows = order.map(function (k) {
        var xs = by[k], e = xs[0], won = xs.filter(function (x) { return WON.indexOf(x.status) > -1 && x.quote; }).reduce(function (a, x) { return a + qtot(x.quote).total; }, 0);
        return { k: k, e: e, n: xs.length, open: xs.filter(isOpen).length, won: won, text: [e.name, e.business, e.phone, e.email, e.suburb].join(' ').toLowerCase() };
      });
      function table(rs) {
        return rs.length ? '<div class="cus">' + rs.map(function (r) {
          var ph = String(r.e.phone || '').replace(/[^0-9+]/g, ''), wa = waNum(r.e.phone);
          return '<article class="cu"><a class="cu-a" href="#orders/c/' + encodeURIComponent(r.k) + '"><b>' + esc(r.e.name) + '</b>' + (r.e.business ? '<span>' + esc(r.e.business) + '</span>' : '') +
            '<span class="cu-m">' + r.n + (r.n === 1 ? ' order' : ' orders') + (r.open ? ' · <em>' + r.open + ' open</em>' : '') + (r.won ? ' · ' + money(r.won) + ' won' : '') + (r.e.phone ? ' · ' + esc(r.e.phone) : '') + (r.e.suburb ? ' · ' + esc(r.e.suburb) : '') + ' · last ' + esc(day(r.e.created_at)) + '</span></a>' +
            '<div class="or-b">' + (ph ? '<a class="act" href="tel:' + esc(ph) + '">Call</a>' : '') + (wa ? '<a class="act" href="https://wa.me/' + wa + '" target="_blank" rel="noopener">WhatsApp</a>' : '') + '</div></article>';
        }).join('') + '</div>' : '<p class="muted">No customers yet. Everyone who sends an enquiry is listed here.</p>';
      }
      shell('<div class="bar"><h1>Customers <small>' + rows.length + '</small></h1></div><p class="muted">Everyone who has sent an enquiry, grouped by phone number. Tap a name to see all their orders.</p>' +
        '<input class="search" id="q" type="search" placeholder="Search name, business, phone, suburb…"><div id="clist">' + table(rows) + '</div>');
      $('#q').oninput = function () { var t = this.value.trim().toLowerCase(); $('#clist').innerHTML = table(rows.filter(function (r) { return !t || r.text.indexOf(t) > -1; })); };
    });
  }

  // ── numbers ──────────────────────────────────────────────────────────────────
  function bars(rows, unit) { // rows: [label, value]; one series, so one colour and the value printed beside each bar
    var max = Math.max.apply(null, rows.map(function (r) { return r[1]; }).concat([1]));
    return rows.length ? '<div class="hbars">' + rows.map(function (r) {
      return '<div class="hb" title="' + esc(r[0] + ': ' + r[1] + ' ' + unit) + '"><span class="hbl">' + esc(r[0]) + '</span><span class="hbt"><i data-w="' + (r[1] ? Math.max(2, Math.round(r[1] / max * 100)) : 0) + '"></i></span><b>' + r[1] + '</b></div>';
    }).join('') + '</div>' : '<p class="muted">Not enough data yet.</p>';
  }
  function vNumbers() {
    loadEnq(function (es) {
      var now = new Date(), year = now.getFullYear();
      var won = es.filter(function (e) { return WON.indexOf(e.status) > -1; }), lost = es.filter(function (e) { return e.status === 'closed'; });
      var wonYear = won.filter(function (e) { return new Date(e.created_at).getFullYear() === year; });
      var wonValue = wonYear.reduce(function (a, e) { return a + (e.quote ? qtot(e.quote).total : 0); }, 0);
      var quoted = es.filter(function (e) { return e.quote; }), quotedValue = quoted.filter(function (e) { return e.status === 'quoted'; }).reduce(function (a, e) { return a + qtot(e.quote).total; }, 0);
      var tiles = [['Open orders', es.filter(isOpen).length], ['Waiting for a reply', es.filter(function (e) { return e.status === 'new'; }).length], ['Overdue', es.filter(overdue).length],
        ['Won this year', wonYear.length + (wonValue ? ' · ' + money(wonValue) : '')], ['Open quotes', money(quotedValue)], ['Win rate', won.length + lost.length ? Math.round(won.length / (won.length + lost.length) * 100) + '%' : '–']];
      // enquiries per week, last 8 weeks (weeks start Monday)
      var mon = new Date(now); mon.setHours(0, 0, 0, 0); mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
      var weeks = []; for (var i = 7; i >= 0; i--) { var a = new Date(mon); a.setDate(a.getDate() - 7 * i); var b = new Date(a); b.setDate(b.getDate() + 7);
        weeks.push([(i === 0 ? 'This week' : a.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })), es.filter(function (e) { var t = new Date(e.created_at); return t >= a && t < b; }).length]); }
      var doors = Object.create(null), subs = Object.create(null);
      es.forEach(function (e) {
        (Array.isArray(e.items) ? e.items : []).forEach(function (x) { x = x && typeof x === 'object' ? x : {}; var k = String(x.code || '').trim(); if (k) doors[k] = (doors[k] || 0) + (Math.floor(num(x.qty, 999)) || 1); });
        var s = String(e.suburb || '').trim(); if (s) { s = s.replace(/\b\w/g, function (c) { return c.toUpperCase(); }); subs[s] = (subs[s] || 0) + 1; }
      });
      var top = function (o, n) { return Object.keys(o).map(function (k) { return [k, o[k]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, n); };
      shell('<h1>Numbers</h1><div class="tiles">' + tiles.map(function (t) { return '<div class="tile"><span>' + esc(t[0]) + '</span><b>' + esc(t[1]) + '</b></div>'; }).join('') + '</div>' +
        '<section class="card2"><h2>Enquiries per week</h2>' + bars(weeks, 'enquiries') + '</section>' +
        '<div class="two"><section class="card2"><h2>Doors asked for most</h2>' + bars(top(doors, 8), 'doors') + '</section><section class="card2"><h2>Top suburbs</h2>' + bars(top(subs, 8), 'enquiries') + '</section></div>' +
        '<p class="muted">Won = Ordered, Being made, Ready or Delivered. Win rate compares won orders with closed ones. Money uses the quotes made here, including GST.</p>');
      $$('.hbt i').forEach(function (el) { el.style.width = el.dataset.w + '%'; });
    });
  }

  // ── quotes: a printable quote (or PDF) made from an enquiry ──────────────────
  function priceOf(code) { var d = C.doors.filter(function (x) { return x.code === code; })[0]; var m = d && String(d.price || '').replace(/,/g, '').match(/\d+(\.\d+)?/); return m ? m[0] : ''; }
  function vQuote(id) {
    shell('<p class="loading">Loading…</p>');
    sb.from('enquiries').select(ECOLS).eq('id', id).maybeSingle().then(function (r) {
      if (r.error) return shell('<p class="err">' + esc(r.error.message) + '</p>');
      var e = r.data; if (!e) { flash = 'That order was not found.'; return goTo('#orders'); }
      var s = C.settings || {};
      var q = e.quote || { no: 'Q-' + String(e.id).padStart(5, '0'), date: today(), valid_days: parseInt(s.quote_valid_days, 10) || 30, delivery: '', notes: s.quote_terms || '',
        lines: (Array.isArray(e.items) && e.items.length ? e.items : [{}]).map(function (x) { x = x && typeof x === 'object' ? x : {}; return { desc: x.code ? [x.code + ' ' + (x.name || ''), x.option, x.size, x.timber].filter(Boolean).join(', ') : '', qty: x.qty || 1, unit: x.code ? priceOf(x.code) : '' }; }) };
      function read() {
        var f = $('#qf');
        q.lines = $$('[data-l]').map(function (row) { return { desc: row.querySelector('[name=desc]').value.slice(0, 300), qty: row.querySelector('[name=qty]').value, unit: row.querySelector('[name=unit]').value }; }).slice(0, 60);
        q.delivery = val(f, 'delivery'); q.notes = val(f, 'notes').slice(0, 3000); q.valid_days = Math.max(1, Math.min(365, parseInt(val(f, 'valid_days'), 10) || 30)); q.date = val(f, 'date') || today();
      }
      function doc() {
        var t = qtot(q), until = new Date(q.date); until.setDate(until.getDate() + (+q.valid_days || 30));
        var biz = [s.address, s.phone && 'Phone ' + s.phone, s.email, s.abn && 'ABN ' + s.abn].filter(Boolean).map(esc).join('<br>');
        var to = [e.business, e.suburb, e.phone, e.email].filter(Boolean).map(esc).join('<br>');
        return '<div class="qhead"><div><p class="qlogo"><span class="qlg">' + LOGO + '</span> ' + esc(s.company || 'Royal Doors Australia') + '</p><p>' + biz + '</p></div><div class="qmeta"><h2>Quote</h2><p><b>' + esc(q.no) + '</b><br>Date ' + esc(day(q.date)) + '<br>Valid until ' + esc(day(until)) + '</p></div></div>' +
          '<p class="qto"><small>Quote for</small><br><b>' + esc(e.name) + '</b><br>' + to + '</p>' +
          '<table class="qt"><tr><th>Description</th><th>Qty</th><th>Unit price<br><small>ex GST</small></th><th>Amount</th></tr>' + q.lines.filter(function (l) { return l.desc || num(l.unit, 0, true); }).map(function (l) {
            return '<tr><td>' + esc(l.desc) + '</td><td>' + esc(num(l.qty, 9999)) + '</td><td>' + money(num(l.unit, 0, true)) + '</td><td>' + money(num(l.qty, 9999) * num(l.unit, 0, true)) + '</td></tr>';
          }).join('') + (num(q.delivery) ? '<tr><td>Delivery</td><td></td><td></td><td>' + money(num(q.delivery)) + '</td></tr>' : '') +
          '<tr class="sum"><td colspan="3">Subtotal (ex GST)</td><td>' + money(t.sub) + '</td></tr><tr class="sum"><td colspan="3">GST 10%</td><td>' + money(t.gst) + '</td></tr><tr class="sum tot"><td colspan="3">Total (inc GST)</td><td>' + money(t.total) + '</td></tr></table>' +
          (q.notes ? '<div class="qnotes">' + esc(q.notes).replace(/\n/g, '<br>') + '</div>' : '') + '<p class="qfoot">All prices in Australian dollars.</p>';
      }
      function lineRow(l, i) { return '<tr data-l="' + i + '"><td><input name="desc" aria-label="Description" maxlength="300" value="' + esc(l.desc) + '" placeholder="e.g. RDA HPK, 2040 × 820, Merbau"></td><td><input name="qty" aria-label="Quantity" inputmode="decimal" value="' + esc(l.qty) + '"></td><td><input name="unit" aria-label="Unit price ex GST" inputmode="decimal" value="' + esc(l.unit) + '" placeholder="0.00"></td><td><button type="button" class="btnl" data-rm="' + i + '" aria-label="Remove line">✕</button></td></tr>'; }
      function draw() {
        shell('<div class="bar noprint"><h1>Quote ' + esc(q.no) + ' <small>for ' + esc(e.name) + '</small></h1><a class="btnl" href="#order/' + e.id + '">Back to the order</a></div>' +
          '<form class="aform noprint" id="qf"><table class="qlines"><tr><th>Description</th><th>Qty</th><th>Unit price ex GST ($) <small>minus for a discount</small></th><th></th></tr>' + q.lines.map(lineRow).join('') + '</table>' +
          '<div class="actions"><button type="button" class="btnl" id="addl">+ Add a line</button></div>' +
          '<div class="two"><label>Delivery ($, ex GST) <small>leave empty for pick-up</small><input name="delivery" inputmode="decimal" value="' + esc(q.delivery) + '"></label><label>Quote date<input type="date" name="date" value="' + esc(q.date) + '"></label></div>' +
          '<div class="two"><label>Valid for (days)<input name="valid_days" inputmode="numeric" value="' + esc(q.valid_days) + '"></label></div>' +
          '<label>Notes and terms <small>printed at the bottom</small><textarea name="notes" rows="4" maxlength="3000">' + esc(q.notes) + '</textarea></label>' +
          '<div class="actions wrap"><button class="primary">Save quote</button><button type="button" class="btnl" id="print">Print or save as PDF</button>' + (e.email ? '<a class="btnl" id="mail" href="#">Email it</a>' : '') + '</div>' +
          '<p class="muted">Saving marks a new order as Quoted. To send it: Print or save as PDF, then attach the PDF to an email or text.</p></form>' +
          '<h2 class="noprint">Preview</h2><div class="qdoc" id="qdoc">' + doc() + '</div>');
        var f = $('#qf');
        f.oninput = function () { read(); $('#qdoc').innerHTML = doc(); };
        $('#addl').onclick = function () { read(); if (q.lines.length < 60) q.lines.push({ desc: '', qty: 1, unit: '' }); draw(); };
        $$('[data-rm]').forEach(function (b) { b.onclick = function () { read(); q.lines.splice(+b.dataset.rm, 1); if (!q.lines.length) q.lines.push({ desc: '', qty: 1, unit: '' }); draw(); }; });
        function store() { read(); return sb.from('enquiries').update({ quote: q, status: e.status === 'new' ? 'quoted' : e.status }).eq('id', e.id).then(function (r2) { if (r2.error) throw r2.error; e.quote = q; if (e.status === 'new') e.status = 'quoted'; }); }
        f.onsubmit = function (ev) { ev.preventDefault(); var b = f.querySelector('button.primary'); busy(b, true); store().then(function () { busy(b, false); flash = 'Quote saved.'; draw(); }).catch(function (x) { busy(b, false); fail(x); }); };
        $('#print').onclick = function () { store().then(function () { window.print(); }).catch(fail); };
        var m = $('#mail');
        if (m) m.onclick = function (ev) {
          ev.preventDefault(); read(); var t = qtot(q);
          var body = ['Hi ' + e.name + ',', '', 'Thanks for your enquiry. Here is our quote ' + q.no + ':', ''].concat(q.lines.filter(function (l) { return l.desc; }).map(function (l) { return '- ' + num(l.qty, 9999) + ' x ' + l.desc + ': ' + money(num(l.qty, 9999) * num(l.unit, 0, true)); }),
            num(q.delivery) ? ['- Delivery: ' + money(num(q.delivery))] : [], ['', 'Total ' + money(t.total) + ' inc GST (' + money(t.gst) + ' GST).', '', 'The full quote is attached as a PDF.', '', (s.company || 'Royal Doors Australia'), s.phone || '']).join('\n');
          store().then(function () { location.href = 'mailto:' + encodeURIComponent(e.email) + '?subject=' + encodeURIComponent('Quote ' + q.no + ' from ' + (s.short || s.company || 'Royal Doors Australia')) + '&body=' + encodeURIComponent(body); }).catch(fail);
        };
      }
      draw();
    });
  }

  // ── phone alerts (web push) ──────────────────────────────────────────────────
  function b64u(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); var raw = atob(s + '==='.slice((s.length + 3) % 4)), out = new Uint8Array(raw.length); for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i); return out; }
  function device() { var ua = navigator.userAgent; return /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android phone' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows computer' : 'Computer'; }
  function alertsBox() {
    var el = $('#alerts'); if (!el) return;
    var ios = /iPhone|iPad|iPod/.test(navigator.userAgent), app = navigator.standalone || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !window.Notification || !CFG.vapidPublic) {
      el.innerHTML = ios && !app ? '<b>Phone alerts:</b> on an iPhone, first add this admin to your Home Screen (Share, then Add to Home Screen). Open it from the new icon, then turn alerts on here.' : '<b>Phone alerts</b> do not work in this browser. Try Chrome, Safari or Edge.';
      return;
    }
    var reg;
    navigator.serviceWorker.register(BASE + '/admin/sw.js', { scope: BASE + '/admin/' }).then(function (r) { reg = r; return navigator.serviceWorker.ready; }).then(function () { return reg.pushManager.getSubscription(); }).then(function (sub) {
      if (sub && Notification.permission === 'granted') {
        sb.from('push_subs').select('id').eq('endpoint', sub.endpoint).then(function (r) { if (!r.error && !r.data.length) saveSub(sub); }); // put it back if it was removed
        el.innerHTML = '<b>Phone alerts are on</b> for this ' + esc(device()) + '. <button type="button" class="btnl" id="atest">Send a test alert</button> <button type="button" class="btnl" id="aoff">Turn off</button>';
        $('#atest').onclick = testAlert;
        $('#aoff').onclick = function () { sb.from('push_subs').delete().eq('endpoint', sub.endpoint).then(function () { return sub.unsubscribe(); }).then(alertsBox); };
      } else {
        el.innerHTML = Notification.permission === 'denied' ? '<b>Phone alerts are blocked</b> for this site. Allow notifications for it in your phone or browser settings, then reload.' :
          'Get an alert on this ' + esc(device()) + ' when a new enquiry comes in. <button type="button" class="primary sm" id="aon">Turn on alerts</button>';
        var on = $('#aon');
        if (on) on.onclick = function () {
          on.disabled = true;
          Notification.requestPermission().then(function (p) {
            if (p !== 'granted') return alertsBox();
            return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(CFG.vapidPublic) }).then(saveSub).then(function () { flash = 'Alerts are on. Send a test to check.'; route(); });
          }).catch(function (x) { on.disabled = false; fail(x); });
        };
      }
    }).catch(function () { el.innerHTML = '<b>Phone alerts</b> could not start here.'; });
  }
  function saveSub(sub) {
    var j = sub.toJSON();
    return sb.from('push_subs').delete().eq('endpoint', j.endpoint).then(function () {
      return sb.from('push_subs').insert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, label: device() });
    }).then(function (r) { if (r.error) throw r.error; });
  }
  function testAlert() {
    var b = $('#atest'); b.disabled = true; b.textContent = 'Sending…';
    sb.auth.getSession().then(function (r) {
      return fetch(CFG.supabaseUrl + '/functions/v1/notify-new', { method: 'POST', headers: { apikey: CFG.supabaseKey, Authorization: 'Bearer ' + r.data.session.access_token, 'Content-Type': 'application/json' }, body: '{"test":true}' });
    }).then(function (x) { return x.json(); }).then(function (j) { b.textContent = j.ok ? (j.sent ? 'Sent. Check your notifications.' : 'Nothing sent. Turn alerts off and on again.') : 'That did not work.'; })
      .catch(function () { b.textContent = 'No connection. Try again.'; b.disabled = false; });
  }

  // ── business details ─────────────────────────────────────────────────────────
  function vSettings() {
    var s = C.settings;
    var f = function (k, label, help) { return '<label>' + esc(label) + (help ? ' <small>' + esc(help) + '</small>' : '') + '<input name="' + k + '" value="' + esc(s[k]) + '"></label>'; };
    var t = function (k, label, rows) { return '<label>' + esc(label) + '<textarea name="' + k + '" rows="' + (rows || 6) + '">' + esc(s[k]) + '</textarea></label>'; };
    var res = (s.resellers || []).map(function (r) { return [r.name, r.address, r.phone].join(' | '); }).join('\n');
    shell('<h1>Business details</h1><form class="aform" id="f"><div class="two">' + f('company', 'Company name') + f('short', 'Short name') + '</div><div class="two">' + f('phone', 'Phone') + f('email', 'Email') + '</div>' +
      '<div class="two">' + f('address', 'Address') + f('abn', 'ABN') + '</div><div class="two">' + f('hours', 'Opening hours', 'leave empty to hide') + f('lead_time', 'Lead time') + '</div>' +
      '<div class="two">' + f('years_in_trade', 'Years in the trade', 'e.g. 20+ (shown on the home page)') + '</div>' + '<div class="two">' + f('warranty_years', 'Warranty (years)') + f('prices_note', 'Prices note', 'shown in the footer') + '</div>' +
      '<fieldset><legend>Our story photo</legend><p class="help">An old photo of you or the warehouse; shown in black and white on the home page.</p>' +
        (safeSrc(s.heritage_photo) ? '<img class="thumb bw" id="hprev" src="' + esc(safeSrc(s.heritage_photo)) + '" alt="">' : '<img class="thumb bw" id="hprev" alt="" hidden>') +
        '<label>Take or choose a photo<input type="file" name="heritage" accept="image/*"></label>' + (s.heritage_photo ? '<label class="chk"><input type="checkbox" name="heritage_off"> Take this photo off the home page</label>' : '') + '</fieldset>' +
      '<p class="help nb">The home page (slides, sections, colour panels, pictures and footage) is under <a href="#home">Home page</a>. Announcements and holiday closures are under <a href="#notices">Notices</a>.</p>' +
      '<label>Short description for Google <small>one or two sentences, shown in search results</small><textarea name="hero_text" rows="3" maxlength="300">' + esc(s.hero_text) + '</textarea></label>' +
      '<fieldset><legend>Quotes</legend><div class="two">' + f('quote_valid_days', 'Quotes valid for (days)', 'e.g. 30') + '</div>' + t('quote_terms', 'Notes and terms on every new quote', 4) + '</fieldset>' +
      '<fieldset><legend>Christmas and New Year</legend><label>Show it<select name="season">' + [['auto', 'Automatically: Christmas 1 to 31 December, New Year 1 to 7 January'], ['on', 'Always on'], ['off', 'Off']].map(function (o) { return '<option value="' + o[0] + '"' + ((s.season || 'auto') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>' +
      f('season_message', 'Christmas message', 'shown in the bar at the top in December') + f('newyear_message', 'New Year message', 'shown 1 to 7 January; leave empty for "All the best for the new year"') + '</fieldset>' +
      '<fieldset><legend>Page text <small>leave a blank line between paragraphs</small></legend>' + t('about', 'About us', 8) + t('delivery', 'Delivery') + t('terms', 'Terms & warranty', 8) + t('trade', 'Trade enquiries', 3) + t('gallery_intro', 'Our work (intro)', 2) + '</fieldset>' +
      '<fieldset><legend>Resellers (Where to buy)</legend><label>One per line: name | address | phone<textarea name="resellers" rows="6">' + esc(res) + '</textarea></label></fieldset>' +
      '<div class="actions"><button class="primary">Save</button></div></form>');
    var fm = $('#f');
    fm.elements.heritage.onchange = function () { if (this.files[0]) { var h = $('#hprev'); h.src = URL.createObjectURL(this.files[0]); h.hidden = false; } };
    fm.onsubmit = function (e) {
      e.preventDefault(); var b = fm.querySelector('button'); busy(b, true);
      var hfile = fm.elements.heritage.files[0];
      (hfile ? upload(hfile, 'site') : Promise.resolve(null)).then(function (heritageUrl) {
        var keys = ['company', 'short', 'phone', 'email', 'address', 'abn', 'hours', 'lead_time', 'warranty_years', 'prices_note', 'hero_text', 'about', 'delivery', 'terms', 'trade', 'gallery_intro', 'season', 'season_message', 'newyear_message', 'years_in_trade', 'quote_valid_days', 'quote_terms'];
        var vals = {}; keys.forEach(function (k) { vals[k] = val(fm, k).replace(/\r\n/g, '\n'); });
        var resellers = val(fm, 'resellers').split('\n').filter(function (l) { return l.trim(); }).map(function (l) { var p = l.split('|').map(function (x) { return x.trim(); }); return { name: p[0] || '', address: p[1] || '', phone: p[2] || '' }; });
        return save(function (data) {
          var st = data.settings;
          Object.keys(vals).forEach(function (k) { st[k] = vals[k]; }); st.resellers = resellers;
          if (heritageUrl) st.heritage_photo = heritageUrl; else if (checked(fm, 'heritage_off')) st.heritage_photo = '';
        });
      }).then(route).catch(function (e2) { busy(b, false); fail(e2); });
    };
  }

  // ── ranges and timbers ───────────────────────────────────────────────────────
  function vRanges() {
    shell('<h1>Ranges</h1><form class="aform" id="f">' + C.categories.map(function (k, i) {
      var n = C.doors.filter(function (d) { return d.category === k.id; }).length;
      return '<fieldset><legend>' + esc(k.name) + ' <small>' + n + ' doors</small></legend><div class="two"><label>Name<input name="name" data-i="' + i + '" value="' + esc(k.name) + '"></label><label>Intro<input name="intro" data-i="' + i + '" value="' + esc(k.intro) + '"></label></div>' +
        '<label class="short2">Shown under<select name="group" data-i="' + i + '"><option value="">Doors</option><option value="hardware"' + (k.group === 'hardware' ? ' selected' : '') + '>Hardware</option><option value="timber"' + (k.group === 'timber' ? ' selected' : '') + '>Timber (architraves &amp; mouldings)</option></select></label>' +
        (n ? '' : '<label class="chk"><input type="checkbox" name="remove" data-i="' + i + '"> Remove this range</label>') + '</fieldset>';
    }).join('') + '<fieldset><legend>Add a new range</legend><div class="two"><label>Name<input name="new_name" placeholder="e.g. Barn Doors"></label><label>Intro<input name="new_intro"></label></div></fieldset>' +
      '<div class="actions"><button class="primary">Save</button></div></form><p class="muted">A range can be removed once no doors are in it.</p>');
    var fm = $('#f');
    fm.onsubmit = function (e) {
      e.preventDefault(); var b = fm.querySelector('button'); busy(b, true);
      var edits = C.categories.map(function (k, i) { var q = function (n) { return fm.querySelector('[name=' + n + '][data-i="' + i + '"]'); }; return { id: k.id, name: q('name').value.trim(), intro: q('intro').value.trim(), group: q('group').value, remove: !!(q('remove') && q('remove').checked) }; });
      var nn = val(fm, 'new_name'), ni = val(fm, 'new_intro');
      save(function (data) {
        edits.forEach(function (x) { data.categories.forEach(function (k) { if (k.id === x.id && x.name) { k.name = x.name; k.intro = x.intro; if (x.group) k.group = x.group; else delete k.group; } }); });
        data.categories = data.categories.filter(function (k) { var x = edits.filter(function (y) { return y.id === k.id; })[0]; return !(x && x.remove && !data.doors.some(function (d) { return d.category === k.id; })); });
        if (nn && !data.categories.some(function (k) { return k.id === slug(nn); })) data.categories.push({ id: slug(nn), name: nn, intro: ni });
      }).then(route).catch(function (e2) { busy(b, false); fail(e2); });
    };
  }
  function vTimbers() {
    shell('<h1>Timbers</h1><form class="aform" id="f"><div class="gis">' + C.timbers.map(function (t, i) {
      return '<div class="gi"><img src="' + esc(img(t.photo)) + '" alt=""><label>Name<input name="name" data-i="' + i + '" value="' + esc(t.name) + '"></label><label>Note<input name="note" data-i="' + i + '" value="' + esc(t.note) + '"></label><label class="chk"><input type="checkbox" name="remove" data-i="' + i + '"> Remove</label></div>';
    }).join('') + '</div><fieldset><legend>Add a timber</legend><div class="two"><label>Name<input name="new_name"></label><label>Note<input name="new_note"></label></div><label>Swatch photo<input type="file" name="new_photo" accept="image/*"></label></fieldset>' +
      '<div class="actions"><button class="primary">Save</button></div></form>');
    var fm = $('#f');
    fm.onsubmit = function (e) {
      e.preventDefault(); var b = fm.querySelector('button'); busy(b, true);
      var edits = C.timbers.map(function (t, i) { var q = function (n) { return fm.querySelector('[name=' + n + '][data-i="' + i + '"]'); }; return { id: t.id, name: q('name').value.trim(), note: q('note').value.trim(), remove: q('remove').checked }; });
      var nn = val(fm, 'new_name'), nt = val(fm, 'new_note'), file = fm.elements.new_photo.files[0];
      (nn && file ? upload(file, 'timbers') : Promise.resolve('')).then(function (url) {
        return save(function (data) {
          edits.forEach(function (x) { data.timbers.forEach(function (t) { if (t.id === x.id && x.name) { t.name = x.name; t.note = x.note; } }); });
          var gone = edits.filter(function (x) { return x.remove; }).map(function (x) { return x.id; });
          data.timbers = data.timbers.filter(function (t) { return gone.indexOf(t.id) < 0; });
          data.doors.forEach(function (d) { d.timbers = (d.timbers || []).filter(function (x) { return gone.indexOf(x) < 0; }); });
          if (nn && !data.timbers.some(function (t) { return t.id === slug(nn); })) data.timbers.push({ id: slug(nn), name: nn, note: nt, photo: url });
        });
      }).then(route).catch(function (e2) { busy(b, false); fail(e2); });
    };
  }

  // ── history (undo) ───────────────────────────────────────────────────────────
  function vHistory() {
    shell('<h1>History</h1><p class="muted">Loading…</p>'); var at = location.hash;
    sb.from('site_history').select('id,saved_at,saved_by').order('id', { ascending: false }).limit(50).then(function (r) {
      if (location.hash !== at) return;
      if (r.error) return fail(r.error);
      shell('<h1>History</h1><p>Every save keeps the version before it (the last 50). Restore one to undo a mistake. Restoring also keeps the current version here, so you can change your mind.</p>' +
        (!r.data.length ? '<p class="muted">No changes yet.</p>' : '<table class="list"><tr><th>Version from</th><th>Saved by</th><th></th></tr>' + r.data.map(function (h) {
          return '<tr><td>' + esc(new Date(h.saved_at).toLocaleString('en-AU', { dateStyle: 'medium', timeStyle: 'short' })) + '</td><td>' + esc(h.saved_by || 'first version') + '</td><td><button class="btnl" data-r="' + h.id + '">Restore this version</button></td></tr>';
        }).join('') + '</table>'));
      $$('[data-r]').forEach(function (b) {
        b.onclick = function () {
          if (!confirm('Put the website back to this version?')) return;
          sb.from('site_history').select('data').eq('id', b.dataset.r).single().then(function (r2) {
            if (r2.error) throw r2.error;
            return save(function (data) { Object.keys(data).forEach(function (k) { delete data[k]; }); Object.keys(r2.data.data).forEach(function (k) { data[k] = r2.data.data[k]; }); }, 'Restored. The website is updated.');
          }).then(function () { goTo('#doors'); }).catch(fail);
        };
      });
    });
  }

  // ── shared bits for Today, Home page, Notices and the door tools ────────────────
  // Pages a link chosen in the admin may point to (the website checks the same list).
  var PAGES = [['/', 'Home'], ['/doors/', 'Doors'], ['/hardware/', 'Hardware'], ['/mouldings/', 'Timber & mouldings'], ['/timbers/', 'Timber species'], ['/gallery/', 'Our work'], ['/about/', 'About us'],
    ['/delivery/', 'Delivery & lead times'], ['/terms/', 'Terms & warranty'], ['/contact/', 'Contact us'], ['/trade-account/', 'Trade enquiries'], ['/where-to-buy/', 'Where to buy'], ['/quote/', 'Your quote list']];
  function allPages() { return PAGES.concat(C.categories.map(function (k) { return ['/doors/' + k.id + '/', 'Range: ' + k.name]; })); }
  function okPage(p) { return allPages().some(function (x) { return x[0] === p; }); }
  function pageOpts(cur, none) {
    return (none ? '<option value="">' + esc(none) + '</option>' : '') + allPages().map(function (p) { return '<option value="' + esc(p[0]) + '"' + (p[0] === cur ? ' selected' : '') + '>' + esc(p[1]) + '</option>'; }).join('');
  }
  function clean(v, max) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max); }
  function isDay(v) { v = String(v || ''); if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false; var t = new Date(v + 'T12:00:00Z'); return !isNaN(t) && t.toISOString().slice(0, 10) === v; }
  function sydToday() {
    try { var p = {}; new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).forEach(function (x) { p[x.type] = x.value; }); if (p.year) return p.year + '-' + p.month + '-' + p.day; } catch (e) {}
    return today();
  }
  function dayLong(d) { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'long', timeZone: 'UTC' }); }
  function addDays(d, n) { var x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
  function byOrder(a, b) { return (a.order || 0) - (b.order || 0) || String(a.code).localeCompare(b.code); }
  function keepPlace(fn) { var y = window.scrollY; return function () { fn(); window.scrollTo(0, y); }; }

  // ── door picker: tap tiles (picture and name), searchable by name or code, filtered by range ─────────────────
  // max 1 = choose one (tap another to change it); more = a list, in the order tapped. Hidden doors are not offered.
  function picker(id, label, help) {
    return '<div class="pk" id="' + id + '"><p class="pk-h"><b>' + esc(label) + '</b> <span class="pk-n" aria-live="polite"></span></p>' + (help ? '<p class="help">' + esc(help) + '</p>' : '') +
      '<div class="pk-sel"></div><div class="pk-tools"><input type="search" class="pk-q" placeholder="Search a name or code" aria-label="Search for ' + esc(label) + '"><select class="pk-r" aria-label="Range for ' + esc(label) + '"><option value="">All ranges</option>' +
      C.categories.map(function (k) { return '<option value="' + esc(k.id) + '">' + esc(k.name) + '</option>'; }).join('') + '</select></div><div class="pk-res"></div><button type="button" class="btnl pk-more" hidden>Show more</button></div>';
  }
  function pickerOn(id, sel, max, none) {
    var box = $('#' + id); if (!box) return { get: function () { return []; } };
    var byId = {}; C.doors.forEach(function (d) { byId[d.id] = d; });
    var chosen = (Array.isArray(sel) ? sel : sel ? [sel] : []).map(String).filter(function (x, i, a) { return byId[x] && a.indexOf(x) === i; }).slice(0, max), shown = 18, note = '';
    function tile(d, on) {
      return '<button type="button" class="pk-t' + (on ? ' on' : '') + '" aria-pressed="' + on + '" data-id="' + esc(d.id) + '"><img src="' + esc(img(d.photo)) + '" alt="" loading="lazy"><span>' + esc(d.name) + '<small>' + esc(d.code) + (d.hidden ? ' · hidden' : '') + '</small></span>' +
        '<i aria-hidden="true">' + (on ? '✓' : '+') + '</i></button>';
    }
    function draw(focusId) {
      box.querySelector('.pk-sel').innerHTML = chosen.length ? chosen.map(function (x) { return tile(byId[x], true); }).join('') : '<p class="help pk-0">' + esc(none || 'None picked yet.') + '</p>';
      var q = box.querySelector('.pk-q').value.trim().toLowerCase(), r = box.querySelector('.pk-r').value;
      var hits = C.doors.filter(function (d) { return !d.hidden && chosen.indexOf(d.id) < 0 && (!r || d.category === r) && (!q || (d.name + ' ' + d.code).toLowerCase().indexOf(q) > -1); });
      box.querySelector('.pk-res').innerHTML = hits.slice(0, shown).map(function (d) { return tile(d, false); }).join('') || '<p class="help">No match.</p>';
      box.querySelector('.pk-more').hidden = hits.length <= shown;
      box.querySelector('.pk-n').textContent = note || (max === 1 ? (chosen.length ? 'Chosen: ' + byId[chosen[0]].name : '') : chosen.length + ' of ' + max + ' picked');
      note = '';
      var f = focusId && box.querySelector('.pk-t[data-id="' + focusId + '"]'); if (f) f.focus();
    }
    box.addEventListener('click', function (e) {
      var t = e.target.closest('.pk-t');
      if (t) {
        var x = t.dataset.id, i = chosen.indexOf(x);
        if (i > -1) chosen.splice(i, 1); else if (max === 1) chosen = [x]; else if (chosen.length >= max) note = max + ' of ' + max + ' picked: take one off first'; else chosen.push(x);
        return draw(x);
      }
      if (e.target.closest('.pk-more')) { shown += 18; draw(); }
    });
    box.querySelector('.pk-q').addEventListener('input', function () { shown = 18; draw(); });
    box.querySelector('.pk-r').addEventListener('change', function () { shown = 18; draw(); });
    draw();
    return { get: function () { return chosen.slice(); } };
  }

  // ── a picture or footage slot: his photo, his clip (where the slot plays footage) or the default ───────────────
  function slotCur(s, k) { var sl = s.slots && typeof s.slots === 'object' ? s.slots : {}; return typeof sl[k] === 'string' ? sl[k] : k === 'hero_1' ? s.clip_hero || '' : k === 'closing' ? s.clip_closing || '' : ''; }
  function isClipUrl(x) { return /\.(mp4|mov)$/i.test(String(x).split(/[?#]/)[0]) || /\/clips\//.test(x); }
  function mediaBox(s, k, label, clips, dflt) {
    var cur = safeSrc(slotCur(s, k));
    var now = !cur ? '<p class="help">Now: ' + esc(dflt) + '.</p>' : isClipUrl(cur) ? '<video class="thumb" src="' + esc(cur) + '" muted playsinline controls preload="metadata"></video>' : '<img class="thumb" src="' + esc(cur) + '" alt="">';
    return '<div class="clip"><p class="clip-h">' + esc(label) + '</p>' + now + (cur ? '<label class="chk"><input type="checkbox" name="' + k + '_off"> Go back to ' + esc(dflt) + '</label>' : '') +
      '<label>' + (cur ? 'Replace it' : clips ? 'Use your own photo or clip' : 'Use your own photo') + (clips ? ' <small>a photo, or a clip: MP4 or MOV, up to 12 MB, about 10 seconds at 1080p</small>' : '') +
      '<input type="file" name="' + k + '_f" accept="image/*' + (clips ? ',video/mp4,video/quicktime,.mp4,.mov' : '') + '"></label></div>';
  }
  // Uploads what was chosen in the slots; gives the new slots (the older clip_hero / clip_closing move in here).
  function slotsNow(s) {
    var sl = {}, old = s.slots && typeof s.slots === 'object' ? s.slots : {};
    Object.keys(old).forEach(function (k) { if (typeof old[k] === 'string' && old[k]) sl[k] = old[k]; });
    if (s.clip_hero && !sl.hero_1) sl.hero_1 = s.clip_hero; if (s.clip_closing && !sl.closing) sl.closing = s.clip_closing;
    return sl;
  }
  function slotUploads(fm, s, keys, clipKeys) {
    var sl = slotsNow(s);
    return Promise.all(keys.map(function (k) {
      var f = fm.elements[k + '_f'] && fm.elements[k + '_f'].files[0], vid = f && (/^video\//.test(f.type) || /\.(mp4|mov)$/i.test(f.name));
      if (f && vid && clipKeys.indexOf(k) < 0) return Promise.reject(plain('That slot takes a photo, not a video.'));
      if (f) return (vid ? uploadClip(f, k) : upload(f, 'site')).then(function (url) { sl[k] = url; });
      if (checked(fm, k + '_off')) delete sl[k];
    })).then(function () { return sl; });
  }

  // ── Home page: the sections in order, their words, the pictures and footage, the slides ───────────────────────
  var SECS = [['range', 'Shop by range', 1], ['some', 'Some of our doors', 0], ['mto', 'The orange moving sign', 0], ['jobs', 'Shop by job', 1], ['why', 'Why builders order from us', 0],
    ['floor', 'Timber at work: three big footage tiles', 0], ['scene', 'See them in place', 1], ['panels', 'The two big colour panels', -1], ['reel', 'Cut, planed, sanded: the moving footage row', 0], ['help', 'Help and services', 0], ['band', 'The dark lead-time band', 0]];
  var SDEF = { range: ['Shop by range.', 'listings, doors to hardware (with the count)'], some: ['Some of our doors.'], mto: ['our timbers: Merbau · Red Oak · Walnut …'], jobs: ['Shop by job.', 'Start with the room you’re working on.'],
    why: ['Why builders order from us.'], scene: ['See them in place.', 'Tap a dot for the door. Every one is made in your size, in your timber.'], help: ['Help and services.'], band: ['Made to order:'], floor: ['Timber at work.'], reel: ['Cut, planed, sanded.'], hero: ['Made for your job.', 'Timber doors · Girraween, Sydney'] };
  var SMAX = { mto: 24, band: 30 };
  var WHY = [['made', 'Made to order', 'Made to your size and timber', '/delivery/'], ['warranty', 'Warranty', 'the warranty years, e.g. 1-year warranty', '/terms/'], ['trade', 'Trade', 'Trade enquiries welcome', '/trade-account/'],
    ['timber', 'Timber', 'the number of timbers, e.g. 9 timbers', '/timbers/'], ['where', 'Buy direct', 'Where to buy', '/where-to-buy/']];
  var WHY_TAGS = ['Made to order', 'Warranty', 'Trade', 'Timber', 'Buy direct'];
  var SLOT_KEYS = ['hero_1', 'hero_2', 'hero_3', 'closing', 'about', 'how', 'delivery', 'band', 'why_made', 'why_warranty', 'why_trade', 'why_timber', 'why_where', 'scene'];
  var CLIP_SLOTS = ['hero_1', 'hero_2', 'hero_3', 'closing', 'about', 'how', 'delivery', 'band'];
  var HERO_KEYS = [['photo', 'Your banner photo'], ['h1', 'Opening footage 1'], ['story', 'Our story photo'], ['h2', 'Opening footage 2'], ['h3', 'Opening footage 3']];
  function homeOrder(s) {
    var ids = SECS.map(function (x) { return x[0]; }), seen = {}, out = [];
    (Array.isArray(s.home_layout) ? s.home_layout : []).forEach(function (x) { if (x && ids.indexOf(x.id) > -1 && !seen[x.id]) { seen[x.id] = 1; out.push({ id: x.id, on: x.on !== false }); } });
    ids.forEach(function (id, i) { if (!seen[id]) out.splice(Math.min(i, out.length), 0, { id: id, on: id !== 'range' }); });
    return out;
  }
  function vHome() {
    var s = C.settings, hc = s.home_copy && typeof s.home_copy === 'object' ? s.home_copy : {}, cp = function (id) { return hc[id] && typeof hc[id] === 'object' ? hc[id] : {}; };
    var cfgWhy = {}; (Array.isArray(s.why) ? s.why : []).forEach(function (c) { if (c && c.id) cfgWhy[c.id] = c; });
    var words = function (id, hasK) {
      var max = SMAX[id] || 40;
      return '<div class="two"><label>' + (id === 'mto' ? 'The word on the sign' : id === 'band' ? 'The words before the lead time' : 'Heading') + ' <small>up to ' + max + ' letters. Empty: “' + esc(SDEF[id][0]) + '”</small><input name="h_' + id + '" maxlength="' + max + '" value="' + esc(cp(id).h || '') + '"></label>' +
        (hasK ? '<label>Line under it <small>up to 140 letters. Empty: ' + esc(SDEF[id][1]) + '</small><input name="k_' + id + '" maxlength="140" value="' + esc(cp(id).k || '') + '"></label>' : '') + '</div>';
    };
    var extra = {
      some: function () {
        var pick = Array.isArray(s.home_doors) && s.home_doors.length > 0;
        return '<div class="radios" role="radiogroup" aria-label="Which doors"><label class="chk"><input type="radio" name="home_mode" value="auto"' + ck(!pick) + '> Automatic: a mix from every range</label><label class="chk"><input type="radio" name="home_mode" value="pick"' + ck(pick) + '> Let me choose (3 to 12)</label></div>' +
          '<div id="hpick"' + (pick ? '' : ' hidden') + '>' + picker('pk-picks', 'Doors to show', 'Tap a door to add it; tap it again to take it off. They show in the order you tap them, first under “Our picks”.') + '</div>';
      },
      why: function () {
        return WHY.map(function (w) {
          var c = cfgWhy[w[0]] || {};
          return '<div class="wy-e"><p class="clip-h">Card: ' + esc(w[1]) + '</p><label class="chk"><input type="checkbox" name="wy_on_' + w[0] + '"' + ck(c.on !== false) + '> Show this card</label>' +
            '<div class="two"><label>Title <small>up to 40 letters. Empty: ' + esc(w[2]) + '</small><input name="wy_t_' + w[0] + '" maxlength="40" value="' + esc(c.title || '') + '"></label>' +
            '<label>Tag on the picture<select name="wy_g_' + w[0] + '">' + WHY_TAGS.map(function (t) { return '<option' + ((c.tag || w[1]) === t ? ' selected' : '') + '>' + esc(t) + '</option>'; }).join('') + '</select></label></div>' +
            '<label>Opens<select name="wy_l_' + w[0] + '">' + pageOpts(c.link && okPage(c.link) ? c.link : w[3]) + '</select></label>' + mediaBox(s, 'why_' + w[0], 'Picture', false, 'the picture it has now') + '</div>';
        }).join('');
      },
      scene: function () {
        return mediaBox(s, 'scene', 'The scene picture', false, 'the Cedar 5 visualisation') + '<p class="help">The dots sit where they were drawn on the visualisation, so they show only on it, not on your own picture.</p>' +
          picker('pk-spot0', 'Dot 1 opens', 'Now: Cedar 5 unless you choose another door.') + picker('pk-spot1', 'Dot 2 opens', 'Now: the Cedar Entrance Doors range unless you choose a door.');
      },
      panels: function () { return picker('pk-f1', 'First panel (Navy)', 'Now: Cedar 5 unless you choose another.') + picker('pk-f2', 'Second panel (Red Oxide)', 'Now: the Madrid 1800 pull handle unless you choose another.'); },
      band: function () { return mediaBox(s, 'band', 'Behind the band', true, 'the stock footage'); }
    };
    var hp = safeSrc(s.hero_photo), hh = safeSrc(s.heritage_photo);
    var ho = (Array.isArray(s.hero_order) ? s.hero_order : []).filter(function (k, i, a) { return HERO_KEYS.some(function (h) { return h[0] === k; }) && a.indexOf(k) === i; });
    HERO_KEYS.forEach(function (h) { if (ho.indexOf(h[0]) < 0) ho.push(h[0]); });
    var hname = function (k) { var h = HERO_KEYS.filter(function (x) { return x[0] === k; })[0][1]; return h + (k === 'photo' && !hp ? ' (none yet: skipped)' : k === 'story' && !hh ? ' (none yet, add it in Business details: skipped)' : ''); };
    var mv = function (what) { return '<span class="mv"><button type="button" class="btnl" data-up aria-label="Move ' + esc(what) + ' up">↑ Up</button><button type="button" class="btnl" data-dn aria-label="Move ' + esc(what) + ' down">↓ Down</button></span>'; };
    var secName = {}; SECS.forEach(function (x) { secName[x[0]] = x; });
    shell('<div class="bar"><h1>Home page</h1><button type="button" class="btnl" id="pv1">Preview the home page ↗</button></div>' +
      '<p class="help lead">Turn sections on or off, put them in your order, change their words and pictures. Nothing changes on the website until you press Save. Every save can be undone in History.</p>' +
      '<form class="aform" id="f"><fieldset><legend>Opening slides <small>always first</small></legend>' +
        '<div class="two"><label>Big heading <small>up to 40 letters. Empty: “Made for your job.”</small><input name="h_hero" maxlength="40" value="' + esc(cp('hero').h || '') + '"></label><label>Small line above it <small>up to 140 letters. Empty: “' + esc(SDEF.hero[1]) + '”</small><input name="k_hero" maxlength="140" value="' + esc(cp('hero').k || '') + '"></label></div>' +
        '<div class="clip"><p class="clip-h">Your banner photo</p>' + (hp ? '<img class="thumb" id="prev" src="' + esc(hp) + '" alt=""><label class="chk"><input type="checkbox" name="hero_off"> Take it off the home page</label>' : '<img class="thumb" id="prev" alt="" hidden><p class="help">None yet. A wide photo works best.</p>') +
        '<label>' + (hp ? 'Replace it' : 'Add one') + '<input type="file" name="hero" accept="image/*"></label></div>' +
        mediaBox(s, 'hero_1', 'Opening footage 1', true, 'the stock footage') + mediaBox(s, 'hero_2', 'Opening footage 2', true, 'the stock footage') + mediaBox(s, 'hero_3', 'Opening footage 3', true, 'the stock footage') +
        '<h2>Slide order</h2><ol class="ord" id="hord">' + ho.map(function (k) { return '<li data-k="' + k + '"><span>' + esc(hname(k)) + '</span>' + mv(hname(k)) + '</li>'; }).join('') + '</ol>' +
        '<label class="short2">Each slide shows for<select name="hero_secs">' + [5, 6, 7, 8, 9, 10, 11, 12].map(function (n) { return '<option value="' + n + '"' + ((parseInt(s.hero_secs, 10) || 7) === n ? ' selected' : '') + '>' + n + ' seconds</option>'; }).join('') + '</select></label></fieldset>' +
      '<fieldset><legend>Sections, top to bottom</legend><p class="help">Switch a section off to hide it. Use Up and Down to move it. The closing film and the footer always end the page.</p><div id="secs">' +
        homeOrder(s).map(function (o) {
          var x = secName[o.id];
          return '<div class="sec' + (o.on ? '' : ' off') + '" data-id="' + o.id + '"><div class="sec-h"><b class="sec-n">' + esc(x[1]) + '</b><label class="chk sw"><input type="checkbox" name="on_' + o.id + '"' + ck(o.on) + '> Show</label>' + mv(x[1]) + (x[2] >= 0 || extra[o.id] ? '<button type="button" class="btnl sm sec-x" aria-expanded="false">Edit</button>' : '') + '</div>' +
            '<div class="sec-b">' + (x[2] >= 0 ? words(o.id, x[2] === 1) : '') + (extra[o.id] ? extra[o.id]() : '') + '</div></div>';
        }).join('') + '</div></fieldset>' +
      '<fieldset><legend>Closing film <small>at the bottom of every page</small></legend>' + mediaBox(s, 'closing', 'Closing film', true, 'the stock footage') + '</fieldset>' +
      '<fieldset><legend>Footage on other pages</legend>' + mediaBox(s, 'about', 'About us: the top', true, 'the stock footage') + mediaBox(s, 'how', 'About us: the three steps', true, 'the stock footage') + mediaBox(s, 'delivery', 'Delivery: the top', true, 'the stock footage') + '</fieldset>' +
      '<div class="actions wrap"><button class="primary">Save</button><button type="button" class="btnl" id="pv2">Preview the home page ↗</button></div></form>');
    var fm = $('#f');
    var pk = { picks: pickerOn('pk-picks', s.home_doors, 12), f1: pickerOn('pk-f1', s.feature_1, 1, 'Not chosen: Cedar 5.'), f2: pickerOn('pk-f2', s.feature_2, 1, 'Not chosen: the Madrid 1800 pull.'),
      s0: pickerOn('pk-spot0', (s.scene_spots || [])[0], 1, 'Not chosen: Cedar 5.'), s1: pickerOn('pk-spot1', (s.scene_spots || [])[1], 1, 'Not chosen: the Cedar range.') };
    $$('input[name=home_mode]').forEach(function (r) { r.onchange = function () { $('#hpick').hidden = val(fm, 'home_mode') !== 'pick'; }; });
    fm.elements.hero.onchange = function () { if (this.files[0]) { var p = $('#prev'); p.src = URL.createObjectURL(this.files[0]); p.hidden = false; } };
    // Each section folds shut until he taps Edit; a box the form needs filled opens its section by itself.
    var secOpen = function (r, o) { r.classList.toggle('shut', !o); var b = r.querySelector('.sec-x'); if (b) { b.setAttribute('aria-expanded', String(o)); b.textContent = o ? 'Done' : 'Edit'; } };
    $$('#secs .sec').forEach(function (r) { if (r.querySelector('.sec-x')) secOpen(r, false); });
    $$('.sec-x').forEach(function (b) { b.onclick = function () { var r = b.closest('.sec'); secOpen(r, r.classList.contains('shut')); }; });
    $('#f').addEventListener('invalid', function (e) { var r = e.target.closest && e.target.closest('.sec.shut'); if (r) secOpen(r, true); }, true);
    $$('.sec input[name^=on_]').forEach(function (c) { c.onchange = function () { c.closest('.sec').classList.toggle('off', !c.checked); }; });
    // Up and Down move the row at once (no animation) and keep the button under the finger focused.
    fm.addEventListener('click', function (e) {
      var b = e.target.closest('[data-up],[data-dn]'); if (!b) return;
      var row = b.closest('.sec, li'), up = b.hasAttribute('data-up'), to = up ? row.previousElementSibling : row.nextElementSibling; if (!to) return;
      row.parentNode.insertBefore(row, up ? to : to.nextElementSibling); b.focus();
    });
    function collect() {
      var copy = {};
      ['hero'].concat(SECS.map(function (x) { return x[0]; })).forEach(function (id) {
        var h = clean(val(fm, 'h_' + id), SMAX[id] || 40), k = clean(val(fm, 'k_' + id), 140);
        if (h || k) { copy[id] = {}; if (h) copy[id].h = h; if (k) copy[id].k = k; }
      });
      var picks = pk.picks.get();
      return {
        home_copy: copy,
        home_layout: $$('#secs .sec').map(function (r) { return { id: r.dataset.id, on: !!r.querySelector('input[name^=on_]').checked }; }),
        hero_order: $$('#hord li').map(function (li) { return li.dataset.k; }),
        hero_secs: Math.max(5, Math.min(12, parseInt(val(fm, 'hero_secs'), 10) || 7)),
        home_doors: val(fm, 'home_mode') === 'pick' ? picks.slice(0, 12) : [],
        feature_1: pk.f1.get()[0] || '', feature_2: pk.f2.get()[0] || '',
        scene_spots: [pk.s0.get()[0] || '', pk.s1.get()[0] || ''],
        why: WHY.map(function (w) { var l = val(fm, 'wy_l_' + w[0]), g = val(fm, 'wy_g_' + w[0]); return { id: w[0], on: checked(fm, 'wy_on_' + w[0]), title: clean(val(fm, 'wy_t_' + w[0]), 40), tag: WHY_TAGS.indexOf(g) > -1 ? g : w[1], link: okPage(l) ? l : w[3] }; })
      };
    }
    function preview() {
      var x = collect(), sl = slotsNow(s);
      SLOT_KEYS.forEach(function (k) { if (checked(fm, k + '_off')) delete sl[k]; });
      x.slots = sl; x.clip_hero = ''; x.clip_closing = ''; if (checked(fm, 'hero_off')) x.hero_photo = '';
      try { localStorage.setItem('rda-preview', JSON.stringify({ t: Date.now(), s: x })); } catch (e) { return fail(plain('This browser would not keep the preview. Save instead, then look.')); }
      window.open(BASE + '/?preview=1', '_blank', 'noopener');
    }
    $('#pv1').onclick = preview; $('#pv2').onclick = preview;
    fm.onsubmit = function (e) {
      e.preventDefault(); var b = fm.querySelector('button.primary'); busy(b, true);
      var x = collect();
      if (val(fm, 'home_mode') === 'pick' && x.home_doors.length < 3) { busy(b, false); return fail(plain('Pick at least 3 doors for “Some of our doors”, or choose Automatic.')); }
      var file = fm.elements.hero.files[0];
      Promise.all([slotUploads(fm, s, SLOT_KEYS, CLIP_SLOTS), file ? upload(file, 'site') : null]).then(function (r) {
        var sl = r[0], heroUrl = r[1];
        return save(function (data) {
          var st = data.settings, known = function (id) { return !id || data.doors.some(function (d) { return d.id === id; }); };
          Object.keys(x).forEach(function (k) { st[k] = x[k]; });
          ['feature_1', 'feature_2'].forEach(function (k) { if (!known(st[k])) st[k] = ''; });
          st.home_doors = st.home_doors.filter(known); st.scene_spots = st.scene_spots.map(function (id) { return known(id) ? id : ''; });
          st.slots = sl; st.clip_hero = ''; st.clip_closing = '';
          if (heroUrl) st.hero_photo = heroUrl; else if (checked(fm, 'hero_off')) st.hero_photo = '';
        }, 'Saved. The home page is updated.');
      }).then(route).catch(function (e2) { busy(b, false); fail(e2); });
    };
  }

  // ── Notices: announcements in the strip, and closed dates ─────────────────────────────────────────────────────
  function vNotices() {
    var s = C.settings, t = sydToday(), cz = s.closure && typeof s.closure === 'object' ? s.closure : {};
    var anns = (Array.isArray(s.announcements) ? s.announcements : []).slice(0, 5);
    function st(a) { return !isDay(a.from) || !isDay(a.to) ? '' : t < a.from ? 'Starts ' + dayLong(a.from) + '.' : t > a.to ? 'Ended ' + dayLong(a.to) + '. Remove it when you like.' : 'Showing now, until ' + dayLong(a.to) + '.'; }
    function row(a) {
      a = a || {};
      return '<div class="ann"><div class="two"><label>Title <small>up to 40 letters</small><input name="a_title" maxlength="40" value="' + esc(a.title || '') + '" placeholder="e.g. New: Cedar 12"></label>' +
        '<label>Link <small>optional</small><select name="a_link">' + pageOpts(a.link && okPage(a.link) ? a.link : '', 'No link') + '</select></label></div>' +
        '<label>Line <small>up to 120 letters</small><input name="a_line" maxlength="120" value="' + esc(a.line || '') + '" placeholder="e.g. Our new pivot door is in the warehouse. Come and see it."></label>' +
        '<div class="two"><label>Show from <small>Sydney time</small><input type="date" name="a_from" value="' + esc(isDay(a.from) ? a.from : t) + '"></label><label>Until <small>the last day it shows</small><input type="date" name="a_to" value="' + esc(isDay(a.to) ? a.to : addDays(t, 14)) + '"></label></div>' +
        '<p class="help a-st">' + esc(st(a)) + '</p><label class="chk"><input type="checkbox" name="a_rm"> Remove this announcement</label></div>';
    }
    shell('<h1>Notices</h1><form class="aform" id="f">' +
      '<fieldset><legend>Announcements <small>up to 5</small></legend><p class="help">They show in the strip at the top of every page, only between their dates, before the usual messages. On phones only the title shows, so put the key words there.</p><div id="anns">' + anns.map(row).join('') + '</div>' +
      '<div class="actions"><button type="button" class="btnl" id="add"' + (anns.length >= 5 ? ' hidden' : '') + '>+ Add an announcement</button></div></fieldset>' +
      '<fieldset><legend>Closed for a break</legend><p class="help">From 14 days before, and while you are closed, the strip, the Contact page and the quote list say so. Messages and quote lists still come in, with a line that you will reply when you are back.</p>' +
        '<div class="two"><label>First day closed<input type="date" name="cz_from" value="' + esc(isDay(cz.from) ? cz.from : '') + '"></label><label>Last day closed<input type="date" name="cz_to" value="' + esc(isDay(cz.to) ? cz.to : '') + '"></label></div>' +
        '<label>Note <small>optional, up to 160 letters</small><input name="cz_note" maxlength="160" value="' + esc(cz.note || '') + '" placeholder="e.g. Merry Christmas from Bala and the team."></label>' +
        '<p class="help" id="czp" aria-live="polite"></p>' + (cz.from ? '<label class="chk"><input type="checkbox" name="cz_off"> Take the closure off</label>' : '') + '</fieldset>' +
      '<div class="actions"><button class="primary">Save</button><a class="btnl" href="' + BASE + '/" target="_blank">View website ↗</a></div></form>');
    var fm = $('#f');
    $('#add').onclick = function () { $('#anns').insertAdjacentHTML('beforeend', row()); var l = $$('.ann'); l[l.length - 1].querySelector('input').focus(); if (l.length >= 5) this.hidden = true; };
    function czText() {
      var a = val(fm, 'cz_from'), b = val(fm, 'cz_to');
      $('#czp').textContent = !a && !b ? 'No closure set.' : !isDay(a) || !isDay(b) ? 'Choose the first and the last day.' : b < a ? 'The last day is before the first day.' :
        'The website will say: “We’re closed from ' + dayLong(a) + ' to ' + dayLong(b) + '.” from ' + dayLong(addDays(a, -14)) + ', and that you reply from ' + dayLong(addDays(b, 1)) + '.';
    }
    fm.addEventListener('input', czText); czText();
    fm.onsubmit = function (e) {
      e.preventDefault(); var b = fm.querySelector('button.primary');
      var list = [], bad = '';
      $$('.ann').forEach(function (r, i) {
        var q = function (n) { return r.querySelector('[name=' + n + ']'); };
        if (q('a_rm').checked) return;
        var a = { title: clean(q('a_title').value, 40), line: clean(q('a_line').value, 120), link: okPage(q('a_link').value) ? q('a_link').value : '', from: q('a_from').value, to: q('a_to').value };
        if (!a.title && !a.line) return;
        if (!isDay(a.from) || !isDay(a.to)) bad = bad || 'Announcement ' + (i + 1) + ' needs both dates.';
        else if (a.to < a.from) bad = bad || 'Announcement ' + (i + 1) + ': the last day is before the first day.';
        list.push(a);
      });
      var cf = val(fm, 'cz_from'), ct = val(fm, 'cz_to'), off = checked(fm, 'cz_off') || (!cf && !ct);
      if (!off && (!isDay(cf) || !isDay(ct))) bad = bad || 'For the closure, choose the first and the last day.';
      else if (!off && ct < cf) bad = bad || 'For the closure, the last day is before the first day.';
      else if (!off && (new Date(ct) - new Date(cf)) / 864e5 > 92) bad = bad || 'A closure can be up to 3 months.';
      if (bad) return fail(plain(bad));
      busy(b, true);
      save(function (data) {
        data.settings.announcements = list.slice(0, 5);
        data.settings.closure = off ? {} : { from: cf, to: ct, note: clean(val(fm, 'cz_note'), 160) };
      }, 'Saved. The notices are on the website.').then(route).catch(function (e2) { busy(b, false); fail(e2); });
    };
  }

  // ── Doors: quick actions, website prices for a range, and the spreadsheet ─────────────────────────────────────
  function doorAct(act, id, range) {
    var d = C.doors.filter(function (x) { return x.id === id; })[0]; if (!d) return Promise.resolve();
    if (act === 'hide') return save(function (data) { data.doors.forEach(function (x) { if (x.id === id) x.hidden = !x.hidden; }); }, (d.hidden ? 'Showing ' : 'Hid ') + d.code + (d.hidden ? ' on the website.' : ' from the website.'));
    if (act === 'new') return save(function (data) { data.doors.forEach(function (x) { if (x.id === id) { x.new = !x.new; if (!x.new) delete x.new_until; } }); }, d.new ? 'Took the New tag off ' + d.code + '.' : d.code + ' is tagged New.');
    if (act === 'up' || act === 'dn') return save(function (data) {
      var ds = data.doors.filter(function (x) { return x.category === range; }).sort(byOrder), i = ds.map(function (x) { return x.id; }).indexOf(id), j = i + (act === 'up' ? -1 : 1);
      if (i < 0 || j < 0 || j >= ds.length) return;
      var t = ds[i]; ds[i] = ds[j]; ds[j] = t; ds.forEach(function (x, n) { x.order = (n + 1) * 10; });
    }, 'Moved ' + d.code + (act === 'up' ? ' up.' : ' down.'));
    if (act === 'dup') {
      var nid = '';
      return save(function (data) {
        var x = data.doors.filter(function (y) { return y.id === id; })[0]; if (!x) throw new Error('This door was deleted on another device.');
        var c = JSON.parse(JSON.stringify(x)), base = slug(x.code + ' copy'), n = 2; nid = base;
        while (data.doors.some(function (y) { return y.id === nid; })) nid = base + '-' + n++;
        c.id = nid; c.code = String(x.code) + ' (copy)'; c.name = String(x.name) + ' (copy)'; c.hidden = true; c.new = false; delete c.new_until; c.order = (x.order || 0) + 1;
        data.doors.push(c);
      }, 'Copied ' + d.code + '. The copy is hidden from the website until you untick “Hide from the website” below.').then(function () { goTo('#door/' + nid); return 'away'; });
    }
    return Promise.resolve();
  }
  // Website prices are free text ("From $1,250 + GST"); every dollar amount in it changes, the words stay.
  function priceChange(t, f, step) {
    t = String(t || ''); if (!t.trim()) return null;
    var re = /\$\s?(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?/g;
    if (!/\$\s?\d/.test(t)) { if (!/^\s*(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?\s*$/.test(t)) return null; re = /(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?/g; }
    return t.replace(re, function (m, a, dec) {
      var v = parseFloat(a.replace(/,/g, '') + (dec || '')) * f, cents = !!dec && !step;
      v = step ? Math.max(step, Math.round(v / step) * step) : cents ? Math.round(v * 100) / 100 : Math.round(v);
      return (m.charAt(0) === '$' ? '$' : '') + v.toLocaleString('en-AU', { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0, useGrouping: a.indexOf(',') > -1 || m.charAt(0) === '$' });
    });
  }
  function priceTool() {
    return '<details class="tool" id="bp"><summary>Website prices: change a whole range</summary><div class="tool-b"><p class="help">Prices show on the website; an empty price shows “Price on request”. This changes every price in one range by a percentage. You see each change before anything is saved, and it is one step in History.</p>' +
      '<div class="two"><label>Range<select id="bp_r">' + C.categories.map(function (k) { return '<option value="' + esc(k.id) + '">' + esc(k.name) + ' (' + C.doors.filter(function (d) { return d.category === k.id && String(d.price || '').trim(); }).length + ' priced)</option>'; }).join('') + '</select></label>' +
      '<label>Up or down<select id="bp_d"><option value="1">Up</option><option value="-1">Down</option></select></label></div>' +
      '<div class="two"><label>By (%) <small>0.5 to 50</small><input id="bp_p" inputmode="decimal" value="5"></label><label>Round to<select id="bp_x"><option value="0">Leave as it comes</option><option value="5">The nearest $5</option><option value="10">The nearest $10</option></select></label></div>' +
      '<div class="actions"><button type="button" class="btnl" id="bp_go">Show the change</button></div><div id="bp_out" aria-live="polite"></div></div></details>';
  }
  function priceWire() {
    var plan = null;
    $('#bp_go').onclick = function () {
      var r = $('#bp_r').value, p = parseFloat(String($('#bp_p').value).replace(',', '.')), dir = +$('#bp_d').value, step = +$('#bp_x').value, k = C.categories.filter(function (x) { return x.id === r; })[0];
      if (!(p >= 0.5 && p <= 50)) { $('#bp_out').innerHTML = '<p class="err">Type a percentage from 0.5 to 50.</p>'; return; }
      var ds = C.doors.filter(function (d) { return d.category === r; }).sort(byOrder), rows = [], none = 0, odd = 0;
      ds.forEach(function (d) { var b = String(d.price || ''); if (!b.trim()) { none++; return; } var a = priceChange(b, 1 + dir * p / 100, step); if (a == null) { odd++; return; } if (a !== b) rows.push([d, b, a]); });
      plan = { range: r, rows: rows.map(function (x) { return [x[0].id, x[1], x[2]]; }) };
      $('#bp_out').innerHTML = '<p><b>' + esc(k ? k.name : r) + ':</b> ' + (dir > 0 ? 'up' : 'down') + ' ' + esc(p) + '%' + (step ? ', to the nearest $' + step : '') + '.</p>' +
        (rows.length ? '<table class="list"><tr><th>Code</th><th>Name</th><th>Now</th><th>New</th></tr>' + rows.map(function (x) { return '<tr><td>' + esc(x[0].code) + '</td><td>' + esc(x[0].name) + '</td><td>' + esc(x[1]) + '</td><td><b>' + esc(x[2]) + '</b></td></tr>'; }).join('') + '</table>' : '<p class="muted">No prices to change.</p>') +
        (none ? '<p class="help">' + none + ' with no price (“Price on request”) stay as they are.</p>' : '') + (odd ? '<p class="help">' + odd + ' with a price we could not read stay as they are; change those one by one.</p>' : '') +
        (rows.length ? '<div class="actions"><button type="button" class="primary" id="bp_ok">Save ' + rows.length + ' new price' + (rows.length > 1 ? 's' : '') + '</button></div>' : '');
      var ok = $('#bp_ok');
      if (ok) ok.onclick = function () {
        if (!confirm('Change ' + plan.rows.length + ' prices on the website? You can undo it in History.')) return;
        busy(ok, true); var n = 0;
        save(function (data) { plan.rows.forEach(function (x) { data.doors.forEach(function (d) { if (d.id === x[0] && String(d.price || '') === x[1]) { d.price = x[2]; n++; } }); }); },
          'Changed ' + plan.rows.length + ' prices in ' + (k ? k.name : r) + '. To undo it, use History.').then(function () { route(); }).catch(function (e2) { busy(ok, false); fail(e2); });
      };
    };
  }
  // The spreadsheet: out as CSV (opens in Excel or Google Sheets), back in to change existing products only.
  var CSV_COLS = ['code', 'name', 'range', 'price', 'finishes', 'hidden', 'new'];
  function csvCell(v) { v = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  function csvOut() {
    var ko = {}; C.categories.forEach(function (k, i) { ko[k.id] = i; });
    var ds = C.doors.slice().sort(function (a, b) { return ((ko[a.category] == null ? 99 : ko[a.category]) - (ko[b.category] == null ? 99 : ko[b.category])) || byOrder(a, b); });
    var lines = [CSV_COLS.join(',')].concat(ds.map(function (d) { return [d.code, d.name, d.category, d.price || '', (d.finishes || []).join('; '), d.hidden ? 'yes' : 'no', d.new ? 'yes' : 'no'].map(csvCell).join(','); }));
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' }));
    a.download = 'rda-catalogue-' + today() + '.csv'; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function parseCSV(t) {
    var rows = [], row = [], f = '', q = false, c;
    t = String(t).replace(/^\ufeff/, '');
    for (var i = 0; i < t.length; i++) {
      c = t[i];
      if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
      else if (c === '"') q = true; else if (c === ',') { row.push(f); f = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
      else f += c;
    }
    if (f !== '' || row.length) { row.push(f); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (x) { return String(x).trim(); }); });
  }
  function csvPlan(text) {
    var rows = parseCSV(text), errs = [], ch = [], missing = [];
    if (!rows.length) return { errs: ['The file is empty.'] };
    if (rows.length > 3001) return { errs: ['The file has more than 3,000 rows.'] };
    var head = rows[0].map(function (h) { return String(h).trim().toLowerCase(); });
    var unknown = head.filter(function (h) { return CSV_COLS.indexOf(h) < 0; });
    if (unknown.length) return { errs: ['These columns are not ones we can read: ' + unknown.map(function (x) { return '“' + x + '”'; }).join(', ') + '. Use only: ' + CSV_COLS.join(', ') + '.'] };
    if (head.indexOf('code') < 0) return { errs: ['The first row needs a “code” column.'] };
    if (head.some(function (h, i) { return head.indexOf(h) !== i; })) return { errs: ['A column name is in the first row twice.'] };
    var byCode = {}; C.doors.forEach(function (d) { byCode[String(d.code).trim().toLowerCase()] = d; });
    var seen = {}, yes = function (v) { v = v.toLowerCase(); return /^(yes|y|true|1)$/.test(v) ? true : /^(no|n|false|0|)$/.test(v) ? false : null; };
    rows.slice(1).forEach(function (r, i) {
      var line = i + 2, get = function (h) { var j = head.indexOf(h); return j < 0 ? null : String(r[j] == null ? '' : r[j]).replace(/^'(?=[=+\-@])/, '').trim(); };
      var code = get('code'), d = byCode[String(code).toLowerCase()];
      if (!code) return errs.push('Row ' + line + ': no code.');
      if (seen[code.toLowerCase()]) return errs.push('Row ' + line + ': ' + code + ' is in the file twice.');
      seen[code.toLowerCase()] = 1;
      if (!d) return missing.push(code);
      var add = function (field, before, after, show) { if (JSON.stringify(before) !== JSON.stringify(after)) ch.push({ id: d.id, code: d.code, field: field, before: before, after: after, show: show || [before, after] }); };
      var v;
      if ((v = get('name')) !== null) { if (!v) errs.push('Row ' + line + ' (' + code + '): the name is empty.'); else if (v.length > 120) errs.push('Row ' + line + ' (' + code + '): the name is longer than 120 letters.'); else add('name', d.name, v); }
      if ((v = get('range')) !== null) {
        var k = C.categories.filter(function (x) { return x.id === v || x.name.toLowerCase() === v.toLowerCase(); })[0];
        if (!k) errs.push('Row ' + line + ' (' + code + '): “' + v + '” is not one of the ranges.'); else add('category', d.category, k.id, [d.category, k.id]);
      }
      if ((v = get('price')) !== null) { if (v.length > 60) errs.push('Row ' + line + ' (' + code + '): the price is longer than 60 letters.'); else add('price', d.price || '', v, [d.price || 'Price on request', v || 'Price on request']); }
      if ((v = get('finishes')) !== null) {
        var fs = v.split(/;|\n/).map(function (x) { return x.trim(); }).filter(Boolean);
        if (fs.length > 40 || fs.some(function (x) { return x.length > 60; })) errs.push('Row ' + line + ' (' + code + '): up to 40 finishes, each up to 60 letters.'); else add('finishes', d.finishes || [], fs, [(d.finishes || []).join('; '), fs.join('; ')]);
      }
      ['hidden', 'new'].forEach(function (h) { if ((v = get(h)) === null) return; var b = yes(v); if (b === null) errs.push('Row ' + line + ' (' + code + '): “' + h + '” should be yes or no.'); else add(h, !!d[h], b, [d[h] ? 'yes' : 'no', b ? 'yes' : 'no']); });
    });
    return { errs: errs, ch: ch, missing: missing };
  }
  function csvTool() {
    return '<details class="tool" id="csv"><summary>Spreadsheet: download or bring back (CSV)</summary><div class="tool-b"><p class="help">Download the catalogue to change names, ranges, prices, finishes, hidden and new in Excel or Google Sheets, then bring it back. Only products already here change, matched by their code; nothing is added or deleted. You see every change before it is saved.</p>' +
      '<div class="actions"><button type="button" class="btnl" id="csv_dl">Download the spreadsheet</button></div>' +
      '<label>Bring it back <small>a CSV file with the columns ' + CSV_COLS.join(', ') + '</small><input type="file" id="csv_f" accept=".csv,text/csv"></label><div id="csv_out" aria-live="polite"></div></div></details>';
  }
  function csvWire() {
    $('#csv_dl').onclick = csvOut;
    $('#csv_f').onchange = function () {
      var f = this.files[0], out = $('#csv_out'); if (!f) return;
      if (f.size > 2 * 1048576) { out.innerHTML = '<p class="err">That file is over 2 MB. Is it the right one?</p>'; return; }
      var rd = new FileReader();
      rd.onload = function () {
        var p = csvPlan(rd.result);
        if (p.errs.length) { out.innerHTML = '<div class="err"><p>Nothing was changed. Fix these in the spreadsheet, save it as CSV and bring it back:</p><ul>' + p.errs.slice(0, 30).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' + (p.errs.length > 30 ? '<p>…and ' + (p.errs.length - 30) + ' more.</p>' : '') + '</div>'; return; }
        out.innerHTML = (p.missing.length ? '<p class="help">' + p.missing.length + ' code' + (p.missing.length > 1 ? 's are' : ' is') + ' not in the catalogue and will be left out: ' + esc(p.missing.slice(0, 12).join(', ')) + (p.missing.length > 12 ? '…' : '') + '</p>' : '') +
          (p.ch.length ? '<p><b>' + p.ch.length + ' change' + (p.ch.length > 1 ? 's' : '') + ':</b></p><table class="list"><tr><th>Code</th><th>What</th><th>Now</th><th>New</th></tr>' + p.ch.slice(0, 300).map(function (c) { return '<tr><td>' + esc(c.code) + '</td><td>' + esc(c.field === 'category' ? 'range' : c.field) + '</td><td>' + esc(c.show[0]) + '</td><td><b>' + esc(c.show[1]) + '</b></td></tr>'; }).join('') + '</table>' +
            (p.ch.length > 300 ? '<p class="help">…and ' + (p.ch.length - 300) + ' more.</p>' : '') + '<div class="actions"><button type="button" class="primary" id="csv_ok">Save ' + p.ch.length + ' change' + (p.ch.length > 1 ? 's' : '') + '</button></div>' : '<p class="muted">Nothing is different from the website.</p>');
        var ok = $('#csv_ok');
        if (ok) ok.onclick = function () {
          if (!confirm('Save ' + p.ch.length + ' changes from the spreadsheet? You can undo it in History.')) return;
          busy(ok, true);
          save(function (data) { p.ch.forEach(function (c) { data.doors.forEach(function (d) { if (d.id === c.id) d[c.field] = c.after; }); }); }, 'Saved ' + p.ch.length + ' changes from the spreadsheet. To undo it, use History.')
            .then(function () { route(); }).catch(function (e2) { busy(ok, false); fail(e2); });
        };
      };
      rd.onerror = function () { out.innerHTML = '<p class="err">That file could not be read.</p>'; };
      rd.readAsText(f);
    };
  }

  // ── Today: what needs him now, on his phone ──────────────────────────────────────────────────────────────────
  var lastSeen = null;
  // WhatsApp needs the mobile number in full: 0412 345 678 or +61 412 345 678 become 61412345678. Landlines get no WhatsApp link.
  function waNum(p) { var d = String(p || '').replace(/\D/g, ''); return /^04\d{8}$/.test(d) ? '61' + d.slice(1) : /^614\d{8}$/.test(d) ? d : /^4\d{8}$/.test(d) ? '61' + d : ''; }
  function late(e) {
    if (!isOpen(e)) return false; if (e.due_date && e.due_date < today()) return true;
    return (e.status === 'new' || e.status === 'quoted') && Date.now() - new Date(e.status_at || e.created_at).getTime() > 3 * 864e5;
  }
  var LEADS = ['6–8 weeks', '8–12 weeks', '10–14 weeks', '12–16 weeks'];
  function setLead(v) {
    v = clean(v, 30); if (!v) return Promise.resolve();
    return save(function (data) {
      var st = data.settings, old = st.lead_time; st.lead_time = v;
      if (old && old !== v) ['delivery', 'terms', 'about', 'trade', 'quote_terms', 'hero_text'].forEach(function (k) { if (typeof st[k] === 'string') st[k] = st[k].split(old).join(v); });
    }, 'Lead time is now ' + v + ', everywhere on the website.');
  }
  function vToday() {
    if (lastSeen === null) { try { lastSeen = +localStorage.getItem('rda-admin-seen') || 0; localStorage.setItem('rda-admin-seen', String(Date.now())); } catch (e) { lastSeen = 0; } }
    shell('<p class="loading">Loading…</p>'); var at = location.hash;
    sb.from('enquiries').select(ECOLS).order('created_at', { ascending: false }).limit(50).then(function (r) {
      if (location.hash !== at) return;
      if (r.error) { shell('<h1>Today</h1><p class="err">Could not load the orders: ' + esc(r.error.message) + '</p><p><button class="primary" id="retry">Try again</button></p>'); $('#retry').onclick = route; return; }
      var es = r.data || [], s = C.settings, who = s.contact_name || 'Bala';
      var mon = new Date(); mon.setHours(0, 0, 0, 0); mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
      var wk = function (t) { return t && new Date(t) >= mon; };
      var since = lastSeen || Date.now() - 7 * 864e5, fresh = es.filter(function (e) { return new Date(e.created_at).getTime() > since; }), freshH = lastSeen ? 'New since your last visit' : 'New in the last 7 days';
      var lateL = es.filter(late), still = es.filter(function (e) { return e.status === 'new' && fresh.indexOf(e) < 0 && lateL.indexOf(e) < 0; });
      var tiles = [[freshH, fresh.length], ['Overdue', lateL.length], ['Enquiries this week', es.filter(function (e) { return wk(e.created_at); }).length],
        ['Quotes this week', es.filter(function (e) { return e.quote && wk(e.quote.date); }).length], ['Won this week', es.filter(function (e) { return WON.indexOf(e.status) > -1 && wk(e.status_at); }).length]];
      function rowT(e) {
        var ph = String(e.phone || '').replace(/[^0-9+]/g, ''), wa = waNum(e.phone), first = String(e.name || '').trim().split(/\s+/)[0] || 'there', lt = late(e);
        var item = (Array.isArray(e.items) ? e.items : []).map(function (x) { return x && x.name ? String(x.name) : ''; }).filter(Boolean)[0];
        var msg = 'Hi ' + first + ', it’s ' + who + ' from Royal Doors Australia about your enquiry' + (item ? ' for the ' + item : '') + '. ';
        var what = (Array.isArray(e.items) && e.items.length ? e.items.length + ' item' + (e.items.length > 1 ? 's' : '') + ': ' + e.items.slice(0, 3).map(function (x) { return x && (x.name || x.code) || ''; }).filter(Boolean).join(', ') + (e.items.length > 3 ? '…' : '') : String(e.message || '').slice(0, 140));
        return '<article class="td-r' + (lt ? ' late' : '') + '"><div class="td-h"><b>' + esc(e.name) + '</b>' + pill(e.status) + (lt ? '<span class="pill late">Overdue</span>' : '') + '</div>' +
          '<p class="td-m">' + esc(e.kind) + ' · ' + esc(when(e.created_at)) + (e.suburb ? ' · ' + esc(e.suburb) : '') + (e.due_date ? ' · due ' + esc(day(e.due_date)) : '') + '</p>' + (what ? '<p class="td-w">' + esc(what) + '</p>' : '') +
          '<div class="td-a">' + (ph ? '<a class="act" href="tel:' + esc(ph) + '">Call</a>' : '') + (wa ? '<a class="act" href="https://wa.me/' + wa + '?text=' + encodeURIComponent(msg) + '" target="_blank" rel="noopener">WhatsApp</a>' : '') +
          (ph ? '<a class="act" href="sms:' + esc(ph) + '?&amp;body=' + esc(encodeURIComponent(msg)) + '">SMS</a>' : '') + (e.email ? '<a class="act" href="mailto:' + esc(encodeURIComponent(e.email)) + '">Email</a>' : '') + '<a class="act act-o" href="#order/' + e.id + '">Open</a></div></article>';
      }
      var block = function (h, l, empty) { return '<section class="td-s"><h2>' + esc(h) + ' <small>' + l.length + '</small></h2>' + (l.length ? l.map(rowT).join('') : '<p class="muted">' + esc(empty) + '</p>') + '</section>'; };
      var lt = s.lead_time || '';
      shell('<div class="bar"><h1>Today <small>' + esc(new Date().toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' })) + '</small></h1><a class="btnl" href="#orders">All orders</a></div>' +
        '<div class="tiles">' + tiles.map(function (t) { return '<div class="tile' + (t[0] === 'Overdue' && t[1] ? ' t-late' : '') + '"><span>' + esc(t[0]) + '</span><b>' + t[1] + '</b></div>'; }).join('') + '</div>' +
        block(freshH, fresh, lastSeen ? 'Nothing new since you last looked.' : 'Nothing in the last 7 days.') + block('Overdue', lateL, 'Nothing overdue. New and quoted orders count as overdue after 3 days, or after their due date.') + (still.length ? block('Still waiting for a reply', still, '') : '') +
        '<section class="card2 td-lt"><h2>Lead time</h2><p class="help">Shown across the website. Now: <b>' + esc(lt || 'not set') + '</b>. One tap changes it everywhere.</p><div class="chips">' +
          LEADS.map(function (v) { return '<button type="button" class="chip' + (v === lt ? ' on' : '') + '" data-lt="' + esc(v) + '" aria-pressed="' + (v === lt) + '">' + esc(v) + '</button>'; }).join('') + '</div>' +
          '<form id="ltf" class="lt-c"><label>Or type it <small>up to 30 letters</small><input name="lt" maxlength="30" placeholder="e.g. 9–11 weeks"></label><button class="btnl">Set it</button></form></section>' +
        '<form class="aform td-jp" id="jp"><h2>Add a job photo</h2><p class="help">Take it now on your phone. It goes to Our work on the website.</p>' +
          '<label>Photo<input type="file" name="photo" accept="image/*" capture="environment" required></label><img class="thumb" id="jpv" alt="" hidden>' +
          '<label>Caption <small>optional, e.g. Cedar 5 in merbau, Kellyville</small><input name="caption" maxlength="120"></label>' + picker('pk-job', 'Which door is it?', 'Optional: the photo links to that door.') +
          '<div class="actions"><button class="primary">Add to Our work</button></div></form>' +
        '<div class="alerts" id="alerts"></div>');
      alertsBox();
      $$('[data-lt]').forEach(function (b) { b.onclick = function () { b.disabled = true; setLead(b.dataset.lt).then(keepPlace(route)).catch(function (e2) { b.disabled = false; fail(e2); }); }; });
      $('#ltf').onsubmit = function (e) { e.preventDefault(); var v = val(this, 'lt'); if (!v) return; setLead(v).then(keepPlace(route)).catch(fail); };
      var jp = $('#jp'), pj = pickerOn('pk-job', '', 1, 'Not linked to a door.');
      jp.elements.photo.onchange = function () { if (this.files[0]) { var p = $('#jpv'); p.src = URL.createObjectURL(this.files[0]); p.hidden = false; } };
      jp.onsubmit = function (e) {
        e.preventDefault(); var b = jp.querySelector('button.primary'), f = jp.elements.photo.files[0]; if (!f) return; busy(b, true);
        upload(f, 'orders').then(function (url) {
          var item = { photo: url, caption: clean(val(jp, 'caption'), 120), door: pj.get()[0] || '', date: new Date().toLocaleDateString('en-AU', { month: 'long', year: 'numeric' }), render: false };
          return save(function (data) { data.gallery = [item].concat(data.gallery || []); }, 'Added the photo to Our work.');
        }).then(route).catch(function (e2) { busy(b, false); fail(e2); });
      };
    });
  }

  // ── start ────────────────────────────────────────────────────────────────────
  function route() {
    var h = location.hash.replace(/^#/, ''), m;
    if (recovering || h === 'password') return vPassword(recovering);
    if ((m = h.match(/^door\/([a-z0-9-]+)$/))) return vDoor(m[1]);
    if ((m = h.match(/^order\/(\d+)$/))) return vOrders('id/' + m[1]);
    if ((m = h.match(/^quote\/(\d+)$/))) return vQuote(m[1]);
    if ((m = h.match(/^orders\/c\/(.+)$/))) { try { return vOrders('c/' + decodeURIComponent(m[1])); } catch (x) { return vOrders(); } }
    if ((m = h.match(/^orders\/([a-z]+)$/))) return vOrders(m[1]);
    if ((m = h.match(/^doors\/([a-z0-9-]+)$/))) return vDoors(m[1]);
    var v = { today: vToday, orders: vOrders, enquiries: vOrders, customers: vCustomers, numbers: vNumbers, doors: vDoors, home: vHome, notices: vNotices, work: vWork, settings: vSettings, ranges: vRanges, timbers: vTimbers, history: vHistory }[h];
    (v || vToday)();
  }
  function start() {
    return sb.auth.getSession().then(function (r) {
      var sess = r.data.session;
      if (!sess) { me = null; return vLogin(); }
      return sb.rpc('is_admin').then(function (a) {
        if (a.error) throw a.error;
        if (!a.data) { me = null; shell('<h1>Not an admin</h1><p>' + esc(sess.user.email) + ' is logged in but is not on the admin list.</p><p><button class="primary" id="out">Log out</button></p>'); $('#out').onclick = function () { sb.auth.signOut().then(start); }; return; }
        me = sess.user;
        if (me.user_metadata && me.user_metadata.must_change_password) { recovering = true; return load().then(function () { flash = 'Welcome. Please choose your own password first.'; vPassword(true); }); }
        return load().then(function () { return sb.rpc('has_recovery_code'); }).then(function (rc) {
          if (!rc.error && rc.data === false) return vRecoveryCode('Before you start: here is your recovery code.');
          route();
        });
      });
    }).catch(function (e) { shell('<h1>Could not connect</h1><p>' + esc(e.message || e) + '</p><p><button class="primary" id="retry">Try again</button></p>'); $('#retry').onclick = function () { location.reload(); }; });
  }
  window.addEventListener('hashchange', function () { if (me) route(); });
  start();
})();
