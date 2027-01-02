# Unmaskr — Real-Time Detection of Lookalike Phishing Domains

A Manifest V3 Chrome extension that detects **lookalike phishing domains** — including invisible **Unicode homoglyph** disguises — in real time, using classic string algorithms, with an optional explainable ML mode. Built for the Design & Analysis of Algorithms course.

---

## 1. Project Overview

Attackers register domains that imitate trusted brands (`icic1bank.com`, or `paypal.com` written with a Cyrillic `а`) to steal credentials, OTPs, and payments. The standard defence — edit distance — compares raw character codes and is **blind to homoglyphs**. Unmaskr closes that gap:

1. **Normalises** a domain to a homoglyph-free "skeleton" (Unicode UTS #39).
2. Measures similarity to a protected brand list with a **weighted edit-distance dynamic program**.
3. Finds embedded brands with **Horspool's string matching**.
4. Fuses the signals into an **explainable verdict** — impersonated brand, the exact trick, and a 0–100 risk score.

Delivered as a browser extension that stays quiet on ordinary sites, moves the tab to a **full-page warning** on clear fakes, shows a **yellow bar** on doubtful ones, labels **bad links** on any page, and reads a **whole pasted SMS or WhatsApp message** in its popup.

**Algorithms / DAA mapping:** Dynamic Programming (Unit IV) · Horspool string matching (Unit III) · Unicode skeleton normalization (Transform-and-Conquer).

---

## 2. Requirements

**Functional**
- Detect lookalike domains from the string alone (typos, digit-swaps, homoglyphs, sub-domain tricks, brand + lure words).
- Decode `xn--` (Punycode/IDN) domains before analysis.
- Real-time, per-tab verdict shown via toolbar badge.
- Full-page warning on dangerous sites, on the extension's own page; yellow bar on suspicious sites.
- Check a pasted message and show its worst link in plain words.
- Say what to do after typing something on a fake site, for the user's country.
- Scan and flag dangerous links **within** a page before the user clicks.
- Explainable output: impersonated brand, transformation, risk score.
- Optional, off by default: learn the user's frequently-visited domains and protect lookalikes of those.

**Non-functional**
- Lightweight: a verdict in well under 5 ms.
- Private: all processing on-device; **no network calls**.
- Explainable: every point in the score traces to a named signal.

**Development**
- Node.js 18+ and a Chromium browser, version 130 or later (Chrome/Edge/Brave).

---

## Results (method and caveats in [`EVALUATION.md`](EVALUATION.md) §0)

**Fresh phishing** (`scripts/eval/fresh.ts`), judged by the address alone:

| Phishing sites first reported 29 Oct – 28 Dec 2026 | v0.8.1 | v0.8.0 |
|---|---|---|
| OpenPhish, all (22,234 hosts) | **57.7 %** | 6.6 % |
| – names a brand on the list | 89.1 % (1,384 of 1,554) | 85.3 % (983 of 1,152) |
| – random names on `pages.dev` and other pages there (12,092) | 92.8 % | 2.2 % |
| – everything else | **3.5 %** (300 of 8,675) | 3.4 % |
| PhishTank, all (2,813 hosts) | **24.8 %** | 14.8 % |

v0.8.1 was tuned on these very sites, so its column is a best case until it is scored on later
ones. The jump comes from one wave of scams on one free host (`pages.dev`), which could end or
change its names. A phishing site that names no brand and sits elsewhere is still nearly always
missed: run Unmaskr beside Chrome's own protection, not instead of it.

**Address and page together** (v0.10.0, `scripts/eval/judge.ts`), on saved pages of sites it never learned from:

| | v0.10.0 | v0.9.0 |
|---|---|---|
| Phishing pages that ask for something or use a brand's name (4,898) | **82.2 %** | 42.5 % |
| All pages labelled phishing, gambling and dead pages included (8,827) | 47.6 % | 25.5 % |
| Genuine pages warned about: small sites, articles, student projects, free hosts (13,087) | **30** | 43 |

The phishing pages date from 2024–2025; scams change, so expect less on new ones.

**Lookalikes and false warnings** (v0.7, `scripts/eval/bench.ts`). Its "older phishing" is a public
list of which most entries turned out to be over a year old:

| Held-out test half | v0.7 rules | v0.6 rules | v0.7 ML mode | Chrome's rule* |
|---|---|---|---|---|
| Older phishing that names a protected brand (4,518 hosts) | **93.6 %** | 93.6 % | 72.4 % | 17.2 % |
| Registered lookalikes (2,265) | 81.6 % | 81.4 % | 94.0 % | 67.2 % |
| Older phishing, any kind (62,938 hosts) | **9.7 %** | 9.4 % | 7.4 % | 1.7 % |
| False warnings, 180,000 ordinary sites | **0.093 %** (168) | 0.103 % (185) | 0.251 % | 0.024 % |
| False warnings, 103,933 newly popular sites | 0.105 % (109) | 0.104 % (108) | 0.244 % | 0.036 % |
| False warnings, full host names people look up | **0.226 %** (141) | 0.242 % (151) | 0.301 % | 0.334 % |
| False blocks, 180,000 ordinary sites | 4 | 6 | 147 | — |

\* reimplemented from Chromium source, configured in Chrome's favour.

**How to read it.** v0.7 changed the address rules a little: slightly fewer false warnings, slightly
more fakes caught, on data no rule was tuned on. Most of its work is on the page and in the popup,
which this table does not measure. "Any kind" is low because most phishing hosts imitate no brand
in their address, and Unmaskr judges the address.
Real pages: 125 of 177 sites loaded (Tranco top 150 + Indian sites), no bar and no red page; two
amber labels on Yahoo's own feedback link, since fixed.

## 3. Current Implementation

The engine is a 4-stage pipeline, implemented as pure framework-free TypeScript, shared unchanged between the extension and a dev web demo:

| Stage | Module | Technique |
|-------|--------|-----------|
| Host parse + skeleton | `confusables.ts`, `punycode.ts` | UTS #39 normalization, NFKD, IDN decode |
| Similarity to brands | `editDistance.ts` | Weighted Damerau–Levenshtein edit distance (Dynamic Programming) |
| Embedded-brand search | `horspool.ts` | Horspool's string matching |
| Signal fusion | `scoring.ts` | Rule-based risk scoring + explanation |
| Optional ML mode | `features.ts`, `mlScore.ts` | Explainable logistic regression over 20 engine features (popup Rules ⇄ ML toggle, see [`ML.md`](ML.md)) |

**Extension layers**
- `background.ts` — service worker: runs the detection engine **once for the whole browser** (tabs and the popup ask it in batches), moves a dangerous tab to `blocked.html`, sets the badge, and learns the sites you open if you turned that on. The 100k popular-sites list ships as `popular.txt` and is loaded at startup (kept out of the script so the worker starts in ~0.1 s); verdicts are cached across tabs.
- `blocked.ts` — the red warning page. It is the extension's own page, so the fake can't cover, change or remove it. Go to the real site, go back, "I already typed something here", or open it anyway (this tab and site only).
- `content.ts` — lightweight (~63 KB, no engine inside): yellow bar, link labels, and page checks: a login page that names a brand it isn't (`signin.ts`), fake "browser-in-the-browser" sign-in windows, link text that shows a brand's address but goes elsewhere, and blob:/data: login pages. It also holds a tamper-resistant block screen for private windows, where Chrome does not allow the move.
- `../algorithms/pageModel.ts` — the page checker: does an unknown site's page read like a fake? A small linear model learned by `scripts/ml/page-train.py`, run in the background worker.
- `links.ts` — finds the addresses in a pasted message and unwraps redirect links.
- `help.ts` — what to do now, by country (India, US, UK, Canada, Australia, Singapore, UAE, or anywhere else).
- `unmask.ts` — the "unmask" screen shared by the block screen and the popup: it first shows the address the fake wants you to read, then the false letters fall off and show what is really there. Text is drawn as shapes (`letters.ts`, made by `scripts/make-letters.py`) so a page cannot swap the font of a warning.
- `popup.tsx` — a plain answer for the open tab, a box for any link or whole message, the sites you marked as safe, and a Details section with the score, reasons, letter alignment, Rules/ML, counters and recent fakes.
- `storage.ts` — sites opened (only if turned on, up to 300), counters, recent fakes, safe list (`chrome.storage.local`).

---

## 4. File Structure

```
unmaskr/
├── src/
│   ├── algorithms/
│   │   ├── confusables.ts     # skeleton normalization + substitution costs
│   │   ├── editDistance.ts    # weighted edit distance (DP) + trace
│   │   ├── features.ts        # 20 engine features for the ML mode
│   │   ├── mlScore.ts         # explainable logistic-regression scorer
│   │   ├── ngram.ts           # character n-gram improbability
│   │   ├── horspool.ts        # Horspool string matching (brand-in-domain)
│   │   ├── punycode.ts        # RFC 3492 IDN decoder (xn-- -> Unicode)
│   │   └── scoring.ts         # analyze(): the risk engine
│   ├── data/
│   │   ├── brands.ts          # protected brands (+ altDomains/ownsName), TLDs, lure words
│   │   ├── established.ts     # known companion sites of the brands (generated)
│   │   ├── confusablesMap.ts  # full UTS #39 confusables table (generated)
│   │   ├── modelWeights.ts    # trained ML weights
│   │   ├── ngram.ts           # n-gram table
│   │   └── publicSuffix.ts    # Public Suffix List rules + registrable parser (generated)
│   ├── ext/
│   │   ├── background.ts      # service worker (badge, stats, learning)
│   │   ├── blocked.ts / .html # the red warning page
│   │   ├── content.ts         # yellow bar + link labels + page checks
│   │   ├── signin.ts          # whose name is in a sign-in page's title
│   │   ├── links.ts           # links in a message, redirect wrappers
│   │   ├── unmask.ts          # the animated address (red page and popup)
│   │   ├── help.ts / .html    # typed something on a fake site? steps by country
│   │   ├── popup.tsx / .css / .html   # popup
│   │   ├── storage.ts         # chrome.storage helpers
│   │   └── manifest.json      # MV3 manifest
│   ├── App.tsx                # dev web demo (checker)
│   ├── Evaluation.tsx         # dev web demo (results + complexity charts)
│   ├── main.tsx, index.css
├── scripts/                   # test harnesses (test.ts) + data generators (gen-psl.mjs, gen-confusables.mjs)
│   ├── e2e.py                 # browser test: loads the extension in Chromium, checks real verdicts
│   ├── wake.mjs               # browser test: does it still answer after Chrome put it to sleep?
│   └── eval/                  # real-data evaluation: bench.ts (dev/test benchmark), pagecrawl.py, paper.ts
├── icons/                     # extension icons (16/48/128)
├── build-ext.mjs             # esbuild bundler -> extension-dist/
├── demo.html                 # demo "inbox" page for link-scanning
└── extension-dist/           # build output (load this in Chrome)
```

---

## 5. Dependencies

**Runtime:** `react`, `react-dom` (popup + web demo only). The algorithm core has **zero runtime dependencies**.

**Dev / build:** `typescript`, `vite`, `@vitejs/plugin-react`, `tailwindcss`, `@tailwindcss/vite` (web demo), `esbuild` (extension bundling), `@types/chrome`, `@types/react`, `@types/react-dom`, `@types/node`, `tsx`.

---

## 6. APIs Used

**No external/HTTP APIs — everything runs locally.**

- **Chrome Extension APIs:** `chrome.tabs`, `chrome.action` (badge), `chrome.storage` (local and session), `chrome.runtime`.
- **Web platform APIs:** `String.prototype.normalize('NFKD')`, `URL`, `MutationObserver`, Shadow DOM (`attachShadow`).
- **Reference data (bundled, offline):** the full Unicode UTS #39 confusables table (1,624 folds), the Public Suffix List, the Tranco top-100k list (popularity gate), and 178 protected brands with their official domains.

**Build commands**
```bash
npm install
npm run build:ext        # dev build -> extension-dist/ (keeps the #unmaskr-test demo hook)
npm run build:ext:store  # publishable build -> extension-dist/ (demo hook stripped)
npm run dev              # web demo (dev sandbox)
python scripts/e2e.py    # browser test on the dev build (needs playwright)
node scripts/wake.mjs    # the same build after a 30-second sleep (add --page for a fake page)
```

---

## 7. Known Bugs / Limitations

- **Finite brand list** — 178 protected brands (Indian banks, UPI apps and government portals plus global tech, social, shopping, logistics, banking and crypto brands) are curated, not exhaustive. Three-letter names (Jio, DHL, SBI) and ordinary-word names (Booking, Chase) are hard for any lexical method. (The confusables map and TLD parsing use the full Unicode UTS #39 table and the Public Suffix List respectively.)
- **Mostly lexical** — the verdict comes from the domain string; the v0.3.0 page checks (login fields, fake windows, link text) are heuristics. No TLS-certificate, domain-age or blocklist lookups (a deliberate trade for privacy: nothing leaves the device).
- **Security assessment** — see [`REDTEAM.md`](REDTEAM.md): a red-team pass on v0.2.0 found 21 issues (fuzzer bypass 52.6 % → 9.2 %), reviews of v0.4 found 5 more, reviews and our own checks of v0.5 and v0.6 another 21, two review rounds of v0.7 17 more, and a check of v0.8.1 before the store 4 more (all fixed; fuzzer bypass 9.3 % on the 169-brand set, mostly one-letter typos of short or word-like names, 0 % for the structural tricks); it also lists the accepted residual risks.
- **The warning can be passed** — "Open it anyway" lets a determined user proceed (by design), in that tab and on that site only.
- **Private windows** — Chrome does not let an extension show its own page there, so the warning is drawn inside the fake page instead.
- **Chrome's own IDN guard** can intercept navigation to famous homoglyph domains before the content script runs (the popup checker and the dev build's `#unmaskr-test=` demo hook still show our verdict).

---

## 8. Future Roadmap

- **Indic-on-Indic spoofing** — only 24 Indic glyphs fold to Latin in UTS #39, so the real gap is Indic-script domains (`.भारत`) imitating each other; import the ICANN Devanagari/Kannada variant sets.
- **Registrar-side screening** — flag abusive registrations at creation time.
- **Chrome Web Store publication** of the extension.
- **Conference paper (IEEE format)** on the homoglyph-aware weighted edit-distance method and its evaluation.

---

## License

[MIT](LICENSE) © Abijith Kumar Sinha. Unmaskr runs entirely on-device and makes no
network calls — see [`PRIVACY.md`](PRIVACY.md). Chrome Web Store listing copy and
permission justifications live in [`STORE_LISTING.md`](STORE_LISTING.md).

---

Built by **Abijith Kumar Sinha** (1RV24CY004) · RV College of Engineering · DAA (CD343AI).
