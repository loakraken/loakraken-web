import type { BackendFailure, BackendResult } from "../api/backend";
import type { Sort, SpecUpEnvelope } from "./model";
import type { GoalEnvelope } from "./goal";
import type { DetailEnvelope } from "./detail";
import type { PathEnvelope, PathSort } from "./path";
import { freeParam } from "./free-currencies";

/** 재화 가치 (api #1162): the chosen groups as the request param, none = no param (the answer as without it). */
function withFree(params: URLSearchParams, free: readonly string[]) {
  const value = freeParam(free);
  if (value) params.set("freeCurrencies", value);
  return params;
}

export class SpecUpQueryError extends Error {
  info: BackendFailure;
  constructor(info: BackendFailure) {
    super(info.code);
    this.info = info;
  }
}

/**
 * Computing seats (api #989): one per client. Switching the path's rule while its first answer is still being
 * worked out leaves that computation holding this client's seat (the browser drops the request, the server
 * finishes it), so the new rule's request reads 429 SPEC_UP_BUSY at once. A normal switch should not show
 * a busy error: a busy answer is asked again after its Retry-After, a few times, before it is shown. Any
 * other failure is shown as it comes.
 */
export const SEAT_RETRIES = 3;
export const seatRetry = (failures: number, error: unknown) =>
  failures < SEAT_RETRIES && error instanceof SpecUpQueryError && error.info.code === "SPEC_UP_BUSY";
/**
 * The list and a candidate's detail (api #1146): when every list build is taken, 429 SPEC_UP_LIST_BUSY with
 * Retry-After (1 s). One more try after it, then the screen says so with its own retry: one chain per request, never
 * a loop (a crowd of retries is what made it busy).
 */
export const LIST_BUSY = "SPEC_UP_LIST_BUSY";
export const LIST_BUSY_RETRIES = 1;
export const listBusyRetry = (failures: number, error: unknown) =>
  failures < LIST_BUSY_RETRIES && error instanceof SpecUpQueryError && error.info.code === LIST_BUSY;
/** Retry-After, held to 0.5–5 s (a missing header reads as 60 s in retryAfterAt; a seat frees in seconds). */
export const seatRetryDelay = (_failures: number, error: unknown, now = Date.now()) => {
  const at = error instanceof SpecUpQueryError ? error.info.retryAt : undefined;
  return Math.min(Math.max(at ? at - now : 1000, 500), 5000);
};

/** 스펙업 목표 경로 (api #455); target is sent as typed, two decimals at most. */
export async function fetchSpecUpGoal(characterName: string, target: number, signal?: AbortSignal, free: readonly string[] = []) {
  const params = withFree(new URLSearchParams({ characterName, targetCombatPower: target.toFixed(2).replace(/\.?0+$/, "") }), free);
  try {
    const response = await fetch(`/api/characters/spec-up/goal?${params}`, { cache: "no-store", signal });
    const result: BackendResult<GoalEnvelope> = await response.json();
    if (!result.ok) throw new SpecUpQueryError(result.error);
    if (!response.ok || !result.envelope) throw new Error("Invalid result");
    return result.envelope;
  } catch (error) {
    if (error instanceof SpecUpQueryError || signal?.aborted) throw error;
    throw new SpecUpQueryError({ code: "LOST_ARK_API_ERROR", status: 502 });
  }
}

/** 추천 순서 (api #794): the backend's chained order for one pick rule. */
export async function fetchSpecUpPath(characterName: string, sort: PathSort, signal?: AbortSignal, free: readonly string[] = []) {
  const params = withFree(new URLSearchParams({ characterName, sort }), free);
  try {
    const response = await fetch(`/api/characters/spec-up/path?${params}`, { cache: "no-store", signal });
    const result: BackendResult<PathEnvelope> = await response.json();
    if (!result.ok) throw new SpecUpQueryError(result.error);
    if (!response.ok || !result.envelope) throw new Error("Invalid result");
    return result.envelope;
  } catch (error) {
    if (error instanceof SpecUpQueryError || signal?.aborted) throw error;
    throw new SpecUpQueryError({ code: "LOST_ARK_API_ERROR", status: 502 });
  }
}

/** One candidate's detail (opened row only). */
export async function fetchSpecUpDetail(
  characterName: string,
  candidateId: string,
  signal?: AbortSignal,
  includeCooldownGems: boolean | null = null,
  free: readonly string[] = [],
) {
  const params = withFree(new URLSearchParams({ characterName }), free);
  // api #588: the list's own cooldown-gem choice (a gem the list left out is not found).
  if (includeCooldownGems != null) params.set("includeCooldownGems", String(includeCooldownGems));
  try {
    const response = await fetch(`/api/characters/spec-up/candidates/${encodeURIComponent(candidateId)}?${params}`, {
      cache: "no-store",
      signal,
    });
    const result: BackendResult<DetailEnvelope> = await response.json();
    if (!result.ok) throw new SpecUpQueryError(result.error);
    if (!response.ok || !result.envelope) throw new Error("Invalid result");
    return result.envelope;
  } catch (error) {
    if (error instanceof SpecUpQueryError || signal?.aborted) throw error;
    throw new SpecUpQueryError({ code: "LOST_ARK_API_ERROR", status: 502 });
  }
}

