'use client';

import { useMemo } from 'react';
import { analyzeAcceptanceCriteria } from '@/lib/acceptance';
import { discoverRequirementDependencies } from '@/lib/dependencies';
import { analyzeTechnicalFeasibility } from '@/lib/feasibility';
import type { ProjectWorkspaceState } from '@/lib/types';

export function IntelligenceExtras({ workspace }: { workspace: ProjectWorkspaceState }) {
  const fullText = workspace.messages.map((m) => m.text).join(' ');

  const dependencies = useMemo(
    () => discoverRequirementDependencies(workspace.requirements, workspace.decisions),
    [workspace.requirements, workspace.decisions],
  );
  const feasibility = useMemo(
    () =>
      analyzeTechnicalFeasibility({
        requirements: workspace.requirements,
        decisions: workspace.decisions,
        conflicts: workspace.conflicts,
        fullText,
      }),
    [workspace.requirements, workspace.decisions, workspace.conflicts, fullText],
  );
  const acceptance = useMemo(
    () => analyzeAcceptanceCriteria(workspace.requirements, workspace.vague),
    [workspace.requirements, workspace.vague],
  );

  return (
    <div className="space-y-5">
      <section className="br-sheet p-5" aria-labelledby="dep-intel-heading">
        <h3 id="dep-intel-heading" className="serif text-[22px] font-semibold">
          What else these features need ({dependencies.length})
        </h3>
        <p className="mt-0.5 text-[12.5px] text-[var(--mute)]">
          Some features bring extra choices with them (for example, online payment needs a payment service).
          Items the client ruled out or moved to later are skipped.
        </p>
        {dependencies.length === 0 ? (
          <p className="mt-2 text-[13px] text-[var(--mute)]">
            No complex downstream feature dependencies detected.
          </p>
        ) : (
          <ul className="mt-3 space-y-2.5 text-[13px]">
            {dependencies.map((dep) => (
              <li
                key={`${dep.ruleId}-${dep.triggerRequirementId}`}
                className="border border-[var(--line)] bg-white p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold">
                    [{dep.priority}] {dep.triggerStatement}
                  </p>
                  <span className="font-mono text-[11px] text-[var(--mute)]">
                    Related: {dep.relatedDecisionKeys.join(', ')}
                  </span>
                </div>
                <p className="mt-1 text-[12.5px] text-[var(--mute)]">{dep.explanation}</p>
                {dep.suppressedReason ? (
                  <p className="mt-1 text-[12px] font-medium text-[var(--g)]">
                    {dep.suppressedReason}
                  </p>
                ) : (
                  <ul className="mt-1.5 list-disc pl-5 text-[12.5px]">
                    {dep.suggestedQuestions.map((q, idx) => (
                      <li key={idx}>{q}</li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="br-sheet p-5" aria-labelledby="feasibility-heading">
        <h3 id="feasibility-heading" className="serif text-[22px] font-semibold">
          Things that may not fit together ({feasibility.length})
        </h3>
        {feasibility.length === 0 ? (
          <p className="mt-2 text-[13px] text-[var(--mute)]">
            No architectural or operational feasibility tensions detected.
          </p>
        ) : (
          <ul className="mt-3 space-y-2.5 text-[13px]">
            {feasibility.map((fw) => (
              <li key={fw.id} className="border-l-2 border-[#b3261e] bg-[#fdf1f0]/50 p-3">
                <p className="font-semibold">
                  [{fw.severity} · {fw.category}] {fw.title}
                </p>
                <p className="mt-1 text-[12.5px]">{fw.explanation}</p>
                <p className="mt-1 text-[12px] text-[var(--mute)]">
                  Consequence: {fw.consequence} · Ask: {fw.suggestedClarification}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="br-sheet p-5" aria-labelledby="acceptance-intel-heading">
        <h3 id="acceptance-intel-heading" className="serif text-[22px] font-semibold">
          What “done” means ({acceptance.length})
        </h3>
        <p className="mt-0.5 text-[12.5px] text-[var(--mute)]">
          Words like “modern” or “fast” can’t prove the work is done. Suggested tests count only after you and
          the client agree on them.
        </p>
        <ul className="mt-3 space-y-1.5 text-[13px]">
          {acceptance.map((ac) => (
            <li key={ac.id} className="border border-[var(--line)] bg-white px-3 py-2">
              <span className="mr-2 border border-[var(--line)] px-1.5 py-0.5 font-mono text-[10.5px]">
                {ac.kind}
              </span>
              {ac.statement}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
