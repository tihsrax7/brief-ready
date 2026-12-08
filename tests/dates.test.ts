import { describe, expect, it } from 'vitest';
import { classifyDeadline } from '@/lib/rules/dates';

const BAKERY_REQUEST =
  'Hi! We need a modern website for our bakery, something simple and clean. Should have our menu and a way for people to order cakes. Can you get it done ASAP? Budget is flexible. We’ll send photos later.';

describe('classifyDeadline', () => {
  it('treats ASAP, soon, urgent, no rush as none (not a date)', () => {
    expect(classifyDeadline(BAKERY_REQUEST)).toBe('none');
    expect(classifyDeadline('Please get this done soon, urgent!')).toBe('none');
    expect(classifyDeadline('No rush on this project.')).toBe('none');
  });

  it('detects concrete dates', () => {
    expect(classifyDeadline('We need it live by 15 March.')).toBe('date');
    expect(classifyDeadline('Launch date is 3/4/2026.')).toBe('date');
    expect(classifyDeadline('Please finish by Friday.')).toBe('date');
    expect(classifyDeadline('Target is 2026-05-01.')).toBe('date');
  });

  it('detects relative timelines', () => {
    expect(classifyDeadline('Can we launch next week?')).toBe('relative');
    expect(classifyDeadline('Need this in 2 weeks.')).toBe('relative');
  });

  it('handles empty string and ALL CAPS safely', () => {
    expect(classifyDeadline('')).toBe('none');
    expect(classifyDeadline('LAUNCH BY 15 MARCH')).toBe('date');
  });
});
