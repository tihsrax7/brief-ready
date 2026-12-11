import { describe, expect, it } from 'vitest';
import { compareScopeAgainstProposal, createProposalSnapshot } from '../lib/collab/proposal-lifecycle';
import { buildVerifiedRequirementsReview } from '../lib/merge';
import { buildProposal } from '../lib/proposal';
import { createAnalysisTrace } from '../lib/trace';
import { applyClientReplyToWorkspace, createWorkspaceFromInitialReview } from '../lib/workspace';

const trace = () =>
  createAnalysisTrace({ mode: 'RULES_ONLY', model: 't', startedAtMs: 0, candidateCount: 0, evidenceMatchedCount: 0, unsupportedCount: 0, downgradedCount: 0, rulesMatchedCount: 0, conflictCount: 0, stages: [] });

const START = 'Bakery ki site chahiye. Pages: home, menu, contact. Budget 20k max. Online payment baad mein dekhte hain.';

function setup() {
  const o = buildVerifiedRequirementsReview(START, null, 'rules-only');
  const ws = createWorkspaceFromInitialReview({ requestText: START, requirements: o.requirements, trace: trace(), replaced: o.replaced });
  const proposal = createProposalSnapshot({ projectId: 'p', revisionId: 'rev-1', version: 1, workspace: ws, issueImmediately: true });
  const text = 'Ek blog section bhi chahiye aur online payment launch pe hi chahiye.';
  const r = buildVerifiedRequirementsReview(text, null, 'rules-only', [], 'msg-2');
  const after = applyClientReplyToWorkspace({ state: ws, replyText: text, replyRequirements: r.requirements, replyTrace: trace(), replyMessageId: 'msg-2', replyReplaced: r.replaced });
  return { proposal, after };
}

describe('scope changes after the client acknowledged a proposal (live check 12 Dec)', () => {
  it('does not report the budget as changed when the client words are the same', () => {
    const { proposal, after } = setup();
    const diffs = compareScopeAgainstProposal(proposal, after);
    expect(diffs.some((d) => d.kind === 'CHANGED_CONSTRAINT' && d.decisionKey === 'budget')).toBe(false);
  });

  it('a new feature needs a decision, and a saved decision sticks', () => {
    const { proposal, after } = setup();
    const diffs = compareScopeAgainstProposal(proposal, after);
    const blog = diffs.find((d) => /blog/i.test(d.currentSummary));
    expect(blog?.decisionStatus).toBe('PENDING');
    const reqId = blog!.id.replace(/^diff-/, '');
    const decided = compareScopeAgainstProposal(proposal, { ...after, scopeDecisions: { [reqId]: 'DEFERRED' } });
    expect(decided.find((d) => d.id === blog!.id)?.decisionStatus).toBe('DEFERRED');
  });
});

describe('client portal hosting answers (live check 12 Dec)', () => {
  it.each([
    'Hosting and domain: Domain aur hosting dono freelancer arrange karega.',
    'Hosting and domain: Domain aur hosting client ke paas hai.',
    'Hosting and domain: Domain client ke paas hai, hosting freelancer arrange karega.',
  ])('"%s" settles hosting and domain', (text) => {
    const o = buildVerifiedRequirementsReview(text, null, 'rules-only');
    expect(o.requirements.find((r) => r.decisionKey === 'hosting_domain')?.status).toBe('CONFIRMED');
  });
});

describe('live check 12 Dec, second pass', () => {
  it('a reply requirement never reuses an id from an earlier message', () => {
    const o = buildVerifiedRequirementsReview(START, null, 'rules-only');
    const ws = createWorkspaceFromInitialReview({ requestText: START, requirements: o.requirements, trace: trace(), replaced: o.replaced });
    const text = 'Ek blog section bhi chahiye.';
    const r = buildVerifiedRequirementsReview(text, null, 'rules-only', [], 'msg-2');
    // AI ids restart at "1" for each message: copy an existing id onto the reply item.
    const clash = r.requirements.map((x, i) => (i === 0 ? { ...x, id: ws.requirements[0]!.id } : x));
    const after = applyClientReplyToWorkspace({ state: ws, replyText: text, replyRequirements: clash, replyTrace: trace(), replyMessageId: 'msg-2' });
    const ids = after.requirements.map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('something brought back later is not also listed as "not in this quote"', () => {
    const { after } = setup();
    const p = buildProposal(after);
    const payment = p.lines.filter((l) => /online payment/i.test(l.title));
    expect(payment.some((l) => l.group === 'excluded')).toBe(false);
  });
});
