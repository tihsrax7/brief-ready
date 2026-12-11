'use client';

import { useState } from 'react';
import { CREATIVE_TEXT, withoutInspoQuestions } from '@/lib/creative';
import { findVague } from '@/lib/rules/vague';
import type {
  DecisionApplicability,
  DecisionKey,
  QuestionLanguage,
  ReadinessState,
  ReplacedStatement,
  Requirement,
  ScopeRisk,
  SmartQuestion,
  SourceMessage,
  Status,
} from '@/lib/types';

export const DECISION_ORDER: readonly DecisionKey[] = [
  'purpose',
  'features',
  'content_owner',
  'deadline',
  'budget',
  'pages',
  'hosting_domain',
  'done_criteria',
];

export const DECISION_LABELS: Record<DecisionKey, string> = {
  purpose: 'Purpose',
  pages: 'Pages',
  features: 'Features',
  content_owner: 'Text and photos',
  deadline: 'Deadline',
  budget: 'Budget',
  hosting_domain: 'Domain and hosting',
  done_criteria: 'Done when',
};

/** Status is always a word and an icon, never colour alone. */
export const STATUS_TAG: Record<Status, { icon: string; word: string }> = {
  CONFIRMED: { icon: '✓', word: 'Confirmed' },
  UNCLEAR: { icon: '?', word: 'Unclear' },
  MISSING: { icon: '–', word: 'Missing' },
};

export function StatusTag({ status }: { status: Status }) {
  const tag = STATUS_TAG[status];
  return (
    <span className="br-tag" data-status={status}>
      <span aria-hidden="true">{tag.icon}</span> {tag.word}
    </span>
  );
}

/** One thin bar: how many of the 8 decisions are confirmed, unclear and missing. */
export function StatusSplit({ statuses }: { statuses: Status[] }) {
  const counts = {
    CONFIRMED: statuses.filter((s) => s === 'CONFIRMED').length,
    UNCLEAR: statuses.filter((s) => s === 'UNCLEAR').length,
    MISSING: statuses.filter((s) => s === 'MISSING').length,
  };
  const total = statuses.length || 1;
  const order: Status[] = ['CONFIRMED', 'UNCLEAR', 'MISSING'];
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-[var(--line)] px-[22px] py-3">
      <div
        className="flex h-2.5 min-w-[180px] flex-1 overflow-hidden bg-[var(--g4)]"
        role="img"
        aria-label={`${counts.CONFIRMED} confirmed, ${counts.UNCLEAR} unclear, ${counts.MISSING} missing out of ${statuses.length}`}
      >
        {order.map((st) =>
          counts[st] > 0 ? (
            <span
              key={st}
              className="br-split"
              data-status={st}
              style={{ width: `${(counts[st] / total) * 100}%` }}
            />
          ) : null,
        )}
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-[12.5px] text-[var(--mute)]" aria-hidden="true">
        {order.map((st) => (
          <li key={st} className="flex items-center gap-1.5">
            <span className="br-split inline-block h-2.5 w-2.5" data-status={st} />
            <b className="font-semibold text-[var(--ink)]">{counts[st]}</b> {STATUS_TAG[st].word.toLowerCase()}
          </li>
        ))}
      </ul>
    </div>
  );
}

const MISSING_HINTS: Record<DecisionKey, string> = {
  purpose: 'Ask what the project is for.',
  pages: 'Ask which pages they need.',
  features: 'Ask which features they need.',
  content_owner: 'Ask who provides text and photos.',
  deadline: 'Ask for a launch date.',
  budget: 'Ask for a budget range.',
  hosting_domain: 'Ask if they own a domain.',
  done_criteria: 'Ask how they will sign off.',
};

export const READINESS_LABELS: Record<ReadinessState, string> = {
  NOT_READY: 'Not ready to quote',
  NEEDS_CLARIFICATION: 'Needs clarification',
  READY_FOR_REVIEW: 'Ready for review',
  READY_FOR_APPROVAL: 'Ready to approve',
};

const NUMBER_WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight'];

export function headlineFor(confirmed: number): { lead: string; rest: string } {
  const open = 8 - confirmed;
  if (confirmed >= 8) {
    return { lead: 'Every decision is settled.', rest: 'Ready to review with the client.' };
  }
  const lead =
    confirmed === 0
      ? 'Nothing is settled yet.'
      : `${NUMBER_WORDS[confirmed]} decision${confirmed === 1 ? ' is' : 's are'} settled.`;
  const rest = `${NUMBER_WORDS[open]} still need${open === 1 ? 's' : ''} the client.`;
  return { lead, rest };
}

// ---------------------------------------------------------------- Clarity gauge

