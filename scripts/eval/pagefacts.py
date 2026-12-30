"""Saved pages -> the facts a page check could see, one JSON line each. Nothing in a page ever runs.

  python scripts/eval/pagefacts.py data-eval/raw/pages/train-000.parquet ...   -> <same name>.jsonl

Pages: PhreshPhish (CC BY 4.0, https://huggingface.co/datasets/phreshphish/phreshphish), collected
July 2024 - December 2025. Tune on `train-*` (to 8 Sept 2025); `test-*` (after it) is the exam.
Needs: pip install pyarrow lxml   (or PYTHONPATH to a folder that has them)
"""
import json, re, sys
from concurrent.futures import ProcessPoolExecutor
from urllib.parse import urljoin, urlsplit
import pyarrow.parquet as pq
from lxml import html as H

SPACE = re.compile(r'\s+')
SECRET = re.compile(r'otp|mpin|cvv', re.I)
HIDDEN = re.compile(r'display\s*:\s*none|visibility\s*:\s*hidden', re.I)
clean = lambda s, n=300: SPACE.sub(' ', s or '').strip()[:n]

def shown(e):
    while e is not None:
        if e.get('hidden') is not None or HIDDEN.search(e.get('style') or ''): return False
        e = e.getparent()
    return True

def facts(row):
    url, src, label, target, date, lang = row
    if '://' not in url: url = 'http://' + url # many of the genuine ones come without it
    out = {'url': url, 'label': label, 'target': target, 'date': str(date)[:10], 'lang': lang}
    try:
        # A declared encoding inside already-decoded text upsets lxml, so give it bytes.
        doc = H.document_fromstring(src.encode('utf-8', 'replace'), parser=H.HTMLParser(encoding='utf-8', huge_tree=True))
    except Exception:
        return out | {'bad': True}
    host = urlsplit(url).hostname or ''
    first = lambda xp: next(iter(doc.xpath(xp)), '')
    ins = [i for i in doc.iter('input') if (i.get('type') or '').lower() != 'hidden']
    vis = [i for i in ins if shown(i)]
    typ = lambda i: (i.get('type') or 'text').lower()
    auto = lambda i: (i.get('autocomplete') or '').lower().split()
    secret = lambda i: typ(i) == 'password' or {'one-time-code', 'cc-number', 'cc-csc'} & set(auto(i)) or SECRET.search(i.get('name') or '')
    hosts = {}
    for tag, at in (('img', 'src'), ('link', 'href'), ('script', 'src'), ('a', 'href'), ('form', 'action')):
        for e in doc.iter(tag):
            v = e.get(at)
            if not v or v.startswith(('data:', '#', 'javascript:')): continue
            try: h = urlsplit(urljoin(url, v)).hostname
            except ValueError: continue
            if h and h != host: hosts.setdefault(tag, {}); hosts[tag][h] = hosts[tag].get(h, 0) + 1
    links = [e.get('href') or '' for e in doc.iter('a')]
    acts = [f.get('action') or '' for f in doc.iter('form')]
    gen = first('//meta[translate(@name,"GENERATOR","generator")="generator"]/@content')
    for e in doc.xpath('//script|//style|//noscript|//template'): e.drop_tree()
    body = doc.find('body')
    text = clean(' '.join(body.itertext()) if body is not None else '', 1500)
    return out | {
        'title': clean(first('//title/text()')), 'site': clean(first('//meta[@property="og:site_name"]/@content')),
        'pw': sum(typ(i) == 'password' for i in vis), 'pwHidden': sum(typ(i) == 'password' for i in ins) - sum(typ(i) == 'password' for i in vis),
        'secret': sum(bool(secret(i)) for i in vis), 'fields': [clean(' '.join(filter(None, (typ(i), i.get('name'), i.get('placeholder')))), 60) for i in vis][:12],
        'heads': [clean(' '.join(e.itertext()), 120) for e in doc.xpath('//h1|//h2')][:6], 'buttons': [clean(' '.join(e.itertext()) or e.get('value'), 40) for e in doc.xpath('//button|//input[@type="submit"]')][:6],
        'alts': [clean(a, 60) for a in doc.xpath('//img/@alt') if a.strip()][:8], 'icon': clean(first('//link[contains(@rel,"icon")]/@href'), 200),
        'links': len(links), 'dead': sum(l.strip() in ('', '#', '/') or l.lower().startswith('javascript:') for l in links), 'acts': [clean(a, 120) for a in acts][:4], 'gen': clean(gen, 40),
        'frames': len(doc.xpath('//iframe')), 'hosts': {k: dict(sorted(v.items(), key=lambda x: -x[1])[:8]) for k, v in hosts.items()}, 'size': len(src), 'text': text}

def main():
    with ProcessPoolExecutor(4) as pool:
        for f in sys.argv[1:]:
            n = 0
            with open(f.replace('.parquet', '.jsonl'), 'w', encoding='utf-8') as o:
                for b in pq.ParquetFile(f).iter_batches(400, columns=['url', 'html', 'label', 'target', 'date', 'lang']):
                    for r in pool.map(facts, zip(*b.to_pydict().values()), chunksize=20): o.write(json.dumps(r, ensure_ascii=False) + '\n'); n += 1
            print(f, n, 'pages', flush=True)
if __name__ == '__main__': main()
