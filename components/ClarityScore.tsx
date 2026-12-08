import { DECISION_KEYS } from '@/lib/schema';
import type {
  DecisionApplicability,
  DecisionKey,
  ReadinessReport,
  Status,
} from '@/lib/types';
import { ReadinessBadge, StatusBadge } from './StatusBadge';

type ClarityScoreProps = {
  clarity: { confirmed: number; total: 8 };
  decisions: Record<DecisionKey, Status>;
  applicability?: Record<DecisionKey, DecisionApplicability>;
  readiness?: ReadinessReport;
};

const DECISION_TITLES: Record<DecisionKey, string> = {
  purpose: 'Purpose',
  pages: 'Pages',
  features: 'Features',
  content_owner: 'Content owner',
  deadline: 'Deadline',
  budget: 'Budget',
  hosting_domain: 'Hosting & domain',
  done_criteria: 'Done criteria',
};

export function ClarityScore({
  clarity,
  decisions,
  applicability,
  readiness,
}: ClarityScoreProps) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Clarity & Readiness Gate</h2>
          {readiness && (
            <p className="mt-0.5 text-xs text-slate-700">{readiness.explanation}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {readiness && <ReadinessBadge state={readiness.state} />}
          <p className="text-xl font-bold tabular-nums text-slate-950" aria-live="polite">
            {clarity.confirmed} / {clarity.total}{' '}
            <span className="text-xs font-normal text-slate-700">decisions confirmed</span>
          </p>
          {readiness && readiness.applicableScore.applicable < 8 && (
            <span className="rounded bg-slate-100 px-2 py-1 text-xs font-medium text-slate-800">
              Applicable: {readiness.applicableScore.confirmed} /{' '}
              {readiness.applicableScore.applicable}
            </span>
          )}
        </div>
      </div>

      <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {DECISION_KEYS.map((key) => {
          const isNotApplicable = applicability?.[key] === 'NOT_APPLICABLE';
          return (
            <li
              key={key}
              className={`flex items-center justify-between gap-2 rounded border px-3 py-2 ${
                isNotApplicable
                  ? 'border-dashed border-slate-200 bg-slate-50/50 opacity-75'
                  : 'border-slate-200 bg-slate-50'
              }`}
            >
              <span className="text-xs font-medium text-slate-900">{DECISION_TITLES[key]}</span>
              {isNotApplicable ? (
                <span className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                  N/A
                </span>
              ) : (
                <StatusBadge status={decisions[key]} />
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
