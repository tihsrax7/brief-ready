import { describe, expect, it } from 'vitest';
import { buildVerifiedRequirementsReview } from '../lib/merge';
import { applyClientReplyToWorkspace, createWorkspaceFromInitialReview } from '../lib/workspace';
import type { AnalysisTrace, ProjectWorkspaceState } from '../lib/types';

const trace = {
  mode: 'RULES_ONLY',
  model: 'x',
  durationMs: 1,
  candidateCount: 0,
  evidenceMatchedCount: 0,
  unsupportedCount: 0,
  downgradedCount: 0,
  rulesMatchedCount: 0,
  conflictCount: 0,
  stages: [],
} as unknown as AnalysisTrace;

function start(text: string): ProjectWorkspaceState {
  const r = buildVerifiedRequirementsReview(text, null, 'rules-only', [], 'msg-1');
  return createWorkspaceFromInitialReview({ requestText: text, requirements: r.requirements, trace });
}

function reply(ws: ProjectWorkspaceState, text: string): ProjectWorkspaceState {
  const id = `msg-${ws.messages.length + 1}`;
  const r = buildVerifiedRequirementsReview(text, null, 'rules-only', [], id);
  return applyClientReplyToWorkspace({
    state: ws,
    replyText: text,
    replyRequirements: r.requirements,
    replyTrace: trace,
    replyMessageId: id,
  });
}

const CAFE =
  'hi, need website for my cafe asap. budget around 25-30k. maybe 4-5 pages, menu and online order on whatsapp. no login needed. logo we will send. hosting you decide. Also login for staff would be nice.';

describe('client reply answers open points', () => {
  it('closes pages, budget range and the login clash instead of adding new clashes', () => {
    let ws = start(CAFE);
    expect(ws.conflicts.some((c) => c.normalizedKey === 'feature.authentication')).toBe(true);

    ws = reply(ws, 'deadline is 20 jan. budget fixed 28k. pages: home, menu, about, contact. no staff login.');

    // No clash left on login or budget: the reply answered both.
    expect(ws.conflicts.filter((c) => c.normalizedKey === 'feature.authentication')).toHaveLength(0);
    expect(ws.conflicts.filter((c) => c.type === 'BUDGET_CONTRADICTION')).toHaveLength(0);

    // Login is now simply excluded.
    const login = ws.requirements.filter((r) => r.normalizedKey === 'feature.authentication');
    expect(login.every((r) => r.intent === 'EXCLUDE')).toBe(true);

    // Named pages replace the vague "4-5 pages".
    expect(ws.decisions.pages).toBe('CONFIRMED');
    expect(ws.requirements.some((r) => r.evidence[0]?.quote === '4-5 pages')).toBe(false);

    // The old range is gone; only the new budget answer remains.
    const budgets = ws.requirements.filter((r) => r.decisionKey === 'budget' && r.status !== 'MISSING');
    expect(budgets).toHaveLength(1);
    expect(budgets[0]?.numericConstraint?.exact).toBe(28000);

    expect(ws.decisions.deadline).toBe('CONFIRMED');
    expect(ws.decisions.features).toBe('CONFIRMED');
  });

  it('still flags a budget outside the earlier range', () => {
    let ws = start('Need a website for my salon. Budget 25-30k.');
    ws = reply(ws, 'Budget is 50k now.');
    expect(ws.conflicts.some((c) => c.type === 'BUDGET_CONTRADICTION')).toBe(true);
  });

  it('still flags dropping a firm ask', () => {
    let ws = start('Need a website for my gym with a login for members.');
    ws = reply(ws, 'No login needed.');
    expect(ws.conflicts.some((c) => c.normalizedKey === 'feature.authentication')).toBe(true);
  });

  it('accepts an exact page count inside the earlier range', () => {
    let ws = start('Need a website for my clinic, maybe 4-5 pages.');
    ws = reply(ws, '5 pages.');
    expect(ws.decisions.pages).toBe('CONFIRMED');
    expect(ws.conflicts.filter((c) => c.decisionKey === 'pages')).toHaveLength(0);
  });
});

describe('timing words stay with the deadline', () => {
  it('does not mark the purpose unclear because of "asap"', () => {
    const ws = start('need website for my cafe asap');
    expect(ws.decisions.purpose).toBe('CONFIRMED');
    expect(ws.decisions.deadline).toBe('UNCLEAR');
  });

});
