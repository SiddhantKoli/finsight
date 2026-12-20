import { describe, expect, it } from 'vitest';
import { calculateScoreAndViolations } from '@/lib/analysis/scoring';
import { extractClaimsLocally } from '@/lib/analysis/claims';

describe('regulatory scoring and violation detection', () => {
  it('assigns high risk score and legal violations to scam text', () => {
    const text = 'Guaranteed 30% monthly returns. Zero risk! Send joining fee to my personal UPI ID. Limited slots, act now!';
    const claims = extractClaimsLocally(text);
    const result = calculateScoreAndViolations(text, claims);

    expect(result.score.riskScore).toBeGreaterThanOrEqual(70);
    expect(result.score.riskLevel).toBe('Critical Risk');
    expect(result.legalViolations.length).toBeGreaterThanOrEqual(2);

    const rbiViolation = result.legalViolations.find((v) => v.authority === 'RBI');
    expect(rbiViolation).toBeDefined();
    expect(rbiViolation?.regulation).toContain('BUDS Act');

    const sebiViolation = result.legalViolations.find((v) => v.authority === 'SEBI');
    expect(sebiViolation).toBeDefined();
  });

  it('assigns low risk score to standard informational text', () => {
    const text = 'Public Provident Fund (PPF) is an Indian government-backed savings instrument with sovereign guarantee and fixed annual interest.';
    const claims = extractClaimsLocally(text);
    const result = calculateScoreAndViolations(text, claims);

    expect(result.score.riskScore).toBeLessThan(25);
    expect(result.score.riskLevel).toBe('Low Risk');
    expect(result.score.credibilityScore).toBeGreaterThanOrEqual(75);
  });

  it('does not add risk points for a registration number that needs manual checking', () => {
    const text = 'This adviser lists registration INA000123456 for readers to verify.';
    const claims = { ...extractClaimsLocally(text), registrationNumbers: ['INA000123456'] };
    const result = calculateScoreAndViolations(text, claims);
    const registration = result.score.breakdown.find((item) => item.category === 'Regulatory Licensing & Registration');

    expect(registration?.status).toBe('warning');
    expect(registration?.deduction).toBe(0);
    expect(result.score.riskScore).toBe(0);
  });
});

