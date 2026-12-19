#!/usr/bin/env python3
"""Third catalogue pass: lay the range out the way the trade sees it, with one picture per finish and option.

  python3 tools/add_ranges3.py jobs      writes tools/specs/hw3d-jobs.json and tools/specs/door-variants.json
  (render:  python3 tools/hwshapes.py tools/specs/hw3d-jobs.json static/img/hardware
            python3 tools/doorgen.py --all tools/specs/door-variants.json static/img/doors)
  python3 tools/add_ranges3.py apply     rewrites data/catalogue.json (stops if a picture is missing)

- internal designs: separate Hollow, Solid core, Semi-solid and External laundry listings, primed or timber finish
- pull handles: one listing per family and length, in ranges by length; Single or Pair
- every hardware listing gets 3D pictures for each finish (and lock function), swapped when the customer picks one
- Moda and Hume Hampton get a picture for each finish and glass choice; Hume models get their model names
- hinges: one listing per size and type
"""
import json, os, re, sys
from collections import OrderedDict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CAT = os.path.join(ROOT, 'data', 'catalogue.json')
HW = '/static/img/hardware/'
DR = '/static/img/doors/'


def slug(s): return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')


# ---------- pull handles: family -> length -> finishes, sold-as (from the trade list) ----------
PULLS = {
 'albert': {600: (['Stainless steel'], ['Single']), 800: (['Stainless steel'], ['Single'])},
 'atlanta': {400: (['Stainless steel'], ['Single']), 800: (['Stainless steel'], ['Single', 'Pair'])},
 'boston': {400: (['Stainless steel', 'Matte black', 'Brass'], ['Single', 'Pair']), 600: (['Stainless steel', 'Matte black', 'Brass'], ['Single', 'Pair']),
            800: (['Stainless steel', 'Matte black', 'Timber and stainless steel', 'Red timber and stainless steel', 'Stainless steel with timber bars'], ['Pair']),
            1000: (['Stainless steel', 'Red timber and stainless steel'], ['Pair']), 1500: (['Stainless steel', 'Matte black'], ['Pair'])},
 'brooks': {600: (['Stainless steel'], ['Pair'])},
 'bryson': {600: (['Stainless steel'], ['Single']), 800: (['Stainless steel'], ['Single'])},
 'carlos': {600: (['Stainless steel'], ['Pair']), 800: (['Stainless steel'], ['Pair'])},
 'chicago': {600: (['Stainless steel'], ['Single']), 800: (['Stainless steel'], ['Single'])},
 'cooper': {400: (['Stainless steel'], ['Pair']), 600: (['Stainless steel'], ['Single', 'Pair']), 800: (['Stainless steel'], ['Single', 'Pair'])},
 'dixon': {600: (['Stainless steel'], ['Single']), 800: (['Stainless steel'], ['Single', 'Pair'])},
 'dunkin': {600: (['Stainless steel'], ['Single']), 800: (['Stainless steel'], ['Single'])},
 'fox': {600: (['Stainless steel'], ['Pair']), 800: (['Stainless steel'], ['Pair'])},
 'gaige': {600: (['Stainless steel'], ['Single', 'Pair']), 800: (['Stainless steel'], ['Single', 'Pair'])},
 'gilchrist': {800: (['Stainless steel', 'Matte black'], ['Pair']), 1200: (['Stainless steel', 'Matte black'], ['Pair'])},
 'glasgow': {400: (['Stainless steel', 'Matte black'], ['Single', 'Pair']), 600: (['Stainless steel', 'Matte black'], ['Pair']), 800: (['Stainless steel', 'Matte black'], ['Single', 'Pair'])},
 'greg': {400: (['Stainless steel'], ['Single'])},
 'gus': {600: (['Stainless steel'], ['Single', 'Pair']), 800: (['Stainless steel'], ['Single'])},
 'hills': {400: (['Stainless steel'], ['Single', 'Pair']), 600: (['Stainless steel'], ['Single', 'Pair']), 800: (['Stainless steel'], ['Single', 'Pair'])},
 'jim': {400: (['Stainless steel'], ['Single']), 600: (['Stainless steel'], ['Single', 'Pair']), 800: (['Stainless steel'], ['Single', 'Pair'])},
 'kate': {600: (['Stainless steel'], ['Single']), 800: (['Stainless steel'], ['Single'])},
 'kent': {400: (['Stainless steel'], ['Single']), 600: (['Stainless steel'], ['Single', 'Pair']), 800: (['Stainless steel'], ['Single', 'Pair'])},
 'kiev': {400: (['Stainless steel'], ['Single', 'Pair']), 600: (['Stainless steel'], ['Single', 'Pair']), 800: (['Stainless steel'], ['Single', 'Pair'])},
 'kobe': {600: (['Stainless steel'], ['Single']), 800: (['Stainless steel'], ['Single'])},
 'madrid': {300: (['Stainless steel', 'Matte black', 'Brass'], ['Pair']), 400: (['Silver', 'Matte black', 'Brass'], ['Single', 'Pair']),
            600: (['Stainless steel', 'Chrome', 'Matte black', 'Timber and stainless steel'], ['Single', 'Pair']),
            800: (['Stainless steel', 'Chrome', 'Matte black', 'Timber and stainless steel'], ['Single', 'Pair']),
            1000: (['Stainless steel', 'Chrome', 'Matte black', 'Timber and stainless steel'], ['Single', 'Pair']),
            1200: (['Stainless steel', 'Matte black'], ['Single', 'Pair']), 1500: (['Stainless steel', 'Matte black'], ['Pair']), 1800: (['Stainless steel', 'Matte black'], ['Pair'])},
 'maple': {400: (['Stainless steel', 'Matte black'], ['Pair']), 600: (['Stainless steel', 'Matte black'], ['Pair']), 800: (['Stainless steel', 'Matte black'], ['Pair'])},
 'mario': {400: (['Stainless steel'], ['Single']), 600: (['Stainless steel'], ['Single']), 800: (['Stainless steel'], ['Single'])},
 'mason': {600: (['Stainless steel', 'Matte black'], ['Single', 'Pair']), 800: (['Stainless steel', 'Matte black'], ['Single', 'Pair']), 1500: (['Stainless steel', 'Matte black'], ['Pair'])},
 'roxy': {600: (['Stainless steel'], ['Single', 'Pair']), 800: (['Stainless steel'], ['Single', 'Pair'])},
 'sam': {400: (['Stainless steel'], ['Single']), 600: (['Stainless steel'], ['Single']), 800: (['Stainless steel'], ['Single', 'Pair'])},
 'superior': {400: (['Stainless steel'], ['Pair']), 600: (['Stainless steel'], ['Pair']), 800: (['Stainless steel'], ['Pair'])},
 'suprano': {600: (['Stainless steel'], ['Single']), 800: (['Stainless steel'], ['Single'])},
 'tim': {1000: (['Timber'], ['Pair'])},
 'todd': {400: (['Stainless steel', 'Matte black'], ['Single'])},
 'trend': {300: (['Matte black'], ['Single', 'Pair']), 400: (['Matte black', 'Stainless steel'], ['Single', 'Pair']),
           600: (['Matte black', 'Stainless steel', 'Timber and stainless steel'], ['Single', 'Pair']),
           800: (['Matte black', 'Stainless steel', 'Chrome', 'Timber and stainless steel'], ['Single', 'Pair']), 1000: (['Matte black'], ['Pair'])},
 'trouble': {400: (['Stainless steel'], ['Single']), 600: (['Stainless steel'], ['Single', 'Pair']), 800: (['Stainless steel'], ['Pair'])},
 'vogue': {400: (['Stainless steel'], ['Pair']), 600: (['Stainless steel'], ['Pair'])},
 'williams': {800: (['Stainless steel'], ['Single', 'Pair'])},
}
LENGTH_CATS = [('pulls-300', 'Pull Handles under 400 mm', [300], 'Short entry pull handles, 300 mm.'),
               ('pulls-400', '400 mm Pull Handles', [400], 'Entry door pull handles, 400 mm long.'),
               ('pulls-600', '600 mm Pull Handles', [600], 'Entry door pull handles, 600 mm long: the most popular length for a standard entrance door.'),
               ('pulls-800', '800 mm Pull Handles', [800], 'Entry door pull handles, 800 mm long.'),
               ('pulls-1000', '1000 mm Pull Handles', [1000], 'Long entry door pull handles, 1000 mm.'),
               ('pulls-1200', '1200 mm Pull Handles', [1200], 'Long entry door pull handles, 1200 mm, for tall and pivot doors.'),
               ('pulls-1500', '1500 mm Pull Handles', [1500], 'Statement pull handles, 1500 mm, for tall and pivot doors.'),
               ('pulls-1800', '1800 mm Pull Handles', [1800], 'Full-height pull handles, 1800 mm, for oversized and pivot doors.')]

