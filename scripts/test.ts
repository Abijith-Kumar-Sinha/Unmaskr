import { analyze, officialBrandOf, oauthRedirectTarget, parseHost } from '../src/algorithms/scoring'
import { predictML } from '../src/algorithms/mlScore'
import { isWord, setPopularList } from '../src/algorithms/popular'
import { POPULAR_SORTED } from '../src/data/popular'
import { segments } from '../src/ext/unmask'

const cases = [
  'paypal.com', // legit
  'google.com', // legit
  'hdfcbank.com', // legit
  'pаypal.com', // Cyrillic 'а' homoglyph
  'paypa1.com', // digit 1 for l
  'g00gle.com', // zeros for o
  'secure-paypal.xyz', // brand + suspicious tld
  'paypal-login.tk', // brand + lure + suspicious tld
  'hdfcbank.account-verify.com', // brand in subdomain
  'amazon-kyc-update.xyz', // brand + lure
  'аmazon.in', // Cyrillic 'а' at start
  'paytm.xyz', // brand on throwaway tld
  'microsoft.com', // legit
  'randomblog.dev', // unrelated
]

const w = 32
for (const c of cases) {
  const v = analyze(c)
  const brand = v.brand ? v.brand.name : '-'
  console.log(
    c.padEnd(w),
    v.level.toUpperCase().padEnd(11),
    ('score ' + v.score).padEnd(10),
    ('brand: ' + brand).padEnd(22),
    v.homoglyphs.length ? `homoglyphs:${v.homoglyphs.length}` : '',
  )
}

// User allowlist (reported false positives) forces a domain to 'safe'.
const fp = 'secure-paypal.xyz'
if (analyze(fp).level === 'safe') throw new Error('setup: ' + fp + ' should flag without allowlist')
const allowed = analyze(fp, [], new Set([fp]))
if (allowed.level !== 'safe' || allowed.score !== 0) throw new Error('allowlist gate failed for ' + fp)
console.log('\nallowlist: ' + fp + ' -> ' + allowed.level + ' when reported  OK')

// Red-team regressions (REDTEAM.md). Each line is a bypass or false alarm the
// fuzzer found in v0.2.0; it must never come back.
const expect = (input: string, want: 'safe' | 'flag' | 'dangerous', why: string, extra: Parameters<typeof analyze>[1] = [], allow?: Set<string>) => {
  const lvl = analyze(input, extra, allow).level
  const ok = want === 'flag' ? lvl !== 'safe' : lvl === want
  if (!ok) throw new Error(`${why}: ${input} -> ${lvl}, expected ${want}`)
}
expect('https://hdfcbank.com@secure-check.xyz/login', 'dangerous', 'RT-01 userinfo trick')
expect('paypal.com.account-check.xyz', 'dangerous', 'RT-02 official domain as decoy')
expect('paypal.com-secure.net', 'dangerous', 'RT-02 glued decoy')
expect('hdfcbank.sbs', 'dangerous', 'RT-03 bank on abused TLD')
expect('paypal.bond', 'flag', 'RT-03 ownsName brand on abused TLD')
expect('paypal.cоm', 'dangerous', 'RT-04 homoglyph in TLD')
expect('hdfcbank-netbanking.com', 'flag', 'RT-05 bank combosquat')
expect('paytm-upi.com', 'flag', 'RT-05 payments combosquat')
for (const d of ['københavn.dk', 'straße.de', 'łódź.pl']) expect(d, 'safe', 'RT-07 legit IDN')
// Machine-made names on pages.dev (v0.8.1): three or more parts, none of them a word.
for (const d of ['kervzani-zulkari-velmuko.pages.dev', 'qjern-8q4-1zst-binbz-09122026-aa.pages.dev']) {
  const v = analyze(d)
  if (v.level !== 'suspicious' || v.brand) throw new Error('made-up pages.dev name: ' + d + ' -> ' + v.level)
}
expect('kervzani-zulkari-velmuko.pages.dev', 'safe', 'made-up name can be marked safe', [], new Set(['kervzani-zulkari-velmuko.pages.dev']))
for (const d of ['green-energy-blog.pages.dev', 'my-project.pages.dev', 'kervzani.pages.dev', 'a1b2c3d4.my-project.pages.dev', 'pages.dev',
  'distracted-hugle-7e7d06.netlify.app', 'kervzani-zulkari-velmuko.com', 'cfour-hi-gitstars.vercel.app']) expect(d, 'safe', 'only made-up names, only on pages.dev')
if (!isWord('green') || isWord('kervzani') || isWord('8q4')) throw new Error('isWord')
setPopularList('') // the list has not loaded yet: no warning rather than a wrong one
expect('kervzani-zulkari-velmuko.pages.dev', 'safe', 'no list, no made-up verdict')
setPopularList(POPULAR_SORTED)

// Parcel and second-hand-shop fakes (v0.8.1), and the companies' own addresses.
for (const d of ['mydpd.bkfqa.help', 'mydpd.sknqx.cc', 'aramex.qg-track-au.com', 'aramex.track-qw.com', 'couriersplease.addliih.com', 'vinted.821382.shop',
  'vinted-order453.com', 'vinted.order-sellerform.com', 'allegrolokalnie.aukcja-71457432.cfd', 'allegrolokalnie.ukupteraz.shop']) expect(d, 'flag', 'v0.8.1 brands')
