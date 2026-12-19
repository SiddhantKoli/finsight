import { describe, expect, it } from 'vitest';
import { analyseClaimVsProof, extractUrls, registrableDomain } from './claim-proof';

describe('claim vs proof', () => {
  it('flags an SBI claim whose link goes to a random domain', () => {
    const result = analyseClaimVsProof('SBI alert: your account will be blocked. Verify now at https://sbi-verify.xyz/login');
    expect(result.mismatchedBrands).toContain('State Bank of India (SBI)');
    expect(result.submittedDomains).toContain('sbi-verify.xyz');
    expect(result.verdict).toBe('Suspicious');
  });

  it('matches an official subdomain and never says safe', () => {
    const result = analyseClaimVsProof('SBI notice is on https://retail.onlinesbi.sbi/home');
    expect(result.matchedBrands).toContain('State Bank of India (SBI)');
    expect(result.verdict).toBe('No red flag found');
    expect(result.explanation).not.toMatch(/\bsafe\b/i);
  });

  it('uses the final redirect domain as proof', () => {
    const result = analyseClaimVsProof('HDFC Bank refund pending, open the link', {
      sourceUrl: 'https://bit.ly/refund',
      finalUrl: 'https://hdfc-refund.top/pay',
      redirectChain: ['https://bit.ly/refund', 'https://hdfc-refund.top/pay'],
    });
    expect(result.finalDomain).toBe('hdfc-refund.top');
    expect(result.finalDomainChecked).toBe(true);
    expect(result.mismatchedBrands).toContain('HDFC Bank');
  });

  it('detects OTP, UPI collect, APK and screen-share danger actions', () => {
    const result = analyseClaimVsProof(
      'Share the OTP, approve the UPI collect request, download the app from the link below: https://x.example/app.apk and install AnyDesk for screen share help.',
    );
    expect(result.dangerActions.map((d) => d.action)).toEqual(
      expect.arrayContaining([
        'Share OTP / PIN / CVV',
        'Approve a UPI collect / payment request',
        'Install an APK / app from a link',
        'Screen-share / remote access',
      ]),
    );
    expect(result.verdict).toBe('High risk');
  });

  it('mismatch plus a danger action is high risk', () => {
    const result = analyseClaimVsProof('Income Tax refund: enter your PIN at https://tax-refund.click/claim');
    expect(result.verdict).toBe('High risk');
  });

  it('plain text with no claim or link finds no red flag, without claiming safety', () => {
    const result = analyseClaimVsProof('Team lunch moved to 1 pm tomorrow.');
    expect(result.verdict).toBe('No red flag found');
    expect(result.claimedBrands).toEqual([]);
  });

  it('extracts bare domains and normalises registrable domains', () => {
    expect(extractUrls('see sbi.co.in/alerts now')).toContain('https://sbi.co.in/alerts');
    expect(registrableDomain('retail.onlinesbi.sbi')).toBe('onlinesbi.sbi');
    expect(registrableDomain('www.hdfcbank.com')).toBe('hdfcbank.com');
    expect(registrableDomain('login.sebi.gov.in')).toBe('sebi.gov.in');
  });

  it('does not flag genuine never-share-OTP warnings as danger actions', () => {
    const warning = analyseClaimVsProof(
      'SBI: Your OTP is 482913. Never share your OTP with anyone. SBI will never ask for it. Details: https://sbi.co.in/alerts',
    );
    expect(warning.dangerActions).toEqual([]);
    expect(warning.verdict).toBe('No red flag found');

    const scam = analyseClaimVsProof('Do not ignore this. Share your OTP now to stop the block.');
    expect(scam.dangerActions.map((d) => d.action)).toContain('Share OTP / PIN / CVV');
  });
});

describe('photo / screenshot brand check (OCR text)', () => {
  it('reads a mangled SBI wordmark and flags mismatch + OTP danger', () => {
    const result = analyseClaimVsProof('5 B I  Alert: share the 0TP now, verify at https://sbi-kyc-verify.example', { source: 'photo' });
    expect(result.source).toBe('photo');
    expect(result.photoBrand?.detectedBrands.map((b) => b.name)).toContain('State Bank of India (SBI)');
    expect(result.mismatchedBrands).toContain('State Bank of India (SBI)');
    expect(result.dangerActions.map((d) => d.action)).toContain('Share OTP / PIN / CVV');
    expect(result.verdict).toBe('High risk');
    expect(result.explanation).toMatch(/screenshot brand\/logo text claims/i);
  });

  it('matches HDFCBANK wordmark to official domain without calling it safe', () => {
    const result = analyseClaimVsProof('HDFCBANK: statement ready at https://hdfcbank.com/statements', { source: 'photo' });
    expect(result.photoBrand?.detectedBrands[0]?.matchedText).toMatch(/HDFC/i);
    expect(result.matchedBrands).toContain('HDFC Bank');
    expect(result.verdict).toBe('No red flag found');
    expect(result.photoBrand?.note).toMatch(/not logo image recognition/i);
  });

  it('brand in screenshot with no link is not flagged on brand alone', () => {
    const result = analyseClaimVsProof('Paytm wallet balance updated successfully today', { source: 'photo' });
    expect(result.photoBrand?.detectedBrands.map((b) => b.name)).toContain('Paytm');
    expect(result.mismatchedBrands).toEqual([]);
    expect(result.verdict).toBe('No red flag found');
  });

  it('text checks carry no photoBrand block', () => {
    expect(analyseClaimVsProof('SBI alert https://sbi-verify.xyz').photoBrand).toBeUndefined();
  });
});
