import { parseAccessoryFilter, parseAccessoryPick } from "@/lib/market/auction-accessories";
import { parseCellRange } from "@/lib/market/cell-history";
import { getAccessoryHistory, toResponse } from "@/lib/market/server";
import { isAccessoryBoardEnabled } from "@/lib/tools/flags";

/** One accessory cell's lowest price by day (api #920): the board's filter and cell, a known range. */
export async function GET(request: Request) {
  // 2부 (ACCESSORY_BOARD=off): no backend call at all, also from a tab opened before the switch.
  if (!isAccessoryBoardEnabled())
    return toResponse({ ok: false, error: { code: "NOT_FOUND", status: 404 } });
  const params = new URL(request.url).searchParams;
  const pick = parseAccessoryPick(params);
  const range = parseCellRange(params.get("range"));
  if (!pick || !range) return toResponse({ ok: false, error: { code: "INVALID_REQUEST", status: 400 } });
  return toResponse(await getAccessoryHistory(parseAccessoryFilter(params), pick, range, request.signal));
}
