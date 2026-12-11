import { NextRequest } from 'next/server';
import { enforceApiRateLimits, jsonNoStore, readCollabJsonBody } from '@/lib/collab/http';
import { createCollabProject, listOwnerProjects } from '@/lib/collab/service';

export async function GET(req: NextRequest) {
  const limited = enforceApiRateLimits(req);
  if (limited) return limited;
  return jsonNoStore(await listOwnerProjects(req.headers.get('authorization')));
}

export async function POST(req: NextRequest) {
  const limited = enforceApiRateLimits(req);
  if (limited) return limited;
  const parsed = await readCollabJsonBody(req);
  if (!parsed.ok) return parsed.response;
  return jsonNoStore(
    await createCollabProject(req.headers.get('authorization'), parsed.data),
  );
}
