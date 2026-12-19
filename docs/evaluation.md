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
| message-only | 14 | 0 | 24 | 10 | 79.2% | 100.0% | 58.3% | 73.7% |
| link-only | 14 | 0 | 24 | 10 | 79.2% | 100.0% | 58.3% | 73.7% |
| claim-vs-proof | 20 | 0 | 24 | 4 | 91.7% | 100.0% | 83.3% | 90.9% |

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
- **False positives (0):** earlier false positives were fixed in stages:
  genuine sub-brand domains (`sbicard.com`, `hdfcsec.com`, and later
  `sbilife.co.in`, `hdfclife.com`, `kotaksecurities.com`,
  `iciciprulife.com`, `paytmbank.com`, `wa.me`) joined the official
  registry, and "enter the OTP in your banking app" is no longer a
  danger action when it is not on a mismatched link. Combined accuracy
  rose from 85.4% to 89.6% to 91.7% on this same set. A separate
  regression suite (`lib/analysis/claim-proof.test.ts`) covers phantom
  official domains inside fake links, official decoy links, negation
  bypasses ("do not delay, share OTP"), primary-claim selection and
  fuzzy OCR brands; those cases are not part of the 48 above.

## Limits

The set is small and written by the same author as the rules, so these
numbers are an internal sanity check, not field accuracy. A paper-grade
evaluation needs a larger set of real, consented messages labelled by
someone other than the rule author, plus a separate false-alarm rate on
genuine bank/government traffic.
