import { toResponse } from "@/lib/api/respond";
import { emblemEquipQuery } from "@/lib/stats/emblem-equip";
import { getEmblemEquip } from "@/lib/stats/server";
import { isEmblemStatsEnabled } from "@/lib/tools/flags";

// 휘장 장착 통계 (api #697 · #1291): only while EMBLEM_STATS is exactly 'on' (fail-closed); otherwise 404, nothing asked.
export async function GET(request: Request) {
  if (!isEmblemStatsEnabled()) return toResponse({ ok: false, error: { code: "NOT_FOUND", status: 404 } });
  const params = new URL(request.url).searchParams;
  const query = emblemEquipQuery({ server: params.get("server") ?? undefined, activeDays: Number(params.get("activeDays")) });
  return toResponse(await getEmblemEquip(query, request.signal));
}
