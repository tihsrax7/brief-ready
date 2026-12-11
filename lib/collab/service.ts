import { getFirebaseAdminProblem, verifyFirebaseOwnerToken, type OwnerTokenVerifier, type VerifiedOwner } from '../firebase/admin';
import type {
  ClarificationQuestion,
  ClientAnswerValue,
  CollaborationProject,
  ProposalInputs,
  ProposalSnapshot,
  ShareSession,
  ShareSessionScope,
} from '../types';
import { createProposalSnapshot, compareScopeAgainstProposal } from './proposal-lifecycle';
import { buildClarificationQuestions, reconcilePortalResponses } from './reconcile';
import {
  AcknowledgeProposalRequestSchema,
  CreateProjectRequestSchema,
  CreateShareSessionRequestSchema,
  IssueProposalRequestSchema,
  ProjectIdParamSchema,
  ScopeChangeActionSchema,
  ShareTokenParamSchema,
  SubmitShareResponsesRequestSchema,
  UpdateProjectRequestSchema,
} from './schemas';
import type { CollabStore, ProjectBundle } from './store';
import { getCollabStore } from './store-factory';
import {
  generateCollabId,
  generateShareToken,
  hashShareToken,
  verifyProposalIntegrityHash,
} from './tokens';
import { setCreativeInWorkspace, updateRequirementStatusInWorkspace } from '../workspace';
import {
  cleanLinks,
  MAX_PAST_WORK,
  imageDataUrlBytes,
  isKitEmpty,
  MAX_IMAGES_PER_KIND,
  UploadImageRequestSchema,
} from '../creative';

export type ServiceResponse<T = Record<string, unknown>> = {
  status: number;
  json: T | { error: string; code?: string };
};

export type ServiceDeps = {
  store?: CollabStore | null;
  verifyOwner?: OwnerTokenVerifier;
  now?: () => Date;
};

function resolveDeps(deps?: ServiceDeps) {
  const store = deps?.store !== undefined ? deps.store : getCollabStore();
  const verifyOwner = deps?.verifyOwner ?? verifyFirebaseOwnerToken;
  const now = deps?.now ?? (() => new Date());
  return { store, verifyOwner, now };
}

export async function authenticateOwner(
  authHeader: string | null,
  deps?: ServiceDeps,
): Promise<{ ok: true; owner: VerifiedOwner } | { ok: false; response: ServiceResponse }> {
  const { store, verifyOwner } = resolveDeps(deps);
  if (!store) {
    return {
      ok: false,
      response: {
        status: 503,
        json: {
          error: getFirebaseAdminProblem()
            ? 'Cloud sync is switched on but its server key could not be read. Your work is still saved in this browser.'
            : 'Cloud collaboration is not configured on this server. Local-only mode remains available.',
          code: 'CLOUD_NOT_CONFIGURED',
          ...(getFirebaseAdminProblem() ? { problem: getFirebaseAdminProblem() } : {}),
        },
      },
    };
  }
  const match = /^Bearer\s+(.+)$/i.exec(authHeader?.trim() ?? '');
  if (!match?.[1]) {
    return { ok: false, response: { status: 401, json: { error: 'Authentication required.' } } };
  }
  const owner = await verifyOwner(match[1]);
  if (!owner) {
    return { ok: false, response: { status: 401, json: { error: 'Invalid or expired authentication token.' } } };
  }
  return { ok: true, owner };
}

function isSessionExpired(session: ShareSession, now: Date): boolean {
  return Date.parse(session.expiresAt) <= now.getTime();
}

function deriveProjectStatus(
  project: CollaborationProject,
  sessions: ShareSession[],
  proposals: ProposalSnapshot[],
): CollaborationProject['status'] {
  if (project.status === 'ARCHIVED') return 'ARCHIVED';
  if (proposals.some((p) => p.status === 'ACKNOWLEDGED')) return 'ACKNOWLEDGED';
  if (proposals.some((p) => p.status === 'ISSUED')) return 'PROPOSAL_SENT';
  if (
    project.workspace.readiness.state === 'READY_FOR_REVIEW' ||
    project.workspace.readiness.state === 'READY_FOR_APPROVAL'
  ) {
    return 'READY_FOR_REVIEW';
  }
  if (sessions.some((s) => s.status === 'ACTIVE' || s.status === 'PARTIAL')) {
    return 'CLARIFYING';
  }
  return 'DRAFT';
}

