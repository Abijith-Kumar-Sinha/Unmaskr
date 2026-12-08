// In-the-wild scope check: how many live OpenPhish hosts does the engine flag?
import { readFileSync } from 'node:fs'
import { analyze } from '../../src/algorithms/scoring'
const hosts = readFileSync('data-eval/openphish-hosts.txt', 'utf8').split(/\r?\n/).filter(Boolean)
const FREE = /(^|\.)(webflow\.io|github\.io|pages\.dev|blogspot\.com|vercel\.app|weebly\.com|framer\.app|workers\.dev|netlify\.app|godaddysites\.com|zapier\.app|duckdns\.org|dynv6\.net|azurefd\.net|firebaseapp\.com|web\.app|wixsite\.com|r2\.dev|ipfs\.io|contabostorage\.com|iceiy\.com)$/
const flagged = hosts.filter((h) => analyze(h).level !== 'safe')
console.log(`OpenPhish: ${flagged.length}/${hosts.length} flagged (${(100 * flagged.length / hosts.length).toFixed(1)}%); on shared/free hosting: ${hosts.filter((h) => FREE.test(h)).length}`)
console.log('flagged:', flagged.join(' '))
