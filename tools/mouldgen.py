#!/usr/bin/env python3
"""Catalogue pictures of timber mouldings: the cut end facing you, the board running back to the upper right,
on a black backdrop. Primed (white face, timber end) or raw (timber all over). 500 x 650.

Usage:  python3 tools/mouldgen.py --all tools/specs/mouldings.json static/img/mouldings
The cross-section of each profile is a mask in tools/specs/profiles/<id>.png (white = timber, the back of the
board on the left, the moulded face on the right). Profiles without a mask are drawn from their named shape,
and the corner blocks ("rosette", "pyramid") are drawn face-on.
"""
import json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

S = 2
W, H = 500 * S, 650 * S
HERE = os.path.dirname(os.path.abspath(__file__))
ANG = math.radians(17)          # the board runs back and up at this angle
LIGHT = np.array([0.35, -0.94])  # screen coordinates, y down: light from above, a little from the right


def backdrop():
    y = np.linspace(0, 1, H)[:, None]; x = np.linspace(-1, 1, W)[None, :]
    v = 0.075 - 0.05 * y - 0.02 * x * x
    return np.repeat(np.clip(v, 0, 1)[..., None], 3, 2) * np.ones((1, 1, 3))


def named_mask(s):
    sys.path.insert(0, HERE); import profgen
    w, t = float(s.get('w', 67)), float(s.get('t', 18)); k = 400 / w
    pts = [(0, 0)] + [(profgen.top(s['profile'], x / 4, t, s.get('hts'), w) * k, x / 4 * k) for x in range(0, int(w * 4) + 1)] + [(0, w * k)]
    im = Image.new('L', (int(t * k) + 2, int(w * k) + 2), 0); ImageDraw.Draw(im).polygon(pts, fill=255)
    return im


def wood_noise(shape, seed, along):
    rng = np.random.default_rng(seed)
    hgt, wid = shape
    rows = rng.normal(0, 1, wid + hgt + 8); rows = ndimage.gaussian_filter1d(rows, 1.2)
    yy, xx = np.mgrid[0:hgt, 0:wid]
    idx = (xx * along[0] + yy * along[1]).astype(int) + hgt + 4
    return rows[np.clip(idx, 0, len(rows) - 1)]


def render(s, out, finish='primed'):
    seed = sum(map(ord, s['id']))
    img = backdrop()
    if s.get('profile') in ('rosette', 'pyramid'):
        return block(s, out, finish, img)
    p = os.path.join(HERE, 'specs', 'profiles', s['id'] + '.png')
    m = Image.open(p).convert('L') if os.path.exists(p) else named_mask(s)
    mw, mh = m.size
    # size the cut end and the run of the board to fill the frame
    E = np.array([math.cos(ANG), -math.sin(ANG)])
    margin = 70 * S
    sc = min(540 * S / mh, 230 * S / mw, (H - 2 * margin) / (mh + (W - 2 * margin - mw) * math.tan(ANG) + 1e-9))
    cw, ch = max(4, int(mw * sc)), max(4, int(mh * sc))
    L = W - 2 * margin - cw
    total_h = ch + L * math.tan(ANG)
    x0 = margin; y0 = int((H - total_h) / 2 + L * math.tan(ANG))
    a = np.asarray(m.resize((cw, ch), Image.LANCZOS), float) / 255
    # outward normals near the edge of the section, for shading the long faces
    bl = ndimage.gaussian_filter(a, 4 * S)
    gy, gx = np.gradient(bl)
    n = -np.stack([gx, gy], -1); nl = np.linalg.norm(n, axis=-1)
    n = n / (nl[..., None] + 1e-9)
    lam = np.clip(n @ LIGHT, 0, 1)
    shade = np.where(nl > 1e-3, 0.78 + 0.22 * lam, 0.9)
    if finish == 'primed':
        face = np.array([0.97, 0.97, 0.96]); face_px = shade[..., None] * face
    else:
        grain = wood_noise((ch, cw), seed, (0.0, 1.0))
        base = np.array([0.90, 0.76, 0.56])
        face_px = (shade * (1 + 0.05 * grain))[..., None] * base
    K = int(L)
    for k in range(K, 0, -1):
        ox = x0 + k * E[0]; oy = y0 + k * E[1]
        ix, iy = int(round(ox)), int(round(oy))
        fade = 1 - 0.06 * k / K
        sub = img[iy:iy + ch, ix:ix + cw]
        al = a[:sub.shape[0], :sub.shape[1], None]
        sub[:] = sub * (1 - al) + face_px[:sub.shape[0], :sub.shape[1]] * fade * al
    # the cut end
    end = np.array([0.60, 0.40, 0.23]) if finish == 'primed' else np.array([0.80, 0.63, 0.42])
    g = wood_noise((ch, cw), seed + 7, (0.25, 1.0))
    rings = 0.5 + 0.5 * np.sin((np.hypot(*np.mgrid[0:ch, 0:cw] - np.array([ch * 1.6, -cw * .8])[:, None, None]) / (7 * S)) + g * 0.6)
    endpx = end[None, None, :] * (0.93 + 0.05 * rings[..., None] + 0.02 * g[..., None])
    edge = ndimage.gaussian_filter(a, 1.2 * S)
    endpx = endpx * (0.86 + 0.14 * np.clip((edge - 0.5) * 3, 0, 1))[..., None]
    sub = img[y0:y0 + ch, x0:x0 + cw]; al = a[:sub.shape[0], :sub.shape[1], None]
    sub[:] = sub * (1 - al) + endpx[:sub.shape[0], :sub.shape[1]] * al
    save(img, out)


