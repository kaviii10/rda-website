#!/usr/bin/env python3
"""Royal Doors Australia: website + admin.

One file, standard library only (Python 3.9+). Pillow is used for resizing uploaded photos if it is installed.

  python3 rda.py                    run the site at http://localhost:8000 (admin at /admin)
  python3 rda.py --port 8080        another port
  python3 rda.py --export out/      write the public site as plain HTML files (for a static host)
  python3 rda.py --set-password     set the admin password from the command line

On a web host, point a WSGI server at `application` in this file (for example PythonAnywhere: WSGI file ->
`from rda import application`).
"""
import base64, hashlib, hmac, html, io, json, mimetypes, os, re, secrets, shutil, sys, time, threading
from email.parser import BytesParser
from email.policy import default as email_policy
from urllib.parse import parse_qs, quote, unquote, urlencode

ROOT = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(ROOT, 'data')
CAT_FILE = os.path.join(DATA, 'catalogue.json')
ENQ_FILE = os.path.join(DATA, 'enquiries.json')
ADMIN_FILE = os.path.join(DATA, 'admin.json')
UPLOADS = os.path.join(ROOT, 'uploads')
STATIC = os.path.join(ROOT, 'static')
MAX_UPLOAD = 12 * 1024 * 1024
LOCK = threading.Lock()
E = lambda s: html.escape(str(s if s is not None else ''), quote=True)


# ── data ────────────────────────────────────────────────────────────────────────────────────────────────
def load(path, default):
    try:
        with open(path, encoding='utf-8') as f: return json.load(f)
    except FileNotFoundError: return default


def save(path, obj):
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f: json.dump(obj, f, indent=1, ensure_ascii=False)
    os.replace(tmp, path)
    if path == CAT_FILE:  # keep the last 20 versions, so a mistake can be undone
        bk = os.path.join(DATA, 'backups'); os.makedirs(bk, exist_ok=True)
        shutil.copy(path, os.path.join(bk, time.strftime('catalogue-%Y%m%d-%H%M%S.json')))
        for old in sorted(os.listdir(bk))[:-20]: os.remove(os.path.join(bk, old))


def cat(): return load(CAT_FILE, {'settings': {}, 'categories': [], 'doors': [], 'timbers': [], 'gallery': []})


def visible_doors(c, category=None):
    ds = [d for d in c['doors'] if not d.get('hidden') and (category is None or d.get('category') == category)]
    return sorted(ds, key=lambda d: (d.get('order', 0), d.get('code', '')))


def slugify(s): return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-') or 'item'


# ── page frame ──────────────────────────────────────────────────────────────────────────────────────────
LOGO = '''<a class="logo" href="/" aria-label="Royal Doors Australia, home"><span class="logo-mark">rda</span><span class="logo-text">ROYAL DOORS<small>AUSTRALIA</small></span></a>'''


def sidebar(c, active=''):
    out = ['<aside class="range"><h2 class="range-h">Product range</h2><nav>']
    for k in c['categories']:
        ds = visible_doors(c, k['id'])
        cls = ' class="on"' if active == k['id'] else ''
        out.append(f'<a{cls} href="/doors/{E(k["id"])}/"><b>{E(k["name"])}</b></a><ul>')
        for d in ds:
            on = ' class="on"' if active == d['id'] else ''
            out.append(f'<li><a{on} href="/door/{E(d["id"])}/">{E(d["code"])} <span>{E(d["name"])}</span></a></li>')
        out.append('</ul>')
    out.append(f'<a href="/timbers/"{" class=on" if active == "timbers" else ""}><b>Timbers</b></a>')
    out.append('</nav></aside>')
    return ''.join(out)


def crumbs(items):
    if not items: return ''
    parts = ['<a href="/">Home</a>'] + [f'<a href="{E(u)}">{E(t)}</a>' if u else f'<span>{E(t)}</span>' for t, u in items]
    return '<nav class="crumbs" aria-label="Breadcrumb">' + ' <i>›</i> '.join(parts) + '</nav>'


def page(c, title, body, crumb=None, active='', side=True, desc=''):
    s = c['settings']
    full = f'{title} | {s.get("short", "Royal Doors Australia")}' if title else f'{s.get("short")} | {s.get("tagline", "")}'
    nav = [('/', 'Home'), ('/doors/', 'Doors'), ('/timbers/', 'Timbers'), ('/gallery/', 'Our work'), ('/where-to-buy/', 'Where to buy'), ('/contact/', 'Contact us'), ('/about/', 'About us')]
    navh = ''.join(f'<a href="{u}">{t}</a>' for u, t in nav)
    main = f'<div class="wrap cols">{sidebar(c, active)}<main id="main">{crumbs(crumb)}{body}</main></div>' if side else f'<div class="wrap"><main id="main">{crumbs(crumb)}{body}</main></div>'
    addr = E(s.get('address', '')).replace(', ', '<br>', 1)
    return f'''<!DOCTYPE html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{E(full)}</title><meta name="description" content="{E(desc or s.get('hero_text', ''))}">
<link rel="stylesheet" href="/static/css/site.css"><link rel="icon" href="/static/img/favicon.svg" type="image/svg+xml"></head><body>
<a class="skip" href="#main">Skip to content</a>
<header class="top"><div class="wrap top-in">{LOGO}
<form class="search" action="/search/" method="get" role="search"><input name="q" type="search" placeholder="Search doors, codes, timbers" aria-label="Search"><button aria-label="Search"><svg viewBox="0 0 24 24" width="18" height="18"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M15.5 15.5 21 21" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button></form>
<a class="qbtn" href="/quote/"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M5 3h10l4 4v14H5z M15 3v4h4 M8 12h8 M8 16h8" fill="none" stroke="currentColor" stroke-width="2"/></svg> Quote list (<span id="qcount">0</span>)</a>
<a class="phone" href="tel:{E(re.sub(r"[^0-9+]", "", s.get("phone", "")))}">{E(s.get("phone", ""))}</a>
</div><nav class="wrap mainnav" aria-label="Main">{navh}</nav></header>
{main}
<footer class="foot"><div class="wrap foot-in">
<div><h3>Contact</h3><p>Warehouse:<br>{addr}</p><p>Phone <a href="tel:{E(re.sub(r"[^0-9+]", "", s.get("phone", "")))}">{E(s.get("phone", ""))}</a><br>Email <a href="mailto:{E(s.get("email", ""))}">{E(s.get("email", ""))}</a></p></div>
<div><h3>Our doors</h3><p>{"<br>".join(f'<a href="/doors/{E(k["id"])}/">{E(k["name"])}</a>' for k in c["categories"])}<br><a href="/timbers/">Timbers</a><br><a href="/gallery/">Our work</a></p></div>
<div><h3>Customer service</h3><p><a href="/about/">About us</a><br><a href="/delivery/">Delivery</a><br><a href="/trade-account/">Trade enquiries</a><br><a href="/where-to-buy/">Where to buy</a><br><a href="/terms/">Terms &amp; warranty</a></p></div>
</div><div class="wrap foot-b"><span>© {E(s.get("company", ""))} {time.strftime("%Y")}. All rights reserved.</span><span>{E(s.get("prices_note", ""))}</span></div></footer>
<script src="/static/js/quote.js" defer></script></body></html>'''