for (const d of ['dpd.com', 'dpd.de', 'dpd.co.uk', 'dpd.com.pl', 'mydpd.at', 'dpdlocal.co.uk', 'dpdhl.com', 'dpdk.org', 'dpdns.org', 'connectedpdf.com', 'aramex.com', 'aramex.com.au',
  'aramexconnect.com.au', 'couriersplease.com.au', 'vinted.fr', 'vinted.co.uk', 'vintedgo.com', 'vintedpay.com', 'allegrolokalnie.pl', 'allegro.pl', 'minted.com', 'vintage.com']) expect(d, 'safe', 'v0.8.1 genuine')

expect('pаypal.com', 'dangerous', 'RT-08 allowlist must not clear a homoglyph', [], new Set(['pаypal.com']))
const poisoned = [{ name: 'x', core: 'hdfcbank-netbanking', domain: 'hdfcbank-netbanking.com', category: 'Your site' }]
expect('hdfcbank-netbanking.com', 'flag', 'RT-09 learned site must not become official', poisoned)
expect('github.com', 'safe', 'learned site itself stays safe', [{ name: 'github', core: 'github', domain: 'github.com', category: 'Your site' }])
for (const d of ['google.com', 'paypal.co.uk', 'amazon.de']) expect(d, 'safe', 'official / defensive registration')
// Popularity gate: a top-100k site's own name is quiet (google.tk is Google's), but
// structural tricks still fire on any site.
expect('google.tk', 'safe', 'popular defensive registration')
expect('paypal.bond', 'flag', 'unpopular brand-on-abused-TLD still flags')
expect('paypal-signin.blogspot.com', 'flag', 'brand in a sub-domain of a popular host still flags')
// Post-push security review (REDTEAM.md RT-17..RT-19).
// Browsers read '\' as '/', so these go to evil.xyz — never "official HDFC".
for (const x of [String.raw`https://evil.xyz\@hdfcbank.com/login`, String.raw`evil.xyz\@hdfcbank.com`]) {
  const v = analyze(x)
  if (v.host !== 'evil.xyz' || v.brand?.name === 'HDFC Bank') throw new Error(`RT-17 backslash parser differential: ${x} -> ${v.host}`)
}
expect('https://hdfcbank.com@secure-check.xyz/login', 'dangerous', 'RT-01 still caught via URL parser')
expect('https://hdfcbank.com%@secure-check.xyz/login', 'dangerous', 'RT-20 malformed % in userinfo must fail closed')
expect('https://hdfcbank.com%zz@secure-check.xyz/', 'dangerous', 'RT-20 malformed % in userinfo must fail closed')
if (officialBrandOf('paypal.ws') !== null) throw new Error('RT-18: obscure ccTLD must not be trusted for page checks')
if (officialBrandOf('www.amazon.de')?.name !== 'Amazon') throw new Error('RT-18: major ccTLD stays trusted')
if (analyze('paypal.ws').signals[0].label === 'Official domain') throw new Error('RT-18: must not claim official on obscure ccTLD')
// RT-21 OAuth consent: find redirect_uri on IdP pages, including Google's
// nested continue= URL; ignore pages that aren't OAuth flows.
const evilCb = 'https://paypal.com.account-check.xyz/cb'
const gAuth = `https://accounts.google.com/o/oauth2/v2/auth?client_id=1&redirect_uri=${encodeURIComponent(evilCb)}&scope=mail`
if (oauthRedirectTarget(gAuth) !== evilCb) throw new Error('RT-21: redirect_uri not found')
const nested = `https://accounts.google.com/signin/oauth/consent?continue=${encodeURIComponent(gAuth)}`
if (oauthRedirectTarget(nested) !== evilCb) throw new Error('RT-21: nested continue redirect_uri not found')
if (oauthRedirectTarget('https://www.google.com/search?redirect_uri=https://x.y/') !== null) throw new Error('RT-21: non-OAuth page must be ignored')
if (analyze(evilCb).level !== 'dangerous') throw new Error('RT-21: lookalike redirect target must be flagged')
// v0.4 false-alarm and recall fixes.
for (const d of ['sbi.bank.in', 'hdfcbank.bank.in', 'icicibank.de', 'amazon.jobs']) expect(d, 'safe', 'verified registry / owned domain')
for (const d of ['pay.pal.com', 'ko.tak.com', 'razo.rpay.com']) expect(d, 'flag', 'brand split by a dot')
expect('pаypal.bank.in', 'dangerous', 'verified registry must not clear a homoglyph')
// Security review of v0.4: a learned site named like an open TLD must not whitelist it,
// and a bank must not own its name on every TLD.
expect('paypal-login.shop', 'flag', 'learned site "shop" must not whitelist .shop', [{ name: 'shop', core: 'shop', domain: 'shop.com', category: 'Your site' }])
expect('blog.google', 'safe', 'closed dot-brand TLD')
expect('hsbc.cc', 'flag', 'bank name on an obscure TLD')
// The ML path must not miss the userinfo trick either (paper eval found 0 %).
if (predictML('https://hdfcbank.com@secure-check.xyz/login').level !== 'dangerous') throw new Error('ML: userinfo trick not blocked')
if (predictML('paypal.com').level !== 'safe') throw new Error('ML: official domain flagged')
// v0.5. RT-27: a big market's ODD public suffixes are open to anyone.
for (const d of ['accounts.google.sn.cn', 'facebook.id.vn']) {
  expect(d, 'flag', 'RT-27 brand on an open second-level suffix')
  if (officialBrandOf(d)) throw new Error('RT-27: must not be trusted: ' + d)
  if (predictML(d).level === 'safe') throw new Error('RT-27 (ML): ' + d)
}
for (const d of ['google.co.uk', 'amazon.com.au', 'google.github.io', 'www.apple.com.edgekey.net']) expect(d, 'safe', 'v0.5 brand-owned')
if (officialBrandOf('google.github.io')) throw new Error('v0.5: a free host never makes a page official')
// Free hosting: every customer is a separate site.
for (const d of ['paypal-login.vercel.app', 'faceb00k.github.io', 'netflix.web.app', 'paypal.trafficmanager.net', 'appleid-login.s3.amazonaws.com']) expect(d, 'flag', 'v0.5 brand on free hosting')
for (const d of ['vercel.app', 'github.io', 'my-portfolio.vercel.app', 'applepie.github.io']) expect(d, 'safe', 'v0.5 ordinary free-hosting site')
if (analyze('paypal-login.vercel.app', [], new Set(['someone-else.vercel.app'])).level === 'safe') throw new Error('v0.5: allowlisting one page must not clear the whole host')
if (analyze('paypal-login.vercel.app', [], new Set(['paypal-login.vercel.app'])).level !== 'safe') throw new Error('v0.5: reported page must be cleared')
// Findings of the v0.5 commit review.
for (const d of ['paypal.com.de', 'paypal.co.nl', 'paypal.com.se']) { expect(d, 'flag', 'RT-29 rented second level'); if (officialBrandOf(d)) throw new Error('RT-29: ' + d) }
expect('paypal.com.evil-msedge.net', 'flag', 'RT-30 a bought -msedge.net name is not infrastructure')
expect('login.paypal' + 'x'.repeat(40) + '.some-site.com', 'flag', 'RT-31 padding must not hide the brand')
expect('icloud-verify.some-site.com', 'flag', 'RT-31 common brand with bait in a sub-domain')
expect('pineapple-apple-login.com', 'flag', 'RT-31 an innocent word is not a shield')
{
  const a = parseHost('one.s3.amazonaws.com').registrable, b = parseHost('two.s3.amazonaws.com').registrable, c = parseHost('x.s3.us-east-2.amazonaws.com').registrable
  if (a === b || c !== 'x.s3.us-east-2.amazonaws.com') throw new Error('RT-32: each bucket is its own site')
  if (parseHost('ec2-1-2.eu-west-2.compute.amazonaws.com').registrable !== 'ec2-1-2.eu-west-2.compute.amazonaws.com') throw new Error('RT-32: wildcard hosting rule')
}
for (const d of ['paypal-login.ewp.live', 'a.paypal-login.ewp.live', 'paypal-login.eastus.cloudapp.azure.com', 'paypal-login.qualtrics.com', 'paypal-login.onelink.me', 'paypa1.onelink.me', 'faceb00k.onelink.me', 'paypall.onelink.me', 'paypal-gifts.onelink.me', 'paypal.onelink.me', 'paypal.qualtrics.com', 'paypal.slack.com', 'metamask.zendesk.com', 'paypal.app.link', 'paypal.com.secure.slack.com']) expect(d, 'flag', 'RT-33 hosting rule must not hide the chosen label')
if (parseHost('one-abc.a.run.app').registrable === parseHost('two-abc.a.run.app').registrable) throw new Error('RT-34: two run.app services share a site')
if (parseHost('one.nyc3.digitaloceanspaces.com').registrable === parseHost('two.nyc3.digitaloceanspaces.com').registrable) throw new Error('RT-34: two Spaces share a site')
for (const d of ['faceb00k.nyc3.digitaloceanspaces.com', 'pn8india-login.com', 'gpayindia.xyz', 'gpayindia.vercel.app', 'gpay-cards.com']) expect(d, 'flag', 'RT-34/35 review findings')
for (const d of ['www.paypa1-login.ewp.live', 'a.faceb00k.ewp.live', 'a.sbi-login.ewp.live', 'pay.pal.ewp.live']) {
  expect(d, 'flag', 'RT-36 every check runs on the label a hosting * stands for')
  if (analyze(d).registrable !== d) throw new Error('RT-36: site identity must stay exact: ' + d)
  if (analyze(d, [], new Set([d])).level !== 'safe') throw new Error('RT-36: a reported page must be cleared: ' + d)
}
expect('paypal.paypal-login.ewp.live', 'dangerous', 'RT-37 the stricter of the two verdicts wins')
if (predictML('faceb00k.eastus.cloudapp.azure.com').level === 'safe') throw new Error('RT-37 (ML): both boundaries')
for (const d of ['chaserewards.com', 'chaserefund.com', 'npcilogin.com', 'g5tindia-refund.com', 'paypalmembers.com', 'twitch-login.com', 'walmart-refund.xyz', 'openai.com.account-check.xyz',
  'purchase-chaserewards.com', 'npcil-npcilogin.com', 'chaserewards.some-site.com', 'playstation-paypal.com', 'epicgames-hdfcbank.com', 'microsoftpaypal.com', 'paypalmicrosoft.com', 'steamcommunityhdfcbank.com'])
  expect(d, 'flag', 'RT-38 exemptions must not shield bait')
