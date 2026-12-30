"""Honest pages on free hosts (blogspot, weebly, webflow, wix, pages.dev, vercel.app ...), found in
Common Crawl's public index and read live, as text.

  python scripts/eval/freehosts.py <out.jsonl> dev|exam <per host> [seed]

Half are pages with a protected brand's name in the address ('/sbi-balance-check-number'), half are
any page. Hosts on a phishing list are left out. dev and exam use different hosts (a hash of the name).
"""
import concurrent.futures as cf, gzip, json, random, re, sys, zlib, requests
from urllib.parse import urlsplit
from pagefacts import facts
from sites import page
HOSTS = {'com,blogspot,': 3, 'com,weebly,': 1, 'io,webflow,': 1, 'com,wixsite,': 1, 'com,wordpress,': 1, 'dev,pages,': 1, 'app,vercel,': 1.5, 'app,netlify,': 1.5, 'io,github,': 1, 'app,web,': 1, 'com,firebaseapp,': .5, 'com,onrender,': .5, 'com,godaddysites,': .5, 'site,square,': .5, 'com,webador,': .5, 'website,framer,': .5}
BRAND = re.compile(r'whatsapp|facebook|instagram|telegram|netflix|amazon|flipkart|paypal|google|gmail|apple|iphone|icloud|microsoft|outlook|youtube|spotify|linkedin|twitter|tiktok|roblox|playstation|steam|sbi|hdfc|icici|axis-?bank|paytm|phonepe|aadhaar|irctc|lic-|epfo|jio|airtel|bsnl|zomato|uber|dhl|fedex|usps|bitcoin|metamask|coinbase|binance|ledger|trezor|robinhood|chase|hsbc|barclays|bank', re.I)
S = requests.Session()
def rng(url, a, b):
    for _ in range(4):
        r = S.get(url, headers={'Range': f'bytes={a}-{b}'}, timeout=40)
        if r.status_code == 206: return r.content
    r.raise_for_status(); raise RuntimeError('no range')
def blocks(base, key):
    """The index blocks whose first address starts with `key`: a binary search over the sorted cluster list."""
    url = base + 'cluster.idx'; size = int(S.head(url, timeout=30).headers['content-length'])
    lo, hi = 0, size
    while hi - lo > 4000:
        mid = (lo + hi) // 2; t = rng(url, mid, mid + 3000).split(b'\n')[1].decode()
        lo, hi = (mid, hi) if t < key else (lo, mid)
    out, at = [], max(0, lo - 3000)
    while len(out) < 6000:
        for l in rng(url, at, at + 400000).split(b'\n')[1:-1]:
            l = l.decode()
            if l.startswith(key): out.append(l.split('\t'))
            elif l > key: return out
        at += 395000
    return out
def pages(base, key, n, half, bad, rnd):
    bl = blocks(base, key); rnd.shuffle(bl); named, other = {}, {}
    for _, f, off, ln, *_ in bl[:14 if n > 150 else 8]:
        for l in gzip.decompress(rng(base + f, int(off), int(off) + int(ln) - 1)).decode('utf-8', 'replace').split('\n'):
            try: j = json.loads(l.split(' ', 2)[2])
            except (IndexError, ValueError): continue
            u = j.get('url', ''); h = urlsplit(u).hostname or ''
            if j.get('status') != '200' or 'html' not in j.get('mime', '') or h in bad or (zlib.crc32(h.encode()) % 4 == 0) != (half == 'exam'): continue
            (named if BRAND.search(u) else other).setdefault(h, []).append(u)
    pick = lambda d, k: [rnd.choice(v) for v in rnd.sample(list(d.values()), min(k, len(d)))]
    a = pick(named, n // 2); return a + pick(other, n - len(a))
def read(u):
    try: g = page(u)
    except Exception: return None
    return g and facts((g[0], g[1], 'benign', None, '2026-12-30', ''))
if __name__ == '__main__':
    dest, half, n = sys.argv[1], sys.argv[2], int(sys.argv[3]); seed = sys.argv[4] if len(sys.argv) > 4 else ''; rnd = random.Random(5)
    crawl = S.get('https://index.commoncrawl.org/collinfo.json', timeout=30).json()[0]['id']; base = f'https://data.commoncrawl.org/cc-index/collections/{crawl}/indexes/'
    bad = set(open('data-eval/raw/phishdb/active.txt', encoding='utf-8').read().split())
    with cf.ThreadPoolExecutor(8) as ex: lists = list(ex.map(lambda kv: pages(base, kv[0], int(n * kv[1]), half, bad, random.Random(kv[0] + seed)), HOSTS.items()))
    print({k: len(l) for k, l in zip(HOSTS, lists)}, flush=True); urls = [u for l in lists for u in l]; rnd.shuffle(urls); c = 0
    with cf.ThreadPoolExecutor(48) as ex, open(dest, 'w', encoding='utf-8') as o:
        for r in ex.map(read, urls):
            if r: o.write(json.dumps(r, ensure_ascii=False) + '\n'); c += 1
    print(len(urls), 'pages,', c, 'read')
