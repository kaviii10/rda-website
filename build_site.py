#!/usr/bin/env python3
"""Build the Supabase version of the website into a folder of plain files (for GitHub Pages or any static host).

  python3 build_site.py out/ --base /rda-website [--noindex] [--origin https://kaviii10.github.io]

The pages read the doors from Supabase (supabase/config.json). Without it they use data/catalogue.json.
"""
import hashlib, html, json, os, shutil, sys

ROOT = os.path.dirname(os.path.abspath(__file__))
E = lambda s: html.escape(str(s or ''), quote=True)
# A short fingerprint of the scripts and styles, added to their addresses: every release is a new address, so no
# browser keeps showing last week's page from its cache.
VER = ''


def csp(sb):
    """Browser security policy: only this site's own files run, and only Supabase is contacted."""
    return ("default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob: " + sb + "; "
            "connect-src 'self' " + sb + "; media-src 'self' blob: " + sb + "; worker-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; manifest-src 'self'")


def shell(base, s, noindex, title, admin=False, sb='', desc=None, head='', nos=''):
    robots = '<meta name="robots" content="noindex">' if noindex or admin else ''
    desc = s.get('hero_text') if desc is None else desc
    css = 'admin.css' if admin else 'site.css'
    app_meta = (f'<link rel="manifest" href="{base}/admin/manifest.webmanifest"><meta name="theme-color" content="#141210">'
                f'<meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="RDA admin">' if admin else '') + \
               (f'<link rel="apple-touch-icon" href="{base}/static/img/apple-touch-icon.png">' if admin else
                f'<link rel="apple-touch-icon" href="{base}/static/img/brand/apple-touch-icon.png"><meta name="theme-color" content="#141210">'
                f'<meta property="og:type" content="website"><meta property="og:site_name" content="{E(s.get("short"))}"><meta property="og:locale" content="en_AU"><meta property="og:title" content="{E(title)}"><meta property="og:description" content="{E(desc)}">'
                + (head or f'<meta property="og:image" content="{base}/static/img/brand/logo-square-512.jpg"><meta property="og:image:width" content="512"><meta property="og:image:height" content="512">'))
    body = ('<div id="admin"><main class="am"><p class="loading">Loading…</p></main></div>' if admin else
            f'''<div id="app"><p class="loading">Loading…</p></div>
<noscript><div class="wrap">{nos or f"<h1>{E(s.get('company'))}</h1>"}<p>Please turn on JavaScript to see our doors, or call <a href="tel:{E(s.get("phone", "").replace(" ", ""))}">{E(s.get("phone"))}</a>
or email <a href="mailto:{E(s.get("email"))}">{E(s.get("email"))}</a>.</p></div></noscript>''')
    v = f'?v={VER}' if VER else ''
    scripts = (f'<script src="{base}/static/js/config.js{v}"></script>' +
               (f'<script src="{base}/static/js/vendor/supabase.js{v}"></script><script src="{base}/static/js/admin.js{v}"></script>' if admin else f'<script src="{base}/static/js/app.js{v}"></script>'))
    # A first visit fetches the bundled catalogue while app.js downloads, and the Supabase connection opens early.
    hints = f'<link rel="preload" href="{base}/data/catalogue.json" as="fetch" crossorigin>' + (f'<link rel="preconnect" href="{sb}" crossorigin>' if sb else '')
    return f'''<!DOCTYPE html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">{robots}
<meta http-equiv="Content-Security-Policy" content="{csp(sb)}"><meta name="referrer" content="strict-origin-when-cross-origin">{app_meta}
<title>{E(title)}</title><meta name="description" content="{E(desc)}">
{'' if admin else f'<link rel="preload" href="{base}/static/fonts/big-shoulders-display-latin-900-normal.woff2" as="font" type="font/woff2" crossorigin>' + hints}<link rel="stylesheet" href="{base}/static/css/{css}{v}"><link rel="icon" href="{base}/static/img/favicon.svg" type="image/svg+xml"></head><body>
{body}
{scripts}</body></html>'''


