/**
 * Evaluate claim-vs-proof on a downloaded public dataset (JSONL).
 *
 * The dataset itself is NOT committed to this repo. Download it from its
 * source (see docs/evaluation.md for links and licences), then run:
 *
 *   npx vite-node --config vitest.config.ts scripts/evaluate-external.ts <name>=<path.jsonl> [...]
 *
 * Supported row shapes:
 *   - Kavach (rajehsravi332/kavach-india-scam-sms): prompt contains
 *     "Message: ..." and completion is JSON with a `verdict`
 *     (scam | safe | spam; spam rows are excluded from binary scoring).
 *   - Ushaar (Kalv/ushaar-sms-scam): prompt is "<msg>...</msg>" and the
 *     row has a `verdict` field (scam | safe).
 *
 * Modes match docs/evaluation.md: message-only = danger action present,
 * link-only = claimed-brand domain mismatch, claim-vs-proof = either.
 * Two extra rows score the full local system (no Gemini): wording-only
 * is the regulatory wording score alone, full-local adds the
 * claim-vs-proof risk floor; both flag at risk score >= 45 (High Risk).
 */
import { readFileSync } from 'node:fs';
import { analyseClaimVsProof, extractUrls } from '../lib/analysis/claim-proof';
import { extractClaimsLocally } from '../lib/analysis/claims';
import { claimProofRiskFloor } from '../lib/analysis/report';
import { calculateScoreAndViolations } from '../lib/analysis/scoring';
import { runAblation, type EvalCase } from '../lib/analysis/evaluation-dataset';

interface LoadedSet {
  name: string;
  cases: EvalCase[];
  excludedSpam: number;
  totalRows: number;
}

function messageOf(row: Record<string, unknown>): string {
  const prompt = String(row.prompt ?? '');
  const marker = 'Message: ';
  if (prompt.includes(marker)) return prompt.split(marker).slice(1).join(marker);
  // Ushaar rows wrap the message in <msg>...</msg> and may append a
  // <link>domain=...; lookalike=...</link> metadata trailer. That trailer
  // is dataset annotation, not part of the message a user received.
  const wrapped = prompt.match(/<msg>([\s\S]*?)<\/msg>/);
  return wrapped ? wrapped[1] : prompt;
}

function verdictOf(row: Record<string, unknown>): string {
  if (typeof row.verdict === 'string') return row.verdict;
  try {
    return String(JSON.parse(String(row.completion ?? '{}')).verdict ?? '');
  } catch {
    return '';
  }
}

function loadSet(name: string, path: string): LoadedSet {
  const rows = readFileSync(path, 'utf8')
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line) as Record<string, unknown>);
  const cases: EvalCase[] = [];
  let excludedSpam = 0;
  rows.forEach((row, index) => {
    const verdict = verdictOf(row);
    if (verdict === 'spam') {
      excludedSpam += 1;
      return;
    }
    if (verdict !== 'scam' && verdict !== 'safe') return;
    cases.push({
      id: `${name}-${index}`,
      label: verdict,
      category: String(row.source ?? row.category ?? ''),
      text: messageOf(row),
    });
  });
  return { name, cases, excludedSpam, totalRows: rows.length };
}

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function report(set: LoadedSet): void {
  const scams = set.cases.filter((c) => c.label === 'scam').length;
  const safe = set.cases.length - scams;
  console.log(
    `\n## ${set.name}: ${set.totalRows} rows, scored ${set.cases.length} ` +
      `(${scams} scam / ${safe} safe), excluded ${set.excludedSpam} spam`,
  );
  console.log('| Mode | TP | FP | TN | FN | Accuracy | Precision | Recall | F1 |');
  console.log('| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
  for (const r of runAblation(set.cases)) {
    console.log(
      `| ${r.mode} | ${r.truePositives} | ${r.falsePositives} | ${r.trueNegatives} | ` +
        `${r.falseNegatives} | ${pct(r.accuracy)} | ${pct(r.precision)} | ${pct(r.recall)} | ${pct(r.f1)} |`,
    );
  }
  // Full local system (no Gemini): regulatory wording score, with and
  // without the claim-vs-proof floor, flagged at High Risk (>= 45).
  for (const mode of ['wording-only', 'full-local'] as const) {
    let tp = 0, fp = 0, tn = 0, fn = 0;
    for (const c of set.cases) {
      const wording = calculateScoreAndViolations(c.text, extractClaimsLocally(c.text), []).score.riskScore;
      const score = mode === 'full-local'
        ? Math.max(wording, claimProofRiskFloor(analyseClaimVsProof(c.text)))
        : wording;
      const flagged = score >= 45;
      if (flagged && c.label === 'scam') tp++;
      else if (flagged) fp++;
      else if (c.label === 'safe') tn++;
      else fn++;
    }
    const precision = tp + fp === 0 ? 0 : tp / (tp + fp);
    const recall = tp + fn === 0 ? 0 : tp / (tp + fn);
    const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
    console.log(
      `| ${mode} | ${tp} | ${fp} | ${tn} | ${fn} | ${pct((tp + tn) / set.cases.length)} | ` +
        `${pct(precision)} | ${pct(recall)} | ${pct(f1)} |`,
    );
  }

  // Slices: where can each signal even fire?
  const withLink = set.cases.filter((c) => extractUrls(c.text).length > 0);
  const masked = set.cases.filter((c) => c.text.includes('[URL]') || c.text.includes('<URL>'));
  const withBrand = set.cases.filter((c) => analyseClaimVsProof(c.text).claimedBrands.length > 0);
  console.log(
    `slices: real link domain present ${withLink.length}, masked [URL] ${masked.length}, ` +
      `registry brand claimed ${withBrand.length}`,
  );
  for (const [label, slice] of [
    ['with real link', withLink],
    ['registry brand claimed', withBrand],
  ] as const) {
    if (slice.length === 0) continue;
    const combined = runAblation(slice).find((r) => r.mode === 'claim-vs-proof');
    if (combined) {
      console.log(
        `  claim-vs-proof on ${label} (${slice.length}): accuracy ${pct(combined.accuracy)}, ` +
          `recall ${pct(combined.recall)}, FP ${combined.falsePositives}`,
      );
    }
  }

  // Error shape, without printing whole messages.
  let fnNoSignal = 0;
  let fnMaskedLink = 0;
  const fpSamples: string[] = [];
  for (const c of set.cases) {
    const result = analyseClaimVsProof(c.text);
    const flagged = result.verdict !== 'No red flag found';
    if (c.label === 'scam' && !flagged) {
      fnNoSignal += 1;
      if (c.text.includes('[URL]') || c.text.includes('<URL>')) fnMaskedLink += 1;
    }
    if (c.label === 'safe' && flagged && fpSamples.length < 5) {
      fpSamples.push(
        `FP (${result.dangerActions.map((d) => d.action).join(', ') || 'mismatch'}): ` +
          c.text.replace(/\d{4,}/g, '<num>').slice(0, 140),
      );
    }
  }
  console.log(`missed scams: ${fnNoSignal}, of which link was masked in dataset: ${fnMaskedLink}`);
  fpSamples.forEach((sample) => console.log(sample));
}

const args = process.argv.slice(2);
if (args.length === 0) {
  console.error('Usage: npx vite-node scripts/evaluate-external.ts <name>=<path.jsonl> [...]');
  process.exit(1);
}
for (const arg of args) {
  const eq = arg.indexOf('=');
  report(loadSet(arg.slice(0, eq), arg.slice(eq + 1)));
}