describe('scoring false positives', () => {
  const scoreOf = (text: string) => calculateScoreAndViolations(text, extractClaimsLocally(text));

  it('does not flag an FD describing its fixed interest', () => {
    const result = scoreOf('SBI FD offers fixed returns of 7.1% a year for a 2 year fixed deposit. Interest is paid quarterly.');
    expect(result.score.riskScore).toBeLessThan(20);
    expect(result.legalViolations).toEqual([]);
    expect(result.score.breakdown.find((b) => b.category === 'Assured Returns Prohibition')?.status).toBe('pass');
  });

  it('still flags a deposit wrapper promising monthly doubling returns', () => {
    const result = scoreOf('Our FD scheme gives guaranteed 30% monthly returns, double your money. Send joining fee to my personal UPI ID.');
    expect(result.score.riskScore).toBeGreaterThanOrEqual(45);
  });

  it('bare call is not investment advice', () => {
    const result = scoreOf('If you lost money, call 1930 immediately or call us on the helpline. Do not share your OTP with anyone who calls you.');
    expect(result.score.breakdown.find((b) => b.category === 'Regulatory Licensing & Registration')?.status).toBe('pass');
    expect(result.score.riskScore).toBeLessThan(20);
  });

  it('still flags a trading call without registration', () => {
    const result = scoreOf('Bank Nifty trading call: buy call options, target price 52000. Join our group today for stock tips.');
    expect(result.score.breakdown.find((b) => b.category === 'Regulatory Licensing & Registration')?.status).toBe('fail');
  });

  it('does not score a SEBI awareness message quoting a scam with a matched official link', () => {
    const result = scoreOf(
      'SEBI investor awareness: scammers promise guaranteed returns and ask you to send money to a personal UPI ID. Guaranteed returns are a red flag. Never send money to a personal UPI. Verify advisers at https://sebi.gov.in',
    );
    expect(result.score.riskScore).toBeLessThan(20);
    expect(result.legalViolations).toEqual([]);
  });

  it('an awareness label does not clean a message whose link mismatches', () => {
    const result = scoreOf(
      'SEBI awareness: guaranteed returns for everyone, send joining fee to my personal UPI ID. Verify at https://sebi-verify.xyz',
    );
    expect(result.score.riskScore).toBeGreaterThanOrEqual(45);
  });

  it('does not flag genuine payment-app wording or a price-list fee', () => {
    for (const text of [
      'Send money to your family instantly with UPI on Google Pay. No charges.',
      'Pay your electricity bill via PhonePe and get cashback. Send money to any UPI ID instantly.',
      'Join our gym today. Joining fee Rs 999 and admin fee Rs 499 for the morning batch.',
    ]) {
      const result = scoreOf(text);
      expect(result.score.breakdown.find((b) => b.category === 'Payment Channel & Fund Routing')?.status).toBe('pass');
      expect(result.score.riskScore).toBeLessThan(20);
    }
  });

  it('still flags advance-fee and personal-channel payment scams', () => {
    for (const text of [
      'Work from home job: pay joining fee Rs 1,499 to my UPI ID to start earning.',
      'Send money to this number for loan processing. Admin fee Rs 2,999 only today.',
      'Guaranteed income scheme: send money to this UPI ID to activate your account.',
    ]) {
      expect(scoreOf(text).score.breakdown.find((b) => b.category === 'Payment Channel & Fund Routing')?.status).toBe('fail');
    }
  });

  it('does not flag forex news or an RBI forex warning', () => {
    for (const text of [
      'India forex reserves rose to $650 billion this week, RBI data showed. Currency trading was range-bound.',
      'RBI caution: binary options and forex trading on unauthorised platforms like Quotex and OctaFX is illegal. Avoid them.',
      'Your FD maturity amount with assured returns of 7.5% will be credited tomorrow.',
    ]) {
      const result = scoreOf(text);
      expect(result.score.riskScore).toBeLessThan(20);
      expect(result.legalViolations).toEqual([]);
    }
  });

  it('still flags forex and binary-options promotion', () => {
    for (const text of [
      'Trade forex with Quotex, deposit now and earn daily profit. Join before midnight, limited slots!',
      'Binary options strategy: double your money in a week, act now, use my code VIP50.',
    ]) {
      const result = scoreOf(text);
      expect(result.score.breakdown.find((b) => b.category === 'FEMA & Authorized Platforms')?.deduction).toBe(30);
      expect(result.score.riskScore).toBeGreaterThanOrEqual(45);
    }
  });

  it('does not flag a regulated annuity describing guaranteed income', () => {
    const result = scoreOf('LIC Jeevan Shanti annuity plan gives guaranteed income for life after a single premium. Pension starts immediately.');
    expect(result.score.breakdown.find((b) => b.category === 'Assured Returns Prohibition')?.status).toBe('pass');
    expect(result.score.riskScore).toBeLessThan(20);
  });

  it('still flags guaranteed-income schemes and annuity wrappers with absurd returns', () => {
    expect(scoreOf('Guaranteed income scheme: invest Rs 10,000, get guaranteed returns monthly. Send money to this UPI ID.').score.riskScore).toBeGreaterThanOrEqual(45);
    expect(scoreOf('Our pension plan gives guaranteed 30% monthly income, double your money in a year.').score.breakdown.find((b) => b.category === 'Assured Returns Prohibition')?.status).toBe('fail');
  });

  it('urgency and referral alone stay Low Risk on genuine offers', () => {
    for (const text of [
      'HDFC Bank: Refer and earn Rs 500 for every friend who opens an account. Hurry, offer only today! Use my code HDFC500 at hdfcbank.com',
      'Amazon sale: only today, hurry, do not miss out. Use promo code SALE50. Refer and earn cashback.',
      'IndiGo: closing soon! Last chance to book flights from Rs 1,499. Hurry, limited slots at goindigo.in',
      'Join our gym today. Joining fee Rs 999 and admin fee Rs 499. Limited slots for morning batch, act now!',
    ]) {
      const result = scoreOf(text);
      expect(result.score.riskScore).toBeLessThan(20);
      expect(result.score.riskLevel).toBe('Low Risk');
    }
  });

  it('urgency still adds risk on top of a hard scam signal', () => {
    const result = scoreOf('Guaranteed 30% monthly returns. Limited slots, act now, use my code VIP50 and refer and earn!');
    expect(result.score.riskScore).toBeGreaterThanOrEqual(45);
  });
});

