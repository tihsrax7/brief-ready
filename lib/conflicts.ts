import type {
  ConflictType,
  EvidenceSpan,
  NumericConstraint,
  Requirement,
  RequirementConflict,
  Status,
} from './types';
import { norm } from './verify/quote';

const STATUS_STRICTNESS: Record<Status, number> = {
  UNCLEAR: 3,
  CONFIRMED: 2,
  MISSING: 1,
};

function mergeEvidenceSpans(a: EvidenceSpan[], b: EvidenceSpan[]): EvidenceSpan[] {
  const seen = new Set<string>();
  const merged: EvidenceSpan[] = [];
  for (const span of [...a, ...b]) {
    const key = `${span.messageId}:${span.start}:${span.end}`;
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(span);
    }
  }
  return merged;
}

function quotesOverlap(a: EvidenceSpan[], b: EvidenceSpan[]): boolean {
  for (const sa of a) {
    for (const sb of b) {
      const na = norm(sa.quote);
      const nb = norm(sb.quote);
      if (na && nb && (na === nb || na.includes(nb) || nb.includes(na))) {
        return true;
      }
    }
  }
  return false;
}

function numericDiffers(a?: NumericConstraint, b?: NumericConstraint): boolean {
  if (!a || !b) return false;
  if (a.exact !== undefined && b.exact !== undefined && a.exact !== b.exact) return true;
  if (a.max !== undefined && b.max !== undefined && a.max !== b.max) return true;
  if (a.exact !== undefined && b.max !== undefined && a.exact !== b.max) return true;
  if (a.max !== undefined && b.exact !== undefined && a.max !== b.exact) return true;
  return false;
}

function isSameBudgetGroup(a: Requirement, b: Requirement): boolean {
  return (
    a.decisionKey === 'budget' &&
    b.decisionKey === 'budget' &&
    a.normalizedKey.startsWith('constraint.budget') &&
    b.normalizedKey.startsWith('constraint.budget')
  );
}

/**
 * Deduplicates equivalent requirements (e.g. AI + rules extracting the same fact
 * or repeated client messages) while merging evidence spans and preserving
 * stricter uncertainty.
 */
export function deduplicateRequirements(requirements: Requirement[]): Requirement[] {
  const decisionsWithEvidence = new Set(
    requirements.filter((r) => r.status !== 'MISSING').map((r) => r.decisionKey),
  );

  const filtered = requirements.filter(
    (r) => !(r.status === 'MISSING' && decisionsWithEvidence.has(r.decisionKey)),
  );

  const deduped: Requirement[] = [];
  for (const candidate of filtered) {
    const existingIdx = deduped.findIndex((existing) => {
      if (existing.status === 'MISSING' && candidate.status === 'MISSING') {
        return existing.decisionKey === candidate.decisionKey;
      }
      if (existing.decisionKey !== candidate.decisionKey) return false;
      if (existing.normalizedKey !== candidate.normalizedKey) return false;
      if (existing.intent !== candidate.intent) return false;
      if (numericDiffers(existing.numericConstraint, candidate.numericConstraint)) return false;

      return (
        quotesOverlap(existing.evidence, candidate.evidence) ||
        existing.normalizedKey.startsWith('feature.') ||
        existing.normalizedKey.startsWith('deliverable.page.') ||
        (existing.numericConstraint?.exact !== undefined &&
          existing.numericConstraint.exact === candidate.numericConstraint?.exact)
      );
    });

    if (existingIdx === -1) {
      deduped.push(candidate);
      continue;
    }

    const existing = deduped[existingIdx]!;
    const mergedEvidence = mergeEvidenceSpans(existing.evidence, candidate.evidence);
    const existingRank = STATUS_STRICTNESS[existing.status];
    const candidateRank = STATUS_STRICTNESS[candidate.status];

    if (candidateRank > existingRank) {
      deduped[existingIdx] = {
        ...candidate,
        evidence: mergedEvidence,
      };
    } else if (
      candidateRank === existingRank &&
      candidate.origin === 'AI' &&
      existing.origin === 'RULES'
    ) {
      deduped[existingIdx] = {
        ...candidate,
        evidence: mergedEvidence,
        verification: {
          ...existing.verification,
          reasons: Array.from(
            new Set([...existing.verification.reasons, ...candidate.verification.reasons]),
          ),
          checks: [...existing.verification.checks],
        },
      };
    } else {
      deduped[existingIdx] = {
        ...existing,
        evidence: mergedEvidence,
      };
    }
  }

  return deduped;
}

/**
 * Compares existing requirements against incoming requirements (or checks
 * intra-request tensions) to detect contradictions without flagging compatible
 * additions (such as Menu page + Contact page).
 */
