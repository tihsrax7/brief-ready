import { describe, expect, it } from 'vitest';
import {
  CreativeKitSchema,
  MAX_IMAGE_BYTES,
  cleanLink,
  cleanLinks,
  creativeKitFromMessages,
  formatCreativeLines,
  imageDataUrlBytes,
  isKitEmpty,
  mergeCreativeKits,
  splitCreativeLines,
  withoutInspoQuestions,
} from '@/lib/creative';
import {
  answerLinkUrl,
  buildAnswerPayload,
  decodeAnswerPayload,
  encodeAnswerPayload,
  formatClientAnswers,
} from '@/lib/answer-link';
import { fitWithin, dataUrlBytes } from '@/lib/resize-image';
import { buildProfessionalBrief } from '@/lib/brief';
import { professionalBriefToMarkdown } from '@/lib/export';
import { buildVerifiedRequirementsReview } from '@/lib/merge';
import { createAnalysisTrace } from '@/lib/trace';
import {
  applyClientReplyToWorkspace,
  createWorkspaceFromInitialReview,
  setCreativeInWorkspace,
  setPastWorkInWorkspace,
} from '@/lib/workspace';
import { MemoryCollabStore } from '@/lib/collab/memory-store';
import {
  createCollabProject,
  createShareSessionForProject,
  getClientClarificationSession,
  getOwnerProjectBundle,
  submitClientClarificationResponses,
  updateOwnerProject,
  uploadClientImage,
} from '@/lib/collab/service';
import type { ClientImage, CreativeKit, ProjectWorkspaceState } from '@/lib/types';

const KIT: CreativeKit = {
  brand: 'We bake eggless cakes for families in Pune. Warm and homely.',
  brandPhotosLink: 'https://drive.google.com/drive/folders/abc',
  inspoLinks: ['https://example.com/', 'https://bakery.example.org/menu'],
  styles: ['Clean and simple', 'Traditional and warm'],
  palette: 'earthy',
  customColour: '#93c572',
  pastWorkLiked: ['https://my-old-site.example.com/'],
};

function rulesWorkspace(text: string): ProjectWorkspaceState {
  const out = buildVerifiedRequirementsReview(text, null, 'rules-only', [], 'msg-1');
  const trace = createAnalysisTrace({
    mode: 'RULES_ONLY',
    startedAtMs: Date.now() - 3,
    candidateCount: 0,
    evidenceMatchedCount: 0,
    unsupportedCount: 0,
    downgradedCount: 0,
    rulesMatchedCount: out.rulesMatchedCount,
    conflictCount: out.tensions.length,
    stages: [],
  });
  return createWorkspaceFromInitialReview({ requestText: text, requirements: out.requirements, trace });
}

/** A tiny but real base64 jpeg-looking payload of a given decoded size. */
function fakeJpeg(bytes: number): string {
  const b64 = Buffer.alloc(bytes, 7).toString('base64');
  return `data:image/jpeg;base64,${b64}`;
}

describe('links', () => {
  it('keeps only web links and adds https to www links', () => {
    expect(cleanLink('www.example.com')).toBe('https://www.example.com/');
    expect(cleanLink('https://example.com/a).')).toBe('https://example.com/a');
    expect(cleanLink('javascript:alert(1)')).toBeNull();
    expect(cleanLink('data:text/html,hi')).toBeNull();
    expect(cleanLink('not a link')).toBeNull();
    expect(cleanLink('http://localhost')).toBeNull();
    expect(cleanLinks(['https://a.com', 'https://a.com', 'ftp://b.com', 'https://c.com'])).toEqual([
      'https://a.com/',
      'https://c.com/',
    ]);
  });
});