// Found by the real-page crawl: links on the brands' own sites.
for (const d of ['icicibank.onelink.me', 'swiggy.onelink.me', 'dropbox.slack.com', 'netflix.enterprise.slack.com', 'dropbox.gcs-web.com', 'fedex.eu.qualtrics.com', 'github.community', 'github.careers']) {
  expect(d, 'safe', 'real-page false alarm')
  if (predictML(d).level === 'dangerous') throw new Error('real-page false block (ML): ' + d)
}
for (const d of ['chaser.com.au', 'npcil.co.in', 'switch.org', 'twitchcon.net', 'santanderconsumer.it']) expect(d, 'safe', 'RT-38 ordinary or brand-owned name')
// A misspelt brand as one word of the name.
for (const d of ['g00gle-login.xyz', 'g00gle-verify.com', 'secure-paypa1-login.com', 'faacebookcom.com', 'wwwinstagram.com', 'amazon699.net', 'usps-redelivery.com']) expect(d, 'flag', 'v0.5 misspelt or glued brand')
// Ordinary words and names that only look close.
for (const d of ['pineapple.com', 'cloud.kg', 'revolutionrace.nl', 'golfbooking.net', 'purchase.org', 'telegraf.al', 'amazonialodge.com', 'capitalonetravel.com', 'xn--e1aybc.xn--p1acf']) expect(d, 'safe', 'v0.5 ordinary name')
// v0.7: false alarms on real sites
for (const d of ['netbanking.hdfc.bank.in', 'omni.axis.bank.in', 'hsbc.com.tr', 'www.ups.com.cn', 'blockchain-expo.com', 'www.ups.com.tr', 'カレー屋.jp', 'www.amazon.com.be', 'kotak811.com', 'www.bankofbaroda.com', 'easemytrip.ae', 'nlcindia.in', 'axabank.be',
  'コーヒー.com', 'スーパー.jp', 'пример.бг', 'trezor.gov.rs', 'ups.edu', 'github.intuit.com', '192.168.29.1']) expect(d, 'safe', 'v0.7 real site')
