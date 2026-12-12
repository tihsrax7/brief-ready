import { detectSeriousRisks } from './rules/serious-risks';
import type {
  SeriousRisk,
  DecisionKey,
  ProjectWorkspaceState,
  ProposalExtraLine,
  ProposalInputs,
  ReplacedStatement,
  Requirement,
} from './types';

/**
 * Quote-ready proposal. Turns the checked brief into three groups a freelancer can price:
 * - Quote now: what the client clearly asked for;
 * - Priced on an assumption: what is still unclear, with the assumption written out;
 * - Not in this quote: exclusions, later phases, features seen elsewhere, corrected statements.
 * Every line keeps the client's exact words. BriefReady never invents a price: the freelancer
 * types every amount, and lines they add themselves are marked "Added by you".
 */

export type ProposalGroup = 'now' | 'assumption' | 'excluded';

export type ProposalLine = {
  /** Stable key for the freelancer's price and edits. */
  key: string;
  group: ProposalGroup;
  decisionKey: DecisionKey | 'other';
  title: string;
  /** The client's exact words, or null for lines the freelancer added. */
  quote: string | null;
  /** For "assumption" lines: what this price assumes. For "excluded": why it is out. */
  note?: string;
  /** Freelancer-added line, not something the client said. */
  addedByYou?: boolean;
};

export type ProposalTerm = {
  decisionKey: DecisionKey;
  label: string;
  value: string;
  quote: string | null;
  settled: boolean;
};

export type { ProposalExtraLine, ProposalInputs };

export type BudgetCheck =
  | { kind: 'none' }
  | { kind: 'within' | 'over'; limit: number; currency?: string; quote: string; difference: number };

export type Proposal = {
  lines: ProposalLine[];
  terms: ProposalTerm[];
  stillToConfirm: Array<{ decisionKey: DecisionKey; label: string }>;
  totals: { now: number; assumption: number; total: number; unpriced: number };
  budget: BudgetCheck;
  /** Serious risks in the client's words. While any is open, the quote is on hold. */
  onHold: SeriousRisk[];
};

export const EMPTY_PROPOSAL_INPUTS: ProposalInputs = {
  currency: '₹',
  prices: {},
  notes: {},
  extras: [],
};

const PRICED_DECISIONS: ReadonlySet<string> = new Set(['purpose', 'pages', 'features', 'other']);

const TERM_LABELS: Record<DecisionKey, string> = {
  purpose: 'Project',
  pages: 'Pages',
  features: 'Features',
  content_owner: 'Content and photos',
  deadline: 'Timeline',
  budget: 'Budget',
  hosting_domain: 'Hosting and domain',
  done_criteria: 'Sign-off',
};

const TERM_ORDER: DecisionKey[] = ['content_owner', 'deadline', 'budget', 'hosting_domain', 'done_criteria'];

function quoteOf(req: Requirement): string | null {
  return req.evidence[0]?.quote ?? req.unverifiedQuote ?? null;
}

/** "Feature: menu" -> "Menu", "Deferred to a later phase: Payments" -> "Payments". */
export function cleanTitle(statement: string): string {
  const once = (t: string) => t
    .replace(
      /^(?:feature(?:\s*\([^)]*\))?|project\s+purpose|excluded|deferred(?:\s+to\s+a\s+later\s+phase)?|current\s+setup(?:,\s*not\s+a\s+request\s+yet)?|seen\s+on\s+another\s+site,\s*not\s+requested|check\s+this|competitor\s+features?\s+mentioned|hosting\s*\/\s*domain(?:\s+mentioned\s*\([^)]*\))?|hosting\s+and\s+domain|done\s+criteria|content\s+ownership|target\s+date|pages)\s*:\s*/i,
      '',
    )
    .trim();
  // Labels can carry two prefixes ("Hosting/domain mentioned (...): Hosting and domain: ...").
  const stripped = once(once(statement));
  const page = /^named\s+page\s*:\s*(.+)$/i.exec(stripped);
  let text = stripped || statement;
  if (page?.[1]) {
    const name = page[1].trim();
    text = /\bpages?\b/i.test(name) ? name : `${name} page`;
  }
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function lineKey(req: Requirement): string {
  return `${req.decisionKey}:${req.normalizedKey}:${(quoteOf(req) ?? req.statement).toLowerCase()}`;
}

