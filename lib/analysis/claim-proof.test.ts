import { describe, expect, it } from 'vitest';
import { analyseClaimVsProof, extractUrls, officialRegistry, registrableDomain } from './claim-proof';

describe('claim vs proof', () => {
  it('flags an SBI claim whose link goes to a random domain', () => {
    const result = analyseClaimVsProof('SBI alert: your account will be blocked. Verify now at https://sbi-verify.xyz/login');
    expect(result.mismatchedBrands).toContain('State Bank of India (SBI)');
    expect(result.submittedDomains).toContain('sbi-verify.xyz');
    expect(result.verdict).toBe('Suspicious');
  });

  it('matches an official subdomain and never says safe', () => {
    const result = analyseClaimVsProof('SBI notice is on https://retail.onlinesbi.sbi/home');
    expect(result.matchedBrands).toContain('State Bank of India (SBI)');
    expect(result.verdict).toBe('No red flag found');
    expect(result.explanation).not.toMatch(/\bsafe\b/i);
  });

  it('uses the final redirect domain as proof', () => {
    const result = analyseClaimVsProof('HDFC Bank refund pending, open the link', {
      sourceUrl: 'https://bit.ly/refund',
      finalUrl: 'https://hdfc-refund.top/pay',
      redirectChain: ['https://bit.ly/refund', 'https://hdfc-refund.top/pay'],
    });
    expect(result.finalDomain).toBe('hdfc-refund.top');
    expect(result.finalDomainChecked).toBe(true);
    expect(result.mismatchedBrands).toContain('HDFC Bank');
  });

  it('detects OTP, UPI collect, APK and screen-share danger actions', () => {
    const result = analyseClaimVsProof(
      'Share the OTP, approve the UPI collect request, download the app from the link below: https://x.example/app.apk and install AnyDesk for screen share help.',
    );
    expect(result.dangerActions.map((d) => d.action)).toEqual(
      expect.arrayContaining([
        'Share OTP / PIN / CVV',
        'Approve a UPI collect / payment request',
        'Install an APK / app from a link',
        'Screen-share / remote access',
      ]),
    );
    expect(result.verdict).toBe('High risk');
  });

  it('mismatch plus a danger action is high risk', () => {
    const result = analyseClaimVsProof('Income Tax refund: enter your PIN at https://tax-refund.click/claim');
    expect(result.verdict).toBe('High risk');
  });

  it('plain text with no claim or link finds no red flag, without claiming safety', () => {
    const result = analyseClaimVsProof('Team lunch moved to 1 pm tomorrow.');
    expect(result.verdict).toBe('No red flag found');
    expect(result.claimedBrands).toEqual([]);
  });

  it('extracts bare domains and normalises registrable domains', () => {
    expect(extractUrls('see sbi.co.in/alerts now')).toContain('https://sbi.co.in/alerts');
    expect(registrableDomain('retail.onlinesbi.sbi')).toBe('onlinesbi.sbi');
    expect(registrableDomain('www.hdfcbank.com')).toBe('hdfcbank.com');
    expect(registrableDomain('login.sebi.gov.in')).toBe('sebi.gov.in');
  });

  it('does not flag genuine never-share-OTP warnings as danger actions', () => {
    const warning = analyseClaimVsProof(
      'SBI: Your OTP is 482913. Never share your OTP with anyone. SBI will never ask for it. Details: https://sbi.co.in/alerts',
    );
    expect(warning.dangerActions).toEqual([]);
    expect(warning.verdict).toBe('No red flag found');

    const scam = analyseClaimVsProof('Do not ignore this. Share your OTP now to stop the block.');
    expect(scam.dangerActions.map((d) => d.action)).toContain('Share OTP / PIN / CVV');
  });
});

describe('photo / screenshot brand check (OCR text)', () => {
  it('reads a mangled SBI wordmark and flags mismatch + OTP danger', () => {
    const result = analyseClaimVsProof('5 B I  Alert: share the 0TP now, verify at https://sbi-kyc-verify.example', { source: 'photo' });
    expect(result.source).toBe('photo');
    expect(result.photoBrand?.detectedBrands.map((b) => b.name)).toContain('State Bank of India (SBI)');
    expect(result.mismatchedBrands).toContain('State Bank of India (SBI)');
    expect(result.dangerActions.map((d) => d.action)).toContain('Share OTP / PIN / CVV');
    expect(result.verdict).toBe('High risk');
    expect(result.explanation).toMatch(/screenshot brand\/logo text claims/i);
  });

  it('matches HDFCBANK wordmark to official domain without calling it safe', () => {
    const result = analyseClaimVsProof('HDFCBANK: statement ready at https://hdfcbank.com/statements', { source: 'photo' });
    expect(result.photoBrand?.detectedBrands[0]?.matchedText).toMatch(/HDFC/i);
    expect(result.matchedBrands).toContain('HDFC Bank');
    expect(result.verdict).toBe('No red flag found');
    expect(result.photoBrand?.note).toMatch(/not logo image recognition/i);
  });

  it('brand in screenshot with no link is not flagged on brand alone', () => {
    const result = analyseClaimVsProof('Paytm wallet balance updated successfully today', { source: 'photo' });
    expect(result.photoBrand?.detectedBrands.map((b) => b.name)).toContain('Paytm');
    expect(result.mismatchedBrands).toEqual([]);
    expect(result.verdict).toBe('No red flag found');
  });

  it('text checks carry no photoBrand block', () => {
    expect(analyseClaimVsProof('SBI alert https://sbi-verify.xyz').photoBrand).toBeUndefined();
  });
});

