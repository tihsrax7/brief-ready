import {
  buildProposal,
  cleanTitle,
  EMPTY_PROPOSAL_INPUTS,
  formatAmount,
} from '../proposal';
import type {
  DecisionKey,
  ProjectWorkspaceState,
  ProposalInputs,
  ProposalSnapshot,
  ProposalSnapshotItem,
  Requirement,
  ScopeChangeDiffItem,
  ScopeChangeTaxonomy,
} from '../types';
import { computeProposalIntegrityHash, generateCollabId } from './tokens';

/** Converts a decimal currency amount into integer minor units (e.g. paise / cents). */
export function toMinorUnits(amount: number | null | undefined): number | null {
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0) return null;
  return Math.round(amount * 100);
}

export function fromMinorUnits(minorUnits: number): number {
  return Math.round(minorUnits) / 100;
}

/**
 * Builds a complete, immutable ProposalSnapshot from a reviewed workspace revision
 * and freelancer-entered pricing inputs, with deterministic SHA-256 integrity hash.
 */
export function createProposalSnapshot(params: {
  projectId: string;
  revisionId: string;
  version: number;
  workspace: ProjectWorkspaceState;
  inputs?: ProposalInputs;
  acceptanceCriteria?: string[];
  issueImmediately?: boolean;
  createdAt?: string;
}): ProposalSnapshot {
  const inputs = params.inputs ?? params.workspace.proposal ?? EMPTY_PROPOSAL_INPUTS;
  const built = buildProposal(params.workspace, inputs);
  const createdAt = params.createdAt ?? new Date().toISOString();
  const id = generateCollabId('prop');

  const items: ProposalSnapshotItem[] = built.lines.map((line) => {
    const rawAmount =
      line.group === 'excluded'
        ? null
        : line.addedByYou
          ? inputs.extras.find((e) => `extra:${e.id}` === line.key)?.amount ?? null
          : inputs.prices[line.key] ?? null;
    return {
      key: line.key,
      group: line.group,
      decisionKey: line.decisionKey,
      title: line.title,
      quote: line.quote,
      ...(line.note ? { note: line.note } : {}),
      ...(line.addedByYou ? { addedByYou: true } : {}),
      amountMinorUnits: toMinorUnits(rawAmount),
    };
  });

  const nowMinorUnits = items
    .filter((i) => i.group === 'now' && i.amountMinorUnits !== null)
    .reduce((sum, i) => sum + i.amountMinorUnits!, 0);
  const assumptionMinorUnits = items
    .filter((i) => i.group === 'assumption' && i.amountMinorUnits !== null)
    .reduce((sum, i) => sum + i.amountMinorUnits!, 0);
  const totalMinorUnits = nowMinorUnits + assumptionMinorUnits;

  const exclusions = built.lines
    .filter((l) => l.group === 'excluded')
    .filter((l) => !/later phase/i.test(l.note ?? ''))
    .map((l) => `${l.title}${l.note ? ` (${l.note})` : ''}`);

  const deferredItems = built.lines
    .filter((l) => l.group === 'excluded' && /later phase/i.test(l.note ?? ''))
    .map((l) => `${l.title}${l.quote ? ` (“${l.quote}”)` : ''}`);

  const pendingClarifications = built.stillToConfirm.map((s) => s.label);

  const clientDoneCriteria = params.workspace.requirements
    .filter((r) => r.decisionKey === 'done_criteria' && r.status === 'CONFIRMED')
    .map((r) => cleanTitle(r.statement));

  const acceptanceCriteria = Array.from(
    new Set([
      ...clientDoneCriteria,
      ...(params.acceptanceCriteria ?? []).map((s) => s.trim()).filter(Boolean),
    ]),
  );

  let budgetWarning: string | undefined;
  if (built.budget.kind === 'over') {
    const budgetCur = built.budget.currency;
    if (budgetCur && budgetCur !== inputs.currency) {
      budgetWarning = `Proposal currency (${inputs.currency}) differs from client budget currency (${budgetCur} in “${built.budget.quote}”); convert explicitly before comparing.`;
    } else {
      budgetWarning = `Total ${formatAmount(fromMinorUnits(totalMinorUnits), inputs.currency)} exceeds client's stated budget (“${built.budget.quote}”) by ${formatAmount(built.budget.difference, inputs.currency)}.`;
    }
  } else if (built.budget.kind === 'within' && built.budget.currency && built.budget.currency !== inputs.currency) {
    budgetWarning = `Proposal currency (${inputs.currency}) differs from client budget currency (${built.budget.currency} in “${built.budget.quote}”); convert explicitly before comparing.`;
  }

  const core = {
    id,
    projectId: params.projectId,
    revisionId: params.revisionId,
    version: params.version,
    currency: inputs.currency,
    items,
    nowMinorUnits,
    assumptionMinorUnits,
    totalMinorUnits,
    exclusions,
    deferredItems,
    pendingClarifications,
    acceptanceCriteria,
    terms: built.terms,
    ...(budgetWarning ? { budgetWarning } : {}),
    ...(inputs.clientName?.trim() ? { clientName: inputs.clientName.trim() } : {}),
    ...(inputs.freelancerName?.trim() ? { freelancerName: inputs.freelancerName.trim() } : {}),
    createdAt,
  };

  const integrityHash = computeProposalIntegrityHash(core);

  return {
    ...core,
    integrityHash,
    status: params.issueImmediately ? 'ISSUED' : 'DRAFT',
    ...(params.issueImmediately ? { issuedAt: createdAt } : {}),
  };
}

