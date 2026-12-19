#!/usr/bin/env python3
"""Shapes for the 3D hardware pictures: turns a family name, finish and option into parts for tools/hw3d.py.

Usage:  python3 tools/hwshapes.py jobs.json OUTDIR [processes]
jobs.json is a list of {"out": "file-name.jpg", "family": "boston", "finish": "Stainless steel", "option": "Pair"}.
All sizes are in millimetres, y up, the door face at z = 0 and the hardware standing out towards +z.
"""
import json, math, os, sys
from multiprocessing import Pool

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import hw3d

# catalogue finish name -> (main material, accent material or None)
FINMAP = {
    'chrome': ('chrome', None), 'stainless steel': ('steel', None), 'silver': ('steel', None), 'matte silver': ('steel', None),
    'matte black': ('black', None), 'black': ('black', None), 'brass': ('brass', None), 'satin brass': ('brass', None),
    'marigold': ('gold', None), 'gold': ('gold', None), 'copper': ('copper', None), 'gun metal': ('gunmetal', None),
    'timber': ('timber', 'black'), 'timber and stainless steel': ('steel', 'timber'),
    'red timber and stainless steel': ('steel', 'redwood'), 'stainless steel with timber bars': ('steel', 'timber'),
    'matte black (push-button privacy)': ('black', None), 'stainless steel (turn-button privacy)': ('steel', None),
}


def mats(finish):
    m, a = FINMAP.get((finish or '').strip().lower(), ('steel', None))
    return m, a


# ---------- building blocks ----------
def cyl(c, r, h, axis, rnd=None, **k):
    d = {'t': 'cyl', 'c': list(c), 'r': r, 'h': h, 'axis': axis, 'round': rnd if rnd is not None else min(1.5, r * .3)}; d.update(k); return d


def box(c, s, r=1.0, **k):
    d = {'t': 'box', 'c': list(c), 's': list(s), 'r': r}; d.update(k); return d


def tube(pts, r, **k):
    d = {'t': 'tube', 'pts': [list(p) for p in pts], 'r': r}; d.update(k); return d


def ball(c, r, **k):
    return tube([c, c], r, **k)


def arc(c, R, a0, a1, n=10, plane='yz'):
    """points on an arc; plane 'yz' means the curve runs in y and z, 'xy' in x and y"""
    out = []
    for i in range(n + 1):
        a = math.radians(a0 + (a1 - a0) * i / n)
        if plane == 'yz': out.append([c[0], c[1] + R * math.sin(a), c[2] + R * math.cos(a)])
        elif plane == 'xz': out.append([c[0] + R * math.sin(a), c[1], c[2] + R * math.cos(a)])
        else: out.append([c[0] + R * math.cos(a), c[1] + R * math.sin(a), c[2]])
    return out


def bend_path(L, depth, rb, n=6):
    """a D-shaped path: from the door out, along, and back to the door, with rounded bends of radius rb"""
    y0, y1 = -L / 2, L / 2
    pts = [[0, y0, 0], [0, y0, depth - rb]]
    pts += [[0, y0 + rb - rb * math.cos(math.radians(90 * i / n)), depth - rb + rb * math.sin(math.radians(90 * i / n))] for i in range(1, n + 1)]
    pts += [[0, y1 - rb + rb * math.sin(math.radians(90 * i / n)), depth - rb + rb * math.cos(math.radians(90 * i / n))] for i in range(0, n + 1)]
    pts += [[0, y1, 0]]
    return pts


def rose(y, r, z=0, **k):  # small round fixing plate on the door face
    return cyl([0, y, z + 2], r, 2, 'z', 1.2, **k)


def posts_round(ys, r, z1, base=True, **k):
    out = []
    for y in ys:
        out.append(cyl([0, y, z1 / 2], r, z1 / 2, 'z', 1, **k))
        if base: out.append(rose(y, r * 1.5, **k))
    return out


