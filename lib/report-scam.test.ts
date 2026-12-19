import { describe, expect, it } from 'vitest';
import { assembleReport } from './analysis/report';
import { buildScamExample, mergeScamExamples, parseScamExamples, CYBERCRIME_URL } from './report-scam';

describe('report scam example', () => {
  it('snapshots claim, proof and danger evidence from a report', () => {
    const report = assembleReport(
      'SBI Alert: share the OTP and verify at https://sbi-kyc-verify.example',
      { inputMode: 'image' },
    );
    const example = buildScamExample(report, '2026-12-20T00:00:00.000Z');
    expect(example.source).toBe('photo');
    expect(example.verdict).toBe('High risk');
    expect(example.mismatchedBrands).toContain('State Bank of India (SBI)');
    expect(example.proofDomain).toBe('sbi-kyc-verify.example');
    expect(example.dangerActions).toContain('Share OTP / PIN / CVV');
    expect(CYBERCRIME_URL).toBe('https://cybercrime.gov.in/');
  });

  it('dedupes by report id, newest first, and survives bad storage', () => {
    const report = assembleReport('Team lunch moved to 1 pm tomorrow, see you there.', {});
    const first = buildScamExample(report, '2026-12-20T00:00:00.000Z');
    const again = buildScamExample(report, '2026-12-20T01:00:00.000Z');
    const merged = mergeScamExamples([first], again);
    expect(merged).toHaveLength(1);
    expect(merged[0].savedAt).toBe('2026-12-20T01:00:00.000Z');
    expect(parseScamExamples('not json')).toEqual([]);
    expect(parseScamExamples(JSON.stringify(merged))).toHaveLength(1);
  });
});