function qualitativeImpactFor(
  decisionKey: DecisionKey | 'other',
  kind: ScopeChangeTaxonomy,
): { affectedDecisions: DecisionKey[]; impact: string } {
  if (decisionKey === 'budget') {
    return {
      affectedDecisions: ['budget', 'features'],
      impact: 'Budget constraint changed; review deliverables and reconfirm scope pricing.',
    };
  }
  if (decisionKey === 'deadline') {
    return {
      affectedDecisions: ['deadline', 'pages', 'features'],
      impact: 'Target deadline shifted; verify launch readiness and asset handoff schedule.',
    };
  }
  if (kind === 'REACTIVATED_REQUIREMENT' || kind === 'NEW_REQUIREMENT') {
    return {
      affectedDecisions: ['features', 'budget', 'deadline', 'done_criteria'],
      impact:
        'Adds work outside the acknowledged proposal; confirm whether to revise pricing/timeline or keep for Phase 2.',
    };
  }
  if (kind === 'CONFLICTING_REQUIREMENT') {
    return {
      affectedDecisions: ['features', 'budget', 'deadline'],
      impact: 'Directly conflicts with acknowledged terms; requires explicit client confirmation.',
    };
  }
  if (kind === 'REMOVED_REQUIREMENT' || kind === 'DEFERRED_REQUIREMENT') {
    return {
      affectedDecisions: ['features', 'budget'],
      impact: 'Reduces or defers active scope; update quote and exclusions before proceeding.',
    };
  }
  return {
    affectedDecisions: decisionKey === 'other' ? ['features'] : [decisionKey],
    impact: 'Updates project clarity; review affected deliverables before issuing next proposal.',
  };
}

function findMatchingReq(reqs: Requirement[], key: string, decisionKey: DecisionKey | 'other') {
  return reqs.find((r) => r.normalizedKey === key && r.decisionKey === decisionKey);
}

/**
 * Compares the latest workspace requirements against an acknowledged (or issued)
 * ProposalSnapshot baseline without mutating the immutable snapshot.
 */
