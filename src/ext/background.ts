/// <reference types="chrome" />
import { analyze, officialBrandOf, oauthRedirectTarget, onVerifiedRegistry, parseHost, type Level } from '../algorithms/scoring'
import { predictML } from '../algorithms/mlScore'
import { BRANDS } from '../data/brands'
import { setPopularList } from '../algorithms/popular'
import { judgePage, plain } from '../algorithms/pageModel'
import { LETTERS } from './letters'
import { linksIn } from './links'
import { getTrustedBrands, recordVisit, bumpScanned, recordBlock, getEnabled, getAllow, getLearn, setLearn, ENABLED_KEY, LEARN_KEY } from './storage'

declare const __PG_DEMO__: boolean

const BADGE: Record<Level, { text: string; color: string }> = {
  safe: { text: '', color: '#4c8dff' },
  suspicious: { text: '!', color: '#f0b429' },
  dangerous: { text: '✕', color: '#ff4d6d' },
}

// Tabs currently showing a block overlay. While a tab is in here, a routine
// re-scan (e.g. the demo hook blocks on example.com, whose own domain is safe)
// must not paint over the red block badge. Cleared when the tab loads afresh.
const blockedTabs = new Set<number>()
const warnedTabs = new Set<number>() // showing the yellow bar

// The popular-sites list ships as a file, not inside this script (a 1.3 MB literal
// made the browser slow to start the worker). Every verdict waits for it; if it
// cannot be read the popularity gate is simply off, which only adds warnings.
const popularReady = fetch(chrome.runtime.getURL('popular.txt'))
  .then((r) => r.text())
  .then(setPopularList)
  .catch(() => {})

function hostFromUrl(url: string): string | null {
  try {
    let u = new URL(url)
    // blob:https://evil.xyz/uuid — judge the site that generated the page.
    if (u.protocol === 'blob:' && u.origin !== 'null') u = new URL(u.origin)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
    return u.hostname
  } catch {
    return null
  }
}

// ── Leaving a dangerous page ─────────────────────────────────────────────
// A warning drawn inside a page can always be covered by that page (a dialog opened
// later, a replaced document, a page that never finishes loading). So the tab is sent
// to our own page instead (RT-50). What must outlive this worker's naps is kept in
// chrome.storage.session, which the browser empties when it closes.
const tabKey = (tabId: number) => 'tab:' + tabId
const fineKey = (tabId: number) => 'fine:' + tabId
const onceKey = (tabId: number, host: string) => `once:${tabId}|${parseHost(host).registrable || host}`
const session = async <T,>(key: string) => (await chrome.storage.session.get(key))[key] as T | undefined

let turn: Promise<unknown> = Promise.resolve()
const oneAtATime = <T,>(f: () => Promise<T>): Promise<T> => {
  const p = turn.then(f, f)
  turn = p.catch(() => {})
  return p
}

type Left = 'left' | 'allowed' | 'draw' // 'draw': we can't move this tab, so warn inside the page
const leave = (tabId: number, url: string, host: string, brand: string, score: number, o: { secrets?: boolean; hiding?: boolean } = {}) => oneAtATime(async (): Promise<Left> => {
  if (!(await getEnabled()) || (await session(onceKey(tabId, host)))) return 'allowed'
  let tab = await chrome.tabs.get(tabId)
  // Our pages can't open in a private window, and nothing about one is ever written down.
  if (tab.incognito) return 'draw'
  const last = await session<{ url: string; at: 'leaving' | 'hid'; t: number; back?: string }>(tabKey(tabId))
  const bounced = last?.back === url && Date.now() - last.t < 10_000 // 'Go back' led to a page that sent the tab here again
  if (last?.url === url) {
    const ago = Date.now() - last.t
    if (last.at === 'leaving' && ago < 3000) return 'left' // the same page, reported twice
    if (last.at === 'hid' && ago < 2500) { // the browser's Back button, pressed on our page: go one further
      try {
        await chrome.tabs.goBack(tabId)
        return 'left'
      } catch {
        /* nothing before it */
      }
    }
  }
  // The page may have moved on by itself. A pending address is only trusted once it has
  // arrived, or a page could hold us off by forever starting to load a safe site.
  for (let i = 0; i < 3 && tab.pendingUrl && hostFromUrl(tab.pendingUrl) !== hostFromUrl(url); i++) {
    await new Promise((done) => setTimeout(done, 300))
    tab = await chrome.tabs.get(tabId)
  }
  if (tab.url && hostFromUrl(tab.url) !== hostFromUrl(url)) return 'allowed'
  await chrome.storage.session.set({ [tabKey(tabId)]: { url, host, at: 'leaving', t: Date.now() } }) // host: for the popup
  const q = new URLSearchParams({ u: url.slice(0, 8000) })
  if (__PG_DEMO__ && parseHost(host).host !== parseHost(hostFromUrl(url) ?? '').host) q.set('h', host) // the demo hook
  if (o.secrets) q.set('s', '1')
  if (o.hiding) q.set('c', '1')
  if (bounced) q.set('b', '1')
  const go = () => chrome.tabs.update(tabId, { url: chrome.runtime.getURL('blocked.html') + '#' + q })
  try {
    await go().catch(go)
  } catch {
    return 'draw'
  }
  showBlocked(tabId)
  await recordBlock({ host, brand, score, ts: Date.now() })
  return 'left'
})

