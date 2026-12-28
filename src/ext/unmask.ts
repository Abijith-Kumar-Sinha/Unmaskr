// The "unmask" screen, shared by the block screen (content.ts) and the popup.
// The address first shows what the fake wants you to read (paypal.com), then the
// false parts fall off and show what is really there (paypa1.com).
//
// Everything is built with DOM calls and textContent, never HTML strings, so a
// hostile host name cannot inject markup.
import type { Verdict } from '../algorithms/scoring'
import type { Brand } from '../data/brands'

/** Plain text is shared by both addresses; {m, t} looks like m but really is t. */
export type Seg = string | { m: string; t: string }
export type Letters = Record<string, [number, string]>

// ── What it pretends to be vs what it is ─────────────────────────────────
// Digits and foreign letters stand in for a letter, so they are the likelier swap.
const swap = (real: string, got: string) => (real === got ? 0 : /[^a-z.-]/.test(got) ? 0.5 : 1)

/** Best place for `core` inside `host`, letter by letter; null if it isn't there. */
function locate(core: string, host: string[]): { from: number; to: number; segs: Seg[] } | null {
  const n = core.length
  const d = Array.from({ length: n + 1 }, (_, i) => new Array<number>(host.length + 1).fill(i))
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= host.length; j++) {
      d[i][j] = Math.min(d[i - 1][j - 1] + swap(core[i - 1], host[j - 1]), d[i - 1][j] + 1, d[i][j - 1] + 1)
    }
  }
  const to = d[n].indexOf(Math.min(...d[n]))
  if (d[n][to] > (n <= 3 ? 0.5 : Math.max(1, n / 3))) return null
  const segs: Seg[] = []
  let i = n
  let j = to
  while (i > 0) {
    const same = j > 0 && core[i - 1] === host[j - 1]
    const extra = j > 0 && d[i][j] === d[i][j - 1] + 1
    // On the first letter an extra letter beats a swap: f[a]acebook, not [f>fa]acebook.
    if (j > 0 && d[i][j] === d[i - 1][j - 1] + swap(core[i - 1], host[j - 1]) && (same || i > 1 || !extra)) {
      i--; j--
      segs.unshift(same ? core[i] : { m: core[i], t: host[j] })
    } else if (extra) segs.unshift({ m: '', t: host[--j] })
    else segs.unshift({ m: core[--i], t: '' })
  }
  return { from: j, to, segs }
}

// A padded address must not shrink the letters until nobody can read them.
const clip = (s: string) => ([...s].length > 28 ? [...s].slice(0, 11).join('') + '…' + [...s].slice(-16).join('') : s)

export function segments(host: string, brand: Pick<Brand, 'core' | 'domain'> | null): Seg[] {
  const shown = host.replace(/^www\./, '')
  // hdfc.bank.in.verify-kyc.top: everything after the borrowed address is what gives it away.
  const borrowed = shown.match(/^(.+?\.(?:bank|fin|gov|nic)\.in)([.-].+)$/)
  if (borrowed) return [borrowed[1], { m: '', t: clip(borrowed[2]) }]
  if (!brand) return [clip(shown)]
  const real = brand.domain.replace(/^www\./, '')
  const chars = [...shown]
  // Some brands are matched on a word that isn't in their address (appleid -> apple.com).
  const core = real.includes(brand.core) ? brand.core : real.split('.')[0]
  const at = real.indexOf(core)
  const hit = locate(core, chars)
  let out: Seg[]
  if (!hit) out = shown === real ? [real] : [{ m: real, t: shown }]
  else {
    const pre = chars.slice(0, hit.from).join('')
    const post = chars.slice(hit.to).join('')
    const realPre = real.slice(0, at)
    const realPost = real.slice(at + core.length)
    out = pre === realPre ? [pre] : [{ m: realPre, t: pre }]
    out.push(...hit.segs)
    if (post === realPost) out.push(post)
    else if (post.endsWith(realPost)) out.push({ m: '', t: post.slice(0, post.length - realPost.length) }, realPost)
    else if (post.startsWith(realPost + '.')) out.push(realPost, { m: '', t: post.slice(realPost.length) })
    else out.push({ m: realPost, t: post })
  }
  const merged: Seg[] = []
  for (const s of out) {
    const last = merged[merged.length - 1]
    if (typeof s === 'string') {
      if (!s) continue
      if (typeof last === 'string') merged[merged.length - 1] = last + s
      else merged.push(s)
    } else if (s.m || s.t) {
      if (last && typeof last !== 'string') merged[merged.length - 1] = { m: last.m + s.m, t: last.t + s.t }
      else merged.push(s)
    }
  }
  return merged.map((s) => (typeof s === 'string' ? s : { m: s.m, t: clip(s.t) }))
}

