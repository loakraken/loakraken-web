import { parseGemPick } from "@/lib/market/auction-gems";
import { getGemListings, toResponse } from "@/lib/market/server";
import { isGemBoardEnabled } from "@/lib/tools/flags";

export async function GET(request: Request) {
  // 2부 (GEM_BOARD=off): no backend call at all, also from a tab opened before the switch.
  if (!isGemBoardEnabled()) return toResponse({ ok: false, error: { code: "NOT_FOUND", status: 404 } });
  const pick = parseGemPick(new URL(request.url).searchParams);
  if (!pick) return toResponse({ ok: false, error: { code: "INVALID_REQUEST", status: 400 } });
  return toResponse(await getGemListings(pick, request.signal));
}
