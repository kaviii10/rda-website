#!/usr/bin/env python3
"""Draw a flat catalogue picture of door hardware (500 x 650, white background) from a short JSON spec.

Usage:  python3 tools/hwgen.py spec.json out.jpg     |     python3 tools/hwgen.py --all specs.json OUTDIR

Specs ("finish": steel | chrome | black | brass | copper | marigold):
  Pull handle (shown upright, side view not needed):
    {"id": "...", "kind": "pull", "len": 800, "profile": "round|square|flat|oval|tapered", "thick": 1.0,
     "posts": "round|square|angled|plate|none", "wood": "none|middle|ends|full|bars", "finish": "steel"}
  Plate pull:
    {"id": "...", "kind": "plate", "shape": "round|half|square", "size": 220, "stone": false, "bar": true, "finish": "brass"}
  Lever set:
    {"id": "...", "kind": "lever", "rose": "round|square", "lever": "straight|curved|square|tapered",
     "function": "passage|privacy|entrance|dummy|combination|deadbolt", "finish": "black"}
  Hinge:   {"id": "...", "kind": "hinge", "w": 85, "h": 60, "type": "standard|lift-off|radius|non-mortice", "finish": "steel"}
  Cavity:  {"id": "...", "kind": "cavity", "type": "standard|flush-jamb|square-set|shadow-line|flush-pull"}
"""
import json, os, sys
from PIL import Image, ImageDraw, ImageFilter

S = 2
W, H = 500 * S, 650 * S
FIN = {'steel': ((238, 240, 243), (128, 134, 142)), 'chrome': ((252, 253, 255), (110, 118, 128)), 'black': ((78, 78, 80), (16, 16, 18)),
       'brass': ((240, 212, 140), (146, 106, 34)), 'copper': ((230, 158, 116), (132, 70, 40)), 'marigold': ((244, 196, 96), (170, 112, 20))}
WOOD = ((172, 104, 62), (112, 62, 34))


def grad_rect(d, box, c, horizontal=True):
    x1, y1, x2, y2 = [int(v) for v in box]
    n = (x2 - x1) if horizontal else (y2 - y1)
    for k in range(max(1, n)):
        f = k / max(1, n - 1); f = 0.5 - 0.5 * abs(2 * f - 0.35) if True else f
        col = tuple(int(c[1][j] + (c[0][j] - c[1][j]) * max(0, min(1, f * 1.6))) for j in range(3))
        if horizontal: d.line([(x1 + k, y1), (x1 + k, y2)], fill=col)
        else: d.line([(x1, y1 + k), (x2, y1 + k)], fill=col)