export function ClarityGauge({ statuses }: { statuses: Status[] }) {
  const cx = 75;
  const cy = 75;
  const r = 60;
  const gap = 5;
  const confirmed = statuses.filter((s) => s === 'CONFIRMED').length;

  const point = (deg: number) => [
    cx + r * Math.cos((deg * Math.PI) / 180),
    cy + r * Math.sin((deg * Math.PI) / 180),
  ];

  return (
    <svg
      width="150"
      height="150"
      viewBox="0 0 150 150"
      role="img"
      aria-label={`${confirmed} of 8 decisions confirmed`}
      className="shrink-0 overflow-visible"
    >
      <circle cx={cx} cy={cy} r={72} fill="none" stroke="rgba(255,255,255,.12)" strokeWidth={1} />
      {statuses.map((status, i) => {
        const a0 = -90 + (i * 360) / statuses.length + gap / 2;
        const a1 = -90 + ((i + 1) * 360) / statuses.length - gap / 2;
        const [x0, y0] = point(a0);
        const [x1, y1] = point(a1);
        const stroke =
          status === 'CONFIRMED'
            ? '#fff'
            : status === 'UNCLEAR'
              ? 'rgba(255,255,255,.55)'
              : 'rgba(255,255,255,.14)';
        return (
          <path
            key={i}
            className={status === 'UNCLEAR' ? 'br-seg-dotted' : 'br-seg'}
            style={{ animationDelay: `${i * 0.08}s` }}
            d={`M${x0!.toFixed(1)} ${y0!.toFixed(1)} A${r} ${r} 0 0 1 ${x1!.toFixed(1)} ${y1!.toFixed(1)}`}
            fill="none"
            stroke={stroke}
            strokeWidth={status === 'CONFIRMED' ? 10 : 8}
          />
        );
      })}
      <text x={cx} y={cy + 9} textAnchor="middle" className="serif" fontSize={44} fill="#fff">
        {confirmed}
        <tspan fill="rgba(255,255,255,.45)" fontSize={30}>
          /8
        </tspan>
      </text>
    </svg>
  );
}

// ---------------------------------------------------------------- Decision grid

function quoteFor(key: DecisionKey, status: Status, requirements: Requirement[]): string | null {
  const matches = requirements.filter(
    (r) => r.decisionKey === key && r.status !== 'MISSING' && r.evidence.length > 0,
  );
  // Lead with what is in scope now: skip excluded and deferred items when anything else exists.
  const inScope = matches.filter((r) => r.intent !== 'EXCLUDE' && !r.deferred);
  const pool = inScope.length > 0 ? inScope : matches;
  const preferred = pool.find((r) => r.status === status) ?? pool[0];
  return preferred?.evidence[0]?.quote ?? null;
}