def posts_square(ys, w, z1, base=True, **k):
    out = []
    for y in ys:
        out.append(box([0, y, z1 / 2], [w / 2, w / 2, z1 / 2], 1, **k))
        if base: out.append(box([0, y, 2], [w * .8, w * .8, 2], 1, **k))
    return out


def bar_round(L, r, z, y0=0, rnd=None, **k):
    return cyl([0, y0, z], r, L / 2, 'y', rnd if rnd is not None else r * .5, **k)


def bar_square(L, w, z, d=None, **k):
    return box([0, 0, z], [w / 2, L / 2, (d or w) / 2], 1.2, **k)


# ---------- pull handle families ----------
L = 600  # every pull is drawn at the same length so the picture reads well; the real length is chosen on the page


def straight(r=16, z=62, inset=.16, post_r=10, post='round', ends='round', collars=0, ball_posts=False, accent_mid=False, M='', A=''):
    ys = [L / 2 - L * inset, -(L / 2 - L * inset)]
    out = []
    if accent_mid and A:  # timber sleeve between the posts, steel ends
        out.append(bar_round(L, r, z, rnd=r * .5))
        out.append(cyl([0, 0, z], r + .6, (ys[0] - ys[1]) / 2 - 14, 'y', 1, mat=A))
    else:
        out.append(bar_round(L, r, z, rnd=(r * .95 if ends == 'round' else 1.5)))
    out += posts_round(ys, post_r, z, ) if post == 'round' else posts_square(ys, post_r * 2, z)
    if ball_posts:
        out += [ball([0, y, z - r - 2], post_r * 1.6) for y in ys]
    for i in range(collars):
        for y in ys:
            out.append({'t': 'torus', 'c': [0, y + (i * 2 - 1) * (r + 6) if collars > 1 else y + r + 8, z], 'R': r, 'r': 2.4, 'axis': 'y'})
    return out


def ladder(gap=40, r=11, z=58, M='', A=''):
    out = []
    for x in (-gap / 2, gap / 2):
        out.append(cyl([x, 0, z], r, L / 2, 'y', r * .9))
    for y in (L / 2 - 70, -(L / 2 - 70)):
        out.append(cyl([0, y, z], 8, gap / 2, 'x', 1))
        out.append(cyl([0, y, z / 2], 9, z / 2, 'z', 1)); out.append(rose(y, 14))
    return out


def bow(depth=55, r=13, plane='yz', posts=True, sway=60):
    """a bar curved along its length (bowed away from the door in yz, or sideways in xy)"""
    n = 16; pts = []
    for i in range(n + 1):
        t = -1 + 2 * i / n; y = t * L / 2
        if plane == 'yz': pts.append([0, y, depth + sway * (1 - t * t)])
        else: pts.append([sway * (1 - t * t), y, depth])
    out = [tube(pts, r)]
    if posts:
        for y in (L / 2 - 90, -(L / 2 - 90)):
            t = y / (L / 2); zz = depth + (sway * (1 - t * t) if plane == 'yz' else 0); xx = sway * (1 - t * t) if plane == 'xy' else 0
            out.append(tube([[xx, y, 0], [xx, y, zz]], 9)); out.append(cyl([xx, y, 2], 15, 2, 'z', 1))
    return out


def s_curve(depth=55, r=12, amp=45):
    n = 20; pts = []
    for i in range(n + 1):
        t = -1 + 2 * i / n; pts.append([amp * math.sin(t * math.pi), t * L / 2, depth])
    out = [tube(pts, r)]
    for y in (L / 2 - 60, -(L / 2 - 60)):
        x = amp * math.sin(y / (L / 2) * math.pi); out.append(tube([[x, y, 0], [x, y, depth]], 9)); out.append(cyl([x, y, 2], 15, 2, 'z', 1))
    return out


def d_round(depth=70, r=14, rb=34):
    return [tube(bend_path(L, depth, rb), r), rose(-L / 2, 22), rose(L / 2, 22)]


