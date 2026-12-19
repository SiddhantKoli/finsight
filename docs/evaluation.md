# Claim-vs-Proof Evaluation

Date: 20 December 2026. Code: `lib/analysis/evaluation-dataset.ts`,
run with `npx vitest run lib/analysis/evaluation.test.ts`.

## Setup

64 hand-written synthetic messages: 32 scams modelled on common Indian
WhatsApp/SMS patterns and 32 safe hard negatives (genuine-style bank and
government messages, "never share your OTP" warnings, official-domain
links, money-received notices). No real user messages are included.

Three modes of the same deterministic check are compared (ablation):

- **message-only**: flag only if a danger action is requested
  (share OTP/PIN/CVV, approve UPI collect, install APK, screen-share,
  advance fee, digital-arrest secrecy, safe-account transfer, sharing
  Aadhaar/PAN documents, call-forwarding codes, gift-card payment).
- **link-only**: flag only if the claimed brand's official domain does
  not match the link domain.
- **claim-vs-proof**: flag if either signal fires (the shipped verdict).

The Gemini model (default `gemini-2.5-flash-lite`) is not part of this
evaluation; no live Gemini calls were made for these numbers.

## Results

| Mode | TP | FP | TN | FN | Accuracy | Precision | Recall | F1 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| message-only | 21 | 0 | 32 | 11 | 82.8% | 100.0% | 65.6% | 79.2% |
| link-only | 18 | 0 | 32 | 14 | 78.1% | 100.0% | 56.3% | 72.0% |
| claim-vs-proof | 29 | 0 | 32 | 3 | 95.3% | 100.0% | 90.6% | 95.1% |

Combining both signals raises recall from 65.6% to 90.6% because
mismatch-only scams (fake domain, no danger request) and danger-only
scams (OTP/UPI/APK request, no claimed brand) are each invisible to
one of the single-signal modes.

## Errors, honestly

- **False negatives (3):** investment/job/crypto scams with no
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
  fuzzy OCR brands; those cases are not part of the 64 above.

## External public datasets (20 December 2026)

The same three modes were run on three larger public test sets. The
datasets are **not** committed to this repo; download them from the
source and reproduce with:

```bash
npx vite-node scripts/evaluate-external.ts \
  kavach-test-real=test_real.jsonl \
  ushaar-real-test=real_test.jsonl \
  ushaar-indic-external=indic_external.jsonl
```

Sources, both CC BY 4.0 (attribution: dataset authors as named;
upstream real messages via `rasheq/scam-shield-sms`, gathering
Agarwal et al., ACM IMC 2025; Mishra & Soni, Mendeley Data 2022,
doi:10.17632/f45bkkt8pr.1; Nahapetyan et al., IEEE S&P 2024):

- **Kavach India Scam SMS**, `test_real.jsonl` (1,000 rows: 500 scam /
  400 safe / 100 spam; spam excluded from binary scoring, 900 scored):
  https://huggingface.co/datasets/rajehsravi332/kavach-india-scam-sms
- **Ushaar SMS scam**, `real_test.jsonl` (1,437 rows: 948 scam /
  489 safe) and `indic_external.jsonl` (1,193 rows: 601 scam / 592
  safe; third-party synthetic-audited Indian messages in English,
  Hindi, Hinglish and Tanglish, **not** real traffic):
  https://huggingface.co/datasets/Kalv/ushaar-sms-scam

Kavach and Ushaar real sets share the same upstream sources and
overlap heavily (513 exact messages in common), so they are two views
of one corpus, not independent evidence.

### Results

Kavach `test_real` (900 scored; majority-class baseline 55.6%):

| Mode | TP | FP | TN | FN | Accuracy | Precision | Recall | F1 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| message-only | 2 | 0 | 400 | 498 | 44.7% | 100.0% | 0.4% | 0.8% |
| link-only | 1 | 0 | 400 | 499 | 44.6% | 100.0% | 0.2% | 0.4% |
| claim-vs-proof | 3 | 0 | 400 | 497 | 44.8% | 100.0% | 0.6% | 1.2% |

Ushaar `real_test` (1,437 scored; majority-class baseline 66.0%):

| Mode | TP | FP | TN | FN | Accuracy | Precision | Recall | F1 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| message-only | 3 | 0 | 489 | 945 | 34.2% | 100.0% | 0.3% | 0.6% |
| link-only | 2 | 0 | 489 | 946 | 34.2% | 100.0% | 0.2% | 0.4% |
| claim-vs-proof | 5 | 0 | 489 | 943 | 34.4% | 100.0% | 0.5% | 1.0% |

