import { toResponse } from "@/lib/api/respond";
import { DEFAULT_TREND_DAYS, isTrendDays } from "@/lib/stats/class-share-trend";
import { getClassShareTrend } from "@/lib/stats/server";
import { isPopulationStatsEnabled } from "@/lib/tools/flags";

/** 직업 비율 추이 (api #1287): on the 인구 tab, so off with it (POPULATION_STATS) — no backend call for a hidden screen. */
export async function GET(request: Request) {
  if (!isPopulationStatsEnabled()) return toResponse({ ok: false, error: { code: "NOT_FOUND", status: 404 } });
  const raw = new URL(request.url).searchParams.get("days");
  const days = raw == null ? DEFAULT_TREND_DAYS : Number(raw);
  // Only the chips' values reach the api (no other range is asked for).
  if (!isTrendDays(days)) return toResponse({ ok: false, error: { code: "INVALID_REQUEST", status: 400 } });
  return toResponse(await getClassShareTrend(days, request.signal));
}
