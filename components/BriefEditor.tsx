'use client';

import { useEffect, useState } from 'react';
import {
  TO_BE_CONFIRMED,
  type Brief,
  type ChecklistItem,
  type ProfessionalBrief,
} from '@/lib/brief';
import {
  checklistToText,
  professionalBriefToJson,
  professionalBriefToMarkdown,
  professionalBriefToPlainText,
  toMarkdown,
  toPlainText,
} from '@/lib/export';
import type { ProjectWorkspaceState } from '@/lib/types';

type BriefEditorProps = {
  generatedBrief: Brief | ProfessionalBrief;
  workspace?: ProjectWorkspaceState;
};

type BriefFieldKey = keyof Omit<Brief, 'checklist'>;

const BRIEF_FIELDS: readonly BriefFieldKey[] = [
  'Project',
  'Pages',
  'Features',
  'Content',
  'Deadline',
  'Budget',
  'Hosting',
  'Done when',
] as const;

function isProfessionalBrief(b: Brief | ProfessionalBrief): b is ProfessionalBrief {
  return 'confirmedClientScope' in b;
}

export function BriefEditor({ generatedBrief, workspace }: BriefEditorProps) {
  const [manualEdits, setManualEdits] = useState<Partial<Record<BriefFieldKey, string>>>({});
  const [checklistOverrides, setChecklistOverrides] = useState<Record<string, boolean>>({});
  const [copyStatus, setCopyStatus] = useState('');

  useEffect(() => {
    setManualEdits({});
    setChecklistOverrides({});
  }, [generatedBrief]);

  const currentBrief: Brief = {
    Project: manualEdits.Project ?? generatedBrief.Project,
    Pages: manualEdits.Pages ?? generatedBrief.Pages,
    Features: manualEdits.Features ?? generatedBrief.Features,
    Content: manualEdits.Content ?? generatedBrief.Content,
    Deadline: manualEdits.Deadline ?? generatedBrief.Deadline,
    Budget: manualEdits.Budget ?? generatedBrief.Budget,
    Hosting: manualEdits.Hosting ?? generatedBrief.Hosting,
    'Done when': manualEdits['Done when'] ?? generatedBrief['Done when'],
    checklist: generatedBrief.checklist.map((item: ChecklistItem) => ({
      ...item,
      confirmed: checklistOverrides[item.id] ?? item.confirmed,
    })),
  };

  const proBrief: ProfessionalBrief | null = isProfessionalBrief(generatedBrief)
    ? {
        ...generatedBrief,
        ...currentBrief,
      }
    : null;

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopyStatus(`Copied ${label}`);
    } catch {
      setCopyStatus('Copy failed — please copy manually');
    }
  }

  return (
    <section className="space-y-5 rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Editable Project Brief{proBrief ? ` — ${proBrief.projectCategory}` : ''}
          </h2>
          <p className="mt-0.5 text-xs text-slate-700">
            Source-supported scope is separated from exclusions, proposals, and unconfirmed items.
          </p>
        </div>

        <div className="no-print flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              copyText(
                proBrief ? professionalBriefToPlainText(proBrief) : toPlainText(currentBrief),
                'plain-text brief',
              )
            }
            className="min-h-9 rounded border border-slate-400 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 hover:bg-slate-50"
          >
            Copy brief
          </button>
          <button
            type="button"
            onClick={() =>
              copyText(
                proBrief ? professionalBriefToMarkdown(proBrief) : toMarkdown(currentBrief),
                'Markdown brief',
              )
            }
            className="min-h-9 rounded border border-slate-400 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 hover:bg-slate-50"
          >
            Copy as Markdown
          </button>
          <button
            type="button"
            onClick={() => copyText(checklistToText(currentBrief), 'checklist')}
            className="min-h-9 rounded border border-slate-400 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 hover:bg-slate-50"
          >
            Copy checklist
          </button>
          {proBrief && (
            <button
              type="button"
              onClick={() =>
                copyText(professionalBriefToJson(proBrief, workspace), 'JSON project export')
              }
              className="min-h-9 rounded border border-slate-400 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 hover:bg-slate-50"
            >
              Copy JSON
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-9 rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
          >
            Print / PDF
          </button>
        </div>
      </div>

      <div role="status" aria-live="polite" className="min-h-5 text-xs font-medium text-emerald-900">
        {copyStatus}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {BRIEF_FIELDS.map((field) => {
          const value = currentBrief[field];
          const isTbc = value === TO_BE_CONFIRMED;
          const inputId = `brief-field-${field.toLowerCase().replace(/\s+/g, '-')}`;

          return (
            <div key={field} className="flex flex-col gap-1">
              <label htmlFor={inputId} className="text-xs font-semibold text-slate-800">
                {field}
              </label>
              <input
                id={inputId}
                type="text"
                value={value}
                onChange={(e) =>
                  setManualEdits((prev) => ({
                    ...prev,
                    [field]: e.target.value,
                  }))
                }
                className={`min-h-10 rounded border px-3 py-2 text-base sm:text-sm ${
                  isTbc
                    ? 'border-dashed border-amber-500 bg-amber-50/70 font-medium text-amber-950'
                    : 'border-slate-300 bg-white text-slate-900'
                }`}
              />
            </div>
          );
        })}
      </div>

      <fieldset className="rounded border border-slate-200 bg-slate-50 p-3">
        <legend className="px-1 text-xs font-semibold text-slate-800">
          Confirmed Deliverables Checklist
        </legend>
        <div className="mt-1 space-y-2">
          {currentBrief.checklist.map((item) => {
            const checkboxId = `deliverable-${item.id}`;
            return (
              <div key={item.id} className="flex items-start gap-2.5">
                <input
                  id={checkboxId}
                  type="checkbox"
                  checked={item.confirmed}
                  onChange={(e) =>
                    setChecklistOverrides((prev) => ({
                      ...prev,
                      [item.id]: e.target.checked,
                    }))
                  }
                  className="mt-0.5 h-5 w-5 shrink-0 rounded border-slate-400 accent-slate-900"
                />
                <label htmlFor={checkboxId} className="text-sm text-slate-900">
                  {item.label}
                </label>
              </div>
            );
          })}
        </div>
      </fieldset>

      {proBrief && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded border border-slate-200 bg-slate-50 p-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-800">
              Explicit Exclusions ({proBrief.explicitExclusions.length})
            </h3>
            {proBrief.explicitExclusions.length === 0 ? (
              <p className="mt-1.5 text-xs text-slate-600">No explicit exclusions stated.</p>
            ) : (
              <ul className="mt-1.5 space-y-1 text-xs text-slate-900">
                {proBrief.explicitExclusions.map((e) => (
                  <li key={e.id}>
                    <strong>Excluded:</strong> {e.quote ?? e.statement}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded border border-slate-200 bg-slate-50 p-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-800">
              Pending / Conditional / Tentative ({proBrief.conditionalOrPending.length})
            </h3>
            {proBrief.conditionalOrPending.length === 0 ? (
              <p className="mt-1.5 text-xs text-slate-600">No pending or conditional items.</p>
            ) : (
              <ul className="mt-1.5 space-y-1 text-xs text-slate-900">
                {proBrief.conditionalOrPending.map((e) => (
                  <li key={e.id}>
                    {e.statement} {e.quote ? <span className="font-mono">(“{e.quote}”)</span> : null}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {proBrief.userProposals.length > 0 && (
            <div className="rounded border border-sky-200 bg-sky-50 p-3 md:col-span-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-sky-950">
                Freelancer Proposals / Manual Overrides (Not Client-Confirmed)
              </h3>
              <ul className="mt-1.5 space-y-1 text-xs text-sky-950">
                {proBrief.userProposals.map((p) => (
                  <li key={p.id}>• {p.statement}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
