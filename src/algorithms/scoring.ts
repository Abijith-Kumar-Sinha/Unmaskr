import { skeleton } from './confusables'
import { ABLATE } from './ablation'
import { isPopular, isWord } from './popular'
import { weightedEditDistance, editDistanceOnly, similarity, type EditOp } from './editDistance'
import { findPatterns } from './horspool'
import { decodeHost } from './punycode'
import { registrableParts } from '../data/publicSuffix'
import { ESTABLISHED } from '../data/established'
import {
  BRANDS,
  VERIFIED_SUFFIXES,
  DOT_BRAND_TLDS,
  INFRA,
  TENANT_HOSTS,
  VERIFIED_TENANTS,
  SUSPICIOUS_TLDS,
  COMMON_TLDS,
  LURE_WORDS,
  type Brand,
} from '../data/brands'

export type Level = 'safe' | 'suspicious' | 'dangerous'

export interface Homoglyph {
  orig: string
  canon: string
  script: string
}

export interface Signal {
  label: string
  detail: string
  weight: number
}

export interface Verdict {
  input: string
  host: string
  registrable: string
  sld: string
  tld: string
  skeleton: string
  level: Level
  score: number // 0..100
  brand: Brand | null
  similarity: number
  distance: number
  trace: EditOp[]
  signals: Signal[]
  homoglyphs: Homoglyph[]
  ops: number
}

// Real Unicode Script property (not code-point ranges), so legitimate Latin
// letters outside ASCII — 'ø', 'ł', 'ß', 'æ' — count as Latin. The old range
// check called them 'Unicode', which made københavn.dk / straße.de look
// mixed-script and raised false homoglyph warnings (red-team finding RT-07).
// Han/Hiragana/Katakana/Hangul share one 'CJK' group: Japanese and Korean
// names legitimately mix them.
const SCRIPTS: [string, RegExp][] = [
  ['Latin', /\p{Script=Latin}/u], ['Cyrillic', /\p{Script=Cyrillic}/u], ['Greek', /\p{Script=Greek}/u],
  ['Armenian', /\p{Script=Armenian}/u], ['Hebrew', /\p{Script=Hebrew}/u], ['Arabic', /\p{Script=Arabic}/u],
  ['Devanagari', /\p{Script=Devanagari}/u], ['Bengali', /\p{Script=Bengali}/u], ['Gurmukhi', /\p{Script=Gurmukhi}/u],
  ['Gujarati', /\p{Script=Gujarati}/u], ['Oriya', /\p{Script=Oriya}/u], ['Tamil', /\p{Script=Tamil}/u],
  ['Telugu', /\p{Script=Telugu}/u], ['Kannada', /\p{Script=Kannada}/u], ['Malayalam', /\p{Script=Malayalam}/u],
  ['Thai', /\p{Script=Thai}/u], ['Georgian', /\p{Script=Georgian}/u], ['Cherokee', /\p{Script=Cherokee}/u],
  ['CJK', /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u],
]

export function scriptOf(ch: string): string {
  const c = ch.codePointAt(0) ?? 0
  if (c <= 127) return 'Latin'
  if (c >= 0xff00 && c <= 0xffef) return 'Full-width' // full-width 'ａ' is Script=Latin, but a disguise
  for (const [name, re] of SCRIPTS) if (re.test(ch)) return name
  return 'Unicode'
}

// The set of letter-scripts present in a label (combining marks ignored, so an
// accented Latin letter like 'ü' counts as Latin, not a separate script). Used
// for UTS #39 mixed-script detection.
export function letterScriptsOf(label: string): Set<string> {
  const scripts = new Set<string>()
  let kana = false // was the last letter Japanese?
  for (const ch of label.normalize('NFD')) {
    if (/\p{M}/u.test(ch)) continue // combining diacritical mark
    if (!/\p{L}/u.test(ch)) continue // digit / hyphen / punctuation
    if (ch === 'ー' && kana) continue // the long-vowel mark in コーヒー; after a Latin letter it is a fake dash
    kana = /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(ch)
    scripts.add(scriptOf(ch))
  }
  return scripts
}

// Endings given out only to governments, armies, treaty bodies and, where the registry
// checks it, schools. An explicit list: go.it, edu.pl and mil.pl are open to anyone.
const INSTITUTION = /^(?!mil\.pl$)(?:gov|mil|edu|int|(?:[a-z]+\.)?(?:gov|gouv|gob|mil)\.[a-z]{2}|go\.(?:jp|kr|th|id|ke|tz|ug)|lg\.jp|ac\.(?:uk|in|jp|kr)|edu\.(?:au|in|cn|sg|hk|tw|br|tr|mx))$/
// <name>.bank.in and the like, with something else behind it.
const BORROWED = /(?:^|\.)((?!www\.)[^.]+\.(?:bank|fin|gov|nic)\.in)[.:/-]/
const ASCII_ONLY = /^[\x00-\x7f]*$/

const SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i

