'use client';

import { useEffect, useState } from 'react';
import { questionsToClientMessage, questionsToText } from '@/lib/export';
import type { Question, QuestionLanguage, SmartQuestion } from '@/lib/types';

type QuestionListProps = {
  questions: Array<Question | SmartQuestion>;
  language?: QuestionLanguage;
  onLanguageChange?: (lang: QuestionLanguage) => void;
};

function isSmartQuestion(q: Question | SmartQuestion): q is SmartQuestion {
  return 'questionType' in q;
}

export function QuestionList({
  questions,
  language = 'en',
  onLanguageChange,
}: QuestionListProps) {
  const [editableQuestions, setEditableQuestions] = useState<Array<Question | SmartQuestion>>(questions);
  const [messageMode, setMessageMode] = useState<'concise' | 'detailed'>('concise');
  const [copyStatus, setCopyStatus] = useState('');

  useEffect(() => {
    setEditableQuestions(questions);
  }, [questions]);

  async function copyFormattedMessage() {
    if (editableQuestions.length === 0) {
      setCopyStatus('No questions to copy');
      return;
    }

    const smartOnly = editableQuestions.filter(isSmartQuestion);
    const formatted =
      smartOnly.length === editableQuestions.length
        ? questionsToClientMessage(smartOnly, { mode: messageMode, language })
        : questionsToText(editableQuestions);

    try {
      await navigator.clipboard.writeText(formatted);
      setCopyStatus(`Copied ${messageMode} client message`);
    } catch {
      setCopyStatus('Copy failed — please copy manually');
    }
  }

  async function copySingle(text: string, idx: number) {
    try {
      await navigator.clipboard.writeText(text);
      setCopyStatus(`Copied question ${idx + 1}`);
    } catch {
      setCopyStatus('Copy failed — please copy manually');
    }
  }

  function handleUpdateText(id: string, text: string) {
    setEditableQuestions((prev) => prev.map((q) => (q.id === id ? { ...q, text } : q)));
  }

  function handleRemove(id: string) {
    setEditableQuestions((prev) => prev.filter((q) => q.id !== id));
  }

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Clarification Questions ({editableQuestions.length})
          </h2>
          <p className="mt-0.5 text-xs text-slate-700">
            Dependency-ranked, non-accusatory questions. Resolved questions vanish automatically.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onLanguageChange && (
            <div>
              <label htmlFor="question-language-select" className="sr-only">
                Question language
              </label>
              <select
                id="question-language-select"
                value={language}
                onChange={(e) => onLanguageChange(e.target.value as QuestionLanguage)}
                className="min-h-9 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-900"
              >
                <option value="en">English</option>
                <option value="hinglish">Hinglish</option>
              </select>
            </div>
          )}

          <div>
            <label htmlFor="question-format-select" className="sr-only">
              Copy format
            </label>
            <select
              id="question-format-select"
              value={messageMode}
              onChange={(e) => setMessageMode(e.target.value as 'concise' | 'detailed')}
              className="min-h-9 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-900"
            >
              <option value="concise">Concise WhatsApp / Email</option>
              <option value="detailed">Detailed (with rationale)</option>
            </select>
          </div>

          <button
            type="button"
            onClick={copyFormattedMessage}
            className="min-h-9 rounded bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
          >
            Copy all questions
          </button>
        </div>
      </div>

      <div role="status" aria-live="polite" className="mt-2 min-h-5 text-xs font-medium text-emerald-900">
        {copyStatus}
      </div>

      {editableQuestions.length === 0 ? (
        <p className="mt-2 rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950">
          All applicable key decisions are confirmed — no follow-up questions needed.
        </p>
      ) : (
        <ol className="mt-2 space-y-2.5">
          {editableQuestions.map((q, idx) => {
            const inputId = `question-input-${q.id}`;
            const smart = isSmartQuestion(q) ? q : null;
            return (
              <li key={q.id} className="rounded border border-slate-200 bg-slate-50 p-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <label htmlFor={inputId} className="text-xs font-semibold text-slate-800 sm:w-6">
                    {idx + 1}.
                  </label>
                  <input
                    id={inputId}
                    type="text"
                    value={q.text}
                    onChange={(e) => handleUpdateText(q.id, e.target.value)}
                    className="min-h-10 w-full flex-1 rounded border border-slate-300 bg-white px-3 py-1.5 text-base text-slate-900 sm:text-sm"
                  />
                  <div className="flex shrink-0 gap-1.5">
                    <button
                      type="button"
                      onClick={() => copySingle(q.text, idx)}
                      aria-label={`Copy question ${idx + 1}`}
                      className="min-h-9 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100"
                    >
                      Copy
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemove(q.id)}
                      aria-label={`Remove question ${idx + 1}`}
                      className="min-h-9 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100"
                    >
                      Remove
                    </button>
                  </div>
                </div>

                {smart && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 pl-0 text-[11px] text-slate-700 sm:pl-8">
                    <span className="rounded bg-slate-200 px-1.5 py-0.5 font-mono font-semibold text-slate-900">
                      {smart.questionType.replace(/_/g, ' ')}
                    </span>
                    <span>{smart.priorityReason}</span>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