const often = [{ name: 'live', core: 'live', domain: 'live.com', category: 'Your site' }, { name: 'weather', core: 'weather', domain: 'weather.com', category: 'Your site' }]
for (const d of ['live.bbc.co.uk', 'weather.example.org', 'weather.com.cn']) if (analyze(d, often).level !== 'safe') throw new Error('v0.7: a learned everyday word must not flag ' + d)
if (analyze('northwindtraders.com.co', [{ name: 'northwindtraders', core: 'northwindtraders', domain: 'northwindtraders.com', category: 'Your site' }]).level !== 'suspicious') throw new Error('v0.7: a learned site on a bought country ending: ask, never block')
for (const [d, on] of [['live', 'login.live.com.co'], ['northwindtraders', 'northwindtraders.com.se']]) if (analyze(on, [{ name: d, core: d, domain: d + '.com', category: 'Your site' }]).level !== 'dangerous') throw new Error('v0.7: visiting the real site often must not soften ' + on)
// v0.7: fakes that used to pass
for (const d of ['outlook-login.com', '0utlook.com', 'hotmail-verify.net', 'gmail-security.com', 'office365-login.com']) expect(d, 'flag', 'v0.7 fake mail login')
for (const d of ['clinic.mail.onmicrosoft.com', 'outlook.contoso.com', 'outlook.securefirm.com', 'office365lds.sharepoint.com', 'office365login.medius.com', 'outlookindia.com', 'gmail.com', 'outlook.office365.com', 'outlook.live.com']) expect(d, 'safe', 'v0.7 real mail address')
for (const d of ['hdfc-bank-login.com', 'axis-bank-login.com', 'bank-of-america-verify.com', 'income-tax-refund.in', 'paypa1center.com', 'paytrn.com', 'login.live.com.account-check.net', 'kotakbank.com.kyc-check.net',
  'chase.com.se', 'chase.com.co', 'hdfcbank.com.co', 'paypal.com.be', 'hdfcbank-login.edu.pl', 'hdfcbank.edu.pl', 'paypal.mil.pl', 'growwithdraw.com', 'playstaton.com', 'epicgmes.com', 'cleartip.com', 'drem11.com', 'paypalーlogin.com', 'sbiーbank.com', 'カpaypalーlogin.com', 'sbi-egmail-login.com', 'sbi-purchase-login.com', 'hdfcbank-login.gov.rs', 'login.live.com.co', 'login.outlook.com.co', 'paypal.com.evil.xyz', 'github-login.xyz', 'github.login-check.com']) expect(d, 'flag', 'v0.7 fake')