/** The web's own code for an api before #1208 (lib/spec-up/upstream.ts PATH_STEP_UNAVAILABLE). */
export const PATH_STEP_UNAVAILABLE = "SPEC_UP_PATH_STEP_UNAVAILABLE";

/**
 * One 추천 순서 step's detail, counted after the earlier steps (api #1208), asked with the path's own sort and
 * 재화 가치 so it matches the row. `step: false` = an api before #1208 answered: the candidate's detail as before
 * (current gear), so the card can say which it shows.
 */
export async function fetchSpecUpPathStep(
  characterName: string,
  order: number,
  sort: PathSort,
  candidateId: string,
  signal?: AbortSignal,
  free: readonly string[] = [],
): Promise<DetailEnvelope & { step: boolean }> {
  const params = withFree(new URLSearchParams({ characterName, sort }), free);
  try {
    const response = await fetch(`/api/characters/spec-up/path/steps/${order}?${params}`, { cache: "no-store", signal });
    const result: BackendResult<DetailEnvelope> = await response.json();
    if (!result.ok) throw new SpecUpQueryError(result.error);
    if (!response.ok || !result.envelope) throw new Error("Invalid result");
    return { ...result.envelope, step: true };
  } catch (error) {
    if (error instanceof SpecUpQueryError && error.info.code === PATH_STEP_UNAVAILABLE)
      return { ...(await fetchSpecUpDetail(characterName, candidateId, signal, null, free)), step: false };
    if (error instanceof SpecUpQueryError || signal?.aborted) throw error;
    throw new SpecUpQueryError({ code: "LOST_ARK_API_ERROR", status: 502 });
  }
}

/** The web's own code for an api before #1218 (lib/spec-up/upstream.ts GOAL_STEP_UNAVAILABLE). */
export const GOAL_STEP_UNAVAILABLE = "SPEC_UP_GOAL_STEP_UNAVAILABLE";

/**
 * One 목표 전투력 step's detail, counted after the earlier steps (api #1218), asked with the goal's own target (sent as the
 * goal request sends it) and 재화 가치. `step: false` = an api before #1218: the candidate's detail as before (current gear).
 */
export async function fetchSpecUpGoalStep(
  characterName: string,
  order: number,
  target: number,
  candidateId: string,
  signal?: AbortSignal,
  free: readonly string[] = [],
): Promise<DetailEnvelope & { step: boolean }> {
  const params = withFree(new URLSearchParams({ characterName, targetCombatPower: target.toFixed(2).replace(/\.?0+$/, "") }), free);
  try {
    const response = await fetch(`/api/characters/spec-up/goal/steps/${order}?${params}`, { cache: "no-store", signal });
    const result: BackendResult<DetailEnvelope> = await response.json();
    if (!result.ok) throw new SpecUpQueryError(result.error);
    if (!response.ok || !result.envelope) throw new Error("Invalid result");
    return { ...result.envelope, step: true };
  } catch (error) {
    if (error instanceof SpecUpQueryError && error.info.code === GOAL_STEP_UNAVAILABLE)
      return { ...(await fetchSpecUpDetail(characterName, candidateId, signal, null, free)), step: false };
    if (error instanceof SpecUpQueryError || signal?.aborted) throw error;
    throw new SpecUpQueryError({ code: "LOST_ARK_API_ERROR", status: 502 });
  }
}

export async function fetchSpecUp(
  characterName: string,
  sort: Sort,
  signal?: AbortSignal,
  includeCooldownGems: boolean | null = null,
  free: readonly string[] = [],
) {
  const params = withFree(new URLSearchParams({ characterName, sort }), free);
  if (includeCooldownGems != null) params.set("includeCooldownGems", String(includeCooldownGems));
  try {
    const response = await fetch(`/api/characters/spec-up?${params}`, { cache: "no-store", signal });
    const result: BackendResult<SpecUpEnvelope> = await response.json();
    if (!result.ok) throw new SpecUpQueryError(result.error);
    if (!response.ok || !result.envelope) throw new Error("Invalid result");
    return result.envelope;
  } catch (error) {
    if (error instanceof SpecUpQueryError || signal?.aborted) throw error;
    throw new SpecUpQueryError({ code: "LOST_ARK_API_ERROR", status: 502 });
  }
}