def block(s, out, finish, img):
    """a square corner block seen face-on, a little turned so its thickness shows"""
    hi = np.array([0.97, 0.97, 0.96]) if finish == 'primed' else np.array([0.90, 0.76, 0.56])
    pil = Image.fromarray((img * 255).astype(np.uint8)); d = ImageDraw.Draw(pil)
    n = 560 * S // 2 * 2 // 2; cx, cy = W // 2 - 20 * S, H // 2; x0, y0 = cx - n // 2, cy - n // 2; dep = 40 * S
    col = lambda f: tuple(int(v * 255 * f) for v in hi)
    d.polygon([(x0 + n, y0), (x0 + n + dep, y0 + dep * 0.6), (x0 + n + dep, y0 + n + dep * 0.6), (x0 + n, y0 + n)], fill=col(0.8))
    d.polygon([(x0, y0 + n), (x0 + n, y0 + n), (x0 + n + dep, y0 + n + dep * 0.6), (x0 + dep, y0 + n + dep * 0.6)], fill=col(0.7))
    d.rectangle([x0, y0, x0 + n, y0 + n], fill=col(0.95))
    if s.get('profile') == 'pyramid':
        b = 46 * S; q = [(x0 + b, y0 + b), (x0 + n - b, y0 + b), (x0 + n - b, y0 + n - b), (x0 + b, y0 + n - b)]; c = (cx, cy)
        for i, f in enumerate((1.0, 0.86, 0.78, 0.9)):
            d.polygon([q[i], q[(i + 1) % 4], c], fill=col(f))
        d.rectangle([x0 + b, y0 + b, x0 + n - b, y0 + n - b], outline=col(0.75), width=2 * S)
    else:
        for r, f in ((0.42, 0.85), (0.39, 1.0), (0.30, 0.82), (0.27, 0.98), (0.17, 0.84), (0.14, 1.0), (0.07, 0.88)):
            R = int(n * r); d.ellipse([cx - R, cy - R, cx + R, cy + R], fill=col(f))
    save(np.asarray(pil, float) / 255, out)


def save(img, out):
    Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8)).resize((W // S, H // S), Image.LANCZOS).save(out, quality=90)


if __name__ == '__main__':
    if sys.argv[1] == '--all':
        specs = json.load(open(sys.argv[2])); od = sys.argv[3]; os.makedirs(od, exist_ok=True)
        only = set(sys.argv[4].split(',')) if len(sys.argv) > 4 else None
        for sp in specs:
            if only and sp['id'] not in only: continue
            render(sp, os.path.join(od, sp['id'] + '.jpg'), 'primed')
            render(sp, os.path.join(od, sp['id'] + '-raw.jpg'), 'raw')
        print('rendered', len(specs) if not only else len(only))
