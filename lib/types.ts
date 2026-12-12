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

/** A request that could hurt people or break the law if built as asked. Never Confirmed scope. */
export type SeriousRiskKind =
  | 'adult_content'
  | 'no_age_check'
  | 'no_identity_check'
  | 'no_consent_check'
  | 'no_reporting'
  | 'no_moderation'
  | 'tracking_without_consent'
  | 'hide_from_payment_provider'
  | 'copied_legal_text'
  | 'legal_left_to_builder'
  | 'copyright_undecided'
  | 'checks_switched_off';

export type SeriousRisk = {
  id: string;
  kind: SeriousRiskKind;
  title: string;
  /** Why this matters, in plain words. */
  why: string;
  /** What to ask the client. */
  ask: string;
  askHinglish: string;
  /** The client's own words, copied exactly. */
  quote: string;
  messageId: string;
  /** A deceptive ask: the builder should not agree to it at all. */
  doNotAgree?: boolean;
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
  /** Freelancer's Accept / Defer / Reject on changes since the client-acknowledged proposal, by requirement id. */
  scopeDecisions?: Record<string, 'ACCEPTED' | 'DEFERRED' | 'REJECTED'>;
  /** Brand and inspiration the client shared on the answer page (never guessed). */
  creative?: CreativeKit;
  /** Links to the freelancer's own past websites, offered to the client to pick from. */
  pastWork?: string[];
};

export type ClientImageKind = 'brand' | 'inspo';

/** A small picture the client uploaded through a signed-in (cloud) answer link. */
export type ClientImage = {
  id: string;
  projectId: string;
  sessionId: string;
  kind: ClientImageKind;
  dataUrl: string;
  bytes: number;
  createdAt: string;
};

