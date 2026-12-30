export interface Brand {
  name: string // display name
  core: string // the registrable label we match against (lower-case)
  domain: string // official registrable domain
  category: string
  // Other registrable domains the brand legitimately owns (regional sites, CDNs,
  // infrastructure) whose label is NOT the bare core — e.g. googleapis.com,
  // amazonaws.com. An exact match here is treated as official, not impersonation.
  altDomains?: string[]
  // True for global brands that defensively register their exact name across
  // virtually every non-throwaway TLD (google.de, amazon.co.uk, paypal.org…).
  // For these, the bare core on any non-suspicious TLD is treated as official,
  // which covers the ccTLD long tail without enumerating it. Deliberately NOT
  // set for regional banks, where exact-name-on-another-TLD is a real attack.
  ownsName?: boolean
  // The name is also an ordinary word (booking, chase, exodus): it only counts as
  // an impersonation with corroboration (lure word, abused TLD, homoglyph).
  generic?: boolean
  // The name turns up inside many unrelated site names (pineapple, applevalley, fan
  // sites), so glued to a neutral word it needs corroboration.
  common?: boolean
  // The name is one letter away from everyday words (iCloud / cloud, Twitch / switch), so
  // a near match needs the same first letter and a single edit.
  nearWord?: boolean
  // Where the site opens, when the bare domain doesn't answer.
  home?: string
  // What its pages call themselves besides the name (Facebook's say Meta). For page titles only.
  called?: string[]
  // Longer ordinary words that contain the name and are nobody's disguise.
  notIn?: string[]
}