export function DecisionGrid({
  decisions,
  applicability,
  requirements,
}: {
  decisions: Record<DecisionKey, Status>;
  applicability: Record<DecisionKey, DecisionApplicability>;
  requirements: Requirement[];
}) {
  return (
    <ul className="grid grid-cols-2 border-[var(--line)] lg:grid-cols-4 lg:border-r">
      {DECISION_ORDER.map((key, idx) => {
        const status = decisions[key];
        const notApplicable = applicability[key] === 'NOT_APPLICABLE';
        const quote = status === 'MISSING' ? null : quoteFor(key, status, requirements);
        const isMissing = status === 'MISSING';
        return (
          <li
            key={key}
            data-status={status}
            className="br-cell flex min-h-[142px] flex-col border-b border-r border-[var(--line)] px-[22px] pt-5 pb-[18px] lg:[&:nth-child(4n)]:border-r-0 lg:[&:nth-child(n+5)]:border-b-0"
          >
            <span className="flex items-center justify-between gap-2">
              <span className="serif text-[19px] text-[var(--mute)]">
                {String(idx + 1).padStart(2, '0')}
              </span>
              <StatusTag status={status} />
            </span>
            <span className="mt-1.5 text-[15px] font-semibold">{DECISION_LABELS[key]}</span>
            {quote && (
              <span className="serif mt-2 text-[17px] leading-tight text-[#4d5a55] italic">
                “{quote}”
              </span>
            )}
            {isMissing && (
              <span className="mt-1.5 text-xs leading-snug text-[var(--mute)]">
                {notApplicable ? 'Not needed for this project type.' : MISSING_HINTS[key]}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

// ---------------------------------------------------------------- Marked message

type MarkKind = 'ok' | 'later' | 'unclear' | 'excluded' | 'replaced' | null;

function buildMarks(
  message: SourceMessage,
  requirements: Requirement[],
  replaced: ReplacedStatement[] = [],
) {
  const text = message.text;
  const kinds: MarkKind[] = new Array(text.length).fill(null);
  const rank: Record<Exclude<MarkKind, null>, number> = {
    ok: 1,
    later: 2,
    unclear: 3,
    excluded: 4,
    replaced: 5,
  };

  const paint = (start: number, end: number, kind: Exclude<MarkKind, null>) => {
    for (let i = Math.max(0, start); i < Math.min(text.length, end); i++) {
      const current = kinds[i];
      if (!current || rank[kind] > rank[current]) kinds[i] = kind;
    }
  };

  for (const req of requirements) {
    if (req.status === 'MISSING') continue;
    for (const ev of req.evidence) {
      if (ev.messageId !== message.id) continue;
      if (req.intent === 'EXCLUDE') paint(ev.start, ev.end, 'excluded');
      else if (req.deferred) paint(ev.start, ev.end, 'later');
      else paint(ev.start, ev.end, req.status === 'CONFIRMED' ? 'ok' : 'unclear');
    }
  }
  for (const r of replaced) {
    if (r.messageId === message.id) paint(r.start, r.end, 'replaced');
  }
  for (const span of findVague(text)) {
    paint(span.start, span.end, 'unclear');
  }

  const segments: Array<{ text: string; kind: MarkKind }> = [];
  for (let i = 0; i < text.length; i++) {
    const kind = kinds[i] ?? null;
    const last = segments[segments.length - 1];
    if (last && last.kind === kind) last.text += text[i];
    else segments.push({ text: text[i]!, kind });
  }
  return segments;
}

export function MarkedMessage({
  messages,
  requirements,
  replaced = [],
}: {
  messages: SourceMessage[];
  requirements: Requirement[];
  replaced?: ReplacedStatement[];
}) {
  return (
    <div className="flex h-full flex-col px-[30px] py-6">
      <h2 className="serif text-2xl font-semibold text-[var(--ink)]">Client&apos;s message</h2>
      <div className="mt-3 space-y-4">
        {messages.map((msg, idx) => (
          <div key={msg.id}>
            {messages.length > 1 && (
              <p className="mb-1 text-[11px] tracking-[0.18em] text-[var(--mute)] uppercase">
                {idx === 0 ? 'First message' : `Reply ${idx}`}
              </p>
            )}
            <blockquote className="serif border-l-2 border-[var(--g)] pl-[18px] text-[22px] leading-normal whitespace-pre-wrap text-[#33403b]">
              {buildMarks(msg, requirements, replaced).map((seg, i) =>
                seg.kind ? (
                  <span key={i} className={`br-mark-${seg.kind}`}>
                    {seg.text}
                  </span>
                ) : (
                  <span key={i}>{seg.text}</span>
                ),
              )}
            </blockquote>
          </div>
        ))}
      </div>
      {replaced.length > 0 && (
        <ul className="mt-3 space-y-1 text-[13px] text-[var(--mute)]">
          {replaced.map((r) => (
            <li key={`${r.messageId}-${r.start}`}>
              Replaced by the client&apos;s correction:{' '}
              <span className="br-mark-replaced">“{r.quote}”</span> → “{r.replacedBy}”
            </li>
          ))}
        </ul>
      )}
      <div className="mt-auto flex flex-wrap gap-4 pt-4 text-[11px] text-[var(--mute)]">
        <span>
          <span className="br-mark-ok">confirmed</span>
        </span>
        <span>
          <span className="br-mark-unclear">unclear</span>
        </span>
        <span className="br-mark-later">later</span>
        <span className="br-mark-excluded">excluded</span>
        {replaced.length > 0 && <span className="br-mark-replaced">replaced</span>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Questions and risks

// A freelancer sends a few questions, not eight: lead with the three that matter most.
const FIRST_QUESTIONS = 3;
const FIRST_RISKS = 3;

export function QuestionsColumn({
  questions,
  language = 'en',
}: {
  questions: SmartQuestion[];
  language?: QuestionLanguage;
}) {
  const [copied, setCopied] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const sorted = withoutInspoQuestions([...questions].sort((a, b) => a.priority - b.priority));
  const visible = showAll ? sorted : sorted.slice(0, FIRST_QUESTIONS);
  const hidden = sorted.length - visible.length;
  const extras = [CREATIVE_TEXT[language].brandQuestion, CREATIVE_TEXT[language].inspoSummary];

  async function copyAll() {
    const text = [...visible.map((q) => q.text), ...extras].map((t, i) => `${i + 1}. ${t}`).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section aria-labelledby="questions-heading">
      <div className="flex items-baseline justify-between border-b border-[var(--ink)] pb-2.5">
        <h2 id="questions-heading" className="serif text-[27px] font-semibold">
          Questions for the client
        </h2>
        <button
          type="button"
          onClick={copyAll}
          className="border-b border-[var(--g)] text-[13px] font-medium text-[var(--g)]"
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      {sorted.length === 0 && (
        <p className="pt-4 text-sm text-[var(--mute)]">
          All 8 decisions are clear. You can still ask about their brand and the look they like.
        </p>
      )}
      <ol className="br-list">
        {visible.map((q) => (
          <li key={q.id}>{q.text}</li>
        ))}
        {extras.map((t) => (
          <li key={t}>
            <span>
              {t}{' '}
              <span className="ml-1 inline-block bg-[var(--g4)] px-1.5 py-0.5 text-[11px] font-semibold tracking-[0.04em] text-[var(--g)] uppercase">
                Always asked
              </span>
            </span>
          </li>
        ))}
      </ol>
      {sorted.length > FIRST_QUESTIONS && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          aria-expanded={showAll}
          className="mt-3 min-h-10 border-b border-[var(--g)] text-[13px] font-medium text-[var(--g)]"
        >
          {showAll ? 'Show fewer' : `Show ${hidden} more question${hidden === 1 ? '' : 's'}`}
        </button>
      )}
      <span aria-live="polite" className="sr-only">
        {copied ? 'Questions copied to clipboard.' : ''}
      </span>
    </section>
  );
}

const SEVERITY_DOTS: Record<ScopeRisk['severity'], { dots: number; word: string }> = {
  CRITICAL: { dots: 3, word: 'High' },
  HIGH: { dots: 3, word: 'High' },
  MEDIUM: { dots: 2, word: 'Medium' },
  LOW: { dots: 1, word: 'Low' },
};

const SEVERITY_RANK: Record<ScopeRisk['severity'], number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };

export function RisksColumn({ risks }: { risks: ScopeRisk[] }) {
  const [showAll, setShowAll] = useState(false);
  const sorted = [...risks].sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);
  const visible = showAll ? sorted : sorted.slice(0, FIRST_RISKS);
  return (
    <section aria-labelledby="risks-heading">
      <div className="flex items-baseline justify-between border-b border-[var(--ink)] pb-2.5">
        <h2 id="risks-heading" className="serif text-[27px] font-semibold">
          Risks
        </h2>
        {risks.length > 0 && (
          <span className="text-[12px] text-[var(--mute)]">● more dots = bigger risk</span>
        )}
      </div>
      {risks.length === 0 ? (
        <p className="py-4 text-sm text-[var(--mute)]">No open risks. Nothing here can grow the work without you noticing.</p>
      ) : (
        <>
          <ol className="br-list">
            {visible.map((risk) => {
              const sev = SEVERITY_DOTS[risk.severity];
              return (
                <li key={risk.id}>
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <b className="block font-semibold">{risk.title}</b>
                      <span className="br-dots shrink-0" title={`${sev.word} risk`}>
                        {[1, 2, 3].map((n) => (
                          <span key={n} aria-hidden="true" data-on={n <= sev.dots ? 'true' : 'false'} />
                        ))}
                        <span className="sr-only">{sev.word} risk</span>
                      </span>
                    </div>
                    <span className="mt-0.5 block text-[13.5px] text-[var(--mute)]">
                      {risk.possibleConsequences[0] ?? risk.explanation}
                    </span>
                  </div>
                </li>
              );
            })}
          </ol>
          {sorted.length > FIRST_RISKS && (
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              aria-expanded={showAll}
              className="mt-3 min-h-10 border-b border-[var(--g)] text-[13px] font-medium text-[var(--g)]"
            >
              {showAll ? 'Show fewer' : `Show all ${sorted.length} risks`}
            </button>
          )}
        </>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- In short

export function inShortText(params: {
  decisions: Record<DecisionKey, Status>;
  requirements: Requirement[];
  readiness: ReadinessState;
}): string {
  const purpose = params.requirements.find(
    (r) => r.decisionKey === 'purpose' && r.status !== 'MISSING' && r.intent !== 'EXCLUDE',
  );
  const open = DECISION_ORDER.filter((k) => params.decisions[k] !== 'CONFIRMED').map((k) =>
    DECISION_LABELS[k].toLowerCase(),
  );

  const parts: string[] = [];
  parts.push(
    purpose
      ? `They want: ${purpose.statement.replace(/^[^:]{0,40}:\s*/, '').replace(/[.\s]+$/, '')}.`
      : 'The project goal is not clear yet.',
  );
  if (open.length > 0) {
    const list =
      open.length === 1 ? open[0] : `${open.slice(0, -1).join(', ')} and ${open[open.length - 1]}`;
    parts.push(`Still open: ${list}.`);
  }
  parts.push(
    params.readiness === 'NOT_READY' || params.readiness === 'NEEDS_CLARIFICATION'
      ? 'Hold the quote until the client answers.'
      : 'Ready to review with the client.',
  );
  return parts.join(' ');
}