def d_square(depth=70, w=26, legw=26):
    return [box([0, 0, depth], [w / 2, L / 2, w / 2], 2), box([0, L / 2 - legw / 2, depth / 2], [w / 2, legw / 2, depth / 2], 2),
            box([0, -L / 2 + legw / 2, depth / 2], [w / 2, legw / 2, depth / 2], 2)]


def loop(depth=56, r=11, wd=70):
    """an oval loop facing the viewer, on two posts"""
    pts = []
    hl = L / 2 - wd / 2
    pts += arc([0, hl, depth], wd / 2, 180, 0, 10, 'xy')
    pts += arc([0, -hl, depth], wd / 2, 0, -180, 10, 'xy')
    pts.append(pts[0])
    return [tube(pts, r)] + posts_round([L / 2 - 30, -(L / 2 - 30)], 9, depth)


def frame(wd=60, sec=14, depth=40, z=62, inset=None, A='', M=''):
    """a rectangular frame standing off the door on short posts; inset fills the middle (stone, timber, ...)"""
    out = [box([wd / 2 - sec / 2, 0, z], [sec / 2, L / 2, depth / 2], 1.5), box([-wd / 2 + sec / 2, 0, z], [sec / 2, L / 2, depth / 2], 1.5),
           box([0, L / 2 - sec / 2, z], [wd / 2, sec / 2, depth / 2], 1.5), box([0, -L / 2 + sec / 2, z], [wd / 2, sec / 2, depth / 2], 1.5)]
    if inset: out.append(box([0, 0, z], [wd / 2 - sec + .5, L / 2 - sec + .5, depth / 2 - 6], .8, mat=inset))
    out += posts_square([L / 2 - sec / 2 - 4, -(L / 2 - sec / 2 - 4)], 14, z - depth / 2, base=False)
    return out


def u_square(w=22, depth=70, offset=0):
    """square-section U: a front bar and two legs back to the door"""
    return [box([offset, 0, depth], [w / 2, L / 2, w / 2], 1.2), box([0, L / 2 - w / 2, depth / 2], [w / 2, w / 2, depth / 2], 1.2),
            box([0, -L / 2 + w / 2, depth / 2], [w / 2, w / 2, depth / 2], 1.2)] + \
           ([box([offset / 2, L / 2 - w / 2, depth], [abs(offset) / 2 + w / 2, w / 2, w / 2], 1.2), box([offset / 2, -L / 2 + w / 2, depth], [abs(offset) / 2 + w / 2, w / 2, w / 2], 1.2)] if offset else [])