// A protected brand list - the names attackers most often impersonate for
// Indian users. `core` is the second-level label; `domain` is the real one.
export const BRANDS: Brand[] = [
  // Banks
  { name: 'State Bank of India', core: 'onlinesbi', domain: 'onlinesbi.sbi', category: 'Bank' },
  { name: 'SBI', core: 'sbi', domain: 'sbi.co.in', category: 'Bank', altDomains: ['sbimf.com', 'sbigeneral.in', 'sbicaps.com', 'sbisecurities.in'] },
  { name: 'HDFC Bank', core: 'hdfcbank', domain: 'hdfcbank.com', category: 'Bank', altDomains: ['hdfc.bank.in'] },
  // Country sites linked from icicibank.com's own homepage.
  { name: 'ICICI Bank', core: 'icicibank', domain: 'icicibank.com', category: 'Bank',
    altDomains: ['icicibank.ca', 'icicibank.co.uk', 'icicibank.de', 'icicibank.hk', 'icicibank.bh', 'icicibank.ae', 'icicibank.com.sg', 'icici.bank.in'] },
  { name: 'Axis Bank', core: 'axisbank', domain: 'axisbank.com', category: 'Bank', notIn: ['axabank', 'axxabank', 'atosbank', 'axosbank'], altDomains: ['axisbank.co.in', 'axis.bank.in'] },
  { name: 'Kotak', core: 'kotak', common: true, notIn: ['mahkota'], domain: 'kotak.com', category: 'Bank',
    altDomains: ['kotaksecurities.com', 'kotaklife.com', 'kotakmf.com', 'kotakbank.com', 'kotak.in', 'kotak811.com'] },
  { name: 'Bank of Baroda', core: 'bankofbaroda', domain: 'bankofbaroda.in', category: 'Bank', altDomains: ['bankofbaroda.co.in', 'bankofbaroda.com', 'bankofbarodauk.com'] },
  { name: 'Punjab National Bank', core: 'pnbindia', domain: 'pnbindia.in', category: 'Bank', altDomains: ['pnb.bank.in', 'pnbindia.com'] },
  { name: 'Canara Bank', core: 'canarabank', domain: 'canarabank.com', category: 'Bank' },
  // UPI / Payments
  { name: 'Paytm', core: 'paytm', domain: 'paytm.com', category: 'Payments', ownsName: true,
    altDomains: ['paytmmoney.com', 'paytmmall.com', 'paytmbank.com', 'paytmpayments.com', 'paytm.business', 'paytminsurance.co.in'] },
  { name: 'PhonePe', core: 'phonepe', domain: 'phonepe.com', category: 'Payments', ownsName: true },
  { name: 'Google Pay', core: 'gpay', domain: 'pay.google.com', category: 'Payments', common: true, nearWord: true },
  { name: 'BHIM', core: 'bhim', domain: 'bhimupi.org.in', category: 'Payments' },
  { name: 'Razorpay', core: 'razorpay', domain: 'razorpay.com', category: 'Payments', ownsName: true },
  { name: 'PayPal', core: 'paypal', domain: 'paypal.com', category: 'Payments', ownsName: true,
    altDomains: ['paypalobjects.com', 'paypal-community.com', 'paypal-mktg.com'] },
  // Tech / Global
  { name: 'Google', core: 'google', common: true, domain: 'google.com', category: 'Tech', ownsName: true,
    altDomains: ['googleapis.com', 'gstatic.com', 'googleusercontent.com', 'googletagmanager.com', 'googlevideo.com', 'googlesyndication.com', 'googleadservices.com', 'googletagservices.com', 'google-analytics.com', 'app-analytics-services-att.com', 'googledomains.com', 'withgoogle.com', 'goo.gl', 'gmail.com', 'googlemail.com', 'googletraveladservices.com'] },
  { name: 'Microsoft', core: 'microsoft', domain: 'microsoft.com', category: 'Tech', ownsName: true,
    altDomains: ['office365.com', 'hotmail.com', 'microsoftonline.com', 'onmicrosoft.com', 's-microsoft.com', 'office.com', 'live.com', 'outlook.com', 'msftauth.net', 'windows.net', 'azureedge.net', 'sharepoint.com'] },
  { name: 'Apple', core: 'apple', common: true, notIn: ['apply', 'pineapple', 'applebee', 'applesauce', 'appleton', 'grapple'], domain: 'apple.com', category: 'Tech', ownsName: true,
    altDomains: ['apple-dns.net', 'icloud.com', 'mzstatic.com', 'cdn-apple.com', 'apple.news', 'apple-cloudkit.com', 'apple-mapkit.com'] },
  { name: 'Facebook', core: 'facebook', domain: 'facebook.com', category: 'Social', ownsName: true, called: ['meta'],
    altDomains: ['meta.com', 'fbcdn.net', 'fb.com', 'facebook.net', 'facebookcareers.com'] },
  { name: 'Instagram', core: 'instagram', domain: 'instagram.com', category: 'Social', ownsName: true,
    altDomains: ['cdninstagram.com', 'ig.me'] },
  { name: 'WhatsApp', core: 'whatsapp', domain: 'whatsapp.com', category: 'Social', ownsName: true,
    altDomains: ['whatsapp.net', 'wa.me'] },
  { name: 'Netflix', core: 'netflix', domain: 'netflix.com', category: 'Media', ownsName: true,
    altDomains: ['nflxext.com', 'nflximg.net', 'nflxvideo.net', 'netflix.shop'] },
  { name: 'YouTube', core: 'youtube', common: true, domain: 'youtube.com', category: 'Media', ownsName: true,
    altDomains: ['youtu.be', 'ytimg.com', 'youtube-nocookie.com'] },
  // Shopping
  { name: 'Amazon', core: 'amazon', notIn: ['amaron', 'amazonia', 'amazonas', 'amazonen'], domain: 'amazon.in', category: 'Shopping', ownsName: true,
    altDomains: ['amazonaws.com', 'amazon-adsystem.com', 'ssl-images-amazon.com', 'media-amazon.com', 'images-amazon.com', 'primevideo.com', 'a2z.com', 'amzn.to', 'amazon.jobs', 'amazon.science', 'amazonvideo.com', 'amazonpay.in', 'aboutamazon.com', 'aboutamazon.in', 'aboutamazon.co.uk', 'amazongamestudios.com', 'assoc-amazon.com', 'assoc-amazon.co.uk', 'amazonaws-china.com', 'amazontrust.com', 'amazonalexa.com', 'amazonservices.com', 'amazonsellerservices.com', 'amazonwebservices.com.cn', 'amazon.com.be'] },
  { name: 'Flipkart', core: 'flipkart', domain: 'flipkart.com', category: 'Shopping', ownsName: true,
    altDomains: ['flixcart.com', 'fkrt.it', 'flipkartcareers.com'] },
  { name: 'Myntra', core: 'myntra', domain: 'myntra.com', category: 'Shopping', notIn: ['mantra'], ownsName: true },
  // Logistics / Gov
  { name: 'India Post', core: 'indiapost', domain: 'indiapost.gov.in', category: 'Logistics', altDomains: ['ippbonline.com'] },
  { name: 'IRCTC', core: 'irctc', domain: 'irctc.co.in', category: 'Travel', altDomains: ['irctc.com', 'irctctourism.com'] },
  { name: 'EPFO', core: 'epfindia', domain: 'epfo.gov.in', category: 'Government', notIn: ['cprindia', 'edindia'], altDomains: ['epfindia.gov.in'] },
  // Added in the red-team pass (gap B): Indian government-scheme, telecom and
  // insurance lures from the India smishing wave, plus more banks and the
  // global brands that dominate brand-phishing reports.
  { name: 'Income Tax Department', core: 'incometax', domain: 'incometax.gov.in', home: 'www.incometax.gov.in', category: 'Government', altDomains: ['incometaxindia.gov.in'] },
  { name: 'UIDAI (Aadhaar)', core: 'uidai', domain: 'uidai.gov.in', category: 'Government', nearWord: true, notIn: ['guidai'] },
  { name: 'DigiLocker', core: 'digilocker', domain: 'digilocker.gov.in', category: 'Government', altDomains: ['digitallocker.gov.in'] },
  { name: 'Parivahan (e-Challan)', core: 'parivahan', domain: 'parivahan.gov.in', category: 'Government' },
  { name: 'NPCI', core: 'npci', notIn: ['npcil'], domain: 'npci.org.in', category: 'Payments' },
  { name: 'LIC', core: 'licindia', domain: 'licindia.in', category: 'Insurance', notIn: ['ieindia', 'nlcindia', 'clickindia', 'elicaindia', 'eicindia', 'logindia', 'llcindia', 'lieindia'], altDomains: ['licmf.com', 'lichousing.com'] },
  { name: 'IndusInd Bank', core: 'indusind', domain: 'indusind.com', category: 'Bank', altDomains: ['indusindinsurance.com'] },
  { name: 'Yes Bank', core: 'yesbank', domain: 'yesbank.in', category: 'Bank', notIn: ['wesbank'] },
  { name: 'IDFC FIRST Bank', core: 'idfcfirstbank', domain: 'idfcfirstbank.com', category: 'Bank', altDomains: ['idfcbank.com', 'idfcfirst.bank.in'] },
  { name: 'Union Bank of India', core: 'unionbankofindia', domain: 'unionbankofindia.bank.in', category: 'Bank', altDomains: ['unionbankofindia.co.in'] },
  { name: 'Bajaj Finserv', core: 'bajajfinserv', domain: 'bajajfinserv.in', category: 'Finance',
    altDomains: ['bajajfinservmarkets.in', 'bajajfinservhealth.in'] },
  // Airtel group national sites listed explicitly (a telecom must not own every TLD).
  { name: 'Airtel', core: 'airtel', domain: 'airtel.in', category: 'Telecom', altDomains: ['airtel.com', 'airtel.tv', 'airtelbroadband.in', 'airtel.africa', 'airtel.ng', 'airtel.lk', 'airtel.ug', 'airtel.mw', 'airtel.cd', 'airtel.co.tz', 'airtel.co.rw', 'airtel.co.zm'] },
  { name: 'LinkedIn', core: 'linkedin', domain: 'linkedin.com', category: 'Social', ownsName: true, altDomains: ['licdn.com', 'lnkd.in'] },
  { name: 'Coinbase', core: 'coinbase', domain: 'coinbase.com', category: 'Crypto', notIn: ['spinbase'], ownsName: true },
  { name: 'MetaMask', core: 'metamask', domain: 'metamask.io', category: 'Crypto', notIn: ['metamail', 'netmask'] },
  // ── v0.4: widened list (OpenPhish targets + common global / Indian targets) ──
  // `generic`: the name is also an ordinary word (booking, chase, exodus), so it
  // only counts with corroboration (lure word / abused TLD / homoglyph).
  // Global
  { name: 'Booking.com', core: 'booking', domain: 'booking.com', category: 'Travel', generic: true, altDomains: ['bstatic.com'] },
  { name: 'Roblox', core: 'roblox', domain: 'roblox.com', category: 'Gaming', ownsName: true, altDomains: ['rbxcdn.com'] },
  { name: 'Discord', core: 'discord', notIn: ['discours'], domain: 'discord.com', category: 'Social', ownsName: true, altDomains: ['discord.gg', 'discordapp.com', 'discordapp.net', 'discord.media', 'discord.gift', 'discord.gifts', 'discord.new', 'discord.design'] },
  { name: 'Steam', core: 'steamcommunity', domain: 'steamcommunity.com', category: 'Gaming', altDomains: ['steampowered.com', 'steamstatic.com'] },
  { name: 'DocuSign', core: 'docusign', notIn: ['focusing', 'focusign'], domain: 'docusign.com', category: 'Tech', ownsName: true, altDomains: ['docusign.net'] },
  { name: 'Dropbox', core: 'dropbox', domain: 'dropbox.com', category: 'Tech', ownsName: true, altDomains: ['dropboxusercontent.com', 'db.tt'] },
  { name: 'Adobe', core: 'adobe', notIn: ['adore'], common: true, domain: 'adobe.com', category: 'Tech', ownsName: true, altDomains: ['adobelogin.com', 'typekit.net'] },
  { name: 'OneDrive', core: 'onedrive', notIn: ['icedrive'], domain: 'onedrive.com', category: 'Tech', altDomains: ['1drv.ms', 'live.com'] },
  { name: 'Yahoo', core: 'yahoo', domain: 'yahoo.com', category: 'Tech', ownsName: true, altDomains: ['yimg.com'] },
  { name: 'Spotify', core: 'spotify', domain: 'spotify.com', category: 'Media', ownsName: true, altDomains: ['scdn.co', 'spotifycdn.com', 'spotifyforbrands.com', 'byspotify.com', 'spotify.design'] },
  { name: 'Telegram', core: 'telegram', notIn: ['telegraf', 'telegraph', 'teleguam'], domain: 'telegram.org', category: 'Social', generic: true, altDomains: ['t.me', 'telegram.me'] },
  { name: 'X (Twitter)', core: 'twitter', domain: 'twitter.com', category: 'Social', ownsName: true, altDomains: ['x.com', 't.co', 'twimg.com'] },
  { name: 'TikTok', core: 'tiktok', domain: 'tiktok.com', category: 'Social', ownsName: true, altDomains: ['tiktokcdn.com', 'tiktokv.com', 'tiktokcdn-us.com', 'tiktokcdn-eu.com', 'tiktokv.us', 'tiktokv.eu', 'tiktokw.us', 'tiktokw.eu', 'ttwstatic.com'] },
  { name: 'DHL', core: 'dhl', domain: 'dhl.com', category: 'Logistics', ownsName: true },
  { name: 'DPD', core: 'dpd', domain: 'dpd.com', category: 'Logistics', ownsName: true, altDomains: ['dpdgroup.com', 'dpdgroup.co.uk', 'dpdlocal.co.uk', 'mydpd.at'] },
  { name: 'DPD', core: 'mydpd', domain: 'dpd.com', category: 'Logistics', nearWord: true, altDomains: ['mydpd.at'] }, // the parcel page fakes copy
  { name: 'Aramex', core: 'aramex', domain: 'aramex.com', category: 'Logistics', ownsName: true, nearWord: true, altDomains: ['aramexconnect.com.au', 'aramexconnect.co.nz'] },
  { name: 'CouriersPlease', core: 'couriersplease', domain: 'couriersplease.com.au', category: 'Logistics' },
  { name: 'FedEx', core: 'fedex', domain: 'fedex.com', category: 'Logistics', notIn: ['cedex', 'sedex', 'medex'], ownsName: true },
  { name: 'Wells Fargo', core: 'wellsfargo', domain: 'wellsfargo.com', category: 'Bank', altDomains: ['wellsfargo.net', 'wellsfargoadvisors.com', 'wellsfargojobs.com', 'wellsfargorewards.com'] },
  { name: 'Chase', core: 'chase', notIn: ['chaser', 'purchase'], domain: 'chase.com', category: 'Bank', generic: true },
  { name: 'Bank of America', core: 'bankofamerica', domain: 'bankofamerica.com', category: 'Bank', notIn: ['bankofafrica'], altDomains: ['bofa.com'] },
  { name: 'American Express', core: 'americanexpress', domain: 'americanexpress.com', category: 'Bank', altDomains: ['aexp.com', 'americanexpress.com.bh', 'americanexpress.com.sa', 'americanexpress.lk'] },
  { name: 'HSBC', core: 'hsbc', domain: 'hsbc.com', category: 'Bank', altDomains: ['canarahsbclife.com', 'hsbc.com.kw', 'hsbc.co.jp', 'hsbc.co.kr', 'hsbc.co.th', 'hsbc.co.nz', 'hsbc.co.mu', 'hsbc.ie', 'hsbc.co.in', 'hsbc.co.uk', 'hsbc.com.hk', 'hsbc.de', 'hsbc.bm', 'hsbc.com.my', 'hsbc.com.ph', 'hsbc.com.br', 'hsbc.us', 'hsbc.fr', 'hsbc.ca', 'hsbc.com.sg', 'hsbc.com.au', 'hsbc.com.cn', 'hsbc.com.mx', 'hsbc.ae', 'hsbc.com.tw', 'hsbc.com.vn', 'hsbc.lk', 'hsbc.ru', 'hsbcnet.com', 'hsbc.com.tr', 'hsbc.com.eg', 'hsbc.com.mt', 'hsbc.com.qa', 'hsbc.com.bh', 'hsbc.com.bd', 'hsbc.co.id'] },
  { name: 'Trust Wallet', core: 'trustwallet', domain: 'trustwallet.com', category: 'Crypto' },
  { name: 'Exodus', core: 'exodus', domain: 'exodus.com', category: 'Crypto', generic: true },
  // India
  { name: 'Swiggy', core: 'swiggy', notIn: ['twiggy'], domain: 'swiggy.com', category: 'Shopping', ownsName: true },
  { name: 'Zomato', core: 'zomato', notIn: ['tomato'], domain: 'zomato.com', category: 'Shopping', ownsName: true },
  { name: 'Meesho', core: 'meesho', domain: 'meesho.com', category: 'Shopping', ownsName: true },
  { name: 'Nykaa', core: 'nykaa', notIn: ['nyaa'], domain: 'nykaa.com', category: 'Shopping', ownsName: true },
  { name: 'AJIO', core: 'ajio', domain: 'ajio.com', category: 'Shopping' },
  { name: 'MakeMyTrip', core: 'makemytrip', domain: 'makemytrip.com', category: 'Travel', notIn: ['easemytrip'] },
  { name: 'Zerodha', core: 'zerodha', domain: 'zerodha.com', category: 'Finance', altDomains: ['zerodha.tech', 'zerodha.net'] },
  { name: 'Groww', core: 'groww', domain: 'groww.in', category: 'Finance', notIn: ['growwithf'], altDomains: ['growwmf.in'] },
  { name: 'Upstox', core: 'upstox', domain: 'upstox.com', category: 'Finance' },
  { name: 'Policybazaar', core: 'policybazaar', domain: 'policybazaar.com', category: 'Insurance', altDomains: ['policybazaar.ae'] },
  { name: 'SBI Card', core: 'sbicard', domain: 'sbicard.com', category: 'Bank', notIn: ['sbuxcard'], altDomains: ['sbicard.org'] },
  { name: 'Jio', core: 'jio', domain: 'jio.com', category: 'Telecom' },
  { name: 'Passport Seva', core: 'passportindia', domain: 'passportindia.gov.in', category: 'Government' },
  // ── v0.5: targets found in live phishing (Phishing.Database), plus the main Indian
  // banks and services that were missing. Every domain below is in the Tranco top 1M.
  { name: 'Apple ID', core: 'appleid', common: true, nearWord: true, notIn: ['applied'], domain: 'apple.com', category: 'Tech' },
  { name: 'iCloud', core: 'icloud', common: true, nearWord: true, domain: 'icloud.com', category: 'Tech', ownsName: true, altDomains: ['icloud.com.cn'] },
  { name: 'USPS', core: 'usps', domain: 'usps.com', category: 'Logistics', altDomains: ['usps.gov'] },
  { name: 'UPS', core: 'ups', domain: 'ups.com', category: 'Logistics', altDomains: ['ups.com.cn', 'ups.com.tr'] },
  { name: 'Royal Mail', core: 'royalmail', common: true, nearWord: true, domain: 'royalmail.com', category: 'Logistics', altDomains: ['royalmail.net'] },
  { name: 'Evri', core: 'myhermes', domain: 'evri.com', category: 'Logistics', altDomains: ['hermesworld.com', 'myhermes.de', 'myhermes.at'] },
  { name: 'Australia Post', core: 'auspost', domain: 'auspost.com.au', category: 'Logistics' },
  { name: 'Blue Dart', core: 'bluedart', domain: 'bluedart.com', category: 'Logistics' },
  { name: 'Delhivery', core: 'delhivery', notIn: ['delivery'], common: true, nearWord: true, domain: 'delhivery.com', category: 'Logistics' },
  { name: 'DTDC', core: 'dtdc', domain: 'dtdc.com', category: 'Logistics', altDomains: ['dtdc.in', 'dtdc.co.in', 'dtdc.com.au', 'dtdcaustralia.com.au'] },
  { name: 'E-ZPass / EZDrive', core: 'ezdrivema', domain: 'ezdrivema.com', category: 'Government' },
  { name: 'Rakuten', core: 'rakuten', domain: 'rakuten.co.jp', category: 'Shopping', ownsName: true, altDomains: ['rakuten.com', 'rakuten-life.co.jp'] },
  { name: 'eBay', core: 'ebay', domain: 'ebay.com', category: 'Shopping', ownsName: true, altDomains: ['ebayimg.com', 'ebaystatic.com'] },
  { name: 'AliExpress', core: 'aliexpress', common: true, nearWord: true, domain: 'aliexpress.com', category: 'Shopping', ownsName: true },
  { name: 'Shopee', core: 'shopee', notIn: ['shoper', 'shopper'], common: true, nearWord: true, domain: 'shopee.com', category: 'Shopping', ownsName: true },
  { name: 'Mercado Libre', core: 'mercadolibre', domain: 'mercadolibre.com', category: 'Shopping', ownsName: true },
  { name: 'Allegro', core: 'allegro', domain: 'allegro.pl', category: 'Shopping', generic: true, altDomains: ['allegrolokalnie.pl'] },
  { name: 'Allegro Lokalnie', core: 'allegrolokalnie', domain: 'allegrolokalnie.pl', category: 'Shopping' },
  { name: 'Vinted', core: 'vinted', domain: 'vinted.com', category: 'Shopping', ownsName: true, nearWord: true, altDomains: ['vintedapp.com', 'vintedgo.com', 'vintedpay.com'] },
  { name: 'Airbnb', core: 'airbnb', domain: 'airbnb.com', category: 'Travel', altDomains: ['airbnb.design', 'airbnb.tech'], ownsName: true },
  { name: 'Halifax', core: 'halifax', domain: 'halifax.co.uk', category: 'Bank', generic: true, altDomains: ['halifax.ca'] },
  { name: 'Lloyds Bank', core: 'lloydsbank', domain: 'lloydsbank.com', category: 'Bank', altDomains: ['lloydsbank.co.uk'] },
  { name: 'Santander', core: 'santander', notIn: ['desantander'], domain: 'santander.com', category: 'Bank', altDomains: ['santandercb.co.uk'], ownsName: true },
  { name: 'Barclays', core: 'barclays', domain: 'barclays.co.uk', category: 'Bank', ownsName: true, altDomains: ['barclays.com', 'barclays.mobi'] },
  { name: 'NatWest', core: 'natwest', domain: 'natwest.com', category: 'Bank' },
  { name: 'Revolut', core: 'revolut', common: true, nearWord: true, notIn: ['revolution', 'revolute'], domain: 'revolut.com', category: 'Bank', ownsName: true },
  { name: 'Citibank', core: 'citibank', common: true, nearWord: true, domain: 'citi.com', category: 'Bank', ownsName: true, altDomains: ['citibank.com', 'citibankonline.com'] },
  { name: 'Capital One', core: 'capitalone', domain: 'capitalone.com', category: 'Bank', altDomains: ['capitalone360.com'], ownsName: true },
  { name: 'Interac', core: 'interac', domain: 'interac.ca', category: 'Payments', notIn: ['interact'], generic: true },
  { name: 'Itau', core: 'itau', domain: 'itau.com.br', category: 'Bank', altDomains: ['itau.com', 'itau.co', 'itau.com.uy', 'itau.com.py', 'itau.cl', 'itau.com.ar', 'itau.com.pa'] },
  { name: 'BBVA', core: 'bbva', domain: 'bbva.com', category: 'Bank', ownsName: true },
  { name: 'Binance', core: 'binance', domain: 'binance.com', category: 'Crypto', ownsName: true, common: true, nearWord: true, altDomains: ['binance.org', 'bnbstatic.com'] },
  { name: 'Kraken', core: 'kraken', domain: 'kraken.com', category: 'Crypto', generic: true },
  { name: 'Ledger', core: 'ledger', domain: 'ledger.com', category: 'Crypto', generic: true },
  { name: 'Trezor', core: 'trezor', domain: 'trezor.io', category: 'Crypto', ownsName: true },
  { name: 'imToken', core: 'imtoken', common: true, nearWord: true, domain: 'token.im', category: 'Crypto' },
  { name: 'OpenSea', core: 'opensea', domain: 'opensea.io', category: 'Crypto', common: true, nearWord: true },
  { name: 'Uniswap', core: 'uniswap', domain: 'uniswap.org', category: 'Crypto' },
  { name: 'PancakeSwap', core: 'pancakeswap', domain: 'pancakeswap.finance', category: 'Crypto', altDomains: ['pancakeswap.com'] },
  { name: 'Blockchain.com', core: 'blockchain', domain: 'blockchain.com', category: 'Crypto', notIn: ['blockchair'], generic: true },
  { name: 'Garena', core: 'garena', common: true, nearWord: true, domain: 'garena.com', category: 'Gaming', ownsName: true },
  { name: 'Snapchat', core: 'snapchat', domain: 'snapchat.com', category: 'Social', ownsName: true },
  { name: 'ChatGPT', core: 'chatgpt', domain: 'chatgpt.com', category: 'Tech', ownsName: true },
  { name: 'GitHub', core: 'github', notIn: ['gifthub', 'github-io'], common: true, nearWord: true, domain: 'github.com', category: 'Tech', ownsName: true, altDomains: ['githubusercontent.com', 'githubassets.com', 'github.blog', 'github.community', 'github.careers'] },
  { name: 'Vodafone', core: 'vodafone', domain: 'vodafone.com', category: 'Telecom', altDomains: ['vodafonecu.gr'], ownsName: true },
  { name: 'Indian Bank', core: 'indianbank', common: true, nearWord: true, domain: 'indianbank.in', category: 'Bank' },
  { name: 'Bank of India', core: 'bankofindia', domain: 'bankofindia.co.in', category: 'Bank', altDomains: ['bankofindia.com'] },
  { name: 'Central Bank of India', core: 'centralbankofindia', domain: 'centralbank.bank.in', category: 'Bank', altDomains: ['centralbankofindia.co.in'] },
  { name: 'Indian Overseas Bank', core: 'iobnet', common: true, nearWord: true, domain: 'iob.in', category: 'Bank', altDomains: ['iobnet.co.in', 'iob.bank.in'] },
  { name: 'UCO Bank', core: 'ucobank', common: true, nearWord: true, domain: 'ucobank.com', category: 'Bank', altDomains: ['uco.bank.in'] },
  { name: 'Federal Bank', core: 'federalbank', notIn: ['securityfederalbank'], common: true, nearWord: true, domain: 'federalbank.co.in', category: 'Bank', altDomains: ['federal.bank.in'] },
  { name: 'IDBI Bank', core: 'idbibank', common: true, nearWord: true, domain: 'idbibank.in', category: 'Bank', altDomains: ['idbi.bank.in'] },
  { name: 'RBL Bank', core: 'rblbank', common: true, nearWord: true, domain: 'rblbank.com', category: 'Bank', altDomains: ['rbl.bank.in'] },
  { name: 'Bandhan Bank', core: 'bandhanbank', domain: 'bandhanbank.com', category: 'Bank', altDomains: ['bandhan.bank.in'] },
  { name: 'AU Small Finance Bank', core: 'aubank', common: true, nearWord: true, domain: 'aubank.in', category: 'Bank', altDomains: ['au.bank.in'] },
  { name: 'Karnataka Bank', core: 'karnatakabank', domain: 'karnatakabank.bank.in', category: 'Bank', altDomains: ['karnatakabank.com'] },
  { name: 'South Indian Bank', core: 'southindianbank', domain: 'southindianbank.com', category: 'Bank' },
  { name: 'ICICI Direct', core: 'icicidirect', domain: 'icicidirect.com', category: 'Finance' },
  { name: 'HDFC Life', core: 'hdfclife', domain: 'hdfclife.com', category: 'Insurance', altDomains: ['apps-hdfclife.com'] },
  { name: 'SBI Life', core: 'sbilife', common: true, nearWord: true, domain: 'sbilife.co.in', category: 'Insurance', altDomains: ['sbilifeinsurance.com'] },
  { name: 'MobiKwik', core: 'mobikwik', domain: 'mobikwik.com', category: 'Payments' },
  { name: 'FreeCharge', core: 'freecharge', domain: 'freecharge.in', category: 'Payments' },
  { name: 'BharatPe', core: 'bharatpe', domain: 'bharatpe.com', category: 'Payments', altDomains: ['bharatpe.in'] },
  { name: 'Cashfree', core: 'cashfree', domain: 'cashfree.com', category: 'Payments' },
  { name: 'Angel One', core: 'angelone', common: true, nearWord: true, domain: 'angelone.in', category: 'Finance', altDomains: ['angelonemf.com'] },
  { name: 'BSNL', core: 'bsnl', domain: 'bsnl.co.in', category: 'Telecom', altDomains: ['bsnl.in'] },
  { name: 'JioMart', core: 'jiomart', common: true, nearWord: true, domain: 'jiomart.com', category: 'Shopping' },
  { name: 'BigBasket', core: 'bigbasket', common: true, nearWord: true, domain: 'bigbasket.com', category: 'Shopping' },
  { name: 'Blinkit', core: 'blinkit', common: true, nearWord: true, domain: 'blinkit.com', category: 'Shopping' },
  { name: 'Tata CLiQ', core: 'tatacliq', domain: 'tatacliq.com', category: 'Shopping', notIn: ['attackiq'] },
  { name: 'Dream11', core: 'dream11', domain: 'dream11.com', category: 'Gaming', notIn: ['stream11'] },
  { name: 'redBus', core: 'redbus', common: true, nearWord: true, domain: 'redbus.in', category: 'Travel', altDomains: ['redbus.com', 'redbus.my', 'redbus.id', 'redbus.pe', 'redbus.sg', 'redbus.vn'] },
  { name: 'Goibibo', core: 'goibibo', domain: 'goibibo.com', category: 'Travel' },
  { name: 'Cleartrip', core: 'cleartrip', domain: 'cleartrip.com', category: 'Travel', notIn: ['cleartrail', 'clearprop'], altDomains: ['cleartrip.ae', 'cleartrip.sa'] },
  { name: 'ixigo', core: 'ixigo', common: true, nearWord: true, domain: 'ixigo.com', category: 'Travel' },
  { name: 'IndiGo', core: 'goindigo', domain: 'goindigo.in', category: 'Travel' },
  { name: 'BookMyShow', core: 'bookmyshow', domain: 'bookmyshow.com', category: 'Media' },
  { name: 'Hotstar', core: 'hotstar', common: true, nearWord: true, domain: 'hotstar.com', category: 'Media', altDomains: ['jiohotstar.com'] },
  { name: 'NSDL', core: 'nsdl', domain: 'nsdl.com', category: 'Finance', altDomains: ['nsdl.co.in'] },
  { name: 'PM-KISAN', core: 'pmkisan', domain: 'pmkisan.gov.in', category: 'Government' },
  { name: 'GST Portal', core: 'gstindia', common: true, nearWord: true, domain: 'gst.gov.in', category: 'Government' },
  // Rarely phished by name (0-4 live hosts of 393k) but their names sit in many ordinary
  // sites: warn only beside bait or on a cheap address (`generic`).
  { name: 'Walmart', core: 'walmart', domain: 'walmart.com', category: 'Shopping', ownsName: true, generic: true },
  { name: 'Verizon', core: 'verizon', domain: 'verizon.com', category: 'Telecom', ownsName: true, altDomains: ['verizonwireless.com'], generic: true },
  { name: 'Epic Games', core: 'epicgames', domain: 'epicgames.com', category: 'Gaming', altDomains: ['epicgames.dev', 'epicgames.net'], generic: true },
  { name: 'PlayStation', core: 'playstation', domain: 'playstation.com', category: 'Gaming', notIn: ['plantation', 'peakstation'], ownsName: true, generic: true },
  { name: 'Twitch', core: 'twitch', domain: 'twitch.tv', category: 'Social', ownsName: true, generic: true },
  { name: 'OpenAI', core: 'openai', notIn: ['openair'], domain: 'openai.com', category: 'Tech', ownsName: true, generic: true },
  { name: 'Robinhood', core: 'robinhood', domain: 'robinhood.com', category: 'Finance', ownsName: true, generic: true },
  { name: 'AT&T', core: 'att', domain: 'att.com', category: 'Telecom', ownsName: true, generic: true, altDomains: ['att.net'] },
  { name: 'Naver', core: 'naver', domain: 'naver.com', category: 'Tech', ownsName: true, generic: true, nearWord: true, called: ['네이버'] },
  { name: 'Internal Revenue Service', core: 'irs', domain: 'irs.gov', category: 'Government', generic: true, called: ['irs'] },
  { name: 'Purolator', core: 'purolator', domain: 'purolator.com', category: 'Logistics', generic: true },
  // Mail logins, faked constantly. After Microsoft and Google, which own these addresses.
  // 'Mail' = every company's own webmail page says Outlook, so a page title proves nothing.
  { name: 'Outlook', core: 'outlook', domain: 'outlook.com', category: 'Mail', generic: true },
  { name: 'Office 365', core: 'office365', domain: 'office.com', category: 'Mail', altDomains: ['office365.com', 'office365.us'], generic: true },
  { name: 'Hotmail', core: 'hotmail', domain: 'hotmail.com', category: 'Mail', generic: true },
  { name: 'Gmail', core: 'gmail', domain: 'gmail.com', category: 'Mail', generic: true, nearWord: true },
]