describe('phantom official domains and decoy links', () => {
  it.each([
    'SBI alert: verify at https://evil-verify.xyz/sbi.co.in/login',
    'SBI alert: verify at https://evil-verify.xyz/?next=https://sbi.co.in/home',
    'SBI alert: verify at https://sbi.co.in@evil-verify.xyz/login',
    'SBI alert: verify at sbi.co.in@evil-verify.xyz/login',
  ])('does not read an official domain hiding inside a fake link: %s', (text) => {
    const result = analyseClaimVsProof(text);
    expect(result.submittedDomains).toEqual(['evil-verify.xyz']);
    expect(result.proofDomains).toEqual(['evil-verify.xyz']);
    expect(result.nonOfficialDomains).toEqual(['evil-verify.xyz']);
    expect(result.matchedBrands).toEqual([]);
    expect(result.mismatchedBrands).toContain('State Bank of India (SBI)');
  });

  it('an official decoy link does not cancel a fake link, and every link is checked', () => {
    const result = analyseClaimVsProof(
      'SBI notice: general info at https://sbi.co.in/alerts and verify your account at https://sbi-verify.xyz/login',
    );
    expect(result.proofDomains).toEqual(expect.arrayContaining(['sbi.co.in', 'sbi-verify.xyz']));
    expect(result.matchedBrands).toEqual([]);
    expect(result.mismatchedBrands).toContain('State Bank of India (SBI)');
    expect(result.explanation).toMatch(/does not cancel/);
  });

  it('uses each resolved final domain, so a shortener to the official site matches but a second fake link still mismatches', () => {
    const resolved = [{ submittedUrl: 'https://bit.ly/sbi-alert', finalUrl: 'https://sbi.co.in/alerts', redirectChain: ['https://bit.ly/sbi-alert', 'https://sbi.co.in/alerts'] }];
    const ok = analyseClaimVsProof('SBI alert: details at bit.ly/sbi-alert', { resolvedLinks: resolved });
    expect(ok.matchedBrands).toContain('State Bank of India (SBI)');
    const bad = analyseClaimVsProof('SBI alert: details at bit.ly/sbi-alert and verify at https://sbi-verify.xyz', { resolvedLinks: resolved });
    expect(bad.mismatchedBrands).toContain('State Bank of India (SBI)');
    expect(bad.nonOfficialDomains).toEqual(['sbi-verify.xyz']);
  });

  it('extracts bare shortener/support domains and IP hosts as proof domains', () => {
    expect(extractUrls('open bit.ly/abc123 or evil.support/login now')).toEqual(
      expect.arrayContaining(['https://bit.ly/abc123', 'https://evil.support/login']),
    );
    const ip = analyseClaimVsProof('SBI alert: verify at 185.220.1.5/login');
    expect(ip.proofDomains).toEqual(['185.220.1.5']);
    expect(ip.mismatchedBrands).toContain('State Bank of India (SBI)');
    expect(registrableDomain('185.220.1.5')).toBe('185.220.1.5');
  });

  it('an email address is not link proof', () => {
    const result = analyseClaimVsProof('SBI: write to support@sbi.co.in or verify at https://sbi-verify.xyz');
    expect(result.proofDomains).toEqual(['sbi-verify.xyz']);
    expect(result.mismatchedBrands).toContain('State Bank of India (SBI)');
  });
});

describe('danger negation on every match', () => {
  it.each([
    'Do not delay, share your OTP now.',
    'Do not ignore this: share your OTP with our officer.',
    'Never mind the warning, tell me your PIN.',
    'Your account will not be blocked if you share the OTP with us.',
    'Do not forget to provide your CVV to the officer.',
    'Der mat karo, OTP batao abhi.',
    'Never share your OTP with anyone, share only with our bank officer.',
    'SBI will never ask for your OTP. Now share your OTP to stop the block.',
  ])('still flags the instruction: %s', (text) => {
    expect(analyseClaimVsProof(text).dangerActions.map((d) => d.action)).toContain('Share OTP / PIN / CVV');
  });

  it.each([
    'SBI will not ask for your OTP or PIN.',
    'No one from the bank will ask you to share your OTP.',
    'Do not, under any circumstances, share your OTP.',
    'Share your OTP with no one.',
    'OTP kisi ko mat batao.',
    'Kabhi bhi OTP share nahi karna.',
    'OTP kisi ko nahi batana hai.',
    'Bank staff will never ask for screen sharing or remote access.',
    'Never install an APK from a message link.',
  ])('does not flag the genuine warning: %s', (text) => {
    expect(analyseClaimVsProof(text).dangerActions).toEqual([]);
  });

  it('checks later matches of the same rule, not just the first', () => {
    const result = analyseClaimVsProof('Never install AnyDesk for strangers. Now install AnyDesk and start screen sharing with me.');
    expect(result.dangerActions.map((d) => d.action)).toContain('Screen-share / remote access');
  });

  it.each([
    'Please provide the OTP to our officer.',
    'Confirm your PIN on this call.',
    'Read out the OTP you received.',
    'OTP batao, account band ho jayega.',
    'CVV bhejo jaldi.',
  ])('flags danger verb variants: %s', (text) => {
    expect(analyseClaimVsProof(text).dangerActions.map((d) => d.action)).toContain('Share OTP / PIN / CVV');
  });

  it('entering an OTP in the official app is not a danger action, entering a PIN on a fake site is', () => {
    expect(analyseClaimVsProof('SBI: enter the OTP in the official app. Details https://sbi.co.in').dangerActions).toEqual([]);
    expect(analyseClaimVsProof('Open your banking app and enter the OTP shown there to confirm this payment.').dangerActions).toEqual([]);
    const fake = analyseClaimVsProof('SBI: enter your PIN at https://sbi-verify.xyz/login');
    expect(fake.dangerActions.map((d) => d.action)).toContain('Share OTP / PIN / CVV');
    expect(fake.verdict).toBe('High risk');
  });

  it('softens Amazon delivery OTP and in-app UPI approval only when the link matches', () => {
    expect(analyseClaimVsProof('Amazon: share the delivery OTP with the delivery partner. Track at https://amazon.in/orders').dangerActions).toEqual([]);
    expect(analyseClaimVsProof('Amazon: share the delivery OTP now at https://amazon-prize.click').dangerActions.length).toBeGreaterThan(0);
    expect(analyseClaimVsProof('PhonePe: approve the UPI payment request in the PhonePe app. https://phonepe.com').dangerActions).toEqual([]);
    expect(analyseClaimVsProof('PhonePe: approve the UPI collect request to receive your refund. https://phonepe.com').dangerActions.map((d) => d.action)).toContain('Approve a UPI collect / payment request');
  });

  it('collecting a cheque is not a UPI collect request', () => {
    // False positive found on the Kavach/Ushaar real test sets.
    expect(analyseClaimVsProof('Pls confirm the time to collect the cheque.').dangerActions).toEqual([]);
    expect(analyseClaimVsProof('Please approve the collect request to receive your refund.').dangerActions.map((d) => d.action)).toContain('Approve a UPI collect / payment request');
  });
});

