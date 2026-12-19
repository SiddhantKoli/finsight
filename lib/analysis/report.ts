import { randomUUID } from 'node:crypto';
import { detectFlags } from '@/lib/analysis/flags';
import { analyseClaimVsProof } from '@/lib/analysis/claim-proof';
import { extractClaimsLocally } from '@/lib/analysis/claims';
import { mapRegulator, officialLinks } from '@/lib/regulators/registry';
import { calculateScoreAndViolations } from '@/lib/analysis/scoring';
import {
  claimSchema,
  reportSchema,
  type Claims,
  type Report,
  type Statement,
  type ReportScore,
  type LegalViolation,
  type KnowledgeBaseCitation,
} from '@/lib/schemas/report';

const interpretation = (text: string): Statement => ({ text, label: 'Analysis' });
const unverified = (text: string): Statement => ({ text, label: 'Unverified claim' });

type ClaimProof = ReturnType<typeof analyseClaimVsProof>;

/**
 * Hard claim-vs-proof evidence must drive the headline score. Regulatory
 * wording checks (and any AI score) can miss a plain bank-impersonation
 * message, so a mismatch / dangerous action sets a floor they cannot
 * undercut — e.g. "SBI … share OTP/PIN/CVV … fake domain" is critical,
 * never Low Risk 0/100.
 */
export function claimProofRiskFloor(claimProof: ClaimProof): number {
  const mismatch = claimProof.mismatchedBrands.length > 0;
  const dangers = claimProof.dangerActions.length;
  if (mismatch && dangers > 0) return 90;
  if (dangers >= 2) return 85;
  if (dangers === 1) return 65;
  if (mismatch) return 60;
  return claimProof.verdict === 'Suspicious' ? 45 : 0;
}

function applyClaimProofToScore(score: ReportScore, claimProof: ClaimProof): ReportScore {
  const floor = claimProofRiskFloor(claimProof);
  if (floor === 0 || score.riskScore >= floor) return score;
  const riskScore = floor;
  const riskLevel: ReportScore['riskLevel'] =
    riskScore >= 70 ? 'Critical Risk' : riskScore >= 45 ? 'High Risk' : riskScore >= 20 ? 'Moderate Risk' : 'Low Risk';
  const reasons = [
    ...(claimProof.mismatchedBrands.length
      ? [`claims ${claimProof.mismatchedBrands.join(', ')} but the link proof domain is not official`]
      : []),
    ...claimProof.dangerActions.map((d) => d.action.toLowerCase()),
  ];
  return {
    ...score,
    riskScore,
    credibilityScore: 100 - riskScore,
    riskLevel,
    summary: `${riskLevel} (${riskScore}/100). Claim-vs-proof check: the message ${reasons.join('; ')}. Do not act on it; verify through the official app or website you open yourself.`,
    breakdown: [
      ...score.breakdown,
      {
        category: 'Claim vs proof mismatch / dangerous action',
        deduction: floor,
        status: floor >= 70 ? 'fail' : 'warning',
        reason: claimProof.explanation,
      },
    ],
  };
}

function claimProofIndicators(text: string, claimProof: ClaimProof): Report['indicators'] {
  const indicators: Report['indicators'] = claimProof.dangerActions.map((danger) => ({
    title: danger.action,
    why: interpretation(danger.why),
    excerpt: danger.excerpt || null,
  }));
  if (claimProof.mismatchedBrands.length > 0) {
    const proofDomain = claimProof.finalDomain ?? claimProof.submittedDomains[0];
    indicators.unshift({
      title: 'Claim-vs-proof mismatch',
      why: interpretation(claimProof.explanation),
      excerpt: proofDomain && text.toLowerCase().includes(proofDomain) ? proofDomain : null,
    });
  }
  return indicators;
}

