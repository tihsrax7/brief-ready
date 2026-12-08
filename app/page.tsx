'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { AmbiguityPanel } from '@/components/AmbiguityPanel';
import { BriefEditor } from '@/components/BriefEditor';
import { ClarityScore } from '@/components/ClarityScore';
import { HistoryPanel } from '@/components/HistoryPanel';
import { QuestionList } from '@/components/QuestionList';
import { RequestPane } from '@/components/RequestPane';
import { ReviewList } from '@/components/ReviewList';
import { RiskPanel } from '@/components/RiskPanel';
import { ReadinessBadge, SeverityBadge } from '@/components/StatusBadge';
import { TrustInspector } from '@/components/TrustInspector';
import { buildProfessionalBrief } from '@/lib/brief';
import {
  BAKERY_SAMPLE_TEXT,
  BAKERY_SAVED_EXAMPLE,
  BAKERY_SAVED_REQUIREMENTS,
  BAKERY_SAVED_TRACE,
  DEMO_EXAMPLES,
} from '@/lib/saved-example';
import { PROJECT_TEMPLATES } from '@/lib/templates';
import type {
  AnalysisTrace,
  EvidenceSpan,
  Item,
  ProjectCategory,
  ProjectWorkspaceState,
  QuestionLanguage,
  Requirement,
  Status,
} from '@/lib/types';
import {
  applyClientReplyToWorkspace,
  createWorkspaceFromInitialReview,
  resolveConflictInWorkspace,
  selectAmbiguityProposalInWorkspace,
  setProjectCategoryInWorkspace,
  setQuestionLanguageInWorkspace,
  setWorkspaceBaseline,
  updateRequirementStatusInWorkspace,
} from '@/lib/workspace';

type WorkspaceTab =
  | 'overview'
  | 'review'
  | 'risks'
  | 'ambiguity'
  | 'questions'
  | 'brief'
  | 'history'
  | 'inspector';

const WORKSPACE_TABS: ReadonlyArray<{ id: WorkspaceTab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'review', label: 'Review' },
  { id: 'risks', label: 'Risks' },
  { id: 'ambiguity', label: 'Ambiguity' },
  { id: 'questions', label: 'Questions' },
  { id: 'brief', label: 'Brief' },
  { id: 'history', label: 'History' },
  { id: 'inspector', label: 'Inspector' },
];

