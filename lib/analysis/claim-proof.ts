import { hasAwarenessFraming, stripAwarenessExamples } from './context';

export type ClaimProofVerdict = 'High risk' | 'Suspicious' | 'No red flag found';

/**
 * Three-state proof handling (CFET): a claimed brand's link proof is
 * MATCH (final domain is official), MISMATCH (final domain is known and
 * unofficial — the only state that triggers the hard identity floor),
 * or UNVERIFIABLE (a generic shortener whose redirect was not resolved,
 * so the real destination is unknown). NONE means there was no claimed
 * brand, no link, or a verified non-contradiction (merchant/news
 * courtesy). Forcing UNVERIFIABLE into MISMATCH was the largest
 * false-alarm class on the frozen holdout: genuine brand alerts often
 * link through generic shorteners.
 */
export type ProofState = 'MATCH' | 'MISMATCH' | 'UNVERIFIABLE' | 'NONE';

/**
 * Generic link shorteners anyone can use. The shortener domain itself
 * proves nothing about the sender; only the resolved final domain does.
 * A brand's own official shortlink (amzn.to, rzp.io, fkrt.it, wa.me,
 * g.co) is in the registry and matches normally — it is not generic.
 */
export const genericShortenerDomains = new Set([
  'bit.ly', 'tinyurl.com', 'shorturl.at', 'is.gd', 'rb.gy', 't.co',
  'goo.gl', 'ow.ly', 'cutt.ly', 'rebrand.ly', 'buff.ly', 'tiny.cc',
  'v.gd', 's.id', 'short.io', 'bl.ink', 'dlvr.it', 'ift.tt', 'qr.ae',
]);

export function isGenericShortener(domain: string): boolean {
  return genericShortenerDomains.has(domain);
}

export interface OfficialBrand {
  name: string;
  aliases: string[];
  domains: string[];
}

/**
 * Small, auditable registry. A domain not listed here is "unknown", never
 * "safe". Sub-brand domains are listed under the parent brand so genuine
 * SBI Life / HDFC Life / Kotak Securities style messages are not flagged
 * as mismatches (verified against the brands' own published sites,
 * Dec 2026: sbilife.co.in, hdfclife.com, kotaksecurities.com,
 * iciciprulife.com, paytmbank.com, wa.me for WhatsApp). Official
 * shortlinks (rzp.io for Razorpay payment links, amzn.to for Amazon,
 * fkrt.it for Flipkart) and mutual-fund / general-insurance sub-brand
 * domains (sbimf.com, hdfcfund.com, hdfcergo.com, icicipruamc.com,
 * icicilombard.com, kotakmf.com) are listed for the same reason:
 * genuine SIP/statement/payment-link messages link there.
 */
