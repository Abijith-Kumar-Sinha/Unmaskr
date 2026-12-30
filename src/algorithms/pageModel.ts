// Does this page read like a fake sign-in? A small linear model over the page's own words and
// shape: one table of whole numbers, no network, and (being linear) every answer can be
// explained. It only ever adds a yellow bar, on sites that are neither well known nor official.
// Trained by scripts/ml/page-train.py on the features below, so training and browser agree.
import { skeleton } from './confusables'
import { officialBrandOf, parseHost, type Verdict } from './scoring'
import { FREE, NAMES, claimsToBe, plainWords } from '../ext/signin'
import { PAGE_MODEL } from '../data/pageWeights'

/** What the content script (or scripts/eval/pagefacts.py, for saved pages) reads off a page. */
export interface PageFacts {
  host: string; port: string
  title: string; site: string; text: string; gen: string; icon: string
  heads: string[]; buttons: string[]; fields: string[]; alts: string[]; acts: string[]
  links: number; dead: number; frames: number; pw: number; pwHidden: number; secret: number
  hosts: Partial<Record<'img' | 'link' | 'script' | 'a' | 'form', Record<string, number>>>
}

/** Look-alike letters to plain ones, in any text. */
export const plain = (s: string) => s.normalize('NFKC').replace(/\p{Default_Ignorable_Code_Point}/gu, '').replace(/\P{ASCII}/gu, (c) => (/\p{L}/u.test(c) ? skeleton(c) : c))

const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/u
function tokens(s: string, max: number): string[] {
  const out: string[] = []
  for (const w of plain(s).toLowerCase().split(/[^\p{L}\p{N}\p{M}]+/u)) {
    if (!w || out.length >= max) continue
    if (CJK.test(w)) for (let i = 0; i < Math.max(1, w.length - 1); i++) out.push(w.slice(i, i + 2))
    else out.push(w.replace(/\d+/g, '0').slice(0, 24))
  }
  return out
}

/** 'Santa Rosa County Tax Collector' on srctc.com, 'Focus Gaming News' on focusgn.com: the words
 *  of the title spell the site's own name, whole or by their first letters. */
export function ownName(title: string, sld: string): boolean {
  const name = sld.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
  if (name.length < 3) return false
  const ws = plain(title).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0, 30)
  const dead = new Set<number>() // each (place, word) is tried once, or 'aaaa aaaa ...' would take minutes (RT-72)
  const fits = (at: number, i: number): boolean => {
    if (at === name.length) return true
    const w = ws[i], key = at * 32 + i
    if (!w || dead.has(key)) return false
    dead.add(key)
    for (let n = Math.min(w.length, name.length - at); n > 0; n--) if (name.startsWith(w.slice(0, n), at) && fits(at + n, i + 1)) return true
    return at > 0 && /^(?:of|the|and|for|de|la|di|y|und|et|a)$/.test(w) && fits(at, i + 1)
  }
  return ws.some((_, i) => fits(0, i))
}

const bucket = (n: number) => (n <= 0 ? '0' : n < 3 ? '1' : n < 10 ? '3' : n < 30 ? '10' : n < 100 ? '30' : '100')
// A word written so that filters can't read it: 'Passwo*d', 'Pâssword', 'pass-word'.
const HIDDEN_WORD = /(?<![\p{L}\p{N}])p[\W_]?[a@4àáâãäå][\W_]?[s$5][\W_]?[s$5][\W_]?(?:w[\W_]?[o0*òóôõö][\W_]?[r*][\W_]?d|c[\W_]?[o0*][\W_]?d[\W_]?e)(?![\p{L}\p{N}])/giu
const OTHER = /[\p{Script=Cyrillic}\p{Script=Greek}\p{Nl}\p{Script=Cherokee}]/u
const mixed = (s: string) => s.split(/\s+/).some((w) => OTHER.test(w) && /[a-z]/i.test(w) && /[\p{L}\p{Nl}]{4,}/u.test(w))

