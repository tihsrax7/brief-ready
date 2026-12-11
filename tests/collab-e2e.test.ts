import { describe, expect, it } from 'vitest';
import { MemoryCollabStore } from '@/lib/collab/memory-store';
import { compareScopeAgainstProposal } from '@/lib/collab/proposal-lifecycle';
import {
  acknowledgeProposalByShareToken,
  createCollabProject,
  createShareSessionForProject,
  getClientClarificationSession,
  getClientProposalSession,
  getOwnerProjectBundle,
  issueProposalForProject,
  submitClientClarificationResponses,
  updateOwnerProject,
} from '@/lib/collab/service';
import { verifyProposalIntegrityHash } from '@/lib/collab/tokens';
import { buildProposal } from '@/lib/proposal';
import { buildVerifiedRequirementsReview } from '@/lib/merge';
import { createAnalysisTrace } from '@/lib/trace';
import { applyClientReplyToWorkspace, createWorkspaceFromInitialReview } from '@/lib/workspace';
import type { ClarificationQuestion, ProjectWorkspaceState, ProposalSnapshot } from '@/lib/types';

const DEMO_INITIAL_REQUEST = `hello bhai apne clothing brand ke liye ek premium website
banvani hai. home products about wagera 4-5 pages enough honge.

payment gateway nhi chaiye abhi, whatsapp pe order aa jaye.
future me payment add krenge.

budget 15k tak hai but 20k ho sakta hai confirm nhi.
photos hum denge, content abhi decide nhi hai.

admin dashboard agar budget me hua toh add krna.
jaldi bana dena launch 20 ko hai.

domain shyd already hai. hosting ka tum dekh lena.
website fast aur mobile pe achi dikhni chaiye.`;

const verifyOwner = async (t: string) =>
  t === 'freelancer-token' ? { uid: 'freelancer-1', email: 'f@example.com', isAnonymous: false } : null;

function analyzeRules(text: string, messageId: string) {
  const out = buildVerifiedRequirementsReview(text, null, 'rules-only', [], messageId);
  const trace = createAnalysisTrace({
    mode: 'RULES_ONLY',
    startedAtMs: Date.now() - 4,
    candidateCount: 0,
    evidenceMatchedCount: 0,
    unsupportedCount: 0,
    downgradedCount: 0,
    rulesMatchedCount: out.rulesMatchedCount,
    conflictCount: out.tensions.length,
    stages: [],
  });
  return { out, trace };
}