export const officialRegistry: OfficialBrand[] = [
  // onlinesbi.com is SBI's legacy net-banking domain, still seen in older
  // genuine alerts (false positive on the Ushaar Indic external set).
  // Indian banks migrated to the RBI-mandated .bank.in namespace
  // (deadline 31 Oct 2025); both legacy and .bank.in domains are listed
  // so genuine new-domain alerts are not flagged as mismatches.
  { name: 'State Bank of India (SBI)', aliases: ['SBI Life', 'SBI Card', 'SBI', 'State Bank of India', 'State Bank'], domains: ['sbi.co.in', 'sbi.bank.in', 'onlinesbi.sbi', 'onlinesbi.com', 'sbicard.com', 'sbilife.co.in', 'sbimf.com'] },
  { name: 'HDFC Bank', aliases: ['HDFC Securities', 'HDFC Life', 'HDFC Ergo', 'HDFC Mutual Fund', 'HDFC Bank', 'HDFC'], domains: ['hdfcbank.com', 'hdfc.bank.in', 'hdfcsec.com', 'hdfclife.com', 'hdfcfund.com', 'hdfcergo.com'] },
  { name: 'ICICI Bank', aliases: ['ICICI Prudential Life', 'ICICI Prudential Mutual Fund', 'ICICI Prudential', 'ICICI Pru Life', 'ICICI Lombard', 'ICICI Life', 'ICICI Bank', 'ICICI'], domains: ['icicibank.com', 'icici.bank.in', 'icicidirect.com', 'iciciprulife.com', 'icicilife.com', 'icicipruamc.com', 'icicilombard.com'] },
  { name: 'Axis Bank', aliases: ['Axis Bank', 'Axis'], domains: ['axisbank.com', 'axis.bank.in'] },
  { name: 'Kotak Mahindra Bank', aliases: ['Kotak Securities', 'Kotak Mutual Fund', 'Kotak Mahindra', 'Kotak Bank', 'Kotak'], domains: ['kotak.com', 'kotak.bank.in', 'kotaksecurities.com', 'kotakmf.com'] },
  { name: 'Punjab National Bank (PNB)', aliases: ['PNB', 'Punjab National Bank'], domains: ['pnbindia.in', 'pnb.bank.in'] },
  { name: 'Bank of Baroda', aliases: ['Bank of Baroda', 'BOB'], domains: ['bankofbaroda.in', 'bankofbaroda.bank.in'] },
  { name: 'Canara Bank', aliases: ['Canara Bank', 'Canara'], domains: ['canarabank.com', 'canarabank.bank.in'] },
  { name: 'Union Bank of India', aliases: ['Union Bank of India', 'Union Bank'], domains: ['unionbankofindia.co.in', 'unionbankofindia.bank.in'] },
  { name: 'Bank of India', aliases: ['Bank of India', 'BOI'], domains: ['bankofindia.co.in', 'bankofindia.bank.in'] },
  { name: 'Indian Bank', aliases: ['Indian Bank'], domains: ['indianbank.in', 'indianbank.bank.in'] },
  { name: 'Central Bank of India', aliases: ['Central Bank of India'], domains: ['centralbankofindia.co.in', 'centralbank.bank.in'] },
  { name: 'UCO Bank', aliases: ['UCO Bank', 'UCO'], domains: ['ucobank.com', 'uco.bank.in'] },
  { name: 'Indian Overseas Bank (IOB)', aliases: ['Indian Overseas Bank', 'IOB'], domains: ['iob.in', 'iob.bank.in'] },
  { name: 'Bank of Maharashtra', aliases: ['Bank of Maharashtra'], domains: ['bankofmaharashtra.in', 'bankofmaharashtra.bank.in'] },
  { name: 'Punjab and Sind Bank', aliases: ['Punjab and Sind Bank', 'Punjab & Sind Bank'], domains: ['punjabandsindbank.co.in', 'punjabandsind.bank.in'] },
  { name: 'IndusInd Bank', aliases: ['IndusInd Bank', 'IndusInd'], domains: ['indusind.com', 'indusind.bank.in'] },
  { name: 'Yes Bank', aliases: ['Yes Bank', 'YES Bank'], domains: ['yesbank.in', 'yes.bank.in'] },
  { name: 'IDFC First Bank', aliases: ['IDFC First Bank', 'IDFC FIRST', 'IDFC Bank', 'IDFC'], domains: ['idfcfirstbank.com', 'idfcfirst.bank.in'] },
  { name: 'Federal Bank', aliases: ['Federal Bank'], domains: ['federalbank.co.in', 'federal.bank.in'] },
  { name: 'IDBI Bank', aliases: ['IDBI Bank', 'IDBI'], domains: ['idbibank.in', 'idbi.bank.in'] },
  { name: 'Bandhan Bank', aliases: ['Bandhan Bank', 'Bandhan'], domains: ['bandhanbank.com', 'bandhan.bank.in'] },
  { name: 'RBL Bank', aliases: ['RBL Bank', 'RBL'], domains: ['rblbank.com', 'rbl.bank.in'] },
  { name: 'AU Small Finance Bank', aliases: ['AU Small Finance Bank', 'AU Bank', 'AU SFB'], domains: ['aubank.in', 'au.bank.in'] },
  { name: 'Karnataka Bank', aliases: ['Karnataka Bank'], domains: ['karnatakabank.com', 'karnatakabank.bank.in'] },
  { name: 'Karur Vysya Bank', aliases: ['Karur Vysya Bank', 'KVB'], domains: ['kvb.co.in', 'kvb.bank.in'] },
  { name: 'South Indian Bank', aliases: ['South Indian Bank', 'SIB'], domains: ['southindianbank.com', 'southindian.bank.in'] },
  { name: 'City Union Bank', aliases: ['City Union Bank', 'CUB'], domains: ['cityunionbank.com', 'cub.bank.in'] },
  { name: 'Jammu and Kashmir Bank', aliases: ['Jammu and Kashmir Bank', 'J&K Bank', 'JK Bank'], domains: ['jkbank.com', 'jkbank.bank.in'] },
  { name: 'Bajaj Finance', aliases: ['Bajaj Finserv', 'Bajaj Finance'], domains: ['bajajfinserv.in', 'bajajfinance.in'] },
  { name: 'Zerodha', aliases: ['Zerodha'], domains: ['zerodha.com'] },
  { name: 'Groww', aliases: ['Groww'], domains: ['groww.in'] },
  { name: 'Upstox', aliases: ['Upstox'], domains: ['upstox.com'] },
  { name: 'Angel One', aliases: ['Angel One', 'Angel Broking'], domains: ['angelone.in'] },
  { name: 'BHIM UPI', aliases: ['BHIM UPI', 'BHIM'], domains: ['bhimupi.org.in'] },
  { name: 'Razorpay', aliases: ['Razorpay'], domains: ['razorpay.com', 'rzp.io'] },
  { name: 'CRED', aliases: ['CRED'], domains: ['cred.club'] },
  { name: 'Reserve Bank of India (RBI)', aliases: ['RBI', 'Reserve Bank of India'], domains: ['rbi.org.in'] },
  { name: 'SEBI', aliases: ['SEBI'], domains: ['sebi.gov.in'] },
  { name: 'IRDAI', aliases: ['IRDAI'], domains: ['irdai.gov.in'] },
  { name: 'NPCI / UPI', aliases: ['NPCI'], domains: ['npci.org.in'] },
  { name: 'UIDAI / Aadhaar', aliases: ['UIDAI', 'Aadhaar'], domains: ['uidai.gov.in'] },
  { name: 'Income Tax Department', aliases: ['Income Tax Department', 'Income Tax'], domains: ['incometax.gov.in'] },
  { name: 'EPFO', aliases: ['EPFO', 'Employees Provident Fund'], domains: ['epfindia.gov.in'] },
  { name: 'IRCTC', aliases: ['IRCTC'], domains: ['irctc.co.in'] },
  { name: 'India Post', aliases: ['India Post'], domains: ['indiapost.gov.in'] },
  { name: 'LIC', aliases: ['LIC', 'Life Insurance Corporation'], domains: ['licindia.in'] },
  { name: 'Amazon India', aliases: ['Amazon'], domains: ['amazon.in', 'amazon.com', 'amazon.jobs', 'amzn.to', 'amzn.in'] },
  { name: 'Flipkart', aliases: ['Flipkart'], domains: ['flipkart.com', 'fkrt.it'] },
  { name: 'Paytm', aliases: ['Paytm Payments Bank', 'Paytm Bank', 'Paytm'], domains: ['paytm.com', 'paytmbank.com'] },
  { name: 'PhonePe', aliases: ['PhonePe'], domains: ['phonepe.com'] },
  { name: 'WhatsApp', aliases: ['WhatsApp'], domains: ['whatsapp.com', 'wa.me'] },
  { name: 'Telegram', aliases: ['Telegram'], domains: ['telegram.org'] },
  { name: 'DigiLocker', aliases: ['DigiLocker'], domains: ['digilocker.gov.in'] },
  { name: 'PM-KISAN', aliases: ['PM-KISAN', 'PM Kisan', 'PMKISAN'], domains: ['pmkisan.gov.in'] },
  { name: 'Ayushman Bharat (PM-JAY)', aliases: ['Ayushman Bharat', 'PM-JAY', 'PMJAY'], domains: ['pmjay.gov.in', 'nha.gov.in'] },
  { name: 'GST Portal', aliases: ['GST Portal', 'GST'], domains: ['gst.gov.in'] },
  { name: 'Ministry of Corporate Affairs (MCA)', aliases: ['Ministry of Corporate Affairs', 'MCA21', 'MCA'], domains: ['mca.gov.in'] },
  { name: 'ESIC', aliases: ['ESIC', 'Employees State Insurance'], domains: ['esic.gov.in'] },
  { name: 'Passport Seva', aliases: ['Passport Seva', 'Passport Office'], domains: ['passportindia.gov.in'] },
  { name: 'Parivahan', aliases: ['Parivahan', 'VAHAN', 'SARATHI'], domains: ['parivahan.gov.in'] },
  { name: 'Cyber Crime Portal', aliases: ['Cyber Crime Portal', 'cybercrime.gov.in'], domains: ['cybercrime.gov.in'] },
  { name: 'TRAI', aliases: ['TRAI'], domains: ['trai.gov.in'] },
  { name: 'e-Shram', aliases: ['e-Shram', 'eShram'], domains: ['eshram.gov.in'] },
  { name: 'Meesho', aliases: ['Meesho'], domains: ['meesho.com'] },
  { name: 'Myntra', aliases: ['Myntra'], domains: ['myntra.com'] },
  { name: 'Swiggy', aliases: ['Swiggy'], domains: ['swiggy.com'] },
  { name: 'Zomato', aliases: ['Zomato'], domains: ['zomato.com'] },
  { name: 'Blinkit', aliases: ['Blinkit'], domains: ['blinkit.com'] },
  { name: 'MakeMyTrip', aliases: ['MakeMyTrip'], domains: ['makemytrip.com'] },
  { name: 'IndiGo', aliases: ['IndiGo'], domains: ['goindigo.in'] },
  { name: 'Air India', aliases: ['Air India'], domains: ['airindia.com'] },
  { name: 'MobiKwik', aliases: ['MobiKwik'], domains: ['mobikwik.com'] },
  { name: 'BharatPe', aliases: ['BharatPe'], domains: ['bharatpe.com'] },
  { name: 'Delhivery', aliases: ['Delhivery'], domains: ['delhivery.com'] },
  { name: 'Blue Dart', aliases: ['Blue Dart', 'BlueDart'], domains: ['bluedart.com'] },
  { name: 'DTDC', aliases: ['DTDC'], domains: ['dtdc.in'] },
  { name: 'Jio', aliases: ['Reliance Jio', 'Jio'], domains: ['jio.com'] },
  { name: 'Airtel', aliases: ['Airtel'], domains: ['airtel.in', 'airtel.com'] },
  { name: 'BSNL', aliases: ['BSNL'], domains: ['bsnl.co.in'] },
  { name: 'Election Commission of India (ECI)', aliases: ['Election Commission of India', 'Election Commission', 'ECI'], domains: ['eci.gov.in'] },
  { name: 'UMANG', aliases: ['UMANG'], domains: ['umang.gov.in'] },
  { name: 'NSE', aliases: ['National Stock Exchange', 'NSE'], domains: ['nseindia.com'] },
  { name: 'BSE', aliases: ['Bombay Stock Exchange', 'BSE'], domains: ['bseindia.com'] },
  // Global brands that dominate smishing corpora (the external Kavach/
  // Ushaar real sets are mostly global-brand phishing) and common Indian
  // scam targets beyond banks/government.
  { name: 'Google', aliases: ['Google Pay', 'GPay', 'Google'], domains: ['google.com', 'g.co'] },
  { name: 'Microsoft', aliases: ['Microsoft', 'Outlook', 'Office 365'], domains: ['microsoft.com', 'outlook.com', 'live.com'] },
  { name: 'Apple', aliases: ['Apple', 'iCloud', 'iTunes'], domains: ['apple.com', 'icloud.com'] },
  { name: 'Netflix', aliases: ['Netflix'], domains: ['netflix.com'] },
  { name: 'DHL', aliases: ['DHL'], domains: ['dhl.com'] },
  { name: 'FedEx', aliases: ['FedEx'], domains: ['fedex.com'] },
  { name: 'Uber', aliases: ['Uber'], domains: ['uber.com'] },
  { name: 'Ola', aliases: ['Ola Cabs', 'Ola'], domains: ['olacabs.com'] },
  { name: 'BookMyShow', aliases: ['BookMyShow'], domains: ['bookmyshow.com'] },
  { name: 'Policybazaar', aliases: ['Policybazaar', 'Policy Bazaar'], domains: ['policybazaar.com'] },
  { name: 'NSDL', aliases: ['NSDL'], domains: ['nsdl.co.in'] },
  { name: 'CDSL', aliases: ['CDSL'], domains: ['cdslindia.com'] },
  { name: 'MyGov', aliases: ['MyGov'], domains: ['mygov.in'] },
  { name: 'Sanchar Saathi', aliases: ['Sanchar Saathi', 'Chakshu'], domains: ['sancharsaathi.gov.in'] },
  { name: 'NHAI / FASTag', aliases: ['FASTag', 'NHAI', 'National Highways Authority'], domains: ['nhai.gov.in', 'ihmcl.co.in'] },
  { name: 'SpiceJet', aliases: ['SpiceJet'], domains: ['spicejet.com'] },
  { name: 'Akasa Air', aliases: ['Akasa Air', 'Akasa'], domains: ['akasaair.com'] },
  { name: 'Tata Capital', aliases: ['Tata Capital'], domains: ['tatacapital.com'] },
  { name: 'Muthoot Finance', aliases: ['Muthoot Finance', 'Muthoot'], domains: ['muthootfinance.com'] },
  { name: 'Shriram Finance', aliases: ['Shriram Finance'], domains: ['shriramfinance.in'] },
  { name: 'Nykaa', aliases: ['Nykaa'], domains: ['nykaa.com'] },
  { name: 'Ajio', aliases: ['Ajio', 'AJIO'], domains: ['ajio.com'] },
  { name: 'Dream11', aliases: ['Dream11'], domains: ['dream11.com'] },
  { name: 'CoinDCX', aliases: ['CoinDCX'], domains: ['coindcx.com'] },
  { name: 'WazirX', aliases: ['WazirX'], domains: ['wazirx.com'] },
  { name: 'Binance', aliases: ['Binance'], domains: ['binance.com'] },
  // Everyday Indian services whose genuine alerts were unrecognised
  // (no mismatch either way, but a scam impersonating them could not
  // be caught as a mismatch). Domains are each brand's published site.
  { name: 'PayU', aliases: ['PayU'], domains: ['payu.in'] },
  { name: 'BillDesk', aliases: ['BillDesk'], domains: ['billdesk.com'] },
  { name: 'CCAvenue', aliases: ['CCAvenue'], domains: ['ccavenue.com'] },
  { name: 'Zepto', aliases: ['Zepto'], domains: ['zeptonow.com'] },
  { name: 'BigBasket', aliases: ['BigBasket', 'bigbasket'], domains: ['bigbasket.com'] },
  { name: 'Urban Company', aliases: ['Urban Company'], domains: ['urbancompany.com'] },
  { name: 'Practo', aliases: ['Practo'], domains: ['practo.com'] },
  { name: 'redBus', aliases: ['redBus', 'RedBus'], domains: ['redbus.in'] },
  { name: 'OYO', aliases: ['OYO'], domains: ['oyorooms.com'] },
  { name: 'Goibibo', aliases: ['Goibibo'], domains: ['goibibo.com'] },
  { name: 'Cleartrip', aliases: ['Cleartrip'], domains: ['cleartrip.com'] },
  { name: 'Yatra', aliases: ['Yatra'], domains: ['yatra.com'] },
  { name: 'EaseMyTrip', aliases: ['EaseMyTrip'], domains: ['easemytrip.com'] },
  { name: 'Tata Power', aliases: ['Tata Power'], domains: ['tatapower.com'] },
  { name: 'Star Health', aliases: ['Star Health'], domains: ['starhealth.in'] },
  { name: 'Max Life', aliases: ['Max Life'], domains: ['maxlifeinsurance.com'] },
  { name: 'Tata AIA', aliases: ['Tata AIA'], domains: ['tataaia.com'] },
  { name: 'Bajaj Allianz', aliases: ['Bajaj Allianz'], domains: ['bajajallianz.com'] },
  // Civic / exam bodies whose genuine notices are common hard negatives
  // and whose impersonation ("pay property-tax fine", "SSC job fee")
  // previously had no claimed brand to mismatch against.
  { name: 'MCGM (Mumbai Municipal Corporation)', aliases: ['MCGM', 'Brihanmumbai Municipal Corporation'], domains: ['mcgm.gov.in'] },
  { name: 'SSC (Staff Selection Commission)', aliases: ['Staff Selection Commission', 'SSC'], domains: ['ssc.gov.in'] },
  { name: 'UPSC', aliases: ['Union Public Service Commission', 'UPSC'], domains: ['upsc.gov.in'] },
];

const regulatorNames = new Set(['Reserve Bank of India (RBI)', 'SEBI', 'IRDAI', 'NPCI / UPI', 'UIDAI / Aadhaar', 'TRAI']);

/* ------------------------------------------------------------------ */
/* URL extraction: parse links as links, never as loose domain text.   */
/* A domain that only appears inside another link's path, query or    */
/* userinfo (https://evil.example/sbi.co.in,                          */
/* https://sbi.co.in@evil.example, ?next=sbi.co.in) is not proof of   */
/* anything — only the registrable host of each real link counts.     */
/* ------------------------------------------------------------------ */

