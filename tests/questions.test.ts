import { describe, expect, it } from 'vitest';
import { deriveDecisionsFromRequirements } from '@/lib/merge';
import { analyzeScopeRisks } from '@/lib/risks';
import { detectRequirements } from '@/lib/rules/decisions';
import { buildSmartQuestions, questionsToClientMessage } from '@/lib/rules/questions';
import { findVague } from '@/lib/rules/vague';
import { resolveDecisionApplicability } from '@/lib/templates';

describe('Phase 9: Smart Clarification Engine', () => {
  it('prioritizes parent ordering workflow question and links risks', () => {
    const text =
      'Hi! We need a modern website for our bakery. Should have our menu and a way for people to order cakes. ASAP.';
    const reqs = detectRequirements(text, 'msg-1');
    const decisions = deriveDecisionsFromRequirements(reqs);
    const vague = findVague(text);
    const applicability = resolveDecisionApplicability('website', reqs);
    const risks = analyzeScopeRisks({
      requirements: reqs,
      decisions,
      conflicts: [],
      scopeChanges: [],
      applicability,
    });

    const smart = buildSmartQuestions({
      decisions,
      requirements: reqs,
      vague,
      risks,
      applicability,
    });

    const orderingQ = smart.find((q) => q.id === 'sq-features-ordering-model');
    expect(orderingQ).toBeDefined();
    expect(orderingQ?.questionType).toBe('MULTIPLE_CHOICE');
    expect(orderingQ?.options).toContain('WhatsApp ordering');
    expect(orderingQ?.resolvesRiskIds.length).toBeGreaterThan(0);

    const msg = questionsToClientMessage(smart, { mode: 'concise', language: 'en' });
    expect(msg).toContain('quick questions so we get it right');
    expect(msg).toContain('1. ');
  });

  it('supports Hinglish clarification questions and hides inapplicable hosting for logos', () => {
    const text = 'Ek modern logo chahiye. Jaldi bana dena.';
    const reqs = detectRequirements(text, 'msg-1');
    const decisions = deriveDecisionsFromRequirements(reqs);
    const applicability = resolveDecisionApplicability('brand_design', reqs);

    const smart = buildSmartQuestions({
      decisions,
      requirements: reqs,
      vague: findVague(text),
      applicability,
      language: 'hinglish',
    });

    expect(smart.some((q) => q.decision === 'hosting_domain')).toBe(false);
    expect(smart.some((q) => /Kis date tak chahiye/i.test(q.text))).toBe(true);
  });
});
