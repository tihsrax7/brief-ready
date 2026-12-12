'use client';

import { useState } from 'react';
import type {
  Item,
  Requirement,
  RequirementConflict,
  Status,
} from '@/lib/types';
import { StatusBadge } from './StatusBadge';

type ReviewListProps = {
  items: Item[];
  requirements?: Requirement[];
  conflicts?: RequirementConflict[];
  selectedItemId: string | null;
  onSelectQuote: (item: Item, req?: Requirement) => void;
  onStatusChange: (itemId: string, nextStatus: Status) => void;
  onResolveConflict?: (
    conflictId: string,
    choice: 'KEEP_PREVIOUS' | 'ACCEPT_NEW' | 'MARK_UNRESOLVED',
  ) => void;
  liveAnnouncement: string;
};

type FilterMode = 'ALL' | 'CONFIRMED' | 'EXCLUSIONS' | 'UNCLEAR' | 'MISSING';

const DECISION_LABELS: Record<string, string> = {
  purpose: 'Purpose',
  pages: 'Pages',
  features: 'Features',
  content_owner: 'Content Owner',
  deadline: 'Deadline',
  budget: 'Budget',
  hosting_domain: 'Hosting & Domain',
  done_criteria: 'Done Criteria',
  other: 'Other',
};

export function ReviewList({
  items,
  requirements,
  conflicts = [],
  selectedItemId,
  onSelectQuote,
  onStatusChange,
  onResolveConflict,
  liveAnnouncement,
}: ReviewListProps) {
  const [filter, setFilter] = useState<FilterMode>('ALL');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const reqById = new Map((requirements ?? []).map((r) => [r.id, r]));

  const filteredItems = items.filter((item) => {
    const req = reqById.get(item.id);
    if (filter === 'ALL') return true;
    if (filter === 'EXCLUSIONS') return req?.intent === 'EXCLUDE';
    if (filter === 'CONFIRMED') return item.status === 'CONFIRMED' && req?.intent !== 'EXCLUDE';
    return item.status === filter;
  });

  const openConflicts = conflicts.filter(
    (c) => !c.resolution || c.resolution.choice === 'MARK_UNRESOLVED',
  );

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-900">
          What the client asked for ({filteredItems.length})
        </h2>
        <div className="flex flex-wrap gap-1" role="group" aria-label="Filter requirements">
          {(['ALL', 'CONFIRMED', 'EXCLUSIONS', 'UNCLEAR', 'MISSING'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              aria-pressed={filter === tab}
              className={`min-h-8 rounded px-2.5 py-1 text-xs font-medium ${
                filter === tab
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
              }`}
            >
              {tab === 'ALL'
                ? 'All'
                : tab === 'EXCLUSIONS'
                  ? 'Exclusions'
                  : tab.charAt(0) + tab.slice(1).toLowerCase()}
            </button>
          ))}
        </div>
      </div>

      <div aria-live="polite" className="sr-only">
        {liveAnnouncement}
      </div>

      {openConflicts.length > 0 && (
        <div className="mt-3 space-y-2 rounded border border-rose-300 bg-rose-50 p-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-rose-950">
            Answers that disagree ({openConflicts.length})
          </h3>
          {openConflicts.map((c) => (
            <div key={c.id} className="rounded border border-rose-200 bg-white p-2.5 text-xs">
              <p className="font-semibold text-slate-900">{c.type.replace(/_/g, ' ')}</p>
              <p className="mt-1 text-slate-800">{c.explanation}</p>
              <div className="mt-2 grid gap-1 text-[11px] text-slate-700 sm:grid-cols-2">
                <p>
                  <strong>Previous:</strong> “{c.previousRequirement.evidence[0]?.quote ?? c.previousRequirement.statement}”
                </p>
                <p>
                  <strong>Incoming:</strong> “{c.incomingRequirement.evidence[0]?.quote ?? c.incomingRequirement.statement}”
                </p>
              </div>
              {onResolveConflict && (
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onResolveConflict(c.id, 'KEEP_PREVIOUS')}
                    className="min-h-8 rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-900 hover:bg-slate-50"
                  >
                    Keep previous
                  </button>
                  <button
                    type="button"
                    onClick={() => onResolveConflict(c.id, 'ACCEPT_NEW')}
                    className="min-h-8 rounded bg-slate-900 px-2.5 py-1 font-medium text-white hover:bg-slate-800"
                  >
                    Accept new
                  </button>
                  <button
                    type="button"
                    onClick={() => onResolveConflict(c.id, 'MARK_UNRESOLVED')}
                    className="min-h-8 rounded border border-amber-400 bg-amber-50 px-2.5 py-1 font-medium text-amber-950 hover:bg-amber-100"
                  >
                    Leave unresolved
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <ul className="mt-3 space-y-2.5">
        {filteredItems.map((item) => {
          const isSelected = selectedItemId === item.id;
          const decisionLabel = DECISION_LABELS[item.decision] ?? item.decision;
          const selectId = `status-select-${item.id}`;
          const req = reqById.get(item.id);
          const isExpanded = expandedId === item.id;

          return (
            <li
              key={item.id}
              className={`rounded-md border p-3 transition-colors ${
                isSelected
                  ? 'border-sky-700 bg-sky-50/60 ring-1 ring-sky-700'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onSelectQuote(item, req)}
                  className="min-w-0 flex-1 rounded text-left"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge status={item.status} later={Boolean(req?.deferred)} />
                    <span className="text-xs font-semibold tracking-wide text-slate-700 uppercase">
                      {decisionLabel}
                    </span>
                    {req && req.intent === 'EXCLUDE' && (
                      <span className="rounded border border-slate-400 bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-900">
                        EXCLUDED
                      </span>
                    )}
                    {req && req.modality !== 'REQUIRED' && req.status !== 'MISSING' && (
                      <span className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-950">
                        {req.modality}
                      </span>
                    )}
                    {req?.currentSetup && (
                      <span className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-950">
                        Current setup
                      </span>
                    )}
                    {req?.introducedAfterBaseline && (
                      <span className="rounded border border-purple-300 bg-purple-50 px-1.5 py-0.5 text-[11px] font-medium text-purple-950">
                        Post-baseline
                      </span>
                    )}
                    {item.source === 'user' && (
                      <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[11px] font-medium text-slate-800">
                        {req?.userProposed ? 'User proposal' : 'Edited by you'}
                      </span>
                    )}
                  </div>

                  <p className="mt-1.5 text-sm font-medium text-slate-900">{item.label}</p>

                  {item.status !== 'MISSING' && item.quote && (
                    <p className="mt-1 text-xs text-slate-700">
                      Quote: <span className="font-mono text-slate-900">“{item.quote}”</span>
                      {req?.evidence[0]?.messageId && (
                        <span className="ml-1.5 text-[11px] text-slate-600">
                          [{req.evidence[0].messageId}]
                        </span>
                      )}
                    </p>
                  )}

                  {item.note && (
                    <p className="mt-1 text-xs font-medium text-amber-900">Note: {item.note}</p>
                  )}
                </button>

                <div className="flex shrink-0 flex-col items-end gap-1.5">
                  <div>
                    <label htmlFor={selectId} className="sr-only">
                      Status for {item.label}
                    </label>
                    <select
                      id={selectId}
                      value={item.status}
                      onChange={(e) => onStatusChange(item.id, e.target.value as Status)}
                      className="min-h-9 rounded border border-slate-400 bg-white px-2.5 py-1 text-xs font-medium text-slate-900"
                    >
                      <option value="CONFIRMED">CONFIRMED</option>
                      <option value="UNCLEAR">UNCLEAR</option>
                      <option value="MISSING">MISSING</option>
                    </select>
                  </div>

                  {req && (
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : item.id)}
                      aria-expanded={isExpanded}
                      className="text-[11px] font-medium text-slate-700 underline hover:text-slate-950"
                    >
                      {isExpanded ? 'Hide checks' : 'Inspect checks'}
                    </button>
                  )}
                </div>
              </div>

              {isExpanded && req && (
                <div className="mt-2.5 rounded border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-800">
                  <div className="flex flex-wrap gap-3">
                    <span>
                      <strong>Key:</strong> <code className="font-mono">{req.normalizedKey}</code>
                    </span>
                    <span>
                      <strong>Origin:</strong> {req.origin}
                    </span>
                    <span>
                      <strong>Verification:</strong> {req.verification.state}
                    </span>
                  </div>
                  {req.verification.reasons.length > 0 && (
                    <p className="mt-1">
                      <strong>Reason codes:</strong> {req.verification.reasons.join(', ')}
                    </p>
                  )}
                  {req.verification.checks.length > 0 && (
                    <ul className="mt-1.5 space-y-1">
                      {req.verification.checks.map((chk, idx) => (
                        <li key={idx}>
                          <span className="font-mono font-semibold">[{chk.code}]</span> {chk.message}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
