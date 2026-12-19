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

export function assembleReport(
  text: string,
  options: {
    claims?: Claims;
    sourceUrl?: string;
    finalUrl?: string;
    redirectChain?: string[];
    verifiedResults?: {
      score?: ReportScore;
      legalViolations?: LegalViolation[];
      knowledgeBaseCitations?: KnowledgeBaseCitation[];
    };
  }
): Report {
  const claims = claimSchema.parse(options.claims ?? extractClaimsLocally(text));
  const indicators = detectFlags(text);
  const claimProof = analyseClaimVsProof(text, { sourceUrl: options.sourceUrl, finalUrl: options.finalUrl, redirectChain: options.redirectChain });
  const regulatory = mapRegulator(text, claims);

  const scoringResult = options.verifiedResults?.score
    ? {
        score: options.verifiedResults.score,
        legalViolations: options.verifiedResults.legalViolations ?? [],
        knowledgeBaseCitations: options.verifiedResults.knowledgeBaseCitations ?? [],
      }
    : calculateScoreAndViolations(text, claims);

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
      inconsistent: claimProof.mismatchedBrands.map((name) => interpretation(`Message claims ${name}, but link proof domain (${claimProof.finalDomain ?? claimProof.submittedDomains.join(', ')}) is not its official domain.`)),
    },
    checklist,
    claimProof,
    sources,
    liveVerificationPerformed: Boolean(options.verifiedResults),
  } satisfies Report;

  return reportSchema.parse(report);
}
