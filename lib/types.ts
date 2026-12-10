export type Status = 'CONFIRMED' | 'UNCLEAR' | 'MISSING';

export type DecisionKey =
  | 'purpose'
  | 'pages'
  | 'features'
  | 'content_owner'
  | 'deadline'
  | 'budget'
  | 'hosting_domain'
  | 'done_criteria';

export type Item = {
  id: string;
  decision: DecisionKey | 'other';
  status: Status;
  label: string;
  quote: string | null;
  note?: string;
  source: 'ai' | 'rules' | 'user';
};

export type VagueSpan = {
  start: number;
  end: number;
  word: string;
};

export type Question = {
  id: string;
  decision: DecisionKey;
  text: string;
  priority: number;
};

export type Review = {
  items: Item[];
  decisions: Record<DecisionKey, Status>;
  vague: VagueSpan[];
  clarity: { confirmed: number; total: 8 };
  questions: Question[];
  mode: 'ai+rules' | 'rules-only';
  warnings: string[];
};

// --- BriefReady 2.0 Canonical Domain Model ---

export type RequirementStatus = Status;

export type RequirementIntent = 'INCLUDE' | 'EXCLUDE' | 'UNDECIDED';

export type RequirementModality =
  | 'REQUIRED'
  | 'PREFERRED'
  | 'OPTIONAL'
  | 'CONDITIONAL'
  | 'TENTATIVE';

export type VerificationState =
  | 'SUPPORTED'
  | 'PARTIAL'
  | 'UNSUPPORTED'
  | 'CONFLICTING'
  | 'NEEDS_REVIEW';

export type VerificationReasonCode =
  | 'EVIDENCE_NOT_FOUND'
  | 'EVIDENCE_AMBIGUOUS'
  | 'NEGATION_DETECTED'
  | 'TENTATIVE_LANGUAGE'
  | 'CONDITIONAL_REQUIREMENT'
  | 'OPTIONAL_REQUIREMENT'
  | 'NUMERIC_MISMATCH'
  | 'DATE_MISMATCH'
  | 'CURRENCY_AMBIGUOUS'
  | 'CONTEXT_MISMATCH'
  | 'CONFLICTING_EVIDENCE'
  | 'UNRESOLVED_REFERENCE'
  | 'USER_CONFIRMED'
  | 'HUMAN_REVIEW_REQUIRED'
  | 'VAGUE_LANGUAGE'
  /** AI claim names something its own quote does not say ("Deferred: payments" on "we need checkout"). */
  | 'CLAIM_NOT_IN_QUOTE'
  /** The quote describes what the client does today ("Abhi WhatsApp pe orders lete hain"), not a request. */
  | 'CURRENT_PRACTICE';

export type VerificationCheck = {
  code: VerificationReasonCode;
  passed: boolean;
  message: string;
};

export type EvidenceSpan = {
  messageId: string;
  quote: string;
  start: number;
  end: number;
};

export type NumericConstraint = {
  kind: 'budget' | 'pages' | 'duration' | 'quantity';
  min?: number;
  max?: number;
  exact?: number;
  approximate: boolean;
  currency?: string;
  unit?: string;
  raw: string;
};

export type Requirement = {
  id: string;
  decisionKey: DecisionKey | 'other';
  statement: string;
  normalizedKey: string;
  status: RequirementStatus;
  intent: RequirementIntent;
  modality: RequirementModality;
  evidence: EvidenceSpan[];
  verification: {
    state: VerificationState;
    reasons: VerificationReasonCode[];
    checks: VerificationCheck[];
  };
  origin: 'AI' | 'RULES' | 'USER';
  dependencies: string[];
  numericConstraint?: NumericConstraint;
  unverifiedQuote?: string;
  userProposed?: boolean;
  introducedAfterBaseline?: boolean;
  /** Client pushed this to a later phase ("login later", "baad mein"). Settled, not open. */
  deferred?: boolean;
  /** Describes the client's current setup ("we currently take orders on WhatsApp"), not a request yet. */
  currentSetup?: boolean;
  /** Seen on someone else's site ("Our competitor has customer accounts"), not asked for. */
  referenceOnly?: boolean;
};

