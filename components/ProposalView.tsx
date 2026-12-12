'use client';

import { SeriousRisksPanel } from './SeriousRisksPanel';
import { useMemo, useState } from 'react';
import { analyzeAcceptanceCriteria } from '@/lib/acceptance';
import { getCurrentIdToken } from '@/lib/firebase/client';
import {
  EMPTY_PROPOSAL_INPUTS,
  buildProposal,
  formatAmount,
  proposalToText,
  type ProposalGroup,
  type ProposalLine,
} from '@/lib/proposal';
import type {
  ProjectWorkspaceState,
  ProposalInputs,
  ProposalSnapshot,
  ScopeAcknowledgment,
} from '@/lib/types';

type ProposalViewProps = {
  workspace: ProjectWorkspaceState;
  projectTitle: string;
  onChange: (inputs: ProposalInputs) => void;
  connectedProjectId?: string | null;
  proposals?: ProposalSnapshot[];
  acknowledgments?: ScopeAcknowledgment[];
  onRefreshSync?: () => Promise<void>;
};

const GROUPS: Array<{ id: ProposalGroup; title: string; hint: string }> = [
  { id: 'now', title: 'Clear work', hint: 'The client asked for these clearly. Add your price.' },
  {
    id: 'assumption',
    title: 'Priced on a guess',
    hint: 'The client was vague here. Write what you assume, so they can correct you.',
  },
  { id: 'excluded', title: 'Not included', hint: 'The client said no, wants it later, or only mentioned it on another site.' },
];

const CURRENCIES = ['₹', '$', '€', '£'];

function parseAmount(raw: string): number | null {
  const cleaned = raw.replace(/[^\d.]/g, '');
  if (!cleaned) return null;
  const n = Number(cleaned);
  // Cap at 1,000 crore so a stray paste can't produce a nonsense total.
  return Number.isFinite(n) && n >= 0 ? Math.min(n, 10_000_000_000) : null;
}

