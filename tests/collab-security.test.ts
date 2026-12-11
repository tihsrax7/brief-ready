import { describe, expect, it } from 'vitest';
import { MemoryCollabStore } from '@/lib/collab/memory-store';
import {
  acknowledgeProposalByShareToken,
  createCollabProject,
  createShareSessionForProject,
  deleteOwnerProject,
  getClientClarificationSession,
  getClientProposalSession,
  getOwnerProjectBundle,
  issueProposalForProject,
  revokeShareSessionForProject,
  submitClientClarificationResponses,
} from '@/lib/collab/service';
import { hashShareToken } from '@/lib/collab/tokens';
import { buildVerifiedRequirementsReview } from '@/lib/merge';
import { createWorkspaceFromInitialReview } from '@/lib/workspace';
import { createAnalysisTrace } from '@/lib/trace';

function makeWorkspace(text: string) {
  const out = buildVerifiedRequirementsReview(text, null, 'rules-only', [], 'msg-1');
  const trace = createAnalysisTrace({
    mode: 'RULES_ONLY',
    startedAtMs: Date.now() - 5,
    candidateCount: 0,
    evidenceMatchedCount: 0,
    unsupportedCount: 0,
    downgradedCount: 0,
    rulesMatchedCount: out.rulesMatchedCount,
    conflictCount: 0,
    stages: [],
  });
  return createWorkspaceFromInitialReview({
    requestText: text,
    requirements: out.requirements,
    trace,
  });
}

const makeVerifier = () => async (token: string) => {
  if (token === 'token-user-a') return { uid: 'user-a', email: 'a@example.com', isAnonymous: false };
  if (token === 'token-user-b') return { uid: 'user-b', email: 'b@example.com', isAnonymous: false };
  return null;
};

