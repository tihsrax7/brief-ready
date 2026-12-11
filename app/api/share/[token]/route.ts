import { NextRequest } from "next/server";
import { enforceApiRateLimits, withCollab } from "@/lib/collab/http";

type RouteContext = { params: Promise<{ token: string }> };

export async function GET(req: NextRequest, context: RouteContext) {
  const limited = enforceApiRateLimits(req);
  if (limited) return limited;
  const { token } = await context.params;
  return withCollab((svc) => svc.getClientClarificationSession(token));
}
