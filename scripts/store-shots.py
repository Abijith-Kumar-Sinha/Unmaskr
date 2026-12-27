"""Chrome Web Store screenshots (1280x800) taken from the real extension.

  npm run build:ext && python scripts/store-shots.py [OUT_DIR]     default: ../Unmaskr_Store/screenshots

Every page is answered locally, nothing on the internet is opened.
"""
import base64, pathlib, sys, tempfile
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else ROOT.parent / 'Unmaskr_Store' / 'screenshots')
OUT.mkdir(parents=True, exist_ok=True)
EXT = str(ROOT / 'extension-dist')
FONT = base64.b64encode((ROOT / 'src/ext/fonts/archivo.woff').read_bytes()).decode()
W, H = 1160, 612  # the page shown inside a frame

LOGIN = '''<!doctype html><title>PayPal: log in</title><style>body{margin:0;background:#eef0f3;font:17px system-ui;color:#1c1f26}form{width:380px;margin:150px auto 0;background:#fff;border-radius:12px;padding:34px;box-shadow:0 2px 14px #0001}
h1{font-size:26px;margin:0 0 22px}label{display:block;font-size:14px;margin:14px 0 6px;color:#555}input{width:100%;box-sizing:border-box;font:inherit;padding:12px;border:1px solid #c4c9d2;border-radius:7px}button{margin-top:22px;width:100%;font:600 17px system-ui;padding:13px;border:0;border-radius:7px;background:#3a4252;color:#fff}</style>
<form><h1>Log in to your account</h1><label>Email</label><input type=email><label>Password</label><input type=password><button type=button>Log in</button></form>'''
MAIL = '''<!doctype html><title>Inbox</title><style>body{margin:0;background:#fff;font:22px/1.5 system-ui;color:#1c1f26}article{padding:28px 44px;border-bottom:1px solid #e3e6eb}b{display:block;font-size:16px;color:#5b6270;font-weight:600}p{margin:6px 0 0}a{color:#1a56db}</style>
<article><b>Bank alert</b><p>Your account will be closed today. Confirm your details at <a href="https://hdfcbank-kyc.xyz/">www.hdfcbank.com</a></p></article>
<article><b>Parcel desk</b><p>Your parcel is held. Pay the fee here: <a href="https://dhl-parcel-fee.top/pay">dhl-parcel-fee.top/pay</a></p></article>
<article><b>Payment team</b><p>We noticed a new sign-in. <a href="https://paypa1.com/">Check your account</a></p></article>
<article><b>Dad</b><p>Is this the right page for the card? <a href="https://www.hdfcbank.com/">www.hdfcbank.com</a></p></article>'''
PAGES = {'account-help.example': LOGIN, 'mail.example': MAIL}
SMS = 'Dear customer, your SBI account is blocked. Update KYC now: http://sbi-kyc-update.xyz/a'

def card(bg, ink, title, body):
    return f'''<!doctype html><meta charset=utf-8><style>@font-face{{font-family:A;src:url(data:font/woff;base64,{FONT});font-weight:100 900;font-stretch:62% 125%}}
*{{box-sizing:border-box;margin:0}}body{{width:1280px;height:800px;overflow:hidden;background:{bg};color:{ink};font:500 24px/1.4 A;position:relative}}
h1{{font-size:62px;font-weight:800;line-height:1.02;letter-spacing:-.025em}}.top{{position:absolute;left:60px;top:46px}}
.win{{position:absolute;left:60px;top:150px;width:{W}px;height:660px;border-radius:12px 12px 0 0;overflow:hidden;box-shadow:0 0 0 1px #0002,0 18px 60px #0004;background:#fff}}
.url{{height:48px;background:#e4e7ec;display:flex;align-items:center;padding:0 16px}}.url span{{background:#fff;border-radius:16px;font:15px system-ui;color:#333;padding:6px 18px;width:560px}}.win img{{display:block;width:{W}px}}</style>
<div class=top><h1>{title}</h1></div>{body}'''

