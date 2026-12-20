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
    var nav = me ? '<nav class="anav"><a href="#orders">Orders</a><a href="#customers">Customers</a><a href="#numbers">Numbers</a><a href="#doors">Doors</a><a href="#work">Our work</a><a href="#settings">Business details</a><a href="#ranges">Ranges</a><a href="#timbers">Timbers</a><a href="#history">History</a><a href="#password">Password</a><a href="' + BASE + '/" target="_blank">View website ↗</a><button id="logout">Log out</button></nav>' : '';
    root.innerHTML = '<header class="ah"><a href="#orders" class="alogo"><span class="alg">' + LOGO + '</span> Website admin</a>' + nav + '</header><main class="am">' + (flash ? '<p class="msg" role="status">' + esc(flash) + '</p>' : '') + body + '</main>';
    flash = '';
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
  var CLIP_MAX = 25 * 1024 * 1024, CLIP_SECS = 30;
  function clipCheck(file) {
    var ok = /^video\/(mp4|quicktime)$/.test(file.type) || /\.(mp4|mov)$/i.test(file.name);
    if (!ok) return Promise.reject(plain('That file is not an MP4 or MOV video.'));
    if (file.size > CLIP_MAX) return Promise.reject(plain('That clip is ' + Math.round(file.size / 1048576) + ' MB. The most is 25 MB: trim it to about 15 seconds.'));
    return new Promise(function (ok2, no) {
      var v = document.createElement('video'), url = URL.createObjectURL(file); v.preload = 'metadata'; v.muted = true;
      v.onloadedmetadata = function () { var d = v.duration; URL.revokeObjectURL(url); if (d && isFinite(d) && d > CLIP_SECS) no(plain('That clip is ' + Math.round(d) + ' seconds long. Keep it to about 15 seconds.')); else ok2(file); };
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
      $('#go').onclick = function () { history.replaceState(null, '', location.pathname + '#orders'); route(); };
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
        flash = 'Password saved.'; recovering = false; if (r.data && r.data.user) me = r.data.user; history.replaceState(null, '', location.pathname + '#orders'); start();
      });
    };
  }

  // ── doors ────────────────────────────────────────────────────────────────────
  function vDoors(sel) {
    var ko = {}; C.categories.forEach(function (k, i) { ko[k.id] = i; });
    var kn = {}; C.categories.forEach(function (k) { kn[k.id] = k.name; });
    var all = C.doors.slice().sort(function (a, b) { return ((ko[a.category] == null ? 99 : ko[a.category]) - (ko[b.category] == null ? 99 : ko[b.category])) || (a.order || 0) - (b.order || 0) || String(a.code).localeCompare(b.code); });
    sel = typeof sel === 'string' && kn[sel] ? sel : '';
    shell('<div class="bar"><h1>Doors & hardware <small>' + all.length + '</small></h1><a class="primary" href="#door/new">+ Add a product</a></div>' +
      '<div class="tools"><select id="rf" aria-label="Range"><option value="">All ranges</option>' + C.categories.map(function (k) { return '<option value="' + esc(k.id) + '"' + (k.id === sel ? ' selected' : '') + '>' + esc(k.name) + ' (' + all.filter(function (d) { return d.category === k.id; }).length + ')</option>'; }).join('') + '</select>' +
      '<input class="search" id="q" type="search" placeholder="Search code or name" aria-label="Search"></div><div id="dl"></div>');
    function draw() {
      var r = $('#rf').value, t = $('#q').value.trim().toLowerCase();
      var ds = all.filter(function (d) { return (!r || d.category === r) && (!t || (d.code + ' ' + d.name).toLowerCase().indexOf(t) > -1); });
      $('#dl').innerHTML = '<p class="muted">' + ds.length + ' shown</p><table class="list doorlist"><tr><th></th><th>Product</th><th>Range</th><th>Sizes</th><th>Shown as</th><th></th></tr>' +
      ds.map(function (d) {
        var flags = [d.popular && 'Popular', d.new && 'New', d.hidden && 'Hidden', { in_stock: 'In stock', made_to_order: 'Made to order', unavailable: 'Unavailable' }[d.stock]].filter(Boolean).join(', ');
        return '<tr' + (d.hidden ? ' class="hid"' : '') + '><td><img src="' + esc(img(d.photo)) + '" alt="" class="mini" loading="lazy"></td><td><a href="#door/' + esc(d.id) + '"><b>' + esc(d.code) + '</b></a><br>' + esc(d.name) + '</td><td>' + esc(kn[d.category] || d.category) + '</td><td>' + (d.sizes || []).length + '</td><td>' + esc(flags) + '</td>' +
          '<td><a class="btnl" href="#door/' + esc(d.id) + '">Edit</a> <a class="btnl" href="' + BASE + '/door/' + esc(d.id) + '/" target="_blank">View ↗</a></td></tr>';
      }).join('') + '</table>';
    }
    $('#rf').onchange = function () { history.replaceState(null, '', this.value ? '#doors/' + this.value : '#doors'); draw(); };
    $('#q').oninput = draw;
    draw();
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
      '<fieldset><legend>Show on the website</legend><label class="short2">Stock label <small>shown on the door</small><select name="stock">' + [['', 'No label'], ['in_stock', 'In stock'], ['made_to_order', 'Made to order'], ['unavailable', 'Currently unavailable']].map(function (o) { return '<option value="' + o[0] + '"' + ((d.stock || '') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label><label class="chk"><input type="checkbox" name="popular"' + ck(d.popular) + '> Most popular (home page)</label><label class="chk"><input type="checkbox" name="new"' + ck(d.new) + '> New in the range (home page)</label><label class="chk"><input type="checkbox" name="hidden"' + ck(d.hidden) + '> Hide from the website</label>' +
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
          popular: checked(f, 'popular'), new: checked(f, 'new'), hidden: checked(f, 'hidden'), stock: val(f, 'stock'), order: parseInt(val(f, 'order'), 10) || 0,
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
  function enqCard(e) {
    var rows = [['Name', esc(e.name)], ['Phone', e.phone ? '<a href="tel:' + esc(String(e.phone).replace(/[^0-9+]/g, '')) + '">' + esc(e.phone) + '</a>' : ''], ['Email', e.email ? '<a href="mailto:' + esc(encodeURIComponent(e.email)) + '">' + esc(e.email) + '</a>' : ''], ['Suburb', esc(e.suburb)], ['Business', esc(e.business)], ['ABN', esc(e.abn)]]
      .filter(function (x) { return x[1]; }).map(function (x) { return '<tr><th>' + x[0] + '</th><td>' + x[1] + '</td></tr>'; }).join('');
    var items = (Array.isArray(e.items) ? e.items : []).map(function (x) { x = x || {}; return '<li>' + esc(x.qty || 1) + ' × ' + esc([String((x.code || '') + ' ' + (x.name || '')).trim(), x.option, x.size, x.timber].filter(Boolean).join(', ')) + '</li>'; }).join('');
    var tl = (Array.isArray(e.log) ? e.log : []).map(function (x) { return esc(SNAME[x.status] || x.status) + ' <span>' + esc(day(x.at)) + '</span>'; }).join(' → ');
    var q = e.quote && e.quote.lines ? qtot(e.quote) : null;
    return '<article class="enq st-' + esc(e.status) + '" id="e' + e.id + '"><div class="eh"><h2>' + esc(e.kind) + ' <small>#' + e.id + ' · ' + esc(when(e.created_at)) + '</small></h2>' + pill(e.status) +
      (overdue(e) ? '<span class="pill late">Overdue</span>' : '') + '</div><table>' + rows + '</table>' + (items ? '<ul>' + items + '</ul>' : '') +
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
        '<div class="alerts" id="alerts"></div>' +
        (cm || im ? '' : '<nav class="tabs">' + tabs.map(function (t) { return '<a href="#orders/' + t[0] + '"' + (t[0] === filter ? ' class="on"' : '') + '>' + t[1] + ' <b>' + t[2] + '</b></a>'; }).join('') + '</nav>' +
          '<input class="search" id="q" type="search" placeholder="Search name, phone, suburb, door…">') +
        '<div id="elist">' + (list.length ? list.map(enqCard).join('') : '<p class="muted">' + (es.length ? 'Nothing here.' : 'No enquiries yet. Messages and quote requests from the website appear here.') + '</p>') + '</div>');
      wireCards(); alertsBox();
      var qi = $('#q');
      if (qi) qi.oninput = function () {
        var t = qi.value.trim().toLowerCase();
        var hit = !t ? list : es.filter(function (e) { return [e.name, e.phone, e.email, e.suburb, e.business, e.message, JSON.stringify(e.items || []), '#' + e.id].join(' ').toLowerCase().indexOf(t) > -1; });
        $('#elist').innerHTML = hit.length ? hit.map(enqCard).join('') : '<p class="muted">No match.</p>'; wireCards();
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
        return rs.length ? '<table class="list custs"><tr><th>Customer</th><th>Phone</th><th>Suburb</th><th>Orders</th><th>Won</th><th>Last</th></tr>' + rs.map(function (r) {
          return '<tr><td><a href="#orders/c/' + encodeURIComponent(r.k) + '"><b>' + esc(r.e.name) + '</b></a>' + (r.e.business ? '<br><small>' + esc(r.e.business) + '</small>' : '') + '</td><td>' + (r.e.phone ? '<a href="tel:' + esc(String(r.e.phone).replace(/[^0-9+]/g, '')) + '">' + esc(r.e.phone) + '</a>' : esc(r.e.email)) + '</td><td>' + esc(r.e.suburb) + '</td>' +
            '<td>' + r.n + (r.open ? ' <small>(' + r.open + ' open)</small>' : '') + '</td><td>' + (r.won ? money(r.won) : '') + '</td><td>' + esc(day(r.e.created_at)) + '</td></tr>';
        }).join('') + '</table>' : '<p class="muted">No customers yet. Everyone who sends an enquiry is listed here.</p>';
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
      function lineRow(l, i) { return '<tr data-l="' + i + '"><td><input name="desc" maxlength="300" value="' + esc(l.desc) + '" placeholder="e.g. RDA HPK, 2040 × 820, Merbau"></td><td><input name="qty" inputmode="decimal" value="' + esc(l.qty) + '"></td><td><input name="unit" inputmode="decimal" value="' + esc(l.unit) + '" placeholder="0.00"></td><td><button type="button" class="btnl" data-rm="' + i + '" aria-label="Remove line">✕</button></td></tr>'; }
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

  // Any door or hardware item, grouped by range, for a select.
  function itemOpts(sel, multi) {
    var on = function (id) { return multi ? sel.indexOf(id) > -1 : sel === id; };
    return C.categories.map(function (k) {
      var ds = C.doors.filter(function (d) { return d.category === k.id && !d.hidden; }); if (!ds.length) return '';
      return '<optgroup label="' + esc(k.name) + '">' + ds.map(function (d) { return '<option value="' + esc(d.id) + '"' + (on(d.id) ? ' selected' : '') + '>' + esc(d.name) + (d.code ? ' (' + esc(d.code) + ')' : '') + '</option>'; }).join('') + '</optgroup>';
    }).join('');
  }
  function itemSelect(name, label, cur) { return '<label>' + esc(label) + '<select name="' + name + '">' + itemOpts(String(cur || ''), false) + '</select></label>'; }
  function picksBox(cur) {
    var l = Array.isArray(cur) ? cur.map(String) : [], pick = l.length > 0;
    return '<div class="radios"><label class="chk"><input type="radio" name="home_mode" value="auto"' + ck(!pick) + '> Automatic: a mix from every range</label><label class="chk"><input type="radio" name="home_mode" value="pick"' + ck(pick) + '> Let me choose (up to 12)</label></div>' +
      '<div id="hpick"' + (pick ? '' : ' hidden') + '><label>Doors to show <small>on a computer hold Ctrl (or ⌘) to pick more than one</small><select name="home_doors" multiple size="10">' + itemOpts(l, true) + '</select></label><p class="help" id="hpn">' + l.length + ' of 12 picked</p></div>';
  }
  function clipBox(s, k, label) {
    var cur = safeSrc(s[k]);
    return '<div class="clip"><p class="clip-h">' + esc(label) + '</p>' + (cur ? '<video class="thumb" src="' + esc(cur) + '" muted playsinline controls preload="metadata"></video><label class="chk"><input type="checkbox" name="' + k + '_off"> Go back to the stock footage</label>' : '<p class="help">Now: stock footage.</p>') +
      '<label>' + (cur ? 'Replace it' : 'Upload a clip') + '<input type="file" name="' + k + '_f" accept="video/mp4,video/quicktime,.mp4,.mov"></label></div>';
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
      '<fieldset><legend>Home page</legend>' + f('hero_title', 'Banner heading') + t('hero_text', 'Banner text', 3) + '<img class="thumb" id="prev" src="' + esc(img(s.hero_photo || '/static/img/hero-entry.jpg')) + '" alt=""><label>Banner photo <small>a wide photo works best</small><input type="file" name="hero" accept="image/*"></label>' +
        '<h2>The two big colour panels</h2><div class="two">' + itemSelect('feature_1', 'First panel (Navy)', s.feature_1 || 'rda-ent-5cedar') + itemSelect('feature_2', 'Second panel (Red Oxide)', s.feature_2 || 'rda-hw-madrid-pull-1800') + '</div>' +
        '<h2>Some of our doors</h2>' + picksBox(s.home_doors) +
        '<h2>Your own clips</h2><p class="help">A short video from your phone (MP4 or MOV, up to 25 MB, about 15 seconds). It takes the place of the stock footage and is labelled “Our footage”.</p>' +
        clipBox(s, 'clip_hero', 'Home page opening') + clipBox(s, 'clip_closing', 'Closing film, at the bottom of every page') + '</fieldset>' +
      '<fieldset><legend>Quotes</legend><div class="two">' + f('quote_valid_days', 'Quotes valid for (days)', 'e.g. 30') + '</div>' + t('quote_terms', 'Notes and terms on every new quote', 4) + '</fieldset>' +
      '<fieldset><legend>Christmas and New Year</legend><label>Show it<select name="season">' + [['auto', 'Automatically: Christmas 1 to 31 December, New Year 1 to 7 January'], ['on', 'Always on'], ['off', 'Off']].map(function (o) { return '<option value="' + o[0] + '"' + ((s.season || 'auto') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>' +
      f('season_message', 'Christmas message', 'shown in the bar at the top in December') + f('newyear_message', 'New Year message', 'shown 1 to 7 January; leave empty for "All the best for the new year"') + '</fieldset>' +
      '<fieldset><legend>Page text <small>leave a blank line between paragraphs</small></legend>' + t('about', 'About us', 8) + t('delivery', 'Delivery') + t('terms', 'Terms & warranty', 8) + t('trade', 'Trade enquiries', 3) + t('gallery_intro', 'Our work (intro)', 2) + '</fieldset>' +
      '<fieldset><legend>Resellers (Where to buy)</legend><label>One per line: name | address | phone<textarea name="resellers" rows="6">' + esc(res) + '</textarea></label></fieldset>' +
      '<div class="actions"><button class="primary">Save</button></div></form>');
    var fm = $('#f');
    fm.elements.hero.onchange = function () { if (this.files[0]) $('#prev').src = URL.createObjectURL(this.files[0]); };
    fm.elements.heritage.onchange = function () { if (this.files[0]) { var h = $('#hprev'); h.src = URL.createObjectURL(this.files[0]); h.hidden = false; } };
    $$('input[name=home_mode]').forEach(function (r) { r.onchange = function () { $('#hpick').hidden = val(fm, 'home_mode') !== 'pick'; }; });
    var hp = fm.elements.home_doors; hp.onchange = function () { var n = $$('select[name=home_doors] option:checked').length; $('#hpn').textContent = n + ' of 12 picked' + (n > 12 ? ': take some off' : ''); };
    fm.onsubmit = function (e) {
      e.preventDefault(); var b = fm.querySelector('button'); busy(b, true);
      var file = fm.elements.hero.files[0], hfile = fm.elements.heritage.files[0], ch = fm.elements.clip_hero_f.files[0], cc = fm.elements.clip_closing_f.files[0];
      var picked = $$('select[name=home_doors] option:checked').map(function (o) { return o.value; });
      if (val(fm, 'home_mode') === 'pick' && picked.length > 12) { busy(b, false); return fail(plain('Pick up to 12 doors for “Some of our doors”.')); }
      var known = function (id) { return C.doors.some(function (d) { return d.id === id; }); };
      var ex = {};
      Promise.all([hfile ? upload(hfile, 'site') : null, ch ? uploadClip(ch, 'hero') : null, cc ? uploadClip(cc, 'closing') : null]).then(function (u2) {
        ex.heritage = u2[0]; ex.clip_hero = u2[1]; ex.clip_closing = u2[2];
        return file ? upload(file, 'site') : null;
      }).then(function (heroUrl) {
        var keys = ['company', 'short', 'phone', 'email', 'address', 'abn', 'hours', 'lead_time', 'warranty_years', 'prices_note', 'hero_title', 'hero_text', 'about', 'delivery', 'terms', 'trade', 'gallery_intro', 'season', 'season_message', 'newyear_message', 'years_in_trade', 'quote_valid_days', 'quote_terms'];
        var vals = {}; keys.forEach(function (k) { vals[k] = val(fm, k).replace(/\r\n/g, '\n'); });
        var resellers = val(fm, 'resellers').split('\n').filter(function (l) { return l.trim(); }).map(function (l) { var p = l.split('|').map(function (x) { return x.trim(); }); return { name: p[0] || '', address: p[1] || '', phone: p[2] || '' }; });
        return save(function (data) {
          var st = data.settings;
          Object.keys(vals).forEach(function (k) { st[k] = vals[k]; }); st.resellers = resellers; if (heroUrl) st.hero_photo = heroUrl;
          if (ex.heritage) st.heritage_photo = ex.heritage; else if (checked(fm, 'heritage_off')) st.heritage_photo = '';
          ['feature_1', 'feature_2'].forEach(function (k) { var v = val(fm, k); st[k] = known(v) ? v : ''; });
          st.home_doors = val(fm, 'home_mode') === 'pick' ? picked.filter(known).slice(0, 12) : [];
          ['clip_hero', 'clip_closing'].forEach(function (k) { if (ex[k]) st[k] = ex[k]; else if (checked(fm, k + '_off')) st[k] = ''; });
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
    var v = { orders: vOrders, enquiries: vOrders, customers: vCustomers, numbers: vNumbers, doors: vDoors, work: vWork, settings: vSettings, ranges: vRanges, timbers: vTimbers, history: vHistory }[h];
    (v || vOrders)();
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
