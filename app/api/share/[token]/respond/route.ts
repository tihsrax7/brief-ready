import { NextRequest } from 'next/server';
import { enforceApiRateLimits, jsonNoStore, readCollabJsonBody } from '@/lib/collab/http';
import { submitClientClarificationResponses } from '@/lib/collab/service';

type RouteContext = { params: Promise<{ token: string }> };

export async function POST(req: NextRequest, context: RouteContext) {
  const limited = enforceApiRateLimits(req);
  if (limited) return limited;
  const parsed = await readCollabJsonBody(req);
  if (!parsed.ok) return parsed.response;
  const { token } = await context.params;
  return jsonNoStore(await submitClientClarificationResponses(token, parsed.data));
}
