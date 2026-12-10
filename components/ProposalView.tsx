'use client';

import { useMemo, useState } from 'react';
import {
  EMPTY_PROPOSAL_INPUTS,
  buildProposal,
  formatAmount,
  proposalToText,
  type ProposalGroup,
  type ProposalLine,
} from '@/lib/proposal';
import type { ProjectWorkspaceState, ProposalInputs } from '@/lib/types';

type ProposalViewProps = {
  workspace: ProjectWorkspaceState;
  projectTitle: string;
  onChange: (inputs: ProposalInputs) => void;
};

const GROUPS: Array<{ id: ProposalGroup; title: string; hint: string }> = [
  { id: 'now', title: 'Quote now', hint: 'The client asked for these clearly.' },
  {
    id: 'assumption',
    title: 'Priced on an assumption',
    hint: 'Still unclear. The assumption is written into the quote so the client can correct it.',
  },
  { id: 'excluded', title: 'Not in this quote', hint: 'Ruled out, later phase, or only seen on another site.' },
];

const CURRENCIES = ['₹', '$', '€', '£'];

function parseAmount(raw: string): number | null {
  const cleaned = raw.replace(/[^\d.]/g, '');
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function ProposalView({ workspace, projectTitle, onChange }: ProposalViewProps) {
  const inputs = workspace.proposal ?? EMPTY_PROPOSAL_INPUTS;
  const proposal = useMemo(() => buildProposal(workspace, inputs), [workspace, inputs]);
  const [status, setStatus] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newAmount, setNewAmount] = useState('');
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

  const budget = proposal.budget;

  return (
    <section className="br-sheet br-proposal p-6 lg:p-8" aria-labelledby="proposal-heading">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--ink)] pb-4">
        <div>
          <p className="text-[12px] tracking-[0.12em] text-[var(--mute)] uppercase">Quote-ready proposal</p>
          <h2 id="proposal-heading" className="serif text-[30px] leading-tight font-semibold">
            {projectTitle}
          </h2>
          <p className="mt-1 max-w-[62ch] text-[13px] text-[var(--mute)]">
            Every line keeps the client&apos;s own words. You type every price; BriefReady never
            guesses one.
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
                  {t.quote && <span className="serif text-[#4d5a55] italic"> (“{t.quote}”)</span>}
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
              <dt>Quote now</dt>
              <dd className="tabular-nums">{formatAmount(proposal.totals.now, cur)}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt>On an assumption</dt>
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

      <p role="status" aria-live="polite" className="no-print mt-4 min-h-5 text-[13px] text-[var(--g)]">
        {status}
      </p>
    </section>
  );
}