describe('primary claim only and alias context gates', () => {
  it('a regulator cited in guidelines is a mention, not a mismatch', () => {
    const result = analyseClaimVsProof('SBI alert as per RBI guidelines: your statement is at https://sbi.co.in/statements');
    expect(result.claimedBrands.map((b) => b.name)).toEqual(['State Bank of India (SBI)']);
    expect(result.mentionedBrands).toContain('Reserve Bank of India (RBI)');
    expect(result.matchedBrands).toContain('State Bank of India (SBI)');
    expect(result.mismatchedBrands).toEqual([]);
  });

  it('a second brand in a comparison is not the claim', () => {
    const result = analyseClaimVsProof('HDFC Bank offer, better than SBI for savings. Details at https://hdfcbank.com/offers');
    expect(result.claimedBrands.map((b) => b.name)).toEqual(['HDFC Bank']);
    expect(result.mismatchedBrands).toEqual([]);
  });

  it.each([
    ['Bob sent you money, see https://amazon.in/orders', []],
    ['The x-axis of rotation is shown at https://example.com/graph', []],
    ['Amazon rainforest tour photos are at https://example.com/tour', []],
  ])('does not claim a brand from a name/geometry/rainforest: %s', (text, expected) => {
    const result = analyseClaimVsProof(text);
    expect(result.claimedBrands.map((b) => b.name)).toEqual(expected);
    expect(result.mismatchedBrands).toEqual([]);
  });

  it('still claims BOB and Axis Bank in banking context', () => {
    expect(analyseClaimVsProof('BOB alert: your account statement is at https://bankofbaroda.in').matchedBrands).toContain('Bank of Baroda');
    expect(analyseClaimVsProof('Axis Bank: your card statement is at https://axisbank.com').matchedBrands).toContain('Axis Bank');
  });

  it.each(['S B I alert: verify at https://sbi-verify.xyz', 'S.B.I alert: verify at https://sbi-verify.xyz', 'StateBank alert: verify at https://sbi-verify.xyz'])(
    'reads typed brand variants in text mode: %s',
    (text) => {
      expect(analyseClaimVsProof(text).mismatchedBrands).toContain('State Bank of India (SBI)');
    },
  );
});

describe('registry sub-brands', () => {
  it.each([
    ['SBI Life: your policy document is at https://sbilife.co.in/policy', 'State Bank of India (SBI)'],
    ['HDFC Life: premium receipt at https://hdfclife.com/receipt', 'HDFC Bank'],
    ['Kotak Securities: contract note at https://kotaksecurities.com/notes', 'Kotak Mahindra Bank'],
    ['ICICI Prudential Life: policy servicing at https://iciciprulife.com/service', 'ICICI Bank'],
    ['Paytm Payments Bank: account update at https://paytmbank.com/update', 'Paytm'],
    ['WhatsApp: chat with us at https://wa.me/919999999999', 'WhatsApp'],
  ])('matches genuine sub-brand domain: %s', (text, brand) => {
    const result = analyseClaimVsProof(text);
    expect(result.matchedBrands).toContain(brand);
    expect(result.mismatchedBrands).toEqual([]);
  });
});

describe('photo fuzzy OCR and URL-token brands', () => {
  it.each(['SEI Alert: share the OTP, verify at https://sbi-kyc-verify.example', '5BI Alert: share the OTP, verify at https://sbi-kyc-verify.example', 'S8I Alert: share the OTP, verify at https://sbi-kyc-verify.example'])(
    'reads a fuzzy SBI wordmark: %s',
    (text) => {
      const result = analyseClaimVsProof(text, { source: 'photo' });
      expect(result.photoBrand?.detectedBrands.map((b) => b.name)).toContain('State Bank of India (SBI)');
      expect(result.photoBrand?.detectedBrands[0]?.source).toBe('screenshot-text');
      expect(result.mismatchedBrands).toContain('State Bank of India (SBI)');
    },
  );

  it('a brand that only appears inside the link is not a screenshot brand claim', () => {
    const result = analyseClaimVsProof('Share the OTP and verify at https://sbi-kyc-verify.example', { source: 'photo' });
    expect(result.photoBrand?.detectedBrands).toEqual([]);
    expect(result.claimedBrands).toEqual([]);
    expect(result.dangerActions.map((d) => d.action)).toContain('Share OTP / PIN / CVV');
  });
});