describe('brand and inspiration lines', () => {
  it('round-trips through the reply text the client sends back', () => {
    const lines = formatCreativeLines(KIT);
    expect(lines[0]).toMatch(/^Product and brand: We bake eggless cakes/);
    expect(lines.join('\n')).toContain('Colours I like: Earthy, #93c572');
    const { kit, rest } = splitCreativeLines(['Deadline: 20 Dec.', ...lines, 'Thanks!'].join('\n'));
    expect(rest).toBe('Deadline: 20 Dec.\nThanks!');
    expect(kit).toEqual(KIT);
  });

  it('leaves normal replies alone', () => {
    const { kit, rest } = splitCreativeLines('Budget is 25k and we need it by Friday.');
    expect(kit).toBeNull();
    expect(rest).toBe('Budget is 25k and we need it by Friday.');
  });

  it('drops unsafe links typed in a pasted reply', () => {
    const { kit } = splitCreativeLines('Websites I like: javascript:alert(1) , https://good.example.com');
    expect(kit?.inspoLinks).toEqual(['https://good.example.com/']);
  });

  it('newer answers win field by field and empty kits stay empty', () => {
    const merged = mergeCreativeKits(KIT, { inspoLinks: [], styles: ['Dark mode'], pastWorkLiked: [], palette: 'mono' });
    expect(merged?.styles).toEqual(['Dark mode']);
    expect(merged?.palette).toBe('mono');
    expect(merged?.inspoLinks).toEqual(KIT.inspoLinks);
    expect(merged?.brand).toBe(KIT.brand);
    expect(mergeCreativeKits(null, null)).toBeNull();
    expect(isKitEmpty({ inspoLinks: [], styles: [], pastWorkLiked: [] })).toBe(true);
    expect(isKitEmpty(KIT)).toBe(false);
  });

  it('reads the kit from all client messages', () => {
    const kit = creativeKitFromMessages([
      { id: 'msg-1', text: 'Need a bakery site', role: 'client' } as never,
      { id: 'msg-2', text: 'Styles I like: Fun and playful', role: 'client' } as never,
    ]);
    expect(kit?.styles).toEqual(['Fun and playful']);
  });

  it('hides the look-and-feel questions the inspos section already asks', () => {
    const qs = [{ id: 'sq-deadline' }, { id: 'sq-style-reference' }, { id: 'sq-design-reference' }];
    expect(withoutInspoQuestions(qs)).toEqual([{ id: 'sq-deadline' }]);
  });

  it('server schema rejects bad links, colours and palettes', () => {
    expect(CreativeKitSchema.safeParse({ inspoLinks: ['javascript:alert(1)'] }).success).toBe(false);
    expect(CreativeKitSchema.safeParse({ customColour: 'red;background:url(x)' }).success).toBe(false);
    expect(CreativeKitSchema.safeParse({ palette: 'neon' }).success).toBe(false);
    expect(CreativeKitSchema.safeParse(KIT).success).toBe(true);
  });
});

describe('pictures', () => {
  it('accepts only small jpeg, png or webp pictures', () => {
    expect(imageDataUrlBytes(fakeJpeg(1000))).toBe(1000);
    expect(imageDataUrlBytes(fakeJpeg(MAX_IMAGE_BYTES + 10))).toBeNull();
    expect(imageDataUrlBytes('data:image/svg+xml;base64,PHN2Zz4=')).toBeNull();
    expect(imageDataUrlBytes('https://example.com/a.jpg')).toBeNull();
  });

  it('shrinks to fit without stretching or upscaling', () => {
    expect(fitWithin(4000, 3000, 1280)).toEqual({ width: 1280, height: 960 });
    expect(fitWithin(800, 600, 1280)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(0, 10)).toEqual({ width: 0, height: 0 });
    expect(dataUrlBytes(fakeJpeg(1234))).toBe(1234);
  });
});

