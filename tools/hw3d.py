#!/usr/bin/env python3
"""Photo-style 3D catalogue pictures of door hardware (500 x 650, white background), ray-marched with numpy.

Usage:  python3 tools/hw3d.py --all specs.json OUTDIR      |      python3 tools/hw3d.py spec.json out.jpg

A spec is {"id": "...", "finish": "chrome|steel|black|brass|gold|copper|gunmetal|timber", "view": [yaw, pitch],
           "parts": [ ... ]}  in millimetres, y up, the handle standing upright, the door face at z = 0.
Parts (each may have "mat" to override the finish, and "cut": true to carve it away from the others):
  {"t": "box", "c": [x,y,z], "s": [hx,hy,hz], "r": 1, "rot": [rx,ry,rz]}        half-sizes, rounded edges, degrees
  {"t": "cyl", "c": [x,y,z], "r": 6, "h": 20, "axis": "x|y|z", "round": 1}      h = half-length
  {"t": "tube", "pts": [[x,y,z], ...], "r": 6}                                   round bar along a polyline
  {"t": "bar", "pts": [[x,y,0], ...], "w": 12, "d": 12}                          square bar along a polyline in the x-y plane
  {"t": "torus", "c": [x,y,z], "R": 30, "r": 5, "axis": "z"}
  {"t": "clip", "n": [1,0,0], "o": 0}     keep only the side of the plane the normal points to (applies to the part before it)
Higher-level shapes are built by tools/hwshapes.py.
"""
import json, math, os, sys
import numpy as np
from PIL import Image, ImageFilter

S = 2
W, H = 500 * S, 650 * S

FIN = {  # kind, tint
    'chrome': ('mirror', (0.96, 0.97, 1.0)), 'steel': ('brushed', (0.9, 0.915, 0.93)), 'black': ('black', (0.05, 0.05, 0.055)),
    'brass': ('brushed', (1.0, 0.8, 0.45)), 'gold': ('mirror', (1.0, 0.82, 0.42)), 'copper': ('brushed', (0.98, 0.62, 0.46)),
    'gunmetal': ('brushed', (0.42, 0.43, 0.45)), 'timber': ('wood', (0.55, 0.32, 0.18)), 'white': ('paint', (0.93, 0.93, 0.92)),
    'stone': ('black', (0.09, 0.09, 0.1)), 'redwood': ('wood', (0.48, 0.17, 0.1)),
}


def rotm(r):
    ax, ay, az = [math.radians(v) for v in (r or [0, 0, 0])]
    X = np.array([[1, 0, 0], [0, math.cos(ax), -math.sin(ax)], [0, math.sin(ax), math.cos(ax)]])
    Y = np.array([[math.cos(ay), 0, math.sin(ay)], [0, 1, 0], [-math.sin(ay), 0, math.cos(ay)]])
    Z = np.array([[math.cos(az), -math.sin(az), 0], [math.sin(az), math.cos(az), 0], [0, 0, 1]])
    return Z @ Y @ X


def sd_box(p, s, r):
    q = np.abs(p) - (np.array(s) - r)
    return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(axis=1), 0) - r


def sd_cyl(p, r, h, rr):
    d = np.stack([np.linalg.norm(p[:, [0, 2]], axis=1) - (r - rr), np.abs(p[:, 1]) - (h - rr)], 1)
    return np.minimum(d.max(axis=1), 0) + np.linalg.norm(np.maximum(d, 0), axis=1) - rr


def sd_seg(p, a, b, r):
    pa = p - a; ba = b - a
    h = np.clip((pa @ ba) / max(1e-9, ba @ ba), 0, 1)
    return np.linalg.norm(pa - np.outer(h, ba), axis=1) - r


AX = {'y': np.eye(3), 'x': rotm([0, 0, 90]), 'z': rotm([90, 0, 0])}