for (const d of ['hdfc.bank.in.verify-kyc.top', 'www.hdfc.bank.in-verify.top', 'https://sbi.bank.in@evil.xyz/', 'rbi.gov.in.refund.xyz', 'cybercrime.gov.in.net', 'echallan.gov.in.pay-fine.top']) expect(d, 'dangerous', 'RT-48 borrowed address')
if (analyze('hdfc.bank.in.verify-kyc.top').brand?.name !== 'HDFC Bank') throw new Error('RT-48: name the bank')
for (const d of ['cybercrime.gov.in', 'www.nic.in.th', 'mybank.in', 'www.mygov.in', 'https://user@www.example.com/']) expect(d, 'safe', 'RT-48 not borrowed')
if (officialBrandOf('phonepe.biz') || analyze('phonepe.biz').signals[0].label === 'Official domain') throw new Error('RT-49: a name anyone can buy is not official')
for (const d of ['google.de', 'amazon.co.uk', 'google.co.in', 'phonepe.com']) if (!officialBrandOf(d)) throw new Error('RT-49: still official: ' + d)
{ // RT-51: one link with thousands of dots must not hold the shared worker
  const t = performance.now()
  if (analyze('a.'.repeat(20000) + 'secure-paypal.xyz').level !== 'dangerous') throw new Error('RT-51: the real end of a long name')
  analyze('a-'.repeat(120) + 'kyc.xyz')
  if (performance.now() - t > 500) throw new Error('RT-51: too slow: ' + (performance.now() - t))
  if (parseHost('192.168.29.1').registrable !== '192.168.29.1') throw new Error('RT-52: an IP address is one site')
}
console.log('red-team regressions: all OK')

// What the block screen reveals: [what it looks like>what it is].
for (const [host, want] of Object.entries({
  'paypa1.com': 'paypa[l>1].com', 'g00gle-login.com': 'g[oo>00]gle[>-login].com', 'secure-paypal.xyz': '[>secure-]paypal[.com>.xyz]',
  'xn--pypal-4ve.com': 'p[a>а]ypal.com', 'paypal.com.account-check.xyz': 'paypal.com[>.account-check.xyz]', 'rnicrosoft.com': '[m>rn]icrosoft.com',
  'gogle.com': 'g[o>]ogle.com', 'faacebook.com': 'f[>a]acebook.com', 'appleid-login.vercel.app': 'apple[.com>id-login.vercel.app]', 'www.paypal.bond': 'paypal[.com>.bond]', 'hdfc.bank.in.verify-kyc.top': 'hdfc.bank.in[>.verify-kyc.top]',
})) {
  const v = analyze(host)
  const got = segments(v.host, v.brand).map((s) => (typeof s === 'string' ? s : `[${s.m}>${s.t}]`)).join('')
  if (got !== want) throw new Error(`reveal ${host}: ${got}, expected ${want}`)
}
{ // A padded address is shortened, but its real end always stays visible.
  const v = analyze('paypal.com.' + 'secure-login-'.repeat(15) + 'x.evil-site.xyz')
  const s = segments(v.host, v.brand).map((x) => (typeof x === 'string' ? x : x.t)).join('')
  if (s.length > 45 || !s.endsWith('evil-site.xyz')) throw new Error('reveal: padding hides the real end: ' + s)
}
console.log('reveal: all OK')

// ── Links in a pasted message ──
import { linksIn } from '../src/ext/links'
for (const [text, want] of [
  ['Dear customer your SBI YONO account will be blocked today. Update KYC now http://sbi-kyc-update.xyz/login', 'http://sbi-kyc-update.xyz/login'],
  ['Dear userhttps://secure-paypal.xyz/verify.', 'https://secure-paypal.xyz/verify'],
  ['here:http://evil-shop.top/a', 'http://evil-shop.top/a'],
  ['प्रिय ग्राहक, आपका खाता बंद हो जाएगा। KYC करें:http://sbi-kyc-update.xyz/a।', 'http://sbi-kyc-update.xyz/a'],
  ['ಪ್ರಿಯ ಗ್ರಾಹಕರೇ, ಇಲ್ಲಿ ನವೀಕರಿಸಿ: sbi-kyc-update.xyz/a ಧನ್ಯವಾದ', 'sbi-kyc-update.xyz/a'],
  ['Log in at p\u0430ypal.com today', 'p\u0430ypal.com'],
  ['login at www.sbi-kyc.top.Thank you', 'www.sbi-kyc.top'],
  ['go to www.Paypa1.Com now', 'www.Paypa1.Com'], ['go to Sbi-kyc.Top now', 'Sbi-kyc.Top'],
  ['two: https://a.top/x,https://b.com/y here', 'https://a.top/x https://b.com/y'],
  ['Thank you for banking with SBI.For details visit https://sbi.bank.in/ or call 1800 1234.', 'https://sbi.bank.in/'],
  ['Rs.500.00 debited from A/c XX1234 on 25.12.26 by HDFC Bank.Not you?Call 18002586161', ''],
  ['banking with sbi.please do not share. order from amazon.track it. SBI.Click here', ''],
  ['mail me at ravi.k@gmail.com or refund@ybl', ''], ['hello there', ''], ['', ''],
  // one pasted address: exactly as it is
  ['paypal.com@evil.xyz', 'paypal.com@evil.xyz'], ['Sbi-kyc.Top', 'Sbi-kyc.Top'], ['Paypal.Com-secure.net', 'Paypal.Com-secure.net'], ['https://paypal.com@evil.xyz/', 'https://paypal.com@evil.xyz/'],
  // followed to where it goes, wrapper inside wrapper; a search is not a redirect
  ['https://www.google.com/url?q=https%3A%2F%2Fl.facebook.com%2Fl.php%3Fu%3Dhttps%253A%252F%252Fsecure-paypal.xyz%252F', 'https://secure-paypal.xyz/'],
  ['https://www.google.com/search?q=https://wikipedia.org/', 'https://www.google.com/search?q=https://wikipedia.org/'],
]) if (linksIn(text).join(' ') !== want) throw new Error(`links in '${text}': '${linksIn(text).join(' ')}', expected '${want}'`)
{
  const t = performance.now()
  linksIn('a.'.repeat(30000) + ' ' + '.a-'.repeat(20000)); linksIn('http://' + 'a'.repeat(60000) + ' b')
  if (performance.now() - t > 1000) throw new Error('links: a crafted message is slow to read: ' + (performance.now() - t))
}
for (const [t, want] of Object.entries({
  'Pay only at *https://www.hdfcbank.com* and never share an OTP': 'www.hdfcbank.com', '_https://www.irctc.co.in_': 'www.irctc.co.in', 'Shop https://www.amazon.in\u{1F449} big sale': 'www.amazon.in',
  '(www.hdfcbank.com)': 'www.hdfcbank.com', '\u201cwww.hdfcbank.com\u201d': 'www.hdfcbank.com', 'https://www.hdfcbank.com!': 'www.hdfcbank.com', 'visit sbi-kyc.xyz?id=22 now': 'sbi-kyc.xyz',
  'Your a/c is debited with Rs.500/- on 12/12/2026.': '', 'swiggy@icici': '', 'ramesh@okaxis': '', 'sbi.kyc.officer@gmail.com': '', 'paypal.com@evil.xyz': 'evil.xyz',
})) { const got = linksIn(t).map((x) => analyze(x).host).join(); if (got !== want) throw new Error(`links in '${t}': '${got}', expected '${want}'`) }
{ const t = performance.now(); linksIn('https://a.com/' + '\u{1F449}'.repeat(20000) + 'x see http://sbi-kyc.xyz/' + '!'.repeat(20000)); if (performance.now() - t > 500) throw new Error('RT-63: a row of emoji must not hold the checker: ' + (performance.now() - t)) }
console.log('links in a message: all OK')

