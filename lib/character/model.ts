import type { components } from "../api/schema";
import { rateLimitCopy } from "../api/rate-limit";
import { labelOf } from "../api/tolerant";

type GeneratedCharacter = components["schemas"]["CharacterResponse"];
type GeneratedAnalysis = GeneratedCharacter["analysis"];
type GeneratedDiagnostics = GeneratedAnalysis["diagnostics"];
type Finding = Omit<GeneratedDiagnostics["findings"][number], "code"> & {
  code: string;
};
// Rule codes can grow independently; unknown codes still have displayable evidence.
// krakenScore and the efficiencies' real are null when a backend from before
// them sent none (validate.ts).
type GeneratedArkGridEfficiency = NonNullable<GeneratedCharacter["arkGridEfficiency"]>;
type GeneratedBraceletEfficiency = NonNullable<GeneratedCharacter["braceletEfficiency"]>;
export type Character = Omit<GeneratedCharacter, "analysis" | "krakenScore" | "arkGridEfficiency" | "braceletEfficiency"> & {
  analysis: Omit<GeneratedAnalysis, "diagnostics"> & {
    diagnostics: Omit<GeneratedDiagnostics, "findings"> & {
      findings: Finding[];
    };
  };
  krakenScore: GeneratedCharacter["krakenScore"] | null;
  arkGridEfficiency: (Omit<GeneratedArkGridEfficiency, "real"> & { real: GeneratedArkGridEfficiency["real"] | null }) | null;
  braceletEfficiency: (Omit<GeneratedBraceletEfficiency, "real"> & { real: GeneratedBraceletEfficiency["real"] | null }) | null;
};
export type CharacterEnvelope = Omit<
  components["schemas"]["ApiResponseCharacterResponse"],
  "data"
> & { data: Character };
export type CoverageState = Character["coverage"]["equipment"];
export type CoverageSection = Character["coverage"]["gems"];
export type QueryFailure = { code: string; status: number; retryAt?: number; limit?: "client" };
export type CharacterResult =
  | { ok: true; envelope: CharacterEnvelope }
  | { ok: false; error: QueryFailure };

export function normalizeCharacterName(input: string) {
  return input.trim().normalize("NFC");
}

export function characterNameError(input: string) {
  const name = normalizeCharacterName(input);
  if (!name) return "캐릭터 이름을 입력해 주세요.";
  if (name.length > 64) return "캐릭터 이름은 64자 이내로 입력해 주세요.";
  if (!/^[\p{L}\p{N}]+$/u.test(name))
    return "캐릭터 이름에는 문자와 숫자만 사용할 수 있어요.";
  return "";
}

export const coverageLabels: Record<CoverageState, string> = {
  PROVIDED: "데이터 제공",
  PROVIDED_EMPTY: "빈 목록 제공",
  NOT_PROVIDED: "데이터 미제공",
};

/** Coverage label; a state this build does not know yet reads "알 수 없음". */
export const coverageLabel = (state: string) => labelOf(coverageLabels, state);

export function emptyObservation(state: CoverageState) {
  if (state === "NOT_PROVIDED")
    return "전투정보실에서 제공하지 않는 정보라 확인할 수 없어요.";
  if (state === "PROVIDED_EMPTY")
    return "전투정보실 목록이 비어 있어요. 착용하지 않았다는 뜻은 아니에요.";
  return "표시할 항목이 없어요. 착용하지 않았다는 뜻은 아니에요.";
}

export function evidenceAt(
  envelope: unknown,
  pointer: string,
): { found: boolean; value?: unknown } {
  if (!pointer.startsWith("/") || /~(?![01])/u.test(pointer))
    return { found: false };
  let value: unknown = envelope;
  for (const key of pointer
    .slice(1)
    .split("/")
    .map((part) => part.replace(/~1/g, "/").replace(/~0/g, "~"))) {
    if (!value || typeof value !== "object" || !Object.hasOwn(value, key))
      return { found: false };
    value = (value as Record<string, unknown>)[key];
  }
  return { found: true, value };
}

/**
 * LOST_ARK_API_ERROR on a day the official notices name as a maintenance day (Wave C #20, PM 총괄 12-02). The notices
 * give the date only, so the copy never says the maintenance is on right now.
 */
