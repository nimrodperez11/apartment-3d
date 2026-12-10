#!/usr/bin/env python3
"""Rebuild src/ikea-catalog.json from ikea.com/il product pages.

Usage:  python3 scripts/fetch-ikea.py            (writes src/ikea-catalog.json)
        python3 scripts/fetch-ikea.py --only=lamp,rug   (re-reads only these categories, keeps the rest)
        python3 scripts/fetch-ikea.py --dry-run  (prints, writes nothing)

For each category it opens the IKEA Israel category page, then reads every product page it keeps:
name and description from the page heading, price from the page's product data (checked against the
price shown on the page), and width / depth / height from the page's measurements table.
Products without a price or without full measurements are skipped. Only names, sizes, prices and
links are kept: no images, models or other IKEA material.
"""
import html, json, re, sys, time, urllib.request, datetime, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'src', 'ikea-catalog.json')
BASE = 'https://www.ikea.com'
UA = 'apartment-3d catalog builder (personal, non-commercial)'
DELAY = 0.4  # seconds between requests

# catalog category -> (IKEA category pages, how many products, preferred series first, words that rule a product out)
CATS = {
    'sofa':       (['/il/he/cat/sofas-fu003/', '/il/he/cat/corner-sofas-10671/'], 40, ['KIVIK', 'FRIHETEN', 'SÖDERHAMN', 'EKTORP'], ['כיסוי', 'ריפוד', 'רגל', 'כרית', 'הדום', 'מודול', 'יחידת', 'יחידה']),
    'armchair':   (['/il/he/cat/fabric-armchairs-10687/', '/il/he/cat/armchairs-chaise-longues-fu006/'], 22, ['POÄNG', 'STRANDMON', 'EKTORP'], ['כיסוי', 'ריפוד', 'כרית', 'הדום', 'רגל']),
    'bed':        (['/il/he/cat/double-beds-16284/', '/il/he/cat/single-beds-16285/'], 30, ['MALM', 'HEMNES', 'NORDLI', 'SLATTUM'], ['כיסוי', 'ריפוד', 'מזרן', 'בסיס', 'קרש', 'רגל', 'מגירה', 'ראש מיטה']),
    'mattress':   (['/il/he/cat/mattresses-bm002/'], 15, [], ['כיסוי', 'מגן', 'רפידה', 'רפידת', 'פוף']),
    'nightstand': (['/il/he/cat/bedside-tables-20656/'], 20, ['MALM', 'HEMNES', 'NORDLI'], []),
    'wardrobe':   (['/il/he/cat/pax-system-19086/', '/il/he/cat/solitaire-wardrobes-43631/'], 25, ['PAX', 'BRIMNES'], ['דלת', 'מגירה', 'מדף', 'מוט', 'סל', 'תאורה', 'ידית', 'ציר', 'מגש', 'תוספת', 'מתלה']),
    'dresser':    (['/il/he/cat/chests-of-drawers-10451/'], 25, ['MALM', 'HEMNES'], []),
    'shelf':      (['/il/he/cat/bookcases-10382/', '/il/he/cat/shelving-units-11465/'], 30, ['KALLAX', 'BILLY'], ['דלת', 'מגירה', 'תוספת', 'מדף נוסף', 'תאורה', 'קופסה', 'סל', 'תושבת']),
    'tv':         (['/il/he/cat/tv-benches-10810/', '/il/he/cat/besta-tv-benches-12153/'], 20, ['BESTÅ', 'LACK'], []),
    'coffee':     (['/il/he/cat/coffee-tables-10716/', '/il/he/cat/side-tables-10717/'], 25, ['LACK'], []),
    'dining':     (['/il/he/cat/dining-tables-21825/'], 20, [], ['רגל', 'משטח']),
    'chair':      (['/il/he/cat/dining-chairs-25219/', '/il/he/cat/desk-chairs-for-home-20653/'], 25, [], ['כיסוי', 'כרית', 'ריפוד']),
    'desk':       (['/il/he/cat/desks-for-home-20651/'], 20, ['MICKE', 'ALEX'], ['רגל', 'משטח']),
    'rug':        (['/il/he/cat/large-medium-rugs-10692/'], 20, [], ['תחתית', 'רפידה']),
    'lamp':       (['/il/he/cat/floor-lamps-10731/'], 20, [], ['אהיל ל', 'בסיס ל', 'נורת לד ']),
}
# Named series that the category pages do not list: found in IKEA's product sitemap by address, and read first.
FROM_SITEMAP = {
    'sofa': [r'kivik-[23]-seat-sofa-', r'kivik-corner-sofa-', r'friheten-[a-z0-9-]*sofa'],
    'bed': [r'nordli-bed-'],
    'wardrobe': [r'brimnes-wardrobe-'],
}
_sitemap = []


