import { describe, expect, it } from 'vitest';
import { buildVerifiedRequirementsReview } from '@/lib/merge';
import { createAnalysisTrace } from '@/lib/trace';
import { applyClientReplyToWorkspace, createWorkspaceFromInitialReview, setQuestionLanguageInWorkspace } from '@/lib/workspace';
import type { ProjectWorkspaceState } from '@/lib/types';

function an(text: string, id: string) {
  const out = buildVerifiedRequirementsReview(text, null, 'rules-only', [], id);
  const trace = createAnalysisTrace({
    mode: 'RULES_ONLY',
    startedAtMs: Date.now(),
    candidateCount: 0,
    evidenceMatchedCount: 0,
    unsupportedCount: 0,
    downgradedCount: 0,
    rulesMatchedCount: out.rulesMatchedCount,
    conflictCount: 0,
    stages: [],
  });
  return { out, trace };
}

const FIRST = 'Need a website for my bakery with a menu page. Budget 20k.';

function start(): ProjectWorkspaceState {
  const a = an(FIRST, 'msg-1');
  return createWorkspaceFromInitialReview({ requestText: FIRST, requirements: a.out.requirements, trace: a.trace });
}

function reply(ws: ProjectWorkspaceState, text: string) {
  const r = an(text, 'msg-2');
  return applyClientReplyToWorkspace({
    state: ws,
    replyText: text,
    replyRequirements: r.out.requirements,
    replyTrace: r.trace,
    replyMessageId: 'msg-2',
  });
}

describe('plain client questions', () => {
  it('are short and free of jargon', () => {
    const ws = start();
    for (const q of ws.questions) {
      expect(q.text.length).toBeLessThan(130);
      expect(q.text).not.toMatch(/sign-off|deliverables|target audience|provider|calendar date/i);
    }
    expect(ws.questions.find((q) => q.decision === 'deadline')?.text).toBe('By which date do you need the website ready?');
  });

  it('offer tap-to-pick answers for domain and content, in English and Hinglish', () => {
    const ws = start();
    expect(ws.questions.find((q) => q.decision === 'hosting_domain')?.options).toContain('I already have a domain and hosting');
    expect(ws.questions.find((q) => q.decision === 'content_owner')?.options).toContain('I will send the text and photos');
    const hi = setQuestionLanguageInWorkspace(ws, 'hinglish');
    expect(hi.questions.find((q) => q.decision === 'hosting_domain')?.options).toContain('Domain aur hosting mere paas hai');
    expect(hi.questions.find((q) => q.decision === 'deadline')?.text).toBe('Website kis date tak ready chahiye?');
  });

  it.each([
    ['Hosting and domain: I already have a domain and hosting.', 'hosting_domain'],
    ['Hosting and domain: Please set up the domain and hosting for me.', 'hosting_domain'],
    ['Hosting and domain: Domain aur hosting mere paas hai.', 'hosting_domain'],
    ['Hosting and domain: Domain aur hosting aap setup kar dijiye.', 'hosting_domain'],
    ['Content: I will send the text and photos.', 'content_owner'],
    ['Content: Please arrange the text and photos.', 'content_owner'],
    ['Content: Text aur photos main bhejunga.', 'content_owner'],
    ['Content: Text aur photos aap arrange kar dijiye.', 'content_owner'],
  ] as const)('a tapped answer "%s" settles the decision', (text, key) => {
    expect(reply(start(), text).decisions[key]).toBe('CONFIRMED');
  });

  it('"Not sure" and negated answers do not settle anything', () => {
    expect(reply(start(), 'Hosting and domain: Not sure.').decisions.hosting_domain).not.toBe('CONFIRMED');
    expect(reply(start(), "Content: We don't want to arrange the text and photos.").decisions.content_owner).not.toBe('CONFIRMED');
  });
});
