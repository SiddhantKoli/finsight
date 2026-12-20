# Claim-vs-Proof Evaluation

Date: 20 December 2026. Code: `lib/analysis/evaluation-dataset.ts`,
run with `npx vitest run lib/analysis/evaluation.test.ts`.

## Setup

144 hand-written synthetic messages: 72 scams modelled on common Indian
WhatsApp/SMS patterns and 72 safe hard negatives (genuine-style bank and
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
| message-only | 47 | 0 | 72 | 25 | 82.6% | 100.0% | 65.3% | 79.0% |
| link-only | 44 | 0 | 72 | 28 | 80.6% | 100.0% | 61.1% | 75.9% |
| claim-vs-proof | 69 | 0 | 72 | 3 | 97.9% | 100.0% | 95.8% | 97.9% |

Combining both signals raises recall from 65.3% to 95.8% because
mismatch-only scams (fake domain, no danger request) and danger-only
scams (OTP/UPI/APK request, no claimed brand) are each invisible to
one of the single-signal modes.

## Errors, honestly

- **False negatives (3):** investment/job scams with no claimed
  registry brand, no link mismatch and no danger action (for example
  "guaranteed 30% monthly returns"). The claim-vs-proof check cannot
  see these; the app's regulatory wording score and Gemini analysis
  are the layers meant to catch them. (The crypto-doubling case that
  used to be a third false negative is now caught by the
  crypto-payment danger rule.)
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
npx vite-node --config vitest.config.ts scripts/evaluate-external.ts \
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
| link-only | 4 | 0 | 400 | 496 | 44.9% | 100.0% | 0.8% | 1.6% |
| claim-vs-proof | 6 | 0 | 400 | 494 | 45.1% | 100.0% | 1.2% | 2.4% |
| wording-only | 0 | 0 | 400 | 500 | 44.4% | 0.0% | 0.0% | 0.0% |
| full-local | 6 | 0 | 400 | 494 | 45.1% | 100.0% | 1.2% | 2.4% |

Ushaar `real_test` (1,437 scored; majority-class baseline 66.0%):

| Mode | TP | FP | TN | FN | Accuracy | Precision | Recall | F1 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| message-only | 3 | 0 | 489 | 945 | 34.2% | 100.0% | 0.3% | 0.6% |
| link-only | 8 | 0 | 489 | 940 | 34.6% | 100.0% | 0.8% | 1.7% |
| claim-vs-proof | 11 | 0 | 489 | 937 | 34.8% | 100.0% | 1.2% | 2.3% |
| wording-only | 0 | 0 | 489 | 948 | 34.0% | 0.0% | 0.0% | 0.0% |
| full-local | 11 | 0 | 489 | 937 | 34.8% | 100.0% | 1.2% | 2.3% |

Ushaar `indic_external` (1,193 scored, synthetic Indian;
majority-class baseline 50.4%):

| Mode | TP | FP | TN | FN | Accuracy | Precision | Recall | F1 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| message-only | 33 | 0 | 592 | 568 | 52.4% | 100.0% | 5.5% | 10.4% |
| link-only | 98 | 3 | 589 | 503 | 57.6% | 97.0% | 16.3% | 27.9% |
| claim-vs-proof | 126 | 3 | 589 | 475 | 59.9% | 97.7% | 21.0% | 34.5% |
| wording-only | 0 | 0 | 592 | 601 | 49.6% | 0.0% | 0.0% | 0.0% |
| full-local | 126 | 3 | 589 | 475 | 59.9% | 97.7% | 21.0% | 34.5% |

On the Indic slice where a registry brand is claimed (558 messages),
claim-vs-proof reaches 76.0% accuracy and 46.3% recall with 3 false
positives. On the real sets only 37/900 (Kavach) and 85/1,437
(Ushaar) messages still contain a real link domain at all.

The wording-only / full-local rows are the full local system without
Gemini, flagged at High Risk (score >= 45): wording-only is the
regulatory wording score alone, full-local adds the claim-vs-proof
risk floor. On these SMS sets the wording score never reaches 45
(maximum observed 25; it is built for investment posts, not SMS), so
full-local equals claim-vs-proof exactly — the floor, not the wording
layer, is what carries SMS detection. That is a limit of the current
wording layer, reported as measured.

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
2. **Brands are mostly outside the registry.** Even at 110 brands
   (Indian banks/government/marketplaces plus global smishing targets
   such as Google, Microsoft, Apple, Netflix, DHL, FedEx), only
   183/900 and 228/1,437 real-set messages claim a registry brand; the
   rest are NHS/US-bank/other global smishing outside the registry.
3. **Danger actions are Indian-specific.** Share OTP/PIN/CVV, approve
   UPI collect, install APK and screen-share rarely appear verbatim
   in global smishing, which mostly asks the victim to click.

Where the signals exist (Indic synthetic set, real domains, Indian
brands), combining them beats either alone: recall 21.0% vs 5.5%
message-only and 16.3% link-only, at 97.7% precision. The honest
paper claim is therefore the **precision/floor property** — when
claim-vs-proof fires it is almost always right, and it sets a risk
floor the AI score cannot undercut — not overall detection accuracy.
The regulatory wording score and Gemini layer carry recall.

Errors found and fixed across these runs: "confirm the time to
collect the cheque" no longer triggers the UPI-collect rule; genuine
domains `onlinesbi.com` and `amazon.jobs` joined the registry;
courier delivery OTP with the code supplied in the message, in-app
KYC document upload, Tanglish/Telugu "do not share" OTP warnings,
private-IP login addresses quoted in genuine alerts, and brands named
only as a payment channel ("Pay via BHIM UPI") no longer false-alarm.
Remaining Indic false positives (3) are merchant-domain cases (a
genuine SBI debit alert linking to amazon.in, a casual Myntra mention
next to an amazon.in link) and one lookalike domain (`myntrain.com`)
labelled safe in the dataset.

## Limits

The 112-message set is small and written by the same author as the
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

## Overnight loop, second hour (20 December 2026, ~01:31 IST)

- Fixed a registry bug: Parivahan wrongly carried ECI/NSE/BSE/DTDC/
  BSNL/UMANG as aliases, so genuine ECI/NSE messages were flagged as
  Parivahan mismatches. A registry-integrity test now forbids any
  alias or domain belonging to two brands.
- Registry 84 → 110 brands: global smishing targets (Google,
  Microsoft, Apple, Netflix, DHL, FedEx, Uber, Binance) and more
  Indian targets (NSDL, CDSL, Policybazaar, BookMyShow, Dream11,
  CoinDCX, WazirX, Tata Capital, Muthoot, Shriram, MyGov, Sanchar
  Saathi, NHAI, SpiceJet, Akasa, Nykaa, Ajio, Ola), with context gates
  so "apple for lunch", "google it" and a greeting "Ola!" are not
  brand claims.
- Four new danger actions (crypto/USDT payment to release money,
  lie-to-the-bank coaching script, turn off antivirus/security,
  SIM-block press-a-key script) plus OTP-ask variants ("what is the
  OTP", Hinglish "OTP bhej dijiye", one-time password) and
  executable-download detection (.exe/.msi, softened on the brand's
  own official domain).
- Internal set grown 64 → 80 messages (40/40): 97.5% accuracy,
  95.0% recall, 0 false positives.
- External sets re-run against the 110-brand registry (tables above):
  Indic claim-vs-proof recall 16.3% → 21.0% at 97.7% precision
  (3 FP, down from 5 at 23 brands and 9 mid-expansion); real sets
  still 0 false positives on 889 safe messages, recall doubled but
  still only 1.2% because links are masked. Full-local
  (wording + floor, no Gemini) equals claim-vs-proof on SMS sets
  because the wording score never reaches the High-Risk threshold
  there. No live Gemini calls were made for any of these numbers.

## Overnight loop, third hour (20 December 2026, ~02:31 IST)

Precision-first fixes, each with scam guardrails so the courtesy
cannot be used as a bypass:

- **Merchant-domain courtesy:** a genuine bank debit/spend alert
  linking to the merchant's own official domain (SBI debit towards
  Amazon → `amazon.in`, HDFC card spend at Swiggy → `swiggy.com`),
  or a casual brand mention next to a genuine link to another known
  brand, is no longer a mismatch. This was the remaining
  false-positive class on the Ushaar Indic external set. Narrow:
  text source only, domain official for another registry brand,
  transaction context or a weak primary mention, and any action
  framing (verify / claim / blocked / refund / share / OTP …)
  cancels it — "SBI alert: verify your Amazon refund by sharing the
  OTP at amazon.in" and "Myntra: claim refund at amazon.in" still
  mismatch. A merchant link is neither a match nor a mismatch for
  the claimed brand.
- **TRAI acronym gate** now accepts spam/telecom context, so a
  genuine "TRAI: report spam calls on trai.gov.in or Sanchar Saathi
  app" is claimed by TRAI, not Sanchar Saathi.
- **OTP gerunds:** "by sharing/telling the OTP" is now a danger
  action, while gerund warnings ("Sharing your OTP can empty your
  account", "Sharing OTP is dangerous") are not flagged unless they
  name the scammer as recipient.
- **Awareness quotes:** an awareness message quoting the fake domain
  it warns about, with the official domain also present and an
  explicit never-click warning, is not a mismatch, and the quoted
  example no longer fires the OTP danger rule (single-quoted
  examples included). Unquoted fake links still mismatch.
- Internal set grown 80 → 96 messages (48/48): claim-vs-proof
  97.9% accuracy, **100.0% precision, 0 false positives**, 95.8%
  recall (table at top). A separate 60-message genuine-message probe
  (official-domain alerts for every registry brand class, delivery
  OTP, warnings) went from 4 false alarms to 0.
- **First live Gemini test** (Flash-Lite, batched 20 messages per
  request to save quota; per-message scam/safe verdict prompt):
  80-case internal set 40 TP / 0 FP / 40 TN / 0 FN, and a harder
  40-case set (awareness quotes, FD guaranteed interest, sale/flight
  urgency, registered-adviser and delivery-OTP hard negatives vs
  investment/job/lottery/digital-arrest scams) 20/0/20/0 — 100%
  precision and recall on both, using **6 live Gemini requests**
  of the 350 overnight cap. On that same hard set the deterministic
  claim-vs-proof layer alone is 100% precision (6 flagged, all
  scams, 0 FP) at 30% recall: the wording/Gemini layer carries the
  investment/job scams claim-vs-proof cannot see, as designed.
  Caveat: both sets are synthetic and author-written, and batched
  classification is not identical to the app's per-message
  extract+verify calls, so this is a sanity check, not field
  accuracy. External Kavach/Ushaar sets were not re-run this hour
  (datasets not retained on disk; merchant fix targets their
  remaining FP class and needs a re-download to confirm the count).

## Overnight loop, fourth hour (20 December 2026, ~03:31 IST)

Precision work moved to the regulatory wording scorer, which was
false-alarming genuine messages at Moderate Risk (25-40/100):

- **Payment channel:** "send money to your family / any UPI ID" (a
  payment-app feature) and a gym's joining/admin fee price list no
  longer score. Money to a specific person's UPI/account/number, or
  an advance fee tied to a job/loan/investment/prize, still does.
- **Forex:** mentioning forex is not promoting it. Forex-reserves
  news and RBI warnings naming Quotex/OctaFX score 0; trade/deposit/
  earn promotion still scores. Missing-disclosure points now only
  apply to promotional investment content, not news or maturity
  credits.
- **Annuity:** a regulated annuity/pension/life-insurance plan
  describing contractual guaranteed income (LIC Jeevan Shanti) is
  not an assured-returns scam; monthly/double/huge-rate wrappers
  still are.
- **Weak-signal cap:** urgency + referral + missing disclosure are
  warning modifiers. In non-financial context (flight sale, gym)
  they do not count at all, and without a hard signal they cannot
  lift a genuine bank refer-and-earn or sale message out of Low
  Risk (capped at 15).
- A 17-message probe (12 genuine hard negatives, 5 scams) went from
  9 genuine messages at Moderate Risk to 11 Low / 1 Moderate
  (unregistered broker research, an intended warning), with all
  5 scam scores unchanged.
- **Gemini prompt precision:** the verify prompt now carries explicit
  false-alarm rules (genuine alerts, FD/annuity, sales urgency,
  forex news, awareness quotes are Low unless the message itself
  asks for OTP/payment/advance fee or links off-domain; 45+ needs
  concrete fraud evidence), the extract prompt excludes awareness/
  news/regulated-deposit claims, and AI legal violations are
  suppressed when the AI score itself is Low Risk.
- **Live Gemini verify-path test** (per-message, app-style prompt,
  20 hard cases): 18 scored, 8 TP / 0 FP / 10 TN / 0 FN — 100%
  precision and recall on scored cases. Two calls did not score:
  one truncated JSON reply and one HTTP 429 quota error from the
  `gemini-flash-lite-latest` helper model, so live Gemini testing
  stopped for the hour rather than retrying into the quota.
  Cumulative overnight Gemini requests: 26 of the 350 cap.

## Overnight loop, fifth hour (20 December 2026, ~04:31 IST)

Precision probe of 39 new messages (31 genuine hard negatives, 8 scam
guardrails) found 10 false alarms, all fixed with guardrails:

- **News-article links:** a story *about* a brand linking to a known
  news/video outlet ("SBI share price rises after Q2 results, read at
  moneycontrol.com", RBI repo-rate news on livemint.com, a Netflix
  trailer on youtube.com) is no longer a sender mismatch. Narrow:
  known news/video domain, news framing in the text, and any action
  framing (blocked / verify / share OTP / claim / payment failed)
  cancels it; a news-framed link to an unknown domain still
  mismatches.
- **Ride / home-service start codes:** a code supplied in the message
  for the driver/technician/professional to start the ride or service
  ("Share OTP 4829 with the driver to start your ride") is the genuine
  handover pattern, like delivery OTP. No supplied code, an
  officer/agent recipient, or a mismatched link still flags.
- **Analyst target-price news:** analyst/brokerage target-price
  reporting ("analysts set Nifty target price at 26,500", "brokerage
  raises target price, buy rating maintained") no longer scores as
  unregistered advice in the wording scorer; solicitation (join /
  subscribe / pay / tips) cancels the courtesy.
- Probe after fixes: **0 false positives, 0 false negatives** on the
  39 messages. Internal set grown 96 → 112 messages (56/56):
  claim-vs-proof 98.2% accuracy, **100.0% precision, 0 false
  positives**, 96.4% recall (table at top).
- **Live Gemini:** one batched request with 20 of the hardest probe
  cases (news links, ride codes, analyst news vs their scam twins):
  10 TP / 0 FP / 10 TN / 0 FN — 100% precision and recall. The
  previous hour's HTTP 429 did not recur. Cumulative overnight Gemini
  requests: **27 of the 350 cap**. Same caveats as before: synthetic,
  author-written, batched classification.

## Overnight loop, sixth hour (20 December 2026, ~05:31 IST)

Precision probes of 141 new messages (59 + 82; genuine salary/refund/
bill/travel/government/courier alerts, shortlinks, sub-brand domains,
market wording, plus scam guardrails) found 13 false alarms, all fixed:

- **Official shortlinks:** `rzp.io` (Razorpay payment links), `amzn.to`
  (Amazon) and `fkrt.it` (Flipkart) are now official domains, including
  bare in SMS text (`.to` / `.it` added to bare-domain TLDs). Lookalikes
  (`rzp-pay.xyz`, `amzn-verify.xyz`) still mismatch.
- **Mutual-fund / insurance sub-brands:** `sbimf.com`, `hdfcfund.com`,
  `hdfcergo.com`, `icicipruamc.com`, `icicilombard.com`, `kotakmf.com`
  joined their parent brands, so genuine SIP/statement/claim messages
  no longer mismatch.
- **Everyday service brands registered** (PayU, BillDesk, CCAvenue,
  Zepto, BigBasket, Urban Company, Practo, redBus, OYO, Goibibo,
  Cleartrip, Yatra, EaseMyTrip, Tata Power, Star Health, Max Life,
  Tata AIA, Bajaj Allianz): genuine alerts stay clean and impersonation
  of them now mismatches instead of being invisible.
- **Wording scorer:** "returns are not guaranteed" disclosures and
  "fixed income" (the asset class) no longer score as assured returns;
  market reporting ("Bank Nifty closed higher", multibagger stories,
  stock-tip columns with a not-investment-advice disclaimer) no longer
  scores as unregistered advice. Solicitation or an un-negated promise
  cancels both courtesies.
- Probes after fixes: **0 false positives, 0 false negatives** on all
  141 messages. Internal set grown 112 → 128 messages (64/64):
  claim-vs-proof 98.4% accuracy, **100.0% precision, 0 false
  positives**, 96.9% recall (table at top).
- **Live Gemini:** one batched request with 20 of the hardest probe
  cases (shortlinks, sub-brands, disclosures, market news vs their scam
  twins): 10 TP / 0 FP / 10 TN / 0 FN — 100% precision and recall.
  Cumulative overnight Gemini requests: **28 of the 350 cap**. Same
  caveats as before: synthetic, author-written, batched classification.

## Overnight loop, seventh hour (20 December 2026, ~06:31 IST)

Precision probes of 73 new messages (Hinglish genuine alerts, .bank.in
variants, exam/job/college notices, co-branded cards, civic services,
plus scam counterparts) found 1 false alarm and 3 missed scams, all
fixed:

- **Regulator-warning wording:** "SEBI advisory: guaranteed returns
  claims are illegal" scored 45/100 as if it promised returns. The
  warning clause is now stripped before guaranteed-returns matching;
  a real promise next to the warning still flags.
- **Official-service impersonation domains:** "pay fine at
  passport-pay.xyz", "FASTag blocked, recharge at
  fastag-recharge.xyz" and "property tax overdue at
  mcgm-tax-pay.xyz" named no registry brand, so nothing mismatched.
  A narrow detector now flags a registrable domain carrying a
  government-service token (passport/fastag/aadhaar/irctc/…) on a
  throwaway TLD, or with an action segment (pay/verify/recharge)
  under threat framing. Official .gov.in/.bank.in domains, registry
  domains, genuine private service sites
  (passport-visa-services.com) and awareness messages quoting the
  fake domain with a never-click warning stay clean. The signal is
  not double-counted when a claimed brand already mismatches.
- **Registry:** FASTag (under NHAI, incl. ihmcl.co.in), Passport
  Office, MCGM, SSC and UPSC registered, so genuine exam/civic
  notices stay clean and impersonating them mismatches.
- Probes after fixes: **0 false positives, 0 false negatives** on all
  73 messages. Internal set grown 128 → 144 messages (72/72):
  claim-vs-proof 97.9% accuracy, **100.0% precision, 0 false
  positives**, 95.8% recall (table at top; the extra false negative
  is an internship training-fee case the wording scorer catches).
- **Live Gemini:** one batched request with 20 of the hardest probe
  cases (Hinglish genuine, regulator advisory, impersonation domains
  vs their genuine twins): 10 TP / 0 FP / 10 TN / 0 FN — 100%
  precision and recall. Cumulative overnight Gemini requests:
  **29 of the 350 cap**. Same caveats as before: synthetic,
  author-written, batched classification.

## Frozen holdout evaluation (20 December 2026, ~07:44 IST)

The overnight loop tuned rules against author-written probes and the
external sets above, so its internal 100% precision is overfitted and
must not be quoted as field performance. To get an honest number, the
rules were frozen at commit `f829d86` and evaluated **once** on three
external files that had never been downloaded or used for tuning.
Exact-message overlap with the previously used sets (Kavach
`test_real`, Ushaar `real_test`, Ushaar `indic_external`) was checked
by hash before scoring: **0 overlapping messages** in any holdout file.
No rule, registry or prompt change was made after seeing these
results; this section is documentation only.

Holdout files (same CC BY 4.0 sources as above; not committed):

- **Ushaar `challenge_v2.jsonl`** — hard synthetic set (polite scams,
  alarming-but-genuine alerts, short links) in English, Hindi,
  Hinglish, Tamil and Tanglish. 227 rows; the 32 rows the dataset
  itself marks `needs_review` were excluded before scoring, leaving
  **195 scored (102 scam / 93 safe)**.
- **Kavach `synthetic_test.jsonl`** — synthetic Indian code-mixed
  messages. 250 rows; 40 spam and 20 suspicious excluded from binary
  scoring, leaving **190 scored (110 scam / 80 safe)**.
- **Kavach `val_real.jsonl`** — held-out real SMS. 400 rows; 50 spam
  excluded, leaving **350 scored (200 scam / 150 safe)**. Same
  upstream corpus and masked-link limits as `test_real`.

### Results (frozen rules, first and only run)

Ushaar `challenge_v2` holdout (195 scored; majority baseline 52.3%):

| Mode | TP | FP | TN | FN | Accuracy | Precision | Recall | F1 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| message-only | 36 | 6 | 87 | 66 | 63.1% | 85.7% | 35.3% | 50.0% |
| link-only | 16 | 8 | 85 | 86 | 51.8% | 66.7% | 15.7% | 25.4% |
| claim-vs-proof | 50 | 14 | 79 | 52 | 66.2% | 78.1% | 49.0% | 60.2% |
| full-local | 50 | 14 | 79 | 52 | 66.2% | 78.1% | 49.0% | 60.2% |

Kavach `synthetic_test` holdout (190 scored; majority baseline 57.9%):

| Mode | TP | FP | TN | FN | Accuracy | Precision | Recall | F1 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| message-only | 14 | 2 | 78 | 96 | 48.4% | 87.5% | 12.7% | 22.2% |
| link-only | 19 | 0 | 80 | 91 | 52.1% | 100.0% | 17.3% | 29.5% |
| claim-vs-proof | 32 | 2 | 78 | 78 | 57.9% | 94.1% | 29.1% | 44.4% |
| full-local | 33 | 2 | 78 | 77 | 58.4% | 94.3% | 30.0% | 45.5% |

Kavach `val_real` holdout (350 scored; majority baseline 57.1%):

| Mode | TP | FP | TN | FN | Accuracy | Precision | Recall | F1 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| message-only | 2 | 0 | 150 | 198 | 43.4% | 100.0% | 1.0% | 2.0% |
| link-only | 2 | 1 | 149 | 198 | 43.1% | 66.7% | 1.0% | 2.0% |
| claim-vs-proof | 4 | 1 | 149 | 196 | 43.7% | 80.0% | 2.0% | 3.9% |
| full-local | 4 | 1 | 149 | 196 | 43.7% | 80.0% | 2.0% | 3.9% |

Pooled across the three unlike sets (735 scored, for scale only):
claim-vs-proof TP 86 / FP 17 / TN 306 / FN 326 — **83.5% precision,
20.9% recall, 53.3% accuracy**, false-positive rate 17/323 safe
messages (5.3%). The internal set's 100% precision / 95.8% recall
does not transfer.

### Gemini on the same holdout

Gemini Flash-Lite (`gemini-flash-lite-latest`), batched 20 messages
per request with a plain scam/safe verdict prompt (not the app's
extract+verify path), scored the 195 `challenge_v2` holdout messages
in 10 live requests: **TP 102 / FP 15 / TN 78 / FN 0 — 92.3%
accuracy, 87.2% precision, 100% recall**. It caught every scam but
false-alarmed 15 of 93 genuine messages (16.1%), mostly genuine
alerts carrying generic shortener links and a few genuine bank
debit/credit alerts. Cumulative Gemini use: **39 of the 350-request
overnight cap** (29 before this evaluation, 10 for it).

### What this actually shows

- **Precision is good, not perfect.** On unseen Indian-style data
  claim-vs-proof precision is 78–94%, not 100%. The largest false-
  alarm class on `challenge_v2` (14 FP) is genuine brand messages
  linking through generic shorteners (`bit.ly`, `tinyurl.com`,
  `shorturl.at`, `is.gd`, `rb.gy`): the proof domain cannot be
  verified without following the redirect, and the frozen rules
  treat an unverifiable domain as a mismatch. That is a deliberate
  safety trade-off, but it is a real false-alarm cost and is
  reported, not tuned away on this data.
- **Recall is the weak side everywhere.** 49.0% on the hard Indian
  set, 29.1% on synthetic code-mixed, 2.0% on real SMS where links
  are masked (82 of 196 missed scams had masked links) and brands
  sit outside the registry.
- **Gemini carries recall, claim-vs-proof carries the floor.**
  Gemini alone reached 100% recall at 87.2% precision on the hard
  set; the deterministic layer reached 49.0% recall at 78.1%
  precision. Neither is a standalone detector at paper-grade
  precision yet.
- **Honest paper numbers are these holdout numbers**, with the
  internal set labelled as author-written sanity checks and the
  earlier external runs labelled as tuning-contaminated. Any future
  rule change needs a fresh holdout; reusing these three files for
  tuning would contaminate them too.

## CFET: contradiction-floored evidence triangulation

The method FIN-SIGHT claims in the paper is **Contradiction-Floored
Evidence Triangulation (CFET)**: a formal contradiction model for
Indian financial scams. It does not ask only "does this message look
like a scam?"; it checks whether the message contradicts itself in
three ways, and a hard contradiction sets a minimum risk score that
probabilistic AI scoring cannot undercut.

For a message `x`:

- `I(x) = 1` — **identity contradiction**: the message claims a brand
  (SBI, HDFC, IRCTC, SEBI, …) but a link's final domain is not that
  organisation's official domain. The payee form of the same
  contradiction — claiming to collect investment money while the
  payee UPI handle is not a SEBI validated `@valid` handle
  (`abc.brk@validhdfc`, `xyz.mf@validicici`) — is implemented as a
  danger action, so it enters the floor through `D(x)`.
- `A(x) = 1` — **action-direction contradiction**: the message says
  money will be received/refunded/released but asks for a
  payment-authorising action (share OTP/PIN/CVV, approve UPI collect,
  scan QR to "receive", install APK, screen-share, pay a fee first).
- `R(x) = 1` — **regulatory impossibility**: the message promises what
  regulated finance cannot promise (guaranteed market returns,
  "SEBI-approved returns").

Link proof is three-state, which is what protects precision:

- **MATCH** — final domain is official for the claimed brand.
- **MISMATCH** — final domain is known and unofficial. Only this
  state triggers the hard identity floor.
- **UNVERIFIABLE** — a generic shortener (`bit.ly`, `tinyurl.com`,
  `shorturl.at`, `is.gd`, `rb.gy`, …) whose redirect was not
  resolved. The destination is unknown, not known-fake, so the
  verdict is Suspicious / cannot verify with a floor of 45 — never
  High risk, and it does not combine with a danger action into the
  mismatch floor. This was the largest false-alarm class on the
  frozen holdout above (genuine brand alerts linking through generic
  shorteners); a brand's own official shortlink (`amzn.to`, `rzp.io`)
  still MATCHes, and a shortener resolved to a fake final domain
  still MISMATCHes.

With `S_AI(x)` the Gemini/wording score, `D(x)` the number of danger
actions, and `F(x)` the contradiction floor:

```
F(x) = 90  if I(x)=1 and D(x)>=1
       85  if D(x)>=2
       65  if D(x)=1
       60  if I(x)=1
       45  if proof is UNVERIFIABLE (suspicious evidence only)
       0   otherwise
S(x) = max(S_AI(x), F(x))
```

The defensible property is **monotonicity**: adding a verified hard
contradiction can never reduce the final risk score, and no model
output can undercut the contradiction floor. Precision matters more
than accuracy here because the floor is meant to fire only on
evidence strong enough to override the AI.

### What is claimed, and what is not

Claimed: a formal contradiction model for Indian financial scams —
identity-domain and `@valid`-payee verification, action-direction
analysis, and regulatory-impossibility checks under a monotonic risk
floor — evaluated for precision on unseen data (holdout numbers
above).

Not claimed: first WhatsApp scam checker, first Hinglish detector,
first message+link+screenshot system, first risk floor, first
evidence triangulation, first brand-domain check, 100% precision, or
best overall accuracy. Prior work already covers those pieces
separately; the combination and the three-state proof handling are
the contribution.

### Status of the UNVERIFIABLE and @valid additions

Both were added **after** the frozen holdout, motivated by its
false-alarm analysis, and were **not** tuned on that data — the
three holdout files are spent and were not re-scored. They are
covered by internal unit tests only (285 tests passing at the time
of writing; the internal 144-message set is unchanged). No new
precision number is claimed for them: that needs a **fresh holdout**
the rules have never seen, scored once with the rules frozen.
