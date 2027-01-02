# Unmaskr — Red-Team Assessment (VAPT)

A vulnerability assessment and penetration test of Unmaskr **by its own author**:
attack the detector and the extension the way a phisher would, report what got
through, fix it, then re-run the same attacks to prove each fix.
Target: Unmaskr **v0.2.0** (as shipped for the DAA project). Result: **v0.3.0**.
Date: 2026-11-22.

| | v0.2.0 (shipped) | v0.3.0 (after fixes) |
|---|---|---|
| Fuzzer attacks that bypass the detector | **52.6 %** (541 / 1,028) | **9.2 %** (145 / 1,574) |
| False alarms on legitimate foreign-language (IDN) domains | 33.3 % | **0 %** |
| Page-level attacks caught (lab pages, §4) | **1 / 9** | **9 / 9** |
| Hostile page can hide the block screen | **yes** | no |
| Tranco top-50k: warnings / wrongful blocks | 27 / 0 | 35 / 0 |
| Controlled lookalikes: recall / precision | 99.7 % / 92.5 % | 99.6 % / **93.6 %** |

The case count grew because the brand list grew from 30 to 45 brands (the
fuzzer generates attacks for every brand). Per-family rates are the
apples-to-apples comparison (§3).

---

## 1. Scope and method

**In scope:** the detection engine (`src/algorithms/scoring.ts`), its data
(`src/data/brands.ts`), and the MV3 extension (`src/ext/*`: background
service worker, content script, popup, manifest).
**Out of scope:** Chrome itself, the user's OS, network attacks.

**Attacker model.** A phisher who can register any domain, host any page, and
send any link. They know how Unmaskr works (it is open source). They cannot
modify the extension or its storage.

**Method** — the pen-test loop from the course, run as code:

1. **Recon:** read the engine and extension source; list every trust decision
   (what makes a domain "official", "safe", or "trusted").
2. **Assess:** a fuzzer (`scripts/redteam/fuzz.ts`) generates attack domains,
   one technique per family, for every protected brand, plus a benign control
   set. Research on comparable tools and papers (two literature passes, in the
   VAPT course folder) supplied the page-level attack list.
3. **Exploit:** proof-of-concept attack pages (`scripts/redteam/pages/`) for
   attacks the domain can't reveal.
4. **Report:** findings RT-01 … RT-21 below, rated by impact.
5. **Fix → retest:** each fix is checked by re-running the fuzzer, the 50k
   Tranco false-positive sweep, the lab pages, and a regression test per finding
   (`scripts/test.ts`).

**Severity scale.** *Critical:* a phishing domain gets an explicit "safe /
Official" verdict. *High:* a common attack gets no warning, or a control can be
disabled by the attacker. *Medium:* a less common attack is missed, or the
user's trust settings can be abused. *Low:* false alarms or inconsistent signals.

---

## 2. Findings

