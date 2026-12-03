import { getSpecUpGoalStep, toResponse } from "@/lib/spec-up/server";
import { isSpecUpEnabled } from "@/lib/tools/flags";

// 목표 경로 단계 상세 (api #1218): one goal step's detail after the earlier steps, behind the goal's own switch.
export async function GET(request: Request, { params }: { params: Promise<{ order: string }> }) {
  if (!isSpecUpEnabled())
    return toResponse({ ok: false, error: { code: "SPEC_UP_DISABLED", status: 404 } });
  const { order } = await params;
  const query = new URL(request.url).searchParams;
  return toResponse(
    await getSpecUpGoalStep(query.get("characterName") ?? "", order, query.get("targetCombatPower"), request.signal, query.get("freeCurrencies")),
  );
}