export async function listOwnerProjects(
  authHeader: string | null,
  deps?: ServiceDeps,
): Promise<ServiceResponse> {
  const auth = await authenticateOwner(authHeader, deps);
  if (!auth.ok) return auth.response;
  const { store } = resolveDeps(deps);
  const projects = await store!.listProjectsByOwner(auth.owner.uid);
  return {
    status: 200,
    json: {
      projects: projects.map((p) => ({
        id: p.id,
        title: p.title,
        status: p.status,
        currentRevisionId: p.currentRevisionId,
        clarityConfirmed: p.workspace.readiness.clarityScore.confirmed,
        readinessState: p.workspace.readiness.state,
        updatedAt: p.updatedAt,
      })),
    },
  };
}

export async function createCollabProject(
  authHeader: string | null,
  body: unknown,
  deps?: ServiceDeps,
): Promise<ServiceResponse> {
  const auth = await authenticateOwner(authHeader, deps);
  if (!auth.ok) return auth.response;
  const parsed = CreateProjectRequestSchema.safeParse(body);
  if (!parsed.success) {
    return { status: 400, json: { error: 'Invalid project payload.' } };
  }

  const { store, now } = resolveDeps(deps);
  const ts = now().toISOString();
  const projectId = generateCollabId('proj');
  const workspace = parsed.data.workspace as CollaborationProject['workspace'];
  const latestRev = workspace.revisions[workspace.revisions.length - 1]!;

  const project: CollaborationProject = {
    id: projectId,
    ownerId: auth.owner.uid,
    title: parsed.data.title,
    status:
      workspace.readiness.state === 'READY_FOR_REVIEW' ||
      workspace.readiness.state === 'READY_FOR_APPROVAL'
        ? 'READY_FOR_REVIEW'
        : 'DRAFT',
    currentRevisionId: latestRev.id,
    ...(workspace.baseline ? { baselineRevisionId: workspace.baseline.revisionId } : {}),
    workspace,
    createdAt: ts,
    updatedAt: ts,
  };

  const questions = buildClarificationQuestions({
    projectId,
    revisionId: latestRev.id,
    workspace,
  });

  await store!.createProject({
    project,
    initialRevision: latestRev,
    questions,
  });

  const bundle = await store!.getProjectBundle(projectId);
  return { status: 201, json: { project, bundle } };
}

async function authorizeOwnerProject(
  authHeader: string | null,
  projectIdRaw: string,
  deps?: ServiceDeps,
): Promise<
  | { ok: true; owner: VerifiedOwner; bundle: ProjectBundle; store: CollabStore; now: () => Date }
  | { ok: false; response: ServiceResponse }
> {
  const auth = await authenticateOwner(authHeader, deps);
  if (!auth.ok) return auth.response ? { ok: false, response: auth.response } : auth;

  const idCheck = ProjectIdParamSchema.safeParse(projectIdRaw);
  if (!idCheck.success) {
    return { ok: false, response: { status: 400, json: { error: 'Invalid project identifier.' } } };
  }

  const { store, now } = resolveDeps(deps);
  const bundle = await store!.getProjectBundle(idCheck.data);
  if (!bundle) {
    return { ok: false, response: { status: 404, json: { error: 'Project not found.' } } };
  }
  if (bundle.project.ownerId !== auth.owner.uid) {
    return { ok: false, response: { status: 403, json: { error: 'Access denied.' } } };
  }
  return { ok: true, owner: auth.owner, bundle, store: store!, now };
}

