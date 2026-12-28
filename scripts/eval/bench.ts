// Tuning benchmark with a strict dev / test wall (v0.5).
//
//   node <tsx> scripts/eval/bench.ts dev  [--dump DIR]   tune on this; misses may be read
//   node <tsx> scripts/eval/bench.ts test                run only when the rules are frozen
//
// Positives: dnstwist registered lookalikes, split BY BRAND, and phishing domains
//            (Phishing.Database, MIT; hosts split by registrable domain). Mostly over a year
//            old: for new sites use fresh.ts.
// Negatives: Tranco ranks 100,001-1M (below the popularity gate). Slices of i % 5:
//            0 and 2 were used by earlier versions, 1 is dev, 3 was the first v0.5 exam (its
//            false-alarm result led to one more round of changes), 4 is the final exam.
//            Test only: a third of the sites new in the Dec 2026 Tranco list (another third per exam), so it
//            cannot be in the popularity or companion lists (built from June).
// `--dump` is refused for the test half, so nobody can tune on its misses by accident.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { registrableParts } from '../../src/data/publicSuffix'
import { BRANDS } from '../../src/data/brands'
import { ABLATE } from '../../src/algorithms/ablation'
import { chromeAction } from './chromeRule'
import { bucket, fnv } from './split'

// ENGINE=<path to another version's src> scores that version on the same sets.
const engine = process.env.ENGINE ? pathToFileURL(process.env.ENGINE).href : '../../src'
const { analyze } = (await import(engine + '/algorithms/scoring.ts')) as typeof import('../../src/algorithms/scoring')
const { predictML } = (await import(engine + '/algorithms/mlScore.ts')) as typeof import('../../src/algorithms/mlScore')

const half = process.argv[2] === 'test' ? 'test' : 'dev'
const full = !process.argv.includes('--fast') // also score the ML head and Chrome's rule
const dumpAt = process.argv.indexOf('--dump')
const dump = dumpAt > 0 ? process.argv[dumpAt + 1] : null
if (dump && half === 'test') throw new Error('the test half is never dumped')
for (const k of (process.env.ABLATE ?? '').split(',').filter(Boolean)) (ABLATE as Record<string, boolean>)[k] = true

const LV = { safe: 0, suspicious: 1, dangerous: 2 } as const
const score = (d: string) => LV[analyze(d).level] + (full ? 4 * LV[predictML(d).level] + (chromeAction(d) !== 'none' ? 16 : 0) : 0)
// Child process: score the hosts sent on stdin, nothing else (the datasets are loaded
// once, by the parent; nine copies of them would eat several GB).
if (process.env.BENCH_SHARD) {
  const mine = JSON.parse(readFileSync(0, 'utf8')) as Record<string, string[]>
  writeFileSync(1, JSON.stringify(Object.fromEntries(Object.entries(mine).map(([n, l]) => [n, l.map(score)]))))
  process.exit(0)
}

const lines = (f: string) => readFileSync('data-eval/' + f, 'utf8').split(/\r?\n/).filter(Boolean)
const official = new Set(BRANDS.flatMap((b) => [b.domain, ...(b.altDomains ?? [])]))
const protectedDomains = new Set(BRANDS.map((b) => b.domain))
const all = lines('raw/top-1m.csv').map((r) => r.split(',')[1])
const top = new Set(all)
const neg = all.slice(100000).filter((_, i) => (half === 'dev' ? i % 5 === 1 : i % 5 === 4))
  .filter((_, i) => half === 'test' || !full || i % 3 === 0) // a third is enough for a full dev run

// Full host names people's devices really look up (Cisco Umbrella), dev half: covers
// sub-domains and free hosting, which bare Tranco domains never do.
const phish = new Set(lines('raw/phishdb/active.txt'))
const hosts = lines('raw/umbrella.txt').filter((h, i) => i % 16 === (half === 'dev' ? 0 : 2) && h.includes('.') && !phish.has(h))
const fresh = half === 'test' ? lines('raw/tranco-dec-new.txt').filter((_, i) => i % 3 === 0) : [] // v0.5 used 1, v0.7 used 2, v0.8.1 used 0: none left, the next exam needs a newer list
const twist: { d: string; fam: string }[] = []
const seen = new Set<string>()
for (const l of lines('dnstwist44/all.csv')) {
  const [b, fam, d] = l.split(',')
  if (!d || fam === '*original' || !protectedDomains.has(b) || bucket(b) !== half || official.has(d) || seen.has(d) || top.has(d)) continue
  seen.add(d); twist.push({ d, fam })
}
// Live phishing hosts whose own site is not a popular (hacked / free-hosting) one.
// `named`: the host spells a protected brand. Decided by plain substring search,
// independently of the engine, so it is a fair recall denominator.
const cores = BRANDS.filter((b) => b.core.length >= 5 && !b.generic).map((b) => b.core)
const live: string[] = [], named: string[] = []
for (const h of phish) {
  if (/^[\d.]+$/.test(h)) continue
  const { registrable, suffix } = registrableParts(h)
  if (!registrable || top.has(registrable) || official.has(registrable) || bucket(registrable) !== half) continue
  if ((fnv(h) >>> 8) % 3 !== 0) continue // a hashed third is plenty for a rate
  live.push(h)
  if (cores.some((c) => h.slice(0, -suffix.length).includes(c))) named.push(h)
}