export function pageFeatures(f: PageFacts): string[] {
  const out = new Set<string>()
  const words = (zone: string, s: string, max: number) => {
    const t = tokens(s, max)
    t.forEach((w, i) => { out.add(zone + w); if (i) out.add(zone + t[i - 1] + ' ' + w) })
  }
  const p = parseHost(f.host)
  const free = FREE.exec(f.host)?.[0].replace(/^\./, '')
  const title = `${f.title} | ${f.site}`
  words('t:', title, 24)
  words('h:', f.heads.join(' . '), 30)
  words('b:', f.buttons.join(' . '), 20)
  words('f:', f.fields.join(' . '), 30)
  words('a:', f.alts.join(' . '), 20)
  words('x:', f.text, 120)

  const all = [title, ...f.heads, ...f.buttons, ...f.fields, f.text].join(' ')
  if ([...all.matchAll(HIDDEN_WORD)].some((m) => !/^pass(?:word|code)$/i.test(m[0]))) out.add('#hidden word')
  if (mixed(all)) out.add('#mixed letters')

  // Whose name is on it, and whose pictures.
  const names = (s: string) => { const t = plainWords(plain(s)); return NAMES.some(({ n }) => t.includes(n)) }
  // 'WhatsApp Web' says it is WhatsApp; 'How to recover your WhatsApp account' is about it.
  if (claimsToBe(plain(title))) out.add('#brand title')
  else if (names(title)) out.add('#about a brand')
  if (f.heads.some((h) => claimsToBe(plain(h)))) out.add('#brand heading')
  else if (names(f.heads.join(' '))) out.add('#heading about a brand')
  if (names(f.alts.join(' '))) out.add('#brand picture')
  if (names(f.text.slice(0, 200))) out.add('#brand text')
  const theirs = (h: string) => !!h && h !== f.host && !!officialBrandOf(h)
  for (const k of ['img', 'link', 'script', 'form'] as const) if (Object.keys(f.hosts[k] ?? {}).some(theirs)) out.add('#brand ' + k)
  const icon = /^(?:https?:)?\/\/([^/:]+)/i.exec(f.icon)?.[1] ?? ''
  out.add('#icon ' + (!f.icon ? 'none' : icon && icon !== f.host ? (theirs(icon) ? 'brand' : 'elsewhere') : f.icon.startsWith('data:') ? 'data' : 'own'))
  out.add('#form ' + (!f.acts.length ? 'none' : Object.keys(f.hosts.form ?? {}).length ? 'elsewhere' : f.acts.some((a) => /\.php\b/i.test(a)) ? 'php' : 'own'))
  if (f.gen) words('g:', f.gen, 3)

  // A company's own webmail or hosting panel: webmail.shop.in, shop.in:2096.
  if (/^20(?:8[2367]|9[56])$/.test(f.port) || /^(?:web)?mail\d*\./.test(f.host)) out.add('#mail server')

  // The address, only roughly: the address check has already had its say.
  out.add(free ? '#on ' + free : '#tld ' + p.tld)
  if (free) out.add('#free')
  else {
    out.add('#own name ' + ownName(title, p.sld))
    out.add('#name length ' + bucket(p.sld.length))
    if (/\d/.test(p.sld)) out.add('#digits')
    if (p.sld.includes('-')) out.add('#hyphen')
    out.add('#depth ' + Math.min(3, f.host.replace(/^www\./, '').split('.').length - p.tld.split('.').length))
  }
  for (const k of ['links', 'dead', 'frames'] as const) out.add(`#${k} ${bucket(f[k])}`)
  out.add('#words ' + bucket(f.text.length / 6))
  out.add('#fields ' + bucket(f.fields.length))
  out.add('#hosts ' + bucket(Object.keys(f.hosts.a ?? {}).length))
  if (f.pw) out.add('#password ' + Math.min(3, f.pw))
  if (f.pwHidden) out.add('#hidden password')
  if (f.secret > f.pw) out.add('#code or card')
  return [...out]
}

/** Only a page that wants something typed in, or uses a protected name, is judged at all: an old
 *  blog or an empty page has nothing to steal with. */
