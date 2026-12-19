import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');

describe('report UI CSS', () => {
  it('mismatch red beats the claim-proof card text colour on specificity', () => {
    expect(css).toContain('.claim-proof-card li.claim-proof-mismatch { color: var(--red);');
  });

  it('interactive report controls have at least 44px tap targets', () => {
    for (const selector of [
      '.report-scam-save',
      '.report-scam-export',
      '.report-scam-actions a',
      '.rail-list li button',
      '.analysis-track-nav a',
      '.analysis-signal-detail > button',
    ]) {
      const rule = css.split('\n').find((line) => line.startsWith(`${selector} {`));
      expect(rule, selector).toContain('min-height: 44px');
    }
  });
});