def paras(text): return ''.join(f'<p>{E(p).replace(chr(10), "<br>")}</p>' for p in str(text or '').split('\n\n') if p.strip())


def card(d):
    tag = '<span class="tag">New</span>' if d.get('new') else ''
    return f'''<a class="card" href="/door/{E(d["id"])}/">{tag}<span class="ph"><img src="{E(d.get("photo") or "/static/img/no-photo.svg")}" alt="{E(d["code"])} {E(d["name"])}" loading="lazy" width="250" height="325"></span><span class="nm"><b>{E(d["code"])}</b> {E(d["name"])}</span></a>'''


def grid(ds): return '<div class="grid">' + ''.join(card(d) for d in ds) + '</div>' if ds else '<p class="muted">No doors here yet.</p>'


# ── public pages ────────────────────────────────────────────────────────────────────────────────────────
def p_home(c):
    s = c['settings']; ds = visible_doors(c)
    pop = [d for d in ds if d.get('popular')][:6]; new = [d for d in ds if d.get('new')][:6]
    body = f'''<h1 class="sr">{E(s.get("short"))}</h1>
<section class="hero"><div class="hero-txt"><h2>{E(s.get("hero_title"))}</h2><p>{E(s.get("hero_text"))}</p><a class="btn" href="/doors/">View our doors</a></div><img src="/static/img/hero-entry.jpg" alt="An RDA HPK timber entrance door" width="1200" height="675"></section>
<section class="panel"><h2>Most popular doors</h2>{grid(pop)}</section>
{f'<section class="panel"><h2>New in the range</h2>{grid(new)}</section>' if new else ''}
<section class="duo"><div class="duo-a"><h2>Trade enquiries</h2><p>Builders, resellers and joiners: ask about trade pricing and ordering.</p><a class="btn" href="/trade-account/">Find out more</a></div>
<div class="duo-b"><h2>About us</h2>{paras(s.get("about", "").split(chr(10) + chr(10))[0])}<p><a href="/about/">More about Royal Doors Australia ›</a></p></div></section>'''
    return page(c, '', body)


def p_doors(c):
    tiles = ''
    for k in c['categories']:
        ds = visible_doors(c, k['id'])
        img = ds[0].get('photo') if ds else '/static/img/no-photo.svg'
        tiles += f'<a class="cat" href="/doors/{E(k["id"])}/"><span class="ph"><img src="{E(img)}" alt="" loading="lazy" width="250" height="325"></span><span class="cat-n">{E(k["name"])} <small>{len(ds)} designs</small></span></a>'
    body = f'<h1>Doors</h1><p class="lead">Every door is made to order in your choice of timber and size. Choose a range to see the designs.</p><div class="grid cats">{tiles}</div>'
    return page(c, 'Doors', body, [('Doors', '')])


def p_category(c, cid):
    k = next((k for k in c['categories'] if k['id'] == cid), None)
    if not k: return None
    body = f'<h1>{E(k["name"])}</h1><p class="lead">{E(k.get("intro", ""))}</p>{grid(visible_doors(c, cid))}'
    return page(c, k['name'], body, [('Doors', '/doors/'), (k['name'], '')], active=cid)


def p_door(c, did):
    d = next((d for d in c['doors'] if d['id'] == did and not d.get('hidden')), None)
    if not d: return None
    s = c['settings']; k = next((k for k in c['categories'] if k['id'] == d.get('category')), {'name': '', 'id': ''})
    tims = [t for t in c['timbers'] if not d.get('timbers') or t['id'] in d['timbers']]
    sizes = d.get('sizes') or []
    size_sel = (f'<label>Size (height × width × thickness)<select name="size">' + ''.join(f'<option>{E(x)}</option>' for x in sizes) + '<option>Custom size: tell us in the quote</option></select></label>') if sizes else '<label>Size<input name="size" placeholder="e.g. 2040 × 820 × 40 mm"></label>'
    tim_sel = '<label>Timber<select name="timber">' + ''.join(f'<option>{E(t["name"])}</option>' for t in tims) + '<option>Not sure yet</option></select></label>'
    rows = [('Code', d['code']), ('Range', k['name']), ('Glass', d.get('glass') or '—'), ('Timbers', ', '.join(t['name'] for t in tims)),
            ('Sizes', '<br>'.join(E(x) for x in sizes) or 'Made to your size: ask us'), ('Lead time', s.get('lead_time', '')), ('Warranty', f'{s.get("warranty_years", "1")} year')]
    spec = ''.join(f'<tr><th>{E(a)}</th><td>{b if a == "Sizes" else E(b)}</td></tr>' for a, b in rows)
    note = f'<p class="ph-note">{E(d["photo_note"])}: actual door may differ</p>' if d.get('photo_note') else ''
    price = f'<p class="price">{E(d["price"])}</p>' if d.get('price') else '<p class="price">Price on request</p>'
    rel = [x for x in visible_doors(c, d.get('category')) if x['id'] != d['id']][:3]
    work = [g for g in c.get('gallery', []) if g.get('door') == d['id']]
    work_h = f'<section class="panel"><h2>Our work: {E(d["code"])}</h2><div class="gal">{"".join(fig(c, g) for g in work)}</div></section>' if work else ''
    body = f'''<div class="prod"><div class="prod-img"><img src="{E(d.get("photo") or "/static/img/no-photo.svg")}" alt="{E(d["code"])} {E(d["name"])}" width="500" height="650">{note}</div>
<div class="prod-info"><p class="code">{E(d["code"])}</p><h1>{E(d["name"])}</h1>{price}{paras(d.get("description"))}
<form class="addq" data-code="{E(d["code"])}" data-name="{E(d["name"])}" data-photo="{E(d.get("photo", ""))}">{size_sel}{tim_sel}<label>Quantity<input name="qty" type="number" min="1" value="1"></label>
<button class="btn" type="submit">Add to quote list</button><p class="added" role="status" hidden>Added. <a href="/quote/">View quote list ›</a></p></form>
<p class="small">Questions? Call <a href="tel:{E(re.sub(r"[^0-9+]", "", s.get("phone", "")))}">{E(s.get("phone"))}</a> or <a href="/contact/">send us a message</a>.</p></div></div>
<h2>Specifications</h2><table class="spec">{spec}</table>
{work_h}{f'<section class="panel"><h2>More {E(k["name"].lower())}</h2>{grid(rel)}</section>' if rel else ''}'''
    return page(c, f'{d["code"]} {d["name"]}', body, [('Doors', '/doors/'), (k['name'], f'/doors/{k["id"]}/'), (d['code'], '')], active=d['id'], desc=d.get('description', ''))


def p_timbers(c):
    items = ''.join(f'<div class="tim"><img src="{E(t.get("photo", ""))}" alt="" width="165" height="161" loading="lazy"><h3>{E(t["name"])}</h3><p>{E(t.get("note", ""))}</p></div>' for t in c['timbers'])
    body = f'<h1>Timbers</h1><p class="lead">Our doors are made in these timbers. Colours vary from board to board and with the finish you choose, so ask to see a sample.</p><div class="tims">{items}</div>'
    return page(c, 'Timbers', body, [('Timbers', '')], active='timbers')


