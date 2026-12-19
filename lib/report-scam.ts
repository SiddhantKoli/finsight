import type { Report } from '@/lib/schemas/report';

export const SCAM_EXAMPLES_KEY = 'finsight_scam_examples';
export const CYBERCRIME_URL = 'https://cybercrime.gov.in/';
export const MAX_SAVED_EXAMPLES = 50;
/** Keep each saved example small enough that 50 of them fit localStorage. */
export const MAX_EXAMPLE_TEXT_LENGTH = 8000;
const MAX_STORED_RAW_LENGTH = 2_000_000;

export interface ScamExample {
  reportId: string;
  /** Hash of the message content: the same message saved twice is one example. */
  contentHash: string;
  savedAt: string;
  source: 'text' | 'url' | 'photo' | 'unknown';
  extractedText: string;
  riskScore: number;
  riskLevel: string;
  verdict: string | null;
  claimedBrands: string[];
  mismatchedBrands: string[];
  proofDomain: string | null;
  dangerActions: string[];
}

/** Deterministic content hash (cyrb53) over normalised message text. */
export function scamExampleContentHash(text: string, source = ''): string {
  const normalised = `${source}\n${text.trim().replace(/\s+/g, ' ').toLowerCase()}`;
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < normalised.length; i++) {
    const ch = normalised.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

function hashOf(example: ScamExample): string {
  return example.contentHash || scamExampleContentHash(example.extractedText, example.source);
}

/** Snapshot of a checked message the user chose to keep as a scam example. */
export function buildScamExample(report: Report, savedAt = new Date().toISOString()): ScamExample {
  const cp = report.claimProof;
  const source = cp?.source ?? 'unknown';
  return {
    reportId: report.id,
    contentHash: scamExampleContentHash(report.extractedText, source),
    savedAt,
    source,
    extractedText: report.extractedText.slice(0, MAX_EXAMPLE_TEXT_LENGTH),
    riskScore: report.score.riskScore,
    riskLevel: report.score.riskLevel,
    verdict: cp?.verdict ?? null,
    claimedBrands: cp?.claimedBrands.map((b) => b.name) ?? [],
    mismatchedBrands: cp?.mismatchedBrands ?? [],
    proofDomain: cp?.nonOfficialDomains?.[0] ?? cp?.finalDomain ?? cp?.submittedDomains[0] ?? null,
    dangerActions: cp?.dangerActions.map((d) => d.action) ?? [],
  };
}

function dedupeAndCap(examples: ScamExample[]): ScamExample[] {
  const byHash = new Map<string, ScamExample>();
  for (const example of examples) {
    const hash = hashOf(example);
    const existing = byHash.get(hash);
    if (!existing || example.savedAt > existing.savedAt) {
      byHash.set(hash, { ...example, contentHash: hash });
    }
  }
  return [...byHash.values()]
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt))
    .slice(0, MAX_SAVED_EXAMPLES);
}

/** Newest first, one entry per message content, capped so storage stays small. */
export function mergeScamExamples(existing: ScamExample[], example: ScamExample): ScamExample[] {
  return dedupeAndCap([example, ...existing]);
}

/**
 * Union of two saved lists (e.g. this tab's view and another tab's write).
 * Neither side's examples are lost; the newest copy of a message wins.
 */
export function mergeScamExampleLists(a: ScamExample[], b: ScamExample[]): ScamExample[] {
  return dedupeAndCap([...a, ...b]);
}

export function removeScamExample(existing: ScamExample[], contentHash: string): ScamExample[] {
  return existing.filter((e) => hashOf(e) !== contentHash);
}

export function isScamExampleSaved(existing: ScamExample[], example: ScamExample): boolean {
  return existing.some((e) => hashOf(e) === hashOf(example));
}

const stringArray = (value: unknown): string[] | null =>
  Array.isArray(value) && value.every((v) => typeof v === 'string') ? (value as string[]).slice(0, 20) : null;

function parseOne(value: unknown): ScamExample | null {
  if (typeof value !== 'object' || value === null) return null;
  const e = value as Record<string, unknown>;
  if (typeof e.reportId !== 'string' || typeof e.extractedText !== 'string') return null;
  if (typeof e.savedAt !== 'string' || Number.isNaN(Date.parse(e.savedAt))) return null;
  if (typeof e.riskScore !== 'number' || !Number.isFinite(e.riskScore)) return null;
  if (typeof e.riskLevel !== 'string') return null;
  const claimedBrands = stringArray(e.claimedBrands ?? []);
  const mismatchedBrands = stringArray(e.mismatchedBrands ?? []);
  const dangerActions = stringArray(e.dangerActions ?? []);
  if (!claimedBrands || !mismatchedBrands || !dangerActions) return null;
  const source = ['text', 'url', 'photo', 'unknown'].includes(e.source as string)
    ? (e.source as ScamExample['source'])
    : 'unknown';
  const extractedText = e.extractedText.slice(0, MAX_EXAMPLE_TEXT_LENGTH);
  return {
    reportId: e.reportId.slice(0, 200),
    contentHash:
      typeof e.contentHash === 'string' && e.contentHash
        ? e.contentHash.slice(0, 64)
        : scamExampleContentHash(extractedText, source),
    savedAt: e.savedAt,
    source,
    extractedText,
    riskScore: Math.min(100, Math.max(0, e.riskScore)),
    riskLevel: e.riskLevel.slice(0, 60),
    verdict: typeof e.verdict === 'string' ? e.verdict.slice(0, 60) : null,
    claimedBrands,
    mismatchedBrands,
    proofDomain: typeof e.proofDomain === 'string' ? e.proofDomain.slice(0, 200) : null,
    dangerActions,
  };
}

/** Parse stored examples defensively: shape-checked, deduped, capped. */
export function parseScamExamples(raw: string | null): ScamExample[] {
  if (!raw || raw.length > MAX_STORED_RAW_LENGTH) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return dedupeAndCap(
      parsed.slice(0, MAX_SAVED_EXAMPLES * 4).flatMap((entry) => {
        const example = parseOne(entry);
        return example ? [example] : [];
      }),
    );
  } catch {
    return [];
  }
}