export function assembleReport(
  text: string,
  options: {
    claims?: Claims;
    sourceUrl?: string;
    finalUrl?: string;
    redirectChain?: string[];
    inputMode?: 'text' | 'url' | 'image';
    verifiedResults?: {
      score?: ReportScore;
      legalViolations?: LegalViolation[];
      knowledgeBaseCitations?: KnowledgeBaseCitation[];
    };
  }
): Report {
  const claims = claimSchema.parse(options.claims ?? extractClaimsLocally(text));
  const claimProof = analyseClaimVsProof(text, { sourceUrl: options.sourceUrl, finalUrl: options.finalUrl, redirectChain: options.redirectChain, source: options.inputMode === 'image' ? 'photo' : options.inputMode });
  const indicators = [...claimProofIndicators(text, claimProof), ...detectFlags(text)].filter(
    (item, index, all) => all.findIndex((other) => other.title === item.title && other.excerpt === item.excerpt) === index,
  );
  const regulatory = mapRegulator(text, claims);

  const baseScoring = options.verifiedResults?.score
    ? {
        score: options.verifiedResults.score,
        legalViolations: options.verifiedResults.legalViolations ?? [],
        knowledgeBaseCitations: options.verifiedResults.knowledgeBaseCitations ?? [],
      }
    : calculateScoreAndViolations(text, claims);
  const scoringResult = { ...baseScoring, score: applyClaimProofToScore(baseScoring.score, claimProof) };

  const selected = claims.investmentClaims[0];
  const summaryText = selected
    ? `The submitted content says: “${selected.slice(0, 240)}”. This report checks the wording against Indian regulatory standards (RBI/SEBI) and assigns a compliance risk score.`
    : 'The submitted content does not contain a clear investment claim to assess.';

  const assessment: Report['assessment'] =
    text.trim().length < 25
      ? 'Insufficient information'
      : scoringResult.score.riskScore >= 45 || indicators.length || claimProof.verdict !== 'No red flag found'
      ? 'Potential warning signs detected'
      : claims.investmentClaims.length
      ? 'Unable to verify important claims'
      : 'Insufficient information';

  const sources: Report['sources'] = [...regulatory.links];
  if (options.sourceUrl) {
    sources.unshift({
      title: 'Submitted page',
      url: options.sourceUrl,
      purpose: 'Page text read for this report. The page’s claims were not independently verified.',
    });
  }

  // Add knowledge base official sources
  for (const citation of scoringResult.knowledgeBaseCitations) {
    if (citation.url && !sources.some((s) => s.url === citation.url)) {
      sources.push({
        title: `${citation.issuingAuthority}: ${citation.documentTitle}`,
        url: citation.url,
        purpose: `Official statutory reference for ${citation.sectionOrClause}`,
      });
    }
  }

  const checklist: Statement[] = [
    interpretation('Find the original post and check for mandatory SEBI/RBI registration disclosures and risk disclaimers.'),
    interpretation('Check any claimed registration on SEBI Intermediaries or RBI Registered NBFC/Sachet portal.'),
    interpretation('Never transfer money to a personal UPI ID, Telegram admin, or WhatsApp group manager.'),
    interpretation('If you suspect financial cybercrime, report immediately at cybercrime.gov.in or call 1930. For SEBI complaints, use SCORES.'),
  ];

  if (!sources.some((s) => s.url === officialLinks.cybercrime.url)) sources.push(officialLinks.cybercrime);
  if (!sources.some((s) => s.url === officialLinks.scores.url)) sources.push(officialLinks.scores);

  const report = {
    id: randomUUID(),
    assessment,
    summary: interpretation(summaryText),
    extractedText: text,
    claims,
    score: scoringResult.score,
    regulatory,
    legalViolations: scoringResult.legalViolations,
    knowledgeBaseCitations: scoringResult.knowledgeBaseCitations,
    indicators,
    evidence: {
      supported: [],
      unverified: claims.investmentClaims.map((claim) => unverified(claim)).slice(0, 8),
      inconsistent: claimProof.mismatchedBrands.map((name) => interpretation(`${claimProof.source === 'photo' ? 'Screenshot brand/logo text claims' : 'Message claims'} ${name}, but link proof domain (${claimProof.finalDomain ?? claimProof.submittedDomains.join(', ')}) is not its official domain.`)),
    },
    checklist,
    claimProof,
    sources,
    liveVerificationPerformed: Boolean(options.verifiedResults),
  } satisfies Report;

  return reportSchema.parse(report);
}
