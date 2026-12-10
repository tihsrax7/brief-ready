'use client';

import { useMemo, useState } from 'react';
import {
  MAX_LINK_QUESTIONS,
  answerLinkUrl,
  buildAnswerPayload,
  linkInviteText,
  whatsappShareUrl,
} from '@/lib/answer-link';
import type { QuestionLanguage, SmartQuestion } from '@/lib/types';

type AnswerLinkPanelProps = {
  questions: SmartQuestion[];
  language: QuestionLanguage;
  projectTitle: string;
  freelancerName?: string;
};

export function AnswerLinkPanel({ questions, language, projectTitle, freelancerName }: AnswerLinkPanelProps) {
  const [count, setCount] = useState(Math.min(3, questions.length));
  const [status, setStatus] = useState('');
  const max = Math.min(MAX_LINK_QUESTIONS, questions.length);
  const shown = Math.min(count, max);

  const { url, invite } = useMemo(() => {
    if (questions.length === 0 || typeof window === 'undefined') return { url: '', invite: '' };
    const sorted = [...questions].sort((a, b) => a.priority - b.priority).slice(0, shown);
    const payload = buildAnswerPayload(sorted, { language, projectTitle, ...(freelancerName ? { freelancerName } : {}) });
    const link = answerLinkUrl(window.location.origin, payload);
    return { url: link, invite: linkInviteText(link, language, sorted.length) };
  }, [questions, shown, language, projectTitle, freelancerName]);

  if (questions.length === 0) return null;

  async function copy(text: string, done: string) {
    try {
      await navigator.clipboard.writeText(text);
      setStatus(done);
    } catch {
      setStatus('Copy failed. Please try again.');
    }
  }

  return (
    <section className="br-sheet p-6" aria-labelledby="answer-link-heading">
      <h2 id="answer-link-heading" className="serif text-[26px] font-semibold">
        Send the questions as a link
      </h2>
      <p className="mt-1 max-w-[66ch] text-[13px] text-[var(--mute)]">
        The client opens it on their phone, taps or types answers, and sends them back on WhatsApp.
        Nothing is stored: the questions travel inside the link. Paste their reply in the box below
        and the brief updates.
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-3 text-[14px]">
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

      <div className="mt-4 flex flex-wrap gap-2">
        <a href={whatsappShareUrl(invite)} target="_blank" rel="noopener noreferrer" className="br-btn">
          Share on WhatsApp
        </a>
        <button type="button" onClick={() => copy(invite, 'Message with the link copied.')} className="br-btn-ghost">
          Copy message with link
        </button>
        <a href={url} target="_blank" rel="noopener noreferrer" className="br-btn-ghost">
          Preview what the client sees
        </a>
      </div>
      <p role="status" aria-live="polite" className="mt-2 min-h-5 text-[13px] text-[var(--g)]">
        {status}
      </p>
    </section>
  );
}
