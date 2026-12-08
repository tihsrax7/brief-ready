import { describe, expect, it } from 'vitest';
import { maskPii, unmask } from '@/lib/rules/pii';

describe('maskPii and unmask', () => {
  it('masks emails, Indian mobile numbers, and international phones and restores them', () => {
    const original =
      'Email me at owner@bakery.in or call +91 98765 43210, backup 9876543210, US +1 (415) 555-0199.';
    const { masked, map } = maskPii(original);

    expect(masked).not.toContain('owner@bakery.in');
    expect(masked).not.toContain('98765 43210');
    expect(masked).not.toContain('9876543210');
    expect(masked).not.toContain('415');
    expect(masked).toContain('[EMAIL_1]');
    expect(masked).toContain('[PHONE_1]');
    expect(unmask(masked, map)).toBe(original);
  });

  it('does not mask dates or empty strings', () => {
    const text = 'Launch by 3/4/2026 with budget $1,500.';
    const { masked, map } = maskPii(text);
    expect(masked).toBe(text);
    expect(map).toEqual({});
    expect(maskPii('')).toEqual({ masked: '', map: {} });
  });
});