def fig(c, g):
    d = next((d for d in c['doors'] if d['id'] == g.get('door') and not d.get('hidden')), None)
    link = f' · <a href="/door/{E(d["id"])}/">{E(d["code"])}</a>' if d else ''
    tag = '<span class="rtag">Render</span>' if g.get('render') else ''
    when = f' <time>{E(g["date"])}</time>' if g.get('date') else ''
    return f'<figure>{tag}<a href="{E(g["photo"])}"><img src="{E(g["photo"])}" alt="{E(g.get("caption", ""))}" loading="lazy" width="600" height="450"></a><figcaption>{E(g.get("caption", ""))}{link}{when}</figcaption></figure>'


def p_gallery(c):
    gs = c.get('gallery', [])
    note = '<p class="small muted">Pictures marked “Render” are computer illustrations. They are replaced with photos of real orders as they go out.</p>' if any(g.get('render') for g in gs) else ''
    return page(c, 'Our work', f'<h1>Our work</h1><p class="lead">{E(c["settings"].get("gallery_intro", ""))}</p><div class="gal">{"".join(fig(c, g) for g in gs)}</div>{note}', [('Our work', '')])


def p_text(c, key, title, extra=''):
    return page(c, title, f'<h1>{E(title)}</h1>{paras(c["settings"].get(key, ""))}{extra}', [(title, '')])


def enquiry_form(kind, fields_extra='', button='Send'):
    return f'''<form class="form" method="post" action="/send/"><input type="hidden" name="kind" value="{E(kind)}">
<div class="two"><label>Your name<input name="name" required autocomplete="name"></label><label>Phone<input name="phone" required autocomplete="tel"></label></div>
<div class="two"><label>Email<input name="email" type="email" autocomplete="email"></label><label>Suburb<input name="suburb"></label></div>{fields_extra}
<label>Message<textarea name="message" rows="5"></textarea></label><input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
<button class="btn">{E(button)}</button></form>'''


def p_contact(c):
    s = c['settings']; tel = re.sub(r'[^0-9+]', '', s.get('phone', ''))
    info = f'''<div class="contact"><p><b>{E(s.get("company"))}</b><br>{E(s.get("address"))}</p><p>Phone <a href="tel:{E(tel)}">{E(s.get("phone"))}</a><br>Email <a href="mailto:{E(s.get("email"))}">{E(s.get("email"))}</a></p>{f"<p>{E(s['hours'])}</p>" if s.get("hours") else ""}</div>'''
    return page(c, 'Contact us', f'<h1>Contact us</h1>{info}<h2>Send us a message</h2>{enquiry_form("Contact")}', [('Contact us', '')])


def p_trade(c):
    extra = '<div class="two"><label>Business name<input name="business"></label><label>ABN<input name="abn"></label></div>'
    return page(c, 'Trade enquiries', f'<h1>Trade enquiries</h1>{paras(c["settings"].get("trade"))}{enquiry_form("Trade enquiry", extra)}', [('Trade enquiries', '')])


def p_where(c):
    rs = c['settings'].get('resellers', [])
    items = ''.join(f'<div class="res"><h3>{E(r["name"])}</h3><p>{E(r.get("address", ""))}<br>{E(r.get("phone", ""))}</p></div>' for r in rs)
    return page(c, 'Where to buy', f'<h1>Where to buy</h1><p class="lead">Buy direct from our Girraween warehouse, or from these resellers.</p><div class="ress">{items}</div>', [('Where to buy', '')])


def p_quote(c):
    body = '''<h1>Quote list</h1><p class="lead">Add doors from the catalogue, then send us the list. We will reply with prices and a delivery date.</p>
<div id="qlist"><p class="muted">Your quote list is empty. <a href="/doors/">Browse the doors ›</a></p></div>''' + enquiry_form('Quote request', '<input type="hidden" name="items" id="qitems">', 'Send quote request')
    return page(c, 'Quote list', body, [('Quote list', '')])


def p_search(c, q):
    q = (q or '').strip(); words = [w for w in q.lower().split() if w]
    res = []
    if words:
        tn = {t['id']: t['name'] for t in c['timbers']}
        for d in visible_doors(c):
            hay = ' '.join([d['code'], d['code'].replace('RDA ', ''), d['name'], d.get('description', ''), d.get('category', ''), d.get('glass', ''), ' '.join(d.get('sizes', [])), ' '.join(tn.values() if not d.get('timbers') else [tn.get(x, '') for x in d['timbers']])]).lower()
            if all(w in hay for w in words): res.append(d)
    body = f'<h1>Search</h1><form class="search big" action="/search/"><input name="q" value="{E(q)}" type="search" aria-label="Search"><button class="btn">Search</button></form>'
    body += (f'<p>{len(res)} result{"s" if len(res) != 1 else ""} for “{E(q)}”.</p>' + grid(res)) if q else ''
    return page(c, 'Search', body, [('Search', '')])


def p_thanks(c, kind):
    return page(c, 'Thank you', f'<h1>Thank you</h1><p>We have your {E(kind.lower())} and will be in touch soon.</p><p><a class="btn" href="/doors/">Back to the doors</a></p>', [('Thank you', '')])


def p_404(c): return page(c, 'Page not found', '<h1>Page not found</h1><p>That page has moved or does not exist. <a href="/doors/">See all doors ›</a></p>')


def public_routes(c):
    """Every public URL and its page: used by the server and the static export."""
    r = {'/': lambda: p_home(c), '/doors/': lambda: p_doors(c), '/timbers/': lambda: p_timbers(c), '/gallery/': lambda: p_gallery(c),
         '/about/': lambda: p_text(c, 'about', 'About us'), '/delivery/': lambda: p_text(c, 'delivery', 'Delivery'),
         '/terms/': lambda: p_text(c, 'terms', 'Terms & warranty'), '/contact/': lambda: p_contact(c), '/trade-account/': lambda: p_trade(c),
         '/where-to-buy/': lambda: p_where(c), '/quote/': lambda: p_quote(c)}
    for k in c['categories']: r[f'/doors/{k["id"]}/'] = (lambda i=k['id']: p_category(c, i))
    for d in c['doors']:
        if not d.get('hidden'): r[f'/door/{d["id"]}/'] = (lambda i=d['id']: p_door(c, i))
    return r


# ── admin: auth ─────────────────────────────────────────────────────────────────────────────────────────
def admin_cfg():
    a = load(ADMIN_FILE, {})
    if 'secret' not in a:
        a['secret'] = secrets.token_hex(32); save(ADMIN_FILE, a)
    return a


def hash_pw(pw, salt=None):
    salt = salt or secrets.token_hex(16)
    return salt + '$' + hashlib.pbkdf2_hmac('sha256', pw.encode(), bytes.fromhex(salt), 200_000).hex()


def check_pw(pw, stored):
    try: salt, _ = stored.split('$', 1)
    except (ValueError, AttributeError): return False
    return hmac.compare_digest(hash_pw(pw, salt), stored)


def sign(val, secret): return val + '.' + hmac.new(secret.encode(), val.encode(), 'sha256').hexdigest()


def make_session(a):
    exp = str(int(time.time()) + 8 * 3600)
    return sign(exp + ':' + secrets.token_hex(8) + ':' + a.get('pw', '')[-12:], a['secret'])


