// Backend side of emblem-equip.ts: response validation (Ajv + the contract) and the request. Server code and tests
// only — the client imports emblem-equip.ts, which pulls no Ajv into the browser.
import Ajv2020 from "ajv/dist/2020";
import contract from "../../contracts/emblem-equip.openapi.json";
import { backendUrl, requestBackend, type BackendResult } from "../api/backend";
import { tolerantSchemas } from "../api/tolerant";
import { lazyValidator } from "@/lib/api/lazy-validator";
import { emblemEquipSearch, type EmblemEquipEnvelope, type EmblemEquipQuery } from "./emblem-equip";

/**
 * The contract, tolerant of additive changes. hidden · limit · minCell (api #1291) may be missing: an api before it
 * (#697 alone) sends every 휘장 with none of them, and requiring them would fail the whole answer in the deploy window
 * (as #2237 did for the core combinations). The screen then shows the list as sent, with no hidden line.
 */
const schemas = tolerantSchemas(contract.components.schemas);
const response = schemas.EmblemEquipResponse as { required?: string[] };
if (response?.required) response.required = response.required.filter((key) => !["hidden", "limit", "minCell"].includes(key));

const validate = lazyValidator(() =>
  new Ajv2020({ strict: false, validateFormats: false }).compile<EmblemEquipEnvelope>({
    $ref: "#/components/schemas/ApiResponseEmblemEquipResponse",
    components: { ...contract.components, schemas },
  }),
);

export const isEmblemEquipEnvelope = (value: unknown): value is EmblemEquipEnvelope =>
  validate(value) && value.code === "TITLE_EQUIP_SUCCESS";

const errorCodes: Record<number, readonly string[]> = {
  400: ["INVALID_REQUEST", "STATS_INVALID_RANGE"],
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