export async function getOwnerProjectBundle(
  authHeader: string | null,
  projectId: string,
  deps?: ServiceDeps,
): Promise<ServiceResponse> {
  const auth = await authorizeOwnerProject(authHeader, projectId, deps);
  if (!auth.ok) return auth.response;

  const { bundle } = auth;
  const activeAck = bundle.acknowledgments[bundle.acknowledgments.length - 1];
  const ackProposal = activeAck
    ? bundle.proposals.find((p) => p.id === activeAck.proposalId)
    : bundle.proposals[bundle.proposals.length - 1];

  const scopeDiffs = ackProposal
    ? compareScopeAgainstProposal(ackProposal, bundle.project.workspace)
    : [];

  const clientImages = await auth.store.listClientImages(projectId);

  return {
    status: 200,
    json: {
      ...bundle,
      scopeDiffs,
      clientImages,
    },
  };
}

export async function updateOwnerProject(
  authHeader: string | null,
  projectId: string,
  body: unknown,
  deps?: ServiceDeps,
): Promise<ServiceResponse> {
  const auth = await authorizeOwnerProject(authHeader, projectId, deps);
  if (!auth.ok) return auth.response;

  const parsed = UpdateProjectRequestSchema.safeParse(body);
  if (!parsed.success) {
    return { status: 400, json: { error: 'Invalid update payload.' } };
  }

  const { bundle, store, now } = auth;
  if (
    parsed.data.expectedRevisionId &&
    parsed.data.expectedRevisionId !== bundle.project.currentRevisionId
  ) {
    return {
      status: 409,
      json: {
        error: 'Project was updated on another device or client submission. Refresh before saving.',
        code: 'STALE_REVISION',
      },
    };
  }

  const incoming = parsed.data.workspace as CollaborationProject['workspace'] | undefined;
  // What the client shared through the link lives on the server copy; never drop it when a
  // freelancer's browser saves an older copy of the workspace.
  const nextWorkspace = incoming
    ? setCreativeInWorkspace(incoming, bundle.project.workspace.creative ?? null)
    : bundle.project.workspace;
  const latestRev = nextWorkspace.revisions[nextWorkspace.revisions.length - 1]!;
  const isNewRev = !bundle.revisions.some((r) => r.id === latestRev.id);

  const questions =
    isNewRev || nextWorkspace !== bundle.project.workspace
      ? buildClarificationQuestions({
          projectId: bundle.project.id,
          revisionId: latestRev.id,
          workspace: nextWorkspace,
        })
      : bundle.questions;

  const updated = await store.updateProjectWorkspace({
    projectId: bundle.project.id,
    ...(parsed.data.title ? { title: parsed.data.title } : {}),
    status: parsed.data.status ?? deriveProjectStatus(bundle.project, bundle.sessions, bundle.proposals),
    workspace: nextWorkspace,
    currentRevisionId: latestRev.id,
    ...(nextWorkspace.baseline ? { baselineRevisionId: nextWorkspace.baseline.revisionId } : {}),
    ...(isNewRev ? { newRevision: latestRev } : {}),
    questions,
    updatedAt: now().toISOString(),
  });

  return { status: 200, json: { project: updated, questions } };
}

export async function deleteOwnerProject(
  authHeader: string | null,
  projectId: string,
  deps?: ServiceDeps,
): Promise<ServiceResponse> {
  const auth = await authorizeOwnerProject(authHeader, projectId, deps);
  if (!auth.ok) return auth.response;
  const deleted = await auth.store.deleteProject(auth.bundle.project.id);
  return deleted
    ? { status: 200, json: { deleted: true } }
    : { status: 404, json: { error: 'Project not found.' } };
}