// Scoring runs in SHARDS child processes; child k scores every item with index % SHARDS === k.
const SHARDS = 6
const sets = { twist: twist.map((t) => t.d), live, neg, hosts, fresh }
type SetName = keyof typeof sets
const parts = await Promise.all(Array.from({ length: SHARDS }, (_, k) => new Promise<Record<SetName, number[]>>((ok, fail) => {
  const c = spawn(process.execPath, [...process.execArgv, ...process.argv.slice(1).filter((a, i, l) => a !== '--dump' && l[i - 1] !== '--dump')], { env: { ...process.env, BENCH_SHARD: String(k) }, stdio: ['pipe', 'pipe', 'inherit'] })
  c.stdin.end(JSON.stringify(Object.fromEntries(Object.entries(sets).map(([n, l]) => [n, l.filter((_, i) => i % SHARDS === k)]))))
  let out = ''
  c.stdout.on('data', (d) => (out += d))
  c.on('close', (code) => (code ? fail(new Error('shard ' + k + ' failed')) : ok(JSON.parse(out))))
})))
const got = Object.fromEntries(Object.entries(sets).map(([n, l]) => [n, l.map((_, i) => parts[i % SHARDS][n as SetName][Math.floor(i / SHARDS)])])) as Record<SetName, number[]>
const isNamed = new Set(named)

const pct = (a: number, b: number, dp = 1) => ((100 * a) / (b || 1)).toFixed(dp) + '%'
const cols: [string, (x: number) => boolean][] = [['rules warn', (x) => (x & 3) > 0], ['rules block', (x) => (x & 3) === 2]]
if (full) cols.push(['ML warn', (x) => ((x >> 2) & 3) > 0], ['ML block', (x) => ((x >> 2) & 3) === 2], ['Chrome rule', (x) => x >= 16])
console.log(`${half}: dnstwist ${twist.length} | live phishing ${live.length} (${named.length} name a brand) | negatives ${neg.length}`)
for (const [n, f] of cols) {
  const c = (s: SetName) => got[s].filter(f).length
  const nm = live.filter((d, i) => isNamed.has(d) && f(got.live[i])).length
  console.log(`${n.padEnd(12)} dnstwist ${pct(c('twist'), twist.length)} | brand-named live ${pct(nm, named.length)} | all live ${pct(c('live'), live.length)} | false alarms ${c('neg')} (${pct(c('neg'), neg.length, 3)}) | on host names ${c('hosts')} (${pct(c('hosts'), hosts.length, 3)})` + (fresh.length ? ` | on ${fresh.length} brand-new sites ${c('fresh')} (${pct(c('fresh'), fresh.length, 3)})` : ''))
}
const warned = (s: SetName, i: number) => (got[s][i] & 3) > 0
console.log('dnstwist by family: ' + [...new Set(twist.map((t) => t.fam))].map((f) => { const ix = twist.flatMap((t, i) => (t.fam === f ? [i] : [])); return `${f} ${pct(ix.filter((i) => warned('twist', i)).length, ix.length, 0)} (${ix.length})` }).join(', '))

if (dump) {
  mkdirSync(dump, { recursive: true })
  writeFileSync(`${dump}/miss-twist.txt`, twist.filter((_, i) => !warned('twist', i)).map((t) => `${t.fam}\t${t.d}`).join('\n'))
  writeFileSync(`${dump}/miss-named.txt`, live.filter((d, i) => isNamed.has(d) && !warned('live', i)).join('\n'))
  writeFileSync(`${dump}/miss-live.txt`, live.filter((_, i) => !warned('live', i)).join('\n'))
  for (const [f, l, n] of [['fp', neg, 'neg'], ['fp-hosts', hosts, 'hosts']] as const) writeFileSync(`${dump}/${f}.txt`, l.filter((_, i) => warned(n, i)).map((d) => { const v = analyze(d); return `${v.level}\t${d}\t${v.brand?.name}\t${v.signals.map((s) => s.label).join(' + ')}` }).join('\n'))
}
