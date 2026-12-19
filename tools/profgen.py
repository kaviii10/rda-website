#!/usr/bin/env python3
"""Draw a catalogue picture of a timber moulding (architrave or skirting): the cut end, in timber,
with a length of the board behind it and the size marked. 500 x 650, white background.

Usage:  python3 tools/profgen.py spec.json out.jpg     |     python3 tools/profgen.py --all specs.json OUTDIR

Spec: {"id": "...", "profile": "half-splayed|colonial|3-step|bullnose|bevelled|shadow-line|pencil-round|square|lambs-tongue|ogee",
       "w": 67, "t": 18, "timber": "pine|primed|meranti|oak|merbau"}
      or "profile": "custom" with "hts": [...] = face height (0..1 of t) sampled from the shaped edge to the back edge,
      or "profile": "rosette|pyramid" for a square corner block (w = block size)
"""
import json, math, os, sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont

S = 2
W, H = 500 * S, 650 * S
TIMBER = {'pine': ((236, 206, 160), (204, 164, 112)), 'primed': ((246, 245, 241), (214, 212, 206)), 'meranti': ((196, 120, 84), (150, 82, 52)),
          'oak': ((222, 186, 138), (184, 142, 94)), 'merbau': ((150, 82, 52), (104, 52, 30))}


def top(profile, x, t, hts=None, w=1.0):
    """Height of the face (mm) at x mm across the board (x=0 is the thin, rounded or shaped edge)."""
    if profile == 'custom' and hts:
        f = max(0.0, min(1.0, x / w)) * (len(hts) - 1); i = int(f); j = min(i + 1, len(hts) - 1)
        return t * max(0.06, hts[i] + (hts[j] - hts[i]) * (f - i))
    if profile == 'half-splayed': return t * (0.42 + 0.58 * min(1, x / 28.0))
    if profile == 'bevelled': return t * (0.35 + 0.65 * min(1, x / 9.0))
    if profile == 'bullnose': return t if x >= t else math.sqrt(max(0, t * t - (t - x) ** 2))
    if profile == 'pencil-round':
        r = 3.0; return t if x >= r else (t - r) + math.sqrt(max(0, r * r - (r - x) ** 2))
    if profile == '3-step': return t * (0.45 if x < 9 else 0.7 if x < 18 else 1.0)
    if profile == 'colonial':
        if x >= 34: return t
        a = x / 34.0
        return t * (0.4 + 0.6 * a + 0.09 * math.sin(a * math.pi * 3) * (1 - a))
    if profile in ('lambs-tongue', 'ogee'):
        if x >= 22: return t
        a = x / 22.0
        return t * (0.45 + 0.55 * (3 * a * a - 2 * a ** 3) + (0.06 * math.sin(a * math.pi * 2) if profile == 'ogee' else 0))
    return t


def font(px):
    for f in ('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', '/usr/share/fonts/dejavu/DejaVuSans.ttf'):
        if os.path.exists(f): return ImageFont.truetype(f, px)
    return ImageFont.load_default()


