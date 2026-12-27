// What to do after typing something on a fake site. The steps depend on the country: who to
// call and where to report. Every address and number here was read from the official page on
// 2026-12-28; check them again before each release.
type Step = [title: string, text: string] // [text](address) makes a link

const BANK = 'Use the number on the back of your card, never one from a message or a web search. Ask them to block the card or online banking.'
const bank = (more = ''): Step => ['Call your bank', more ? `${BANK} ${more}` : BANK]
const PASSWORD: Step = ['Change the password', 'Do it on the real site, and anywhere else you use the same one.']

const COUNTRIES: Record<string, { name: string; zone: RegExp; steps: Step[]; message?: string }> = {
  IN: { name: 'India', zone: /^Asia\/(?:Kolkata|Calcutta)$/, steps: [
    ['Call [1930](tel:1930)', 'It is the government’s free cyber fraud helpline. If money has gone, tell them the amount, the time and the transaction number.'],
    bank(), PASSWORD,
    ['File a complaint at [cybercrime.gov.in](https://cybercrime.gov.in/)', 'Keep the complaint number. Do this and tell your bank within 5 days: refund rules can depend on it.'],
  ], message: 'Report it at [sancharsaathi.gov.in](https://sancharsaathi.gov.in/sfc/).' },
  US: { name: 'United States', zone: /^(?:America\/(?:New_York|Detroit|Chicago|Denver|Boise|Phoenix|Los_Angeles|Anchorage|Juneau|Sitka|Nome|Menominee|Indiana.*|Kentucky.*|North_Dakota.*)|Pacific\/Honolulu)$/, steps: [
    bank(), PASSWORD,
    ['Report it at [reportfraud.ftc.gov](https://reportfraud.ftc.gov/)', 'If you gave your Social Security number, start at [identitytheft.gov](https://www.identitytheft.gov/). If money has gone, also tell the FBI at [ic3.gov](https://www.ic3.gov/).'],
  ] },
  GB: { name: 'United Kingdom', zone: /^Europe\/(?:London|Belfast)$/, steps: [
    bank('Or dial [159](tel:159), which connects you to most UK banks.'), PASSWORD,
    ['Report it at [reportfraud.police.uk](https://www.reportfraud.police.uk/)', 'Or call [0300 123 2040](tel:03001232040). In Scotland, call the police on [101](tel:101).'],
  ], message: 'Forward a text to 7726, or an email to report@phishing.gov.uk.' },
  CA: { name: 'Canada', zone: /^America\/(?:Toronto|Montreal|Vancouver|Edmonton|Winnipeg|Regina|Halifax|Moncton|St_Johns|Whitehorse|Yellowknife|Iqaluit)$/, steps: [
    bank(), PASSWORD,
    ['Report it at [reportcyberandfraud.canada.ca](https://reportcyberandfraud.canada.ca/)', 'If money has gone, tell your local police too.'],
  ] },
  AU: { name: 'Australia', zone: /^Australia\//, steps: [
    bank(), PASSWORD,
    ['Report it at [cyber.gov.au](https://www.cyber.gov.au/report)', 'If you gave details from an ID document, call IDCARE on [1800 595 160](tel:1800595160). It is free.'],
  ], message: 'Report it at [scamwatch.gov.au](https://www.scamwatch.gov.au/report-a-scam).' },
  SG: { name: 'Singapore', zone: /^Asia\/Singapore$/, steps: [
    bank(), PASSWORD,
    ['Report it to the police at [police.gov.sg](https://www.police.gov.sg/)', 'Not sure it was a scam? Call the ScamShield helpline on [1799](tel:1799), day or night.'],
  ] },
  AE: { name: 'United Arab Emirates', zone: /^Asia\/Dubai$/, steps: [
    bank(), PASSWORD,
    ['Report it to the police', 'Each emirate has its own service. The government lists them at [u.ae](https://u.ae/en/information-and-services/justice-safety-and-the-law/cyber-safety-and-digital-security/report-cybercrimes-online).'],
  ] },
  '': { name: 'Another country', zone: /^/, steps: [ // last: matches every zone left
    bank(), PASSWORD,
    ['Tell the police', 'Ask for a report number: your bank may want it. Look for the reporting page on your government’s own website, not in an advert.'],
  ] },
}

function fill(el: Element, text: string) {
  el.append(...text.split(/(\[[^\]]+\]\([^)]+\))/).map((t) => {
    const m = t.match(/^\[(.+)\]\((.+)\)$/)
    return m ? Object.assign(document.createElement('a'), { textContent: m[1], href: m[2] }) : t
  }))
  return el
}

const make = (tag: string, text: string) => fill(document.createElement(tag), text)
const pick = document.querySelector('select')!
function show() {
  const c = COUNTRIES[pick.value]
  document.querySelector('ol')!.replaceChildren(...c.steps.map(([title, text]) => {
    const li = document.createElement('li')
    li.append(make('h2', title), make('p', text))
    return li
  }))
  document.querySelector('#message')!.replaceChildren(...(c.message ? make('p', `Nothing lost, only a suspicious message? ${c.message}`).childNodes : []))
}
for (const [code, c] of Object.entries(COUNTRIES)) pick.append(new Option(c.name, code))
// The time zone, not the language: most computers in India say 'English (United States)'.
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
pick.value = Object.entries(COUNTRIES).find(([, c]) => c.zone.test(zone))![0]
pick.onchange = show
show()
