import { hasAwarenessFraming, stripAwarenessExamples } from './context';

export type ClaimProofVerdict = 'High risk' | 'Suspicious' | 'No red flag found';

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
 * iciciprulife.com, paytmbank.com, wa.me for WhatsApp).
 */
export const officialRegistry: OfficialBrand[] = [
  // onlinesbi.com is SBI's legacy net-banking domain, still seen in older
  // genuine alerts (false positive on the Ushaar Indic external set).
  { name: 'State Bank of India (SBI)', aliases: ['SBI Life', 'SBI Card', 'SBI', 'State Bank of India', 'State Bank'], domains: ['sbi.co.in', 'onlinesbi.sbi', 'onlinesbi.com', 'sbicard.com', 'sbilife.co.in'] },
  { name: 'HDFC Bank', aliases: ['HDFC Securities', 'HDFC Life', 'HDFC Bank', 'HDFC'], domains: ['hdfcbank.com', 'hdfcsec.com', 'hdfclife.com'] },
  { name: 'ICICI Bank', aliases: ['ICICI Prudential Life', 'ICICI Prudential', 'ICICI Pru Life', 'ICICI Life', 'ICICI Bank', 'ICICI'], domains: ['icicibank.com', 'icicidirect.com', 'iciciprulife.com', 'icicilife.com'] },
  { name: 'Axis Bank', aliases: ['Axis Bank', 'Axis'], domains: ['axisbank.com'] },
  { name: 'Kotak Mahindra Bank', aliases: ['Kotak Securities', 'Kotak Mahindra', 'Kotak Bank', 'Kotak'], domains: ['kotak.com', 'kotaksecurities.com'] },
  { name: 'Punjab National Bank (PNB)', aliases: ['PNB', 'Punjab National Bank'], domains: ['pnbindia.in'] },
  { name: 'Bank of Baroda', aliases: ['Bank of Baroda', 'BOB'], domains: ['bankofbaroda.in'] },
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
  { name: 'Amazon India', aliases: ['Amazon'], domains: ['amazon.in', 'amazon.com', 'amazon.jobs'] },
  { name: 'Flipkart', aliases: ['Flipkart'], domains: ['flipkart.com'] },
  { name: 'Paytm', aliases: ['Paytm Payments Bank', 'Paytm Bank', 'Paytm'], domains: ['paytm.com', 'paytmbank.com'] },
  { name: 'PhonePe', aliases: ['PhonePe'], domains: ['phonepe.com'] },
  { name: 'WhatsApp', aliases: ['WhatsApp'], domains: ['whatsapp.com', 'wa.me'] },
  { name: 'Telegram', aliases: ['Telegram'], domains: ['telegram.org'] },
];

