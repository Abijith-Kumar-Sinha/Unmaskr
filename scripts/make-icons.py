"""Extension icons and the store's small tile, all from icons/icon.svg.

  python scripts/make-icons.py        (needs: pip install playwright)
"""
import base64, pathlib
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
STORE = ROOT.parent / 'Unmaskr_Store'
SVG = (ROOT / 'icons/icon.svg').read_text(encoding='utf-8')
# At 16 px the edges must sit on whole pixels, or the letter blurs.
SMALL = '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" rx="3" fill="#000"/>
<path d="M2 4H5V8.500a2.500 2.500 0 0 0 5 0V8H13V8.500a5.500 5 0 0 1-11 0Z" fill="#fff"/><path d="M11 2 14.500 3 13.300 7 10 6Z" fill="#ff2b4d"/></svg>'''
FONT = base64.b64encode((ROOT / 'src/ext/fonts/archivo.woff').read_bytes()).decode()

with sync_playwright() as p:
    b = p.chromium.launch(channel='chromium')
    pg = b.new_page()
    for size in (16, 32, 48, 128):
        art = 96 if size == 128 else size  # the store wants 16 px of clear space around the big one
        pg.set_viewport_size({'width': size, 'height': size})
        pg.set_content(f'<style>*{{margin:0}}svg{{position:absolute;inset:{(size - art) // 2}px;width:{art}px;height:{art}px}}</style>{SMALL if size == 16 else SVG}')
        pg.screenshot(path=str(ROOT / f'icons/icon{size}.png'), omit_background=True)
    pg.set_viewport_size({'width': 440, 'height': 280})
    pg.set_content(f'''<style>@font-face{{font-family:A;src:url(data:font/woff;base64,{FONT});font-weight:100 900;font-stretch:62% 125%}}
      body{{margin:0;width:440px;height:280px;background:#000;color:#fff;font:800 58px/1 A;letter-spacing:-.03em;display:grid;place-content:center;justify-items:center;gap:2px}}svg{{width:158px;height:158px}}</style>{SVG}<div>Unmaskr</div>''')
    pg.evaluate('document.fonts.ready'); pg.wait_for_timeout(300)
    if STORE.exists(): pg.screenshot(path=str(STORE / 'tile-440x280.png'))
    b.close()