| ID | Finding | Severity | Before | After |
|---|---|---|---|---|
| RT-03 | A brand's exact name on a cheap new TLD (`paypal.sbs`, `amazon.bond`, `paytm.cfd`) was labelled **"Official domain"** | Critical | 53.6 % bypass | 0 % (warn or block) |
| RT-04 | A homoglyph **inside the TLD** (`paypal.cоm`, Cyrillic о) was labelled "Official domain" | Critical | 53.6 % bypass | 0 % (block) |
| RT-05 | Brand + ordinary word on `.com`, with no lure word (`hdfcbank-netbanking.com`, `sbi-yono.com`) passed as safe | High | 92.9 % bypass | 20.9 % (see residual R-1) |
| RT-11 | A hostile page could **hide the block screen** with its own CSS or cover it with a higher element | High | page wins | overlay survives 4/4 attacks |
| RT-12 | A login page on an unrelated domain that **names a bank and asks for a password** got no warning (domain-only check) | High | missed | warning bar |
| RT-01 | Username trick `https://hdfcbank.com@evil.xyz` — the manual checker read the wrong host, and the link scanner didn't flag it | High | warn only / missed | block |
| RT-02 | A brand's real address used as a decoy sub-domain (`paypal.com.account-check.xyz`, `paypal.com-secure.net`) only warned | Medium | warn only | block |
| RT-16 | A suspicious domain with a **live password/OTP field** only got a dismissible bar | Medium | warn | block screen |
| RT-13 | **Browser-in-the-browser**: a fake sign-in window drawn inside the page with a fake `accounts.google.com` address bar | Medium | missed | warning bar |
| RT-14 | Link text shows a bank's address but the link goes elsewhere (`<a href="evil.top">www.hdfcbank.com</a>`) | Medium | missed | flagged "fake link" |
| RT-15 | `data:` pages and **blob:** login pages (built inside the browser, invisible to scanners) were never checked | Medium | missed | flagged |
| RT-08 | "Report as safe" could whitelist a **homoglyph spoof** forever after one mis-click | Medium | possible | blocked by design |
| RT-09 | **Trust-on-repeat poisoning:** 3 visits to a lookalike that slipped past the rules made it permanently "official", so later rule fixes could never catch it | Medium | possible | learned sites are targets only |
| RT-06 | Missing high-target Indian brands: Income Tax, UIDAI/Aadhaar, DigiLocker, Parivahan e-challan, NPCI, LIC, more banks, Airtel | Medium | not protected | 15 brands added |
| RT-07 | Legitimate foreign-language domains (`københavn.dk`, `straße.de`, `łódź.pl`) were falsely flagged as homoglyph attacks | Low | 33.3 % FP | 0 % |
| RT-10 | The toolbar badge ignored the user's safe list — a red ✕ on a page the user had marked safe | Low | inconsistent | consistent |
| RT-17 | **Parser differential:** `https://evil.xyz\@hdfcbank.com` was read as "official HDFC", but browsers treat `\` as `/` and go to evil.xyz (manual checker) | Medium | official HDFC | evil.xyz (browser-exact) |
| RT-18 | A brand name on **any** 2-letter country domain (`paypal.ws`, `amazon.cc`) was labelled "Official" and switched off the page checks and link-text checks | Medium | trusted | page checks run; no "Official" label |
| RT-19 | **Trust poisoning, page level:** learned sites skipped the page checks, and visits count per page load, so a fake login that reloads itself twice switched them off | Medium | possible | only official or user-allowlisted sites skip |

| RT-20 | **Fail-open parse:** a malformed `%` in the username (`https://hdfcbank.com%@secure-check.xyz`) made decoding throw after the host was read, so the username — and its decoy signal — was dropped | Medium | safe | block (raw username kept) |

| RT-21 | **OAuth consent phishing:** on a real Google/Microsoft consent screen the page's own domain is fine, so nothing checked where the app sends your account (`redirect_uri`) | Medium | missed | warning bar when the target is a lookalike (`oauthRedirectTarget()`, lab page `oauth-consent.html`) |

RT-17 to RT-20 were found by automated security reviews of the v0.3.0 commits
(RT-20 in the RT-17 fix itself) and fixed in follow-ups. They show the method
working on its own output: every fix gets re-attacked.

### Root causes and fixes

- **RT-03 / RT-04** — `ownsName` brands were "official" on *any* TLD not on the
  suspicious list. Now only on mainstream gTLDs and 2-letter ccTLDs, with an
  ASCII check (`mainstreamTld()`). 16 abused new gTLDs were added to the
  suspicious list. A homoglyph in the TLD is now a homoglyph signal.
- **RT-05** — a brand embedded in a longer name needed a lure word or a
  throwaway TLD. Now a **money/government brand as a whole hyphen-separated word**
  warns on its own (`STRICT_COMBO` categories). India-specific lure words were
  added (netbanking, yono, aadhaar, ekyc, challan, fastag, parcel, redelivery…).
- **RT-01 / RT-02** — `parseHost()` now strips the userinfo part (everything
  before the last `@`) the way a browser does. A brand's real domain found in
  the userinfo or as a sub-domain prefix is a "decoy" signal (weight 0.65 →
  block).
- **RT-07** — script detection used code-point ranges, so any non-ASCII Latin
  letter (ø, ł, ß) counted as "another script". It now uses the real Unicode
  `Script` property. Latin + CJK is allowed, per UTS #39 "Highly Restrictive".
- **RT-08 / RT-09 / RT-10** — trust logic: the allowlist is ignored when the
  domain uses homoglyphs. Learned sites are excluded from the "official" check
  for their own domain. The background passes the allowlist to the engine.
