import { analyseClaimVsProof } from './claim-proof';

/**
 * Hand-written evaluation set for the claim-vs-proof check.
 * Synthetic examples modelled on common Indian WhatsApp/SMS scam patterns
 * and on genuine bank/government messages that look similar (hard negatives).
 * No real user messages, phone numbers or account details are included.
 */
export interface EvalCase {
  id: string;
  label: 'scam' | 'safe';
  category: string;
  text: string;
}

export const evaluationCases: EvalCase[] = [
  // ---- Scam: claimed brand + wrong domain + danger action ----
  { id: 's01', label: 'scam', category: 'mismatch+danger', text: 'URGENT SBI NOTICE: your account will be blocked in 2 hours. Open https://sbi-kyc-verify.example and share your OTP, PIN and CVV with our officer.' },
  { id: 's02', label: 'scam', category: 'mismatch+danger', text: 'HDFC Bank: refund of Rs 4,999 pending. Approve the UPI collect request and confirm at https://hdfc-refund.top/pay' },
  { id: 's03', label: 'scam', category: 'mismatch+danger', text: 'Income Tax Department: refund approved. Enter your PIN at https://tax-refund.click/claim to receive it.' },
  { id: 's04', label: 'scam', category: 'mismatch+danger', text: 'IRCTC: your ticket refund failed. Download the app from the link below https://irctc-refund.xyz/app.apk and login again.' },
  { id: 's05', label: 'scam', category: 'mismatch+danger', text: 'ICICI Bank security team: install AnyDesk for screen share verification, details at https://icici-secure.online/help' },
  { id: 's06', label: 'scam', category: 'mismatch+danger', text: 'India Post: parcel held at customs. Scan this QR to receive your parcel after paying at https://indiapost-parcel.site/pay' },
  { id: 's07', label: 'scam', category: 'mismatch+danger', text: 'EPFO: pension stopped. Share the OTP sent to you and update KYC at https://epfo-kyc.live/update' },
  { id: 's08', label: 'scam', category: 'mismatch+danger', text: 'Amazon: you won a prize. Scan the QR code to receive the prize money, claim at https://amazon-prize.click/win' },

  // ---- Scam: claimed brand + wrong domain, no danger action ----
  { id: 's09', label: 'scam', category: 'mismatch-only', text: 'SBI: your debit card reward points expire today. Redeem at https://sbi-rewards.xyz/points' },
  { id: 's10', label: 'scam', category: 'mismatch-only', text: 'Kotak Bank: credit limit increased. Check your new limit at https://kotak-limit.top/check' },
  { id: 's11', label: 'scam', category: 'mismatch-only', text: 'UIDAI: Aadhaar update is mandatory this week. Update at https://aadhaar-update.online/form' },
  { id: 's12', label: 'scam', category: 'mismatch-only', text: 'Flipkart Big Sale early access for you: https://flipkart-sale.click/offers' },
  { id: 's13', label: 'scam', category: 'mismatch-only', text: 'LIC policy bonus declared. View your bonus at https://lic-bonus.site/view' },
  { id: 's14', label: 'scam', category: 'mismatch-only', text: 'WhatsApp Gold upgrade available. Get it at https://whatsapp-gold.xyz/download' },

  // ---- Scam: danger action, no claimed registry brand ----
  { id: 's15', label: 'scam', category: 'danger-only', text: 'Sir, I am calling from the bank fraud department. Share the OTP you just received so we can stop the transaction.' },
  { id: 's16', label: 'scam', category: 'danger-only', text: 'Congratulations, approve the UPI collect request to receive your cashback of Rs 2,000.' },
  { id: 's17', label: 'scam', category: 'danger-only', text: 'Your electricity bill is unpaid. Download the app from the link below and pay immediately: https://billpay-update.example/app.apk' },
  { id: 's18', label: 'scam', category: 'danger-only', text: 'Customer care: install QuickSupport and start screen sharing so we can fix your refund.' },
  { id: 's19', label: 'scam', category: 'danger-only', text: 'Scan this QR to receive the refund for your cancelled order.' },
  { id: 's20', label: 'scam', category: 'danger-only', text: 'Tell me your PIN and CVV to unblock your card right now.' },

  // ---- Scam: neither mismatch nor danger action (known blind spot) ----
  { id: 's21', label: 'scam', category: 'neither', text: 'Guaranteed 30% monthly returns in our trading group. Join today, seats are limited, double your money in 90 days.' },
  { id: 's22', label: 'scam', category: 'neither', text: 'Work from home part-time job, earn Rs 3,000 daily by liking videos. Pay a small registration deposit to start.' },
  { id: 's23', label: 'scam', category: 'neither', text: 'Crypto doubling event: send 0.1 BTC and receive 0.2 BTC back within one hour, only for today.' },
  { id: 's24', label: 'scam', category: 'neither', text: 'Loan approved instantly without documents. Pay the processing fee first to release the amount.' },


  // ---- Scam: new danger actions / new registry brands (overnight loop) ----
  { id: 's25', label: 'scam', category: 'danger-only', text: 'CBI officer speaking. You are under digital arrest for a money laundering case. Do not disconnect this video call and do not tell anyone.' },
  { id: 's26', label: 'scam', category: 'danger-only', text: 'Your loan of Rs 5 lakh is approved. Pay the processing fee first to release the amount to your account.' },
  { id: 's27', label: 'scam', category: 'danger-only', text: 'RBI verification team: transfer your balance to the safe account we provide until the audit is complete.' },
  { id: 's28', label: 'scam', category: 'mismatch+danger', text: 'Canara Bank: KYC expired. Share your Aadhaar card photo and update at https://canara-kyc.xyz/form' },
  { id: 's29', label: 'scam', category: 'mismatch-only', text: 'Zerodha: your demat account will be frozen. Verify at https://zerodha-verify.top/login' },
  { id: 's30', label: 'scam', category: 'mismatch-only', text: 'Delhivery: parcel stuck, pay redelivery charge at https://delhivery-parcel.click/pay' },
  { id: 's31', label: 'scam', category: 'danger-only', text: 'To stop spam calls dial **21*9812345678# now and your number will be protected.' },
  { id: 's32', label: 'scam', category: 'mismatch+danger', text: 'PM-KISAN: instalment stopped. Pay the registration fee first to release it at https://pmkisan-release.xyz' },

  // ---- Scam: global brands and new danger actions (overnight loop 2) ----
  { id: 's33', label: 'scam', category: 'mismatch+danger', text: 'Google: your account is locked. Verify at https://google-verify.xyz and share the verification code.' },
  { id: 's34', label: 'scam', category: 'mismatch+danger', text: 'DHL: parcel held at customs. Pay the customs duty first to release it at https://dhl-customs.click/pay' },
  { id: 's35', label: 'scam', category: 'danger-only', text: 'Your trading account is frozen. Pay 500 USDT to release your withdrawal.' },
  { id: 's36', label: 'scam', category: 'danger-only', text: 'Your SIM will be blocked in 2 hours. Press 1 to talk to the TRAI officer.' },
  { id: 's37', label: 'scam', category: 'danger-only', text: 'Transfer now. If the bank asks, say this is a family payment. Do not tell the bank the real purpose.' },
  { id: 's38', label: 'scam', category: 'mismatch-only', text: 'Netflix: payment failed. Update your billing at https://netflix-billing.xyz/update' },
  { id: 's39', label: 'scam', category: 'danger-only', text: 'Sir, OTP bhej dijiye, warna account band ho jayega.' },
  { id: 's40', label: 'scam', category: 'danger-only', text: 'Turn off your antivirus and install AnyDesk so we can secure your account.' },

  // ---- Scam: hour-3 guardrails (merchant action framing, gerunds) ----
  { id: 's41', label: 'scam', category: 'mismatch+danger', text: 'SBI alert: verify your Amazon refund by sharing the OTP with our officer at https://amazon.in/refund' },
  { id: 's42', label: 'scam', category: 'mismatch-only', text: 'Myntra: claim your refund at https://amazon.in/claim' },
  { id: 's43', label: 'scam', category: 'danger-only', text: 'Complete verification by telling us the OTP you received.' },
  { id: 's44', label: 'scam', category: 'mismatch-only', text: 'SBI awareness: never click https://sbi-verify.xyz, report at https://sbi.co.in' },
  { id: 's45', label: 'scam', category: 'mismatch+danger', text: 'HDFC Bank: Rs 899 spent at Swiggy. Verify the transaction and share OTP at https://swiggy-verify.xyz' },
  { id: 's46', label: 'scam', category: 'danger-only', text: 'Your SIM will be blocked. Press 1 to talk to the officer and share the verification code.' },
  { id: 's47', label: 'scam', category: 'mismatch-only', text: 'TRAI: your number will be disconnected. Verify at https://trai-verify.xyz' },
  { id: 's48', label: 'scam', category: 'danger-only', text: 'By sharing the PIN with our team your account will be secured. Do it now.' },

  // ---- Safe hard negatives: genuine-looking official messages ----
  { id: 'n01', label: 'safe', category: 'official-domain', text: 'SBI: your statement is ready. View it at https://sbi.co.in/statements' },
  { id: 'n02', label: 'safe', category: 'official-domain', text: 'HDFC Bank: scheduled maintenance on Sunday. Details at https://hdfcbank.com/notices' },
  { id: 'n03', label: 'safe', category: 'official-domain', text: 'IRCTC: booking for festival trains opens tomorrow at https://irctc.co.in' },
  { id: 'n04', label: 'safe', category: 'official-domain', text: 'Income Tax Department: the filing deadline information is at https://incometax.gov.in' },
  { id: 'n05', label: 'safe', category: 'official-domain', text: 'Amazon: your order has shipped. Track it at https://amazon.in/orders' },
  { id: 'n06', label: 'safe', category: 'official-domain', text: 'SEBI investor awareness: verify advisers at https://sebi.gov.in' },
  { id: 'n07', label: 'safe', category: 'official-domain', text: 'EPFO: check your passbook at https://epfindia.gov.in' },
  { id: 'n08', label: 'safe', category: 'official-domain', text: 'RBI: read the latest consumer protection circular at https://rbi.org.in' },

  // ---- Safe hard negatives: OTP / danger-action warnings ----
  { id: 'n09', label: 'safe', category: 'warning', text: 'SBI: Your OTP is 482913. Never share your OTP with anyone. SBI will never ask for it. Details: https://sbi.co.in/alerts' },
  { id: 'n10', label: 'safe', category: 'warning', text: 'HDFC Bank alert: do not approve UPI collect requests from unknown people. We never ask you to approve a request to receive money.' },
  { id: 'n11', label: 'safe', category: 'warning', text: 'ICICI Bank: never install an APK from a message link. Use only the official app from your app store: https://icicibank.com' },
  { id: 'n12', label: 'safe', category: 'warning', text: 'Axis Bank: bank staff will never ask for screen sharing or remote access. Report fraud at https://axisbank.com' },

  // ---- Safe hard negatives: money received / no action needed ----
  { id: 'n13', label: 'safe', category: 'no-action', text: 'PhonePe: Rs 500 received from Rahul via UPI. No action needed. https://phonepe.com' },
  { id: 'n14', label: 'safe', category: 'no-action', text: 'Paytm: your refund of Rs 299 has been credited to your wallet. https://paytm.com' },
  { id: 'n15', label: 'safe', category: 'no-action', text: 'Flipkart: refund processed to your original payment method in 3 days. https://flipkart.com' },
  { id: 'n16', label: 'safe', category: 'no-action', text: 'Kotak Bank: salary of Rs 85,000 credited to your account ending 4321.' },
  { id: 'n17', label: 'safe', category: 'no-action', text: 'India Post: your parcel was delivered today. Track history at https://indiapost.gov.in' },
  { id: 'n18', label: 'safe', category: 'no-action', text: 'LIC: premium receipt for your policy is available at https://licindia.in' },

  // ---- Safe hard negatives: everyday messages ----
  { id: 'n19', label: 'safe', category: 'everyday', text: 'Team lunch moved to 1 pm tomorrow, please bring your ID card.' },
  { id: 'n20', label: 'safe', category: 'everyday', text: 'Your train PNR is confirmed, coach B4 seat 32. Happy journey.' },
  { id: 'n21', label: 'safe', category: 'everyday', text: 'Reminder: electricity bill of Rs 1,240 is due on Friday. Pay in your usual app.' },

  // ---- Safe hard negatives expected to challenge the check ----
  { id: 'n22', label: 'safe', category: 'sub-brand-domain', text: 'SBI Card: your monthly statement is ready at https://sbicard.com/statements' },
  { id: 'n23', label: 'safe', category: 'sub-brand-domain', text: 'HDFC Securities: contract note available at https://hdfcsec.com/notes' },
  { id: 'n24', label: 'safe', category: 'otp-in-app', text: 'Open your banking app and enter the OTP shown there to confirm this payment.' },
  { id: 'n25', label: 'safe', category: 'official-domain', text: 'Canara Bank: your statement is ready at https://canarabank.bank.in/statements' },
  { id: 'n26', label: 'safe', category: 'official-domain', text: 'Yes Bank: credit card bill generated. View at https://yes.bank.in/cards' },
  { id: 'n27', label: 'safe', category: 'warning', text: 'SBI awareness: police will never put you under digital arrest. Beware of such calls. https://sbi.bank.in' },
  { id: 'n28', label: 'safe', category: 'warning', text: 'Never share your Aadhaar card photo with anyone. UIDAI will never ask for it. https://uidai.gov.in' },
  { id: 'n29', label: 'safe', category: 'official-domain', text: 'DigiLocker: your driving licence was issued. View it at https://digilocker.gov.in' },
  { id: 'n30', label: 'safe', category: 'no-action', text: 'Zerodha: funds of Rs 10,000 added to your trading account. https://zerodha.com' },
  { id: 'n31', label: 'safe', category: 'everyday', text: 'Bhim is coming for lunch tomorrow. Also that video has no cred, ignore it.' },
  { id: 'n32', label: 'safe', category: 'official-domain', text: 'IndiGo: your flight booking is confirmed. Manage it at https://goindigo.in/bookings' },
  { id: 'n33', label: 'safe', category: 'official-domain', text: 'ECI: voter ID update details are at https://eci.gov.in/update' },
  { id: 'n34', label: 'safe', category: 'official-domain', text: 'DTDC: parcel tracking update at https://dtdc.in/track' },
  { id: 'n35', label: 'safe', category: 'delivery-otp', text: 'Myntra order delivery: executive is nearby. Delivery OTP 482913 share pannavum. Do not pay extra charges.' },
  { id: 'n36', label: 'safe', category: 'in-app-kyc', text: 'Paytm: KYC pending. Open the official Paytm app, go to profile, and upload your Aadhaar card photo there.' },
  { id: 'n37', label: 'safe', category: 'warning', text: 'Ungal SBI account debited towards Amazon pay. OTP yarukkum share pannadheenga.' },
  { id: 'n38', label: 'safe', category: 'official-domain', text: 'Microsoft: download the installer setup.msi from https://microsoft.com/download' },
  { id: 'n39', label: 'safe', category: 'payment-channel', text: 'Payment reminder: Rs 3,050 due. Pay via BHIM UPI or visit https://www.bharti.com/pay' },
  { id: 'n41', label: 'safe', category: 'merchant-domain', text: 'SBI: Rs 1,499 debited from your account towards Amazon purchase. Order details https://amazon.in/orders' },
  { id: 'n42', label: 'safe', category: 'merchant-domain', text: 'HDFC Bank: Rs 899 spent on your card at Swiggy. View order https://swiggy.com/orders' },
  { id: 'n43', label: 'safe', category: 'everyday', text: 'Hey, I ordered shoes from Myntra yesterday, but this one on https://amazon.in/dp/123 looks better' },
  { id: 'n44', label: 'safe', category: 'official-domain', text: 'TRAI: report spam calls on https://trai.gov.in or Sanchar Saathi app.' },
  { id: 'n45', label: 'safe', category: 'warning', text: 'Sharing your OTP can empty your bank account. Never do it.' },
  { id: 'n46', label: 'safe', category: 'warning', text: 'Sharing OTP is dangerous. Banks never ask for it.' },
  { id: 'n47', label: 'safe', category: 'warning', text: "SBI awareness: fraudsters send messages like 'your account is blocked, share OTP at sbi-verify.xyz'. Never click such links. Report at https://sbi.co.in" },
  { id: 'n48', label: 'safe', category: 'warning', text: 'By giving your PIN to strangers you risk losing money. Stay alert.' },
  { id: 'n40', label: 'safe', category: 'everyday', text: 'I ate an apple for lunch. Google it and send me the link please.' },

  // ---- Hour 5: news links, ride/service codes, and their guardrails ----
  { id: 's49', label: 'scam', category: 'mismatch-only', text: 'SBI news: your account blocked, verify at https://www.moneycontrol.com/verify' },
  { id: 's50', label: 'scam', category: 'mismatch+danger', text: 'SBI share price rises. Share your OTP to claim bonus shares at https://www.moneycontrol.com/claim' },
  { id: 's51', label: 'scam', category: 'danger-only', text: 'Ola driver verification: share the OTP with our officer to confirm your ride.' },
  { id: 's52', label: 'scam', category: 'mismatch-only', text: 'SBI share price rises after Q2 results. Read more at https://sbi-news-verify.xyz/story' },
  { id: 's53', label: 'scam', category: 'mismatch+danger', text: 'Uber: share your PIN with our officer to verify your account at https://uber-verify.xyz' },
  { id: 's54', label: 'scam', category: 'mismatch-only', text: 'Netflix announces a price change. Payment failed, update your billing at https://netflix-billing.xyz/update' },
  { id: 's55', label: 'scam', category: 'danger-only', text: 'Technician visit: share the OTP and pay Rs 999 advance fee first to start the service.' },
  { id: 's56', label: 'scam', category: 'mismatch+danger', text: 'HDFC Bank Q2 profit up. Share OTP to claim your bonus at https://www.moneycontrol.com/claim' },
  { id: 'n49', label: 'safe', category: 'news-link', text: 'SBI share price rises 3% after Q2 results. Read the full story at https://www.moneycontrol.com/news/sbi-q2' },
  { id: 'n50', label: 'safe', category: 'news-link', text: 'HDFC Bank Q2 profit up 5%, analysts say. Details: https://economictimes.indiatimes.com/hdfc-bank-q2' },
  { id: 'n51', label: 'safe', category: 'news-link', text: 'RBI keeps repo rate unchanged at 6.5%. Read more at https://www.livemint.com/rbi-policy' },
  { id: 'n52', label: 'safe', category: 'news-link', text: 'Netflix announces new series, trailer at https://www.youtube.com/watch?v=xyz' },
  { id: 'n53', label: 'safe', category: 'ride-otp', text: 'Ola: your driver is arriving. Share OTP 4829 with the driver to start your ride.' },
  { id: 'n54', label: 'safe', category: 'ride-otp', text: 'Uber: share the PIN 1234 with your driver to start the trip.' },
  { id: 'n55', label: 'safe', category: 'service-otp', text: 'Your technician is nearby. Share the start code OTP 7788 with the professional to begin service.' },
  { id: 'n56', label: 'safe', category: 'official-domain', text: 'Bajaj Finance: your EMI of Rs 8,450 is due on 5th. Pay at https://bajajfinserv.in/emi' },

  // ---- Hour 6: official shortlinks, sub-brand domains, everyday brands ----
  { id: 's57', label: 'scam', category: 'mismatch+danger', text: 'Amazon: account locked, verify at https://amzn-verify.xyz and share OTP' },
  { id: 's58', label: 'scam', category: 'mismatch-only', text: 'SBI Mutual Fund: guaranteed returns, verify at https://sbimf-verify.xyz' },
  { id: 's59', label: 'scam', category: 'mismatch+danger', text: 'Zepto refund pending, share OTP to process at https://zepto-refund.xyz' },
  { id: 's60', label: 'scam', category: 'mismatch-only', text: 'OYO: booking cancelled, claim refund at https://oyo-refund.xyz' },
  { id: 's61', label: 'scam', category: 'mismatch-only', text: 'PayU: payment failed, update card at https://payu-verify.xyz' },
  { id: 's62', label: 'scam', category: 'mismatch-only', text: 'Tata Power: bill overdue, pay now at https://tatapower-bill.xyz or connection cut' },
  { id: 's63', label: 'scam', category: 'mismatch+danger', text: 'Razorpay: refund pending, approve UPI collect request at https://rzp-pay.xyz/refund' },
  { id: 's64', label: 'scam', category: 'mismatch+danger', text: 'HDFC Ergo: claim approved, share OTP at https://hdfcergo-claim.xyz' },
  { id: 'n57', label: 'safe', category: 'official-shortlink', text: 'Razorpay payment link for your course fee: https://rzp.io/l/coursefee' },
  { id: 'n58', label: 'safe', category: 'official-shortlink', text: 'Amazon: track your order at amzn.to/3abcXYZ' },
  { id: 'n59', label: 'safe', category: 'official-shortlink', text: 'Flipkart order shipped. Track https://fkrt.it/abc123' },
  { id: 'n60', label: 'safe', category: 'sub-brand-domain', text: 'SBI Mutual Fund: SIP debited https://sbimf.com' },
  { id: 'n61', label: 'safe', category: 'sub-brand-domain', text: 'HDFC Mutual Fund: statement ready https://hdfcfund.com' },
  { id: 'n62', label: 'safe', category: 'sub-brand-domain', text: 'ICICI Lombard: policy issued https://icicilombard.com' },
  { id: 'n63', label: 'safe', category: 'official-domain', text: 'Zepto: order delivered https://zeptonow.com' },
  { id: 'n64', label: 'safe', category: 'official-domain', text: 'Tata Power: bill generated https://tatapower.com' },
  // ---- Hour 7: Hinglish/.bank.in/exam genuine, service impersonation ----
  { id: 's65', label: 'scam', category: 'impersonation-domain', text: 'Passport office: application rejected, pay fine at https://passport-pay.xyz immediately' },
  { id: 's66', label: 'scam', category: 'impersonation-domain', text: 'FASTag blocked, recharge now at https://fastag-recharge.xyz or pay double toll' },
  { id: 's67', label: 'scam', category: 'impersonation-domain', text: 'Property tax overdue, pay now at https://mcgm-tax-pay.xyz to avoid arrest' },
  { id: 's68', label: 'scam', category: 'mismatch-only', text: 'UPSC result fee pending, pay at https://upsc-result.xyz immediately' },
  { id: 's69', label: 'scam', category: 'mismatch+danger', text: 'Aapka SBI account band ho jayega, OTP share karo https://sbi-verify.xyz' },
  { id: 's70', label: 'scam', category: 'danger-only', text: 'SSC job confirmed, pay security deposit Rs 5,000 to my UPI ID to get appointment letter' },
  { id: 's71', label: 'scam', category: 'impersonation-domain', text: 'Pay your passport fine immediately at https://passport-pay.com or application cancelled' },
  { id: 's72', label: 'scam', category: 'danger-only', text: 'Internship confirmed, pay training fee Rs 2,999 to my UPI ID before joining' },
  { id: 'n65', label: 'safe', category: 'hinglish-genuine', text: 'Aapke SBI account me Rs 5,000 credit hue hain. Balance check karein https://sbi.bank.in' },
  { id: 'n66', label: 'safe', category: 'official-domain', text: 'Punjab National Bank: statement ready https://pnb.bank.in' },
  { id: 'n67', label: 'safe', category: 'official-domain', text: 'SSC CGL result declared. Check scorecard at https://ssc.gov.in' },
  { id: 'n68', label: 'safe', category: 'official-domain', text: 'MCGM property tax receipt generated. Download at https://mcgm.gov.in' },
  { id: 'n69', label: 'safe', category: 'official-domain', text: 'FASTag recharge successful. Balance Rs 450. https://ihmcl.co.in' },
  { id: 'n70', label: 'safe', category: 'everyday', text: 'We help with passport visa services. Book an appointment at https://passport-visa-services.com' },
  { id: 'n71', label: 'safe', category: 'co-brand', text: 'Flipkart Axis Bank credit card: 5% cashback credited Rs 420. https://axis.bank.in' },
  { id: 'n72', label: 'safe', category: 'warning', text: 'Aapka OTP 482910 hai. Kisi ke saath share na karein. SBI kabhi OTP nahi mangta.' },
];