/** A statement the client took back later in the same message ("Initially I said no checkout. Actually..."). */
export type ReplacedStatement = {
  messageId: string;
  quote: string;
  start: number;
  end: number;
  /** The later words that replaced it. */
  replacedBy: string;
  decisionKey: DecisionKey | 'other';
};

export type SourceMessage = {
  id: string;
  text: string;
  kind: 'INITIAL_REQUEST' | 'CLIENT_REPLY';
  createdAt: string;
};

export type ConflictType =
  | 'DIRECT_CONTRADICTION'
  | 'NUMERIC_CONTRADICTION'
  | 'DATE_CONTRADICTION'
  | 'BUDGET_CONTRADICTION'
  | 'INCLUSION_VS_EXCLUSION'
  | 'INCOMPATIBLE_CHOICE'
  | 'RESPONSIBILITY_CONFLICT'
  | 'SCOPE_EXPANSION'
  | 'SCOPE_REDUCTION'
  | 'FEASIBILITY_TENSION';

export type ConflictResolutionRecord = {
  choice: 'KEEP_PREVIOUS' | 'ACCEPT_NEW' | 'MARK_UNRESOLVED';
  resolvedAt: string;
};

export type RequirementConflict = {
  id: string;
  type: ConflictType;
  decisionKey: DecisionKey | 'other';
  normalizedKey: string;
  explanation: string;
  previousRequirement: Requirement;
  incomingRequirement: Requirement;
  resolution?: ConflictResolutionRecord;
};

export type RequirementChangeKind =
  | 'ADDED'
  | 'CLARIFIED'
  | 'CHANGED'
  | 'REMOVED'
  | 'RESOLVED_DECISION'
  | 'NEW_AMBIGUITY'
  | 'CONTRADICTION'
  | 'USER_OVERRIDE'
  | 'SCOPE_EXPANSION';

export type RequirementChange = {
  kind: RequirementChangeKind;
  requirementId: string;
  normalizedKey: string;
  decisionKey: DecisionKey | 'other';
  summary: string;
  evidence: EvidenceSpan[];
};

export type ProjectRevision = {
  id: string;
  versionNumber: number;
  parentRevisionId?: string;
  createdAt: string;
  sourceMessageIds: string[];
  latestMessageId: string;
  changes: RequirementChange[];
  clarityConfirmed: number;
  readinessState: ReadinessState;
  scopeCreepDetected: boolean;
};

export type ScopeBaseline = {
  id: string;
  createdAt: string;
  revisionId: string;
  requirementIds: string[];
  normalizedKeys: string[];
  note: string;
};

export type RiskSeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export type ScopeRisk = {
  id: string;
  type: string;
  severity: RiskSeverity;
  title: string;
  explanation: string;
  requirementIds: string[];
  affectedDecisions: Array<DecisionKey | 'other'>;
  possibleConsequences: string[];
  clarificationQuestion: string;
  resolutionCondition: string;
};

export type AmbiguityAlternative = {
  id: string;
  title: string;
  description: string;
  possibleComponents: string[];
  relativeComplexity: 'LOW' | 'MEDIUM' | 'HIGH';
  assumptions: string[];
  origin: 'RULES_TEMPLATE' | 'AI_SUGGESTED';
};

export type AmbiguityScenario = {
  id: string;
  requirementId: string;
  conceptKey: string;
  sourceEvidence: EvidenceSpan[];
  explanation: string;
  alternatives: AmbiguityAlternative[];
  clarificationQuestion: string;
  userProposedAlternativeId?: string;
};

export type ReadinessState =
  | 'NOT_READY'
  | 'NEEDS_CLARIFICATION'
  | 'READY_FOR_REVIEW'
  | 'READY_FOR_APPROVAL';