export async function createShareSessionForProject(
  authHeader: string | null,
  projectId: string,
  body: unknown,
  deps?: ServiceDeps,
): Promise<ServiceResponse> {
  const auth = await authorizeOwnerProject(authHeader, projectId, deps);
  if (!auth.ok) return auth.response;

  const parsed = CreateShareSessionRequestSchema.safeParse(body);
  if (!parsed.success) {
    return { status: 400, json: { error: 'Invalid share session request.' } };
  }

  const { bundle, store, now } = auth;
  const scope: ShareSessionScope = parsed.data.scope;
  const tsNow = now();
  const expiresAt = new Date(tsNow.getTime() + parsed.data.expiresInHours * 3_600_000).toISOString();

  let questionIds: string[] = [];
  let proposalId: string | undefined;

  if (scope === 'CLARIFICATION') {
    const openQs = bundle.questions.filter(
      (q) => q.status === 'OPEN' || q.status === 'NEEDS_FOLLOW_UP',
    );
    const requested = parsed.data.questionIds;
    if (requested && requested.length > 0) {
      const validIds = new Set(bundle.questions.map((q) => q.id));
      const invalid = requested.filter((id) => !validIds.has(id));
      if (invalid.length > 0) {
        return { status: 400, json: { error: 'One or more question IDs do not belong to this project.' } };
      }
      questionIds = requested;
    } else {
      questionIds = openQs.map((q) => q.id);
    }
    if (questionIds.length === 0) {
      return { status: 400, json: { error: 'No open clarification questions to share.' } };
    }
  } else {
    proposalId = parsed.data.proposalId!;
    const prop = await store.getProposal(bundle.project.id, proposalId);
    if (!prop || prop.status === 'WITHDRAWN' || prop.status === 'SUPERSEDED') {
      return { status: 400, json: { error: 'Proposal is not available for client sharing.' } };
    }
  }

  const rawToken = generateShareToken();
  const tokenHash = hashShareToken(rawToken);
  const session: ShareSession = {
    id: generateCollabId('sess'),
    projectId: bundle.project.id,
    revisionId: bundle.project.currentRevisionId,
    scope,
    ...(proposalId ? { proposalId } : {}),
    questionIds,
    tokenHash,
    status: 'ACTIVE',
    createdAt: tsNow.toISOString(),
    expiresAt,
  };

  await store.createShareSession(session);
  if (scope === 'CLARIFICATION' && bundle.project.status === 'DRAFT') {
    await store.updateProjectWorkspace({
      projectId: bundle.project.id,
      status: 'CLARIFYING',
      workspace: bundle.project.workspace,
      currentRevisionId: bundle.project.currentRevisionId,
      questions: bundle.questions,
      updatedAt: tsNow.toISOString(),
    });
  }

  return {
    status: 201,
    json: {
      session: {
        id: session.id,
        projectId: session.projectId,
        revisionId: session.revisionId,
        scope: session.scope,
        proposalId: session.proposalId,
        questionIds: session.questionIds,
        status: session.status,
        createdAt: session.createdAt,
        expiresAt: session.expiresAt,
      },
      // Returned once upon creation; never persisted in plaintext.
      token: rawToken,
      sharePath: scope === 'PROPOSAL' ? `/proposal/${rawToken}` : `/answer?t=${rawToken}`,
    },
  };
}

export async function revokeShareSessionForProject(
  authHeader: string | null,
  projectId: string,
  sessionId: string,
  deps?: ServiceDeps,
): Promise<ServiceResponse> {
  const auth = await authorizeOwnerProject(authHeader, projectId, deps);
  if (!auth.ok) return auth.response;

  const session = await auth.store.getShareSessionById(sessionId);
  if (!session || session.projectId !== auth.bundle.project.id) {
    return { status: 404, json: { error: 'Share session not found.' } };
  }

  const updated = await auth.store.updateShareSessionStatus(session.id, {
    status: 'REVOKED',
    revokedAt: auth.now().toISOString(),
  });
  return { status: 200, json: { session: updated } };
}

async function resolvePublicSession(
  rawToken: string,
  expectedScope: ShareSessionScope,
  deps?: ServiceDeps,
): Promise<
  | { ok: true; session: ShareSession; project: CollaborationProject; store: CollabStore; now: () => Date }
  | { ok: false; response: ServiceResponse }