// ── Sign-in pages: whose name is in the title? ──
import { LOCAL, brandInTitle, claimsToBe, pretends } from '../src/ext/signin'
import { judgePage, ownName, type PageFacts } from '../src/algorithms/pageModel'
for (const t of ['Online Booking | Patient sign in', 'General Ledger - Log in', 'Apple Valley School District - Parent login', 'Red Apple Orchard | Member login', 'Chase High School | Staff login',
  'Steam deck tips and tricks | Forum - Sign in', 'RBI Retail Direct | Reserve Bank of India', 'Login | Export-Import Bank of India', 'Small Industries Development Bank of India - Vendor Login',
  'Dr. Bhim Rao Ambedkar College - Student Login', 'Buy Inverter & UPS Online - Login', 'Sign in with Google | Zoho', 'Checkout - pay using Paytm', 'Discover the library - Sign in', 'Outlook', 'Outlook Web App', 'my sbi notes - sign in', 'Sign in', '']) {
  const b = brandInTitle(t)
  if (b) throw new Error(`title '${t}' is not ${b.name}`)
}
for (const [t, want] of Object.entries({
  'State Bank of India - Personal Banking': 'State Bank of India', 'Steam Community :: Sign In': 'Steam', 'DHL Parcel | Payment': 'DHL', 'USPS.com - Tracking': 'USPS', 'Apple ID | Sign in': 'Apple',
  'PhonePe | Login': 'PhonePe', 'Log in to your PayPal account': 'PayPal', 'Sign in - Google Accounts': 'Google', 'Sign in to your Microsoft account': 'Microsoft', 'HDFC Bank NetBanking': 'HDFC Bank',
  'Welcome to ICICI Bank Internet Banking': 'ICICI Bank', 'Netflix': 'Netflix', 'Log into Facebook': 'Facebook', 'Login \u2022 Instagram': 'Instagram', 'Amazon Sign-In': 'Amazon', 'Amazon.in Sign In': 'Amazon',
  'Paytm KYC Update': 'Paytm', 'SBI YONO Login': 'SBI', 'Your PayPal account is limited': 'PayPal', 'Pay\u200bPal: log in': 'PayPal', 'Sign in with PayPal': 'PayPal', 'Pay with PayPal': 'PayPal', 'UPS: Track a package': 'UPS', 'BHIM UPI - Login': 'BHIM', 'Bank of India - Internet Banking': 'Bank of India', 'Apple: Sign in': 'Apple',
})) if (brandInTitle(t)?.name !== want) throw new Error(`title '${t}': ${brandInTitle(t)?.name}, expected ${want}`)
for (const h of ['localhost', '127.0.0.1', '10.0.0.5', '192.168.1.1', '172.20.1.1', '169.254.1.1', '[::1]', '[fe80::1]', '[fd00::1]', 'printer', 'nas.local', 'router.home.arpa', 'my.nas.lan']) if (!LOCAL.test(h)) throw new Error('your own network: ' + h)
for (const h of ['10.evil-login.com', '127.evil.com', '192.168.evil.com', '172.16.evil.com', '172.32.1.1', '8.8.8.8', '[2001:db8::1]', 'localhost.evil.com', 'evil.com', 'local.evil.com']) if (LOCAL.test(h)) throw new Error('RT-57: on the internet: ' + h)
const router = [{ name: '192.168.1.1', core: '192.168.1', domain: '192.168.1.1', category: 'Your site' }]
for (const d of ['192.168.1.2', '192.168.0.1']) if (analyze(d, router).level !== 'safe') throw new Error('v0.7: a router must not make the next one look fake')
if (brandInTitle('Netflix raises prices again | Daily News - Log in', true) || brandInTitle('Netflix: Sign in', true)?.name !== 'Netflix') throw new Error('a well-known site may write about a brand, not call itself one')
console.log('sign-in pages: all OK')