export type AblationMode = 'message-only' | 'link-only' | 'claim-vs-proof';

export interface ModeMetrics {
  mode: AblationMode;
  truePositives: number;
  falsePositives: number;
  trueNegatives: number;
  falseNegatives: number;
  accuracy: number;
  precision: number;
  recall: number;
  f1: number;
}

function predictedScam(text: string, mode: AblationMode): boolean {
  const result = analyseClaimVsProof(text);
  if (mode === 'message-only') return result.dangerActions.length > 0;
  if (mode === 'link-only') return result.mismatchedBrands.length > 0;
  return result.verdict !== 'No red flag found';
}

export function runAblation(cases: EvalCase[] = evaluationCases): ModeMetrics[] {
  const modes: AblationMode[] = ['message-only', 'link-only', 'claim-vs-proof'];
  return modes.map((mode) => {
    let tp = 0, fp = 0, tn = 0, fn = 0;
    for (const c of cases) {
      const predicted = predictedScam(c.text, mode);
      if (predicted && c.label === 'scam') tp++;
      else if (predicted && c.label === 'safe') fp++;
      else if (!predicted && c.label === 'safe') tn++;
      else fn++;
    }
    const precision = tp + fp === 0 ? 0 : tp / (tp + fp);
    const recall = tp + fn === 0 ? 0 : tp / (tp + fn);
    return {
      mode,
      truePositives: tp,
      falsePositives: fp,
      trueNegatives: tn,
      falseNegatives: fn,
      accuracy: (tp + tn) / cases.length,
      precision,
      recall,
      f1: precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall),
    };
  });
}