// Registries where only verified institutions can register a name: RBI made
// .bank.in mandatory for Indian banks (circular of 22 Apr 2025; IDRBT is the sole
// registrar) and reserved .fin.in for other financial entities. A name under these
// cannot be a lookalike bought by an attacker.
// .gov.in / .nic.in / .mil.in are reserved for the Government of India (NIC);
// .sbi and .statebank are SBI's own brand TLDs.
export const VERIFIED_SUFFIXES = new Set(['bank.in', 'fin.in', 'gov.in', 'nic.in', 'mil.in', 'sbi', 'statebank'])

// Closed ".brand" TLDs: only the brand itself can register under these, so
// blog.google or aws.amazon is the brand's own. Explicit list: a learned site whose
// name happens to equal an open TLD (shop, online…) must never whitelist that TLD.
export const DOT_BRAND_TLDS: Record<string, string> = {
  google: 'google', youtube: 'youtube', amazon: 'amazon', aws: 'amazon', apple: 'apple',
  microsoft: 'microsoft', linkedin: 'linkedin', netflix: 'netflix', hsbc: 'hsbc', chase: 'chase',
  dhl: 'dhl', fedex: 'fedex', yahoo: 'yahoo', adobe: 'adobe', dropbox: 'dropbox',
  spotify: 'spotify', booking: 'booking', jio: 'jio', sbi: 'sbi', statebank: 'sbi',
}