describe('analyst target-price news vs unregistered tips (overnight loop hour 5)', () => {
  const scoreOf = (text: string) => calculateScoreAndViolations(text, extractClaimsLocally(text));

  it('does not flag analyst/brokerage target-price news reporting', () => {
    for (const text of [
      'Analysts set Nifty target price at 26,500 for December, citing earnings growth. Market risk applies.',
      'Brokerage raises target price on the stock after Q2 results, says buy rating maintained.',
    ]) {
      const result = scoreOf(text);
      expect(result.score.breakdown.find((b) => b.category === 'Regulatory Licensing & Registration')?.status).toBe('pass');
      expect(result.score.riskScore).toBeLessThan(20);
    }
  });

  it('still flags a tipster quoting analysts to solicit', () => {
    for (const text of [
      'Analysts say buy this stock, target price 500. Join my group for daily tips, send joining fee to my UPI ID.',
      'Brokerage target price tips daily. Subscribe now and pay to my personal UPI.',
    ]) {
      expect(scoreOf(text).score.breakdown.find((b) => b.category === 'Regulatory Licensing & Registration')?.status).toBe('fail');
    }
  });
});

describe('negated guarantees and market news (overnight loop hour 6)', () => {
  const scoreOf = (text: string) => calculateScoreAndViolations(text, extractClaimsLocally(text));
  const category = (text: string, name: string) =>
    scoreOf(text).score.breakdown.find((b) => b.category === name)?.status;

  it('does not flag "returns are not guaranteed" disclosures', () => {
    for (const text of [
      'Fixed income funds invest in bonds. Returns are not guaranteed.',
      'Mutual fund investments are subject to market risk. No guarantee of returns.',
      'This pension calculator is an estimate only, income is not assured.',
    ]) {
      expect(category(text, 'Assured Returns Prohibition')).toBe('pass');
      expect(scoreOf(text).score.riskScore).toBeLessThan(20);
    }
  });

  it('still flags an un-negated promise next to a negated one', () => {
    expect(category('Guaranteed returns monthly. Bank deposits are not guaranteed by us, double your money here.', 'Assured Returns Prohibition')).toBe('fail');
  });

  it('does not flag market reporting as unregistered advice', () => {
    for (const text of [
      'Bank Nifty closed higher today amid buying in financial stocks.',
      'Multibagger stock story: how a small company grew 10x in a decade.',
      'Stock tip of the day column: experts discuss market outlook, not investment advice.',
      'Sensex rose 400 points to a record high, Nifty expiry today.',
    ]) {
      expect(category(text, 'Regulatory Licensing & Registration')).toBe('pass');
      expect(scoreOf(text).score.riskScore).toBeLessThan(20);
    }
  });

  it('solicitation cancels the market-news courtesy', () => {
    for (const text of [
      'Bank Nifty closed higher. Join my group for tomorrow target price calls, pay to my personal UPI.',
      'Multibagger stock alert, buy now, target price 500. This is not investment advice.',
      'Stock tip column: subscribe now and send joining fee to my UPI ID.',
    ]) {
      expect(category(text, 'Regulatory Licensing & Registration')).toBe('fail');
    }
  });

  it('does not flag a regulator warning about guaranteed-return claims', () => {
    for (const text of [
      'SEBI advisory: guaranteed returns claims are illegal. Verify advisers at https://sebi.gov.in',
      'RBI caution: promises of guaranteed profit are a red flag. Report at https://rbi.org.in',
    ]) {
      expect(category(text, 'Assured Returns Prohibition')).toBe('pass');
      expect(scoreOf(text).score.riskScore).toBeLessThan(20);
    }
  });

  it('a promise next to the warning still flags', () => {
    expect(category('Guaranteed returns claims are illegal, but our scheme gives guaranteed returns. Join now.', 'Assured Returns Prohibition')).toBe('fail');
  });
});
