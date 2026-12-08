import { describe, expect, it } from 'vitest';
import { simulateAmbiguities } from '@/lib/ambiguity';
import { evaluateReadiness } from '@/lib/readiness';
import { deriveDecisionsFromRequirements } from '@/lib/merge';
import { analyzeScopeRisks } from '@/lib/risks';
import { detectRequirements } from '@/lib/rules/decisions';
import { findVague } from '@/lib/rules/vague';
import { resolveDecisionApplicability, suggestProjectCategory } from '@/lib/templates';

describe('Phases 4-7: Risks, Ambiguity Simulator, Readiness Gate & Adaptive Templates', () => {
  it('generates hypothetical ambiguity alternatives for cake ordering without marking them confirmed', () => {
    const text =
      'Hi! We need a modern website for our bakery, something simple and clean. Should have our menu and a way for people to order cakes.';
    const reqs = detectRequirements(text, 'msg-1');
    const vague = findVague(text);
    const scenarios = simulateAmbiguities(reqs, vague);

    const ordering = scenarios.find((s) => s.conceptKey === 'online_ordering');
    expect(ordering).toBeDefined();
    expect(ordering?.alternatives).toHaveLength(3);
    expect(ordering?.alternatives.every((a) => a.origin === 'RULES_TEMPLATE')).toBe(true);
    // Confirmed requirements must NOT contain any hypothetical alternative
    expect(reqs.some((r) => r.statement.includes('WhatsApp'))).toBe(false);
  });

  it('produces qualitative risks that disappear when decisions are resolved', () => {
    const vagueReq = detectRequirements('We need a website for our bakery ASAP.', 'msg-1');
    const vagueDecisions = deriveDecisionsFromRequirements(vagueReq);
    const vagueApp = resolveDecisionApplicability('website', vagueReq);
    const risksBefore = analyzeScopeRisks({
      requirements: vagueReq,
      decisions: vagueDecisions,
      conflicts: [],
      scopeChanges: [],
      applicability: vagueApp,
    });
    expect(risksBefore.some((r) => r.type === 'UNCONFIRMED_DEADLINE')).toBe(true);

    const clearText =
      'Website for our bakery. 4 pages: Home page, Menu page, About page, Contact page. WhatsApp ordering. We will provide all copy and photos. Launch by 20 December 2026. Budget is ₹15,000. Hosted on Vercel. Works on mobile once we approve.';
    const clearReqs = detectRequirements(clearText, 'msg-1');
    const clearDecisions = deriveDecisionsFromRequirements(clearReqs);
    const risksAfter = analyzeScopeRisks({
      requirements: clearReqs,
      decisions: clearDecisions,
      conflicts: [],
      scopeChanges: [],
      applicability: vagueApp,
    });
    expect(risksAfter).toHaveLength(0);

    const readiness = evaluateReadiness({
      requirements: clearReqs,
      decisions: clearDecisions,
      applicability: vagueApp,
      conflicts: [],
      risks: risksAfter,
      ambiguities: [],
      scopeChanges: [],
    });
    expect(readiness.state).toBe('READY_FOR_APPROVAL');
    expect(readiness.clarityScore).toEqual({ confirmed: 8, total: 8 });
  });

  it('separates clarity from readiness when a critical conflict exists', () => {
    const reqs = detectRequirements(
      'Website for bakery. 4 pages. Contact form. We will provide all copy and photos. Launch by 20 December 2026. Budget is ₹15,000. Hosted on Vercel. Works on mobile.',
      'msg-1',
    );
    const decisions = deriveDecisionsFromRequirements(reqs);
    const app = resolveDecisionApplicability('website', reqs);
    const readiness = evaluateReadiness({
      requirements: reqs,
      decisions,
      applicability: app,
      conflicts: [
        {
          id: 'c1',
          type: 'BUDGET_CONTRADICTION',
          decisionKey: 'budget',
          normalizedKey: 'constraint.budget',
          explanation: 'Budget changed',
          previousRequirement: reqs[0]!,
          incomingRequirement: reqs[0]!,
        },
      ],
      risks: [],
      ambiguities: [],
      scopeChanges: [],
    });

    expect(readiness.clarityScore.confirmed).toBe(8);
    expect(readiness.state).toBe('NOT_READY');
  });

  it('marks hosting_domain NOT_APPLICABLE for brand_design unless client mentions it', () => {
    const text = 'We need a logo for our coffee roastery. Budget is $450. Need final files by Friday.';
    const suggestion = suggestProjectCategory(text);
    expect(suggestion.category).toBe('brand_design');

    const reqs = detectRequirements(text, 'msg-1');
    const app = resolveDecisionApplicability('brand_design', reqs);
    expect(app.hosting_domain).toBe('NOT_APPLICABLE');

    const decisions = deriveDecisionsFromRequirements(reqs);
    const risks = analyzeScopeRisks({
      requirements: reqs,
      decisions,
      conflicts: [],
      scopeChanges: [],
      applicability: app,
    });
    expect(risks.some((r) => r.type === 'MISSING_HOSTING_RESPONSIBILITY')).toBe(false);
  });
});
