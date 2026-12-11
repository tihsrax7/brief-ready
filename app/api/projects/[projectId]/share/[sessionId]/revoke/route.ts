import { NextRequest } from 'next/server';
import { enforceApiRateLimits, jsonNoStore } from '@/lib/collab/http';
import { revokeShareSessionForProject } from '@/lib/collab/service';

type RouteContext = { params: Promise<{ projectId: string; sessionId: string }> };

export async function POST(req: NextRequest, context: RouteContext) {
  const limited = enforceApiRateLimits(req);
  if (limited) return limited;
  const { projectId, sessionId } = await context.params;
  return jsonNoStore(
    await revokeShareSessionForProject(req.headers.get('authorization'), projectId, sessionId),
  );
}
