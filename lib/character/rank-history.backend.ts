// Backend side of rank-history.ts (api #1307): response validation (Ajv + the contract) and the request. Server code
// and tests only, so the browser never pulls Ajv in.
import Ajv2020 from "ajv/dist/2020";
import contract from "../../contracts/rank-history.openapi.json";
import { backendUrl, requestBackend, type BackendResult } from "../api/backend";
import { tolerantSchemas } from "../api/tolerant";
import { lazyValidator } from "@/lib/api/lazy-validator";
import { characterNameError, normalizeCharacterName } from "./model";
import { isRankHistoryMetric, type RankHistoryEnvelope, type RankHistoryMetric } from "./rank-history";

const validate = lazyValidator(() =>
  new Ajv2020({ strict: false, validateFormats: false }).compile<RankHistoryEnvelope>({
    $ref: "#/components/schemas/ApiResponseStatsRankHistoryResponse",
    components: { ...contract.components, schemas: tolerantSchemas(contract.components.schemas) },
  }),
);

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const isRank = (value: number) => Number.isInteger(value) && value >= 1;

/**
 * The contract, the success code, and what the chart relies on: a real 'yyyy-MM-dd' day per point, whole ranks from
 * 1, dates strictly ascending (one point per day), at most `days` points.
 */
export function isRankHistoryEnvelope(value: unknown): value is RankHistoryEnvelope {
  if (!validate(value) || value.code !== "CHARACTER_RANK_HISTORY_SUCCESS") return false;
  const { points, days } = value.data;
  if (!Number.isInteger(days) || days < 1 || points.length > days) return false;
  return points.every(
    (point, i) =>
      DATE.test(point.date) &&
      Number.isFinite(Date.parse(point.date)) &&
      isRank(point.rankAll) &&
      isRank(point.rankServer) &&
      isRank(point.rankClass) &&
      (i === 0 || point.date > points[i - 1].date),
  );
}

const errorCodes: Record<number, readonly string[]> = {
  // The generated doc (api develop d5083749) lists the stats handler's shared 400 codes too.
  400: ["INVALID_REQUEST", "STATS_INVALID_RANGE", "STATS_TOO_MANY_BINS"],
  // The STATS limiter bucket (백엔드 12-04): a 429 is the client's limit with its countdown, never a 502.
  429: ["CLIENT_RATE_LIMITED"],
  503: ["STATS_UNAVAILABLE"],
};

const invalid = { ok: false as const, error: { code: "INVALID_REQUEST", status: 400 } };

export function requestRankHistory(
  name: string,
  server: string,
  metric: string | null | undefined,
  origin: string | undefined,
  options: { fetcher?: typeof fetch; signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<BackendResult<RankHistoryEnvelope>> {
  const serverName = normalizeCharacterName(server);
  if (characterNameError(name) || characterNameError(serverName)) return Promise.resolve(invalid);
  // Unset is the api's default (COMBAT_POWER); anything else is refused here, never passed on.
  if (metric != null && metric !== "" && !isRankHistoryMetric(metric)) return Promise.resolve(invalid);
  const url = backendUrl(origin, "/api/v1/characters/rank-history");
  url?.searchParams.set("characterName", normalizeCharacterName(name));
  url?.searchParams.set("serverName", serverName);
  if (metric) url?.searchParams.set("metric", metric as RankHistoryMetric);
  return requestBackend(url, { ...options, isValid: isRankHistoryEnvelope, errorCodes });
}