def valid_session(cookie, a):
    if not cookie or '.' not in cookie: return False
    val, mac = cookie.rsplit('.', 1)
    if not hmac.compare_digest(sign(val, a['secret']).rsplit('.', 1)[1], mac): return False
    exp, _, pwtag = (val.split(':') + ['', '', ''])[:3]
    return exp.isdigit() and int(exp) > time.time() and pwtag == a.get('pw', '')[-12:]  # a password change logs everyone out


def csrf_token(session, a): return hmac.new(a['secret'].encode(), ('csrf' + session).encode(), 'sha256').hexdigest()[:32]


# ── admin: pages ────────────────────────────────────────────────────────────────────────────────────────
def admin_page(title, body, csrf='', msg=''):
    nav = '' if not csrf else '''<nav class="anav"><a href="/admin/">Doors</a><a href="/admin/categories/">Ranges</a><a href="/admin/timbers/">Timbers</a><a href="/admin/gallery/">Our work</a><a href="/admin/settings/">Business details</a><a href="/admin/enquiries/">Enquiries</a><a href="/admin/password/">Password</a><a href="/" target="_blank">View website ↗</a>''' + f'<form method="post" action="/admin/logout/"><input type="hidden" name="csrf" value="{E(csrf)}"><button>Log out</button></form></nav>'
    m = f'<p class="msg">{E(msg)}</p>' if msg else ''
    return f'''<!DOCTYPE html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>{E(title)} | RDA admin</title><link rel="stylesheet" href="/static/css/admin.css"></head><body><header class="ah"><a href="/admin/" class="alogo"><span>rda</span> Website admin</a>{nav}</header><main class="am">{m}{body}</main></body></html>'''


def door_form(d, c, csrf):
    is_new = not d
    d = d or {'code': '', 'name': '', 'category': c['categories'][0]['id'] if c['categories'] else '', 'description': '', 'sizes': [], 'timbers': [], 'glass': '', 'price': '', 'photo': '', 'photo_note': '', 'popular': False, 'new': True, 'hidden': False, 'order': len(c['doors'])}
    cats = ''.join(f'<option value="{E(k["id"])}"{" selected" if k["id"] == d.get("category") else ""}>{E(k["name"])}</option>' for k in c['categories'])
    tims = ''.join(f'<label class="chk"><input type="checkbox" name="timbers" value="{E(t["id"])}"{" checked" if t["id"] in d.get("timbers", []) else ""}> {E(t["name"])}</label>' for t in c['timbers'])
    ck = lambda k: ' checked' if d.get(k) else ''
    photo = f'<img class="thumb" src="{E(d["photo"])}" alt="">' if d.get('photo') else '<p class="muted">No photo yet.</p>'
    action = '/admin/door/new/' if is_new else f'/admin/door/{E(d["id"])}/'
    delete = '' if is_new else f'''<form method="post" action="/admin/door/{E(d["id"])}/delete/" onsubmit="return confirm('Delete {E(d["code"])} for good?')"><input type="hidden" name="csrf" value="{E(csrf)}"><button class="danger">Delete this door</button></form>'''
    return f'''<h1>{"Add a door" if is_new else "Edit " + E(d["code"])}</h1>
<form method="post" action="{action}" enctype="multipart/form-data" class="aform"><input type="hidden" name="csrf" value="{E(csrf)}">
<div class="two"><label>Code <small>shown on the site, e.g. RDA 3V</small><input name="code" required value="{E(d["code"])}"></label><label>Name<input name="name" required value="{E(d["name"])}"></label></div>
<div class="two"><label>Range<select name="category">{cats}</select></label><label>Price <small>leave empty to show “Price on request”</small><input name="price" value="{E(d.get("price", ""))}" placeholder="e.g. From $1,250 + GST"></label></div>
<label>Description<textarea name="description" rows="4">{E(d.get("description", ""))}</textarea></label>
<div class="two"><label>Sizes <small>one per line: height × width × thickness</small><textarea name="sizes" rows="6" placeholder="2040 × 820 × 40 mm">{E(chr(10).join(d.get("sizes", [])))}</textarea></label>
<label>Glass <small>e.g. Frosted, Clear, Leadlight. Empty if none</small><input name="glass" value="{E(d.get("glass", ""))}"></label></div>
<fieldset><legend>Timbers available <small>tick none to offer all timbers</small></legend>{tims}</fieldset>
<fieldset><legend>Photo</legend>{photo}<label>Upload a new photo <small>JPG or PNG. A straight-on shot on a white background looks best.</small><input type="file" name="photo" accept="image/*"></label>
<label>Photo note <small>e.g. “Illustration” for a render. Clear it when you upload a real photo</small><input name="photo_note" value="{E(d.get("photo_note", ""))}"></label></fieldset>
<fieldset><legend>Show on the website</legend><label class="chk"><input type="checkbox" name="popular"{ck("popular")}> Most popular (home page)</label><label class="chk"><input type="checkbox" name="new"{ck("new")}> New in the range (home page)</label><label class="chk"><input type="checkbox" name="hidden"{ck("hidden")}> Hide from the website</label>
<label class="short">Order in lists <small>lower numbers first</small><input name="order" type="number" value="{E(d.get("order", 0))}"></label></fieldset>
<div class="actions"><button class="primary">{"Add door" if is_new else "Save changes"}</button><a href="/admin/">Cancel</a></div></form>{delete}'''


def admin_doors(c, csrf):
    rows = ''
    kn = {k['id']: k['name'] for k in c['categories']}
    ko = {k['id']: i for i, k in enumerate(c['categories'])}
    for d in sorted(c['doors'], key=lambda d: (ko.get(d.get('category'), 99), d.get('order', 0), d.get('code', ''))):
        flags = ' '.join(x for x, k in (('Popular', 'popular'), ('New', 'new'), ('Hidden', 'hidden')) if d.get(k))
        rows += f'<tr{" class=hid" if d.get("hidden") else ""}><td><img src="{E(d.get("photo", ""))}" alt="" class="mini"></td><td><a href="/admin/door/{E(d["id"])}/"><b>{E(d["code"])}</b></a><br>{E(d["name"])}</td><td>{E(kn.get(d.get("category"), d.get("category")))}</td><td>{len(d.get("sizes", []))}</td><td>{E(flags)}</td><td><a class="btnl" href="/admin/door/{E(d["id"])}/">Edit</a> <a class="btnl" href="/door/{E(d["id"])}/" target="_blank">View ↗</a></td></tr>'
    return f'<div class="bar"><h1>Doors <small>{len(c["doors"])}</small></h1><a class="primary" href="/admin/door/new/">+ Add a door</a></div><table class="list"><tr><th></th><th>Door</th><th>Range</th><th>Sizes</th><th>Shown as</th><th></th></tr>{rows}</table>'