/** A site the user visits often, not a brand from our list. A page can get itself
 *  learned by being opened again and again, so never call one "the real site" or
 *  offer to open it: only say what this address resembles. */
export const learned = (b: Brand | null) => b?.category === 'Your site'

/** One plain sentence on what gives the address away. */
export function reason(v: Pick<Verdict, 'homoglyphs' | 'brand' | 'signals'>, segs: Seg[]): string {
  if (v.homoglyphs.length === 1) return 'The marked letter comes from another alphabet. It only looks like a normal one.'
  if (v.homoglyphs.length) return 'The marked letters come from another alphabet. They only look like normal ones.'
  if (learned(v.brand)) return `It looks like ${v.brand!.domain}, a site you visit often. Check which one you meant.`
  const runs = segs.filter((s) => typeof s !== 'string')
  if (runs.length === 1 && runs[0].m.length === 1 && runs[0].t.length === 1) {
    return `That is ${/\d/.test(runs[0].t) ? 'the number' : 'the letter'} ${runs[0].t}, not the letter ${runs[0].m}.`
  }
  return v.brand ? `The real address is ${v.brand.domain}.` : v.signals[0]?.detail ?? ''
}

/** The words of the full-page warning, the same on our own page and inside a page. */
export function blockWords(v: Verdict | null, segs: Seg[], o: { secrets?: boolean; hiding?: boolean }) {
  const real = learned(v?.brand ?? null) ? null : v?.brand ?? null
  if (o.hiding && v?.level !== 'dangerous') {
    return { title: 'This page tried to hide our warning', real, note: ['An honest page has no reason to do that. Don’t type a password, OTP or card number into it.'] as Kids }
  }
  const title = learned(v?.brand ?? null) ? 'Check this address' : !real ? (v?.level === 'suspicious' && !v.homoglyphs.length ? 'Be careful with this page' : 'This site is not what it seems') : `This ${v!.level === 'dangerous' ? 'is not' : 'may not be'} the real ${real.name}`
  const note: Kids = o.secrets ? [el('strong', '', 'It is asking for your password or OTP right now.'), ' '] : []
  note.push(`${v ? reason(v, segs) : ''} Anything you type here, such as a password, OTP or card number, could be stolen.`.trim())
  return { title, real, note }
}

// ── Drawing ──────────────────────────────────────────────────────────────
type Kids = (Node | string)[]
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: Kids): HTMLElementTagNameMap[K] {
  const e = document.createElementNS('http://www.w3.org/1999/xhtml', tag) as HTMLElementTagNameMap[K] // also right inside an SVG or XML page
  if (cls) e.className = cls
  e.append(...kids)
  return e
}
const svg = (tag: string, at: Record<string, string>) => {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag) as SVGElement
  for (const k in at) e.setAttribute(k, at[k])
  return e
}

/** Text drawn as shapes: a page can replace a font by name, but not these.
 *  Letters we have no shape for (other alphabets) fall back to the system font. */
export function draw(text: string, letters: Letters | null): DocumentFragment {
  const out = document.createDocumentFragment()
  for (const word of text.split(/(?<= )/)) {
    const w = el('span', 'w')
    w.dataset.w = word.trim()
    for (const part of letters ? word.match(/[ -~’…]+|[^ -~’…]+/g) ?? [] : [word]) {
      let x = 0
      const g: SVGElement[] = []
      if (letters?.[part[0]]) {
        for (const c of part) {
          const [adv, d] = letters[c] ?? [0, '']
          g.push(svg('path', { d, transform: `translate(${x})` }))
          x += adv
        }
      } else {
        // Same box and baseline as the shapes, so a foreign letter sits in line.
        const ctx = document.createElement('canvas').getContext('2d')
        if (ctx) ctx.font = '800 100px system-ui, sans-serif'
        x = Math.ceil((ctx?.measureText(part).width ?? part.length * 60) * 10)
        const t = svg('text', { y: '0', style: 'font:800 1000px system-ui,sans-serif;letter-spacing:0;white-space:pre' })
        t.textContent = part
        g.push(t)
      }
      const s = svg('svg', { viewBox: `0 -860 ${x} 1120`, 'aria-hidden': 'true' })
      s.style.width = x / 1000 + 'em'
      s.append(...g)
      w.append(s)
    }
    out.append(w)
  }
  return out
}