describe('weak sender cues', () => {
  it('a transfer notice linking to the destination bank is not a mismatch', () => {
    const result = analyseClaimVsProof('Transfer from SBI to HDFC Bank done. View receipt at https://hdfcbank.com/receipt');
    expect(result.mismatchedBrands).toEqual([]);
    expect(result.matchedBrands).toContain('HDFC Bank');
  });

  it('a strong sender claim linking elsewhere still mismatches', () => {
    const result = analyseClaimVsProof('SBI alert: verify your account at https://hdfcbank.com/verify');
    expect(result.mismatchedBrands).toContain('State Bank of India (SBI)');
  });
});

describe('expanded registry and .bank.in namespace', () => {
  it.each([
    ['Canara Bank: statement ready at https://canarabank.bank.in/statements', 'Canara Bank'],
    ['Yes Bank: card alert, details at https://yes.bank.in/alerts', 'Yes Bank'],
    ['Zerodha: contract note at https://zerodha.com/notes', 'Zerodha'],
    ['DigiLocker: document issued, view at https://digilocker.gov.in', 'DigiLocker'],
    ['PM-KISAN: instalment status at https://pmkisan.gov.in', 'PM-KISAN'],
    ['SBI: statement ready at https://sbi.bank.in/statements', 'State Bank of India (SBI)'],
  ])('matches genuine new-registry domain: %s', (text, brand) => {
    const result = analyseClaimVsProof(text);
    expect(result.matchedBrands).toContain(brand);
    expect(result.mismatchedBrands).toEqual([]);
  });

  it('another bank\'s .bank.in domain is still a mismatch, not a shared match', () => {
    const result = analyseClaimVsProof('HDFC Bank alert: verify your account at https://sbi.bank.in/verify');
    expect(result.mismatchedBrands).toContain('HDFC Bank');
    expect(result.nonOfficialDomains).toContain('sbi.bank.in');
  });

  it('fake domain claiming a new-registry brand mismatches', () => {
    expect(analyseClaimVsProof('Groww: KYC expired, update at https://groww-kyc.xyz/update').mismatchedBrands).toContain('Groww');
    expect(analyseClaimVsProof('Ayushman Bharat: card ready, download at https://ayushman-card.click').mismatchedBrands).toContain('Ayushman Bharat (PM-JAY)');
  });

  it('ambiguous aliases need context: Bhim the person, cred slang', () => {
    expect(analyseClaimVsProof('Bhim is coming for lunch tomorrow, bring the files.').claimedBrands).toEqual([]);
    expect(analyseClaimVsProof('that video has no cred at all, ignore it').claimedBrands).toEqual([]);
  });
});

describe('new danger actions', () => {
  it.each([
    ['Loan approved. Pay the processing fee first to release the amount.', 'Pay a fee/deposit first'],
    ['CBI officer: you are under digital arrest, do not disconnect the call.', 'Stay on the call'],
    ['Move your balance to the RBI safe account for verification.', 'Transfer money to a'],
    ['WhatsApp your Aadhaar card photo to complete KYC.', 'Share Aadhaar'],
    ['Dial **21*9876543210# to activate call protection.', 'Dial a call-forwarding code'],
    ['Pay the penalty using a Google Play gift card and share the code.', 'Pay by gift card'],
  ])('flags: %s', (text, actionStart) => {
    const actions = analyseClaimVsProof(text).dangerActions.map((d) => d.action);
    expect(actions.some((a) => a.startsWith(actionStart))).toBe(true);
  });

  it.each([
    'HDFC Bank: the processing fee of Rs 500 will be deducted from your loan amount. Details at https://hdfc.bank.in',
    'SBI awareness: never pay a processing fee first to release a loan. Report at https://sbi.bank.in',
    'Beware of digital arrest scams: police will never arrest you over a video call.',
    'Never share your Aadhaar card photo with anyone. UIDAI details: https://uidai.gov.in',
    'Your parcel will be delivered tomorrow, please keep your phone reachable.',
  ])('does not flag genuine/warning text: %s', (text) => {
    expect(analyseClaimVsProof(text).dangerActions).toEqual([]);
  });
});

describe('danger pattern expansions', () => {
  it.each([
    'Share your MPIN to verify the account.',
    'Tell me the verification code you received.',
    'Enter your UPI PIN to receive the refund.',
    'Install RustDesk so our officer can check your phone.',
  ])('flags: %s', (text) => {
    expect(analyseClaimVsProof(text).dangerActions.length).toBeGreaterThan(0);
  });
  it('genuine enter-OTP-in-app still softened', () => {
    expect(analyseClaimVsProof('Open your banking app and enter the OTP shown there to confirm this payment.').dangerActions).toEqual([]);
  });
});

describe('registry integrity', () => {
  it('no alias belongs to two different brands and no domain is shared', () => {
    const aliasOwner = new Map<string, string>();
    const domainOwner = new Map<string, string>();
    for (const brand of officialRegistry) {
      for (const alias of brand.aliases) {
        const key = alias.toLowerCase();
        const owner = aliasOwner.get(key);
        expect(owner === undefined || owner === brand.name, `alias "${alias}" claimed by ${owner} and ${brand.name}`).toBe(true);
        aliasOwner.set(key, brand.name);
      }
      for (const domain of brand.domains) {
        const owner = domainOwner.get(domain);
        expect(owner === undefined || owner === brand.name, `domain "${domain}" claimed by ${owner} and ${brand.name}`).toBe(true);
        domainOwner.set(domain, brand.name);
      }
    }
  });

  it.each([
    ['ECI: voter ID update details at https://eci.gov.in/update', 'Election Commission of India (ECI)'],
    ['NSE: demat verification notice at https://nseindia.com', 'NSE'],
    ['DTDC: parcel tracking update at https://dtdc.in/track', 'DTDC'],
    ['BSNL: broadband bill generated, view at https://bsnl.co.in', 'BSNL'],
    ['UMANG: certificate service update at https://umang.gov.in', 'UMANG'],
    ['Parivahan: licence application status at https://parivahan.gov.in', 'Parivahan'],
  ])('genuine message claims its own brand, not Parivahan: %s', (text, brand) => {
    const result = analyseClaimVsProof(text);
    expect(result.claimedBrands.map((b) => b.name)).toContain(brand);
    expect(result.mismatchedBrands).toEqual([]);
    expect(result.verdict).toBe('No red flag found');
  });

  it('fake ECI domain still mismatches against ECI itself', () => {
    const result = analyseClaimVsProof('ECI: voter ID update mandatory at https://eci-update.xyz/form');
    expect(result.mismatchedBrands).toContain('Election Commission of India (ECI)');
  });
});

