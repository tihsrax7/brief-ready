import { describe, expect, it } from 'vitest';
import { detectRequirements } from '@/lib/rules/decisions';
import type { SourceMessage } from '@/lib/types';
import {
  createProjectRevision,
  createScopeBaseline,
  reconcileRequirementsWithReply,
} from '@/lib/versions';

describe('Phase 3: Versioned Client Reply Intelligence & Scope Baseline', () => {
  it('processes 3 consecutive replies without losing earlier provenance or exclusions', () => {
    const m1: SourceMessage = {
      id: 'msg-1',
      kind: 'INITIAL_REQUEST',
      createdAt: '2026-12-08T00:00:00Z',
      text: "Hi! We need a modern website for our bakery, something simple and clean. Should have our menu and a way for people to order cakes. Can you get it done ASAP? Budget is flexible. We'll send photos later. We don't need a login system.",
    };
    const m2: SourceMessage = {
      id: 'msg-2',
      kind: 'CLIENT_REPLY',
      createdAt: '2026-12-08T00:05:00Z',
      text: 'We need four pages: Home, Menu, About and Contact. Customers should order through WhatsApp. Maximum budget is ₹15,000. We will provide all photos and text.',
    };
    const m3: SourceMessage = {
      id: 'msg-3',
      kind: 'CLIENT_REPLY',
      createdAt: '2026-12-08T00:10:00Z',
      text: 'The deadline is 20 December 2026. We already have a domain, but need you to arrange hosting. The project is complete when all four pages work on desktop and mobile, the menu is visible, and WhatsApp ordering works.',
    };
    const m4: SourceMessage = {
      id: 'msg-4',
      kind: 'CLIENT_REPLY',
      createdAt: '2026-12-08T00:15:00Z',
      text: 'Actually, also add online payments and an admin dashboard.',
    };

    const r1Reqs = detectRequirements(m1.text, m1.id);
    expect(r1Reqs.find((r) => r.normalizedKey === 'feature.authentication')?.intent).toBe('EXCLUDE');

    const r2 = reconcileRequirementsWithReply(
      r1Reqs,
      detectRequirements(m2.text, m2.id),
      m2,
      null,
    );
    expect(r2.scopeChanges).toHaveLength(0); // Before baseline -> evolving requirements, not scope creep
    expect(r2.requirements.find((r) => r.normalizedKey === 'feature.authentication')?.intent).toBe(
      'EXCLUDE',
    );
    expect(r2.requirements.find((r) => r.normalizedKey === 'feature.whatsapp_ordering')?.status).toBe(
      'CONFIRMED',
    );
    expect(r2.requirements.find((r) => r.normalizedKey === 'deliverable.page.home')).toBeDefined();
    expect(r2.requirements.find((r) => r.normalizedKey === 'deliverable.page.contact')).toBeDefined();
    expect(r2.resolvedDecisions).toEqual(
      expect.arrayContaining(['pages', 'features', 'content_owner', 'budget']),
    );

    const r3 = reconcileRequirementsWithReply(
      r2.requirements,
      detectRequirements(m3.text, m3.id),
      m3,
      null,
    );
    expect(r3.resolvedDecisions).toEqual(
      expect.arrayContaining(['deadline', 'done_criteria']),
    );
    // Domain confirmed + hosting unclear -> hosting_domain stays UNCLEAR, while domain evidence preserved
    expect(r3.requirements.find((r) => r.normalizedKey === 'responsibility.domain')?.status).toBe(
      'CONFIRMED',
    );
    expect(r3.requirements.find((r) => r.normalizedKey === 'responsibility.hosting')?.status).toBe(
      'UNCLEAR',
    );

    // Set working baseline at v3
    const rev3 = createProjectRevision({
      versionNumber: 3,
      parentRevisionId: 'rev-2',
      sourceMessageIds: ['msg-1', 'msg-2', 'msg-3'],
      latestMessageId: 'msg-3',
      changes: r3.changes,
      requirements: r3.requirements,
      readinessState: 'NEEDS_CLARIFICATION',
      scopeCreepDetected: false,
    });
    const baseline = createScopeBaseline(rev3.id, r3.requirements);

    // Reply 4 introduces post-baseline scope additions
    const r4 = reconcileRequirementsWithReply(
      r3.requirements,
      detectRequirements(m4.text, m4.id),
      m4,
      baseline,
    );

    expect(r4.scopeChanges).toHaveLength(2);
    expect(
      r4.scopeChanges.some((sc) => sc.affectsNormalizedKeys.includes('feature.whatsapp_ordering')),
    ).toBe(true);
    expect(r4.requirements.filter((r) => r.introducedAfterBaseline)).toHaveLength(2);
    // Original msg-1 exclusion and msg-2 WhatsApp ordering remain intact with original messageIds
    expect(
      r4.requirements.find((r) => r.normalizedKey === 'feature.authentication')?.evidence[0]
        ?.messageId,
    ).toBe('msg-1');
    expect(
      r4.requirements.find((r) => r.normalizedKey === 'feature.whatsapp_ordering')?.evidence[0]
        ?.messageId,
    ).toBe('msg-2');
  });
});
