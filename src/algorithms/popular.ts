// Popularity gate: is this registrable domain one of the most-visited sites?
// Exact membership in a sorted list (src/data/popular.ts), by binary search over
// line offsets — no false positives an attacker could search for.
import { POPULAR_SORTED } from '../data/popular'

// The extension build swaps the embedded list for an empty stub and loads the same
// list from popular.txt at runtime (setPopularList): a 1.3 MB literal inside the
// service-worker script made the browser take seconds to start the worker.
let list = POPULAR_SORTED
let starts: Uint32Array | null = null
export function setPopularList(s: string) { list = s; starts = null }
function index(): Uint32Array {
  if (starts) return starts
  const s = list
  let n = 1
  for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) === 10) n++
  starts = new Uint32Array(n + 1)
  let k = 1
  for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) === 10) starts[k++] = i + 1
  starts[n] = s.length + 1 // sentinel: end of the last line + 1
  return starts
}

/** Where the first line that sorts at or after `key` starts. */
function from(key: string): number {
  const st = index()
  let lo = 0, hi = st.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (list.slice(st[mid], st[mid + 1] - 1) < key) lo = mid + 1
    else hi = mid
  }
  return st[lo]
}

/** Is this a word people use in site names? Five letters or more: found anywhere in the list
 *  ('annual' in annualcreditreport.com). Four: at the start of a name (page.link, pure-gym.de).
 *  Three: only as word.com, or any scrap would count. Before the list has loaded, everything
 *  counts as a word. */
export function isWord(w: string): boolean {
  if (!/^[a-z]{3,}$/.test(w)) return false
  if (!list) return true
  if (w.length > 4) return list.includes(w)
  if (w.length === 3) return isPopular(w + '.com')
  return [w + '-', w + '.'].some((p) => list.startsWith(p, from(p)))
}

export function isPopular(domain: string): boolean {
  if (!domain) return false
  const at = from(domain)
  return list.startsWith(domain, at) && (at + domain.length === list.length || list.charCodeAt(at + domain.length) === 10)
}