def shadow(img, box, r=10):
    m = Image.new('L', (W, H), 0); ImageDraw.Draw(m).rounded_rectangle([b + 8 * S for b in box], radius=r * S, fill=70)
    img.paste((0, 0, 0), (0, 0), m.filter(ImageFilter.GaussianBlur(10 * S)).point(lambda v: v // 3))


def pull(img, s):
    d = ImageDraw.Draw(img); c = FIN.get(s.get('finish', 'steel'), FIN['steel'])
    L = s.get('len', 600); Lp = int(min(540, 120 + L * 0.27) * S)  # longer handles drawn longer, capped to fit
    t = int(14 * S * s.get('thick', 1.0)); prof = s.get('profile', 'round')
    if prof == 'flat': t = int(t * 0.55)
    cx = W // 2 + 30 * S; top = (H - Lp) // 2; bot = top + Lp
    posts = s.get('posts', 'round'); pw = 30 * S
    for py in ([top + Lp // 8, bot - Lp // 8] if posts != 'none' else []):  # standoffs going to the door (to the left)
        if posts == 'plate':
            grad_rect(d, (cx - pw - 26 * S, py - 22 * S, cx - pw - 18 * S, py + 22 * S), c)
        box = (cx - pw - 18 * S, py - 6 * S, cx, py + 6 * S) if posts != 'square' else (cx - pw - 18 * S, py - 8 * S, cx, py + 8 * S)
        if posts == 'angled':
            d.polygon([(cx - pw - 18 * S, py + 14 * S), (cx - pw - 18 * S, py + 2 * S), (cx, py - 8 * S), (cx, py + 4 * S)], fill=c[1])
        else:
            grad_rect(d, box, c, horizontal=False)
    shadow(img, (cx - t, top, cx + t, bot), 6)
    d = ImageDraw.Draw(img)
    if prof == 'tapered':
        d.polygon([(cx - t // 2, top), (cx + t // 2, top), (cx + t, (top + bot) // 2), (cx + t // 2, bot), (cx - t // 2, bot), (cx - t, (top + bot) // 2)], fill=c[1])
        grad_rect(d, (cx - t // 2, top + 4 * S, cx + t // 2, bot - 4 * S), c)
    else:
        grad_rect(d, (cx - t, top, cx + t, bot), c)
        if prof in ('round', 'oval'):
            d.ellipse([cx - t, top - t // 2, cx + t, top + t // 2], fill=c[0]); d.ellipse([cx - t, bot - t // 2, cx + t, bot + t // 2], fill=c[1])
    w = s.get('wood', 'none')
    segs = {'middle': [(0.25, 0.75)], 'ends': [(0.02, 0.18), (0.82, 0.98)], 'full': [(0.02, 0.98)], 'bars': [(0.1, 0.9)]}.get(w, [])
    for a, b in segs:
        ya, yb = top + int(Lp * a), top + int(Lp * b)
        if w == 'bars':
            for k in range(-1, 2, 2): grad_rect(d, (cx + k * t // 2 - t // 4, ya, cx + k * t // 2 + t // 4, yb), WOOD)
        else:
            grad_rect(d, (cx - t - S, ya, cx + t + S, yb), WOOD)


def plate(img, s):
    d = ImageDraw.Draw(img); c = FIN.get(s.get('finish', 'brass'), FIN['brass'])
    size = int(min(300, 100 + s.get('size', 220) * 0.6) * S); cx, cy = W // 2, H // 2
    shape = s.get('shape', 'round'); box = (cx - size // 2, cy - size // 2, cx + size // 2, cy + size // 2)
    m = Image.new('L', (W, H), 0); md = ImageDraw.Draw(m)
    if shape == 'round': md.ellipse(box, fill=255)
    elif shape == 'half': hx = cx - size // 4; md.pieslice((hx - size // 2, box[1], hx + size // 2, box[3]), -90, 90, fill=255); box = (hx, box[1], hx + size // 2, box[3])
    else: md.rounded_rectangle(box, radius=10 * S, fill=255)
    sh = m.filter(ImageFilter.GaussianBlur(10 * S)).point(lambda v: v // 4); img.paste((0, 0, 0), (12 * S, 12 * S), sh)
    g = Image.new('RGB', (W, H)); grad_rect(ImageDraw.Draw(g), (0, 0, W, H), c); img.paste(g.crop((0, 0, W, H)), (0, 0), m)
    d = ImageDraw.Draw(img)
    if s.get('stone'):
        r = size // 4; d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(30, 30, 32)); d.ellipse([cx - r // 2, cy - r // 2, cx - r // 5, cy - r // 5], fill=(70, 70, 74))
    elif s.get('bar', True):
        bh = int(size * 0.55); grad_rect(d, (cx - 7 * S, cy - bh // 2, cx + 7 * S, cy + bh // 2), (c[1], c[0]))


def lever(img, s):
    d = ImageDraw.Draw(img); c = FIN.get(s.get('finish', 'black'), FIN['black'])
    cx, cy = W // 2 - 20 * S, H // 2 - 40 * S; r = 60 * S
    rbox = (cx - r, cy - r, cx + r, cy + r)
    shadow(img, rbox, 60 if s.get('rose', 'round') == 'round' else 8); d = ImageDraw.Draw(img)
    if s.get('rose', 'round') == 'round': d.ellipse(rbox, fill=c[0], outline=c[1], width=2 * S)
    else: d.rounded_rectangle(rbox, radius=6 * S, fill=c[0], outline=c[1], width=2 * S)
    fn = s.get('function', 'passage')
    if fn != 'deadbolt':
        lv = s.get('lever', 'straight'); L = 190 * S; th = 22 * S
        if lv == 'curved':
            d.polygon([(cx, cy - th // 2), (cx + L, cy - th // 2 + 18 * S), (cx + L, cy + th // 2 + 22 * S), (cx, cy + th // 2)], fill=c[1])
        elif lv == 'tapered':
            d.polygon([(cx, cy - th // 2), (cx + L, cy - th // 3), (cx + L, cy + th // 3), (cx, cy + th // 2)], fill=c[1])
        else:
            d.rounded_rectangle([cx, cy - th // 2, cx + L, cy + th // 2], radius=(4 if lv == 'square' else 10) * S, fill=c[1])
        d.ellipse([cx - 24 * S, cy - 24 * S, cx + 24 * S, cy + 24 * S], fill=c[1])
    else:
        d.rounded_rectangle([cx - 18 * S, cy - 40 * S, cx + 18 * S, cy + 40 * S], radius=8 * S, fill=c[1])
    by = cy + 190 * S  # second rose: key cylinder / privacy turn / nothing
    if fn in ('entrance', 'combination', 'deadbolt', 'privacy'):
        rb = (cx - 34 * S, by - 34 * S, cx + 34 * S, by + 34 * S)
        if s.get('rose', 'round') == 'round': d.ellipse(rb, fill=c[0], outline=c[1], width=2 * S)
        else: d.rounded_rectangle(rb, radius=4 * S, fill=c[0], outline=c[1], width=2 * S)
        if fn == 'privacy': d.rounded_rectangle([cx - 4 * S, by - 18 * S, cx + 4 * S, by + 18 * S], radius=3 * S, fill=c[1])
        else: d.ellipse([cx - 10 * S, by - 12 * S, cx + 10 * S, by + 8 * S], fill=c[1]); d.rectangle([cx - 4 * S, by, cx + 4 * S, by + 20 * S], fill=c[1])


def hinge(img, s):
    d = ImageDraw.Draw(img); c = FIN.get(s.get('finish', 'steel'), FIN['steel'])
    w = int(s.get('w', 100) * 2.6 * S); h = int(s.get('h', 75) * 2.4 * S); cx, cy = W // 2, H // 2
    radius = int(h * 0.2) if s.get('type') == 'radius' else 4 * S
    for side in (-1, 1):
        box = (cx, cy - w // 2, cx + side * h, cy + w // 2) if side > 0 else (cx - h, cy - w // 2, cx, cy + w // 2)
        shadow(img, box, 6); d = ImageDraw.Draw(img)
        d.rounded_rectangle(box, radius=radius, fill=c[0] if side < 0 else tuple(int(v * 0.93) for v in c[0]), outline=c[1], width=S)
        for k in (-1, 0, 1):
            hx = box[0] + h // 2 if side < 0 else box[0] + h // 2; hy = cy + k * w // 3
            d.ellipse([hx - 9 * S, hy - 9 * S, hx + 9 * S, hy + 9 * S], fill=c[1]); d.ellipse([hx - 4 * S, hy - 4 * S, hx + 4 * S, hy + 4 * S], fill=c[0])
    grad_rect(d, (cx - 10 * S, cy - w // 2 - 6 * S, cx + 10 * S, cy + w // 2 + 6 * S), c)
    for k in range(1, 5): d.line([(cx - 10 * S, cy - w // 2 + k * w // 5), (cx + 10 * S, cy - w // 2 + k * w // 5)], fill=c[1], width=S)
    if s.get('type') == 'lift-off': d.rectangle([cx - 12 * S, cy - 2 * S, cx + 12 * S, cy + 2 * S], fill=c[1])


def cavity(img, s):
    d = ImageDraw.Draw(img); cx = W // 2; top, bot = 110 * S, 560 * S; wl = 120 * S
    d.rectangle([60 * S, top - 20 * S, 440 * S, bot], fill=(236, 233, 228))  # wall
    t = s.get('type', 'standard')
    d.rectangle([wl, top, wl + 170 * S, bot], fill=(205, 140, 98))  # door sliding into the wall
    d.rectangle([wl, top, wl + 170 * S, bot], outline=(150, 98, 64), width=S)
    edge = (40, 40, 40) if t in ('shadow-line',) else (210, 206, 200)
    d.rectangle([wl + 170 * S, top - 6 * S, wl + 176 * S, bot], fill=edge)
    if t == 'standard':
        for x in (wl - 16 * S, wl + 176 * S): d.rectangle([x, top - 18 * S, x + 16 * S, bot], fill=(250, 250, 248), outline=(200, 196, 190))
    d.rectangle([wl + 150 * S, (top + bot) // 2 - 30 * S, wl + 160 * S, (top + bot) // 2 + 30 * S], fill=(90, 90, 92) if t == 'flush-pull' else (60, 60, 62))
    d.line([(60 * S, bot), (440 * S, bot)], fill=(160, 156, 150), width=3 * S)


def render(spec, out):
    img = Image.new('RGB', (W, H), (255, 255, 255))
    {'pull': pull, 'plate': plate, 'lever': lever, 'hinge': hinge, 'cavity': cavity}[spec.get('kind', 'pull')](img, spec)
    img.resize((W // S, H // S), Image.LANCZOS).save(out, quality=88)


if __name__ == '__main__':
    if sys.argv[1] == '--all':
        specs = json.load(open(sys.argv[2])); os.makedirs(sys.argv[3], exist_ok=True)
        for sp in specs: render(sp, os.path.join(sys.argv[3], sp['id'] + '.jpg'))
        print('rendered', len(specs))
    else:
        sp = json.load(open(sys.argv[1])); render(sp if isinstance(sp, dict) else sp[0], sys.argv[2])
