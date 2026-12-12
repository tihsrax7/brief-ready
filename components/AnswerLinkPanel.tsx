'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  MAX_LINK_QUESTIONS,
  answerLinkUrl,
  buildAnswerPayload,
  linkInviteText,
  whatsappShareUrl,
} from '@/lib/answer-link';
import { getCurrentIdToken } from '@/lib/firebase/client';
import { MAX_PAST_WORK, cleanLink, withoutInspoQuestions } from '@/lib/creative';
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
  /** Links to the freelancer's own past websites, offered to the client to pick from. */
  pastWork?: string[];
  onPastWorkChange?: (links: string[]) => void;
};

const PAST_WORK_KEY = 'briefready:pastWork';

function PastWorkEditor({ links, onChange }: { links: string[]; onChange: (links: string[]) => void }) {
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');

  function add() {
    const link = cleanLink(draft);
    if (!link) {
      setError('Please paste a full website link, like https://mysite.com');
      return;
    }
    const next = [...links.filter((l) => l !== link), link].slice(0, MAX_PAST_WORK);
    onChange(next);
    try {
      window.localStorage.setItem(PAST_WORK_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors.
    }
    setDraft('');
    setError('');
  }

  function remove(link: string) {
    const next = links.filter((l) => l !== link);
    onChange(next);
    try {
      window.localStorage.setItem(PAST_WORK_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors.
    }
  }

  return (
    <details className="border-t border-[var(--line)] pt-4" open={links.length > 0}>
      <summary className="cursor-pointer text-[14px] font-semibold">
        Your past work (optional) · {links.length} added
      </summary>
      <p className="mt-1 text-[13px] text-[var(--mute)]">
        Add links to websites you made before. The client can tap the ones they like. They stay here
        for your next clients too.
      </p>
      {links.length > 0 && (
        <ul className="mt-2 space-y-1 text-[13.5px]">
          {links.map((l) => (
            <li key={l} className="flex items-center justify-between gap-3 border-b border-[var(--line)] py-1">
              <span className="break-all">{l}</span>
              <button type="button" onClick={() => remove(l)} className="text-[12.5px] text-[var(--g)] underline">
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      {links.length < MAX_PAST_WORK && (
        <div className="mt-2 flex flex-wrap gap-2">
          <label htmlFor="past-work-input" className="sr-only">
            Link to a website you made
          </label>
          <input
            id="past-work-input"
            type="url"
            inputMode="url"
            placeholder="https://a-site-you-made.com"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                add();
              }
            }}
            className="br-input min-w-[260px] flex-1"
          />
          <button type="button" onClick={add} className="br-btn-ghost px-4 py-2">
            Add link
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-1 text-[12.5px] text-[var(--ink)]">
          {error}
        </p>
      )}
    </details>
  );
}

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
  pastWork = [],
  onPastWorkChange,
}: AnswerLinkPanelProps) {
  const linkQuestions = useMemo(() => withoutInspoQuestions(questions), [questions]);

  // Bring in the past-work links saved in this browser the first time a brief has none.
  useEffect(() => {
    if (pastWork.length > 0 || !onPastWorkChange) return;
    try {
      const saved = JSON.parse(window.localStorage.getItem(PAST_WORK_KEY) ?? '[]');
      if (Array.isArray(saved) && saved.length > 0) onPastWorkChange(saved.filter((x) => typeof x === 'string'));
    } catch {
      // Ignore storage errors.
    }
    // Only on first show.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [count, setCount] = useState(Math.min(3, Math.max(1, withoutInspoQuestions(questions).length)));
  const [status, setStatus] = useState('');
  const [expiryHours, setExpiryHours] = useState(72);
  const [createdShareUrl, setCreatedShareUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const max = Math.min(MAX_LINK_QUESTIONS, linkQuestions.length);
  const shown = max === 0 ? 0 : Math.min(count, max);

  const { url, invite } = useMemo(() => {
    if (typeof window === 'undefined') return { url: '', invite: '' };
    const sorted = [...linkQuestions].sort((a, b) => a.priority - b.priority).slice(0, shown);
    const payload = buildAnswerPayload(sorted, {
      language,
      projectTitle,
      pastWork,
      ...(freelancerName ? { freelancerName } : {}),
    });
    const link = answerLinkUrl(window.location.origin, payload);
    return { url: link, invite: linkInviteText(link, language, sorted.length) };
  }, [linkQuestions, shown, language, projectTitle, freelancerName, pastWork]);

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
        setStatus(data.error ?? 'Could not make the link. Please try again.');
        return;
      }
      const fullUrl =
        typeof window !== 'undefined'
          ? `${window.location.origin}${data.sharePath}`
          : data.sharePath;
      setCreatedShareUrl(fullUrl);
      if (onRefreshSync) await onRefreshSync();
      setStatus('Link ready. When the client answers, their answers show up here by themselves.');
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
        setStatus('Link switched off. It no longer opens.');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="br-sheet space-y-5 p-6" aria-labelledby="answer-link-heading">
      <div>
        <h2 id="answer-link-heading" className="serif text-[26px] font-semibold">
          {connectedProjectId ? 'Send your client a link (answers come back here by themselves)' : 'Send the questions as a link'}
        </h2>
        <p className="mt-1 max-w-[66ch] text-[13px] text-[var(--mute)]">
          {connectedProjectId
            ? 'Your client opens it on their phone, answers, adds pictures of their brand and examples they like, and taps Send. Everything shows up here.'
            : 'Your client opens it on their phone, taps or types their answers, tells you about their brand and the look they like, and sends it all back to you on WhatsApp.'}
        </p>
      </div>

      {connectedProjectId && (
        <div className="space-y-4 border border-[var(--line)] bg-[var(--g4)]/40 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-3 text-[12.5px]">
              <span>
                <strong>{connectedQuestions.length}</strong> asked
              </span>
              <span>
                <strong>{answeredQuestions.length}</strong> answered
              </span>
              <span>
                <strong>{openQuestions.length}</strong> waiting
              </span>
              <span>
                <strong>{clientResponses.length}</strong> answers received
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
              Link works for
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
              {busy ? 'Making link…' : 'Make a link for the client'}
            </button>
          </div>

          {createdShareUrl && (
            <div className="space-y-2 border border-[var(--g)] bg-white p-3 text-[13px]">
              <p className="font-semibold text-[var(--g)]">Your link is ready. Copy it or share it:</p>
              <p className="break-all font-mono text-[12px]">{createdShareUrl}</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => copy(createdShareUrl, 'Link copied.')}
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
                  See what the client sees
                </a>
              </div>
            </div>
          )}

          {clarificationSessions.length > 0 && (
            <div className="space-y-2">
              <p className="text-[12px] font-semibold tracking-wider text-[var(--mute)] uppercase">
                Links you sent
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
                        Switch off link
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
                Answers from the client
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

      {(
        <div className="space-y-3 border-t border-[var(--line)] pt-4">
          <p className="text-[12px] font-semibold tracking-wider text-[var(--mute)] uppercase">
            {connectedProjectId ? 'Or a simple link (answers come back on WhatsApp)' : 'Link for WhatsApp'}
          </p>
          {max > 0 && <div className="flex flex-wrap items-center gap-3 text-[14px]">
            <label htmlFor="link-count" className="font-semibold">
              How many questions to send
            </label>
            <select
              id="link-count"
              value={shown}
              onChange={(e) => setCount(Number(e.target.value))}
              className="br-input"
            >
              {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  Top {n}
                </option>
              ))}
            </select>
            <span className="text-[12.5px] text-[var(--mute)]">+ brand question and “Drop your inspos”</span>
          </div>}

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
              See what the client sees
            </a>
          </div>
        </div>
      )}

      {onPastWorkChange && <PastWorkEditor links={pastWork} onChange={onPastWorkChange} />}

      <p role="status" aria-live="polite" className="min-h-5 text-[13px] text-[var(--g)]">
        {status}
      </p>
    </section>
  );
}