class Part:
    def __init__(self, q, fin):
        self.q = q; self.t = q['t']; self.cut = q.get('cut', False); self.mat = q.get('mat', fin); self.clips = []
        if self.t in ('box', 'cyl', 'torus'):
            R = rotm(q.get('rot'));
            if self.t != 'box': R = R @ AX[q.get('axis', 'y')]
            self.R = R; self.c = np.array(q['c'], float)
        if self.t == 'tube':
            P = np.array(q['pts'], float); self.segs = list(zip(P[:-1], P[1:]))
        if self.t == 'bar':  # square bar: one rotated box per segment
            P = np.array(q['pts'], float); self.boxes = []
            for a, b in zip(P[:-1], P[1:]):
                L = np.linalg.norm(b - a); ang = math.degrees(math.atan2(b[1] - a[1], b[0] - a[0]))
                self.boxes.append(((a + b) / 2, rotm([0, 0, ang]), [L / 2 + q['w'] / 2, q['w'] / 2, q.get('d', q['w']) / 2]))
        lo, hi = self.bounds(); self.lo, self.hi = lo, hi

    def bounds(self):
        q = self.q
        if self.t == 'box': e = np.abs(self.R) @ np.array(q['s'], float); return self.c - e, self.c + e
        if self.t == 'cyl': e = np.abs(self.R) @ np.array([q['r'], q['h'], q['r']], float); return self.c - e, self.c + e
        if self.t == 'torus': e = np.abs(self.R) @ np.array([q['R'] + q['r'], q['r'], q['R'] + q['r']], float); return self.c - e, self.c + e
        if self.t == 'tube': P = np.array(q['pts'], float); return P.min(0) - q['r'], P.max(0) + q['r']
        if self.t == 'bar': P = np.array(q['pts'], float); m = max(q['w'], q.get('d', q['w'])); return P.min(0) - m, P.max(0) + m

    def sdf(self, p):
        q = self.q
        if self.t == 'box': d = sd_box((p - self.c) @ self.R, q['s'], min(q.get('r', 0.6), min(q['s']) * 0.99))
        elif self.t == 'cyl': d = sd_cyl((p - self.c) @ self.R, q['r'], q['h'], min(q.get('round', 0.6), q['r'] * 0.99, q['h'] * 0.99))
        elif self.t == 'torus':
            l = (p - self.c) @ self.R; xz = np.linalg.norm(l[:, [0, 2]], axis=1) - q['R']; d = np.sqrt(xz ** 2 + l[:, 1] ** 2) - q['r']
        elif self.t == 'tube': d = np.min([sd_seg(p, a, b, q['r']) for a, b in self.segs], axis=0)
        else: d = np.min([sd_box((p - c) @ R, s, min(1.0, s[1] * 0.9)) for c, R, s in self.boxes], axis=0)
        for n, o in self.clips: d = np.maximum(d, -(p @ n - o))
        return d


class Scene:
    def __init__(self, spec):
        self.fin = spec.get('finish', 'chrome'); self.parts = []
        for q in spec['parts']:
            if q['t'] == 'clip': self.parts[-1].clips.append((np.array(q['n'], float) / np.linalg.norm(q['n']), q.get('o', 0)))
            else: self.parts.append(Part(q, self.fin))
        self.solid = [p for p in self.parts if not p.cut]; self.cuts = [p for p in self.parts if p.cut]
        self.mats = sorted(set(p.mat for p in self.solid))

    def sdf(self, p, want_mat=False):
        ds = np.stack([s.sdf(p) for s in self.solid], 1)
        d = ds.min(1)
        for c in self.cuts: d = np.maximum(d, -c.sdf(p))
        if want_mat: return d, ds.argmin(1)
        return d


def env(r, kind):
    """Studio lighting seen in a reflection: two tall soft boxes, a top light and a soft grey floor."""
    x, y, z = r[:, 0], r[:, 1], r[:, 2]
    soft = 0.22 if kind == 'brushed' else 0.08
    def sbox(cx, w):
        return np.clip(1 - (np.abs(x - cx) - w) / soft, 0, 1) * np.clip((z + 0.2) / 0.5, 0, 1)
    base = 0.30 + 0.25 * np.clip(y, -1, 1)
    e = base + 0.85 * sbox(-0.62, 0.14) + 0.55 * sbox(0.55, 0.1) + 0.6 * np.clip((y - 0.55) / (soft + 0.15), 0, 1)
    e = e - 0.22 * np.clip(-y / 0.4, 0, 1)
    if kind == 'mirror':
        e = e * (0.55 + 0.45 * np.clip(np.abs(y + 0.08) / 0.12, 0, 1)) - 0.12 * np.exp(-((x + 0.1) / 0.12) ** 2)
    return np.clip(e, 0.02, 1.35)


def shade(P, N, V, mats, matnames):
    out = np.zeros((len(P), 3)); L = np.array([-0.45, 0.65, 0.62]); L /= np.linalg.norm(L)
    R = V - 2 * (np.sum(V * N, 1))[:, None] * N  # reflection of the view ray
    for mi, mname in enumerate(matnames):
        sel = mats == mi
        if not sel.any(): continue
        kind, tint = FIN.get(mname, FIN['chrome']); t = np.array(tint); n = N[sel]; r = R[sel]; p = P[sel]
        lam = np.clip(n @ L, 0, 1)[:, None]; fres = (1 - np.clip(-np.sum(V[sel] * n, 1), 0, 1)) ** 4
        spec = np.clip(r @ L, 0, 1) ** 60
        if kind == 'mirror':
            c = env(r, kind)[:, None] * t + spec[:, None] * 0.6
        elif kind == 'brushed':
            # fine satin streaks running along the length of the part (y), plus a little lengthwise variation
            k = np.floor(p[:, 0] * 6 + p[:, 2] * 6).astype(np.int64)
            hsh = ((k * 2654435761) % 1000) / 1000.0
            streak = 0.95 + 0.07 * hsh + 0.02 * np.sin(p[:, 1] * 0.08)
            c = (0.3 + 0.78 * env(r, kind))[:, None] * t * streak[:, None] + spec[:, None] * 0.3
        elif kind == 'black':
            c = t + 0.16 * env(r, 'brushed')[:, None] * (0.25 + fres[:, None]) + spec[:, None] * 0.18 + 0.03 * lam
        elif kind == 'paint':
            c = t * (0.55 + 0.45 * lam) + spec[:, None] * 0.08
        else:  # wood: grain along the length (y)
            g = np.sin(p[:, 1] * 0.25 + 6 * np.sin(p[:, 0] * 0.35 + p[:, 2] * 0.3) + 2 * np.sin(p[:, 1] * 0.05)) * 0.5 + 0.5
            alb = t * (0.82 + 0.3 * g[:, None])
            c = alb * (0.35 + 0.75 * lam) + spec[:, None] * 0.12
        out[sel] = c
    return np.clip(out, 0, 1)