def sitemap_links(patterns):
    if not _sitemap:
        index = get('/sitemaps/sitemap.xml')
        for path in re.findall(r'https://www\.ikea\.com(/sitemaps/prod-he-IL_\d+\.xml)', index):
            xml = get(path)
            if not xml:
                break
            _sitemap.extend(dict.fromkeys(re.findall(r'https://www\.ikea\.com(/il/he/p/[a-z0-9-]+-s?\d{8}/)', xml)))
    return [u for pat in patterns for u in _sitemap if re.search('/p/' + pat, u)]


VARIANTS = 2  # at most this many colours of the same product and size
PER_SERIES = 0.2  # at most this share of a category from one series (so the list has variety)

# colour words from the product description -> hex (most specific first)
COLOURS = [
    ('אפור כהה', '#55575b'), ('אפור בהיר', '#c8c8c4'), ('אפור-ירוק', '#8a9488'), ('אפור-בז', '#b9b1a3'), ('אפור', '#8e8f91'),
    ('אוף-ווייט', '#ede9de'), ('אוף ווייט', '#ede9de'), ('קרם', '#eee3cc'), ('לבן אוף', '#ede9de'), ('לבן', '#f2f1ec'), ('שחור-חום', '#3b302a'), ('שחור', '#26262a'),
    ('בז\' כהה', '#b8a587'), ('בז\'', '#d9cbb0'), ('אלון צבוע לבן', '#e3d8c6'), ('אפקט אלון', '#c7a77c'), ('אלון', '#c7a77c'),
    ('אגוז', '#7a5a3e'), ('חום כהה', '#4e3628'), ('חום בהיר', '#a7835f'), ('חום', '#6e4e36'), ('אשור', '#d6b68d'), ('ליבנה', '#dcc29b'),
    ('אורן', '#d4b183'), ('במבוק', '#c9a56e'), ('ראטן', '#c39a63'), ('טבעי', '#cfae84'),
    ('כחול כהה', '#2e3d58'), ('כחול', '#46628a'), ('טורקיז', '#3f8f8c'), ('ירוק כהה', '#3b5242'), ('ירוק', '#6b8a64'),
    ('צהוב', '#dfbd4e'), ('כתום', '#d1773b'), ('אדום', '#a33a32'), ('ורוד', '#dcaea8'), ('סגול', '#6d5878'), ('כסף', '#b9bcbf'),
    ('זהב', '#c6a45a'), ('פליז', '#b89a5a'), ('נירוסטה', '#b4b7b9'), ('כרום', '#c3c6c9'), ('ניקל', '#b7b5ad'), ('מתכת', '#8f9294'),
    ('בהיר', '#e6dfd2'),
]
KIDS = ['ילדים', 'תינוק', 'לילד']  # children's and baby furniture is left out everywhere
ANYWHERE = KIDS + ['בצורת ח', 'איש שלג', 'עריסה']  # left out wherever they appear in the description
# The per-category words rule a product out only when its type starts with them ("דלת, לבן" is a door; "ארון 2 דלתות" is a wardrobe).
MUST = {'lamp': 'מנור', 'wardrobe': 'ארון', 'mattress': 'מזרן'}  # the description must contain this
DEFAULT_COLOUR = {'sofa': '#8e8f91', 'armchair': '#8e8f91', 'bed': '#e6dfd2', 'mattress': '#f2f1ec', 'rug': '#cfc4b0', 'lamp': '#efe9dc'}