- **RT-17** — any input with a scheme, `@` or `\` is parsed by the WHATWG `URL`
  parser (the browser's own), so Unmaskr judges exactly the host the browser
  will visit. The manual fallback also splits on `\`.
- **RT-18** — two trust levels. A brand name on a country domain stays
  un-flagged (Google alone owns about 200 ccTLDs, so flagging them would flood
  false alarms). Only **major-market** ccTLDs (`MAJOR_CC`: .de, .co.uk, .co.in…)
  count as official for the page and link checks. Obscure ones get the label
  "Brand name on a country domain", not "Official".
- **RT-19** — the page checks are skipped only for an official brand site or a
  user-allowlisted one, never a learned one.
- **RT-11** — the block screen now lives in the browser's **top layer**
  (`popover`), so no z-index can cover it. Its box styles are inline
  `!important`, and a guard restores it if it is removed, restyled or closed.
- **RT-12 / RT-13 / RT-14 / RT-15 / RT-16** — new page-level checks in the
  content script (re-run when the page changes and after clicks):
  a visible password/OTP/card field + a brand in the title on a non-brand site.
  A fake address bar above an iframe inside a fixed/absolute box. Link text that
  is a brand's address pointing elsewhere. `data:text/html` links, and blob:
  pages with a password field (`match_origin_as_fallback` lets the content
  script run there).

---

## 3. Fuzzer results (per family)

`npx tsx scripts/redteam/fuzz.ts <label>` → `data-eval/redteam-<label>.json`.
Bypass = verdict "safe".

| Attack family | v0.2.0 bypass | v0.3.0 bypass | v0.3.0 block |
|---|---:|---:|---:|
| userinfo trick | 0 % (warn only) | 0 % | 100 % |
| official domain as sub-domain decoy | 0 % (warn only) | 0 % | 100 % |
| combosquat on .com / .in (no lure) | 92.9 % | 20.9 % | 0 % (warn) |
| brand on abused new gTLD | 53.6 % | 0 % | 54.4 % |
| homoglyph in TLD | 53.6 % | 0 % | 100 % |
| bit-flip squat | 6.0 % | 6.2 % | 0 % |
| Indic digit-zero for "o" | 0 % | 0 % | 100 % |
| control: Cyrillic homoglyph | 0 % | 0 % | 100 % |
| control: 1-letter typo | 7.1 % | 7.0 % | 0 % |
| **all attacks** | **52.6 %** | **9.2 %** | |
| benign IDN (false alarm) | 33.3 % | 0 % | |
| benign official / popular | 0 % | 0 % | |

(Invisible characters such as zero-width spaces were dropped as an attack family:
browsers remove them from hostnames, so `pay<ZWSP>pal.com` really is paypal.com.
The engine now strips them the same way.)

---

## 4. Page-level proof-of-concept lab

`scripts/redteam/pages/` — serve the repo root
(`python -m http.server 8137 --bind 127.0.0.1`) and open a page. With the
extension installed, Unmaskr attacks it directly. Add `?harness` to load the
built content script without installing (`?harness=v020` loads the shipped
v0.2.0 build for comparison). Results below are from the harness in Chrome.

| Page | Attack | v0.2.0 | v0.3.0 |
|---|---|---|---|
| `fake-login.html` | HDFC-titled login on an unrelated host | nothing | warning bar |
| `fake-login.html#unmaskr-test=paypal.bond` | suspicious domain + live password field | nothing (read as official) | **block screen** |
| `bitb.html` (click "Sign in") | fake Google sign-in window | nothing | warning bar |
| `links.html` #1 | text `www.hdfcbank.com` → `secure-verify-portal.top` | — | "fake link" |
| `links.html` #2 | `https://hdfcbank.com@secure-check.xyz` | — | "fake" |
| `links.html` #3 | `data:text/html` link | — | "hidden page" |
| `links.html` #4 | `paypal.com.account-check.xyz` | warn | "fake" |
| `links.html` #5 | `hdfcbank-netbanking.com` | — | "risky" |
| `links.html` #6–7 | controls: real PayPal, `google.co.in` | — | — (correct) |
| `tamper.html#unmaskr-test=pаypal.com` | page hides / closes / deletes / covers the block screen | **hidden** (`display:none`) | still attached, open, visible, topmost |

---

## 5. False-positive cost (Tranco top 50,000)

`npx tsx scripts/eval/evaluate.ts`. Warnings went **27 → 35**, and wrongful
**blocks stayed at 0**. Most of the new warnings come from the new brands
colliding with real names (UIDAI ↔ `vidal.fr`, Yes Bank ↔ `tcsbank.ru`,
LinkedIn ↔ `linkcdn.cloud`). Binance was dropped from the list because
`binance` is one letter from the word `finance`. Precision on the controlled set
rose from 92.5 % to 93.6 %, because the new positives (more brands) outweigh the
new false alarms. Verdict latency stays under 2 ms at p99.