describe('client answer link with brand and inspos', () => {
  it('carries past work in the link and drops unsafe links when opened', () => {
    const payload = buildAnswerPayload([], {
      pastWork: ['https://my-old-site.example.com', 'javascript:alert(1)'],
    });
    expect(payload.w).toEqual(['https://my-old-site.example.com/']);
    const tampered = encodeAnswerPayload({ ...payload, w: ['javascript:alert(1)', 'https://ok.example.com'] });
    expect(decodeAnswerPayload(`#a=${tampered}`)?.w).toEqual(['https://ok.example.com/']);
    expect(answerLinkUrl('https://x.app', payload)).toMatch(/^https:\/\/x\.app\/answer#a=/);
  });

  it('adds the brand and inspo lines to the reply', () => {
    const ws = rulesWorkspace('Need a website for my bakery, ASAP.');
    const payload = buildAnswerPayload(ws.questions.slice(0, 1));
    const reply = formatClientAnswers(payload, [{ text: '20 December' }], KIT);
    expect(reply.split('\n')[0]).toMatch(/: 20 December\.$/);
    expect(reply).toContain('Websites I like: https://example.com/');
  });
});

describe('workspace keeps what the client shared', () => {
  it('survives a later client reply and shows up in the brief', () => {
    let ws = rulesWorkspace('Need a website for my bakery, ASAP. Budget 20k.');
    ws = setPastWorkInWorkspace(ws, ['https://my-old-site.example.com', 'bad link']);
    expect(ws.pastWork).toEqual(['https://my-old-site.example.com/']);
    ws = setCreativeInWorkspace(ws, splitCreativeLines(formatCreativeLines(KIT).join('\n')).kit);
    const reply = buildVerifiedRequirementsReview('Pages: Home, Menu, Contact.', null, 'rules-only', [], 'msg-2');
    const next = applyClientReplyToWorkspace({
      state: ws,
      replyText: 'Pages: Home, Menu, Contact.',
      replyRequirements: reply.requirements,
      replyTrace: ws.trace,
      replyMessageId: 'msg-2',
    });
    expect(next.creative).toEqual(KIT);
    expect(next.pastWork).toEqual(['https://my-old-site.example.com/']);

    const brief = buildProfessionalBrief({
      requirements: next.requirements,
      decisions: next.decisions,
      projectCategory: next.projectCategory,
      readiness: next.readiness,
      risks: next.risks,
      ambiguities: next.ambiguities,
      scopeChanges: next.scopeChanges,
      questions: next.questions,
      creative: next.creative ?? null,
    });
    expect(professionalBriefToMarkdown(brief)).toContain('## Brand and Inspiration (from the client)');
  });

  it('style words in the inspo lines do not create new vague-word questions', () => {
    const { kit, rest } = splitCreativeLines('Styles I like: Clean and simple, Elegant and premium');
    expect(kit?.styles).toEqual(['Clean and simple', 'Elegant and premium']);
    expect(rest).toBe('');
  });
});

describe('cloud link: brand, inspos and pictures', () => {
  const verifyOwner = async (t: string) =>
    t === 'owner' ? { uid: 'owner-1', email: 'o@example.com', isAnonymous: false } : null;

  async function setup() {
    const store = new MemoryCollabStore();
    const deps = { store, verifyOwner, now: () => new Date('2026-12-12T10:00:00Z') };
    const ws = setPastWorkInWorkspace(rulesWorkspace('Need a website for my bakery, ASAP.'), [
      'https://my-old-site.example.com',
    ]);
    const created = await createCollabProject('Bearer owner', { title: 'Bakery', workspace: ws }, deps);
    const projectId = (created.json as { project: { id: string } }).project.id;
    const share = await createShareSessionForProject(
      'Bearer owner',
      projectId,
      { scope: 'CLARIFICATION', expiresInHours: 72 },
      deps,
    );
    const token = (share.json as { token: string }).token;
    return { store, deps, projectId, token };
  }

  it('shows past work to the client and saves brand-only answers', async () => {
    const { deps, projectId, token } = await setup();
    const view = await getClientClarificationSession(token, deps);
    expect((view.json as { pastWork: string[] }).pastWork).toEqual(['https://my-old-site.example.com/']);

    const res = await submitClientClarificationResponses(
      token,
      { submissionId: 'sub_brandonly1', answers: [], creative: KIT },
      deps,
    );
    expect(res.status).toBe(200);
    const bundle = await getOwnerProjectBundle('Bearer owner', projectId, deps);
    const project = (bundle.json as { project: { workspace: ProjectWorkspaceState } }).project;
    expect(project.workspace.creative?.brand).toBe(KIT.brand);
  });

  it('refuses an empty submission and unsafe brand links', async () => {
    const { deps, token } = await setup();
    const empty = await submitClientClarificationResponses(token, { submissionId: 'sub_empty0001', answers: [] }, deps);
    expect(empty.status).toBe(400);
    const bad = await submitClientClarificationResponses(
      token,
      { submissionId: 'sub_badlink01', answers: [], creative: { inspoLinks: ['javascript:alert(1)'] } },
      deps,
    );
    expect(bad.status).toBe(400);
  });

  it('stores up to 3 pictures of each kind and hands them to the owner', async () => {
    const { deps, projectId, token } = await setup();
    for (let i = 0; i < 3; i++) {
      const up = await uploadClientImage(token, { kind: 'brand', dataUrl: fakeJpeg(2000) }, deps);
      expect(up.status).toBe(200);
    }
    const fourth = await uploadClientImage(token, { kind: 'brand', dataUrl: fakeJpeg(2000) }, deps);
    expect(fourth.status).toBe(409);
    const inspo = await uploadClientImage(token, { kind: 'inspo', dataUrl: fakeJpeg(2000) }, deps);
    expect(inspo.status).toBe(200);
    const svg = await uploadClientImage(token, { kind: 'inspo', dataUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' }, deps);
    expect(svg.status).toBe(400);
    const huge = await uploadClientImage(token, { kind: 'inspo', dataUrl: fakeJpeg(MAX_IMAGE_BYTES + 100) }, deps);
    expect(huge.status).toBe(413);
    const badToken = await uploadClientImage('nope-not-a-token-1234567890', { kind: 'brand', dataUrl: fakeJpeg(10) }, deps);
    expect(badToken.status).toBeGreaterThanOrEqual(400);

    const bundle = await getOwnerProjectBundle('Bearer owner', projectId, deps);
    const images = (bundle.json as { clientImages: ClientImage[] }).clientImages;
    expect(images.filter((i) => i.kind === 'brand')).toHaveLength(3);
    expect(images.filter((i) => i.kind === 'inspo')).toHaveLength(1);
  });

  it("an older copy from the freelancer's browser never wipes what the client shared", async () => {
    const { deps, projectId, token } = await setup();
    await submitClientClarificationResponses(token, { submissionId: 'sub_brand00002', answers: [], creative: KIT }, deps);
    const before = await getOwnerProjectBundle('Bearer owner', projectId, deps);
    const ws = (before.json as { project: { workspace: ProjectWorkspaceState } }).project.workspace;
    const { creative: _c, ...stale } = ws;
    void _c;
    const res = await updateOwnerProject('Bearer owner', projectId, { workspace: stale }, deps);
    expect(res.status).toBe(200);
    const after = await getOwnerProjectBundle('Bearer owner', projectId, deps);
    expect((after.json as { project: { workspace: ProjectWorkspaceState } }).project.workspace.creative?.palette).toBe('earthy');
  });
});
