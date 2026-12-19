import { describe, expect, it } from 'vitest';
import { detectFlags } from './flags';

describe('risk indicator detection', () => {
  it('finds return, urgency, and personal payment language', () => {
    const flags = detectFlags('Guaranteed 30% monthly returns. Only today, send money to my personal UPI ID.');
    expect(flags.map((flag) => flag.title)).toEqual(expect.arrayContaining(['Guaranteed returns', 'Unusually high return claim', 'Pressure to act quickly', 'Personal payment request']));
    expect(flags.every((flag) => flag.why.label === 'Analysis')).toBe(true);
  });
  it('does not flag a neutral disclosure as a promise', () => {
    expect(detectFlags('Stocks can fall in value. Read the risk disclosure before deciding.')).toEqual([]);
  });
});

describe('flag false positives', () => {
  it('does not flag FD fixed interest or an awareness quote with a matched official link', () => {
    expect(detectFlags('HDFC Bank FD: fixed returns of 7% a year on a fixed deposit.').map((f) => f.title)).not.toContain('Guaranteed returns');
    const awareness = detectFlags(
      'SEBI awareness: scammers say "guaranteed returns, send money to my personal UPI ID, limited slots". Verify at https://sebi.gov.in',
    );
    expect(awareness.map((f) => f.title)).not.toEqual(
      expect.arrayContaining(['Guaranteed returns', 'Personal payment request', 'Pressure to act quickly']),
    );
  });
});
