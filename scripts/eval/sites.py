"""Genuine small sites, as they are today: home page, and the page behind its 'log in' link.
Read as text, one or two requests a site; nothing in a page ever runs.

  python scripts/eval/sites.py dev|exam <how many> <out.jsonl> [seed]

Sites: Tranco ranks 100,001-1M (below what Unmaskr calls well known), half of them Indian.
With `about` in front of the half (about-dev), it reads instead up to three pages a site links to
with a protected brand's name in the link: 'SBI balance check number', 'How to use WhatsApp Web'.
dev takes list positions i % 5 == 1, exam i % 5 == 4, the same wall as bench.ts.
"""
import concurrent.futures as cf, json, random, re, sys
from urllib.parse import urljoin, urlsplit
import requests
from lxml import html as H
from pagefacts import facts
UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Safari/537.36', 'Accept-Language': 'en-IN,en;q=0.8'}
IN = re.compile(r'log.?in|sign.?in|account|portal|webmail|net.?banking|register', re.I)

ABOUT = None
def brands():
    src = open('src/data/brands.ts', encoding='utf-8').read()
    names = {n for n in re.findall(r"\{ name: '([^']+)'", src) if len(n) > 3 or n in ('SBI', 'LIC', 'DHL')}
    return re.compile(r'(?<!\w)(?:' + '|'.join(sorted(map(re.escape, names), key=len, reverse=True)) + r')(?!\w)')

def page(url):
    with requests.get(url, headers=UA, timeout=(5, 8), stream=True) as r:
        if r.status_code != 200 or 'html' not in r.headers.get('content-type', 'html'): return None
        b = r.raw.read(1_500_000, decode_content=True)
        enc = r.encoding if r.encoding and r.encoding.lower() != 'iso-8859-1' else 'utf-8'
        return r.url, b.decode(enc, 'replace')

def site(host):
    got = None
    for u in ('https://' + host + '/', 'http://' + host + '/'):
        try: got = page(u); break
        except requests.exceptions.SSLError: return [] # a bad certificate: skip the site, don't fall back to http
        except Exception: continue
    if not got: return []
    out = [got]
    try:
        here = urlsplit(got[0]).hostname
        n = 0
        for a in H.fromstring(got[1].encode('utf-8', 'replace'), parser=H.HTMLParser(encoding='utf-8')).iter('a'):
            u = urljoin(got[0], a.get('href') or '')
            text = ' '.join((a.text_content() or '').split())
            if (len(text) > 14 and ABOUT.search(text[:120]) if ABOUT else IN.search(text[:60] + ' ' + (a.get('href') or ''))) and urlsplit(u).hostname and urlsplit(u).hostname.endswith(here.removeprefix('www.')) and u.split('#')[0] != got[0]:
                p = page(u)
                if p: out.append(p)
                n += 1
                if not ABOUT or n == 3: break
    except Exception: pass
    if ABOUT: out = out[1:]
    return [facts((u, src, 'benign', None, '2026-12-30', '')) | {'asked': host} for u, src in out]

if __name__ == '__main__':
    half, n, dest = sys.argv[1], int(sys.argv[2]), sys.argv[3]
    if half.startswith('about-'): ABOUT, half = brands(), half[6:]
    want = {'dev': 1, 'exam': 4}[half]
    rows = [l.strip().split(',')[1] for l in open('data-eval/raw/top-1m.csv', encoding='utf-8') if ',' in l][100000:]
    mine = [d for i, d in enumerate(rows) if i % 5 == want]
    rng = random.Random(int(sys.argv[4]) if len(sys.argv) > 4 else 7)
    ind = [d for d in mine if d.endswith('.in')]
    pick = rng.sample(ind, min(n // 2, len(ind))); rest = [d for d in mine if not d.endswith('.in')]
    pick += rng.sample(rest, n - len(pick)); rng.shuffle(pick)
    ok = pages = 0; seen = set()
    with cf.ThreadPoolExecutor(64) as ex, open(dest, 'w', encoding='utf-8') as o:
        for r in ex.map(site, pick):
            ok += bool(r); pages += len(r)
            for x in r:
                if x['url'] in seen: continue
                seen.add(x['url']); o.write(json.dumps(x, ensure_ascii=False) + '\n')
    print(half, len(pick), 'sites,', ok, 'answered,', pages, 'pages')
