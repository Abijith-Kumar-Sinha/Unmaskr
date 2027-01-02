/// <reference types="chrome" />
// The detection engine lives in the background service worker (one copy for the
// whole browser); this script only asks it questions, so each tab stays light.
import type { Verdict } from '../algorithms/scoring'
import type { PageAnswer, PageFacts } from '../algorithms/pageModel'
import { BRANDS, type Brand } from '../data/brands'
import { ANYONE, SHORTENERS, unwrap } from './links'
import { FREE, LOCAL, pretends, type Pretence } from './signin'
import { STAGE_CSS, animate, arrow, blockWords, draw, el, learned, segments, spring, unmask, type Letters } from './unmask'

// Build-time flag, replaced by esbuild `define`. `true` in dev/demo builds,
// `false` in the published store build (`build:ext:store`) so the demo hook below
// is dead-code-eliminated out of the shipped bundle.
declare const __PG_DEMO__: boolean

// Layers of protection on every page:
//  1. The page's own domain is a dangerous lookalike    -> the tab leaves for our own
//     full-page warning (blocked.ts); where that can't open, a block screen in the page.
//  2. It is suspicious                                  -> a top warning bar;
//     suspicious AND asking for a password/OTP          -> as 1.
//  3. Page-level tricks the domain can't reveal (red-team pass):
//     a login that names a brand it isn't, a fake browser window (BitB), a
//     login built in a blob: URL, an embedded lookalike frame -> warning bar.
//  4. Any dangerous/suspicious LINK on the page, or a link whose text shows a
//     brand's address but goes elsewhere -> flagged inline before you click.

const cache = new Map<string, unknown>()
let pageVerdict: Verdict | null = null
let pageWarned = false
let stopped = false // left, or let through by the visitor: don't stop it twice

// Timers a page can't cancel: setTimeout ids are shared with the page's own scripts, so
// a page could clear ours. These are not.
declare const scheduler: { postTask(f: () => void, o: { delay: number }): Promise<unknown> }
const later = (ms: number, f: () => void) => { scheduler.postTask(f, { delay: ms }).catch(() => {}) }

// A page can hide what a <form> says about itself behind its own fields (<input
// name="parentElement">), so anything that may be a form is asked through the prototype (RT-66).
const parentOf = Object.getOwnPropertyDescriptor(Node.prototype, 'parentElement')!.get as (this: Node) => HTMLElement | null
const { closest, querySelectorAll, getAttribute, checkVisibility } = Element.prototype
const within = (t: EventTarget | null, what: string): boolean => {
  try {
    return !!closest.call(t as Element, what)
  } catch {
    return false // the window or the document, not an element
  }
}

// ── Engine RPC (background.ts answers 'pg-engine') ──────────────────────
// Chrome puts the worker to sleep after 30 s and wakes it at its lowest priority. On some computers
// it then waits a minute for its turn, with no warning meanwhile. A frame of ours on a visible page
// lifts that priority, as opening the popup does. It is empty, unseen, and gone with the answer.
async function call(msg: object): Promise<unknown> {
  const host = document.createElement('div')
  let done = false
  later(500, () => {
    if (done) return
    const frame = document.createElement('iframe')
    frame.src = chrome.runtime.getURL('wake.html')
    frame.tabIndex = -1
    host.ariaHidden = 'true'
    host.style.cssText = 'all:initial;position:fixed;left:0;top:0;width:1px;height:1px;opacity:.01;pointer-events:none'
    frame.style.cssText = 'width:1px;height:1px;border:0'
    host.attachShadow({ mode: 'closed' }).append(frame)
    document.documentElement?.append(host)
  })
  try {
    return await chrome.runtime.sendMessage(msg)
  } finally {
    done = true
    host.remove()
  }
}
// Better still, don't let it fall asleep while a page is on screen: any message starts its 30 s again.
function awake() {
  try {
    if (document.visibilityState === 'visible') chrome.runtime.sendMessage({ type: 'pg-awake' }).catch(() => {})
    later(20_000, awake)
  } catch {
    /* the extension was just updated: this copy of the script is done */
  }
}
if (window.top === window.self) {
  later(20_000, awake)
  // Back from another tab or app: it may have slept meanwhile, so wake it before it is needed.
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void call({ type: 'pg-awake' }).catch(() => {}) })
}

type Op = 'page' | 'plain' | 'analyze' | 'official' | 'oauth' | 'allowed' | 'letters'
interface Req { op: Op; input: string }
async function ask(reqs: Req[]): Promise<unknown[]> {
  const key = (r: Req) => r.op + '|' + r.input
  const missing = [...new Map(reqs.filter((r) => !cache.has(key(r))).map((r) => [key(r), r])).values()]
  for (let i = 0; i < missing.length; i += 400) {
    const batch = missing.slice(i, i + 400)
    let res: unknown[] = []
    try {
      res = ((await call({ type: 'pg-engine', items: batch })) as unknown[] | undefined) ?? []
    } catch {
      /* worker restarting / extension reloaded: answer as unknown */
    }
    batch.forEach((r, j) => { if (j < res.length) cache.set(key(r), res[j]) })
  }
  return reqs.map((r) => cache.get(key(r)) ?? null)
}
const check = async (input: string) => ((await ask([{ op: 'analyze', input }]))[0] as Verdict | null)
// The official brand (by name) a host belongs to, or null.
const official = async (host: string) => ((await ask([{ op: 'official', input: host }]))[0] as string | null)

// The big letters are drawn shapes kept in the background worker, so tabs that
// never show a warning don't carry them. If they don't come at once, the system
// font is used: a warning must never wait.
const letters = () => Promise.race([
  ask([{ op: 'letters', input: '' }]).then((r) => r[0] as Letters | null),
  new Promise<null>((done) => later(400, () => done(null))),
])

// Go to the brand's real site. The background does it: a hostile page can cancel
// a navigation started inside the page (Navigation API), but not this one.
const openReal = (b: Brand) => { chrome.runtime.sendMessage({ type: 'pg-open', host: b.domain }).catch(() => {}) }

// The page's real host. A blob: page (blob:https://evil.xyz/uuid) has no
// hostname of its own — its origin carries the site that generated it.
function pageHost(): string {
  if (location.hostname) return location.hostname.replace(/\.$/, '') // 'x.com.' is x.com
  try {
    return location.protocol === 'blob:' ? new URL(location.origin).hostname : ''
  } catch {
    return ''
  }
}

