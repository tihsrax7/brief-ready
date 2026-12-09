import type { NumericConstraint, VerificationCheck, VerificationReasonCode } from '../types';

const WORD_NUMBERS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  fifteen: 15,
  twenty: 20,
};

const WORD_NUM_PATTERN = Object.keys(WORD_NUMBERS).join('|');

function parseNumToken(token: string): number | null {
  const cleaned = token.trim().toLowerCase().replace(/,/g, '');
  if (cleaned in WORD_NUMBERS) {
    return WORD_NUMBERS[cleaned]!;
  }
  const lakhMatch = /^(\d+(?:\.\d+)?)\s*(?:lakhs?|lacs?|l)$/i.exec(cleaned);
  if (lakhMatch) {
    return Math.round(Number(lakhMatch[1]) * 100_000);
  }
  const croreMatch = /^(\d+(?:\.\d+)?)\s*(?:cr|crores?)$/i.exec(cleaned);
  if (croreMatch) {
    return Math.round(Number(croreMatch[1]) * 10_000_000);
  }
  const thousandMatch = /^(\d+(?:\.\d+)?)\s*(?:hazar|thousand)$/i.exec(cleaned);
  if (thousandMatch) {
    return Math.round(Number(thousandMatch[1]) * 1000);
  }
  const kMatch = /^(\d+(?:\.\d+)?)\s*k$/i.exec(cleaned);
  if (kMatch) {
    return Math.round(Number(kMatch[1]) * 1000);
  }
  const mMatch = /^(\d+(?:\.\d+)?)\s*m$/i.exec(cleaned);
  if (mMatch) {
    return Math.round(Number(mMatch[1]) * 1_000_000);
  }
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

export function detectCurrencySymbol(text: string): string | undefined {
  if (/₹|\brs\.?(?=\s|\d|$)|\binr\b|\brupees?\b|\d\s*(?:lakhs?|lacs?|crores?|hazar)\b|\/-/i.test(text)) return 'INR';
  if (/\$|\busd\b|\bdollars?\b/i.test(text)) return 'USD';
  if (/€|\beur\b|\beuros?\b/i.test(text)) return 'EUR';
  if (/£|\bgbp\b|\bpounds?\b/i.test(text)) return 'GBP';
  return undefined;
}

export function parseBudgetConstraint(text: string): {
  constraint: NumericConstraint | null;
  reasons: VerificationReasonCode[];
  checks: VerificationCheck[];
} {
  const reasons: VerificationReasonCode[] = [];
  const checks: VerificationCheck[] = [];
  const currency = detectCurrencySymbol(text);
  const approximate = /\b(?:around|about|roughly|approx(?:imately)?|somewhere\s+around|maybe|lagbhag|aas\s*paas|or\s+so)\b|~/i.test(
    text,
  );
  const isMaxBound = /\b(?:max(?:imum)?|up\s+to|at\s+most|under|below|within|tak|ke\s+andar|not\s+more\s+than|no\s+more\s+than|(?:can\s*not|cannot|can['’]?t|won['’]?t|not)\s+(?:go\s+|spend\s+|pay\s+)?(?:above|beyond|over|more\s+than)|(?:zyada|jyada|upar|uper|aage|jada)\s+(?:nahi|nhi|mat)|se\s+kam\s+(?:me|mein|mai))\b/i.test(
    text,
  );
  const isMinBound =
    !isMaxBound && /\b(?:min(?:imum)?|at\s+least|starting\s+from|above)\b/i.test(text);

  // Range: ₹10,000–₹15,000 or $500 to $1,000 or 10k-15k
  const rangeMatch =
    /(?:[$₹€£]|rs\.?|inr|usd|eur|gbp)?\s*(\d[\d,]*(?:\.\d+)?(?:\s*(?:lakhs?|lacs?|crores?|hazar|thousand|[kKmMlL]\b))?)\s*(?:-|–|—|to)\s*(?:[$₹€£]|rs\.?|inr|usd|eur|gbp)?\s*(\d[\d,]*(?:\.\d+)?(?:\s*(?:lakhs?|lacs?|crores?|hazar|thousand|[kKmMlL]\b))?)/i.exec(
      text,
    );
  if (rangeMatch) {
    let min = parseNumToken(rangeMatch[1]!);
    const max = parseNumToken(rangeMatch[2]!);
    // "25-30k": the unit on the upper bound applies to both numbers.
    const minHasUnit = /[a-z]\s*$/i.test(rangeMatch[1]!.trim());
    if (min !== null && max !== null && !minHasUnit && min < max / 100) {
      const unitMultiplier = max / (parseNumToken(rangeMatch[2]!.replace(/[^\d.,]/g, '')) ?? max);
      min = Math.round(min * unitMultiplier);
    }
    if (min !== null && max !== null) {
      if (!currency) {
        reasons.push('CURRENCY_AMBIGUOUS');
        checks.push({
          code: 'CURRENCY_AMBIGUOUS',
          passed: false,
          message: 'Numeric range lacks an explicit currency symbol or code.',
        });
      }
      reasons.push('EVIDENCE_AMBIGUOUS');
      checks.push({
        code: 'EVIDENCE_AMBIGUOUS',
        passed: false,
        message: 'Budget expressed as a range rather than a single confirmed figure.',
      });
      return {
        constraint: {
          kind: 'budget',
          min: Math.min(min, max),
          max: Math.max(min, max),
          approximate: true,
          ...(currency ? { currency } : {}),
          raw: rangeMatch[0].trim(),
        },
        reasons,
        checks,
      };
    }
  }

  // Single budget value: ₹15,000, $2,500, 10k, 20k
  const singleMatch =
    /(?:[$₹€£]\s*\d[\d,]*(?:\.\d+)?(?:\s*(?:lakhs?|lacs?|[kKmM]))?|\b(?:rs\.?|inr|usd|eur|gbp)\s*\d[\d,]*(?:\.\d+)?(?:\s*(?:lakhs?|lacs?|[kKmM]))?|\b\d[\d,]*(?:\.\d+)?\s*(?:lakhs?|lacs?|crores?|cr|hazar|thousand|[kKmMlL])\b|\b\d[\d,]*(?:\.\d+)?\s*(?:USD|INR|EUR|GBP|CAD|AUD|dollars?|rupees?|rs\.?|bucks)\b|\b\d[\d,]*(?:\.\d+)?)/i.exec(
      text,
    );

  if (singleMatch) {
    const numTokenMatch =
      /\d[\d,]*(?:\.\d+)?(?:\s*(?:lakhs?|lacs?|crores?|cr|hazar|thousand|[kKmMlL])\b)?/i.exec(singleMatch[0]);
    const val = numTokenMatch ? parseNumToken(numTokenMatch[0]) : null;
    if (val !== null) {
      if (!currency) {
        reasons.push('CURRENCY_AMBIGUOUS');
        checks.push({
          code: 'CURRENCY_AMBIGUOUS',
          passed: false,
          message: 'Amount has no explicit currency (for example, INR vs USD).',
        });
      }
      if (approximate) {
        reasons.push('TENTATIVE_LANGUAGE');
        checks.push({
          code: 'TENTATIVE_LANGUAGE',
          passed: false,
          message: 'Approximate budget wording ("around" / "about") is not a confirmed amount.',
        });
      }

      const constraint: NumericConstraint = {
        kind: 'budget',
        approximate,
        ...(currency ? { currency } : {}),
        raw: singleMatch[0].trim(),
      };
      if (isMaxBound) {
        constraint.max = val;
      } else if (isMinBound) {
        constraint.min = val;
      } else {
        constraint.exact = val;
      }
      return { constraint, reasons, checks };
    }
  }

  return { constraint: null, reasons, checks };
}

export function parsePageCountConstraint(text: string): {
  constraint: NumericConstraint | null;
  reasons: VerificationReasonCode[];
  checks: VerificationCheck[];
} {
  const reasons: VerificationReasonCode[] = [];
  const checks: VerificationCheck[] = [];
  const approximate = /\b(?:maybe|around|about|roughly|approx(?:imately)?|lagbhag)\b/i.test(text);

  // Range: 4-5 pages, three to five pages
  const rangeRegex = new RegExp(
    `\\b(\\d+|${WORD_NUM_PATTERN})\\s*(?:-|–|—|to)\\s*(\\d+|${WORD_NUM_PATTERN})\\s+pages?\\b`,
    'i',
  );
  const rangeMatch = rangeRegex.exec(text);
  if (rangeMatch) {
    const min = parseNumToken(rangeMatch[1]!);
    const max = parseNumToken(rangeMatch[2]!);
    if (min !== null && max !== null) {
      reasons.push('EVIDENCE_AMBIGUOUS');
      checks.push({
        code: 'EVIDENCE_AMBIGUOUS',
        passed: false,
        message: 'Page count is a range; exact page count requires confirmation.',
      });
      return {
        constraint: {
          kind: 'pages',
          min: Math.min(min, max),
          max: Math.max(min, max),
          approximate: true,
          unit: 'pages',
          raw: rangeMatch[0].trim(),
        },
        reasons,
        checks,
      };
    }
  }

  const singleRegex = new RegExp(`\\b(\\d+|${WORD_NUM_PATTERN})\\s+pages?\\b`, 'i');
  const singleMatch = singleRegex.exec(text);
  if (singleMatch) {
    const exact = parseNumToken(singleMatch[1]!);
    if (exact !== null) {
      if (approximate) {
        reasons.push('TENTATIVE_LANGUAGE');
        checks.push({
          code: 'TENTATIVE_LANGUAGE',
          passed: false,
          message: 'Page count is modified by tentative wording.',
        });
      }
      return {
        constraint: {
          kind: 'pages',
          exact,
          approximate,
          unit: 'pages',
          raw: singleMatch[0].trim(),
        },
        reasons,
        checks,
      };
    }
  }

  if (/\b(?:a\s+)?one[-\s]pager\b|\bsingle[-\s]page\b|\bek\s+(?:hi\s+)?page\b/i.test(text)) {
    return {
      constraint: {
        kind: 'pages',
        exact: 1,
        approximate,
        unit: 'pages',
        raw: 'one-pager',
      },
      reasons,
      checks,
    };
  }

  return { constraint: null, reasons, checks };
}

/**
 * Verifies that an AI-claimed numeric statement matches numbers actually present
 * in the quoted source text (prevents AI from inventing "₹20,000" from "around 20k").
 */
export function checkNumericConsistency(statement: string, quote: string): {
  consistent: boolean;
  reasons: VerificationReasonCode[];
  checks: VerificationCheck[];
} {
  const reasons: VerificationReasonCode[] = [];
  const checks: VerificationCheck[] = [];

  const quoteBudget = parseBudgetConstraint(quote);
  const stmtBudget = parseBudgetConstraint(statement);

  if (stmtBudget.constraint && quoteBudget.constraint) {
    if (stmtBudget.constraint.currency && !quoteBudget.constraint.currency) {
      reasons.push('CURRENCY_AMBIGUOUS');
      checks.push({
        code: 'CURRENCY_AMBIGUOUS',
        passed: false,
        message: `AI statement added currency "${stmtBudget.constraint.currency}" not present in quote.`,
      });
    }
    if (quoteBudget.constraint.approximate && !stmtBudget.constraint.approximate) {
      reasons.push('NUMERIC_MISMATCH');
      checks.push({
        code: 'NUMERIC_MISMATCH',
        passed: false,
        message: 'AI converted an approximate/ranged budget into an exact amount.',
      });
    }
  }

  return {
    consistent: reasons.length === 0,
    reasons,
    checks,
  };
}
