/* Royal Doors Australia: website admin. Bala logs in with his email and password (Supabase Auth),
   then edits the catalogue, uploads photos and reads enquiries. Changes show on the website straight away. */
(function () {
  'use strict';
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
  function img(p) { return !p ? BASE + '/static/img/no-photo.svg' : /^https?:/.test(p) ? p : BASE + p; }
  function slug(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item'; }
  function $(sel) { return root.querySelector(sel); }
  function $$(sel) { return Array.prototype.slice.call(root.querySelectorAll(sel)); }
  function val(f, n) { return f.elements[n] ? String(f.elements[n].value).trim() : ''; }
  function checked(f, n) { return !!(f.elements[n] && f.elements[n].checked); }
  function ck(b) { return b ? ' checked' : ''; }
  function goTo(h) { if (location.hash === h) route(); else location.hash = h; } // hashchange draws the page once
  function fail(e) { alert('That did not work: ' + (e && (e.message || e.error_description) || e) + '\n\nCheck the internet connection and try again.'); }
  function busy(btn, on) { if (btn) { btn.disabled = on; if (on) { btn.dataset.t = btn.textContent; btn.textContent = 'Saving…'; } else if (btn.dataset.t) btn.textContent = btn.dataset.t; } }

  function shell(body) {
    var nav = me ? '<nav class="anav"><a href="#doors">Doors</a><a href="#work">Our work</a><a href="#enquiries">Enquiries</a><a href="#settings">Business details</a><a href="#ranges">Ranges</a><a href="#timbers">Timbers</a><a href="#history">History</a><a href="#password">Password</a><a href="' + BASE + '/" target="_blank">View website ↗</a><button id="logout">Log out</button></nav>' : '';
    root.innerHTML = '<header class="ah"><a href="#doors" class="alogo"><span>rda</span> Website admin</a>' + nav + '</header><main class="am">' + (flash ? '<p class="msg" role="status">' + esc(flash) + '</p>' : '') + body + '</main>';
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
      $('#go').onclick = function () { history.replaceState(null, '', location.pathname + '#doors'); route(); };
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
        flash = 'Password saved.'; recovering = false; if (r.data && r.data.user) me = r.data.user; history.replaceState(null, '', location.pathname + '#doors'); start();
      });
    };
  }

  // ── doors ────────────────────────────────────────────────────────────────────
  function vDoors() {
    var ko = {}; C.categories.forEach(function (k, i) { ko[k.id] = i; });
    var kn = {}; C.categories.forEach(function (k) { kn[k.id] = k.name; });
    var ds = C.doors.slice().sort(function (a, b) { return ((ko[a.category] == null ? 99 : ko[a.category]) - (ko[b.category] == null ? 99 : ko[b.category])) || (a.order || 0) - (b.order || 0) || String(a.code).localeCompare(b.code); });
    shell('<div class="bar"><h1>Doors <small>' + ds.length + '</small></h1><a class="primary" href="#door/new">+ Add a door</a></div><table class="list doorlist"><tr><th></th><th>Door</th><th>Range</th><th>Sizes</th><th>Shown as</th><th></th></tr>' +
      ds.map(function (d) {
        var flags = [d.popular && 'Popular', d.new && 'New', d.hidden && 'Hidden'].filter(Boolean).join(' ');
        return '<tr' + (d.hidden ? ' class="hid"' : '') + '><td><img src="' + esc(img(d.photo)) + '" alt="" class="mini"></td><td><a href="#door/' + esc(d.id) + '"><b>' + esc(d.code) + '</b></a><br>' + esc(d.name) + '</td><td>' + esc(kn[d.category] || d.category) + '</td><td>' + (d.sizes || []).length + '</td><td>' + esc(flags) + '</td>' +
          '<td><a class="btnl" href="#door/' + esc(d.id) + '">Edit</a> <a class="btnl" href="' + BASE + '/door/' + esc(d.id) + '/" target="_blank">View ↗</a></td></tr>';
      }).join('') + '</table>');
  }
  function vDoor(id) {
    var isNew = id === 'new';
    var d = isNew ? { code: '', name: '', category: (C.categories[0] || {}).id, description: '', sizes: [], timbers: [], glass: '', price: '', photo: '', photo_note: '', popular: false, new: true, hidden: false, order: C.doors.length } :
      C.doors.filter(function (x) { return x.id === id; })[0];
    if (!d) { flash = 'That door was not found.'; goTo('#doors'); return; }
    shell('<h1>' + (isNew ? 'Add a door' : 'Edit ' + esc(d.code)) + '</h1><form class="aform" id="f">' +
      '<div class="two"><label>Code <small>shown on the site, e.g. RDA 3V</small><input name="code" required value="' + esc(d.code) + '"></label><label>Name<input name="name" required value="' + esc(d.name) + '"></label></div>' +
      '<div class="two"><label>Range<select name="category">' + C.categories.map(function (k) { return '<option value="' + esc(k.id) + '"' + (k.id === d.category ? ' selected' : '') + '>' + esc(k.name) + '</option>'; }).join('') + '</select></label>' +
      '<label>Price <small>leave empty to show “Price on request”</small><input name="price" value="' + esc(d.price) + '" placeholder="e.g. From $1,250 + GST"></label></div>' +
      '<label>Description<textarea name="description" rows="4">' + esc(d.description) + '</textarea></label>' +
      '<div class="two"><label>Sizes <small>one per line: height × width × thickness</small><textarea name="sizes" rows="6" placeholder="2040 × 820 × 40 mm">' + esc((d.sizes || []).join('\n')) + '</textarea></label>' +
      '<label>Glass <small>e.g. Frosted, Clear. Empty if none</small><input name="glass" value="' + esc(d.glass) + '"></label></div>' +
      '<fieldset><legend>Timbers available <small>tick none to offer all timbers</small></legend>' + C.timbers.map(function (t) { return '<label class="chk"><input type="checkbox" name="timbers" value="' + esc(t.id) + '"' + ck((d.timbers || []).indexOf(t.id) > -1) + '> ' + esc(t.name) + '</label>'; }).join('') + '</fieldset>' +
      '<fieldset><legend>Photo</legend><img class="thumb" id="prev" src="' + esc(img(d.photo)) + '" alt=""><label>Take or choose a new photo <small>a straight-on shot on a plain background looks best</small><input type="file" name="photo" accept="image/*"></label>' +
      '<label>Photo note <small>“Illustration” for a computer render. Clear it when you upload a real photo</small><input name="photo_note" value="' + esc(d.photo_note) + '"></label></fieldset>' +
      '<fieldset><legend>Show on the website</legend><label class="chk"><input type="checkbox" name="popular"' + ck(d.popular) + '> Most popular (home page)</label><label class="chk"><input type="checkbox" name="new"' + ck(d.new) + '> New in the range (home page)</label><label class="chk"><input type="checkbox" name="hidden"' + ck(d.hidden) + '> Hide from the website</label>' +
      '<label class="short">Order in lists <small>lower numbers first</small><input name="order" type="number" value="' + esc(d.order || 0) + '"></label></fieldset>' +
      '<div class="actions"><button class="primary">' + (isNew ? 'Add door' : 'Save changes') + '</button><a href="#doors">Cancel</a></div></form>' +
      (isNew ? '' : '<button class="danger" id="del">Delete this door</button>'));
    var f = $('#f');
    f.elements.photo.onchange = function () { if (this.files[0]) { $('#prev').src = URL.createObjectURL(this.files[0]); if (/illustration/i.test(f.elements.photo_note.value)) f.elements.photo_note.value = ''; } };
    f.onsubmit = function (e) {
      e.preventDefault(); var b = f.querySelector('button.primary'); busy(b, true);
      var file = f.elements.photo.files[0];
      (file ? upload(file, 'doors') : Promise.resolve(null)).then(function (photoUrl) {
        var fields = { code: val(f, 'code'), name: val(f, 'name'), category: val(f, 'category'), description: val(f, 'description'), price: val(f, 'price'), glass: val(f, 'glass'),
          sizes: val(f, 'sizes').split('\n').map(function (x) { return x.trim(); }).filter(Boolean),
          timbers: $$('input[name=timbers]:checked').map(function (x) { return x.value; }), photo_note: val(f, 'photo_note'),
          popular: checked(f, 'popular'), new: checked(f, 'new'), hidden: checked(f, 'hidden'), order: parseInt(val(f, 'order'), 10) || 0 };
        if (photoUrl) fields.photo = photoUrl;
        return save(function (data) {
          var x;
          if (isNew) {
            var nid = slug(fields.code), n = 2, base = nid;
            while (data.doors.some(function (y) { return y.id === nid; })) nid = base + '-' + n++;
            x = { id: nid, photo: '' }; data.doors.push(x);
          } else {
            x = data.doors.filter(function (y) { return y.id === id; })[0];
            if (!x) throw new Error('This door was deleted on another device.');
          }
          Object.keys(fields).forEach(function (k) { x[k] = fields[k]; });
        }, (isNew ? 'Added ' : 'Saved ') + fields.code + '. The website is updated.');
      }).then(function () { goTo('#doors'); }).catch(function (e2) { busy(b, false); fail(e2); });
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

  // ── enquiries ────────────────────────────────────────────────────────────────
  function vEnquiries() {
    shell('<h1>Enquiries</h1><p class="muted">Loading…</p>');
    sb.from('enquiries').select('id, created_at, kind, name, phone, email, suburb, business, abn, message, items, done').order('created_at', { ascending: false }).limit(300).then(function (r) {
      if (r.error) { shell('<h1>Enquiries</h1><p class="err">Could not load the enquiries: ' + esc(r.error.message) + '</p>'); return; }
      var es = r.data, open = es.filter(function (e) { return !e.done; }).length;
      shell('<h1>Enquiries <small>' + open + ' to answer, ' + es.length + ' in all</small></h1>' + (!es.length ? '<p class="muted">No enquiries yet. Messages and quote requests from the website appear here.</p>' : es.map(function (e) {
        var when = new Date(e.created_at).toLocaleString('en-AU', { dateStyle: 'medium', timeStyle: 'short' });
        var rows = [['Name', e.name], ['Phone', e.phone ? '<a href="tel:' + esc(e.phone.replace(/[^0-9+]/g, '')) + '">' + esc(e.phone) + '</a>' : ''], ['Email', e.email ? '<a href="mailto:' + esc(e.email) + '">' + esc(e.email) + '</a>' : ''], ['Suburb', esc(e.suburb)], ['Business', esc(e.business)], ['ABN', esc(e.abn)]]
          .filter(function (x) { return x[1]; }).map(function (x) { return '<tr><th>' + x[0] + '</th><td>' + (x[0] === 'Name' ? esc(x[1]) : x[1]) + '</td></tr>'; }).join('');
        var items = (e.items || []).map(function (x) { return '<li>' + esc(x.qty) + ' × ' + esc(x.code) + ' ' + esc(x.name) + ': ' + esc(x.size) + ', ' + esc(x.timber) + '</li>'; }).join('');
        return '<article class="enq' + (e.done ? ' done' : '') + '"><h2>' + esc(e.kind) + ' <small>' + esc(when) + (e.done ? ' · answered' : '') + '</small></h2><table>' + rows + '</table>' + (items ? '<ul>' + items + '</ul>' : '') +
          (e.message ? '<p>' + esc(e.message).replace(/\n/g, '<br>') + '</p>' : '') + '<div class="actions"><button class="btnl" data-done="' + e.id + '" data-v="' + (!e.done) + '">' + (e.done ? 'Mark as not answered' : 'Mark as answered') + '</button><button class="btnl" data-del="' + e.id + '">Delete</button></div></article>';
      }).join('')));
      $$('[data-done]').forEach(function (b) { b.onclick = function () { sb.from('enquiries').update({ done: b.dataset.v === 'true' }).eq('id', b.dataset.done).then(function (r2) { if (r2.error) return fail(r2.error); vEnquiries(); }); }; });
      $$('[data-del]').forEach(function (b) { b.onclick = function () { if (confirm('Delete this enquiry?')) sb.from('enquiries').delete().eq('id', b.dataset.del).then(function (r2) { if (r2.error) return fail(r2.error); vEnquiries(); }); }; });
    });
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
      '<fieldset><legend>Home page</legend>' + f('hero_title', 'Banner heading') + t('hero_text', 'Banner text', 3) + '<img class="thumb" id="prev" src="' + esc(img(s.hero_photo || '/static/img/hero-entry.jpg')) + '" alt=""><label>Banner photo <small>a wide photo works best</small><input type="file" name="hero" accept="image/*"></label></fieldset>' +
      '<fieldset><legend>Christmas theme</legend><label>Show it<select name="season">' + [['auto', 'Automatically, 1 December to 6 January'], ['on', 'Always on'], ['off', 'Off']].map(function (o) { return '<option value="' + o[0] + '"' + ((s.season || 'auto') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>' +
      f('season_message', 'Christmas message', 'shown in the bar at the top') + '</fieldset>' +
      '<fieldset><legend>Page text <small>leave a blank line between paragraphs</small></legend>' + t('about', 'About us', 8) + t('delivery', 'Delivery') + t('terms', 'Terms & warranty', 8) + t('trade', 'Trade enquiries', 3) + t('gallery_intro', 'Our work (intro)', 2) + '</fieldset>' +
      '<fieldset><legend>Resellers (Where to buy)</legend><label>One per line: name | address | phone<textarea name="resellers" rows="6">' + esc(res) + '</textarea></label></fieldset>' +
      '<div class="actions"><button class="primary">Save</button></div></form>');
    var fm = $('#f');
    fm.elements.hero.onchange = function () { if (this.files[0]) $('#prev').src = URL.createObjectURL(this.files[0]); };
    fm.onsubmit = function (e) {
      e.preventDefault(); var b = fm.querySelector('button'); busy(b, true);
      var file = fm.elements.hero.files[0];
      (file ? upload(file, 'site') : Promise.resolve(null)).then(function (heroUrl) {
        var keys = ['company', 'short', 'phone', 'email', 'address', 'abn', 'hours', 'lead_time', 'warranty_years', 'prices_note', 'hero_title', 'hero_text', 'about', 'delivery', 'terms', 'trade', 'gallery_intro', 'season', 'season_message', 'years_in_trade'];
        var vals = {}; keys.forEach(function (k) { vals[k] = val(fm, k).replace(/\r\n/g, '\n'); });
        var resellers = val(fm, 'resellers').split('\n').filter(function (l) { return l.trim(); }).map(function (l) { var p = l.split('|').map(function (x) { return x.trim(); }); return { name: p[0] || '', address: p[1] || '', phone: p[2] || '' }; });
        return save(function (data) { Object.keys(vals).forEach(function (k) { data.settings[k] = vals[k]; }); data.settings.resellers = resellers; if (heroUrl) data.settings.hero_photo = heroUrl; });
      }).then(route).catch(function (e2) { busy(b, false); fail(e2); });
    };
  }

  // ── ranges and timbers ───────────────────────────────────────────────────────
  function vRanges() {
    shell('<h1>Ranges</h1><form class="aform" id="f">' + C.categories.map(function (k, i) {
      var n = C.doors.filter(function (d) { return d.category === k.id; }).length;
      return '<fieldset><legend>' + esc(k.name) + ' <small>' + n + ' doors</small></legend><div class="two"><label>Name<input name="name" data-i="' + i + '" value="' + esc(k.name) + '"></label><label>Intro<input name="intro" data-i="' + i + '" value="' + esc(k.intro) + '"></label></div>' +
        (n ? '' : '<label class="chk"><input type="checkbox" name="remove" data-i="' + i + '"> Remove this range</label>') + '</fieldset>';
    }).join('') + '<fieldset><legend>Add a new range</legend><div class="two"><label>Name<input name="new_name" placeholder="e.g. Barn Doors"></label><label>Intro<input name="new_intro"></label></div></fieldset>' +
      '<div class="actions"><button class="primary">Save</button></div></form><p class="muted">A range can be removed once no doors are in it.</p>');
    var fm = $('#f');
    fm.onsubmit = function (e) {
      e.preventDefault(); var b = fm.querySelector('button'); busy(b, true);
      var edits = C.categories.map(function (k, i) { var q = function (n) { return fm.querySelector('[name=' + n + '][data-i="' + i + '"]'); }; return { id: k.id, name: q('name').value.trim(), intro: q('intro').value.trim(), remove: !!(q('remove') && q('remove').checked) }; });
      var nn = val(fm, 'new_name'), ni = val(fm, 'new_intro');
      save(function (data) {
        edits.forEach(function (x) { data.categories.forEach(function (k) { if (k.id === x.id && x.name) { k.name = x.name; k.intro = x.intro; } }); });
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
    shell('<h1>History</h1><p class="muted">Loading…</p>');
    sb.from('site_history').select('id,saved_at,saved_by').order('id', { ascending: false }).limit(50).then(function (r) {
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
    var v = { work: vWork, enquiries: vEnquiries, settings: vSettings, ranges: vRanges, timbers: vTimbers, history: vHistory }[h];
    (v || vDoors)();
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