export function detectConflicts(
  existing: Requirement[],
  incoming: Requirement[],
): RequirementConflict[] {
  const conflicts: RequirementConflict[] = [];
  const seenPairs = new Set<string>();

  for (const inc of incoming) {
    if (inc.status === 'MISSING') continue;

    for (const prev of existing) {
      if (prev.status === 'MISSING' || prev === inc) continue;
      if (
        prev.id === inc.id &&
        prev.evidence[0]?.messageId &&
        prev.evidence[0]?.messageId === inc.evidence[0]?.messageId
      ) {
        continue;
      }

      const sameKey =
        prev.normalizedKey === inc.normalizedKey || isSameBudgetGroup(prev, inc);
      if (!sameKey) continue;

      // Exact same quote/value or restatement of same boolean feature/named page is not a conflict
      const isRestatedFeatureOrPage =
        prev.intent === inc.intent &&
        !numericDiffers(prev.numericConstraint, inc.numericConstraint) &&
        (prev.normalizedKey.startsWith('feature.') ||
          prev.normalizedKey.startsWith('deliverable.page.'));

      if (
        isRestatedFeatureOrPage ||
        (prev.intent === inc.intent &&
          quotesOverlap(prev.evidence, inc.evidence) &&
          !numericDiffers(prev.numericConstraint, inc.numericConstraint))
      ) {
        continue;
      }

      const pairKey = `${prev.normalizedKey}:${prev.id}:${inc.id}`;
      if (seenPairs.has(pairKey)) continue;

      // 1. Inclusion vs Exclusion
      if (prev.intent !== inc.intent && (prev.intent === 'EXCLUDE' || inc.intent === 'EXCLUDE')) {
        seenPairs.add(pairKey);
        conflicts.push({
          id: `conflict-${prev.normalizedKey}-${conflicts.length + 1}`,
          type: inc.intent === 'EXCLUDE' ? 'SCOPE_REDUCTION' : 'INCLUSION_VS_EXCLUSION',
          decisionKey: inc.decisionKey,
          normalizedKey: inc.normalizedKey,
          explanation: `Conflicting polarity on "${inc.normalizedKey}": "${prev.evidence[0]?.quote ?? prev.statement}" vs "${inc.evidence[0]?.quote ?? inc.statement}".`,
          previousRequirement: prev,
          incomingRequirement: inc,
        });
        continue;
      }

      // 2. Budget contradiction (e.g. ₹15,000 vs max ₹10,000)
      if (prev.decisionKey === 'budget' && inc.decisionKey === 'budget') {
        if (prev.status === 'CONFIRMED' || numericDiffers(prev.numericConstraint, inc.numericConstraint)) {
          seenPairs.add(pairKey);
          conflicts.push({
            id: `conflict-budget-${conflicts.length + 1}`,
            type: 'BUDGET_CONTRADICTION',
            decisionKey: 'budget',
            normalizedKey: inc.normalizedKey,
            explanation: `Budget changed from "${prev.evidence[0]?.quote ?? prev.statement}" to "${inc.evidence[0]?.quote ?? inc.statement}".`,
            previousRequirement: prev,
            incomingRequirement: inc,
          });
        }
        continue;
      }

      // 3. Page count / numeric contradiction
      if (numericDiffers(prev.numericConstraint, inc.numericConstraint)) {
        seenPairs.add(pairKey);
        conflicts.push({
          id: `conflict-num-${conflicts.length + 1}`,
          type: 'NUMERIC_CONTRADICTION',
          decisionKey: inc.decisionKey,
          normalizedKey: inc.normalizedKey,
          explanation: `Quantity changed from "${prev.evidence[0]?.quote ?? prev.statement}" to "${inc.evidence[0]?.quote ?? inc.statement}".`,
          previousRequirement: prev,
          incomingRequirement: inc,
        });
        continue;
      }

      // 4. Date contradiction on confirmed deadline
      if (
        prev.decisionKey === 'deadline' &&
        prev.status === 'CONFIRMED' &&
        !quotesOverlap(prev.evidence, inc.evidence)
      ) {
        seenPairs.add(pairKey);
        conflicts.push({
          id: `conflict-date-${conflicts.length + 1}`,
          type: 'DATE_CONTRADICTION',
          decisionKey: 'deadline',
          normalizedKey: 'constraint.deadline',
          explanation: `Deadline changed from "${prev.evidence[0]?.quote ?? prev.statement}" to "${inc.evidence[0]?.quote ?? inc.statement}".`,
          previousRequirement: prev,
          incomingRequirement: inc,
        });
        continue;
      }

      // 5. Responsibility or general direct contradiction on CONFIRMED requirement
      if (prev.status === 'CONFIRMED' && !quotesOverlap(prev.evidence, inc.evidence)) {
        const type: ConflictType =
          prev.decisionKey === 'content_owner' || prev.decisionKey === 'hosting_domain'
            ? 'RESPONSIBILITY_CONFLICT'
            : 'DIRECT_CONTRADICTION';
        seenPairs.add(pairKey);
        conflicts.push({
          id: `conflict-${prev.decisionKey}-${conflicts.length + 1}`,
          type,
          decisionKey: prev.decisionKey,
          normalizedKey: prev.normalizedKey,
          explanation: `New statement "${inc.evidence[0]?.quote ?? inc.statement}" conflicts with confirmed "${prev.evidence[0]?.quote ?? prev.statement}".`,
          previousRequirement: prev,
          incomingRequirement: inc,
        });
      }
    }
  }

  return conflicts;
}

