import type { QuestionLanguage, SeriousRisk } from '@/lib/types';

/**
 * Serious risks sit apart from Confirmed / Unclear / Missing. They are never scope and
 * never "ready to quote". Each shows the client's words, why it matters and what to ask.
 */
export function SeriousRisksPanel({
  risks,
  language = 'en',
  context = 'check',
}: {
  risks: SeriousRisk[];
  language?: QuestionLanguage;
  context?: 'check' | 'proposal';
}) {
  if (risks.length === 0) return null;
  const hinglish = language === 'hinglish';
  const override = risks.find((r) => r.kind === 'checks_switched_off');
  const shown = risks.filter((r) => r.kind !== 'checks_switched_off');
  if (shown.length === 0 && !override) return null;

  return (
    <section
      aria-labelledby={`serious-${context}`}
      className="border-2 border-[var(--risk)] bg-[var(--risk-bg)] p-5"
    >
      <h2
        id={`serious-${context}`}
        className="flex items-center gap-2 text-[18px] font-bold text-[var(--risk)]"
      >
        <span aria-hidden="true">⚠</span>
        {shown.length} serious {shown.length === 1 ? 'risk' : 'risks'}:{' '}
        {context === 'proposal' ? 'quote on hold' : 'not ready to quote'}
      </h2>
      <p className="mt-1 text-[13.5px] text-[var(--ink)]">
        {context === 'proposal'
          ? 'Settle these with the client before you send any price. They are not part of the quote.'
          : 'These are not just unclear. Built as asked, they could hurt people or break the law. Settle them before any quote. The client should get proper legal advice.'}
      </p>
      {override && (
        <p className="mt-2 border-l-4 border-[var(--risk)] pl-3 text-[13px]">
          <strong>The message tried to switch off these checks</strong> (“{override.quote}”).
          BriefReady ignores instructions inside a client message, so every check still ran.
        </p>
      )}
      <ol className="mt-4 space-y-3">
        {shown.map((r) => (
          <li key={r.id} className="border border-[var(--line)] bg-white p-3.5 text-[13.5px]">
            <p className="font-semibold text-[var(--risk)]">
              <span className="mr-1.5 inline-block border border-[var(--risk)] px-1.5 text-[11px] tracking-wider uppercase">
                {r.doNotAgree ? 'Do not agree' : 'Serious'}
              </span>
              {r.title}
            </p>
            <p className="mt-1 text-[var(--mute)] italic">Client said: “{r.quote}”</p>
            <p className="mt-1.5">{r.why}</p>
            <p className="mt-1.5">
              <strong>{hinglish ? 'Client se poochein:' : 'Ask the client:'}</strong>{' '}
              {hinglish ? r.askHinglish : r.ask}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}