# ---- Search engines: each address gets its own title, description, link preview, canonical address and structured
# data, so Google sees 560 different pages instead of one. The script still draws the page; this is what a crawler
# and a link preview read first. Nothing here is invented: it all comes from data/catalogue.json.
NOINDEX_ROUTES = {'quote', 'search', 'thanks', 'saved', 'account'}
STATIC = {
    'doors': ('Timber doors', 'Solid timber entrance and interior doors, made to order. Browse every range, then send us a quote list.'),
    'hardware': ('Door hardware', 'Door hardware: pull handles, lever sets, hinges and cavity slider kits to finish your doors.'),
    'mouldings': ('Timber mouldings', 'Timber mouldings and profiles: architraves, skirting and more, supplied from our Girraween warehouse.'),
    'timbers': ('Timber species', 'The timbers our doors are made in. Colours vary from board to board and with the finish, so ask to see a sample.'),
    'gallery': ('Our work', None),
    'about': ('About us', None),
    'delivery': ('Delivery', None),
    'terms': ('Terms & warranty', None),
    'contact': ('Contact us', 'Visit the warehouse in Girraween, call, or send us a message.'),
    'trade-account': ('Trade enquiries', None),
    'where-to-buy': ('Where to buy', 'Buy direct from our Girraween warehouse, or from our resellers.'),
}


def clip(t, n=158):
    t = ' '.join(str(t or '').split())
    if len(t) <= n: return t
    t = t[:n].rsplit(' ', 1)[0].rstrip(',.;:')
    return t + '…'


def first_para(t):
    return ' '.join(str(t or '').split('\n\n')[0].split())


def norm(x):
    import re
    return re.sub(r'[^a-z0-9]', '', re.sub(r'^rda\s+', '', str(x or '').lower()))


def code_tag(d):
    c, n = norm(d.get('code')), norm(d.get('name'))
    return d.get('code') if c and c not in n and n not in c else ''


def ld(obj):
    return '<script type="application/ld+json">' + json.dumps(obj, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/') + '</script>'


def business(s, site):
    import re
    a = s.get('address', '')
    m = re.match(r'\s*(.+?),\s*([A-Za-z .\'-]+?)\s+(NSW|VIC|QLD|SA|WA|TAS|ACT|NT)\s+(\d{4})\s*$', a)
    addr = {'@type': 'PostalAddress', 'streetAddress': m.group(1), 'addressLocality': m.group(2), 'addressRegion': m.group(3),
            'postalCode': m.group(4), 'addressCountry': 'AU'} if m else {'@type': 'PostalAddress', 'streetAddress': a, 'addressCountry': 'AU'}
    b = {'@context': 'https://schema.org', '@type': 'HomeAndConstructionBusiness', '@id': site + '/#business', 'name': s.get('short'),
         'legalName': s.get('company'), 'description': s.get('hero_text'), 'url': site + '/', 'telephone': s.get('phone'), 'email': s.get('email'),
         'logo': site + '/static/img/brand/logo-square-512.jpg', 'image': site + '/static/img/brand/logo-square-512.jpg', 'address': addr,
         'areaServed': {'@type': 'City', 'name': 'Sydney'}}
    if s.get('abn'): b['taxID'] = s['abn']
    return {k: v for k, v in b.items() if v}


def crumbs(site, items):
    return {'@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [
        {'@type': 'ListItem', 'position': i + 1, 'name': n, 'item': site + p} for i, (n, p) in enumerate(items)]}


