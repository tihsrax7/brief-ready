import { describe, expect, it } from 'vitest';
import { buildVerifiedRequirementsReview } from '../lib/merge';
import { buildProposal, cleanTitle, EMPTY_PROPOSAL_INPUTS, proposalToText } from '../lib/proposal';
import { createAnalysisTrace } from '../lib/trace';
import type { ProposalInputs } from '../lib/types';
import { createWorkspaceFromInitialReview, setProposalInputsInWorkspace } from '../lib/workspace';

const trace = () =>
  createAnalysisTrace({
    mode: 'RULES_ONLY',
    model: 'test',
    startedAtMs: Date.now(),
    candidateCount: 0,
    evidenceMatchedCount: 0,
    unsupportedCount: 0,
    downgradedCount: 0,
    rulesMatchedCount: 0,
    conflictCount: 0,
    stages: [],
  });

function start(text: string) {
  const out = buildVerifiedRequirementsReview(text, null, 'rules-only');
  return createWorkspaceFromInitialReview({ requestText: text, requirements: out.requirements, trace: trace(), replaced: out.replaced });
}

const B = 'Bakery ki site chahiye. Abhi WhatsApp pe orders lete hain. Online payment baad mein dekhte hain. Friday tak possible hai kya?';
const C = 'We need a cafe website with menu and gallery pages. Initially no checkout. Actually we need checkout at launch. Budget 25k.';
const E = '₹30k max for phase 1. Photos we will see. Pages: home, about, services.';

describe('quote-ready proposal', () => {
  it('never invents a price: an untouched proposal totals zero with every line unpriced', () => {
    const p = buildProposal(start(C));
    expect(p.totals.total).toBe(0);
    expect(p.totals.unpriced).toBe(p.lines.filter((l) => l.group !== 'excluded').length);
    expect(p.budget.kind).toBe('none');
  });

  it('every client line keeps the exact words from the message', () => {
    for (const text of [B, C, E]) {
      const p = buildProposal(start(text));
      for (const line of p.lines.filter((l) => !l.addedByYou)) {
        expect(line.quote).not.toBeNull();
        expect(text.toLowerCase()).toContain(line.quote!.toLowerCase());
      }
    }
  });

  it('puts later-phase payments under "Not in this quote" (case B)', () => {
    const p = buildProposal(start(B));
    const pay = p.lines.find((l) => l.decisionKey === 'features' && /payment/i.test(l.title));
    expect(pay?.group).toBe('excluded');
    expect(p.lines.some((l) => l.group === 'now' && l.decisionKey === 'purpose')).toBe(true);
    expect(p.stillToConfirm.map((s) => s.label)).toEqual(expect.arrayContaining(['Budget', 'Pages']));
  });

  it('shows a corrected statement as not in the quote (case C)', () => {
    const p = buildProposal(start(C));
    expect(p.lines.find((l) => l.title === 'No checkout')?.group).toBe('excluded');
    expect(p.lines.find((l) => l.title === 'Checkout')?.group).not.toBe('excluded');
  });

  it('keeps "phase 1" on the budget and checks the total against it (case E)', () => {
    const ws = start(E);
    const p0 = buildProposal(ws);
    expect(p0.terms.find((t) => t.label === 'Budget')?.value).toMatch(/phase 1/i);
    const pages = p0.lines.filter((l) => l.decisionKey === 'pages');
    expect(pages.map((l) => l.title)).toEqual(['Home page', 'About page', 'Services page']);

    const within: ProposalInputs = { ...EMPTY_PROPOSAL_INPUTS, prices: Object.fromEntries(pages.map((l) => [l.key, 8000])) };
    const p1 = buildProposal(ws, within);
    expect(p1.totals.total).toBe(24000);
    expect(p1.budget).toMatchObject({ kind: 'within', limit: 30000, difference: 6000 });

    const over: ProposalInputs = { ...within, extras: [{ id: 'x1', title: 'Logo design', amount: 9000 }] };
    const p2 = buildProposal(ws, over);
    expect(p2.lines.find((l) => l.title === 'Logo design')).toMatchObject({ addedByYou: true, quote: null });
    expect(p2.budget).toMatchObject({ kind: 'over', difference: 3000 });
  });

  it('unclear terms quote the client instead of guessing', () => {
    const p = buildProposal(start(B));
    expect(p.terms.find((t) => t.label === 'Timeline')).toMatchObject({ settled: false, value: 'To be confirmed (client said "Friday tak")' });
  });

  it('plain-text export lists groups, prices and what is still open', () => {
    const ws = start(E);
    const p0 = buildProposal(ws);
    const inputs: ProposalInputs = { ...EMPTY_PROPOSAL_INPUTS, freelancerName: 'Asha', prices: { [p0.lines[0]!.key]: 5000 } };
    const text = proposalToText(buildProposal(ws, inputs), inputs, 'Studio website');
    expect(text).toContain('Proposal: Studio website');
    expect(text).toContain('From: Asha');
    expect(text).toContain('IN THIS QUOTE');
    expect(text).toContain('₹5,000');
    expect(text).toContain('price to be added');
    expect(text).toContain('STILL TO CONFIRM');
  });

  it('proposal inputs are saved on the workspace', () => {
    const ws = setProposalInputsInWorkspace(start(B), { ...EMPTY_PROPOSAL_INPUTS, clientName: 'R' });
    expect(ws.proposal?.clientName).toBe('R');
  });

  it('cleans rule labels into short titles', () => {
    expect(cleanTitle('Feature: menu')).toBe('Menu');
    expect(cleanTitle('Named page: contact page')).toBe('Contact page');
    expect(cleanTitle('Deferred to a later phase: Payments')).toBe('Payments');
  });
});

describe('full-check fixes (11 Dec)', () => {
  it('makes a short project name for the proposal and the client link', async () => {
    const { projectTitleFrom } = await import('../lib/proposal');
    expect(projectTitleFrom('Project purpose: need a cafe website')).toBe('Cafe website');
    expect(projectTitleFrom('Project purpose: ek gym ki website chahiye')).toBe('Gym ki website');
    expect(projectTitleFrom('Project purpose: Bakery ki site chahiye')).toBe('Bakery ki site');
    expect(projectTitleFrom('Project purpose: We are looking for a portfolio site.')).toBe('Portfolio site');
    expect(projectTitleFrom('Project purpose: Need a site')).toBe('Your project');
  });

  it('reads a messy Hinglish message: "15-20k tk" is one range, "photos hm dedenge" means the client sends photos', () => {
    const ws = start('hii bhaiya mko ek gym ki websit chiye.. 4-5 page, budget 15-20k tk, kl tk ho jaygi kya?? photos hm dedenge');
    const budgets = ws.requirements.filter((r) => r.decisionKey === 'budget');
    expect(budgets).toHaveLength(1);
    expect(budgets[0]!.statement).toMatch(/15-20k/);
    expect(ws.decisions.content_owner).toBe('CONFIRMED');
  });
});