describe('Round 3 Two-Device Workflow E2E (Judge Demo Scenario)', () => {
  it('completes request -> client portal sync -> proposal -> ack -> post-ack scope change', async () => {
    const store = new MemoryCollabStore();
    const deps = { store, verifyOwner, now: () => new Date('2026-12-12T12:00:00Z') };

    // Stage 1: Initial Hinglish clothing brand request
    const initial = analyzeRules(DEMO_INITIAL_REQUEST, 'msg-1');
    const ws1 = createWorkspaceFromInitialReview({
      requestText: DEMO_INITIAL_REQUEST,
      requirements: initial.out.requirements,
      trace: initial.trace,
      ...(initial.out.replaced.length > 0 ? { replaced: initial.out.replaced } : {}),
    });

    expect(ws1.decisions.purpose).not.toBe('MISSING');
    expect(ws1.requirements.some((r) => r.decisionKey === 'purpose' && /clothing brand/i.test(r.evidence[0]?.quote ?? ''))).toBe(true);
    expect(ws1.decisions.pages).toBe('UNCLEAR');
    expect(ws1.requirements.some((r) => r.normalizedKey === 'feature.whatsapp_ordering' && r.intent === 'INCLUDE')).toBe(true);
    expect(ws1.requirements.some((r) => r.normalizedKey === 'feature.online_payments' && (r.intent === 'EXCLUDE' || r.deferred))).toBe(true);

    // Freelancer enables connected collaboration & creates share link
    const created = await createCollabProject(
      'Bearer freelancer-token',
      { title: 'Clothing Brand Website', workspace: ws1 },
      deps,
    );
    expect(created.status).toBe(201);
    const projectId = (created.json as { project: { id: string } }).project.id;

    const shareRes = await createShareSessionForProject(
      'Bearer freelancer-token',
      projectId,
      { scope: 'CLARIFICATION', expiresInHours: 72 },
      deps,
    );
    expect(shareRes.status).toBe(201);
    const clarifyToken = (shareRes.json as { token: string }).token;

    // Stage 2: Client opens clarification portal on second device
    const clientView = await getClientClarificationSession(clarifyToken, deps);
    expect(clientView.status).toBe(200);
    const questions = (clientView.json as { questions: ClarificationQuestion[] }).questions;
    expect(questions.length).toBeGreaterThan(0);

    const findQ = (key: string) => questions.find((q) => q.decisionKeys.includes(key as never));
    const answers: Array<{ questionId: string; value: string; structuredValue?: Record<string, unknown> }> = [];

    const qPages = findQ('pages');
    if (qPages) answers.push({ questionId: qPages.id, value: '5 pages (Home, Products, About, FAQ, Contact)' });
    const qDeadline = findQ('deadline');
    if (qDeadline) {
      answers.push({
        questionId: qDeadline.id,
        value: '2026-12-30',
        structuredValue: { date: '2026-12-30' },
      });
    }
    const qContent = findQ('content_owner');
    if (qContent) {
      answers.push({
        questionId: qContent.id,
        value: 'Client will provide all text copy and photos',
        structuredValue: { choice: 'Client will provide all text copy and photos' },
      });
    }
    const qHosting = findQ('hosting_domain');
    if (qHosting) {
      answers.push({
        questionId: qHosting.id,
        value: 'Client owns domain, freelancer arranges hosting',
        structuredValue: { choice: 'Client owns domain, freelancer arranges hosting' },
      });
    }
    const qBudget = findQ('budget');
    if (qBudget) {
      answers.push({
        questionId: qBudget.id,
        value: '15000',
        structuredValue: { budgetMode: 'MAX', amount: 15000, currency: '₹' },
      });
    }

    const submitRes = await submitClientClarificationResponses(
      clarifyToken,
      {
        submissionId: 'sub_demo_stage2_01',
        answers,
        markComplete: true,
      },
      deps,
    );
    expect(submitRes.status).toBe(200);

    // Freelancer workspace receives update automatically without manual copy-paste
    const syncedBundle = await getOwnerProjectBundle('Bearer freelancer-token', projectId, deps);
    expect(syncedBundle.status).toBe(200);
    const syncedData = syncedBundle.json as {
      project: { workspace: ProjectWorkspaceState; status: string };
      revisions: unknown[];
      responses: unknown[];
    };
    expect(syncedData.revisions.length).toBe(2);
    expect(syncedData.responses.length).toBe(answers.length);
    expect(syncedData.project.workspace.readiness.clarityScore.confirmed).toBeGreaterThan(
      ws1.readiness.clarityScore.confirmed,
    );

    // Stage 3: Freelancer prices & issues immutable Proposal v1
    const built = buildProposal(syncedData.project.workspace);
    const prices: Record<string, number | null> = {};
    for (const line of built.lines) {
      if (line.group !== 'excluded') prices[line.key] = 4000;
    }

    const propRes = await issueProposalForProject(
      'Bearer freelancer-token',
      projectId,
      {
        currency: '₹',
        prices,
        acceptanceCriteria: ['All 5 pages and WhatsApp order link verified on mobile and desktop'],
        clientName: 'Aarav Clothing',
        freelancerName: 'Team -0Degree',
        issueImmediately: true,
      },
      deps,
    );
    expect(propRes.status).toBe(201);
    const prop1 = (propRes.json as { proposal: ProposalSnapshot }).proposal;
    expect(prop1.version).toBe(1);
    expect(prop1.status).toBe('ISSUED');
    expect(verifyProposalIntegrityHash(prop1)).toBe(true);

    // Stage 4: Client reviews proposal & explicitly acknowledges scope
    const propShare = await createShareSessionForProject(
      'Bearer freelancer-token',
      projectId,
      { scope: 'PROPOSAL', proposalId: prop1.id, expiresInHours: 168 },
      deps,
    );
    const propToken = (propShare.json as { token: string }).token;

    const clientPropView = await getClientProposalSession(propToken, deps);
    expect(clientPropView.status).toBe(200);
    expect((clientPropView.json as { hashVerified: boolean }).hashVerified).toBe(true);

    const ackRes = await acknowledgeProposalByShareToken(
      propToken,
      {
        proposalId: prop1.id,
        proposalVersion: prop1.version,
        proposalHash: prop1.integrityHash,
        confirmedReviewed: true,
        acknowledgmentText:
          'I have reviewed the scope, deliverables, exclusions and pricing shown in this proposal.',
      },
      deps,
    );
    expect(ackRes.status).toBe(200);

    const afterAckBundle = await getOwnerProjectBundle('Bearer freelancer-token', projectId, deps);
    expect((afterAckBundle.json as { project: { status: string } }).project.status).toBe(
      'ACKNOWLEDGED',
    );

    // Stage 5: Scope change after acknowledgment
    const scopeChangeMsg =
      'Actually online payments, customer login aur admin dashboard bhi abhi add kar do. Same budget aur deadline rakhna.';
    const changeParsed = analyzeRules(scopeChangeMsg, 'msg-3');
    const wsAfterChange = applyClientReplyToWorkspace({
      state: (afterAckBundle.json as { project: { workspace: ProjectWorkspaceState } }).project.workspace,
      replyText: scopeChangeMsg,
      replyRequirements: changeParsed.out.requirements,
      replyTrace: changeParsed.trace,
      replyMessageId: 'msg-3',
    });

    await updateOwnerProject(
      'Bearer freelancer-token',
      projectId,
      { workspace: wsAfterChange },
      deps,
    );

    const postChangeBundle = await getOwnerProjectBundle('Bearer freelancer-token', projectId, deps);
    const diffs = (postChangeBundle.json as { scopeDiffs: Array<{ kind: string; normalizedKey: string }> })
      .scopeDiffs;
    expect(diffs.length).toBeGreaterThan(0);
    expect(
      diffs.some(
        (d) => d.kind === 'NEW_REQUIREMENT' || d.kind === 'REACTIVATED_REQUIREMENT' || d.kind === 'CONFLICTING_REQUIREMENT',
      ),
    ).toBe(true);

    // Original acknowledged proposal v1 remains immutable
    const storedProp1 = await store.getProposal(projectId, prop1.id);
    expect(storedProp1?.status).toBe('ACKNOWLEDGED');
    expect(storedProp1?.integrityHash).toBe(prop1.integrityHash);
    expect(compareScopeAgainstProposal(prop1, wsAfterChange).length).toBeGreaterThan(0);
  });
});
