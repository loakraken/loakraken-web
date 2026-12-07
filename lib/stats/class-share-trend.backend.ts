// Backend side of class-share-trend.ts: response validation (Ajv + the contract) and the request that uses it.
// Server code and tests only.
import Ajv2020 from "ajv/dist/2020";
import contract from "../../contracts/stats-class-share-trend.openapi.json";
import { backendUrl, requestBackend, type BackendResult } from "../api/backend";
import { tolerantSchemas } from "../api/tolerant";
import { lazyValidator } from "@/lib/api/lazy-validator";
import { classShareTrendSearch, type ClassShareTrendEnvelope, type TrendDays } from "./class-share-trend";

const validate = lazyValidator(() =>
  new Ajv2020({ strict: false, validateFormats: false }).compile<ClassShareTrendEnvelope>({
    $ref: "#/components/schemas/ApiResponseStatsClassShareTrendResponse",
    components: { ...contract.components, schemas: tolerantSchemas(contract.components.schemas) },
  }),
);

export const isClassShareTrendEnvelope = (value: unknown): value is ClassShareTrendEnvelope =>
  validate(value) && value.code === "STATS_CLASS_SHARE_TREND_SUCCESS";

const errorCodes: Record<number, readonly string[]> = {
  400: ["INVALID_REQUEST"],
  // 404: the api has no such endpoint yet (the web out before api #1287; its missing-path code) - the screen leaves the
  // chart out.
  404: ["RESOURCE_NOT_FOUND"],
  429: ["CLIENT_RATE_LIMITED"],
  503: ["STATS_UNAVAILABLE"],
};

export function requestClassShareTrend(
  days: TrendDays,
  origin: string | undefined,
  options: { fetcher?: typeof fetch; signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<BackendResult<ClassShareTrendEnvelope>> {
  const url = backendUrl(origin, "/api/v1/stats/class-share-trend");
  if (url) for (const [key, value] of classShareTrendSearch(days)) url.searchParams.set(key, value);
  return requestBackend(url, { ...options, isValid: isClassShareTrendEnvelope, errorCodes });
}