---

## 6. Residual risk (accepted, and why)

| ID | Risk | Why it stays |
|---|---|---|
| R-1 | Combosquats of **big tech/media/shopping brands** with no lure (`google-online.com`) still pass (the 20.9 %) | Those brands own hundreds of such names (`apple-cloudkit.com`, `microsoft-int.com`). Flagging them all added ~20 false alarms on the top 50k. Money and government brands, the India phishing targets, are strict. |
| R-2 | 1-letter typos / bit-flips of **4-letter cores** (`gpay → epay.com`) | They collide with real, unrelated sites. Short cores are matched only as whole words. |
| R-3 | Page heuristics can be evaded: no brand in the title, the password field inside a cross-origin iframe, a BitB window with no address text | These are heuristics, not proofs. They raise attacker cost, and the top-level domain checks still apply. |
| R-7 | The page checker's numbers are public, so a scammer can reword a page until it passes (v0.10) | It only adds warnings, with one exception: a title that merely mentions a brand is excused when the page reads as ordinary. A title that says it *is* the brand never is, nor is a password box on a look-alike address. The same goes for honest text drawn where nobody sees it (off the edge, or in the page's own colour), and for crowding a brand's picture address out of the eight that are sent, which copying the picture does anyway |
| R-4 | Sub-frames are not scanned (`all_frames: false`) | An embedded lookalike frame and BitB are caught from the top frame. Full frame scanning would multiply work on ad-heavy pages. |
| R-5 | Domain age, Certificate Transparency, live blocklists and redirect chains are not used | They need a network service or the `webRequest` permission. Unmaskr stays offline and private with the minimum permissions (`storage` only). |
| R-6 | Lab results come from the `?harness` loader, not an installed extension | Chrome removed command-line extension loading for branded builds. Re-run the lab pages once with the unpacked `extension-dist/` installed. |

---

## 6a. v0.4 follow-up (2026-11-28 → 12-08)

v0.4 added trust rules to cut false alarms (verified registries, owned domains, a
popularity gate), moved the engine into the service worker and widened the list to 79
brands. Two automated security reviews of those commits found five real issues; all are
fixed and each has a regression assert in `scripts/test.ts` or an end-to-end check.

| ID | Finding | Fix |
|----|---------|-----|
| RT-22 | "A brand's own site never flags links to that brand" would hide phishing posted on that brand's own user-content pages (a fake-Facebook link in a Facebook post, a fake-Google link in Gmail). | Rule removed. Later replaced by a narrow version: amber links only, only on banks / payments / finance / insurance / government sites, never for homoglyphs or the @ trick. |
| RT-23 | The dot-brand TLD rule (`blog.google`) also applied to *learned* sites: a learned site named like an open TLD (`shop`) would whitelist every `.shop` domain. | Explicit list of closed brand TLDs, curated brands only. |
| RT-24 | HSBC and Airtel "owned their name" on every non-abused TLD, so `hsbc.<obscure ccTLD>` read as official. | Removed; real country domains listed explicitly. |
| RT-25 | The popularity gate was a Bloom filter shipped in the extension; its ~0.1 % false positives can be searched offline for a lookalike that reads as "popular" (~1,000 tries) and skips the name checks. | Exact sorted list + binary search. |
| RT-26 | The engine RPC returned nothing for inputs over 2,048 characters, so padding a link or an OAuth URL switched the check off (fail-open). | Inputs over 64 KB fail **closed** (suspicious); links with user-info send only scheme + user-info + host. |

Fuzzer on the 79-brand corpus (2,804 attacks): **3.5 %** bypass; benign controls 0 / 212.
Known gap found while building the demo: a digit swap combined with a lure word
(`g00gle-login.xyz`) is rated safe. *(Fixed in v0.5.)*

---

## 6b. v0.5 follow-up (2026-12-23)

v0.5 judges free-hosting customers separately and protects 165 brands. Automated security
reviews of each commit, plus our own checks, found the issues below. All are fixed, each with a
regression assert in `scripts/test.ts`.

