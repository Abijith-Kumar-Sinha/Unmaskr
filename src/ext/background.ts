/// <reference types="chrome" />
import { analyze, officialBrandOf, oauthRedirectTarget, parseHost, type Level } from '../algorithms/scoring'
import { predictML } from '../algorithms/mlScore'
import { BRANDS } from '../data/brands'
import { setPopularList } from '../algorithms/popular'
import { LETTERS } from './letters'
import { getTrustedBrands, recordVisit, bumpScanned, recordBlock, getEnabled, getAllow, ENABLED_KEY } from './storage'

const BADGE: Record<Level, { text: string; color: string }> = {
  safe: { text: '', color: '#4c8dff' },
  suspicious: { text: '!', color: '#f0b429' },
  dangerous: { text: '✕', color: '#ff4d6d' },
}

// Tabs currently showing a block overlay. While a tab is in here, a routine
// re-scan (e.g. the demo hook blocks on example.com, whose own domain is safe)
// must not paint over the red block badge. Cleared when the tab loads afresh.
const blockedTabs = new Set<number>()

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

async function checkTab(tabId: number, url: string | undefined, count: boolean) {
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
  const v = analyze(host, trusted, new Set(await getAllow()))

  const b = BADGE[v.level]
  // Don't downgrade a tab that's actively showing a block screen (the overlay's
  // red badge is authoritative) unless this scan is itself dangerous.
  if (!(blockedTabs.has(tabId) && v.level !== 'dangerous')) {
    chrome.action.setBadgeText({ tabId, text: b.text }).catch(() => {})
    chrome.action.setBadgeBackgroundColor({ tabId, color: b.color }).catch(() => {})
  }

  if (count) {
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
  if (info.status === 'loading') blockedTabs.delete(tabId)
  if (info.status === 'complete') checkTab(tabId, tab.url, true)
  else if (info.url) checkTab(tabId, info.url, false)
})

chrome.tabs.onRemoved.addListener((tabId) => blockedTabs.delete(tabId))

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  try {
    const tab = await chrome.tabs.get(tabId)
    checkTab(tabId, tab.url, false)
  } catch {
    /* tab gone */
  }
})

chrome.runtime.onInstalled.addListener(() => {
  chrome.action.setBadgeTextColor?.({ color: '#0a0b12' }).catch(() => {})
})

// The content script reports each block screen it shows → count it + record it.
// (Only the extension's own contexts can reach this; web pages cannot. We still
// validate + clamp the payload as defense-in-depth.)
chrome.runtime.onMessage.addListener((msg, sender) => {
  // A page-level warning (fake login, BitB window, …) → amber badge, unless the
  // tab is already showing a block screen.
  if (msg?.type === 'pg-warn') {
    const tabId = sender.tab?.id
    if (tabId != null && !blockedTabs.has(tabId)) {
      chrome.action.setBadgeText({ tabId, text: BADGE.suspicious.text }).catch(() => {})
      chrome.action.setBadgeBackgroundColor({ tabId, color: BADGE.suspicious.color }).catch(() => {})
    }
    return
  }
  if (msg?.type !== 'pg-block') return
  const host = typeof msg.host === 'string' ? msg.host.slice(0, 253) : ''
  if (!host) return
  const brand = typeof msg.brand === 'string' ? msg.brand.slice(0, 60) : 'a brand'
  const score = Number.isFinite(msg.score) ? Math.max(0, Math.min(100, msg.score)) : 0
  recordBlock({ host, brand, score, ts: Date.now() })
  // Turn the toolbar badge red on the tab that showed the block (so the badge
  // signal matches the overlay, including the demo test hook).
  const tabId = sender.tab?.id
  if (tabId != null) {
    blockedTabs.add(tabId)
    chrome.action.setBadgeText({ tabId, text: BADGE.dangerous.text }).catch(() => {})
    chrome.action.setBadgeBackgroundColor({ tabId, color: BADGE.dangerous.color }).catch(() => {})
  }
})

// Re-evaluate the active tab's badge immediately when the switch is toggled.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes[ENABLED_KEY]) return
  chrome.tabs
    .query({ active: true, currentWindow: true })
    .then(([tab]) => {
      if (tab?.id != null) checkTab(tab.id, tab.url, false)
    })
    .catch(() => {})
})

// "Go to the real PayPal" on a warning. Only ever opens a protected brand's own
// address or a site you visit often, and only in the tab that asked.
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg?.type !== 'pg-open' || sender.id !== chrome.runtime.id || sender.tab?.id == null || typeof msg.host !== 'string') return
  const tabId = sender.tab.id
  const host = msg.host as string
  context().then(({ trusted }) => {
    if (BRANDS.some((b) => b.domain === host) || trusted.some((b) => b.domain === host)) return chrome.tabs.update(tabId, { url: `https://${host}/` })
  }).catch(() => {})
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
  else if (changes['pg_visits']) ctxStale = true // learned sites may have changed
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
    case 'allowed': return ctx.allow.has(parseHost(input).registrable)
    case 'ml': res = predictML(input); break
    case 'letters': return LETTERS // the block screen's drawn letters
    default: return null
  }
  if (verdicts.size >= MAX_CACHED) verdicts.delete(verdicts.keys().next().value as string) // drop oldest
  verdicts.set(key, res)
  return res
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type !== 'pg-engine' || sender.id !== chrome.runtime.id || !Array.isArray(msg.items)) return
  const items = (msg.items as { op?: unknown; input?: unknown }[]).slice(0, 500)
  Promise.all(items.map((it) => answer(it?.op, it?.input))).then(sendResponse, () => sendResponse([]))
  return true // answer asynchronously
})
