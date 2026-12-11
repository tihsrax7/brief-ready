import { NextRequest } from "next/server";
import {
  enforceApiRateLimits,
  readCollabJsonBody,
  withCollab,
} from "@/lib/collab/http";

type RouteContext = { params: Promise<{ projectId: string }> };

export async function GET(req: NextRequest, context: RouteContext) {
  const limited = enforceApiRateLimits(req);
  if (limited) return limited;
  const { projectId } = await context.params;
  return withCollab((svc) =>
    svc.getOwnerProjectBundle(req.headers.get("authorization"), projectId),
  );
}

export async function PATCH(req: NextRequest, context: RouteContext) {
  const limited = enforceApiRateLimits(req);
  if (limited) return limited;
  const parsed = await readCollabJsonBody(req);
  if (!parsed.ok) return parsed.response;
  const { projectId } = await context.params;
  return withCollab((svc) =>
    svc.updateOwnerProject(
      req.headers.get("authorization"),
      projectId,
      parsed.data,
    ),
  );
}

export async function DELETE(req: NextRequest, context: RouteContext) {
  const limited = enforceApiRateLimits(req);
  if (limited) return limited;
  const { projectId } = await context.params;
  return withCollab((svc) =>
    svc.deleteOwnerProject(req.headers.get("authorization"), projectId),
  );
}
