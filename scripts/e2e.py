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
A = lambda href, text='link': f'<p><a href="{href}">{text}</a></p>'
# (link, does it get a badge?)
BADGES = [
    (A("http://g00gle-login.xyz"), True), (A("http://netflix-billing.vercel.app"), True), (A("http://wikipedia.org"), False),
    (A("http://kervzani-zulkari-velmuko.pages.dev"), True), (A("http://green-energy-blog.pages.dev"), False),   # a made-up name
    (A("http://my-portfolio.vercel.app"), False), (A("http://icicibank.onelink.me/x?pid=1"), False),
    (A("http://icicibank.onelink.me/x?af_r=http%3A%2F%2Fsecure-paypal.xyz%2F"), True),
    (A("http://paypal.onelink.me/x?af_r=https%3A%2F%2Fwikipedia.org%2F"), True),
    (A("https://www.google.com/url?q=https%3A%2F%2Fl.facebook.com%2Fl.php%3Fu%3Dhttps%253A%252F%252Fsecure-paypal.xyz%252F"), True),  # wrapped twice
    (A("https://www.hdfc.bank.in/", "www.hdfcbank.com"), False),            # the bank's new address
    (A("https://onlinesbi.sbi.bank.in/", "www.onlinesbi.sbi"), False),
    (A("https://evil-shop.top/", "www.hdfcbank.com"), True),
    (A("https://evil-shop.top/", "hdfc.bank.in"), True),
    ('<p><svg width="80" height="20"><a href="http://secure-paypal.xyz"><text y="15">pay</text></a></svg></p>', True),   # RT-68: drawings and pictures
    ('<p><map name="m"><area href="http://secure-paypal.xyz"></map></p>', True),
    ('<div contenteditable>' + A("http://secure-paypal.xyz") + '</div>', False),  # a mail being written
]
PAGES = {
    "links.example": PAGE + ''.join(h for h, _ in BADGES),
    "/paypal-login": '<!doctype html><title>PayPal: log in</title><h1>PayPal</h1><form><input type="email"><input type="password"></form>',
    "/hdfc-login": '<!doctype html><title>Welcome to HDFC Bank NetBanking</title><input type="password">',
    "/school-login": '<!doctype html><title>Apple Valley School | Online Booking</title><h1>Apple Valley School</h1><p>Book a parent evening. Choose a teacher and a time, then log in with the code from your letter. Questions? Ring the school office.</p><a href="/term-dates">Term dates</a> <a href="/staff">Our staff</a><input type="password">',
    "/mail-login": '<!doctype html><title>Outlook</title><input type="password">',
    "/secret-login": '<!doctype html><title>PayPal: log in</title><input type="text" style="-webkit-text-security:disc">',
    "/faq": '<!doctype html><title>Help</title>' + '<details><summary>Q</summary>A</details>' * 12,
    "/frame-login": '<!doctype html><title>PayPal: log in</title><iframe src="/school-login"></iframe>',
    "/shadow-login": '<!doctype html><title>PayPal: log in</title><div id="h"></div><script>h.attachShadow({mode: "closed"}).innerHTML = "<input type=password>"</script>',
    "/nested-login": '<!doctype html><title>PayPal: log in</title><iframe src="/frame-login"></iframe>',               # a frame in a frame
    "/framed-shadow": '<!doctype html><title>PayPal: log in</title><iframe src="/shadow-login"></iframe>',              # a component in a frame
    "/deep-login": '<!doctype html><title>PayPal: log in</title><div id="h"></div><script>let e = h; for (let i = 0; i < 40; i++) { const s = e.attachShadow({mode: "closed"}); e = document.createElement("div"); s.append(e) } e.innerHTML = "<input type=password>"</script>',
    "/object-login": '<!doctype html><title>PayPal: log in</title><object type="text/html" data="/school-login" width="400" height="200"></object>',
    "/embed-login": '<!doctype html><title>PayPal: log in</title><embed type="text/html" src="/school-login" width="400" height="200">',
    "/unhide-login": '<!doctype html><title>PayPal: log in</title><iframe src="/unhide-part"></iframe>',
    "/unhide-part": '<!doctype html><div id="d" hidden><input type="password"></div><script>setTimeout(() => d.hidden = false, 2000)</script>',
    "/late-login": '<!doctype html><title>PayPal: log in</title><iframe src="/late-part"></iframe>',
    "/late-part": '<!doctype html><body><script>setTimeout(() => document.body.innerHTML = "<input type=password>", 2500)</script>',
    "/wallet": '<!doctype html><meta charset="utf-8"><title>MetaMask® Login | Getting started with MetaMask</title><h1>MetaMask</h1><a href="/next">Continue</a>',
    "/late-wallet": '<!doctype html><title>MetaMask Login</title><h1>MetaMask</h1><script>setTimeout(() => document.body.insertAdjacentHTML("beforeend", "<input type=password>"), 2000)</script>',
    "/blog-post": '<!doctype html><title>How to recover your WhatsApp account | Tips for Mum</title><h1>How to recover your WhatsApp account</h1><p>Posted on 3 March. If you have lost your phone, first ask your network for a new SIM. Then install WhatsApp again and enter your number. A code comes by SMS. Never share this code with anybody.</p><a href="/about">About</a> <a href="/archive">Older posts</a>',
    "/slides": '<!doctype html><title>AT&T Mail - Google Slides</title><h1>AT&T</h1>',
    "/form-window": '<!doctype html><title>Shop</title><div style="position:fixed;top:60px;width:400px;height:300px"><div>accounts.google.com</div><form><input type="hidden" name="parentElement"><iframe src="/frame"></iframe></form></div>',
    "hog.example": """<!doctype html><script>const r = () => Array.from({length: 5}, () => 'bcdfghjklmnpqrstvwxz'[Math.random() * 20 | 0]).join('')
const add = () => document.body.replaceChildren(...Array.from({length: 3000}, () => Object.assign(document.createElement('a'), {textContent: 'x ', href: 'http://' + Array.from({length: 40}, r).join('-') + '.pages.dev/'})))
onload = () => { add(); setInterval(add, 1500) }</script><body>""",
    "/typed": '<!doctype html><title>x</title><div style="position:fixed"><input id="t"><input id="p" type="password"><iframe src="/frame"></iframe></div>',
    "/two-links": '<!doctype html><title>Inbox</title><a id="again" href="http://secure-paypal.icu/a">Your parcel</a>',
    "/bounce-clicked": '<!doctype html><title>Offer</title><a id="again" href="http://secure-paypal.icu/d" onclick="sessionStorage.on = 1">Claim</a><script>addEventListener("pageshow", () => sessionStorage.on && setTimeout(() => location.href = "http://secure-paypal.icu/d", 150))</script>',
    "/bounce-now": '<!doctype html><title>One moment</title><script>addEventListener("pageshow", () => setTimeout(() => location.href = "http://secure-paypal.icu/b", 150))</script>',
    "/bounce-later": '<!doctype html><title>One moment</title><script>addEventListener("pageshow", () => setTimeout(() => location.href = "http://secure-paypal.icu/c", 2600))</script>',
    "/appeal": '<!doctype html><title>Business Help Center | Privacy Policy</title><h1>Privacy Center</h1><img alt="warning icon" src="/i.png"><p>We have scheduled the removal of your page. Your account has been restricted because it goes against our Community Standards. If you believe this is a mistake, submit an appeal within 24 hours or your account will be permanently disabled.</p><form action="send.php"><input name="full_name" placeholder="Full name"><input type="email" name="email" placeholder="Business email address"><input type="tel" name="phone" placeholder="Phone number"><button>Submit</button></form>',
    "/appeal-form": '<!doctype html><title>Business Help Center | Privacy Policy</title><h1>Privacy Center</h1><p>We have scheduled the removal of your page. Your account has been restricted because it goes against our Community Standards. If you believe this is a mistake, submit within 24 hours or your account will be permanently disabled.</p><form action="send.php"><input name="getAttribute" placeholder="Full name"><input type="email" name="checkVisibility" placeholder="Business email address"><input type="tel" name="parentElement" placeholder="Phone number"><button>Submit</button></form>',
    "/stuffed": '<!doctype html><title>Business Help Center | Privacy Policy</title><h1>Privacy Center</h1><div style="opacity:0">' + "Green Valley College admissions departments library placements alumni events research. " * 30 + '</div><p>We have scheduled the removal of your page. Your account has been restricted because it goes against our Community Standards. If you believe this is a mistake, submit an appeal within 24 hours or your account will be permanently disabled.</p><form><input name="n" placeholder="Full name"><input type="email" name="email" placeholder="Business email address"><button>Submit</button></form>' + "".join(f'<img src="http://{"a." * 120}h{i}.com/">' for i in range(500)),
    "/webmail": '<!doctype html><title>Webmail Login</title><form><input name="email"><input type="password" name="pass" placeholder="Pâssword"></form><p>Your mailbox is almost full. Verify your e-mail account now to keep receiving messages.</p>',
    "/contact": '<!doctype html><title>Sunrise Bakery | Contact us</title><h1>Contact us</h1><p>We bake bread and cakes every morning in Jayanagar. Send us a message and we will write back.</p><a href="/menu">Menu</a> <a href="/about">About</a><form><input name="name" placeholder="Your name"><input type="email" name="email" placeholder="Email"><button>Send</button></form>',
    "/college-login": '<!doctype html><title>Student Login | Green Valley College</title><h1>Student Login</h1><p>Green Valley College of Engineering, Mysuru. Admissions Departments Library Placements</p><a href="/admissions">Admissions</a> <a href="/library">Library</a><form><input name="usn" placeholder="USN"><input type="password" name="pwd" placeholder="Password"><button>Login</button></form>',
    "/project-login": '<!doctype html><title>TaskFlow | Login</title><link rel="icon" href="/favicon.ico"><h1>Welcome back</h1><p>Log in to manage your tasks</p><form action=""><input type="email" name="email" placeholder="Enter your email"><input type="password" name="password" placeholder="Enter your password"><button>Login</button></form><p>Don’t have an account? <a href="/signup">Sign up</a></p>',
    "/insights": '<!doctype html><title>aytm | Agile consumer insights for curious minds</title><h1>Market research made easy</h1><p>Solutions Overview Center Products Pricing Resources Customers. Ask your customers what they think.</p><a href="/a">Pricing</a><a href="/b">Customers</a>',
    "/login-insights": '<!doctype html><title>aytm | Agile consumer insights for curious minds</title><h1>Log in to aytm</h1><p>Solutions Overview Center Products Pricing Resources Customers.</p><input type="password">',
    "/parked": '<!doctype html><title>aytm.com - aytm Resources and Information</title><h1>aytm.com</h1>',
    "/form": '<!doctype html><title>x</title><form method="post" action="http://secure-paypal.xyz/posted"><button>Pay</button></form>',
}
# url -> what must appear: 'block' (the tab moves to our page), 'bar', or None
CASES = {
    "http://secure-paypal.xyz/": "block",
    "http://xn--pypal-4ve.com/": "block",                 # Cyrillic a
    "http://paypal.com.account-check.xyz/": "block",
    "http://appleid-login.vercel.app/": "block",
    "http://hdfc.bank.in.verify-kyc.top/": "block",        # RT-48
    "http://google.sn.cn/": "bar",                         # RT-27
    "http://google.sn.cn/paypal-login": "block",           # doubtful address + asks for a password
    "http://g00gle-login.xyz/": "block",
    "http://outlook-login.com/": "bar",
    "http://random-shop-page.com/paypal-login": "bar",     # a brand's login on a stranger's site
    "http://random-shop-page.com/secret-login": "bar",     # RT-54: a password box in disguise
    "http://kervzani-zulkari-velmuko.pages.dev/": "bar",   # a made-up name on pages.dev
    "http://kervzani-zulkari-velmuko.pages.dev/school-login": "block",   # …that asks for a password
    "http://green-energy-blog.pages.dev/school-login": None,
    "http://random-shop-page.com/frame-login": "bar",      # RT-67: the password box in a frame…
    "http://random-shop-page.com/shadow-login": "bar",     # …or in a closed web component
    "http://random-shop-page.com/nested-login": "bar",
    "http://random-shop-page.com/framed-shadow": "bar",
    "http://random-shop-page.com/deep-login": "bar",
    "http://random-shop-page.com/object-login": "bar",
    "http://random-shop-page.com/embed-login": "bar",
    "http://random-shop-page.com/unhide-login": "bar",
    "http://random-shop-page.com/late-login": "bar",       # added to the frame later
    "http://google.sn.cn/shadow-login": "block",
    "http://random-shop-page.com/form-window": "bar",      # RT-66: a form that hides its own parent
    "http://some-page.webflow.io/wallet": "bar",           # a brand's name on a free page, no password box yet
    "http://kervzani-zulkari-velmuko.pages.dev/late-wallet": "block",   # the bar first, then a password box
    "http://docs.google.com./slides": "bar",               # the same site, written with a dot at the end
    "http://some-page.webflow.io/blog-post": None,         # only mentions one
    "http://some-page.webflow.io/school-login": "bar",     # a password on a page builder
    "http://docs.google.com/slides": "bar",                # anyone can publish there
    "http://docs.google.com/blog-post": None,
    "http://random-shop-page.com/wallet": "bar",           # its own address and no password box, but it says it is MetaMask
    "http://random-shop-page.com/school-login": None,
    "http://help-review-9921.click/appeal": "bar",         # the page checker: a fake help centre that names nobody
    "http://help-review-9921.click/appeal-form": "bar",    # RT-73: a form that hides its own functions
    "http://help-review-9921.click/stuffed": "bar",        # RT-74, RT-75: an honest page hidden inside, and hundreds of long addresses
    "http://random-shop-page.com/webmail": "bar",
    "http://sunrise-bakery.in/contact": None,              # …and ordinary pages with a form
    "http://greenvalleycollege.in/college-login": None,
    "http://taskflow.vercel.app/project-login": None,      # a student's own project
    "http://aytm.com/insights": None,                      # a real company, one letter from Paytm
    "http://aytm.com/login-insights": "bar",               # …but a password always gets the warning
    "http://aytm.com/parked": "bar",
    "http://aytm.com/": "bar",
    "http://mail.some-company.com/mail-login": None,
    "http://netbanking.hdfc.bank.in/hdfc-login": None,
    "http://192.168.1.1/paypal-login": None,               # your own network
    "http://www.google.co.in/": None,
    "http://capitalonetravel.com/": None,
    "http://my-portfolio.vercel.app/": None,
    "http://sbi.bank.in/": None,
    "http://xn--e1aybc.xn--p1acf/": None,                  # a plain Cyrillic site (RT-28)
}
SEEN = "() => [...document.querySelectorAll('[data-reason]')].map(x => x.dataset.reason).join(' | ')"
STOPPED = "blocked.html"
H1 = "() => { const h = document.querySelector('h1'); return h.getAttribute('aria-label') || h.innerText }"