describe('Collaboration Security & Access Control', () => {
  it('enforces owner authentication and cross-user isolation', async () => {
    const store = new MemoryCollabStore();
    const deps = { store, verifyOwner: makeVerifier(), now: () => new Date('2026-12-12T10:00:00Z') };
    const ws = makeWorkspace('Need a website for our bakery with 5 pages.');

    // Unauthenticated creation rejected
    const unauth = await createCollabProject(null, { title: 'Bakery', workspace: ws }, deps);
    expect(unauth.status).toBe(401);

    // User A creates project
    const created = await createCollabProject(
      'Bearer token-user-a',
      { title: 'Bakery Site', workspace: ws },
      deps,
    );
    expect(created.status).toBe(201);
    const projectId = (created.json as { project: { id: string } }).project.id;

    // User B cannot read or delete User A's project
    const readB = await getOwnerProjectBundle('Bearer token-user-b', projectId, deps);
    expect(readB.status).toBe(403);

    const delB = await deleteOwnerProject('Bearer token-user-b', projectId, deps);
    expect(delB.status).toBe(403);

    // User A can read and delete
    const readA = await getOwnerProjectBundle('Bearer token-user-a', projectId, deps);
    expect(readA.status).toBe(200);

    const delA = await deleteOwnerProject('Bearer token-user-a', projectId, deps);
    expect(delA.status).toBe(200);
    expect(await store.getProject(projectId)).toBeNull();
  });

  it('stores only token hashes and enforces server-side expiration and revocation', async () => {
    const store = new MemoryCollabStore();
    let currentTime = new Date('2026-12-12T10:00:00Z');
    const deps = { store, verifyOwner: makeVerifier(), now: () => currentTime };
    const ws = makeWorkspace('Need a bakery website.');

    const created = await createCollabProject(
      'Bearer token-user-a',
      { title: 'Bakery', workspace: ws },
      deps,
    );
    const projectId = (created.json as { project: { id: string } }).project.id;

    const shareRes = await createShareSessionForProject(
      'Bearer token-user-a',
      projectId,
      { scope: 'CLARIFICATION', expiresInHours: 24 },
      deps,
    );
    expect(shareRes.status).toBe(201);
    const { token, session } = shareRes.json as { token: string; session: { id: string } };

    // Stored session uses SHA-256 hash, never raw token
    const storedSession = await store.getShareSessionById(session.id);
    expect(storedSession?.tokenHash).toBe(hashShareToken(token));
    expect(storedSession?.tokenHash).not.toBe(token);

    // Valid token works
    const getOk = await getClientClarificationSession(token, deps);
    expect(getOk.status).toBe(200);
    // Sanitized output must not leak raw source messages or traces
    expect((getOk.json as Record<string, unknown>).workspace).toBeUndefined();
    expect((getOk.json as Record<string, unknown>).messages).toBeUndefined();

    // Tampered/invalid token fails
    const badTok = await getClientClarificationSession('invalid_tampered_token_123456789012345', deps);
    expect(badTok.status).toBe(404);

    // Expired token fails server-side
    currentTime = new Date('2026-12-13T11:00:00Z');
    const expired = await getClientClarificationSession(token, deps);
    expect(expired.status).toBe(410);

    // New token revoked immediately fails
    currentTime = new Date('2026-12-13T12:00:00Z');
    const shareRes2 = await createShareSessionForProject(
      'Bearer token-user-a',
      projectId,
      { scope: 'CLARIFICATION', expiresInHours: 24 },
      deps,
    );
    const { token: token2, session: session2 } = shareRes2.json as {
      token: string;
      session: { id: string };
    };
    const revokeRes = await revokeShareSessionForProject(
      'Bearer token-user-a',
      projectId,
      session2.id,
      deps,
    );
    expect(revokeRes.status).toBe(200);
    const afterRevoke = await getClientClarificationSession(token2, deps);
    expect(afterRevoke.status).toBe(410);
  });

  it('prevents cross-scope escalation, cross-project question tampering, and duplicate submissions', async () => {
    const store = new MemoryCollabStore();
    const deps = { store, verifyOwner: makeVerifier(), now: () => new Date('2026-12-12T10:00:00Z') };

    const p1 = (
      await createCollabProject(
        'Bearer token-user-a',
        { title: 'Project 1', workspace: makeWorkspace('Need a dental clinic site.') },
        deps,
      )
    ).json as { project: { id: string }; bundle: { questions: Array<{ id: string }> } };
    const p2 = (
      await createCollabProject(
        'Bearer token-user-a',
        { title: 'Project 2', workspace: makeWorkspace('Need a logo.') },
        deps,
      )
    ).json as { project: { id: string }; bundle: { questions: Array<{ id: string }> } };

    const clarifyShare = (
      await createShareSessionForProject(
        'Bearer token-user-a',
        p1.project.id,
        { scope: 'CLARIFICATION', expiresInHours: 24 },
        deps,
      )
    ).json as { token: string };

    // Clarification token cannot read or acknowledge a proposal
    const propAttempt = await getClientProposalSession(clarifyShare.token, deps);
    expect(propAttempt.status).toBe(403);

    // Issue proposal on P1 and try acknowledging with the clarification token -> 403
    const propRes = (
      await issueProposalForProject(
        'Bearer token-user-a',
        p1.project.id,
        {
          currency: '₹',
          prices: {},
          issueImmediately: true,
        },
        deps,
      )
    ).json as { proposal: { id: string; version: number; integrityHash: string } };

    const ackWithClarify = await acknowledgeProposalByShareToken(
      clarifyShare.token,
      {
        proposalId: propRes.proposal.id,
        proposalVersion: propRes.proposal.version,
        proposalHash: propRes.proposal.integrityHash,
        confirmedReviewed: true,
        acknowledgmentText: 'I have reviewed the scope, deliverables, exclusions and pricing shown in this proposal.',
      },
      deps,
    );
    expect(ackWithClarify.status).toBe(403);

    // Question ID from Project 2 submitted into Project 1's session -> 403
    const crossQuestion = await submitClientClarificationResponses(
      clarifyShare.token,
      {
        submissionId: 'sub_cross_project_1',
        answers: [{ questionId: p2.bundle.questions[0]!.id, value: '2026-12-30' }],
      },
      deps,
    );
    expect(crossQuestion.status).toBe(403);

    // Idempotent duplicate submission
    const p1QuestionId = p1.bundle.questions[0]!.id;
    const first = await submitClientClarificationResponses(
      clarifyShare.token,
      {
        submissionId: 'sub_idempotent_1234',
        answers: [{ questionId: p1QuestionId, value: '2026-12-30' }],
      },
      deps,
    );
    expect(first.status).toBe(200);
    expect((first.json as { duplicate: boolean }).duplicate).toBe(false);

    const second = await submitClientClarificationResponses(
      clarifyShare.token,
      {
        submissionId: 'sub_idempotent_1234',
        answers: [{ questionId: p1QuestionId, value: '2026-12-30' }],
      },
      deps,
    );
    expect(second.status).toBe(200);
    expect((second.json as { duplicate: boolean }).duplicate).toBe(true);
    expect((await store.listResponses(p1.project.id)).length).toBe(1);

    // Tampered proposal hash rejected on valid PROPOSAL link
    const propShare = (
      await createShareSessionForProject(
        'Bearer token-user-a',
        p1.project.id,
        { scope: 'PROPOSAL', proposalId: propRes.proposal.id, expiresInHours: 48 },
        deps,
      )
    ).json as { token: string };

    const tamperedAck = await acknowledgeProposalByShareToken(
      propShare.token,
      {
        proposalId: propRes.proposal.id,
        proposalVersion: propRes.proposal.version,
        proposalHash: '0'.repeat(64),
        confirmedReviewed: true,
        acknowledgmentText: 'I have reviewed the scope, deliverables, exclusions and pricing shown in this proposal.',
      },
      deps,
    );
    expect(tamperedAck.status).toBe(409);
  });
});