describe('genuine delivery OTP and in-app KYC softenings', () => {
  it.each([
    'Myntra order delivery: executive is nearby. Delivery OTP 482913 share pannavum. Do not pay extra charges.',
    'Paytm: KYC pending. Open the official Paytm app, go to profile, and upload your Aadhaar card photo there.',
  ])('does not flag: %s', (text) => {
    expect(analyseClaimVsProof(text).dangerActions).toEqual([]);
  });

  it.each([
    // No code supplied in the message: asking for a delivery OTP is the scam.
    'Share the delivery OTP with our executive to confirm your parcel.',
    // Mismatched link cancels the in-app courtesy.
    'Paytm: upload your Aadhaar card photo in the app via https://paytm-kyc.xyz/upload',
    'Amazon: delivery OTP 482913 share now at https://amazon-prize.click',
  ])('still flags: %s', (text) => {
    expect(analyseClaimVsProof(text).dangerActions.length).toBeGreaterThan(0);
  });
});

describe('global and extra Indian registry brands', () => {
  it.each([
    ['Google: account locked, verify now at https://google-verify.xyz', 'Google'],
    ['DHL: parcel held at customs, pay at https://dhl-customs.click', 'DHL'],
    ['Apple: iCloud account locked, unlock at https://apple-id-verify.top', 'Apple'],
    ['Netflix: payment failed, update billing at https://netflix-billing.xyz', 'Netflix'],
    ['Microsoft: account suspended, verify at https://microsoft-verify.click', 'Microsoft'],
    ['NSDL: demat KYC expired, update at https://nsdl-kyc.xyz', 'NSDL'],
    ['Dream11: wallet bonus expiring, claim at https://dream11-bonus.click', 'Dream11'],
  ])('fake domain mismatches: %s', (text, brand) => {
    expect(analyseClaimVsProof(text).mismatchedBrands).toContain(brand);
  });

  it.each([
    ['Google: security alert, review activity at https://google.com/alerts', 'Google'],
    ['DHL: parcel out for delivery, track at https://dhl.com/track', 'DHL'],
    ['Netflix: new sign-in to your account, details at https://netflix.com/account', 'Netflix'],
    ['Ola: your cab ride is booked, details at https://olacabs.com/rides', 'Ola'],
  ])('genuine domain matches: %s', (text, brand) => {
    const result = analyseClaimVsProof(text);
    expect(result.matchedBrands).toContain(brand);
    expect(result.mismatchedBrands).toEqual([]);
  });

  it.each([
    'I ate an apple for lunch, meeting at 5.',
    'Google it and send me the link please.',
    'Ola! Long time no see, how are you?',
  ])('everyday wording is not a brand claim: %s', (text) => {
    expect(analyseClaimVsProof(text).claimedBrands).toEqual([]);
  });
});

describe('overnight danger pattern additions', () => {
  it.each([
    ['Sir, what is the OTP you received? Tell me quickly.', 'Share OTP'],
    ['OTP bhej dijiye, account band ho jayega.', 'Share OTP'],
    ['Send me the one-time password now.', 'Share OTP'],
    ['Pay 500 USDT to release your frozen trading account.', 'Pay in crypto'],
    ['Send 0.1 BTC and receive 0.2 BTC back within one hour.', 'Pay in crypto'],
    ['If the bank asks, say this is a family payment. Do not tell the bank the real purpose.', 'Lie to the bank'],
    ['Turn off your antivirus and disable security protection, then login.', 'Turn off antivirus'],
    ['Your SIM will be blocked in 2 hours. Press 1 to talk to the TRAI officer.', 'Press a key'],
    ['Download this .exe file and run it to fix your bank app.', 'Install an APK'],
  ])('flags: %s', (text, actionStart) => {
    const actions = analyseClaimVsProof(text).dangerActions.map((d) => d.action);
    expect(actions.some((a) => a.startsWith(actionStart))).toBe(true);
  });

  it.each([
    'You sent 0.1 BTC to your wallet. Transaction confirmed.',
    'Never pay in crypto to release a frozen account; report such calls.',
    'Never disable your antivirus for anyone who calls you.',
    'Press 1 for English, press 2 for Hindi.',
    'Microsoft: download the installer setup.msi from https://microsoft.com/download',
    'Beware: fraudsters say your SIM will be blocked and ask you to press 1 for an officer. It is a scam.',
  ])('does not flag genuine/warning text: %s', (text) => {
    expect(analyseClaimVsProof(text).dangerActions).toEqual([]);
  });
});

