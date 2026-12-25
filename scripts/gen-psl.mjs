// Generate src/data/publicSuffix.ts from the Public Suffix List (ICANN section, plus
// the private section and a hand list of site builders as HOSTING suffixes).
// Run: node scripts/gen-psl.mjs   (after downloading the .dat into data-eval/raw/)
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const raw = readFileSync(resolve(ROOT, 'data-eval/raw/public_suffix_list.dat'), 'utf8')

const [icann, priv] = raw.split('// ===BEGIN PRIVATE DOMAINS===')

// Hosting suffixes: places where anyone can put a page under their own name
// (vercel.app, github.io). Each customer is its own site, exactly as browsers treat
// them. The list's private section, plus free hosts it lacks, seen in live phishing.
const EXTRA_HOSTING = ['com.be', 'weebly.com', 'weeblysite.com', 'godaddysites.com', 'glitch.me', 'surge.sh', 'mystrikingly.com',
  'canva.site', '000webhostapp.com', 'webador.com', 'ukit.me', 'jimdosite.com', 'site123.me', 'wordpress.com', 'forms.app',
  'wcomhost.com', 'dweb.link', 'ipfs.dweb.link', 'cf-ipfs.com', 'ipfs.cf-ipfs.com', 'w3s.link', 'ipfs.w3s.link',
  'nftstorage.link', 'ipfs.nftstorage.link', 'infura-ipfs.io', 'ipfs.infura-ipfs.io', 'xsph.ru', 'swtest.ru', 'plesk.page',
  'cprapid.com', 'webcindario.com', 'tw1.ru', 'tmweb.ru', 'usrfiles.com', 'filesusr.com', 'yolasite.com', 'atwebpages.com',
  'mybluehost.me', 'repl.co', 'runcloud.link', 'temp-site.link', 'brizy.site', 'umbler.net', 'webwave.dev', 'ubpages.com',
  'justns.ru', 'azurewebsites.net', 'herokuapp.com', 'typedream.app', 'gitbook.io', 'trycloudflare.com', 'easywp.com',
  'pantheonsite.io', 'square.site', 'wixsite.com', 'ewp.live', 'webspace.re', 'codeanyapp.com', 'selcdn.ru', 'fleek.co', 'ic0.app',
  // Popular self-service hosts and free DNS names with 6+ live phishing hosts (dev half of
  // Phishing.Database), minus hacked universities, mail trackers and company proxies.
  'appdomain.cloud', 'teachable.com', 'crabdance.com', 'app.link', 'temporary.link', 'beget.tech', 'myqcloud.com', 'zzux.com', 'serv00.net', 'easy.co',
  'wikaba.com', 'page.link', 'work.gd', 'myportfolio.com', 'ydns.eu', 'rf.gd', 'temporary.site', 'secureserver.net', 'moonfruit.com', 'zyns.com',
  'otzo.com', 'short.gy', 'jimdofree.com', 'wpengine.com', 'b-cdn.net', 'sibforms.com', 'dns.army', 'dynamic-dns.net', 'mrbonus.com', 'byethost7.com',
  'c1.biz', 'typeform.com', 'ocry.com', 'studio.site', 'edgeone.app', 'dnset.com', 'nxcli.net', 'flywheelsites.com', 'unaux.com', 'myddns.me',
  'epizy.com', '25u.com', 'tripod.com', 'itsaol.com', 'myftpupload.com', 'dns04.com', 'softlayer.net', 'mytemp.website', 'kesug.com', 'serveuser.com',
  'codesandbox.io', 'tiiny.site', 'mixh.jp', 'nxcli.io', 'netlify.com', 'ezua.com', 'dns05.com', 'regruhosting.ru', 'inmotionhosting.com', 'sslip.io',
  'flazio.com', 'misecure.com', 'serveusers.com', 'kinsta.cloud', 'run.place', 'dumb1.com', 'x24hr.com', '4pu.com', 'netsolhost.com', 'my03.com',
  'tumblr.com', 'jetos.com', 'stackstaging.com', 'mybigcommerce.com', 'sitey.me', 'free.nf', 'linkpc.net', 'onedumb.com', 'ourhobby.com',
  'squarespace.com', 'dvrlists.com', 'cabanova.com', 'odoo.com', 'itemdb.com', 'x10.mx', 'hostingersite.com', 'ct.ws', 'webnode.page', 'publicvm.com',
  'myclickfunnels.com', 'qpoe.com', 'firebaseio.com', 'mydomain.zone', 'cloudwaysapps.com', 'webhostbox.net', 'ignorelist.com', 'fourthwall.com',
  'webmo.fr', 'webnode.com', 'arweave.net', 'somee.com', 'ucoz.net', 'mywebsitetransfer.com', 'freetcp.com', 'websitetestlink.com',
  'shopifypreview.com', 'creatorlink.net', 'sieraddns.com', 'systeme.io', 'wuaze.com', 'mooo.com', '42web.io', 'mrbasic.com', 'bget.ru', 'vizvaz.com',
  'qhigh.com', 'myz.info', 'hs-sites.com', 'thehost.com.ua', 'm-pages.com', 'odns.fr', 'infinityfreeapp.com', 'shoprenter.hu', 'myhuaweicloud.com',
  'neocities.org', 'hvvc.us', 'thinkific.com', 'us.to', 'lovestoblog.com', 'xsrv.jp', 'e-kei.pl', 'bitrix24.site', 'home.pl', 'netsons.org',
  'peraichi.com', '8b.io', 'unifiedlayer.com', 'hs-sites-eu1.com', 'meusitehostgator.com.br', 'v6.rocks', 'faqserv.com', '1gb.ru', 'ftp1.biz',
  'ddnss.eu', 'jumpingcrab.com', 'strangled.net', 'ns1.name', 'ghost.io', 'ct8.pl', 'binero.se', 'koyeb.app', 'myddns.com', 'bravesites.com',
  'nazwa.pl',
  '*.cloudapp.azure.com', 'zendesk.com', 'freshdesk.com', 'notion.site', 'onelink.me',
  // Customer content on a brand's own domain: never "official" for that brand.
  'amazonaws.com', 'windows.net', 'sharepoint.com', 'onmicrosoft.com', 'googleusercontent.com', 'sites.google.com', 'script.google.com',
  // Blogger's country copies (blogspot.com itself is in the list).
  ...['ae', 'al', 'am', 'ba', 'be', 'bg', 'ca', 'cat', 'ch', 'cl', 'co.at', 'co.id', 'co.il', 'co.ke', 'co.nz', 'co.uk', 'co.za', 'com', 'com.ar',
    'com.au', 'com.br', 'com.by', 'com.co', 'com.cy', 'com.ee', 'com.eg', 'com.es', 'com.mt', 'com.ng', 'com.tr', 'com.uy', 'cz', 'de',
    'dk', 'fi', 'fr', 'gr', 'hk', 'hr', 'hu', 'ie', 'in', 'is', 'it', 'jp', 'kr', 'li', 'lt', 'lu', 'md', 'mk', 'mx', 'my', 'nl', 'no',
    'pe', 'pt', 'qa', 'ro', 'rs', 'ru', 'se', 'sg', 'si', 'sk', 'sn', 'td', 'tw', 'ug', 'vn'].map((c) => 'blogspot.' + c)]
