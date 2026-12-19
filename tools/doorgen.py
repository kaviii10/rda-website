#!/usr/bin/env python3
"""Draw a flat, straight-on catalogue picture of a door (500 x 650, white background) from a short JSON spec.

Usage:  python3 tools/doorgen.py spec.json out.jpg      (spec = one door object, or a list -> use --all DIR)
        python3 tools/doorgen.py --all data/door-specs.json static/img/doors

Door spec (all positions are fractions of the door: x from the left edge, y from the top, 0..1):
{
  "id": "rda-minto",                       # file name
  "finish": "timber" | "paint",            # paint = smooth solid colour
  "wood": "meranti" | "merbau" | "cedar" | "oak" | "walnut" | "maple" | "hemlock"  (timber only)
  "color": "#f2f1ec",                      # paint colour (paint only, optional)
  "size": "single" | "wide" | "narrow",    # wide = 1200 mm pivot-style slab, narrow = sidelight (optional)
  "frame": {"stile": 0.12, "top": 0.08, "bottom": 0.12, "mid": [0.5]},   # faint stile/rail joints (optional)
  "parts": [
    {"t": "glass", "x": .2, "y": .1, "w": .6, "h": .3, "style": "frosted|clear|tinted|reeded|leadlight|satin-lines"},
    {"t": "glass", "pts": [[.2,.1],[.8,.2],[.8,.3],[.2,.2]], "style": "frosted"},     # any polygon
    {"t": "panel", "x": .15, "y": .1, "w": .7, "h": .35, "style": "raised|flat|shaker"},
    {"t": "groove", "x1": .1, "y1": .2, "x2": .9, "y2": .2},                          # V-groove line
    {"t": "grooves", "dir": "h|v", "n": 8, "x": 0, "y": 0, "w": 1, "h": 1},            # evenly spaced grooves
    {"t": "slats", "dir": "h|v", "n": 12, "x": .1, "y": .05, "w": .8, "h": .9},          # slats with dark gaps
    {"t": "inlay", "x": .45, "y": .1, "w": .02, "h": .8, "color": "#222"},              # flat strip (metal/black)
    {"t": "arch", "x": .2, "y": .1, "w": .6, "h": .35, "style": "frosted"},             # glass with a round top
    {"t": "brace", "pts": [[.1,.1],[.9,.9]], "w": .09}                                  # diagonal board (barn Z / X brace)
  ],
  "track": true,                           # barn door: draws the sliding track and hangers above (optional)
  "handle": {"type": "pull|lever|knob|none", "side": "left|right", "len": 0.4, "y": 0.5, "finish": "steel|black|brass|timber"}
}
"""
import json, math, os, sys, zlib
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

S = 2                      # supersampling
W, H = 500 * S, 650 * S
WOODS = {  # base colour, grain strength
    'meranti': ((201, 138, 96), 1.0), 'merbau': ((138, 76, 44), 1.1), 'cedar': ((176, 108, 66), 1.2),
    'oak': ((196, 160, 112), 1.0), 'walnut': ((104, 72, 52), 1.0), 'maple': ((222, 190, 146), .8),
    'hemlock': ((214, 176, 128), .9), 'alder': ((190, 130, 90), 1.0), 'nyatoh': ((168, 102, 70), 1.0),
}
FIN = {'steel': ((235, 237, 240), (150, 155, 162)), 'chrome': ((250, 252, 255), (140, 146, 156)), 'black': ((70, 70, 72), (18, 18, 20)),
       'brass': ((236, 206, 130), (150, 112, 40)), 'copper': ((226, 150, 110), (140, 76, 44)), 'timber': ((176, 108, 66), (110, 60, 32))}