// Mail names: every company has an outlook.<company>, but not with bait beside it
for (const d of ['outlook.contoso.com', 'outlook.securefirm.com', 'office365login.medius.com', 'office365lds.sharepoint.com', 'contoso.sharepoint.com', 'gmail.some-shop.com']) if (analyze(d).level !== 'safe') throw new Error('mail name, false alarm: ' + d)
for (const d of ['outlook-login.evil.xyz', 'office365.evil.xyz', 'office365-verify.some-shop.com', 'outlook-login.sharepoint.com', 'gmail-login.some-shop.com']) if (analyze(d).level === 'safe') throw new Error('RT-58 mail name with bait: ' + d)
console.log('mail names: all OK')
for (const d of ['www.sbimf.com', 'www.licmf.com', 'www.canarahsbclife.com', 'www.business.hsbc.com.kw', 'www.dtdc.com.au', 'secure.americanexpress.com.bh', 'vodafone.service-now.com', 'yahoo.uservoice.com']) if (analyze(d).level !== 'safe') throw new Error('a real company site: ' + d)
if (analyze('paypal.com.xyz').level !== 'dangerous' || analyze('hsbc.com.so').level === 'safe' || analyze('paypal.uservoice.com').level === 'safe') throw new Error('a brand with something glued on')
console.log('company sites: all OK')

// What a page passes itself off as (v0.9): on a free host the title alone is enough, if it gives no other name.
const says = (host: string, title: string, o = {}) => { const v = analyze(host), p = pretends({ host, registrable: v.registrable, title, official: false, wellKnown: v.signals[0]?.label === 'Well-known site', ...o }); return p && `${p.brand?.name ?? '-'} ${p.host}${p.always ? '' : ' if password'}` }
for (const [host, title, want] of [
  ['x.webflow.io', 'MetaMask® Login® | Getting started with MetaMask | ', 'MetaMask free'], ['x.gitbook.io', 'Trezor.io/Start® | Starting Up Your Device | Trezor® | ', 'Trezor free'],
  ['x.vercel.app', 'Meta for Business - Page Appeal | ', 'Facebook free'], ['x.github.io', 'Facebook | Your Account Has Been Locked', 'Facebook free'], ['x.weebly.com', 'Home | AT&T | ', 'AT&T free'],
  ['x.pages.dev', 'Trezor Login - Secure Access to Your Crypto Wallet | ', 'Trezor free'], ['ipfs.io', 'MetaMask Login | ', 'MetaMask free'], ['shop.craftum.io', 'PayPal | Log in', 'PayPal free'], ['docs.google.com.', 'AT&T - Google Slides | ', 'AT&T shared'],
  ['x.weebly.com', 'Outlook Web App | ', 'Outlook free'], ['docs.google.com', 'AT&T - Google Slides | Google Docs', 'AT&T shared'], ['shop.example', 'PayPal: Log in | ', 'PayPal own if password'],
  ['shop.example', 'Meta Business Help Center | ', 'Facebook own if password'], ['files.r2.dev', 'Document | ', '- free if password'],
  // Honest pages that only mention a brand, or are someone's own work
  ['tips.blogspot.com', 'How to recover your WhatsApp account | Tips for Mum', 'WhatsApp own if password'], ['films.github.io', 'Netflix | My film blog | ', 'Netflix own if password'], ['someone.vercel.app', 'My portfolio | ', null],
  ['docs-xyz.gitbook.io', 'Connect a MetaMask wallet | XYZ Docs', 'MetaMask own if password'], ['docs.google.com', 'Budget 2026 - Google Sheets | Google Docs', null], ['docs.google.com', 'Why we left Netflix - Google Docs | Google Docs', null],
  ['shop.example', 'Microsoft Word - Terms.doc | ', null], ['webmail.college.example', 'Outlook | ', null], ['192.168.1.1', 'PayPal: Log in | ', null],
] as [string, string, string | null][]) if (says(host, title) !== want) throw new Error(`pretends(${host}, '${title}') = ${says(host, title)}, expected ${want}`)
if (says('x.sharepoint.com', 'OneDrive | ')?.includes('free') || says('facebook.github.io', 'Facebook | ', { official: true }) || says('popular.github.io', 'Telegram | ', { registrable: 'popular.github.io', wellKnown: true })?.includes('free')) throw new Error('a company at its own address, or a much visited site')
{ const t = performance.now(); says('x.webflow.io', '®'.repeat(500)); says('x.webflow.io', 'meta '.repeat(100)); if (performance.now() - t > 200) throw new Error('a title built to be slow') }
console.log('what a page pretends to be: all OK')

// Everyday words that are not a brand (v0.10): student projects on free hosts, mostly.
for (const d of ['food-delivery-app.vercel.app', 'food-delivery-login.vercel.app', 'movie-ticket-booking-app.vercel.app', 'hotel-booking.netlify.app', 'twiggy-app.vercel.app', 'interact-app.vercel.app', 'gifthub.in', 'helped-india.com', 'qpay.mn', 'airbnb.tech', 'smallcloud.com', 'smartpark-ai-3ty.pages.dev', 'shoper-frontend.vercel.app', 'securityfederalbank.com', 'my-name-github-io-75n7.vercel.app', 'openair-project.github.io'])
  if (analyze(d).level !== 'safe') throw new Error(`v0.10: ${d} is no fake of ${analyze(d).brand?.name}`)
