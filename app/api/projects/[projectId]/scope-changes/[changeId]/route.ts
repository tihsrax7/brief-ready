import { NextRequest } from 'next/server';
import { enforceApiRateLimits, jsonNoStore, readCollabJsonBody } from '@/lib/collab/http';
import { handleScopeChangeActionForProject } from '@/lib/collab/service';

type RouteContext = { params: Promise<{ projectId: string; changeId: string }> };

export async function POST(req: NextRequest, context: RouteContext) {
  const limited = enforceApiRateLimits(req);
  if (limited) return limited;
  const parsed = await readCollabJsonBody(req);
  if (!parsed.ok) return parsed.response;
  const { projectId, changeId } = await context.params;
  return jsonNoStore(
    await handleScopeChangeActionForProject(
      req.headers.get('authorization'),
      projectId,
      changeId,
      parsed.data,
    ),
  );
}