def admin_settings(c, csrf):
    s = c['settings']
    f = lambda k, label, help='': f'<label>{E(label)} {f"<small>{E(help)}</small>" if help else ""}<input name="{k}" value="{E(s.get(k, ""))}"></label>'
    t = lambda k, label, rows=6, help='': f'<label>{E(label)} {f"<small>{E(help)}</small>" if help else ""}<textarea name="{k}" rows="{rows}">{E(s.get(k, ""))}</textarea></label>'
    res = '\n'.join(' | '.join([r.get('name', ''), r.get('address', ''), r.get('phone', '')]) for r in s.get('resellers', []))
    return f'''<h1>Business details</h1><form method="post" class="aform"><input type="hidden" name="csrf" value="{E(csrf)}">
<div class="two">{f("company", "Company name")}{f("short", "Short name")}</div><div class="two">{f("phone", "Phone")}{f("email", "Email")}</div>
<div class="two">{f("address", "Address")}{f("abn", "ABN")}</div><div class="two">{f("hours", "Opening hours", "leave empty to hide")}{f("lead_time", "Lead time")}</div>
<div class="two">{f("warranty_years", "Warranty (years)")}{f("prices_note", "Prices note", "shown in the footer")}</div>
<fieldset><legend>Home page</legend>{f("hero_title", "Banner heading")}{t("hero_text", "Banner text", 3)}</fieldset>
<fieldset><legend>Page text <small>leave a blank line between paragraphs</small></legend>{t("about", "About us", 8)}{t("delivery", "Delivery")}{t("terms", "Terms & warranty", 8)}{t("trade", "Trade enquiries", 3)}{t("gallery_intro", "Our work (intro)", 2)}</fieldset>
<fieldset><legend>Resellers (Where to buy)</legend><label>One per line: name | address | phone<textarea name="resellers" rows="6">{E(res)}</textarea></label></fieldset>
<fieldset><legend>Email me new enquiries <small>optional: needs your email provider's SMTP details</small></legend><div class="two">{f("smtp_host", "SMTP server", "e.g. smtp.office365.com")}{f("smtp_user", "SMTP username")}</div><div class="two"><label>SMTP password <small>stored on the server; leave empty to keep the current one</small><input name="smtp_pass" type="password" autocomplete="new-password"></label>{f("notify_to", "Send enquiries to", "defaults to the email above")}</div></fieldset>
<div class="actions"><button class="primary">Save</button></div></form>'''


def admin_categories(c, csrf):
    rows = ''.join(f'<fieldset><legend>{E(k["name"])}</legend><input type="hidden" name="id" value="{E(k["id"])}"><div class="two"><label>Name<input name="name" value="{E(k["name"])}"></label><label>Intro<input name="intro" value="{E(k.get("intro", ""))}"></label></div></fieldset>' for k in c['categories'])
    return f'''<h1>Ranges</h1><form method="post" class="aform"><input type="hidden" name="csrf" value="{E(csrf)}">{rows}
<fieldset><legend>Add a new range</legend><div class="two"><label>Name<input name="new_name" placeholder="e.g. Barn Doors"></label><label>Intro<input name="new_intro"></label></div></fieldset><div class="actions"><button class="primary">Save</button></div></form>
<p class="muted">To remove a range, first move its doors to another range.</p>'''


def admin_timbers(c, csrf):
    rows = ''.join(f'<fieldset><legend>{E(t["name"])}</legend><input type="hidden" name="id" value="{E(t["id"])}"><div class="two"><label>Name<input name="name" value="{E(t["name"])}"></label><label>Note<input name="note" value="{E(t.get("note", ""))}"></label></div><label class="chk"><input type="checkbox" name="remove" value="{E(t["id"])}"> Remove this timber</label></fieldset>' for t in c['timbers'])
    return f'''<h1>Timbers</h1><form method="post" class="aform" enctype="multipart/form-data"><input type="hidden" name="csrf" value="{E(csrf)}">{rows}
<fieldset><legend>Add a timber</legend><div class="two"><label>Name<input name="new_name"></label><label>Note<input name="new_note"></label></div><label>Swatch photo<input type="file" name="new_photo" accept="image/*"></label></fieldset><div class="actions"><button class="primary">Save</button></div></form>'''


def door_options(c, sel, blank='Not linked to a door'):
    return f'<option value="">{E(blank)}</option>' + ''.join(f'<option value="{E(d["id"])}"{" selected" if d["id"] == sel else ""}>{E(d["code"])} {E(d["name"])}</option>' for d in sorted(c['doors'], key=lambda d: d['code']))


def admin_gallery(c, csrf):
    items = ''.join(f'''<div class="gi">{'<span class="rtag">Render</span>' if g.get('render') else ''}<img src="{E(g["photo"])}" alt=""><input type="hidden" name="photo" value="{E(g["photo"])}">
<label>Caption<input name="caption" value="{E(g.get("caption", ""))}"></label><label>Door<select name="door">{door_options(c, g.get("door", ""))}</select></label><label>Date <small>optional</small><input name="date" value="{E(g.get("date", ""))}" placeholder="e.g. March 2027"></label>
<input type="hidden" name="render" value="{1 if g.get("render") else 0}"><label class="chk"><input type="checkbox" name="remove" value="{E(g["photo"])}"> Remove</label></div>''' for g in c.get('gallery', []))
    return f'''<div class="bar"><h1>Our work <small>photos of real orders</small></h1></div>
<form method="post" class="aform" enctype="multipart/form-data"><input type="hidden" name="csrf" value="{E(csrf)}">
<fieldset class="add"><legend>Add photos of an order</legend><p class="muted">On your phone you can take the photo straight from here. Big photos are made smaller automatically.</p>
<label>Photos <small>you can pick several</small><input type="file" name="new_photo" accept="image/*" multiple></label>
<div class="two"><label>Caption<input name="new_caption" placeholder="e.g. HPK in merbau, Baulkham Hills"></label><label>Which door?<select name="new_door">{door_options(c, "")}</select></label></div>
<label>Date <small>optional</small><input name="new_date" placeholder="e.g. March 2027"></label>
<label class="chk"><input type="checkbox" name="replace_renders"> Remove the computer renders once I add real photos</label></fieldset>
<div class="actions"><button class="primary">Save</button></div><h2>On the website now</h2><div class="gis">{items}</div><div class="actions"><button class="primary">Save</button></div></form>'''


def admin_enquiries(csrf):
    es = list(reversed(load(ENQ_FILE, [])))
    if not es: return '<h1>Enquiries</h1><p class="muted">No enquiries yet. Messages sent from the website appear here.</p>'
    out = ''
    for i, e in enumerate(es):
        items = ''.join(f'<li>{E(x.get("qty", 1))} × {E(x.get("code"))} {E(x.get("name"))}: {E(x.get("size", ""))}, {E(x.get("timber", ""))}</li>' for x in e.get('items', []))
        fields = ''.join(f'<tr><th>{E(k.title())}</th><td>{E(v)}</td></tr>' for k, v in e.items() if k not in ('items', 'time', 'kind', 'message') and v)
        out += f'<article class="enq"><h2>{E(e.get("kind"))} <small>{E(e.get("time"))}</small></h2><table>{fields}</table>{f"<ul>{items}</ul>" if items else ""}{paras(e.get("message"))}</article>'
    return f'<h1>Enquiries <small>{len(es)}</small></h1>{out}'