# plates and other hardware already in the catalogue: id -> render family
PLATES = {'rda-hw-charles': 'charles', 'rda-hw-blair': 'blair', 'rda-hw-dallas-half': 'dallas', 'rda-hw-carter-half': 'carter-half',
          'rda-hw-horbat-pull': 'horbat', 'rda-hw-yuma': 'yuma', 'rda-hw-carter-round': 'carter-round'}
HINGES = [  # id, name, family, size, finishes, options, description
    ('rda-hw-hinge-85x60', 'Standard hinge 85 × 60 mm', 'standard-85x60', '85 × 60 mm', ['Stainless steel', 'Matte black'], [],
     'Fixed-pin butt hinge with two leaves and five knuckles, for light internal doors.'),
    ('rda-hw-hinge-100x75', 'Standard hinge 100 × 75 mm', 'standard-100x75', '100 × 75 mm', ['Stainless steel', 'Matte black', 'Gun metal', 'Satin brass'], [],
     'Fixed-pin butt hinge with two leaves and five knuckles: the everyday size for internal doors.'),
    ('rda-hw-hinge-100x100', 'Standard hinge 100 × 100 mm', 'standard-100x100', '100 × 100 mm', ['Stainless steel', 'Matte black'], [],
     'Heavy fixed-pin butt hinge with wide leaves, for solid core and entrance doors.'),
    ('rda-hw-lift-off-hinge', 'Lift-off hinge 85 × 60 mm', 'lift-off-hinge', '85 × 60 mm', ['Stainless steel', 'Matte black'], ['Left', 'Right'],
     'Two-knuckle hinge with a fixed pin on one leaf, so the door lifts straight off without removing screws. Handed left or right.'),
    ('rda-hw-non-mortice-hinge', 'Non-mortice hinge 100 × 75 mm', 'non-mortice-hinge', '100 × 75 mm', ['Stainless steel', 'Matte black'], [],
     'One leaf folds inside the other, so the hinge fits without cutting a recess in the door or the jamb.'),
]
LOCKFAM = {'rda-hw-' + k: k for k in ['lons-square', 'fancy-square', 'messey-square', 'sun-square', 'boston-round', 'denmark-round', 'vigo-square',
                                       'madrid-round', 'milton-round', 'brighton-round', 'hampton-round', 'colorado-round']}