def pull(fam, M, A):
    f = fam
    if f == 'madrid': return frame(56, 12, 34, 64, inset=(A or ('black' if M != 'black' else 'stone')))
    if f == 'gilchrist': return frame(70, 12, 30, 64, inset=None)
    if f == 'mason': return frame(40, 11, 22, 62, inset=None)
    if f == 'greg': return frame(64, 16, 26, 60, inset=None)
    if f == 'trend':
        out = u_square(24, 72)
        if A: out.append(box([0, 0, 72 + 12.4], [9, L / 2 - 40, 1.2], .8, mat=A))
        return out
    if f == 'tim':
        return [box([0, 0, 70], [17, L / 2, 17], 3, mat='timber')] + [p for p in posts_square([L / 2 - 60, -(L / 2 - 60)], 18, 54)]
    if f == 'todd':
        return [bar_square(L, 22, 64)] + posts_square([L / 2 - 50, -(L / 2 - 50)], 30, 53)
    if f == 'roxy': return u_square(26, 76)
    if f == 'sam': return u_square(18, 66)
    if f == 'boston': return straight(16, 62, .15, 10, accent_mid=bool(A), A=A)
    if f == 'albert': return straight(15, 60, .1, 9, ends='flat')
    if f == 'bryson': return straight(16, 64, .2, 11, post='square', ends='flat')
    if f == 'chicago': return straight(12.5, 58, .12, 8, collars=1)
    if f == 'dunkin': return straight(16, 62, .08, 11, post='square')
    if f == 'gaige': return straight(14, 60, .18, 8, collars=2)
    if f == 'glasgow': return straight(16, 64, .14, 10)
    if f == 'gus': return straight(15, 62, .2, 9, collars=1)
    if f == 'hills': return straight(16, 64, .14, 10, collars=2)
    if f == 'jim': return straight(12.5, 56, .17, 8, collars=1)
    if f == 'kate': return straight(15, 62, .13, 10, post='square', ends='flat')
    if f == 'kent': return straight(14, 64, .16, 7, ball_posts=True)
    if f == 'kiev': return straight(15, 62, .12, 9, collars=2)
    if f == 'trouble': return straight(16, 62, .2, 10, ends='flat')
    if f == 'williams': return straight(12.5, 58, .05, 8, ends='flat')
    if f == 'atlanta': return [tube(bend_path(L, 62, 20), 13)]
    if f == 'mario': return ladder(36, 10)
    if f == 'carlos': return straight(15, 60, .1, 9)
    if f == 'brooks': return bow(50, 13, 'xy', sway=34)
    if f == 'maple': return bow(50, 13, 'yz', sway=40)
    if f == 'fox': return bow(46, 14, 'yz', sway=70)
    if f == 'kobe': return bow(50, 13, 'xy', sway=50)
    if f == 'suprano': return bow(52, 12, 'xy', sway=26)
    if f == 'superior': return s_curve(52, 12, 38)
    if f == 'cooper': return d_round(80, 15, 44)
    if f == 'dixon': return d_round(66, 13, 24)
    if f == 'vogue': return loop(56, 11, 80)
    raise KeyError(f)


PAIRS = {'brooks', 'maple', 'superior', 'fox', 'carlos', 'vogue'}


def mirror(parts, T=40):
    """the matching handle on the other side of a door T thick"""
    out = []
    for p in parts:
        q = json.loads(json.dumps(p))
        if 'c' in q: q['c'][2] = -T - q['c'][2]
        if 'pts' in q: q['pts'] = [[x, y, -T - z] for x, y, z in q['pts']]
        if 'rot' in q: q['rot'] = [-q['rot'][0], -q['rot'][1], q['rot'][2]]
        out.append(q)
    return out


# ---------- plates ----------
def plate(fam, M, A, opt):
    if fam in ('carter-half', 'dallas', 'blair'):
        R = 125; t = 5 if fam != 'blair' else 4
        out = [cyl([0, 0, 0], R, t, 'x', 1.5), {'t': 'clip', 'n': [0, 0, 1], 'o': 1}, box([0, 0, 2], [t + 4, R, 2], 1)]
        if fam == 'dallas':  # raised square spiral on the face
            for i, (w, h) in enumerate([(70, 6), (6, 70), (54, 6), (6, 54)]):
                out.append(box([t + .8, 0 + (i % 2) * 0, 60 + (i - 1.5) * 8], [1.2, w / 2 if i % 2 == 0 else 3, h / 2 if i % 2 else 3], .5))
            for k in range(8):
                out.append(box([t + .6, -70 + k * 20, 40 + (k % 3) * 18], [.9, 6, 6], .4))
        if fam == 'blair':
            for gx in range(-4, 5):
                for gy in range(0, 5):
                    if (gx + gy) % 2 == 0 and (gx * 22) ** 2 + (gy * 22 + 14) ** 2 < (R - 18) ** 2:
                        out.append(box([0, gx * 22, gy * 22 + 14], [t + 2, 7, 7], .5, cut=True))
        return out, [62, 8]
    if fam == 'carter-round':
        R = 110; return [cyl([0, 0, R + 8], R, 6, 'x', 2), cyl([0, 0, 0], R - 40, 6, 'x', 2, cut=True) if False else box([0, 0, 4], [8, 30, 6], 1)], [60, 8]
    if fam == 'charles':
        R = 122
        return [cyl([0, 0, 8], R, 8, 'z', 2), cyl([0, 0, 8], R - 52, 10, 'z', 1, cut=True), box([0, 0, 8], [R + 2, 9, 12], .5, cut=True),
                cyl([0, 0, 2], R - 8, 2, 'z', 1)], [-18, 28]
    if fam == 'yuma':
        out = []
        for z in (0, -60):
            out += [box([0, 0, z], [100, 100, 5], 2), box([0, 0, z + (5 if z == 0 else -5)], [90, 90, 1.6], .8, cut=True)]
            if 'stone' in (opt or '').lower(): out.append(box([0, 0, z + (3.6 if z == 0 else -3.6)], [70, 70, 1.4], .6, mat='stone'))
        out.append(box([0, 0, -30], [40, 40, 25], 1))
        return out, [-34, 16]
    if fam == 'horbat':
        R = 90
        return [cyl([R - 2, 0, 0], R, 122, 'y', 1), cyl([R - 2, 0, 0], R - 6, 124, 'y', 1, cut=True), {'t': 'clip', 'n': [-1, 0, 0], 'o': -R * .45},
                box([4, 0, -10], [4, 110, 10], 1)], [-60, 12]
    raise KeyError(fam)


