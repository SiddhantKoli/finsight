export type ClaimProofVerdict = 'High risk' | 'Suspicious' | 'No red flag found';

export interface OfficialBrand {
  name: string;
  aliases: string[];
  domains: string[];
}

/** Small, auditable registry. A domain not listed here is "unknown", never "safe". */
export const officialRegistry: OfficialBrand[] = [
  { name: 'State Bank of India (SBI)', aliases: ['SBI', 'State Bank of India', 'State Bank'], domains: ['sbi.co.in', 'onlinesbi.sbi', 'sbicard.com'] },
  { name: 'HDFC Bank', aliases: ['HDFC Bank', 'HDFC'], domains: ['hdfcbank.com', 'hdfcsec.com'] },
  { name: 'ICICI Bank', aliases: ['ICICI Bank', 'ICICI'], domains: ['icicibank.com', 'icicidirect.com'] },
  { name: 'Axis Bank', aliases: ['Axis Bank', 'Axis'], domains: ['axisbank.com'] },
  { name: 'Kotak Mahindra Bank', aliases: ['Kotak Mahindra', 'Kotak Bank', 'Kotak'], domains: ['kotak.com'] },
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
  { name: 'Amazon India', aliases: ['Amazon'], domains: ['amazon.in', 'amazon.com'] },
  { name: 'Flipkart', aliases: ['Flipkart'], domains: ['flipkart.com'] },
  { name: 'Paytm', aliases: ['Paytm'], domains: ['paytm.com'] },
  { name: 'PhonePe', aliases: ['PhonePe'], domains: ['phonepe.com'] },
  { name: 'WhatsApp', aliases: ['WhatsApp'], domains: ['whatsapp.com'] },
  { name: 'Telegram', aliases: ['Telegram'], domains: ['telegram.org'] },
];

const dangerRules: { action: string; pattern: RegExp; why: string }[] = [
  {
    action: 'Share OTP / PIN / CVV',
    pattern: /\b(?:share|send|tell|enter|give)\b.{0,40}\b(?:otp|pin|cvv|password)\b|\b(?:otp|pin|cvv)\b.{0,30}\b(?:share|send|tell)\b/i,
    why: 'Banks and officials never need your OTP, PIN, CVV or password.',
  },
  {
    action: 'Approve a UPI collect / payment request',
    pattern: /\b(?:approve|accept)\b.{0,40}\b(?:upi|collect|payment request)\b|\bupi collect\b|\bscan\b.{0,30}\bqr\b.{0,40}\b(?:receive|refund|prize)\b/i,
    why: 'Approving a UPI collect request or scanning a QR to “receive” money can debit your account.',
  },
  {
    action: 'Install an APK / app from a link',
    pattern: /\.apk\b|\b(?:download|install)\b.{0,40}\b(?:apk|app)\b.{0,40}\b(?:link|below|here)\b/i,
    why: 'Apps installed from message links can steal OTPs and banking access.',
  },
  {
    action: 'Screen-share / remote access',
    pattern: /\b(?:anydesk|teamviewer|quicksupport|screen[ -]?shar\w*|remote access)\b/i,
    why: 'Screen-sharing lets a stranger watch OTPs and operate your phone.',
  },
];

const secondLevelSuffixes = new Set(['co.in', 'gov.in', 'ac.in', 'org.in', 'net.in', 'res.in', 'co.uk', 'com.au']);

/** Registrable-domain approximation good enough for display + registry matching. */
export function registrableDomain(hostname: string): string {
  const host = hostname.toLowerCase().replace(/\.$/, '').replace(/^www\./, '');
  const parts = host.split('.').filter(Boolean);
  if (parts.length <= 2) return host;
  const lastTwo = parts.slice(-2).join('.');
  return secondLevelSuffixes.has(lastTwo) ? parts.slice(-3).join('.') : lastTwo;
}

