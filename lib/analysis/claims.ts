import { claimSchema, type Claims } from '@/lib/schemas/report';

export function extractClaimsLocally(text: string): Claims {
  const registrationNumbers = [...text.matchAll(/\b(?:INA|INH|INZ|INM)\d{6,12}\b|\b(?:RBI|IRDAI|PFRDA)[-\s]?(?:REG|NO|NUMBER)?[-:\s]*[A-Z0-9/-]{5,20}\b/gi)].map((m) => m[0]);
  const returnClaims = [...text.matchAll(/\b\d+(?:\.\d+)?%\s*(?:monthly|weekly|daily|annually|per month|per week|per day|returns?)\b/gi)].map((m) => m[0]);
  const sentences = text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
  const investmentClaims = sentences.filter((s) => /\b(?:invest|returns?|profit|buy|sell|stock|crypto|trading|fund)\b/i.test(s)).slice(0, 8);
  const recommendations = sentences
    .filter((s) => /\b(?:buy|sell|invest in|subscribe to)\b/i.test(s) && /\b(?:stock|shares?|nifty|sensex|options?|fund|ipo|scrip|equity|securities|target)\b/i.test(s))
    .slice(0, 5);
  const entities = [...text.matchAll(/\b([A-Z][A-Za-z0-9&-]+(?:\s+[A-Z][A-Za-z0-9&-]+){0,3})\s+(?:Pvt\.?\s+Ltd\.?|Private Limited|Limited|Capital|Advisors?)\b/g)].map((m) => m[0]).slice(0, 10);
  const products = ['stock', 'crypto', 'mutual fund', 'insurance', 'loan', 'pension', 'forex'].filter((word) => text.toLowerCase().includes(word));
  const platforms = ['Instagram', 'WhatsApp', 'YouTube', 'Telegram'].filter((word) => text.toLowerCase().includes(word.toLowerCase()));
  return claimSchema.parse({ contentType: 'Submitted financial content', entities, products, platforms, investmentClaims, promisedReturns: returnClaims, recommendations, registrationNumbers });
}