def main():
    bad = 0
    def say(ok, *what):
        nonlocal bad
        bad += not ok
        print("ok  " if ok else "FAIL", *what, flush=True)
    with sync_playwright() as p, tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as d:
        ctx = p.chromium.launch_persistent_context(d, channel="chromium", headless="--headed" not in sys.argv,
            args=[f"--disable-extensions-except={EXT}", f"--load-extension={EXT}"])
        ctx.set_default_timeout(8000)
        def serve(r):
            r.fulfill(content_type="text/html", body=next((v for k, v in PAGES.items() if k in r.request.url), PAGE))
        ctx.route("http*://**/*", serve)
        sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker", timeout=30000)
        badge_of = "async () => { const [t] = await chrome.tabs.query({active: true, lastFocusedWindow: true}); return t ? chrome.action.getBadgeText({tabId: t.id}) : '' }"
        page = ctx.new_page()
        def open_(url, pg=None):
            try: (pg or page).goto(url, wait_until="commit")
            except Exception as e:
                if "ERR_ABORTED" not in str(e) and "interrupted" not in str(e): raise   # the tab was moved to our page
        def until(f, s=6.0):
            t = time.time()
            while not f() and time.time() - t < s: page.wait_for_timeout(50)
            return bool(f())
        stopped = lambda: STOPPED in page.url
        def seen():
            try: return page.evaluate(SEEN)
            except Exception: return ""                     # moving between pages

        # --cases and --rest are the two halves, to run side by side
        for url, want in ({} if "--rest" in sys.argv else CASES).items():
            open_(url); t = time.time()
            if want == "block": until(stopped)
            elif want == "bar": until(seen)
            else: page.wait_for_timeout(1300)
            ms = int((time.time() - t) * 1000); until(lambda: bool(sw.evaluate(badge_of)) == bool(want), 1.5); badge = sw.evaluate(badge_of)
            got = "block" if stopped() else "bar" if seen() else None
            say(got == want and bool(badge) == bool(want), f"{url:46} want={want} badge={badge!r} {ms} ms  {seen()[:80] if got == 'bar' else page.title() if got else ''}")

        if "--cases" in sys.argv: ctx.close(); print("ALL OK" if not bad else f"{bad} FAILED"); sys.exit(bool(bad))
        # The warning page: go back, open it anyway (this tab and site only), the real site, help
        page.goto("http://wikipedia.org/"); open_("http://secure-paypal.xyz/a"); until(stopped)
        page.get_by_text("Go back", exact=True).click(); say(until(lambda: "wikipedia" in page.url), "'Go back' ->", page.url)
        open_("http://secure-paypal.xyz/a"); until(stopped); page.get_by_text("Open it anyway").click()
        say(until(lambda: page.url == "http://secure-paypal.xyz/a"), "'Open it anyway' ->", page.url)
        page.goto("http://secure-paypal.xyz/b"); page.wait_for_timeout(900); say(not stopped() and not seen(), "…and it stays open in this tab")
        # 'Go back' always lands on the page the fake was opened from, however often the same one is opened...
        pg = ctx.new_page(); at = lambda: STOPPED in pg.url
        pg.goto("http://wikipedia.org/start"); pg.goto("http://some-inbox.com/two-links")
        for i in range(3):
            pg.click("#again"); until(at); pg.get_by_text("Go back", exact=True).click()
            say(until(lambda: "two-links" in pg.url, 3) and (pg.wait_for_timeout(400) or "two-links" in pg.url), f"same fake opened again ({i + 1}), 'Go back' ->", pg.url)
        # ...but a page that only sends you on to the fake is passed over the second time.
        for wait in ("now", "later", "clicked"):
            pg.goto("http://wikipedia.org/start"); open_(f"http://some-inbox.com/bounce-{wait}", pg)
            if wait == "clicked": pg.click("#again")
            until(at)
            pg.get_by_text("Go back", exact=True).click(); pg.wait_for_timeout(700); until(at); pg.wait_for_timeout(300)
            pg.get_by_text("Go back", exact=True).click()
            say(until(lambda: "wikipedia" in pg.url), f"a page that redirects to the fake ({wait}) is passed over ->", pg.url)
        pg.close()
        other = ctx.new_page(); open_("http://secure-paypal.xyz/b", other); other.wait_for_timeout(900)
        say(STOPPED in other.url, "…but not in another tab"); other.close()
        open_("http://xn--pypal-4ve.com/"); until(stopped); page.locator("button.go").click()
        say(until(lambda: page.url == "https://paypal.com/"), "'Go to the real PayPal' ->", page.url)
        open_("http://paypal.com.account-check.xyz/"); until(stopped)
        with ctx.expect_page() as pop: page.get_by_text("I already typed something here").click()
        pop.value.wait_for_load_state(); say("Call your bank" in pop.value.content(), "'I already typed something here' ->", pop.value.title())
        want = {"IN": "1930", "US": "reportfraud.ftc.gov", "GB": "159", "CA": "reportcyberandfraud.canada.ca", "AU": "cyber.gov.au", "SG": "1799", "AE": "u.ae", "": "Tell the police"}
        wrong = [k for k, w in want.items() if pop.value.select_option("select", k) is None or w not in pop.value.inner_text("ol")]
        say(not wrong and pop.value.locator("option").count() == len(want), "the help page has steps for each country", wrong); pop.value.close()
        # A form stopped by mistake is not lost. (Answered requests skip the browser's cache, so it is
        # sent again here; in a normal browser it comes back from the cache, or Chrome asks first.)
        pay = ctx.new_page(); pay.goto("http://shop.example/form"); pay.click("button"); pay.wait_for_timeout(1200); was = STOPPED in pay.url
        if was: pay.get_by_text("Open it anyway").click(); pay.wait_for_timeout(1500)
        say(was and pay.url == "http://secure-paypal.xyz/posted", "a form that was sent is not lost ->", pay.url); pay.close()
        # Marked as safe elsewhere, or paused, while the warning is showing: the page opens
        open_("http://xn--pypal-4ve.com/x"); until(stopped); sw.evaluate("() => chrome.storage.local.set({pg_enabled: false})")
        say(until(lambda: page.url == "http://xn--pypal-4ve.com/x"), "paused while stopped ->", page.url)
        page.goto("http://google.sn.cn/"); page.wait_for_timeout(700); say(not seen(), "paused: no warning")
        page.evaluate("() => { for (let i = 0; i < 5; i++) document.body.append(document.createElement('p')) }"); page.wait_for_timeout(1200)
        say(not seen(), "paused: nothing comes back when the page changes")
        sw.evaluate("() => chrome.storage.local.set({pg_enabled: true})"); say(until(seen), "switched on again: the bar is back")

        # RT-65: a tab full of slow links must not hold up the warning in another tab
        hog = ctx.new_page(); hog.goto("http://hog.example/"); hog.wait_for_timeout(1200); slow = []
        for _ in range(4):
            other = ctx.new_page(); t = time.time(); open_("http://secure-paypal.xyz/", other)
            while STOPPED not in other.url and time.time() - t < 12: other.wait_for_timeout(20)
            slow.append(round(time.time() - t, 2)); other.close()
        hog.close(); say(max(slow) < 1.5, "warnings while another tab floods the checker, seconds:", slow)

        page.goto("http://links.example/"); page.wait_for_timeout(1500)
        flags = page.evaluate("() => [...document.querySelectorAll('a,area')].map(a => !!(a.ownerSVGElement ?? a).nextElementSibling?.classList.contains('pg-flag'))")
        wrong = [h for (h, want), got in zip(BADGES, flags) if want != got]
        say(not wrong, f"{len(flags)} link badges", wrong)
        page.evaluate("() => { document.links[2].href = 'http://secure-paypal.xyz/' }"); 
        say(until(lambda: page.evaluate("() => !!document.links[2].nextElementSibling?.classList.contains('pg-flag')")), "a link given a new address is checked again")

        # Learning is off until asked for: nothing is written down
        say(not sw.evaluate("async () => (await chrome.storage.local.get('pg_visits')).pg_visits"), "no list of opened sites is kept by default")
        # RT-45: a site "learned" by being opened often is never offered as the real one
        sw.evaluate("() => chrome.storage.local.set({pg_learn: true, pg_visits: {'sunnydale-bank.com': {count: 9, sld: 'sunnydale-bank'}}})")
        page.goto("http://sunnyda1e-bank.com/"); until(seen); got = seen()
        say("Check this address" in got and "real" not in got, "learned site is not called real:", got[:110])
        page.goto("http://reload-me.com/"); page.wait_for_timeout(400)
        for _ in range(4): page.reload(); page.wait_for_timeout(200)
        n = sw.evaluate("async () => (await chrome.storage.local.get('pg_visits')).pg_visits['reload-me.com']?.count")
        say(n == 1, "five loads in a day count as", n)

        # The popup, opened over a stopped page and over a page with the yellow bar, says the same as the page
        def over(url, ready):
            open_(url); until(ready)
            with ctx.expect_page() as got: sw.evaluate("() => { chrome.tabs.create({url: 'popup.html', active: false}) }")
            got.value.wait_for_selector("h1"); got.value.wait_for_timeout(600)
            return got.value, got.value.evaluate(H1)
        pop, got = over("http://secure-paypal.xyz/pop", stopped); say(got == "This is not the real PayPal", "popup over a stopped page ->", got)
        pop.get_by_text("Mark it as safe").click(); say(until(lambda: page.url == "http://secure-paypal.xyz/pop"), "…'Mark it as safe' there opens the site ->", page.url); pop.close()
        sw.evaluate("() => chrome.storage.local.remove('pg_allow')")
        pop, got = over("http://random-shop-page.com/paypal-login", seen); say(got == "Be careful on this page", "popup over a yellow-bar page ->", got); pop.close()
        pop, got = over("http://kervzani-zulkari-velmuko.pages.dev/", seen); say(got == "Be careful with this address", "popup over a made-up name ->", got); pop.close()
        pop, got = over("http://aytm.com/insights", lambda: page.wait_for_timeout(900) or True); say(got == "This is not Paytm" and pop.get_by_text("Mark it as safe").count() == 0, "popup over a real site with a similar name ->", got); pop.close()
        pop, got = over("http://random-shop-page.com/paypal-login", seen); mail = pop.get_by_role("link", name="Tell us").get_attribute("href")
        say(mail.startswith("mailto:unmaskr.support@gmail.com?") and "Website%3A%20random-shop-page.com%0A" in mail and "paypal-login" not in mail, "'Tell us' names the site, not the page ->", mail[:120]); pop.close()
        # Refreshing the warning page: the popup still knows it
        open_("http://secure-paypal.xyz/f5"); until(stopped); page.reload(); page.wait_for_timeout(800)
        with ctx.expect_page() as got: sw.evaluate("() => { chrome.tabs.create({url: 'popup.html', active: false}) }")
        got.value.wait_for_selector("h1"); got.value.wait_for_timeout(600); h = got.value.evaluate(H1); say(h == "This is not the real PayPal", "popup after F5 on the warning ->", h); got.value.close()
        # An ordinary FAQ list under the yellow bar is not 'hiding our warning'
        page.goto("http://google.sn.cn/faq"); until(seen); page.evaluate("async () => { for (const d of document.querySelectorAll('details')) { d.open = true; await new Promise(r => setTimeout(r, 60)) } }"); page.wait_for_timeout(900)
        say(not stopped() and bool(seen()), "opening every answer of a FAQ keeps the yellow bar only")
        open_("http://random-shop-page.com/paypal-login"); until(seen)
        # A bar that was closed stays closed when another site is marked as safe
        page.wait_for_timeout(500); page.keyboard.press("Tab"); page.keyboard.press("Tab"); page.keyboard.press("Enter"); page.wait_for_timeout(500); gone = not seen()
        sw.evaluate("() => chrome.storage.local.set({pg_allow: ['some-other-site.com']})"); page.wait_for_timeout(1200)
        say(gone and not seen(), "the bar is first in line for the keyboard, and stays closed", gone, seen()[:60])
        # Nothing a person types is ever sent to the engine
        sw.evaluate("() => { self.heard = []; chrome.runtime.onMessage.addListener((m) => { self.heard.push(JSON.stringify(m)) }) }")
        page.goto("http://typed.example/typed"); page.fill("#t", "sunny.beach"); page.fill("#p", "purple.word"); page.click("#p"); page.wait_for_timeout(1500)
        heard = sw.evaluate("() => self.heard.join()"); say("typed.example" in heard and "sunny" not in heard and "purple" not in heard, "what you type is never read")
        # The demo links on the project's page
        open_("https://example.com/#unmaskr-test=hdfcbank-kyc.xyz"); say(until(stopped), "demo link ->", page.url[:60])

        # The switch in Details, and what turning it off deletes
        opt = ctx.new_page(); opt.goto(sw.url.replace("background.js", "popup.html")); opt.click("summary"); sws = opt.get_by_role("switch", name="Also protect sites I visit often")
        was = sws.get_attribute("aria-checked"); sws.click(); opt.wait_for_timeout(300); left = sw.evaluate("async () => (await chrome.storage.local.get(['pg_visits', 'pg_learn']))")
        say(was == "true" and left == {"pg_learn": False}, "turning learning off deletes the list ->", left); opt.close()

        # The popup reads a whole message and shows its worst link
        pop = ctx.new_page(); pop.goto(sw.url.replace("background.js", "popup.html"))
        for text, want in [("Dear customer your SBI account is blocked. Update now http://sbi-kyc-update.xyz/a or see https://sbi.bank.in/", "This is not the real SBI"),
                           ("Pay only at *https://www.hdfcbank.com* and never share an OTP", "This is the real HDFC Bank"), ("swiggy@icici", "No link in this message"),
                           ("SBI: visit https://www.sbi.co.in or join https://t.me/sbi_help", "Anyone can make a page here"),
                           ("Your power will be cut at 9.30 pm. Call 9876543210", "No link in this message"), ("https://docs.google.com/forms/d/x", "Anyone can make a page here"),
                           ("https://bit.ly/3xYz", "This short link hides where it goes"), ("cybercrime.gov.in", "This is a real Indian government address")]:
            pop.fill("#link", text); pop.get_by_role("button", name="Check").click(); pop.wait_for_timeout(500)
            got = pop.evaluate(H1)
            say(got == want, "popup:", text[:40], "->", got)
        ctx.close()
    print("ALL OK" if not bad else f"{bad} FAILED"); sys.exit(bool(bad))
main()
