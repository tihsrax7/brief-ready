import { NextRequest } from "next/server";
import {
  enforceApiRateLimits,
  readCollabJsonBody,
  withCollab,
} from "@/lib/collab/http";

export async function GET(req: NextRequest) {
  const limited = enforceApiRateLimits(req);
  if (limited) return limited;
  return withCollab((svc) =>
    svc.listOwnerProjects(req.headers.get("authorization")),
  );
}

export async function POST(req: NextRequest) {
  const limited = enforceApiRateLimits(req);
  if (limited) return limited;
  const parsed = await readCollabJsonBody(req);
  if (!parsed.ok) return parsed.response;
  return withCollab((svc) =>
    svc.createCollabProject(req.headers.get("authorization"), parsed.data),
  );
}
