import { toResponse } from "@/lib/api/respond";
import { isSameSite } from "@/lib/api/same-site";
import { refreshCardCollection } from "@/lib/character/server";
import { isToolPaused } from "@/lib/tools/flags";

// POST only: a refill spends official calls, so a GET (prefetch, crawler) never triggers it.
export async function POST(request: Request) {
  // 2부 day (WEB_PAUSED_TOOLS lists card-collection): no official call at all, also from a page opened before the switch.
  if (isToolPaused("card-collection")) return toResponse({ ok: false, error: { code: "NOT_FOUND", status: 404 } });
  if (!isSameSite(request))
    return toResponse({ ok: false, error: { code: "INVALID_REQUEST", status: 403 } });
  const params = new URL(request.url).searchParams;
  return toResponse(await refreshCardCollection(params.get("characterName") ?? "", request.signal));
}