function showBlocked(tabId: number) {
  blockedTabs.add(tabId)
  chrome.action.setBadgeText({ tabId, text: BADGE.dangerous.text }).catch(() => {})
  chrome.action.setBadgeBackgroundColor({ tabId, color: BADGE.dangerous.color }).catch(() => {})
}

async function checkTab(tabId: number, url: string | undefined, count: boolean, incognito = false) {
  if (!url) return
  // Master switch: when paused, clear the badge and do nothing else.
  if (!(await getEnabled())) {
    chrome.action.setBadgeText({ tabId, text: '' }).catch(() => {})
    return
  }
  const host = hostFromUrl(url)
  if (!host) {
    chrome.action.setBadgeText({ tabId, text: '' }).catch(() => {})
    return
  }

  await popularReady
  const trusted = await getTrustedBrands()
  // Pass the allowlist too, so the badge agrees with the page (RT-10: a
  // reported-safe site used to keep a red ✕ badge while the page showed nothing).
  const allow = new Set(await getAllow())
  const v = analyze(host, trusted, allow)

  const b = BADGE[v.level]
  // Don't downgrade a tab that's actively showing a block screen (the overlay's
  // red badge is authoritative) unless this scan is itself dangerous.
  // Nor clear a page's own warning ('!'): a badge lasts only until the tab moves, so it is about this page.
  // A real site that only resembles a brand's: the page has been read (content.ts).
  if (v.level === 'suspicious' && (await session(fineKey(tabId))) === host) return
  const keep = v.level === 'safe' && !allow.has(v.registrable) && ((await chrome.action.getBadgeText({ tabId }).catch(() => '')) === BADGE.suspicious.text || warnedTabs.has(tabId))
  if (!keep && !(blockedTabs.has(tabId) && v.level !== 'dangerous')) {
    chrome.action.setBadgeText({ tabId, text: b.text }).catch(() => {})
    chrome.action.setBadgeBackgroundColor({ tabId, color: b.color }).catch(() => {})
  }

  if (v.level === 'dangerous') void leave(tabId, url, v.host, v.brand?.name ?? 'a brand', v.score).catch(() => {})

  if (count && !incognito) {
    // Count every page scanned. "Threats blocked" is counted separately, when
    // the content script actually shows a block screen (see onMessage below).
    await bumpScanned(false)
    if (v.level === 'safe') {
      const registrable = v.sld + (v.tld ? '.' + v.tld : '')
      await recordVisit(registrable, v.sld)
    }
  }
}

chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  // A fresh load starting clears any prior block state for this tab.
  if (info.status === 'loading') { blockedTabs.delete(tabId); warnedTabs.delete(tabId) }
  if (info.status === 'complete') checkTab(tabId, tab.url, true, tab.incognito)
  else if (info.status === 'loading' || info.url) checkTab(tabId, info.url ?? tab.url, false, tab.incognito)
})

chrome.tabs.onRemoved.addListener((tabId) => {
  blockedTabs.delete(tabId)
  chrome.storage.session.get(null).then((all) => chrome.storage.session.remove(Object.keys(all).filter((k) => k === tabKey(tabId) || k === fineKey(tabId) || k.startsWith(`once:${tabId}|`)))).catch(() => {})
})

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  try {
    const tab = await chrome.tabs.get(tabId)
    checkTab(tabId, tab.url, false)
  } catch {
    /* tab gone */
  }
})

chrome.runtime.onInstalled.addListener(() => {
  // Versions before 0.8 learned without asking: drop that list unless it was asked for.
  void getLearn().then((on) => { if (!on) return setLearn(false) }).catch(() => {})
  chrome.action.setBadgeTextColor?.({ color: '#0a0b12' }).catch(() => {})
})

