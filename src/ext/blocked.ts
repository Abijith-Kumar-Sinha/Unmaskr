/// <reference types="chrome" />
// The full-page warning. background.ts sends the tab here, away from the dangerous
// page, so that page can no longer cover, change or remove the warning (RT-50).
// This file is not web-accessible: no website can open or frame it. Still, only the
// address is taken from the URL, and it is judged again here.
import type { Verdict } from '../algorithms/scoring'
import { LETTERS } from './letters'
import { STAGE_CSS, blockWords, el, segments, unmask } from './unmask'

declare const __PG_DEMO__: boolean

const q = new URLSearchParams(location.hash.slice(1))
const url = q.get('u') ?? ''
const hostOf = (s: string) => {
  try {
    const u = new URL(s)
    return u.protocol === 'blob:' ? new URL(u.origin).hostname : u.hostname
  } catch {
    return ''
  }
}
const host = (__PG_DEMO__ && q.get('h')) || hostOf(url)
const send = (msg: object) => chrome.runtime.sendMessage(msg).catch(() => null)

// History is [page before, dangerous page, this page]. If there was no page before
// (a link that opened its own tab), the worker closes the tab or shows a new-tab page.
let ours = false // leaving through one of our own buttons
let back = false // and that button is 'Go back'
let going = false // the browser has started to leave
addEventListener('beforeunload', () => (going = true))
const goBack = () => {
  if (going) return
  ours = back = true
  // Sent straight back here by the page before ('you are being redirected'): go one further each time.
  const n = q.has('b') ? (+sessionStorage.n || 2) + 1 : 2
  sessionStorage.n = String(n)
  history.go(-n)
  setTimeout(() => going || send({ type: 'pg-leave' }), 600) // nothing to go back to (a slow page is not nothing)
}
// Back to the page itself rather than its address: the browser usually still has it, so
// a payment or a form stopped by mistake is not lost.
const goOn = () => {
  ours = true
  if (history.length > 1) history.back()
  if (/^https?:/.test(url)) setTimeout(() => location.replace(url), 600)
}

async function main() {
  if ((await chrome.storage.local.get('pg_enabled'))['pg_enabled'] === false) return goOn() // paused just now
  const [v] = ((await send({ type: 'pg-engine', items: [{ op: 'analyze', input: host }] })) ?? []) as Verdict[]
  const segs = segments(v?.host || host, v?.brand ?? null)
  const w = blockWords(v ?? null, segs, { secrets: q.has('s'), hiding: q.has('c') })
  document.title = `${w.title} - Unmaskr`
  const stage = el('main', 'stage')
  stage.setAttribute('role', 'alertdialog')
  stage.setAttribute('aria-label', w.title)
  stage.tabIndex = -1
  document.head.append(Object.assign(el('style'), { textContent: STAGE_CSS }))
  document.body.append(stage)
  const goBackLink = { label: 'Go back', run: goBack }
  unmask(stage, {
    host: v?.host || host, segs, title: w.title, note: w.note, tone: 'red', letters: LETTERS,
    go: w.real ? { label: `Go to the real ${w.real.name}`, run: () => { ours = true; location.assign(`https://${w.real!.home ?? w.real!.domain}/`) }, opens: w.real.domain } : goBackLink,
    links: [
      ...(w.real ? [goBackLink] : []),
      { label: 'I already typed something here', run: () => window.open('help.html') },
      { label: 'Open it anyway', run: () => void send({ type: 'pg-anyway', url, host }).then(goOn) },
    ],
  })
  stage.focus({ preventScroll: true })
}

// Paused, or marked as safe from the popup, while this is showing: let the page through.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return
  if (changes['pg_enabled']?.newValue === false) return goOn()
  if (changes['pg_allow']) void send({ type: 'pg-engine', items: [{ op: 'allowed', input: host }] }).then((r) => { if ((r as boolean[] | null)?.[0]) goOn() })
})
// Tells the worker the browser's own Back button may be next (see leave() there).
addEventListener('pagehide', () => void send({ type: 'pg-hid', url: ours ? '' : url, back: back ? url : '' }))
addEventListener('pageshow', () => { ours = going = back = false; void send({ type: 'pg-shown', url, host }) })
void main()
