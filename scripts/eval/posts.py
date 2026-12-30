"""Honest blog posts about brands: public posts on WordPress.com by tag, read as text.
  python scripts/eval/posts.py <out.jsonl> <part> <parts>     (tuning data only)"""
import concurrent.futures as cf, json, sys, requests
from pagefacts import facts
from sites import page
TAGS = '''whatsapp facebook instagram telegram netflix amazon flipkart paypal google gmail apple iphone icloud microsoft outlook office365 youtube spotify linkedin twitter tiktok snapchat discord
steam roblox playstation epic-games fortnite sbi hdfc hdfc-bank icici axis-bank paytm phonepe upi aadhaar pan-card irctc lic epfo income-tax jio airtel bsnl swiggy zomato ola uber airbnb booking
dhl fedex ups usps royal-mail bitcoin metamask coinbase binance ledger trezor crypto-wallet robinhood chase wells-fargo hsbc barclays bank-of-america santander ebay walmart adobe docusign dropbox github
openai chatgpt zerodha credit-card net-banking online-banking phishing scam online-safety password two-factor-authentication login how-to tutorial tech-tips small-business'''.split()
def tag(t):
    try:
        r = requests.get(f'https://public-api.wordpress.com/rest/v1.1/read/tags/{t}/posts', params={'number': 40}, timeout=20).json()
        return [p['URL'] for p in r.get('posts', []) if p.get('URL')]
    except Exception: return []
def read(u):
    try: g = page(u)
    except Exception: return None
    return g and facts((g[0], g[1], 'benign', None, '2026-12-30', ''))
if __name__ == '__main__':
    k, n = int(sys.argv[2]), int(sys.argv[3])
    with cf.ThreadPoolExecutor(24) as ex, open(sys.argv[1], 'w', encoding='utf-8') as o:
        urls = sorted({u for l in ex.map(tag, TAGS[k::n]) for u in l}); c = 0
        for r in ex.map(read, urls):
            if r: o.write(json.dumps(r, ensure_ascii=False) + '\n'); c += 1
    print(len(urls), 'posts,', c, 'read')
