import "server-only";
import {
  requestSpecUp,
  requestSpecUpDetail,
  requestSpecUpGoal,
  requestSpecUpGoalStep,
  requestSpecUpPath,
  requestSpecUpPathStep,
} from "./upstream";

export const getSpecUp = (
  characterName: string,
  sort: string | null,
  signal?: AbortSignal,
  includeCooldownGems: string | null = null,
  freeCurrencies: string | null = null,
) => requestSpecUp(characterName, sort, process.env.LOAKRAKEN_API_ORIGIN, { signal }, includeCooldownGems, freeCurrencies);

export const getSpecUpGoal = (characterName: string, target: string | null, signal?: AbortSignal, freeCurrencies: string | null = null) =>
  requestSpecUpGoal(characterName, target, process.env.LOAKRAKEN_API_ORIGIN, { signal }, freeCurrencies);

export const getSpecUpPath = (characterName: string, sort: string | null, signal?: AbortSignal, freeCurrencies: string | null = null) =>
  requestSpecUpPath(characterName, sort, process.env.LOAKRAKEN_API_ORIGIN, { signal }, freeCurrencies);

export const getSpecUpDetail = (
  characterName: string,
  candidateId: string,
  signal?: AbortSignal,
  includeCooldownGems: string | null = null,
  freeCurrencies: string | null = null,
) => requestSpecUpDetail(characterName, candidateId, process.env.LOAKRAKEN_API_ORIGIN, { signal }, includeCooldownGems, freeCurrencies);

export const getSpecUpPathStep = (
  characterName: string,
  order: string,
  sort: string | null,
  signal?: AbortSignal,
  freeCurrencies: string | null = null,
) => requestSpecUpPathStep(characterName, order, sort, process.env.LOAKRAKEN_API_ORIGIN, { signal }, freeCurrencies);

export const getSpecUpGoalStep = (
  characterName: string,
  order: string,
  target: string | null,
  signal?: AbortSignal,
  freeCurrencies: string | null = null,
) => requestSpecUpGoalStep(characterName, order, target, process.env.LOAKRAKEN_API_ORIGIN, { signal }, freeCurrencies);

export { toResponse } from "../api/respond";