// ── Keeping a warning on screen ──────────────────────────────────────────
// For warnings that must live inside a hostile page (RT-11, RT-46): they sit in the
// browser's top layer (popover), so no z-index, opacity or filter on the page can hide
// them; their box styles are inline !important; the page's own zoom is undone; and a
// guard puts them back if the page removes, closes, covers or changes them. A page that
// keeps trying is left for our own warning page (`onFight`). Remove one with unpin().
// (Ask this map, never the page, whether a warning is up: a page can own an element
// with our id.)
const pinned = new Map<string, () => void>()
// A page can swallow every click on it, ours included. This listener is older than any of
// the page's, so it hears them first and runs the button itself.
const roots = new Map<HTMLElement, ShadowRoot>()
addEventListener('click', (e) => {
  // An open dialog makes everything outside it deaf, our bar on top of it included.
  const deaf = within(e.target, 'dialog:modal')
  const sh = e.isTrusted && (roots.get(e.target as HTMLElement) ?? (deaf && [...roots.values()][0]))
  if (!sh) return
  const inside = (r: DOMRect) => e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom
  const b = !e.detail ? sh.activeElement?.closest('button')
    : deaf ? [...sh.querySelectorAll('button')].find((x) => inside(x.getBoundingClientRect())) : sh.elementFromPoint(e.clientX, e.clientY)?.closest('button')
  if (!b?.onclick) return
  // Under a dialog only the way to the real site works: a page could place its dialog so that a click in it lands on Dismiss.
  if (deaf && !/^(?:real|go)$/.test(b.className)) return
  e.stopImmediatePropagation()
  b.onclick(e as PointerEvent)
}, true)
const unpin = (id: string) => { pinned.get(id)?.(); pinned.delete(id) }

// The keyboard must not slip behind the in-page block screen, into the fake's own fields.
addEventListener('keydown', (e) => {
  const sh = e.key === 'Tab' && pinned.has(HOST) && [...roots].find(([h]) => h.id === HOST)?.[1]
  if (!sh) return
  e.preventDefault()
  e.stopImmediatePropagation()
  const all = [...sh.querySelectorAll('button')]
  all[(all.indexOf(sh.activeElement as HTMLButtonElement) + (e.shiftKey ? all.length - 1 : 1)) % all.length]?.focus()
}, true)

function pin(id: string, host: HTMLElement, box: string, onFight?: () => void) {
  let live = true
  let want = ''
  const isOpen = () => {
    try {
      return host.matches(':popover-open')
    } catch {
      return true // no popover support: nothing to re-open
    }
  }
  const zoomOf = (e: Element | null) => (e as (Element & { currentCSSZoom?: number }) | null)?.currentCSSZoom || 1
  const put = (raise = false) => {
    const root = document.documentElement // the page may have replaced it
    if (!live || !root) return
    guard.observe(root, { childList: true })
    if (host.getAttribute('popover') !== 'manual') host.setAttribute('popover', 'manual')
    if (host.id !== id) host.id = id
    host.style.cssText = 'all:initial;direction:ltr;position:fixed;display:block;visibility:visible;opacity:1;max-width:none;max-height:none;margin:0;padding:0;border:0;background:transparent;z-index:2147483647;'
      .concat(box, `zoom:${1 / zoomOf(root)};`).replaceAll(';', '!important;')
    want = host.style.cssText // the browser re-serialises it, so compare with what it stored
    if (!host.isConnected) root.prepend(host) // first, so the keyboard reaches it first
    try {
      if (raise && isOpen()) host.hidePopover() // the last one shown is on top
      if (!isOpen()) host.showPopover()
    } catch {
      /* no popover support: the inline z-index still applies */
    }
  }
  let fights: number[] = []
  let due = 0 // when to look again if we are still covered (a page's own dialog may stay open)
  const fight = () => {
    const now = performance.now()
    due = 0
    fights = [...fights.filter((t) => now - t < 3000), now]
    if (fights.length > 8) { fights = []; onFight?.() }
  }
  const guard = new MutationObserver(() => {
    if (host.isConnected && host.id === id && host.style.cssText === want && isOpen()) return
    put()
    fight()
  })
  put()
  guard.observe(document, { childList: true }) // a replaced <html>
  guard.observe(host, { attributes: true })
  // Dialogs and popovers the page opens land on top of ours.
  const covered = () => {
    const b = host.getBoundingClientRect()
    const top = document.elementFromPoint(b.left + b.width / 2, b.top + Math.min(8, b.height / 2))
    return !!top && top !== host
  }
  const opening = () => { if (covered()) fight(); put(true) }
  // (A FAQ answer that unfolds has an 'open' too, but stays where it is.)
  const opened = new MutationObserver((ms) => { if (ms.some((m) => m.target.nodeName !== 'DETAILS' && (m.target as Element).hasAttribute('open'))) opening() })
  opened.observe(document, { subtree: true, attributes: true, attributeFilter: ['open'] })
  const toggled = (e: Event) => { if (e.target === host) { if (live && !isOpen()) put() } else if (within(e.target, '[popover]') && (e as ToggleEvent).newState === 'open') opening() }
  addEventListener('toggle', toggled, true)
  host.addEventListener('toggle', toggled)
  const look = () => later(500, () => {
    if (!live) return
    if (!host.isConnected) { put(); fight() }
    else if (Math.abs(zoomOf(host) - 1) > 0.01) put()
    else if (covered() && performance.now() > due) {
      due = performance.now() + 1000
      put(true)
    }
    look()
  })
  look()
  pinned.set(id, () => {
    live = false
    guard.disconnect()
    opened.disconnect()
    removeEventListener('toggle', toggled, true)
    roots.delete(host)
    host.remove()
  })
}

// ── 1. Leaving a dangerous page ──────────────────────────────────────────
// The worker moves the tab to our own warning page. Until it has gone, a black cover
// hides this one; if the tab can't be moved (a private window, or a page that will not
// let go), the same warning is drawn here instead. Resolves false if the user has
// already chosen to open this site in this tab.
const HOST = 'unmaskr-host'
const BAR = 'unmaskr-bar'
let leaving = false
let scroll: string | null = null // the page's own overflow, while the block screen is up
const freeScroll = () => { if (scroll !== null) document.documentElement.style.overflow = scroll; scroll = null }
// A page may not hold on to its visitor with a 'Leave site?' question.
addEventListener('beforeunload', (e) => { if (leaving) e.stopImmediatePropagation() }, true)

