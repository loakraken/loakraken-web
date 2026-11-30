import { planRefining, toResponse } from "@/lib/refining/server";
import { isSameSite } from "@/lib/api/same-site";
import { isRefiningToolEnabled } from "@/lib/tools/flags";

export async function POST(request: Request) {
  // 2부 (REFINING_TOOL=off): no backend call at all, also from a tab opened before the switch.
  if (!isRefiningToolEnabled())
    return toResponse({ ok: false, error: { code: "NOT_FOUND", status: 404 } });
  // Only this site's own pages: a form or script on another site must not spend the visitor's limit.
  if (!isSameSite(request))
    return toResponse({ ok: false, error: { code: "INVALID_REQUEST", status: 403 } });
  if (!request.headers.get("content-type")?.includes("application/json"))
    return toResponse({
      ok: false,
      error: { code: "UNSUPPORTED_MEDIA_TYPE", status: 415 },
    });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return toResponse({
      ok: false,
      error: { code: "INVALID_REQUEST", status: 400 },
    });
  }
  return toResponse(await planRefining(body, request.signal));
}