const bareTlds = [
  'com', 'in', 'org', 'net', 'io', 'xyz', 'top', 'click', 'link', 'info',
  'site', 'online', 'live', 'app', 'me', 'co', 'support', 'ly', 'gl', 'gd',
  'cc', 'biz', 'us', 'uk', 'au', 'sg', 'ae', 'store', 'shop', 'vip', 'pro',
  'fun', 'icu', 'buzz', 'work', 'today', 'world', 'digital', 'finance',
  'bank', 'insurance', 'money', 'example', 'sbi', 'gov', 'edu', 'int', 'club',
  'to', 'it',
];
const hostLabel = String.raw`[a-z0-9](?:[a-z0-9-]*[a-z0-9])?`;
const bareHost = String.raw`(?:${hostLabel}\.)+(?:${bareTlds.join('|')})`;
const urlTail = String.raw`(?::\d{1,5})?(?:[/?#][^\s<>"')\]]*)?`;
const ipv4 = String.raw`(?:\d{1,3}\.){3}\d{1,3}`;

// One left-to-right scan. Alternation order matters: a scheme URL (or an
// email, or a userinfo trick) is consumed whole, so bare-domain matching
// can never re-find a "domain" hiding inside it.
const linkPattern = new RegExp(
  [
    String.raw`(?<scheme>(?:https?:)?//[^\s<>"')\]]+)`,
    // sbi.co.in@evil.example — the part before @ is userinfo, the real
    // host is after it. Only when the userinfo itself looks like a domain
    // ending in a known TLD; ordinary emails are skipped below.
    String.raw`(?<userinfo>(?<![a-z0-9@._/-])(?:${hostLabel}\.)+(?:${bareTlds.join('|')})@(?:${bareHost}|${ipv4})${urlTail})`,
    String.raw`(?<email>(?<![a-z0-9@._/-])[a-z0-9._%+-]+@(?:${bareHost}|${ipv4}))`,
    String.raw`(?<bare>(?<![a-z0-9@._/-])(?:www\.)?(?:${bareHost}|${ipv4})${urlTail})`,
  ].join('|'),
  'gi',
);

export interface UrlSpan {
  /** Normalised URL (bare domains gain an https:// scheme). */
  url: string;
  /** Exact text as it appeared in the message. */
  raw: string;
  start: number;
  end: number;
}

