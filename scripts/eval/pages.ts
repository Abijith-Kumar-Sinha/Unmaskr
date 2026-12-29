// The whole check, address and page, on saved pages: node <tsx> scripts/eval/pages.ts <facts.jsonl> ...  [--show]
// Facts come from pagefacts.py. Uses the shipped functions; what it can't see is a page that
// changes after loading. `--show` lists hits and misses: never with the exam files.
import { readFileSync } from 'node:fs'
import { analyze, officialBrandOf, onVerifiedRegistry, parseHost } from '../../src/algorithms/scoring'
import { skeleton } from '../../src/algorithms/confusables'
import { pretends } from '../../src/ext/signin'

const files = process.argv.slice(2).filter((a) => !a.startsWith('--')), show = process.argv.includes('--show')
if (show && files.some((f) => /test-|exam/.test(f))) throw new Error('the exam is never shown')
interface Page { url: string; label: string; title: string; site: string; secret: number; target: string | null; bad?: boolean }
const plain = (s: string) => s.replace(/\P{ASCII}/gu, (c) => (/\p{L}/u.test(c) ? skeleton(c) : c))
const n: Record<string, Record<string, number>> = { phish: {}, benign: {} }, why: Record<string, string[]> = { phish: [], benign: [], missed: [] }
for (const l of files.flatMap((f) => readFileSync(f, 'utf8').split('\n').filter(Boolean))) {
  const p = JSON.parse(l) as Page
  if (p.bad) continue
  const host = new URL(p.url).hostname, v = analyze(host), o = n[p.label], add = (k: string) => { o[k] = (o[k] ?? 0) + 1 }
  const official = !!officialBrandOf(host)
  const is = onVerifiedRegistry(host) ? null : pretends({ host, registrable: v.registrable, title: plain(`${p.title} | ${p.site}`), official, wellKnown: v.signals[0]?.label === 'Well-known site' })
  const page = is && (is.always || p.secret > 0) ? (is.brand ? is.host : 'free host, password') : null
  add('all'); if (p.secret) add('asks for a password')
  if (v.level !== 'safe') add('address'); else if (page) add('page: ' + page)
  if (v.level !== 'safe' || page) { add('WARNED'); why[p.label].push(`${host} [${v.level !== 'safe' ? 'address' : page}: ${is?.brand?.name ?? v.brand?.name ?? ''} | ${p.title.slice(0, 60)}]`) } else if (p.label === 'phish') why.missed.push(`${parseHost(host).tld} [${p.title.slice(0, 60)}]${p.secret ? ' *' : ''}`)
}
for (const [k, o] of Object.entries(n)) if (o.all) console.log(k.padEnd(7), Object.entries(o).sort().map(([a, c]) => `${a} ${c}${a === 'all' ? '' : ` (${((100 * c) / o.all).toFixed(2)}%)`}`).join(' | '))
if (show) { console.log('\ngenuine, warned:\n  ' + why.benign.join('\n  ')); console.log('\nmissed (* asks for a password), every ' + Math.ceil(why.missed.length / 60) + 'th:\n  ' + why.missed.filter((_, i) => i % Math.ceil(why.missed.length / 60) === 0).join('\n  ')) }