DESIGN_ORDER = ['minto', 'belrose', 'pymble', 'bexley', 'coogee', 'chatswood', 'rhodes', 'stanmore', 'ashcroft', 'auckland', 'boston', 'rockdale', 'dural', 'gosford',
                'hillston', 'austral', 'grafton', 'georgia', 'leppington', 'hamilton', 'kogarah', 'milan', 'marsden', 'soho', 'metro', 'deco-10s', 'deco-13s']
PRIMED = ['Primed, ready to paint', 'Timber finish']


def img_name(pid, *bits):
    return pid + ''.join('-' + slug(b) for b in bits if b) + '.jpg'


def pull_desc(fam, old):
    return old.get('rda-hw-%s-pull' % fam, {}).get('description', '')


def build(cat):
    """returns (new catalogue, hardware render jobs, door variant specs)"""
    old = {d['id']: d for d in cat['doors']}
    specs = {s['id']: s for s in json.load(open(os.path.join(ROOT, 'tools', 'specs', 'doors.json'))) + json.load(open(os.path.join(ROOT, 'tools', 'specs', 'doors2.json')))}
    jobs, dspecs, out = [], [], []
    need = set()

    def job(name, fam, fin, opt=''):
        if name not in need:
            need.add(name); jobs.append({'out': name, 'family': fam, 'finish': fin, 'option': opt})
        return HW + name

    def dvariant(base_id, name, **chg):
        if name in need: return DR + name
        need.add(name); s = json.loads(json.dumps(specs[base_id])); s.update(chg); s['id'] = name[:-4]; dspecs.append(s); return DR + name

    order = 0
    keep_cats, new_cats = OrderedDict((k['id'], k) for k in cat['categories']), []
    # ---------- doors: internal designs in four listings ----------
    ints = [old['rda-int-' + d] for d in DESIGN_ORDER]
    variants = [('grooved', 'rda-int-', '', 'Hollow core', 'Hollow core: light and good value, for bedrooms, robes and linen cupboards.'),
                ('solid-core', 'rda-solid-', ' SC', 'Solid core', 'Solid core: heavier, quieter and more solid to close than hollow core.'),
                ('semi-solid', 'rda-semi-', ' SEMI', 'Semi-solid core', 'Semi-solid core: a filled core that is quieter and sturdier than hollow core, at a lower weight than solid.'),
                ('laundry', 'rda-laundry-', ' EXT', 'Solid core, external grade', 'Solid core with an external-grade build for laundry and back-door openings.')]
    door_rows = {}
    for cid, prefix, csuf, core, coretext in variants:
        rows = []
        for d in ints:
            design = d['id'][len('rda-int-'):]
            base = d['description'].split('. Made in')[0].rstrip('.') + '.'
            primed = d['photo']
            fins = PRIMED if cid != 'laundry' else ['Primed, ready to paint']
            x = {'id': prefix + design, 'category': cid, 'code': d['code'] + csuf, 'name': d['name'], 'sizes': d['sizes'], 'timbers': [], 'finishes': fins,
                 'options': [], 'options_label': '', 'glass': '', 'type': 'Hinged', 'details': [['Core', core]], 'price': '', 'photo': primed,
                 'photo_note': 'Illustration', 'photos': [], 'popular': d.get('popular', False), 'new': False, 'hidden': False, 'stock': '', 'order': 0,
                 'description': base + ' ' + coretext}
            if cid != 'laundry':
                tim = dvariant('rda-int-' + design, 'rda-int-%s-timber.jpg' % design, finish='timber', wood='walnut')
                x['variant_photos'] = {'Primed, ready to paint': primed, 'Timber finish': tim}
                x['photos'] = [tim]
            if prefix == 'rda-int-':  # keep the existing record's admin fields
                for k in ('price', 'stock', 'popular', 'new', 'hidden'): x[k] = d.get(k, x[k])
            rows.append(x)
        door_rows[cid] = rows
    # ---------- Moda: finish x glass pictures ----------
    for d in cat['doors']:
        if d['category'] == 'moda':
            n = d['id'].split('-')[-1]; sid = 'rda-moda-' + n
            gl = 'rda-moda-%s-glass' % n
            vp = {}
            for fin, fkey in (('American oak veneer', 'oak'), ('Primed, ready to paint', 'primed')):
                look = {'finish': 'timber', 'wood': 'maple'} if fkey == 'oak' else {'finish': 'paint', 'color': '#f3f2ee'}
                vp[fin + ' | Solid'] = DR + sid + '.jpg' if fkey == 'oak' else dvariant(sid, '%s-primed.jpg' % sid, **look)
                if gl in specs:
                    vp[fin + ' | Clear glass'] = DR + gl + '.jpg' if fkey == 'oak' else dvariant(gl, '%s-primed.jpg' % gl, **look)
                    gs = json.loads(json.dumps(specs[gl]['parts']))
                    for p in gs:
                        if p.get('t') in ('glass', 'arch'): p['style'] = 'frosted'
                    vp[fin + ' | Translucent glass'] = dvariant(gl, '%s-%s-translucent.jpg' % (sid, fkey), parts=gs, **look)
            d['variant_photos'] = vp
            d['photos'] = [p for p in (vp.get('American oak veneer | Clear glass'), vp.get('Primed, ready to paint | Solid')) if p]
    # ---------- Hume: model names, Hampton glass pictures ----------
    for d in cat['doors']:
        m = re.match(r'rda-hume-(sor|hmc|ham)(\d+)$', d['id'])
        if not m: continue
        kind, n = m.groups()
        d['name'] = {'sor': 'Sorrento %s', 'hmc': 'HMC %s', 'ham': 'Hampton %s'}[kind] % n
        if kind == 'ham' and 'rda-hume-ham%s-glass' % n in specs:
            gl = 'rda-hume-ham%s-glass' % n
            gs = json.loads(json.dumps(specs[gl]['parts']))
            for p in gs:
                if p.get('t') in ('glass', 'arch'): p['style'] = 'frosted'
            d['variant_photos'] = {'Solid': d['photo'], 'Clear glass': DR + gl + '.jpg', 'Translucent glass': dvariant(gl, 'rda-hume-ham%s-translucent.jpg' % n, parts=gs)}
            d['photos'] = [DR + gl + '.jpg', d['variant_photos']['Translucent glass']]
    # ---------- pull handles by length ----------
    pull_rows = {c[0]: [] for c in LENGTH_CATS}
    for fam in sorted(PULLS):
        for Lmm, (fins, sold) in sorted(PULLS[fam].items()):
            cid = [c[0] for c in LENGTH_CATS if Lmm in c[2]][0]
            pid = 'rda-hw-%s-pull-%d' % (fam, Lmm)
            vp = OrderedDict()
            for fin in fins:
                for so in sold:
                    vp[fin + ' | ' + so] = job(img_name('rda-hw-%s-pull' % fam, fin, so if so == 'Pair' else ''), fam, fin, so)
                vp[fin] = vp[fin + ' | ' + sold[0]]
            first = vp[fins[0] + ' | ' + sold[0]]
            o = old.get('rda-hw-%s-pull' % fam, {})
            pull_rows[cid].append({'id': pid, 'category': cid, 'code': 'RDA %s %d' % (fam.upper(), Lmm), 'name': '%s %d mm pull handle' % (fam.capitalize(), Lmm),
                                   'description': pull_desc(fam, old) + ' Sold %s.' % (' or '.join(s.lower() for s in sold) if len(sold) > 1 else ('as a pair, one each side of the door' if sold == ['Pair'] else 'singly')),
                                   'sizes': ['%d mm' % Lmm], 'timbers': [], 'finishes': fins, 'options': sold, 'options_label': 'Sold as', 'glass': '', 'type': '',
                                   'details': [['Length', '%d mm' % Lmm]], 'price': '', 'photo': first, 'photo_note': 'Illustration', 'photos': [],
                                   'popular': o.get('popular', False) and Lmm == 600, 'new': False, 'hidden': False, 'stock': '', 'order': 0, 'variant_photos': dict(vp)})
    # ---------- plates, locks, hinges ----------
    for d in cat['doors']:
        if d['id'] in PLATES:
            fam = PLATES[d['id']]; vp = OrderedDict()
            d['category'] = 'plate-pulls'
            for fin in d['finishes']:
                if fam == 'yuma':
                    for op in d['options']: vp[fin + ' | ' + op] = job(img_name(d['id'], fin, op), fam, fin, op)
                    vp[fin] = vp[fin + ' | ' + d['options'][0]]
                else:
                    vp[fin] = job(img_name(d['id'], fin), fam, fin)
            d['variant_photos'] = dict(vp); d['photo'] = list(vp.values())[0]
        if d['id'] in LOCKFAM:
            fam = LOCKFAM[d['id']]; vp = OrderedDict()
            for fin in d['finishes']:
                for op in d['options']: vp[fin + ' | ' + op] = job(img_name(d['id'], fin.split(' (')[0], op), fam, fin, op)
                vp[fin] = vp[fin + ' | ' + d['options'][0]]
            d['variant_photos'] = dict(vp); d['photo'] = list(vp.values())[0]; d['photos'] = []
            d['options_label'] = 'Function'
    hinge_rows = []
    for hid, name, fam, size, fins, opts, desc in HINGES:
        vp = OrderedDict((fin, job(img_name('rda-hw-' + fam, fin), fam, fin)) for fin in fins)
        o = old.get(hid, {})
        hinge_rows.append({'id': hid, 'category': 'hinges', 'code': 'RDA ' + name.upper().replace(' × ', 'X').replace(' MM', '').replace('STANDARD HINGE', 'HINGE'),
                           'name': name, 'description': desc, 'sizes': [size], 'timbers': [], 'finishes': fins, 'options': opts,
                           'options_label': 'Hand' if opts else '', 'glass': '', 'type': '', 'details': [], 'price': o.get('price', ''), 'photo': list(vp.values())[0],
                           'photo_note': 'Illustration', 'photos': [], 'popular': False, 'new': False, 'hidden': False, 'stock': o.get('stock', ''), 'order': 0,
                           'variant_photos': dict(vp)})
    # ---------- assemble ----------
    cats = OrderedDict()
    def addcat(cid, name=None, intro=None, group=None):
        k = dict(keep_cats.get(cid, {'id': cid}))
        if name: k['name'] = name
        if intro is not None: k['intro'] = intro
        if group: k['group'] = group
        cats[cid] = k
    for cid in ['premium', 'entrance', 'builder', 'glass-lite', 'feature', 'cedar', 'fibreglass', 'interior', 'french']: addcat(cid)
    addcat('grooved', 'Internal Hollow Doors', 'Flush internal doors with routed groove designs on a hollow core. Primed ready to paint, or in a timber finish.')
    addcat('solid-core', 'Internal Solid Core Doors', 'The same groove designs on a solid core: heavier, quieter and more solid to close. Primed or timber finish.')
    addcat('semi-solid', 'Internal Semi-Solid Doors', 'Groove and feature designs on a semi-solid core: quieter and sturdier than hollow core, lighter than solid.')
    for cid in ['moda', 'brand', 'barn']: addcat(cid)
    addcat('laundry', 'External Laundry Doors', 'Solid core, external-grade doors in the same groove designs, for laundries and back doors.')
    for cid, name, _, intro in LENGTH_CATS: addcat(cid, name, intro, 'hardware')
    addcat('plate-pulls', 'Door Pull Plates', None, 'hardware')
    addcat('lever-sets', 'Internal Door Locks', 'Lever sets on round and square roses in matte black (push-button privacy) or stainless steel (turn-button privacy): passage, privacy, entrance, dummy, combination and deadlock.', 'hardware')
    addcat('hinges', 'Door Hinges', 'Standard, lift-off and non-mortice hinges in stainless steel, matte black, gun metal and satin brass.', 'hardware')
    addcat('cavity-sliders', None, None, 'hardware')
    for cid, k in keep_cats.items():
        if cid not in cats and k.get('group') == 'timber': cats[cid] = k
    drop = {'pull-handles'}
    for cid in keep_cats:
        if cid not in cats and cid not in drop: raise SystemExit('category lost: ' + cid)
    # products, in range order
    by = OrderedDict((cid, []) for cid in cats)
    removed = set('rda-hw-%s-pull' % f for f in PULLS) | {'rda-hw-standard-hinge', 'rda-hw-lift-off-hinge', 'rda-hw-non-mortice-hinge'} | set(old[k]['id'] for k in old if k.startswith('rda-int-'))
    for d in cat['doors']:
        if d['id'] in removed: continue
        by[d['category']].append(d)
    for cid, rows in door_rows.items(): by[cid] = (rows + by[cid]) if cid != 'semi-solid' else (rows + by[cid])
    for cid, rows in pull_rows.items(): by[cid] = rows
    by['hinges'] = hinge_rows
    doors = []
    for cid, rows in by.items():
        for d in rows:
            order += 1; d['order'] = order; doors.append(d)
    ids = [d['id'] for d in doors]; codes = [d['code'] for d in doors]
    assert len(ids) == len(set(ids)), [i for i in ids if ids.count(i) > 1][:5]
    assert len(codes) == len(set(codes)), [i for i in codes if codes.count(i) > 1][:5]
    for k, rows in by.items():
        if not rows: raise SystemExit('empty range ' + k)
    new = dict(cat); new['categories'] = list(cats.values()); new['doors'] = doors
    return new, jobs, dspecs


if __name__ == '__main__':
    cat = json.load(open(CAT))
    new, jobs, dspecs = build(cat)
    if sys.argv[1] == 'jobs':
        json.dump(jobs, open(os.path.join(ROOT, 'tools', 'specs', 'hw3d-jobs.json'), 'w'), indent=0)
        json.dump(dspecs, open(os.path.join(ROOT, 'tools', 'specs', 'door-variants.json'), 'w'), indent=0)
        print(len(jobs), 'hardware pictures,', len(dspecs), 'door pictures,', len(new['doors']), 'listings,', len(new['categories']), 'ranges')
    elif sys.argv[1] == 'apply':
        miss = set()
        for d in new['doors']:
            for p in [d['photo']] + d.get('photos', []) + list(d.get('variant_photos', {}).values()):
                if p.startswith('/static/') and not os.path.exists(os.path.join(ROOT, p.lstrip('/'))): miss.add(p)
        if miss: raise SystemExit('missing pictures: %d e.g. %s' % (len(miss), sorted(miss)[:5]))
        json.dump(new, open(CAT, 'w'), indent=1, ensure_ascii=False)
        print('catalogue:', len(new['doors']), 'listings,', len(new['categories']), 'ranges')
