'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  decodeAnswerPayload,
  formatClientAnswers,
  whatsappShareUrl,
  type AnswerLinkPayload,
  type ClientAnswer,
} from '@/lib/answer-link';
import type {
  ClarificationQuestion,
  ClientAnswerValue,
  CreativeKit,
  DecisionKey,
  QuestionLanguage,
} from '@/lib/types';
import { CreativeSection, type PendingImage } from '@/components/answer/CreativeSection';
import { EMPTY_KIT, isKitEmpty } from '@/lib/creative';

const TEXT = {
  en: {
    intro: (who: string | undefined, project?: string) => {
      const what = project ? `your ${project.charAt(0).toLowerCase()}${project.slice(1)}` : 'your project';
      return who ? `Hi! ${who} has a few quick questions about ${what}.` : `Hi! A few quick questions about ${what}`;
    },
    skip: (who: string | undefined) =>
      `Your answers help ${who ?? 'the person or team working on it'} build exactly what you have in mind, at the right price. It takes about 2 minutes, and you can skip anything you are not sure about.`,
    progress: (done: number, total: number) => `${done} of ${total} answered`,
    sending: 'Sending pictures…',
    orWrite: 'Or write your own answer',
    write: 'Your answer',
    preview: 'What will be sent',
    nothing: 'Answer at least one question, or tell us about your brand, and then you can send.',
    whatsapp: 'Send on WhatsApp',
    copy: 'Copy answers',
    copied: 'Copied. Now paste it in your chat with the person who sent you this link.',
    privacy: 'Your answers are not saved anywhere. They only go where you send them.',
    connectedPrivacy:
      'When you press Send, your answers go straight to the person who sent you this link. No copy-paste needed.',
    broken: 'This link looks incomplete. Please ask the person who sent it to send it again.',
    saveProgress: 'Save for later',
    submitAnswers: 'Send my answers',
    submitting: 'Submitting…',
    notDecided: 'Not decided yet',
  },
  hinglish: {
    intro: (who: string | undefined, project?: string) => {
      const what = project ? `aapke ${project.charAt(0).toLowerCase()}${project.slice(1)}` : 'aapke project';
      return who ? `Namaste! ${who} ko ${what} ke baare mein kuch chhote sawaal poochhne hain.` : `Namaste! ${what.charAt(0).toUpperCase()}${what.slice(1)} ke baare mein kuch chhote sawaal`;
    },
    skip: (who: string | undefined) =>
      `Aapke jawab se ${who ?? 'aapka kaam karne wale'} wahi bana paayenge jo aap soch rahe hain, sahi price pe. Bas 2 minute lagenge. Jo pata nahi, chhod dijiye.`,
    progress: (done: number, total: number) => `${total} mein se ${done} ho gaye`,
    sending: 'Photos bhej rahe hain…',
    orWrite: 'Ya apna jawab likhiye',
    write: 'Aapka jawab',
    preview: 'Ye bheja jayega',
    nothing: 'Bhejne ke liye kam se kam ek jawab dijiye, ya brand ke baare mein bataiye.',
    whatsapp: 'WhatsApp pe bhejiye',
    copy: 'Jawab copy kariye',
    copied: 'Copy ho gaya. Ab jisne ye link bheja, unki chat mein paste kar dijiye.',
    privacy: 'Aapke jawab kahin save nahi hote. Sirf wahi jaate hain jahan aap bhejte hain.',
    connectedPrivacy:
      'Send dabate hi aapke jawab seedhe link bhejne wale tak pahunch jayenge. Copy-paste ki zarurat nahi.',
    broken: 'Ye link poora nahi lag raha. Jisne bheja, unse dobara bhejne ko kahiye.',
    saveProgress: 'Baad ke liye save karein',
    submitAnswers: 'Jawab bhejiye',
    submitting: 'Bhej rahe hain…',
    notDecided: 'Abhi decide nahi hua',
  },
} as const;