async function block(v: Verdict, o: { secrets?: boolean; hiding?: boolean } = {}): Promise<boolean> {
  if (pinned.has(HOST)) return true
  leaving = true
  let answer: string | null = null
  try {
    answer = (await call({ type: 'pg-block', host: v.host, ...o })) as string | null
  } catch {
    /* the extension was just updated: warn here */
  }
  if (answer === 'allowed') return (leaving = false)
  unpin(BAR)
  const host = el('div')
  // Dev build only (stripped from the store build): lets the eval crawler read why.
  if (__PG_DEMO__) host.dataset.reason = `block: ${v.host} ${v.signals.map((x) => x.label).join(' + ')}`
  const sh = host.attachShadow({ mode: 'closed' })
  roots.set(host, sh)
  const stage = el('div', 'stage')
  stage.setAttribute('role', 'alertdialog')
  stage.setAttribute('aria-modal', 'true')
  stage.tabIndex = -1
  const style = el('style')
  style.textContent = STAGE_CSS
  sh.append(style, stage)
  pin(HOST, host, 'inset:0;width:100vw;height:100vh;overflow:hidden;')
  const show = () => {
    if (!pinned.has(HOST)) return
    leaving = false
    scroll ??= document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    const back = () => {
      if (history.length > 1) history.back()
      else location.assign('about:blank')
    }
    const dismiss = () => {
      unpin(HOST)
      freeScroll()
    }
    const segs = segments(v.host, v.brand)
    const w = blockWords(v, segs, o)
    const others = [
      { label: 'I already typed something here', run: () => void chrome.runtime.sendMessage({ type: 'pg-help' }).catch(() => {}) },
      { label: 'Open it anyway', run: dismiss },
    ]
    stage.setAttribute('aria-label', w.title)
    void letters().then((shapes) => {
      if (!pinned.has(HOST)) return
      unmask(stage, {
        host: v.host, segs, title: w.title, tone: 'red', letters: shapes, note: w.note,
        go: w.real ? { label: `Go to the real ${w.real.name}`, run: () => openReal(w.real!), opens: w.real.domain } : { label: 'Go back', run: back },
        links: w.real ? [{ label: 'Go back', run: back }, ...others] : others,
      })
      stage.focus({ preventScroll: true }) // take the keyboard away from the page's own fields
    })
  }
  if (answer === 'left') later(1500, show)
  else show()
  return true
}

// ── 2. Warning bar (suspicious domain, or a page-level trick) ────────────
function topBar(title: string, text: string, real?: Brand | null) {
  if (pinned.size || leaving) return
  chrome.runtime.sendMessage({ type: 'pg-warn' }).catch(() => {})
  const host = el('div')
  if (__PG_DEMO__) host.dataset.reason = `bar: ${title}. ${text}`
  const sh = host.attachShadow({ mode: 'closed' })
  roots.set(host, sh)
  const style = el('style')
  style.textContent = BAR_CSS
  pin(BAR, host, 'inset:0 0 auto 0;', () => { if (pageVerdict) void block(pageVerdict, { hiding: true }) })
  void letters().then((shapes) => {
    const h = el('h2', '', draw(title, shapes))
    h.setAttribute('aria-label', title)
    const bar = el('div', 'bar', el('div', 'say', h, el('p', '', `${text} Warning from Unmaskr.`)))
    bar.setAttribute('role', 'alert')
    if (real) {
      const go = el('button', 'real', `Go to ${real.domain}`, arrow())
      go.onclick = () => openReal(real)
      bar.append(go)
    }
    const x = el('button', 'quiet', 'Dismiss')
    x.onclick = () => unpin(BAR)
    bar.append(x)
    sh.append(style, bar)
    animate(bar, { transform: ['translateY(-101%)', 'none'] }, spring(210, 17))
    const not = h.querySelector('[data-w="not"]')
    if (not) animate(not, { transform: ['none', 'rotate(-9deg) scale(1.12)', 'rotate(7deg) scale(1.12)', 'rotate(-3deg) scale(1.04)', 'none'] }, { duration: 620, delay: 550, easing: 'ease-in-out' })
  })
}
const BAR_CSS = `
.bar{position:fixed;top:0;left:0;right:0;z-index:2147483646;box-sizing:border-box;display:flex;align-items:center;gap:10px 26px;flex-wrap:wrap;
  padding:16px clamp(16px,3vw,44px);background:#ffc02e;color:#1c1400;font:500 17px/1.4 system-ui,-apple-system,sans-serif;text-align:left;box-shadow:0 6px 24px rgba(40,28,0,.28)}
.bar::before{content:"";position:absolute;left:0;right:0;bottom:100%;height:100px;background:inherit}
.say{flex:1 1 340px;min-width:0;overflow-wrap:anywhere}
h2{margin:0;font-size:clamp(23px,2.7vw,38px);font-weight:800;line-height:1.1;letter-spacing:-.02em}
p{margin:3px 0 0}
.w{display:inline-block;white-space:pre;transform-origin:50% 100%}
.w svg{display:inline-block;height:1.12em;vertical-align:-.26em;fill:currentColor;overflow:visible}
button{font:inherit;color:inherit;cursor:pointer;border:0;margin:0}
.real{background:#1c1400;color:#fff;border-radius:8px;padding:13px 20px;font-weight:700;display:flex;align-items:center;gap:12px}
.arrow{height:14px;width:24px;transition:transform .4s cubic-bezier(.16,1,.3,1)}
.real:hover .arrow{transform:translateX(5px)}
.quiet{background:none;padding:8px 0;font-size:16px;text-decoration:underline;text-underline-offset:4px}
button:focus-visible{outline:3px solid #1747f0;outline-offset:3px}
@media (prefers-reduced-motion:reduce){.arrow{transition:none}}
@media (forced-colors:active){.bar{border-bottom:3px solid}.real{border:2px solid}}
`