/**
 * Detects soft feasibility tensions within a set of requirements (e.g.
 * "simple website" combined with 15 pages, or WhatsApp ordering alongside
 * online payments without explaining how they coexist).
 */
export function detectFeasibilityTensions(
  requirements: Requirement[],
  fullText: string,
): RequirementConflict[] {
  const tensions: RequirementConflict[] = [];

  const pageCountReq = requirements.find(
    (r) =>
      r.normalizedKey === 'deliverable.pages.count' &&
      (r.numericConstraint?.exact ?? r.numericConstraint?.max ?? 0) >= 10,
  );
  const simpleMention = /\bsimple\b/i.exec(fullText);

  if (pageCountReq && simpleMention) {
    const simpleReq: Requirement = {
      id: 'tension-simple-scope',
      decisionKey: 'purpose',
      statement: 'Client asked for a "simple" build',
      normalizedKey: 'project.simplicity',
      status: 'UNCLEAR',
      intent: 'INCLUDE',
      modality: 'PREFERRED',
      evidence: [
        {
          messageId: pageCountReq.evidence[0]?.messageId ?? 'msg-1',
          quote: simpleMention[0],
          start: simpleMention.index,
          end: simpleMention.index + simpleMention[0].length,
        },
      ],
      verification: {
        state: 'PARTIAL',
        reasons: ['VAGUE_LANGUAGE'],
        checks: [],
      },
      origin: 'RULES',
      dependencies: [],
    };
    tensions.push({
      id: 'tension-simple-many-pages',
      type: 'FEASIBILITY_TENSION',
      decisionKey: 'pages',
      normalizedKey: 'deliverable.pages.count',
      explanation: `Feasibility tension: client requested "${simpleMention[0]}" alongside "${pageCountReq.evidence[0]?.quote ?? pageCountReq.statement}". Confirm layout complexity and page scope.`,
      previousRequirement: simpleReq,
      incomingRequirement: pageCountReq,
    });
  }

  const hasWhatsApp = requirements.find(
    (r) => r.normalizedKey === 'feature.whatsapp_ordering' && r.intent === 'INCLUDE',
  );
  const hasPayments = requirements.find(
    (r) => r.normalizedKey === 'feature.online_payments' && r.intent === 'INCLUDE',
  );
  if (hasWhatsApp && hasPayments) {
    tensions.push({
      id: 'tension-whatsapp-vs-payments',
      type: 'INCOMPATIBLE_CHOICE',
      decisionKey: 'features',
      normalizedKey: 'feature.ordering',
      explanation:
        'Ordering workflow tension: both WhatsApp ordering and online payments are present. Confirm whether online payment replaces WhatsApp ordering or runs alongside it.',
      previousRequirement: hasWhatsApp,
      incomingRequirement: hasPayments,
    });
  }

  return tensions;
}

export function resolveRequirementConflict(
  requirements: Requirement[],
  conflicts: RequirementConflict[],
  conflictId: string,
  choice: 'KEEP_PREVIOUS' | 'ACCEPT_NEW' | 'MARK_UNRESOLVED',
): { requirements: Requirement[]; conflicts: RequirementConflict[] } {
  const target = conflicts.find((c) => c.id === conflictId);
  if (!target) {
    return { requirements, conflicts };
  }

  let nextReqs = [...requirements];

  if (choice === 'ACCEPT_NEW') {
    nextReqs = nextReqs.filter((r) => r.id !== target.previousRequirement.id);
    if (!nextReqs.some((r) => r.id === target.incomingRequirement.id)) {
      nextReqs.push(target.incomingRequirement);
    }
  } else if (choice === 'MARK_UNRESOLVED') {
    nextReqs = nextReqs.map((r) =>
      r.id === target.previousRequirement.id
        ? {
            ...r,
            status: 'UNCLEAR',
            verification: {
              state: 'CONFLICTING',
              reasons: Array.from(new Set([...r.verification.reasons, 'CONFLICTING_EVIDENCE'])),
              checks: [
                ...r.verification.checks,
                {
                  code: 'CONFLICTING_EVIDENCE',
                  passed: false,
                  message: target.explanation,
                },
              ],
            },
          }
        : r,
    );
  }

  const resolvedAt = new Date().toISOString();
  const nextConflicts = conflicts.map((c) =>
    c.id === conflictId ? { ...c, resolution: { choice, resolvedAt } } : c,
  );

  return { requirements: nextReqs, conflicts: nextConflicts };
}