export const worthJudging = (f: PageFacts, feats: string[]) => asksFor(f) > 0 || feats.some((x) => /^#(?:brand (?:title|heading|picture|text)|about a brand|heading about a brand|hidden word|mixed letters)$/.test(x))

export const BITS = 16
export function slot(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  h ^= h >>> 15
  return (h >>> 0) % (1 << BITS)
}

/** What the page wants typed in: 2 a password, code or card; 1 something else; 0 nothing. */
export function asksFor(f: PageFacts): 0 | 1 | 2 {
  if (f.secret || f.pw) return 2
  return f.fields.some((x) => !/^(?:submit|button|image|reset|checkbox|radio|range|search|file|color)\b|\b(?:q|s|search|query|keyword)\b|suche|buscar|cerca|recherche|検索/i.test(x)) ? 1 : 0
}

let weights: Int8Array | null = null
/** How much a page looks like the fakes it learned from: above 0 is a warning. */
export function pageScore(feats: string[]): number {
  weights ??= Int8Array.from(atob(PAGE_MODEL.weights), (c) => c.charCodeAt(0) << 24 >> 24)
  let sum = 0
  for (const i of new Set(feats.map(slot))) sum += weights[i]
  return PAGE_MODEL.bias + sum * PAGE_MODEL.scale
}

// A name nobody has built anything on yet: 'royalmailcom.one - Resources and Information'.
const PARKED = /\bfor sale\b|\bparked (?:domain|page)\b|\bcoming soon\b|resources and information|under construction|\bdomain\b|welcome to nginx|index of \//i

export interface PageAnswer { fake: boolean; asks: 0 | 1 | 2; honest: boolean; ordinary: boolean; shows: string[] }
/** `fake`: warn about it. `honest`: its address only resembles a brand's, but the page goes by
 *  the site's own name, doesn't mention the brand, and reads like an ordinary site.
 *  `ordinary`: it reads like one, whatever its name. `shows`: the brands whose name is a heading or a
 *  picture's text, or whose own pictures, styles or icon it borrows. */
export function judgePage(f: PageFacts, v: Verdict): PageAnswer {
  const feats = pageFeatures(f), asks = asksFor(f), score = pageScore(feats)
  // An article about a brand that wants no password: be surer before calling it a scam.
  const article = asks < 2 && feats.includes('#about a brand') && !feats.includes('#brand heading')
  const alts = plainWords(plain(f.alts.join(' | '))), icon = /^(?:https?:)?\/\/([^/:]+)/i.exec(f.icon)?.[1]
  const from = [...(['img', 'link', 'form'] as const).flatMap((k) => Object.keys(f.hosts[k] ?? {})), ...(icon ? [icon] : [])]
  const shows = [...new Set([...f.heads.map((h) => claimsToBe(plain(h))?.name), ...NAMES.filter(({ n }) => alts.includes(n)).map(({ b }) => b.name), ...from.map((h) => officialBrandOf(h)?.name)])].filter((x) => x !== undefined)
  const bad = v.signals.filter((x) => x.weight > 0)
  const seen = plain([f.title, f.site, ...f.heads, ...f.alts, f.text].join(' | ')).toLowerCase()
  const about = (n: string) => new RegExp(`(?<![\\p{L}])${n.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:s|\\d+)?(?![\\p{L}])`, 'u').test(seen)
  return {
    asks, ordinary: score < PAGE_MODEL.calm && !feats.some((x) => /^#(?:hidden word|mixed letters)$/.test(x)), shows, fake: score > (article ? 1 : 0) && !(asks < 2 && /\bparked domain\b/i.test(f.title)) && worthJudging(f, feats),
    honest: v.level === 'suspicious' && !!v.brand && !v.homoglyphs.length && bad.length === 1 && /^(?:Look-alike of a brand|Brand hidden in a longer name)$/.test(bad[0].label) &&
      score < PAGE_MODEL.calm && !PARKED.test(f.title) && !seen.includes(v.registrable) && ownName(`${f.title} ${f.site}`, v.sld) && (f.title.match(/\p{L}{3,}/gu) ?? []).length > 2 && !about(v.brand.name) && !about(v.brand.core),
  }
}