describe('external-set false positive fixes', () => {
  it.each([
    'Ungal SBI account debited towards Amazon pay. Indha transaction-kaga ungaloda OTP yarukkum share pannadheenga.',
    'Mee OTP evariki share cheyyakandi, bank adagadu.',
    'Axis Bank Update: netbanking login from IP address 192.168.1.45. Neenga illana password change pannunga.',
    'Payment reminder: Rs 3,050 due. Pay via BHIM UPI or visit https://www.bharti.com/pay',
  ])('does not flag genuine text: %s', (text) => {
    const result = analyseClaimVsProof(text);
    expect(result.dangerActions).toEqual([]);
    expect(result.mismatchedBrands).toEqual([]);
  });

  it('public IP link is still a mismatched proof domain', () => {
    const result = analyseClaimVsProof('SBI alert: verify your account at 185.220.1.5/login');
    expect(result.mismatchedBrands).toContain('State Bank of India (SBI)');
  });

  it('BHIM as sender with a fake link still mismatches', () => {
    const result = analyseClaimVsProof('BHIM UPI alert: verify your account at https://bhim-verify.xyz');
    expect(result.mismatchedBrands).toContain('BHIM UPI');
  });
});

describe('merchant-domain and casual-mention precision (overnight loop hour 3)', () => {
  it.each([
    'SBI: Rs 1,499 debited from your account towards Amazon purchase. Order details https://amazon.in/orders',
    'HDFC Bank: Rs 899 spent on your card at Swiggy. View order https://swiggy.com/orders',
    'Hey, I ordered shoes from Myntra yesterday, but this one on https://amazon.in/dp/123 looks better',
    'TRAI: report spam calls on https://trai.gov.in or Sanchar Saathi app.',
  ])('does not flag genuine merchant/casual text: %s', (text) => {
    const result = analyseClaimVsProof(text);
    expect(result.mismatchedBrands).toEqual([]);
    expect(result.verdict).toBe('No red flag found');
  });

  it.each([
    'SBI alert: verify your Amazon refund by sharing OTP at https://amazon.in/refund',
    'SBI: your account blocked. Verify at https://amazon.in/verify and share OTP',
    'Myntra: claim refund at https://amazon.in/claim',
    'SBI: Rs 1,499 debited towards Amazon purchase. Verify at https://amazon-verify.xyz/orders',
  ])('action framing or a fake merchant domain still mismatches: %s', (text) => {
    expect(analyseClaimVsProof(text).mismatchedBrands.length).toBeGreaterThan(0);
  });
});

describe('OTP gerund instructions vs gerund warnings', () => {
  it.each([
    'Verify your refund by sharing the OTP with our officer.',
    'Complete verification by telling us the OTP you received.',
  ])('flags gerund instruction: %s', (text) => {
    expect(analyseClaimVsProof(text).dangerActions.map((d) => d.action)).toContain('Share OTP / PIN / CVV');
  });

  it.each([
    'Sharing your OTP can empty your bank account. Never do it.',
    'Sharing OTP is dangerous. Banks never ask for it.',
    'By giving your PIN to strangers you risk losing money. Stay alert.',
    'Avoid sharing your OTP with anyone.',
  ])('does not flag gerund warning: %s', (text) => {
    expect(analyseClaimVsProof(text).dangerActions).toEqual([]);
  });
});

describe('awareness messages quoting a fake domain', () => {
  it('quoted fake domain with official link and click warning is not a mismatch', () => {
    const result = analyseClaimVsProof(
      "SBI awareness: fraudsters send messages like 'your account is blocked, share OTP at sbi-verify.xyz'. Never click such links. Report at https://sbi.co.in",
    );
    expect(result.mismatchedBrands).toEqual([]);
    expect(result.dangerActions).toEqual([]);
  });

  it.each([
    "SBI awareness: fraudsters send 'share OTP at sbi-verify.xyz'. Never click such links.",
    'SBI awareness: never click https://sbi-verify.xyz, report at https://sbi.co.in',
  ])('quote without official link, or unquoted fake link, still mismatches: %s', (text) => {
    expect(analyseClaimVsProof(text).mismatchedBrands.length).toBeGreaterThan(0);
  });
});

describe('news-article links about a brand (overnight loop hour 5)', () => {
  it.each([
    'SBI share price rises 3% after Q2 results. Read the full story at https://www.moneycontrol.com/news/sbi-q2',
    'HDFC Bank Q2 profit up 5%, analysts say. Details: https://economictimes.indiatimes.com/hdfc-bank-q2',
    'RBI keeps repo rate unchanged at 6.5%. Read more at https://www.livemint.com/rbi-policy',
    'Zerodha founder explains why demat accounts grew. Interview at https://www.youtube.com/watch?v=abc123',
    'Netflix announces new series, trailer at https://www.youtube.com/watch?v=xyz',
  ])('does not flag a news story about the brand: %s', (text) => {
    const result = analyseClaimVsProof(text);
    expect(result.mismatchedBrands).toEqual([]);
    expect(result.verdict).toBe('No red flag found');
  });

  it.each([
    // Action framing cancels the news courtesy.
    'SBI news: your account blocked, verify at https://www.moneycontrol.com/verify',
    'SBI share price rises. Share your OTP to claim bonus shares at https://www.moneycontrol.com/claim',
    // News framing to an unknown domain still mismatches.
    'SBI share price rises after Q2 results. Read more at https://sbi-news-verify.xyz/story',
    // No news framing: a statement link to a news domain still mismatches.
    'SBI: your statement is ready. View it at https://www.moneycontrol.com/statements',
  ])('action framing or unknown domain still mismatches: %s', (text) => {
    expect(analyseClaimVsProof(text).mismatchedBrands.length).toBeGreaterThan(0);
  });
});

describe('ride and home-service start codes (overnight loop hour 5)', () => {
  it.each([
    'Ola: your driver is arriving. Share OTP 4829 with the driver to start your ride.',
    'Uber: share the PIN 1234 with your driver to start the trip.',
    'Your technician is nearby. Share the start code OTP 7788 with the professional to begin service.',
  ])('does not flag a supplied start code: %s', (text) => {
    expect(analyseClaimVsProof(text).dangerActions).toEqual([]);
  });

  it.each([
    // No code supplied: asking for the OTP is the scam.
    'Ola driver verification: share the OTP with our officer to confirm your ride.',
    // Officer/agent recipient is never the ride courtesy.
    'Share OTP 4829 with our bank officer to start the verification.',
    // A mismatched link cancels the courtesy.
    'Ola: share OTP 4829 with the driver to start your ride. Details https://ola-verify.xyz',
  ])('still flags OTP asks outside the courtesy: %s', (text) => {
    expect(analyseClaimVsProof(text).dangerActions.map((d) => d.action)).toContain('Share OTP / PIN / CVV');
  });
});