export function parseHost(input: string, noWild = false) {
  let host = input.trim().toLowerCase()
  let userinfo = ''
  // A full URL, or anything with a username part or a backslash, is parsed by
  // the browser's own WHATWG URL parser, so we read the same host the browser
  // will visit. A hand-rolled split disagreed on 'https://evil.xyz\@bank.com'
  // (browsers treat '\' as '/', so that goes to evil.xyz) — a parser differential.
  let parsed = false
  if (SCHEME.test(host) || /[@\\]/.test(host)) {
    try {
      const u = new URL(SCHEME.test(host) ? host : 'http://' + host)
      if (u.hostname) {
        // Fail closed (RT-20): a malformed %-escape in the username must not
        // throw us out of this branch with the userinfo lost — keep it raw.
        const raw = u.username + (u.password ? ':' + u.password : '')
        let decoded = raw
        try {
          decoded = decodeURIComponent(raw)
        } catch {
          /* malformed escape: judge the raw text */
        }
        host = u.hostname
        userinfo = decoded
        parsed = true
      }
    } catch {
      /* not a valid URL: fall back to the manual split below */
    }
  }
  if (!parsed) {
    host = host.replace(SCHEME, '') // strip scheme
    host = host.split(/[/\\?#]/)[0]
    // Userinfo trick (RT-01): in https://paypal.com@evil.xyz everything before
    // the last '@' is a throwaway username — the browser really goes to evil.xyz.
    const at = host.lastIndexOf('@')
    userinfo = at >= 0 ? host.slice(0, at) : ''
    host = host.slice(at + 1)
    host = host.replace(/:\d+$/, '') // strip port
  }
  // Browsers drop invisible code points from hostnames (UTS #46 'ignored'),
  // so 'pay<ZWSP>pal.com' really is paypal.com — strip them the same way.
  host = host.replace(/\p{Default_Ignorable_Code_Point}/gu, '')
  host = decodeHost(host) // xn--pypal-4ve.com -> the real Unicode domain
  // No real name is longer, and the end is the true owner. Without this a link with
  // thousands of dots kept the one shared worker busy, switching every tab off (RT-51).
  if (host.length > 253) host = host.slice(-253)
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) { // a bare IP address is one name, not 'site 29.1'
    return { host, labels: [host], tld: '', sld: host, subdomains: [] as string[], lastLabel: '', registrable: host, hosted: false, wild: false, userinfo }
  }
  const labels = host.split('.').filter(Boolean)
  // Split off the registrable label using the full Public Suffix List, so a
  // brand on any ccTLD (amazon.co.jp, google.com.ua) is read correctly.
  const { sld, suffix: tld, subdomains, registrable, hosted, wild } = registrableParts(host, noWild)
  const lastLabel = labels[labels.length - 1] ?? ''
  return { host, labels, tld, sld, subdomains, lastLabel, registrable, hosted, wild, userinfo }
}

const STRICT_COMBO = new Set(['Bank', 'Payments', 'Government', 'Finance', 'Insurance', 'Telecom', 'Logistics', 'Travel'])

// TLDs where a global brand that `ownsName` plausibly holds its own name:
// mainstream gTLDs + 2-letter ccTLDs. Before RT-03 *any* TLD outside the
// suspicious list counted, so paypal.sbs / amazon.bond read as "official".
function mainstreamTld(lastLabel: string): boolean {
  return ASCII_ONLY.test(lastLabel) && !SUSPICIOUS_TLDS.has(lastLabel) &&
    (COMMON_TLDS.has(lastLabel) || /^[a-z]{2}$/.test(lastLabel))
}

// Country domains of large markets where global brands really run their sites
// and sign-in pages (amazon.de, google.co.in, apple.com.au). Brand-on-ccTLD
// outside this set (paypal.ws, amazon.cc) is left un-flagged — Google alone
// owns ~200 ccTLDs — but is NOT trusted enough to switch off the page checks.
const MAJOR_CC = new Set([
  'uk', 'de', 'fr', 'jp', 'ca', 'au', 'in', 'it', 'es', 'br', 'mx', 'nl', 'se', 'pl', 'tr', 'ae',
  'sa', 'sg', 'eg', 'be', 'ie', 'at', 'ch', 'cn', 'kr', 'tw', 'hk', 'za', 'nz', 'ar', 'cl', 'id',
  'my', 'ph', 'th', 'vn', 'pk', 'ng', 'ru', 'ua', 'cz', 'dk', 'fi', 'no', 'pt', 'gr', 'il', 'us', 'eu',
])

// Suffixes a global brand really registers under: a bare TLD (google.de) or the
// ordinary commercial second level (google.co.uk, amazon.com.au). NOT every public
// suffix: google.sn.cn and facebook.id.vn were live phishing that v0.4 called
// official, because .cn and .vn are big markets (RT-27). Rented look-alikes of these
// (com.de, co.nl, com.se) are in the hosting list and are refused before this test.
const ORDINARY_SUFFIX = /^(?:[a-z]+|(?:com?|net|ne|org|or)\.[a-z]{2})$/

// ownsName: a global brand holds its exact name on mainstream TLDs. Match the
// RAW label (not its skeleton) so a confusable look-alike is never official.
// `strict` = only major-market ccTLDs (used for trust decisions).
function ownsHere(b: Brand, registrable: string, sld: string, lastLabel: string, strict: boolean): boolean {
  if (!b.ownsName || sld !== b.core) return false
  const suffix = registrable.slice(sld.length + 1)
  // github.io names are GitHub accounts, and global brands hold theirs
  // (google.github.io). Never used for trust decisions.
  if (registrableParts(registrable).hosted) return !strict && suffix === 'github.io'
  return mainstreamTld(lastLabel) && ORDINARY_SUFFIX.test(suffix) &&
    // phonepe.biz can be bought by anyone, so off country endings a trusted name must also be a visited one
    (!strict || MAJOR_CC.has(lastLabel) || (COMMON_TLDS.has(lastLabel) && isPopular(registrable)))
}

function isOfficial(b: Brand, registrable: string, sld: string, lastLabel: string, strict = false): boolean {
  return registrable === b.domain || !!b.altDomains?.includes(registrable) || ownsHere(b, registrable, sld, lastLabel, strict) ||
    (sld === b.core && VERIFIED_SUFFIXES.has(registrable.slice(sld.length + 1))) || // sbi.bank.in
    // A closed dot-brand TLD (blog.google, aws.amazon): curated brands only, from an
    // explicit list, never a learned site (its name could be an open TLD like 'shop').
    (b.category !== 'Your site' && DOT_BRAND_TLDS[lastLabel] === b.core)
}

/** Same test the engine uses to call a host the brand's own (not strict). */
export function isBrandOwned(input: string): boolean {
  const { registrable, sld, lastLabel } = parseHost(input)
  return BRANDS.some((b) => isOfficial(b, registrable, sld, lastLabel))
}

/** The curated brand this host officially belongs to, or null. Strict: used by
 *  the page-level checks (link text, fake windows, brand-named logins), so a
 *  brand name on an obscure ccTLD (paypal.ws) never switches them off. */
export function officialBrandOf(input: string): Brand | null {
  const { registrable, sld, lastLabel } = parseHost(input)
  return BRANDS.find((b) => isOfficial(b, registrable, sld, lastLabel, true)) ?? null
}

/** Two or more words joined by hyphens, one of them bait: 'outlook-login'. */
const baitLabel = (label: string) => { const w = skel(label).split(/[-_]+/); return w.length > 1 && w.some((x) => LURE_WORDS.includes(x)) }

/** An address only a vetted bank or office can register (hdfc.bank.in, epfo.gov.in). */
export const onVerifiedRegistry = (input: string) => VERIFIED_SUFFIXES.has(parseHost(input).tld)

/** On an OAuth sign-in / consent page, the address the app will send you (and
 *  the authorization code) to: the `redirect_uri` parameter, also looked up
 *  inside nested `continue`-style URLs (Google wraps it). Null elsewhere.
 *  Consent phishing runs on the REAL Google/Microsoft page, so the page's own
 *  domain looks fine — the redirect target is the part worth checking. */
export function oauthRedirectTarget(href: string, depth = 0): string | null {
  let u: URL
  try {
    u = new URL(href)
  } catch {
    return null
  }
  if (depth === 0 && !/oauth|authori[sz]e|consent/i.test(u.pathname)) return null
  const r = u.searchParams.get('redirect_uri')
  if (r) {
    try {
      const t = new URL(r)
      return t.protocol === 'http:' || t.protocol === 'https:' ? t.href : null
    } catch {
      return null
    }
  }
  if (depth < 2) {
    for (const k of ['continue', 'return_to', 'next']) {
      const c = u.searchParams.get(k)
      const t = c ? oauthRedirectTarget(c, depth + 1) : null
      if (t) return t
    }
  }
  return null
}

// kervzani-zulkari-velmuko.pages.dev: a kit's machine-made name, three or more parts and none a
// word. Only on pages.dev, where the owner types the name and where, in late 2026, over half of
// newly reported phishing sat. Elsewhere such names are ordinary (servers, Netlify's own defaults).
// ponytail: tuned to one wave of scams, blind to names made of real words. Re-measure or drop it.
const madeUp = (sld: string, suffix: string) => {
  if (suffix !== 'pages.dev') return false
  const parts = sld.replace(/-(?=[a-z]*\d)[a-z0-9]{3}$/, '').split('-').filter(Boolean) // Cloudflare itself adds '-3ty' to a taken name
  return parts.length >= 3 && !parts.slice(0, 5).some(isWord) // five: a word search takes most of a millisecond
}

// Ablation hook: with ABLATE.noSkeleton the engine compares raw labels.
const skel = (s: string) => (ABLATE.noSkeleton ? s.normalize('NFC').toLowerCase() : skeleton(s))

const atWordStart = (before: string) => /(?:^|[-_\d#])$/.test(before) || EDGE.some((w) => before.endsWith(w) && (w.length > 3 || before === w))

// Any occurrence of the name at a word start with bait right behind it.
function nameThenBait(b: Brand, label: string): boolean {
  for (let i = label.indexOf(b.core); i >= 0; i = label.indexOf(b.core, i + 1))
    if (atWordStart(label.slice(0, i)) && LURE_WORDS.some((w) => label.startsWith(w, i + b.core.length))) return true
  return false
}

// Is the brand really there as a name? Ordinary-word and very short names (booking, apple, ebay)
// must start a word, or follow bait or digits: 'applemusic' and 'loginbooking2' yes,
// 'purchase', 'pineapple' and 'golfbooking' no.
function standsAlone(b: Brand, label: string): boolean {
  // Bait right behind the name settles it: 'chaserewards' is chase + rewards, not 'chaser'.
  if (nameThenBait(b, label)) return true
  // Remove the innocent words first, so they cannot be used as a shield
  // (pineapple-appleid-apple.com still contains the brand).
  for (const w of b.notIn ?? []) label = label.split(w).join('#')
  if (!label.includes(b.core)) return false
  if (!b.generic && !b.common && b.core.length > 4) return true
  for (let i = label.indexOf(b.core); i >= 0; i = label.indexOf(b.core, i + 1)) {
    if (atWordStart(label.slice(0, i))) return true
  }
  return false
}

// Words phishers wrap around a brand; stripped off the ends of a label before looking
// for a misspelt brand in what is left (paypa1login, wwwfaceb00k, amaznoncom).
const EDGE = [...new Set([...LURE_WORDS, 'www', 'com', 'online', 'web', 'app', 'my', 'the', 'net', 'shop', 'store', 'mail', 'pay', 'bank'])]
  .sort((a, b) => b.length - a.length)
function stripEdges(s: string): string {
  let t = s.replace(/[-_]/g, '').replace(/^\d+|\d+$/g, '')
  for (let again = true; again;) {
    again = false
    for (const w of EDGE) {
      if (t.length - w.length < 5) continue
      if (t.startsWith(w)) { t = t.slice(w.length); again = true } else if (t.endsWith(w)) { t = t.slice(0, -w.length); again = true }
    }
  }
  return t
}

// Near matches that are different words, not misspellings: see Brand.nearWord. And for
// names that are a few letters plus 'bank' or 'india', the shared ending hides how
// different they are (ambank / aubank, knnindia / pnbindia), so the short part must match.
function differentWord(b: Brand, word: string, dist: number, strongDisguise: boolean): boolean {
  if (b.notIn?.some((w) => word.includes(w))) return true
  if (b.nearWord && dist > 0.25 && (dist > 1 || word[0] !== b.core[0])) return true
  const stem = /^(..)bank$|^(...)india$/.exec(b.core)
  return stem !== null && !strongDisguise && !word.includes(stem[1] ?? stem[2])
}

// The brand's own letters, only written differently: hyphens inside (hdfc-bank-login), a
// digit for a letter (paypa1center) or rn / vv for m / w (rnicrosoft-auth). It must be
// exact once undone, so ordinary names don't match.
const DIGIT: Record<string, string> = { 0: 'o', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', 9: 'g' }
// q for g and i for l look the same at a glance: gooqle-maps, teamsmlcrosoft.
const twin = (s: string) => s.replace(/q/g, 'g').replace(/i/g, 'l')
function respelt(label: string, corroborated: boolean, brands: Brand[]) {
  const twins = twin(label), twinParts = twins.split('-')
  const parts = label.split('-')
  const unpaired = label.replace(/rn/g, 'm').replace(/vv/g, 'w')
  const undigit = /\d/.test(label) ? ['l', 'i'].map((one) => label.replace(/\d/g, (d) => (d === '1' ? one : DIGIT[d] ?? d))) : []
  for (const b of brands) {
    if (corroborated && b.core.length >= 6) {
      for (let i = 0; i < parts.length; i++) {
        // Stops once longer than the name, so a label of many hyphens costs nothing.
        for (let j = i, w = ''; j < parts.length && w.length < b.core.length; j++) {
          w += parts[j]
          if (j > i && w === b.core) return { brand: b, word: parts.slice(i, j + 1).join('-'), visual: false }
        }
      }
    }
    if (b.core.length >= 6 && !b.nearWord && !/\d/.test(b.core)) {
      for (const u of undigit) {
        const i = u.indexOf(b.core)
        const was = label.slice(i, i + b.core.length)
        if (i >= 0 && was !== b.core) return { brand: b, word: was, visual: true }
      }
    }
    if (b.core.length >= 6 && !b.generic && !b.nearWord && !label.includes(b.core)) {
      // Glued to other words, only a long name can't be there by chance.
      const t = twin(b.core), i = b.core.length >= 8 && !b.common ? twins.indexOf(t) : twinParts.includes(t) ? twins.indexOf(t) : -1
      if (i >= 0) return { brand: b, word: label.slice(i, i + t.length), visual: true }
    }
    if (b.core.length >= 5 && !b.generic && unpaired !== label && unpaired.includes(b.core) && !label.includes(b.core)) {
      return { brand: b, word: b.core.replace(/m/g, 'rn').replace(/w/g, 'vv'), visual: true }
    }
  }
  return null
}

function misspeltWord(label: string, tokens: string[], corroborated: boolean, brands: Brand[]) {
  const words = new Set([...tokens, stripEdges(label)])
  words.delete(label)
  let best: { brand: Brand; word: string; visual: boolean } | null = null
  let bestSim = 0
  for (const w of words) {
    if (w.length < 5) continue
    for (const b of brands) {
      if (b.core.length < 5 || b.generic || w === b.core || similarity(Math.abs(w.length - b.core.length), w, b.core) <= bestSim) continue
      const sim = similarity(editDistanceOnly(w, b.core), w, b.core)
      if (sim < 0.8 || sim <= bestSim) continue
      const { trace, distance } = weightedEditDistance(w, b.core)
      if (differentWord(b, w, distance, trace.some((o) => o.kind === 'visual' || o.type === 'transpose' || (corroborated && o.kind === 'keyboard')))) continue
      const visual = trace.every((o) => o.type === 'match' || (o.kind === 'visual' && /\d/.test(o.a ?? '')))
      if (visual || (corroborated && b.core.length >= 6)) { best = { brand: b, word: w, visual }; bestSim = sim }
    }
  }
  return best
}

export function analyze(input: string, extraBrands: Brand[] = [], allow?: Set<string>): Verdict {
  const v = judge(input, extraBrands, allow, false)
  // On hosts like *.ewp.live the '*' label may be the attacker's own choice
  // (www.paypa1-login.ewp.live), so judge the address with that label as the name too and
  // keep the stricter verdict. The site identity (allowlist key) stays the exact one.
  const { wild, registrable } = parseHost(input)
  if (!wild || v.level === 'dangerous' || allow?.has(registrable)) return v
  const w = judge(input, extraBrands, undefined, true)
  return w.score > v.score && w.level !== 'safe' ? { ...w, registrable: v.registrable } : v
}

const BRAND_ADDRESSES = new Set(BRANDS.flatMap((b) => [b.domain, ...(b.altDomains ?? [])]))

function judge(input: string, extraBrands: Brand[], allow: Set<string> | undefined, noWild: boolean): Verdict {
  const { host, tld, sld, subdomains, lastLabel, registrable, hosted: onHosting, userinfo } = parseHost(input, noWild)
  const hosted = onHosting && !ABLATE.noHosting
  // Learned ("your site") brands are lookalike *targets* only — never a pass
  // for the domain itself. Otherwise 3 visits to a lookalike that slipped past
  // the rules would make it permanently "official" (RT-09, trust poisoning).
  const learned = extraBrands.filter((b) => b.domain !== registrable && !/^[\d.]+$/.test(b.domain) && !b.altDomains?.includes(registrable))
  // On Microsoft's own hosting every company's address may say Office 365 (office365lds.sharepoint.com),
  // as long as no bait word stands beside it (outlook-login).
  const known = /^(?:sharepoint|onmicrosoft)\.com$/.test(tld) && !baitLabel(sld) ? BRANDS.filter((b) => b.category !== 'Mail') : BRANDS
  const allBrands = learned.length ? [...known, ...learned] : known
  const substrBrands = allBrands.filter((b) => b.core.length >= 4)
  const sldSkel = skel(sld)

  // Confusable-character analysis (UTS #39). `mixedScript`: the label mixes
  // Latin with another script (Latin 'p' + Cyrillic 'а' in 'pаypal') — always a
  // homoglyph attack. `confusableFold`: it carries a non-ASCII character that
  // folds to a *different* ASCII letter (Cyrillic 'а'→a, roman-numeral 'ⅿ'→m,
  // decorated 'ṗ'→p). Whether a fold is an attack is decided below, once we know
  // the de-confused label actually lands on a brand — so a legitimate accented
  // IDN like 'münchen' (which imitates no brand) is left alone.
  const sldScripts = letterScriptsOf(sld)
  // Latin + CJK is an allowed mix under UTS #39 "Highly Restrictive" (Japanese
  // and Korean brand names do it); any other mix with Latin is a disguise.
  const mixedScript = !ABLATE.noMixedScript && sldScripts.size > 1 && [...sldScripts].some((s) => s !== 'Latin' && s !== 'CJK')
  let confusableFold = false
  for (const ch of sld) {
    if (ch.charCodeAt(0) <= 127) continue
    const canon = skel(ch)
    if (!ABLATE.noSkeleton && canon !== ch && ASCII_ONLY.test(canon)) { confusableFold = true; break }
  }

  // Nearest brand by weighted edit distance (longer cores only, to avoid
  // 3-letter cores matching everything).
  let nearest: Brand | null = null
  let bestSim = 0
  let bestDist = Infinity
  let ops = 0
  for (const b of allBrands) {
    if (b.core.length < 4) continue
    // The length gap alone is a lower bound on the distance: skip a brand that
    // cannot beat the best so far (exact, never changes the result).
    const gap = Math.abs(sldSkel.length - b.core.length)
    if (similarity(gap, sldSkel, b.core) <= bestSim) continue
    const d = editDistanceOnly(sldSkel, b.core)
    ops += sldSkel.length * b.core.length
    const sim = similarity(d, sldSkel, b.core)
    if (sim > bestSim) {
      bestSim = sim
      bestDist = d
      nearest = b
    }
  }

  const officialByDomain = allBrands.find((b) => isOfficial(b, registrable, sld, lastLabel))
  const exactCoreBrand = allBrands.find((b) => b.core === sld)
  const skelCoreBrand = allBrands.find((b) => b.core === sldSkel)
  const subMatches = ABLATE.noHorspool ? [] : findPatterns(sldSkel, substrBrands.map((b) => b.core))
  // A brand core appearing as a whole hyphen/underscore-delimited token — even a
  // short one like 'sbi' that is too short for safe substring matching. Exact
  // token only ('sbinary' is NOT a match), and only treated as an attack when
  // corroborated (see the branch below), so it stays precise.
  const tokens = sldSkel.split(/[-_]+/).filter(Boolean)
  const tokenBrand = allBrands.find((b) => b.core.length >= 3 && b.core !== sld && tokens.includes(b.core))
  // A free host is a throwaway address too: anyone can take brand-login.vercel.app.
  const tldSuspicious = SUSPICIOUS_TLDS.has(lastLabel) || hosted
  const lure = LURE_WORDS.filter(
    (w) => sldSkel.includes(w) || subdomains.some((s) => skel(s).includes(w)),
  )

  const asToken = !!tokenBrand && !officialByDomain && (lure.length > 0 || tldSuspicious)
  // Finalise the homoglyph verdict (see confusable-character analysis above): a
  // mixed-script label is always an attack; a confusable fold counts only when
  // the de-confused label resembles a protected brand (exact skeleton match,
  // embedded brand, or >=0.85 similar). This keeps legitimate accented / non-
  // Latin IDNs that imitate no brand off the list.
  const brandProximate = !!skelCoreBrand || subMatches.length > 0 || (nearest !== null && bestSim >= 0.85)
  // Homoglyph in the TLD itself (paypal.cоm, Cyrillic 'о') — RT-04.
  const tldSkel = skel(lastLabel)
  const tldDisguised = !ASCII_ONLY.test(lastLabel) && ASCII_ONLY.test(tldSkel) && tldSkel !== lastLabel &&
    // It must imitate a real ending: .рус folds to 'pyc', which is nothing (RT-28).
    (COMMON_TLDS.has(tldSkel) || /^[a-z]{2}$/.test(tldSkel) || // .бг folds to '6r', which is nothing either
      letterScriptsOf(lastLabel).size > 1)
  const homoglyphUsed = mixedScript || (confusableFold && brandProximate) || tldDisguised
  const homoglyphs: Homoglyph[] = []
  if (homoglyphUsed) {
    for (const ch of sld + (tldDisguised ? lastLabel : '')) {
      if (ch.charCodeAt(0) <= 127) continue
      const canon = skel(ch)
      if (canon !== ch && ASCII_ONLY.test(canon)) homoglyphs.push({ orig: ch, canon, script: scriptOf(ch) })
    }
  }

  // User-reported false positive: trust it — unless the domain is disguised
  // with look-alike characters. A homoglyph spoof can't be allowlisted, so one
  // mis-click on "Report as safe" can't whitelist pаypal.com forever (RT-08).
  if (allow?.has(registrable) && !homoglyphUsed) {
    return {
      input, host, registrable, sld, tld, skeleton: skel(host),
      level: 'safe', score: 0, brand: null, similarity: 1,
      distance: 0, trace: [], homoglyphs: [], ops,
      signals: [{ label: 'Marked safe by you', detail: `You reported ${registrable} as legitimate, so Unmaskr won't flag it.`, weight: 0 }],
    }
  }

  // A name under a verified-only registry (.bank.in, .fin.in) was registered by
  // a vetted institution, so it cannot be a bought lookalike.
  if (VERIFIED_SUFFIXES.has(tld) && !homoglyphUsed && !userinfo) {
    return {
      input, host, registrable, sld, tld, skeleton: skel(host),
      level: 'safe', score: 0, brand: officialByDomain ?? null, similarity: 1,
      distance: 0, trace: [], homoglyphs: [], ops,
      signals: [/^(?:bank|fin)\./.test(tld)
        ? { label: 'Verified bank domain', detail: `Only banks and regulated financial firms can register names under .${tld} (RBI / IDRBT), so ${registrable} is not a lookalike.`, weight: 0 }
        : /^(?:sbi|statebank)$/.test(tld) ? { label: 'Verified bank domain', detail: `.${tld} belongs to State Bank of India, so ${registrable} is not a lookalike.`, weight: 0 }
        : { label: 'Verified government domain', detail: `Only government offices can register names under .${tld}, so ${registrable} is not a lookalike.`, weight: 0 }],
    }
  }

  if (!homoglyphUsed && !userinfo && INFRA.some((d) => host === d || host.endsWith('.' + d))) {
    return {
      input, host, registrable, sld, tld, skeleton: skel(host),
      level: 'safe', score: 0, brand: null, similarity: 1, distance: 0, trace: [], homoglyphs: [], ops,
      signals: [{ label: 'Delivery network', detail: 'This is content-delivery plumbing that only the site owner can set up, not a page someone can fake.', weight: 0 }],
    }
  }

  if (!userinfo && VERIFIED_TENANTS.has(host)) {
    return {
      input, host, registrable, sld, tld, skeleton: skel(host),
      level: 'safe', score: 0, brand: null, similarity: 1, distance: 0, trace: [], homoglyphs: [], ops,
      signals: [{ label: 'Business service', detail: `${host} is a known address of the real company on a shared business service.`, weight: 0 }],
    }
  }

  const signals: Signal[] = []
  let risk = 0
  const add = (label: string, detail: string, weight: number) => {
    signals.push({ label, detail, weight })
    risk += weight
  }

  // ── Legitimate official domain (and not disguised) → safe ──
  if (officialByDomain && !homoglyphUsed && !userinfo) {
    // Don't claim "official" for a brand name on an obscure country domain —
    // it is probably the brand's defensive registration, but unconfirmed.
    // The bare name on an ending we don't list counts only if the site is well visited.
    const confirmed = isOfficial({ ...officialByDomain, ownsName: false }, registrable, sld, lastLabel) || (isPopular(registrable) && isOfficial(officialByDomain, registrable, sld, lastLabel, true))
    return {
      input, host, registrable, sld, tld, skeleton: skel(host),
      level: 'safe', score: 2, brand: officialByDomain, similarity: 1,
      distance: 0, trace: [], homoglyphs: [], ops,
      signals: [confirmed
        ? { label: 'Official domain', detail: `Exact match for ${officialByDomain.name}'s real domain (${officialByDomain.domain}).`, weight: 0 }
        : { label: 'Brand name on a country domain', detail: `${officialByDomain.name} usually owns its name on country domains, so ${registrable} is probably theirs — but Unmaskr can't confirm it. Check the address before you sign in.`, weight: 0 }],
    }
  }

  // ── Identify the impersonated brand explicitly, per signal ──
  let impersonated: Brand | null = null

  if (homoglyphUsed) {
    const list = homoglyphs.map((h) => `'${h.orig}'→'${h.canon}' (${h.script})`).join(', ')
    add('Homoglyph characters', `Disguised look-alike characters: ${list}.`, 0.45)
  }

  // A brand's real address used as bait in front of the real one: in the URL's
  // username (paypal.com@evil.xyz, RT-01) or as a sub-domain prefix
  // (paypal.com.evil.xyz / paypal.com-secure.net, RT-02). No legitimate use.
  const hostSkel = skel(host)
  const userSkel = skel(userinfo)
  const decoy = ABLATE.noDecoy ? undefined : allBrands.find((b) =>
    (userinfo && (userSkel.includes(b.domain) || (b.core.length >= 4 && userSkel.includes(b.core)))) ||
    // ups.com.cn is a well-known site of its own, not ups.com glued onto something. Others
    // must be listed as the brand's (hsbc.com.tr): anyone can register paypal.com.<country>.
    (!officialByDomain && !(!hosted && registrable.startsWith(b.domain + '.') && isPopular(registrable)) && (hostSkel.startsWith(b.domain + '.') || hostSkel.startsWith(b.domain + '-') ||
      hostSkel.includes('.' + b.domain + '.') || hostSkel.includes('.' + b.domain + '-'))))
  if (decoy) {
    impersonated = decoy
    add(userinfo ? 'Fake address before an @' : 'Real address used as a decoy',
      userinfo
        ? `The link starts with '${userinfo}', but everything before '@' is ignored — it really goes to ${registrable}.`
        : `'${decoy.domain}' is glued onto the front of ${registrable} to make it look official.`,
      // A site you visit often may well have a country address of its own: ask, don't block.
      !userinfo && !hosted && (registrable === decoy.domain + '.' + lastLabel && lastLabel.length === 2 && !lure.length && !SUSPICIOUS_TLDS.has(lastLabel) || !BRAND_ADDRESSES.has(decoy.domain) && decoy.category === 'Your site' && registrable.startsWith(decoy.domain + '.')) ? 0.35 : 0.65)
  }
  // The same trick with an address only banks and offices can own (hdfc.bank.in.verify-kyc.top),
  // or with one of a brand's other addresses beside bait (login.live.com.account-check.net).
  const borrowed = decoy ? null : (BORROWED.exec(hostSkel) ?? BORROWED.exec(userSkel + '.'))?.[1]
  if (borrowed) {
    impersonated = officialBrandOf(borrowed)
    add('Borrowed address', `It starts like ${/(?:bank|fin)\.in$/.test(borrowed) ? 'a bank' : 'a government'} address, but it really belongs to ${registrable}.`, 0.65)
  } else if (!decoy && !officialByDomain && !userinfo && (lure.length > 0 || tldSuspicious)) {
    const dotted = '.' + hostSkel
    const side = BRANDS.flatMap((b) => (b.altDomains ?? []).map((d) => ({ b, d })))
      .find(({ d }) => d.length >= 7 && d !== 'amazonaws.com' && !(!hosted && registrable.startsWith(d + '.') && isPopular(registrable)) && (dotted.includes(`.${d}.`) || dotted.includes(`.${d}-`)))
    if (side) {
      impersonated = side.b
      add('Real address used as a decoy', `'${side.d}' is glued onto the front of ${registrable} to make it look official.`, 0.65)
    }
  }

  // Popularity gate: a top-100k site's own name is not judged by name similarity
  // (kodak.com, oneindia.com, paypay.ne.jp). Structural tricks still count:
  // homoglyphs, the @ trick, decoy domains, brands in sub-domains, dot-splits.
  const wellKnown = !ABLATE.noPopularityGate && !homoglyphUsed && !userinfo && isPopular(registrable)
  // Names under .gov, .edu and the like go only to institutions, so a similar one there is
  // a coincidence (trezor.gov.rs), unless bait stands beside it. Sub-domains are still
  // judged: such sites get hacked.
  const nameOk = wellKnown || (!hosted && !homoglyphUsed && !userinfo && !lure.length && INSTITUTION.test(tld))
  if (impersonated || borrowed) {
    // decoy already pinned the brand; the lexical checks below are not needed
  } else if (nameOk) {
    // name-similarity checks skipped for a well-known site or an institution
  } else if (skelCoreBrand && !exactCoreBrand) {
    impersonated = skelCoreBrand
    add('Skeleton matches a brand', `'${sld}' normalises to '${skelCoreBrand.core}' — a disguised copy of ${skelCoreBrand.name}.`, 0.4)
  } else if (exactCoreBrand && !officialByDomain) {
    // A learned ("your site") brand often spans several legitimate TLDs
    // (github.com, github.io, github.community). For those, only flag a
    // different-TLD match when corroborated (throwaway TLD / lure / homoglyph) —
    // otherwise it is almost certainly the same company's other domain, not an
    // impersonation. Curated brands (e.g. banks) keep the strict behaviour.
    const isLearned = exactCoreBrand.category === 'Your site'
    if ((!isLearned && !exactCoreBrand.generic) || tldSuspicious || lure.length > 0 || homoglyphUsed) {
      impersonated = exactCoreBrand
      // Regional brands (banks, gov) never own their name on a throwaway TLD →
      // block. Global brands sometimes register those defensively (google.tk
      // is Google's), so they stay at warn level.
      const w = tldSuspicious ? (exactCoreBrand.ownsName ? 0.5 : 0.55) : 0.32
      add('Brand name on a non-official domain', `Uses '${exactCoreBrand.core}' but the domain ${registrable} is not the official ${exactCoreBrand.domain}.`, w)
    }
  } else if (subMatches.length) {
    // A bank / payment / government brand glued to another word at either end
    // (onlinehdfcbank.com, paytmpay.com): regulated brands do not do this
    // either, except multinationals (`ownsName`), which own many side sites (santanderconsumer.it).
    const isGlued = (b: Brand) => !ABLATE.noGluedStrict && !b.generic && (!b.ownsName || b.category === 'Payments') && STRICT_COMBO.has(b.category) && b.core.length >= 5 &&
      (sldSkel.startsWith(b.core) || sldSkel.endsWith(b.core))
    // Several brands in one name (playstation-paypal.com, microsoftpaypal.com): judge the
    // strictest, then the longest, so a harmless brand cannot shield a bank.
    const found = new Set(subMatches.map((m) => m.pattern))
    const b = substrBrands.filter((x) => found.has(x.core))
      .sort((x, y) => +standsAlone(y, sldSkel) - +standsAlone(x, sldSkel) || +isGlued(y) - +isGlued(x) || +!!x.generic - +!!y.generic || y.core.length - x.core.length)[0]
    // A brand embedded in a *longer* label is only an attack when corroborated by
    // a lure word, a throwaway TLD, or a homoglyph — benign brand-owned products
    // and infrastructure embed the name too (amazonvideo.com, googleblog.com).
    // The exception is when the label is the brand plus only a 1–2 char tweak
    // (googlee, appple): that is a typosquat, not a product name, so flag it.
    const typoClose = b ? sldSkel.length - b.core.length <= 2 : false
    // Bait found only by overlapping the brand itself (pdGPAYment) is not bait.
    const rest = b ? sldSkel.replace(b.core, '|') : ''
    const bait = LURE_WORDS.some((w) => rest.includes(w) || subdomains.some((x) => skel(x).includes(w)))
    // Cheap hosting or a cheap ending is not enough for a name that sits inside
    // ordinary words (applepie.github.io); bait or digits are. A payment or bank name at the
    // front (gpayindia.xyz) is no ordinary word.
    // Every other student project is a hotel-booking.vercel.app: on free hosting that word needs
    // bait, or a page that looks fake. (Ledger, Exodus and Chase don't: hundreds of fakes there.)
    const cheap = tldSuspicious && !(hosted && b?.core === 'booking') && (!b?.common || /[\d-]/.test(rest) || (STRICT_COMBO.has(b.category) && rest.startsWith('|')))
    const corroborated = ABLATE.noCorroboration || bait || cheap || homoglyphUsed || typoClose
    // Combosquat (RT-05): a protected brand as a whole hyphen-separated word
    // (hdfcbank-netbanking.com, google-cards.com) is a warning even with no lure
    // word. Warn-level only. Brands' own hyphenated hosts (apple-cloudkit.com)
    // belong in altDomains; the v0.3 rule limited this to regulated categories
    // (ABLATE.comboStrictOnly measures that trade-off).
    const asWord = b ? !b.generic && (!ABLATE.comboStrictOnly || STRICT_COMBO.has(b.category)) && tokens.includes(b.core) : false
    const glued = b ? isGlued(b) : false
    // A global brand glued to digits or to a scrap too short to be a word (amazon699.net,
    // wwwgoogle.com). A neutral WORD is not enough: that rule was a quarter of all false
    // alarms (spotifystats, santanderconsumer) for 3 points of live phishing.
    const gluedGlobal = b ? !ABLATE.noGluedGlobal && !b.generic && b.core.length >= 5 && b.category !== 'Your site' &&
      (/\d/.test(rest) || rest.length <= 3 || /^(?:www|com)?\|(?:www|com)?$/.test(rest)) : false
    if (b && sld !== b.core && standsAlone(b, sldSkel) &&
      (corroborated || ((asWord || glued || gluedGlobal) && (ABLATE.noEstablished || !ESTABLISHED.has(registrable))))) {
      impersonated = b
      add(asWord && !corroborated ? 'Brand name combined with other words' : 'Brand hidden in a longer name',
        `'${b.core}' (${b.name}) is embedded inside '${sld}', which is not the official ${b.domain}.`, corroborated ? 0.4 : 0.32)
    }
  } else if (!asToken && nearest && bestDist > 0) {
    const rr = weightedEditDistance(sldSkel, nearest.core)
    const visual = rr.trace.some((o) => o.kind === 'visual')
    const swapped = rr.trace.some((o) => o.type === 'transpose')
    // Short cores (<=5) can't reach 0.8 similarity with even one edit, so accept
    // a single transposition there — a letter swap is a strong typosquat signal
    // and (unlike a substitution) rarely collides with unrelated real words.
    const shortCoreSwap = nearest.core.length <= 5 && bestDist <= 1 && swapped
    // Brands that are ordinary words need corroboration. (Experiment, off: also
    // demand a disguise-type edit for short names; it cost 5.4 points of recall
    // on registered lookalikes to remove 14 held-out false alarms.)
    const disguised = rr.trace.some((o) => o.kind === 'visual' || o.kind === 'keyboard' || o.type === 'transpose')
    const corroboratedNear = lure.length > 0 || tldSuspicious || homoglyphUsed
    const doubled = rr.trace.some((o, i) => o.type === 'del' && (o.a === rr.trace[i - 1]?.a || o.a === rr.trace[i + 1]?.a))
    const shortOk = corroboratedNear || (disguised && (nearest.core.length > 4 || visual || swapped)) || doubled || (!nearest.nearWord && nearest.core.length > 4 && (!ABLATE.shortCoreRule || nearest.core.length > 5))
    // …unless the name is long: a typo of 'telegram' is not an ordinary word.
    const genericOk = !nearest.generic || corroboratedNear || nearest.core.length >= 8
    if ((bestSim >= 0.8 || shortCoreSwap) && shortOk && genericOk && !differentWord(nearest, sldSkel, bestDist, visual || swapped || (disguised && corroboratedNear))) {
      impersonated = nearest
      const how = visual ? ', via a digit/letter swap' : swapped ? ', via swapped letters' : ''
      add('Look-alike of a brand', `'${sld}' is ${Math.round(bestSim * 100)}% similar to '${nearest.core}' (${nearest.name})${how}.`, visual ? 0.45 : 0.3)
    }
  }
  // Brand used as a standalone word beside a lure / on a throwaway TLD
  // (sbi-rewards.online). Exact-token match + corroboration keeps it precise. Outside the
  // chain, or the 'chase' in 'purchase' would hide the SBI in sbi-purchase-login.com.
  if (asToken && tokenBrand && !impersonated && !subMatches.some((m) => m.pattern === tokenBrand.core)) {
    impersonated = tokenBrand
    add('Brand name combined with other words', `'${tokenBrand.core}' (${tokenBrand.name}) is used as a word in '${sld}', not the official ${tokenBrand.domain}.`, tldSuspicious ? 0.5 : 0.4)
  }

  // ── A misspelt brand as one WORD of the label (g00gle-login.xyz, faacebookcom) ──
  // The whole label is too far from any brand, so compare its words, and the label
  // with bait stripped off its ends. A digit/letter swap alone is enough; any other
  // typo needs corroboration.
  if (!impersonated && !borrowed && !nameOk && !ABLATE.noTokenFuzzy) {
    const hit = respelt(sldSkel, lure.length > 0 || tldSuspicious, allBrands) ??
      misspeltWord(sldSkel, tokens, lure.length > 0 || tldSuspicious || homoglyphUsed || /^www|com$/.test(sldSkel), allBrands)
    if (hit) {
      impersonated = hit.brand
      add('Misspelt brand in the name', `'${hit.word}' inside '${sld}' is a misspelling of '${hit.brand.core}' (${hit.brand.name}).`, hit.visual ? 0.45 : 0.4)
    }
  }

  // ── Brand only in a sub-domain (the real target sits in the sub-domain) ──
  // Business services give each customer company a sub-domain (amazon.coupahost.com,
  // yesbank.my.salesforce.com); on those it takes a bait word as well.
  const subWords = subdomains.flatMap((x) => skel(x).split(/[-_]+/))
  const subBait = lure.length > 0 || tldSuspicious
  const mailBait = SUSPICIOUS_TLDS.has(lastLabel) || subdomains.some(baitLabel) // outlook.<company>.com is their own webmail
  const subBrand = allBrands.find((b) => b.core.length >= 4 && (b.category !== 'Mail' || mailBait) && (subWords.some((w) => nameThenBait(b, w)) || (subWords.includes(b.core)
    // Companies run their own GitHub at github.<their site>, and a learned name is often a
    // plain word (live, weather, office).
    ? !(b.generic || b.core === 'github' || b.category === 'Your site') || subBait
    // Very long machine names (DNS noise) are skipped unless they carry bait.
    // On a popular site that is not a hosting service, only a whole word counts
    // (amazonses.indeed.com is Indeed's own machine).
    : b.core.length >= 6 && !b.generic && (!(b.common || wellKnown) || lure.length > 0) && subWords.some((w) => (w.length <= 30 || subBait) && standsAlone(b, w)))))
  if (subBrand && !officialByDomain && (!TENANT_HOSTS.has(registrable) || LURE_WORDS.some((w) => subdomains.some((s) => skel(s).includes(w))))) {
    impersonated = impersonated ?? subBrand
    add('Brand in a sub-domain', `'${subBrand.core}' (${subBrand.name}) appears as a sub-domain, but the real owner is '${registrable}'.`, 0.3)
  }

  // ── Brand split across a dot (pay.pal.com, ko.tak.com, razo.rpay.com) ──
  // The registered label alone looks nothing like the brand; glued back to the
  // sub-domain in front of it, it is the brand exactly. Warn-level only: pal.com
  // may be a real business with a pay. sub-domain.
  if (!impersonated && subdomains.length) {
    const glued = [skel(subdomains[subdomains.length - 1] + sld), skel(subdomains.join('') + sld)]
    const split = allBrands.find((b) => b.core.length >= 5 && glued.includes(b.core))
    if (split) {
      impersonated = split
      add('Brand split by a dot', `'${host}' spells '${split.core}' (${split.name}) with a dot inside it, but the real owner is '${registrable}'.`, 0.4)
    }
  }

  const random = !impersonated && !borrowed && !homoglyphUsed && !wellKnown && madeUp(sld, tld)
  if (random) add('Random name on free hosting', 'This page has a random-looking name on a free website service. Scammers do that a lot.', 0.3)

  // Homoglyphs present but no brand pinned yet → attach the nearest if close.
  if (homoglyphUsed && !impersonated && nearest && bestSim >= 0.7) impersonated = nearest

  // ── Secondary signals ──
  if (tldSuspicious && !ABLATE.noSecondary) {
    if (hosted) add('Free website hosting', `Anyone can put a page on ${tld} for free, under any name.`, 0.12)
    else add('Suspicious top-level domain', `.${lastLabel} is frequently used for throwaway phishing sites.`, 0.12)
  }
  if (lure.length && impersonated && !ABLATE.noSecondary) add('Urgency / lure keywords', `Contains ${lure.map((w) => `'${w}'`).join(', ')} — classic phishing bait.`, 0.15)

  // ── Aggregate ──
  // Escalate only for an *impersonation* signal (a matched/embedded brand or a
  // homoglyph disguise). A secondary signal on its own — e.g. just a throwaway
  // TLD with no brand resemblance — must not raise a warning, otherwise
  // legitimate sites on .live/.site/.link domains flood the false-positive rate.
  const impersonationSignal = impersonated !== null || homoglyphUsed || random
  let score = Math.round(Math.min(1, risk) * 100)
  let level: Level = score >= 65 ? 'dangerous' : score >= 30 ? 'suspicious' : 'safe'
  if (homoglyphUsed && impersonated) { level = 'dangerous'; score = Math.max(score, 80) }
  else if (impersonationSignal && level === 'safe') level = 'suspicious'

  if (!signals.length && wellKnown) {
    signals.push({ label: 'Well-known site', detail: `${registrable} is one of the 100,000 most-visited sites, so its name is not treated as a lookalike.`, weight: 0 })
  }
  if (!signals.length) {
    signals.push({ label: 'No brand impersonation detected', detail: 'The domain does not closely resemble any protected brand.', weight: 0 })
  }

  // Alignment trace against the actually-impersonated brand (for display).
  let trace: EditOp[] = []
  let distance = bestDist
  let simShown = bestSim
  if (impersonated) {
    const rr = weightedEditDistance(sldSkel, impersonated.core)
    trace = rr.trace
    distance = rr.distance
    simShown = similarity(rr.distance, sldSkel, impersonated.core)
  }

  return {
    input, host, registrable, sld, tld, skeleton: skel(host),
    level, score, brand: impersonated,
    similarity: simShown, distance, trace,
    signals, homoglyphs, ops,
  }
}
