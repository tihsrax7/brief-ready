import { correctTypos, type TypoCorrection } from './typos';

/**
 * Plain-language notes about the message itself, shown above the review:
 * too short to review, looks cut off, or typos we read past.
 */
export function messageNotes(request: string): string[] {
  const notes: string[] = [];
  const text = request.trim();
  const words = text.split(/\s+/).filter(Boolean);

  if (words.length > 0 && words.length < 4) {
    notes.push(
      'This message is very short, so almost everything is still missing. The questions below are a good first reply to the client.',
    );
  }

  // Ends mid-sentence: no closing punctuation and the last word cannot end a sentence.
  if (
    words.length >= 4 &&
    !/[.!?)"'”…:\]]$/.test(text) &&
    /\b(?:the|a|an|our|my|your|their|and|or|with|for|to|of|that|which|who|in|on|at|from|by|is|are|will|shows?|like|ke|ki|ka|aur|se|mein)$/i.test(text)
  ) {
    notes.push(
      'This message looks cut off at the end. Ask the client to resend the full message before you quote.',
    );
  }

  if (/[\u0900-\u097F]/.test(text)) {
    notes.push(
      'Hindi words were read in their Hinglish form (for example बजट as budget). Quotes stay in Hindi, exactly as the client wrote them.',
    );
  }

  return notes;
}

export function typoCorrections(request: string): Array<Pick<TypoCorrection, 'from' | 'to'>> {
  const seen = new Set<string>();
  const out: Array<Pick<TypoCorrection, 'from' | 'to'>> = [];
  for (const c of correctTypos(request).corrections) {
    // Hindi script is reported once as a note, and case-only changes are not typos.
    if (/[^\x00-\x7F]/.test(c.from) || c.from.toLowerCase() === c.to.toLowerCase()) continue;
    const key = `${c.from.toLowerCase()}>${c.to.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ from: c.from, to: c.to });
  }
  return out;
}