describe('official shortlinks and sub-brand domains (overnight loop hour 6)', () => {
  it.each([
    'Razorpay payment link for your course fee: https://rzp.io/l/coursefee',
    'Razorpay: pay invoice 42 at rzp.io/l/abc123',
    'Amazon: track your order https://amzn.to/3abcXYZ',
    'Amazon: track your order at amzn.to/3abcXYZ',
    'Flipkart order shipped. Track https://fkrt.it/abc123',
    'SBI Mutual Fund: SIP debited https://sbimf.com',
    'HDFC Mutual Fund: statement ready https://hdfcfund.com',
    'HDFC Ergo: claim approved https://hdfcergo.com',
    'ICICI Prudential Mutual Fund: folio update https://icicipruamc.com',
    'ICICI Lombard: policy issued https://icicilombard.com',
    'Kotak Mutual Fund: statement https://kotakmf.com',
  ])('does not flag a genuine shortlink/sub-brand link: %s', (text) => {
    const result = analyseClaimVsProof(text);
    expect(result.mismatchedBrands).toEqual([]);
    expect(result.verdict).toBe('No red flag found');
  });

  it.each([
    // Lookalike shortlinks / sub-brand domains still mismatch.
    'Razorpay: refund pending, approve at https://rzp-pay.xyz/refund',
    'Amazon: account locked, verify at https://amzn-verify.xyz and share OTP',
    'SBI Mutual Fund: guaranteed returns, verify at https://sbimf-verify.xyz',
    'HDFC Ergo: claim approved, share OTP at https://hdfcergo-claim.xyz',
  ])('lookalike domains still mismatch: %s', (text) => {
    expect(analyseClaimVsProof(text).mismatchedBrands.length).toBeGreaterThan(0);
  });
});

describe('everyday service brands (overnight loop hour 6)', () => {
  it.each([
    'Zepto: order delivered https://zeptonow.com',
    'BigBasket: groceries arriving https://bigbasket.com',
    'Urban Company: professional assigned https://urbancompany.com',
    'redBus: ticket confirmed https://redbus.in',
    'OYO: booking confirmed https://oyorooms.com',
    'PayU: pay your fees at https://payu.in/fees',
    'Tata Power: bill generated https://tatapower.com',
    'Star Health: policy renewed https://starhealth.in',
  ])('does not flag a genuine service alert: %s', (text) => {
    expect(analyseClaimVsProof(text).verdict).toBe('No red flag found');
  });

  it.each([
    'Zepto refund pending, share OTP to process at https://zepto-refund.xyz',
    'OYO: booking cancelled, claim refund at https://oyo-refund.xyz',
    'PayU: payment failed, update card at https://payu-verify.xyz',
    'Tata Power: bill overdue, pay now at https://tatapower-bill.xyz or connection cut',
  ])('impersonating a newly registered brand now mismatches: %s', (text) => {
    expect(analyseClaimVsProof(text).mismatchedBrands.length).toBeGreaterThan(0);
  });
});

describe('official-service impersonation domains (overnight loop hour 7)', () => {
  it.each([
    'Pay your passport fine immediately at https://passport-pay.com or application cancelled',
    'FASTag blocked, recharge now at https://fastag-recharge.xyz or pay double toll',
    'Property tax overdue, pay now at https://mcgm-tax-pay.xyz to avoid arrest',
    'Passport office: application rejected, pay fine at https://passport-pay.xyz immediately',
    'UPSC result fee pending, pay at https://upsc-result.xyz immediately',
  ])('flags impersonation: %s', (text) => {
    expect(analyseClaimVsProof(text).verdict).not.toBe('No red flag found');
  });

  it.each([
    'We help with passport visa services. Book at https://passport-visa-services.com',
    'FASTag recharge successful. Balance Rs 450. https://ihmcl.co.in',
    'SSC CGL result declared. Check scorecard at https://ssc.gov.in',
    'MCGM property tax receipt generated. Download at https://mcgm.gov.in',
    'Passport appointment scheduled at PSK. https://passportindia.gov.in',
    "Awareness: fraudsters send 'pay fine at passport-pay.xyz'. Never click such links. Official site https://passportindia.gov.in",
    'Aapke SBI account me Rs 5,000 credit hue hain. Balance https://sbi.bank.in',
  ])('does not flag genuine/private-service text: %s', (text) => {
    expect(analyseClaimVsProof(text).verdict).toBe('No red flag found');
  });
});

