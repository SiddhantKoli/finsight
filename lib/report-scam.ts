import type { Report } from '@/lib/schemas/report';

export const SCAM_EXAMPLES_KEY = 'finsight_scam_examples';
export const CYBERCRIME_URL = 'https://cybercrime.gov.in/';
export const MAX_SAVED_EXAMPLES = 50;

export interface ScamExample {
  reportId: string;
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

/** Snapshot of a checked message the user chose to keep as a scam example. */
export function buildScamExample(report: Report, savedAt = new Date().toISOString()): ScamExample {
  const cp = report.claimProof;
  return {
    reportId: report.id,
    savedAt,
    source: cp?.source ?? 'unknown',
    extractedText: report.extractedText,
    riskScore: report.score.riskScore,
    riskLevel: report.score.riskLevel,
    verdict: cp?.verdict ?? null,
    claimedBrands: cp?.claimedBrands.map((b) => b.name) ?? [],
    mismatchedBrands: cp?.mismatchedBrands ?? [],
    proofDomain: cp?.finalDomain ?? cp?.submittedDomains[0] ?? null,
    dangerActions: cp?.dangerActions.map((d) => d.action) ?? [],
  };
}

/** Newest first, one entry per report, capped so local storage stays small. */
export function mergeScamExamples(existing: ScamExample[], example: ScamExample): ScamExample[] {
  return [example, ...existing.filter((e) => e.reportId !== example.reportId)].slice(0, MAX_SAVED_EXAMPLES);
}

export function parseScamExamples(raw: string | null): ScamExample[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (e): e is ScamExample =>
        typeof e === 'object' && e !== null && typeof (e as ScamExample).reportId === 'string',
    );
  } catch {
    return [];
  }
}
