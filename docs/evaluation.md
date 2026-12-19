# Claim-vs-Proof Evaluation

Date: 20 December 2026. Code: `lib/analysis/evaluation-dataset.ts`,
run with `npx vitest run lib/analysis/evaluation.test.ts`.

## Setup

48 hand-written synthetic messages: 24 scams modelled on common Indian
WhatsApp/SMS patterns and 24 safe hard negatives (genuine-style bank and
government messages, "never share your OTP" warnings, official-domain
links, money-received notices). No real user messages are included.

Three modes of the same deterministic check are compared (ablation):

- **message-only**: flag only if a danger action is requested
  (share OTP/PIN/CVV, approve UPI collect, install APK, screen-share).
- **link-only**: flag only if the claimed brand's official domain does
  not match the link domain.
- **claim-vs-proof**: flag if either signal fires (the shipped verdict).

The Gemini model (default `gemini-2.5-flash-lite`) is not part of this
evaluation; no live Gemini calls were made for these numbers.

## Results

| Mode | TP | FP | TN | FN | Accuracy | Precision | Recall | F1 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| message-only | 14 | 1 | 23 | 10 | 77.1% | 93.3% | 58.3% | 71.8% |
| link-only | 14 | 2 | 22 | 10 | 75.0% | 87.5% | 58.3% | 70.0% |
| claim-vs-proof | 20 | 3 | 21 | 4 | 85.4% | 87.0% | 83.3% | 85.1% |

Combining both signals raises recall from 58.3% to 83.3% because
mismatch-only scams (fake domain, no danger request) and danger-only
scams (OTP/UPI/APK request, no claimed brand) are each invisible to
one of the single-signal modes.

## Errors, honestly

- **False negatives (4):** investment/job/crypto/loan scams with no
  claimed registry brand, no link mismatch and no danger action
  (for example "guaranteed 30% monthly returns"). The claim-vs-proof
  check cannot see these; the app's regulatory wording score and
  Gemini analysis are the layers meant to catch them.
- **False positives (3):** genuine sub-brand domains missing from the
  registry (`sbicard.com`, `hdfcsec.com`) look like mismatches, and
  "enter the OTP in your banking app" matches the danger pattern.
  Growing the official-domain registry is the direct fix for the
  first two.

## Limits

The set is small and written by the same author as the rules, so these
numbers are an internal sanity check, not field accuracy. A paper-grade
evaluation needs a larger set of real, consented messages labelled by
someone other than the rule author, plus a separate false-alarm rate on
genuine bank/government traffic.
