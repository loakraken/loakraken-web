import { getSpecUpPathStep, toResponse } from "@/lib/spec-up/server";
import { isSpecUpPathEnabled } from "@/lib/tools/flags";

// 추천 순서 단계 상세 (api #1208): one step's detail after the earlier steps, behind the path's own switch.
export async function GET(request: Request, { params }: { params: Promise<{ order: string }> }) {
  if (!isSpecUpPathEnabled())
    return toResponse({ ok: false, error: { code: "SPEC_UP_DISABLED", status: 404 } });
  const { order } = await params;
  const query = new URL(request.url).searchParams;
  return toResponse(
    await getSpecUpPathStep(query.get("characterName") ?? "", order, query.get("sort"), request.signal, query.get("freeCurrencies")),
  );
}
