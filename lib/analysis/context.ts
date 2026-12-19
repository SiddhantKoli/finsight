/**
 * Shared context helpers: awareness/educational framing and regulated
 * deposit wording. These stop genuine warnings that *quote* a scam, and
 * ordinary fixed-deposit text, from being scored as if they were the scam.
 */

const awarenessFramingPattern =
  /\b(?:awareness|beware|scam alert|fraud alert|red flag|scammers?|fraudsters?|cyber ?crime awareness|investor awareness|stay safe|protect yourself|never share|do not share|don't share|fraud prevention|security tip)\b/i;

export function hasAwarenessFraming(text: string): boolean {
  return awarenessFramingPattern.test(text);
}

const scammerSubjectPattern = /\b(?:scammers?|fraudsters?|fake (?:calls?|messages?|officers?|websites?|links?))\b/i;
const warningSentencePattern =
  /\b(?:red flag|beware|never (?:share|send|pay|approve|install|transfer)|do not (?:share|send|pay|approve|install|transfer)|don't (?:share|send|pay|approve|install)|no one will|will never ask|never asks?|awareness\b[^.!?]{0,80}\b(?:verify|check|report))\b/i;
const directSolicitationPattern =
  /\b(?:send|pay|transfer)\b[^.!?]{0,50}\b(?:my|this) (?:upi|account)\b|\bjoin (?:now|today|before)\b|\blimited slots?\b|\bact now\b/i;

/**
 * Remove the parts of an awareness message that quote or describe a scam
 * ("scammers promise guaranteed returns", a quoted example, "never send
 * money to a personal UPI") so wording checks score what the message
 * itself asks the reader to do, not the example it warns about.
 * Direct solicitations outside a scammer-described sentence stay in.
 */
export function stripAwarenessExamples(text: string): string {
  if (!hasAwarenessFraming(text)) return text;
  // Quoted scam examples inside an awareness message. Single quotes
  // count only when the opening quote follows space/colon/start and
  // the segment contains a space, so contractions (don't, can't)
  // never open a quoted segment.
  let stripped = text
    .replace(/[“"][^“”"]{4,}[”"]|‘[^’]{4,}’/g, ' ')
    .replace(/(^|[\s:])'([^']{10,})'/g, (match, prefix, segment) =>
      segment.includes(' ') ? `${prefix} ` : match,
    );
  stripped = stripped
    .split(/(?<=[.!?\n])\s+/)
    .filter((sentence) => {
      // "Never share with anyone, share only with our officer" — a later
      // instruction clause means this is not just a warning.
      const laterClauses = sentence.split(/,|\bbut\b/i).slice(1);
      if (
        laterClauses.some(
          (clause) =>
            /\b(?:share|send|tell|give|provide|approve|install|batao|bhejo)\b/i.test(clause) &&
            !/\b(?:never|do not|don't|no one|mat|nahi)\b/i.test(clause),
        )
      ) {
        return true;
      }
      if (scammerSubjectPattern.test(sentence)) return false;
      if (warningSentencePattern.test(sentence) && !directSolicitationPattern.test(sentence)) return false;
      return true;
    })
    .join(' ');
  return stripped;
}

const depositContextPattern =
  /\b(?:fixed deposits?|fd|recurring deposits?|rd|ppf|epf|public provident fund|government securities|g-?secs?|treasury bills?|sovereign gold bonds?)\b/i;
const absurdReturnPattern =
  /\b(?:monthly|weekly|daily|double|triple|risk[ -]?free|zero risk)\b|\b(?:[2-9]\d|\d{3,})%/i;

/**
 * "SBI FD offers fixed returns of 7.1% a year" is a regulated deposit
 * describing its interest, not a guaranteed-returns scam. A deposit
 * wrapper around monthly/double/huge returns is still a scam pattern.
 */
export function isRegulatedDepositContext(text: string): boolean {
  return depositContextPattern.test(text) && !absurdReturnPattern.test(text);
}

const annuityContextPattern =
  /\b(?:annuity|pension plan|life insurance|lic\b|jeevan|immediate annuity|deferred annuity|guaranteed income plan)\b/i;

/**
 * A regulated annuity / pension / life-insurance plan describing its
 * contractual guaranteed income is not a guaranteed-returns scam.
 * Monthly/double/huge-rate promises inside that wrapper still are.
 */
export function isRegulatedAnnuityContext(text: string): boolean {
  return annuityContextPattern.test(text) && !absurdReturnPattern.test(text);
}
