"""Adds the full product range (rendered illustrations) to data/catalogue.json.
Run once: python3 tools/add_ranges.py. Products already in the catalogue (same id) are left alone."""
import json, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CAT = os.path.join(ROOT, 'data', 'catalogue.json')
doors = json.load(open(os.path.join(ROOT, 'tools/specs/doors.json')))
hw = json.load(open(os.path.join(ROOT, 'tools/specs/hardware.json')))

INT_SIZES = ['2040 × 620 × 35 mm', '2040 × 720 × 35 mm', '2040 × 770 × 35 mm', '2040 × 820 × 35 mm', '2040 × 870 × 35 mm', '2340 × 820 × 35 mm']
ENT_SIZES = ['2040 × 820 × 40 mm', '2040 × 870 × 40 mm', '2040 × 920 × 40 mm', '2340 × 920 × 40 mm', '2340 × 1020 × 40 mm', '2340 × 1200 × 40 mm']
PAINT = ['Primed, ready to paint', 'Painted white']
CORES = ['Hollow core', 'Semi-solid core', 'Solid core', 'Solid core, external laundry']

CATS = [
    ('builder', 'Builder Entrance Doors', '', 'Good-value timber entrance doors with glass slots and lites, for new builds, renovations and investment homes.'),
    ('glass-lite', 'Classic Glass-Lite Doors', '', 'Traditional entrance doors with glass lites over a raised bottom panel, painted or in timber.'),
    ('feature', 'Feature Entrance Doors', '', 'Timber entrance doors with feature glass, grooved boards and raised panels.'),
    ('cedar', 'Cedar Entrance Doors', '', 'Western red cedar entrance doors in board, batten and patterned designs, hinged or pivot.'),
    ('fibreglass', 'Fibreglass Pivot Doors', '', 'Low-maintenance fibreglass pivot doors that will not warp, swell or rot, with grooved designs and long pulls.'),
    ('grooved', 'Grooved Internal Doors', '', 'Flush internal doors with routed groove designs. Hollow core, semi-solid or solid core, primed or painted.'),
    ('semi-solid', 'Semi-Solid Feature Doors', '', 'Internal doors with angled and staggered groove patterns on a semi-solid core: quieter and sturdier than hollow core.'),
    ('brand', 'Hume & Corinthian Doors', '', 'Moulded-panel, shaker and glass internal doors from Hume Doors and Corinthian, ordered through us.'),
    ('pull-handles', 'Pull Handles', 'hardware', 'Entrance door pull handles in stainless steel, black, brass and timber, from 300 mm to full height.'),
    ('plate-pulls', 'Plate Pulls', 'hardware', 'Round, half-round and square plate pulls: a bold feature for pivot and statement doors.'),
    ('lever-sets', 'Lever Sets', 'hardware', 'Door levers on round and square roses: passage, privacy, entrance and dummy sets.'),
    ('hinges', 'Hinges', 'hardware', 'Door hinges for internal and entrance doors.'),
    ('cavity-sliders', 'Cavity Sliders', 'hardware', 'Cavity slider kits so a door slides into the wall, with flush-jamb and flush-pull options.'),
]
RANGE = {'Builder Range': 'builder', 'Pearl Range': 'glass-lite', 'Silver Range': 'feature', 'Diamond Range (Cedar Door)': 'cedar',
         'Gold Range (FIBER GLASS)': 'fibreglass', 'Internal designs': 'grooved', 'Semi-solid styles': 'semi-solid',
         'Hume semi-solid': 'brand', 'Brand ranges': 'brand', 'Pull handles': 'pull-handles', 'Plate pulls': 'plate-pulls',
         'Lever sets': 'lever-sets', 'Hinges': 'hinges', 'Cavity sliders': 'cavity-sliders'}
BRAND = {  # id: (code, name, brand, finishes)
    'rda-hume-hmc': ('HUME HMC', 'Solid moulded door', 'Hume Doors', ['Primed, ready to paint']),
    'rda-hume-hampton': ('HUME HAMPTON', 'Hampton shaker door', 'Hume Doors', ['Primed, ready to paint']),
    'rda-hume-hampton-glass': ('HUME HAMPTON GLASS', 'Hampton glass door', 'Hume Doors', ['Primed, ready to paint']),
    'rda-moda-american-oak': ('CORINTHIAN MODA OAK', 'Moda American oak door', 'Corinthian', ['American oak veneer, clear finish', 'American oak veneer, raw']),
    'rda-moda-prime': ('CORINTHIAN MODA PRIME', 'Moda primed door', 'Corinthian', ['Primed, ready to paint']),
    'rda-moda-glass': ('CORINTHIAN MODA GLASS', 'Moda glass door', 'Corinthian', ['American oak veneer, clear finish', 'Primed, ready to paint']),
}
NEW = {'rda-ent-titan', 'rda-ent-7cedar', 'rda-ent-grange-fiber-glass-door', 'rda-int-kogarah'}


