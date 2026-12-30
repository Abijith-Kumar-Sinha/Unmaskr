// Saved pages (jsonl from scripts/eval/pagefacts.py or sites.py) -> one line of numbers each for
// page-train.py, made with the shipped feature code:  node <tsx> scripts/ml/page-features.ts in.jsonl out.txt
// Line: label  address-verdict  known (1 well-known site, 2 official)  asks (+4 if worth judging)  site  date  slot,slot,...
import { createReadStream, createWriteStream } from 'node:fs'
import { createInterface } from 'node:readline'
import { analyze, officialBrandOf, onVerifiedRegistry } from '../../src/algorithms/scoring'
import { asksFor, pageFeatures, plain, slot, worthJudging, type PageFacts } from '../../src/algorithms/pageModel'
import { FREE, pretends } from '../../src/ext/signin'

const [src, dest] = process.argv.slice(2)
const out = createWriteStream(dest), names = process.argv.includes('--names') ? createWriteStream(dest + '.names') : null
for await (const l of createInterface({ input: createReadStream(src, 'utf8') })) {
  if (!l) continue
  const p = JSON.parse(l)
  if (p.bad || !p.hosts) continue
  let host: string
  try { host = new URL(p.url).hostname } catch { continue }
  const v = analyze(host), free = FREE.exec(host)?.[0].replace(/^\./, '')
  const official = !!officialBrandOf(host) || onVerifiedRegistry(host)
  const known = official || (v.signals[0]?.label === 'Well-known site' && v.registrable !== free)
  const f: PageFacts = { gen: '', links: 0, dead: 0, acts: [], ...p, host, port: new URL(p.url).port }
  const is = onVerifiedRegistry(host) ? null : pretends({ host, registrable: v.registrable, title: plain(`${p.title} | ${p.site}`), official: !!officialBrandOf(host), wellKnown: v.signals[0]?.label === 'Well-known site' })
  const now = v.level !== 'safe' ? v.level[0] : is && (is.always || p.secret > 0) ? 'p' : '-' // warned about already
  const feats = official ? [] : pageFeatures(f)
  out.write([p.label === 'phish' ? 1 : 0, now, official ? 2 : known ? 1 : 0, asksFor(f) + (worthJudging(f, feats) ? 4 : 0), free ? host : v.registrable || host, p.date, [...new Set(feats.map(slot))].join(',')].join('\t') + '\n')
  names?.write(JSON.stringify([p.url, p.title, p.target ?? '', feats.length]) + '\n')
}
out.end(); names?.end()