// Content-delivery and DNS plumbing. Names like www.apple.com.edgekey.net are set up
// by the brand itself with its CDN. Only networks where a customer cannot pick a free
// name belong here: trafficmanager.net, cloudapp.azure.com, fastly.net, translate.goog
// and ampproject.org all let anyone put a page up, so they are judged normally.
export const INFRA = ['akadns.net', 'edgesuite.net', 'edgekey.net', 'akamaized.net', 'akamai.net', 'akamaiedge.net', 'akahost.net',
  'azure.net', 'msedge.net', // its numbered siblings are separate domains, so each is listed: anyone could buy 'x-msedge.net'
  'a-dc-msedge.net', 'a-msedge.net', 'arc-dc-msedge.net', 'arc-msedge.net', 'arm-dc-msedge.net', 'arm-msedge.net', 'au-msedge.net', 'ax-dc-msedge.net', 'ax-msedge.net', 'b-dc-msedge.net', 'b-msedge.net', 'bx-dc-msedge.net', 'bx-msedge.net', 'c-dc-msedge.net', 'c-msedge.net', 'cn-msedge.net', 'dc-msedge.net', 'dual-s-dc-msedge.net', 'dual-s-msedge.net', 'e-dc-msedge.net', 'e-msedge.net', 'ea-msedge.net', 'ev2-dc-msedge.net', 'ev2-msedge.net', 'exo-dc-msedge.net', 'exo-msedge.net', 'f-msedge.net', 'fb-t-msedge.net', 'fbs1-t-msedge.net', 'fbs2-t-msedge.net', 'fdv2-t-msedge.net', 'k-dc-msedge.net', 'k-msedge.net', 'l-dc-msedge.net', 'l-msedge.net', 'ln-dc-msedge.net', 'ln-msedge.net', 'm1-msedge.net', 'mcr-dc-msedge.net', 'mcr-msedge.net', 'o-dc-msedge.net', 'o-msedge.net', 'p-dc-msedge.net', 'p-msedge.net', 'q-msedge.net', 'q-t-msedge.net', 's-dc-msedge.net', 's-msedge.net', 'spo-dc-msedge.net', 'spo-msedge.net', 'spov-dc-msedge.net', 'spov-msedge.net', 't-msedge.net', 't-s1-msedge.net', 't-s2-msedge.net', 'teams-dc-msedge.net', 'teams-msedge.net', 'wac-dc-msedge.net', 'wac-msedge.net', 'ztna1p-fallback-msedge.net', 'ztna1p-msedge.net', 'ztna3p-fallback-msedge.net', 'ztna3p-msedge.net',
  'mcas.ms', 'aaplimg.com', 'cdn.cloudflare.net', 'cngslb.com',
  'cdngslb.com', 'alikunlun.com', 'awsdns.com', 'omtrdc.net', 'ntp.org']

