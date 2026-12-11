import { createHash, randomBytes } from 'node:crypto';
import type { ProposalSnapshot } from '../types';

/** Generates a 256-bit cryptographically random URL-safe bearer token. */
export function generateShareToken(): string {
  return randomBytes(32).toString('base64url');
}

/** Deterministic SHA-256 hex digest of a raw share token (never store raw tokens). */
export function hashShareToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/** Generates a safe random identifier with a readable prefix. */
export function generateCollabId(prefix: string): string {
  return `${prefix}_${randomBytes(9).toString('base64url')}`;
}

/**
 * Recursively sorts object keys so canonical JSON serialization is deterministic
 * regardless of property insertion order.
 */
export function canonicalJsonStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJsonStringify(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  const parts = keys.map((k) => `${JSON.stringify(k)}:${canonicalJsonStringify(obj[k])}`);
  return `{${parts.join(',')}}`;
}

/**
 * Computes a deterministic SHA-256 integrity hash over the immutable proposal content.
 * Excludes mutable status/lifecycle timestamps (`status`, `issuedAt`, `integrityHash`)
 * so verifying the hash against the core snapshot remains stable across ISSUED -> ACKNOWLEDGED.
 */
export function computeProposalIntegrityHash(
  snapshot: Omit<ProposalSnapshot, 'integrityHash' | 'status' | 'issuedAt'>,
): string {
  const canonicalPayload = canonicalJsonStringify({
    id: snapshot.id,
    projectId: snapshot.projectId,
    revisionId: snapshot.revisionId,
    version: snapshot.version,
    currency: snapshot.currency,
    items: snapshot.items.map((item) => ({
      key: item.key,
      group: item.group,
      decisionKey: item.decisionKey,
      title: item.title,
      quote: item.quote,
      note: item.note ?? null,
      addedByYou: Boolean(item.addedByYou),
      amountMinorUnits: item.amountMinorUnits,
    })),
    nowMinorUnits: snapshot.nowMinorUnits,
    assumptionMinorUnits: snapshot.assumptionMinorUnits,
    totalMinorUnits: snapshot.totalMinorUnits,
    exclusions: snapshot.exclusions,
    deferredItems: snapshot.deferredItems,
    pendingClarifications: snapshot.pendingClarifications,
    acceptanceCriteria: snapshot.acceptanceCriteria,
    terms: snapshot.terms,
    budgetWarning: snapshot.budgetWarning ?? null,
    clientName: snapshot.clientName ?? null,
    freelancerName: snapshot.freelancerName ?? null,
    createdAt: snapshot.createdAt,
  });

  return createHash('sha256').update(canonicalPayload, 'utf8').digest('hex');
}

export function verifyProposalIntegrityHash(snapshot: ProposalSnapshot): boolean {
  const expected = computeProposalIntegrityHash({
    id: snapshot.id,
    projectId: snapshot.projectId,
    revisionId: snapshot.revisionId,
    version: snapshot.version,
    currency: snapshot.currency,
    items: snapshot.items,
    nowMinorUnits: snapshot.nowMinorUnits,
    assumptionMinorUnits: snapshot.assumptionMinorUnits,
    totalMinorUnits: snapshot.totalMinorUnits,
    exclusions: snapshot.exclusions,
    deferredItems: snapshot.deferredItems,
    pendingClarifications: snapshot.pendingClarifications,
    acceptanceCriteria: snapshot.acceptanceCriteria,
    terms: snapshot.terms,
    ...(snapshot.budgetWarning ? { budgetWarning: snapshot.budgetWarning } : {}),
    ...(snapshot.clientName ? { clientName: snapshot.clientName } : {}),
    ...(snapshot.freelancerName ? { freelancerName: snapshot.freelancerName } : {}),
    createdAt: snapshot.createdAt,
  });
  return expected === snapshot.integrityHash;
}
