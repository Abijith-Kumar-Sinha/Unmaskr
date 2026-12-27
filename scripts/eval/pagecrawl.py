"""What does a real user see? Load the DEV extension build into Chromium, visit real
pages, and record every warning Unmaskr shows (block screen, warning bar, flagged links).

    python scripts/eval/pagecrawl.py [N]        # N = Tranco top-N homepages (default 300)

Writes data-eval/pagecrawl.json and prints a summary. Needs `pip install playwright`
and the dev build in extension-dist/ (npm run build:ext) for the reason attributes.
"""
import asyncio, json, sys, time
from pathlib import Path
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parents[2]
EXT = str(ROOT / "extension-dist")
N = int(sys.argv[1]) if len(sys.argv) > 1 else 300
EXTRA = ["https://www.hdfcbank.com", "https://www.icicibank.com", "https://www.sbi.co.in", "https://www.irctc.co.in",
         "https://www.flipkart.com", "https://www.amazon.in", "https://www.myntra.com", "https://www.zomato.com",
         "https://www.swiggy.com", "https://www.paytm.com", "https://www.phonepe.com", "https://www.makemytrip.com",
         "https://www.ndtv.com", "https://timesofindia.indiatimes.com", "https://www.thehindu.com", "https://www.moneycontrol.com",
         "https://support.google.com", "https://support.microsoft.com", "https://support.apple.com", "https://www.zendesk.com",
         "https://help.netflix.com", "https://www.reddit.com/r/india", "https://stackoverflow.com/questions", "https://medium.com",
         "https://github.com/trending", "https://news.ycombinator.com", "https://en.wikipedia.org/wiki/Phishing"]

COLLECT = """() => {
  const out = {block: null, bar: null, links: []}
  if (location.pathname === '/blocked.html') out.block = document.title  // the tab was moved to our own warning page
  for (const e of document.querySelectorAll('[data-reason]')) { const w = e.dataset.reason; out[w.startsWith('bar:') ? 'bar' : 'block'] = w }
  for (const a of document.querySelectorAll('a[data-pg]')) {
    const f = a.nextElementSibling
    out.links.push({kind: a.dataset.pg, label: f ? f.textContent : '', why: f ? f.title : '', href: a.href.slice(0, 200), text: (a.textContent || '').trim().slice(0, 80)})
  }
  return out
}"""

# A fake answered locally. If it is not blocked, the extension is not running and a
# crawl without warnings would mean nothing.
CONTROL = "http://secure-paypal.xyz/"

async def look(ctx, url, rec):
    page = await ctx.new_page()
    try:
        try:
            await page.goto(url, timeout=25000, wait_until="domcontentloaded")
        except Exception as e:
            if "ERR_ABORTED" not in str(e) and "interrupted" not in str(e): raise  # the tab was moved
        await page.wait_for_timeout(4500)  # content script + MutationObserver rescans
        rec.update(await page.evaluate(COLLECT))
        rec["final"] = page.url
    finally:
        await asyncio.wait_for(page.close(), 5)

async def control(ctx, when):
    rec = {}
    await asyncio.wait_for(look(ctx, CONTROL, rec), 40)
    if not rec.get("block"): sys.exit(f"control page not blocked {when} the crawl: the extension is not working")

async def visit(ctx, url, results, sem):
    async with sem:
        rec = {"url": url}
        try:
            await asyncio.wait_for(look(ctx, url, rec), 40)  # some pages hang evaluate() or close() for ever
        except Exception as e:
            rec["error"] = type(e).__name__
        results.append(rec)
        flag = rec.get("block") or rec.get("bar") or (f"{len(rec.get('links', []))} links" if rec.get("links") else "") or rec.get("error", "")
        print(f"{len(results):4} {url[:60]:60} {flag}", flush=True)

async def main():
    rows = (ROOT / "data-eval/raw/top-1m.csv").read_text(encoding="utf-8").splitlines()
    urls = [f"https://{r.split(',')[1]}" for r in rows[:N]] + EXTRA
    results = []
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(
            "", channel="chromium", headless=True,
            args=[f"--disable-extensions-except={EXT}", f"--load-extension={EXT}"])
        sem = asyncio.Semaphore(5)
        t0 = time.time()
        await ctx.route(CONTROL + "**", lambda r: r.fulfill(content_type="text/html", body="<title>control</title><p>control"))
        await control(ctx, "before")
        await asyncio.gather(*(visit(ctx, u, results, sem) for u in urls))
        await control(ctx, "after")
        await ctx.close()
    ok = [r for r in results if "error" not in r]
    warned = [r for r in ok if r.get("block") or r.get("bar") or r.get("links")]
    summary = {"visited": len(results), "loaded": len(ok), "pagesWithAnyWarning": len(warned),
               "blocks": sum(1 for r in ok if r.get("block")), "bars": sum(1 for r in ok if r.get("bar")),
               "flaggedLinks": sum(len(r.get("links", [])) for r in ok), "seconds": round(time.time() - t0)}
    (ROOT / "data-eval/pagecrawl.json").write_text(json.dumps({"summary": summary, "pages": results}, indent=1), encoding="utf-8")
    print(json.dumps(summary, indent=1))

asyncio.run(main())