export const MAINTENANCE_DAY_COPY = {
  title: "오늘은 로스트아크 정기 점검일이에요",
  text: "점검 중에는 공식 전투정보실 정보를 받을 수 없어요. 점검이 끝났다면 잠시 뒤 다시 조회해 주세요.",
} as const;

export function failureCopy(error: QueryFailure) {
  switch (error.code) {
    case "INVALID_REQUEST":
      return {
        title: "캐릭터 이름을 확인해 주세요",
        text: "문자와 숫자로 된 1~64자의 이름을 입력해 주세요.",
      };
    case "CHARACTER_NOT_FOUND":
      return {
        title: "캐릭터를 찾지 못했어요",
        text: "이름을 한 번 더 확인하고 다시 검색해 볼까요?",
      };
    case "LOST_ARK_RATE_LIMITED":
      return rateLimitCopy(error);
    // The user's own API key (BYOK, api #804): never retried with ours.
    case "USER_KEY_RATE_LIMITED":
      return {
        title: "등록한 API 키의 호출 한도에 도달했어요",
        text: "공식 API가 이 키의 요청을 잠시 막았어요. 잠시 뒤 다시 시도해 주세요.",
      };
    case "USER_KEY_INVALID":
      return {
        title: "등록한 API 키를 쓸 수 없어요",
        text: "공식 API가 이 키를 받지 않았어요. API 키 설정에서 키를 지우고 다시 입력해 주세요.",
      };
    case "USER_KEY_MALFORMED":
      return {
        title: "등록한 API 키 형식이 맞지 않아요",
        text: "API 키 설정에서 키를 다시 입력해 주세요.",
      };
    case "LOST_ARK_API_TIMEOUT":
      return {
        title: "응답이 늦어지고 있어요",
        text: "조회가 조금 오래 걸리고 있어요. 잠시 뒤 다시 시도해 주세요.",
      };
    case "FRONTEND_API_NOT_CONFIGURED":
    case "LOST_ARK_NOT_CONFIGURED":
      return {
        title: "조회 서비스 연결을 준비하고 있어요",
        text: "서비스 연결 설정이 완료되면 캐릭터를 조회할 수 있어요.",
      };
    case "CHARACTER_CACHE_UNAVAILABLE":
    case "CHARACTER_STORAGE_UNAVAILABLE":
    case "LOST_ARK_GATE_UNAVAILABLE":
      return {
        title: "조회 서비스를 잠시 사용할 수 없어요",
        text: "잠시 문제가 생겼어요. 조금 뒤 다시 시도해 주세요.",
      };
    // The official API answered with an error (Wave C #20): its own words, not the default's '연결을 확인' (which
    // reads as the user's network or our outage). An official maintenance day has its own copy (MAINTENANCE_DAY_COPY).
    case "LOST_ARK_API_ERROR":
      return {
        title: "로스트아크 공식 서버가 응답하지 않았어요",
        text: "잠시 뒤 다시 시도해 주세요.",
      };
    case "INVALID_API_RESPONSE":
      return {
        title: "조회 결과를 확인할 수 없어요",
        text: "받은 정보가 예상과 달라 보여 주지 못했어요. 잠시 후 다시 시도해 주세요.",
      };
    default:
      return {
        title: "캐릭터 정보를 불러오지 못했어요",
        text: "지금은 정보를 불러올 수 없어요. 연결을 확인한 뒤 다시 시도해 주세요.",
      };
  }
}

// Official armory portraits and icon atlases only; never proxy or render arbitrary hosts.
export function safeGameImage(value: string | null | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      (url.hostname === "lostark.game.onstove.com" ||
        url.hostname === "cdn-lostark.game.onstove.com")
      ? url.href
      : null;
  } catch {
    return null;
  }
}

export const safePortrait = safeGameImage;

const gradeKeys: Record<string, string> = {
  일반: "normal",
  고급: "uncommon",
  희귀: "rare",
  영웅: "epic",
  전설: "legendary",
  유물: "relic",
  고대: "ancient",
  에스더: "esther",
};

export function gradeKey(grade: string | null | undefined) {
  return (grade && gradeKeys[grade.trim()]) || "unknown";
}

/**
 * An ark grid gem option's level as both renders show it: ' Lv.N', or ' Lv.?' when the api could not read the level
 * from the tooltip (level null, api #1156). Never 'Lv.null', and never the name alone (that read as a level-less option).
 */
export const gemOptionLevel = (level: number | null | undefined) => (level != null ? ` Lv.${level}` : " Lv.?");