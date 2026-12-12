'use client';

import { SeriousRisksPanel } from '@/components/SeriousRisksPanel';
import { detectSeriousRisks } from '@/lib/rules/serious-risks';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { clearSession, loadSession, saveSession } from '@/lib/storage';
import { getCurrentIdToken } from '@/lib/firebase/client';
import { AmbiguityPanel } from '@/components/AmbiguityPanel';
import { BriefEditor } from '@/components/BriefEditor';
import { ClarityScore } from '@/components/ClarityScore';
import { CollabBar } from '@/components/CollabBar';
import { EvaluationPanel } from '@/components/EvaluationPanel';
import { HistoryPanel } from '@/components/HistoryPanel';
import { IntelligenceExtras } from '@/components/IntelligenceExtras';
import { QuestionList } from '@/components/QuestionList';
import { RequestPane } from '@/components/RequestPane';
import { ReviewList } from '@/components/ReviewList';
import { RiskPanel } from '@/components/RiskPanel';
import { TrustInspector } from '@/components/TrustInspector';
import { ProposalView } from '@/components/ProposalView';
import { AnswerLinkPanel } from '@/components/AnswerLinkPanel';
import { BrandPanel } from '@/components/BrandPanel';
import { StepHint } from '@/components/StepHint';
import { splitCreativeLines } from '@/lib/creative';
import { projectTitleFrom } from '@/lib/proposal';
import {
  ClarityGauge,
  DECISION_ORDER,
  DecisionGrid,
  MarkedMessage,
  QuestionsColumn,
  StatusSplit,
  READINESS_LABELS,
  RisksColumn,
  headlineFor,
  inShortText,
} from '@/components/report/ReportParts';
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
  ClarificationQuestion,
  ClientImage,
  ClientResponse,
  CollaborationProjectStatus,
  EvidenceSpan,
  Item,
  ProjectCategory,
  ProjectWorkspaceState,
  ProposalSnapshot,
  QuestionLanguage,
  ReplacedStatement,
  Requirement,
  ScopeAcknowledgment,
  ScopeChangeDiffItem,
  ShareSession,
  Status,
} from '@/lib/types';
import { messageNotes, typoCorrections } from '@/lib/rules/input-notes';
import {
  applyClientReplyToWorkspace,
  createWorkspaceFromInitialReview,
  resolveConflictInWorkspace,
  selectAmbiguityProposalInWorkspace,
  setProjectCategoryInWorkspace,
  setCreativeInWorkspace,
  setPastWorkInWorkspace,
  setProposalInputsInWorkspace,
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
  | 'proposal'
  | 'brief'
  | 'history'
  | 'inspector';

// Main steps first. The deeper checks sit behind "More checks" so the first view stays simple.
const MAIN_TABS: ReadonlyArray<{ id: WorkspaceTab; label: string }> = [
  { id: 'overview', label: '1 Check message' },
  { id: 'questions', label: '2 Ask the client' },
  { id: 'proposal', label: '3 Proposal' },
];

const MORE_TABS: ReadonlyArray<{ id: WorkspaceTab; label: string }> = [
  { id: 'history', label: 'History' },
  { id: 'review', label: 'Client’s words' },
  { id: 'risks', label: 'Risks' },
  { id: 'ambiguity', label: 'Different meanings' },
  { id: 'brief', label: 'Full brief' },
  { id: 'inspector', label: 'How it was checked' },
];

const WORKSPACE_TABS = [...MAIN_TABS, ...MORE_TABS];

export default function HomePage() {
  const [requestInput, setRequestInput] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<ProjectCategory | 'auto'>('auto');
  const [replyInput, setReplyInput] = useState('');
  const [maskPiiBeforeSend, setMaskPiiBeforeSend] = useState(true);
  const [workspace, setWorkspace] = useState<ProjectWorkspaceState | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('overview');
  const [isSavedExample, setIsSavedExample] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isCheckingReply, setIsCheckingReply] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [replyErrorMsg, setReplyErrorMsg] = useState<string | null>(null);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [selectedQuote, setSelectedQuote] = useState<string | null>(null);
  const [selectedSpan, setSelectedSpan] = useState<EvidenceSpan | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const [restoredNote, setRestoredNote] = useState<string | null>(null);
  const [showMoreTabs, setShowMoreTabs] = useState(false);
  const [connectedProjectId, setConnectedProjectId] = useState<string | null>(null);
  const [connectedStatus, setConnectedStatus] = useState<CollaborationProjectStatus | null>(null);
  const [connectedQuestions, setConnectedQuestions] = useState<ClarificationQuestion[]>([]);
  const [shareSessions, setShareSessions] = useState<ShareSession[]>([]);
  const [clientResponses, setClientResponses] = useState<ClientResponse[]>([]);
  const [proposals, setProposals] = useState<ProposalSnapshot[]>([]);
  const [acknowledgments, setAcknowledgments] = useState<ScopeAcknowledgment[]>([]);
  const [scopeDiffs, setScopeDiffs] = useState<ScopeChangeDiffItem[]>([]);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [clientImages, setClientImages] = useState<ClientImage[]>([]);
  const loadedFromStorage = useRef(false);
  const prevResponseCountRef = useRef(0);
  const lastSyncedVersionRef = useRef<string | null>(null);

  // Bring back the last brief after a refresh or a closed tab (kept in this browser only).
  useEffect(() => {
    const saved = loadSession();
    loadedFromStorage.current = true;
    if (!saved) return;
    setRequestInput(saved.requestInput);
    setWorkspace(saved.workspace);
    setIsSavedExample(saved.isSavedExample);
    if (WORKSPACE_TABS.some((t) => t.id === saved.activeTab)) {
      setActiveTab(saved.activeTab as WorkspaceTab);
      if (MORE_TABS.some((t) => t.id === saved.activeTab)) setShowMoreTabs(true);
    }
    setRestoredNote('Welcome back. Your last check is still here.');
    try {
      const savedCloudId = window.localStorage.getItem('briefready:connectedProjectId');
      if (savedCloudId) setConnectedProjectId(savedCloudId);
    } catch {
      // Ignore storage errors.
    }
  }, []);

  const refreshConnectedProject = useCallback(async (projectId: string) => {
    const token = await getCurrentIdToken();
    if (!token) return;
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (!res.ok) return;
      const bundle = await res.json();
      if (!bundle.project) return;
      const incomingWorkspace = bundle.project.workspace as ProjectWorkspaceState;
      const nextResponses = (bundle.responses ?? []) as ClientResponse[];
      if (nextResponses.length > prevResponseCountRef.current && prevResponseCountRef.current > 0) {
        setLiveAnnouncement(
          `Received ${nextResponses.length - prevResponseCountRef.current} new client response(s) from clarification portal.`,
        );
      }
      prevResponseCountRef.current = nextResponses.length;
      // Only take the server copy when it actually changed, so the 8-second check does not
      // wipe what the freelancer is typing (prices, notes). Proposal prices stay in this browser.
      const version = `${bundle.project.id}:${bundle.project.currentRevisionId}:${bundle.project.updatedAt}`;
      if (version !== lastSyncedVersionRef.current) {
        const sameProject =
          lastSyncedVersionRef.current === null ||
          lastSyncedVersionRef.current.startsWith(`${bundle.project.id}:`);
        lastSyncedVersionRef.current = version;
        setWorkspace((prev) =>
          sameProject && prev?.proposal && !incomingWorkspace.proposal
            ? { ...incomingWorkspace, proposal: prev.proposal }
            : incomingWorkspace,
        );
        setRequestInput(incomingWorkspace.messages[0]?.text ?? '');
      }
      setConnectedStatus(bundle.project.status as CollaborationProjectStatus);
      setConnectedQuestions((bundle.questions ?? []) as ClarificationQuestion[]);
      setShareSessions((bundle.sessions ?? []) as ShareSession[]);
      setClientResponses(nextResponses);
      setProposals((bundle.proposals ?? []) as ProposalSnapshot[]);
      setAcknowledgments((bundle.acknowledgments ?? []) as ScopeAcknowledgment[]);
      setScopeDiffs((bundle.scopeDiffs ?? []) as ScopeChangeDiffItem[]);
      setClientImages((bundle.clientImages ?? []) as ClientImage[]);
      setLastSyncedAt(new Date().toISOString());
    } catch {
      // Preserve current workspace on transient network failure.
    }
  }, []);

  useEffect(() => {
    if (!connectedProjectId) {
      try {
        window.localStorage.removeItem('briefready:connectedProjectId');
      } catch {
        // Ignore.
      }
      return;
    }
    try {
      window.localStorage.setItem('briefready:connectedProjectId', connectedProjectId);
    } catch {
      // Ignore.
    }
    refreshConnectedProject(connectedProjectId);
    const timer = setInterval(() => {
      refreshConnectedProject(connectedProjectId);
    }, 8000);
    return () => clearInterval(timer);
  }, [connectedProjectId, refreshConnectedProject]);

  async function persistWorkspaceChange(
    next: ProjectWorkspaceState,
    expectedRevisionId?: string,
  ) {
    setWorkspace(next);
    if (!connectedProjectId) return;
    const token = await getCurrentIdToken();
    if (!token) return;
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(connectedProjectId)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          expectedRevisionId,
          workspace: next,
        }),
      });
      if (res.status === 409) {
        await refreshConnectedProject(connectedProjectId);
      } else if (res.ok) {
        await refreshConnectedProject(connectedProjectId);
      }
    } catch {
      // Keep local workspace intact when offline.
    }
  }

  useEffect(() => {
    if (!loadedFromStorage.current) return;
    if (workspace) {
      saveSession({ requestInput, workspace, activeTab, isSavedExample });
    } else {
      clearSession();
    }
    // requestInput is saved with the workspace it produced, not on every key press.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace, activeTab, isSavedExample]);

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
      creative: workspace.creative ?? null,
    });
  }, [workspace]);

  async function handleAnalyze(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setReplyErrorMsg(null);

    const trimmed = requestInput.trim();
    if (!trimmed) {
      setErrorMsg('Please paste the client’s message first.');
      return;
    }
    if (requestInput.length > 4000) {
      setErrorMsg('This message is too long. Please keep it under 4000 characters.');
      return;
    }

    setIsLoading(true);
    setSelectedItemId(null);
    setSelectedQuote(null);
    setSelectedSpan(null);
    setIsSavedExample(false);
    setReplyInput('');

    const controller = new AbortController();
    // A little longer than the server AI timeout (22 s), so the rules fallback can arrive.
    const timer = setTimeout(() => controller.abort(), 28_000);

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
        replaced: (data.replaced ?? []) as ReplacedStatement[],
      });

      setWorkspace(nextWorkspace);
      setActiveTab('overview');
      setRestoredNote(null);
      window.scrollTo({ top: 0 });
      setLiveAnnouncement(
        `Analysis complete. ${nextWorkspace.readiness.clarityScore.confirmed} of 8 decisions confirmed. Readiness: ${nextWorkspace.readiness.state}.`,
      );
    } catch {
      if (requestInput.trim() === BAKERY_SAMPLE_TEXT) {
        loadSavedDemo();
      } else {
        setErrorMsg('Could not reach BriefReady. Check your internet and try again. Your text is still here.');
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
      `Example loaded. ${BAKERY_SAVED_EXAMPLE.clarity.confirmed} of 8 points clear.`,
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

    // Brand and inspo lines ("Websites I like: ...") are saved as they are, not checked by the rules.
    const { kit, rest } = splitCreativeLines(replyInput);
    const base = kit ? setCreativeInWorkspace(workspace, kit) : workspace;
    if (kit && !rest) {
      await persistWorkspaceChange(base);
      setReplyInput('');
      setLiveAnnouncement('Saved what the client shared about their brand and the look they like.');
      return;
    }

    setIsCheckingReply(true);
    const nextMsgId = `msg-${workspace.messages.length + 1}`;

    try {
      const response = await fetch('/api/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          request: rest,
          mask: maskPiiBeforeSend,
          messageId: nextMsgId,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setReplyErrorMsg(data.error ?? 'Could not read the client’s reply. Please try again.');
        return;
      }

      const prevRevId = workspace.revisions[workspace.revisions.length - 1]?.id;
      const nextWorkspace = applyClientReplyToWorkspace({
        state: base,
        replyText: rest,
        replyRequirements: (data.requirements ?? []) as Requirement[],
        replyTrace: data.trace as AnalysisTrace,
        replyMessageId: nextMsgId,
        replyReplaced: (data.replaced ?? []) as ReplacedStatement[],
      });

      await persistWorkspaceChange(nextWorkspace, prevRevId);
      setReplyInput('');
      setLiveAnnouncement(
        `Reply reconciled into v${nextWorkspace.revisions.length}. Clarity is ${nextWorkspace.readiness.clarityScore.confirmed} of 8. Readiness: ${nextWorkspace.readiness.state}.`,
      );
    } catch {
      setReplyErrorMsg('Could not reach BriefReady. Check your internet and try again. The reply is still here.');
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
    persistWorkspaceChange(next);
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
    persistWorkspaceChange(next);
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

  const modeLabel = !workspace
    ? null
    : isSavedExample
      ? 'Example'
      : workspace.trace.mode === 'HYBRID'
        ? 'Checked by AI and rules'
        : 'Checked by rules only';
  const headline = workspace ? headlineFor(workspace.readiness.clarityScore.confirmed) : null;
  const topBlocker = workspace?.readiness.blockers[0];
  const firstMessageText = workspace?.messages[0]?.text ?? '';
  const messageNoteList = workspace && !isSavedExample ? messageNotes(firstMessageText) : [];
  const readTypos = workspace && !isSavedExample ? typoCorrections(firstMessageText) : [];
  const isOverview = activeTab === 'overview';
  const seriousRisks = useMemo(
    () => (workspace ? detectSeriousRisks(workspace.messages) : []),
    [workspace],
  );
  const purposeReq = workspace?.requirements.find((r) => r.decisionKey === 'purpose' && r.status !== 'MISSING');
  const moreVisible = showMoreTabs || MORE_TABS.some((t) => t.id === activeTab);
  const projectTitle = purposeReq ? projectTitleFrom(purposeReq.statement) : 'Your project';

  function startNewRequest() {
    // A new request starts from an empty message box, so old text can't mix into the next check.
    setRequestInput('');
    setReplyInput('');
    setActiveTab('overview');
    setShowMoreTabs(false);
    setWorkspace(null);
    setConnectedProjectId(null);
    setConnectedStatus(null);
    setConnectedQuestions([]);
    setShareSessions([]);
    setClientResponses([]);
    setProposals([]);
    setAcknowledgments([]);
    setScopeDiffs([]);
    setClientImages([]);
    prevResponseCountRef.current = 0;
    setRestoredNote(null);
    setIsSavedExample(false);
    setErrorMsg(null);
    setReplyErrorMsg(null);
  }

  return (
    <>
      <a
        href="#main-content"
        className="visually-hidden fixed top-2 left-2 z-50 bg-[var(--g)] px-3 py-2 text-sm font-medium text-white"
      >
        Skip to main content
      </a>

      <header
        className={`br-band no-print px-6 lg:px-16 ${
          workspace ? (isOverview ? 'pb-[72px]' : 'pb-10') : 'pb-[96px]'
        }`}
      >
        <div className="mx-auto max-w-[1312px]">
          <div className="flex min-h-[66px] flex-wrap items-center gap-x-8 gap-y-2 border-b border-white/15 py-3">
            <button
              type="button"
              onClick={startNewRequest}
              className="serif text-[28px] font-semibold text-white"
              aria-label="BriefReady home"
            >
              Brief<span className="font-medium italic opacity-75">Ready</span>
            </button>

            {workspace && (
              <nav
                aria-label="Workspace views"
                className="ml-auto flex flex-wrap items-center gap-x-7 gap-y-2 text-[13px] tracking-[0.03em]"
              >
                {[...MAIN_TABS, ...(moreVisible ? MORE_TABS : [])].map((tab) => {
                  const count = getTabCount(tab.id);
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      aria-current={activeTab === tab.id ? 'page' : undefined}
                      className="br-nav-link"
                    >
                      {tab.label}
                      {count !== null && <sup className="ml-0.5 text-[10px] opacity-80">{count}</sup>}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    if (moreVisible && MORE_TABS.some((t) => t.id === activeTab)) setActiveTab('overview');
                    setShowMoreTabs(!moreVisible);
                  }}
                  aria-expanded={moreVisible}
                  className="br-nav-link opacity-80"
                >
                  {moreVisible ? 'Less ▴' : 'More ▾'}
                </button>
                {moreVisible && (
                  <a href="/tested" className="br-nav-link">
                    Tested on real requests
                  </a>
                )}
                <button
                  type="button"
                  onClick={startNewRequest}
                  className="border border-white/40 px-3 py-1.5 text-[12px] text-white hover:bg-white/10"
                >
                  New request
                </button>
              </nav>
            )}
          </div>

          {workspace && headline ? (
            <div className="br-rise pt-7">
            <StepHint page={activeTab} />
            <div className="flex flex-wrap items-center justify-between gap-8 pt-6">
              <div>
                <h1 className="serif text-[40px] leading-[1.04] font-medium sm:text-[52px]">
                  {headline.lead}
                  <br />
                  <i className="opacity-70">{headline.rest}</i>
                </h1>
                {modeLabel && (
                  <p className="mt-3 text-[12px] text-white/75">
                    {modeLabel}
                    {workspace.trace.mode === 'RULES_ONLY' &&
                      !isSavedExample &&
                      workspace.trace.fallbackReason &&
                      ` · ${workspace.trace.fallbackReason}`}
                    {isSavedExample && ' · a saved example, not a live check'}
                  </p>
                )}
                {restoredNote && (
                  <p className="mt-2 text-[12px] text-white/90" role="status">
                    {restoredNote}{' '}
                    <button type="button" onClick={startNewRequest} className="underline underline-offset-2">
                      Start fresh
                    </button>
                  </p>
                )}
                {messageNoteList.map((note) => (
                  <p key={note} className="mt-2 max-w-[560px] text-[12px] text-white/90">
                    <span aria-hidden="true">⚠ </span>
                    {note}
                  </p>
                ))}
                {readTypos.length > 0 && (
                  <p className="mt-2 max-w-[560px] text-[12px] text-white/75">
                    Read short forms and typos as:{' '}
                    {readTypos.map((c) => `“${c.from}” → ${c.to}`).join(', ')}. Quotes stay exactly as the
                    client typed them.
                  </p>
                )}
              </div>
              <div className="flex items-center gap-6">
                <ClarityGauge statuses={DECISION_ORDER.map((k) => workspace.decisions[k])} />
                <div>
                  <p className="serif text-xl tracking-[0.06em] opacity-80">HOW CLEAR</p>
                  <p className="mt-2 inline-block bg-white px-3 py-2 text-[10.5px] font-bold tracking-[0.2em] text-[var(--g)] uppercase">
                    {READINESS_LABELS[workspace.readiness.state]}
                  </p>
                  {topBlocker && (
                    <p className="mt-2 max-w-[190px] text-[12px] leading-snug opacity-75">
                      {topBlocker.title}
                    </p>
                  )}
                </div>
              </div>
            </div>
            </div>
          ) : (
            <div className="br-rise max-w-3xl pt-10">
              <h1 className="serif text-[44px] leading-[1.04] font-medium sm:text-[56px]">
                Know what your client wants
                <br />
                <i className="opacity-70">before you start the work.</i>
              </h1>
              <p className="mt-4 max-w-2xl text-[16px] leading-relaxed text-white/90">
                Clients often send short, vague messages like “I need a website, simple and modern,
                ASAP”. BriefReady helps freelancers, small teams and agencies turn that message into a
                clear plan.
              </p>
              <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-white/85">
                Paste the client’s message below. You will see what they made clear, what is vague and
                what they left out, plus simple questions you can send them.
              </p>
              <a
                href="/tested"
                className="mt-5 inline-block border-b border-white/50 pb-0.5 text-[13.5px] text-white hover:border-white"
              >
                See how it did on real client requests →
              </a>
              <p className="mt-4 max-w-2xl text-[12.5px] leading-relaxed text-white/80">
                <b className="font-semibold text-white">Just trying it out?</b> No sign-up needed. Tap{' '}
                <b>Try an example</b>, or paste any message. To let client answers come back here by
                themselves, press <b>Try as guest</b> below the message box.
              </p>
            </div>
          )}
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="px-6 pb-16 lg:px-16">
        <div className="mx-auto max-w-[1312px]">
          <div aria-live="polite" className="sr-only">
            {liveAnnouncement}
          </div>

          {!workspace ? (
            <div className="space-y-12">
              <section className="br-sheet br-rise-2 -mt-14 p-7 sm:p-9">
                <form onSubmit={handleAnalyze} className="space-y-4" noValidate>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <label htmlFor="request-input" className="serif text-2xl font-semibold">
                      Client&apos;s message
                    </label>
                    <span className="text-xs text-[var(--mute)]">
                      {requestInput.length} / 4000 characters
                    </span>
                  </div>

                  <textarea
                    id="request-input"
                    name="request"
                    rows={6}
                    maxLength={4000}
                    value={requestInput}
                    onChange={(e) => {
                      setRequestInput(e.target.value);
                      if (errorMsg) setErrorMsg(null);
                    }}
                    placeholder="Paste one client email, WhatsApp message or DM here (English or Hinglish)..."
                    className="serif w-full border-0 border-l-2 border-[var(--g)] bg-[var(--g4)]/50 p-4 text-[21px] leading-relaxed text-[var(--ink)] placeholder:text-[#8d9893] focus:bg-white"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <p className="text-[13px] text-[var(--mute)]">
                      New here? Tap <b className="text-[var(--ink)]">Try an example</b> to see a finished check.
                    </p>
                    <div className="flex flex-wrap gap-3">
                      <button type="button" onClick={loadSavedDemo} className="br-btn-ghost">
                        Try an example
                      </button>
                      <button type="submit" disabled={isLoading} className="br-btn min-w-[200px]">
                        {isLoading ? 'Checking…' : 'Check this message'}
                        <span aria-hidden="true">→</span>
                      </button>
                    </div>
                  </div>

                  <details className="text-sm">
                    <summary className="cursor-pointer text-[13px] font-medium text-[var(--g)]">
                      More options
                    </summary>
                    <div className="mt-3 flex flex-wrap items-center gap-6">
                      <label className="flex items-center gap-2">
                        <input
                          id="mask-pii"
                          type="checkbox"
                          checked={maskPiiBeforeSend}
                          onChange={(e) => setMaskPiiBeforeSend(e.target.checked)}
                          className="h-4 w-4 accent-[var(--g)]"
                        />
                        Hide emails and phone numbers from the AI
                      </label>
                      <label className="flex items-center gap-2">
                        <span className="text-[var(--mute)]">Project type</span>
                        <select
                          id="project-type-select"
                          value={selectedCategory}
                          onChange={(e) =>
                            setSelectedCategory(e.target.value as ProjectCategory | 'auto')
                          }
                          className="border border-[var(--line)] bg-white px-2.5 py-1.5 text-sm"
                        >
                          <option value="auto">Find it for me</option>
                          {Object.values(PROJECT_TEMPLATES).map((tpl) => (
                            <option key={tpl.category} value={tpl.category}>
                              {tpl.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  </details>

                  <p className="border-t border-[var(--line)] pt-3 text-[12.5px] leading-relaxed text-[var(--mute)]">
                    Privacy: Google’s Gemini AI reads the message to check it. Emails and phone numbers
                    are hidden first. Please don’t paste anything private.
                  </p>
                </form>

                {isLoading && (
                  <p role="status" className="mt-4 text-sm text-[var(--g)]">
                    Reading the message and finding what is clear, vague or missing…
                  </p>
                )}
                {errorMsg && (
                  <p
                    role="alert"
                    className="mt-4 border-l-2 border-[var(--ink)] bg-[var(--g4)] px-4 py-3 text-sm font-medium"
                  >
                    {errorMsg}
                  </p>
                )}
              </section>

              <section className="br-rise-3" aria-labelledby="examples-heading">
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--ink)] pb-2.5">
                  <h2 id="examples-heading" className="serif text-[27px] font-semibold">
                    Try an example
                  </h2>
                  <span className="text-[13px] text-[var(--mute)]">
                    Made-up client messages. Tap one, then press Check this message.
                  </span>
                </div>
                <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
                  {DEMO_EXAMPLES.map((ex, i) => (
                    <li key={ex.id} className="border-b border-[var(--line)]">
                      <button
                        type="button"
                        onClick={() => {
                          setRequestInput(ex.text);
                          setErrorMsg(null);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="grid w-full grid-cols-[38px_1fr] py-4 pr-6 text-left hover:bg-[var(--g4)]"
                      >
                        <span className="serif text-xl text-[var(--g)]">
                          {String(i + 1).padStart(2, '0')}
                        </span>
                        <span>
                          <span className="block text-[15px] font-semibold">
                            {ex.title.replace(/^Example [A-Z] — /, '')}
                          </span>
                          <span className="mt-1 block text-[13px] leading-snug text-[var(--mute)]">
                            {ex.description}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
              <section className="br-rise-3" aria-label="Cloud sync">
                <CollabBar
                  workspace={null}
                  projectTitle="Client project"
                  connectedProjectId={connectedProjectId}
                  connectedStatus={connectedStatus}
                  lastSyncedAt={lastSyncedAt}
                  onEnableConnected={(id) => setConnectedProjectId(id)}
                  onLoadConnectedProject={(id) => {
                    setConnectedProjectId(id);
                    setActiveTab('overview');
                  }}
                  onDisconnectOrDeleted={() => setConnectedProjectId(null)}
                />
              </section>
            </div>
          ) : isOverview ? (
            <>
              {seriousRisks.length > 0 && (
                <div className="br-rise-2 relative z-10 -mt-14 mb-6">
                  <SeriousRisksPanel risks={seriousRisks} language={workspace.questionLanguage} />
                </div>
              )}
              <div className={`br-sheet br-rise-2 ${seriousRisks.length > 0 ? '' : '-mt-14'}`}>
                <StatusSplit statuses={DECISION_ORDER.map((k) => workspace.decisions[k])} />
                <div className="grid grid-cols-1 xl:grid-cols-[1fr_440px]">
                  <DecisionGrid
                    decisions={workspace.decisions}
                    applicability={workspace.applicability}
                    requirements={workspace.requirements}
                  />
                  <MarkedMessage
                    messages={workspace.messages}
                    requirements={workspace.requirements}
                    replaced={workspace.replaced ?? []}
                  />
                </div>
              </div>

              <div className="br-rise-3 mt-8 grid grid-cols-1 gap-14 lg:grid-cols-2">
                <QuestionsColumn questions={workspace.questions} language={workspace.questionLanguage} />
                <RisksColumn risks={workspace.risks} />
              </div>

              <div className="mt-10">
                <BrandPanel
                  kit={workspace.creative ?? null}
                  images={clientImages}
                  pastWork={workspace.pastWork ?? []}
                />
              </div>

              <div className="mt-8 grid grid-cols-1 items-center gap-4 border-t border-[var(--line)] pt-6 lg:grid-cols-[1fr_300px]">
                <div>
                  <p className="serif text-xl text-[var(--g)] italic">In short</p>
                  <p className="mt-0.5 text-[13.5px] text-[var(--mute)]">
                    {inShortText({
                      decisions: workspace.decisions,
                      requirements: workspace.requirements,
                      readiness: workspace.readiness.state,
                    })}
                  </p>
                </div>
                <button type="button" onClick={() => setActiveTab('questions')} className="br-btn">
                  Next: ask the client <span aria-hidden="true">→</span>
                </button>
              </div>
            </>
          ) : (
            <div className="br-panels br-rise-2 -mt-6 space-y-5">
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

                  <AnswerLinkPanel
                    questions={workspace.questions}
                    language={workspace.questionLanguage}
                    projectTitle={projectTitle === 'Your project' ? '' : projectTitle}
                    {...(workspace.proposal?.freelancerName
                      ? { freelancerName: workspace.proposal.freelancerName }
                      : {})}
                    pastWork={workspace.pastWork ?? []}
                    onPastWorkChange={(links) => persistWorkspaceChange(setPastWorkInWorkspace(workspace, links))}
                    connectedProjectId={connectedProjectId}
                    connectedQuestions={connectedQuestions}
                    shareSessions={shareSessions}
                    clientResponses={clientResponses}
                    onRefreshSync={
                      connectedProjectId
                        ? () => refreshConnectedProject(connectedProjectId)
                        : undefined
                    }
                  />

                  <section className="br-sheet p-6">
                    <h2>Got answers back? Paste them here</h2>
                    <p className="mt-1 text-[13px] text-[var(--mute)]">
                      When the client replies on WhatsApp or by email, paste their reply here and press
                      the button. Step 1 updates with their answers.
                    </p>

                    <form onSubmit={handleApplyReply} className="mt-4 space-y-3" noValidate>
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
                        placeholder="Paste the client’s reply here, or the answers they sent back from the link..."
                        className="serif w-full border-0 border-l-2 border-[var(--g)] bg-[var(--g4)]/50 p-4 text-[19px] leading-relaxed placeholder:text-[#8d9893] focus:bg-white"
                      />

                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <span className="text-xs text-[var(--mute)]">
                          {workspace.baseline
                            ? `Agreed plan saved (${workspace.baseline.revisionId}). Anything new the client asks for will be flagged.`
                            : 'Tip: once you both agree on the plan, save it in History. Anything new after that gets flagged.'}
                        </span>
                        <button type="submit" disabled={isCheckingReply} className="br-btn">
                          {isCheckingReply ? 'Reading the reply…' : 'Update with these answers'}
                          <span aria-hidden="true">→</span>
                        </button>
                      </div>
                    </form>

                    {replyErrorMsg && (
                      <p
                        role="alert"
                        className="mt-3 border-l-2 border-[var(--ink)] bg-[var(--g4)] px-4 py-3 text-sm font-medium"
                      >
                        {replyErrorMsg}
                      </p>
                    )}
                  </section>
                </div>
              )}

              {activeTab === 'questions' && (
                <CollabBar
                  workspace={workspace}
                  projectTitle={projectTitle}
                  connectedProjectId={connectedProjectId}
                  connectedStatus={connectedStatus}
                  lastSyncedAt={lastSyncedAt}
                  onEnableConnected={(id) => setConnectedProjectId(id)}
                  onLoadConnectedProject={(id) => {
                    setConnectedProjectId(id);
                    setActiveTab('overview');
                  }}
                  onDisconnectOrDeleted={() => {
                    setConnectedProjectId(null);
                    setConnectedStatus(null);
                    setConnectedQuestions([]);
                    setShareSessions([]);
                    setClientResponses([]);
                    setProposals([]);
                    setAcknowledgments([]);
                    setScopeDiffs([]);
                    setClientImages([]);
                  }}
                />
              )}

              {activeTab === 'proposal' && (
                <ProposalView
                  workspace={workspace}
                  projectTitle={projectTitle}
                  onChange={(inputs) => setWorkspace(setProposalInputsInWorkspace(workspace, inputs))}
                  connectedProjectId={connectedProjectId}
                  proposals={proposals}
                  acknowledgments={acknowledgments}
                  onRefreshSync={
                    connectedProjectId
                      ? () => refreshConnectedProject(connectedProjectId)
                      : undefined
                  }
                />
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
                    persistWorkspaceChange(updated);
                    setLiveAnnouncement('Working scope baseline set on current revision.');
                  }}
                  connectedProjectId={connectedProjectId}
                  responses={clientResponses}
                  proposals={proposals}
                  acknowledgments={acknowledgments}
                  scopeDiffs={scopeDiffs}
                  onRefreshSync={
                    connectedProjectId
                      ? () => refreshConnectedProject(connectedProjectId)
                      : undefined
                  }
                />
              )}

              {activeTab === 'inspector' && (
                <div className="space-y-5">
                  <TrustInspector
                    trace={workspace.trace}
                    requirements={workspace.requirements}
                    sourceText={workspace.messages[0]?.text ?? ''}
                  />
                  <IntelligenceExtras workspace={workspace} />
                  <EvaluationPanel />
                </div>
              )}

              {moreVisible && MORE_TABS.some((t) => t.id === activeTab) && (
              <section className="no-print border-l-2 border-[var(--g)] bg-[var(--g4)] p-3 text-sm">
                <div className="flex flex-wrap items-center gap-3">
                  <label htmlFor="workspace-category" className="font-semibold">
                    Project type
                  </label>
                  <select
                    id="workspace-category"
                    value={workspace.projectCategory}
                    onChange={(e) =>
                      setWorkspace(
                        setProjectCategoryInWorkspace(workspace, e.target.value as ProjectCategory),
                      )
                    }
                    className="border border-[var(--line)] bg-white px-2 py-1 text-sm"
                  >
                    {Object.values(PROJECT_TEMPLATES).map((tpl) => (
                      <option key={tpl.category} value={tpl.category}>
                        {tpl.label}
                      </option>
                    ))}
                  </select>
                  <span className="text-xs text-[var(--mute)]">{workspace.categoryReason}</span>
                </div>
              </section>
              )}
            </div>
          )}

          {workspace && (
            <p className="no-print mt-10 text-center text-xs text-[var(--mute)]">
              Read it through before you send anything. BriefReady only uses what the client actually
              wrote.
            </p>
          )}
        </div>
      </main>
    </>
  );
}
