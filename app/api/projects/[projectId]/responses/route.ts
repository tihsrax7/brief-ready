import { NextRequest } from 'next/server';
import { enforceApiRateLimits, jsonNoStore } from '@/lib/collab/http';
import { getOwnerProjectBundle } from '@/lib/collab/service';

type RouteContext = { params: Promise<{ projectId: string }> };

export async function GET(req: NextRequest, context: RouteContext) {
  const limited = enforceApiRateLimits(req);
  if (limited) return limited;
  const { projectId } = await context.params;
  const bundleRes = await getOwnerProjectBundle(req.headers.get('authorization'), projectId);
  if (bundleRes.status !== 200 || !('project' in bundleRes.json)) {
    return jsonNoStore(bundleRes);
  }
  const bundle = bundleRes.json as {
    project: {
      id: string;
      status: string;
      currentRevisionId: string;
      updatedAt: string;
      workspace: unknown;
    };
    questions: unknown[];
    sessions: unknown[];
    responses: unknown[];
    revisions: unknown[];
    proposals: unknown[];
    acknowledgments: unknown[];
    scopeDiffs: unknown[];
  };
  return jsonNoStore({
    status: 200,
    json: {
      project: bundle.project,
      questions: bundle.questions,
      sessions: bundle.sessions,
      responses: bundle.responses,
      revisions: bundle.revisions,
      proposals: bundle.proposals,
      acknowledgments: bundle.acknowledgments,
      scopeDiffs: bundle.scopeDiffs,
    },
  });
}