img = lambda png: 'data:image/png;base64,' + base64.b64encode(png).decode()
frame = lambda url, png: f'<div class=win><div class=url><span>{url}</span></div><img src="{img(png)}"></div>'

with sync_playwright() as p, tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as d:
    ctx = p.chromium.launch_persistent_context(d, channel='chromium', headless=True, timezone_id='Asia/Kolkata', viewport={'width': 1280, 'height': 800},
        args=[f'--disable-extensions-except={EXT}', f'--load-extension={EXT}'])
    ctx.route('http*://**/*', lambda r: r.fulfill(content_type='text/html', body=next((v for k, v in PAGES.items() if k in r.request.url), '<title>x</title>')))
    sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker')
    ours = lambda f: sw.url.replace('background.js', f)
    pg = ctx.new_page()

    try: pg.goto('http://hdfc.bank.in.verify-kyc.top/', wait_until='commit')
    except Exception: pass  # the tab is moved to our page
    pg.wait_for_url('**/blocked.html*'); pg.wait_for_timeout(3200)
    pg.screenshot(path=str(OUT / '1-fake-stopped.png'))

    pop = ctx.new_page(); pop.set_viewport_size({'width': 380, 'height': 560}); pop.goto(ours('popup.html'))
    wide = round(pop.evaluate('document.body.offsetWidth') * 1.28)
    pop.evaluate('document.documentElement.style.zoom = 1.28'); pop.set_viewport_size({'width': wide, 'height': 700})
    pop.fill('#link', SMS); pop.get_by_role('button', name='Check').click(); pop.wait_for_timeout(2600)
    popup = pop.screenshot(clip={'x': 0, 'y': 0, 'width': wide, 'height': min(690, pop.evaluate("Math.ceil(document.querySelector('.more').getBoundingClientRect().top)"))})

    pg.set_viewport_size({'width': W, 'height': H})
    def shot(url, ready, wait=1500):
        pg.goto(url); pg.wait_for_function(ready); pg.wait_for_timeout(wait); return pg.screenshot()
    bar = shot('http://account-help.example/', "document.querySelector('[data-reason]')")
    links = shot('http://mail.example/', "document.querySelectorAll('.pg-flag').length > 2", 500)
    pg.set_viewport_size({'width': 1280, 'height': 800}); pg.goto(ours('help.html')); pg.evaluate('document.documentElement.style.zoom = .88'); pg.wait_for_timeout(500)
    pg.screenshot(path=str(OUT / '5-already-typed.png'))

    out = ctx.new_page(); out.set_viewport_size({'width': 1280, 'height': 800})
    def save(name, html):
        out.set_content(html); out.evaluate('document.fonts.ready'); out.wait_for_timeout(300); out.screenshot(path=str(OUT / name))
    save('2-paste-a-message.png', card('#1747f0', '#fff', 'Strange message?<br>Paste all of it.<br>Get a plain<br>answer.',
        f'<p style="position:absolute;left:60px;top:392px;width:520px;background:#fff;color:#1c1f26;border-radius:18px 18px 18px 4px;padding:22px 26px;font:500 23px/1.45 system-ui">{SMS}</p>'
        f'<img src="{img(popup)}" style="position:absolute;right:70px;top:50%;translate:0 -50%;width:{wide}px;border-radius:14px;box-shadow:0 24px 70px #0007">'))
    save('3-doubtful-site.png', card('#ffc02e', '#1c1400', 'Doubtful? It tells you, and shows the real one.', frame('account-help.example/login', bar)).replace('font-size:62px', 'font-size:50px'))
    save('4-links-marked.png', card('#f4f4f2', '#000', 'Bad links are marked before you click.', frame('mail.example', links)).replace('font-size:62px', 'font-size:58px'))
    ctx.close()
print('saved to', OUT)