// ── 3. Page-level checks ─────────────────────────────────────────────────
// A visible field that takes a secret: password, OTP, card number, CVV, MPIN.
const SECRET_FIELDS = 'input[type=password],input[autocomplete~="one-time-code"],input[autocomplete~="cc-number"],' +
  'input[autocomplete~="cc-csc"],input[name*="otp" i],input[name*="mpin" i],input[name*="cvv" i]'

function askingForSecrets(root: ParentNode = document): boolean {
  for (const i of root.querySelectorAll('input')) {
    if (i.type === 'hidden' || i.disabled || !i.getClientRects().length || getComputedStyle(i).visibility !== 'visible') continue
    if (i.matches(SECRET_FIELDS)) return true
    // A plain box (text, phone, number) drawn as dots: a password box in disguise.
    if (((getComputedStyle(i) as unknown as Record<string, string>).webkitTextSecurity ?? 'none') !== 'none') return true
  }
  return false
}
// What makes us look at the page again: new nodes, a hidden dialog/window being revealed, or a
// link given a new address. (Not every style change: animated pages would keep us busy.)
const CHANGES = { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'open', 'href'] }
const FRAME = /^(?:i?frame|object|embed)$/
let watcher: MutationObserver | null = null
let rescan = () => {} // both set in run()
const again = () => rescan()
// Fake sign-in windows usually appear right after the victim clicks "Sign in with…",
// often by flipping a CSS class, and a hidden password box gets the cursor when it is
// shown — so look again after both, and when a frame has loaded.
function listen(room: Window | Node) {
  room.addEventListener('click', again, true)
  room.addEventListener('focusin', again, true)
  room.addEventListener('load', (e) => { if (FRAME.test((e.target as Element).localName ?? '')) rescan() }, true)
}
let lookedInside = false
const inside = new WeakSet<Node>()
/** The same, inside web components (closed ones too: extensions may look) and frames of the
 *  same site, however deep. It visits every element, so it runs only where the answer matters. */
function hidingSecrets(): boolean {
  lookedInside = true
  const rooms = new Set<Document | ShadowRoot>([document])
  const add = (room: Document | ShadowRoot | null | undefined) => {
    if (!room || rooms.has(room)) return
    rooms.add(room)
    watcher?.observe(room, CHANGES) // what appears in there later counts too
    if (!inside.has(room)) { inside.add(room); listen(room) }
  }
  for (const room of rooms) { // grows as we go
    if (room !== document && askingForSecrets(room)) return true
    const w = (room as Document).defaultView // <embed> gives its page away only here
    for (let i = 0; i < (w?.length ?? 0); i++) {
      try {
        add(w![i].document)
      } catch {
        /* another site's frame */
      }
    }
    for (const e of room.querySelectorAll('*')) {
      // By name, not instanceof: an element of another frame has that frame's own classes.
      try {
        add(FRAME.test(e.localName) ? (e as HTMLIFrameElement).contentDocument : chrome.dom.openOrClosedShadowRoot(e as HTMLElement))
      } catch {
        /* a drawing's element, say: nothing inside */
      }
    }
  }
  return false
}

// Browser-in-the-browser: a fake pop-up drawn inside the page, with a fake
// address bar showing a brand's sign-in address above an iframe that actually
// loads the attacker's form. Heuristic: inside a fixed/absolute box that holds
// a visible iframe, an "address bar" — a non-link element whose whole text (or
// an input's value) is a protected brand's address — sits before the iframe,
// while neither the page nor the iframe belongs to that brand. (A genuine
// embed — a YouTube player captioned "youtube.com" — has the iframe on the
// brand's own domain, so it is skipped.)
// Where a person is typing: only the element at the caret, never the whole editable area around
// it, or one key press would excuse a fake address bar put there later. (Keys and pastes, not
// 'input': a page's own execCommand makes trusted input events. 'Process': Hindi and other IMEs.)
const typedIn = new WeakSet<Element>()
const atCaret = () => {
  const n = getSelection()?.anchorNode
  const el = n instanceof Element ? n : n?.parentElement
  if (el) typedIn.add(el)
}
addEventListener('keydown', (e) => { if (e.isTrusted && (e.target as HTMLElement).isContentEditable && !e.ctrlKey && !e.metaKey && (e.key.length === 1 || e.key === 'Process' || e.isComposing)) atCaret() }, true)
addEventListener('paste', (e) => { if (e.isTrusted && (e.target as HTMLElement).isContentEditable) setTimeout(atCaret) }, true)

function addressBarIn(box: Element, frame: Element): string | null {
  const els = querySelectorAll.call(box, 'div,span,p,input,b,strong')
  for (let i = 0; i < els.length && i < 300; i++) {
    const el = els[i]
    if (el.contains(frame) || el.closest('a') || ((el as HTMLElement).isContentEditable && typedIn.has(el))) continue
    if (!(el.compareDocumentPosition(frame) & Node.DOCUMENT_POSITION_FOLLOWING)) continue
    // What the page wrote in the box, never what a person typed.
    const text = (el instanceof HTMLInputElement ? (el.type === 'password' ? '' : el.readOnly || el.disabled ? el.value : el.defaultValue) : el.children.length ? '' : el.textContent ?? '').trim()
    const m = text.match(ADDRESS_TEXT)
    if (m) return m[1].toLowerCase()
  }
  return null
}

async function fakeBrowserWindow(): Promise<{ shown: string; brand: string } | null> {
  const pageBrand = await official(pageHost())
  for (const f of document.querySelectorAll('iframe')) {
    if (!f.getClientRects().length) continue
    let frameBrand: string | null = null
    try {
      frameBrand = await official(new URL(f.src, location.href).hostname)
    } catch {
      /* srcdoc / about:blank */
    }
    let el = parentOf.call(f)
    for (let i = 0; el && i < 5; i++, el = parentOf.call(el)) {
      const pos = getComputedStyle(el).position
      if (pos !== 'fixed' && pos !== 'absolute') continue
      const shown = addressBarIn(el, f)
      const b = shown ? await official(shown) : null
      if (shown && b && b !== pageBrand && b !== frameBrand) return { shown, brand: b }
    }
  }
  return null
}

