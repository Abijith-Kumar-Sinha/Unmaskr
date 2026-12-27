// Reading links: where a wrapped one really goes, and which ones sit in a pasted message.
import { VERIFIED_TENANTS } from '../data/brands'

// Well-known redirect wrappers (webmail, social, safe-link scanners), the path they use if
// it matters, and the parameter that holds the destination. Judge that, not the wrapper.
const WRAPPERS: [RegExp, RegExp, string[]][] = [
  [/^(?:www\.)?google\.(?:com|co\.[a-z]{2}|com\.[a-z]{2}|[a-z]{2})$/, /^\/url$/, ['q', 'url']], // not /search?q=
  [/^(?:l|lm)\.facebook\.com$|^l\.(?:instagram|messenger)\.com$/, /./, ['u']],
  [/^(?:www\.|m\.)?facebook\.com$/, /^\/l\.php$/, ['u']],
  [/^www\.youtube\.com$/, /^\/redirect$/, ['q']],
  [/^out\.reddit\.com$|^slack-redir\.net$|\.safelinks\.protection\.outlook\.com$/, /./, ['url']],
  [/^www\.linkedin\.com$/, /./, ['url']],
  [/^away\.vk\.com$/, /./, ['to']],
  [/^duckduckgo\.com$/, /^\/l\/?$/, ['uddg']],
  [/^steamcommunity\.com$/, /^\/linkfilter\/?$/, ['u', 'url']],
  [/^googleads\.g\.doubleclick\.net$/, /./, ['adurl']],
]
function once(u: URL): URL | null {
  const amp = WRAPPERS[0][0].test(u.hostname) && u.pathname.match(/^\/amp\/(s\/)?(.+)/)
  // An app link's own destination on a computer. An unverified one (paypal.onelink.me) is
  // judged itself, or a harmless destination would hide it.
  const keys = u.hostname.endsWith('.onelink.me') && VERIFIED_TENANTS.has(u.hostname) ? ['af_r', 'af_web_dp']
    : WRAPPERS.find(([h, p]) => h.test(u.hostname) && p.test(u.pathname))?.[2] ?? []
  const to = amp ? (amp[1] ? 'https://' : 'http://') + amp[2] : keys.map((k) => u.searchParams.get(k)).find((t) => t && /^https?:\/\//i.test(t))
  try {
    return to ? new URL(to) : null
  } catch {
    return null
  }
}
/** Where a link really goes, through wrappers inside wrappers. */
export function unwrap(u: URL): URL {
  for (let i = 0; i < 4; i++) {
    const n = once(u)
    if (!n) break
    u = n
  }
  return u
}

// Pages anyone can write, on addresses that really are Google's, Telegram's and so on: the
// address says nothing about who made the page.
export const ANYONE: Record<string, string> = {
  'docs.google.com': 'Google', 'drive.google.com': 'Google', 'sites.google.com': 'Google', 'script.google.com': 'Google', 'forms.gle': 'Google',
  'forms.office.com': 'Microsoft', 'forms.microsoft.com': 'Microsoft', 'forms.cloud.microsoft': 'Microsoft', 'onedrive.live.com': 'Microsoft', '1drv.ms': 'Microsoft',
  't.me': 'Telegram', 'telegram.me': 'Telegram', 'wa.me': 'WhatsApp', 'chat.whatsapp.com': 'WhatsApp', 'api.whatsapp.com': 'WhatsApp',
}

/** Services whose links can lead anywhere. (Not amzn.in or youtu.be: those are one company's.) */
export const SHORTENERS = new Set(['t.co', 'bit.ly', 'tinyurl.com', 'goo.gl', 'is.gd', 'cutt.ly', 'rb.gy', 'ow.ly', 't.ly', 'shorturl.at', 'rebrand.ly', 'tiny.cc', 'lnkd.in', 'buff.ly', 's.id'])

const LINK = /https?:\/\/[^\s<>"'()]+|(?<![\p{L}\p{N}@._-])(?:[\p{L}\p{N}-]+\.)+[\p{L}\p{N}-]{2,}(?![\p{L}\p{N}@])(?:[/:?#][^\s<>"'()]*)?/giu

// Character by character: a pattern here could be made to run for ever by a long row of emoji.
function trim(s: string): string {
  const c = [...s]
  let a = 0
  let b = c.length
  while (a < b && !/[\p{L}\p{N}[]/u.test(c[a])) a++
  while (b > a && !/[\p{L}\p{M}\p{N}/=&%#+\]-]/u.test(c[b - 1])) b--
  return c.slice(a, b).join('')
}

/** The links in a pasted message, each followed to where it goes. One pasted address is
 *  returned as it is. */
export function linksIn(text: string): string[] {
  const t = text.trim()
  if (!t) return []
  const out = new Set<string>()
  const alone = !/\s/.test(t) && !/[^/]https?:\/\//i.test(t) // one address, not a message
  // An email address or a UPI ID (swiggy@icici) is no link. 'paypal.com@evil.xyz' is.
  const local = alone && t.match(/^([^\s@/:]+)@[^\s@/:]+$/)?.[1]
  if (local && !(local.includes('.') && KNOWN.test(local.slice(local.lastIndexOf('.') + 1).toLowerCase()))) return []
  for (const m of alone ? [t] : t.match(LINK) ?? []) {
    for (let s of alone ? [m] : m.split(/,(?=https?:)/i)) {
      // Marks around an address: “…”, (…), and WhatsApp's *bold* and _italic_. No address ends in one.
s = trim(s)
      if (!alone) {
        // 'www.sbi-kyc.top.Thank you': a missing space after the full stop.
        const stuck = s.match(/^((?:https?:\/\/)?[^/?#]*\.[^./?#]+)\.(\p{Lu}\p{Ll}+)$/u)
        if (stuck && !KNOWN.test(stuck[2].toLowerCase())) s = stuck[1]
        // 'SBI.For' and 'pm.Call' are missing spaces too, not addresses.
        if (!/^(?:https?:|www\.)/i.test(s) && !isRealEnding(s.split(/[/:?#]/)[0], /[/?#]/.test(s))) continue
      }
      try {
        const u = /^https?:/i.test(s) && new URL(s)
        const to = u && unwrap(u)
        if (to && to !== u) s = to.href
      } catch {
        /* not a full address: judged as typed */
      }
      if (s) out.add(s)
    }
  }
  return [...out] // all of them: a limit would be a place to hide the bad one
}
// ponytail: common endings only, the list of all 1,400 isn't worth its size. A bare name (no
// http, www or /) on another ending is not picked out of a message.
const KNOWN = /^(?:[a-z]{2}|com|org|net|info|biz|xyz|top|online|site|shop|store|club|live|app|dev|page|link|click|icu|vip|life|world|today|space|website|tech|cloud|digital|support|help|center|email|finance|loan|bank|pro|mobi|bond|sbs|cfd|cyou|buzz|monster|rest|fun|work|win|bid|men|date|review|sbi|jobs|name|asia|\P{ASCII}+)$/u
function isRealEnding(host: string, path: boolean): boolean {
  const end = host.slice(host.lastIndexOf('.') + 1)
  if (/^\p{Lu}\p{Ll}/u.test(end)) return /^(?:com|net|org|info|xyz|top|online|site|shop|app|icu|vip)$/i.test(end) // 'SBI.Click here'
  // 'Rs.500/-' and 'Ref.No.12/2026' are not addresses; 'evil.zip/a' is.
  return path ? !/^\d+$/.test(end) || /^\d+(?:\.\d+){3}$/.test(host) : KNOWN.test(end.toLowerCase()) && !/^[\d.]+$/.test(host)
}
