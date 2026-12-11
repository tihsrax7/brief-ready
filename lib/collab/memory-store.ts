import type {
  ClarificationQuestion,
  ClientImage,
  ClientResponse,
  CollaborationProject,
  ProjectRevision,
  ProposalSnapshot,
  ScopeAcknowledgment,
  ShareSession,
} from '../types';
import type { CollabStore, ProjectBundle } from './store';

/**
 * In-memory CollabStore for automated tests and isolated verification.
 * Never claims to persist across restarts or devices.
 */
export class MemoryCollabStore implements CollabStore {
  private projects = new Map<string, CollaborationProject>();
  private revisions = new Map<string, ProjectRevision[]>();
  private questions = new Map<string, ClarificationQuestion[]>();
  private sessions = new Map<string, ShareSession>();
  private responses = new Map<string, ClientResponse[]>();
  private submissions = new Map<string, Set<string>>();
  private proposals = new Map<string, ProposalSnapshot[]>();
  private acknowledgments = new Map<string, ScopeAcknowledgment[]>();
  private images = new Map<string, ClientImage[]>();

  async listProjectsByOwner(ownerId: string): Promise<CollaborationProject[]> {
    return [...this.projects.values()]
      .filter((p) => p.ownerId === ownerId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getProject(projectId: string): Promise<CollaborationProject | null> {
    return this.projects.get(projectId) ?? null;
  }

  async getProjectBundle(projectId: string): Promise<ProjectBundle | null> {
    const project = this.projects.get(projectId);
    if (!project) return null;
    return {
      project,
      revisions: [...(this.revisions.get(projectId) ?? [])],
      questions: [...(this.questions.get(projectId) ?? [])],
      sessions: [...this.sessions.values()].filter((s) => s.projectId === projectId),
      responses: [...(this.responses.get(projectId) ?? [])],
      proposals: [...(this.proposals.get(projectId) ?? [])],
      acknowledgments: [...(this.acknowledgments.get(projectId) ?? [])],
    };
  }

  async createProject(params: {
    project: CollaborationProject;
    initialRevision: ProjectRevision;
    questions: ClarificationQuestion[];
  }): Promise<void> {
    this.projects.set(params.project.id, structuredClone(params.project));
    this.revisions.set(params.project.id, [structuredClone(params.initialRevision)]);
    this.questions.set(params.project.id, structuredClone(params.questions));
    this.responses.set(params.project.id, []);
    this.submissions.set(params.project.id, new Set());
    this.proposals.set(params.project.id, []);
    this.acknowledgments.set(params.project.id, []);
  }

  async updateProjectWorkspace(params: {
    projectId: string;
    title?: string;
    status?: CollaborationProject['status'];
    workspace: CollaborationProject['workspace'];
    currentRevisionId: string;
    baselineRevisionId?: string;
    newRevision?: ProjectRevision;
    questions: ClarificationQuestion[];
    updatedAt: string;
  }): Promise<CollaborationProject | null> {
    const existing = this.projects.get(params.projectId);
    if (!existing) return null;
    const updated: CollaborationProject = {
      ...existing,
      ...(params.title ? { title: params.title } : {}),
      ...(params.status ? { status: params.status } : {}),
      ...(params.baselineRevisionId ? { baselineRevisionId: params.baselineRevisionId } : {}),
      workspace: structuredClone(params.workspace),
      currentRevisionId: params.currentRevisionId,
      updatedAt: params.updatedAt,
    };
    this.projects.set(params.projectId, updated);
    if (params.newRevision) {
      const revs = this.revisions.get(params.projectId) ?? [];
      if (!revs.some((r) => r.id === params.newRevision!.id)) {
        this.revisions.set(params.projectId, [...revs, structuredClone(params.newRevision)]);
      }
    }
    this.questions.set(params.projectId, structuredClone(params.questions));
    return updated;
  }

  async deleteProject(projectId: string): Promise<boolean> {
    if (!this.projects.has(projectId)) return false;
    this.projects.delete(projectId);
    this.revisions.delete(projectId);
    this.questions.delete(projectId);
    this.responses.delete(projectId);
    this.submissions.delete(projectId);
    this.proposals.delete(projectId);
    this.acknowledgments.delete(projectId);
    this.images.delete(projectId);
    for (const [sid, session] of this.sessions.entries()) {
      if (session.projectId === projectId) {
        this.sessions.delete(sid);
      }
    }
    return true;
  }

  async createShareSession(session: ShareSession): Promise<void> {
    this.sessions.set(session.id, structuredClone(session));
  }

  async getShareSessionByTokenHash(tokenHash: string): Promise<ShareSession | null> {
    for (const session of this.sessions.values()) {
      if (session.tokenHash === tokenHash) return structuredClone(session);
    }
    return null;
  }

  async getShareSessionById(sessionId: string): Promise<ShareSession | null> {
    const s = this.sessions.get(sessionId);
    return s ? structuredClone(s) : null;
  }

  async updateShareSessionStatus(
    sessionId: string,
    patch: Partial<Pick<ShareSession, 'status' | 'revokedAt' | 'lastSubmittedAt'>>,
  ): Promise<ShareSession | null> {
    const existing = this.sessions.get(sessionId);
    if (!existing) return null;
    const next: ShareSession = { ...existing, ...patch };
    this.sessions.set(sessionId, next);
    return structuredClone(next);
  }

  async listQuestions(projectId: string): Promise<ClarificationQuestion[]> {
    return structuredClone(this.questions.get(projectId) ?? []);
  }

  async listResponses(projectId: string): Promise<ClientResponse[]> {
    return structuredClone(this.responses.get(projectId) ?? []);
  }

  async hasSubmission(projectId: string, submissionId: string): Promise<boolean> {
    return this.submissions.get(projectId)?.has(submissionId) ?? false;
  }

  async recordClientSubmission(params: {
    projectId: string;
    sessionId: string;
    submissionId: string;
    responses: ClientResponse[];
    updatedQuestions: ClarificationQuestion[];
    updatedProject: CollaborationProject;
    newRevision: ProjectRevision;
    sessionStatus: ShareSession['status'];
    submittedAt: string;
  }): Promise<{ duplicate: boolean }> {
    const subs = this.submissions.get(params.projectId) ?? new Set<string>();
    if (subs.has(params.submissionId)) {
      return { duplicate: true };
    }
    subs.add(params.submissionId);
    this.submissions.set(params.projectId, subs);

    const existingResponses = this.responses.get(params.projectId) ?? [];
    this.responses.set(params.projectId, [...existingResponses, ...structuredClone(params.responses)]);
    this.questions.set(params.projectId, structuredClone(params.updatedQuestions));
    this.projects.set(params.projectId, structuredClone(params.updatedProject));

    const revs = this.revisions.get(params.projectId) ?? [];
    this.revisions.set(params.projectId, [...revs, structuredClone(params.newRevision)]);

    const session = this.sessions.get(params.sessionId);
    if (session) {
      this.sessions.set(params.sessionId, {
        ...session,
        status: params.sessionStatus,
        lastSubmittedAt: params.submittedAt,
      });
    }
    return { duplicate: false };
  }

  async listProposals(projectId: string): Promise<ProposalSnapshot[]> {
    return structuredClone(this.proposals.get(projectId) ?? []);
  }

  async getProposal(projectId: string, proposalId: string): Promise<ProposalSnapshot | null> {
    const found = (this.proposals.get(projectId) ?? []).find((p) => p.id === proposalId);
    return found ? structuredClone(found) : null;
  }

  async saveProposalSnapshot(params: {
    proposal: ProposalSnapshot;
    supersedePreviousIds: string[];
    projectStatus?: CollaborationProject['status'];
    updatedAt: string;
  }): Promise<void> {
    const list = (this.proposals.get(params.proposal.projectId) ?? []).map((p) =>
      params.supersedePreviousIds.includes(p.id) && p.status === 'ISSUED'
        ? { ...p, status: 'SUPERSEDED' as const }
        : p,
    );
    this.proposals.set(params.proposal.projectId, [...list, structuredClone(params.proposal)]);

    if (params.projectStatus) {
      const project = this.projects.get(params.proposal.projectId);
      if (project) {
        this.projects.set(project.id, {
          ...project,
          status: params.projectStatus,
          updatedAt: params.updatedAt,
        });
      }
    }
  }

  async listAcknowledgments(projectId: string): Promise<ScopeAcknowledgment[]> {
    return structuredClone(this.acknowledgments.get(projectId) ?? []);
  }

  async recordAcknowledgment(params: {
    acknowledgment: ScopeAcknowledgment;
    sessionId: string;
    updatedAt: string;
  }): Promise<{ alreadyAcknowledged: boolean }> {
    const acks = this.acknowledgments.get(params.acknowledgment.projectId) ?? [];
    if (acks.some((a) => a.proposalId === params.acknowledgment.proposalId)) {
      return { alreadyAcknowledged: true };
    }
    this.acknowledgments.set(params.acknowledgment.projectId, [
      ...acks,
      structuredClone(params.acknowledgment),
    ]);

    const proposals = (this.proposals.get(params.acknowledgment.projectId) ?? []).map((p) =>
      p.id === params.acknowledgment.proposalId ? { ...p, status: 'ACKNOWLEDGED' as const } : p,
    );
    this.proposals.set(params.acknowledgment.projectId, proposals);

    const project = this.projects.get(params.acknowledgment.projectId);
    if (project) {
      this.projects.set(project.id, {
        ...project,
        status: 'ACKNOWLEDGED',
        acknowledgedProposalId: params.acknowledgment.proposalId,
        updatedAt: params.updatedAt,
      });
    }

    const session = this.sessions.get(params.sessionId);
    if (session) {
      this.sessions.set(params.sessionId, {
        ...session,
        status: 'COMPLETED',
        lastSubmittedAt: params.acknowledgment.acknowledgedAt,
      });
    }
    return { alreadyAcknowledged: false };
  }

  async saveClientImage(image: ClientImage): Promise<void> {
    const list = this.images.get(image.projectId) ?? [];
    this.images.set(image.projectId, [...list, structuredClone(image)]);
  }

  async listClientImages(projectId: string): Promise<ClientImage[]> {
    return structuredClone(this.images.get(projectId) ?? []);
  }
}