export function ProposalView({
  workspace,
  projectTitle,
  onChange,
  connectedProjectId,
  proposals = [],
  acknowledgments = [],
  onRefreshSync,
}: ProposalViewProps) {
  const inputs = workspace.proposal ?? EMPTY_PROPOSAL_INPUTS;
  const proposal = useMemo(() => buildProposal(workspace, inputs), [workspace, inputs]);
  const acceptanceItems = useMemo(
    () => analyzeAcceptanceCriteria(workspace.requirements, workspace.vague),
    [workspace.requirements, workspace.vague],
  );

  const [adoptedCriteria, setAdoptedCriteria] = useState<Record<string, boolean>>({});
  const [status, setStatus] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newAmount, setNewAmount] = useState('');
  const [issuing, setIssuing] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const cur = inputs.currency;

  const update = (patch: Partial<ProposalInputs>) => onChange({ ...inputs, ...patch });

  function priceValue(line: ProposalLine): string {
    const v = line.addedByYou
      ? inputs.extras.find((e) => `extra:${e.id}` === line.key)?.amount
      : inputs.prices[line.key];
    return typeof v === 'number' ? String(v) : '';
  }

  function setPrice(line: ProposalLine, raw: string) {
    const amount = parseAmount(raw);
    if (line.addedByYou) {
      update({
        extras: inputs.extras.map((e) => (`extra:${e.id}` === line.key ? { ...e, amount } : e)),
      });
    } else {
      update({ prices: { ...inputs.prices, [line.key]: amount } });
    }
  }

  function addLine() {
    const title = newTitle.trim();
    if (!title) {
      setStatus('Give your line a name first.');
      return;
    }
    const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    update({ extras: [...inputs.extras, { id, title, amount: parseAmount(newAmount) }] });
    setNewTitle('');
    setNewAmount('');
    setStatus(`Added “${title}”. It is marked as added by you.`);
  }

  function removeExtra(line: ProposalLine) {
    update({ extras: inputs.extras.filter((e) => `extra:${e.id}` !== line.key) });
  }

  async function copyText() {
    try {
      await navigator.clipboard.writeText(proposalToText(proposal, inputs, projectTitle));
      setStatus('Proposal copied. Paste it into WhatsApp or email.');
    } catch {
      setStatus('Copy failed. Please try again.');
    }
  }

  async function issueSnapshot(issueImmediately: boolean) {
    if (!connectedProjectId) return;
    const token = await getCurrentIdToken();
    if (!token) {
      setStatus('Please sign in first (Try as guest works).');
      return;
    }
    setIssuing(true);
    setStatus('');
    try {
      const selectedCriteria = acceptanceItems
        .filter((item) => item.adopted || adoptedCriteria[item.id])
        .map((item) => item.statement);

      const res = await fetch(
        `/api/projects/${encodeURIComponent(connectedProjectId)}/proposals`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            currency: inputs.currency,
            prices: inputs.prices,
            notes: inputs.notes,
            extras: inputs.extras,
            acceptanceCriteria: selectedCriteria,
            ...(inputs.clientName ? { clientName: inputs.clientName } : {}),
            ...(inputs.freelancerName ? { freelancerName: inputs.freelancerName } : {}),
            issueImmediately,
          }),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        setStatus(data.error ?? 'Could not save the proposal. Please try again.');
        return;
      }
      if (onRefreshSync) await onRefreshSync();
      setStatus(
        `Proposal v${data.proposal.version} (${data.proposal.status}) saved with SHA-256 hash ${data.proposal.integrityHash.slice(0, 12)}.`,
      );
    } catch {
      setStatus('Could not make the link. Check your internet and try again.');
    } finally {
      setIssuing(false);
    }
  }

  async function createApprovalLink(proposalId: string) {
    if (!connectedProjectId) return;
    const token = await getCurrentIdToken();
    if (!token) return;
    setIssuing(true);
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(connectedProjectId)}/share`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            scope: 'PROPOSAL',
            proposalId,
            expiresInHours: 168,
          }),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        setStatus(data.error ?? 'Could not make the link. Please try again.');
        return;
      }
      const url =
        typeof window !== 'undefined'
          ? `${window.location.origin}${data.sharePath}`
          : data.sharePath;
      setShareUrl(url);
      if (onRefreshSync) await onRefreshSync();
      setStatus('Link ready. Send it to your client.');
    } finally {
      setIssuing(false);
    }
  }

  const budget = proposal.budget;

  return (
    <section className="br-sheet br-proposal p-6 lg:p-8" aria-labelledby="proposal-heading">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--ink)] pb-4">
        <div>
          <p className="text-[12px] tracking-[0.12em] text-[var(--mute)] uppercase">
            Your proposal
            {proposal.onHold.length > 0
              ? ' · On hold (serious risks to settle first)'
              : proposal.stillToConfirm.length > 0
                ? ' · Draft (some points still open)'
                : ''}
          </p>
          <h2 id="proposal-heading" className="serif text-[30px] leading-tight font-semibold">
            {projectTitle}
          </h2>
          <p className="mt-1 max-w-[62ch] text-[13px] text-[var(--mute)]">
            Each line shows the client&apos;s own words. You type every price. BriefReady never
            makes one up.
          </p>
        </div>
        <div className="no-print flex flex-wrap gap-2">
          <button type="button" onClick={copyText} className="br-btn">
            Copy for WhatsApp or email
          </button>
          <button type="button" onClick={() => window.print()} className="br-btn-ghost">
            Print or save as PDF
          </button>
        </div>
      </div>

      {proposal.onHold.length > 0 && (
        <div className="mt-4">
          <SeriousRisksPanel
            risks={proposal.onHold}
            language={workspace.questionLanguage}
            context="proposal"
          />
        </div>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <label className="text-[13px]">
          <span className="block font-semibold">Your name</span>
          <input
            type="text"
            value={inputs.freelancerName ?? ''}
            onChange={(e) => update({ freelancerName: e.target.value })}
            className="br-input mt-1 w-full"
            placeholder="Optional"
          />
        </label>
        <label className="text-[13px]">
          <span className="block font-semibold">Client name</span>
          <input
            type="text"
            value={inputs.clientName ?? ''}
            onChange={(e) => update({ clientName: e.target.value })}
            className="br-input mt-1 w-full"
            placeholder="Optional"
          />
        </label>
        <label className="text-[13px]">
          <span className="block font-semibold">Currency</span>
          <select
            value={cur}
            onChange={(e) => update({ currency: e.target.value })}
            className="br-input mt-1 w-full"
          >
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
      </div>

      {GROUPS.map((group) => {
        const lines = proposal.lines.filter((l) => l.group === group.id);
        return (
          <div key={group.id} className="mt-7">
            <div className="flex items-baseline justify-between gap-3 border-b border-[var(--line)] pb-2">
              <h3 className="serif text-[22px] font-semibold">{group.title}</h3>
              <span className="text-[12px] text-[var(--mute)]">{group.hint}</span>
            </div>
            {lines.length === 0 ? (
              <p className="py-3 text-[13px] text-[var(--mute)]">Nothing here.</p>
            ) : (
              <ul>
                {lines.map((line) => (
                  <li
                    key={line.key}
                    className="grid gap-2 border-b border-[var(--line)] py-3 sm:grid-cols-[minmax(0,1fr)_170px] sm:items-start"
                  >
                    <div className="min-w-0">
                      <p className="text-[15px] font-semibold">
                        {line.title}
                        {line.addedByYou && (
                          <span className="ml-2 border border-[var(--ink)] px-1.5 py-0.5 text-[11px] font-semibold">
                            Added by you, not said by the client
                          </span>
                        )}
                      </p>
                      {line.quote && (
                        <p className="serif mt-0.5 text-[16px] text-[#4d5a55] italic">
                          Client said: “{line.quote}”
                        </p>
                      )}
                      {group.id === 'assumption' ? (
                        <label className="mt-1 block text-[12px] text-[var(--mute)]">
                          <span className="sr-only">Assumption for {line.title}</span>
                          <textarea
                            rows={2}
                            value={inputs.notes[line.key] ?? line.note ?? ''}
                            onChange={(e) => update({ notes: { ...inputs.notes, [line.key]: e.target.value } })}
                            className="br-input w-full text-[13px]"
                          />
                        </label>
                      ) : (
                        line.note && <p className="mt-0.5 text-[13px] text-[var(--mute)]">{line.note}</p>
                      )}
                    </div>
                    {group.id !== 'excluded' && (
                      <div className="flex items-center gap-2">
                        <label className="flex flex-1 items-center gap-1 text-[14px]">
                          <span aria-hidden="true">{cur}</span>
                          <span className="sr-only">Price for {line.title}</span>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={priceValue(line)}
                            onChange={(e) => setPrice(line, e.target.value)}
                            placeholder="Add price"
                            className="br-input w-full text-right"
                          />
                        </label>
                        {line.addedByYou && (
                          <button
                            type="button"
                            onClick={() => removeExtra(line)}
                            className="no-print min-h-10 text-[12px] underline"
                            aria-label={`Remove ${line.title}`}
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {group.id === 'now' && (
              <div className="no-print mt-3 flex flex-wrap items-end gap-2">
                <label className="min-w-[200px] flex-1 text-[13px]">
                  <span className="block font-semibold">Add your own line</span>
                  <input
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="For example: Design and setup"
                    className="br-input mt-1 w-full"
                  />
                </label>
                <label className="w-[150px] text-[13px]">
                  <span className="block font-semibold">Price</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={newAmount}
                    onChange={(e) => setNewAmount(e.target.value)}
                    className="br-input mt-1 w-full text-right"
                  />
                </label>
                <button type="button" onClick={addLine} className="br-btn-ghost">
                  Add line
                </button>
              </div>
            )}
          </div>
        );
      })}

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <div>
          <h3 className="serif text-[22px] font-semibold">Terms</h3>
          {proposal.terms.length === 0 ? (
            <p className="py-2 text-[13px] text-[var(--mute)]">No terms stated by the client yet.</p>
          ) : (
            <ul className="mt-2 space-y-2 text-[14px]">
              {proposal.terms.map((t, i) => (
                <li key={`${t.decisionKey}-${i}`}>
                  <span className="font-semibold">{t.label}:</span> {t.value}
                  {t.quote && !t.value.includes(t.quote) && <span className="serif text-[#4d5a55] italic"> (“{t.quote}”)</span>}
                </li>
              ))}
            </ul>
          )}
          {proposal.stillToConfirm.length > 0 && (
            <p className="mt-3 text-[13px] text-[var(--mute)]">
              Still to confirm with the client: {proposal.stillToConfirm.map((s) => s.label).join(', ')}.
            </p>
          )}
        </div>

        <div className="border-t-2 border-[var(--ink)] pt-3">
          <dl className="space-y-1 text-[15px]">
            <div className="flex justify-between gap-4">
              <dt>Clear work</dt>
              <dd className="tabular-nums">{formatAmount(proposal.totals.now, cur)}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt>Priced on a guess</dt>
              <dd className="tabular-nums">{formatAmount(proposal.totals.assumption, cur)}</dd>
            </div>
            <div className="flex justify-between gap-4 border-t border-[var(--line)] pt-2 text-[20px] font-semibold">
              <dt>Total</dt>
              <dd className="tabular-nums">{formatAmount(proposal.totals.total, cur)}</dd>
            </div>
          </dl>
          {proposal.totals.unpriced > 0 && (
            <p className="mt-2 text-[13px] text-[var(--mute)]">
              {proposal.totals.unpriced} line{proposal.totals.unpriced === 1 ? '' : 's'} still need a price.
            </p>
          )}
          {budget.kind !== 'none' && (
            <p
              className={`mt-3 border-l-2 px-3 py-2 text-[14px] ${
                budget.kind === 'within' ? 'border-[var(--g)] bg-[var(--g4)]' : 'border-[#b3261e] bg-[#fdf1f0]'
              }`}
            >
              {budget.kind === 'within' ? '✓ Within' : '✕ Over'} the client&apos;s budget “{budget.quote}”
              {budget.kind === 'over' && <> by {formatAmount(budget.difference, cur)}</>}.
              {budget.currency && budget.currency !== 'INR' && cur === '₹' && (
                <> Check the currency: the client wrote {budget.currency}.</>
              )}
            </p>
          )}
        </div>
      </div>

      {acceptanceItems.length > 0 && (
        <div className="mt-7 border-t border-[var(--line)] pt-5">
          <h3 className="serif text-[22px] font-semibold">When is it done?</h3>
          <p className="mt-0.5 text-[12.5px] text-[var(--mute)]">
            What must work before the job is finished. Things the client already said are ticked. Tick a suggestion to add it.
          </p>
          <ul className="mt-3 space-y-2 text-[13.5px]">
            {acceptanceItems.map((item) => {
              const checked = item.adopted || Boolean(adoptedCriteria[item.id]);
              return (
                <li key={item.id} className="flex items-start gap-2">
                  <input
                    id={`prop-ac-${item.id}`}
                    type="checkbox"
                    checked={checked}
                    disabled={item.adopted}
                    onChange={(e) =>
                      setAdoptedCriteria((prev) => ({ ...prev, [item.id]: e.target.checked }))
                    }
                    className="mt-1 h-4 w-4 accent-[var(--g)]"
                  />
                  <label htmlFor={`prop-ac-${item.id}`}>
                    <span className="mr-1.5 border border-[var(--line)] px-1.5 py-0.5 text-[10.5px] tracking-[0.06em] text-[var(--mute)] uppercase">
                      {/CONFIRM/i.test(item.kind) ? 'Client said' : /PROPOSED/i.test(item.kind) ? 'Suggested' : 'Needs a clear test'}
                    </span>
                    {item.statement}
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {connectedProjectId && (
        <div className="no-print mt-8 space-y-4 border-t-2 border-[var(--ink)] pt-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="serif text-[22px] font-semibold">
                Send the proposal to the client
              </h3>
              <p className="text-[12.5px] text-[var(--mute)]">
                Each version you send is saved with a date, so you and the client always see the same one.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={issuing}
                onClick={() => issueSnapshot(false)}
                className="br-btn-ghost px-3 py-1.5 text-[12.5px]"
              >
                Save a draft
              </button>
              <button
                type="button"
                disabled={issuing}
                onClick={() => issueSnapshot(true)}
                className="br-btn px-4 py-1.5 text-[12.5px]"
              >
                {issuing ? 'Saving…' : 'Make a link for the client'}
              </button>
            </div>
          </div>

          {shareUrl && (
            <div className="border border-[var(--g)] bg-[var(--g4)] p-3 text-[13px]">
              <p className="font-semibold text-[var(--g)]">Client proposal review link:</p>
              <p className="mt-1 break-all font-mono text-[12px]">{shareUrl}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(shareUrl);
                    setStatus('Link copied.');
                  }}
                  className="br-btn-ghost px-3 py-1 text-[12px]"
                >
                  Copy link
                </button>
                <a
                  href={shareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="br-btn px-3 py-1 text-[12px]"
                >
                  See what the client sees
                </a>
              </div>
            </div>
          )}

          {proposals.length > 0 && (
            <ul className="space-y-2 text-[13px]">
              {proposals.map((snap) => {
                const ack = acknowledgments.find((a) => a.proposalId === snap.id);
                return (
                  <li
                    key={snap.id}
                    className="flex flex-wrap items-center justify-between gap-2 border border-[var(--line)] bg-white p-3"
                  >
                    <div>
                      <p className="font-semibold">
                        Proposal v{snap.version} · {snap.status} ·{' '}
                        {formatAmount(snap.totalMinorUnits / 100, snap.currency)}
                      </p>
                      <p className="font-mono text-[11px] text-[var(--mute)]">
                        Rev {snap.revisionId} · Hash {snap.integrityHash.slice(0, 14)}
                        {ack
                          ? ` · Acknowledged ${new Date(ack.acknowledgedAt).toLocaleString()}`
                          : ''}
                      </p>
                    </div>
                    {(snap.status === 'ISSUED' || snap.status === 'DRAFT') && (
                      <button
                        type="button"
                        disabled={issuing}
                        onClick={() => createApprovalLink(snap.id)}
                        className="br-btn-ghost px-3 py-1 text-[12px]"
                      >
                        Make a link for the client
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      <p role="status" aria-live="polite" className="no-print mt-4 min-h-5 text-[13px] text-[var(--g)]">
        {status}
      </p>
    </section>
  );
}
