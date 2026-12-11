'use client';

import { useMemo, useState } from 'react';
import {
  MAX_LINK_QUESTIONS,
  answerLinkUrl,
  buildAnswerPayload,
  linkInviteText,
  whatsappShareUrl,
} from '@/lib/answer-link';
import { getCurrentIdToken } from '@/lib/firebase/client';
import type {
  ClarificationQuestion,
  ClientResponse,
  QuestionLanguage,
  ShareSession,
  SmartQuestion,
} from '@/lib/types';

type AnswerLinkPanelProps = {
  questions: SmartQuestion[];
  language: QuestionLanguage;
  projectTitle: string;
  freelancerName?: string;
  connectedProjectId?: string | null;
  connectedQuestions?: ClarificationQuestion[];
  shareSessions?: ShareSession[];
  clientResponses?: ClientResponse[];
  onRefreshSync?: () => Promise<void>;
};

export function AnswerLinkPanel({
  questions,
  language,
  projectTitle,
  freelancerName,
  connectedProjectId,
  connectedQuestions = [],
  shareSessions = [],
  clientResponses = [],
  onRefreshSync,
}: AnswerLinkPanelProps) {
  const [count, setCount] = useState(Math.min(3, Math.max(1, questions.length)));
  const [status, setStatus] = useState('');
  const [expiryHours, setExpiryHours] = useState(72);
  const [createdShareUrl, setCreatedShareUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const max = Math.min(MAX_LINK_QUESTIONS, questions.length);
  const shown = Math.min(count, Math.max(1, max));

  const { url, invite } = useMemo(() => {
    if (questions.length === 0 || typeof window === 'undefined') return { url: '', invite: '' };
    const sorted = [...questions].sort((a, b) => a.priority - b.priority).slice(0, shown);
    const payload = buildAnswerPayload(sorted, {
      language,
      projectTitle,
      ...(freelancerName ? { freelancerName } : {}),
    });
    const link = answerLinkUrl(window.location.origin, payload);
    return { url: link, invite: linkInviteText(link, language, sorted.length) };
  }, [questions, shown, language, projectTitle, freelancerName]);

  const clarificationSessions = shareSessions.filter((s) => s.scope === 'CLARIFICATION');
  const openQuestions = connectedQuestions.filter(
    (q) => q.status === 'OPEN' || q.status === 'NEEDS_FOLLOW_UP',
  );
  const answeredQuestions = connectedQuestions.filter(
    (q) => q.status === 'ANSWERED' || q.status === 'RESOLVED',
  );

  async function copy(text: string, done: string) {
    try {
      await navigator.clipboard.writeText(text);
      setStatus(done);
    } catch {
      setStatus('Copy failed. Please try again.');
    }
  }

  async function createSecureShareLink() {
    if (!connectedProjectId) return;
    const token = await getCurrentIdToken();
    if (!token) {
      setStatus('Please sign in first.');
      return;
    }
    setBusy(true);
    setStatus('');
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(connectedProjectId)}/share`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          scope: 'CLARIFICATION',
          expiresInHours: expiryHours,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatus(data.error ?? 'Could not create share link.');
        return;
      }
      const fullUrl =
        typeof window !== 'undefined'
          ? `${window.location.origin}${data.sharePath}`
          : data.sharePath;
      setCreatedShareUrl(fullUrl);
      if (onRefreshSync) await onRefreshSync();
      setStatus('Secure clarification link created. Client answers will sync automatically.');
    } catch {
      setStatus('Could not create the link. Check your internet and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function revokeSession(sessionId: string) {
    if (!connectedProjectId) return;
    const token = await getCurrentIdToken();
    if (!token) return;
    setBusy(true);
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(connectedProjectId)}/share/${encodeURIComponent(sessionId)}/revoke`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (res.ok) {
        if (onRefreshSync) await onRefreshSync();
        setStatus('Share link revoked immediately.');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="br-sheet space-y-5 p-6" aria-labelledby="answer-link-heading">
      <div>
        <h2 id="answer-link-heading" className="serif text-[26px] font-semibold">
          {connectedProjectId ? 'Interactive Client Clarification Link (Auto-Sync)' : 'Send the questions as a link'}
        </h2>
        <p className="mt-1 max-w-[66ch] text-[13px] text-[var(--mute)]">
          {connectedProjectId
            ? 'Share a scoped, expiring link. When the client answers on another device, responses automatically reconcile into a new revision without copy-pasting.'
            : 'The client opens it on their phone, taps or types answers, and sends them back on WhatsApp. Nothing is stored: the questions travel inside the link.'}
        </p>
      </div>

      {connectedProjectId && (
        <div className="space-y-4 border border-[var(--line)] bg-[var(--g4)]/40 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-3 text-[12.5px]">
              <span>
                <strong>{connectedQuestions.length}</strong> tracked
              </span>
              <span>
                <strong>{answeredQuestions.length}</strong> resolved
              </span>
              <span>
                <strong>{openQuestions.length}</strong> pending
              </span>
              <span>
                <strong>{clientResponses.length}</strong> responses received
              </span>
            </div>
            {onRefreshSync && (
              <button
                type="button"
                onClick={() => onRefreshSync()}
                className="br-btn-ghost px-3 py-1 text-[12px]"
              >
                Check for new answers
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[13px]">
            <label htmlFor="share-expiry" className="font-semibold">
              Link expires in
            </label>
            <select
              id="share-expiry"
              value={expiryHours}
              onChange={(e) => setExpiryHours(Number(e.target.value))}
              className="br-input py-1 text-[13px]"
            >
              <option value={24}>24 hours</option>
              <option value={72}>3 days</option>
              <option value={168}>7 days</option>
            </select>
            <button
              type="button"
              disabled={busy || openQuestions.length === 0}
              onClick={createSecureShareLink}
              className="br-btn px-4 py-1.5 text-[13px]"
            >
              {busy ? 'Creating…' : 'Create secure client link'}
            </button>
          </div>

          {createdShareUrl && (
            <div className="space-y-2 border border-[var(--g)] bg-white p-3 text-[13px]">
              <p className="font-semibold text-[var(--g)]">Secure client link ready (copy or share):</p>
              <p className="break-all font-mono text-[12px]">{createdShareUrl}</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => copy(createdShareUrl, 'Secure client link copied.')}
                  className="br-btn-ghost px-3 py-1 text-[12px]"
                >
                  Copy link
                </button>
                <a
                  href={whatsappShareUrl(linkInviteText(createdShareUrl, language, openQuestions.length))}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="br-btn px-3 py-1 text-[12px]"
                >
                  Share on WhatsApp
                </a>
                <a
                  href={createdShareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="br-btn-ghost px-3 py-1 text-[12px]"
                >
                  Open client view
                </a>
              </div>
            </div>
          )}

          {clarificationSessions.length > 0 && (
            <div className="space-y-2">
              <p className="text-[12px] font-semibold tracking-wider text-[var(--mute)] uppercase">
                Share Sessions
              </p>
              <ul className="space-y-1.5 text-[12.5px]">
                {clarificationSessions.map((sess) => (
                  <li
                    key={sess.id}
                    className="flex flex-wrap items-center justify-between gap-2 border border-[var(--line)] bg-white px-3 py-2"
                  >
                    <span>
                      <strong>{sess.status}</strong> · {sess.questionIds.length} question(s) · expires{' '}
                      {new Date(sess.expiresAt).toLocaleDateString()}
                    </span>
                    {(sess.status === 'ACTIVE' || sess.status === 'PARTIAL') && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => revokeSession(sess.id)}
                        className="border border-[var(--line)] px-2 py-0.5 text-[11.5px] hover:bg-[var(--g4)]"
                      >
                        Revoke link
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {clientResponses.length > 0 && (
            <div className="space-y-2">
              <p className="text-[12px] font-semibold tracking-wider text-[var(--mute)] uppercase">
                Synced Client Responses
              </p>
              <ul className="space-y-1.5 text-[12.5px]">
                {clientResponses.slice(-6).map((resp) => (
                  <li key={resp.id} className="border border-[var(--line)] bg-white px-3 py-2">
                    <span className="font-semibold">[{resp.status}]</span>{' '}
                    {resp.normalizedText ?? String(resp.value)}
                    {resp.reconciliationNote && (
                      <span className="block text-[11.5px] text-[var(--mute)]">
                        {resp.reconciliationNote}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {questions.length > 0 && (
        <div className="space-y-3 border-t border-[var(--line)] pt-4">
          <p className="text-[12px] font-semibold tracking-wider text-[var(--mute)] uppercase">
            {connectedProjectId ? 'Offline / WhatsApp Stateless Fallback Link' : 'Stateless WhatsApp Link'}
          </p>
          <div className="flex flex-wrap items-center gap-3 text-[14px]">
            <label htmlFor="link-count" className="font-semibold">
              Questions in the link
            </label>
            <select
              id="link-count"
              value={shown}
              onChange={(e) => setCount(Number(e.target.value))}
              className="br-input"
            >
              {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  First {n}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap gap-2">
            <a
              href={whatsappShareUrl(invite)}
              target="_blank"
              rel="noopener noreferrer"
              className="br-btn"
            >
              Share on WhatsApp
            </a>
            <button
              type="button"
              onClick={() => copy(invite, 'Message with the link copied.')}
              className="br-btn-ghost"
            >
              Copy message with link
            </button>
            <a href={url} target="_blank" rel="noopener noreferrer" className="br-btn-ghost">
              Preview what the client sees
            </a>
          </div>
        </div>
      )}

      <p role="status" aria-live="polite" className="min-h-5 text-[13px] text-[var(--g)]">
        {status}
      </p>
    </section>
  );
}