const hosting = new Set(EXTRA_HOSTING)
for (let line of priv.split(/\r?\n/)) {
  line = line.trim().toLowerCase()
  if (!line || line.startsWith('//') || line.startsWith('!')) continue
  // '*.x' is kept as written, so every customer stays separate. x itself is added below, for
  // names one label short (paypal-login.ewp.live).
  hosting.add(line)
}

for (const h of [...hosting]) if (h.startsWith('*.')) hosting.add(h.slice(2))

const normal = [], wildcard = [], exception = []
for (let line of icann.split(/\r?\n/)) {
  line = line.trim()
  if (!line || line.startsWith('//')) continue
  line = line.toLowerCase()
  if (line.startsWith('!')) exception.push(line.slice(1))
  else if (line.startsWith('*.')) wildcard.push(line.slice(2))
  else normal.push(line)
}

const arr = (a) => '[\n  ' + a.sort().map((s) => JSON.stringify(s)).join(',\n  ') + ',\n]'

const out = `// AUTO-GENERATED — do not edit by hand.
// Source: Public Suffix List (ICANN + private sections), https://publicsuffix.org/list/public_suffix_list.dat
// Snapshot: ${'2026-06-13'}.  Regenerate: node scripts/gen-psl.mjs
//
// Implements the registrable-domain algorithm (longest matching public suffix,
// wildcard '*' and exception '!' rules) so a brand on any ccTLD (amazon.co.jp,
// google.com.ua) is parsed with the brand as the registrable label.

const RULES = new Set<string>(${arr(normal)})
const WILDCARD = new Set<string>(${arr(wildcard)})
const EXCEPTION = new Set<string>(${arr(exception)})
// Hosting suffixes (vercel.app, github.io…): each customer name is its own site.
const HOSTING = new Set<string>(${arr([...hosting])})

export interface HostParts {
  sld: string // registrable label (e.g. 'amazon' in amazon.co.jp)
  suffix: string // public suffix (e.g. 'co.jp')
  subdomains: string[] // labels left of the registrable label
  registrable: string // sld + '.' + suffix
  hosted: boolean // the suffix is a hosting service, open to anyone
  wild: boolean // one suffix label was matched by '*': often a region, on some hosts anyone's choice
}

/** Split a host into registrable label, public suffix, and sub-domains per the PSL.
 *  noWild: treat the label a hosting '*' stands for as the site's name instead. */
export function registrableParts(host: string, noWild = false): HostParts {
  const labels = host.split('.').filter(Boolean)
  let suffixLen = 0 // number of labels in the winning public suffix

  // Exception rules win outright: the public suffix is the rule minus its first label.
  let exceptionMatched = false
  for (let i = 0; i < labels.length; i++) {
    if (EXCEPTION.has(labels.slice(i).join('.'))) {
      suffixLen = labels.length - i - 1
      exceptionMatched = true
      break
    }
  }

  if (!exceptionMatched) {
    for (let i = 0; i < labels.length; i++) {
      const numLabels = labels.length - i
      if (RULES.has(labels.slice(i).join('.'))) suffixLen = Math.max(suffixLen, numLabels)
      // Wildcard '*.X' matches <anyLabel>.X: labels[i] is the '*', rest must equal X.
      if (i < labels.length && WILDCARD.has(labels.slice(i + 1).join('.'))) {
        suffixLen = Math.max(suffixLen, numLabels)
      }
    }
    if (suffixLen === 0) suffixLen = 1 // default rule '*': the rightmost label
  }

  // A hosting suffix is longer than the public suffix it sits on, so it wins.
  let hosted = false
  let wild = false
  for (let i = 0; i < labels.length - suffixLen; i++) {
    const star = !noWild && i > 0 && HOSTING.has('*.' + labels.slice(i + 1).join('.'))
    if (star || HOSTING.has(labels.slice(i).join('.'))) {
      wild = star
      suffixLen = labels.length - i
      hosted = true
      break
    }
  }

  suffixLen = Math.min(suffixLen, labels.length)
  const suffix = labels.slice(labels.length - suffixLen)
  const rest = labels.slice(0, labels.length - suffixLen)
  const sld = rest.length ? rest[rest.length - 1] : ''
  const subdomains = rest.slice(0, -1)
  return {
    sld,
    suffix: suffix.join('.'),
    subdomains,
    registrable: (sld ? sld + '.' : '') + suffix.join('.'),
    hosted,
    wild,
  }
}
`

writeFileSync(resolve(ROOT, 'src/data/publicSuffix.ts'), out)
console.log(`publicSuffix.ts written: ${hosting.size} hosting, ${normal.length} rules, ${wildcard.length} wildcard, ${exception.length} exception`)
