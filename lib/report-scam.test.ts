import { describe, expect, it } from 'vitest';
import { assembleReport } from './analysis/report';
import {
  buildScamExample,
  isScamExampleSaved,
  mergeScamExampleLists,
  mergeScamExamples,
  parseScamExamples,
  removeScamExample,
  scamExampleContentHash,
  CYBERCRIME_URL,
  MAX_SAVED_EXAMPLES,
} from './report-scam';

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

describe('report save hardening', () => {
  it('dedupes by message content, not report id', () => {
    const text = 'SBI Alert: share the OTP and verify at https://sbi-kyc-verify.example';
    const first = buildScamExample(assembleReport(text, {}), '2026-12-20T00:00:00.000Z');
    const second = buildScamExample(assembleReport(text, {}), '2026-12-20T01:00:00.000Z');
    expect(first.reportId).not.toBe(second.reportId);
    expect(first.contentHash).toBe(second.contentHash);
    expect(mergeScamExamples([first], second)).toHaveLength(1);
    expect(scamExampleContentHash('  Share   OTP ', 'text')).toBe(scamExampleContentHash('share otp', 'text'));
  });

  it('merges lists from two tabs without losing either side, newest copy wins', () => {
    const a = buildScamExample(assembleReport('SBI scam one, share OTP at https://a.example', {}), '2026-12-20T00:00:00.000Z');
    const b = buildScamExample(assembleReport('HDFC scam two, share OTP at https://b.example', {}), '2026-12-20T01:00:00.000Z');
    const aNewer = { ...a, savedAt: '2026-12-20T02:00:00.000Z' };
    const merged = mergeScamExampleLists([a, b], [aNewer]);
    expect(merged).toHaveLength(2);
    expect(merged[0].savedAt).toBe('2026-12-20T02:00:00.000Z');
    expect(isScamExampleSaved(merged, a)).toBe(true);
    expect(removeScamExample(merged, a.contentHash)).toHaveLength(1);
  });

  it('parses stored examples defensively: shape, cap and text length', () => {
    const good = buildScamExample(assembleReport('SBI scam, share OTP at https://a.example', {}));
    const many = Array.from({ length: MAX_SAVED_EXAMPLES + 20 }, (_, i) => ({
      ...good,
      reportId: `r${i}`,
      contentHash: `hash${i}`,
      extractedText: `message ${i} ${'x'.repeat(20000)}`,
    }));
    const parsed = parseScamExamples(JSON.stringify([...many, { reportId: 42 }, 'junk', null, { ...good, riskScore: 'high' }]));
    expect(parsed).toHaveLength(MAX_SAVED_EXAMPLES);
    expect(parsed.every((e) => e.extractedText.length <= 8000)).toBe(true);
    expect(parseScamExamples('x'.repeat(3_000_000))).toEqual([]);
    expect(parseScamExamples(JSON.stringify({ not: 'an array' }))).toEqual([]);
    // Entries saved before contentHash existed get one computed.
    const legacy = Object.fromEntries(Object.entries(good).filter(([key]) => key !== 'contentHash'));
    expect(parseScamExamples(JSON.stringify([legacy]))[0].contentHash).toBe(good.contentHash);
  });
});