def page_seo(base, origin, s, cat, route):
    """Returns (title, description, head tags, crawler text, indexable) for one address."""
    site = (origin.rstrip('/') + base) if origin else base
    short = s.get('short', 'Royal Doors Australia')
    url = site + '/' + (route + '/' if route else '')
    title, desc, extra, nos, index = short + ' | ' + s.get('tagline', ''), s.get('hero_text', ''), [], '', True
    image = None
    cats = {k['id']: k for k in cat['categories']}
    group = lambda k: k.get('group') if k.get('group') in ('hardware', 'timber') else 'doors'
    top = {'doors': ('Doors', '/doors/'), 'hardware': ('Hardware', '/hardware/'), 'timber': ('Timber', '/mouldings/')}
    link = lambda p, t: f'<a href="{base}{p}">{E(t)}</a>'
    if route == '':
        extra += [ld(business(s, site)), ld({'@context': 'https://schema.org', '@type': 'WebSite', 'name': short, 'url': site + '/',
                                             'publisher': {'@id': site + '/#business'}})]
        nos = f'<h1>{E(s.get("company"))}</h1><p>{E(desc)}</p><ul>' + ''.join(
            f'<li>{link("/doors/" + k["id"] + "/", k["name"])}</li>' for k in cat['categories']) + '</ul>'
    elif route.startswith('door/'):
        d = next((x for x in cat['doors'] if x['id'] == route[5:]), None)
        if not d: return title, desc, '', '', False
        k = cats.get(d.get('category')) or {}
        c = code_tag(d)
        title = d['name'] + (f' ({c})' if c else '') + (' · ' + k['name'] if k.get('name') else '') + ' | ' + short
        sz = [x for x in d.get('sizes') or [] if x]
        bits = [d.get('description', '')]
        if sz: bits.append(('Size ' if len(sz) == 1 else 'Sizes from ') + sz[0].replace(' × 40 mm', ' mm') + '.')
        bits.append(('Made to order' if group(k) == 'doors' else 'Supplied') + ' from Girraween, Sydney. Ask us for a quote.')
        desc = clip(' '.join(b for b in bits if b))
        index = not d.get('hidden')
        if d.get('photo') and os.path.exists(os.path.join(ROOT, d['photo'].lstrip('/'))): image = d['photo']
        g = group(k)
        prod = {'@context': 'https://schema.org', '@type': 'Product', 'name': d['name'], 'sku': d.get('code') or None,
                'description': d.get('description') or None, 'image': site + image if image else None, 'category': k.get('name'),
                'brand': {'@type': 'Brand', 'name': short}, 'url': url}
        props = [{'@type': 'PropertyValue', 'name': 'Size', 'value': x} for x in sz]
        if d.get('glass'): props.append({'@type': 'PropertyValue', 'name': 'Glass', 'value': d['glass']})
        if props: prod['additionalProperty'] = props
        extra += [ld({a: b for a, b in prod.items() if b}),
                  ld(crumbs(site, [('Home', '/'), (top[g][0], top[g][1])] + ([(k['name'], '/doors/' + k['id'] + '/')] if k else []) + [(d['name'], '/' + route + '/')]))]
        nos = (f'<h1>{E(d["name"])}{" (" + E(c) + ")" if c else ""}</h1><p>{E(d.get("description"))}</p>' +
               (f'<p>Sizes: {E(", ".join(sz))}</p>' if sz else '') + (f'<p>Range: {link("/doors/" + k["id"] + "/", k["name"])}</p>' if k else ''))
    elif route.startswith('doors/'):
        k = cats.get(route[6:])
        if not k: return title, desc, '', '', False
        ds = [d for d in cat['doors'] if d.get('category') == k['id'] and not d.get('hidden')]
        g = group(k)
        title = k['name'] + ' | ' + short
        n = len(ds); unit = {'doors': 'design', 'timber': 'profile'}.get(g, 'item')
        desc = clip(' '.join(x for x in [k.get('intro', ''), f'{n} {unit}{"" if n == 1 else "s"}.', 'From our Girraween warehouse, Sydney.'] if x))
        index = bool(ds)
        extra.append(ld(crumbs(site, [('Home', '/'), (top[g][0], top[g][1]), (k['name'], '/' + route + '/')])))
        extra.append(ld({'@context': 'https://schema.org', '@type': 'ItemList', 'name': k['name'], 'numberOfItems': n, 'itemListElement': [
            {'@type': 'ListItem', 'position': i + 1, 'url': site + '/door/' + d['id'] + '/', 'name': d['name']} for i, d in enumerate(ds)]}))
        nos = f'<h1>{E(k["name"])}</h1><p>{E(k.get("intro"))}</p><ul>' + ''.join(f'<li>{link("/door/" + d["id"] + "/", d["name"])}</li>' for d in ds) + '</ul>'
    elif route in NOINDEX_ROUTES:
        index = False
        title = {'quote': 'Quote list', 'search': 'Search', 'thanks': 'Thank you', 'saved': 'Saved', 'account': 'Your account'}[route] + ' | ' + short
    elif route in STATIC:
        t, d0 = STATIC[route]
        title = t + ' | ' + short
        src = {'about': s.get('about'), 'delivery': s.get('delivery'), 'terms': s.get('terms'), 'trade-account': s.get('trade'), 'gallery': s.get('gallery_intro')}.get(route)
        desc = clip(d0 or first_para(src) or desc)
        if route == 'contact': extra.append(ld(business(s, site)))
        nos = f'<h1>{E(t)}</h1><p>{E(desc)}</p>'
    img = (site + image) if image else site + '/static/img/brand/logo-square-512.jpg'
    tags = ''
    if origin: tags += f'<link rel="canonical" href="{E(url)}"><meta property="og:url" content="{E(url)}">'
    tags += f'<meta property="og:image" content="{E(img)}">' + ('' if image else '<meta property="og:image:width" content="512"><meta property="og:image:height" content="512">')
    tags += '<meta name="twitter:card" content="summary_large_image">' if image else ''
    return title, desc, tags + ''.join(extra), nos, index