> {
  const { store, now } = resolveDeps(deps);
  if (!store) {
    return {
      ok: false,
      response: { status: 503, json: { error: 'This link is not working right now. Please ask your freelancer to send it again.' } },
    };
  }
  const tokenCheck = ShareTokenParamSchema.safeParse(rawToken);
  if (!tokenCheck.success) {
    return { ok: false, response: { status: 404, json: { error: 'Share link is invalid.' } } };
  }
  const session = await store.getShareSessionByTokenHash(hashShareToken(tokenCheck.data));
  if (!session) {
    return { ok: false, response: { status: 404, json: { error: 'Share link is invalid or unavailable.' } } };
  }
  if (session.scope !== expectedScope) {
    return {
      ok: false,
      response: { status: 403, json: { error: 'This link is not authorized for this action.' } },
    };
  }
  if (session.status === 'REVOKED') {
    return { ok: false, response: { status: 410, json: { error: 'This link has been revoked by the freelancer.' } } };
  }
  const currentTime = now();
  if (session.status === 'EXPIRED' || isSessionExpired(session, currentTime)) {
    if (session.status !== 'EXPIRED') {
      await store.updateShareSessionStatus(session.id, { status: 'EXPIRED' });
    }
    return { ok: false, response: { status: 410, json: { error: 'This link has expired.' } } };
  }

  const project = await store.getProject(session.projectId);
  if (!project) {
    return { ok: false, response: { status: 404, json: { error: 'Project is no longer available.' } } };
  }
  return { ok: true, session, project, store, now };
}

export async function getClientClarificationSession(
  rawToken: string,
  deps?: ServiceDeps,
): Promise<ServiceResponse> {
  const resolved = await resolvePublicSession(rawToken, 'CLARIFICATION', deps);
  if (!resolved.ok) return resolved.response;

  const { session, project, store } = resolved;
  const allQuestions = await store.listQuestions(project.id);
  const allowedIds = new Set(session.questionIds);
  const selectedQuestions: ClarificationQuestion[] = allQuestions.filter((q) =>
    allowedIds.has(q.id),
  );
  const priorResponses = (await store.listResponses(project.id)).filter(
    (r) => r.sessionId === session.id,
  );

  // Strictly sanitize output: never expose raw source messages, traces, or pricing.
  return {
    status: 200,
    json: {
      session: {
        id: session.id,
        status: session.status,
        expiresAt: session.expiresAt,
      },
      projectTitle: project.title,
      language: project.workspace.questionLanguage,
      freelancerName: project.workspace.proposal?.freelancerName,
      pastWork: cleanLinks(project.workspace.pastWork ?? [], MAX_PAST_WORK),
      questions: selectedQuestions,
      priorResponses: priorResponses.map((r) => ({
        questionId: r.questionId,
        value: r.value,
        structuredValue: r.structuredValue,
        status: r.status,
      })),
    },
  };
}