const regulatorNames = new Set(['Reserve Bank of India (RBI)', 'SEBI', 'IRDAI', 'NPCI / UPI', 'UIDAI / Aadhaar']);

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
  'bank', 'insurance', 'money', 'example', 'sbi', 'gov', 'edu', 'int',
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
      if (/^\d+\.\d+\.\d+\.\d+$/.test(hostPart) && !validIpv4(hostPart)) continue;
      url = `https://${raw}`;
    }
    try {
      const parsed = new URL(url);
      if (!parsed.hostname) continue;
      if (/^\d+\.\d+\.\d+\.\d+$/.test(parsed.hostname) && !validIpv4(parsed.hostname)) continue;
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
  'co.in', 'gov.in', 'ac.in', 'org.in', 'net.in', 'res.in', 'firm.in', 'ind.in', 'gen.in', 'nic.in',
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

function primaryMention(mentions: RawMention[], text: string): RawMention | null {
  if (mentions.length === 0) return null;
  return [...mentions].sort(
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
    .filter((alias) => /^[A-Z]{3,}$/.test(alias) && alias !== 'BOB' && alias !== 'LIC')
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

const otpVerb = String.raw`(?:share|send|tell|give|provide|confirm|enter|read out|ask(?:\s+for)?|request|batao|bataiye|bata do|batana|bhejo|bhej do|de do|dedo|share karo)`;
const otpObject = String.raw`(?:otp|pin|cvv|password|passcode)`;

const dangerRules: { action: string; pattern: RegExp; why: string }[] = [
  {
    action: 'Share OTP / PIN / CVV',
    pattern: new RegExp(
      String.raw`\b${otpVerb}\b[^.!?\n]{0,40}\b${otpObject}\b|\b${otpObject}\b[^.!?\n]{0,30}\b(?:share|send|tell|give|provide|confirm|read out|batao|bataiye|bata do|bhejo|bhej do|de do|dedo|share karo)\b`,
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
      /\.apk\b|\b(?:download|install)\b[^.!?\n]{0,40}\b(?:apk|app)\b[^.!?\n]{0,40}\b(?:link|below|here)\b|\b(?:download|install) karo\b[^.!?\n]{0,30}\b(?:app|apk|link)\b/gi,
    why: 'Apps installed from message links can steal OTPs and banking access.',
  },
  {
    action: 'Screen-share / remote access',
    pattern: /\b(?:anydesk|teamviewer|quicksupport|screen[ -]?shar\w*|remote access)\b/gi,
    why: 'Screen-sharing lets a stranger watch OTPs and operate your phone.',
  },
];

const bypassNegationPattern =
  /\b(?:do not|don't|dont|never|not)\s+(?:delay|ignore|wait|hesitate|worry|miss|forget|panic|mind|be late|be afraid)\b|\bnot only\b|\bno need to worry\b|\bnahi to\b|\b(?:der|intezaar|intazar) mat\b/gi;

const governingNegationPatterns: RegExp[] = [
  // never / do not / will not … (to) share|approve|install|ask …
  /\b(?:never|do not|don't|dont|must not|should not|shall not|will not|won't|wont|cannot|can't|cant|not)\b(?:\s+(?:ever|just|please|directly|immediately))?(?:\s+to)?\s+(?:share|send|tell|give|provide|confirm|enter|approve|accept|install|download|scan|ask|request|read|allow|start|batao|bhejo)\b/i,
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
  if (/\bmat\s+(?:batao|bhejo|share|karo|batana|dena)\b/i.test(cleaned)) return true;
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
    // Entering an OTP in the official/banking app or site is normal;
    // sharing it with a person is not.
    if (enterOnly && (ctx.matched || /\b(?:official|banking|bank|your)\s+(?:app|website|site)\b|\bin the app\b|\bapp mein\b/i.test(window))) {
      return true;
    }
    // Amazon delivery OTP given to the delivery partner, when the link
    // really is Amazon's.
    if (ctx.primaryName === 'Amazon India' && ctx.matched && /\bdelivery\b/i.test(window)) return true;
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
  finalDomain: string | null;
  redirectDomains: string[];
  finalDomainChecked: boolean;
  matchedBrands: string[];
  mismatchedBrands: string[];
  dangerActions: { action: string; why: string; excerpt: string }[];
  explanation: string;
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
  if (primary && proofDomains.length > 0) {
    const official = primary.brand.domains.map(registrableDomain);
    nonOfficialDomains = proofDomains.filter((d) => !official.includes(d));
    // An official decoy link does not cancel a fake one: any non-official
    // proof link for the claimed brand is a mismatch.
    if (nonOfficialDomains.length > 0) mismatchedBrands.push(primary.brand.name);
    else matchedBrands.push(primary.brand.name);
  }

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
      if (isNegatedDanger(dangerText, match.index, match[0])) continue;
      if (isSoftenedDanger(rule.action, dangerText, match.index, match[0], dangerCtx)) continue;
      return [{ action: rule.action, why: rule.why, excerpt: match[0].slice(0, 160) }];
    }
    return [];
  });

  const hardDanger = dangerActions.length > 0;
  const verdict: ClaimProofVerdict =
    (mismatchedBrands.length > 0 && hardDanger) || dangerActions.length >= 2
      ? 'High risk'
      : mismatchedBrands.length > 0 || hardDanger
        ? 'Suspicious'
        : 'No red flag found';

  const hasOfficialDecoy =
    mismatchedBrands.length > 0 && primary !== null &&
    proofDomains.some((d) => primary.brand.domains.map(registrableDomain).includes(d));
  const explanation =
    mismatchedBrands.length > 0
      ? `${source === 'photo' ? 'The screenshot brand/logo text claims' : 'The message claims'} ${mismatchedBrands.join(', ')}, but ${nonOfficialDomains.length === 1 ? 'a link points' : 'links point'} to ${nonOfficialDomains.join(', ')} — not the official domain.${hasOfficialDecoy ? ' An official link is also present, but it does not cancel the non-official one.' : ''} Do not act on it until you verify through the official app or website you open yourself.`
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
    finalDomain,
    redirectDomains,
    finalDomainChecked: Boolean(finalDomain),
    matchedBrands,
    mismatchedBrands,
    dangerActions,
    explanation,
  };
}
