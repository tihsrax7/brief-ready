'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  ANSWER_LABELS,
  decodeAnswerPayload,
  formatClientAnswers,
  whatsappShareUrl,
  type AnswerLinkPayload,
  type ClientAnswer,
} from '@/lib/answer-link';

const TEXT = {
  en: {
    intro: (who: string, project?: string) =>
      `${who} has a few quick questions${project ? ` about your ${project.charAt(0).toLowerCase()}${project.slice(1)}` : ''} before sending you a quote.`,
    someone: 'Your freelancer',
    orWrite: 'Or write your own answer',
    write: 'Your answer',
    preview: 'What will be sent',
    nothing: 'Answer at least one question to send.',
    whatsapp: 'Send on WhatsApp',
    copy: 'Copy answers',
    copied: 'Copied. Paste it in your chat with the freelancer.',
    privacy: 'Your answers are not saved anywhere. They only go where you send them.',
    broken: 'This link looks incomplete. Please ask your freelancer to send it again.',
    skip: 'You can skip any question.',
  },
  hinglish: {
    intro: (who: string, project?: string) =>
      `${who} ke kuch chhote sawaal hain, quote bhejne se pehle${project ? ` (${project})` : ''}.`,
    someone: 'Aapke freelancer',
    orWrite: 'Ya apna jawab likhiye',
    write: 'Aapka jawab',
    preview: 'Ye bheja jayega',
    nothing: 'Bhejne ke liye kam se kam ek sawaal ka jawab dijiye.',
    whatsapp: 'WhatsApp pe bhejiye',
    copy: 'Jawab copy kariye',
    copied: 'Copy ho gaya. Freelancer ki chat mein paste kar dijiye.',
    privacy: 'Aapke jawab kahin save nahi hote. Sirf wahi jaate hain jahan aap bhejte hain.',
    broken: 'Ye link poora nahi lag raha. Freelancer se dobara bhejne ko kahiye.',
    skip: 'Koi bhi sawaal chhod sakte hain.',
  },
} as const;

export default function AnswerPage() {
  const [payload, setPayload] = useState<AnswerLinkPayload | null>(null);
  const [ready, setReady] = useState(false);
  const [answers, setAnswers] = useState<ClientAnswer[]>([]);
  const [status, setStatus] = useState('');

  useEffect(() => {
    const read = () => {
      const p = decodeAnswerPayload(window.location.hash);
      setPayload(p);
      setAnswers(p ? p.q.map(() => ({})) : []);
      setReady(true);
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);

  const t = TEXT[payload?.l ?? 'en'];
  const reply = useMemo(() => (payload ? formatClientAnswers(payload, answers) : ''), [payload, answers]);

  function setAnswer(i: number, patch: ClientAnswer) {
    setAnswers((prev) => prev.map((a, j) => (j === i ? { ...a, ...patch } : a)));
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(reply);
      setStatus(t.copied);
    } catch {
      setStatus('');
    }
  }

  return (
    <>
      <header className="br-band px-5 pt-5 pb-10">
        <div className="mx-auto max-w-[680px]">
          <p className="serif text-[24px] font-semibold text-white">
            Brief<span className="font-medium italic opacity-75">Ready</span>
          </p>
          {payload && (
            <h1 className="serif mt-5 text-[30px] leading-tight font-semibold text-white">
              {t.intro(payload.f || t.someone, payload.p)}
            </h1>
          )}
          {payload && <p className="mt-2 text-[14px] text-white/80">{t.skip}</p>}
        </div>
      </header>

      <main className="mx-auto -mt-6 max-w-[680px] px-5 pb-16">
        {!ready ? null : !payload ? (
          <p role="alert" className="br-sheet p-6 text-[16px]">
            {TEXT.en.broken}
          </p>
        ) : (
          <div className="br-sheet p-5 sm:p-7">
            <ol className="space-y-7">
              {payload.q.map((q, i) => {
                const a = answers[i] ?? {};
                return (
                  <li key={i}>
                    <p className="text-[12px] tracking-[0.1em] text-[var(--mute)] uppercase">
                      {i + 1} · {ANSWER_LABELS[q.d]}
                    </p>
                    <p className="mt-1 text-[17px] leading-snug font-semibold">{q.t}</p>
                    {q.o && q.o.length > 0 && (
                      <div role="group" aria-label={`Choices for question ${i + 1}`} className="mt-3 flex flex-col gap-2">
                        {q.o.map((opt) => {
                          const on = a.choice === opt;
                          return (
                            <button
                              key={opt}
                              type="button"
                              aria-pressed={on}
                              onClick={() => setAnswer(i, { choice: on ? undefined : opt })}
                              className={`min-h-12 border px-4 py-2 text-left text-[16px] ${
                                on
                                  ? 'border-[var(--g)] bg-[var(--g4)] font-semibold text-[var(--g)]'
                                  : 'border-[var(--line)] bg-white'
                              }`}
                            >
                              <span aria-hidden="true" className="mr-2">
                                {on ? '●' : '○'}
                              </span>
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <label className="mt-3 block text-[13px] text-[var(--mute)]">
                      {q.o && q.o.length > 0 ? t.orWrite : t.write}
                      <textarea
                        rows={2}
                        maxLength={500}
                        value={a.text ?? ''}
                        onChange={(e) => setAnswer(i, { text: e.target.value })}
                        className="br-input mt-1 w-full"
                      />
                    </label>
                  </li>
                );
              })}
            </ol>

            <div className="mt-8 border-t border-[var(--ink)] pt-4">
              <p className="text-[13px] font-semibold">{t.preview}</p>
              {reply ? (
                <pre className="mt-2 bg-[var(--g4)] p-3 text-[14px] whitespace-pre-wrap">{reply}</pre>
              ) : (
                <p className="mt-2 text-[14px] text-[var(--mute)]">{t.nothing}</p>
              )}
              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                {reply ? (
                  <a href={whatsappShareUrl(reply)} target="_blank" rel="noopener noreferrer" className="br-btn justify-center">
                    {t.whatsapp}
                  </a>
                ) : (
                  <span aria-disabled="true" className="br-btn justify-center opacity-50">
                    {t.whatsapp}
                  </span>
                )}
                <button type="button" onClick={copy} disabled={!reply} className="br-btn-ghost justify-center">
                  {t.copy}
                </button>
              </div>
              <p role="status" aria-live="polite" className="mt-2 min-h-5 text-[13px] text-[var(--g)]">
                {status}
              </p>
              <p className="mt-2 text-[12px] text-[var(--mute)]">{t.privacy}</p>
            </div>
          </div>
        )}
      </main>
    </>
  );
}