export function arrow() {
  const s = svg('svg', { viewBox: '0 0 60 36', class: 'arrow', 'aria-hidden': 'true' })
  s.append(svg('path', { d: 'M3 18h52M40 4l15 14-15 14', fill: 'none', stroke: 'currentColor', 'stroke-width': '6' }))
  return s
}

// ── Motion ───────────────────────────────────────────────────────────────
const OUT = 'cubic-bezier(.16,1,.3,1)'
const hasLinear = () => CSS.supports('transition-timing-function', 'linear(0,1)') // Chrome 113+
/** A spring as a native easing curve, so no animation library is needed. */
export function spring(stiffness: number, damping: number): KeyframeAnimationOptions {
  const w = Math.sqrt(stiffness)
  const z = damping / (2 * w)
  const wd = w * Math.sqrt(1 - z * z)
  const T = 5.2 / (z * w)
  const at = (t: number) => 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + ((z * w) / wd) * Math.sin(wd * t))
  const pts = Array.from({ length: 41 }, (_, i) => (i === 40 ? 1 : +at((T * i) / 40).toFixed(4)))
  return { duration: T * 1000, easing: hasLinear() ? `linear(${pts.join(',')})` : OUT }
}
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
export function animate(e: Element, frames: Keyframe[] | PropertyIndexedKeyframes, o: KeyframeAnimationOptions) {
  return e.animate(frames, { fill: 'both', ...o, ...(calm() ? { duration: 0, delay: 0 } : {}) })
}

export const STAGE_CSS = `
.stage{--pad:clamp(18px,4.6vw,72px);position:relative;display:flex;flex-direction:column;overflow:hidden;width:100%;height:100%;
  background:#000;color:#fff;font:500 16px/1.45 system-ui,-apple-system,sans-serif;text-align:left;box-sizing:border-box;outline:none}
.stage *{box-sizing:border-box}
.stage.small{--pad:18px}
.stage .flood{position:absolute;inset:0;clip-path:circle(0px)}
.stage .top{position:relative;padding:clamp(18px,5.5vh,60px) var(--pad) 0}
.small .top{padding-top:18px}
.stage h1{margin:0;font-weight:800;font-size:clamp(26px,4.5vw,66px);line-height:1.06;letter-spacing:-.02em}
.small h1{font-size:25px}
.stage p{margin:.7em 0 0;font-size:clamp(16px,1.45vw,21px);max-width:46em;text-wrap:pretty}
.small p{font-size:14.5px;margin-top:6px}
.w{display:inline-block;white-space:pre}
.w svg{display:inline-block;height:1.12em;vertical-align:-.26em;fill:currentColor;overflow:visible}
.stage .mid{position:relative;flex:1 1 0;min-height:64px;margin:0 var(--pad);display:flex;align-items:center}
.addr{display:flex;white-space:pre;line-height:1.12;font-weight:800;font-family:system-ui,sans-serif}
.addr>span{flex:none}
.addr .w svg,.addr .w{display:block}.addr .w{display:flex}
.run{position:relative;height:1.12em}
.run b{position:absolute;inset:0;display:flex;justify-content:center;font-weight:inherit;overflow:hidden}
.run .tile{border-radius:.05em}
.run .mask{background:#000;transform-origin:0 0;right:auto}
.links{position:relative;display:flex;gap:10px 28px;flex-wrap:wrap;padding:0 var(--pad) clamp(12px,3vh,26px)}
.quiet{background:none;border:0;padding:6px 0;margin:0;font:inherit;font-size:16px;color:inherit;cursor:pointer;text-decoration:underline;text-underline-offset:4px;text-decoration-thickness:1px}
.stage .fill{position:absolute;inset:0;display:grid;place-items:center;background:#fff;color:#0b0c10;font-weight:800;font-size:clamp(24px,5vw,72px);line-height:1.1;letter-spacing:-.02em}
.quiet:hover{text-decoration-thickness:2px}
.by{margin-left:auto;padding:6px 0;font-size:14px}
@media (max-width:760px){.by{margin-left:0}}
.go{position:relative;flex:none;width:100%;min-height:clamp(72px,18vh,160px);margin:0;padding:12px var(--pad);border:0;border-radius:0;background:#fff;color:#0b0c10;cursor:pointer;
  display:flex;align-items:center;justify-content:space-between;gap:20px;text-align:left;font:800 clamp(20px,3.6vw,52px)/1.1 system-ui,sans-serif;letter-spacing:-.015em}
.small .go{min-height:64px;font-size:20px}
.arrow{flex:none;height:.86em;width:1.44em;transition:transform .45s ${OUT}}
.go:hover .arrow{transform:translateX(.3em)}
.small .go:hover .arrow{transform:translateX(5px)}
.go:focus-visible{outline:4px solid #1747f0;outline-offset:-8px}
.quiet:focus-visible{outline:3px solid #fff;outline-offset:4px}
@media (max-height:420px){.stage:not(.small){overflow-y:auto}.stage:not(.small) .flood{position:fixed}.stage:not(.small) .top{padding-top:14px}
  .stage:not(.small) p{font-size:14px;margin-top:.3em}.stage:not(.small) .mid{flex-shrink:0;overflow:clip}.stage:not(.small) .go{position:sticky;bottom:0;min-height:52px}}
@media (forced-colors:active){.run .tile{outline:3px solid;outline-offset:-3px}.go{border-top:2px solid}}
@media (prefers-reduced-motion:reduce){.arrow{transition:none}}
`