// What the page passes itself off as (signin.ts). Pages are looked at again and again, so the
// last answer is kept.
let named: { title: string; is: Pretence | null } | null = null
async function pretence(host: string, official: boolean, v: Verdict | null): Promise<Pretence | null> {
  const clean = (t: string) => t.replace(/\p{Default_Ignorable_Code_Point}+/gu, '').replace(/\s+/g, ' ').slice(0, 500)
  let title = `${clean(document.title)} | ${clean(document.querySelector('meta[property="og:site_name"]')?.getAttribute('content') ?? '')}`
  if (/\P{ASCII}/u.test(title)) title = ((await ask([{ op: 'plain', input: title }]))[0] as string | null) ?? title // look-alike letters
  // (The demo build has a practice page on 127.0.0.1.)
  const as = __PG_DEMO__ && /^(?:localhost|127\.0\.0\.1)$/.test(host) ? 'practice.example' : host
  if (named?.title !== title) named = { title, is: pretends({ host: as, registrable: v?.registrable ?? as, title, official, wellKnown: v?.signals[0]?.label === 'Well-known site' }) }
  return named.is
}

// What the page checker in the worker reads (pageModel.ts): the page's own words and shape, as
// scripts/eval/pagefacts.py reads them off a saved page. Nothing a person typed, and it never
// leaves this computer.
function readPage(host: string): PageFacts {
  const clean = (t: string | null | undefined, n = 300) => (t ?? '').replace(/\s+/g, ' ').trim().slice(0, n)
  const all = <T extends Element>(q: string) => [...document.querySelectorAll<T>(q)]
  const attr = (q: string, a: string) => clean(document.querySelector(q)?.getAttribute(a), 200)
  // Only what a person can see counts, or a fake could hide an honest page inside itself (RT-74).
  const onScreen = (e: Element | null) => !!e && checkVisibility.call(e, { checkOpacity: true, checkVisibilityCSS: true })
  const say = (q: string, n: number, len: number, word: (e: Element) => string | null) => {
    const out: string[] = []
    for (const e of all(q)) if (out.length < n && onScreen(e)) { const t = clean(word(e), len); if (t) out.push(t) }
    return out
  }
  const hosts: PageFacts['hosts'] = {}
  for (const [tag, at] of [['img', 'src'], ['link', 'href'], ['script', 'src'], ['a', 'href'], ['form', 'action']] as const) {
    const n = new Map<string, number>()
    for (const e of all(`${tag}[${at}]`).slice(0, 400)) {
      const h = /^(?:https?:)?\/\/([^/:?#]{1,253})(?:[/:?#]|$)/i.exec(getAttribute.call(e, at)!.trim())?.[1].toLowerCase()
      if (h && h !== host) n.set(h, (n.get(h) ?? 0) + 1)
    }
    if (n.size) hosts[tag] = Object.fromEntries([...n].sort((a, b) => b[1] - a[1]).slice(0, 8)) // as in training
  }
  const inputs = all<HTMLInputElement>('input').filter((i) => i.type !== 'hidden')
  const vis = inputs.filter((i) => i.getClientRects().length && getComputedStyle(i).visibility === 'visible')
  const words = document.createTreeWalker(document.body ?? document.documentElement, NodeFilter.SHOW_TEXT, (n) => {
    const e = parentOf.call(n)
    return !n.nodeValue?.trim() || within(e, 'script,style,noscript,template,[contenteditable]:not([contenteditable="false"])') || !onScreen(e) ? 2 : 1
  })
  let text = ''
  while (text.length < 1500 && document.designMode !== 'on' && words.nextNode()) { // (blank space doesn't count)
    const t = clean(words.currentNode.nodeValue, 1500)
    if (t) text += ' ' + t
  }
  const links = all('a').map((a) => (a.getAttribute('href') ?? '').trim().toLowerCase())
  return {
    host, hosts, port: location.port, title: clean(document.title), site: attr('meta[property="og:site_name"]', 'content'), text: clean(text, 1500),
    gen: attr('meta[name="generator" i]', 'content').slice(0, 40), icon: attr('link[rel*="icon"]', 'href'),
    heads: say('h1,h2', 6, 120, (e) => e.textContent), buttons: say('button,input[type=submit]', 6, 40, (e) => e.textContent || e.getAttribute('value')),
    fields: vis.slice(0, 12).map((i) => clean([i.type, i.name, i.placeholder].filter(Boolean).join(' '), 60)), alts: say('img[alt]', 8, 60, (e) => e.getAttribute('alt')),
    acts: all('form').slice(0, 4).map((e) => clean(getAttribute.call(e, 'action'), 120)), links: links.length, dead: links.filter((l) => /^(?:|#|\/|javascript:.*)$/.test(l)).length, frames: document.querySelectorAll('iframe').length,
    pw: vis.filter((i) => i.type === 'password').length, pwHidden: inputs.filter((i) => i.type === 'password').length - vis.filter((i) => i.type === 'password').length, secret: vis.filter((i) => i.matches(SECRET_FIELDS)).length,
  }
}
let lastRead = ''
let lastAnswer: PageAnswer | null = null
/** The page checker's opinion of the page as it is now. Null (it could not be read, or there was
 *  no answer) excuses nothing. `rescan` already limits how often a changing page is read. */
async function judge(host: string): Promise<PageAnswer | null> {
  try {
    const now = JSON.stringify(readPage(host))
    if (now === lastRead) return lastAnswer
    lastRead = now
    lastAnswer = null
    lastAnswer = ((await call({ type: 'pg-engine', items: [{ op: 'page', input: now }] })) as (PageAnswer | null)[] | undefined)?.[0] ?? null
  } catch {
    lastRead = '' // the extension was just updated, or the page got in the way: try again next time
    lastAnswer = null
  }
  return lastAnswer
}

let honest = false // a real site whose address only resembles a brand's
async function pageChecks() {
  if (leaving || pinned.has(HOST)) return
  const v = pageVerdict
  const host = pageHost()
  const secrets = askingForSecrets() || ((v?.level === 'suspicious' || location.protocol === 'blob:') && hidingSecrets())

  // Suspicious domain + a live password/OTP field → escalate to a block. (Not for a mere likeness
  // to a site you visit: dgvcl.com and mgvcl.com are two real power companies.)
  if (honest && v && !(await judge(host))?.honest) { honest = false; addressBar(v) } // it has changed its face
  if (honest && v && secrets && !pageWarned) { pageWarned = true; return addressBar(v) } // honest or not, a password deserves a second look
  if (!stopped && v && v.level === 'suspicious' && secrets && !honest && !(learned(v.brand!) && v.signals.length === 1)) {
    stopped = pageWarned = true
    return void (await block(v, { secrets: true }))
  }
  if (pageWarned) return // …but a page that has its yellow bar is still stopped if a password box comes later

  // OAuth consent phishing: the page is the real Google/Microsoft one, so check
  // where the app will send you and your account access (redirect_uri).
  // Runs before the official-site skip below on purpose.
  const target = (await ask([{ op: 'oauth', input: location.href }]))[0] as string | null
  if (target === 'pg:too-long') {
    pageWarned = true
    return topBar('Be careful with this sign-in', 'Its address is unusually long, a trick used to hide where it sends you. Don’t approve it unless you are sure.')
  }
  if (target) {
    const rv = await check(unwrap(new URL(target)).href)
    if (rv && rv.level !== 'safe') {
      pageWarned = true
      return topBar('Don’t approve this sign-in', `It sends you, and access to your account, to ${rv.host}, which looks like a fake of ${rv.brand?.name ?? 'a trusted site'}.`)
    }
  }

  // Everything below is for pages whose domain itself looked fine. Skip only an official
  // brand site, an address only a vetted bank or office can have (netbanking.hdfc.bank.in)
  // or one the user marked as safe — NOT a "learned" site, or a page could get itself
  // learned and switch these checks off (trust poisoning).
  const [offi, allowed] = await ask([{ op: 'official', input: host }, { op: 'allowed', input: host }])
  if (allowed) return
  const registrable = v?.registrable ?? host

  const warn = (title: string, text: string, real?: Brand) => {
    pageWarned = true
    topBar(title, text, real)
  }

  // A blob: page that asks for a password: phishing kits build the login inside
  // the browser so email scanners and URL blocklists never see a server.
  if (location.protocol === 'blob:' && secrets) {
    return warn('Don’t enter your password here', 'This login page was made inside your browser and has no real address, a trick used to hide fake logins.')
  }

  const p = await pretence(host, !!offi, v)
  if (offi && !p) return
  // An article about a bank with a log-in box beside it is not a fake of that bank.
  // (Not if it shows that bank's logo or heading, or borrows its pictures.)
  const excused = async () => { const j = p!.mention ? await judge(host) : null; return !!j?.ordinary && !j.shows.includes(p!.brand!.name) }
  if (p && (p.always || secrets || hidingSecrets()) && !(await excused())) {
    const b = p.brand
    if (!b) return warn('Don’t type your password here', 'This page is on a free website service, where anyone can put one up. A real sign-in is hardly ever there.')
    return warn(`This may not be ${b.name}`, p.host === 'shared' ? `Anyone can make a page on ${ANYONE[host]}, and this one uses ${b.name}’s name. Don’t trust its links or type anything.`
      : p.host === 'free' ? `It uses ${b.name}’s name, but it is on a free website service, where anyone can put up a page.`
        : `It asks for your password, but ${registrable || host} is not ${b.name}’s address.`, b)
  }

  // A fake browser window (BitB).
  const bitb = await fakeBrowserWindow()
  if (bitb) {
    return warn('This sign-in window looks fake', `It is drawn inside the page and pretends to be ${bitb.shown}. A real one opens in its own browser window.`)
  }

  // An embedded frame from a lookalike domain.
  for (const f of document.querySelectorAll<HTMLIFrameElement>('iframe[src]')) {
    try {
      const u = new URL(f.src, location.href)
      if ((u.protocol !== 'http:' && u.protocol !== 'https:') || u.hostname === host) continue
      const fv = await check(u.hostname)
      if (fv?.level === 'dangerous') {
        return warn('Part of this page looks fake', `It shows content from ${fv.host}, a lookalike of ${fv.brand?.name ?? 'a trusted site'}.`)
      }
    } catch {
      /* bad URL */
    }
  }

  // Last, the page as a whole: does it read like the fakes we know? Never on a well-known site.
  // (Demo build only: '#unmaskr-page=<host>' has a practice page on this computer judged as if it were on that host.)
  const as = __PG_DEMO__ && LOCAL.test(host) ? /^#unmaskr-page=([\w.-]{1,253})$/.exec(location.hash)?.[1] ?? host : host
  if (offi || (v?.signals[0]?.label === 'Well-known site' && !FREE.test(host)) || LOCAL.test(as)) return
  const j = await judge(as)
  if (j?.fake) {
    return warn('Be careful on this page', j.asks === 2 ? `It looks like a fake sign-in page. Don’t type a password, code or card number here unless you are sure of ${registrable || host}.`
      : `It looks like a scam page. Don’t type your details or follow its links unless you are sure of ${registrable || host}.`)
  }
}

// Clicked or typed on since it was last shown? Then a fake that comes next was opened by hand ('Go back' in blocked.ts).
let used = false
for (const t of ['pointerdown', 'keydown']) addEventListener(t, (e) => { used ||= e.isTrusted }, true)
addEventListener('pageshow', () => { used = false })
addEventListener('pagehide', () => { if (used) try { chrome.runtime.sendMessage({ type: 'pg-used' }).catch(() => {}) } catch { /* the extension was just updated */ } })

// ── 4. In-page link scanning ─────────────────────────────────────────────
function ensureLinkStyle() {
  if (document.getElementById('pg-link-style')) return
  const st = document.createElement('style')
  st.id = 'pg-link-style'
  st.textContent = `
    a[data-pg="danger"]{outline:2px solid #cf1230 !important;outline-offset:1px;border-radius:3px;}
    a[data-pg="warn"]{outline:2px dashed #d99600 !important;outline-offset:1px;border-radius:3px;}
    .pg-flag{display:inline-block;font-family:system-ui,-apple-system,sans-serif;font-size:11px;font-weight:700;
      vertical-align:super;margin-left:3px;padding:1px 5px;border-radius:6px;cursor:help;}
    .pg-flag.d{background:#cf1230;color:#fff;} .pg-flag.w{background:#ffc02e;color:#1c1400;}
  `
  document.documentElement.appendChild(st)
}

function flagLink(a: HTMLAnchorElement, danger: boolean, label: string, title: string) {
  a.dataset.pg = danger ? 'danger' : 'warn'
  const flag = el('span')
  flag.className = 'pg-flag ' + (danger ? 'd' : 'w')
  flag.textContent = label
  flag.title = title
  ensureLinkStyle()
  flags.set(a, flag)
  let at: Element = a // a label can't show inside a drawing: put it after the whole of it
  for (let up; (up = (at as SVGElement).ownerSVGElement); ) at = up
  at.after(flag)
}

// Link text that is itself an address ("www.hdfcbank.com", "https://paypal.com/x").
const ADDRESS_TEXT = /^(?:https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})(?:[/:?#]\S*)?$/i

const SIDE_SITE_CATEGORIES = new Set(['Bank', 'Payments', 'Finance', 'Insurance', 'Government'])

const PUBLISHERS = /(?:^|\.)(?:medium\.com|canva\.com|notion\.so|linkedin\.com|facebook\.com|x\.com|reddit\.com|github\.com)$/

const linkInput = (u: URL) => (u.username ? `${u.protocol}//${u.username}${u.password ? ':' + u.password : ''}@${u.host}/` : u.hostname)

// What each link pointed to when it was checked, and its badge. Kept here, not on the
// page: a page could mark its own links as checked, and modern sites reuse one link
// element for a new address.
const seen = new WeakMap<HTMLAnchorElement, string>()
const flags = new WeakMap<HTMLAnchorElement, HTMLElement>()

// Links in a drawing (SVG) and areas of a picture are links too.
const LINKS = 'a[*|href],area[href]'
const hrefOf = (a: HTMLAnchorElement): string => {
  const h = a.href as string | SVGAnimatedString
  if (typeof h === 'string') return h
  try {
    return new URL(h.animVal, document.baseURI).href // the address in force, if the page animates it
  } catch {
    return ''
  }
}

async function scanLinks() {
  const here = pageHost()
  const anchors = document.querySelectorAll<HTMLAnchorElement>(LINKS)
  let flagged = 0
  // Pass 1: collect the new links; pass 2 (after one batched engine call) flags them.
  const todo: { a: HTMLAnchorElement; u: URL; host: string; shown: string | null }[] = []
  anchors.forEach((a) => {
    // Never write a badge into something being typed: it would be sent with the message.
    const href = hrefOf(a)
    if (seen.get(a) === href || a.isContentEditable) return
    seen.set(a, href)
    if (flags.has(a)) { flags.get(a)!.remove(); flags.delete(a); delete a.dataset.pg }
    let u: URL
    try {
      u = unwrap(new URL(href))
    } catch {
      return
    }
    // A data:text/html link opens a page that has no address at all.
    if (u.protocol === 'data:') {
      if (/^data:text\/html/i.test(href)) {
        flagLink(a, false, '⚠ hidden page', 'Unmaskr: this link opens a page with no real address (data: URL) — a way to hide a fake login.')
        flagged++
      }
      return
    }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return
    const shown = (a.textContent ?? '').trim().match(ADDRESS_TEXT)
    todo.push({ a, u, host: u.hostname, shown: shown ? shown[1] : null })
  })
  if (!todo.length) return flagged

  const reqs: Req[] = []
  for (const t of todo) {
    if (t.shown) reqs.push({ op: 'official', input: t.shown }, { op: 'official', input: t.host }, { op: 'allowed', input: t.host })
    // The userinfo trick needs the user-info part (https://bank.com@evil.xyz), but
    // not the path, which an attacker could pad to any length.
    if (t.host !== here) reqs.push({ op: 'analyze', input: linkInput(t.u) })
  }
  await ask(reqs)
  const got = (op: Op, input: string) => cache.get(op + '|' + input) ?? null
  // On the official site of a regulated brand (bank, payments, finance, insurance,
  // government), an AMBER link to that same brand is its own side site
  // (icicibank.com -> icicibankusa.com, paytm.com -> paytminsurance.co.in). Narrow on
  // purpose: never for red links, homoglyphs or the @ trick, and never on social /
  // tech / media brands, where users post content (a Facebook post linking to a fake
  // "Facebook" site must still be badged).
  const pageBrandName = (await ask([{ op: 'official', input: here }]))[0] as string | null
  const pageBrand = pageBrandName ? BRANDS.find((b) => b.name === pageBrandName) : undefined
  const ownSideSites = !!pageBrand && SIDE_SITE_CATEGORIES.has(pageBrand.category)

  for (const { a, u, host, shown } of todo) {
    // Text shows a brand's address, but the link goes somewhere else. (A link back
    // to this same site cannot take you anywhere new — e.g. news sites labelling a
    // story with its source domain.)
    if (shown) {
      const shownBrand = got('official', shown) as string | null
      // X writes the real address as the text of its own t.co links. And a bank's older
      // name may be written on a link to its .bank.in address.
      const fine = host === here || got('official', host) === shownBrand || got('allowed', host) || (host === 't.co' && /(?:^|\.)(?:x|twitter)\.com$/.test(here))
      if (shownBrand && !fine) {
        const v = got('analyze', linkInput(u)) as Verdict | null
        const known = !SHORTENERS.has(host) && (v?.signals[0]?.label === 'Well-known site' || !!got('official', host))
        // 'Booking.com' as a company's name in a sentence, linked to an article about it. Never
        // for a bank or government name, nor where anyone can publish.
        const text = (a.textContent ?? '').trim()
        const justName = known && text === shown && !/^www\./i.test(text) && !(host in ANYONE) && !PUBLISHERS.test(host) &&
          !SIDE_SITE_CATEGORIES.has(BRANDS.find((b) => b.name === shownBrand)?.category ?? '')
        if (!justName) {
          const why = `Unmaskr: the link text shows ${shown} (${shownBrand}), but it really goes to ${host}.`
          // A well-known site in between is usually a newsletter's click counter.
          if (known) flagLink(a, false, '⚠ other address', why)
          else flagLink(a, true, '⚠ fake link', why)
          flagged++
          continue
        }
      }
    }
    if (host === here) continue // same-site links
    const v = got('analyze', linkInput(u)) as Verdict | null
    if (!v || v.level === 'safe') continue
    const danger = v.level === 'dangerous'
    if (ownSideSites && !danger && v.brand?.name === pageBrandName && !v.homoglyphs.length && !u.username) continue
    flagLink(a, danger, danger ? '⚠ fake' : '⚠ risky',
      v.brand || v.homoglyphs.length ? `Unmaskr: ${v.host} ${danger ? 'looks like a fake of' : 'may imitate'} ${v.brand ? v.brand.name : 'a brand'} (risk ${v.score}/100)` : `Unmaskr: ${v.host}. ${v.signals[0].detail}`)
    flagged++
  }
  return flagged
}

async function isEnabled(): Promise<boolean> {
  try {
    const r = await chrome.storage.local.get('pg_enabled')
    return (r['pg_enabled'] as boolean | undefined) ?? true
  } catch {
    return true
  }
}

function forgetLinks() {
  document.querySelectorAll('.pg-flag').forEach((e) => e.remove())
  document.querySelectorAll<HTMLAnchorElement>(LINKS).forEach((a) => {
    a.removeAttribute('data-pg')
    seen.delete(a)
  })
}

// Remove everything Unmaskr injected (used when the user pauses protection).
function teardown() {
  for (const id of [...pinned.keys()]) unpin(id)
  freeScroll()
  forgetLinks()
  pageWarned = stopped = honest = false
  leaving = false
}

/** The yellow bar for a suspicious address. */
function addressBar(v: Verdict) {
  const b = v.brand
  if (b && learned(b)) topBar('Check this address', `${v.host} looks like ${b.domain}, a site you visit often. Make sure it is the one you meant.`)
  else if (b) topBar(`This may not be ${b.name}`, `The real address is ${b.domain}. Don’t enter a password or card here.`, b)
  else topBar('Be careful on this site', `${v.homoglyphs.length ? 'Something about its address is suspicious.' : v.signals[0].detail} Don’t enter a password or card here.`)
}

// ── Orchestrate ──────────────────────────────────────────────────────────
let observing = false

async function run() {
  if (window.top !== window.self) return
  // Loaded ahead of time, not opened yet: wait until it is.
  const doc = document as Document & { prerendering?: boolean }
  if (doc.prerendering) await new Promise((r) => document.addEventListener('prerenderingchange', r, { once: true }))
  if (!(await isEnabled())) return // master switch: paused
  cache.clear() // trusted/allow may have changed since the last run

  const own = pageHost()
  pageVerdict = own ? await check(own) : null
  // Demo hook (#unmaskr-test=<host>) — compiled in for dev/demo builds only.
  // The store build (`build:ext:store`) sets __PG_DEMO__ = false, so esbuild
  // dead-code-eliminates this entire block: the hook and its regex never reach
  // the published bundle. Even in demo builds the value is attacker-controllable,
  // so we accept it ONLY if it is a plausible hostname — never HTML, spaces or
  // scripts (it is also only ever drawn as text — defense in depth) — and only on a page
  // that is itself fine, or a fake could use it to pass as wikipedia.org.
  if (__PG_DEMO__ && pageVerdict?.level === 'safe') {
    const test = location.hash.match(/unmaskr-test=([^&\s]+)/)
    const cand = test ? decodeURIComponent(test[1]).toLowerCase() : ''
    if (/^[^\s<>"'&/\\]{1,253}$/.test(cand)) pageVerdict = await check(cand)
  }
  const v = pageVerdict

  // A name that merely resembles a brand's (aytm.com, uspsa.org) may be an honest site: that
  // warning waits for the page, 3 seconds at most. Every other one comes at once.
  const unsure = v?.level === 'suspicious' && !!v.brand && !learned(v.brand) && !v.homoglyphs.length && v.signals.filter((x) => x.weight > 0).length === 1
  if (v?.level === 'dangerous') void block(v)
  else if (v?.level === 'suspicious' && !unsure) addressBar(v)

  // The rest reads the page itself. A page that never finishes loading is read anyway.
  if (document.readyState === 'loading') await new Promise<void>((r) => { document.addEventListener('DOMContentLoaded', () => r(), { once: true }); later(3000, r) })
  if (!(await isEnabled())) return // paused while the page was loading
  honest = unsure && !!(await judge(own).catch(() => null))?.honest
  if (honest) chrome.runtime.sendMessage({ type: 'pg-fine' }).catch(() => {})
  else if (unsure) addressBar(v!)

  // Scan links and run page checks now and again as the page grows
  // (debounced — logins and fake windows often appear after a click). Attach
  // the observer only once, even if run() is re-invoked after re-enabling.
  try {
    await scanLinks()
    await pageChecks()
  } catch {
    /* whatever a page did to us, keep watching it */
  }
  if (!observing) {
    // At most one check waits at a time, and later changes don't push it back: a page that
    // never stops changing (or has a clock) must not put the checks off for ever. The
    // slower a page is to check, the longer the pause.
    let waiting = false
    let cost = 0
    rescan = () => {
      if (waiting) return
      waiting = true
      later(Math.min(5000, Math.max(600, cost * 20)), async () => {
        try {
          if (!(await isEnabled())) return // paused: what was removed must not come back
          const t = performance.now()
          await scanLinks()
          await pageChecks()
          cost = performance.now() - t
        } finally {
          waiting = false
        }
      })
    }
    watcher = new MutationObserver(rescan)
    watcher.observe(document, CHANGES) // `document`, because a page can replace its <html>
    listen(window)
    window.addEventListener('blur', again) // the cursor has gone into a frame
    if (lookedInside) rescan() // now that later additions can be watched
    observing = true
  }
}

// Back on a page the browser had kept ('Open it anyway'): judge it afresh, without the
// black cover it was left with.
addEventListener('pageshow', (e) => {
  if (!e.persisted) return
  teardown()
  void run()
})

// React to the master switch flipping without needing a page reload.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return
  if (changes['pg_enabled']) {
    if (changes['pg_enabled'].newValue === false) return teardown()
    return void run()
  }
  // A site was just reported as safe (or un-reported) from the popup — clear any
  // block/bar we showed for the now-trusted domain and re-evaluate the page.
  if (changes['pg_allow']) {
    // About another site: only the links here may change. (A bar you closed stays closed.)
    const lists = (l: unknown) => Array.isArray(l) && l.includes(pageVerdict?.registrable)
    if (lists(changes['pg_allow'].oldValue) === lists(changes['pg_allow'].newValue)) {
      cache.clear()
      forgetLinks()
      return void isEnabled().then((on) => { if (on) void scanLinks() })
    }
    teardown()
    void run()
  }
})

run()
