import { toResponse } from "@/lib/api/respond";
import { getRankHistory } from "@/lib/character/server";
import { isRankHistoryEnabled } from "@/lib/tools/flags";

// 순위 기록 (api #1307): only while RANK_HISTORY is exactly 'on' (fail-closed); otherwise 404, nothing asked.
export async function GET(request: Request) {
  if (!isRankHistoryEnabled()) return toResponse({ ok: false, error: { code: "NOT_FOUND", status: 404 } });
  const params = new URL(request.url).searchParams;
  return toResponse(
    await getRankHistory(
      params.get("characterName") ?? "",
      params.get("serverName") ?? "",
      params.get("metric"),
      request.signal,
    ),
  );
}
