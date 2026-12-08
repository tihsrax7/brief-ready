import { buildReview, recomputeReviewFromItems } from './merge';
import { DECISION_KEYS } from './schema';
import type { DecisionKey, Item, Review } from './types';
import { norm } from './verify/quote';

export type ReplyConflict = {
  id: string;
  decision: DecisionKey;
  existingItem: Item;
  replyItem: Item;
};

export type ReplyMergeResult = {
  review: Review;
  conflicts: ReplyConflict[];
  resolvedDecisions: DecisionKey[];
};

function quotesMatch(a: string | null, b: string | null): boolean {
  if (!a || !b) return false;
  const na = norm(a);
  const nb = norm(b);
  return na === nb || na.includes(nb) || nb.includes(na);
}

function tagReplyItem(item: Item): Item {
  const replyNote = 'From client reply';
  return {
    ...item,
    id: item.id.startsWith('reply-') ? item.id : `reply-${item.id}`,
    note: item.note ? `${replyNote} (${item.note})` : replyNote,
  };
}

/**
 * Legacy-compatible reply review merger (used by unit tests and simple review callers).
 * The full BriefReady 2.0 workspace uses `reconcileRequirementsWithReply` in lib/versions.ts.
 */
export function mergeReviewsWithReply(
  originalReview: Review,
  replyReview: Review,
): ReplyMergeResult {
  const mergedItems: Item[] = [];
  const conflicts: ReplyConflict[] = [];
  const resolvedDecisions: DecisionKey[] = [];

  for (const item of originalReview.items) {
    if (item.decision === 'other') {
      mergedItems.push(item);
    }
  }

  for (const key of DECISION_KEYS) {
    const origStatus = originalReview.decisions[key];
    const origGroup = originalReview.items.filter((i) => i.decision === key);
    const replyStatus = replyReview.decisions[key];
    const replyEvidence = replyReview.items.filter(
      (i) => i.decision === key && i.status !== 'MISSING',
    );

    if (origStatus === 'CONFIRMED') {
      mergedItems.push(...origGroup);
      const existingConfirmed = origGroup.find((i) => i.status === 'CONFIRMED');
      const contradictingReply = replyEvidence.find(
        (r) =>
          existingConfirmed &&
          (!quotesMatch(existingConfirmed.quote, r.quote) || r.status === 'UNCLEAR'),
      );
      if (existingConfirmed && contradictingReply) {
        conflicts.push({
          id: `conflict-${key}`,
          decision: key,
          existingItem: existingConfirmed,
          replyItem: tagReplyItem(contradictingReply),
        });
      }
      continue;
    }

    if (replyStatus === 'CONFIRMED' && replyEvidence.length > 0) {
      mergedItems.push(...replyEvidence.map(tagReplyItem));
      resolvedDecisions.push(key);
      continue;
    }

    if (origStatus === 'MISSING' && replyEvidence.length > 0) {
      mergedItems.push(...replyEvidence.map(tagReplyItem));
      continue;
    }

    if (origStatus === 'UNCLEAR' && replyEvidence.length > 0) {
      const combined = [...origGroup];
      for (const candidate of replyEvidence) {
        if (!combined.some((existing) => quotesMatch(existing.quote, candidate.quote))) {
          combined.push(tagReplyItem(candidate));
        }
      }
      mergedItems.push(...combined);
      continue;
    }

    mergedItems.push(...origGroup);
  }

  const nextMode =
    originalReview.mode === 'ai+rules' || replyReview.mode === 'ai+rules'
      ? 'ai+rules'
      : 'rules-only';

  const warnings = Array.from(new Set([...originalReview.warnings, ...replyReview.warnings]));

  return {
    review: recomputeReviewFromItems(mergedItems, originalReview.vague, nextMode, warnings),
    conflicts,
    resolvedDecisions,
  };
}

export function mergeClientReply(
  originalReview: Review,
  replyText: string,
  replyAiItems: Item[] | null | undefined = null,
  mode: 'ai+rules' | 'rules-only' = 'rules-only',
): ReplyMergeResult {
  const replyReview = buildReview(replyText, replyAiItems, mode);
  return mergeReviewsWithReply(originalReview, replyReview);
}

export function resolveReplyConflict(
  current: ReplyMergeResult,
  conflictId: string,
  choice: 'keep-original' | 'use-reply',
): ReplyMergeResult {
  const conflict = current.conflicts.find((c) => c.id === conflictId);
  if (!conflict) {
    return current;
  }

  let nextItems = current.review.items;
  if (choice === 'use-reply') {
    nextItems = [
      ...current.review.items.filter((i) => i.decision !== conflict.decision),
      { ...conflict.replyItem, source: 'user' as const },
    ];
  }

  const nextConflicts = current.conflicts.filter((c) => c.id !== conflictId);
  const nextReview = recomputeReviewFromItems(
    nextItems,
    current.review.vague,
    current.review.mode,
    current.review.warnings,
  );

  return {
    review: nextReview,
    conflicts: nextConflicts,
    resolvedDecisions: current.resolvedDecisions,
  };
}
