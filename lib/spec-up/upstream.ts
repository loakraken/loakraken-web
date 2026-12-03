import { backendUrl, requestBackend, type BackendResult } from "../api/backend";
import { characterNameError, normalizeCharacterName } from "../character/model";
import { isSort, type SpecUpEnvelope } from "./model";
import { isDetailEnvelope, isGoalEnvelope, isGoalStepEnvelope, isPathEnvelope, isPathStepEnvelope, isSpecUpEnvelope } from "./validate";
import type { GoalEnvelope } from "./goal";
import { isPathSort, type PathEnvelope } from "./path";
import type { DetailEnvelope } from "./detail";
import { freeParam, parseFree } from "./free-currencies";

// Backend #318 SpecUpController error table.
const errorCodes: Record<number, readonly string[]> = {
  400: ["INVALID_REQUEST"],
  404: ["SPEC_UP_DISABLED", "CHARACTER_NOT_CACHED"],
  // SPEC_UP_LIST_BUSY (api #1146): the list builds are all taken; Retry-After (1 s). Kept apart from the rate limit.
  429: ["CLIENT_RATE_LIMITED", "SPEC_UP_LIST_BUSY"],
  503: ["CHARACTER_STORAGE_UNAVAILABLE"],
};

type Options = { fetcher?: typeof fetch; signal?: AbortSignal; timeoutMs?: number };

// api #455 SpecUpController goal error table. 429 is listed for its status and
// Retry-After only, so it reads as the shared rate-limit notice.
const goalErrorCodes: Record<number, readonly string[]> = {
  400: ["INVALID_REQUEST", "SPEC_UP_GOAL_OUT_OF_RANGE"],
  404: ["SPEC_UP_DISABLED", "CHARACTER_NOT_CACHED"],
  // api #922: the goal shares the path's computing seats, so it can be busy too (code and
  // Retry-After kept); any other 429 reads as the rate limit.
  429: ["SPEC_UP_BUSY"],
  503: ["CHARACTER_STORAGE_UNAVAILABLE"],
};

/**
 * 재화 가치 (api #1162 freeCurrencies): only the groups this web knows, in the api's order, comma-joined; none = no param,
 * so the answer is the same as without the feature. A crafted request never sends an unknown group (the api answers 400).
 */
const setFree = (url: URL, raw: string | null) => {
  const free = freeParam(parseFree(raw));
  if (free) url.searchParams.set("freeCurrencies", free);
};

export async function requestSpecUpGoal(
  characterName: string,
  target: string | null,
  origin: string | undefined,
  options: Options = {},
  freeCurrencies: string | null = null,
): Promise<BackendResult<GoalEnvelope>> {
  // Same rule as the backend: above 0, at most two decimals (the 2× cap is the backend's).
  if (characterNameError(characterName) || !target || !/^\d{1,9}(\.\d{1,2})?$/.test(target) || Number(target) <= 0)
    return { ok: false, error: { code: "INVALID_REQUEST", status: 400 } };
  const url = backendUrl(origin, "/api/v1/characters/spec-up/goal");
  if (url) {
    url.searchParams.set("characterName", normalizeCharacterName(characterName));
    url.searchParams.set("targetCombatPower", target);
    setFree(url, freeCurrencies);
  }
  // The path search has its own time cap on the backend.
  return requestBackend(url, { timeoutMs: 30_000, ...options, isValid: isGoalEnvelope, errorCodes: goalErrorCodes });
}

// api #794 추천 순서 error table. SPEC_UP_BUSY (every computing seat taken)
// keeps its code and Retry-After; any other 429 reads as the rate limit.
const pathErrorCodes: Record<number, readonly string[]> = {
  400: ["INVALID_REQUEST"],
  404: ["SPEC_UP_DISABLED", "CHARACTER_NOT_CACHED"],
  429: ["SPEC_UP_BUSY"],
  503: ["CHARACTER_STORAGE_UNAVAILABLE"],
};