def build(out, base='', noindex=False, origin=''):
    base = '/' + base.strip('/') if base.strip('/') else ''
    cat = json.load(open(os.path.join(ROOT, 'data', 'catalogue.json'), encoding='utf-8'))
    s = cat['settings']
    cfg_file = os.path.join(ROOT, 'supabase', 'config.json')
    cfg = json.load(open(cfg_file)) if os.path.exists(cfg_file) else {}
    if os.path.exists(out): shutil.rmtree(out)
    shutil.copytree(os.path.join(ROOT, 'static'), os.path.join(out, 'static'))
    js = os.path.join(out, 'static', 'js')
    for f in ('app.js', 'admin.js'): shutil.copy(os.path.join(ROOT, 'site', f), os.path.join(js, f))
    shutil.copytree(os.path.join(ROOT, 'site', 'vendor'), os.path.join(js, 'vendor'))
    for f in ('quote.js',):  # used only by the Python server version
        if os.path.exists(os.path.join(js, f)): os.remove(os.path.join(js, f))
    os.makedirs(os.path.join(out, 'data'))
    shutil.copy(os.path.join(ROOT, 'data', 'catalogue.json'), os.path.join(out, 'data', 'catalogue.json'))
    # The footage on disk (static/video), so the pages only ask for clips that exist: drop a file in and its slot uses it.
    vroot = os.path.join(ROOT, 'static', 'video')
    media = sorted(os.path.relpath(os.path.join(d, f), vroot).replace(os.sep, '/') for d, _, fs in os.walk(vroot) for f in fs
                   if f.endswith(('.mp4', '.webm', '.jpg')))
    with open(os.path.join(js, 'config.js'), 'w') as f:
        f.write('window.RDA_CONFIG=' + json.dumps({'base': base, 'supabaseUrl': cfg.get('url', ''), 'supabaseKey': cfg.get('anon_key', ''), 'vapidPublic': cfg.get('vapid_public', ''), 'media': media, 'accounts': cfg.get('accounts', {})}) + ';\n')
    sb = cfg.get('url', '')
    global VER
    h = hashlib.sha256()
    for f in (os.path.join(js, 'config.js'), os.path.join(js, 'app.js'), os.path.join(js, 'admin.js'), os.path.join(js, 'vendor', 'supabase.js'),
              os.path.join(out, 'static', 'css', 'site.css'), os.path.join(out, 'static', 'css', 'admin.css')):
        if os.path.exists(f): h.update(open(f, 'rb').read())
    VER = h.hexdigest()[:10]
    page = shell(base, s, noindex, f'{s.get("short", "Royal Doors Australia")} | {s.get("tagline", "")}', sb=sb)
    # Every page is the same small file; the script draws the right page for the address.
    routes = ['', 'doors', 'hardware', 'mouldings', 'timbers', 'gallery', 'about', 'delivery', 'terms', 'contact', 'trade-account', 'where-to-buy', 'quote', 'search', 'thanks', 'saved', 'account']
    routes += ['doors/' + k['id'] for k in cat['categories']] + ['door/' + d['id'] for d in cat['doors']]
    listed = []
    for r in routes:
        t, ds, hd, nos, ok = page_seo(base, origin, s, cat, r)
        d = os.path.join(out, r); os.makedirs(d, exist_ok=True)
        open(os.path.join(d, 'index.html'), 'w', encoding='utf-8').write(shell(base, s, noindex or not ok, t, sb=sb, desc=ds, head=hd, nos=nos))
        if ok: listed.append(r)
    if origin:  # the list of pages for Google Search Console, and (on a domain of its own) robots.txt pointing to it
        site = origin.rstrip('/') + base
        with open(os.path.join(out, 'sitemap.xml'), 'w', encoding='utf-8') as f:
            f.write('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
                    ''.join(f'<url><loc>{E(site + "/" + (r + "/" if r else ""))}</loc></url>\n' for r in listed) + '</urlset>\n')
        if not noindex and not base:
            open(os.path.join(out, 'robots.txt'), 'w').write(f'User-agent: *\nDisallow: /admin/\nSitemap: {site}/sitemap.xml\n')
    open(os.path.join(out, '404.html'), 'w', encoding='utf-8').write(page)  # doors added later still open
    os.makedirs(os.path.join(out, 'admin'))
    open(os.path.join(out, 'admin', 'index.html'), 'w', encoding='utf-8').write(shell(base, s, True, 'Website admin | Royal Doors Australia', admin=True, sb=sb))
    shutil.copy(os.path.join(ROOT, 'site', 'admin-sw.js'), os.path.join(out, 'admin', 'sw.js'))  # phone alerts (web push)
    with open(os.path.join(out, 'admin', 'manifest.webmanifest'), 'w') as f:  # "Add to Home Screen" opens the admin like an app
        json.dump({'name': 'RDA website admin', 'short_name': 'RDA admin', 'start_url': base + '/admin/', 'scope': base + '/admin/', 'display': 'standalone',
                   'background_color': '#f6f1e6', 'theme_color': '#141210',
                   'icons': [{'src': base + '/static/img/icon-192.png', 'sizes': '192x192', 'type': 'image/png'},
                             {'src': base + '/static/img/icon-512.png', 'sizes': '512x512', 'type': 'image/png'}]}, f, indent=1)
    open(os.path.join(out, '.nojekyll'), 'w').close()
    print(f'Indexable pages: {len(listed)} of {len(routes)}')
    print(f'Built {len(routes)} pages into {out} (Supabase: {"on" if cfg.get("url") else "off, using data/catalogue.json"})')


if __name__ == '__main__':
    a = sys.argv[1:]
    out = a[0] if a and not a[0].startswith('--') else 'site-build'
    build(out, a[a.index('--base') + 1] if '--base' in a else '', '--noindex' in a, a[a.index('--origin') + 1] if '--origin' in a else '')