// A page-level warning (fake login, BitB window, …) → amber badge, unless the
// tab is already showing a block screen.
chrome.runtime.onMessage.addListener((msg, sender) => {
  const tabId = sender.tab?.id
  if (msg?.type !== 'pg-warn' || tabId == null || blockedTabs.has(tabId)) return
  warnedTabs.add(tabId)
  chrome.action.setBadgeText({ tabId, text: BADGE.suspicious.text }).catch(() => {})
  chrome.action.setBadgeBackgroundColor({ tabId, color: BADGE.suspicious.color }).catch(() => {})
})

// The address looked suspicious, but the page is an honest site of its own: no badge.
chrome.runtime.onMessage.addListener((msg, sender) => {
  const tabId = sender.tab?.id, host = hostFromUrl(sender.url ?? '')
  if (msg?.type !== 'pg-fine' || sender.id !== chrome.runtime.id || tabId == null || !host) return
  if (!sender.tab?.incognito) void chrome.storage.session.set({ [fineKey(tabId)]: host })
  chrome.action.setBadgeText({ tabId, text: '' }).catch(() => {})
})

// The content script asks to leave a page: its address is dangerous, or it is
// suspicious and asks for a password, or it keeps covering our warning. (Only the
// extension's own scripts can reach this; web pages cannot. The verdict is still
// worked out again here.)
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const tabId = sender.tab?.id
  if (msg?.type !== 'pg-block' || sender.id !== chrome.runtime.id || tabId == null || typeof msg.host !== 'string') return
  // A page the browser loads ahead of time, that nobody has opened yet.
  if ((sender as { documentLifecycle?: string }).documentLifecycle === 'prerender') return
  const host = msg.host.slice(0, 253) as string
  void (async () => {
    const v = (await answer('analyze', host)) as ReturnType<typeof analyze>
    const o = { secrets: msg.secrets === true, hiding: msg.hiding === true }
    if (!(v.level === 'dangerous' || o.hiding || (v.level === 'suspicious' && o.secrets))) return 'allowed'
    const r = await leave(tabId, sender.url ?? '', host, v.brand?.name ?? 'a brand', v.score, o)
    if (r === 'draw') showBlocked(tabId)
    return r
  })().then(sendResponse, () => sendResponse('draw'))
  return true
})

// The warning drawn inside a page can't open our help page itself.
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg?.type === 'pg-help' && sender.id === chrome.runtime.id) chrome.tabs.create({ url: chrome.runtime.getURL('help.html') }).catch(() => {})
})

// The person used the page that 'Go back' led to, so the next one was their own choice: not a bounce.
chrome.runtime.onMessage.addListener((msg, sender) => {
  const id = sender.tab?.id
  if (msg?.type !== 'pg-used' || sender.id !== chrome.runtime.id || id == null) return
  void oneAtATime(async () => {
    const last = await session<{ back?: string }>(tabKey(id))
    if (last?.back) await chrome.storage.session.set({ [tabKey(id)]: { ...last, back: '' } })
  })
})

// Messages from our own warning page (blocked.ts).
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const tab = sender.tab
  if (sender.id !== chrome.runtime.id || tab?.id == null || !sender.url?.startsWith(chrome.runtime.getURL('blocked.html'))) return
  const tabId = tab.id
  if (msg?.type === 'pg-anyway' && typeof msg.host === 'string') {
    // For this tab and this site only.
    void chrome.storage.session.set({ [onceKey(tabId, msg.host)]: true }).then(() => sendResponse(true), () => sendResponse(false))
    return true
  }
  if (msg?.type === 'pg-shown') { // moving the tab cleared its badge
    showBlocked(tabId)
    void oneAtATime(() => chrome.storage.session.set({ [tabKey(tabId)]: { url: msg.url, host: msg.host, at: 'leaving', t: Date.now() } }))
  }
  if (msg?.type === 'pg-hid') void oneAtATime(() => chrome.storage.session.set({ [tabKey(tabId)]: { url: msg.url, back: msg.back, at: 'hid', t: Date.now() } }))
  // 'Go back' with nothing to go back to: a link that opened its own tab.
  if (msg?.type === 'pg-leave') void (tab.openerTabId != null ? chrome.tabs.remove(tabId) : chrome.tabs.update(tabId, { url: 'chrome://newtab/' })).catch(() => {})
})

// Re-evaluate the active tab's badge immediately when the switch is toggled.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !(changes[ENABLED_KEY] || changes['pg_allow'])) return
  chrome.tabs
    .query({ active: true, currentWindow: true })
    .then(([tab]) => {
      if (tab?.id != null) checkTab(tab.id, tab.url, false)
    })
    .catch(() => {})
})

// "Go to the real PayPal" on a warning. Only ever opens the address of a brand on
// our own list (never a learned site), and only in the tab that asked.
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg?.type !== 'pg-open' || sender.id !== chrome.runtime.id || sender.tab?.id == null || typeof msg.host !== 'string') return
  const b = BRANDS.find((x) => x.domain === msg.host)
  if (b) chrome.tabs.update(sender.tab.id, { url: `https://${b.home ?? b.domain}/` }).catch(() => {})
})

