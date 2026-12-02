import type { BackendFailure, BackendResult } from "../api/backend";
import type { OptionsEnvelope, SimulateEnvelope, SimulateRequest } from "./model";
import type { GemRankingEnvelope, GemRankingRequest } from "./gem-processing";

export class CombatPowerQueryError extends Error {
  info: BackendFailure;
  constructor(info: BackendFailure) {
    super(info.code);
    this.info = info;
  }
}

async function call<T>(path: string, init: RequestInit, signal?: AbortSignal): Promise<T> {
  try {
    const response = await fetch(path, { ...init, cache: "no-store", signal });
    const result: BackendResult<T> = await response.json();
    if (!result.ok) throw new CombatPowerQueryError(result.error);
    if (!response.ok || !result.envelope) throw new Error("Invalid result");
    return result.envelope;
  } catch (error) {
    if (error instanceof CombatPowerQueryError || signal?.aborted) throw error;
    throw new CombatPowerQueryError({ code: "LOST_ARK_API_ERROR", status: 502 });
  }
}

export const postSimulation = (body: SimulateRequest, signal?: AbortSignal) =>
  call<SimulateEnvelope>(
    "/api/combat-power/simulate",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    signal,
  );

export const fetchOptions = (signal?: AbortSignal) =>
  call<OptionsEnvelope>("/api/combat-power/options", {}, signal);

/**
 * The query's signal, also aborted after `ms`: a call that never answers ends as a failure (and is retried or
 * shown) instead of leaving the screen waiting for good. `clear` drops the timer once the call is done.
 */
export function withTimeout(signal: AbortSignal | undefined, ms: number): { signal: AbortSignal; clear: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new DOMException("timed out", "TimeoutError")), ms);
  const stop = () => {
    clearTimeout(timer);
    controller.abort(signal?.reason);
  };
  if (signal?.aborted) stop();
  else signal?.addEventListener("abort", stop, { once: true });
  return {
    signal: controller.signal,
    clear: () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", stop);
    },
  };
}

/** The options, each try ending by `ms` (the timer cleared however it ends). */
export async function fetchOptionsWithin(signal: AbortSignal | undefined, ms: number) {
  const timed = withTimeout(signal, ms);
  try {
    return await fetchOptions(timed.signal);
  } finally {
    timed.clear();
  }
}

/** Worth asking again: no answer, a timeout or a server-side failure (5xx). A 4xx (429 included) is not retried. */
export const isTransient = (error: unknown) => !(error instanceof CombatPowerQueryError) || error.info.status >= 500;

/** 젬 가공 순위 (web #1969). */
export const postGemRanking = (body: GemRankingRequest, signal?: AbortSignal) =>
  call<GemRankingEnvelope>(
    "/api/combat-power/gem-ranking",
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) },
    signal,
  );
