import { NextRequest } from 'next/server';
import { enforceApiRateLimits, jsonNoStore, readCollabJsonBody } from '@/lib/collab/http';
import { createShareSessionForProject } from '@/lib/collab/service';

type RouteContext = { params: Promise<{ projectId: string }> };

export async function POST(req: NextRequest, context: RouteContext) {
  const limited = enforceApiRateLimits(req);
  if (limited) return limited;
  const parsed = await readCollabJsonBody(req);
  if (!parsed.ok) return parsed.response;
  const { projectId } = await context.params;
  return jsonNoStore(
    await createShareSessionForProject(req.headers.get('authorization'), projectId, parsed.data),
  );
}