for (const [d, b] of Object.entries({ 'gooqle-maps-locatien.com': 'Google', 'shopee-sale.xyz': 'Shopee', 'federalbank-kyc.com': 'Federal Bank', 'openai-login.vercel.app': 'OpenAI', 'github-login.vercel.app': 'GitHub', 'teamsmlcrosoft.com': 'Microsoft', 'coyprightrules-lnstagram.com': 'Instagram', 'delhivery-tracking.xyz': 'Delhivery', 'dehlivery-track.xyz': 'Delhivery', 'booking-confirm.vercel.app': 'Booking.com', 'ledger-learn.pages.dev': 'Ledger' }))
  if (analyze(d).level === 'safe' || analyze(d).brand?.name !== b) throw new Error(`v0.10: ${d} must be flagged as ${b}`)
console.log('everyday words: all OK')

// The page checker (v0.10)
for (const [t, sld, want] of [['aytm | Agile consumer insights', 'aytm', true], ['ID Cards for Children – Santa Rosa County Tax Collector', 'srctc', true], ['Focus Gaming News | Latest', 'focusgn', true], ['United States Practical Shooting Association', 'uspsa', true], ['PayPal: log in', 'paypa1', false], ['Log in', 'aytm', false], ['Instagram', 'instamgram', false]] as const)
  if (ownName(t, sld) !== want) throw new Error(`ownName(${t}, ${sld})`)
const page = (host: string, title: string, o: Partial<PageFacts> = {}): PageFacts => ({ host, port: '', title, site: '', text: '', gen: '', icon: '', heads: [], buttons: [], fields: [], alts: [], acts: [], links: 0, dead: 0, frames: 0, pw: 0, pwHidden: 0, secret: 0, hosts: {}, ...o })
const judged = (f: PageFacts) => judgePage(f, analyze(f.host))
const form = { fields: ['email email Enter your email', 'password password Enter your password'], pw: 1, secret: 1, buttons: ['Login'], acts: [''], links: 6, icon: '/favicon.ico' }
for (const f of [page('taskflow.vercel.app', 'TaskFlow | Login', { ...form, heads: ['Welcome back'], text: 'TaskFlow Welcome back Log in to manage your tasks Email Password Login Sign up' }),
  page('greenvalleycollege.in', 'Student Login | Green Valley College', { ...form, heads: ['Student Login'], text: 'Green Valley College of Engineering Admissions Departments Library Student Login USN Password Login' })])
  if (judged(f).fake) throw new Error(`page checker: ${f.host} is an ordinary page`)
if (!judged(page('help-review-9921.click', 'Business Help Center | Privacy Policy', { heads: ['Privacy Center'], fields: ['text full_name Full name', 'email email Business email address', 'tel phone Phone number'], buttons: ['Submit'], text: 'We have scheduled the removal of your page. Your account has been restricted because it goes against our Community Standards. Submit an appeal within 24 hours or your account will be permanently disabled.' })).fake) throw new Error('page checker: a fake help centre')
const aytm = page('aytm.com', 'aytm | Agile consumer insights for curious minds', { heads: ['Market research made easy'], text: 'Solutions Products Pricing Resources Customers', links: 20 })
if (!judged(aytm).honest || judged({ ...aytm, title: 'Paytm | Log in' }).honest || judged({ ...aytm, title: 'aytm.com - aytm Resources and Information' }).honest || judged({ ...aytm, alts: ['Paytm'] }).honest) throw new Error('page checker: honest site with a similar name')
// RT-72: a title made of one letter must not freeze the checker that every tab shares.
const started = performance.now()
ownName(Array(30).fill('a'.repeat(60)).join(' '), 'a'.repeat(62) + 'b')
judged(page('a'.repeat(62) + 'b.com', Array(60).fill('aaaaaaaa').join(' '), { text: 'a\u0430'.repeat(750) }))
if (performance.now() - started > 1000) throw new Error('page checker: a title must not freeze it')
// RT-74: an article about a bank is excused; one that shows the bank's own logo is not.
const article = page('dailynews.in', 'HDFC Bank raises fees | Daily News', { text: 'Daily News Business Sports Politics Weather. The bank said on Monday that charges for cash withdrawals will go up from April, our reporter writes. Subscribe to our newsletter. Read more stories', links: 80, icon: '/favicon.ico', fields: ['password Password'], pw: 1, secret: 1 })
const may = (f: PageFacts) => judged(f).ordinary && !judged(f).shows.includes('HDFC Bank')
if (!may(article) || !may({ ...article, alts: ['Facebook', 'YouTube'] }) || may({ ...article, alts: ['HDFC Bank logo'] }) || may({ ...article, hosts: { img: { 'www.hdfcbank.com': 1 } } }) || may({ ...article, heads: ['HDFC Bank NetBanking'] })) throw new Error('page checker: what may be excused')
if (claimsToBe('Welcome to HDFC Bank NetBanking')?.name !== 'HDFC Bank') throw new Error('netbanking is no other name')
console.log('page checker: all OK')
