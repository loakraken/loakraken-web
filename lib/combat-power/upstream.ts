import { backendUrl, requestBackend, type BackendResult } from "../api/backend";
import { parseSimulateRequest, type OptionsEnvelope, type SimulateEnvelope } from "./model";
import { isGemRankingEnvelope, isOptionsEnvelope, isSimulateEnvelope } from "./validate";
import { parseGemRankingRequest, type GemRankingEnvelope } from "./gem-processing";
import { isRemovedChange, type SimRemovable } from "./removed-kinds";

// Backend #240 docs/combat-power-simulator.md, error table.
const errorCodes: Record<number, readonly string[]> = {
  400: ["INVALID_REQUEST"],
  404: ["CHARACTER_NOT_CACHED"],
  409: ["CHANGE_TARGET_NOT_FOUND"],
  429: ["CLIENT_RATE_LIMITED"],
  503: ["CHARACTER_STORAGE_UNAVAILABLE"],
};

type Options = { fetcher?: typeof fetch; signal?: AbortSignal; timeoutMs?: number };

export async function requestSimulation(
  body: unknown,
  origin: string | undefined,
  {
    karma = false,
    armor = false,
    gem = false,
    removed = [],
    ...options
  }: Options & { karma?: boolean; armor?: boolean; gem?: boolean; removed?: readonly SimRemovable[] } = {},
): Promise<BackendResult<SimulateEnvelope>> {
  // karma: KARMA_SIM on this deployment; off, a karmaLevel change is refused here (PM 총괄 #1815 P2).
  // armor: ARMOR_CP_SIM on this deployment; off, every 상급 재련 change is refused here (PM 총괄 11-21).
  // gem: ARK_GEM_SIM on this deployment; off, every ARK_GRID_GEM change is refused here (api #1079, web #1935).
  // removed: WEB_REMOVED_KINDS on this deployment (2부 day); a change of a removed kind is refused here.
  const request = parseSimulateRequest(body, { karma, armor, gem });
  if (!request || request.changes.some((change) => isRemovedChange(change, removed)))
    return { ok: false, error: { code: "INVALID_REQUEST", status: 400 } };
  return requestBackend(backendUrl(origin, "/api/v1/characters/combat-power/simulate"), {
    ...options,
    method: "POST",
    body: request,
    isValid: isSimulateEnvelope,
    errorCodes,
  });
}

// gem-ranking (contract §2): 400 bad values, 404 not cached, 429 seats full (Retry-After, like REFINING_SOLVE_BUSY).
const gemRankingErrors: Record<number, readonly string[]> = {
  400: ["INVALID_REQUEST"],
  404: ["CHARACTER_NOT_CACHED", "CHARACTER_NOT_FOUND"],
  429: ["GEM_RANKING_BUSY", "CLIENT_RATE_LIMITED"],
  503: ["CHARACTER_STORAGE_UNAVAILABLE"],
};

export async function requestGemRanking(
  body: unknown,
  origin: string | undefined,
  options: Options = {},
): Promise<BackendResult<GemRankingEnvelope>> {
  const request = parseGemRankingRequest(body);
  if (!request) return { ok: false, error: { code: "INVALID_REQUEST", status: 400 } };
  return requestBackend(backendUrl(origin, "/api/v1/characters/combat-power/gem-ranking"), {
    ...options,
    method: "POST",
    body: request,
    isValid: isGemRankingEnvelope,
    errorCodes: gemRankingErrors,
  });
}

export const requestOptions = (
  origin: string | undefined,
  options: Options = {},
): Promise<BackendResult<OptionsEnvelope>> =>
  requestBackend(backendUrl(origin, "/api/v1/characters/combat-power/options"), {
    ...options,
    isValid: isOptionsEnvelope,
    errorCodes,
  });
