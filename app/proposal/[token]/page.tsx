'use client';

import { useEffect, useState } from 'react';
import { formatAmount } from '@/lib/proposal';
import type { ProposalSnapshot, ScopeAcknowledgment } from '@/lib/types';

type ProposalPortalData = {
  projectTitle: string;
  session: { id: string; status: string; expiresAt: string };
  proposal: ProposalSnapshot;
  hashVerified: boolean;
  acknowledgment: ScopeAcknowledgment | null;
};

const ACK_STATEMENT =
  'I have reviewed the scope, deliverables, exclusions and pricing shown in this proposal.';

export default function ClientProposalPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const [token, setToken] = useState<string>('');
  const [data, setData] = useState<ProposalPortalData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [confirmedReviewed, setConfirmedReviewed] = useState(false);
  const [clientNote, setClientNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [ackResult, setAckResult] = useState<ScopeAcknowledgment | null>(null);
  const [ackError, setAckError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    params.then(async ({ token: rawToken }) => {
      if (!active) return;
      setToken(rawToken);
      try {
        const res = await fetch(`/api/share/${encodeURIComponent(rawToken)}/proposal`, {
          cache: 'no-store',
        });
        const body = await res.json();
        if (!active) return;
        if (!res.ok) {
          setError(body.error ?? 'Proposal link could not be loaded.');
          setLoading(false);
          return;
        }
        const loaded = body as ProposalPortalData;
        setData(loaded);
        setAckResult(loaded.acknowledgment);
        setLoading(false);
      } catch {
        if (!active) return;
        setError('Could not load the proposal. Check your internet and refresh the page.');
        setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, [params]);

  async function submitAcknowledgment() {
    if (!data || !token || !confirmedReviewed) return;
    setSubmitting(true);
    setAckError(null);
    try {
      const res = await fetch(`/api/share/${encodeURIComponent(token)}/acknowledge`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          proposalId: data.proposal.id,
          proposalVersion: data.proposal.version,
          proposalHash: data.proposal.integrityHash,
          confirmedReviewed: true,
          acknowledgmentText: ACK_STATEMENT,
          ...(clientNote.trim() ? { clientNote: clientNote.trim() } : {}),
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        setAckError(body.error ?? 'Could not record acknowledgment.');
        return;
      }
      setAckResult(body.acknowledgment as ScopeAcknowledgment);
    } catch {
      setAckError('Could not save your confirmation. Check your internet and try again.');
    } finally {
      setSubmitting(false);
    }
  }

  const proposal = data?.proposal;
  const cur = proposal?.currency ?? '₹';

  return (
    <>
      <header className="br-band px-5 pt-5 pb-10">
        <div className="mx-auto max-w-[760px]">
          <p className="serif text-[24px] font-semibold text-white">
            Brief<span className="font-medium italic opacity-75">Ready</span>
          </p>
          {data && proposal && (
            <>
              <h1 className="serif mt-5 text-[32px] leading-tight font-semibold text-white">
                {data.projectTitle} — Proposal v{proposal.version}
              </h1>
              <p className="mt-2 text-[14px] text-white/80">
                Review deliverables, exclusions, constraints, and total before acknowledging scope.
              </p>
            </>
          )}
        </div>
      </header>

      <main className="mx-auto -mt-6 max-w-[760px] px-5 pb-16">
        {loading ? (
          <p role="status" className="br-sheet p-6 text-[16px]">
            Loading proposal…
          </p>
        ) : error || !data || !proposal ? (
          <p role="alert" className="br-sheet p-6 text-[16px]">
            {error ?? 'Proposal unavailable.'}
          </p>
        ) : (
          <div className="br-sheet space-y-6 p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] pb-4 text-[13px]">
              <div>
                <p className="font-semibold">
                  Version v{proposal.version} · Status:{' '}
                  <span className="text-[var(--g)]">
                    {ackResult ? 'ACKNOWLEDGED' : proposal.status}
                  </span>
                </p>
                <p className="text-[12px] text-[var(--mute)]">
                  Issued {new Date(proposal.issuedAt ?? proposal.createdAt).toLocaleString()}
                  {proposal.freelancerName ? ` · From ${proposal.freelancerName}` : ''}
                  {proposal.clientName ? ` · For ${proposal.clientName}` : ''}
                </p>
              </div>
              <span className="border border-[var(--line)] px-2.5 py-1 font-mono text-[11px]">
                {data.hashVerified ? 'SHA-256 verified' : 'Hash mismatch'} ·{' '}
                {proposal.integrityHash.slice(0, 12)}
              </span>
            </div>

            {(['now', 'assumption', 'excluded'] as const).map((group) => {
              const items = proposal.items.filter((i) => i.group === group);
              const title =
                group === 'now'
                  ? 'Included Scope & Deliverables'
                  : group === 'assumption'
                    ? 'Priced on an Assumption (Please Verify)'
                    : 'Explicit Exclusions (Not in This Quote)';
              return (
                <section key={group}>
                  <h2 className="serif border-b border-[var(--line)] pb-1 text-[22px] font-semibold">
                    {title}
                  </h2>
                  {items.length === 0 ? (
                    <p className="py-2 text-[13px] text-[var(--mute)]">None.</p>
                  ) : (
                    <ul className="divide-y divide-[var(--line)]">
                      {items.map((item) => (
                        <li key={item.key} className="flex flex-wrap justify-between gap-3 py-3">
                          <div className="max-w-[500px]">
                            <p className="text-[15px] font-semibold">{item.title}</p>
                            {item.quote && (
                              <p className="serif text-[15px] text-[#4d5a55] italic">
                                Your note: “{item.quote}”
                              </p>
                            )}
                            {item.note && (
                              <p className="mt-0.5 text-[12.5px] text-[var(--mute)]">{item.note}</p>
                            )}
                          </div>
                          {group !== 'excluded' && (
                            <p className="text-[15px] font-semibold tabular-nums">
                              {item.amountMinorUnits !== null
                                ? formatAmount(item.amountMinorUnits / 100, cur)
                                : 'Unpriced'}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              );
            })}

            {proposal.terms.length > 0 && (
              <section>
                <h2 className="serif border-b border-[var(--line)] pb-1 text-[22px] font-semibold">
                  Timeline, Responsibilities & Terms
                </h2>
                <ul className="mt-2 space-y-1.5 text-[14px]">
                  {proposal.terms.map((t, i) => (
                    <li key={`${t.decisionKey}-${i}`}>
                      <strong>{t.label}:</strong> {t.value}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {proposal.acceptanceCriteria.length > 0 && (
              <section>
                <h2 className="serif border-b border-[var(--line)] pb-1 text-[22px] font-semibold">
                  Acceptance Criteria Checklist
                </h2>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-[14px]">
                  {proposal.acceptanceCriteria.map((c, idx) => (
                    <li key={idx}>{c}</li>
                  ))}
                </ul>
              </section>
            )}

            {proposal.pendingClarifications.length > 0 && (
              <p className="border-l-2 border-[var(--ink)] bg-[var(--g4)] px-3 py-2 text-[13px]">
                <strong>Preliminary items still to confirm:</strong>{' '}
                {proposal.pendingClarifications.join(', ')}.
              </p>
            )}

            <div className="border-t-2 border-[var(--ink)] pt-4">
              <div className="flex justify-between text-[20px] font-semibold">
                <span>Total Quoted</span>
                <span className="tabular-nums">
                  {formatAmount(proposal.totalMinorUnits / 100, cur)}
                </span>
              </div>
              {proposal.budgetWarning && (
                <p className="mt-2 border-l-2 border-[#b3261e] bg-[#fdf1f0] px-3 py-2 text-[13px]">
                  {proposal.budgetWarning}
                </p>
              )}
            </div>

            {ackResult ? (
              <div
                role="status"
                className="border border-[var(--g)] bg-[var(--g4)] p-4 text-[14px]"
              >
                <p className="font-semibold text-[var(--g)]">
                  ✓ Scope Acknowledged (Proposal v{ackResult.proposalVersion})
                </p>
                <p className="mt-1 text-[13px]">{ackResult.acknowledgmentText}</p>
                <p className="mt-1 font-mono text-[11.5px] text-[var(--mute)]">
                  Recorded {new Date(ackResult.acknowledgedAt).toLocaleString()} · Hash{' '}
                  {ackResult.proposalHash.slice(0, 16)}
                </p>
              </div>
            ) : proposal.status === 'SUPERSEDED' || proposal.status === 'WITHDRAWN' ? (
              <p role="alert" className="border-l-2 border-[var(--ink)] bg-[var(--g4)] p-4 text-[14px]">
                This proposal version is {proposal.status.toLowerCase()} and can no longer be acknowledged.
              </p>
            ) : (
              <div className="space-y-4 border border-[var(--line)] bg-[var(--g4)]/40 p-4">
                <p className="text-[12.5px] text-[var(--mute)]">
                  Note: This is a scope review and acknowledgment record (not a legally verified e-signature).
                </p>
                <label className="flex items-start gap-2.5 text-[14px] font-medium">
                  <input
                    type="checkbox"
                    checked={confirmedReviewed}
                    onChange={(e) => setConfirmedReviewed(e.target.checked)}
                    className="mt-1 h-4 w-4 accent-[var(--g)]"
                  />
                  <span>{ACK_STATEMENT}</span>
                </label>
                <label className="block text-[13px]">
                  <span className="text-[var(--mute)]">Optional note for the freelancer</span>
                  <input
                    type="text"
                    maxLength={400}
                    value={clientNote}
                    onChange={(e) => setClientNote(e.target.value)}
                    placeholder="Any final note before kickoff..."
                    className="br-input mt-1 w-full"
                  />
                </label>
                {ackError && (
                  <p role="alert" className="text-[13px] font-semibold text-[#b3261e]">
                    {ackError}
                  </p>
                )}
                <button
                  type="button"
                  disabled={!confirmedReviewed || submitting || !data.hashVerified}
                  onClick={submitAcknowledgment}
                  className="br-btn w-full justify-center"
                >
                  {submitting ? 'Recording acknowledgment…' : 'Acknowledge Proposal Scope'}
                </button>
              </div>
            )}
          </div>
        )}
      </main>
    </>
  );
}
