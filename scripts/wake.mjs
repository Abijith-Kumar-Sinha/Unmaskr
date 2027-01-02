// Does Unmaskr still answer after Chrome has put its worker to sleep (about 30 s)? And can a web page
// find Unmaskr through wake.html? Playwright keeps the worker awake, so e2e.py can't see the first.
// Usage: node scripts/wake.mjs [chrome.exe] [extension folder] [--link | --page] [--away] [--nosleep] [--busy]
// --busy keeps one core busy from the click on. Start it pinned to one core, so that the browser has to
// share it, and the worker's low priority shows every time:  start /affinity 400 /b /wait node scripts/wake.mjs --busy
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const args = process.argv.slice(2), paths = args.filter((a) => !a.startsWith('--')), PW = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright')
const chrome = paths[0] ?? join(PW, readdirSync(PW).filter((d) => /^chromium-\d/.test(d)).sort().at(-1), 'chrome-win64', 'chrome.exe')
const ext = resolve(paths[1] ?? 'extension-dist')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const until = async (f, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return Date.now() - t; await sleep(50) } return null }
let bad = 0, busy = null
const say = (ok, ...what) => { bad += !ok; console.log(ok ? 'ok  ' : 'FAIL', ...what) }

const LINK = '<a href="https://hdfcbank-kyc.xyz/">hdfcbank-kyc.xyz</a>'
const web = createServer((_, r) => r.setHeader('content-type', 'text/html').end(`<!doctype html><title>Inbox</title><p>${LINK}</p><p id="late"></p>`)).listen(0, '127.0.0.1')
await new Promise((r) => web.once('listening', r))
const home = `http://localhost:${web.address().port}/`
const probe = createServer().listen(0, '127.0.0.1'); await new Promise((r) => probe.once('listening', r))
const port = probe.address().port; await new Promise((r) => probe.close(r))
const p = spawn(chrome, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'unmaskr-wake'))}`, `--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' })
try {
  const json = (what, method = 'GET') => fetch(`http://127.0.0.1:${port}/json/${what}`, { method }).then((r) => r.json()).catch(() => null)
  const workers = async () => ((await json('list')) ?? []).filter((t) => t.type === 'service_worker' && /background\.js$/.test(t.url))
  await until(async () => (await workers()).length, 20000); await sleep(500)
  const id = (await workers())[0]?.url.split('/')[2], tab = await json('new?' + encodeURIComponent(home), 'PUT')
  const ws = new WebSocket(tab.webSocketDebuggerUrl), waiting = new Map(); let n = 0
  await new Promise((r) => { ws.onopen = r }); ws.onmessage = (e) => { const d = JSON.parse(e.data); waiting.get(d.id)?.(d.result) }
  const send = (method, params) => new Promise((r) => { waiting.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); setTimeout(() => r(null), 4000) })
  const run = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }))?.result?.value
  const marks = () => run("document.querySelectorAll('.pg-flag').length"), url = async () => (await json('list'))?.find((t) => t.id === tab.id)?.url ?? ''
  console.log((await json('version')).Browser)
  say((await until(async () => (await marks()) >= 1, 20000)) !== null, 'a bad link is marked')
  const seen = await run(`Promise.all(['wake.html', 'popup.html', 'icons/icon16.png'].flatMap((f) => { const u = 'chrome-extension://${id}/' + f, tag = (t, k) => new Promise((r) => { const e = document.createElement(t); e.onload = () => r(f + ' by ' + t); e.onerror = () => r(''); e[k] = u; if (t === 'link') e.rel = 'stylesheet'; document.head.append(e) }); return [fetch(u).then(() => f + ' by fetch', () => ''), tag('script', 'src'), tag('link', 'href')] })).then((a) => a.filter(Boolean).join(' '))`)
  say(seen === '', 'a web page cannot find Unmaskr by its fixed address', seen)
  const kids = () => run('document.documentElement.children.length'), before = await kids()
  if (!args.includes('--nosleep')) {
    const away = args.includes('--away') // another tab is in front meanwhile
    if (away) { await json('new?about:blank', 'PUT'); await sleep(300); say((await run('document.visibilityState')) === 'hidden', 'another tab is in front') }
    const slept = await until(async () => !(await workers()).length, 40000)
    console.log(`    after 40 s with the page ${away ? 'hidden' : 'on screen'} the worker`, slept === null ? 'is still awake' : 'is asleep')
    if (args.includes('--busy')) { busy = spawn(process.execPath, ['-e', 'const t = Date.now(); while (Date.now() - t < 25000);'], { stdio: 'ignore' }); await sleep(700) }
    if (away) { await fetch(`http://127.0.0.1:${port}/json/activate/${tab.id}`); await sleep(1500) } // a moment to look at the page
    if (!args.includes('--page')) {
      await run(`document.getElementById('late').innerHTML = '${LINK.replace('kyc', 'help').replace('kyc', 'help')}'`)
      const ms = await until(async () => (await marks()) >= 2, 20000); say(ms !== null && ms < 4000, 'a new link is marked after the sleep:', ms ?? 'never', 'ms')
      await sleep(300); say((await kids()) === before, 'our frame is gone again')
    } else {
      await send('Page.navigate', { url: home + '?2#unmaskr-test=hdfcbank-kyc.xyz' })
      const ms = await until(async () => (await url()).includes('blocked.html'), 20000); say(ms !== null && ms < 4000, 'a fake page is stopped after the sleep:', ms ?? 'never', 'ms')
    }
  }
} finally { busy?.kill(); p.kill(); web.close() }
console.log(bad ? `${bad} FAILED` : 'ALL OK')
process.exit(bad ? 1 : 0)
