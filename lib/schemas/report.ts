import { z } from 'zod';

export const statementSchema = z.object({
  text: z.string().min(1),
  label: z.enum(['Verified fact', 'Unverified claim', 'AI interpretation', 'Analysis']),
});

export const statusSchema = z.enum([
  'Registration matched',
  'Registration not found',
  'Could not be verified',
  'Not applicable / not established as necessary',
]);

export const sourceSchema = z.object({
  title: z.string().min(1),
  url: z.string().refine((value) => /^https?:\/\//.test(value), { message: 'Invalid URL format' }),
  purpose: z.string().min(1),
});

export const claimSchema = z.object({
  contentType: z.string().min(1),
  entities: z.array(z.string()).max(20),
  products: z.array(z.string()).max(20),
  platforms: z.array(z.string()).max(20),
  investmentClaims: z.array(z.string()).max(20),
  promisedReturns: z.array(z.string()).max(10),
  recommendations: z.array(z.string()).max(10),
  registrationNumbers: z.array(z.string()).max(10),
});

export const scoreBreakdownItemSchema = z.object({
  category: z.string().min(1),
  deduction: z.number().min(0).max(100),
  status: z.enum(['pass', 'warning', 'fail']),
  reason: z.string().min(1),
  statuteCited: z.string().optional(),
});

export const scoreSchema = z.object({
  riskScore: z.number().min(0).max(100), // 0 to 100 (higher = riskier)
  credibilityScore: z.number().min(0).max(100), // 100 - riskScore
  riskLevel: z.enum(['Low Risk', 'Moderate Risk', 'High Risk', 'Critical Risk']),
  summary: z.string().min(1),
  breakdown: z.array(scoreBreakdownItemSchema),
});

export const legalViolationSchema = z.object({
  authority: z.enum(['RBI', 'SEBI', 'IRDAI', 'PFRDA', 'Consumer Protection / Law']),
  regulation: z.string().min(1),
  severity: z.enum(['critical', 'high', 'medium', 'low']),
  summary: z.string().min(1),
  referenceQuote: z.string().nullable(),
  officialActUrl: z.string().optional(),
});

export const knowledgeBaseCitationSchema = z.object({
  id: z.string().min(1),
  documentTitle: z.string().min(1),
  issuingAuthority: z.string().min(1),
  sectionOrClause: z.string().min(1),
  keyProvision: z.string().min(1),
  url: z.string().optional(),
});

export const claimProofSchema = z.object({
  verdict: z.enum(['High risk', 'Suspicious', 'No red flag found']),
  // Optional so reports saved before photo checks still parse.
  source: z.enum(['text', 'url', 'photo']).optional(),
  photoBrand: z
    .object({
      detectedBrands: z.array(
        z.object({
          name: z.string().min(1),
          matchedText: z.string(),
          officialDomains: z.array(z.string()),
          source: z.enum(['message-text', 'screenshot-text']).optional(),
          fuzzy: z.boolean().optional(),
        }),
      ),
      note: z.string().min(1),
    })
    .optional(),
  claimedBrands: z.array(z.object({ name: z.string().min(1), officialDomains: z.array(z.string()) })),
  // Optional so reports saved before these fields still parse.
  mentionedBrands: z.array(z.string()).optional(),
  submittedDomains: z.array(z.string()),
  proofDomains: z.array(z.string()).optional(),
  nonOfficialDomains: z.array(z.string()).optional(),
  // Optional so reports saved before three-state proof still parse.
  proofState: z.enum(['MATCH', 'MISMATCH', 'UNVERIFIABLE', 'NONE']).optional(),
  unverifiableDomains: z.array(z.string()).optional(),
  finalDomain: z.string().nullable(),
  redirectDomains: z.array(z.string()),
  finalDomainChecked: z.boolean(),
  matchedBrands: z.array(z.string()),
  mismatchedBrands: z.array(z.string()),
  // Optional so reports saved before the @valid payee check still parse.
  payeeCheck: z
    .object({
      state: z.enum(['VALIDATED', 'NON_VALIDATED', 'NOT_APPLICABLE']),
      upiIds: z.array(z.string()),
      validatedUpiIds: z.array(z.string()),
      nonValidatedUpiIds: z.array(z.string()),
      investmentCollection: z.boolean(),
      note: z.string().min(1),
    })
    .optional(),
  dangerActions: z.array(z.object({ action: z.string().min(1), why: z.string().min(1), excerpt: z.string() })),
  explanation: z.string().min(1),
});

export const reportSchema = z.object({
  id: z.string().min(1),
  assessment: z.enum([
    'Potential warning signs detected',
    'Some information verified',
    'Unable to verify important claims',
    'Insufficient information',
  ]),
  summary: statementSchema,
  extractedText: z.string().max(40000),
  claims: claimSchema,
  score: scoreSchema,
  regulatory: z.object({
    regulator: z.enum(['SEBI', 'RBI', 'IRDAI', 'PFRDA', 'Not established']),
    entity: z.string().nullable(),
    registrationNumber: z.string().nullable(),
    status: statusSchema,
    explanation: statementSchema,
    links: z.array(sourceSchema),
  }),
  legalViolations: z.array(legalViolationSchema),
  knowledgeBaseCitations: z.array(knowledgeBaseCitationSchema),
  indicators: z.array(
    z.object({
      title: z.string(),
      why: statementSchema,
      excerpt: z.string().nullable(),
    })
  ),
  evidence: z.object({
    supported: z.array(statementSchema),
    unverified: z.array(statementSchema),
    inconsistent: z.array(statementSchema),
  }),
  checklist: z.array(statementSchema),
  // Optional so reports saved before this feature still parse.
  claimProof: claimProofSchema.optional(),
  sources: z.array(sourceSchema),
  liveVerificationPerformed: z.boolean(),
});

export type Report = z.infer<typeof reportSchema>;
export type Claims = z.infer<typeof claimSchema>;
export type Statement = z.infer<typeof statementSchema>;
export type ReportScore = z.infer<typeof scoreSchema>;
export type LegalViolation = z.infer<typeof legalViolationSchema>;
export type KnowledgeBaseCitation = z.infer<typeof knowledgeBaseCitationSchema>;
export type ClaimProofReport = z.infer<typeof claimProofSchema>;
