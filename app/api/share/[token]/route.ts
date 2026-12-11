import { NextRequest } from 'next/server';
import { enforceApiRateLimits, jsonNoStore } from '@/lib/collab/http';
import { getClientClarificationSession } from '@/lib/collab/service';

type RouteContext = { params: Promise<{ token: string }> };

export async function GET(req: NextRequest, context: RouteContext) {
  const limited = enforceApiRateLimits(req);
  if (limited) return limited;
  const { token } = await context.params;
  return jsonNoStore(await getClientClarificationSession(token));
}
