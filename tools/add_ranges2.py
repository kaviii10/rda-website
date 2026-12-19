"""Second pass of the product range: barn, French & Regal, Corinthian Moda and Hume door families, more lock
families, and architraves, skirting and mouldings. Run after add_ranges.py:  python3 tools/add_ranges2.py
Products already in the catalogue keep any edits; only missing ones are added. Safe to run again."""
import json, os, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CAT = os.path.join(ROOT, 'data', 'catalogue.json')
SPEC = lambda n: json.load(open(os.path.join(ROOT, 'tools', 'specs', n)))

INT_SIZES = ['2040 × 620 × 35 mm', '2040 × 720 × 35 mm', '2040 × 770 × 35 mm', '2040 × 820 × 35 mm', '2040 × 870 × 35 mm', '2340 × 820 × 35 mm']
ENT_SIZES = ['2040 × 820 × 40 mm', '2040 × 870 × 40 mm', '2040 × 920 × 40 mm', '2340 × 920 × 40 mm', '2340 × 1020 × 40 mm', '2340 × 1200 × 40 mm']
PAINT = ['Primed, ready to paint', 'Painted white']
TRIM = ['Primed, ready to paint', 'Raw, ready to stain']
GLASS_OPTS = ['Solid', 'Clear glass', 'Translucent glass']

CATS = [  # id, name, group, intro, insert after
    ('barn', 'Barn Doors', '', 'Sliding barn doors that run on a track fixed to the wall above the opening, so no cavity is needed.', 'semi-solid'),
    ('french', 'French & Regal Glass Doors', '', 'Timber glass doors with divided lites, and sidelights to match.', 'barn'),
    ('moda', 'Corinthian Moda Doors', '', 'Corinthian Moda internal doors in American oak veneer or primed: solid, or with clear or translucent glass.', 'french'),
    ('architraves', 'Architraves & Skirting', 'timber', 'Everyday architraves and skirting in standard sizes.', None),
    ('art-deco', 'Art Deco & Modern Profiles', 'timber', 'Clean, simple profiles for modern and Art Deco homes. Made to order for skirting or architraves.', None),
    ('edwardian', 'Edwardian & Federation Profiles', 'timber', 'Stepped and moulded profiles in the Edwardian and Federation style, for skirting or architraves.', None),
    ('hampton-bungalow', 'Hampton & Bungalow Profiles', 'timber', 'Soft, relaxed profiles for Hamptons and bungalow-style homes, for skirting or architraves.', None),
    ('victorian', 'Victorian & Colonial Profiles', 'timber', 'Deep, detailed profiles for Victorian and colonial homes, for skirting or architraves.', None),
    ('chair-rails', 'Chair Rails', 'timber', 'Chair rails run around the room at seat height to protect the wall and finish a panelled look.', None),
    ('picture-rails', 'Picture Rails', 'timber', 'Picture rails fixed near the ceiling, so pictures hang without nails in the wall.', None),
    ('mouldings', 'Mouldings & Trims', 'timber', 'Cornices, nosings, beads, jambs, linings and corner blocks.', None),
]
MCAT = {'art-deco-modern': 'art-deco', 'edwardian-federation': 'edwardian', 'hampton-bungalow': 'hampton-bungalow', 'victorian-colonial': 'victorian',
        'chair-rails': 'chair-rails', 'picture-rails': 'picture-rails', 'mouldings': 'mouldings', 'standard': 'architraves'}
MDESC = {'art-deco': 'A clean-lined profile for modern and Art Deco homes.', 'edwardian': 'A stepped, moulded profile in the Edwardian and Federation style.',
         'hampton-bungalow': 'A soft profile for Hamptons and bungalow-style homes.', 'victorian': 'A deep, detailed profile for Victorian and colonial homes.',
         'chair-rails': 'A chair rail for seat height around the room.', 'picture-rails': 'A picture rail for fixing near the ceiling.',
         'mouldings': 'A timber moulding.', 'architraves': 'A standard architrave that also suits skirting.'}
REMOVE = ['rda-moda-american-oak', 'rda-moda-prime', 'rda-moda-glass', 'rda-hume-hmc', 'rda-hume-hampton', 'rda-hume-hampton-glass', 'rda-hw-radius-hinge']


def base(i, **kw):
    d = {'sizes': [], 'timbers': [], 'finishes': [], 'options': [], 'glass': '', 'type': '', 'details': [], 'price': '', 'photo_note': 'Illustration',
         'photos': [], 'popular': False, 'new': False, 'hidden': False, 'stock': '', 'order': 400 + i}
    d.update(kw); return d


def sent(t):
    t = (t or '').strip(); return t if not t or t.endswith('.') else t + '.'


