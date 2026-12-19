/* Quote list: kept in this browser only. No prices. No animations. */
(function () {
  var KEY = 'rda-quote';
  var S = window.RDA_STATIC; // set only in the static export (no server)
  var B = (S && S.base) || ''; // folder the site lives under, e.g. /rda-website
  function get() { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } }
  function set(l) { try { localStorage.setItem(KEY, JSON.stringify(l)); } catch (e) {} count(); }
  function count() {
    var n = get().reduce(function (a, x) { return a + (parseInt(x.qty, 10) || 1); }, 0);
    var el = document.getElementById('qcount'); if (el) el.textContent = n;
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  // door page: add to the list
  var f = document.querySelector('form.addq');
  if (f) f.addEventListener('submit', function (e) {
    e.preventDefault();
    var l = get();
    l.push({ code: f.dataset.code, name: f.dataset.name, photo: f.dataset.photo,
      size: f.size ? f.size.value : '', timber: f.timber ? f.timber.value : '', qty: Math.max(1, parseInt(f.qty.value, 10) || 1) });
    set(l);
    f.querySelector('.added').hidden = false;
  });

  // quote page: show the list and send it with the form
  var box = document.getElementById('qlist');
  function draw() {
    var l = get(), hid = document.getElementById('qitems');
    if (hid) hid.value = JSON.stringify(l);
    if (!box) return;
    if (!l.length) { box.innerHTML = '<p class="muted">Your quote list is empty. <a href="' + B + '/doors/">Browse the doors ›</a></p>'; return; }
    box.innerHTML = l.map(function (x, i) {
      return '<div class="qrow"><img src="' + esc(x.photo) + '" alt=""><p><b>' + esc(x.qty) + ' × ' + esc(x.code) + '</b> ' + esc(x.name) +
        '<br>' + esc(x.size) + '<br>' + esc(x.timber) + '</p><button type="button" data-i="' + i + '">Remove</button></div>';
    }).join('');
  }
  if (box) {
    box.addEventListener('click', function (e) {
      var i = e.target.getAttribute('data-i'); if (i === null) return;
      var l = get(); l.splice(+i, 1); set(l); draw();
    });
    draw();
  }

  // forms: clear the list after sending; in the static export, open an email instead
  Array.prototype.forEach.call(document.querySelectorAll('form.form'), function (form) {
    form.addEventListener('submit', function (e) {
      var isQuote = form.querySelector('#qitems');
      if (isQuote) draw();
      if (S) {
        e.preventDefault();
        var v = function (n) { return form[n] ? form[n].value : ''; };
        var lines = ['Name: ' + v('name'), 'Phone: ' + v('phone'), 'Email: ' + v('email'), 'Suburb: ' + v('suburb')];
        if (v('business')) lines.push('Business: ' + v('business'), 'ABN: ' + v('abn'));
        if (isQuote) { lines.push('', 'Doors:'); get().forEach(function (x) { lines.push('  ' + x.qty + ' x ' + x.code + ' ' + x.name + ': ' + x.size + ', ' + x.timber); }); }
        lines.push('', v('message'));
        location.href = 'mailto:' + S.email + '?subject=' + encodeURIComponent('Website: ' + v('kind') + ' from ' + v('name')) + '&body=' + encodeURIComponent(lines.join('\n'));
      }
      if (isQuote) set([]); // the list is already copied into the form
    });
  });

  // static export: search in the browser
  var sres = document.getElementById('sres');
  if (S && sres) {
    var q = (new URLSearchParams(location.search).get('q') || '').trim(), words = q.toLowerCase().split(/\s+/).filter(Boolean);
    var inp = document.querySelector('.search.big input'); if (inp) inp.value = q;
    if (words.length) {
      var res = S.doors.filter(function (d) { return words.every(function (w) { return d.text.indexOf(w) > -1; }); });
      sres.innerHTML = '<p>' + res.length + ' result' + (res.length === 1 ? '' : 's') + ' for “' + esc(q) + '”.</p><div class="grid">' + res.map(function (d) {
        return '<a class="card" href="' + B + '/door/' + esc(d.id) + '/"><span class="ph"><img src="' + esc(d.photo) + '" alt=""></span><span class="nm"><b>' + esc(d.code) + '</b> ' + esc(d.name) + '</span></a>';
      }).join('') + '</div>';
    }
  }
  count();
})();
