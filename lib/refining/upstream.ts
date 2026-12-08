import { backendUrl, requestBackend, type BackendResult } from "../api/backend";
import { GAME_UPDATE_UNSUPPORTED } from "../api/game-update";
import { parsePlanRequest, type PlanEnvelope } from "./model";
import { isAdvancedEnvelope, isPlanEnvelope, isSpecialEnvelope } from "./validate";
import { parseAdvancedRequest, type AdvancedEnvelope } from "./advanced";
import { parseSpecialRequest, type SpecialEnvelope } from "./special";

// All three: 422 GAME_UPDATE_UNSUPPORTED once the api runs on the 2부 rules (game.era=2): refining changed, so it
// computes nothing (the same code and status as crit-speed). Without it here the 422 read as a 502 'official API' line.
// plans: breath=OPTIMAL waits for missing prices (409) or for a free solver seat (429 REFINING_SOLVE_BUSY, with its
// Retry-After); the visitor rate limit is the shared wait.
const errorCodes: Record<number, readonly string[]> = {
  400: ["INVALID_REQUEST", "REFINING_SUCCESS_RATE_MISMATCH", "REFINING_ARTISAN_ENERGY_MISMATCH"],
  409: ["REFINING_PRICE_PENDING"],
  415: ["UNSUPPORTED_MEDIA_TYPE"],
  422: [GAME_UPDATE_UNSUPPORTED],
  429: ["REFINING_SOLVE_BUSY"],
};

export async function requestPlan(
  body: unknown,
  origin: string | undefined,
  options: { fetcher?: typeof fetch; signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<BackendResult<PlanEnvelope>> {
  const request = parsePlanRequest(body);
  if (!request)
    return { ok: false, error: { code: "INVALID_REQUEST", status: 400 } };
  return requestBackend(backendUrl(origin, "/api/v1/refining/plans"), {
    ...options,
    method: "POST",
    body: request,
    isValid: isPlanEnvelope,
    errorCodes,
  });
}

// advanced-plans (api #1091 contract §4): 전율 400 REFINING_ADVANCED_UNCONFIRMED, a missing base price 409.
const advancedErrorCodes: Record<number, readonly string[]> = {
  400: ["INVALID_REQUEST", "REFINING_ADVANCED_UNCONFIRMED"],
  409: ["REFINING_PRICE_PENDING"],
  415: ["UNSUPPORTED_MEDIA_TYPE"],
  422: [GAME_UPDATE_UNSUPPORTED],
  // The visitor rate limit only: the shared wait.
  429: [],
};

export async function requestAdvancedPlan(
  body: unknown,
  origin: string | undefined,
  options: { fetcher?: typeof fetch; signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<BackendResult<AdvancedEnvelope>> {
  const request = parseAdvancedRequest(body);
  if (!request)
    return { ok: false, error: { code: "INVALID_REQUEST", status: 400 } };
  return requestBackend(backendUrl(origin, "/api/v1/refining/advanced-plans"), {
    ...options,
    method: "POST",
    body: request,
    isValid: isAdvancedEnvelope,
    errorCodes: advancedErrorCodes,
  });
}

// special-stone-values (api #1099 / #1101 / #1105): 409 while the price cache is empty, 429 REFINING_SOLVE_BUSY when
// the user-price seat is taken (kept apart from the visitor rate limit, with its Retry-After). A switched-off api is 404.
const specialErrorCodes: Record<number, readonly string[]> = {
  400: ["INVALID_REQUEST"],
  404: [],
  409: ["REFINING_PRICE_PENDING"],
  415: ["UNSUPPORTED_MEDIA_TYPE"],
  422: [GAME_UPDATE_UNSUPPORTED],
  429: ["REFINING_SOLVE_BUSY"],
};

export async function requestSpecialStoneValues(
  body: unknown,
  origin: string | undefined,
  options: { fetcher?: typeof fetch; signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<BackendResult<SpecialEnvelope>> {
  const request = parseSpecialRequest(body);
  if (!request)
    return { ok: false, error: { code: "INVALID_REQUEST", status: 400 } };
  return requestBackend(backendUrl(origin, "/api/v1/refining/special-stone-values"), {
    ...options,
    method: "POST",
    body: request,
    isValid: isSpecialEnvelope,
    errorCodes: specialErrorCodes,
  });
}