# ── uploads ─────────────────────────────────────────────────────────────────────────────────────────────
def save_image(fileitem, stem, max_px=1400):
    data, fname = fileitem
    if not data: return None
    ext = os.path.splitext(fname or '')[1].lower()
    if ext not in ('.jpg', '.jpeg', '.png', '.webp', '.gif'): raise ValueError('Please upload a JPG, PNG or WebP photo.')
    if not (data[:3] == b'\xff\xd8\xff' or data[:8] == b'\x89PNG\r\n\x1a\n' or data[8:12] == b'WEBP' or data[:4] == b'GIF8'): raise ValueError('That file is not a photo.')
    os.makedirs(UPLOADS, exist_ok=True)
    name = f'{slugify(stem)}-{int(time.time())}'
    try:
        from PIL import Image, ImageOps
        im = ImageOps.exif_transpose(Image.open(io.BytesIO(data))); im.thumbnail((max_px, max_px))
        if im.mode in ('RGBA', 'LA', 'P'):
            bg = Image.new('RGB', im.size, 'white'); im = im.convert('RGBA'); bg.paste(im, mask=im.split()[3]); im = bg
        im.convert('RGB').save(os.path.join(UPLOADS, name + '.jpg'), quality=86); return f'/uploads/{name}.jpg'
    except ImportError:
        with open(os.path.join(UPLOADS, name + ext), 'wb') as f: f.write(data)
        return f'/uploads/{name}{ext}'


# ── request handling ────────────────────────────────────────────────────────────────────────────────────
class Req:
    def __init__(self, env):
        self.env = env; self.method = env['REQUEST_METHOD']; self.path = unquote(env.get('PATH_INFO') or '/')
        self.query = {k: v[0] for k, v in parse_qs(env.get('QUERY_STRING', '')).items()}
        self.cookies = {}
        for part in env.get('HTTP_COOKIE', '').split(';'):
            if '=' in part: k, v = part.strip().split('=', 1); self.cookies[k] = v
        self.form, self.files = {}, {}
        if self.method == 'POST': self._read_body()

    def _read_body(self):
        n = int(self.env.get('CONTENT_LENGTH') or 0)
        if n > MAX_UPLOAD * 4: raise ValueError('Upload too large.')
        body = self.env['wsgi.input'].read(n) if n else b''
        ctype = self.env.get('CONTENT_TYPE', '')
        if ctype.startswith('multipart/form-data'):
            msg = BytesParser(policy=email_policy).parsebytes(b'Content-Type: ' + ctype.encode() + b'\r\n\r\n' + body)
            for part in msg.iter_parts():
                name = part.get_param('name', header='content-disposition'); fn = part.get_filename()
                if name is None: continue
                payload = part.get_payload(decode=True) or b''
                if fn is not None:
                    if payload: self.files.setdefault(name, []).append((payload[:MAX_UPLOAD + 1], fn))
                else: self.form.setdefault(name, []).append(payload.decode('utf-8', 'replace'))
        else:
            for k, v in parse_qs(body.decode('utf-8', 'replace'), keep_blank_values=True).items(): self.form[k] = v

    def f(self, k, d=''): return (self.form.get(k) or [d])[0].strip()
    def fl(self, k): return self.form.get(k, [])


def resp(start, status, body, ctype='text/html; charset=utf-8', headers=()):
    b = body.encode('utf-8') if isinstance(body, str) else body
    start(status, [('Content-Type', ctype), ('Content-Length', str(len(b))), ('X-Content-Type-Options', 'nosniff'), *headers]); return [b]


def redirect(start, url, headers=()): return resp(start, '303 See Other', '', headers=[('Location', url), *headers])


def serve_file(start, base, rel):
    p = os.path.realpath(os.path.join(base, rel))
    if not p.startswith(os.path.realpath(base) + os.sep) or not os.path.isfile(p): return None
    with open(p, 'rb') as f: data = f.read()
    return resp(start, '200 OK', data, mimetypes.guess_type(p)[0] or 'application/octet-stream', [('Cache-Control', 'public, max-age=3600')])


def notify(c, e):
    s = c['settings']
    if not (s.get('smtp_host') and s.get('smtp_user') and s.get('smtp_pass')): return
    def go():
        try:
            import smtplib; from email.message import EmailMessage
            m = EmailMessage(); m['Subject'] = f'Website: {e.get("kind")} from {e.get("name")}'; m['From'] = s['smtp_user']; m['To'] = s.get('notify_to') or s.get('email')
            items = '\n'.join(f'  {x.get("qty", 1)} x {x.get("code")} {x.get("name")}: {x.get("size", "")}, {x.get("timber", "")}' for x in e.get('items', []))
            m.set_content('\n'.join(f'{k}: {v}' for k, v in e.items() if k != 'items' and v) + ('\n\nDoors:\n' + items if items else ''))
            host, _, port = s['smtp_host'].partition(':')
            with smtplib.SMTP(host, int(port or 587), timeout=20) as sm: sm.starttls(); sm.login(s['smtp_user'], s['smtp_pass']); sm.send_message(m)
        except Exception as ex: print('[email] could not send:', ex, file=sys.stderr)
    threading.Thread(target=go, daemon=True).start()


def application(env, start):
    try: req = Req(env)
    except ValueError as ex: return resp(start, '413 Payload Too Large', str(ex), 'text/plain; charset=utf-8')
    path = req.path
    if path.startswith('/static/'): return serve_file(start, STATIC, path[8:]) or resp(start, '404 Not Found', 'Not found', 'text/plain')
    if path.startswith('/uploads/'): return serve_file(start, UPLOADS, path[9:]) or resp(start, '404 Not Found', 'Not found', 'text/plain')
    if path in ('/admin', '/admin/login'): return redirect(start, '/admin/')
    if path.startswith('/admin/'): return admin(req, start)
    c = cat()
    if path != '/' and not path.endswith('/') and '.' not in path.rsplit('/', 1)[-1]: return redirect(start, path + '/')
    if path == '/send/' and req.method == 'POST':
        if req.f('website'): return redirect(start, '/')  # bot trap
        if not req.f('name') or not req.f('phone'): return resp(start, '400 Bad Request', page(c, 'Missing details', '<h1>Please add your name and phone number</h1><p><a href="javascript:history.back()">Go back</a></p>'))
        e = {'time': time.strftime('%Y-%m-%d %H:%M'), 'kind': req.f('kind', 'Enquiry')[:40]}
        for k in ('name', 'phone', 'email', 'suburb', 'business', 'abn', 'message'): e[k] = req.f(k)[:4000]
        try: e['items'] = [{k: str(x.get(k, ''))[:200] for k in ('code', 'name', 'size', 'timber', 'qty')} for x in json.loads(req.f('items') or '[]')][:100]
        except (ValueError, AttributeError, TypeError): e['items'] = []
        with LOCK:
            es = load(ENQ_FILE, []); es.append(e); save(ENQ_FILE, es)
        notify(c, e)
        return redirect(start, '/thanks/?k=' + quote(e['kind']))
    if path == '/thanks/': return resp(start, '200 OK', p_thanks(c, req.query.get('k', 'enquiry')))
    if path == '/search/': return resp(start, '200 OK', p_search(c, req.query.get('q')))
    fn = public_routes(c).get(path)
    out = fn() if fn else None
    return resp(start, '200 OK', out) if out else resp(start, '404 Not Found', p_404(c))