export default function HomePage() {
  const [requestInput, setRequestInput] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<ProjectCategory | 'auto'>('auto');
  const [replyInput, setReplyInput] = useState('');
  const [maskPiiBeforeSend, setMaskPiiBeforeSend] = useState(true);
  const [workspace, setWorkspace] = useState<ProjectWorkspaceState | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('overview');
  const [isSavedExample, setIsSavedExample] = useState(false);
  const [modelName, setModelName] = useState('claude-3-5-haiku-latest');
  const [isLoading, setIsLoading] = useState(false);
  const [isCheckingReply, setIsCheckingReply] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [replyErrorMsg, setReplyErrorMsg] = useState<string | null>(null);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [selectedQuote, setSelectedQuote] = useState<string | null>(null);
  const [selectedSpan, setSelectedSpan] = useState<EvidenceSpan | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');

  const proBrief = useMemo(() => {
    if (!workspace) return null;
    return buildProfessionalBrief({
      requirements: workspace.requirements,
      decisions: workspace.decisions,
      projectCategory: workspace.projectCategory,
      readiness: workspace.readiness,
      risks: workspace.risks,
      ambiguities: workspace.ambiguities,
      scopeChanges: workspace.scopeChanges,
      questions: workspace.questions,
    });
  }, [workspace]);

  async function handleAnalyze(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setReplyErrorMsg(null);

    const trimmed = requestInput.trim();
    if (!trimmed) {
      setErrorMsg('Please paste a client request before analyzing.');
      return;
    }
    if (requestInput.length > 4000) {
      setErrorMsg('Request exceeds the 4000-character limit.');
      return;
    }

    setIsLoading(true);
    setSelectedItemId(null);
    setSelectedQuote(null);
    setSelectedSpan(null);
    setIsSavedExample(false);
    setReplyInput('');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 16_000);

    try {
      const response = await fetch('/api/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          request: requestInput,
          mask: maskPiiBeforeSend,
          messageId: 'msg-1',
        }),
        signal: controller.signal,
      });

      const headerModel = response.headers.get('X-BriefReady-Model');
      if (headerModel) setModelName(headerModel);

      const data = await response.json();
      if (!response.ok) {
        setErrorMsg(data.error ?? 'Could not analyze this request.');
        return;
      }

      const requirements = (data.requirements ?? []) as Requirement[];
      const trace = data.trace as AnalysisTrace;
      const nextWorkspace = createWorkspaceFromInitialReview({
        requestText: requestInput,
        requirements,
        trace,
        ...(selectedCategory !== 'auto' ? { projectCategory: selectedCategory } : {}),
        messageId: 'msg-1',
      });

      setWorkspace(nextWorkspace);
      setActiveTab('overview');
      setLiveAnnouncement(
        `Analysis complete. ${nextWorkspace.readiness.clarityScore.confirmed} of 8 decisions confirmed. Readiness: ${nextWorkspace.readiness.state}.`,
      );
    } catch {
      if (requestInput.trim() === BAKERY_SAMPLE_TEXT) {
        loadSavedDemo();
      } else {
        setErrorMsg('Network error while checking the request. Please try again.');
      }
    } finally {
      clearTimeout(timer);
      setIsLoading(false);
    }
  }

  function loadSavedDemo() {
    setRequestInput(BAKERY_SAMPLE_TEXT);
    const nextWorkspace = createWorkspaceFromInitialReview({
      requestText: BAKERY_SAMPLE_TEXT,
      requirements: BAKERY_SAVED_REQUIREMENTS,
      trace: BAKERY_SAVED_TRACE,
      projectCategory: 'website',
      messageId: 'msg-1',
    });
    setWorkspace(nextWorkspace);
    setIsSavedExample(true);
    setErrorMsg(null);
    setReplyErrorMsg(null);
    setSelectedItemId(null);
    setSelectedQuote(null);
    setSelectedSpan(null);
    setActiveTab('overview');
    setLiveAnnouncement(
      `Loaded saved bakery example. ${BAKERY_SAVED_EXAMPLE.clarity.confirmed} of 8 confirmed.`,
    );
  }

  async function handleApplyReply(e: FormEvent) {
    e.preventDefault();
    if (!workspace) return;
    setReplyErrorMsg(null);

    const trimmed = replyInput.trim();
    if (!trimmed) {
      setReplyErrorMsg('Please paste a client reply before updating.');
      return;
    }
    if (replyInput.length > 4000) {
      setReplyErrorMsg('Client reply exceeds the 4000-character limit.');
      return;
    }

    setIsCheckingReply(true);
    const nextMsgId = `msg-${workspace.messages.length + 1}`;

    try {
      const response = await fetch('/api/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          request: replyInput,
          mask: maskPiiBeforeSend,
          messageId: nextMsgId,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setReplyErrorMsg(data.error ?? 'Could not verify the client reply.');
        return;
      }

      const nextWorkspace = applyClientReplyToWorkspace({
        state: workspace,
        replyText: replyInput,
        replyRequirements: (data.requirements ?? []) as Requirement[],
        replyTrace: data.trace as AnalysisTrace,
        replyMessageId: nextMsgId,
      });

      setWorkspace(nextWorkspace);
      setReplyInput('');
      setLiveAnnouncement(
        `Reply reconciled into v${nextWorkspace.revisions.length}. Clarity is ${nextWorkspace.readiness.clarityScore.confirmed} of 8. Readiness: ${nextWorkspace.readiness.state}.`,
      );
    } catch {
      setReplyErrorMsg('Network error while checking client reply.');
    } finally {
      setIsCheckingReply(false);
    }
  }

  function handleSelectQuote(item: Item, req?: Requirement) {
    setSelectedItemId(item.id);
    if (item.status !== 'MISSING' && (req?.evidence[0] || item.quote)) {
      setSelectedSpan(req?.evidence[0] ?? null);
      setSelectedQuote(req?.evidence[0]?.quote ?? item.quote);
      setLiveAnnouncement(`Highlighted quote: ${req?.evidence[0]?.quote ?? item.quote}`);
    } else {
      setSelectedSpan(null);
      setSelectedQuote(null);
      setLiveAnnouncement(`No source quote for missing item: ${item.label}`);
    }
  }

  function handleStatusChange(itemId: string, nextStatus: Status) {
    if (!workspace) return;
    const next = updateRequirementStatusInWorkspace(workspace, itemId, nextStatus);
    setWorkspace(next);
    setLiveAnnouncement(
      `Updated status to ${nextStatus}. Clarity is ${next.readiness.clarityScore.confirmed} of 8.`,
    );
  }

  function handleResolveConflict(
    conflictId: string,
    choice: 'KEEP_PREVIOUS' | 'ACCEPT_NEW' | 'MARK_UNRESOLVED',
  ) {
    if (!workspace) return;
    const next = resolveConflictInWorkspace(workspace, conflictId, choice);
    setWorkspace(next);
    setLiveAnnouncement(`Conflict updated (${choice}).`);
  }

  function getTabCount(tab: WorkspaceTab): string | null {
    if (!workspace) return null;
    switch (tab) {
      case 'risks':
        return String(workspace.risks.length);
      case 'ambiguity':
        return String(workspace.ambiguities.length);
      case 'questions':
        return String(workspace.questions.length);
      case 'history':
        return `v${workspace.revisions.length}`;
      default:
        return null;
    }
  }

  return (
    <>
      <a
        href="#main-content"
        className="visually-hidden fixed top-2 left-2 z-50 rounded bg-slate-900 px-3 py-2 text-sm font-medium text-white"
      >
        Skip to main content
      </a>

      <header className="no-print border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex flex-wrap items-baseline gap-3">
            <h1 className="text-lg font-bold tracking-tight text-slate-950">BriefReady</h1>
            <span className="text-xs text-slate-700">
              Evidence-grounded requirements firewall
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {workspace && (
              <>
                <span className="rounded border border-slate-300 bg-slate-50 px-2 py-1 font-medium text-slate-800">
                  {PROJECT_TEMPLATES[workspace.projectCategory].label}
                </span>
                <span className="rounded border border-slate-300 bg-slate-50 px-2 py-1 font-mono font-medium text-slate-800">
                  {isSavedExample ? 'SAVED DEMO' : workspace.trace.mode}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setWorkspace(null);
                    setIsSavedExample(false);
                    setErrorMsg(null);
                    setReplyErrorMsg(null);
                  }}
                  className="min-h-8 rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-900 hover:bg-slate-50"
                >
                  New request
                </button>
              </>
            )}
            <span className="text-slate-700">
              Model: <span className="font-mono font-medium">{modelName}</span> · AI drafts, code
              verifies
            </span>
          </div>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-7xl px-4 py-6 sm:px-6"
      >
        {!workspace ? (
          <div className="mx-auto max-w-4xl space-y-6">
            <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs">
              <h2 className="text-xl font-bold tracking-tight text-slate-950">
                Clarify the scope before you commit.
              </h2>
              <p className="mt-1 text-sm text-slate-700">
                Paste any vague client message. BriefReady verifies quotes against source clauses,
                flags exclusions, risks, and hidden ambiguities, and builds a brief where anything
                unconfirmed stays <strong>To be confirmed</strong>.
              </p>

              <form onSubmit={handleAnalyze} className="mt-4 space-y-3" noValidate>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <label htmlFor="request-input" className="text-sm font-semibold text-slate-900">
                    Client request
                  </label>
                  <span className="text-xs text-slate-700">
                    {requestInput.length} / 4000 characters
                  </span>
                </div>

                <textarea
                  id="request-input"
                  name="request"
                  rows={5}
                  maxLength={4000}
                  value={requestInput}
                  onChange={(e) => {
                    setRequestInput(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="Paste one client email, WhatsApp message, or DM here (English or Hinglish)..."
                  className="w-full rounded-md border border-slate-300 bg-white p-3 text-base text-slate-900 placeholder:text-slate-600 sm:text-sm"
                />

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-4">
                    <div className="flex items-center gap-2">
                      <input
                        id="mask-pii"
                        type="checkbox"
                        checked={maskPiiBeforeSend}
                        onChange={(e) => setMaskPiiBeforeSend(e.target.checked)}
                        className="h-5 w-5 rounded border-slate-400 accent-slate-900"
                      />
                      <label htmlFor="mask-pii" className="text-sm text-slate-800">
                        Mask phone numbers & emails
                      </label>
                    </div>

                    <div className="flex items-center gap-2">
                      <label htmlFor="project-type-select" className="text-xs font-semibold text-slate-800">
                        Project type:
                      </label>
                      <select
                        id="project-type-select"
                        value={selectedCategory}
                        onChange={(e) =>
                          setSelectedCategory(e.target.value as ProjectCategory | 'auto')
                        }
                        className="min-h-9 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-900"
                      >
                        <option value="auto">Auto-detect</option>
                        {Object.values(PROJECT_TEMPLATES).map((tpl) => (
                          <option key={tpl.category} value={tpl.category}>
                            {tpl.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={loadSavedDemo}
                      className="min-h-10 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
                    >
                      Saved example
                    </button>
                    <button
                      type="submit"
                      disabled={isLoading}
                      className="min-h-10 rounded-md bg-slate-900 px-5 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {isLoading ? 'Analyzing…' : 'Analyze request'}
                    </button>
                  </div>
                </div>
              </form>

              {isLoading && (
                <div
                  role="status"
                  className="mt-3 rounded border border-slate-200 bg-slate-50 p-3 text-sm text-slate-800"
                >
                  Running evidence verification, context checks, risk analysis, and brief builder…
                </div>
              )}

              {errorMsg && (
                <div
                  role="alert"
                  className="mt-3 rounded border border-rose-300 bg-rose-50 p-3 text-sm font-medium text-rose-950"
                >
                  {errorMsg}
                </div>
              )}
            </section>

            <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900">
                  Synthetic Demo Fixtures (Click to Load)
                </h2>
                <span className="text-xs text-slate-700">
                  Clearly labeled synthetic scenarios for testing & judging
                </span>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {DEMO_EXAMPLES.map((ex) => (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() => {
                      setRequestInput(ex.text);
                      setErrorMsg(null);
                    }}
                    className="rounded border border-slate-200 bg-slate-50 p-3 text-left hover:border-slate-400 hover:bg-white"
                  >
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                      {ex.badge}
                    </span>
                    <p className="mt-0.5 text-xs font-semibold text-slate-950">{ex.title}</p>
                    <p className="mt-1 text-xs text-slate-700">{ex.description}</p>
                  </button>
                ))}
              </div>
            </section>
          </div>
        ) : (
          <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
            <aside className="no-print w-full shrink-0 lg:w-52">
              <nav
                aria-label="Workspace views"
                className="flex flex-row gap-1 overflow-x-auto rounded-lg border border-slate-200 bg-white p-1.5 shadow-xs lg:flex-col"
              >
                {WORKSPACE_TABS.map((tab) => {
                  const isActive = activeTab === tab.id;
                  const count = getTabCount(tab.id);
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`flex min-h-9 shrink-0 items-center justify-between gap-2 rounded px-3 py-1.5 text-xs font-medium ${
                        isActive
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-800 hover:bg-slate-100'
                      }`}
                    >
                      <span>{tab.label}</span>
                      {count !== null && (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] tabular-nums ${
                            isActive
                              ? 'bg-slate-700 text-white'
                              : 'bg-slate-200 text-slate-900'
                          }`}
                        >
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>

              <div className="mt-3 rounded-lg border border-slate-200 bg-white p-3 text-xs shadow-xs">
                <label htmlFor="workspace-category" className="font-semibold text-slate-900">
                  Project template
                </label>
                <select
                  id="workspace-category"
                  value={workspace.projectCategory}
                  onChange={(e) =>
                    setWorkspace(
                      setProjectCategoryInWorkspace(
                        workspace,
                        e.target.value as ProjectCategory,
                      ),
                    )
                  }
                  className="mt-1.5 min-h-9 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-900"
                >
                  {Object.values(PROJECT_TEMPLATES).map((tpl) => (
                    <option key={tpl.category} value={tpl.category}>
                      {tpl.label}
                    </option>
                  ))}
                </select>
                <p className="mt-1.5 text-[11px] text-slate-700">{workspace.categoryReason}</p>
              </div>
            </aside>

            <div className="min-w-0 flex-1 space-y-5">
              {isSavedExample && (
                <div
                  role="status"
                  className="no-print rounded-lg border border-sky-300 bg-sky-50 p-3 text-xs font-semibold text-sky-950"
                >
                  Saved example — offline cached demo output (not a live AI run).
                </div>
              )}

              {workspace.trace.mode === 'RULES_ONLY' && !isSavedExample && (
                <div
                  role="status"
                  className="no-print rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs font-medium text-amber-950"
                >
                  Rules-only mode active
                  {workspace.trace.fallbackReason ? `: ${workspace.trace.fallbackReason}` : '.'}
                </div>
              )}

              <div aria-live="polite" className="sr-only">
                {liveAnnouncement}
              </div>

              {activeTab === 'overview' && (
                <div className="space-y-5">
                  <ClarityScore
                    clarity={workspace.readiness.clarityScore}
                    decisions={workspace.decisions}
                    applicability={workspace.applicability}
                    readiness={workspace.readiness}
                  />

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="text-sm font-semibold text-slate-900">
                          Critical Blockers ({workspace.readiness.blockers.length})
                        </h2>
                        <ReadinessBadge state={workspace.readiness.state} />
                      </div>
                      {workspace.readiness.blockers.length === 0 ? (
                        <p className="mt-2 text-xs text-emerald-900">
                          Zero unresolved blockers.
                        </p>
                      ) : (
                        <ul className="mt-2.5 space-y-2 text-xs">
                          {workspace.readiness.blockers.slice(0, 5).map((b) => (
                            <li key={b.id} className="rounded border border-slate-200 bg-slate-50 p-2.5">
                              <div className="flex items-center gap-2">
                                <SeverityBadge severity={b.severity} />
                                <span className="font-semibold text-slate-950">{b.title}</span>
                              </div>
                              <p className="mt-1 text-slate-700">{b.reason}</p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>

                    <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
                      <h2 className="text-sm font-semibold text-slate-900">Recommended Next Steps</h2>
                      <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs text-slate-800">
                        {workspace.readiness.nextActions.map((act, idx) => (
                          <li key={idx}>{act}</li>
                        ))}
                      </ul>
                      <div className="mt-4 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveTab('review')}
                          className="min-h-9 rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                        >
                          Inspect requirements & quotes
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab('questions')}
                          className="min-h-9 rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 hover:bg-slate-50"
                        >
                          Questions & client reply ({workspace.questions.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab('brief')}
                          className="min-h-9 rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 hover:bg-slate-50"
                        >
                          Open brief & export
                        </button>
                      </div>
                    </section>
                  </div>
                </div>
              )}

              {activeTab === 'review' && (
                <div className="space-y-4">
                  <ClarityScore
                    clarity={workspace.readiness.clarityScore}
                    decisions={workspace.decisions}
                    applicability={workspace.applicability}
                    readiness={workspace.readiness}
                  />
                  <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
                    <RequestPane
                      messages={workspace.messages}
                      vagueSpans={workspace.vague}
                      selectedQuote={selectedQuote}
                      selectedSpan={selectedSpan}
                    />
                    <ReviewList
                      items={workspace.review.items}
                      requirements={workspace.requirements}
                      conflicts={workspace.conflicts}
                      selectedItemId={selectedItemId}
                      onSelectQuote={handleSelectQuote}
                      onStatusChange={handleStatusChange}
                      onResolveConflict={handleResolveConflict}
                      liveAnnouncement={liveAnnouncement}
                    />
                  </div>
                </div>
              )}

              {activeTab === 'risks' && <RiskPanel risks={workspace.risks} />}

              {activeTab === 'ambiguity' && (
                <AmbiguityPanel
                  scenarios={workspace.ambiguities}
                  onSelectProposal={(scenarioId, altId) =>
                    setWorkspace(selectAmbiguityProposalInWorkspace(workspace, scenarioId, altId))
                  }
                />
              )}

              {activeTab === 'questions' && (
                <div className="space-y-5">
                  <QuestionList
                    questions={workspace.questions}
                    language={workspace.questionLanguage}
                    onLanguageChange={(lang: QuestionLanguage) =>
                      setWorkspace(setQuestionLanguageInWorkspace(workspace, lang))
                    }
                  />

                  <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
                    <h2 className="text-base font-semibold text-slate-900">Paste client reply</h2>
                    <p className="mt-1 text-xs text-slate-700">
                      Each reply creates a new revision (`v{workspace.revisions.length + 1}`),
                      verifies quotes against the reply text, preserves exclusions, and surfaces
                      conflicts or post-baseline scope changes.
                    </p>

                    <form onSubmit={handleApplyReply} className="mt-3 space-y-3" noValidate>
                      <label htmlFor="reply-input" className="sr-only">
                        Client reply message
                      </label>
                      <textarea
                        id="reply-input"
                        name="reply"
                        rows={3}
                        maxLength={4000}
                        value={replyInput}
                        onChange={(e) => {
                          setReplyInput(e.target.value);
                          if (replyErrorMsg) setReplyErrorMsg(null);
                        }}
                        placeholder="Paste the client’s follow-up reply here..."
                        className="w-full rounded-md border border-slate-300 bg-white p-3 text-base text-slate-900 placeholder:text-slate-600 sm:text-sm"
                      />

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs text-slate-700">
                          {workspace.baseline
                            ? `Scope baseline active (${workspace.baseline.revisionId}) — new features will be flagged for review.`
                            : 'Tip: Set a working scope baseline in History once core scope settles.'}
                        </span>
                        <button
                          type="submit"
                          disabled={isCheckingReply}
                          className="min-h-10 rounded-md bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {isCheckingReply ? 'Reconciling reply…' : 'Update brief from reply'}
                        </button>
                      </div>
                    </form>

                    {replyErrorMsg && (
                      <div
                        role="alert"
                        className="mt-3 rounded border border-rose-300 bg-rose-50 p-3 text-sm font-medium text-rose-950"
                      >
                        {replyErrorMsg}
                      </div>
                    )}
                  </section>
                </div>
              )}

              {activeTab === 'brief' && proBrief && (
                <BriefEditor generatedBrief={proBrief} workspace={workspace} />
              )}

              {activeTab === 'history' && (
                <HistoryPanel
                  messages={workspace.messages}
                  revisions={workspace.revisions}
                  baseline={workspace.baseline}
                  scopeChanges={workspace.scopeChanges}
                  onSetBaseline={() => {
                    const updated = setWorkspaceBaseline(workspace);
                    setWorkspace(updated);
                    setLiveAnnouncement('Working scope baseline set on current revision.');
                  }}
                />
              )}

              {activeTab === 'inspector' && (
                <TrustInspector
                  trace={workspace.trace}
                  requirements={workspace.requirements}
                  sourceText={workspace.messages[0]?.text ?? ''}
                />
              )}

              <div className="no-print rounded-lg border border-slate-300 bg-slate-100 px-4 py-2.5 text-center text-xs font-medium text-slate-900">
                Check before sending to your client. BriefReady never invents unverified scope.
              </div>
            </div>
          </div>
        )}
      </main>
    </>
  );
}
