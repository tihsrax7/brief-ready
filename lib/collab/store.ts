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

export type ProjectBundle = {
  project: CollaborationProject;
  revisions: ProjectRevision[];
  questions: ClarificationQuestion[];
  sessions: ShareSession[];
  responses: ClientResponse[];
  proposals: ProposalSnapshot[];
  acknowledgments: ScopeAcknowledgment[];
};

export interface CollabStore {
  listProjectsByOwner(ownerId: string): Promise<CollaborationProject[]>;
  getProject(projectId: string): Promise<CollaborationProject | null>;
  getProjectBundle(projectId: string): Promise<ProjectBundle | null>;
  createProject(params: {
    project: CollaborationProject;
    initialRevision: ProjectRevision;
    questions: ClarificationQuestion[];
  }): Promise<void>;
  updateProjectWorkspace(params: {
    projectId: string;
    title?: string;
    status?: CollaborationProject['status'];
    workspace: CollaborationProject['workspace'];
    currentRevisionId: string;
    baselineRevisionId?: string;
    newRevision?: ProjectRevision;
    questions: ClarificationQuestion[];
    updatedAt: string;
  }): Promise<CollaborationProject | null>;
  deleteProject(projectId: string): Promise<boolean>;

  createShareSession(session: ShareSession): Promise<void>;
  getShareSessionByTokenHash(tokenHash: string): Promise<ShareSession | null>;
  getShareSessionById(sessionId: string): Promise<ShareSession | null>;
  updateShareSessionStatus(
    sessionId: string,
    patch: Partial<Pick<ShareSession, 'status' | 'revokedAt' | 'lastSubmittedAt'>>,
  ): Promise<ShareSession | null>;

  listQuestions(projectId: string): Promise<ClarificationQuestion[]>;
  listResponses(projectId: string): Promise<ClientResponse[]>;
  hasSubmission(projectId: string, submissionId: string): Promise<boolean>;
  recordClientSubmission(params: {
    projectId: string;
    sessionId: string;
    submissionId: string;
    responses: ClientResponse[];
    updatedQuestions: ClarificationQuestion[];
    updatedProject: CollaborationProject;
    newRevision: ProjectRevision;
    sessionStatus: ShareSession['status'];
    submittedAt: string;
  }): Promise<{ duplicate: boolean }>;

  listProposals(projectId: string): Promise<ProposalSnapshot[]>;
  getProposal(projectId: string, proposalId: string): Promise<ProposalSnapshot | null>;
  saveProposalSnapshot(params: {
    proposal: ProposalSnapshot;
    supersedePreviousIds: string[];
    projectStatus?: CollaborationProject['status'];
    updatedAt: string;
  }): Promise<void>;

  listAcknowledgments(projectId: string): Promise<ScopeAcknowledgment[]>;
  recordAcknowledgment(params: {
    acknowledgment: ScopeAcknowledgment;
    sessionId: string;
    updatedAt: string;
  }): Promise<{ alreadyAcknowledged: boolean }>;

  /** Small pictures the client shared (brand photos and inspos), one document each. */
  saveClientImage(image: ClientImage): Promise<void>;
  listClientImages(projectId: string): Promise<ClientImage[]>;
}