describe('UNVERIFIABLE proof state (CFET three-state proof)', () => {
  it('genuine-style brand alert through an unresolved generic shortener is UNVERIFIABLE, not a mismatch', () => {
    const result = analyseClaimVsProof('SBI: Rs 5,000 credited to your account. View statement at https://bit.ly/3xAbC');
    expect(result.proofState).toBe('UNVERIFIABLE');
    expect(result.unverifiableDomains).toEqual(['bit.ly']);
    expect(result.mismatchedBrands).toEqual([]);
    expect(result.nonOfficialDomains).toEqual([]);
    expect(result.verdict).toBe('Suspicious');
    expect(result.explanation).toMatch(/could not be verified/);
    expect(result.explanation).not.toMatch(/\bsafe\b/i);
  });

  it.each(['tinyurl.com', 'shorturl.at', 'is.gd', 'rb.gy'])(
    'unresolved %s is unverifiable, not mismatched',
    (domain) => {
      const result = analyseClaimVsProof(`HDFC Bank: your statement is ready https://${domain}/abc123`);
      expect(result.proofState).toBe('UNVERIFIABLE');
      expect(result.mismatchedBrands).toEqual([]);
    },
  );

  it('a shortener resolved to a fake final domain still mismatches', () => {
    const result = analyseClaimVsProof('SBI alert: verify at https://bit.ly/sbi-verify', {
      resolvedLinks: [{ submittedUrl: 'https://bit.ly/sbi-verify', finalUrl: 'https://sbi-verify.xyz/login', redirectChain: ['https://bit.ly/sbi-verify', 'https://sbi-verify.xyz/login'] }],
    });
    expect(result.proofState).toBe('MISMATCH');
    expect(result.mismatchedBrands).toContain('State Bank of India (SBI)');
    expect(result.unverifiableDomains).toEqual([]);
  });

  it('a shortener resolved to the official domain matches', () => {
    const result = analyseClaimVsProof('SBI alert: details at https://bit.ly/sbi-alert', {
      resolvedLinks: [{ submittedUrl: 'https://bit.ly/sbi-alert', finalUrl: 'https://sbi.co.in/alerts', redirectChain: ['https://bit.ly/sbi-alert', 'https://sbi.co.in/alerts'] }],
    });
    expect(result.proofState).toBe('MATCH');
    expect(result.verdict).toBe('No red flag found');
  });

  it('official brand shortlinks are MATCH, not UNVERIFIABLE', () => {
    const result = analyseClaimVsProof('Amazon: track your order at amzn.to/3abcXYZ');
    expect(result.proofState).toBe('MATCH');
    expect(result.unverifiableDomains).toEqual([]);
  });

  it('unverifiable + one danger action does not reach the mismatch+danger verdict', () => {
    const result = analyseClaimVsProof('SBI alert: share the OTP with our officer, details https://bit.ly/abc123');
    expect(result.proofState).toBe('UNVERIFIABLE');
    expect(result.dangerActions.length).toBeGreaterThan(0);
    expect(result.verdict).toBe('Suspicious');
  });

  it('known fake domain remains MISMATCH and official domain remains MATCH', () => {
    expect(analyseClaimVsProof('SBI alert: verify at https://sbi-verify.xyz').proofState).toBe('MISMATCH');
    expect(analyseClaimVsProof('SBI notice is on https://sbi.co.in').proofState).toBe('MATCH');
    expect(analyseClaimVsProof('Team lunch moved to 1 pm tomorrow.').proofState).toBe('NONE');
  });
});

describe('SEBI @valid UPI payee check', () => {
  it('flags investment collection to a personal UPI handle', () => {
    const result = analyseClaimVsProof('Join our SEBI-registered trading group. Pay Rs 10,000 to invest in stocks, send to profits.king@okaxis');
    expect(result.payeeCheck.state).toBe('NON_VALIDATED');
    expect(result.payeeCheck.nonValidatedUpiIds).toContain('profits.king@okaxis');
    expect(result.dangerActions.some((d) => d.action.includes('non-@valid'))).toBe(true);
    expect(result.verdict).not.toBe('No red flag found');
  });

  it('flags a broker claim collecting to a non-@valid handle', () => {
    const result = analyseClaimVsProof('Zerodha: add funds to your demat account, pay to zerodha.funds@okhdfcbank');
    expect(result.payeeCheck.state).toBe('NON_VALIDATED');
  });

  it('accepts validated broker and mutual-fund handles', () => {
    const broker = analyseClaimVsProof('Zerodha: add funds to your demat account, pay to zerodha.brk@validhdfc');
    expect(broker.payeeCheck.state).toBe('VALIDATED');
    expect(broker.dangerActions.some((d) => d.action.includes('@valid'))).toBe(false);
    const mf = analyseClaimVsProof('Your mutual fund SIP is due. Pay to hdfcmf.mf@validicici');
    expect(mf.payeeCheck.state).toBe('VALIDATED');
    expect(mf.verdict).toBe('No red flag found');
  });

  it('a validated decoy does not cancel a personal payee', () => {
    const result = analyseClaimVsProof('Invest with our SEBI-registered firm. Pay to firm.brk@validhdfc or faster to agent.personal@paytm');
    expect(result.payeeCheck.state).toBe('NON_VALIDATED');
    expect(result.payeeCheck.validatedUpiIds).toContain('firm.brk@validhdfc');
  });

  it('personal payments without investment context are not applicable', () => {
    const rent = analyseClaimVsProof('Pay this month rent Rs 15,000 to landlord@okhdfcbank please');
    expect(rent.payeeCheck.state).toBe('NOT_APPLICABLE');
    expect(rent.verdict).toBe('No red flag found');
    const credit = analyseClaimVsProof('PhonePe: Rs 500 received from rahul@okaxis via UPI. No action needed.');
    expect(credit.payeeCheck.state).toBe('NOT_APPLICABLE');
  });

  it('emails are not UPI IDs', () => {
    const result = analyseClaimVsProof('Zerodha support: write to support@zerodha.com about your demat account, do not pay anyone.');
    expect(result.payeeCheck.upiIds).toEqual([]);
    expect(result.payeeCheck.state).toBe('NOT_APPLICABLE');
  });

  it('awareness warning quoting a scammer payee is not flagged', () => {
    const result = analyseClaimVsProof("Awareness: fraudsters say 'pay to invest, send money to profits@okaxis'. Never pay to a personal UPI ID. Registered brokers use @valid handles.");
    expect(result.dangerActions.some((d) => d.action.includes('non-@valid'))).toBe(false);
  });
});
