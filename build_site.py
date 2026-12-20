#!/usr/bin/env python3
"""Build the Supabase version of the website into a folder of plain files (for GitHub Pages or any static host).

  python3 build_site.py out/ --base /rda-website [--noindex]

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


def shell(base, s, noindex, title, admin=False, sb=''):
    robots = '<meta name="robots" content="noindex">' if noindex or admin else ''
    css = 'admin.css' if admin else 'site.css'
    app_meta = (f'<link rel="manifest" href="{base}/admin/manifest.webmanifest"><meta name="theme-color" content="#141210">'
                f'<meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="RDA admin">' if admin else '') + \
               (f'<link rel="apple-touch-icon" href="{base}/static/img/apple-touch-icon.png">' if admin else
                f'<link rel="apple-touch-icon" href="{base}/static/img/brand/apple-touch-icon.png"><meta name="theme-color" content="#141210">'
                f'<meta property="og:type" content="website"><meta property="og:title" content="{E(title)}"><meta property="og:description" content="{E(s.get("hero_text"))}">'
                f'<meta property="og:image" content="{base}/static/img/brand/logo-square-512.jpg"><meta property="og:image:width" content="512"><meta property="og:image:height" content="512">')
    body = ('<div id="admin"><main class="am"><p class="loading">Loading…</p></main></div>' if admin else
            f'''<div id="app"><p class="loading">Loading…</p></div>
<noscript><div class="wrap"><h1>{E(s.get("company"))}</h1><p>Please turn on JavaScript to see our doors, or call <a href="tel:{E(s.get("phone", "").replace(" ", ""))}">{E(s.get("phone"))}</a>
or email <a href="mailto:{E(s.get("email"))}">{E(s.get("email"))}</a>.</p></div></noscript>''')
    v = f'?v={VER}' if VER else ''
    scripts = (f'<script src="{base}/static/js/config.js{v}"></script>' +
               (f'<script src="{base}/static/js/vendor/supabase.js{v}"></script><script src="{base}/static/js/admin.js{v}"></script>' if admin else f'<script src="{base}/static/js/app.js{v}"></script>'))
    # A first visit fetches the bundled catalogue while app.js downloads, and the Supabase connection opens early.
    hints = f'<link rel="preload" href="{base}/data/catalogue.json" as="fetch" crossorigin>' + (f'<link rel="preconnect" href="{sb}" crossorigin>' if sb else '')
    return f'''<!DOCTYPE html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">{robots}
<meta http-equiv="Content-Security-Policy" content="{csp(sb)}"><meta name="referrer" content="strict-origin-when-cross-origin">{app_meta}
<title>{E(title)}</title><meta name="description" content="{E(s.get("hero_text"))}">
{'' if admin else f'<link rel="preload" href="{base}/static/fonts/big-shoulders-display-latin-900-normal.woff2" as="font" type="font/woff2" crossorigin>' + hints}<link rel="stylesheet" href="{base}/static/css/{css}{v}"><link rel="icon" href="{base}/static/img/favicon.svg" type="image/svg+xml"></head><body>
{body}
{scripts}</body></html>'''


def build(out, base='', noindex=False):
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
    for r in routes:
        d = os.path.join(out, r); os.makedirs(d, exist_ok=True)
        open(os.path.join(d, 'index.html'), 'w', encoding='utf-8').write(page)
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
    print(f'Built {len(routes)} pages into {out} (Supabase: {"on" if cfg.get("url") else "off, using data/catalogue.json"})')


if __name__ == '__main__':
    a = sys.argv[1:]
    out = a[0] if a and not a[0].startswith('--') else 'site-build'
    build(out, a[a.index('--base') + 1] if '--base' in a else '', '--noindex' in a)
