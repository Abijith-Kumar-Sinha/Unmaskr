"""End-to-end check: the built extension in a real Chromium, on real host names.

  npm run build:ext && python scripts/e2e.py [--headed]

Every request is answered locally (Playwright routing), so no phishing site is ever
contacted. Needs: pip install playwright && playwright install chromium.
(Branded Chrome 137+ ignores --load-extension, hence channel="chromium".)
"""
import pathlib, sys, tempfile, time
sys.stdout.reconfigure(encoding='utf-8')
from playwright.sync_api import sync_playwright

EXT = str(pathlib.Path(__file__).resolve().parent.parent / "extension-dist")
PAGE = "<!doctype html><title>x</title><h1>Hello</h1>"
LINKS = PAGE + ''.join(f'<p><a href="http://{h}">link {i}</a></p>' for i, h in enumerate(
    ["g00gle-login.xyz", "netflix-billing.vercel.app", "wikipedia.org", "my-portfolio.vercel.app",
    'icicibank.onelink.me/x?pid=1', 'icicibank.onelink.me/x?af_r=http%3A%2F%2Fsecure-paypal.xyz%2F', 'paypal.onelink.me/x?af_r=https%3A%2F%2Fwikipedia.org%2F']))
LOGIN = '<!doctype html><title>PayPal: log in</title><h1>PayPal</h1><form><input type="email"><input type="password"></form>'

# url -> what must appear: 'block' screen, 'any' warning, or None
CASES = {
    "http://secure-paypal.xyz/": "block",
    "http://xn--pypal-4ve.com/": "block",                 # Cyrillic a
    "http://paypal.com.account-check.xyz/": "block",
    "http://appleid-login.vercel.app/": "block",
    "http://google.sn.cn/": "any",                         # RT-27
    "http://g00gle-login.xyz/": "any",
    "http://www.google.co.in/": None,
    "http://capitalonetravel.com/": None,
    "http://my-portfolio.vercel.app/": None,
    "http://sbi.bank.in/": None,
    "http://xn--e1aybc.xn--p1acf/": None,                  # a plain Cyrillic site (RT-28)
}
SEEN = "() => { const e = [...document.querySelectorAll('[data-reason]')].map(x => x.dataset.reason); return e.join(' | ') }"

def main():
    bad = 0
    with sync_playwright() as p, tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as d:
        ctx = p.chromium.launch_persistent_context(d, channel="chromium", headless="--headed" not in sys.argv,
            args=[f"--disable-extensions-except={EXT}", f"--load-extension={EXT}"])
        ctx.route("**/*", lambda r: r.fulfill(content_type="text/html",
            body=LINKS if "links.example" in r.request.url else LOGIN if "/login-page" in r.request.url else PAGE))
        sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker", timeout=30000)
        page = ctx.new_page()
        def visit(url, want):
            page.goto(url)
            t = time.time()
            got = ""
            while time.time() - t < (4 if want is None else 25) and not got:
                page.wait_for_timeout(100); got = page.evaluate(SEEN)
            ms = int((time.time() - t) * 1000)
            badge = sw.evaluate("async () => { const [t] = await chrome.tabs.query({active: true, lastFocusedWindow: true}); return t ? chrome.action.getBadgeText({tabId: t.id}) : '' }")
            ok = (not got and not badge) if want is None else got.startswith("block") if want == "block" else bool(got or badge)
            print("ok  " if ok else "FAIL", f"{url:42} want={want} badge={badge!r} {ms} ms  {got[:90]}")
            return ok
        for url, want in CASES.items(): bad += not visit(url, want)
        bad += not visit("http://random-shop-page.com/login-page", "any")   # brand-named login on a stranger's site
        page.goto("http://links.example/"); page.wait_for_timeout(2500)
        flags = page.evaluate("() => [...document.querySelectorAll('a')].map(a => !!(a.querySelector('.pg-flag') || a.nextElementSibling?.classList.contains('pg-flag')))")
        ok = flags == [True, True, False, False, False, True, True]; bad += not ok
        print("ok  " if ok else "FAIL", "link badges", flags)
        # "Go to the real PayPal", on a page that cancels every navigation it can see
        page.goto("http://secure-paypal.xyz/"); page.wait_for_selector("#unmaskr-host", state="attached", timeout=25000); page.wait_for_timeout(900)
        page.evaluate("() => navigation.addEventListener('navigate', e => e.cancelable && e.preventDefault())")
        size = page.viewport_size; page.mouse.click(300, size["height"] - 40); page.wait_for_timeout(1500)
        ok = page.url == "https://paypal.com/"; bad += not ok
        print("ok  " if ok else "FAIL", "go to the real site ->", page.url)
        # RT-45: a site "learned" by being opened often is never offered as the real one
        sw.evaluate("() => chrome.storage.local.set({pg_visits: {'sunnydale-bank.com': {count: 9, sld: 'sunnydale-bank'}}})")
        page.goto("http://sunnyda1e-bank.com/"); page.wait_for_timeout(1500); got = page.evaluate(SEEN)
        ok = "Check this address" in got and "real" not in got; bad += not ok
        print("ok  " if ok else "FAIL", "learned site is not called real:", got[:110])
        page.goto("http://reload-me.com/"); page.wait_for_timeout(500)
        for _ in range(4): page.reload(); page.wait_for_timeout(250)
        n = sw.evaluate("async () => (await chrome.storage.local.get('pg_visits')).pg_visits['reload-me.com']?.count")
        ok = n == 1; bad += not ok
        print("ok  " if ok else "FAIL", "five loads in a day count as", n)
        ctx.close()
    print("ALL OK" if not bad else f"{bad} FAILED"); sys.exit(bool(bad))
main()