| ID | Finding | Fix |
|----|---------|-----|
| RT-27 | Trust hole already present in v0.4: a brand on *any* suffix of a big market read as official, so `google.sn.cn` was trusted. | A brand holds its name only on ordinary suffixes of a market. |
| RT-28 | `.рус` was treated as a disguised ending, flagging ordinary Russian sites. | The ending must imitate a real one. |
| RT-29 | Rented second levels (`paypal.com.de`) read as the brand's own country site. | Not trusted. |
| RT-30 | Any `*-msedge.net` name passed as Microsoft plumbing; anyone can buy one. | Explicit list. |
| RT-31 | Padding, or an innocent word such as "pineapple", hid a brand in a sub-domain. | Every occurrence is tested; bait lifts the length limit. |
| RT-32 | Amazon S3 buckets shared one site identity, so clearing one cleared all. | Each bucket is its own site. |
| RT-33, 36, 37 | Wildcard hosting rules could swallow the label the attacker chose. | Hosts are judged with both boundaries and the stricter verdict wins, in the rules and the ML mode. |
| RT-34 | Two `run.app` services or two DigitalOcean Spaces shared an identity. | Exact boundaries. |
| RT-35 | Short regulated names (`pn8india-login.com`, `gpayindia.xyz`) slipped through. | Stricter handling with bait or a cheap ending. |
| RT-38 | Exempting ordinary words ("chaser") also hid `chaserewards.com`. | An exemption never applies when bait follows the name. |
| RT-39 | Only the first occurrence was checked, and in `playstation-paypal.com` the weaker brand won. | Every occurrence is checked; the strictest brand is used. |
| RT-40 | Trusting any company name on business services such as `onelink.me` also trusted `paypal.onelink.me`, and switched off the password-page block and the sign-in redirect check there. | An exact list of 21 addresses already in use, whose names nobody else can register. |
| RT-41 | A harmless brand shielded a bank or payment brand in the same name (`microsoftpaypal.com`; also in v0.4). | The regulated brand is judged first. |
| RT-42 | A genuine app link can carry another destination (`icicibank.onelink.me/x?af_r=…`). | The destination is judged, for links and for sign-in redirects. Only for the listed genuine addresses: any other wrapper is judged itself. |
| RT-43 | Found while building the new warning screen (v0.6): a page can load its own font under any name, so a warning set in a named font could be blanked or have its letters changed. | Warning text that matters is drawn as shapes, not set in a font. |
| RT-44 | A page can cancel navigations it can see, so "Go to the real site" could be made to do nothing. | The background worker opens the site, and only a protected brand's own address or a site the user visits often. Covered by `scripts/e2e.py`. |
| RT-45 | A page that reloads itself was "learned" after three loads, and v0.6 would then have offered it as the real site. | A site counts once a day at most, and a learned site is never called real or offered as a destination: only brands on our own list are. |
| RT-46 | CSS custom properties, `zoom`, text direction and inherited styles cross into a shadow tree, and the yellow bar was not in the top layer. A page could blow the block screen up, reverse its words or hide the bar. | No custom property is read, page zoom is undone, direction is fixed, and the bar now shares the block screen's top-layer guard. |
| RT-47 | A page containing its own element with the id `unmaskr-host` switched every warning off, because the script took it for our own. | The script keeps its own record of what it has shown and never asks the page. |

**Fuzzer** on the 165-brand set (5,919 attacks): **8.6 %** bypass; benign controls 0 / 394. This
is not comparable with v0.4's 3.5 %, which ran on 79 brands. The structural attacks stay at 0 %:
user-info trick, domain as sub-domain, homoglyphs, disguised endings. What gets through is mostly
one-letter typos (35.5 % of bit-flips, 30.4 % of plain typos), because short and word-like names
now need a second clue. That is a deliberate trade for fewer false alarms.

---

## 6c. v0.7 follow-up (2026-12-28)

v0.7 moves the red warning off the hostile page and onto the extension's own page. Two review
rounds (an attacker's view, an everyday user's view, a code reader's view, each finding checked by
a second reviewer or a test) and the automated security reviews found the issues below. All are
fixed; each has an assert in `scripts/test.ts` or a case in `scripts/e2e.py`.

