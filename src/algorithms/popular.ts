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

export function isPopular(domain: string): boolean {
  if (!domain) return false
  const st = index(), s = list
  let lo = 0, hi = st.length - 2
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const line = s.slice(st[mid], st[mid + 1] - 1)
    if (line === domain) return true
    if (line < domain) lo = mid + 1
    else hi = mid - 1
  }
  return false
}