export type CreativeKit = {
  brand?: string;
  brandPhotosLink?: string;
  inspoLinks: string[];
  styles: string[];
  palette?: string;
  customColour?: string;
  pastWorkLiked: string[];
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

// --- BriefReady 3.0 Collaboration, Proposal Lifecycle & Intelligence Contracts ---

export type CollaborationProjectStatus =
  | 'DRAFT'
  | 'CLARIFYING'
  | 'READY_FOR_REVIEW'
  | 'PROPOSAL_SENT'
  | 'ACKNOWLEDGED'
  | 'ARCHIVED';

export type CollaborationProject = {
  id: string;
  ownerId: string;
  title: string;
  status: CollaborationProjectStatus;
  currentRevisionId: string;
  baselineRevisionId?: string;
  acknowledgedProposalId?: string;
  workspace: ProjectWorkspaceState;
  createdAt: string;
  updatedAt: string;
};

export type QuestionType =
  | 'TEXT'
  | 'SINGLE_CHOICE'
  | 'MULTIPLE_CHOICE'
  | 'NUMBER'
  | 'CURRENCY'
  | 'DATE'
  | 'YES_NO';

export type QuestionOption = {
  id: string;
  label: string;
  value: string;
};

export type QuestionDependency = {
  parentQuestionId: string;
  equals?: string | boolean;
  inValues?: string[];
};

export type ClarificationQuestion = {
  id: string;
  projectId: string;
  revisionId: string;
  text: string;
  type: QuestionType;
  required: boolean;
  options?: QuestionOption[];
  requirementIds: string[];
  decisionKeys: DecisionKey[];
  priority: 'CRITICAL' | 'HIGH' | 'NORMAL';
  priorityRank: number;
  dependsOn?: QuestionDependency[];
  status: 'OPEN' | 'ANSWERED' | 'RESOLVED' | 'NEEDS_FOLLOW_UP';
  whyItMatters?: string;
  language: QuestionLanguage;
  allowsUndecided?: boolean;
};

export type ShareSessionScope = 'CLARIFICATION' | 'PROPOSAL';

export type ShareSession = {
  id: string;
  projectId: string;
  revisionId: string;
  scope: ShareSessionScope;
  proposalId?: string;
  questionIds: string[];
  tokenHash: string;
  status: 'ACTIVE' | 'PARTIAL' | 'COMPLETED' | 'EXPIRED' | 'REVOKED';
  createdAt: string;
  expiresAt: string;
  revokedAt?: string;
  lastSubmittedAt?: string;
};

export type ClientAnswerValue = {
  undecided?: boolean;
  choice?: string;
  choices?: string[];
  text?: string;
  amount?: number;
  rangeMax?: number;
  currency?: string;
  budgetMode?: 'FIXED' | 'MAX' | 'RANGE' | 'UNDECIDED';
  date?: string;
  yesNo?: boolean;
};

export type ClientResponse = {
  id: string;
  submissionId: string;
  projectId: string;
  sessionId: string;
  questionId: string;
  value: string | string[] | number | boolean;
  structuredValue?: ClientAnswerValue;
  submittedAt: string;
  status: 'RECEIVED' | 'PROCESSING' | 'RECONCILED' | 'NEEDS_REVIEW' | 'FAILED';
  normalizedText?: string;
  reconciliationNote?: string;
};

export type ProposalSnapshotItem = {
  key: string;
  group: 'now' | 'assumption' | 'excluded';
  decisionKey: DecisionKey | 'other';
  title: string;
  quote: string | null;
  note?: string;
  addedByYou?: boolean;
  amountMinorUnits: number | null;
};

export type ProposalSnapshotStatus =
  | 'DRAFT'
  | 'ISSUED'
  | 'ACKNOWLEDGED'
  | 'SUPERSEDED'
  | 'WITHDRAWN';

export type ProposalSnapshotTerm = {
  decisionKey: DecisionKey;
  label: string;
  value: string;
  quote: string | null;
  settled: boolean;
};

export type ProposalSnapshot = {
  id: string;
  projectId: string;
  revisionId: string;
  version: number;
  currency: string;
  items: ProposalSnapshotItem[];
  nowMinorUnits: number;
  assumptionMinorUnits: number;
  totalMinorUnits: number;
  exclusions: string[];
  deferredItems: string[];
  pendingClarifications: string[];
  acceptanceCriteria: string[];
  terms: ProposalSnapshotTerm[];
  budgetWarning?: string;
  clientName?: string;
  freelancerName?: string;
  integrityHash: string;
  status: ProposalSnapshotStatus;
  createdAt: string;
  issuedAt?: string;
};

export type ScopeAcknowledgment = {
  id: string;
  projectId: string;
  proposalId: string;
  proposalVersion: number;
  proposalHash: string;
  sessionId: string;
  acknowledgedAt: string;
  acknowledgmentText: string;
  clientNote?: string;
  status: 'ACKNOWLEDGED';
};

export type ScopeChangeTaxonomy =
  | 'NEW_REQUIREMENT'
  | 'REMOVED_REQUIREMENT'
  | 'MODIFIED_REQUIREMENT'
  | 'CLARIFIED_REQUIREMENT'
  | 'CHANGED_CONSTRAINT'
  | 'CONFLICTING_REQUIREMENT'
  | 'DEFERRED_REQUIREMENT'
  | 'REACTIVATED_REQUIREMENT'
  | 'UNCHANGED';

export type ScopeChangeDecisionStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'DEFERRED';

export type ScopeChangeDiffItem = {
  id: string;
  kind: ScopeChangeTaxonomy;
  decisionKey: DecisionKey | 'other';
  normalizedKey: string;
  previousSummary?: string;
  currentSummary: string;
  evidenceQuotes: string[];
  affectedDecisions: DecisionKey[];
  qualitativeImpact: string;
  decisionStatus: ScopeChangeDecisionStatus;
};

export type RequirementDependencyRule = {
  id: string;
  triggerKeys: string[];
  relatedDecisionKeys: string[];
  condition?: string;
  explanation: string;
  clarificationTemplates: string[];
  priority: 'CRITICAL' | 'HIGH' | 'NORMAL';
};

export type DiscoveredDependency = {
  ruleId: string;
  triggerRequirementId: string;
  triggerStatement: string;
  triggerQuote?: string;
  relatedDecisionKeys: string[];
  explanation: string;
  suggestedQuestions: string[];
  priority: 'CRITICAL' | 'HIGH' | 'NORMAL';
  suppressedReason?: string;
};

export type AcceptanceCriterionKind =
  | 'FUNCTIONAL'
  | 'NON_FUNCTIONAL'
  | 'SUBJECTIVE_PREFERENCE'
  | 'CLIENT_CONFIRMED'
  | 'PROPOSED_TEST';

export type AcceptanceCriterionItem = {
  id: string;
  kind: AcceptanceCriterionKind;
  statement: string;
  quote?: string;
  measurable: boolean;
  adopted: boolean;
  requiresClientConfirmation: boolean;
};

export type FeasibilityWarningCategory =
  | 'LOGICAL_CONTRADICTION'
  | 'ARCHITECTURAL_DEPENDENCY'
  | 'FEASIBILITY_CONCERN'
  | 'MISSING_TECHNICAL_DECISION'
  | 'SECURITY_CONCERN'
  | 'OPERATIONAL_RESPONSIBILITY';

export type FeasibilityWarning = {
  id: string;
  category: FeasibilityWarningCategory;
  severity: RiskSeverity;
  requirementIds: string[];
  sourceEvidence: string[];
  title: string;
  explanation: string;
  consequence: string;
  suggestedClarification: string;
  resolutionCondition: string;
};
