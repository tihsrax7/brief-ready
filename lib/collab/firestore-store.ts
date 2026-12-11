import type { Firestore } from 'firebase-admin/firestore';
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

/** Firestore rejects `undefined` values unless stripped before writing. */
function stripUndefined<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v !== undefined) {
      out[k] = stripUndefined(v);
    }
  }
  return out as T;
}

export class FirestoreCollabStore implements CollabStore {
  constructor(private readonly db: Firestore) {}

  private projectRef(projectId: string) {
    return this.db.collection('projects').doc(projectId);
  }

  async listProjectsByOwner(ownerId: string): Promise<CollaborationProject[]> {
    const snap = await this.db
      .collection('projects')
      .where('ownerId', '==', ownerId)
      .get();
    return snap.docs
      .map((d) => d.data() as CollaborationProject)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getProject(projectId: string): Promise<CollaborationProject | null> {
    const doc = await this.projectRef(projectId).get();
    return doc.exists ? (doc.data() as CollaborationProject) : null;
  }

  async getProjectBundle(projectId: string): Promise<ProjectBundle | null> {
    const project = await this.getProject(projectId);
    if (!project) return null;

    const pRef = this.projectRef(projectId);
    const [revSnap, qSnap, sessSnap, respSnap, propSnap, ackSnap] = await Promise.all([
      pRef.collection('revisions').get(),
      pRef.collection('questions').get(),
      this.db.collection('shareSessions').where('projectId', '==', projectId).get(),
      pRef.collection('responses').get(),
      pRef.collection('proposals').get(),
      pRef.collection('acknowledgments').get(),
    ]);

    return {
      project,
      revisions: revSnap.docs
        .map((d) => d.data() as ProjectRevision)
        .sort((a, b) => a.versionNumber - b.versionNumber),
      questions: qSnap.docs
        .map((d) => d.data() as ClarificationQuestion)
        .sort((a, b) => a.priorityRank - b.priorityRank),
      sessions: sessSnap.docs
        .map((d) => d.data() as ShareSession)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      responses: respSnap.docs
        .map((d) => d.data() as ClientResponse)
        .sort((a, b) => a.submittedAt.localeCompare(b.submittedAt)),
      proposals: propSnap.docs
        .map((d) => d.data() as ProposalSnapshot)
        .sort((a, b) => a.version - b.version),
      acknowledgments: ackSnap.docs
        .map((d) => d.data() as ScopeAcknowledgment)
        .sort((a, b) => a.acknowledgedAt.localeCompare(b.acknowledgedAt)),
    };
  }

  async createProject(params: {
    project: CollaborationProject;
    initialRevision: ProjectRevision;
    questions: ClarificationQuestion[];
  }): Promise<void> {
    const batch = this.db.batch();
    const pRef = this.projectRef(params.project.id);
    batch.set(pRef, stripUndefined(params.project));
    batch.set(pRef.collection('revisions').doc(params.initialRevision.id), stripUndefined(params.initialRevision));
    for (const q of params.questions) {
      batch.set(pRef.collection('questions').doc(q.id), stripUndefined(q));
    }
    await batch.commit();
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
    const pRef = this.projectRef(params.projectId);
    const existing = await this.getProject(params.projectId);
    if (!existing) return null;

    const updated: CollaborationProject = {
      ...existing,
      ...(params.title ? { title: params.title } : {}),
      ...(params.status ? { status: params.status } : {}),
      ...(params.baselineRevisionId ? { baselineRevisionId: params.baselineRevisionId } : {}),
      workspace: params.workspace,
      currentRevisionId: params.currentRevisionId,
      updatedAt: params.updatedAt,
    };

    const existingQuestions = await pRef.collection('questions').get();
    const batch = this.db.batch();
    batch.set(pRef, stripUndefined(updated));
    if (params.newRevision) {
      batch.set(pRef.collection('revisions').doc(params.newRevision.id), stripUndefined(params.newRevision));
    }
    const nextIds = new Set(params.questions.map((q) => q.id));
    for (const doc of existingQuestions.docs) {
      if (!nextIds.has(doc.id)) {
        batch.delete(doc.ref);
      }
    }
    for (const q of params.questions) {
      batch.set(pRef.collection('questions').doc(q.id), stripUndefined(q));
    }
    await batch.commit();
    return updated;
  }

  async deleteProject(projectId: string): Promise<boolean> {
    const pRef = this.projectRef(projectId);
    const snap = await pRef.get();
    if (!snap.exists) return false;

    const subcollections = [
      'revisions',
      'questions',
      'responses',
      'submissions',
      'proposals',
      'acknowledgments',
      'clientImages',
    ];
    for (const sub of subcollections) {
      const subSnap = await pRef.collection(sub).get();
      if (!subSnap.empty) {
        const batch = this.db.batch();
        for (const doc of subSnap.docs) batch.delete(doc.ref);
        await batch.commit();
      }
    }
    const sessSnap = await this.db
      .collection('shareSessions')
      .where('projectId', '==', projectId)
      .get();
    if (!sessSnap.empty) {
      const batch = this.db.batch();
      for (const doc of sessSnap.docs) batch.delete(doc.ref);
      await batch.commit();
    }
    await pRef.delete();
    return true;
  }

  async createShareSession(session: ShareSession): Promise<void> {
    await this.db.collection('shareSessions').doc(session.id).set(stripUndefined(session));
  }

  async getShareSessionByTokenHash(tokenHash: string): Promise<ShareSession | null> {
    const snap = await this.db
      .collection('shareSessions')
      .where('tokenHash', '==', tokenHash)
      .limit(1)
      .get();
    if (snap.empty) return null;
    return snap.docs[0]!.data() as ShareSession;
  }

  async getShareSessionById(sessionId: string): Promise<ShareSession | null> {
    const doc = await this.db.collection('shareSessions').doc(sessionId).get();
    return doc.exists ? (doc.data() as ShareSession) : null;
  }

  async updateShareSessionStatus(
    sessionId: string,
    patch: Partial<Pick<ShareSession, 'status' | 'revokedAt' | 'lastSubmittedAt'>>,
  ): Promise<ShareSession | null> {
    const ref = this.db.collection('shareSessions').doc(sessionId);
    const doc = await ref.get();
    if (!doc.exists) return null;
    const next = { ...(doc.data() as ShareSession), ...patch };
    await ref.set(stripUndefined(next));
    return next;
  }

  async listQuestions(projectId: string): Promise<ClarificationQuestion[]> {
    const snap = await this.projectRef(projectId).collection('questions').get();
    return snap.docs
      .map((d) => d.data() as ClarificationQuestion)
      .sort((a, b) => a.priorityRank - b.priorityRank);
  }

  async listResponses(projectId: string): Promise<ClientResponse[]> {
    const snap = await this.projectRef(projectId).collection('responses').get();
    return snap.docs
      .map((d) => d.data() as ClientResponse)
      .sort((a, b) => a.submittedAt.localeCompare(b.submittedAt));
  }

  async hasSubmission(projectId: string, submissionId: string): Promise<boolean> {
    const doc = await this.projectRef(projectId).collection('submissions').doc(submissionId).get();
    return doc.exists;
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
    const pRef = this.projectRef(params.projectId);
    const subRef = pRef.collection('submissions').doc(params.submissionId);
    const sessRef = this.db.collection('shareSessions').doc(params.sessionId);

    return this.db.runTransaction(async (tx) => {
      const subDoc = await tx.get(subRef);
      if (subDoc.exists) {
        return { duplicate: true };
      }
      const existingQSnap = await tx.get(pRef.collection('questions'));

      tx.set(subRef, {
        submissionId: params.submissionId,
        sessionId: params.sessionId,
        submittedAt: params.submittedAt,
      });

      for (const resp of params.responses) {
        tx.set(pRef.collection('responses').doc(resp.id), stripUndefined(resp));
      }

      const nextQIds = new Set(params.updatedQuestions.map((q) => q.id));
      for (const doc of existingQSnap.docs) {
        if (!nextQIds.has(doc.id)) {
          tx.delete(doc.ref);
        }
      }
      for (const q of params.updatedQuestions) {
        tx.set(pRef.collection('questions').doc(q.id), stripUndefined(q));
      }

      tx.set(pRef, stripUndefined(params.updatedProject));
      tx.set(pRef.collection('revisions').doc(params.newRevision.id), stripUndefined(params.newRevision));
      tx.update(
        sessRef,
        stripUndefined({
          status: params.sessionStatus,
          lastSubmittedAt: params.submittedAt,
        }),
      );

      return { duplicate: false };
    });
  }

  async listProposals(projectId: string): Promise<ProposalSnapshot[]> {
    const snap = await this.projectRef(projectId).collection('proposals').get();
    return snap.docs
      .map((d) => d.data() as ProposalSnapshot)
      .sort((a, b) => a.version - b.version);
  }

  async getProposal(projectId: string, proposalId: string): Promise<ProposalSnapshot | null> {
    const doc = await this.projectRef(projectId).collection('proposals').doc(proposalId).get();
    return doc.exists ? (doc.data() as ProposalSnapshot) : null;
  }

  async saveProposalSnapshot(params: {
    proposal: ProposalSnapshot;
    supersedePreviousIds: string[];
    projectStatus?: CollaborationProject['status'];
    updatedAt: string;
  }): Promise<void> {
    const pRef = this.projectRef(params.proposal.projectId);
    const batch = this.db.batch();
    batch.set(pRef.collection('proposals').doc(params.proposal.id), stripUndefined(params.proposal));
    for (const prevId of params.supersedePreviousIds) {
      batch.update(pRef.collection('proposals').doc(prevId), { status: 'SUPERSEDED' });
    }
    if (params.projectStatus) {
      batch.update(pRef, {
        status: params.projectStatus,
        updatedAt: params.updatedAt,
      });
    }
    await batch.commit();
  }

  async listAcknowledgments(projectId: string): Promise<ScopeAcknowledgment[]> {
    const snap = await this.projectRef(projectId).collection('acknowledgments').get();
    return snap.docs
      .map((d) => d.data() as ScopeAcknowledgment)
      .sort((a, b) => a.acknowledgedAt.localeCompare(b.acknowledgedAt));
  }

  async recordAcknowledgment(params: {
    acknowledgment: ScopeAcknowledgment;
    sessionId: string;
    updatedAt: string;
  }): Promise<{ alreadyAcknowledged: boolean }> {
    const pRef = this.projectRef(params.acknowledgment.projectId);
    const propRef = pRef.collection('proposals').doc(params.acknowledgment.proposalId);
    const ackRef = pRef.collection('acknowledgments').doc(params.acknowledgment.id);
    const sessRef = this.db.collection('shareSessions').doc(params.sessionId);

    return this.db.runTransaction(async (tx) => {
      const propDoc = await tx.get(propRef);
      const prop = propDoc.data() as ProposalSnapshot | undefined;
      if (!prop || prop.status === 'ACKNOWLEDGED') {
        return { alreadyAcknowledged: true };
      }
      tx.set(ackRef, stripUndefined(params.acknowledgment));
      tx.update(propRef, { status: 'ACKNOWLEDGED' });
      tx.update(pRef, {
        status: 'ACKNOWLEDGED',
        acknowledgedProposalId: params.acknowledgment.proposalId,
        updatedAt: params.updatedAt,
      });
      tx.update(sessRef, {
        status: 'COMPLETED',
        lastSubmittedAt: params.acknowledgment.acknowledgedAt,
      });
      return { alreadyAcknowledged: false };
    });
  }

  async saveClientImage(image: ClientImage): Promise<void> {
    await this.projectRef(image.projectId).collection('clientImages').doc(image.id).set(stripUndefined(image));
  }

  async listClientImages(projectId: string): Promise<ClientImage[]> {
    const snap = await this.projectRef(projectId).collection('clientImages').get();
    return snap.docs
      .map((d) => d.data() as ClientImage)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }
}