export async function submitClientClarificationResponses(
  rawToken: string,
  body: unknown,
  deps?: ServiceDeps,
): Promise<ServiceResponse> {
  const resolved = await resolvePublicSession(rawToken, 'CLARIFICATION', deps);
  if (!resolved.ok) return resolved.response;

  const parsed = SubmitShareResponsesRequestSchema.safeParse(body);
  if (!parsed.success) {
    return { status: 400, json: { error: 'Invalid response submission.' } };
  }

  const { session, project, store, now } = resolved;
  const { submissionId, answers, markComplete, creative } = parsed.data;
  const kit = creative && !isKitEmpty(creative) ? creative : null;

  // Idempotency check before processing
  if (await store.hasSubmission(project.id, submissionId)) {
    return {
      status: 200,
      json: {
        duplicate: true,
        sessionStatus: session.status,
        message: 'Answers already received.',
      },
    };
  }

  const allowedQuestionIds = new Set(session.questionIds);
  const invalidIds = answers.filter((a) => !allowedQuestionIds.has(a.questionId));
  if (invalidIds.length > 0) {
    return {
      status: 403,
      json: { error: 'One or more questions are outside this clarification session.' },
    };
  }

  const allQuestions = await store.listQuestions(project.id);
  const submittedAt = now().toISOString();

  // Only brand and inspos, no answers: save them on the workspace without a new version.
  if (answers.length === 0) {
    if (!kit) {
      return { status: 400, json: { error: 'Answer at least one question or share something about your brand.' } };
    }
    await store.updateProjectWorkspace({
      projectId: project.id,
      workspace: setCreativeInWorkspace(project.workspace, kit),
      currentRevisionId: project.currentRevisionId,
      questions: allQuestions,
      updatedAt: submittedAt,
    });
    if (markComplete) {
      await store.updateShareSessionStatus(session.id, { status: 'COMPLETED', lastSubmittedAt: submittedAt });
    }
    return {
      status: 200,
      json: { duplicate: false, sessionStatus: markComplete ? 'COMPLETED' : session.status, reconciledCount: 0, needsReviewCount: 0 },
    };
  }

  const reconciled = reconcilePortalResponses({
    projectId: project.id,
    sessionId: session.id,
    submissionId,
    workspace: project.workspace,
    questions: allQuestions,
    submittedAnswers: answers.map((a) => ({
      questionId: a.questionId,
      value: a.value,
      ...(a.structuredValue ? { structuredValue: a.structuredValue as ClientAnswerValue } : {}),
    })),
    submittedAt,
  });

  const latestRev =
    reconciled.nextWorkspace.revisions[reconciled.nextWorkspace.revisions.length - 1]!;
  const sessionQuestionsAfter = reconciled.updatedQuestions.filter((q) =>
    allowedQuestionIds.has(q.id),
  );
  const allSessionQuestionsAnswered = sessionQuestionsAfter.every((q) => q.status !== 'OPEN');
  const nextSessionStatus: ShareSession['status'] =
    markComplete || allSessionQuestionsAnswered ? 'COMPLETED' : 'PARTIAL';

  const proposals = await store.listProposals(project.id);
  const sessions = (await store.getProjectBundle(project.id))?.sessions ?? [session];
  if (kit) reconciled.nextWorkspace = setCreativeInWorkspace(reconciled.nextWorkspace, kit);
  const updatedProject: CollaborationProject = {
    ...project,
    workspace: reconciled.nextWorkspace,
    currentRevisionId: latestRev.id,
    updatedAt: submittedAt,
    status: deriveProjectStatus(
      { ...project, workspace: reconciled.nextWorkspace },
      sessions.map((s) => (s.id === session.id ? { ...s, status: nextSessionStatus } : s)),
      proposals,
    ),
  };

  const txResult = await store.recordClientSubmission({
    projectId: project.id,
    sessionId: session.id,
    submissionId,
    responses: reconciled.responses,
    updatedQuestions: reconciled.updatedQuestions,
    updatedProject,
    newRevision: latestRev,
    sessionStatus: nextSessionStatus,
    submittedAt,
  });

  return {
    status: 200,
    json: {
      duplicate: txResult.duplicate,
      sessionStatus: nextSessionStatus,
      reconciledCount: reconciled.responses.filter((r) => r.status === 'RECONCILED').length,
      needsReviewCount: reconciled.responses.filter((r) => r.status === 'NEEDS_REVIEW').length,
    },
  };
}

export async function issueProposalForProject(
  authHeader: string | null,
  projectId: string,
  body: unknown,
  deps?: ServiceDeps,
): Promise<ServiceResponse> {
  const auth = await authorizeOwnerProject(authHeader, projectId, deps);
  if (!auth.ok) return auth.response;

  const parsed = IssueProposalRequestSchema.safeParse(body);
  if (!parsed.success) {
    return { status: 400, json: { error: 'Invalid proposal pricing payload.' } };
  }

  const { bundle, store, now } = auth;
  const inputs: ProposalInputs = {
    currency: parsed.data.currency,
    prices: parsed.data.prices,
    notes: parsed.data.notes,
    extras: parsed.data.extras,
    ...(parsed.data.clientName ? { clientName: parsed.data.clientName } : {}),
    ...(parsed.data.freelancerName ? { freelancerName: parsed.data.freelancerName } : {}),
  };

  const nextVersion =
    bundle.proposals.reduce((max, p) => Math.max(max, p.version), 0) + 1;
  const ts = now().toISOString();

  const snapshot = createProposalSnapshot({
    projectId: bundle.project.id,
    revisionId: bundle.project.currentRevisionId,
    version: nextVersion,
    workspace: bundle.project.workspace,
    inputs,
    acceptanceCriteria: parsed.data.acceptanceCriteria,
    issueImmediately: parsed.data.issueImmediately,
    createdAt: ts,
  });

  const supersedeIds = parsed.data.issueImmediately
    ? bundle.proposals.filter((p) => p.status === 'ISSUED').map((p) => p.id)
    : [];

  await store.saveProposalSnapshot({
    proposal: snapshot,
    supersedePreviousIds: supersedeIds,
    ...(parsed.data.issueImmediately ? { projectStatus: 'PROPOSAL_SENT' as const } : {}),
    updatedAt: ts,
  });

  return { status: 201, json: { proposal: snapshot } };
}