def rng_noise(n, scale, seed):
    r = np.random.default_rng(seed)
    pts = r.standard_normal(n // scale + 3)
    x = np.arange(n) / scale
    i = x.astype(int); f = x - i; f = f * f * (3 - 2 * f)
    return pts[i] * (1 - f) + pts[i + 1] * f


def wood(w, h, base, k, seed, vertical=True):
    """Straight-grain veneer, mostly vertical lines with gentle waviness."""
    if not vertical:
        return wood(h, w, base, k, seed, True).transpose(Image.Transpose.ROTATE_90)
    xs = np.arange(w)[None, :].astype(float); ys = np.arange(h)[:, None].astype(float)
    wav = rng_noise(h, 90 * S, seed)[:, None] * 6 * S + rng_noise(h, 23 * S, seed + 1)[:, None] * 1.5 * S
    lines = np.sin((xs + wav) * (2 * math.pi / (5.5 * S)) + rng_noise(w, 9 * S, seed + 2)[None, :] * 2.2)
    bands = rng_noise(w, 26 * S, seed + 3)[None, :]
    fine = rng_noise(w, 2 * S, seed + 4)[None, :]
    v = 1 + k * (0.035 * lines + 0.07 * bands + 0.03 * fine)
    arr = np.clip(np.array(base)[None, None, :] * v[..., None], 0, 255).astype(np.uint8)
    return Image.fromarray(np.broadcast_to(arr, (h, w, 3)).copy())


def paint(w, h, color):
    c = np.array(color, float)
    g = np.linspace(1.015, 0.985, h)[:, None, None]
    return Image.fromarray(np.clip(np.broadcast_to(c, (h, w, 3)) * g, 0, 255).astype(np.uint8))


def hexrgb(s, default=(242, 241, 236)):
    try:
        s = s.lstrip('#'); return tuple(int(s[i:i + 2], 16) for i in (0, 2, 4))
    except Exception:
        return default


def shade(c, f):
    return tuple(max(0, min(255, int(v * f))) for v in c)


def glass_tex(w, h, style, seed):
    w, h = max(1, w), max(1, h)
    ys = np.linspace(0, 1, h)[:, None]; xs = np.linspace(0, 1, w)[None, :]
    if style == 'clear':
        base = np.array([150, 170, 182], float); v = 0.85 + 0.25 * ys + 0.12 * np.clip(np.sin((xs * 1.2 - ys) * 6), 0, 1)
    elif style == 'tinted':
        base = np.array([88, 96, 104], float); v = 0.8 + 0.3 * ys + 0.1 * np.clip(np.sin((xs - ys) * 5), 0, 1)
    elif style == 'reeded':
        base = np.array([222, 228, 232], float); v = 0.92 + 0.06 * np.sin(xs * w / (3.0 * S) * 2 * math.pi) + 0.03 * ys
    elif style == 'satin-lines':
        base = np.array([236, 240, 242], float); v = 0.97 + 0.03 * (np.sin(ys * h / (6 * S) * 2 * math.pi) > 0.6)
    else:  # frosted / leadlight / satin
        base = np.array([236, 240, 243], float)
        band = np.exp(-((xs - 0.5) ** 2) / 0.02) * 0.07
        v = 1.0 - band + 0.015 * np.sin(ys * 9 + seed)
    arr = np.clip(base[None, None, :] * v[..., None], 0, 255).astype(np.uint8)
    img = Image.fromarray(np.broadcast_to(arr, (h, w, 3)).copy())
    if style == 'leadlight':
        d = ImageDraw.Draw(img); step = max(18 * S, w // 4)
        for i in range(-h, w + h, step):
            d.line([(i, 0), (i + h, h)], fill=(120, 120, 118), width=S); d.line([(i, h), (i + h, 0)], fill=(120, 120, 118), width=S)
    return img


class Door:
    def __init__(self, spec):
        self.s = spec
        wide = spec.get('size') == 'wide'
        self.dw = int((300 if wide else 112 if spec.get('size') == 'narrow' else 212) * S); self.dh = int(505 * S)
        self.x0 = (W - self.dw) // 2; self.y0 = (H - self.dh) // 2 + 4 * S
        self.seed = zlib.crc32(spec.get('id', 'x').encode()) % 10000
        if spec.get('track'): self.dh = int(470 * S); self.y0 = (H - self.dh) // 2 + 26 * S

    def X(self, f): return self.x0 + int(round(f * self.dw))
    def Y(self, f): return self.y0 + int(round(f * self.dh))

    def surface(self, w, h, vertical=True, seed=0):
        s = self.s
        if s.get('finish') == 'paint':
            return paint(w, h, hexrgb(s.get('color', '#f2f1ec')))
        base, k = WOODS.get(s.get('wood', 'meranti'), WOODS['meranti'])
        return wood(w, h, base, k, self.seed + seed, vertical)

    def base_color(self):
        s = self.s
        return hexrgb(s.get('color', '#f2f1ec')) if s.get('finish') == 'paint' else WOODS.get(s.get('wood', 'meranti'), WOODS['meranti'])[0]

    def render(self):
        img = Image.new('RGB', (W, H), (255, 255, 255))
        d = ImageDraw.Draw(img)
        # soft floor shadow
        sh = Image.new('L', (W, H), 0); ImageDraw.Draw(sh).rectangle([self.x0 + 6 * S, self.y0 + 6 * S, self.x0 + self.dw + 6 * S, self.y0 + self.dh + 4 * S], fill=40)
        img.paste((0, 0, 0), (0, 0), sh.filter(ImageFilter.GaussianBlur(8 * S)).point(lambda v: v // 3))
        img.paste(self.surface(self.dw, self.dh), (self.x0, self.y0))
        d = ImageDraw.Draw(img)
        fr = self.s.get('frame')
        if fr and self.s.get('finish') != 'paint':  # rails: horizontal grain between the stiles
            st = fr.get('stile', 0.12)
            for (a, b) in [(0, fr.get('top', 0.08)), (1 - fr.get('bottom', 0.12), 1)] + [(m - 0.03, m + 0.03) for m in fr.get('mid', [])]:
                x1, x2, y1, y2 = self.X(st), self.X(1 - st), self.Y(a), self.Y(b)
                if x2 > x1 and y2 > y1:
                    img.paste(self.surface(x2 - x1, y2 - y1, vertical=False, seed=int(a * 100) + 7), (x1, y1))
        d = ImageDraw.Draw(img)
        if fr:
            st = fr.get('stile', 0.12); line = shade(self.base_color(), 0.86)
            for xx in (st, 1 - st):
                d.line([(self.X(xx), self.Y(0)), (self.X(xx), self.Y(1))], fill=line, width=S)
            for yy in [fr.get('top', 0.08), 1 - fr.get('bottom', 0.12)] + [m + e for m in fr.get('mid', []) for e in (-0.03, 0.03)]:
                d.line([(self.X(st), self.Y(yy)), (self.X(1 - st), self.Y(yy))], fill=line, width=S)
        for i, p in enumerate(self.s.get('parts', [])):
            getattr(self, 'p_' + p.get('t', 'x').replace('-', '_'), lambda *a: None)(img, p, i)
        self.handle(img)
        if self.s.get('track'):  # barn door: flat black rail above, two strap hangers with wheels
            d = ImageDraw.Draw(img); ty = self.y0 - 34 * S; tx1, tx2 = self.x0 - int(self.dw * 0.55), self.x0 + self.dw + int(self.dw * 0.25)
            d.rounded_rectangle([tx1, ty, tx2, ty + 10 * S], radius=3 * S, fill=(34, 34, 36))
            for f in (0.15, 0.85):
                hx = self.X(f); d.ellipse([hx - 13 * S, ty - 8 * S, hx + 13 * S, ty + 18 * S], fill=(46, 46, 48), outline=(20, 20, 22), width=S)
                d.rectangle([hx - 5 * S, ty + 4 * S, hx + 5 * S, self.y0 + 40 * S], fill=(30, 30, 32))
                d.ellipse([hx - 3 * S, self.y0 + 26 * S, hx + 3 * S, self.y0 + 32 * S], fill=(90, 90, 92))
            for x in (tx1 + 8 * S, tx2 - 8 * S): d.ellipse([x - 4 * S, ty + 1 * S, x + 4 * S, ty + 9 * S], fill=(80, 80, 82))
        # door edge
        ImageDraw.Draw(img).rectangle([self.x0, self.y0, self.x0 + self.dw - 1, self.y0 + self.dh - 1], outline=shade(self.base_color(), 0.72), width=S)
        return img.resize((W // S, H // S), Image.LANCZOS)

    def p_brace(self, img, p, i):
        (ax, ay), (bx, by) = p.get('pts', [[0, 0], [1, 1]]); w = p.get('w', 0.09) * self.dw / 2
        x1, y1, x2, y2 = self.X(ax), self.Y(ay), self.X(bx), self.Y(by)
        L = max(1.0, math.hypot(x2 - x1, y2 - y1)); nx, ny = -(y2 - y1) / L * w, (x2 - x1) / L * w
        poly = [(x1 + nx, y1 + ny), (x2 + nx, y2 + ny), (x2 - nx, y2 - ny), (x1 - nx, y1 - ny)]
        m = Image.new('L', (W, H), 0); ImageDraw.Draw(m).polygon(poly, fill=255)
        m = Image.composite(m, Image.new('L', (W, H), 0), Image.new('L', (W, H), 0).point(lambda v: 0)) if False else m
        clip = Image.new('L', (W, H), 0); ImageDraw.Draw(clip).rectangle([self.x0, self.y0, self.x0 + self.dw - 1, self.y0 + self.dh - 1], fill=255)
        from PIL import ImageChops
        m = ImageChops.multiply(m, clip)
        img.paste(self.surface(W, H, vertical=False, seed=31 + i), (0, 0), m)
        d = ImageDraw.Draw(img); edge = shade(self.base_color(), 0.7)
        d.line([poly[0], poly[1]], fill=edge, width=2 * S); d.line([poly[2], poly[3]], fill=shade(self.base_color(), 0.84), width=S)

    def box(self, p):
        return self.X(p.get('x', 0)), self.Y(p.get('y', 0)), self.X(p.get('x', 0) + p.get('w', 0)), self.Y(p.get('y', 0) + p.get('h', 0))

    def bevel(self, d, x1, y1, x2, y2, inset, dark, light, width=2):
        for k in range(width * S):
            d.line([(x1 + k, y1 + k), (x2 - k, y1 + k)], fill=dark if inset else light)
            d.line([(x1 + k, y1 + k), (x1 + k, y2 - k)], fill=dark if inset else light)
            d.line([(x1 + k, y2 - k), (x2 - k, y2 - k)], fill=light if inset else dark)
            d.line([(x2 - k, y1 + k), (x2 - k, y2 - k)], fill=light if inset else dark)

    def p_glass(self, img, p, i):
        style = p.get('style', 'frosted')
        if 'pts' in p:
            pts = [(self.X(a), self.Y(b)) for a, b in p['pts']]
            xs, ys = [q[0] for q in pts], [q[1] for q in pts]
            x1, y1, x2, y2 = min(xs), min(ys), max(xs), max(ys)
            m = Image.new('L', (W, H), 0); ImageDraw.Draw(m).polygon(pts, fill=255)
            g = Image.new('RGB', (W, H)); g.paste(glass_tex(x2 - x1, y2 - y1, style, i), (x1, y1))
            img.paste(g, (0, 0), m)
            ImageDraw.Draw(img).polygon(pts, outline=shade(self.base_color(), 0.6), width=S)
            return
        x1, y1, x2, y2 = self.box(p)
        img.paste(glass_tex(x2 - x1, y2 - y1, style, i), (x1, y1))
        self.bevel(ImageDraw.Draw(img), x1 - S, y1 - S, x2 + S, y2 + S, True, shade(self.base_color(), 0.62), shade(self.base_color(), 1.12), 1)

    def p_arch(self, img, p, i):
        x1, y1, x2, y2 = self.box(p); r = (x2 - x1) // 2
        m = Image.new('L', (W, H), 0); md = ImageDraw.Draw(m)
        md.ellipse([x1, y1, x2, y1 + 2 * r], fill=255); md.rectangle([x1, y1 + r, x2, y2], fill=255)
        g = Image.new('RGB', (W, H)); g.paste(glass_tex(x2 - x1, y2 - y1, p.get('style', 'frosted'), i), (x1, y1))
        img.paste(g, (0, 0), m)
        edge = m.filter(ImageFilter.FIND_EDGES)
        img.paste(shade(self.base_color(), 0.6), (0, 0), edge)

    def p_panel(self, img, p, i):
        x1, y1, x2, y2 = self.box(p); d = ImageDraw.Draw(img); c = self.base_color(); style = p.get('style', 'raised')
        if style == 'flat':
            self.bevel(d, x1, y1, x2, y2, True, shade(c, 0.8), shade(c, 1.08), 1)
        elif style == 'shaker':
            self.bevel(d, x1, y1, x2, y2, True, shade(c, 0.7), shade(c, 1.1), 3)
        else:  # raised: sloped margin
            m = int(min(x2 - x1, y2 - y1) * 0.12)
            self.bevel(d, x1, y1, x2, y2, True, shade(c, 0.78), shade(c, 1.1), 1)
            d.polygon([(x1, y1), (x2, y1), (x2 - m, y1 + m), (x1 + m, y1 + m)], fill=shade(c, 1.06))
            d.polygon([(x1, y1), (x1 + m, y1 + m), (x1 + m, y2 - m), (x1, y2)], fill=shade(c, 1.0))
            d.polygon([(x2, y1), (x2, y2), (x2 - m, y2 - m), (x2 - m, y1 + m)], fill=shade(c, 0.9))
            d.polygon([(x1, y2), (x2, y2), (x2 - m, y2 - m), (x1 + m, y2 - m)], fill=shade(c, 0.86))
            d.rectangle([x1 + m, y1 + m, x2 - m, y2 - m], outline=shade(c, 0.82), width=S)

    def p_groove(self, img, p, i):
        d = ImageDraw.Draw(img); c = self.base_color()
        a = (self.X(p['x1']), self.Y(p['y1'])); b = (self.X(p['x2']), self.Y(p['y2']))
        d.line([a, b], fill=shade(c, 0.6), width=2 * S)
        off = (S, S) if abs(b[0] - a[0]) > abs(b[1] - a[1]) else (S, 0)
        d.line([(a[0] + off[0] * 0, a[1] + off[1] + S), (b[0], b[1] + off[1] + S)] if off[1] else [(a[0] + 2 * S, a[1]), (b[0] + 2 * S, b[1])], fill=shade(c, 1.1), width=S)

    def p_grooves(self, img, p, i):
        n = int(p.get('n', 5)); x, y, w, h = p.get('x', 0), p.get('y', 0), p.get('w', 1), p.get('h', 1)
        for k in range(1, n + 1):
            f = k / (n + 1)
            if p.get('dir', 'h') == 'h': self.p_groove(img, {'x1': x, 'y1': y + h * f, 'x2': x + w, 'y2': y + h * f}, i)
            else: self.p_groove(img, {'x1': x + w * f, 'y1': y, 'x2': x + w * f, 'y2': y + h}, i)

    def p_slats(self, img, p, i):
        x1, y1, x2, y2 = self.box(p); n = max(2, int(p.get('n', 10))); d = ImageDraw.Draw(img); c = self.base_color()
        d.rectangle([x1, y1, x2, y2], fill=shade(c, 0.45))
        hor = p.get('dir', 'h') == 'h'; L = (y2 - y1) if hor else (x2 - x1); gap = max(2 * S, int(L / n * 0.16))
        for k in range(n):
            a = int(L * k / n) + gap // 2; b = int(L * (k + 1) / n) - gap // 2
            if hor:
                img.paste(self.surface(x2 - x1, b - a, vertical=False, seed=k * 13 + i), (x1, y1 + a))
                ImageDraw.Draw(img).line([(x1, y1 + b), (x2, y1 + b)], fill=shade(c, 0.75), width=S)
            else:
                img.paste(self.surface(b - a, y2 - y1, seed=k * 13 + i), (x1 + a, y1))

    def p_inlay(self, img, p, i):
        x1, y1, x2, y2 = self.box(p); ImageDraw.Draw(img).rectangle([x1, y1, x2, y2], fill=hexrgb(p.get('color', '#2a2a2a')))

    def handle(self, img):
        hd = self.s.get('handle') or {}
        t = hd.get('type', 'none')
        if t == 'none': return
        d = ImageDraw.Draw(img); fin = FIN.get(hd.get('finish', 'steel'), FIN['steel'])
        side = hd.get('side', 'right'); xf = 0.88 if side == 'right' else 0.12
        cx, cy = self.X(xf), self.Y(hd.get('y', 0.5))
        if t == 'pull':
            L = int(self.dh * hd.get('len', 0.4)); tw = 5 * S
            top, bot = cy - L // 2, cy + L // 2
            d.rectangle([cx - tw + 3 * S, top + 2 * S, cx + tw + 3 * S, bot + 2 * S], fill=shade(self.base_color(), 0.7))
            for k in range(-tw, tw + 1):
                f = (k + tw) / (2 * tw); col = tuple(int(fin[0][j] * (1 - f) + fin[1][j] * f) for j in range(3))
                d.line([(cx + k, top), (cx + k, bot)], fill=col)
            if hd.get('finish') == 'timber':
                d.rectangle([cx - tw, top + L // 5, cx + tw, bot - L // 5], fill=WOODS['cedar'][0])
        elif t in ('lever', 'knob'):
            r = 9 * S
            d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=fin[0], outline=fin[1], width=S)
            if t == 'lever':
                dx = -1 if side == 'right' else 1
                lx1, lx2 = sorted([cx, cx + dx * 34 * S])
                d.rounded_rectangle([lx1, cy - 3 * S, lx2, cy + 3 * S], radius=3 * S, fill=fin[0], outline=fin[1])
            d.ellipse([cx - 3 * S, cy + 16 * S, cx + 3 * S, cy + 22 * S], fill=fin[1])


def render(spec, out):
    Door(spec).render().save(out, quality=88)


if __name__ == '__main__':
    if sys.argv[1] == '--all':
        specs = json.load(open(sys.argv[2])); os.makedirs(sys.argv[3], exist_ok=True)
        for sp in specs: render(sp, os.path.join(sys.argv[3], sp['id'] + '.jpg'))
        print('rendered', len(specs))
    else:
        sp = json.load(open(sys.argv[1])); render(sp if isinstance(sp, dict) else sp[0], sys.argv[2])