def get(path):
    req = urllib.request.Request(BASE + path, headers={'User-Agent': UA, 'Accept-Language': 'he-IL'})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=40) as r:
                time.sleep(DELAY)
                return r.read().decode('utf-8', 'replace')
        except Exception as e:  # noqa: BLE001
            if attempt == 2:
                print('  ! failed', path, e, file=sys.stderr)
                return ''
            time.sleep(3 * (attempt + 1))


def product_links(page):
    seen, out = set(), []
    for u in re.findall(r'https://www\.ikea\.com(/il/he/p/[a-z0-9-]+-s?\d{8}/)', page):
        if u not in seen:
            seen.add(u)
            out.append(u)
    return out


def cm(value):
    v = html.unescape(value).replace(',', '.')
    nums = [float(n) for n in re.findall(r'\d+(?:\.\d+)?', v)]
    if not nums:
        return None
    n = max(nums)  # ranges such as 150-180: take the largest
    if 'מ"מ' in v:
        n /= 10
    elif re.search(r'(^|\s)מ(\s|$|\')', v):
        n *= 100
    return round(n, 1)


def pick(m, *names, contains=False, maximum=False):
    if contains:
        vals = [v for k, v in m.items() if any(n in k for n in names)]
    else:
        vals = [m[n] for n in names if n in m]
    vals = [v for v in vals if v]
    if not vals:
        return None
    return max(vals) if maximum else vals[0]


def size(m, cat):
    """Overall width, depth, height (cm) from the measurements table."""
    m = {k: v for k, v in m.items() if not any(x in k for x in ('פנימי', 'מגירה', 'מזרן', 'מדף', 'חלל'))}
    w, d, l = m.get('רוחב'), m.get('עומק'), m.get('אורך')
    dia = pick(m, 'קוטר', contains=True, maximum=True)
    if w is None and d is None and l is None and dia:
        w = d = dia
    if cat in ('bed', 'mattress', 'rug'):  # width across, length along the bed (a headboard can be wider than long)
        if w and l:
            d = l
        elif w and d is None:
            d = l
    elif d is None and w and l:
        w, d = max(w, l), min(w, l)
    elif w is None and l:
        w = l
    if cat in ('sofa', 'armchair'):  # chaise longues list their own, larger depth
        deep = [v for k, v in m.items() if 'עומק' in k and 'מושב' not in k and v]
        if deep:
            d = max(deep + ([d] if d else []))
    if d is None and dia:
        d = dia
    if w is None and dia:
        w = dia
    # height: the overall one; beds and sofas list several, the largest is the overall height
    h = m.get('גובה') or pick(m, 'גובה', contains=True, maximum=True)
    if cat in ('bed', 'sofa', 'armchair', 'chair', 'lamp'):
        h = pick(m, 'גובה', contains=True, maximum=True)
    if cat == 'mattress':
        h = m.get('עובי') or pick(m, 'עובי', contains=True, maximum=True) or h
    if cat == 'rug':
        h = m.get('עובי') or m.get('גובה ערימה') or 1
    return w, d, h


def colour(desc, cat):
    text = desc.split(',', 1)[1] if ',' in desc else desc
    for word, hx in COLOURS:
        if word in text:
            return hx
    for word, hx in COLOURS:
        if word in desc:
            return hx
    return DEFAULT_COLOUR.get(cat, '#bfb6a6')