// [spread, tile before, tile after] — a warning stays black with amber tiles:
// calmer than a block, because it only says "may".
const TONE = {
  red: { flood: '#cf1230', tile: ['#cf1230', '#fff'], after: ['#fff', '#cf1230'] },
  amber: { flood: '', tile: ['#ffc02e', '#1c1400'], after: ['#ffc02e', '#1c1400'] },
  blue: { flood: '#1747f0', tile: ['#1747f0', '#fff'], after: ['#1747f0', '#fff'] },
  plain: { flood: '', tile: ['#000', '#fff'], after: ['#000', '#fff'] },
}

export interface Screen {
  host: string // full address, read out by screen readers
  segs: Seg[]
  title: string
  note: Kids
  tone: keyof typeof TONE
  letters: Letters | null
  go?: { label: string; run: () => void; opens?: string }
  links?: { label: string; run: () => void }[]
}

/** Fills `stage` (an empty .stage element) and plays the reveal. Returns a cleanup. */
export function unmask(stage: HTMLElement, s: Screen): () => void {
  const tone = TONE[s.tone]
  const flood = el('div', 'flood')
  flood.style.background = tone.flood
  const h1 = el('h1', '', draw(s.title, s.letters))
  h1.setAttribute('aria-label', s.title)
  const top = el('div', 'top', h1)
  if (s.note.length) top.append(el('p', '', ...s.note))

  const addr = el('div', 'addr')
  addr.setAttribute('role', 'img')
  addr.setAttribute('aria-label', s.host)
  addr.title = s.host
  const runs: { box: HTMLElement; tile: HTMLElement; mask: HTMLElement | null; from: number; to: number }[] = []
  for (const g of s.segs) {
    if (typeof g === 'string') { addr.append(el('span', '', draw(g, s.letters))); continue }
    const tile = el('b', 'tile', el('span', '', draw(g.t, s.letters)))
    tile.style.background = tone.tile[0]
    tile.style.color = tone.tile[1]
    const mask = g.m ? el('b', 'mask', el('span', '', draw(g.m, s.letters))) : null
    const box = el('span', 'run', tile, ...(mask ? [mask] : []))
    addr.append(box)
    runs.push({ box, tile, mask, from: 0, to: 0 })
  }
  const mid = el('div', 'mid', addr)
  stage.append(flood, top, mid)
  if (s.links?.length) {
    stage.append(el('div', 'links', ...s.links.map((l) => {
      const b = el('button', 'quiet', l.label)
      b.type = 'button'
      b.onclick = l.run
      return b
    }), el('span', 'by', 'Warning from Unmaskr, an extension you installed')))
  }
  if (s.go) {
    const go = el('button', 'go', el('span', '', draw(s.go.label, s.letters)), arrow())
    go.type = 'button'
    go.setAttribute('aria-label', s.go.label)
    const { run, opens } = s.go
    go.onclick = () => {
      run()
      if (!opens) return
      const fill = el('div', 'fill', el('div', '', draw(`Opening ${opens}`, s.letters)))
      stage.append(fill)
      animate(fill, { clipPath: [`inset(calc(100% - ${go.offsetHeight}px) 0 0 0)`, 'inset(0)'] }, { duration: 600, easing: OUT })
      setTimeout(() => fill.remove(), 8000) // if the site won't open, give the choices back
    }
    stage.append(go)
    animate(go, { transform: ['translateY(100%)', 'none'] }, spring(170, 22))
  }

  // Sizes in em, so a resize only has to change the text size.
  addr.style.fontSize = '100px'
  const em = (e: Element) => (e as HTMLElement).offsetWidth / 100
  let wide = 0
  let start = 0
  for (const e of addr.children) if (!e.classList.contains('run')) { wide += em(e); start += em(e) }
  for (const r of runs) {
    r.from = r.mask ? em(r.mask.firstElementChild!) : 0
    r.to = Math.max(0.3, em(r.tile.firstElementChild!) + 0.14) // a missing letter leaves an empty gap
    wide += r.to
    start += r.from
    r.box.style.width = r.to + 'em'
    if (r.mask) r.mask.style.width = r.from + 'em'
    else r.box.style.overflow = 'hidden'
  }
  const fit = () => {
    const room = mid.clientWidth / (Math.max(wide, start) * 1.005 || 1)
    addr.style.fontSize = Math.max(9, Math.min(room, mid.clientHeight * 0.8, 260)) + 'px'
  }
  fit()
  const watch = new ResizeObserver(fit)
  watch.observe(stage)

  // 1 a tug, 2 the cover falls, 3 the colour spreads from the first false part.
  const tall = () => stage.clientHeight
  runs.forEach((r, i) => {
    const delay = 700 + i * 170
    animate(r.box, { width: [r.from + 'em', r.to + 'em'] }, { ...(r.to - r.from > 1.5 ? spring(170, 24) : spring(260, 17)), delay }) // a long one must not bounce off screen
    if (r.mask) {
      animate(r.tile, { opacity: [0, 1] }, { duration: 1, delay: delay - 150 })
      animate(r.mask, { color: ['#fff', '#0b0c10'], background: ['#000', '#fff'] }, { duration: 160, delay: delay - 120 })
      animate(r.mask, [
        { transform: 'none', easing: 'ease-in-out' },
        { transform: 'rotate(-2deg)', offset: 0.12, easing: 'ease-in-out' },
        { transform: 'rotate(26deg)', offset: 0.36, easing: 'cubic-bezier(.4,0,.5,1)' },
        { transform: 'rotate(17deg)', offset: 0.5, easing: 'cubic-bezier(.55,0,.9,.5)' },
        { transform: `translate(.25em,${tall()}px) rotate(58deg)`, visibility: 'hidden' },
      ], { duration: 1050, delay: delay - 250 })
    }
    if (tone.flood) animate(r.tile, { background: [tone.tile[0], tone.after[0]], color: [tone.tile[1], tone.after[1]] }, { duration: 140, delay: 1430 })
  })
  let timer = 0
  if (tone.flood) {
    const spread = () => {
      const a = (runs[0]?.box ?? addr).getBoundingClientRect()
      const b = stage.getBoundingClientRect()
      const x = a.left - b.left + a.width / 2
      const y = a.top - b.top + a.height / 2
      const r = Math.hypot(Math.max(x, b.width - x), Math.max(y, b.height - y)) + 4
      animate(flood, { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] }, { duration: 950, easing: OUT })
        .finished.then((an) => { flood.style.clipPath = 'none'; an.cancel() }, () => {}) // stays full after a resize
    }
    if (calm()) spread()
    else timer = window.setTimeout(spread, runs.length ? 1420 : 350)
  }
  return () => {
    clearTimeout(timer)
    watch.disconnect()
    stage.replaceChildren()
  }
}
