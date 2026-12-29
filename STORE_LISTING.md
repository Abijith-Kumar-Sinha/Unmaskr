# Unmaskr — Chrome Web Store listing

Copy-and-paste source for the Chrome Web Store submission, plus the reviewer-facing
justifications. Keep this in sync with `manifest.json` and `PRIVACY.md`.

---

## Product name

```
Unmaskr - Lookalike Domain Detector
```

## Summary (short description — 132 char max)

```
Warns you when a website only pretends to be your bank, a shop or another site you trust. Works on your device, sends nothing.
```

(126 characters. The store takes it from `description` in `manifest.json`; keep them the same.)

## Category

`Privacy & Security` · primary language: English.

---

## Detailed description

> Unmaskr warns you the moment you land on a web address that is *pretending* to be
> a brand you trust — `paypa1.com`, `icic1bank.com`, or `paypal.com` written with a
> Cyrillic "а" that looks identical but isn't.
>
> **The gap it closes.** Most phishing defences either rely on a blocklist of
> already-reported bad sites, or compare domains character-by-character — which is
> blind to homoglyphs (different Unicode characters that *look* the same). Fresh
> look-alike domains are registered faster than blocklists can catch them, and they
> are the ones used in the most damaging targeted attacks. Unmaskr tackles exactly
> this slice: it reads the domain string and judges, in real time, how close it is to
> a brand you trust.
>
> **How it works (and why you can trust it).**
> 1. It normalises the domain to a homoglyph-free "skeleton" (Unicode UTS #39).
> 2. It measures similarity to a list of protected brands with a weighted
>    edit-distance algorithm.
> 3. It searches for brand names hidden inside the domain.
> 4. It explains its verdict: which brand is being impersonated, the exact trick used,
>    and a 0–100 risk score.
>
> **What you see.** Nothing, on ordinary sites. A clear fake is stopped on a full-page
> warning that shows which part of the address is false, with one button to the real
> site. A doubtful one gets a yellow bar, and bad links get a small label *before* you
> click them (red for fakes, amber for doubtful ones). It also spots pages that
> pass themselves off as a bank, shop or wallet they don't belong to, fake "sign-in windows" drawn inside a page, and links
> whose text shows one address but go to another. Got a suspicious SMS or WhatsApp
> message? Paste all of it into the popup for a plain answer. If you already typed
> something on a fake site, one page tells you what to do now (in India: call 1930).
> 178 brands are protected out of the box (Indian banks, UPI apps and
> government portals plus global tech, social, shopping, banking and crypto brands).
>
> **Private by design.** Everything runs on your device. Unmaskr makes **no
> network requests** — no servers, no accounts, no tracking, no analytics. It checks
> page addresses, link text, the page title and *whether* a password field exists —
> never what you type, your passwords, or your files. If you turn on "Also protect sites
> I visit often" (off by default), it keeps a list of up to 300 site names on your device;
> turning it off deletes the list. Your browsing never leaves your browser. (It's open-source — read the code.)
>
> **Not a replacement for Chrome's Safe Browsing — a complement to it.** Safe Browsing
> is great at known-bad URLs; Unmaskr focuses on the look-alike domains that slip
> past blocklists because they're brand new. Run both.
>
> Open-source (MIT): https://github.com/Abijith-Kumar-Sinha/Unmaskr

---

## Single-purpose description (reviewer field)

```
Unmaskr has a single purpose: to detect and warn the user when the domain of the
page they are viewing (or a link on that page) is a look-alike imitation of a trusted
brand, including Unicode homoglyph disguises, is a machine-made name of the kind phishing
kits use on free hosting, or is a fake login page imitating such a brand. All detection
is local analysis of addresses and simple page signals; the extension performs no other
function.
```

---

## Permission justifications

The extension declares the **minimum** set needed for real-time, on-device detection.
It does **not** request `tabs`, `scripting`, `webRequest`, `cookies`, `history`, or any
other permission. (The `tabs` permission was removed once we confirmed that reading a
tab's URL is already covered by the host permissions below — fewer permissions, same
behaviour.)

| Declared | Type | Justification |
|----------|------|---------------|
| `http://*/*`, `https://*/*` | `host_permissions` | Required to read the **address** of each page you visit and the links on it, so the domain can be checked for look-alikes in real time. The content script (`content.js`) reads page and link addresses, link text, the page title / `og:site_name`, whether a password, OTP or card field is present (never its value), and the addresses of embedded frames, to detect look-alike links and fake login pages. It sends these strings only to the extension's own background worker for analysis; none of it is transmitted or kept (the one exception, off by default, is under `storage`). Same host scope lets the background worker read the active tab's URL to set the badge. |
| `storage` | API permission | Stores settings, sites you marked as safe, counters and the last 8 fakes stopped in `chrome.storage.local`; only if the user turns on "Also protect sites I visit often", the names of up to 300 opened sites with day counts, deleted when it is turned off; the address of a page that was stopped, for the session only, in `chrome.storage.session`. Never synced or transmitted. |

**Content-script scope.** `content_scripts.matches` is `http://*/*` and `https://*/*`
only (no `file://` access).

**Why broad host access is unavoidable.** A phishing look-alike can be hosted on *any*
domain, so the check has to be able to run on any site. The extension cannot know in
advance which domains are malicious — that's the whole point — so it cannot enumerate a
narrow host list. Access is used solely for local detection; nothing is sent anywhere.

---

## Privacy practices (Web Store "Privacy" tab)

- **Single purpose:** as above.
- **Data handled:** nothing is transmitted off the device. Local only: counters,
  the last 8 fakes stopped, sites marked as safe, settings; and, only after the user turns on a
  switch that starts off, the names of up to 300 opened sites.
  The store counts local-only handling too, so check the form's current wording on *web
  history* before answering. (See `PRIVACY.md` for the full policy.)
- **Remote code:** None. All code ships in the package; no `eval`, no remotely hosted
  scripts.
- **Privacy policy URL:** link to the hosted `PRIVACY.md`
  (e.g. `https://github.com/Abijith-Kumar-Sinha/Unmaskr/blob/main/PRIVACY.md`).
- Tick the certifications: *does not sell/transfer data to third parties*, *not used for
  purposes unrelated to the single purpose*, *not used for creditworthiness/lending*.

---

## Store assets checklist

| Asset | Spec | Status |
|-------|------|--------|
| Icon | 128×128 PNG | ✅ `icons/icon128.png` (from `icons/icon.svg` by `scripts/make-icons.py`) |
| Screenshots | 1280×800 or 640×400, 1–5 | ✅ five, made by `scripts/store-shots.py` (run it again after any change to the look) |
| Small promo tile | 440×280 | ✅ made by `scripts/make-icons.py` |
| Privacy policy URL | public link | ✅ `PRIVACY.md` (host on GitHub) |

---

## Pre-submission build

Build the publishable package with the demo hook stripped:

```
npm run build:ext:store
```

Then zip the `extension-dist/` folder for upload. Verify before zipping:
- `manifest.json` permissions are `["storage"]` + host permissions only.
- `content.js` contains no `unmaskr-test` string (the demo hook is dead-code-
  eliminated in the store build — grep it to confirm).
