// The whole check as shipped (address, sign-in rules, page checker) on saved pages:
//   node <tsx> scripts/eval/judge.ts <facts.jsonl> ... [--show] [--new hosts-seen.txt]
// Facts: pagefacts.py or sites.py. `--show` lists misses and wrong warnings: never with an exam file.
// `--new`: only sites that are not in that list (what the page checker learned from).
import { readFileSync } from 'node:fs'
import { analyze, officialBrandOf, onVerifiedRegistry } from '../../src/algorithms/scoring'
import { asksFor, judgePage, pageFeatures, plain, worthJudging, type PageFacts } from '../../src/algorithms/pageModel'
import { FREE, LOCAL, pretends } from '../../src/ext/signin'

const args = process.argv.slice(2), show = args.includes('--show'), at = args.indexOf('--new')
const learned = new Set(at >= 0 ? readFileSync(args[at + 1], 'utf8').split('\n') : [])
const files = args.filter((a, i) => !a.startsWith('--') && (at < 0 || i !== at + 1))
if (show && files.some((f) => /test-0(05|11|16)|exam/.test(f))) throw new Error('the exam is never shown')
const n: Record<string, Record<string, number>> = {}, list: string[] = []
for (const file of files) for (const l of readFileSync(file, 'utf8').split('\n').filter(Boolean)) {
  const p = JSON.parse(l)
  if (p.bad) continue
  const u = new URL(p.url), host = u.hostname, v = analyze(host), free = FREE.exec(host)?.[0].replace(/^\./, '')
  if (learned.has(free ? host : v.registrable || host)) continue
  const f: PageFacts = { gen: '', links: 0, dead: 0, acts: [], ...p, host, port: u.port }
  const official = !!officialBrandOf(host), wk = v.signals[0]?.label === 'Well-known site', known = official || onVerifiedRegistry(host) || LOCAL.test(host) || (wk && !free)
  const is = onVerifiedRegistry(host) ? null : pretends({ host, registrable: v.registrable, title: plain(`${p.title} | ${p.site}`), official, wellKnown: wk })
  const j = judgePage(f, v), rule = !!is && (is.always || p.secret > 0), stands = rule && !(is!.mention && j.ordinary && !j.shows.includes(is!.brand!.name))
  const address = v.level === 'dangerous' ? true : v.level === 'suspicious' && !j.honest
  const live = asksFor(f) > 0 || worthJudging(f, pageFeatures(f))
  for (const who of [p.label === 'phish' ? 'fakes' : 'genuine', ...(p.label === 'phish' && live ? ['fakes that ask for something or use a name'] : []), ...(p.label !== 'phish' && !known ? ['genuine, not well known'] : [])]) {
    const o = (n[who] ??= {}), add = (k: string, on: boolean) => { o[k] = (o[k] ?? 0) + +on }
    add('all', true); add('address alone', v.level !== 'safe'); add('before (v0.9 rules)', v.level !== 'safe' || rule)
    add('now', address || stands || (!known && j.fake)); add('cleared as honest', j.honest); add('excused as ordinary', rule && !stands); add('page checker only', !address && !stands && !known && j.fake)
  }
  if (show && p.label !== 'phish' && (address || stands || (!known && j.fake))) list.push(`${p.url.slice(0, 90)} | ${p.title.slice(0, 60)} | ${address ? 'address' : stands ? 'rule ' + is!.brand?.name : 'checker'}`)
  if (show && p.label === 'phish' && j.honest) list.push(`CLEARED FAKE ${p.url.slice(0, 90)} | ${p.title.slice(0, 60)}`)
}
for (const [k, o] of Object.entries(n)) console.log(k + '\n   ' + Object.entries(o).map(([a, c]) => `${a} ${c}${a === 'all' ? '' : ` (${((100 * c) / o.all).toFixed(2)}%)`}`).join(' | '))
if (list.length) console.log(list.join('\n'))
