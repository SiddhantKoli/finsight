# FIN-SIGHT

FIN-SIGHT is an educational web app and regulatory verification engine for examining financial posts, claims, and investment solicitations against Indian legal frameworks (RBI, SEBI, IRDAI, and Consumer Protection laws).

It extracts claims, cross-references them against an authoritative legal knowledge base, identifies statutory violations, calculates a **Regulatory Risk & Credibility Score** (0–100), and links to official registers for manual checks.

## Key Features

- **Google Gemini 2.5 Flash-Lite AI Verification** (default model `gemini-2.5-flash-lite`, chosen for its higher free-tier daily request quota; override with `GEMINI_MODEL`): High-precision vision transcription of screenshots, claim extraction, and regulatory verification.
- **Indian Financial Legal Knowledge Base**: Built-in knowledge base containing official directives, regulations, and statutes:
  - **RBI**: BUDS Act 2019 (unregulated deposit schemes), Digital Lending Guidelines (DLGs), NBFC public deposit regulations, Forex Alert List under FEMA 1999, Customer Protection directions.
  - **SEBI**: Investment Advisers Regulations (2013/2020), PFUTP Regulations (2003 - pump & dump), Advertisement Code, and August 2024 Finfluencer Circular.
  - **IRDAI & CCPA**: Policyholders Protection Regulations and Dark Patterns Guidelines 2023 under Consumer Protection Act 2019.
- **Regulatory Risk & Compliance Score (0–100)**: Transparent scoring model that audits wording against statutory prohibitions, penalties, and mandatory risk disclosures.
- **Claim-vs-Proof Mismatch Check**: compares who a message claims to be (the primary sender claim) against where every link in it actually lands after redirects, using a built-in official-domain registry. An official decoy link does not cancel a fake one, and a domain hiding in a fake link's path, query or userinfo is not proof. Flags OTP/PIN sharing, UPI collect approvals, APK installs and screen-share requests. Verdicts are only *High risk*, *Suspicious*, or *No red flag found* — never “safe”.
- **Screenshot, Text & URL Analysis**: Upload screenshots (processed with local OCR screening and Gemini Vision), paste text, or fetch public article URLs.
- **Photo Brand Check**: for screenshots, the brand/logo wordmark read by OCR (with common OCR confusables normalised, e.g. "5BI" → SBI) is checked against the official-domain registry and the link in the screenshot. This is OCR-text matching, not logo image recognition.
- **Report Button**: saves a checked message as a scam example on the user's device only (localStorage, exportable as JSON for the evaluation dataset) and links to the official reporting portal, cybercrime.gov.in (helpline 1930). The app does not report on the user's behalf.

## Run Locally

Use Node.js 20 or newer.

1. Run `npm install`.
2. Configure `.env.local`:
   ```bash
   GEMINI_API_KEY=your_gemini_api_key_here
   GEMINI_MODEL=gemini-2.5-flash-lite
   ```
   *(Without an API key, the app checks submitted content using local rules, the built-in knowledge base, and local OCR.)*
3. Run `npm run dev`.
4. Open [http://localhost:3000](http://localhost:3000).

## Evaluation

Claim-vs-proof ablation on 80 synthetic scam and safe hard-negative messages: 97.5% accuracy combined, versus 86.3% message-only and 76.3% link-only. Official registry: 110 brands. Method, errors and limits: [docs/evaluation.md](docs/evaluation.md).

## Checks

Run `npm run build`, `npm run lint`, `npm run typecheck`, and `npm test`.