export async function getClientProposalSession(
  rawToken: string,
  deps?: ServiceDeps,
): Promise<ServiceResponse> {
  const resolved = await resolvePublicSession(rawToken, 'PROPOSAL', deps);
  if (!resolved.ok) return resolved.response;

  const { session, project, store } = resolved;
  const proposal = session.proposalId
    ? await store.getProposal(project.id, session.proposalId)
    : null;
  if (!proposal) {
    return { status: 404, json: { error: 'Proposal snapshot not found.' } };
  }
  const acks = await store.listAcknowledgments(project.id);
  const existingAck = acks.find((a) => a.proposalId === proposal.id) ?? null;

  return {
    status: 200,
    json: {
      projectTitle: project.title,
      session: {
        id: session.id,
        status: session.status,
        expiresAt: session.expiresAt,
      },
      proposal,
      hashVerified: verifyProposalIntegrityHash(proposal),
      acknowledgment: existingAck,
    },
  };
}

export async function acknowledgeProposalByShareToken(
  rawToken: string,
  body: unknown,
  deps?: ServiceDeps,
): Promise<ServiceResponse> {
  const resolved = await resolvePublicSession(rawToken, 'PROPOSAL', deps);
  if (!resolved.ok) return resolved.response;

  const parsed = AcknowledgeProposalRequestSchema.safeParse(body);
  if (!parsed.success) {
    return { status: 400, json: { error: 'Explicit scope acknowledgment confirmation is required.' } };
  }

  const { session, project, store, now } = resolved;
  if (session.proposalId !== parsed.data.proposalId) {
    return { status: 403, json: { error: 'Session is not authorized for this proposal.' } };
  }

  const proposal = await store.getProposal(project.id, parsed.data.proposalId);
  if (!proposal) {
    return { status: 404, json: { error: 'Proposal not found.' } };
  }
  if (proposal.status === 'SUPERSEDED' || proposal.status === 'WITHDRAWN') {
    return { status: 409, json: { error: 'This proposal version is no longer active.' } };
  }
  if (
    proposal.version !== parsed.data.proposalVersion ||
    proposal.integrityHash !== parsed.data.proposalHash ||
    !verifyProposalIntegrityHash(proposal)
  ) {
    return {
      status: 409,
      json: { error: 'Proposal version or integrity hash mismatch. Refresh before acknowledging.' },
    };
  }

  const acknowledgedAt = now().toISOString();
  const acknowledgment = {
    id: generateCollabId('ack'),
    projectId: project.id,
    proposalId: proposal.id,
    proposalVersion: proposal.version,
    proposalHash: proposal.integrityHash,
    sessionId: session.id,
    acknowledgedAt,
    acknowledgmentText: parsed.data.acknowledgmentText,
    ...(parsed.data.clientNote ? { clientNote: parsed.data.clientNote } : {}),
    status: 'ACKNOWLEDGED' as const,
  };

  const result = await store.recordAcknowledgment({
    acknowledgment,
    sessionId: session.id,
    updatedAt: acknowledgedAt,
  });

  return {
    status: 200,
    json: {
      alreadyAcknowledged: result.alreadyAcknowledged,
      acknowledgment,
    },
  };
}