// Business services where a customer company gets its own sub-domain and the page is the
// service's own (a sign-in, a supplier portal), never free-form content someone could
// write. Survey, form and link services do not belong here.
export const TENANT_HOSTS = new Set(['coupahost.com', 'salesforce.com', 'goskope.com', 'securly.com', 'okta.com', 'service-now.com',
  'myworkdayjobs.com', 'successfactors.com', 'zscaler.net', 'uribl.com'])

// Companies' own addresses on shared business services: linked from the brand's own site, or
// in everyday use (Cisco Umbrella) and absent from the phishing feed. Exact hosts only. The
// name is already taken, so nobody else can register it; any other brand name stays suspicious.
export const VERIFIED_TENANTS = new Set([
  'yahoo.uservoice.com', 'aliexpress.onelink.me', 'angel-one.onelink.me', 'angelone.onelink.me', 'discordapp.onelink.me', 'hotstar.onelink.me',
  'icicibank.onelink.me', 'kraken.onelink.me', 'meesho.onelink.me', 'myntra.onelink.me', 'paypay.onelink.me',
  'roblox.onelink.me', 'swiggy.onelink.me', 'tiktoklite.onelink.me', 'walmart.onelink.me',
  'amazon.enterprise.slack.com', 'apple.enterprise.slack.com', 'netflix.enterprise.slack.com', 'dropbox.slack.com',
  'dropbox.gcs-web.com', 'fedex.eu.qualtrics.com', 'santander.co1.qualtrics.com',
])