def parse(page, path, cat):
    h1 = re.search(r'<h1[^>]*>(.*?)</h1>', page, re.S)
    if not h1:
        return None
    series = re.search(r'name-decorator[^>]*>([^<]+)<', h1.group(1))
    desc = re.search(r'price-module__description[^>]*>(.*)$', h1.group(1), re.S)
    if not series or not desc:
        return None
    series = html.unescape(series.group(1)).strip()
    desc = html.unescape(re.sub(r'<[^>]+>', '', desc.group(1)))
    desc = re.sub(r'[‎‏]', '', desc)
    desc = re.sub(r'[\d.,]+(x[\d.,]+)+\s*ס"מ', '', desc)  # the size is shown separately
    desc = re.sub(r'\s+', ' ', desc).strip(' ,')
    if not desc:
        return None
    ld = re.search(r'"offers":\{"@type":"Offer"[^}]*?"price":"([\d.]+)","priceCurrency":"ILS"', page)
    shown = re.search(r'data-product-price="([\d.]+)"', page)
    if not ld or not shown or abs(float(ld.group(1)) - float(shown.group(1))) > 0.01:
        return None  # no price, or the two prices on the page disagree
    rows = re.findall(r'measurement-name">([^<]*)</span><span class="pipf-measurements-tab__measurement-value">([^<]*)<', page)
    m = {}
    for k, v in rows:
        k = html.unescape(k).strip()
        if k not in m:
            m[k] = cm(v)
    w, d, h = size(m, cat)
    if not (w and d and h):
        return None
    pid = re.search(r'-(s?\d{8})/$', path).group(1)
    return {'id': pid, 'series': series, 'desc': desc, 'cat': cat, 'w': w, 'd': d, 'h': h,
            'color': colour(desc, cat), 'price': float(ld.group(1)) if '.' in ld.group(1) else int(ld.group(1)),
            'url': BASE + path}


def main():
    dry = '--dry-run' in sys.argv
    only = next((a.split('=', 1)[1].split(',') for a in sys.argv if a.startswith('--only=')), None)
    old = json.load(open(OUT, encoding='utf8'))
    products, ids = [], set()
    for cat, (pages, want, prefer, exclude) in CATS.items():
        if only and cat not in only:  # keep what is already in the file for the other categories
            keep = [p for p in old['products'] if p['cat'] == cat]
            for p in keep:
                p['color'] = colour(p['desc'], cat)
            products += keep
            ids.update(p['id'] for p in keep)
            continue
        links = []
        for p in pages:
            for n in (1, 2):
                for u in product_links(get(p + ('' if n == 1 else '?page=2'))):
                    if u not in links:
                        links.append(u)
        # preferred series first, keep IKEA's order otherwise
        def rank(u):
            slug = u.split('/')[4]
            for i, s in enumerate(prefer):
                key = s.lower().replace('ö', 'oe').replace('å', 'a').replace('ä', 'ae')
                if slug.startswith(key + '-'):
                    return i
            return len(prefer)
        links.sort(key=rank)
        named = sitemap_links(FROM_SITEMAP.get(cat, []))
        links = named + [u for u in links if u not in named]
        kept, groups, series_n = [], {}, {}
        for u in links:
            if len(kept) >= want:
                break
            pid = re.search(r'-(s?\d{8})/$', u).group(1)
            if pid in ids:
                continue
            item = parse(get(u), u, cat)
            if not item or any(item['desc'].startswith(x) for x in exclude) or any(x in item['desc'] for x in ANYWHERE) \
                    or (cat in MUST and MUST[cat] not in item['desc']):
                continue
            g = (item['series'], item['desc'].split(',')[0], item['w'], item['d'], item['h'])
            if groups.get(g, 0) >= VARIANTS or series_n.get(item['series'], 0) >= max(3, round(want * PER_SERIES)):
                continue
            groups[g] = groups.get(g, 0) + 1
            series_n[item['series']] = series_n.get(item['series'], 0) + 1
            kept.append(item)
            ids.add(pid)
            print(f"  {cat:10} {item['series']:12} {item['w']}x{item['d']}x{item['h']}  ₪{item['price']}  {item['desc'][:40]}")
        print(f'{cat}: {len(kept)} products', file=sys.stderr)
        products += kept
    cat = {'checked': datetime.date.today().isoformat(), **{k: v for k, v in old.items() if k not in ('checked', 'products')}, 'products': products}
    if dry:
        print(json.dumps(cat, ensure_ascii=False)[:2000])
    else:
        with open(OUT, 'w', encoding='utf8') as f:
            json.dump(cat, f, ensure_ascii=False, indent=1)
            f.write('\n')
        print(f'Wrote {len(products)} products to {OUT}', file=sys.stderr)


if __name__ == '__main__':
    main()