export async function requestSpecUpPath(
  characterName: string,
  sort: string | null,
  origin: string | undefined,
  options: Options = {},
  freeCurrencies: string | null = null,
): Promise<BackendResult<PathEnvelope>> {
  if (characterNameError(characterName) || (sort !== null && !isPathSort(sort)))
    return { ok: false, error: { code: "INVALID_REQUEST", status: 400 } };
  const url = backendUrl(origin, "/api/v1/characters/spec-up/path");
  if (url) {
    url.searchParams.set("characterName", normalizeCharacterName(characterName));
    if (sort) url.searchParams.set("sort", sort);
    setFree(url, freeCurrencies);
  }
  // Same time cap as the goal path search.
  return requestBackend(url, { timeoutMs: 30_000, ...options, isValid: isPathEnvelope, errorCodes: pathErrorCodes });
}

// 줄 상세 (백엔드 2): same switch and cache as the guide; an id that is no
// longer a candidate (the list changed) is a 404 of its own.
const detailErrorCodes: Record<number, readonly string[]> = {
  400: ["INVALID_REQUEST"],
  404: ["SPEC_UP_DISABLED", "CHARACTER_NOT_CACHED", "SPEC_UP_CANDIDATE_NOT_FOUND"],
  // SPEC_UP_LIST_BUSY (api #1146): the list builds are all taken; Retry-After (1 s). Kept apart from the rate limit.
  429: ["CLIENT_RATE_LIMITED", "SPEC_UP_LIST_BUSY"],
  503: ["CHARACTER_STORAGE_UNAVAILABLE"],
};

/**
 * Candidate ids: a kind and up to four parts — GEM_LEVEL:3:8, and engraving
 * lines carry the name with its spaces, ENGRAVING_LEVEL:기습의 대가:4 (api #573).
 * The id is sent percent-encoded (a space as %20, never "+").
 */