def block(s, out):
    img = Image.new('RGB', (W, H), 'white'); d = ImageDraw.Draw(img)
    hi, lo = TIMBER.get(s.get('timber', 'primed'), TIMBER['primed']); n = 300 * S; x0, y0 = (W - n) // 2 - 20 * S, (H - n) // 2
    dep = 36 * S
    m = Image.new('L', (W, H), 0); ImageDraw.Draw(m).rectangle([x0, y0, x0 + n + dep, y0 + n + dep], fill=255)
    img.paste((0, 0, 0), (8 * S, 10 * S), m.filter(ImageFilter.GaussianBlur(10 * S)).point(lambda v: v // 6)); d = ImageDraw.Draw(img)
    d.polygon([(x0 + n, y0), (x0 + n + dep, y0 + dep), (x0 + n + dep, y0 + n + dep), (x0 + n, y0 + n)], fill=tuple(int(v * 0.8) for v in lo))
    d.polygon([(x0, y0 + n), (x0 + n, y0 + n), (x0 + n + dep, y0 + n + dep), (x0 + dep, y0 + n + dep)], fill=tuple(int(v * 0.72) for v in lo))
    d.rectangle([x0, y0, x0 + n, y0 + n], fill=hi, outline=tuple(int(v * 0.8) for v in lo), width=S)
    c = (x0 + n // 2, y0 + n // 2)
    if s.get('profile') == 'pyramid':
        b = 34 * S; q = [(x0 + b, y0 + b), (x0 + n - b, y0 + b), (x0 + n - b, y0 + n - b), (x0 + b, y0 + n - b)]
        shades = [1.0, 0.84, 0.74, 0.92]
        for i in range(4): d.polygon([q[i], q[(i + 1) % 4], c], fill=tuple(int(lo[j] + (hi[j] - lo[j]) * shades[i]) for j in range(3)))
        d.rectangle([x0 + b, y0 + b, x0 + n - b, y0 + n - b], outline=tuple(int(v * 0.8) for v in lo), width=S)
    else:
        for r, f in ((118, 0.9), (100, 1.0), (78, 0.82), (60, 0.96), (34, 0.86), (18, 1.0)):
            r = r * S; d.ellipse([c[0] - r, c[1] - r, c[0] + r, c[1] + r], fill=tuple(int(lo[j] + (hi[j] - lo[j]) * f) for j in range(3)), outline=tuple(int(v * 0.78) for v in lo), width=S)
    img.resize((W // S, H // S), Image.LANCZOS).save(out, quality=88)


def render(s, out):
    if s.get('profile') in ('rosette', 'pyramid'): return block(s, out)
    img = Image.new('RGB', (W, H), 'white'); d = ImageDraw.Draw(img)
    w, t = float(s.get('w', 67)), float(s.get('t', 18)); prof = s.get('profile', 'square')
    hi, lo = TIMBER.get(s.get('timber', 'pine'), TIMBER['pine'])
    k = min(3.2, 320.0 / max(w, 1)) * S  # px per mm: up to 146 mm at one scale, so narrower boards look narrower; wider ones shrink to fit
    cx = W // 2 - 30 * S; bx = int(cx - w * k / 2); by = int(H * 0.64)
    hts = s.get('hts'); pts = [(bx + x * k / 2, by - top(prof, x / 2, t, hts, w) * k) for x in range(0, int(w * 2) + 1)]
    poly = [(bx, by)] + pts + [(bx + w * k, by)]
    # the length of board running back, drawn as a skewed face above the cut end
    dx, dy = 110 * S, -210 * S
    face = [(x, y) for x, y in pts] + [(x + dx, y + dy) for x, y in reversed(pts)]
    m = Image.new('L', (W, H), 0); ImageDraw.Draw(m).polygon(poly + [(bx + w * k + dx, by + dy), (bx + dx, by + dy)], fill=255)
    img.paste((0, 0, 0), (6 * S, 10 * S), m.filter(ImageFilter.GaussianBlur(9 * S)).point(lambda v: v // 5))
    d = ImageDraw.Draw(img)
    for i in range(len(pts) - 1):  # face strips, lit from the top left
        (x1, y1), (x2, y2) = pts[i], pts[i + 1]
        slope = (y2 - y1) / max(0.01, x2 - x1)
        f = max(0.0, min(1.0, 0.72 - slope * 0.9))
        col = tuple(int(lo[j] + (hi[j] - lo[j]) * f) for j in range(3))
        d.polygon([(x1, y1), (x2, y2), (x2 + dx, y2 + dy), (x1 + dx, y1 + dy)], fill=col)
    d.polygon([(bx + w * k, by), (bx + w * k + dx, by + dy), pts[-1][0] + dx, pts[-1][1] + dy, pts[-1]], fill=tuple(int(v * 0.86) for v in lo))
    if prof == 'shadow-line':  # three fine grooves along the face
        for g in (0.25, 0.5, 0.75):
            x = bx + w * k * g
            d.line([(x, by - t * k), (x + dx, by - t * k + dy)], fill=tuple(int(v * 0.6) for v in lo), width=2 * S)
    # the cut end: end grain, slightly darker, with growth rings
    d.polygon(poly, fill=tuple(int(v * 0.9) for v in lo), outline=tuple(int(v * 0.7) for v in lo))
    rm = Image.new('L', (W, H), 0); ImageDraw.Draw(rm).polygon(poly, fill=255)
    rings = Image.new('RGB', (W, H), (0, 0, 0)); rd = ImageDraw.Draw(rings)
    for r in range(8 * S, int(w * k), 9 * S): rd.ellipse([bx + w * k * 0.3 - r, by + 40 * S - r, bx + w * k * 0.3 + r, by + 40 * S + r], outline=(40, 40, 40), width=S)
    img.paste(Image.blend(img, Image.new('RGB', (W, H), tuple(int(v * 0.78) for v in lo)), 0.5), (0, 0), Image.composite(rm, Image.new('L', (W, H), 0), rings.convert('L').point(lambda v: 255 if v > 10 else 0)))
    if prof == 'shadow-line':
        for g in (0.25, 0.5, 0.75):
            x = bx + w * k * g; d.rectangle([x - 1.5 * S, by - t * k, x + 1.5 * S, by - t * k + 2.5 * S], fill='white')
    # size marks
    ink = (110, 110, 110); f = font(15 * S); yy = by + 26 * S
    d.line([(bx, yy), (bx + w * k, yy)], fill=ink, width=S)
    for x in (bx, bx + w * k): d.line([(x, yy - 6 * S), (x, yy + 6 * S)], fill=ink, width=S)
    lab = '%d mm' % w; tw = d.textlength(lab, font=f); d.text((cx - tw / 2, yy + 8 * S), lab, fill=ink, font=f)
    xx = bx - 18 * S
    d.line([(xx, by), (xx, by - t * k)], fill=ink, width=S)
    for y in (by, by - t * k): d.line([(xx - 6 * S, y), (xx + 6 * S, y)], fill=ink, width=S)
    lab = '%d' % t; tw = d.textlength(lab, font=f); d.text((xx - tw - 8 * S, by - t * k / 2 - 9 * S), lab, fill=ink, font=f)
    img.resize((W // S, H // S), Image.LANCZOS).save(out, quality=88)


if __name__ == '__main__':
    if sys.argv[1] == '--all':
        specs = json.load(open(sys.argv[2])); os.makedirs(sys.argv[3], exist_ok=True)
        for sp in specs: render(sp, os.path.join(sys.argv[3], sp['id'] + '.jpg'))
        print('rendered', len(specs))
    else:
        sp = json.load(open(sys.argv[1])); render(sp if isinstance(sp, dict) else sp[0], sys.argv[2])
