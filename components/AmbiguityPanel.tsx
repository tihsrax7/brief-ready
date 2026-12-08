'use client';

import { useState } from 'react';
import type { AmbiguityScenario } from '@/lib/types';

type AmbiguityPanelProps = {
  scenarios: AmbiguityScenario[];
  onSelectProposal: (scenarioId: string, alternativeId: string) => void;
};

export function AmbiguityPanel({ scenarios, onSelectProposal }: AmbiguityPanelProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  async function copyQuestion(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
    } catch {
      setCopiedId(null);
    }
  }

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
      <div>
        <h2 className="text-base font-semibold text-slate-900">
          Ambiguity Impact Simulator ({scenarios.length})
        </h2>
        <p className="mt-0.5 text-xs text-slate-700">
          Shows how a single ambiguous client phrase can mean multiple incompatible builds.
          Alternatives are strictly hypothetical and never added to confirmed scope automatically.
        </p>
      </div>

      <div role="status" aria-live="polite" className="sr-only">
        {copiedId ? 'Copied clarifying question to clipboard.' : ''}
      </div>

      {scenarios.length === 0 ? (
        <p className="mt-4 rounded border border-slate-200 bg-slate-50 p-3 text-sm text-slate-800">
          No multi-interpretation feature ambiguities detected in the current requirements.
        </p>
      ) : (
        <div className="mt-4 space-y-5">
          {scenarios.map((scenario) => (
            <article
              key={scenario.id}
              className="rounded-lg border border-slate-200 bg-slate-50 p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <span className="rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold uppercase text-amber-950">
                    Hypothetical Interpretations — Not Client Confirmed
                  </span>
                  <h3 className="mt-2 text-sm font-semibold text-slate-950">
                    Client phrase:{' '}
                    <span className="font-mono">
                      “{scenario.sourceEvidence.map((e) => e.quote).join('”, “') || scenario.conceptKey}”
                    </span>
                  </h3>
                  <p className="mt-1 text-xs text-slate-800">{scenario.explanation}</p>
                </div>

                <button
                  type="button"
                  onClick={() => copyQuestion(scenario.id, scenario.clarificationQuestion)}
                  className="min-h-9 shrink-0 rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 hover:bg-slate-100"
                >
                  {copiedId === scenario.id ? 'Copied question' : 'Copy clarifying question'}
                </button>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
                {scenario.alternatives.map((alt) => {
                  const isProposal = scenario.userProposedAlternativeId === alt.id;
                  return (
                    <div
                      key={alt.id}
                      className={`flex flex-col justify-between rounded border p-3 ${
                        isProposal
                          ? 'border-sky-700 bg-sky-50/70 ring-1 ring-sky-700'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-700">
                            Complexity: {alt.relativeComplexity}
                          </span>
                          <span className="text-[10px] font-mono text-slate-600">
                            {alt.origin === 'RULES_TEMPLATE' ? 'Template' : 'AI Draft'}
                          </span>
                        </div>
                        <h4 className="mt-1 text-sm font-semibold text-slate-950">{alt.title}</h4>
                        <p className="mt-1 text-xs text-slate-800">{alt.description}</p>

                        <p className="mt-2 text-[11px] font-semibold text-slate-900">
                          Possible components:
                        </p>
                        <ul className="mt-0.5 list-disc pl-4 text-xs text-slate-700">
                          {alt.possibleComponents.map((c, idx) => (
                            <li key={idx}>{c}</li>
                          ))}
                        </ul>

                        <p className="mt-2 text-[11px] font-semibold text-slate-900">
                          Assumptions:
                        </p>
                        <ul className="mt-0.5 list-disc pl-4 text-xs text-slate-700">
                          {alt.assumptions.map((a, idx) => (
                            <li key={idx}>{a}</li>
                          ))}
                        </ul>
                      </div>

                      <button
                        type="button"
                        onClick={() => onSelectProposal(scenario.id, alt.id)}
                        aria-pressed={isProposal}
                        className={`mt-3 min-h-8 w-full rounded px-2.5 py-1 text-xs font-medium ${
                          isProposal
                            ? 'bg-sky-900 text-white'
                            : 'border border-slate-300 bg-white text-slate-900 hover:bg-slate-50'
                        }`}
                      >
                        {isProposal ? 'Marked as my proposal' : 'Mark as my proposal'}
                      </button>
                    </div>
                  );
                })}
              </div>

              <p className="mt-3 text-xs font-medium text-slate-900">
                Distinguishing question: “{scenario.clarificationQuestion}”
              </p>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
