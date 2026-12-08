import { describe, expect, it } from 'vitest';
import { TO_BE_CONFIRMED, buildBrief } from '@/lib/brief';
import { toMarkdown, toPlainText, questionsToText } from '@/lib/export';
import { detectDecisions } from '@/lib/rules/decisions';
import { buildQuestions } from '@/lib/rules/questions';
import { findVague } from '@/lib/rules/vague';
import { DECISION_KEYS } from '@/lib/schema';
import type { DecisionKey, Item, Status } from '@/lib/types';

const BAKERY_REQUEST =
  'Hi! We need a modern website for our bakery, something simple and clean. Should have our menu and a way for people to order cakes. Can you get it done ASAP? Budget is flexible. We’ll send photos later.';

function deriveDecisionsForTest(items: Item[]): Record<DecisionKey, Status> {
  const result = {} as Record<DecisionKey, Status>;
  for (const key of DECISION_KEYS) {
    const group = items.filter((i) => i.decision === key);
    if (group.length === 0 || group.every((i) => i.status === 'MISSING')) {
      result[key] = 'MISSING';
    } else if (group.some((i) => i.status === 'UNCLEAR')) {
      result[key] = 'UNCLEAR';
    } else {
      result[key] = 'CONFIRMED';
    }
  }
  return result;
}

describe('questions, brief builder, and export', () => {
  it('builds polite questions referencing client quotes for unclear decisions in bakery request', () => {
    const items = detectDecisions(BAKERY_REQUEST);
    const vague = findVague(BAKERY_REQUEST);
    const decisions = deriveDecisionsForTest(items);
    const questions = buildQuestions(decisions, items, vague);

    expect(questions.length).toBeGreaterThanOrEqual(6);
    expect(questions.length).toBeLessThanOrEqual(8);
    expect(questions[0]?.decision).toBe('deadline');
    expect(questions[0]?.text).toContain('ASAP');

    const styleQ = questions.find((q) => q.id === 'q-style-reference');
    expect(styleQ).toBeDefined();
    expect(styleQ?.text).toContain('modern');
  });

  it('builds bakery brief with To be confirmed for unknown fields and no invented numbers or dates', () => {
    const items = detectDecisions(BAKERY_REQUEST);
    const decisions = deriveDecisionsForTest(items);
    const brief = buildBrief(items, decisions);

    expect(brief.Project).toBe('website for our bakery');
    expect(brief.Pages).toBe(TO_BE_CONFIRMED);
    expect(brief.Deadline).toBe(TO_BE_CONFIRMED);
    expect(brief.Budget).toBe(TO_BE_CONFIRMED);
    expect(brief.Hosting).toBe(TO_BE_CONFIRMED);
    expect(brief['Done when']).toBe(TO_BE_CONFIRMED);
    expect(brief.checklist.some((c) => c.label.includes('(scope to be confirmed)'))).toBe(true);

    const text = toPlainText(brief);
    expect(text).toContain('Pages: To be confirmed');
    expect(text).toContain('Deadline: To be confirmed');
    expect(text).not.toMatch(/\b\d+\s+pages?\b/i);
    expect(text).not.toMatch(/\b\d{4}-\d{2}-\d{2}\b/);
  });

  it('sets every brief field to To be confirmed whenever all items are MISSING', () => {
    const allMissing = detectDecisions('');
    const decisions = deriveDecisionsForTest(allMissing);
    const brief = buildBrief(allMissing, decisions);

    expect(brief.Project).toBe(TO_BE_CONFIRMED);
    expect(brief.Pages).toBe(TO_BE_CONFIRMED);
    expect(brief.Features).toBe(TO_BE_CONFIRMED);
    expect(brief.Content).toBe(TO_BE_CONFIRMED);
    expect(brief.Deadline).toBe(TO_BE_CONFIRMED);
    expect(brief.Budget).toBe(TO_BE_CONFIRMED);
    expect(brief.Hosting).toBe(TO_BE_CONFIRMED);
    expect(brief['Done when']).toBe(TO_BE_CONFIRMED);
  });

  it('exports markdown and numbered WhatsApp-ready questions', () => {
    const items = detectDecisions(BAKERY_REQUEST);
    const decisions = deriveDecisionsForTest(items);
    const brief = buildBrief(items, decisions);
    const questions = buildQuestions(decisions, items, findVague(BAKERY_REQUEST));

    const md = toMarkdown(brief);
    expect(md).toContain('## Project Brief');
    expect(md).toContain('- **Pages:** To be confirmed');

    const qText = questionsToText(questions);
    expect(qText.startsWith('1. ')).toBe(true);
    expect(qText).toContain('\n2. ');
  });
});
