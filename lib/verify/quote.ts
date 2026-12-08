import type { EvidenceSpan, Item } from '../types';

export function norm(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

export function quoteFound(request: string, quote: string | null | undefined): boolean {
  if (!quote) {
    return false;
  }
  const nQuote = norm(quote);
  if (!nQuote) {
    return false;
  }
  return norm(request).includes(nQuote);
}

function buildNormalizedIndexMap(request: string): { normChars: string; indexMap: number[] } {
  let normChars = '';
  const indexMap: number[] = [];
  let inSpace = false;

  for (let i = 0; i < request.length; i++) {
    const raw = request[i]!;
    if (/\s/.test(raw)) {
      if (normChars.length > 0 && !inSpace) {
        normChars += ' ';
        indexMap.push(i);
        inSpace = true;
      }
      continue;
    }

    inSpace = false;
    let ch = raw.toLowerCase();
    if (ch === '\u2018' || ch === '\u2019') ch = "'";
    if (ch === '\u201C' || ch === '\u201D') ch = '"';
    normChars += ch;
    indexMap.push(i);
  }

  if (normChars.endsWith(' ')) {
    normChars = normChars.slice(0, -1);
    indexMap.pop();
  }

  return { normChars, indexMap };
}

/**
 * Finds all occurrences of a normalized quote inside the original request,
 * returning exact [start, end) character offsets in the un-normalized source.
 */
export function findAllQuoteRanges(
  request: string,
  quote: string | null | undefined,
): Array<{ start: number; end: number }> {
  if (!request || !quote) {
    return [];
  }
  const nQuote = norm(quote);
  if (!nQuote) {
    return [];
  }

  const { normChars, indexMap } = buildNormalizedIndexMap(request);
  const ranges: Array<{ start: number; end: number }> = [];
  let searchFrom = 0;

  while (searchFrom <= normChars.length - nQuote.length) {
    const matchIdx = normChars.indexOf(nQuote, searchFrom);
    if (matchIdx === -1) break;

    const start = indexMap[matchIdx];
    const lastOrig = indexMap[matchIdx + nQuote.length - 1];
    if (start !== undefined && lastOrig !== undefined) {
      ranges.push({ start, end: lastOrig + 1 });
    }
    searchFrom = matchIdx + nQuote.length;
  }

  return ranges;
}

/**
 * Maps a normalized quote match back to [start, end) character indices in the
 * original un-normalized request text.
 */
export function findQuoteRange(
  request: string,
  quote: string | null | undefined,
): { start: number; end: number } | null {
  const ranges = findAllQuoteRanges(request, quote);
  return ranges[0] ?? null;
}

/**
 * Locates an EvidenceSpan in a specific SourceMessage, preserving the exact
 * original substring from messageText (never normalized or translated).
 */
export function locateEvidenceSpan(
  messageId: string,
  messageText: string,
  quote: string | null | undefined,
): EvidenceSpan | null {
  const range = findQuoteRange(messageText, quote);
  if (!range) return null;
  return {
    messageId,
    quote: messageText.slice(range.start, range.end),
    start: range.start,
    end: range.end,
  };
}

export function locateAllEvidenceSpans(
  messageId: string,
  messageText: string,
  quote: string | null | undefined,
): EvidenceSpan[] {
  return findAllQuoteRanges(messageText, quote).map((range) => ({
    messageId,
    quote: messageText.slice(range.start, range.end),
    start: range.start,
    end: range.end,
  }));
}

export function verifyItems(request: string, items: Item[]): Item[] {
  return items.map((item) => {
    if (item.status === 'MISSING') {
      return item;
    }

    if (!quoteFound(request, item.quote)) {
      return {
        ...item,
        status: 'UNCLEAR',
        note: 'Quote not found',
      };
    }

    return item;
  });
}