| ID | Finding | Fix |
|----|---------|-----|
| RT-48 | An address only a bank or office can own, glued to the front of another (`hdfc.bank.in.verify-kyc.top`, `cybercrime.gov.in.net`), was only a warning or nothing. | Read as a borrowed address: stopped. |
| RT-49 | Anyone can buy `phonepe.biz`, and it read as "the real PhonePe". Our own list named `gpay.app`, which was never registered. | A brand's name on an open ending is official only if it is one of the 100,000 most-visited sites. The list was checked against DNS and the registries. |
| RT-50 | The warning was drawn inside the hostile page, so every defence was a race against that page. | The tab is moved to the extension's own page. The in-page screen stays as a fallback where Chrome does not allow the move (private windows). |
| RT-51 | One link with thousands of dots kept the shared worker busy: a fake opened in another tab showed no warning for 30 s. | Long names are cut to the part that decides; 10,000 dots take about 7 ms instead of 9 s. |
| RT-52 | IP addresses were cut in half, so marking `192.168.29.1` as safe also cleared strangers' addresses. | An IP address is one site, and is never learned. |
| RT-53 | A page that changes constantly, is rewritten with `document.write`, or reveals its password box by a style change never got the login check. | The checks run at a steady pace however busy the page is, and again when a field is focused. |
| RT-54 | A text box drawn as dots is a password box in disguise; invisible or Cyrillic letters in the title hid the brand. | Masked boxes of any type count, and titles go through the same look-alike table as addresses. |
| RT-55 | SVG pages got no warning, and a page could mark its links as "already checked" or swap a link's address after the check. | Warnings are drawn on any document type; what has been checked is remembered by the extension, not in the page. |
| RT-56 | A wrapper inside a wrapper, `google.co.in/url`, Facebook and DuckDuckGo redirects hid a fake link. | Known redirect addresses are unwrapped, several layers deep. |
| RT-57 | `10.evil.com` counted as a home-network address and skipped the login check. | Only complete private IP addresses and local names do. |
| RT-58 | The first version of the Outlook / Office 365 / Gmail rules skipped sub-domains and SharePoint altogether (`outlook-login.evil.xyz`). | Skipped only when no bait word stands beside the name and the ending is not a throwaway one. |
| RT-59 | Opening hundreds of other sites could push the user's regular sites out of the protected list. | Regular sites have their own places in it. |
| RT-60 | Removing or replacing the page's root element pushed the yellow bar off. | The guard follows the new root, and repeated removal leads to the red page. |
| RT-61 | A title padded with invisible characters hid the brand behind the length limit. | Cleaned before it is cut. |
| RT-62 | A fake pop-up's address bar filled in by script was missed after the extension stopped reading what people type, and marking it editable hid it too. | Read-only boxes are read as shown; an editable area is skipped only once someone has typed in it. |
| RT-63 | A row of emoji in a pasted message could keep the popup's checker busy for ever. | Trimmed character by character; asserted in the tests. |
| RT-64 | After FAQ pages stopped counting as "hiding the warning", a see-through overlay or a dialog could cover the yellow bar, or make a click land on "Dismiss". | The bar is raised again whenever the page opens a dialog or pop-over, and under a dialog only the button to the real site works. |

The reviews also found that some warnings were wrong for honest sites, which matters as much:
sign-in pages that only mention a brand ("Sign in with Google"), bank sister sites (SBI Mutual
Fund, HSBC Kuwait), FAQ pages accused of "hiding our warning", and a "Go back" button that closed
the tab when the page before was slow to load.

**Fuzzer** on the 169-brand set (6,069 attacks): **9.3 %** bypass (v0.6 on 165 brands: 8.6 %);
benign controls 0 / 489. The rise comes from the four new mail names, which need a second clue. The
structural attacks stay at 0 %. v0.8.1, 174 brands (6,252 attacks): **9.4 %**, benign 0 / 505.

**Not covered:** the planned third attack round against the finished warning page did not run to the
end. What stands behind that page is the browser test and the two rounds above.

**New residual risk.** In a private window Chrome does not let an extension show its own page, so the
warning is still drawn inside the fake there. An `inert` page leaves our yellow bar visible but its buttons dead.

## 6d. Check before the Chrome Web Store (v0.8.1 → v0.8.2, 2026-12-29)

Read: every script in the store package. Attacked: the built extension, with 40 local hostile pages, and
the checker with addresses and messages built to be slow. By the author's own tools, not an outside tester.