/** Short topic above each question, in the client's words (not the internal decision names). */
const TOPIC: Record<'en' | 'hinglish', Record<DecisionKey, string>> = {
  en: {
    purpose: 'Goal',
    pages: 'Pages',
    features: 'What people can do on it',
    content_owner: 'Text and photos',
    deadline: 'Date',
    budget: 'Budget',
    hosting_domain: 'Web address and hosting',
    done_criteria: 'When it is finished',
  },
  hinglish: {
    purpose: 'Goal',
    pages: 'Pages',
    features: 'Site pe log kya karenge',
    content_owner: 'Text aur photos',
    deadline: 'Date',
    budget: 'Budget',
    hosting_domain: 'Website address aur hosting',
    done_criteria: 'Kaam kab poora maana jaye',
  },
};

type ConnectedPortalData = {
  session: { id: string; status: string; expiresAt: string };
  projectTitle: string;
  language: QuestionLanguage;
  freelancerName?: string;
  questions: ClarificationQuestion[];
  pastWork?: string[];
  priorResponses: Array<{
    questionId: string;
    value: string | string[] | number | boolean;
    structuredValue?: ClientAnswerValue;
    status: string;
  }>;
};

function makeSubmissionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `sub_${crypto.randomUUID()}`;
  }
  return `sub_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function isQuestionVisible(
  q: ClarificationQuestion,
  answersById: Record<string, ClientAnswerValue>,
): boolean {
  if (!q.dependsOn || q.dependsOn.length === 0) return true;
  return q.dependsOn.every((dep) => {
    const parentVal = answersById[dep.parentQuestionId];
    if (!parentVal || parentVal.undecided) return false;
    const raw = parentVal.choice ?? parentVal.yesNo ?? parentVal.text;
    if (dep.equals !== undefined) return raw === dep.equals;
    if (dep.inValues && dep.inValues.length > 0) {
      return typeof raw === 'string' && dep.inValues.includes(raw);
    }
    return false;
  });
}

function hasAnswerValue(val: ClientAnswerValue | undefined): boolean {
  if (!val) return false;
  if (val.undecided) return true;
  if (val.choice?.trim()) return true;
  if (val.choices && val.choices.length > 0) return true;
  if (val.text?.trim()) return true;
  if (val.date?.trim()) return true;
  if (val.yesNo !== undefined) return true;
  if (val.amount !== undefined && Number.isFinite(val.amount)) return true;
  return false;
}

function toSubmissionValue(
  q: ClarificationQuestion,
  val: ClientAnswerValue,
): string | string[] | number | boolean {
  if (val.undecided || val.budgetMode === 'UNDECIDED') return 'Not decided yet';
  if (q.type === 'MULTIPLE_CHOICE') return val.choices ?? (val.text ? [val.text] : []);
  if (q.type === 'YES_NO' && val.yesNo !== undefined) return val.yesNo;
  if (q.type === 'CURRENCY' && val.amount !== undefined) return val.amount;
  if (q.type === 'DATE') return val.date ?? val.text ?? '';
  return val.choice ?? val.text ?? '';
}

export default function AnswerPage() {
  const [mode, setMode] = useState<'loading' | 'hash' | 'connected' | 'error'>('loading');
  const [token, setToken] = useState<string | null>(null);
  const [connectedData, setConnectedData] = useState<ConnectedPortalData | null>(null);
  const [connectedError, setConnectedError] = useState<string>('');
  const [portalAnswers, setPortalAnswers] = useState<Record<string, ClientAnswerValue>>({});
  const [submissionId, setSubmissionId] = useState<string>(() => makeSubmissionId());
  const [submitting, setSubmitting] = useState(false);
  const [submitBanner, setSubmitBanner] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    null,
  );

  // Legacy stateless hash payload state
  const [payload, setPayload] = useState<AnswerLinkPayload | null>(null);
  const [answers, setAnswers] = useState<ClientAnswer[]>([]);
  const [status, setStatus] = useState('');
  const [kit, setKit] = useState<CreativeKit>(EMPTY_KIT);
  const [pendingImages, setPendingImages] = useState<PendingImage[]>([]);
  const [uploadedIds, setUploadedIds] = useState<string[]>([]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tParam = params.get('t')?.trim() ?? '';
    if (tParam) {
      setToken(tParam);
      fetch(`/api/share/${encodeURIComponent(tParam)}`, { cache: 'no-store' })
        .then(async (res) => {
          const data = await res.json();
          if (!res.ok) {
            setConnectedError(data.error ?? TEXT.en.broken);
            setMode('error');
            return;
          }
          const loaded = data as ConnectedPortalData;
          setConnectedData(loaded);
          const initial: Record<string, ClientAnswerValue> = {};
          for (const prior of loaded.priorResponses ?? []) {
            if (prior.structuredValue) {
              initial[prior.questionId] = prior.structuredValue;
            } else if (Array.isArray(prior.value)) {
              initial[prior.questionId] = { choices: prior.value };
            } else if (typeof prior.value === 'boolean') {
              initial[prior.questionId] = { yesNo: prior.value };
            } else if (typeof prior.value === 'number') {
              initial[prior.questionId] = { amount: prior.value };
            } else {
              initial[prior.questionId] = { text: String(prior.value) };
            }
          }
          setPortalAnswers(initial);
          setMode('connected');
        })
        .catch(() => {
          setConnectedError('Could not load this clarification link. Please try again.');
          setMode('error');
        });
      return;
    }

    const readHash = () => {
      const p = decodeAnswerPayload(window.location.hash);
      setPayload(p);
      setAnswers(p ? p.q.map(() => ({})) : []);
      setMode(p ? 'hash' : 'error');
      if (!p) setConnectedError(TEXT.en.broken);
    };
    readHash();
    window.addEventListener('hashchange', readHash);
    return () => window.removeEventListener('hashchange', readHash);
  }, []);

  const lang = connectedData?.language === 'hinglish' || payload?.l === 'hinglish' ? 'hinglish' : 'en';
  const t = TEXT[lang];
  const reply = useMemo(
    () => (payload ? formatClientAnswers(payload, answers, isKitEmpty(kit) ? undefined : kit) : ''),
    [payload, answers, kit],
  );
  const hashAnswered = payload
    ? payload.q.filter((_, i) => answers[i]?.choice || answers[i]?.text?.trim()).length +
      (kit.brand?.trim() ? 1 : 0) +
      (isKitEmpty({ ...kit, brand: undefined }) ? 0 : 1)
    : 0;
  const hashTotal = payload ? payload.q.length + 2 : 0;

  const visibleConnectedQuestions = useMemo(() => {
    if (!connectedData) return [];
    return connectedData.questions.filter((q) => isQuestionVisible(q, portalAnswers));
  }, [connectedData, portalAnswers]);

  const answeredCount = useMemo(
    () => visibleConnectedQuestions.filter((q) => hasAnswerValue(portalAnswers[q.id])).length,
    [visibleConnectedQuestions, portalAnswers],
  );

  function setAnswer(i: number, patch: ClientAnswer) {
    setAnswers((prev) => prev.map((a, j) => (j === i ? { ...a, ...patch } : a)));
  }

  function updatePortalAnswer(questionId: string, patch: Partial<ClientAnswerValue>) {
    setSubmitBanner(null);
    setSubmissionId(makeSubmissionId());
    setPortalAnswers((prev) => ({
      ...prev,
      [questionId]: {
        ...(prev[questionId] ?? {}),
        ...patch,
      },
    }));
  }

  async function submitConnected(markComplete: boolean) {
    if (!token || !connectedData) return;
    const readyAnswers = visibleConnectedQuestions
      .filter((q) => hasAnswerValue(portalAnswers[q.id]))
      .map((q) => {
        const structured = portalAnswers[q.id]!;
        return {
          questionId: q.id,
          value: toSubmissionValue(q, structured),
          structuredValue: structured,
        };
      });

    const toUpload = pendingImages.filter((img) => !uploadedIds.includes(img.id));
    if (readyAnswers.length === 0 && isKitEmpty(kit) && toUpload.length === 0) {
      setSubmitBanner({ kind: 'err', text: t.nothing });
      return;
    }

    setSubmitting(true);
    setSubmitBanner(null);
    try {
      // Pictures go first, one at a time, so a slow phone network can retry just the failed one.
      for (const img of toUpload) {
        setSubmitBanner({ kind: 'ok', text: t.sending });
        const up = await fetch(`/api/share/${encodeURIComponent(token)}/image`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ kind: img.kind, dataUrl: img.dataUrl }),
        });
        if (!up.ok) {
          const err = await up.json().catch(() => ({}));
          setSubmitBanner({ kind: 'err', text: err.error ?? 'Could not send a picture. Please try again.' });
          return;
        }
        setUploadedIds((ids) => [...ids, img.id]);
      }
      setSubmitBanner(null);
      if (readyAnswers.length === 0 && isKitEmpty(kit)) {
        setSubmitBanner({
          kind: 'ok',
          text: lang === 'hinglish' ? 'Shukriya! Aapki photos pahunch gayi.' : 'Thank you! Your pictures are on their way.',
        });
        return;
      }
      const res = await fetch(`/api/share/${encodeURIComponent(token)}/respond`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          submissionId,
          answers: readyAnswers,
          markComplete,
          ...(isKitEmpty(kit) ? {} : { creative: kit }),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSubmitBanner({ kind: 'err', text: data.error ?? 'Could not send your answers. Please try again.' });
        return;
      }
      setSubmitBanner({
        kind: 'ok',
        text:
          lang === 'hinglish'
            ? 'Shukriya! Aapke jawab pahunch gaye.'
            : 'Thank you! Your answers are on their way.',
      });
    } catch {
      setSubmitBanner({
        kind: 'err',
        text: 'Could not send your answers. Check your internet and try again. Your answers are still here.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(reply);
      setStatus(t.copied);
    } catch {
      setStatus('');
    }
  }

  const headerWho = connectedData?.freelancerName || payload?.f || undefined;
  const headerProject = connectedData?.projectTitle || payload?.p;

  return (
    <>
      <header className="br-band px-5 pt-5 pb-10">
        <div className="mx-auto max-w-[680px]">
          <p className="serif text-[24px] font-semibold text-white">
            Brief<span className="font-medium italic opacity-75">Ready</span>
          </p>
          {(mode === 'connected' || mode === 'hash') && (
            <>
              <h1 className="serif mt-5 text-[30px] leading-tight font-semibold text-white">
                {t.intro(headerWho, headerProject)}
              </h1>
              <p className="mt-2 text-[14px] text-white/80">{t.skip(headerWho)}</p>
            </>
          )}
        </div>
      </header>

      <main className="mx-auto -mt-6 max-w-[680px] px-5 pb-16">
        {mode === 'loading' && (
          <p role="status" className="br-sheet p-6 text-[16px]">
            Loading your questions…
          </p>
        )}

        {mode === 'error' && (
          <p role="alert" className="br-sheet p-6 text-[16px]">
            {connectedError || TEXT.en.broken}
          </p>
        )}

        {mode === 'connected' && connectedData && (
          <div className="br-sheet space-y-6 p-5 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
              <div>
                <p className="text-[12px] tracking-[0.12em] text-[var(--mute)] uppercase">
                  Progress · {answeredCount} of {visibleConnectedQuestions.length} answered
                </p>
                <div className="mt-2 h-2 w-48 bg-[var(--g4)]">
                  <div
                    className="h-2 bg-[var(--g)] transition-all"
                    style={{
                      width: `${visibleConnectedQuestions.length > 0 ? Math.round((answeredCount / visibleConnectedQuestions.length) * 100) : 0}%`,
                    }}
                  />
                </div>
              </div>
              <span className="border border-[var(--line)] px-2.5 py-1 text-[12px] text-[var(--mute)]">
                {visibleConnectedQuestions.length - answeredCount} left
              </span>
            </div>

            <ol className="space-y-8">
              {visibleConnectedQuestions.map((q, i) => {
                const val = portalAnswers[q.id] ?? {};
                const primaryKey = q.decisionKeys[0] ?? 'features';
                return (
                  <li key={q.id} className="border-b border-[var(--line)] pb-6 last:border-b-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[12px] tracking-[0.1em] text-[var(--mute)] uppercase">
                        {i + 1} · {TOPIC[lang][primaryKey]}
                      </p>
                      <button
                        type="button"
                        aria-pressed={Boolean(val.undecided)}
                        onClick={() =>
                          updatePortalAnswer(q.id, {
                            undecided: !val.undecided,
                            ...(val.undecided ? {} : { choice: undefined, choices: undefined, text: undefined, amount: undefined, date: undefined }),
                          })
                        }
                        className={`border px-2.5 py-1 text-[12px] ${
                          val.undecided
                            ? 'border-[var(--ink)] bg-[var(--g4)] font-semibold'
                            : 'border-[var(--line)] text-[var(--mute)]'
                        }`}
                      >
                        {t.notDecided}
                      </button>
                    </div>

                    <p className="mt-1.5 text-[17px] leading-snug font-semibold">{q.text}</p>
                    {/* The reasons are written in English, so a Hinglish page leaves them out. */}
                    {q.whyItMatters && lang !== 'hinglish' && (
                      <p className="mt-1 text-[12.5px] text-[var(--mute)]">
                        Why this matters: {q.whyItMatters}
                      </p>
                    )}

                    {!val.undecided && (
                      <div className="mt-3 space-y-3">
                        {q.type === 'SINGLE_CHOICE' && q.options && (
                          <div
                            role="group"
                            aria-label={`Choices for question ${i + 1}`}
                            className="flex flex-col gap-2"
                          >
                            {q.options.map((opt) => {
                              const on = val.choice === opt.value;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  aria-pressed={on}
                                  onClick={() =>
                                    updatePortalAnswer(q.id, {
                                      choice: on ? undefined : opt.value,
                                      undecided: false,
                                    })
                                  }
                                  className={`min-h-12 border px-4 py-2 text-left text-[15px] ${
                                    on
                                      ? 'border-[var(--g)] bg-[var(--g4)] font-semibold text-[var(--g)]'
                                      : 'border-[var(--line)] bg-white'
                                  }`}
                                >
                                  <span aria-hidden="true" className="mr-2">
                                    {on ? '●' : '○'}
                                  </span>
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {q.type === 'MULTIPLE_CHOICE' && q.options && (
                          <div
                            role="group"
                            aria-label={`Multiple choices for question ${i + 1}`}
                            className="flex flex-col gap-2"
                          >
                            {q.options.map((opt) => {
                              const current = val.choices ?? [];
                              const on = current.includes(opt.value);
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  aria-pressed={on}
                                  onClick={() =>
                                    updatePortalAnswer(q.id, {
                                      choices: on
                                        ? current.filter((c) => c !== opt.value)
                                        : [...current, opt.value],
                                      undecided: false,
                                    })
                                  }
                                  className={`min-h-12 border px-4 py-2 text-left text-[15px] ${
                                    on
                                      ? 'border-[var(--g)] bg-[var(--g4)] font-semibold text-[var(--g)]'
                                      : 'border-[var(--line)] bg-white'
                                  }`}
                                >
                                  <span aria-hidden="true" className="mr-2">
                                    {on ? '☑' : '☐'}
                                  </span>
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {q.type === 'CURRENCY' && (
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                            <select
                              aria-label="Budget type"
                              value={val.budgetMode ?? 'MAX'}
                              onChange={(e) =>
                                updatePortalAnswer(q.id, {
                                  budgetMode: e.target.value as ClientAnswerValue['budgetMode'],
                                  undecided: e.target.value === 'UNDECIDED',
                                })
                              }
                              className="br-input"
                            >
                              <option value="FIXED">{q.language === 'hinglish' ? 'Ek fixed amount' : 'One fixed amount'}</option>
                              <option value="MAX">{q.language === 'hinglish' ? 'Isse zyada nahi (max)' : 'Up to (maximum)'}</option>
                              <option value="RANGE">{q.language === 'hinglish' ? 'Budget range (kam se zyada)' : 'Budget range'}</option>
                              <option value="UNDECIDED">{q.language === 'hinglish' ? 'Abhi decide nahi hua' : 'Not decided yet'}</option>
                            </select>
                            <div className="flex gap-2">
                              <select
                                aria-label="Currency"
                                value={val.currency ?? '₹'}
                                onChange={(e) =>
                                  updatePortalAnswer(q.id, { currency: e.target.value })
                                }
                                className="br-input w-20"
                              >
                                <option value="₹">₹</option>
                                <option value="$">$</option>
                                <option value="€">€</option>
                                <option value="£">£</option>
                              </select>
                              <input
                                type="number"
                                min={0}
                                inputMode="numeric"
                                placeholder={val.budgetMode === 'RANGE' ? 'Min' : q.language === 'hinglish' ? 'Amount (jaise 25000)' : 'Amount'}
                                value={val.amount ?? ''}
                                onChange={(e) =>
                                  updatePortalAnswer(q.id, {
                                    amount: e.target.value ? Number(e.target.value) : undefined,
                                    currency: val.currency ?? '₹',
                                    budgetMode: val.budgetMode ?? 'MAX',
                                  })
                                }
                                className="br-input w-full"
                              />
                            </div>
                            {val.budgetMode === 'RANGE' && (
                              <input
                                type="number"
                                min={0}
                                inputMode="numeric"
                                placeholder="Max"
                                value={val.rangeMax ?? ''}
                                onChange={(e) =>
                                  updatePortalAnswer(q.id, {
                                    rangeMax: e.target.value ? Number(e.target.value) : undefined,
                                  })
                                }
                                className="br-input w-full"
                              />
                            )}
                          </div>
                        )}

                        {q.type === 'DATE' && (
                          <input
                            type="date"
                            aria-label={`Target date for question ${i + 1}`}
                            value={val.date ?? ''}
                            onChange={(e) =>
                              updatePortalAnswer(q.id, { date: e.target.value, undecided: false })
                            }
                            className="br-input w-full sm:w-64"
                          />
                        )}

                        {q.type === 'TEXT' && q.options && (
                          <div className="flex flex-wrap gap-2">
                            {q.options.map((opt) => {
                              const on = val.choice === opt.value;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  aria-pressed={on}
                                  onClick={() =>
                                    updatePortalAnswer(q.id, {
                                      choice: on ? undefined : opt.value,
                                    })
                                  }
                                  className={`border px-3 py-1.5 text-[14px] ${
                                    on
                                      ? 'border-[var(--g)] bg-[var(--g4)] font-semibold text-[var(--g)]'
                                      : 'border-[var(--line)] bg-white'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        <label className="block text-[13px] text-[var(--mute)]">
                          {q.options ? t.orWrite : t.write}
                          <textarea
                            rows={2}
                            maxLength={800}
                            value={val.text ?? ''}
                            onChange={(e) =>
                              updatePortalAnswer(q.id, { text: e.target.value, undecided: false })
                            }
                            className="br-input mt-1 w-full"
                          />
                        </label>
                      </div>
                    )}
                  </li>
                );
              })}
              <CreativeSection
                language={lang}
                kit={kit}
                onChange={(next) => {
                  setKit(next);
                  setSubmitBanner(null);
                  setSubmissionId(makeSubmissionId());
                }}
                pastWork={connectedData.pastWork ?? []}
                cloud
                images={pendingImages}
                onImagesChange={setPendingImages}
                startNumber={visibleConnectedQuestions.length + 1}
              />
            </ol>

            {submitBanner && (
              <p
                role={submitBanner.kind === 'err' ? 'alert' : 'status'}
                className={`border-l-2 px-4 py-3 text-[14px] font-medium ${
                  submitBanner.kind === 'ok'
                    ? 'border-[var(--g)] bg-[var(--g4)] text-[var(--g)]'
                    : 'border-[var(--ink)] bg-[var(--g4)] text-[var(--ink)]'
                }`}
              >
                {submitBanner.text}
              </p>
            )}

            <div className="flex flex-col gap-2 border-t border-[var(--ink)] pt-4 sm:flex-row">
              <button
                type="button"
                disabled={submitting}
                onClick={() => submitConnected(false)}
                className="br-btn-ghost justify-center"
              >
                {t.saveProgress}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => submitConnected(true)}
                className="br-btn flex-1 justify-center"
              >
                {submitting ? t.submitting : t.submitAnswers}
              </button>
            </div>
            <p className="text-[12px] text-[var(--mute)]">{t.connectedPrivacy}</p>
          </div>
        )}

        {mode === 'hash' && payload && (
          <div className="br-sheet p-5 sm:p-7">
            <div className="mb-6 border-b border-[var(--line)] pb-4">
              <p className="text-[12px] tracking-[0.12em] text-[var(--mute)] uppercase">
                {t.progress(hashAnswered, hashTotal)}
              </p>
              <div className="mt-2 h-2 w-full max-w-64 bg-[var(--g4)]" aria-hidden="true">
                <div
                  className="h-2 bg-[var(--g)] transition-all"
                  style={{ width: `${hashTotal > 0 ? Math.round((hashAnswered / hashTotal) * 100) : 0}%` }}
                />
              </div>
            </div>
            <ol className="space-y-7">
              {payload.q.map((q, i) => {
                const a = answers[i] ?? {};
                return (
                  <li key={i}>
                    <p className="text-[12px] tracking-[0.1em] text-[var(--mute)] uppercase">
                      {i + 1} · {TOPIC[lang][q.d]}
                    </p>
                    <p className="mt-1 text-[17px] leading-snug font-semibold">{q.t}</p>
                    {q.o && q.o.length > 0 && (
                      <div
                        role="group"
                        aria-label={`Choices for question ${i + 1}`}
                        className="mt-3 flex flex-col gap-2"
                      >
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
              <CreativeSection
                language={lang}
                kit={kit}
                onChange={setKit}
                pastWork={payload.w ?? []}
                cloud={false}
                images={[]}
                onImagesChange={() => undefined}
                startNumber={payload.q.length + 1}
              />
            </ol>

            <div className="mt-8 border-t border-[var(--ink)] pt-4">
              <p className="text-[13px] font-semibold">{t.preview}</p>
              {reply ? (
                <pre className="mt-2 bg-[var(--g4)] p-3 text-[14px] whitespace-pre-wrap">
                  {reply}
                </pre>
              ) : (
                <p className="mt-2 text-[14px] text-[var(--mute)]">{t.nothing}</p>
              )}
              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                {reply ? (
                  <a
                    href={whatsappShareUrl(reply)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="br-btn justify-center"
                  >
                    {t.whatsapp}
                  </a>
                ) : (
                  <span aria-disabled="true" className="br-btn justify-center opacity-50">
                    {t.whatsapp}
                  </span>
                )}
                <button
                  type="button"
                  onClick={copy}
                  disabled={!reply}
                  className="br-btn-ghost justify-center"
                >
                  {t.copy}
                </button>
              </div>
              <p
                role="status"
                aria-live="polite"
                className="mt-2 min-h-5 text-[13px] text-[var(--g)]"
              >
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
