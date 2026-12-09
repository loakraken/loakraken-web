// Real efficiency (backend #570·#571, user decision: 효율 = the comparison
// sites' damage share): how much the ark grid gems and the bracelet add, by the
// score engine's own formula. Replaces the combat-power contribution shown before.
import { isGameUpdate } from "../api/game-update";
import { CHARACTER_DATA_UNREADABLE } from "../combat-power/model";
import type { Character } from "./model";

type ArkGridReal = NonNullable<NonNullable<Character["arkGridEfficiency"]>["real"]>;
type BraceletReal = NonNullable<NonNullable<Character["braceletEfficiency"]>["real"]>;

// One formatter for every percent and level here: toLocaleString with options builds a new ICU formatter on each call,
// and these run for every option line on each render (most of a 51-83 ms task on the combat-power load at 360 / CPU
// x4, web profiling 12-10). The same locale and options give the same text (tests/efficiency-real-format.test.ts).
export const twoDecimals = new Intl.NumberFormat("ko-KR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "+4.67%": two decimals as sent (the backend has already cut them). */
export const realPercent = (value: number) => `+${twoDecimals.format(value)}%`;
const finite = (value: number | null | undefined): value is number => value != null && Number.isFinite(value);

export type ArkGridRealView =
  /** Not sent (a backend before it): nothing drawn. */
  | { state: "hidden" }
  /** No ark grid on the character: its gems add nothing (PM-프론트 P3). */
  | { state: "none" }
  /** A grid, but not worked out (any other reason code, known or not). */
  | { state: "pending" }
  /** A grid the 2부 guard held (reasonCode GAME_UPDATE_UNSUPPORTED): not worked out on purpose, never '준비 중'. */
  | { state: "held" }
  /**
   * Some of the character's own data could not be read (CHARACTER_DATA_UNREADABLE, QA v0.3.17 P2-2; api #1183): the
   * gems' effects or another part (weapon, arm guard, …), so CHARACTER_UNREADABLE_TEXT, which names no part; never
   * '준비 중'. UNAVAILABLE (no cores, no weapon or ark passive, a failed computation) stays pending.
   */
  | { state: "unreadable" }
  | {
      state: "ready";
      total: string;
      /** "젬 옵션 +3.21% · 코어 포인트 +1.41%", whichever is known. */
      parts: string | null;
      /**
       * 보스 피해 환산 Lv (X2): the total × 12, "60.24". Null for a supporter: their percent is the change in their own
       * supporter score, not damage, so the dealer scale has no meaning there (계산 검증 11-30 18:43); the percent only.
       */
      bossLevel: string | null;
      series: { label: string; percent: string }[];
      /**
       * Each option line alone (row 6, 계산 검증 11-30 18:25): its real percent and that × 12 as its own 보스 피해 환산
       * Lv. The api multiplies the options together and adds the core points, so the lines never add up to the total
       * (and nothing says they do). `outside`: the api counts it 0 for this character (an option outside its model,
       * such as a support option for a dealer): shown as '—', never '0 Lv'.
       */
      lines: { name: string; level: number | null; percent: string | null; bossLevel: string | null; outside?: true }[];
      /** The core points' own share and Lv (null for a supporter), a line of its own (it is no option). */
      points: { percent: string; bossLevel: string | null } | null;
    };

/**
 * 보스 피해 환산 Lv (X2, PM 총괄 11-22 13:47; 계산 검증 13:46): our own reading of the ark grid efficiency, the total
 * gem real efficiency (options + core points, api #520) as 보스 피해 levels, one level counted as 1/12 %. Our number
 * from our verified model, not claimed equal to any other site's.
 */
export const BOSS_LEVELS_PER_PERCENT = 12;
export const bossLevel = (percent: number) =>
  twoDecimals.format(Math.round(percent * BOSS_LEVELS_PER_PERCENT * 100) / 100);
/** In a supporter's 보스 피해 환산 place: their percent is on the supporter score (no Lv). */
export const SUPPORT_SCORE_NOTE = "서포터 점수 기준";
/** What 아크 그리드 효율 is, by role: damage for a dealer, the supporter score for a supporter (the term's tooltip). */
export const arkEfficiencyMeaning = (supporter: boolean) =>
  supporter
    ? "아크 그리드 젬(옵션·코어 포인트)이 서포터 점수를 몇 % 올려 주는지예요."
    : "아크 그리드 젬(옵션·코어 포인트)이 딜을 몇 % 올려 주는지예요.";
/** What the level is, in our words (the tooltip and its accessible name). */
export const BOSS_LEVEL_NOTE =
  "아크 그리드 효율을 젬 옵션 ‘보스 피해’ 레벨로 바꿔 나타낸 값이에요. 보스 피해 1레벨을 1/12%로 보고 효율에 12를 곱해 셈해요.";

/**
 * `noLevel`: no 보스 피해 환산 Lv anywhere. The Lv is the dealer scale, so it is shown only for a character known to be a
 * dealer: a supporter's percent is on their supporter score (계산 검증 11-30 18:43), and a character whose role is not
 * known gets no Lv either (codex P3 on #2069).
 */
export function arkGridRealView(real: ArkGridReal | null | undefined, hasGrid: boolean, noLevel = false): ArkGridRealView {
  const level = (percent: number) => (noLevel ? null : bossLevel(percent));
  if (!real) return { state: "hidden" };
  // No grid stays '0% · 아크 그리드 없음' whatever the code; a held grid says so (reasonCode is an open string).
  if (real.status !== "OK" || !finite(real.percent)) {
    if (!hasGrid) return { state: "none" };
    if (real.status === "UNSUPPORTED" && isGameUpdate(real.reasonCode)) return { state: "held" };
    if (real.status === "UNSUPPORTED" && real.reasonCode === CHARACTER_DATA_UNREADABLE) return { state: "unreadable" };
    return { state: "pending" };
  }
  const parts = [
    finite(real.optionsPercent) ? `젬 옵션 ${realPercent(real.optionsPercent)}` : null,
    finite(real.pointsPercent) ? `코어 포인트 ${realPercent(real.pointsPercent)}` : null,
  ].filter(Boolean);
  return {
    state: "ready",
    total: realPercent(real.percent),
    parts: parts.length ? parts.join(" · ") : null,
    bossLevel: level(real.percent),
    series: real.series.filter((s) => finite(s.percent)).map((s) => ({ label: s.series, percent: realPercent(s.percent!) })),
    lines: real.options.map((o) =>
      !finite(o.percent)
        ? { name: o.name, level: o.level, percent: null, bossLevel: null }
        : o.percent === 0
          ? { name: o.name, level: o.level, percent: null, bossLevel: null, outside: true as const }
          : { name: o.name, level: o.level, percent: realPercent(o.percent), bossLevel: level(o.percent) },
    ),
    points: finite(real.pointsPercent) ? { percent: realPercent(real.pointsPercent), bossLevel: level(real.pointsPercent) } : null,
  };
}

/**
 * The card's line when the api could not read some of the character's own data (CHARACTER_DATA_UNREADABLE, ark grid
 * and bracelet alike): it may be another part than the cell's own (백엔드 11-30), so it names none. Always this line,
 * never the api's reason (PM 총괄 11-30: one register, and no long sentence wrapping in the 12em cell at 320).
 */
export const CHARACTER_UNREADABLE_TEXT = "캐릭터 정보를 읽지 못해 계산하지 않았어요";

export type BraceletRealView =
  | { state: "hidden" }
  /**
   * No bracelet worn, and the api's no-bracelet answer (UNAVAILABLE): '팔찌 없음' with no %, dealer and supporter alike
   * (계산 검증 12-02: the reference formula gives a no-bracelet dealer 2.09%, so a '0%' would read as a value).
   */
  | { state: "none" }
  /** A supporter: the bracelet shows its grades only, no % (PM-프론트). */
  | { state: "grades" }
  | { state: "pending" }
  /**
   * The bracelet could not be read (api #706: an option the engine does not
   * know). Not 'coming soon' but 'not worked out, and why' (PM-프론트 P3).
   */
  | { state: "unavailable" }
  /** The 2부 guard held it (reasonCode GAME_UPDATE_UNSUPPORTED): '업데이트로 계산 안 함', never '준비 중'. */
  | { state: "held" }
  /** Some of the character's own data could not be read (CHARACTER_DATA_UNREADABLE, api #1183): CHARACTER_UNREADABLE_TEXT. */
  | { state: "unreadable" }
  | { state: "ready"; percent: string; devil: string | null };

/**
 * Two decimals for both roles (the dealer's value is already cut, the
 * supporter's is sent whole). The 악마 피해 value only for a dealer; with the
 * setting on and no such value the plain one stays.
 */
export function braceletRealView(real: BraceletReal | null | undefined, hasBracelet = true): BraceletRealView {
  if (!real) return { state: "hidden" };
  // No bracelet item: the guard and unreadable data keep their own lines first (a partly read character may have lost
  // its bracelet in the reading — never '0%' for missing data, PM-프론트 P2 on #2251); then only the api's own
  // no-bracelet answer (not OK, UNAVAILABLE '팔찌 옵션이 없어…') reads as none. Anything else (an OK value, a pending
  // read) shows as it would with the item.
  if (!hasBracelet) {
    if (real.status === "UNSUPPORTED" && isGameUpdate(real.reasonCode)) return { state: "held" };
    if (real.status === "UNSUPPORTED" && real.reasonCode === CHARACTER_DATA_UNREADABLE) return { state: "unreadable" };
    if (real.status !== "OK" && real.reasonCode === "UNAVAILABLE") return { state: "none" };
  }
  if (real.role === "SUPPORT") return { state: "grades" };
  // UNSUPPORTED + the guard code only, as the 크라켄 helper (another status keeps its own state).
  if (real.status === "UNSUPPORTED" && isGameUpdate(real.reasonCode)) return { state: "held" };
  if (real.status === "UNSUPPORTED" && real.reasonCode === CHARACTER_DATA_UNREADABLE) return { state: "unreadable" };
  // UNAVAILABLE comes with api #706, before the contract lists it: read as a string.
  if ((real.status as string) === "UNAVAILABLE") return { state: "unavailable" };
  if (real.status !== "OK" || !finite(real.percent)) return { state: "pending" };
  return {
    state: "ready",
    percent: realPercent(real.percent),
    devil: finite(real.devilDamagePercent) ? realPercent(real.devilDamagePercent) : null,
  };
}