export type ReadinessBlocker = {
  id: string;
  title: string;
  reason: string;
  decisionKey?: DecisionKey;
  severity: 'CRITICAL' | 'HIGH';
};

export type ReadinessReport = {
  state: ReadinessState;
  clarityScore: { confirmed: number; total: 8 };
  applicableScore: { confirmed: number; applicable: number };
  unresolvedCount: number;
  blockers: ReadinessBlocker[];
  explanation: string;
  nextActions: string[];
};

export type ProjectCategory =
  | 'website'
  | 'ecommerce'
  | 'mobile_app'
  | 'web_app'
  | 'brand_design'
  | 'graphic_design'
  | 'video_production'
  | 'event'
  | 'general';

export type DecisionApplicability =
  | 'APPLICABLE'
  | 'NOT_APPLICABLE'
  | 'UNKNOWN_APPLICABILITY';

export type SmartQuestionType =
  | 'OPEN_CLARIFICATION'
  | 'BINARY_CLARIFICATION'
  | 'MULTIPLE_CHOICE'
  | 'CONSTRAINT_CONFIRMATION'
  | 'CONFLICT_RESOLUTION'
  | 'RESPONSIBILITY_ASSIGNMENT'
  | 'ACCEPTANCE_CRITERIA'
  | 'SCOPE_CHANGE_CONFIRMATION';

export type QuestionLanguage = 'en' | 'hinglish' | 'hi';

export type SmartQuestion = Question & {
  questionType: SmartQuestionType;
  priorityReason: string;
  linkedRequirementIds: string[];
  resolvesRiskIds: string[];
  dependsOnDecision?: DecisionKey;
  options?: string[];
  language: QuestionLanguage;
};

export type AnalysisStageStatus = 'completed' | 'skipped' | 'failed';

export type AnalysisStage = {
  name: string;
  status: AnalysisStageStatus;
  durationMs: number;
  detail: string;
};

export type AnalysisTrace = {
  analysisId: string;
  mode: 'HYBRID' | 'RULES_ONLY';
  model?: string;
  startedAt: string;
  durationMs: number;
  candidateCount: number;
  evidenceMatchedCount: number;
  unsupportedCount: number;
  downgradedCount: number;
  rulesMatchedCount: number;
  conflictCount: number;
  fallbackReason?: string;
  stages: AnalysisStage[];
  injectedDemoFixture?: boolean;
};

export type ScopeChangeNotice = {
  id: string;
  requirementId: string;
  statement: string;
  quote: string;
  messageId: string;
  createdAt: string;
  affectsNormalizedKeys: string[];
  reopensDecisions: DecisionKey[];
  implications: string[];
};

export type ProjectWorkspaceState = {
  projectCategory: ProjectCategory;
  suggestedCategory: ProjectCategory;
  categoryReason: string;
  questionLanguage: QuestionLanguage;
  messages: SourceMessage[];
  requirements: Requirement[];
  decisions: Record<DecisionKey, Status>;
  applicability: Record<DecisionKey, DecisionApplicability>;
  vague: VagueSpan[];
  conflicts: RequirementConflict[];
  revisions: ProjectRevision[];
  baseline: ScopeBaseline | null;
  scopeChanges: ScopeChangeNotice[];
  risks: ScopeRisk[];
  ambiguities: AmbiguityScenario[];
  readiness: ReadinessReport;
  questions: SmartQuestion[];
  trace: AnalysisTrace;
  review: Review;
  /** Statements the client corrected later ("Initially I said..."), shown struck through. */
  replaced?: ReplacedStatement[];
  /** The freelancer's prices and wording for the quote-ready proposal. */
  proposal?: ProposalInputs;
};

export type ProposalExtraLine = { id: string; title: string; amount: number | null };

/** What the freelancer typed into the proposal. Saved with the workspace in this browser only. */
export type ProposalInputs = {
  currency: string;
  prices: Record<string, number | null>;
  notes: Record<string, string>;
  extras: ProposalExtraLine[];
  freelancerName?: string;
  clientName?: string;
};