Ushaar `indic_external` (1,193 scored, synthetic Indian;
majority-class baseline 50.4%):

| Mode | TP | FP | TN | FN | Accuracy | Precision | Recall | F1 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| message-only | 27 | 3 | 589 | 574 | 51.6% | 90.0% | 4.5% | 8.6% |
| link-only | 75 | 2 | 590 | 526 | 55.7% | 97.4% | 12.5% | 22.1% |
| claim-vs-proof | 98 | 5 | 587 | 503 | 57.4% | 95.1% | 16.3% | 27.8% |

On the Indic slice where a registry brand is claimed (434 messages),
claim-vs-proof reaches 71.4% accuracy and 41.5% recall with 4 false
positives. On the real sets only 37/900 (Kavach) and 85/1,437
(Ushaar) messages still contain a real link domain at all.

### What this actually shows

Claim-vs-proof is a **high-precision, low-recall layer**, not a
standalone scam detector. On both real sets it never false-alarmed
(0 FP in 889 safe messages) but caught under 1% of scams, below the
majority-class baseline on accuracy. Three structural reasons:

1. **Links are masked in the data.** 198/900 Kavach and 371/1,437
   Ushaar messages have the URL replaced by `[URL]`/`<URL>`, and only
   37 and 85 messages keep a real domain. The proof half of
   claim-vs-proof cannot fire without a domain; 192 of 497 missed
   Kavach scams and 365 of 943 missed Ushaar scams had masked links.
2. **Brands are mostly outside the registry.** The then-23-brand registry
   is Indian banks/government/marketplaces; the real corpus is global
   smishing (NHS, DHL, Apple, US banks). Only 125/900 and 143/1,437
   messages claim a registry brand.
3. **Danger actions are Indian-specific.** Share OTP/PIN/CVV, approve
   UPI collect, install APK and screen-share rarely appear verbatim
   in global smishing, which mostly asks the victim to click.

Where the signals exist (Indic synthetic set, real domains, Indian
brands), combining them beats either alone: recall 16.3% vs 4.5%
message-only and 12.5% link-only, at 95.1% precision. The honest
paper claim is therefore the **precision/floor property** — when
claim-vs-proof fires it is almost always right, and it sets a risk
floor the AI score cannot undercut — not overall detection accuracy.
The regulatory wording score and Gemini layer carry recall.

Errors found and fixed during this run: "confirm the time to collect
the cheque" no longer triggers the UPI-collect rule (bare "collect"
is not enough), and genuine domains `onlinesbi.com` (legacy SBI
net-banking) and `amazon.jobs` joined the registry. Remaining Indic
false positives (5) are delivery-OTP sharing in Tanglish, a merchant
domain (Amazon) treated as proof against an SBI claim, and an IP
address in a genuine alert treated as a proof domain.

## Limits

The 64-message set is small and written by the same author as the
rules, so those numbers are an internal sanity check, not field
accuracy. The external real sets fix the size problem but mask URLs,
skew global, and their safe messages are mostly personal texts, not
genuine bank/government traffic — so the 0 false positives there is
not a field false-alarm rate. A paper-grade evaluation still needs
real Indian messages with unmasked links, labelled by someone other
than the rule author, plus a false-alarm rate on genuine
bank/government traffic.

## Overnight loop additions (20 December 2026, later)

- Official registry expanded 23 → 84 brands: all major public/private
  banks (with RBI-mandated `.bank.in` domains alongside legacy ones),
  brokers, government scheme portals (DigiLocker, PM-KISAN, Ayushman
  Bharat, GST, MCA, Passport Seva, Parivahan, ECI, TRAI), couriers,
  commerce and travel brands. `bank.in`/`fin.in`/`insurance.in` are
  treated as second-level suffixes so one bank's `.bank.in` domain can
  never "match" another bank's claim.
- Six new danger actions (advance fee, digital-arrest secrecy,
  safe-account transfer, identity-document sharing, call-forwarding
  codes, gift-card payment), each with negation/awareness handling.
- Internal set grown 48 → 64 messages (32 scam / 32 safe); the loan
  advance-fee case that was previously a false negative is now caught.
  External-set numbers above predate this expansion and should be
  re-run before quoting them against the 84-brand registry.
