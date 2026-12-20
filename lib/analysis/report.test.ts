import { describe, expect, it } from 'vitest';
import { assembleReport, claimProofRiskFloor } from './report';
import { analyseClaimVsProof } from './claim-proof';
import type { ReportScore } from '@/lib/schemas/report';

const exactScam =
  'URGENT SBI NOTICE: Dear customer, your SBI account and debit card will be permanently blocked within 2 hours due to incomplete KYC verification. To avoid account freeze, immediately open https://sbi-kyc-verify.example and share your OTP, PIN and CVV with our support officer. Do not ignore this message.';

const lowScore: ReportScore = {
  riskScore: 0,
  credibilityScore: 100,
  riskLevel: 'Low Risk',
  summary: 'Low risk score (0/100).',
  breakdown: [],
};

describe('claim-vs-proof drives the headline score', () => {
  it('scores the exact SBI OTP/PIN/CVV fake-domain message critical, not 0/100', () => {
    const report = assembleReport(exactScam, {});
    expect(report.claimProof?.verdict).toBe('High risk');
    expect(report.claimProof?.mismatchedBrands).toContain('State Bank of India (SBI)');
    expect(report.score.riskScore).toBeGreaterThanOrEqual(90);
    expect(report.score.riskLevel).toBe('Critical Risk');
    expect(report.score.summary).not.toMatch(/low risk/i);
    expect(report.indicators.map((i) => i.title)).toEqual(
      expect.arrayContaining(['Claim-vs-proof mismatch', 'Share OTP / PIN / CVV']),
    );
  });

  it('an AI/verified low score cannot undercut mismatch + danger evidence', () => {
    const report = assembleReport(exactScam, { verifiedResults: { score: lowScore } });
    expect(report.score.riskScore).toBeGreaterThanOrEqual(90);
    expect(report.score.riskLevel).toBe('Critical Risk');
  });

  it('mismatch alone and danger alone still score high', () => {
    expect(claimProofRiskFloor(analyseClaimVsProof('SBI alert, verify at https://sbi-verify.xyz'))).toBe(60);
    expect(claimProofRiskFloor(analyseClaimVsProof('Please share the OTP with our officer today.'))).toBe(65);
    expect(claimProofRiskFloor(analyseClaimVsProof('Team lunch moved to 1 pm tomorrow.'))).toBe(0);
  });

  it('UNVERIFIABLE proof floors at 45, below mismatch, and never combines into 90', () => {
    expect(claimProofRiskFloor(analyseClaimVsProof('SBI: statement ready https://bit.ly/3xAbC'))).toBe(45);
    expect(claimProofRiskFloor(analyseClaimVsProof('SBI alert: share the OTP with our officer, details https://bit.ly/abc123'))).toBe(65);
    const report = assembleReport('SBI: Rs 5,000 credited to your account. View statement at https://bit.ly/3xAbC');
    expect(report.claimProof?.proofState).toBe('UNVERIFIABLE');
    expect(report.score.riskScore).toBe(45);
    expect(report.indicators.some((i) => i.title === 'Link destination unverifiable')).toBe(true);
  });
});

describe('photo headline is never fully credible', () => {
  it('caps credibility and floors risk for a matched screenshot brand', () => {
    const report = assembleReport('HDFCBANK: statement ready at https://hdfcbank.com/statements', { inputMode: 'image' });
    expect(report.claimProof?.verdict).toBe('No red flag found');
    expect(report.score.riskScore).toBeGreaterThanOrEqual(25);
    expect(report.score.credibilityScore).toBeLessThanOrEqual(75);
    expect(report.score.summary).not.toMatch(/low risk/i);
    expect(report.assessment).toBe('Unable to verify important claims');
  });

  it('a decoy official link plus a fake link still scores as mismatch', () => {
    const report = assembleReport('SBI: info at https://sbi.co.in and verify at https://sbi-verify.xyz, share your OTP', {});
    expect(report.score.riskScore).toBeGreaterThanOrEqual(90);
    expect(report.claimProof?.nonOfficialDomains).toEqual(['sbi-verify.xyz']);
  });
});
