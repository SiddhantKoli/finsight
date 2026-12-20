import { describe, expect, it } from 'vitest';
import { evaluationCases, runAblation } from './evaluation-dataset';

describe('claim-vs-proof evaluation set', () => {
  it('has balanced scam and safe hard-negative cases', () => {
    expect(evaluationCases.filter((c) => c.label === 'scam')).toHaveLength(72);
    expect(evaluationCases.filter((c) => c.label === 'safe')).toHaveLength(72);
  });

  it('claim-vs-proof beats message-only and link-only ablations', () => {
    const results = runAblation();
    const byMode = Object.fromEntries(results.map((r) => [r.mode, r]));
    // Printed so the numbers can be copied into docs/paper from a test run.
    console.table(
      results.map((r) => ({
        mode: r.mode,
        TP: r.truePositives,
        FP: r.falsePositives,
        TN: r.trueNegatives,
        FN: r.falseNegatives,
        accuracy: `${(r.accuracy * 100).toFixed(1)}%`,
        precision: `${(r.precision * 100).toFixed(1)}%`,
        recall: `${(r.recall * 100).toFixed(1)}%`,
        F1: `${(r.f1 * 100).toFixed(1)}%`,
      })),
    );
    expect(byMode['claim-vs-proof'].accuracy).toBeGreaterThan(byMode['message-only'].accuracy);
    expect(byMode['claim-vs-proof'].accuracy).toBeGreaterThan(byMode['link-only'].accuracy);
    expect(byMode['claim-vs-proof'].recall).toBeGreaterThan(byMode['message-only'].recall);
    expect(byMode['claim-vs-proof'].recall).toBeGreaterThan(byMode['link-only'].recall);
  });
});