// TLDs commonly abused for throwaway phishing domains.
export const SUSPICIOUS_TLDS = new Set([
  'xyz', 'top', 'tk', 'ml', 'ga', 'cf', 'gq', 'buzz', 'click', 'link',
  'live', 'online', 'site', 'website', 'club', 'icu', 'rest', 'cam',
  'support', 'work', 'fit', 'shop', 'store', 'win', 'bid', 'loan',
  // Cheap new gTLDs heavily used for phishing (red-team RT-03: a brand's
  // exact name on these read as "official" before).
  'sbs', 'cfd', 'bond', 'cyou', 'autos', 'lol', 'beauty', 'quest', 'mom',
  'hair', 'skin', 'makeup', 'boats', 'monster', 'vip', 'pw',
  // v0.5: at least 3x over-represented in live phishing against ordinary sites.
  'vu', 'xin', 'casa', 'qpon', 'cc', 'bar', 'homes', 'help', 'life',
])

// Mainstream TLDs where a global brand that owns its name is expected to sit
// (2-letter ccTLDs are accepted separately in scoring.ts mainstreamTld()).
export const COMMON_TLDS = new Set([
  'com', 'in', 'co', 'org', 'net', 'gov', 'app', 'io', 'me', 'info', 'dev', 'biz', 'edu',
])