def render(spec, out):
    sc = Scene(spec)
    lo = np.min([p.lo for p in sc.solid], 0); hi = np.max([p.hi for p in sc.solid], 0); ctr = (lo + hi) / 2
    yaw, pitch = spec.get('view', [-38, 12])
    Rc = rotm([pitch, yaw, 0])  # camera orientation
    fwd = Rc @ np.array([0, 0, -1.0]); right = Rc @ np.array([1.0, 0, 0]); up = Rc @ np.array([0, 1.0, 0])
    corners = np.array([[a, b, c] for a in (lo[0], hi[0]) for b in (lo[1], hi[1]) for c in (lo[2], hi[2])]) - ctr
    ext_x = np.abs(corners @ right).max(); ext_y = np.abs(corners @ up).max(); rad = np.linalg.norm(hi - lo) / 2
    dist = rad * 6 + 200; fov = 0.9 * max(ext_x / (W * 0.36), ext_y / (H * 0.40)) / dist  # world units per pixel at the centre
    cam = ctr - fwd * dist
    # only march pixels inside the projected bounding box
    px = corners @ right / (fov * (1 - 0 / dist)); py = corners @ up / fov
    x0, x1 = int(W / 2 + px.min() * 1.15) - 8, int(W / 2 + px.max() * 1.15) + 8; y0, y1 = int(H / 2 - py.max() * 1.15) - 8, int(H / 2 - py.min() * 1.15) + 8
    x0, y0, x1, y1 = max(0, x0), max(0, y0), min(W, x1), min(H, y1)
    ys, xs = np.mgrid[y0:y1, x0:x1]; xs = xs.ravel(); ys = ys.ravel()
    D = fwd[None, :] + ((xs - W / 2) * fov)[:, None] * right[None, :] - ((ys - H / 2) * fov)[:, None] * up[None, :]
    D /= np.linalg.norm(D, axis=1)[:, None]
    t = np.full(len(xs), dist - rad * 1.2); hit = np.zeros(len(xs), bool); alive = np.ones(len(xs), bool); tmax = dist + rad * 1.3
    for _ in range(160):
        idx = np.nonzero(alive)[0]
        if not len(idx): break
        P = cam + D[idx] * t[idx, None]; d = sc.sdf(P)
        t[idx] += d * 0.9
        h = d < 0.02 * (1 + t[idx] * fov); hit[idx[h]] = True
        alive[idx[h | (t[idx] > tmax)]] = False
    img = np.ones((H, W, 3)); alpha = np.zeros((H, W))
    hi_ = np.nonzero(hit)[0]
    if len(hi_):
        P = cam + D[hi_] * t[hi_, None]; e = max(0.05, fov * 0.6)
        _, mats = sc.sdf(P, True)
        N = np.stack([sc.sdf(P + np.array(v) * e) - sc.sdf(P - np.array(v) * e) for v in ([1, 0, 0], [0, 1, 0], [0, 0, 1])], 1)
        N /= np.linalg.norm(N, axis=1)[:, None] + 1e-9
        matnames = [p.mat for p in sc.solid]
        col = shade(P, N, D[hi_], mats, matnames)
        img[ys[hi_], xs[hi_]] = col; alpha[ys[hi_], xs[hi_]] = 1
    # soft shadow on the backdrop, down and to the right
    a = Image.fromarray((alpha * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(14 * S))
    sh = np.roll(np.roll(np.asarray(a, float) / 255, 16 * S, 0), 12 * S, 1) * 0.22
    base = np.ones((H, W, 3)) * (1 - sh[..., None])
    final = base * (1 - alpha[..., None]) + img * alpha[..., None]
    Image.fromarray((np.clip(final, 0, 1) * 255).astype(np.uint8)).resize((W // S, H // S), Image.LANCZOS).save(out, quality=90)


if __name__ == '__main__':
    if sys.argv[1] == '--all':
        specs = json.load(open(sys.argv[2])); os.makedirs(sys.argv[3], exist_ok=True)
        for sp in specs: render(sp, os.path.join(sys.argv[3], sp['id'] + '.jpg'))
        print('rendered', len(specs))
    else:
        sp = json.load(open(sys.argv[1])); render(sp if isinstance(sp, dict) else sp[0], sys.argv[2])
