import { NextRequest } from "next/server";
import {
  enforceApiRateLimits,
  readCollabJsonBody,
  withCollab,
} from "@/lib/collab/http";

type RouteContext = { params: Promise<{ token: string }> };

export async function POST(req: NextRequest, context: RouteContext) {
  const limited = enforceApiRateLimits(req);
  if (limited) return limited;
  const parsed = await readCollabJsonBody(req);
  if (!parsed.ok) return parsed.response;
  const { token } = await context.params;
  return withCollab((svc) =>
    svc.submitClientClarificationResponses(token, parsed.data),
  );
}