function trimLink(raw: string): string {
  return raw.replace(/[.,;:!?]+$/, '').replace(/['"]+$/, '');
}

function validIpv4(host: string): boolean {
  return host.split('.').every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255);
}

/**
 * Private/reserved IPs are not public proof links: genuine bank alerts
 * quote the login IP ("login from 192.168.1.45"), which must not become
 * a mismatched proof domain. A public IP link still counts as proof.
 */
function isPrivateIpv4(host: string): boolean {
  const [a, b] = host.split('.').map(Number);
  return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a === 0;
}

export function extractUrlSpans(text: string): UrlSpan[] {
  const spans: UrlSpan[] = [];
  for (const match of text.matchAll(linkPattern)) {
    if (match.index === undefined || match.groups?.email) continue;
    const raw = trimLink(match[0]);
    if (!raw) continue;
    let url: string;
    if (match.groups?.scheme) {
      url = raw.startsWith('//') ? `https:${raw}` : raw;
    } else {
      // Bare domain / IP / userinfo trick.
      const hostPart = raw.split(/[/?#:]/)[0].split('@').at(-1) ?? '';
      if (/^\d+\.\d+\.\d+\.\d+$/.test(hostPart) && (!validIpv4(hostPart) || isPrivateIpv4(hostPart))) continue;
      url = `https://${raw}`;
    }
    try {
      const parsed = new URL(url);
      if (!parsed.hostname) continue;
      if (/^\d+\.\d+\.\d+\.\d+$/.test(parsed.hostname) && (!validIpv4(parsed.hostname) || isPrivateIpv4(parsed.hostname))) continue;
    } catch {
      continue;
    }
    spans.push({ url, raw, start: match.index, end: match.index + raw.length });
  }
  return spans.slice(0, 20);
}

export function extractUrls(text: string): string[] {
  return [...new Set(extractUrlSpans(text).map((s) => s.url))].slice(0, 20);
}

/** Blank out link text (same length) so brand detection reads the message, not its URLs. */
export function stripUrls(text: string): string {
  let out = text;
  for (const span of extractUrlSpans(text)) {
    out = out.slice(0, span.start) + ' '.repeat(span.end - span.start) + out.slice(span.end);
  }
  return out;
}

const secondLevelSuffixes = new Set([
  // bank.in / fin.in / insurance.in are RBI-regulated namespaces: the
  // registrable domain is sbi.bank.in, never the shared "bank.in"
  // (otherwise an HDFC claim linking to sbi.bank.in would "match").
  'co.in', 'gov.in', 'ac.in', 'org.in', 'net.in', 'res.in', 'firm.in', 'ind.in', 'gen.in', 'nic.in',
  'bank.in', 'fin.in', 'insurance.in', 'npci.in',
  'co.uk', 'org.uk', 'ac.uk', 'com.au', 'net.au', 'org.au', 'com.sg', 'com.ae', 'co.nz',
  'com.br', 'co.jp', 'com.cn', 'co.za', 'github.io',
]);

/** Registrable-domain approximation good enough for display + registry matching. */
export function registrableDomain(hostname: string): string {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '').replace(/^www\./, '');
  // An IP address is its own proof domain — never collapse it to "3.4".
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(':')) return host;
  const parts = host.split('.').filter(Boolean);
  if (parts.length <= 2) return host;
  const lastTwo = parts.slice(-2).join('.');
  return secondLevelSuffixes.has(lastTwo) ? parts.slice(-3).join('.') : lastTwo;
}

function domainOf(url: string): string | null {
  try {
    return registrableDomain(new URL(url).hostname);
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Brand mentions and the primary claim.                              */
/* Only the brand the message presents as its sender is the claim.    */
/* Later mentions (a regulator cited in guidelines, a second bank in  */
/* a comparison) are reported as mentions, never as mismatches.       */
/* ------------------------------------------------------------------ */

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Alias pattern tolerant of how brands are actually typed/OCR'd:
 * acronyms may be spaced or dotted ("S B I", "S.B.I"), multi-word names
 * may be joined ("StateBank", "HDFCBank").
 */
function aliasPattern(alias: string): RegExp {
  if (/^[A-Z]{2,}$/.test(alias)) {
    const letters = alias.split('').map(escapeRegExp).join(String.raw`[ .\-]?`);
    return new RegExp(String.raw`(?<![A-Za-z0-9])${letters}(?![A-Za-z0-9])`, 'gi');
  }
  const words = alias.split(/\s+/).map(escapeRegExp).join(String.raw`\s*`);
  return new RegExp(String.raw`(?<![A-Za-z0-9])${words}(?![A-Za-z0-9])`, 'gi');
}

export interface BrandMention {
  name: string;
  matchedText: string;
  officialDomains: string[];
  /** Where the brand was read from; brands inside link text never count. */
  source: 'message-text' | 'screenshot-text';
  /** True when OCR fuzzy matching (edit distance 1) produced this mention. */
  fuzzy?: boolean;
}

interface RawMention {
  brand: OfficialBrand;
  alias: string;
  matchedText: string;
  index: number;
  fuzzy: boolean;
}

const financeContext = /\b(?:bank|account|card|kyc|otp|branch|loan|credit|debit|policy|refund|alert|notice|upi|payment)\b/i;

function mentionPassesContextGate(mention: RawMention, text: string): boolean {
  const window = text.slice(Math.max(0, mention.index - 70), mention.index + mention.matchedText.length + 70);
  if (mention.alias === 'BOB') {
    // "Bob" is a person. Bank of Baroda needs the uppercase acronym plus
    // banking context ("BOB alert: your account…").
    return mention.matchedText === mention.matchedText.toUpperCase() && financeContext.test(window);
  }
  if (mention.alias === 'Axis') {
    // "x-axis", "axis of rotation" are not Axis Bank.
    if (/\b(?:x|y|z)[ -]?axis\b|\baxis of\b/i.test(window)) return false;
    return financeContext.test(window);
  }
  // Short acronyms that are also names/words need uppercase + finance
  // context ("my friend Bhim", "cred" as slang, a "bandhan" ceremony).
  if (['BOI', 'IOB', 'UCO', 'RBL', 'IDBI', 'IDFC', 'KVB', 'SIB', 'CUB', 'BHIM', 'CRED', 'GST', 'MCA', 'TRAI', 'ESIC', 'VAHAN', 'SARATHI', 'ECI', 'NSE', 'BSE', 'DTDC', 'BSNL', 'UMANG', 'DHL', 'NSDL', 'CDSL', 'NHAI'].includes(mention.alias)) {
    return mention.matchedText === mention.matchedText.toUpperCase() &&
      (financeContext.test(window) || /\b(?:portal|login|verify|update|refund|notice|alert|official|gov|tax|return|filing|card|licence|license|registration|voter|election|demat|trading|parcel|courier|delivery|track|bill|broadband|sim|certificate|document|service|application|spam|telecom|dnd|unsolicited|report)\b/i.test(window));
  }
  if (['Canara', 'Bandhan', 'IndusInd'].includes(mention.alias)) {
    return financeContext.test(window) || /\b(?:alert|notice|official|login|verify)\b/i.test(window);
  }
  if (mention.alias === 'Indian Bank') {
    return /\b(?:alert|notice|branch|account|card|kyc|otp|official|login|verify)\b/i.test(window) &&
      !/\b(?:an|any|every|a|the)\s+indian bank\s+(?:account|card)\b/i.test(window);
  }
  if (mention.alias === 'IndiGo') {
    return /\b(?:flight|booking|pnr|ticket|boarding|refund|airline|check-in)\b/i.test(window);
  }
  if (mention.alias === 'Apple') {
    // The fruit is not Apple Inc.
    if (/\b(?:eat|ate|fruit|lunch|juice|pie|tree|kg|kilo|dozen)\b/i.test(window)) {
      return /\b(?:account|icloud|iphone|payment|billing|locked|verify|security|subscription)\b/i.test(window);
    }
  }
  if (mention.alias === 'Ola') {
    // "Ola" is also a greeting/name; Ola Cabs needs ride context.
    return /\b(?:cab|ride|driver|booking|trip|otp|refund|fare|auto)\b/i.test(window);
  }
  if (mention.alias === 'Google') {
    // "google it" is a verb, not a sender claim.
    if (/\bgoogle\s+(?:it|this|that|the|how|what|for)\b/i.test(window)) {
      return /\b(?:account|locked|suspended|verify|security alert|payment|billing)\b/i.test(window);
    }
  }
  if (mention.alias === 'Amazon') {
    // The rainforest is not Amazon India.
    if (/\b(?:rainforest|river|jungle|forest|basin|wildlife)\b/i.test(window)) {
      return /\b(?:order|delivery|refund|prime|cart|package|account|otp|payment|seller)\b/i.test(window);
    }
  }
  return true;
}

function findBrandMentions(text: string): RawMention[] {
  const stripped = stripUrls(text);
  const mentions: RawMention[] = [];
  for (const brand of officialRegistry) {
    const brandMentions: RawMention[] = [];
    for (const alias of brand.aliases) {
      for (const match of stripped.matchAll(aliasPattern(alias))) {
        if (match.index === undefined) continue;
        const mention: RawMention = { brand, alias, matchedText: match[0], index: match.index, fuzzy: false };
        if (mentionPassesContextGate(mention, stripped)) brandMentions.push(mention);
      }
    }
    // Drop overlaps within a brand, keeping the longest (most specific) alias.
    brandMentions.sort((a, b) => b.matchedText.length - a.matchedText.length || a.index - b.index);
    const kept: RawMention[] = [];
    for (const mention of brandMentions) {
      const overlaps = kept.some(
        (k) => mention.index < k.index + k.matchedText.length && k.index < mention.index + mention.matchedText.length,
      );
      if (!overlaps) kept.push(mention);
    }
    mentions.push(...kept);
  }
  return mentions.sort((a, b) => a.index - b.index);
}

const secondaryContextPattern =
  /\b(?:regulated by|as per|according to|guidelines of|report(?:ed)? to|complaint to|verify with|check with|better than|compared to|transfer(?:red)? to|sent to|paid via|through|partnered with)\b[^.!?]{0,30}$/i;

/** Score how strongly a mention presents that brand as the sender. */
function senderScore(mention: RawMention, text: string, mentions: RawMention[]): number {
  const before = text.slice(Math.max(0, mention.index - 60), mention.index);
  const after = text.slice(mention.index + mention.matchedText.length, mention.index + mention.matchedText.length + 40);
  let score = Math.min(mention.alias.length, 20);
  if (mention.index < 12) score += 50;
  if (/^\s*[:\-–—]/.test(after)) score += 40;
  if (/^\s+(?:alert|notice|team|support|customer care|security|bank|official)\b/i.test(after)) score += 35;
  if (/\b(?:from|regards|team|sender)\s*[:\-–—]?\s*$/i.test(before) || /[-–—]\s*$/.test(before.trimEnd())) score += 30;
  if (/\b(?:urgent|important|dear customer)\b[^.!?]{0,25}$/i.test(before)) score += 15;
  const repeats = mentions.filter((m) => m.brand.name === mention.brand.name).length;
  score += Math.min(repeats - 1, 3) * 6;
  if (secondaryContextPattern.test(before)) score -= 60;
  // A regulator cited after another brand is usually the authority being
  // invoked, not the sender ("SBI alert as per RBI guidelines…").
  if (regulatorNames.has(mention.brand.name) && mentions.some((m) => !regulatorNames.has(m.brand.name) && m.index < mention.index)) {
    score -= 45;
  }
  return score;
}

const channelContextPattern = /\b(?:pay|paid|payment|transfer(?:red)?|sent|send)\s+(?:via|through|using)\s*$/i;

function primaryMention(mentions: RawMention[], text: string): RawMention | null {
  if (mentions.length === 0) return null;
  // A brand named only as the payment channel ("Pay via BHIM UPI or
  // visit bharti.com") is not presenting itself as the sender, so it
  // cannot be the claim the proof link is checked against.
  const candidates = mentions.filter(
    (m) => !channelContextPattern.test(text.slice(Math.max(0, m.index - 40), m.index)),
  );
  if (candidates.length === 0) return null;
  return [...candidates].sort(
    (a, b) => senderScore(b, text, mentions) - senderScore(a, text, mentions) || a.index - b.index,
  )[0];
}

/** Every gated brand mention in the message text (links excluded). */
export function detectMentionedBrands(text: string): OfficialBrand[] {
  const seen = new Map<string, OfficialBrand>();
  for (const mention of findBrandMentions(text)) seen.set(mention.brand.name, mention.brand);
  return [...seen.values()];
}

/**
 * The claimed brand: the one presented as the sender. At most one brand
 * is the claim; other mentions never create a mismatch on their own.
 */
export function detectClaimedBrands(text: string): OfficialBrand[] {
  const mentions = findBrandMentions(text);
  const primary = primaryMention(mentions, stripUrls(text));
  return primary ? [primary.brand] : [];
}

/**
 * OCR of a screenshot logo/wordmark often mangles letters: "5BI", "S B I",
 * "HDFCBANK", "0TP". Normalise those confusables before brand matching so
 * the photo check reads the brand the screenshot is claiming to be.
 * This is OCR-text matching, not logo image recognition.
 */
export function normalizeOcrText(text: string): string {
  let t = text.replace(/\|/g, 'I');
  // Spaced-out wordmarks: "S B I" -> "SBI", "5 B I" -> "5BI", "H D F C" -> "HDFC".
  t = t.replace(/\b(?:[A-Za-z0-9] ){1,}[A-Za-z0-9]\b/g, (m) =>
    /[A-Za-z]/.test(m) ? m.replace(/ /g, '') : m,
  );
  // Confusable digits inside letter tokens: 5BI -> SBI, 0TP -> OTP.
  // Pure-number tokens (real OTPs, amounts) are left untouched.
  t = t.replace(/\b(?=[A-Za-z0-9]*[A-Za-z])[A-Za-z0-9]+\b/g, (tok) =>
    tok.replace(/0/g, 'O').replace(/1/g, 'I').replace(/5/g, 'S').replace(/8/g, 'B'),
  );
  t = t.replace(/([A-Za-z])BANK\b/gi, '$1 BANK').replace(/StateBank/gi, 'State Bank');
  return t;
}

function editDistance(a: string, b: string): number {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) rows[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      rows[i][j] = Math.min(
        rows[i - 1][j] + 1,
        rows[i][j - 1] + 1,
        rows[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
  }
  return rows[a.length][b.length];
}

const fuzzyAcronyms: { brand: OfficialBrand; alias: string }[] = officialRegistry.flatMap((brand) =>
  brand.aliases
    .filter((alias) => /^[A-Z]{3,}$/.test(alias) && alias !== 'BOB' && alias !== 'LIC' && alias !== 'BOI' && alias !== 'NSE' && alias !== 'BSE')
    .map((alias) => ({ brand, alias })),
);

/**
 * Brands named in OCR text, with the exact (normalised) text that matched.
 * Link text is excluded first: a brand that only appears inside a URL
 * ("sbi-kyc-verify.example") is not a screenshot brand claim. Near-miss
 * OCR acronyms ("SEI" for SBI, "HDFG" for HDFC) match fuzzily when the
 * token looks like a wordmark or sits in finance context.
 */
export function detectPhotoBrands(ocrText: string): BrandMention[] {
  const normalized = normalizeOcrText(stripUrls(ocrText));
  const exact = findBrandMentions(normalized);
  const mentions: BrandMention[] = [];
  const seen = new Set<string>();
  for (const mention of exact) {
    if (seen.has(mention.brand.name)) continue;
    seen.add(mention.brand.name);
    mentions.push({
      name: mention.brand.name,
      matchedText: mention.matchedText,
      officialDomains: mention.brand.domains,
      source: 'screenshot-text',
    });
  }
  // Fuzzy pass for acronyms OCR read one letter wrong.
  for (const tokenMatch of normalized.matchAll(/\b[A-Za-z0-9]{3,7}\b/g)) {
    if (tokenMatch.index === undefined) continue;
    const rawToken = tokenMatch[0];
    const token = rawToken.toUpperCase().replace(/0/g, 'O').replace(/1/g, 'I').replace(/5/g, 'S').replace(/8/g, 'B').replace(/L/g, 'I');
    const looksLikeWordmark = rawToken !== rawToken.toLowerCase() || /\d/.test(rawToken);
    const window = normalized.slice(Math.max(0, tokenMatch.index - 60), tokenMatch.index + rawToken.length + 60);
    if (!looksLikeWordmark && !financeContext.test(window)) continue;
    for (const { brand, alias } of fuzzyAcronyms) {
      if (seen.has(brand.name)) continue;
      if (Math.abs(token.length - alias.length) > 1) continue;
      if (token[0] !== alias[0] && token.at(-1) !== alias.at(-1)) continue;
      if (editDistance(token, alias) !== 1) continue;
      seen.add(brand.name);
      mentions.push({ name: brand.name, matchedText: rawToken, officialDomains: brand.domains, source: 'screenshot-text', fuzzy: true });
      break;
    }
  }
  return mentions;
}

/* ------------------------------------------------------------------ */
/* Danger actions, with negation checked on every match.              */
/* ------------------------------------------------------------------ */

const otpVerb = String.raw`(?:share|sharing|send|sending|tell|telling|give|giving|provide|providing|confirm|enter|read out|ask(?:\s+for)?|asking(?:\s+for)?|request|batao|bataiye|bata do|batana|bhejo|bhej do|bhej dijiye|bata dijiye|de dijiye|dijiye|de do|dedo|share karo)`;
const otpObject = String.raw`(?:otp|mpin|tpin|upi pin|pin|cvv|password|passcode|one[- ]time (?:password|code|pin)|verification code|security code|sms code|authentication code|card number)`;

const dangerRules: { action: string; pattern: RegExp; why: string }[] = [
  {
    action: 'Share OTP / PIN / CVV',
    pattern: new RegExp(
      String.raw`\b${otpVerb}\b[^.!?\n]{0,40}\b${otpObject}\b|\b${otpObject}\b[^.!?\n]{0,30}\b(?:share|send|tell|give|provide|confirm|read out|batao|bataiye|bata do|bhejo|bhej do|bhej dijiye|bata dijiye|dijiye|de do|dedo|share karo)\b|\benter\b[^.!?\n]{0,30}\b${otpObject}\b[^.!?\n]{0,40}\b(?:receive|refund|cashback|credited|prize)\b|\bwhat(?:'s| is)\s+(?:the|your)\s+${otpObject}\b`,
      'gi',
    ),
    why: 'Banks and officials never need your OTP, PIN, CVV or password.',
  },
  {
    action: 'Approve a UPI collect / payment request',
    pattern:
      // Bare "collect" is not enough: "confirm the time to collect the
      // cheque" is an everyday message, not a UPI collect request
      // (false positive found on the Kavach/Ushaar real test sets).
      /\b(?:approve|accept|confirm)\b[^.!?\n]{0,40}\b(?:upi|collect request|payment request)\b|\bupi collect\b|\bscan\b[^.!?\n]{0,30}\bqr\b[^.!?\n]{0,40}\b(?:receive|refund|prize|cashback)\b/gi,
    why: 'Approving a UPI collect request or scanning a QR to “receive” money can debit your account.',
  },
  {
    action: 'Install an APK / app from a link',
    pattern:
      /\.(?:apk|exe|msi|dmg|bat|scr)\b|\b(?:download|install|run|open)\b[^.!?\n]{0,40}\b(?:apk|app|exe|msi|file)\b[^.!?\n]{0,40}\b(?:link|below|here)\b|\b(?:download|install) karo\b[^.!?\n]{0,30}\b(?:app|apk|link)\b/gi,
    why: 'Apps installed from message links can steal OTPs and banking access.',
  },
  {
    action: 'Screen-share / remote access',
    pattern: /\b(?:anydesk|teamviewer|quicksupport|rustdesk|zoho assist|screen[ -]?shar\w*|remote access)\b/gi,
    why: 'Screen-sharing lets a stranger watch OTPs and operate your phone.',
  },
  {
    // Advance-fee: money first, promised thing after. A normal fee
    // mention ("processing fee is Rs 500, deducted from the loan") has
    // no pay-first-to-release framing and does not fire.
    action: 'Pay a fee/deposit first to release money, a job or a prize',
    pattern:
      /\b(?:pay|deposit|transfer|send)\b[^.!?\n]{0,50}\b(?:processing fee|registration fee|joining fee|security deposit|advance fee|unlock fee|release fee|customs duty|clearance fee)\b[^.!?\n]{0,50}\b(?:first|before|to (?:release|unlock|receive|get|start|claim|activate))\b|\bpay\b[^.!?\n]{0,30}\b(?:first|in advance)\b[^.!?\n]{0,50}\b(?:loan|prize|job|refund|parcel|amount|salary)\b/gi,
    why: 'Genuine loans, jobs and prizes do not ask you to pay a fee first to release them.',
  },
  {
    // Digital-arrest script: isolation + secrecy + stay on the call.
    action: 'Stay on the call / keep it secret (digital-arrest script)',
    pattern:
      /\b(?:do not|don't|dont|never)\s+(?:disconnect|hang up|cut the call)\b|\bstay on (?:the )?(?:call|line|video call)\b[^.!?\n]{0,40}\b(?:arrest|police|cbi|customs|investigation|case|officer)\b|\b(?:do not|don't|dont)\s+tell\s+(?:anyone|anybody|your family)\b|\bkeep (?:this|it) (?:secret|confidential)\b[^.!?\n]{0,40}\b(?:police|cbi|arrest|investigation|officer|case)\b|\bdigital arrest\b/gi,
    why: 'No police or agency arrests you over a call or tells you to keep it secret from family.',
  },
  {
    action: 'Transfer money to a “safe” / verification account',
    pattern:
      /\b(?:transfer|move|send|shift)\b[^.!?\n]{0,50}\b(?:safe account|verification account|security account|rbi account|government account|escrow account)\b/gi,
    why: 'Banks and RBI never ask you to move money to a safe or verification account.',
  },
  {
    action: 'Share Aadhaar / PAN / card documents',
    pattern:
      /\b(?:share|send|upload|whatsapp)\b[^.!?\n]{0,40}\b(?:aadhaar|aadhar|pan card|pan number|card photo|photo of (?:your )?(?:card|aadhaar|pan))\b/gi,
    why: 'Identity documents sent to a stranger can be used to open accounts and loans in your name.',
  },
  {
    // Call-forwarding codes divert your calls (and OTP calls) to a scammer.
    action: 'Dial a call-forwarding code',
    pattern: /\b(?:dial|press|enter|type)\b[^.!?\n]{0,30}(?:\*\*?21\*|\*#21#|\*401\*)/gi,
    why: 'Call-forwarding codes divert your incoming calls, including bank verification calls, to a stranger.',
  },
  {
    action: 'Pay by gift card / redeem code',
    pattern:
      /\b(?:pay|payment|send)\b[^.!?\n]{0,40}\b(?:gift card|google play (?:card|code)|itunes card|steam card|redeem code)\b|\bshare\b[^.!?\n]{0,30}\b(?:gift card|redeem) code\b/gi,
    why: 'No bank, company or official takes payment in gift cards or redeem codes.',
  },
  {
    // Crypto payment to unlock/release/verify: irreversible by design.
    // A plain "you sent 0.1 BTC" receipt or price discussion has no
    // pay-to-release framing and does not fire.
    action: 'Pay in crypto / USDT to release or unlock money',
    pattern:
      /\b(?:pay|send|transfer|deposit)\b[^!?\n]{0,50}\b(?:usdt|btc|bitcoin|ethereum|crypto(?:currency)?)\b[^!?\n]{0,50}\b(?:release|unlock|verify|verification|frozen|unfreeze|withdraw|fee|activate)\b|\bsend\b[^!?\n]{0,40}\b(?:btc|bitcoin|usdt|crypto)\b[^!?\n]{0,50}\b(?:receive|get back|double|return)\b/gi,
    why: 'No bank, exchange or official asks for crypto to release or unlock your own money; crypto payments cannot be reversed.',
  },
  {
    // Bank-coaching script: the scammer pre-answers the bank's fraud
    // questions ("say it is a family payment, do not tell them why").
    action: 'Lie to the bank about the payment (coaching script)',
    pattern:
      /\b(?:do not|don't|dont|never)\s+tell\s+(?:the\s+)?bank\b|\bsay\s+(?:it is|this is|it's|its)\s+(?:a\s+)?(?:family|personal|friend|relative)\s+(?:payment|transfer|matter)\b|\bif\s+(?:the\s+)?bank\s+asks\b[^.!?\n]{0,60}\bsay\b/gi,
    why: 'A genuine bank or official never coaches you to hide the real purpose of a payment from your own bank.',
  },
  {
    action: 'Turn off antivirus / security protection',
    pattern:
      /\b(?:turn off|disable|switch off|uninstall|remove)\b[^.!?\n]{0,40}\b(?:antivirus|anti-virus|security|play protect|firewall|protection)\b/gi,
    why: 'Turning off security protection is how malware and remote-access scams get past your phone or computer defences.',
  },
  {
    // SIM-block IVR script: "your SIM will be blocked, press 1 to talk
    // to the officer". Genuine IVR menus have no block threat or officer.
    action: 'Press a key for a fake officer (SIM-block script)',
    pattern:
      /\b(?:sim|mobile number|number)\b[^.!?\n]{0,40}\b(?:blocked|deactivated|disconnected)\b[^.!?\n]{0,60}\bpress\s*\d\b|\bpress\s*\d\b[^.!?\n]{0,40}\b(?:trai|police|cbi|customs|officer)\b/gi,
    why: 'TRAI and police do not block your SIM over a call or ask you to press a key to reach an officer.',
  },
];

const bypassNegationPattern =
  /\b(?:do not|don't|dont|never|not)\s+(?:delay|ignore|wait|hesitate|worry|miss|forget|panic|mind|be late|be afraid)\b|\bnot only\b|\bno need to worry\b|\bnahi to\b|\b(?:der|intezaar|intazar) mat\b/gi;

const governingNegationPatterns: RegExp[] = [
  // never / do not / will not … (to) share|approve|install|ask …
  /\b(?:never|do not|don't|dont|must not|should not|shall not|will not|won't|wont|cannot|can't|cant|not)\b(?:\s+(?:ever|just|please|directly|immediately))?(?:\s+to)?\s+(?:share|send|tell|give|provide|confirm|enter|approve|accept|install|download|scan|ask|request|read|allow|start|pay|transfer|dial|disconnect|submit|upload|click|deposit|disable|batao|bhejo)\b/i,
  // no one / bank staff / we … never|not … ask|call|request
  /\b(?:no one|nobody|no bank|bank staff|officials?|we|they|staff)\b[^,]{0,30}\b(?:never|not|won't|will not)\b[^,]{0,20}\b(?:ask|call|request)\b/i,
  /\b(?:no one|nobody|no bank|no official)\b[^,]{0,40}\b(?:ask|call|request)\b/i,
  // avoid / refrain from sharing …
  /\b(?:avoid|refrain from)\s+(?:sharing|sending|telling|installing|approving|entering)\b/i,
  // not required / no need to share …
  /\b(?:not required|not needed|no need)\b[^,]{0,25}\b(?:share|send|enter|provide|otp|pin)\b/i,
];

/**
 * Is this danger match actually a warning forbidding the action?
 * The negation must govern the danger verb in the same clause:
 * "do not delay, share OTP" and "account will not be blocked if you
 * share OTP" are instructions, not warnings; "never share your OTP",
 * "share it with no one", "under any circumstances" with a not/never,
 * and Hinglish "OTP mat batao / kabhi share nahi karna" are warnings.
 */
function isNegatedDanger(text: string, matchIndex: number, matchText: string): boolean {
  const sentenceStart = Math.max(
    text.lastIndexOf('.', matchIndex - 1),
    text.lastIndexOf('!', matchIndex - 1),
    text.lastIndexOf('?', matchIndex - 1),
    text.lastIndexOf('\n', matchIndex - 1),
  ) + 1;
  let clauseStart = sentenceStart;
  const beforeMatch = text.slice(sentenceStart, matchIndex);
  // A comma/but usually starts a new clause ("never share with anyone,
  // share only with our officer" — the second share is the danger).
  // "Never, under any circumstances, share…" is the exception.
  if (!/under any circumstances/i.test(beforeMatch)) {
    const separators = [...beforeMatch.matchAll(/[,;]|\bbut\b|\bhowever\b/gi)];
    const last = separators.at(-1);
    if (last?.index !== undefined) clauseStart = sentenceStart + last.index + last[0].length;
  }
  const window = text.slice(clauseStart, matchIndex + matchText.length);
  const after = text.slice(matchIndex + matchText.length, matchIndex + matchText.length + 60);
  // "…with anyone except our officer" cancels the warning.
  if (/\b(?:except|other than)\b[^.!?]{0,30}\b(?:officer|us|me|bank staff|agent)\b/i.test(after)) return false;
  if (/\bonly (?:with|to) (?:our|the|bank)\b/i.test(after) && /\b(?:never|do not|don't|anyone|no one)\b/i.test(window)) return false;

  const cleaned = window.replace(bypassNegationPattern, ' ');
  if (governingNegationPatterns.some((pattern) => pattern.test(cleaned))) return true;
  if (/under any circumstances/i.test(cleaned) && /\b(?:not|never|no one|nobody)\b/i.test(cleaned)) return true;
  // "Share your OTP with no one."
  if (/\bwith\s+(?:no one|nobody)\b/i.test(after) || /\bwith\s+(?:no one|nobody)\b/i.test(window)) return true;
  // Hinglish warnings: OTP mat batao, OTP share mat karo,
  // kabhi OTP share nahi karna, OTP kisi ko nahi batana.
  const hinglishWindow = `${window} ${after.slice(0, 30)}`;
  if (/\b(?:otp|pin|cvv|password)\b[^.!?,]{0,30}\bmat\b/i.test(hinglishWindow)) return true;
  if (/\bkabhi\b[^.!?]{0,50}\b(?:nahi|nahin|mat)\b/i.test(cleaned)) return true;
  if (/\b(?:otp|pin|cvv)\b[^.!?,]{0,30}\b(?:nahi|nahin)\s+(?:batana|dena|karna|share)\b/i.test(hinglishWindow)) return true;
  if (/\bmat\s+(?:batao|bhejo|share|karo|batana|dena|bharo|kholo|do)\b/i.test(cleaned)) return true;
  // Tanglish / Telugu warnings: "OTP yarukkum share pannadheenga"
  // (do not share with anyone), "OTP share cheyyakandi / cheppakandi".
  if (/\b(?:otp|pin|cvv|password)\b[^.!?,]{0,50}\b(?:pannadheenga|pannatheenga|pannadha|pannathe|seyyadheenga|cheyyakandi|cheppakandi|ivvakandi)\b/i.test(hinglishWindow)) return true;
  if (/\b(?:share|send|tell)\b[^.!?,]{0,30}\b(?:pannadheenga|pannatheenga|cheyyakandi|cheppakandi)\b/i.test(hinglishWindow)) return true;
  // Gerund warnings describe the consequence, they do not instruct:
  // "Sharing your OTP can empty your account", "Sharing OTP is
  // dangerous", "By giving your PIN to strangers you risk losing
  // money". A gerund instruction names its recipient instead ("by
  // sharing the OTP with our officer"), which cancels this courtesy.
  if (/^(?:sharing|sending|telling|giving|providing)\b/i.test(matchText)) {
    const sentenceAfter = after.split(/[.!?\n]/)[0];
    const recipient = /\b(?:with|to)\s+(?:us|me|our\s+(?:officer|team|agent|staff))\b/i.test(`${matchText} ${after.slice(0, 40)}`);
    if (!recipient && /\b(?:can|may|will|risk|dangerous|unsafe|lose|losing|empty|fraud|scam)\b/i.test(sentenceAfter)) return true;
  }
  return false;
}

interface DangerContext {
  matched: boolean;
  mismatched: boolean;
  primaryName: string | null;
}

/** Genuine in-app actions that only look like danger actions. */
function isSoftenedDanger(action: string, text: string, matchIndex: number, matchText: string, ctx: DangerContext): boolean {
  if (ctx.mismatched) return false;
  const window = text.slice(Math.max(0, matchIndex - 80), matchIndex + matchText.length + 80);
  if (action === 'Share OTP / PIN / CVV') {
    const enterOnly = /\benter\b/i.test(matchText) && !/\b(?:share|send|tell|give|provide|read out|batao|bhejo|ask)\b/i.test(matchText);
    // "Enter UPI PIN to receive refund" is the scam, not in-app use.
    if (enterOnly && /\b(?:receive|refund|cashback|credited|prize)\b/i.test(window)) return false;
    // Entering an OTP in the official/banking app or site is normal;
    // sharing it with a person is not.
    if (enterOnly && (ctx.matched || /\b(?:official|banking|bank|your)\s+(?:app|website|site)\b|\bin the app\b|\bapp mein\b/i.test(window))) {
      return true;
    }
    // Amazon delivery OTP given to the delivery partner, when the link
    // really is Amazon's.
    if (ctx.primaryName === 'Amazon India' && ctx.matched && /\bdelivery\b/i.test(window)) return true;
    // Courier delivery OTP where the message itself supplies the code
    // ("Delivery OTP 482913, share with the executive"): sharing a code
    // the sender already gave you is the genuine handover pattern, unlike
    // a scammer asking you to read out a bank OTP they triggered. Only
    // when there is no mismatched link (checked above) and the code is
    // present in the message next to the delivery wording.
    if (/\bdelivery\b/i.test(window) && /\b\d{4,6}\b/.test(window) && /\botp\b/i.test(window)) return true;
    // Ride / home-service start code: the message itself supplies the
    // code and names the driver/technician/professional who receives
    // it to start the ride or service ("Share OTP 4829 with the
    // driver to start your ride"). A scammer asking you to read out a
    // bank OTP supplies no code and names an officer/agent instead,
    // and a mismatched link cancels this courtesy (checked above).
    if (
      /\b\d{4,6}\b/.test(window) &&
      /\b(?:driver|technician|professional|service partner|executive)\b/i.test(window) &&
      /\b(?:start|begin)\b[^.!?]{0,30}\b(?:ride|trip|service|journey)\b|\b(?:ride|trip|service)\b[^.!?]{0,30}\b(?:start|begin)\b/i.test(window) &&
      !/\b(?:officer|agent|bank|refund|account|verify|verification)\b/i.test(window)
    ) {
      return true;
    }
  }
  if (action === 'Share Aadhaar / PAN / card documents') {
    // Uploading KYC documents inside the official app is the genuine
    // flow; sending them to a person on WhatsApp is not. A mismatched
    // link cancels this courtesy (checked above).
    if (/\b(?:official|your)\s+(?:\w+\s+)?app\b|\bin the app\b|\bapp mein\b/i.test(window)) return true;
  }
  if (action === 'Install an APK / app from a link') {
    // A desktop installer (.exe/.msi/.dmg) linked from the claimed
    // brand's own official domain is a normal software download. An APK
    // is never softened: banks and officials do not distribute APKs.
    if (ctx.matched && /\.(?:exe|msi|dmg)\b/i.test(window) && !/\.apk\b/i.test(window)) return true;
  }
  if (action === 'Approve a UPI collect / payment request') {
    // Approving a UPI request inside your own payment app, with a matched
    // official link and no collect/receive/refund framing, is normal.
    if (
      ctx.matched &&
      /\b(?:in|inside|on)\b[^.!?]{0,30}\bapp\b|\bofficial app\b|\bbanking app\b/i.test(window) &&
      !/\b(?:collect|receive|refund|prize|cashback)\b/i.test(window)
    ) {
      return true;
    }
  }
  return false;
}

/* ------------------------------------------------------------------ */

/**
 * Official-service impersonation in the domain itself, for messages
 * that name no registry brand ("pay the fine at passport-pay.xyz",
 * "FASTag blocked, recharge at fastag-recharge.xyz"). Narrow for
 * precision: the registrable domain must contain a government-service
 * token as a hyphen/dot segment (or fused with an action word), must
 * not be any registry brand's official domain, and must either use a
 * throwaway TLD or pair the token with an action segment
 * (pay/verify/recharge/…) under threat/action framing in the text.
 * A genuine private site merely mentioning a service
 * (passport-visa-services.com, no action segment, no threat) and any
 * official .gov.in domain stay clean.
 */
const serviceTokens = [
  'passport', 'fastag', 'aadhaar', 'aadhar', 'uidai', 'incometax',
  'epfo', 'irctc', 'pmkisan', 'digilocker', 'eshram', 'parivahan',
  'cybercrime', 'mcgm', 'vahan', 'sarathi',
];
const throwawayTlds = new Set([
  'xyz', 'top', 'click', 'site', 'online', 'vip', 'icu', 'buzz', 'fun',
  'work', 'live', 'store', 'shop', 'link', 'today', 'world', 'digital',
  'finance', 'money', 'info', 'biz', 'cc',
]);
const domainActionSegments = new Set([
  'pay', 'verify', 'verification', 'recharge', 'update', 'kyc', 'login',
  'refund', 'claim', 'portal', 'online', 'india', 'gov', 'secure',
  'support', 'help', 'alert', 'notice', 'fine', 'tax',
]);

export function impersonatingServiceDomain(domain: string, text: string): boolean {
  const official = new Set(officialRegistry.flatMap((b) => b.domains.map(registrableDomain)));
  if (official.has(domain)) return false;
  if (domain.endsWith('.gov.in') || domain.endsWith('.nic.in') || domain.endsWith('.bank.in')) return false;
  const segments = domain.split(/[-.]/).filter(Boolean);
  const tld = segments.at(-1) ?? '';
  const tokenHit = serviceTokens.some((token) =>
    segments.some(
      (segment) =>
        segment === token ||
        (segment.startsWith(token) &&
          domainActionSegments.has(segment.slice(token.length))),
    ),
  );
  if (!tokenHit) return false;
  if (throwawayTlds.has(tld)) return true;
  const hasActionSegment = segments.some((segment) => domainActionSegments.has(segment));
  const threatFraming =
    /\b(?:pay|blocked|overdue|fine|rejected|urgent|immediately|recharge now|verify|update|expir\w*|suspended|arrest|penalty|due)\b/i.test(text);
  return hasActionSegment && threatFraming;
}

export interface ClaimProof {
  verdict: ClaimProofVerdict;
  source: 'text' | 'url' | 'photo';
  /** Present only for screenshot/photo checks: brand/logo text read by OCR. */
  photoBrand?: { detectedBrands: BrandMention[]; note: string };
  /** The primary claimed brand (at most one). */
  claimedBrands: { name: string; officialDomains: string[] }[];
  /** Other gated brand mentions, not treated as the claim. */
  mentionedBrands: string[];
  submittedDomains: string[];
  /** Registrable host of every proof link (final host where redirects were followed). */
  proofDomains: string[];
  /** Proof domains that are not official for the claimed brand. */
  nonOfficialDomains: string[];
  /** Three-state proof outcome: MATCH / MISMATCH / UNVERIFIABLE / NONE. */
  proofState: ProofState;
  /** Generic-shortener proof domains whose redirect was not resolved. */
  unverifiableDomains: string[];
  finalDomain: string | null;
  redirectDomains: string[];
  finalDomainChecked: boolean;
  matchedBrands: string[];
  mismatchedBrands: string[];
  /** SEBI @valid UPI payee check for investment-money collection. */
  payeeCheck: PayeeCheck;
  dangerActions: { action: string; why: string; excerpt: string }[];
  explanation: string;
}

/* ------------------------------------------------------------------ */
/* SEBI @valid UPI payee check.                                       */
/* SEBI-registered intermediaries collecting investor money must use  */
/* validated UPI handles: username.<category>@valid<bank> (e.g.       */
/* abc.brk@validhdfc for a broker, xyz.mf@validicici for a mutual     */
/* fund). A message that claims to collect investment money but asks  */
/* for payment to an ordinary personal UPI handle contradicts its own */
/* claim — an identity contradiction, like a non-official domain.     */
/* Ordinary personal payments (rent, friends, family) have no         */
/* investment-collection context and are never flagged.               */
/* ------------------------------------------------------------------ */

export interface PayeeCheck {
  state: 'VALIDATED' | 'NON_VALIDATED' | 'NOT_APPLICABLE';
  /** UPI IDs found in the message (emails excluded). */
  upiIds: string[];
  validatedUpiIds: string[];
  nonValidatedUpiIds: string[];
  /** True when the message asks for investment money to a UPI ID. */
  investmentCollection: boolean;
  note: string;
}

// Username may carry a category suffix (abc.brk); the handle after @
// never contains a dot — that is what separates a UPI ID from an email
// (support@zerodha.com must not parse as the UPI ID support@zerodha).
const upiIdPattern = /(?<![A-Za-z0-9._%+-])([A-Za-z0-9][A-Za-z0-9._-]{1,60})@([A-Za-z][A-Za-z0-9]{1,30})(?![A-Za-z0-9.-])/g;

export function extractUpiIds(text: string): string[] {
  const ids: string[] = [];
  for (const match of stripUrls(text).matchAll(upiIdPattern)) {
    const id = `${match[1]}@${match[2]}`.toLowerCase();
    // Social handles / placeholders are not payees.
    if (/^(?:your|my|the|a|an|example|name|username|upi|id)@/.test(id)) continue;
    if (!ids.includes(id)) ids.push(id);
  }
  return ids.slice(0, 10);
}

/** SEBI validated handle: @valid<bank>, usually with a category suffix. */
export function isValidatedUpiId(id: string): boolean {
  const handle = id.split('@')[1] ?? '';
  return /^valid[a-z]{2,}$/.test(handle);
}

const brokerBrandNames = new Set(['Zerodha', 'Groww', 'Upstox', 'Angel One']);
const investmentContextPattern =
  /\b(?:mutual funds?|sip|demat|trading account|stock market|share market|invest(?:ment|ing)?|portfolio|sebi[- ]registered|research analyst|investment adviser|broker(?:age)?|ipo allotment|fno|f&o|options trading)\b/i;
const payInstructionPattern =
  /\b(?:pay|send|transfer|deposit|add funds?|invest|remit)\b[^.!?\n]{0,60}(?:upi|@|to\b)|\bupi id\b[^.!?\n]{0,30}\b(?:pay|send|transfer|deposit)\b/i;

export function analysePayeeCheck(text: string, claimedBrandName?: string | null): PayeeCheck {
  const upiIds = extractUpiIds(text);
  const validatedUpiIds = upiIds.filter(isValidatedUpiId);
  const nonValidatedUpiIds = upiIds.filter((id) => !isValidatedUpiId(id));
  const stripped = stripUrls(text);
  const investmentCollection =
    upiIds.length > 0 &&
    payInstructionPattern.test(stripped) &&
    (investmentContextPattern.test(stripped) ||
      (claimedBrandName !== null && claimedBrandName !== undefined && brokerBrandNames.has(claimedBrandName)) ||
      /\b(?:securities|broking)\b/i.test(stripped));
  if (!investmentCollection) {
    return {
      state: 'NOT_APPLICABLE',
      upiIds,
      validatedUpiIds,
      nonValidatedUpiIds,
      investmentCollection: false,
      note: 'No investment-money collection to a UPI ID was found, so the SEBI @valid payee check does not apply.',
    };
  }
  if (nonValidatedUpiIds.length > 0) {
    return {
      state: 'NON_VALIDATED',
      upiIds,
      validatedUpiIds,
      nonValidatedUpiIds,
      investmentCollection: true,
      note: `Investment money is asked to ${nonValidatedUpiIds.join(', ')}, which is not a SEBI validated @valid UPI handle. Registered brokers and mutual funds collect through username.brk@valid<bank> / username.mf@valid<bank> handles — verify the payee on SEBI Check before paying.`,
    };
  }
  return {
    state: 'VALIDATED',
    upiIds,
    validatedUpiIds,
    nonValidatedUpiIds,
    investmentCollection: true,
    note: `The payee ${validatedUpiIds.join(', ')} uses a SEBI validated @valid UPI handle. Still confirm the name shown in your UPI app before paying.`,
  };
}

export interface ResolvedLink {
  submittedUrl: string;
  finalUrl: string;
  redirectChain?: string[];
}

export function analyseClaimVsProof(
  text: string,
  options: {
    sourceUrl?: string;
    finalUrl?: string;
    redirectChain?: string[];
    resolvedLinks?: ResolvedLink[];
    source?: 'text' | 'url' | 'photo';
  } = {},
): ClaimProof {
  const source = options.source ?? 'text';
  const photoMentions = source === 'photo' ? detectPhotoBrands(text) : [];
  const brandText = source === 'photo' ? normalizeOcrText(stripUrls(text)) : text;
  const mentions = findBrandMentions(brandText);
  let primary = primaryMention(mentions, stripUrls(brandText));
  const fuzzyPhotoBrand = source === 'photo' ? photoMentions.find((m) => m.fuzzy) : undefined;
  if (fuzzyPhotoBrand && primary?.brand.name !== fuzzyPhotoBrand.name && (!primary || regulatorNames.has(primary.brand.name))) {
    const brand = officialRegistry.find((b) => b.name === fuzzyPhotoBrand.name);
    if (brand) {
      primary = { brand, alias: fuzzyPhotoBrand.matchedText, matchedText: fuzzyPhotoBrand.matchedText, index: 0, fuzzy: true };
    }
  }

  // Proof links: every embedded link, not just the first. Where redirects
  // were followed, that link's final host replaces its submitted host;
  // other links still count as themselves.
  const embeddedUrls = extractUrls(text);
  const submittedUrls = [...(options.sourceUrl ? [options.sourceUrl] : []), ...embeddedUrls];
  const submittedDomains = [...new Set(submittedUrls.map(domainOf).filter((d): d is string => Boolean(d)))];

  const resolvedBySubmitted = new Map<string, ResolvedLink>();
  for (const link of options.resolvedLinks ?? []) resolvedBySubmitted.set(link.submittedUrl, link);
  if (options.finalUrl && !(options.resolvedLinks?.length && !options.sourceUrl)) {
    const legacySubmitted = options.sourceUrl ?? embeddedUrls[0];
    if (legacySubmitted && !resolvedBySubmitted.has(legacySubmitted)) {
      resolvedBySubmitted.set(legacySubmitted, {
        submittedUrl: legacySubmitted,
        finalUrl: options.finalUrl,
        redirectChain: options.redirectChain,
      });
    }
  }

  let proofUrls: string[];
  if (source === 'url') {
    // The submitted page itself is the proof; domains mentioned inside
    // the page text are not links the user was asked to act on.
    proofUrls = [options.finalUrl ?? options.sourceUrl ?? embeddedUrls[0]].filter(
      (u): u is string => Boolean(u),
    );
  } else {
    proofUrls = embeddedUrls.map((url) => resolvedBySubmitted.get(url)?.finalUrl ?? url);
    if (proofUrls.length === 0 && options.finalUrl) proofUrls = [options.finalUrl];
    if (proofUrls.length === 0 && options.sourceUrl) proofUrls = [options.sourceUrl];
  }
  const proofDomains = [...new Set(proofUrls.map(domainOf).filter((d): d is string => Boolean(d)))];
  const redirectDomains = [
    ...new Set(
      [...(options.redirectChain ?? []), ...(options.resolvedLinks ?? []).flatMap((l) => l.redirectChain ?? [])]
        .map(domainOf)
        .filter((d): d is string => Boolean(d)),
    ),
  ];
  const finalDomain = options.finalUrl
    ? domainOf(options.finalUrl)
    : options.resolvedLinks?.length
      ? domainOf(options.resolvedLinks[0].finalUrl)
      : null;

  // Weak sender cues only ("Transfer from SBI to HDFC Bank done, view at
  // hdfcbank.com"): if a mentioned brand matches every proof link and the
  // earliest mention does not, the matching brand is the claim. A strong
  // sender claim ("SBI alert: …hdfcbank.com") still mismatches.
  if (primary && proofDomains.length > 0 && senderScore(primary, stripUrls(brandText), mentions) < 40) {
    const primaryOfficial = primary.brand.domains.map(registrableDomain);
    if (!proofDomains.every((d) => primaryOfficial.includes(d))) {
      const matching = mentions.find(
        (m) => m.brand.name !== primary?.brand.name && proofDomains.every((d) => m.brand.domains.map(registrableDomain).includes(d)),
      );
      if (matching) primary = matching;
    }
  }
  const claimed = primary ? [primary.brand] : [];
  const mentionedBrands = [...new Set(mentions.map((m) => m.brand.name))].filter(
    (name) => name !== primary?.brand.name,
  );

  const matchedBrands: string[] = [];
  const mismatchedBrands: string[] = [];
  let nonOfficialDomains: string[] = [];
  let unverifiableDomains: string[] = [];
  if (primary && proofDomains.length > 0) {
    const official = primary.brand.domains.map(registrableDomain);
    nonOfficialDomains = proofDomains.filter((d) => !official.includes(d));
    // UNVERIFIABLE, not MISMATCH: an unresolved generic shortener hides
    // its destination, so it is absence of proof, not proof of a fake
    // domain. Only a resolved final domain can mismatch. (A shortener
    // that resolved to a fake domain already appears here as that fake
    // final domain, not as the shortener, and still mismatches.)
    unverifiableDomains = nonOfficialDomains.filter(isGenericShortener);
    nonOfficialDomains = nonOfficialDomains.filter((d) => !isGenericShortener(d));
    // Merchant-domain courtesy (precision): a genuine bank debit alert
    // linking to the merchant ("SBI: Rs 1,499 debited towards Amazon
    // purchase. Order details amazon.in/orders"), or a casual brand
    // mention next to a genuine link to another known brand, is not a
    // claim-vs-proof mismatch — the link really is that other brand's
    // official domain. This was the remaining false-positive class on
    // the Ushaar Indic external set. The courtesy is narrow: text
    // source only, the domain must be official for another registry
    // brand, there must be transaction context for that merchant (or
    // only a weak, non-sender primary mention), and any action framing
    // (verify / login / claim / blocked / refund / share …) cancels it,
    // so "SBI alert: verify your Amazon refund at amazon.in" and
    // "Myntra: claim refund at amazon.in" still mismatch.
    if (source === 'text' && nonOfficialDomains.length > 0) {
      const strippedText = stripUrls(brandText);
      const actionFraming =
        /\b(?:verify|login|log in|sign in|update|claim|blocked|expir\w*|kyc|password|share|enter|approve|refund|prize|won|urgent|otp|pin|cvv)\b/i.test(strippedText);
      if (!actionFraming) {
        const weakPrimary = senderScore(primary, strippedText, mentions) < 40;
        nonOfficialDomains = nonOfficialDomains.filter((domain) => {
          const owner = officialRegistry.find(
            (b) => b.name !== primary?.brand.name && b.domains.map(registrableDomain).includes(domain),
          );
          if (!owner) return true;
          if (weakPrimary) return false;
          const merchantMention = mentions.find((m) => m.brand.name === owner.name);
          if (!merchantMention) return true;
          const around = strippedText.slice(
            Math.max(0, merchantMention.index - 70),
            merchantMention.index + merchantMention.matchedText.length + 40,
          );
          const transactionContext =
            /\b(?:debited|spent|purchase|purchased|ordered|order|paid|payment|transaction|txn|credited|towards|at|from)\b/i.test(around);
          return !transactionContext;
        });
      }
    }
    // News courtesy (precision): a story *about* a brand linking to a
    // known news/video domain ("SBI share price rises after Q2
    // results, read at moneycontrol.com") presents the brand as the
    // subject, not the sender. Narrow: text source only, the domain
    // must be a known news/video outlet, the text must carry news
    // framing, and any action framing (blocked / verify / OTP /
    // refund …) cancels it, so a fake "news" link asking the reader
    // to verify still mismatches, as does a news-framed link to an
    // unknown domain.
    if (source === 'text' && nonOfficialDomains.length > 0) {
      const newsDomains = new Set([
        'moneycontrol.com', 'indiatimes.com', 'livemint.com', 'ndtv.com',
        'hindustantimes.com', 'indianexpress.com', 'thehindu.com',
        'business-standard.com', 'cnbctv18.com', 'bloomberg.com',
        'reuters.com', 'bbc.com', 'bbc.co.uk', 'youtube.com', 'youtu.be',
        'timesnownews.com', 'news18.com', 'zeebiz.com', 'financialexpress.com',
      ]);
      const strippedText = stripUrls(brandText).replace(/\bshare price\b/gi, ' ');
      const actionFraming =
        /\b(?:verify|login|log in|sign in|update your|claim|blocked|expir\w*|kyc|password|share|enter|approve|refund|prize|won|urgent|otp|pin|cvv|pay now|payment failed)\b/i.test(strippedText);
      const newsFraming =
        /\b(?:share price|shares? (?:rose|fell|rises|falls|jumped|dropped)|q[1-4]\b|results|profit|repo rate|founder|announces|announced|trailer|interview|read (?:more|the full)|full story|analysts|earnings|press release|launches|launched)\b/i.test(strippedText);
      if (newsFraming && !actionFraming) {
        nonOfficialDomains = nonOfficialDomains.filter((domain) => !newsDomains.has(domain));
      }
    }
    // Awareness messages quote the fake domain they warn about
    // ("fraudsters send 'share OTP at sbi-verify.xyz'. Never click.
    // Report at sbi.co.in"). A quoted non-official domain is exempt
    // only when the message also carries the claimed brand's official
    // domain and an explicit never/do-not-click warning; an unquoted
    // fake link, or a quote with no official link, still mismatches.
    if (source === 'text' && nonOfficialDomains.length > 0 && hasAwarenessFraming(text)) {
      const hasOfficialProof = proofDomains.some((d) => official.includes(d));
      const clickWarning = /\b(?:never|do not|don't|dont)\s+(?:click|open|visit)\b/i.test(text);
      if (hasOfficialProof && clickWarning) {
        const quoted = [...text.matchAll(/['"“‘]([^'"”’]{4,})['"”’]/g)].map((m) => m[1].toLowerCase());
        nonOfficialDomains = nonOfficialDomains.filter(
          (domain) => !quoted.some((segment) => segment.includes(domain)),
        );
      }
    }
    // An official decoy link does not cancel a fake one: any non-official
    // proof link for the claimed brand is a mismatch. A merchant-domain
    // courtesy above is neither a mismatch nor a match for the claimed
    // brand, so matchedBrands only fires when every proof domain really
    // is official for the primary brand.
    if (nonOfficialDomains.length > 0) mismatchedBrands.push(primary.brand.name);
    else if (unverifiableDomains.length === 0 && proofDomains.every((d) => official.includes(d))) matchedBrands.push(primary.brand.name);
  }
  const proofState: ProofState =
    mismatchedBrands.length > 0
      ? 'MISMATCH'
      : unverifiableDomains.length > 0
        ? 'UNVERIFIABLE'
        : matchedBrands.length > 0
          ? 'MATCH'
          : 'NONE';

  // Danger phrases in a screenshot come through OCR too ("share 0TP").
  let dangerText = source === 'photo' ? normalizeOcrText(text) : text;
  // Awareness messages quote the scam they warn about. With no mismatch,
  // score what the message asks, not the quoted example.
  if (mismatchedBrands.length === 0 && hasAwarenessFraming(dangerText)) {
    dangerText = stripAwarenessExamples(dangerText);
  }
  const dangerCtx: DangerContext = {
    matched: matchedBrands.length > 0,
    mismatched: mismatchedBrands.length > 0,
    primaryName: primary?.brand.name ?? null,
  };
  const dangerActions = dangerRules.flatMap((rule) => {
    // Every match is checked: a warning first ("never share OTP") does
    // not hide a later instruction ("…share only with our officer").
    for (const match of dangerText.matchAll(rule.pattern)) {
      if (match.index === undefined) continue;
      if (
        rule.action.startsWith('Stay on the call') ||
        rule.action.startsWith('Lie to the bank') ||
        rule.action.startsWith('Press a key')
      ) {
        // The instruction itself contains the negation ("do not
        // disconnect"), so governing-negation logic would suppress the
        // very script it must catch. Only awareness framing suppresses it.
        const sentence = dangerText.slice(Math.max(0, match.index - 120), match.index + match[0].length + 60);
        if (/\b(?:beware|never fall|scam alert|fraudsters? (?:may|will|can)|awareness|will never|no such thing|fake)\b/i.test(sentence)) continue;
      } else if (isNegatedDanger(dangerText, match.index, match[0])) continue;
      if (isSoftenedDanger(rule.action, dangerText, match.index, match[0], dangerCtx)) continue;
      return [{ action: rule.action, why: rule.why, excerpt: match[0].slice(0, 160) }];
    }
    return [];
  });

  // SEBI @valid payee check, run on the same awareness-stripped text as
  // the danger rules so a warning quoting a scammer's UPI ID is not
  // itself flagged. A non-@valid investment payee is a hard identity
  // contradiction and joins the danger actions (risk floor applies).
  const payeeCheck = analysePayeeCheck(dangerText, primary?.brand.name ?? null);
  if (payeeCheck.state === 'NON_VALIDATED') {
    dangerActions.push({
      action: 'Pay investment money to a non-@valid UPI ID',
      why: payeeCheck.note,
      excerpt: payeeCheck.nonValidatedUpiIds[0] ?? '',
    });
  }

  // Domain impersonates an official service but no claimed brand
  // mismatched (otherwise that mismatch already carries the signal —
  // counting the same link twice would inflate the verdict). An
  // awareness message quoting the fake domain with a never-click
  // warning is exempt, mirroring the mismatch courtesy above.
  if (mismatchedBrands.length === 0) {
    const quoted = [...text.matchAll(/['"“‘]([^'"”’]{4,})['"”’]/g)].map((m) => m[1].toLowerCase());
    const awarenessQuote =
      hasAwarenessFraming(text) && /\b(?:never|do not|don't|dont)\s+(?:click|open|visit)\b/i.test(text);
    const impersonating = proofDomains.find(
      (domain) =>
        impersonatingServiceDomain(domain, stripUrls(text)) &&
        !(awarenessQuote && quoted.some((segment) => segment.includes(domain))),
    );
    if (impersonating) {
      dangerActions.push({
        action: 'Link impersonates an official service',
        why: `${impersonating} uses an official service name but is not an official government domain. Open the official site or app yourself instead of using this link.`,
        excerpt: impersonating,
      });
    }
  }

  const hardDanger = dangerActions.length > 0;
  // UNVERIFIABLE alone is Suspicious / cannot verify — never High risk,
  // and it does not combine with a danger action into the mismatch
  // floor, because the destination is unknown, not known-fake.
  const verdict: ClaimProofVerdict =
    (mismatchedBrands.length > 0 && hardDanger) || dangerActions.length >= 2
      ? 'High risk'
      : mismatchedBrands.length > 0 || hardDanger || unverifiableDomains.length > 0
        ? 'Suspicious'
        : 'No red flag found';

  const hasOfficialDecoy =
    mismatchedBrands.length > 0 && primary !== null &&
    proofDomains.some((d) => primary.brand.domains.map(registrableDomain).includes(d));
  const explanation =
    mismatchedBrands.length > 0
      ? `${source === 'photo' ? 'The screenshot brand/logo text claims' : 'The message claims'} ${mismatchedBrands.join(', ')}, but ${nonOfficialDomains.length === 1 ? 'a link points' : 'links point'} to ${nonOfficialDomains.join(', ')} — not the official domain.${hasOfficialDecoy ? ' An official link is also present, but it does not cancel the non-official one.' : ''} Do not act on it until you verify through the official app or website you open yourself.`
      : unverifiableDomains.length > 0
        ? `The message claims ${primary?.brand.name ?? 'a known brand'}, but its link uses a generic shortener (${unverifiableDomains.join(', ')}) whose real destination could not be verified. That is not proof the link is fake, and it is not proof it is genuine either — open the official app or website yourself instead of using this link.${hardDanger ? ' The message also asks for a dangerous action.' : ''}`
        : hardDanger
          ? 'The message asks for a dangerous action. Stop and verify through the official app or a number you already trust.'
        : claimed.length > 0 && matchedBrands.length > 0
          ? 'The claimed name and the link domain match our official registry. That is not a guarantee — still verify inside the official app.'
          : 'No claim-vs-proof mismatch or dangerous action was found. That does not prove the message is genuine.';

  return {
    verdict,
    source,
    ...(source === 'photo'
      ? {
          photoBrand: {
            detectedBrands: photoMentions,
            note: 'Brand read from screenshot text by OCR (logo wordmark), not logo image recognition. A matching brand name alone does not prove the screenshot is genuine.',
          },
        }
      : {}),
    claimedBrands: claimed.map((b) => ({ name: b.name, officialDomains: b.domains })),
    mentionedBrands,
    submittedDomains,
    proofDomains,
    nonOfficialDomains,
    proofState,
    unverifiableDomains,
    finalDomain,
    redirectDomains,
    finalDomainChecked: Boolean(finalDomain),
    matchedBrands,
    mismatchedBrands,
    payeeCheck,
    dangerActions,
    explanation,
  };
}
