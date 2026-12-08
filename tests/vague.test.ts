import { describe, expect, it } from 'vitest';
import { VAGUE_WORDS, findVague } from '@/lib/rules/vague';

const BAKERY_REQUEST =
  'Hi! We need a modern website for our bakery, something simple and clean. Should have our menu and a way for people to order cakes. Can you get it done ASAP? Budget is flexible. We’ll send photos later.';

describe('findVague', () => {
  it('exports the expected vague words list', () => {
    expect(VAGUE_WORDS).toContain('modern');
    expect(VAGUE_WORDS).toContain('flexible budget');
  });

  it('finds vague hits in the bakery request with accurate offsets', () => {
    const hits = findVague(BAKERY_REQUEST);
    const words = hits.map((h) => h.word);

    expect(words).toEqual(expect.arrayContaining(['modern', 'simple', 'clean', 'ASAP', 'flexible']));
    for (const hit of hits) {
      expect(BAKERY_REQUEST.slice(hit.start, hit.end)).toBe(hit.word);
    }
  });

  it('matches longest phrase first without overlaps (flexible budget)', () => {
    const hits = findVague('We have a flexible budget and want a simple design.');
    expect(hits.map((h) => h.word)).toEqual(['flexible budget', 'simple']);
  });

  it('matches whole words only (does not match "modern" inside "modernize" or "clean" inside "cleaning")', () => {
    const hits = findVague('We want to modernize our cleaning service.');
    expect(hits).toEqual([]);
  });

  it('handles ALL CAPS and empty string without crashing', () => {
    expect(findVague('')).toEqual([]);
    const capsHits = findVague('NEED A MODERN, SIMPLE WEBSITE ASAP.');
    expect(capsHits.map((h) => h.word)).toEqual(['MODERN', 'SIMPLE', 'ASAP']);
  });
});
