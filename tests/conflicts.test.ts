import { describe, expect, it } from 'vitest';
import {
  deduplicateRequirements,
  detectConflicts,
  detectFeasibilityTensions,
  resolveRequirementConflict,
} from '@/lib/conflicts';
import { normalizeRequirementKey } from '@/lib/normalize';
import { detectRequirements } from '@/lib/rules/decisions';

describe('Phase 2: Normalization and Conflict Engine', () => {
  it('assigns distinct semantic keys to compatible additions (Menu page + Contact page)', () => {
    const req1 = detectRequirements('Add a Menu page.', 'msg-1').filter((r) => r.status !== 'MISSING');
    const req2 = detectRequirements('Also add a Contact page.', 'msg-2').filter(
      (r) => r.status !== 'MISSING',
    );

    expect(req1[0]?.normalizedKey).toBe('deliverable.page.menu');
    expect(req2[0]?.normalizedKey).toBe('deliverable.page.contact');
    expect(detectConflicts(req1, req2)).toEqual([]);
  });

  it('detects budget contradiction without clobbering unrelated decisions', () => {
    const req1 = detectRequirements('Website for bakery. Budget is ₹15,000.', 'msg-1').filter(
      (r) => r.status !== 'MISSING',
    );
    const req2 = detectRequirements('Maximum budget is ₹10,000.', 'msg-2').filter(
      (r) => r.status !== 'MISSING',
    );

    const conflicts = detectConflicts(req1, req2);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]?.type).toBe('BUDGET_CONTRADICTION');

    const resolved = resolveRequirementConflict(
      [...req1],
      conflicts,
      conflicts[0]!.id,
      'ACCEPT_NEW',
    );
    expect(resolved.conflicts[0]?.resolution?.choice).toBe('ACCEPT_NEW');
    expect(resolved.requirements.find((r) => r.decisionKey === 'purpose')).toBeDefined();
    expect(resolved.requirements.find((r) => r.decisionKey === 'budget')?.evidence[0]?.quote).toContain(
      '10,000',
    );
  });

  it('detects numeric page count contradiction ("four pages" -> "six pages")', () => {
    const req1 = detectRequirements('We need four pages.', 'msg-1').filter(
      (r) => r.status !== 'MISSING',
    );
    const req2 = detectRequirements('Actually, make it six pages.', 'msg-2').filter(
      (r) => r.status !== 'MISSING',
    );

    const conflicts = detectConflicts(req1, req2);
    expect(conflicts.some((c) => c.type === 'NUMERIC_CONTRADICTION')).toBe(true);
  });

  it('detects inclusion vs exclusion conflict ("online payments" vs "no online payments")', () => {
    const req1 = detectRequirements('Need online payments.', 'msg-1').filter(
      (r) => r.status !== 'MISSING',
    );
    const req2 = detectRequirements('We do not need online payments.', 'msg-2').filter(
      (r) => r.status !== 'MISSING',
    );

    const conflicts = detectConflicts(req1, req2);
    expect(conflicts.some((c) => c.type === 'SCOPE_REDUCTION')).toBe(true);
  });

  it('detects feasibility tension for "simple website with 15 pages"', () => {
    const text = 'We want a simple website with 15 pages.';
    const reqs = detectRequirements(text, 'msg-1');
    const tensions = detectFeasibilityTensions(reqs, text);

    expect(tensions.some((t) => t.type === 'FEASIBILITY_TENSION')).toBe(true);
  });

  it('deduplicates repeated statements while preserving both evidence spans', () => {
    const a = detectRequirements('We need online booking.', 'msg-1').filter(
      (r) => r.decisionKey === 'features',
    );
    const b = detectRequirements('Include online booking please.', 'msg-2').filter(
      (r) => r.decisionKey === 'features',
    );

    const deduped = deduplicateRequirements([...a, ...b]);
    expect(deduped).toHaveLength(1);
    expect(deduped[0]?.evidence).toHaveLength(2);
    expect(normalizeRequirementKey('features', 'WhatsApp order', 'WhatsApp')).toBe(
      'feature.whatsapp_ordering',
    );
  });
});
