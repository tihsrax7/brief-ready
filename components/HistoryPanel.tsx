'use client';

import { useState } from 'react';
import { getCurrentIdToken } from '@/lib/firebase/client';
import { formatAmount } from '@/lib/proposal';
import type {
  ClientResponse,
  ProjectRevision,
  ProposalSnapshot,
  ScopeAcknowledgment,
  ScopeBaseline,
  ScopeChangeDiffItem,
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
  connectedProjectId?: string | null;
  responses?: ClientResponse[];
  proposals?: ProposalSnapshot[];
  acknowledgments?: ScopeAcknowledgment[];
  scopeDiffs?: ScopeChangeDiffItem[];
  onRefreshSync?: () => Promise<void>;
};

export function HistoryPanel({
  messages,
  revisions,
  baseline,
  scopeChanges,
  onSetBaseline,
  connectedProjectId,
  responses = [],
  proposals = [],
  acknowledgments = [],
  scopeDiffs = [],
  onRefreshSync,
}: HistoryPanelProps) {
  const messageMap = new Map(messages.map((m) => [m.id, m]));
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionStatus, setActionStatus] = useState<string | null>(null);

  async function handleScopeAction(reqId: string, action: 'ACCEPT' | 'REJECT' | 'DEFER') {
    if (!connectedProjectId) return;
    const token = await getCurrentIdToken();
    if (!token) return;
    setBusyId(reqId);
    setActionStatus(null);
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(connectedProjectId)}/scope-changes/${encodeURIComponent(reqId)}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ action }),
        },
      );
      if (!res.ok) {
        setActionStatus('Could not update scope change.');
        return;
      }
      if (onRefreshSync) await onRefreshSync();
      setActionStatus(`Scope change marked ${action}.`);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            History of this project
          </h2>
          <p className="mt-0.5 text-xs text-slate-700">
            Each client message is saved as a new version. Once you both agree on the plan, save it here.
            Anything the client asks for after that is shown as new work.
          </p>
        </div>

        <button
          type="button"
          onClick={onSetBaseline}
          className="min-h-9 rounded-md border border-slate-400 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-50"
        >
          {baseline ? 'Save the agreed plan again' : 'Save this as the agreed plan'}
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

      {acknowledgments.length > 0 && (
        <div className="rounded border border-emerald-300 bg-emerald-50 p-3 text-xs text-emerald-950">
          <p className="font-semibold">
            Client-Acknowledged Proposal History ({acknowledgments.length})
          </p>
          <ul className="mt-1.5 space-y-1">
            {acknowledgments.map((ack) => (
              <li key={ack.id}>
                Proposal v{ack.proposalVersion} acknowledged on{' '}
                {new Date(ack.acknowledgedAt).toLocaleString()} · Hash{' '}
                <span className="font-mono">{ack.proposalHash.slice(0, 12)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {proposals.length > 0 && (
        <div className="rounded border border-slate-200 bg-slate-50 p-3 text-xs">
          <h3 className="font-semibold uppercase tracking-wide text-slate-800">
            Proposals sent ({proposals.length})
          </h3>
          <ul className="mt-1.5 space-y-1">
            {proposals.map((p) => (
              <li key={p.id}>
                <strong>v{p.version}</strong> [{p.status}] ·{' '}
                {formatAmount(p.totalMinorUnits / 100, p.currency)} · Rev {p.revisionId} · Hash{' '}
                <span className="font-mono">{p.integrityHash.slice(0, 12)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {scopeDiffs.length > 0 && (
        <div className="space-y-2 rounded border border-amber-300 bg-amber-50 p-3 text-xs">
          <h3 className="font-semibold uppercase tracking-wide text-amber-950">
            Changes since the last proposal ({scopeDiffs.length})
          </h3>
          {scopeDiffs.map((diff) => {
            const reqId = diff.id.replace(/^diff-/, '');
            return (
              <div key={diff.id} className="rounded border border-amber-200 bg-white p-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-slate-900">
                    [{diff.kind}] {diff.currentSummary}
                  </p>
                  {connectedProjectId && diff.decisionStatus === 'PENDING' && !diff.id.startsWith('diff-removed-') && (
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        disabled={busyId === reqId}
                        onClick={() => handleScopeAction(reqId, 'ACCEPT')}
                        className="rounded border border-slate-300 px-2 py-0.5 text-[11px] font-medium hover:bg-slate-100"
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        disabled={busyId === reqId}
                        onClick={() => handleScopeAction(reqId, 'DEFER')}
                        className="rounded border border-slate-300 px-2 py-0.5 text-[11px] font-medium hover:bg-slate-100"
                      >
                        Defer
                      </button>
                      <button
                        type="button"
                        disabled={busyId === reqId}
                        onClick={() => handleScopeAction(reqId, 'REJECT')}
                        className="rounded border border-slate-300 px-2 py-0.5 text-[11px] font-medium hover:bg-slate-100"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
                {diff.decisionStatus !== 'PENDING' && diff.kind !== 'CLARIFIED_REQUIREMENT' && (
                  <p className="mt-1 font-semibold text-emerald-900">
                    {diff.decisionStatus === 'ACCEPTED'
                      ? 'Accepted into scope'
                      : diff.decisionStatus === 'DEFERRED'
                        ? 'Moved to a later phase'
                        : 'Rejected, not in scope'}
                  </p>
                )}
                {diff.previousSummary && (
                  <p className="mt-1 text-slate-700">Previous: {diff.previousSummary}</p>
                )}
                {diff.evidenceQuotes.length > 0 && (
                  <p className="mt-1 font-mono text-[11px] text-slate-700">
                    Evidence: “{diff.evidenceQuotes.join('”, “')}”
                  </p>
                )}
                <p className="mt-1 text-slate-700">
                  Affects: {diff.affectedDecisions.join(', ')} · {diff.qualitativeImpact}
                </p>
              </div>
            );
          })}
          {actionStatus && <p className="font-semibold text-emerald-900">{actionStatus}</p>}
        </div>
      )}

      {scopeChanges.length > 0 && (
        <div className="space-y-2 rounded border border-amber-300 bg-amber-50 p-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-amber-950">
            New work asked for after the agreed plan ({scopeChanges.length})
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

      {responses.length > 0 && (
        <div className="rounded border border-slate-200 bg-slate-50 p-3 text-xs">
          <h3 className="font-semibold uppercase tracking-wide text-slate-800">
            Answers from the client link ({responses.length})
          </h3>
          <ul className="mt-1.5 space-y-1">
            {responses.map((r) => (
              <li key={r.id}>
                <strong>[{r.status}]</strong> {r.normalizedText ?? String(r.value)} ·{' '}
                {new Date(r.submittedAt).toLocaleString()}
              </li>
            ))}
          </ul>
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