function assumptionFor(req: Requirement): string {
  if (req.currentSetup) return 'Assumes this stays as the client runs it today, with no build work. Price changes if they want it on the site.';
  if (req.verification.reasons.includes('CONDITIONAL_REQUIREMENT')) return 'Assumes the condition the client named is met. To be confirmed.';
  if (req.verification.reasons.includes('VAGUE_LANGUAGE')) return 'Assumes a standard, simple version. To be confirmed with the client.';
  return 'Assumes the simplest version that fits these words. To be confirmed with the client.';
}

function exclusionNote(req: Requirement): string {
  if (req.deferred) return 'Later phase, priced separately when the client is ready.';
  if (req.referenceOnly) return 'Seen on another site. Not requested, so not priced.';
  return 'The client said they do not need this.';
}

function money(n: number): number {
  return Math.round(n * 100) / 100;
}

export function buildProposal(
  workspace: Pick<ProjectWorkspaceState, 'requirements' | 'decisions'> & {
    replaced?: ReplacedStatement[];
    messages?: Array<{ id: string; text: string }>;
  },
  inputs: ProposalInputs = EMPTY_PROPOSAL_INPUTS,
): Proposal {
  const lines: ProposalLine[] = [];
  const seen = new Set<string>();
  const push = (line: ProposalLine) => {
    if (seen.has(line.key)) return;
    seen.add(line.key);
    lines.push(line);
  };

  for (const req of workspace.requirements) {
    if (req.status === 'MISSING' || !PRICED_DECISIONS.has(req.decisionKey)) continue;
    const quote = quoteOf(req);
    const excluded = req.intent === 'EXCLUDE' || req.deferred || req.referenceOnly;
    // The same words can be ruled out in one message and asked for in a later one,
    // so an exclusion gets its own key and never hides the later request.
    const key = excluded ? `excluded:${lineKey(req)}` : lineKey(req);
    const base = { key, decisionKey: req.decisionKey, title: cleanTitle(req.statement), quote };
    if (excluded) {
      push({ ...base, group: 'excluded', note: exclusionNote(req) });
    } else if (req.status === 'CONFIRMED') {
      push({ ...base, group: 'now' });
    } else {
      push({ ...base, group: 'assumption', note: assumptionFor(req) });
    }
  }

  // A later message can bring back something that was ruled out or deferred
  // ("online payment baad mein" ... later "online payment launch pe hi chahiye").
  // Then the old exclusion no longer holds, so it must not sit in both groups.
  {
    const titleOf = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const lastActive = new Map<string, number>();
    lines.forEach((l, i) => {
      if (l.group !== 'excluded') lastActive.set(titleOf(l.title), i);
    });
    for (let i = lines.length - 1; i >= 0; i--) {
      const l = lines[i];
      if (!l || l.group !== 'excluded') continue;
      const activeAt = lastActive.get(titleOf(l.title));
      if (activeAt !== undefined && activeAt > i) lines.splice(i, 1);
    }
  }

  for (const r of workspace.replaced ?? []) {
    push({
      key: `replaced:${r.messageId}:${r.start}`,
      group: 'excluded',
      decisionKey: r.decisionKey,
      title: cleanTitle(r.quote),
      quote: r.quote,
      note: `Replaced by the client's correction: “${r.replacedBy}”.`,
    });
  }

  for (const extra of inputs.extras) {
    push({
      key: `extra:${extra.id}`,
      group: 'now',
      decisionKey: 'other',
      title: extra.title || 'Your line',
      quote: null,
      addedByYou: true,
    });
  }

  // Lines taken from a serious-risk sentence are never priced as normal work.
  const onHold = detectSeriousRisks(workspace.messages ?? []).filter((r) => r.kind !== 'checks_switched_off');
  if (onHold.length > 0) {
    const heldText = onHold.map((r) => r.quote.toLowerCase());
    for (const line of lines) {
      if (line.addedByYou || !line.quote || line.group === 'excluded') continue;
      const q = line.quote.toLowerCase();
      if (heldText.some((h) => h.includes(q))) {
        line.group = 'excluded';
        line.note = 'On hold: part of a serious risk above. Settle it with the client before pricing.';
      }
    }
  }

  // Freelancer's own wording for an assumption replaces the default text.
  for (const line of lines) {
    const custom = inputs.notes[line.key];
    if (custom && custom.trim()) line.note = custom.trim();
  }

  const terms: ProposalTerm[] = [];
  const stillToConfirm: Proposal['stillToConfirm'] = [];
  for (const key of TERM_ORDER) {
    const reqs = workspace.requirements.filter((r) => r.decisionKey === key && r.status !== 'MISSING');
    if (reqs.length === 0) {
      stillToConfirm.push({ decisionKey: key, label: TERM_LABELS[key] });
      continue;
    }
    for (const req of reqs) {
      terms.push({
        decisionKey: key,
        label: TERM_LABELS[key],
        value:
          req.status === 'CONFIRMED'
            ? cleanTitle(req.statement)
            : quoteOf(req)
              ? `To be confirmed (client said "${quoteOf(req)}")`
              : `To be confirmed: ${cleanTitle(req.statement)}`,
        quote: quoteOf(req),
        settled: req.status === 'CONFIRMED',
      });
    }
  }
  for (const key of ['purpose', 'pages', 'features'] as const) {
    if (workspace.decisions[key] === 'MISSING') stillToConfirm.push({ decisionKey: key, label: TERM_LABELS[key] });
  }

  const priceOf = (line: ProposalLine): number | null => {
    if (line.addedByYou) {
      const extra = inputs.extras.find((e) => `extra:${e.id}` === line.key);
      return extra?.amount ?? null;
    }
    const v = inputs.prices[line.key];
    return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
  };

  let now = 0;
  let assumption = 0;
  let unpriced = 0;
  for (const line of lines) {
    if (line.group === 'excluded') continue;
    const p = priceOf(line);
    if (p === null) {
      unpriced += 1;
      continue;
    }
    if (line.group === 'now') now += p;
    else assumption += p;
  }
  const total = money(now + assumption);

  return {
    lines,
    terms,
    stillToConfirm,
    totals: { now: money(now), assumption: money(assumption), total, unpriced },
    budget: budgetCheck(workspace.requirements, total),
    onHold,
  };
}

