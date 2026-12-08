// Backend side of emblem-equip.ts: response validation (Ajv + the contract) and the request. Server code and tests
// only — the client imports emblem-equip.ts, which pulls no Ajv into the browser.
import Ajv2020 from "ajv/dist/2020";
import contract from "../../contracts/emblem-equip.openapi.json";
import { backendUrl, requestBackend, type BackendResult } from "../api/backend";
import { tolerantSchemas } from "../api/tolerant";
import { lazyValidator } from "@/lib/api/lazy-validator";
import { emblemEquipSearch, type EmblemEquipEnvelope, type EmblemEquipQuery } from "./emblem-equip";

/**
 * The contract as is: hidden · limit · minCell (api #1291) are required. An api before it (#697 alone) lists every
 * 휘장, those worn by 1–4 included, so its answer fails here like any invalid answer and the tab shows its problem
 * (PM 총괄 #2264: fail closed rather than show cells under 5 or a cut list of our own).
 */
const validate = lazyValidator(() =>
  new Ajv2020({ strict: false, validateFormats: false }).compile<EmblemEquipEnvelope>({
    $ref: "#/components/schemas/ApiResponseEmblemEquipResponse",
    components: { ...contract.components, schemas: tolerantSchemas(contract.components.schemas) },
  }),
);

export const isEmblemEquipEnvelope = (value: unknown): value is EmblemEquipEnvelope =>
  validate(value) && value.code === "TITLE_EQUIP_SUCCESS";

const errorCodes: Record<number, readonly string[]> = {
  400: ["INVALID_REQUEST", "STATS_INVALID_RANGE"],
  429: ["CLIENT_RATE_LIMITED"],
  503: ["STATS_UNAVAILABLE"],
};

export function requestEmblemEquip(
  query: EmblemEquipQuery,
  origin: string | undefined,
  options: { fetcher?: typeof fetch; signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<BackendResult<EmblemEquipEnvelope>> {
  const url = backendUrl(origin, "/api/v1/emblems/equipped");
  if (url) for (const [key, value] of emblemEquipSearch(query)) url.searchParams.set(key, value);
  return requestBackend(url, { ...options, isValid: isEmblemEquipEnvelope, errorCodes });
}
