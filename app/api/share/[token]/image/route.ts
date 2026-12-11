import { NextRequest } from 'next/server';
import {
  enforceApiRateLimits,
  jsonNoStore,
  MAX_IMAGE_BODY_BYTES,
  readCollabJsonBody,
} from '@/lib/collab/http';
import { uploadClientImage } from '@/lib/collab/service';

type RouteContext = { params: Promise<{ token: string }> };

export async function POST(req: NextRequest, context: RouteContext) {
  const limited = enforceApiRateLimits(req);
  if (limited) return limited;
  const parsed = await readCollabJsonBody(req, MAX_IMAGE_BODY_BYTES);
  if (!parsed.ok) return parsed.response;
  const { token } = await context.params;
  return jsonNoStore(await uploadClientImage(token, parsed.data));
}