// ── Engine RPC for content scripts ───────────────────────────────────────
// The detection engine (confusables table, Public Suffix List, popularity
// filter) is loaded once here instead of into every tab. Content scripts send a
// batch of questions; only the extension's own scripts can reach this listener,
// but every item is still validated and capped.
let engineCtx: { trusted: Awaited<ReturnType<typeof getTrustedBrands>>; allow: Set<string> } | null = null
// Shared verdict cache: every tab links to the same popular hosts, so each is analysed
// once, not once per tab and per rescan. It is cleared only when something that can
// change a verdict changes: the reported-safe list or the set of learned sites. (Visit
// counts and stats are written on every page load and must not wipe it.)
const verdicts = new Map<string, unknown>()
const MAX_CACHED = 5000
let trustedKey = ''
let ctxStale = true
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return
  if (changes['pg_allow']) { engineCtx = null; verdicts.clear() }
  else if (changes['pg_visits'] || changes[LEARN_KEY]) ctxStale = true // learned sites may have changed
})
async function context() {
  await popularReady
  if (!engineCtx || ctxStale) {
    ctxStale = false
    const trusted = await getTrustedBrands()
    const key = trusted.map((b) => b.domain).sort().join(',')
    if (key !== trustedKey) { trustedKey = key; verdicts.clear() }
    engineCtx = { trusted, allow: engineCtx?.allow ?? new Set(await getAllow()) }
  }
  return engineCtx
}

// An input too long to analyse fails CLOSED (suspicious), never open: otherwise
// padding a link or an OAuth URL past the cap would switch the check off.
const MAX_INPUT = 65536
const TOO_LONG = 'pg:too-long'
function tooLongVerdict(input: string) {
  return {
    input: input.slice(0, 200), host: '(an extremely long address)', registrable: '', sld: '', tld: '', skeleton: '',
    level: 'suspicious', score: 50, brand: null, similarity: 0, distance: 0, trace: [], homoglyphs: [], ops: 0,
    signals: [{ label: 'Address too long to check', detail: 'This address is padded to an unusual length, a trick used to slip past scanners.', weight: 0.5 }],
  }
}

async function answer(op: unknown, input: unknown): Promise<unknown> {
  if (typeof input !== 'string') return null
  if (input.length > MAX_INPUT) return op === 'analyze' ? tooLongVerdict(input) : op === 'oauth' ? TOO_LONG : null
  const ctx = await context()
  const key = op + '|' + input
  if (verdicts.has(key)) return verdicts.get(key)
  let res: unknown
  switch (op) {
    case 'analyze': res = analyze(input, ctx.trusted, ctx.allow); break
    case 'official': res = officialBrandOf(input)?.name ?? null; break
    case 'oauth': return oauthRedirectTarget(input) // page URLs: not worth caching
    case 'allowed': return ctx.allow.has(parseHost(input).registrable) || onVerifiedRegistry(input)
    case 'ml': res = predictML(input); break
    case 'plain': return plain(input) // look-alike letters in a page's title
    case 'page': { // a page's own words, judged here and never kept
      const f = JSON.parse(input)
      return judgePage(f, analyze(f.host, ctx.trusted, ctx.allow))
    }
    case 'links': return linksIn(input) // a pasted message, never kept
    case 'letters': return LETTERS // the block screen's drawn letters
    default: return null
  }
  if (verdicts.size >= MAX_CACHED) verdicts.delete(verdicts.keys().next().value as string) // drop oldest
  verdicts.set(key, res)
  return res
}

// Tabs take turns of a few milliseconds, with a pause after each. Otherwise a page full of
// slow links held up the warning about a fake in another tab for up to 19 s (RT-65).
let queue: Promise<unknown> = Promise.resolve()
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type !== 'pg-engine' || sender.id !== chrome.runtime.id || !Array.isArray(msg.items)) return
  const items = (msg.items as { op?: unknown; input?: unknown }[]).slice(0, 500)
  const out: unknown[] = []
  const slice = async () => {
    const t = performance.now()
    while (out.length < items.length && performance.now() - t < 8) out.push(await answer(items[out.length]?.op, items[out.length]?.input))
  }
  void (async () => {
    while (out.length < items.length) {
      const mine = queue.then(slice)
      queue = mine.catch(() => {}).then(() => new Promise((done) => setTimeout(done, 4)))
      await mine
    }
    return out
  })().then(sendResponse, () => sendResponse([]))
  return true // answer asynchronously
})
