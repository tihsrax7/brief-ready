'use client';

import { useEffect, useRef } from 'react';
import type { EvidenceSpan, SourceMessage, VagueSpan } from '@/lib/types';
import { findVague } from '@/lib/rules/vague';
import { findQuoteRange } from '@/lib/verify/quote';

type RequestPaneProps = {
  requestText?: string;
  replyText?: string;
  messages?: SourceMessage[];
  vagueSpans: VagueSpan[];
  selectedQuote: string | null;
  selectedSpan?: EvidenceSpan | null;
  selectedFromReply?: boolean;
};

type Segment = {
  text: string;
  isVague: boolean;
  isSelectedQuote: boolean;
};

function buildSegments(
  text: string,
  vagueSpans: VagueSpan[],
  quoteRange: { start: number; end: number } | null,
): Segment[] {
  if (!text) return [];

  const boundaries = new Set<number>([0, text.length]);
  for (const span of vagueSpans) {
    if (span.start >= 0 && span.end <= text.length && span.start < span.end) {
      boundaries.add(span.start);
      boundaries.add(span.end);
    }
  }
  if (quoteRange && quoteRange.start < quoteRange.end) {
    boundaries.add(quoteRange.start);
    boundaries.add(quoteRange.end);
  }

  const points = [...boundaries].sort((a, b) => a - b);
  const segments: Segment[] = [];

  for (let i = 0; i < points.length - 1; i++) {
    const start = points[i]!;
    const end = points[i + 1]!;
    if (start >= end) continue;

    const isVague = vagueSpans.some((v) => start >= v.start && end <= v.end);
    const isSelectedQuote =
      quoteRange !== null && start >= quoteRange.start && end <= quoteRange.end;

    segments.push({
      text: text.slice(start, end),
      isVague,
      isSelectedQuote,
    });
  }

  return segments;
}

export function RequestPane({
  requestText = '',
  replyText = '',
  messages,
  vagueSpans,
  selectedQuote,
  selectedSpan,
  selectedFromReply = false,
}: RequestPaneProps) {
  const selectedRef = useRef<HTMLElement | null>(null);

  const normalizedMessages: SourceMessage[] =
    messages && messages.length > 0
      ? messages
      : [
          {
            id: 'msg-1',
            text: requestText,
            kind: 'INITIAL_REQUEST',
            createdAt: '',
          },
          ...(replyText
            ? [
                {
                  id: 'msg-2',
                  text: replyText,
                  kind: 'CLIENT_REPLY' as const,
                  createdAt: '',
                },
              ]
            : []),
        ];

  useEffect(() => {
    if ((selectedQuote || selectedSpan) && selectedRef.current) {
      selectedRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [selectedQuote, selectedSpan, selectedFromReply]);

  let attachedRef = false;

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-900">
          Client Source Messages ({normalizedMessages.length})
        </h2>
        <span className="text-xs font-medium text-slate-700">
          {vagueSpans.length} vague {vagueSpans.length === 1 ? 'phrase' : 'phrases'} flagged
        </span>
      </div>

      <p className="mt-1 text-xs text-slate-700">
        Vague wording is underlined in amber. Select any requirement on the right to jump to its
        exact source quote.
      </p>

      <div className="mt-3 space-y-3">
        {normalizedMessages.map((msg, msgIdx) => {
          const msgVague = msgIdx === 0 ? vagueSpans : findVague(msg.text);

          let quoteRange: { start: number; end: number } | null = null;
          if (selectedSpan && selectedSpan.messageId === msg.id) {
            quoteRange = { start: selectedSpan.start, end: selectedSpan.end };
          } else if (selectedQuote && !selectedSpan) {
            const matchThisMsg =
              (msgIdx === 0 && !selectedFromReply) || (msgIdx > 0 && selectedFromReply);
            if (matchThisMsg) {
              quoteRange = findQuoteRange(msg.text, selectedQuote);
            }
          }

          const segments = buildSegments(msg.text, msgVague, quoteRange);

          return (
            <div key={msg.id} className="rounded border border-slate-200 bg-slate-50 p-3">
              <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-slate-700">
                <span>
                  {msg.kind === 'INITIAL_REQUEST'
                    ? `Message ${msgIdx + 1} · Initial Request`
                    : `Message ${msgIdx + 1} · Client Reply`}
                </span>
                <span className="font-mono">{msg.id}</span>
              </div>

              <div
                className="max-h-64 overflow-y-auto text-sm leading-relaxed break-words whitespace-pre-wrap text-slate-900"
                tabIndex={0}
                aria-label={`Read-only client message ${msgIdx + 1}`}
              >
                {segments.map((seg, idx) => {
                  if (seg.isSelectedQuote) {
                    const shouldAttach = !attachedRef;
                    attachedRef = true;
                    return (
                      <mark
                        key={idx}
                        ref={shouldAttach ? selectedRef : undefined}
                        className="rounded bg-sky-200 px-0.5 font-medium text-slate-950 ring-2 ring-sky-700"
                      >
                        {seg.text}
                      </mark>
                    );
                  }

                  if (seg.isVague) {
                    return (
                      <mark
                        key={idx}
                        className="rounded bg-amber-100 px-0.5 text-amber-950 underline decoration-amber-700 decoration-wavy underline-offset-2"
                      >
                        {seg.text}
                      </mark>
                    );
                  }

                  return <span key={idx}>{seg.text}</span>;
                })}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
