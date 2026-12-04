import { quoteMaterials, toResponse } from "@/lib/market/server";
import { bodyRefused, readBoundedJson } from "@/lib/api/body-cap";
import { isSameSite } from "@/lib/api/same-site";
import { isToolPaused } from "@/lib/tools/flags";

export async function POST(request: Request) {
  // 2부 day (WEB_PAUSED_TOOLS lists material-quote): no backend call at all, also from a tab opened before the switch.
  if (isToolPaused("material-quote"))
    return toResponse({ ok: false, error: { code: "NOT_FOUND", status: 404 } });
  // Only this site's own pages: a form or script on another site must not spend the visitor's limit.
  if (!isSameSite(request))
    return toResponse({ ok: false, error: { code: "INVALID_REQUEST", status: 403 } });
  if (!request.headers.get("content-type")?.includes("application/json"))
    return toResponse({
      ok: false,
      error: { code: "UNSUPPORTED_MEDIA_TYPE", status: 415 },
    });
  // Capped like the api (64 KB, 보안 12-02): refused before reading on its Content-Length, else counted.
  const read = await readBoundedJson(request);
  if (!read.ok) return bodyRefused(read.status);
  const body = read.body;
  return toResponse(await quoteMaterials(body, request.signal));
}