# ---------- locks and lever sets ----------
def lever(style, z=0, y=0, sq=False):
    out = []
    if sq: out.append(box([0, y, z + 5], [27, 27, 5], 2))
    else: out.append(cyl([0, y, z + 5], 27, 5, 'z', 2))
    out.append(cyl([0, y, z + 30], 9.5, 22, 'z', 1.2))
    zl = z + 50
    if style == 'straight': out.append(cyl([62, y, zl], 9, 66, 'x', 8.5))
    elif style == 'square': out.append(box([62, y, zl], [66, 7, 8], 2))
    elif style == 'tapered':
        out.append(tube([[0, y, zl], [70, y, zl], [128, y + 2, zl - 3]], 8.5)); out.append(ball([128, y + 2, zl - 3], 9.5))
    elif style == 'curved':
        out.append(tube([[0, y, zl], [60, y, zl + 2], [105, y - 6, zl - 4], [130, y - 18, zl - 14]], 8.5))
    else: out.append(cyl([62, y, zl], 9, 66, 'x', 8.5))
    return out


def small_rose(y, sq, z=0):
    return box([0, y, z + 4], [22, 22, 4], 2) if sq else cyl([0, y, z + 4], 22, 4, 'z', 2)


def keyway(y, z):
    return [cyl([0, y, z + 10], 11, 3, 'z', 1.5), box([0, y - 2, z + 13.2], [1.3, 6, 1], .3, cut=True), cyl([0, y + 4, z + 13.2], 2.2, 1, 'z', .3, cut=True)]


def lockset(style, sq, func, M):
    func = (func or 'Passage').lower()
    out = lever(style, sq=sq)
    if 'privacy' in func:
        out.append(small_rose(-75, sq)); out.append(box([0, -75, 12], [4, 13, 4], 1.5))
    elif 'entrance' in func:
        out.append(small_rose(-75, sq)); out += keyway(-75, 4)
    elif 'deadlock' in func:
        out = [cyl([0, 0, 6], 30, 6, 'z', 2)] + keyway(0, 8)
        return out, [-24, 10]
    elif 'combination' in func:
        out.append(cyl([0, 150, 6], 30, 6, 'z', 2)); out += keyway(150, 8)
    return out, [-30, 12]


