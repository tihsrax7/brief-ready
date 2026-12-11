import { NextRequest } from "next/server";
import {
  enforceApiRateLimits,
  readCollabJsonBody,
  withCollab,
} from "@/lib/collab/http";

type RouteContext = {
  params: Promise<{ projectId: string; changeId: string }>;
};

export async function POST(req: NextRequest, context: RouteContext) {
  const limited = enforceApiRateLimits(req);
  if (limited) return limited;
  const parsed = await readCollabJsonBody(req);
  if (!parsed.ok) return parsed.response;
  const { projectId, changeId } = await context.params;
  return withCollab((svc) =>
    svc.handleScopeChangeActionForProject(
      req.headers.get("authorization"),
      projectId,
      changeId,
      parsed.data,
    ),
  );
}