export function compareScopeAgainstProposal(
  proposal: ProposalSnapshot,
  workspace: ProjectWorkspaceState,
): ScopeChangeDiffItem[] {
  const diffs: ScopeChangeDiffItem[] = [];
  const snapshotLinesByTitle = new Map<string, ProposalSnapshotItem>();
  for (const item of proposal.items) {
    snapshotLinesByTitle.set(`${item.decisionKey}:${item.title.toLowerCase()}`, item);
  }

  const live = workspace.requirements.filter((r) => r.status !== 'MISSING');
  const seenIds = new Set<string>();

  for (const req of live) {
    const title = cleanTitle(req.statement);
    const lookupKey = `${req.decisionKey}:${title.toLowerCase()}`;
    const snapMatch =
      snapshotLinesByTitle.get(lookupKey) ??
      proposal.items.find((item) => item.key.includes(`:${req.normalizedKey}:`));

    const quotes = req.evidence.map((e) => e.quote);
    const hasOpenConflict = workspace.conflicts.some(
      (c) =>
        (!c.resolution || c.resolution.choice === 'MARK_UNRESOLVED') &&
        (c.incomingRequirement.id === req.id || c.previousRequirement.id === req.id),
    );

    if (hasOpenConflict) {
      const impact = qualitativeImpactFor(req.decisionKey, 'CONFLICTING_REQUIREMENT');
      diffs.push({
        id: `diff-${req.id}`,
        kind: 'CONFLICTING_REQUIREMENT',
        decisionKey: req.decisionKey,
        normalizedKey: req.normalizedKey,
        ...(snapMatch ? { previousSummary: `${snapMatch.title} (${snapMatch.group})` } : {}),
        currentSummary: req.statement,
        evidenceQuotes: quotes,
        affectedDecisions: impact.affectedDecisions,
        qualitativeImpact: impact.impact,
        decisionStatus: 'PENDING',
      });
      seenIds.add(req.id);
      continue;
    }

    if (!snapMatch) {
      if (req.decisionKey === 'budget' || req.decisionKey === 'deadline') {
        const prevTerm = proposal.terms.find((t) => t.decisionKey === req.decisionKey);
        // Same client words as in the proposal: only the wording of the label changed, not the constraint.
        const sameWords =
          prevTerm?.quote != null &&
          quotes.some((q) => q.trim().toLowerCase() === prevTerm.quote!.trim().toLowerCase());
        if (prevTerm && prevTerm.value !== title && !sameWords) {
          const impact = qualitativeImpactFor(req.decisionKey, 'CHANGED_CONSTRAINT');
          diffs.push({
            id: `diff-${req.id}`,
            kind: 'CHANGED_CONSTRAINT',
            decisionKey: req.decisionKey,
            normalizedKey: req.normalizedKey,
            previousSummary: prevTerm.value,
            currentSummary: title,
            evidenceQuotes: quotes,
            affectedDecisions: impact.affectedDecisions,
            qualitativeImpact: impact.impact,
            decisionStatus: 'PENDING',
          });
        }
        continue;
      }

      if (req.decisionKey === 'purpose' || req.decisionKey === 'pages' || req.decisionKey === 'features') {
        const kind: ScopeChangeTaxonomy = req.deferred
          ? 'DEFERRED_REQUIREMENT'
          : req.intent === 'EXCLUDE'
            ? 'REMOVED_REQUIREMENT'
            : 'NEW_REQUIREMENT';
        const impact = qualitativeImpactFor(req.decisionKey, kind);
        diffs.push({
          id: `diff-${req.id}`,
          kind,
          decisionKey: req.decisionKey,
          normalizedKey: req.normalizedKey,
          currentSummary: title,
          evidenceQuotes: quotes,
          affectedDecisions: impact.affectedDecisions,
          qualitativeImpact: impact.impact,
          // Anything new since the client acknowledged the proposal needs the freelancer's call.
          decisionStatus: 'PENDING',
        });
      }
      continue;
    }

    // Exists in snapshot — check if status/intent shifted (e.g., excluded/deferred -> active!)
    let kind: ScopeChangeTaxonomy = 'UNCHANGED';
    if (snapMatch.group === 'excluded' && req.intent === 'INCLUDE' && !req.deferred && !req.referenceOnly) {
      kind = 'REACTIVATED_REQUIREMENT';
    } else if (snapMatch.group !== 'excluded' && (req.intent === 'EXCLUDE' || req.deferred)) {
      kind = req.deferred ? 'DEFERRED_REQUIREMENT' : 'REMOVED_REQUIREMENT';
    } else if (snapMatch.group === 'assumption' && req.status === 'CONFIRMED') {
      kind = 'CLARIFIED_REQUIREMENT';
    }

    if (kind !== 'UNCHANGED') {
      const impact = qualitativeImpactFor(req.decisionKey, kind);
      diffs.push({
        id: `diff-${req.id}`,
        kind,
        decisionKey: req.decisionKey,
        normalizedKey: req.normalizedKey,
        previousSummary: `${snapMatch.title} (${snapMatch.group})`,
        currentSummary: title,
        evidenceQuotes: quotes,
        affectedDecisions: impact.affectedDecisions,
        qualitativeImpact: impact.impact,
        decisionStatus: kind === 'REACTIVATED_REQUIREMENT' || kind === 'REMOVED_REQUIREMENT' ? 'PENDING' : 'ACCEPTED',
      });
    }
    seenIds.add(req.id);
  }

  // Detect items from proposal that disappeared completely in current workspace
  for (const item of proposal.items) {
    if (item.addedByYou) continue;
    const keyParts = item.key.split(':');
    const normKey = keyParts[1] ?? '';
    const stillExists =
      (normKey && findMatchingReq(live, normKey, item.decisionKey)) ||
      live.some((r) => cleanTitle(r.statement).toLowerCase() === item.title.toLowerCase());
    if (!stillExists) {
      const impact = qualitativeImpactFor(item.decisionKey, 'REMOVED_REQUIREMENT');
      diffs.push({
        id: `diff-removed-${item.key}`,
        kind: 'REMOVED_REQUIREMENT',
        decisionKey: item.decisionKey,
        normalizedKey: normKey || item.key,
        previousSummary: item.title,
        currentSummary: 'No longer present in current requirements',
        evidenceQuotes: item.quote ? [item.quote] : [],
        affectedDecisions: impact.affectedDecisions,
        qualitativeImpact: impact.impact,
        decisionStatus: 'PENDING',
      });
    }
  }

  // Apply the freelancer's saved Accept / Defer / Reject choices.
  const decided = workspace.scopeDecisions ?? {};
  return diffs.map((d) => {
    const choice = decided[d.id.replace(/^diff-/, '')];
    return choice ? { ...d, decisionStatus: choice } : d;
  });
}