export async function handleScopeChangeActionForProject(
  authHeader: string | null,
  projectId: string,
  requirementId: string,
  body: unknown,
  deps?: ServiceDeps,
): Promise<ServiceResponse> {
  const auth = await authorizeOwnerProject(authHeader, projectId, deps);
  if (!auth.ok) return auth.response;

  const parsed = ScopeChangeActionSchema.safeParse(body);
  if (!parsed.success) {
    return { status: 400, json: { error: 'Invalid scope change action.' } };
  }

  const { bundle, store, now } = auth;
  const target = bundle.project.workspace.requirements.find((r) => r.id === requirementId);
  if (!target) {
    return { status: 404, json: { error: 'Requirement not found.' } };
  }

  let nextWorkspace = bundle.project.workspace;
  if (parsed.data.action === 'ACCEPT') {
    nextWorkspace = updateRequirementStatusInWorkspace(nextWorkspace, requirementId, 'CONFIRMED');
  } else if (parsed.data.action === 'DEFER') {
    nextWorkspace = {
      ...nextWorkspace,
      requirements: nextWorkspace.requirements.map((r) =>
        r.id === requirementId
          ? { ...r, deferred: true, introducedAfterBaseline: false, status: 'CONFIRMED' }
          : r,
      ),
    };
    nextWorkspace = updateRequirementStatusInWorkspace(nextWorkspace, requirementId, 'CONFIRMED');
  } else {
    nextWorkspace = {
      ...nextWorkspace,
      requirements: nextWorkspace.requirements.map((r) =>
        r.id === requirementId
          ? { ...r, intent: 'EXCLUDE', introducedAfterBaseline: false, status: 'CONFIRMED' }
          : r,
      ),
    };
    nextWorkspace = updateRequirementStatusInWorkspace(nextWorkspace, requirementId, 'CONFIRMED');
  }

  const choice = parsed.data.action === 'ACCEPT' ? 'ACCEPTED' : parsed.data.action === 'DEFER' ? 'DEFERRED' : 'REJECTED';
  nextWorkspace = {
    ...nextWorkspace,
    scopeDecisions: { ...(nextWorkspace.scopeDecisions ?? {}), [requirementId]: choice },
  };

  const ts = now().toISOString();
  const questions = buildClarificationQuestions({
    projectId: bundle.project.id,
    revisionId: bundle.project.currentRevisionId,
    workspace: nextWorkspace,
  });

  await store.updateProjectWorkspace({
    projectId: bundle.project.id,
    workspace: nextWorkspace,
    currentRevisionId: bundle.project.currentRevisionId,
    questions,
    updatedAt: ts,
  });

  return { status: 200, json: { workspace: nextWorkspace, questions } };
}

/** A client's picture (brand photo or inspo), already shrunk in their browser. */
export async function uploadClientImage(
  rawToken: string,
  body: unknown,
  deps?: ServiceDeps,
): Promise<ServiceResponse> {
  const resolved = await resolvePublicSession(rawToken, 'CLARIFICATION', deps);
  if (!resolved.ok) return resolved.response;

  const parsed = UploadImageRequestSchema.safeParse(body);
  if (!parsed.success) {
    return { status: 400, json: { error: 'Please choose a JPG, PNG or WebP picture.' } };
  }
  if (!/^data:image\/(jpeg|png|webp);base64,/.test(parsed.data.dataUrl)) {
    return { status: 400, json: { error: 'Please choose a JPG, PNG or WebP picture.' } };
  }
  const bytes = imageDataUrlBytes(parsed.data.dataUrl);
  if (bytes === null) {
    return { status: 413, json: { error: 'This picture is too big. Please choose a smaller one.' } };
  }

  const { session, project, store, now } = resolved;
  const existing = (await store.listClientImages(project.id)).filter(
    (img) => img.sessionId === session.id && img.kind === parsed.data.kind,
  );
  if (existing.length >= MAX_IMAGES_PER_KIND) {
    return {
      status: 409,
      json: { error: `You can share up to ${MAX_IMAGES_PER_KIND} pictures here.` },
    };
  }

  const image = {
    id: generateCollabId('img'),
    projectId: project.id,
    sessionId: session.id,
    kind: parsed.data.kind,
    dataUrl: parsed.data.dataUrl,
    bytes,
    createdAt: now().toISOString(),
  };
  await store.saveClientImage(image);
  return { status: 200, json: { id: image.id, kind: image.kind } };
}