def admin(req, start):
    a = admin_cfg(); path = req.path; sess = req.cookies.get('rda_admin', '')
    secure = '; Secure' if req.env.get('wsgi.url_scheme') == 'https' or req.env.get('HTTP_X_FORWARDED_PROTO') == 'https' else ''
    if not a.get('pw'):  # first run: set a password, only from this computer
        if req.env.get('REMOTE_ADDR') not in ('127.0.0.1', '::1'):
            return resp(start, '403 Forbidden', admin_page('Set up', '<h1>Admin not set up</h1><p>Set the admin password first: run <code>python3 rda.py --set-password</code> on the server.</p>'))
        if req.method == 'POST' and path == '/admin/setup/':
            pw = req.f('pw')
            if len(pw) < 8 or pw != req.f('pw2'): return resp(start, '200 OK', admin_page('Set up', setup_form('Use at least 8 characters, and type it the same twice.')))
            a['pw'] = hash_pw(pw); save(ADMIN_FILE, a); return redirect(start, '/admin/')
        return resp(start, '200 OK', admin_page('Set up', setup_form()))
    logged = valid_session(sess, a)
    if not logged:
        if req.method == 'POST' and path == '/admin/':
            time.sleep(0.6)
            if check_pw(req.f('pw'), a['pw']):
                return redirect(start, '/admin/', [('Set-Cookie', f'rda_admin={make_session(a)}; Path=/admin; HttpOnly; SameSite=Strict; Max-Age=28800{secure}')])
            return resp(start, '200 OK', admin_page('Log in', login_form('That password is not right.')))
        return resp(start, '200 OK', admin_page('Log in', login_form()))
    csrf = csrf_token(sess, a)
    if req.method == 'POST' and not hmac.compare_digest(req.f('csrf'), csrf): return resp(start, '403 Forbidden', admin_page('Expired', '<h1>Page expired</h1><p><a href="/admin/">Reload the admin</a> and try again.</p>', csrf))
    msg = req.query.get('m', '')
    try:
        with LOCK:
            c = cat()
            if path == '/admin/logout/' and req.method == 'POST': return redirect(start, '/admin/', [('Set-Cookie', 'rda_admin=; Path=/admin; Max-Age=0')])
            if path == '/admin/': return resp(start, '200 OK', admin_page('Doors', admin_doors(c, csrf), csrf, msg))
            m = re.fullmatch(r'/admin/door/([a-z0-9-]+)/(delete/)?', path)
            if m:
                did, dele = m.group(1), m.group(2)
                d = None if did == 'new' else next((x for x in c['doors'] if x['id'] == did), None)
                if did != 'new' and not d: return resp(start, '404 Not Found', admin_page('Not found', '<h1>Door not found</h1>', csrf))
                if dele and req.method == 'POST':
                    c['doors'] = [x for x in c['doors'] if x['id'] != did]; save(CAT_FILE, c); return redirect(start, '/admin/?m=' + quote(f'Deleted {d["code"]}.'))
                if req.method == 'POST':
                    code = req.f('code'); name = req.f('name')
                    if not code or not name: return resp(start, '200 OK', admin_page('Edit', door_form(d, c, csrf), csrf, 'Code and name are required.'))
                    new = d is None
                    if new:
                        nid = slugify(code); base, n = nid, 2
                        while any(x['id'] == nid for x in c['doors']): nid = f'{base}-{n}'; n += 1
                        d = {'id': nid}; c['doors'].append(d)
                    d.update(code=code, name=name, category=req.f('category'), description=req.f('description'), price=req.f('price'), glass=req.f('glass'),
                             sizes=[x.strip() for x in req.f('sizes').splitlines() if x.strip()], timbers=req.fl('timbers'), photo_note=req.f('photo_note'),
                             popular='popular' in req.form, new='new' in req.form, hidden='hidden' in req.form, order=int(req.f('order') or 0) if re.fullmatch(r'-?\d+', req.f('order') or '0') else 0)
                    if req.files.get('photo'):
                        url = save_image(req.files['photo'][0], d['id'])
                        if url: d['photo'] = url
                    d.setdefault('photo', '')
                    save(CAT_FILE, c); return redirect(start, '/admin/?m=' + quote(f'{"Added" if new else "Saved"} {code}.'))
                return resp(start, '200 OK', admin_page('Edit door', door_form(d, c, csrf), csrf))
            if path == '/admin/settings/':
                if req.method == 'POST':
                    s = c['settings']
                    for k in ('company', 'short', 'phone', 'email', 'address', 'abn', 'hours', 'lead_time', 'warranty_years', 'prices_note', 'hero_title', 'hero_text', 'about', 'delivery', 'terms', 'trade', 'gallery_intro', 'smtp_host', 'smtp_user', 'notify_to'):
                        s[k] = req.f(k).replace('\r\n', '\n')
                    if req.f('smtp_pass'): s['smtp_pass'] = req.f('smtp_pass')
                    s['resellers'] = [dict(zip(('name', 'address', 'phone'), [p.strip() for p in (ln.split('|') + ['', ''])[:3]])) for ln in req.f('resellers').splitlines() if ln.strip()]
                    save(CAT_FILE, c); return redirect(start, '/admin/settings/?m=Saved.')
                return resp(start, '200 OK', admin_page('Business details', admin_settings(c, csrf), csrf, msg))
            if path == '/admin/categories/':
                if req.method == 'POST':
                    for i, n, t in zip(req.fl('id'), req.fl('name'), req.fl('intro')):
                        for k in c['categories']:
                            if k['id'] == i and n.strip(): k['name'], k['intro'] = n.strip(), t.strip()
                    if req.f('new_name'):
                        nid = slugify(req.f('new_name'))
                        if not any(k['id'] == nid for k in c['categories']): c['categories'].append({'id': nid, 'name': req.f('new_name'), 'intro': req.f('new_intro')})
                    save(CAT_FILE, c); return redirect(start, '/admin/categories/?m=Saved.')
                return resp(start, '200 OK', admin_page('Ranges', admin_categories(c, csrf), csrf, msg))
            if path == '/admin/timbers/':
                if req.method == 'POST':
                    rm = set(req.fl('remove'))
                    for i, n, t in zip(req.fl('id'), req.fl('name'), req.fl('note')):
                        for x in c['timbers']:
                            if x['id'] == i and n.strip(): x['name'], x['note'] = n.strip(), t.strip()
                    c['timbers'] = [x for x in c['timbers'] if x['id'] not in rm]
                    if req.f('new_name'):
                        t = {'id': slugify(req.f('new_name')), 'name': req.f('new_name'), 'note': req.f('new_note'), 'photo': ''}
                        if req.files.get('new_photo'): t['photo'] = save_image(req.files['new_photo'][0], 'timber-' + t['id'], 400) or ''
                        c['timbers'].append(t)
                    save(CAT_FILE, c); return redirect(start, '/admin/timbers/?m=Saved.')
                return resp(start, '200 OK', admin_page('Timbers', admin_timbers(c, csrf), csrf, msg))
            if path == '/admin/gallery/':
                if req.method == 'POST':
                    rm = set(req.fl('remove'))
                    c['gallery'] = [{'photo': p, 'caption': cap.strip(), 'door': dr, 'date': dt.strip(), 'render': rd == '1'}
                                    for p, cap, dr, dt, rd in zip(req.fl('photo'), req.fl('caption'), req.fl('door'), req.fl('date'), req.fl('render')) if p not in rm]
                    added = []
                    for fi in req.files.get('new_photo', []):
                        u = save_image(fi, 'order')
                        if u: added.append({'photo': u, 'caption': req.f('new_caption'), 'door': req.f('new_door'), 'date': req.f('new_date'), 'render': False})
                    if added and req.f('replace_renders'): c['gallery'] = [g for g in c['gallery'] if not g.get('render')]
                    c['gallery'] = added + c['gallery']  # newest first
                    save(CAT_FILE, c); return redirect(start, '/admin/gallery/?m=Saved.')
                return resp(start, '200 OK', admin_page('Gallery', admin_gallery(c, csrf), csrf, msg))
            if path == '/admin/enquiries/': return resp(start, '200 OK', admin_page('Enquiries', admin_enquiries(csrf), csrf))
            if path == '/admin/password/':
                if req.method == 'POST':
                    if not check_pw(req.f('old'), a['pw']): return resp(start, '200 OK', admin_page('Password', pw_form(csrf), csrf, 'Your current password is not right.'))
                    if len(req.f('pw')) < 8 or req.f('pw') != req.f('pw2'): return resp(start, '200 OK', admin_page('Password', pw_form(csrf), csrf, 'Use at least 8 characters, and type it the same twice.'))
                    a['pw'] = hash_pw(req.f('pw')); save(ADMIN_FILE, a)
                    return redirect(start, '/admin/', [('Set-Cookie', f'rda_admin={make_session(a)}; Path=/admin; HttpOnly; SameSite=Strict; Max-Age=28800{secure}')])
                return resp(start, '200 OK', admin_page('Password', pw_form(csrf), csrf))
    except ValueError as ex:
        return resp(start, '400 Bad Request', admin_page('Problem', f'<h1>That did not work</h1><p>{E(ex)}</p><p><a href="javascript:history.back()">Go back</a></p>', csrf))
    return resp(start, '404 Not Found', admin_page('Not found', '<h1>Not found</h1>', csrf))


