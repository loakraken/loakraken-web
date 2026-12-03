import { parseAccessoryFilter } from "@/lib/market/auction-accessories";
import { getAccessoryBoard, toResponse } from "@/lib/market/server";
import { isAccessoryBoardEnabled } from "@/lib/tools/flags";

export async function GET(request: Request) {
  // 2부 (ACCESSORY_BOARD=off): no backend call at all, also from a tab opened before the switch.
  if (!isAccessoryBoardEnabled())
    return toResponse({ ok: false, error: { code: "NOT_FOUND", status: 404 } });
  return toResponse(await getAccessoryBoard(parseAccessoryFilter(new URL(request.url).searchParams), request.signal));
}
