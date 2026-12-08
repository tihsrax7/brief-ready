'use client';

import { useState } from 'react';
import type { RiskSeverity, ScopeRisk } from '@/lib/types';
import { SeverityBadge } from './StatusBadge';

type RiskPanelProps = {
  risks: ScopeRisk[];
};

type SeverityFilter = 'ALL' | RiskSeverity;

export function RiskPanel({ risks }: RiskPanelProps) {
  const [filter, setFilter] = useState<SeverityFilter>('ALL');

  const filtered = filter === 'ALL' ? risks : risks.filter((r) => r.severity === filter);

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Scope Risk Intelligence ({filtered.length})
          </h2>
          <p className="mt-0.5 text-xs text-slate-700">
            Qualitative planning risks derived from unresolved requirements. Risks clear
            automatically once confirmed.
          </p>
        </div>

        <div className="flex flex-wrap gap-1" role="group" aria-label="Filter risks by severity">
          {(['ALL', 'CRITICAL', 'HIGH', 'MEDIUM'] as const).map((sev) => (
            <button
              key={sev}
              type="button"
              onClick={() => setFilter(sev)}
              aria-pressed={filter === sev}
              className={`min-h-8 rounded px-2.5 py-1 text-xs font-medium ${
                filter === sev
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
              }`}
            >
              {sev === 'ALL' ? 'All' : sev}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="mt-4 rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950">
          No open scope risks in this filter.
        </p>
      ) : (
        <ul className="mt-3 space-y-3">
          {filtered.map((risk) => (
            <li key={risk.id} className="rounded-md border border-slate-200 bg-slate-50 p-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <SeverityBadge severity={risk.severity} />
                <span className="text-xs font-mono text-slate-700">{risk.type}</span>
              </div>
              <h3 className="mt-1.5 text-sm font-semibold text-slate-950">{risk.title}</h3>
              <p className="mt-1 text-xs text-slate-800">{risk.explanation}</p>

              <div className="mt-2 grid gap-2 text-xs text-slate-800 sm:grid-cols-2">
                <div>
                  <p className="font-semibold text-slate-900">Possible consequence</p>
                  <ul className="mt-0.5 list-disc pl-4">
                    {risk.possibleConsequences.map((c, idx) => (
                      <li key={idx}>{c}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="font-semibold text-slate-900">Resolution condition</p>
                  <p className="mt-0.5">{risk.resolutionCondition}</p>
                  <p className="mt-1 font-medium text-slate-900">
                    Question: “{risk.clarificationQuestion}”
                  </p>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
