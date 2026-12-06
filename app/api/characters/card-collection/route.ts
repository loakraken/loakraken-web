import { toResponse } from "@/lib/api/respond";
import { getCardCollection } from "@/lib/character/server";
import { isToolPaused } from "@/lib/tools/flags";

export async function GET(request: Request) {
  // 2부 day (WEB_PAUSED_TOOLS lists card-collection): no backend call at all, also from a page opened before the switch.
  if (isToolPaused("card-collection")) return toResponse({ ok: false, error: { code: "NOT_FOUND", status: 404 } });
  const params = new URL(request.url).searchParams;
  return toResponse(
    await getCardCollection(params.get("characterName") ?? "", request.signal),
  );
}