def sent(t):
    t = (t or '').strip()
    return t if not t or t.endswith('.') else t + '.'


def door(x, i):
    rid = RANGE[x['range']]; nm = x['name']; d = {'id': x['id'], 'category': rid, 'sizes': [], 'timbers': [], 'finishes': [], 'options': [],
        'glass': x.get('glass') or '', 'type': x.get('type') or 'Hinged', 'details': [], 'price': '', 'photo': '/static/img/doors/' + x['id'] + '.jpg',
        'photo_note': 'Illustration', 'photos': [], 'popular': False, 'new': x['id'] in NEW, 'hidden': False, 'stock': '', 'order': 100 + i}
    desc = sent(x.get('desc'))
    if rid == 'grooved':
        d.update(code='RDA ' + nm.upper(), name=nm, sizes=INT_SIZES, finishes=PAINT, options=CORES, options_label='Core')
        desc += ' Made in hollow core, semi-solid or solid core, and as a solid-core external laundry door.'
    elif rid == 'semi-solid':
        nm = nm.replace(' Style', '')
        d.update(code='RDA ' + nm.upper(), name=nm + ' feature door', sizes=INT_SIZES, finishes=PAINT, details=[['Core', 'Semi-solid']])
        desc += ' Semi-solid core, primed or painted.'
    elif x['id'] in BRAND:
        c, n, b, f = BRAND[x['id']]; d.update(code=c, name=n, sizes=INT_SIZES, finishes=f, details=[['Brand', b]])
    elif x['id'].startswith('rda-hume-sor'):
        d.update(code=nm.upper(), name='Moulded panel door', sizes=INT_SIZES, finishes=['Primed, ready to paint'], details=[['Brand', 'Hume Doors'], ['Core', 'Semi-solid']])
    elif x['id'] == 'rda-internal-glass':
        d.update(code='RDA IG10', name='Ten-lite glass door', sizes=INT_SIZES, category='interior')
        desc += ' A bright internal door for living areas, studies and laundries.'
    elif rid == 'fibreglass':
        d.update(code='RDA ' + nm.upper() + ' FG', name=nm + ' fibreglass door', finishes=['Black', 'Charcoal'], details=[['Material', 'Fibreglass']])
        desc += ' Made to your opening size.'
    elif rid == 'cedar':
        d.update(code='RDA ' + nm.upper(), name=nm, finishes=['Natural cedar, clear oil', 'Stained cedar', 'Raw, ready to finish'], details=[['Timber', 'Western red cedar']],
                 sizes=ENT_SIZES if d['type'] == 'Hinged' else [])
        if d['type'] == 'Pivot': desc += ' Pivot doors are made to your opening size.'
    elif rid == 'glass-lite':
        d.update(code='RDA ' + nm.upper(), name=nm + (' painted door' if 'paint' in x['id'] else ' timber door'), sizes=ENT_SIZES)
        if 'paint' in x['id']: d['finishes'] = PAINT
    else:  # builder, feature
        d.update(code='RDA ' + nm.upper(), name=nm, sizes=ENT_SIZES)
    if d['glass'] == 'Translucent': d['glass'] = 'Frosted'
    d['description'] = desc
    return d


def hardware(x, i):
    rid = RANGE[x['range']]; code = x['id'][len('rda-hw-'):].replace('-', ' ').upper()
    name = x['name'][0].upper() + x['name'][1:]
    return {'id': x['id'], 'code': 'RDA ' + code, 'name': name, 'category': rid, 'description': sent(x.get('desc')),
            'sizes': x.get('sizes') or [], 'timbers': [], 'finishes': x.get('finishes') or [], 'options': x.get('options') or [],
            'options_label': {'lever-sets': 'Function', 'cavity-sliders': 'Type'}.get(rid, 'Option'), 'glass': '', 'type': '', 'details': [],
            'price': '', 'photo': '/static/img/hardware/' + x['id'] + '.jpg', 'photo_note': 'Illustration', 'photos': [],
            'popular': False, 'new': False, 'hidden': False, 'stock': '', 'order': 100 + i}


cat = json.load(open(CAT))
have = {k['id'] for k in cat['categories']}
for cid, nm, g, intro in CATS:
    if cid not in have:
        k = {'id': cid, 'name': nm, 'intro': intro}
        if g: k['group'] = g
        cat['categories'].append(k)
ids = {d['id'] for d in cat['doors']}
added = [door(x, i) for i, x in enumerate(doors)] + [hardware(x, i) for i, x in enumerate(hw)]
added = [d for d in added if d['id'] not in ids]
cat['doors'] += added
json.dump(cat, open(CAT, 'w'), ensure_ascii=False, indent=2)
print('added', len(added), 'total', len(cat['doors']), 'ranges', len(cat['categories']))
