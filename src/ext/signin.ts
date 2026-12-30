// Which protected brand does a sign-in page call itself? (Pure, so scripts/test.ts can check it.)
import { BRANDS, type Brand } from '../data/brands'
import { ANYONE } from './links'

// Your own router, office machine or test server: not on the internet, so nobody's fake.
export const LOCAL = /^(?:localhost|(?:127|10)(?:\.\d+){3}|(?:192\.168|169\.254|172\.(?:1[6-9]|2\d|3[01]))(?:\.\d+){2}|\[(?:::1\]|f[cde])[^\]]*\]?|[^.[]+|(?:[^.]+\.)+(?:local|lan|home|internal|localhost|home\.arpa))$/

// What a sign-in page's title says besides the name.
const SIGN_IN_WORDS = /\b(?:log|sign|in|into|on|up|login|signin|logon|to|or|of|for|your|my|the|a|an|is|id|account|accounts|welcome|secure|official|site|website|online|net ?banking|internet|mobile|personal|corporate|retail|banking|web|app|home|verify|verification|confirm|security|update|kyc|password|payment|payments|parcel|tracking|please|and|continue|portal|customer|user|page|join|now|india|with|access|sso|limited|community|track|package|delivery|shipment|pay)\b/giu
const tidy = (s: string) => s.replace(/[^\p{L}\p{N}\p{M}&.' ]+/gu, ' ').replace(/\s+/g, ' ').trim().toLowerCase()
const whole = (w: string, flags: string) => new RegExp(`(?<![\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, flags)

/** A name nobody else would use (PayPal, HDFC Bank) counts anywhere in the title. A name that
 *  is also an ordinary word (Apple, Booking, Chase, Ledger) counts only as one whole part of
 *  it, once the sign-in words are gone: 'Apple: Sign in' does; 'Apple Valley School', 'General
 *  Ledger' and 'Online Booking' don't. 3-letter names (SBI, LIC) must be in capitals. Mail
 *  names never count: every company's own webmail page says Outlook. `strict` asks every
 *  name for a whole part: a well-known site may well write about Netflix. */
export function brandInTitle(raw: string, strict = false): Brand | null {
  let text = raw.normalize('NFKC').replace(/\p{Default_Ignorable_Code_Point}/gu, '')
  text = text.replace(/\bMicrosoft (?:Word|Excel|PowerPoint) - /g, '') // how old PDFs are titled
  // Other banks' names that contain one of ours; and 'Sign in with Google', 'Pay using Paytm'.
  text = text.replace(/\b(?:reserve|development|import|industrial|exim) bank of india\b/giu, ' ')
  // Unless that is all it says: then the page has given no other name.
  const other = text.replace(/\b(?:with|via|using|by)\s+[\p{L}\p{N}]+/giu, ' ')
  if (tidy(tidy(other).replace(SIGN_IN_WORDS, ' '))) text = other
  const parts = text.split(/\s[-–—]\s|[|•·:»,!]+/).map((x) => tidy(tidy(x).replace(SIGN_IN_WORDS, ' ')).replace(/^\.|(?:\.(?:com|in|co|net|org))+$/g, ''))
  return BRANDS.find((b) => {
    if (b.category === 'Mail') return false
    if (strict || b.generic || b.common || /^(?:Steam|Discord|UPS)$/.test(b.name)) return parts.includes(tidy(b.name)) || (!b.generic && b.core.length >= 5 && parts.includes(b.core))
    return whole(b.name, b.name.length === 3 || b.name === 'BHIM' ? 'u' : 'iu').test(text) || (b.core.length >= 5 && whole(b.core, 'iu').test(text))
  }) ?? null
}

// Services where anyone can put up a page in minutes. Half of a year's phishing pages sat on
// one. (Not every shared host: companies sign in at their own zendesk.com or sharepoint.com.)
export const FREE = new RegExp('(?:^|\\.)(?:' + ['pages\\.dev', 'workers\\.dev', 'r2\\.dev', 'vercel\\.app', 'netlify\\.app', 'web\\.app', 'firebaseapp\\.com', 'github\\.io', 'gitbook\\.io', 'webflow\\.io',
  'weebly\\.com', 'weeblysite\\.com', 'square\\.site', 'wixsite\\.com', 'wixstudio\\.(?:com|io)', 'blogspot\\.[a-z.]{2,6}', 'wordpress\\.com', 'godaddysites\\.com', 'framer\\.(?:app|website|media|ai)', 'typedream\\.app', 'carrd\\.co',
  'glitch\\.me', 'surge\\.sh', 'studio\\.site', 'mystrikingly\\.com', 'jimdofree\\.com', 'jimdosite\\.com', 'webnode\\.[a-z]+', 'yolasite\\.com', 'webador\\.com', 'notion\\.site', 'craftum\\.io', 'webcindario\\.com',
  '000webhostapp\\.com', 'infinityfreeapp\\.com', 'somee\\.com', 'bolt\\.host', 'lovable\\.app', 'replit\\.(?:app|dev)', 'repl\\.co', 'onrender\\.com', 'herokuapp\\.com', 'amplifyapp\\.com', 'wasmer\\.app', 'fly\\.dev', 'pantheonsite\\.io',
  'dweb\\.link', 'w3s\\.link', 'cloudflare-ipfs\\.com', 'ipfs\\.io', 'duckdns\\.org', 'trycloudflare\\.com', 'ngrok-free\\.app', 'plesk\\.page', 'cprapid\\.com', 'mybluehost\\.me', 'web\\.core\\.windows\\.net', 's3[a-z0-9.-]*\\.amazonaws\\.com', 'digitaloceanspaces\\.com'].join('|') + ')$')
// …and those of them that only keep files or posts: a password typed there has no honest place to go.
const FILES = /(?:^|\.)(?:r2\.dev|blogspot\.[a-z.]{2,6}|dweb\.link|w3s\.link|cloudflare-ipfs\.com|ipfs\.io|surge\.sh|webflow\.io|gitbook\.io|weebly\.com|weeblysite\.com|godaddysites\.com|framer\.(?:app|website)|typedream\.app|web\.core\.windows\.net|s3[a-z0-9.-]*\.amazonaws\.com|digitaloceanspaces\.com)$/

// Words that give no name of their own.
const NO_NAME = /(?<![\p{L}\p{N}])(?:log|sign|in|into|on|up|login|signin|logon|to|or|of|for|by|at|your|my|our|the|a|an|is|id|account|accounts|welcome|secure|official|site|website|online|net|banking|netbanking|ebanking|internet|mobile|personal|corporate|retail|web|webmail|mail|mailbox|app|apps|home|homepage|page|verify|verified|verification|confirm|security|update|upgrade|kyc|password|payment|payments|parcel|tracking|track|results|please|and|continue|portal|customer|user|join|now|with|access|sso|community|platform|package|delivery|shipment|pay|wallet|wallets|extension|extensions|browser|chrome|hardware|crypto|getting|get|started|start|download|live|desktop|pro|support|help|center|centre|service|services|business|policy|privacy|terms|appeal|form|request|badge|blue|tick|check|free|new|us|uk|en|io|com|org|co|connect|recovery|recover|enter|webflow|gitbook|google|slides|drawings|docs|sheets|forms|copyright|store|shop|card|gift|bonus|event|reward|rewards|claim|r|tm|usa|has|been|locked|suspended|restricted|limited|warning|action|required|alert|notice|bridge|decentralized|gateway|digital|asset|exchange|trading|starting|introducing|device|bitcoin|cryptocurrency|blockchain|ethereum|based)(?![\p{L}\p{N}])/giu
export const plainWords = (s: string) => ` ${s.normalize('NFKC').replace(/[^\p{L}\p{N}\p{M}&]+/gu, ' ').trim().toLowerCase()} `
export const NAMES = BRANDS.flatMap((b) => [...new Set([plainWords(b.name), ` ${b.core} `, ...(b.called ?? []).map(plainWords)])].map((n) => ({ n, b })))
  .filter(({ n }) => n.length > 4).sort((x, y) => y.n.length - x.n.length)

/** The brand a title says the page IS, giving no other name. 'MetaMask® Login | Getting started'
 *  says so; 'How to recover your WhatsApp account' and 'Netflix | My film blog' only mention one. */
export function claimsToBe(raw: string): Brand | null {
  let t = plainWords(raw.slice(0, 500))
  let who: Brand | null = null
  for (const { n, b } of NAMES) {
    if (!t.includes(n)) continue
    who ??= b
    t = t.split(n).join(' | ') // a mark, so the words on either side can't join up into another name
  }
  return who && !/[\p{L}\p{N}]/u.test(t.replace(NO_NAME, ' ').replace(/\d/g, '')) ? who : null
}

/** 'MetaMask®', 'Trezor.io/Start®': on a free page the mark is there to look official. */
export function marked(raw: string): Brand | null {
  for (const m of raw.slice(0, 500).split(/[®™]/).slice(0, -1)) {
    const before = plainWords(m)
    const hit = NAMES.find(({ n }) => before.endsWith(n) || / (?:io|com) start $/.test(before) && before.includes(n))
    if (hit) return hit.b
  }
  return null
}

/** 'Trezor Login - Secure Access to Your Crypto Wallet': a bank or wallet comes first, and it is about getting in. */
const GET_IN = /\b(?:log ?in|sign ?in|wallet|extension|bridge|suite|start|official|secure|set ?up|support|download|access|recover|verify)\b/i
export function leads(raw: string): Brand | null {
  const t = plainWords(raw.slice(0, 500))
  return GET_IN.test(t) ? NAMES.find(({ n, b }) => /^(?:Crypto|Finance|Bank|Payments)$/.test(b.category) && n.length > 5 && t.startsWith(n))?.b ?? null : null
}

export interface Pretence { brand: Brand | null; host: 'free' | 'shared' | 'own'; always: boolean; mention?: boolean }
/** What a page passes itself off as. `always`: warn at once. Otherwise only if it asks for a
 *  password. `mention`: the title only names the brand among other words, so an article may do it
 *  too. `official`: the address is a brand's own, `wellKnown`: a much visited site. */
export function pretends(p: { host: string; registrable: string; title: string; official: boolean; wellKnown: boolean }): Pretence | null {
  const host = p.host.replace(/\.$/, '') // 'docs.google.com.' is the same site
  // Google's address, but anyone can publish a page there and call it 'AT&T Mail'.
  if (host in ANYONE) {
    const b = claimsToBe(p.title.replace(/\b(?:Google (?:Slides|Drawings|Docs|Sheets|Forms|Drive|Sites)|Microsoft Forms)\b/g, ' '))
    return b && !b.name.startsWith(ANYONE[host]) ? { brand: b, host: 'shared', always: true } : null
  }
  if (p.official || LOCAL.test(host)) return null
  // A much visited page of its own is fine; that the service is much visited (ipfs.io) says nothing.
  const free = FREE.exec(host)?.[0].replace(/^\./, '')
  const known = p.wellKnown && p.registrable !== free
  if (free && !known) {
    const b = claimsToBe(p.title) ?? marked(p.title) ?? leads(p.title)
    if (b) return { brand: b, host: 'free', always: true }
  }
  const b = brandInTitle(p.title, known) ?? (known ? null : claimsToBe(p.title))
  // Companies run their own GitHub at github.<their site>, and every one's webmail says Outlook.
  if (b && b.category !== 'Mail' && !(b.core === 'github' && host.startsWith('github.') && known)) return { brand: b, host: 'own', always: false, mention: !claimsToBe(p.title) }
  return FILES.test(host) && !known ? { brand: null, host: 'free', always: false } : null
}
