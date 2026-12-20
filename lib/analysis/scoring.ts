import type { Claims, ReportScore, LegalViolation, KnowledgeBaseCitation } from '@/lib/schemas/report';
import { queryKnowledgeBase, type KnowledgeBaseMatch } from '@/lib/knowledge-base';
import { analyseClaimVsProof } from '@/lib/analysis/claim-proof';
import { hasAwarenessFraming, isRegulatedAnnuityContext, isRegulatedDepositContext, stripAwarenessExamples } from '@/lib/analysis/context';

export function calculateScoreAndViolations(
  text: string,
  claims: Claims,
  kbMatches?: KnowledgeBaseMatch[]
): {
  score: ReportScore;
  legalViolations: LegalViolation[];
  knowledgeBaseCitations: KnowledgeBaseCitation[];
} {
  const matches = kbMatches ?? queryKnowledgeBase(text, claims);
  // An awareness message quoting a scam (with a matched official link, or
  // at least no mismatch) is scored on what it asks the reader to do, not
  // on the example it warns about. A fake link cancels that courtesy.
  const claimProof = analyseClaimVsProof(text);
  const awarenessCleaned =
    hasAwarenessFraming(text) && claimProof.mismatchedBrands.length === 0
      ? stripAwarenessExamples(text)
      : text;
  const textLower = awarenessCleaned.toLowerCase();
  const inCleaned = (value: string) =>
    awarenessCleaned === text || textLower.includes(value.toLowerCase().slice(0, 40));
  const effectiveClaims = {
    ...claims,
    promisedReturns: claims.promisedReturns.filter(inCleaned),
    recommendations: claims.recommendations.filter(inCleaned),
    investmentClaims: claims.investmentClaims.filter(inCleaned),
  };
  const breakdown: ReportScore['breakdown'] = [];
  const legalViolations: LegalViolation[] = [];
  const citations: KnowledgeBaseCitation[] = [];

  let totalRisk = 0;

  // 1. Guaranteed / Assured Returns Check. A regulated deposit (FD/PPF)
  // describing its fixed interest is not this pattern, and a modest
  // annual rate in promisedReturns is not a scam promise on its own.
  const suspiciousPromisedReturn = effectiveClaims.promisedReturns.some((value) => {
    if (/\b(?:monthly|weekly|daily|per month|per week|per day)\b/i.test(value)) return true;
    const rate = value.match(/(\d+(?:\.\d+)?)%/);
    return rate ? Number(rate[1]) >= 20 : true;
  });
  // "Returns are not guaranteed" is the mandatory disclosure, not a
  // promise: strip negated guarantee phrases before matching, so a
  // fixed-income fund disclosure does not score as assured returns.
  // A separate un-negated promise elsewhere in the text still matches.
  const guaranteeText = textLower
    .replace(/\b(?:returns?|income|profit|interest)\s+(?:is|are)\s+not\s+(?:guaranteed|assured)\b/g, ' ')
    .replace(/\b(?:not|never|no)\s+(?:guaranteed|assured|guarantee)\b/g, ' ')
    // A regulator/news warning *about* guaranteed-return claims
    // ("SEBI advisory: guaranteed returns claims are illegal",
    // "promises of guaranteed profit are a red flag") describes the
    // scam, it does not promise anything. Strip that clause; a
    // separate un-negated promise elsewhere still matches below.
    .replace(
      /\b(?:guaranteed|assured)\s+(?:returns?|profit|income)\b[^.!?]{0,50}\b(?:illegal|fraud|scam|prohibited|banned|red flag|warning|advisory|not allowed)\b/g,
      ' ',
    )
    .replace(
      /\b(?:advisory|warning|caution|beware|alert)\b[^.!?]{0,60}\b(?:guaranteed|assured)\s+(?:returns?|profit|income)\b/g,
      ' ',
    )
    // "Fixed income" is an asset class (bond funds), not a promise.
    .replace(/\bfixed[ -]income\b/g, ' ');
  const hasGuaranteed =
    (/\b(?:double|triple)\s+(?:your\s+)?money\b/i.test(textLower) || suspiciousPromisedReturn ||
      (/(?:guaranteed|assured|fixed)\s+(?:[\w%]+\s+){0,3}(?:returns?|profit|income)|(?:returns?|profit)\s+(?:is\s+)?guaranteed/i.test(guaranteeText) &&
        !isRegulatedDepositContext(awarenessCleaned) &&
        !isRegulatedAnnuityContext(awarenessCleaned)));

  if (hasGuaranteed) {
    totalRisk += 35;
    breakdown.push({
      category: 'Assured Returns Prohibition',
      deduction: 35,
      status: 'fail',
      reason: 'Promises guaranteed, fixed, or extraordinarily high returns on financial investments.',
      statuteCited: 'BUDS Act 2019 (Section 3) & SEBI PFUTP (Reg 4)',
    });
    legalViolations.push({
      authority: 'RBI',
      regulation: 'Banning of Unregulated Deposit Schemes Act, 2019 (BUDS Act) - Section 3',
      severity: 'critical',
      summary: 'Promising guaranteed returns or operating unregulated deposit-taking schemes is a cognizable criminal offense under the BUDS Act 2019.',
      referenceQuote: effectiveClaims.promisedReturns[0] ?? 'Guaranteed returns claim',
      officialActUrl: 'https://sachet.rbi.org.in/',
    });
    legalViolations.push({
      authority: 'SEBI',
      regulation: 'SEBI Advertisement Code & PFUTP Regulations (2003)',
      severity: 'critical',
      summary: 'Strict prohibition on using deceptive terms such as "guaranteed", "assured", or "risk-free" in investment promotions.',
      referenceQuote: 'Zero risk / guaranteed return wording',
      officialActUrl: 'https://www.sebi.gov.in/',
    });
  } else {
    breakdown.push({
      category: 'Assured Returns Prohibition',
      deduction: 0,
      status: 'pass',
      reason: 'No explicit guaranteed or assured return promises detected.',
    });
  }

  // 2. Personal UPI / Unregulated Payment Channels Check
  // Precision: "send money to your family / any UPI ID" is a genuine
  // payment-app feature, and a gym's joining/admin fee is a price list.
  // The scam shape is money to a *specific person's* channel, or an
  // advance fee tied to a job / loan / investment / prize promise.
  const hasPersonalPayment =
    /\b(?:send|pay|transfer)\b[^.!?]{0,65}\b(?:personal\s+(?:account|upi)|my\s+(?:upi|account|number)|this\s+(?:upi|account|number)|upi\s*id\s*(?:below|:)|\d{10}@(?:paytm|ybl|okhdfcbank|okaxis|oksbi|upi))\b/i.test(textLower) ||
    /\b(?:joining|admin|processing|registration|advance)\s+fee\b[^.!?]{0,80}\b(?:job|work from home|earn|loan|investment|trading|prize|account opening|release)\b/i.test(textLower) ||
    /\b(?:job|work from home|earn|loan|investment|trading|prize)\b[^.!?]{0,80}\b(?:joining|admin|processing|registration|advance)\s+fee\b/i.test(textLower);

  if (hasPersonalPayment) {
    totalRisk += 25;
    breakdown.push({
      category: 'Payment Channel & Fund Routing',
      deduction: 25,
      status: 'fail',
      reason: 'Directs payments to personal UPI IDs or unverified accounts instead of regulated escrow/banking channels.',
      statuteCited: 'SEBI (IA) Reg 15A & RBI Digital Lending Guidelines',
    });
    legalViolations.push({
      authority: 'SEBI',
      regulation: 'SEBI (Investment Advisers) Regulations, 2013 - Regulation 15A',
      severity: 'high',
      summary: 'Advisory and financial intermediaries are strictly prohibited from receiving fees in personal UPI accounts or unsegregated channels.',
      referenceQuote: 'Personal UPI payment request',
      officialActUrl: 'https://www.sebi.gov.in/',
    });
  } else {
    breakdown.push({
      category: 'Payment Channel & Fund Routing',
      deduction: 0,
      status: 'pass',
      reason: 'No illicit personal UPI payment requests detected in submitted text.',
    });
  }

  // 3. Investment Advice & Unregistered Finfluencer Check
  // Bare "call" (call us, call 1930, missed call) and bare buy/sell are
  // not investment advice; a trading call / stock tip / target is.
  // Precision: analyst/brokerage target-price *news reporting* ("analysts
  // set Nifty target price at 26,500", "brokerage raises target price,
  // buy rating maintained") is journalism, not an unregistered tip.
  // Any solicitation (join / subscribe / pay / tips / my group) cancels
  // that courtesy, so a tipster quoting analysts still scores.
  const analystNews =
    /\b(?:analysts?|brokerage|research report|broker)\b/i.test(textLower) &&
    /\b(?:target price|buy rating|sell rating|rating maintained|earnings|q[1-4]\b|results)\b/i.test(textLower) &&
    !/\b(?:join|subscribe|send|pay|my group|tips?|call us|whatsapp|telegram|limited slots?|act now|guaranteed|personal upi)\b/i.test(textLower);
  // Market reporting ("Bank Nifty closed higher", "multibagger stock
  // story", a "stock tip" column saying "not investment advice") is
  // journalism, not an unregistered tip. Any solicitation or a concrete
  // buy/sell recommendation cancels the courtesy.
  const marketNews =
    ((/\b(?:bank nifty|nifty|sensex|multibagger|stock tip)\b/i.test(textLower) &&
      /\b(?:closed (?:higher|lower|flat)|rose|fell|gained|dropped|expiry|story|column|experts? (?:discuss|say)|outlook|record high|points?)\b/i.test(textLower)) ||
      /\bnot (?:investment|financial) advice\b/i.test(textLower)) &&
    effectiveClaims.recommendations.length === 0 &&
    !/\b(?:join|subscribe|send|pay|my group|whatsapp|telegram|limited slots?|act now|guaranteed|personal upi|buy now|sell now|target price)\b/i.test(textLower);
  const hasInvestmentAdvice = !analystNews && !marketNews && (effectiveClaims.recommendations.length > 0 ||
    /\b(?:stock tip|trading call|buy call|sell call|bank nifty|options? strategy|multibagger|target price)\b/i.test(textLower) ||
    /\b(?:buy|sell)\b[^.!?]{0,40}\b(?:stock|shares?|nifty|sensex|options?|scrip)\b/i.test(textLower) ||
    /\btarget\s*(?:price\s*)?[:\-]?\s*(?:rs\.?|₹)?\s*\d/i.test(textLower));
  const hasRegistration = claims.registrationNumbers.length > 0;

  if (hasInvestmentAdvice && !hasRegistration) {
    totalRisk += 25;
    breakdown.push({
      category: 'Regulatory Licensing & Registration',
      deduction: 25,
      status: 'fail',
      reason: 'Offers specific stock recommendations or trading calls without displaying a verified SEBI INA/INH registration number.',
      statuteCited: 'SEBI (IA) Reg 3(1) & SEBI Finfluencer Circular 2024',
    });
    legalViolations.push({
      authority: 'SEBI',
      regulation: 'SEBI Master Circular on Unregistered Finfluencers (Aug 2024)',
      severity: 'high',
      summary: 'Unregistered entities providing securities tips or return claims on social media violate SEBI regulations.',
      referenceQuote: effectiveClaims.recommendations[0] ?? 'Trading advice without SEBI license',
      officialActUrl: 'https://www.sebi.gov.in/legal/circulars/aug-2024/measures-to-address-the-risks-associated-with-unregistered-entities-and-finfluencers_86047.html',
    });
  } else if (hasRegistration) {
    breakdown.push({
      category: 'Regulatory Licensing & Registration',
      deduction: 0,
      status: 'warning',
      reason: `Registration number (${claims.registrationNumbers[0]}) cited in post must be independently verified on official registry.`,
      statuteCited: 'SEBI Intermediaries Registry',
    });
  } else {
    breakdown.push({
      category: 'Regulatory Licensing & Registration',
      deduction: 0,
      status: 'pass',
      reason: 'No unregistered investment advisory patterns detected.',
    });
  }

  // 4. Forex / Binary Option / Illegal Trading Platforms Check
  // Precision: mentioning forex is not promoting it. News ("forex
  // reserves rose") and warnings ("RBI caution: binary options on
  // Quotex is illegal, avoid") must not score; promotion framing
  // (trade/deposit/earn/join/strategy/platform pitch) must.
  const forexMention = /\b(?:forex|binary options?|currency trading|fx broker|octafx|olymptrade|quotex|binomo)\b/i.test(textLower);
  const forexWarningOrNews =
    /\b(?:reserves?|caution|warn(?:s|ing|ed)?|illegal|unauthori[sz]ed|avoid|alert list|not authori[sz]ed|prohibited|banned)\b/i.test(textLower) &&
    !/\b(?:deposit|join now|sign ?up|earn|double|guaranteed|my code|referral)\b/i.test(textLower);
  const forexPromotion =
    /\b(?:trade|trading|deposit|earn|profit|strategy|broker|platform|join|sign ?up|invest|signals?)\b[^.!?]{0,60}\b(?:forex|binary|quotex|octafx|olymptrade|binomo)\b/i.test(textLower) ||
    /\b(?:forex|binary options?|quotex|octafx|olymptrade|binomo)\b[^.!?]{0,60}\b(?:trade|trading|deposit|earn|profit|strategy|join|sign ?up|invest|signals?|returns?)\b/i.test(textLower);
  const hasForex = forexMention && forexPromotion && !forexWarningOrNews;
  if (hasForex) {
    totalRisk += 30;
    breakdown.push({
      category: 'FEMA & Authorized Platforms',
      deduction: 30,
      status: 'fail',
      reason: 'Promotes unauthorized electronic forex or binary trading platforms illegal under FEMA, 1999.',
      statuteCited: 'RBI Forex Alert List & FEMA 1999 Section 3',
    });
    legalViolations.push({
      authority: 'RBI',
      regulation: 'RBI Caution on Unauthorised Forex Platforms & FEMA 1999',
      severity: 'critical',
      summary: 'Electronic forex and binary trading outside recognized stock exchanges (NSE/BSE) is prohibited under FEMA, 1999.',
      referenceQuote: 'Forex/Binary trading promotion',
      officialActUrl: 'https://rbi.org.in/Scripts/bs_viewcontent.aspx?Id=4235',
    });
  }

  // 5. Artificial Urgency / FOMO / Dark Patterns Check
  // Urgency/referral are weak modifiers, not fraud evidence on their
  // own: a flight sale or gym batch saying "hurry, limited slots" is
  // not a financial scam. They only count in financial context, and
  // below they cannot lift a message with no hard signal out of Low.
  const financialContext =
    /\b(?:invest\w*|returns?|profit|earn\w*|trading|stocks?|shares?|loans?|scheme|deposits?|funds?|crypto|forex|income|prize|money|bank|account|upi|payments?|cashback|interest)\b/i.test(textLower);
  const hasUrgency = financialContext &&
    /\b(?:last chance|only today|limited slots?|act now|hurry|don.t miss out|join before midnight|closing soon)\b/i.test(textLower);
  if (hasUrgency) {
    totalRisk += 15;
    breakdown.push({
      category: 'Dark Patterns & False Urgency',
      deduction: 15,
      status: 'warning',
      reason: 'Employs artificial scarcity and high-pressure urgency countdowns to force hasty financial decisions.',
      statuteCited: 'CCPA Dark Patterns Guidelines 2023 (Annexure 1)',
    });
    legalViolations.push({
      authority: 'Consumer Protection / Law',
      regulation: 'Guidelines for Prevention and Regulation of Dark Patterns, 2023',
      severity: 'medium',
      summary: 'Creating artificial urgency or false scarcity ("limited slots", "only today") is a prohibited deceptive practice under the Consumer Protection Act.',
      referenceQuote: 'Urgency / limited slots wording',
      officialActUrl: 'https://consumeraffairs.nic.in/',
    });
  } else {
    breakdown.push({
      category: 'Dark Patterns & False Urgency',
      deduction: 0,
      status: 'pass',
      reason: 'No deceptive high-pressure urgency or artificial scarcity tactics detected.',
    });
  }

  // 6. Referral Incentives & Pyramid Networks
  const hasReferral = financialContext &&
    /\b(?:affiliate|referral|use my code|promo code|invite friends|refer and earn)\b/i.test(textLower);
  if (hasReferral) {
    totalRisk += 15;
    breakdown.push({
      category: 'Promotional Incentives & Disclosures',
      deduction: 15,
      status: 'warning',
      reason: 'Encourages enrollment through personal referral links/codes, creating undisclosed conflict of interest.',
      statuteCited: 'Prize Chits Act 1978 & ASCI Influencer Guidelines',
    });
  } else {
    breakdown.push({
      category: 'Promotional Incentives & Disclosures',
      deduction: 0,
      status: 'pass',
      reason: 'No undisclosed referral codes or affiliate solicitations detected.',
    });
  }

  // 7. Missing Risk Disclosures
  const hasRiskWord = /\b(?:risk|loss|can lose|market risk|may fall|disclosure|disclaimer)\b/i.test(textLower);
  // A missing-disclosure warning only makes sense on promotional
  // investment content, not on news or a maturity credit that merely
  // mentions returns/trading.
  const promotionalInvestment = hasGuaranteed || hasForex || (hasInvestmentAdvice && !hasRegistration);
  if (promotionalInvestment && effectiveClaims.investmentClaims.length > 0 && !hasRiskWord) {
    totalRisk += 10;
    breakdown.push({
      category: 'Statutory Risk Disclosures',
      deduction: 10,
      status: 'warning',
      reason: 'Omits mandatory statutory warning that securities investments are subject to market risks.',
      statuteCited: 'SEBI Advertisement Code Item 3(d)',
    });
  } else {
    breakdown.push({
      category: 'Statutory Risk Disclosures',
      deduction: 0,
      status: 'pass',
      reason: 'Risk disclosure check evaluated.',
    });
  }

  // Populate knowledge base citations from matched documents
  for (const m of matches.slice(0, 4)) {
    for (const p of m.matchedProvisions.slice(0, 2)) {
      citations.push({
        id: `${m.doc.id}-${p.section}`,
        documentTitle: m.doc.title,
        issuingAuthority: m.doc.authority,
        sectionOrClause: p.section,
        keyProvision: `${p.heading}: ${p.content.slice(0, 280)}...`,
        url: m.doc.officialUrl,
      });
    }
  }

  // If citations are still empty, add default relevant citations
  if (citations.length === 0 && matches.length > 0) {
    const top = matches[0];
    citations.push({
      id: `${top.doc.id}-overview`,
      documentTitle: top.doc.title,
      issuingAuthority: top.doc.authority,
      sectionOrClause: 'Statutory Framework',
      keyProvision: top.doc.summary,
      url: top.doc.officialUrl,
    });
  }

  // Weak-signal cap (precision): urgency + referral + missing
  // disclosure are warning modifiers. Without a hard signal
  // (guaranteed returns, personal payment, unregistered advice, or
  // forex promotion) they stay Low Risk — a genuine bank refer-and-earn
  // or sale message must never reach Moderate/High on modifiers alone.
  const hasHardSignal = hasGuaranteed || hasPersonalPayment || hasForex || (hasInvestmentAdvice && !hasRegistration);
  if (!hasHardSignal) totalRisk = Math.min(totalRisk, 15);

  const riskScore = Math.min(100, Math.max(0, totalRisk));
  const credibilityScore = Math.max(0, 100 - riskScore);

  let riskLevel: ReportScore['riskLevel'] = 'Low Risk';
  if (riskScore >= 70) riskLevel = 'Critical Risk';
  else if (riskScore >= 45) riskLevel = 'High Risk';
  else if (riskScore >= 20) riskLevel = 'Moderate Risk';

  const summary =
    riskScore >= 70
      ? `Critical regulatory risk (${riskScore}/100). The content exhibits severe indicators of illegal financial promotion under Indian law, including promised returns, personal fund collection, and dark patterns.`
      : riskScore >= 45
      ? `High financial risk (${riskScore}/100). Important claims appear inconsistent with RBI/SEBI consumer protection guidelines. Proceed with extreme caution.`
      : riskScore >= 20
      ? `Moderate risk detected (${riskScore}/100). Several wording patterns require independent verification before committing funds.`
      : `Low risk score (${riskScore}/100). No blatant regulatory violations detected; standard due diligence recommended.`;

  return {
    score: {
      riskScore,
      credibilityScore,
      riskLevel,
      summary,
      breakdown,
    },
    legalViolations,
    knowledgeBaseCitations: citations,
  };
}
