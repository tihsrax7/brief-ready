import { describe, expect, it } from 'vitest';
import { buildProfessionalBrief } from '@/lib/brief';
import { professionalBriefToMarkdown } from '@/lib/export';
import { buildVerifiedRequirementsReview } from '@/lib/merge';
import { detectRequirements } from '@/lib/rules/decisions';
import { createAnalysisTrace } from '@/lib/trace';
import {
  applyClientReplyToWorkspace,
  createWorkspaceFromInitialReview,
  setWorkspaceBaseline,
} from '@/lib/workspace';

describe('Section 25: Final Acceptance End-to-End Scenario (Rules-Only)', () => {
  it('executes Initial Request -> Reply 1 -> Reply 2 -> Set Baseline -> Reply 3 -> Export Brief', () => {
    const initialText =
      "Hi! We need a modern website for our bakery, something simple and clean. Should have our menu and a way for people to order cakes. Can you get it done ASAP? Budget is flexible. We'll send photos later. We don't need a login system.";

    const initialOut = buildVerifiedRequirementsReview(initialText, null, 'rules-only', [], 'msg-1');
    let ws = createWorkspaceFromInitialReview({
      requestText: initialText,
      requirements: initialOut.requirements,
      trace: createAnalysisTrace({
        mode: 'RULES_ONLY',
        startedAtMs: Date.now(),
        candidateCount: 0,
        evidenceMatchedCount: 0,
        unsupportedCount: 0,
        downgradedCount: 0,
        rulesMatchedCount: initialOut.rulesMatchedCount,
        conflictCount: initialOut.tensions.length,
        stages: [],
      }),
      messageId: 'msg-1',
    });

    // Initial assertions
    expect(ws.decisions.purpose).toBe('CONFIRMED');
    expect(ws.decisions.pages).toBe('MISSING');
    expect(ws.decisions.deadline).toBe('UNCLEAR');
    expect(ws.decisions.budget).toBe('UNCLEAR');
    expect(ws.decisions.content_owner).toBe('UNCLEAR');
    expect(ws.decisions.hosting_domain).toBe('MISSING');
    expect(ws.decisions.done_criteria).toBe('MISSING');
    expect(ws.requirements.find((r) => r.normalizedKey === 'feature.authentication')?.intent).toBe(
      'EXCLUDE',
    );
    expect(ws.risks.length).toBeGreaterThan(0);
    expect(ws.ambiguities.some((a) => a.conceptKey === 'online_ordering')).toBe(true);
    expect(ws.readiness.state).toBe('NOT_READY');

    // Reply 1
    const reply1 =
      'We need four pages: Home, Menu, About and Contact. Customers should order through WhatsApp. Maximum budget is ₹15,000. We will provide all photos and text.';
    const r1Out = buildVerifiedRequirementsReview(reply1, null, 'rules-only', [], 'msg-2');
    ws = applyClientReplyToWorkspace({
      state: ws,
      replyText: reply1,
      replyRequirements: r1Out.requirements,
      replyTrace: createAnalysisTrace({
        mode: 'RULES_ONLY',
        startedAtMs: Date.now(),
        candidateCount: 0,
        evidenceMatchedCount: 0,
        unsupportedCount: 0,
        downgradedCount: 0,
        rulesMatchedCount: r1Out.rulesMatchedCount,
        conflictCount: 0,
        stages: [],
      }),
      replyMessageId: 'msg-2',
    });

    expect(ws.decisions.pages).toBe('CONFIRMED');
    expect(ws.decisions.features).toBe('CONFIRMED');
    expect(ws.decisions.budget).toBe('CONFIRMED');
    expect(ws.decisions.content_owner).toBe('CONFIRMED');
    expect(ws.requirements.find((r) => r.normalizedKey === 'feature.authentication')?.intent).toBe(
      'EXCLUDE',
    );

    // Reply 2
    const reply2 =
      'The deadline is 20 December 2026. We already have a domain, but need you to arrange hosting. The project is complete when all four pages work on desktop and mobile, the menu is visible, and WhatsApp ordering works.';
    const r2Out = buildVerifiedRequirementsReview(reply2, null, 'rules-only', [], 'msg-3');
    ws = applyClientReplyToWorkspace({
      state: ws,
      replyText: reply2,
      replyRequirements: r2Out.requirements,
      replyTrace: createAnalysisTrace({
        mode: 'RULES_ONLY',
        startedAtMs: Date.now(),
        candidateCount: 0,
        evidenceMatchedCount: 0,
        unsupportedCount: 0,
        downgradedCount: 0,
        rulesMatchedCount: r2Out.rulesMatchedCount,
        conflictCount: 0,
        stages: [],
      }),
      replyMessageId: 'msg-3',
    });

    expect(ws.decisions.deadline).toBe('CONFIRMED');
    expect(ws.decisions.done_criteria).toBe('CONFIRMED');
    expect(ws.decisions.hosting_domain).toBe('UNCLEAR'); // domain confirmed, hosting still unclear
    expect(ws.readiness.clarityScore.confirmed).toBe(7);
    expect(ws.readiness.state).toBe('NEEDS_CLARIFICATION');

    // Set baseline at v3
    ws = setWorkspaceBaseline(ws);
    expect(ws.baseline?.revisionId).toBe('rev-3');

    // Reply 3 (scope expansion)
    const reply3 = 'Actually, also add online payments and an admin dashboard.';
    const r3Reqs = detectRequirements(reply3, 'msg-4');
    ws = applyClientReplyToWorkspace({
      state: ws,
      replyText: reply3,
      replyRequirements: r3Reqs,
      replyTrace: createAnalysisTrace({
        mode: 'RULES_ONLY',
        startedAtMs: Date.now(),
        candidateCount: 0,
        evidenceMatchedCount: 0,
        unsupportedCount: 0,
        downgradedCount: 0,
        rulesMatchedCount: r3Reqs.length,
        conflictCount: 0,
        stages: [],
      }),
      replyMessageId: 'msg-4',
    });

    expect(ws.scopeChanges).toHaveLength(2);
    expect(ws.revisions).toHaveLength(4);
    expect(ws.revisions[3]?.scopeCreepDetected).toBe(true);

    // Final brief export check
    const brief = buildProfessionalBrief({
      requirements: ws.requirements,
      decisions: ws.decisions,
      projectCategory: ws.projectCategory,
      readiness: ws.readiness,
      risks: ws.risks,
      ambiguities: ws.ambiguities,
      scopeChanges: ws.scopeChanges,
      questions: ws.questions,
    });

    expect(brief.explicitExclusions.some((e) => e.quote?.includes('login'))).toBe(true);
    expect(brief.conditionalOrPending.some((e) => e.quote?.includes('online payments'))).toBe(true);
    expect(brief.checklist.some((c) => c.label.includes('login'))).toBe(false);
    expect(brief.checklist.some((c) => c.label.includes('online payments'))).toBe(false);
    expect(brief.Hosting).toContain('already have a domain');
    expect(brief.openDecisions.some((d) => d.decisionKey === 'hosting_domain')).toBe(true);

    const md = professionalBriefToMarkdown(brief);
    expect(md).toContain('## Explicit Exclusions (Out of Scope)');
    expect(md).toContain('## Pending, Conditional & Ambiguous Items');
  });
});
