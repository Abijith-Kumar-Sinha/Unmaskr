// The address check against phishing sites first reported since a date. bench.ts's "live
// phishing" comes from a list that is mostly over a year old (EVALUATION.md §0); this is not.
//
//   git clone https://github.com/openphish/public_feed data-eval/raw/openphish-feed   (later: git pull)
//   node <tsx> scripts/eval/fresh.ts 2026-12-29 [until]      ENGINE=<other src> scores that version
//
// Everything first seen up to 2026-12-28 was used for tuning v0.8.1. Later days are the exam.
// PhishTank (a second, separate source) is added when its file is there; it lists only sites
// still online, so take a new copy with each run.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { pathToFileURL } from 'node:url'
import { BRANDS } from '../../src/data/brands'
import { registrableParts } from '../../src/data/publicSuffix'

const { analyze } = (await import((process.env.ENGINE ? pathToFileURL(process.env.ENGINE).href : '../../src') + '/algorithms/scoring.ts')) as typeof import('../../src/algorithms/scoring')
const from = Date.parse(process.argv[2]), until = Date.parse(process.argv[3] ?? '2100-01-01')
if (!from) throw new Error('usage: fresh.ts <from date> [until]')
const host = (u: string) => { try { return new URL(u.includes('://') ? u : 'http://' + u).hostname.replace(/^www\./, '') } catch { return '' } }
const top = new Set(readFileSync('data-eval/raw/top-1m.csv', 'utf8').split(/\r?\n/).map((r) => r.split(',')[1]))
const official = new Set(BRANDS.flatMap((b) => [b.domain, ...(b.altDomains ?? [])]))
const cores = BRANDS.filter((b) => b.core.length >= 5 && !b.generic).map((b) => b.core)

const seen = new Map<string, Map<string, number>>([['OpenPhish', new Map()], ['PhishTank', new Map()]])
const add = (feed: string, h: string, at: number) => { const m = seen.get(feed)!; if (h && !(m.get(h)! <= at)) m.set(h, at) }
let at = 0
for (const l of execFileSync('git', ['-C', 'data-eval/raw/openphish-feed', 'log', '--reverse', '-p', '--unified=0', '--format=C %cI', '--', 'feed.txt'], { encoding: 'utf8', maxBuffer: 1 << 29 }).split('\n')) {
  if (l.startsWith('C ')) at = Date.parse(l.slice(2)); else if (/^\+[^+]/.test(l)) add('OpenPhish', host(l.slice(1)), at)
}
const pt = existsSync('data-eval/raw') ? readdirSync('data-eval/raw').filter((f) => /^phishtank.*\.csv\.gz$/.test(f)).sort().at(-1) : undefined
if (pt) for (const l of gunzipSync(readFileSync('data-eval/raw/' + pt)).toString('utf8').split('\n').slice(1)) {
  const m = l.match(/^\d+,("(?:[^"]|"")*"|[^,]*),[^,]*,(\d{4}-[^,]+),/)
  if (m) add('PhishTank', host(m[1].replace(/^"|"$/g, '')), Date.parse(m[2]))
}
for (const [feed, m] of seen) {
  const hosts = [...m].filter(([, x]) => x >= from && x < until).map(([h]) => h)
  const flag = new Set(hosts.filter((h) => analyze(h).level !== 'safe'))
  // The same definition as bench.ts: the brand is spelt in the part someone chose, not on a popular site.
  const named = hosts.filter((h) => { const { registrable: r, suffix } = registrableParts(h); return r && !top.has(r) && !official.has(r) && cores.some((c) => h.slice(0, -suffix.length).includes(c)) })
  const pages = hosts.filter((h) => h.endsWith('.pages.dev'))
  const p = (l: string[]) => { const k = l.filter((h) => flag.has(h)).length; return `${((100 * k) / (l.length || 1)).toFixed(1)}% (${k}/${l.length})` }
  console.log(`${feed}: all ${p(hosts)} | names a protected brand ${p(named)} | on pages.dev ${p(pages)} | everything else ${p(hosts.filter((h) => !named.includes(h) && !pages.includes(h)))}`)
}
