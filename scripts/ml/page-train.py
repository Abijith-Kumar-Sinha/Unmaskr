"""Learns the page checker (src/algorithms/pageModel.ts) from saved pages.

  1. python scripts/eval/pagefacts.py, scripts/eval/sites.py       pages -> facts (jsonl)
  2. node <tsx> scripts/ml/page-features.ts <x>.jsonl f/<x>.txt    facts -> numbers, with the shipped code
  3. python scripts/ml/page-train.py check                         learn on part, measure on the rest
     python scripts/ml/page-train.py ship <cut> <calm>             learn on all of it, write src/data/pageWeights.ts

Never give it an exam file (test-005, -011, -016, sites-exam). Needs scikit-learn.
"""
import base64, glob, os, re, sys, zlib
import numpy as np, scipy.sparse as sp
from sklearn.linear_model import LogisticRegression
DIR, SIZE = 'data-eval/raw/pages/f/', 1 << 16
SEALED = re.compile(r'test-0(05|11|16)|(sites|about|apps|posts|free)-exam')

def load(names):
    y, now, known, asks, site, date, src, ind, ptr = [], [], [], [], [], [], [], [], [0]
    for n in names:
        assert not SEALED.search(n), 'the exam is never trained on'
        for l in open(f'{DIR}{n}.txt', encoding='utf-8'):
            c = l.rstrip('\n').split('\t')
            y.append(int(c[0])); now.append(c[1] != '-'); known.append(int(c[2])); asks.append(int(c[3])); site.append(c[4]); date.append(c[5]); src.append(n)
            if c[6]: ind += map(int, c[6].split(','))
            ptr.append(len(ind))
    X = sp.csr_matrix((np.ones(len(ind), np.float32), np.array(ind, np.int32), np.array(ptr)), shape=(len(y), SIZE))
    return dict(X=X, y=np.array(y), now=np.array(now), known=np.array(known), asks=np.array(asks), site=np.array(site), date=np.array(date), src=np.array(src))

take = lambda d, m: {k: v[m] for k, v in d.items()}
def learn(d, C=0.05):
    # Fakes that ask for nothing and name nobody are never judged; many are honest old blogs with a wrong label.
    # Genuine pages of well-known sites are never judged either, but they teach what an article about
    # a brand, or somebody's own login page, looks like.
    d = take(d, np.where(d['y'] == 0, d['known'] < 2, (d['known'] == 0) & (d['asks'] >= 4)))
    # One site with hundreds of pages must not count hundreds of times.
    _, inv, n = np.unique(d['site'], return_inverse=True, return_counts=True)
    w = 1 / np.sqrt(n[inv]); w[d['y'] == 0] *= w[d['y'] == 1].sum() / w[d['y'] == 0].sum() * 2
    return LogisticRegression(C=C, max_iter=600, solver='liblinear').fit(d['X'], d['y'], sample_weight=w / w.mean())

def report(d, s, cuts=(0.0005, 0.001, 0.002, 0.005)):
    """d: unseen, unknown sites only."""
    judged = d['asks'] >= 4; g, p = d['y'] == 0, d['y'] == 1
    neg = np.sort(np.where(judged, s, -99)[g])
    for f in cuts:
        t = max(neg[-max(1, round(len(neg) * f)) - 1], -50)
        hit = judged & (s > t); r = [f'cut {t:.2f}: warned {hit[g].sum()} of {g.sum()} genuine ({100 * hit[g].mean():.3f}%)']
        for n in sorted(set(d['src'])):
            m = d['src'] == n; a = m & p; b = m & g
            if a.sum(): r.append(f'{n}: fakes {100 * d["now"][a].mean():.1f} -> {100 * (hit | d["now"])[a].mean():.1f}%, that want something {100 * d["now"][a & judged].mean():.1f} -> {100 * (hit | d["now"])[a & judged].mean():.1f}% ({(a & judged).sum()}), genuine {hit[b].sum()}/{b.sum()}')
            else: r.append(f'{n}: genuine {hit[b].sum()}/{b.sum()}')
        print('\n   '.join(r))

if __name__ == '__main__':
    names = sorted(os.path.basename(f)[:-4] for f in glob.glob(DIR + '*.txt') if not SEALED.search(f))
    every = load(names)
    # Common Crawl's free-host pages include scams ('Ledger Live: Desktop'). Those our rules already know are left out.
    every = take(every, ~(np.char.startswith(every['src'], 'free') & every['now']))
    if sys.argv[1] == 'check':
        # Hold back: a quarter of all sites, and everything first seen after `late`.
        late = sys.argv[2] if len(sys.argv) > 2 else '2025-11-01'
        q = np.array([zlib.crc32((x + '#').encode()) % 4 == 0 for x in every['site']])
        new = every['date'] >= late; mine = np.char.startswith(every['src'], 'sites') | np.char.startswith(every['src'], 'about') | np.char.startswith(every['src'], 'apps') | np.char.startswith(every['src'], 'posts') | np.char.startswith(every['src'], 'free') | np.char.startswith(every['src'], 'small')
        for C in map(float, (sys.argv[3] if len(sys.argv) > 3 else '0.05').split(',')):
            m = learn(take(every, ~q & (~new | mine)), C)
            held = take(every, q & (every['known'] == 0)); s = m.decision_function(held['X'])
            print(f'== C {C}: sites never seen, any date'); report(held, s)
            lt = take(every, q & (every['known'] == 0) & new); print(f'== and only pages after {late}, all later than what it learned from'); report(lt, m.decision_function(lt['X']))
    else:
        cut, calm = float(sys.argv[2]), float(sys.argv[3]); m = learn(every); w = m.coef_[0]
        scale = np.abs(w).max() / 127; q = np.round(w / scale).astype(np.int8)
        open(DIR + '../learned-sites.lst', 'w', encoding='utf-8', newline='\n').write('\n'.join(sorted(set(every['site'])))) # for judge.ts --new
        print('kept', int((q != 0).sum()), 'of', SIZE, 'numbers')
        with open('src/data/pageWeights.ts', 'w', encoding='utf-8', newline='\n') as o:
            o.write(f"// Made by scripts/ml/page-train.py. Don't edit.\nexport const PAGE_MODEL = {{ bias: {m.intercept_[0] - cut:.5f}, scale: {scale:.8f}, calm: {calm - cut:.3f}, weights: '{base64.b64encode(q.tobytes()).decode()}' }}\n")