/** Compares the total with the client's own budget ceiling or figure, when there is one. */
export function budgetCheck(requirements: Requirement[], total: number): BudgetCheck {
  if (total <= 0) return { kind: 'none' };
  for (const req of requirements) {
    if (req.decisionKey !== 'budget' || req.status === 'MISSING') continue;
    const c = req.numericConstraint;
    if (!c || c.kind !== 'budget') continue;
    const limit = c.max ?? c.exact;
    if (limit === undefined) continue;
    const quote = quoteOf(req) ?? req.statement;
    const difference = money(Math.abs(limit - total));
    return {
      kind: total <= limit ? 'within' : 'over',
      limit,
      ...(c.currency ? { currency: c.currency } : {}),
      quote,
      difference,
    };
  }
  return { kind: 'none' };
}

export function formatAmount(amount: number, currency: string): string {
  const locale = currency === '₹' ? 'en-IN' : 'en-US';
  return `${currency}${amount.toLocaleString(locale, { maximumFractionDigits: 2 })}`;
}

/** Plain text for WhatsApp or email. Only lines with the client's words or "added by you". */
export function proposalToText(proposal: Proposal, inputs: ProposalInputs, projectTitle: string): string {
  const cur = inputs.currency;
  const price = (line: ProposalLine) => {
    const v = line.addedByYou
      ? inputs.extras.find((e) => `extra:${e.id}` === line.key)?.amount ?? null
      : inputs.prices[line.key] ?? null;
    return typeof v === 'number' ? formatAmount(v, cur) : 'price to be added';
  };
  const out: string[] = [];
  out.push(`Proposal: ${projectTitle}`);
  if (inputs.clientName) out.push(`For: ${inputs.clientName}`);
  if (inputs.freelancerName) out.push(`From: ${inputs.freelancerName}`);
  out.push('');
  if (proposal.onHold.length > 0) {
    out.push('ON HOLD: these must be settled before any price is final');
    for (const r of proposal.onHold) {
      out.push(`- ${r.title} (you said: "${r.quote}"). ${r.ask}`);
    }
    out.push('');
  }

  const now = proposal.lines.filter((l) => l.group === 'now');
  if (now.length > 0) {
    out.push('INCLUDED');
    for (const l of now) {
      out.push(`- ${l.title}: ${price(l)}${l.quote ? ` (you said: "${l.quote}")` : ''}`);
    }
    out.push('');
  }
  const assumed = proposal.lines.filter((l) => l.group === 'assumption');
  if (assumed.length > 0) {
    out.push('PRICED ON A GUESS (please check)');
    for (const l of assumed) {
      out.push(`- ${l.title}: ${price(l)}${l.quote ? ` (you said: "${l.quote}")` : ''}`);
      if (l.note) out.push(`  ${l.note}`);
    }
    out.push('');
  }
  const excluded = proposal.lines.filter((l) => l.group === 'excluded');
  if (excluded.length > 0) {
    out.push('NOT INCLUDED');
    for (const l of excluded) out.push(`- ${l.title}${l.note ? `: ${l.note}` : ''}`);
    out.push('');
  }
  if (proposal.terms.length > 0) {
    out.push('TERMS');
    for (const t of proposal.terms) out.push(`- ${t.label}: ${t.value}`);
    out.push('');
  }
  if (proposal.stillToConfirm.length > 0) {
    out.push(`STILL TO CONFIRM: ${proposal.stillToConfirm.map((s) => s.label).join(', ')}`);
    out.push('');
  }
  out.push(`TOTAL: ${formatAmount(proposal.totals.total, cur)}${proposal.totals.unpriced > 0 ? ` (${proposal.totals.unpriced} line(s) not priced yet)` : ''}`);
  if (proposal.budget.kind !== 'none') {
    out.push(
      proposal.budget.kind === 'within'
        ? `Within your budget ("${proposal.budget.quote}").`
        : `Over your budget ("${proposal.budget.quote}") by ${formatAmount(proposal.budget.difference, cur)}.`,
    );
  }
  return out.join('\n');
}

/** Short project name for headings: "need a cafe website" -> "Cafe website", "ek gym ki website chahiye" -> "Gym ki website". */
export function projectTitleFrom(statement: string): string {
  const base = cleanTitle(statement)
    .replace(/^(?:hi+|hello|hey)[\s,.!]*/i, '')
    .replace(/^(?:(?:we|i)\s+)?(?:(?:really\s+)?(?:need|want|require|would\s+like)|(?:are|am)\s+looking\s+for|looking\s+for)\s+/i, '')
    .replace(/^(?:a|an|the|ek|mujhe|hume|humein)\s+/i, '')
    .replace(/\s+(?:chahiye|chaiye|chahie|banani\s+hai|banwani\s+hai|banwana\s+hai|banana\s+hai|bana\s+do|bana\s+de)\s*$/i, '')
    .replace(/[\s.!?,]+$/, '')
    .trim();
  // "Need a site like Zomato" leaves only "site": too generic to name the project.
  if (!base || /^(?:a\s+)?(?:new\s+)?(?:web\s*site|site|app|page|landing\s+page|project)$/i.test(base)) return 'Your project';
  return base.charAt(0).toUpperCase() + base.slice(1);
}
