import { NextRequest } from "next/server";
import { enforceApiRateLimits, withCollab } from "@/lib/collab/http";

type RouteContext = {
  params: Promise<{ projectId: string; sessionId: string }>;
};

export async function POST(req: NextRequest, context: RouteContext) {
  const limited = enforceApiRateLimits(req);
  if (limited) return limited;
  const { projectId, sessionId } = await context.params;
  return withCollab((svc) =>
    svc.revokeShareSessionForProject(
      req.headers.get("authorization"),
      projectId,
      sessionId,
    ),
  );
}