def login_form(err=''):
    return f'<form method="post" action="/admin/" class="aform login"><h1>Log in</h1>{f"<p class=err>{E(err)}</p>" if err else ""}<label>Password<input type="password" name="pw" autofocus required autocomplete="current-password"></label><div class="actions"><button class="primary">Log in</button></div></form>'


def setup_form(err=''):
    return f'<form method="post" action="/admin/setup/" class="aform login"><h1>Choose an admin password</h1><p>You will use this to log in and update the website.</p>{f"<p class=err>{E(err)}</p>" if err else ""}<label>Password<input type="password" name="pw" required minlength="8" autocomplete="new-password"></label><label>Type it again<input type="password" name="pw2" required autocomplete="new-password"></label><div class="actions"><button class="primary">Save password</button></div></form>'


def pw_form(csrf):
    return f'<form method="post" class="aform login"><h1>Change password</h1><input type="hidden" name="csrf" value="{E(csrf)}"><label>Current password<input type="password" name="old" required autocomplete="current-password"></label><label>New password<input type="password" name="pw" required minlength="8" autocomplete="new-password"></label><label>Type it again<input type="password" name="pw2" required autocomplete="new-password"></label><div class="actions"><button class="primary">Change password</button></div></form>'


# ── static export ───────────────────────────────────────────────────────────────────────────────────────
def export(out, base='', noindex=False):
    """base: the folder the site lives under, e.g. '/rda-website' on GitHub Pages. noindex: keep a preview out of Google."""
    c = cat(); out = os.path.abspath(out); base = '/' + base.strip('/') if base.strip('/') else ''
    if os.path.exists(out): shutil.rmtree(out)
    for path, fn in public_routes(c).items():
        html_ = fn()
        if not html_: continue
        d = os.path.join(out, path.strip('/')); os.makedirs(d, exist_ok=True)
        with open(os.path.join(d, 'index.html'), 'w', encoding='utf-8') as f: f.write(html_)
    for p in ('search', 'thanks'):  # static hosting: search runs in the browser, forms open an email
        os.makedirs(os.path.join(out, p), exist_ok=True)
    with open(os.path.join(out, 'search', 'index.html'), 'w', encoding='utf-8') as f: f.write(p_search(c, '').replace('</main>', '<div id="sres"></div></main>'))
    with open(os.path.join(out, '404.html'), 'w', encoding='utf-8') as f: f.write(p_404(c))
    shutil.copytree(STATIC, os.path.join(out, 'static'))
    if os.path.isdir(UPLOADS): shutil.copytree(UPLOADS, os.path.join(out, 'uploads'))
    s = c['settings']
    idx = [{'id': d['id'], 'code': d['code'], 'name': d['name'], 'photo': base + d.get('photo', ''), 'text': ' '.join([d['code'], d['name'], d.get('description', ''), d.get('category', ''), d.get('glass', '')]).lower()} for d in visible_doors(c)]
    with open(os.path.join(out, 'static', 'js', 'site-data.js'), 'w', encoding='utf-8') as f:
        f.write('window.RDA_STATIC=' + json.dumps({'email': s.get('email', ''), 'base': base, 'doors': idx}) + ';')
    for root, _, files in os.walk(out):  # every page loads the small static helper
        for fn in files:
            if fn.endswith('.html'):
                p = os.path.join(root, fn); t = open(p, encoding='utf-8').read().replace('<script src="/static/js/quote.js" defer></script>', '<script src="/static/js/site-data.js"></script><script src="/static/js/quote.js" defer></script>')
                if base: t = re.sub(r'((?:href|src|action|data-photo)=")/(?!/)', r'\g<1>' + base + '/', t)
                if noindex: t = t.replace('<meta charset="utf-8">', '<meta charset="utf-8"><meta name="robots" content="noindex">', 1)
                open(p, 'w', encoding='utf-8').write(t)
    print('Exported', len(public_routes(c)), 'pages to', out)


def main():
    args = sys.argv[1:]
    if '--set-password' in args:
        import getpass; a = admin_cfg(); pw = getpass.getpass('New admin password (8+ characters): ')
        if len(pw) < 8 or pw != getpass.getpass('Again: '): sys.exit('Passwords must match and be at least 8 characters.')
        a['pw'] = hash_pw(pw); save(ADMIN_FILE, a); print('Password saved.'); return
    if '--export' in args:
        i = args.index('--export'); out = args[i + 1] if len(args) > i + 1 and not args[i + 1].startswith('--') else 'site-export'
        export(out, args[args.index('--base') + 1] if '--base' in args else '', '--noindex' in args); return
    port = int(args[args.index('--port') + 1]) if '--port' in args else 8000
    host = '0.0.0.0' if '--public' in args else '127.0.0.1'
    from wsgiref.simple_server import make_server, WSGIServer, WSGIRequestHandler
    from socketserver import ThreadingMixIn
    class Server(ThreadingMixIn, WSGIServer): daemon_threads = True
    class Quiet(WSGIRequestHandler):
        def log_message(self, *a): pass
    with make_server(host, port, application, Server, Quiet) as httpd:
        print(f'Royal Doors Australia website: http://localhost:{port}/\nAdmin: http://localhost:{port}/admin/\nPress Ctrl+C to stop.')
        if '--open' in args:
            import webbrowser; threading.Timer(1, lambda: webbrowser.open(f'http://localhost:{port}/')).start()
        try: httpd.serve_forever()
        except KeyboardInterrupt: pass


if __name__ == '__main__': main()
