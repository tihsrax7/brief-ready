import { describe, expect, it } from 'vitest';
import {
  answerLinkUrl,
  buildAnswerPayload,
  decodeAnswerPayload,
  encodeAnswerPayload,
  formatClientAnswers,
} from '../lib/answer-link';
import { buildVerifiedRequirementsReview } from '../lib/merge';
import { createAnalysisTrace } from '../lib/trace';
import type { Item } from '../lib/types';
import { applyClientReplyToWorkspace, createWorkspaceFromInitialReview } from '../lib/workspace';

const B =
  'Bakery ki site chahiye. Abhi WhatsApp pe orders lete hain. Online payment baad mein dekhte hain. Friday tak possible hai kya?';

const trace = (rulesOnly = true) =>
  createAnalysisTrace({
    mode: rulesOnly ? 'RULES_ONLY' : 'HYBRID',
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

function start(text: string, ai: Item[] | null = null) {
  const out = buildVerifiedRequirementsReview(text, ai, ai ? 'ai+rules' : 'rules-only');
  return createWorkspaceFromInitialReview({ requestText: text, requirements: out.requirements, trace: trace(), replaced: out.replaced });
}

function reply(ws: ReturnType<typeof start>, text: string) {
  const id = `msg-${ws.messages.length + 1}`;
  const out = buildVerifiedRequirementsReview(text, null, 'rules-only', [], id);
  return applyClientReplyToWorkspace({ state: ws, replyText: text, replyRequirements: out.requirements, replyTrace: trace(), replyMessageId: id, replyReplaced: out.replaced });
}

describe('client answer link', () => {
  const ws = start(B, [
    { id: 'a1', decision: 'features', status: 'CONFIRMED', label: 'Take orders on WhatsApp', quote: 'Abhi WhatsApp pe orders lete hain', source: 'ai' },
  ]);

  it('round-trips the questions through the link, Hinglish included', () => {
    const payload = buildAnswerPayload(ws.questions, { language: ws.questionLanguage, projectTitle: 'Bakery website' });
    expect(payload.q.length).toBeGreaterThan(0);
    expect(payload.q.length).toBeLessThanOrEqual(5);
    const url = answerLinkUrl('https://example.app', payload);
    expect(url).toMatch(/^https:\/\/example\.app\/answer#a=[A-Za-z0-9_-]+$/);
    expect(decodeAnswerPayload(url.slice(url.indexOf('#')))).toEqual(payload);
  });

  it('rejects broken or tampered links', () => {
    expect(decodeAnswerPayload('#a=not-base64!!')).toBeNull();
    expect(decodeAnswerPayload('#a=' + encodeAnswerPayload({ v: 2, l: 'en', q: [] } as never))).toBeNull();
    // A link with no open questions still works: the client can share brand and inspos.
    expect(decodeAnswerPayload('#a=' + encodeAnswerPayload({ v: 1, l: 'en', q: [] }))).not.toBeNull();
    expect(decodeAnswerPayload('')).toBeNull();
  });

  it('formats answers as labelled lines, without the question words', () => {
    const payload = buildAnswerPayload(ws.questions);
    const text = formatClientAnswers(
      payload,
      payload.q.map((q) => (q.o ? { choice: q.o[1] } : { text: '' })),
    );
    for (const line of text.split('\n')) expect(line).toMatch(/^[A-Z][A-Za-z ]+: /);
    expect(text).not.toMatch(/Should|kya/i);
  });

  it('answers pasted back close the open points', () => {
    const before = ws.readiness.clarityScore.confirmed;
    const payload = buildAnswerPayload(ws.questions);
    const answers = payload.q.map((q) => {
      switch (q.d) {
        case 'features':
          return { choice: 'Order form on the site' };
        case 'deadline':
          return { text: '18 December' };
        case 'pages':
          return { text: 'Home, Menu, Contact' };
        case 'content_owner':
          return { text: 'We will send all photos and text' };
        case 'budget':
          return { text: '₹25,000' };
        default:
          return {};
      }
    });
    const text = formatClientAnswers(payload, answers);
    const next = reply(ws, text);
    expect(next.readiness.clarityScore.confirmed).toBeGreaterThan(before);
    for (const q of payload.q) {
      if (['deadline', 'pages', 'content_owner', 'budget'].includes(q.d)) {
        expect(next.decisions[q.d]).toBe('CONFIRMED');
      }
    }
  });
});

describe('ordering answers settle the open ordering point', () => {
  it('"Order form on the site" closes "Abhi WhatsApp pe orders lete hain"', () => {
    const ws = start(B, [
      { id: 'a1', decision: 'features', status: 'CONFIRMED', label: 'Take orders on WhatsApp', quote: 'Abhi WhatsApp pe orders lete hain', source: 'ai' },
    ]);
    expect(ws.decisions.features).toBe('UNCLEAR');
    const next = reply(ws, 'Features: Order form on the site.');
    expect(next.requirements.some((r) => r.currentSetup)).toBe(false);
    expect(next.decisions.features).toBe('CONFIRMED');
    expect(next.conflicts.filter((c) => !c.resolution)).toHaveLength(0);
  });
});