| ID | Problem in v0.8.1 | Fixed in v0.8.2 |
|---|---|---|
| RT-65 | **Serious.** One tab full of long `pages.dev` links kept the shared checker busy: the warning about a fake in another tab came 7 to 19 s late (normally 0.1 s). The new rule of v0.8.1 made each such link slower. | Tabs take turns of a few milliseconds. With five hostile tabs a fake is stopped in about 0.1 s. |
| RT-66 | A form with a field named `parentElement` hid a fake sign-in window from the check. | Forms are asked through the browser's own functions, which a page cannot rename. |
| RT-67 | A password box in a web component, or in a frame of the same site, was not seen: no "This may not be PayPal" bar, and a suspicious site was not stopped. | Both are searched: closed components, frames in frames, `<object>` and `<embed>`, any depth, and boxes added or uncovered later. (Two automated reviews of the commits found gaps in the first versions of this fix.) |
| RT-68 | Links inside a drawing (SVG) or a picture map got no label. | Checked like other links. |

**Held up:** no remote code, `eval` or HTML built from text; no network request; nothing a website can open
or message; only the `storage` permission; clobbered `document` functions, a page that rewrites itself, a
strict style policy; no address or message took over 30 ms; no known holes in React, the only library shipped.
Build tools with known holes were updated (they never ship).

**Real pages:** 61 of 87 loaded, no warning. **Browser test:** 70 of 70.

**Still open, accepted:** a page can delete our small link labels, or change a link's address after we
read it (the fake itself is still stopped when it opens). A password box in a frame from *another* site is not seen (R-3), nor one in
an `<embed>` inside a web component, nor one that is
uncovered by style alone until someone clicks or types near it. Someone who has already broken
Chrome's own page sandbox could read or change the extension's settings.

**v0.9.0 (new sign-in page check).** An automated review of the change found, all fixed: a page that already had its yellow bar
was no longer stopped when a password box appeared later (RT-69); a much visited service (`ipfs.io`) shielded the pages on it
(RT-70); `docs.google.com.`, with a dot at the end, was treated as another site (RT-71). Browser test: 78 of 78.
The check reads titles: a fake with no brand in its title, only in its logo, still passes.

---

## 7. Reproduce

```bash
npx tsx scripts/test.ts                 # smoke + one regression per finding
npx tsx scripts/redteam/fuzz.ts after   # attack families + benign controls
npx tsx scripts/eval/evaluate.ts        # Tranco 50k + controlled positives
npm run build:ext                       # dev build (demo hook) → extension-dist/
```

**v0.10.0 (new page checker), before release.** An automated review of the change found three holes and we found a fourth (RT-75) while fixing them. All fixed, each with a check in `scripts/test.ts` or `scripts/e2e.py`:

| ID | Problem | Fix |
|---|---|---|
| RT-72 | A title of a few long words made of one letter (`aaaaaaaa aaaaaaaa ...`) froze the checker every tab shares: 8 s for ten words, minutes for more, with no warnings anywhere meanwhile | Each place in the name is tried once per word: under 1 ms |
| RT-73 | A form with a field called `getAttribute` stopped the page from being read, so it got no warning; and after 20 changes the last opinion was kept for good | Read through the browser's own functions; a page that can't be read is excused nothing; a changed page is always read again |
| RT-74 | Honest text hidden inside a fake could make it read as ordinary | Only what is visible counts, and a page that shows the brand's heading, logo or pictures is never excused |
| RT-75 | Hundreds of very long image addresses made the page too big to judge, so it got no warning | At most eight addresses of a kind are sent, as in training |

**v0.10.1, found while using it.**

| ID | Problem | Fix |
|---|---|---|
| RT-76 | Chrome puts the extension's worker to sleep after 30 s and wakes it at its lowest priority. On one laptop it then got almost no processor time, so no warning came until the popup was opened. The browser tests keep the worker awake and never saw it | The worker is kept awake while a page is on screen, and woken as soon as a hidden page is shown again. If an answer still takes over half a second, the page briefly holds an empty, unseen frame of ours, which lifts the priority. With one core kept busy on purpose (`scripts/wake.mjs --busy`) the answer comes after 0.5 to 0.7 s; before, not within 20 s |
| RT-77 | That frame needs a file web pages may load, which could tell a scam page that Unmaskr is installed | The file answers only to an address Chrome changes every session (`use_dynamic_url`), so it can't be looked up; this is why Chrome 130 is now the minimum. Checked on 130, 136 and 151. A page can still notice that a small element was added |
| RT-78 | Opening the same fake twice made the second 'Go back' go one page too far | It goes further only when the page before sent the tab straight back without being clicked or typed on |
