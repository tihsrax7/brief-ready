'use client';

import { useEffect, useState } from 'react';
import type { EvalDashboardSummary } from '@/lib/eval-summary';

export function EvaluationPanel() {
  const [summary, setSummary] = useState<EvalDashboardSummary | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    fetch('/api/eval-summary', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('failed'))))
      .then((data) => setSummary(data as EvalDashboardSummary))
      .catch(() => setError(true));
  }, []);

  if (error) {
    return (
      <section className="br-sheet p-5 text-sm">
        <h3 className="serif text-xl font-semibold">Accuracy &amp; Reliability Evaluation</h3>
        <p className="mt-1 text-[var(--mute)]">Could not load evaluation artifacts.</p>
      </section>
    );
  }

  if (!summary) {
    return (
      <section className="br-sheet p-5 text-sm">
        <h3 className="serif text-xl font-semibold">Accuracy &amp; Reliability Evaluation</h3>
        <p className="mt-1 text-[var(--mute)]">Loading benchmark artifacts…</p>
      </section>
    );
  }

  return (
    <section className="br-sheet space-y-4 p-6" aria-labelledby="eval-dashboard-heading">
      <div>
        <h3 id="eval-dashboard-heading" className="serif text-[24px] font-semibold">
          Accuracy &amp; Reliability Dashboard
        </h3>
        <p className="mt-1 text-[13px] text-[var(--mute)]">{summary.automatedTestNote}</p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="border border-[var(--line)] bg-[var(--g4)]/40 p-4 text-[13px]">
          <p className="text-[11px] font-semibold tracking-wider text-[var(--mute)] uppercase">
            Independent Real-World Evaluation
          </p>
          {summary.realAvailable ? (
            <>
              <p className="mt-1 font-semibold text-[var(--g)]">
                {summary.realCaseCount} anonymized real client requests ({summary.realDate})
              </p>
              <ul className="mt-2 space-y-1 font-mono text-[11.5px]">
                {summary.realLines.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </>
          ) : (
            <p className="mt-2 font-medium text-[var(--ink)]">
              Independent evaluation pending (0 consented real client messages scored in{' '}
              <code>fixtures/real/</code>). Run <code>npm run eval:real</code> once real
              anonymized fixtures are added.
            </p>
          )}
        </div>

        <div className="border border-[var(--line)] bg-white p-4 text-[13px]">
          <p className="text-[11px] font-semibold tracking-wider text-[var(--mute)] uppercase">
            Synthetic &amp; Self-Written Benchmark (Rules-Only / Simulated)
          </p>
          {summary.syntheticAvailable ? (
            <>
              <p className="mt-1 font-semibold">
                Synthetic baseline ({summary.syntheticDate ?? 'recorded'})
              </p>
              <ul className="mt-2 space-y-1 font-mono text-[11.5px] text-[var(--mute)]">
                {summary.syntheticLines.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </>
          ) : (
            <p className="mt-2 text-[var(--mute)]">
              No synthetic evaluation artifact found. Run <code>npm run eval</code>.
            </p>
          )}
        </div>
      </div>

      <div className="border-t border-[var(--line)] pt-3 text-[12.5px] text-[var(--mute)]">
        <strong>Known limitations:</strong> Complex indirect negation across multiple sentences,
        unusual Hinglish spelling variants, Devanagari script edge cases, ambiguous relative dates
        (e.g. “by Friday”), and single-instance rate limiting in serverless environments.
      </div>
    </section>
  );
}
