'use client';

import type {
  ProjectRevision,
  ScopeBaseline,
  ScopeChangeNotice,
  SourceMessage,
} from '@/lib/types';
import { ReadinessBadge } from './StatusBadge';

type HistoryPanelProps = {
  messages: SourceMessage[];
  revisions: ProjectRevision[];
  baseline: ScopeBaseline | null;
  scopeChanges: ScopeChangeNotice[];
  onSetBaseline: () => void;
};

export function HistoryPanel({
  messages,
  revisions,
  baseline,
  scopeChanges,
  onSetBaseline,
}: HistoryPanelProps) {
  const messageMap = new Map(messages.map((m) => [m.id, m]));

  return (
    <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Version History & Scope Baseline
          </h2>
          <p className="mt-0.5 text-xs text-slate-700">
            Every client message creates an immutable revision. Setting a working baseline lets
            BriefReady flag post-baseline additions as potential scope creep.
          </p>
        </div>

        <button
          type="button"
          onClick={onSetBaseline}
          className="min-h-9 rounded-md border border-slate-400 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-50"
        >
          {baseline ? 'Update working baseline' : 'Set current scope as baseline'}
        </button>
      </div>

      {baseline && (
        <div className="rounded border border-sky-300 bg-sky-50 p-3 text-xs text-sky-950">
          <p className="font-semibold">
            Working Scope Baseline Active (Snapshot at {baseline.revisionId})
          </p>
          <p className="mt-0.5">{baseline.note}</p>
        </div>
      )}

      {scopeChanges.length > 0 && (
        <div className="space-y-2 rounded border border-amber-300 bg-amber-50 p-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-amber-950">
            Post-Baseline Scope Changes Detected ({scopeChanges.length})
          </h3>
          {scopeChanges.map((sc) => (
            <div key={sc.id} className="rounded border border-amber-200 bg-white p-2.5 text-xs">
              <p className="font-semibold text-slate-950">
                {sc.statement} <span className="font-mono font-normal">(“{sc.quote}”)</span>
              </p>
              <p className="mt-1 text-slate-700">
                May reopen: <strong>{sc.reopensDecisions.join(', ')}</strong>
                {sc.affectsNormalizedKeys.length > 0 &&
                  ` · Affects: ${sc.affectsNormalizedKeys.join(', ')}`}
              </p>
              <ul className="mt-1 list-disc pl-4 text-slate-800">
                {sc.implications.map((imp, idx) => (
                  <li key={idx}>{imp}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      <ol className="space-y-3">
        {revisions.map((rev) => {
          const msg = messageMap.get(rev.latestMessageId);
          return (
            <li key={rev.id} className="rounded border border-slate-200 bg-slate-50 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-slate-900 px-2 py-0.5 text-xs font-semibold text-white">
                    v{rev.versionNumber}
                  </span>
                  <span className="text-xs font-semibold text-slate-900">
                    {msg?.kind === 'INITIAL_REQUEST' ? 'Initial Request' : 'Client Reply'}
                  </span>
                  {rev.scopeCreepDetected && (
                    <span className="rounded border border-amber-400 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-950">
                      Scope Change
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-slate-800">
                    Clarity: {rev.clarityConfirmed} / 8
                  </span>
                  <ReadinessBadge state={rev.readinessState} />
                </div>
              </div>

              {msg && (
                <p className="mt-2 rounded border border-slate-200 bg-white p-2 text-xs text-slate-800">
                  “{msg.text}”
                </p>
              )}

              {rev.changes.length > 0 && (
                <ul className="mt-2 space-y-1 text-xs text-slate-800">
                  {rev.changes.map((ch, idx) => (
                    <li key={idx} className="flex flex-wrap items-baseline gap-1.5">
                      <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-900">
                        {ch.kind}
                      </span>
                      <span>{ch.summary}</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
