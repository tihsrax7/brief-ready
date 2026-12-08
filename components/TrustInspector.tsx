'use client';

import { useState } from 'react';
import { runControlledRejectionDemo } from '@/lib/trace';
import type { AnalysisTrace, Requirement } from '@/lib/types';

type TrustInspectorProps = {
  trace: AnalysisTrace;
  requirements: Requirement[];
  sourceText: string;
};

export function TrustInspector({ trace, requirements, sourceText }: TrustInspectorProps) {
  const [demoResult, setDemoResult] = useState<{
    requirements: Requirement[];
    trace: AnalysisTrace;
  } | null>(null);

  const activeTrace = demoResult?.trace ?? trace;
  const activeReqs = demoResult?.requirements ?? requirements;

  return (
    <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Live Trust Inspector</h2>
          <p className="mt-0.5 text-xs text-slate-700">
            Post-execution trace of actual verification stages, evidence matches, and candidate
            downgrades. Secrets and raw telemetry are never logged or exposed.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {demoResult ? (
            <button
              type="button"
              onClick={() => setDemoResult(null)}
              className="min-h-9 rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 hover:bg-slate-50"
            >
              Return to live trace
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setDemoResult(runControlledRejectionDemo(sourceText))}
              className="min-h-9 rounded border border-slate-400 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-50"
            >
              Run controlled candidate-rejection demo
            </button>
          )}
        </div>
      </div>

      {activeTrace.injectedDemoFixture && (
        <div
          role="status"
          className="rounded border border-amber-400 bg-amber-50 p-3 text-xs font-semibold text-amber-950"
        >
          Controlled Test Fixture Active — Synthetic adversarial candidates injected to verify
          rejection logic (not live model output).
        </div>
      )}

      <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded border border-slate-200 bg-slate-50 p-2.5">
          <dt className="text-[11px] font-medium text-slate-700">Analysis Mode</dt>
          <dd className="mt-0.5 text-sm font-bold text-slate-950">{activeTrace.mode}</dd>
        </div>
        <div className="rounded border border-slate-200 bg-slate-50 p-2.5">
          <dt className="text-[11px] font-medium text-slate-700">Execution Time</dt>
          <dd className="mt-0.5 text-sm font-bold tabular-nums text-slate-950">
            {activeTrace.durationMs} ms
          </dd>
        </div>
        <div className="rounded border border-slate-200 bg-slate-50 p-2.5">
          <dt className="text-[11px] font-medium text-slate-700">AI Candidates / Unsupported</dt>
          <dd className="mt-0.5 text-sm font-bold tabular-nums text-slate-950">
            {activeTrace.candidateCount} / {activeTrace.unsupportedCount} rejected
          </dd>
        </div>
        <div className="rounded border border-slate-200 bg-slate-50 p-2.5">
          <dt className="text-[11px] font-medium text-slate-700">Downgraded / Rules Matched</dt>
          <dd className="mt-0.5 text-sm font-bold tabular-nums text-slate-950">
            {activeTrace.downgradedCount} / {activeTrace.rulesMatchedCount}
          </dd>
        </div>
      </dl>

      {activeTrace.fallbackReason && (
        <p className="rounded border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-800">
          <strong>Fallback / Notice:</strong> {activeTrace.fallbackReason}
        </p>
      )}

      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
          Pipeline Stages
        </h3>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-700">
                <th scope="col" className="py-1.5 pr-3 font-semibold">Stage</th>
                <th scope="col" className="py-1.5 pr-3 font-semibold">Status</th>
                <th scope="col" className="py-1.5 pr-3 font-semibold">Duration</th>
                <th scope="col" className="py-1.5 font-semibold">Outcome</th>
              </tr>
            </thead>
            <tbody>
              {activeTrace.stages.map((st, idx) => (
                <tr key={idx} className="border-b border-slate-100">
                  <td className="py-1.5 pr-3 font-medium text-slate-900">{st.name}</td>
                  <td className="py-1.5 pr-3 uppercase text-slate-700">{st.status}</td>
                  <td className="py-1.5 pr-3 tabular-nums text-slate-700">{st.durationMs} ms</td>
                  <td className="py-1.5 text-slate-800">{st.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
          Requirement-Level Verification Ledger ({activeReqs.filter((r) => r.status !== 'MISSING').length} items)
        </h3>
        <ul className="mt-2 space-y-1.5 text-xs">
          {activeReqs
            .filter((r) => r.status !== 'MISSING')
            .map((req) => (
              <li key={req.id} className="rounded border border-slate-200 bg-slate-50 p-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-950">{req.statement}</span>
                  <span className="font-mono text-[11px] text-slate-700">
                    {req.origin} · {req.intent} · {req.verification.state}
                  </span>
                </div>
                <p className="mt-0.5 text-slate-700">
                  Quote:{' '}
                  <span className="font-mono">
                    {req.evidence[0]?.quote ?? req.unverifiedQuote ?? '(none)'}
                  </span>
                  {req.verification.reasons.length > 0 &&
                    ` · Reasons: ${req.verification.reasons.join(', ')}`}
                </p>
              </li>
            ))}
        </ul>
      </div>
    </section>
  );
}