export function extractUrls(text: string): string[] {
  const found = text.match(/\bhttps?:\/\/[^\s<>"')\]]+/gi) ?? [];
  const bare = text.match(/\b(?:[a-z0-9-]+\.)+(?:com|in|org|net|io|xyz|top|click|link|info|site|online|live|app|me|co)(?:\/[^\s<>"')\]]*)?/gi) ?? [];
  const all = [...found, ...bare.map((u) => `https://${u}`)];
  return [...new Set(all.map((u) => u.replace(/[.,;:]+$/, '')))].slice(0, 10);
}

function domainOf(url: string): string | null {
  try {
    return registrableDomain(new URL(url).hostname);
  } catch {
    return null;
  }
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function detectClaimedBrands(text: string): OfficialBrand[] {
  return officialRegistry.filter((brand) =>
    brand.aliases.some((alias) => new RegExp(`\\b${escapeRegExp(alias)}\\b`, 'i').test(text)),
  );
}

/**
 * OCR of a screenshot logo/wordmark often mangles letters: "5BI", "S B I",
 * "HDFCBANK", "0TP". Normalise those confusables before brand matching so
 * the photo check reads the brand the screenshot is claiming to be.
 * This is OCR-text matching, not logo image recognition.
 */
export function normalizeOcrText(text: string): string {
  let t = text.replace(/\|/g, 'I');
  // Spaced-out wordmarks: "S B I" -> "SBI", "H D F C" -> "HDFC".
  t = t.replace(/\b(?:[A-Za-z] ){1,}[A-Za-z]\b/g, (m) => m.replace(/ /g, ''));
  // Confusable digits inside letter tokens: 5BI -> SBI, 0TP -> OTP.
  // Pure-number tokens (real OTPs, amounts) are left untouched.
  t = t.replace(/\b(?=[A-Za-z0-9]*[A-Za-z])[A-Za-z0-9]+\b/g, (tok) =>
    tok.replace(/0/g, 'O').replace(/1/g, 'I').replace(/5/g, 'S').replace(/8/g, 'B'),
  );
  t = t.replace(/([A-Za-z])BANK\b/gi, '$1 BANK').replace(/StateBank/gi, 'State Bank');
  return t;
}

export interface BrandMention {
  name: string;
  matchedText: string;
  officialDomains: string[];
}

/** Brands named in OCR text, with the exact (normalised) text that matched. */
export function detectPhotoBrands(ocrText: string): BrandMention[] {
  const normalized = normalizeOcrText(ocrText);
  const mentions: BrandMention[] = [];
  for (const brand of officialRegistry) {
    for (const alias of brand.aliases) {
      const match = normalized.match(new RegExp(`\\b${escapeRegExp(alias)}\\b`, 'i'));
      if (match) {
        mentions.push({ name: brand.name, matchedText: match[0], officialDomains: brand.domains });
        break;
      }
    }
  }
  return mentions;
}

export interface ClaimProof {
  verdict: ClaimProofVerdict;
  source: 'text' | 'url' | 'photo';
  /** Present only for screenshot/photo checks: brand/logo text read by OCR. */
  photoBrand?: { detectedBrands: BrandMention[]; note: string };
  claimedBrands: { name: string; officialDomains: string[] }[];
  submittedDomains: string[];
  finalDomain: string | null;
  redirectDomains: string[];
  finalDomainChecked: boolean;
  matchedBrands: string[];
  mismatchedBrands: string[];
  dangerActions: { action: string; why: string; excerpt: string }[];
  explanation: string;
}

export function analyseClaimVsProof(
  text: string,
  options: { sourceUrl?: string; finalUrl?: string; redirectChain?: string[]; source?: 'text' | 'url' | 'photo' } = {},
): ClaimProof {
  const source = options.source ?? 'text';
  const photoMentions = source === 'photo' ? detectPhotoBrands(text) : [];
  const claimed =
    source === 'photo'
      ? officialRegistry.filter((b) => photoMentions.some((m) => m.name === b.name))
      : detectClaimedBrands(text);
  // Danger phrases in a screenshot come through OCR too ("share 0TP").
  const dangerText = source === 'photo' ? normalizeOcrText(text) : text;
  const urls = extractUrls(text);
  if (options.sourceUrl) urls.unshift(options.sourceUrl);
  const submittedDomains = [...new Set(urls.map(domainOf).filter((d): d is string => Boolean(d)))];
  const redirectDomains = [...new Set((options.redirectChain ?? []).map(domainOf).filter((d): d is string => Boolean(d)))];
  const finalDomain = options.finalUrl ? domainOf(options.finalUrl) : redirectDomains.at(-1) ?? null;
  // Once redirects are followed, only the final domain counts as proof:
  // a trusted-looking first link must not hide where it actually lands.
  const proofDomains = finalDomain ? [finalDomain] : submittedDomains;

  const matchedBrands: string[] = [];
  const mismatchedBrands: string[] = [];
  for (const brand of claimed) {
    if (proofDomains.length === 0) continue;
    const official = brand.domains.map(registrableDomain);
    if (proofDomains.some((d) => official.includes(d))) matchedBrands.push(brand.name);
    else mismatchedBrands.push(brand.name);
  }

  const dangerActions = dangerRules.flatMap((rule) => {
    const match = dangerText.match(rule.pattern);
    if (!match || match.index === undefined) return [];
    // Hard negative: a genuine warning ("never share your OTP",
    // "OTP is 123456, do not share it") mentions the danger action to
    // forbid it. A negation just before, or inside, the matched phrase
    // means this is a warning, not an instruction to do it.
    const before = dangerText.slice(Math.max(0, match.index - 24), match.index);
    const negated =
      /\b(?:never|do not|don't|dont|not to)\b[^.!?]*$/i.test(before) ||
      /\b(?:never|do not|don't|dont)\b/i.test(match[0]);
    return negated ? [] : [{ action: rule.action, why: rule.why, excerpt: match[0].slice(0, 160) }];
  });

  const hardDanger = dangerActions.length > 0;
  const verdict: ClaimProofVerdict =
    (mismatchedBrands.length > 0 && hardDanger) || dangerActions.length >= 2
      ? 'High risk'
      : mismatchedBrands.length > 0 || hardDanger
        ? 'Suspicious'
        : 'No red flag found';

  const explanation =
    mismatchedBrands.length > 0
      ? `${source === 'photo' ? 'The screenshot brand/logo text claims' : 'The message claims'} ${mismatchedBrands.join(', ')}, but the link proof points to ${proofDomains.join(', ') || 'no official domain'} — not the official domain. Do not act on it until you verify through the official app or website you open yourself.`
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
    submittedDomains,
    finalDomain,
    redirectDomains,
    finalDomainChecked: Boolean(finalDomain),
    matchedBrands,
    mismatchedBrands,
    dangerActions,
    explanation,
  };
}