# ---------- hinges ----------
def hinge(kind, h=100, w=75, M=''):
    t = 2.5; r = 6.5 if h >= 100 else 5.5; lw = w / 2 - r * .3
    out = []
    for side in (-1, 1):
        cx = side * (r * .2 + lw / 2)
        if kind == 'non-mortice' and side == 1:
            out.append(box([cx, 0, 0], [lw / 2 - 6, h / 2 - 8, t / 2], .4))
        else:
            out.append(box([cx, 0, 0], [lw / 2, h / 2, t / 2], .5))
            if kind == 'non-mortice':
                out.append(box([cx, 0, 0], [lw / 2 - 5, h / 2 - 7, t], .4, cut=True))
        # countersunk screw holes
        holes = [h / 2 - h * .17, 0, -(h / 2 - h * .17)] if h >= 100 else [h / 2 - h * .2, -(h / 2 - h * .2)]
        hx = side * (r + lw * .55) if not (kind == 'non-mortice' and side == 1) else side * (r + lw * .45)
        hx2 = side * (r + lw * .3)
        for i, y in enumerate(holes):
            x = hx if i % 2 == 0 else hx2
            if kind == 'non-mortice' and side == -1: x = side * (r + lw * .85)
            out.append(cyl([x, y, 0], 2.6, 3, 'z', .3, cut=True)); out.append(cyl([x, y, t / 2], 4.8, 1.1, 'z', .6, cut=True))
    # knuckles
    n = 2 if kind == 'lift-off' else 5
    seg = h / n
    for i in range(n):
        out.append(cyl([0, -h / 2 + seg * (i + .5), 0], r, seg / 2 - .5, 'y', .8))
    if kind == 'lift-off':
        out.append(cyl([0, h / 2 + 2, 0], 2.4, 4, 'y', .4))
    for s in (1, -1):
        out.append(cyl([0, s * (h / 2 + 1.5), 0], r * .55, 1.6, 'y', 1))
    return out, [-14, 12]


LOCKS = {'lons-square': ('square', True), 'fancy-square': ('tapered', True), 'messey-square': ('straight', True), 'sun-square': ('curved', True),
         'boston-round': ('straight', False), 'denmark-round': ('tapered', False), 'vigo-square': ('tapered', True), 'madrid-round': ('curved', False),
         'milton-round': ('straight', False), 'brighton-round': ('tapered', False), 'hampton-round': ('square', False), 'colorado-round': ('curved', False)}
HINGES = {'standard-85x60': ('standard', 85, 60), 'standard-100x75': ('standard', 100, 75), 'standard-100x100': ('standard', 100, 100),
          'lift-off-hinge': ('lift-off', 85, 60), 'non-mortice-hinge': ('non-mortice', 100, 75)}


def spec(job):
    fam = job['family']; M, A = mats(job.get('finish')); opt = job.get('option', '')
    view = None
    if fam in LOCKS:
        st, sq = LOCKS[fam]; parts, view = lockset(st, sq, opt, M)
    elif fam in HINGES:
        k, h, w = HINGES[fam]; parts, view = hinge(k, h, w, M)
    elif fam in ('carter-half', 'dallas', 'blair', 'carter-round', 'charles', 'yuma', 'horbat'):
        parts, view = plate(fam, M, A, opt)
    else:
        parts = pull(fam, M, A)
        if fam in PAIRS or (opt or '').lower() == 'pair' and fam not in ('tim',):
            parts = parts + mirror(parts); view = [-62, 10]
        else:
            view = [-36, 10]
    if fam == 'tim': M = 'black'
    return {'id': job['out'], 'finish': M, 'view': job.get('view', view), 'parts': parts}


def one(args):
    job, outdir = args
    hw3d.render(spec(job), os.path.join(outdir, job['out']))
    return job['out']


if __name__ == '__main__':
    jobs = json.load(open(sys.argv[1])); outdir = sys.argv[2]; os.makedirs(outdir, exist_ok=True)
    n = int(sys.argv[3]) if len(sys.argv) > 3 else 4
    with Pool(n) as p:
        for i, name in enumerate(p.imap_unordered(one, [(j, outdir) for j in jobs])):
            print(i + 1, name, flush=True)