// Words attackers bolt onto a brand to manufacture urgency. The second line is
// India-specific bait (net-banking, Aadhaar/KYC, e-challan, parcel redelivery).
export const LURE_WORDS = [
  'login', 'verify', 'secure', 'account', 'update', 'kyc', 'support',
  'reward', 'refund', 'offer', 'bonus', 'wallet', 'signin', 'confirm',
  'alert', 'block', 'unlock', 'service', 'help', 'care', 'official',
  'netbanking', 'banking', 'yono', 'cashback', 'aadhaar', 'aadhar', 'ekyc', 'redeem',
  'prize', 'lottery', 'gift', 'claim', 'pension', 'subsidy', 'challan', 'fastag',
  'parcel', 'redelivery', 'tracking', 'points', 'creditcard', 'upi',
  // v0.5: words that sit next to a brand in live phishing and almost never in
  // ordinary site names (measured on the dev half, scripts/eval/bench.ts).
  'verif', 'issue', 'policy', 'checkpoint', 'violat', 'copyright', 'moderat', 'security', 'recover', 'payment',
  'billing', 'invoice', 'konfirmasi', 'validat', 'findmy', 'locked', 'suspend', 'restrict', 'appeal', 'authent',
  'invite', 'customer', 'safety', 'admin', 'identi', 'hypesquad',
]
