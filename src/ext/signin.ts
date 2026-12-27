// Which protected brand does a sign-in page call itself? (Pure, so scripts/test.ts can check it.)
import { BRANDS, type Brand } from '../data/brands'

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