const CANDIDATE_ID = /^[A-Z_]{2,40}(:[^:/?#\\\u0000-\u001f]{1,40}){0,4}$/u;

export async function requestSpecUpDetail(
  characterName: string,
  candidateId: string,
  origin: string | undefined,
  options: Options = {},
  includeCooldownGems: string | null = null,
  freeCurrencies: string | null = null,
): Promise<BackendResult<DetailEnvelope>> {
  if (characterNameError(characterName) || !CANDIDATE_ID.test(candidateId))
    return { ok: false, error: { code: "INVALID_REQUEST", status: 400 } };
  const url = backendUrl(origin, `/api/v1/characters/spec-up/candidates/${encodeURIComponent(candidateId)}`);
  if (url) {
    url.searchParams.set("characterName", normalizeCharacterName(characterName));
    // api #588: only "true"/"false" pass; without it the backend looks among all candidates.
    if (includeCooldownGems === "true" || includeCooldownGems === "false")
      url.searchParams.set("includeCooldownGems", includeCooldownGems);
    // The list's own choice (api #1162: the detail's cost must match the row's).
    setFree(url, freeCurrencies);
  }
  return requestBackend(url, { ...options, isValid: isDetailEnvelope, errorCodes: detailErrorCodes });
}

// api #1208 추천 순서 단계 상세 error table: the path's own (it rebuilds an expired path, so SPEC_UP_BUSY), and
// SPEC_UP_CANDIDATE_NOT_FOUND for an order past the last step or a blocked path.
const stepErrorCodes: Record<number, readonly string[]> = {
  400: ["INVALID_REQUEST"],
  404: ["SPEC_UP_DISABLED", "CHARACTER_NOT_CACHED", "SPEC_UP_CANDIDATE_NOT_FOUND"],
  429: ["CLIENT_RATE_LIMITED", "SPEC_UP_BUSY"],
  503: ["CHARACTER_STORAGE_UNAVAILABLE"],
};

/**
 * The web's own code for an api before #1208 (the route itself is not there: a 404 without one of the codes above).
 * The client then opens the candidate's detail as before (current gear), so either can ship first.
 */
export const PATH_STEP_UNAVAILABLE = "SPEC_UP_PATH_STEP_UNAVAILABLE";

// api #1218 목표 경로 단계 상세 error table: the goal's own (a target out of range, and it rebuilds an expired goal path,
// so SPEC_UP_BUSY), and SPEC_UP_CANDIDATE_NOT_FOUND for an order past the last step.
const goalStepErrorCodes: Record<number, readonly string[]> = {
  400: ["INVALID_REQUEST", "SPEC_UP_GOAL_OUT_OF_RANGE"],
  404: ["SPEC_UP_DISABLED", "CHARACTER_NOT_CACHED", "SPEC_UP_CANDIDATE_NOT_FOUND"],
  429: ["CLIENT_RATE_LIMITED", "SPEC_UP_BUSY"],
  503: ["CHARACTER_STORAGE_UNAVAILABLE"],
};

/** The web's own code for an api before #1218 (no such route): the client opens the candidate's detail as before. */
export const GOAL_STEP_UNAVAILABLE = "SPEC_UP_GOAL_STEP_UNAVAILABLE";

/** One 목표 전투력 step's detail, after the earlier steps (api #1218); asked with the goal's own target and 재화 가치. */
export async function requestSpecUpGoalStep(
  characterName: string,
  order: string,
  target: string | null,
  origin: string | undefined,
  options: Options = {},
  freeCurrencies: string | null = null,
): Promise<BackendResult<DetailEnvelope>> {
  // The goal request's own rule for the target (above 0, at most two decimals).
  if (
    characterNameError(characterName) ||
    !/^([1-9]|[12]\d|30)$/.test(order) ||
    !target ||
    !/^\d{1,9}(\.\d{1,2})?$/.test(target) ||
    Number(target) <= 0
  )
    return { ok: false, error: { code: "INVALID_REQUEST", status: 400 } };
  const url = backendUrl(origin, `/api/v1/characters/spec-up/goal/steps/${order}`);
  if (url) {
    url.searchParams.set("characterName", normalizeCharacterName(characterName));
    url.searchParams.set("targetCombatPower", target);
    setFree(url, freeCurrencies);
  }
  // A rebuilt goal path has the goal's own time cap.
  const result = await requestBackend(url, { timeoutMs: 30_000, ...options, isValid: isGoalStepEnvelope, errorCodes: goalStepErrorCodes });
  if (!result.ok && result.error.status === 404 && !goalStepErrorCodes[404].includes(result.error.code))
    return { ok: false, error: { code: GOAL_STEP_UNAVAILABLE, status: 404 } };
  return result;
}

/** One 추천 순서 step's detail, after the earlier steps (api #1208); asked with the path's own sort and 재화 가치. */
export async function requestSpecUpPathStep(
  characterName: string,
  order: string,
  sort: string | null,
  origin: string | undefined,
  options: Options = {},
  freeCurrencies: string | null = null,
): Promise<BackendResult<DetailEnvelope>> {
  if (characterNameError(characterName) || !/^([1-9]|[12]\d|30)$/.test(order) || (sort !== null && !isPathSort(sort)))
    return { ok: false, error: { code: "INVALID_REQUEST", status: 400 } };
  const url = backendUrl(origin, `/api/v1/characters/spec-up/path/steps/${order}`);
  if (url) {
    url.searchParams.set("characterName", normalizeCharacterName(characterName));
    if (sort) url.searchParams.set("sort", sort);
    setFree(url, freeCurrencies);
  }
  // A rebuilt path has the path's own time cap.
  const result = await requestBackend(url, { timeoutMs: 30_000, ...options, isValid: isPathStepEnvelope, errorCodes: stepErrorCodes });
  if (!result.ok && result.error.status === 404 && !stepErrorCodes[404].includes(result.error.code))
    return { ok: false, error: { code: PATH_STEP_UNAVAILABLE, status: 404 } };
  return result;
}

export async function requestSpecUp(
  characterName: string,
  sort: string | null,
  origin: string | undefined,
  options: Options = {},
  includeCooldownGems: string | null = null,
  freeCurrencies: string | null = null,
): Promise<BackendResult<SpecUpEnvelope>> {
  if (characterNameError(characterName))
    return { ok: false, error: { code: "INVALID_REQUEST", status: 400 } };
  const url = backendUrl(origin, "/api/v1/characters/spec-up");
  if (url) {
    url.searchParams.set("characterName", normalizeCharacterName(characterName));
    if (isSort(sort)) url.searchParams.set("sort", sort);
    // api #573: only "true"/"false" pass; anything else is left to the backend's default.
    if (includeCooldownGems === "true" || includeCooldownGems === "false")
      url.searchParams.set("includeCooldownGems", includeCooldownGems);
    setFree(url, freeCurrencies);
    url.searchParams.set("limit", "50");
  }
  return requestBackend(url, { ...options, isValid: isSpecUpEnvelope, errorCodes });
}