def doors2():
    path = os.path.join(ROOT, 'tools', 'specs', 'doors2.json')
    if not os.path.exists(path): return []
    out, specs = [], json.load(open(path))
    glass = {x['id'][:-len('-glass')]: x for x in specs if x['id'].endswith('-glass')}
    for i, x in enumerate(s for s in specs if not s['id'].endswith('-glass')):
        img = '/static/img/doors/' + x['id'] + '.jpg'; g = glass.get(x['id'])
        photos = ['/static/img/doors/' + g['id'] + '.jpg'] if g else []
        desc = sent(x.get('desc'))
        if x['id'].startswith('rda-barn-'):
            out.append(base(i, id=x['id'], code='RDA ' + x['name'].upper(), name=x['name'] + ' barn door', category='barn', type='Barn slider', glass=x.get('glass', ''),
                            finishes=PAINT if x.get('finish') == 'paint' else [], description=desc + ' Made to your opening size.', photo=img))
        elif x['id'].startswith('rda-fr-'):
            side = 'sidelight' in x['id'] or 'side-lite' in x['id']
            out.append(base(i, id=x['id'], code='RDA ' + x['name'].upper(), name=x['name'], category='french', type='Sidelight' if side else (x.get('type') or 'Hinged'),
                            glass=x.get('glass', ''), finishes=PAINT if x.get('finish') == 'paint' else [], sizes=[] if side else ENT_SIZES, description=desc, photo=img))
        elif x['id'].startswith('rda-moda-'):
            n = str(x.get('design', x['name'].split()[-1]))
            out.append(base(i, id=x['id'], code='MODA ' + n, name='Moda ' + n + ' door', category='moda', type='Hinged', finishes=['American oak veneer', 'Primed, ready to paint'],
                            options=GLASS_OPTS if g else ['Solid'], options_label='Style', sizes=INT_SIZES, photo=img, photos=photos,
                            details=[['Brand', 'Corinthian'], ['Supplier codes', ', '.join(x.get('codes', []))]] if x.get('codes') else [['Brand', 'Corinthian']],
                            description=desc + (' Available solid, or with clear or translucent glass.' if g else ' Solid door.')))
        elif x['id'].startswith('rda-hume-hmc'):
            out.append(base(i, id=x['id'], code=x['name'].upper(), name='Solid moulded door', category='brand', type='Hinged', finishes=['Primed, ready to paint'],
                            sizes=INT_SIZES, photo=img, details=[['Brand', 'Hume Doors'], ['Core', 'Solid']], description=desc))
        elif x['id'].startswith('rda-hume-ham'):
            code = 'HUME ' + str(x.get('design', '')).upper() if x.get('design') else x['name'].upper()
            out.append(base(i, id=x['id'], code=code, name='Hampton door', category='brand', type='Hinged', finishes=['Primed, ready to paint'],
                            options=GLASS_OPTS if g else ['Solid'], options_label='Style', sizes=INT_SIZES, photo=img, photos=photos,
                            details=[['Brand', 'Hume Doors']], description=desc + (' Available solid, or with clear or translucent glass.' if g else '')))
    return out


def mouldings():
    out = []
    for i, x in enumerate(SPEC('mouldings.json')):
        k = MCAT[x['cat'].rstrip('/').split('/')[-1]] if x['cat'] != 'standard' else 'architraves'
        t = x['title'].replace('2.0', ' 2.0').replace('1.0', ' 1.0').replace('NSW Conlonial', 'NSW Colonial')
        nm = t if k in ('mouldings', 'architraves') else t + {'chair-rails': ' chair rail', 'picture-rails': ' picture rail'}.get(k, ' profile')
        code = 'RDA ' + (x['id'][len('rda-arch-'):] if k == 'architraves' else x['id'][len('rda-mould-'):]).upper().replace('-', ' ')
        sizes = [re.sub(r'^(\S+) × (\S+) mm$', lambda m: m.group(2) + ' × ' + m.group(1) + ' mm', s) if k != 'architraves' else s for s in x.get('sizes', [])]
        out.append(base(i, id=x['id'], code=code, name=nm, category=k, finishes=TRIM, sizes=sizes, photo='/static/img/mouldings/' + x['id'] + '.jpg',
                        details=[['Size format', 'width × thickness, in mm']], description=MDESC[k] + (' Made to order in the sizes listed.' if k != 'architraves' else ' Sold by the length.')))
    return out


def locks(cat):
    L = SPEC('locks.json'); have = {d['id']: d for d in cat['doors']}; out = []
    for i, x in enumerate(L):
        fins = (['Matte black (push-button privacy)'] if x.get('push') else []) + (['Stainless steel (turn-button privacy)'] if x.get('turn') else [])
        opts = ['Passage', 'Privacy', 'Entrance', 'Dummy', 'Combination'] + (['Deadlock'] if x.get('deadlock') else [])
        if x['id'] in have:  # existing family: correct its finishes and functions, add the stainless photo
            d = have[x['id']]; d['finishes'] = fins; d['options'] = opts
            if x.get('turn') and x.get('push'): d['photos'] = ['/static/img/hardware/' + x['id'] + '-ss.jpg']
            continue
        out.append(base(i, id=x['id'], code='RDA ' + x['id'][len('rda-hw-'):].upper().replace('-', ' '), name=x['name'], category='lever-sets', finishes=fins,
                        options=opts, options_label='Function', description=sent(x['desc']) + ' Passage, privacy, entrance, dummy and combination sets.',
                        photo='/static/img/hardware/' + x['id'] + '.jpg'))
    return out


cat = json.load(open(CAT))
cat['doors'] = [d for d in cat['doors'] if d['id'] not in REMOVE]
for k in cat['categories']:
    if k['id'] == 'brand': k['name'] = 'Hume Doors'; k['intro'] = 'Hume moulded, HMC and Hampton internal doors, ordered through us.'
    if k['id'] == 'lever-sets': k['name'] = 'Door Locks & Lever Sets'; k['intro'] = 'Lever sets on round and square roses: passage, privacy, entrance, dummy, combination and deadlock, in black or stainless steel.'
ids = [k['id'] for k in cat['categories']]
for cid, nm, g, intro, after in CATS:
    if cid in ids: continue
    k = {'id': cid, 'name': nm, 'intro': intro}
    if g: k['group'] = g
    pos = ids.index(after) + 1 if after in ids else len(ids)
    cat['categories'].insert(pos, k); ids.insert(pos, cid)
new = locks(cat) + doors2() + mouldings()
have = {d['id'] for d in cat['doors']}
added = [d for d in new if d['id'] not in have]
cat['doors'] += added
json.dump(cat, open(CAT, 'w'), ensure_ascii=False, indent=2)
print('added', len(added), 'total', len(cat['doors']), 'ranges', len(cat['categories']))
