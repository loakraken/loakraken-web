// Synthetic backend for e2e: state (split from tests/mock-backend.mjs, web mock split 12-01).
import { readFileSync } from "node:fs";

export const failures = new Map();
// Planned list sizes (POST /__rows): path -> { rows, times }; the next answers on the path have that many rows.
export const plannedRows = new Map();
export const receiptCalls = new Map();
/** 영수증대원정대: how far the 20-member fill got and when the next request is allowed. */
export const receiptFill = new Map();

export const read = (name) =>
  JSON.parse(
    readFileSync(new URL(`../fixtures/${name}`, import.meta.url), "utf8"),
  );
export const counts = {};
// 스킬 탭 요약 무력화 수 (#2111 P3): 12 active skills (level 10), for a two-digit count and an older tooltip cache.
export const STAGGER_MANY = "무력화많음";
export const STAGGER_OLD = "툴팁옛모양";
// The 12 skills with full info lines, but the tooltip cache lacks one with a 무력화 line (an older cache without it, #2131 P3).
export const STAGGER_MISSING = "툴팁스킬빠짐";
export const staggerSkills = () =>
  Array.from({ length: 12 }, (_, i) => ({
    name: `무력화 스킬 ${i + 1}`,
    icon: "skill.png",
    level: 10,
    type: "일반",
    partBreakLevel: null,
    counter: null,
    tripods: [],
    rune: null,
    gemEffects: [],
    attackType: null,
  }));
// Client addresses that already had their one busy goal answer (api #922, spec-up-goal-retry spec).
export const goalBusyOnce = new Map();
export const rankAsks = new Map();

/**
 * Held answers (web #2472 review P3): a late part waits until its test releases it (POST /__release?key=...) once the
 * page is out without it, or `maxMs` (inside the web server's 1s cap for a handed part), whichever comes first. A key
 * released before its request comes is not held.
 */
const gates = new Map();
export function held(key, maxMs) {
  if (gates.get(key) === "released") return Promise.resolve();
  return new Promise((resolve) => {
    const waiting = gates.get(key) ?? [];
    waiting.push(resolve);
    gates.set(key, waiting);
    setTimeout(resolve, maxMs);
  });
}
export function release(key) {
  const waiting = gates.get(key);
  gates.set(key, "released");
  if (!Array.isArray(waiting)) return 0;
  waiting.forEach((resolve) => resolve());
  return waiting.length;
}
/** BYOK: last four characters of the X-LK-User-Key each character read carried. */
export const userKeys = {};

// Synthetic accessory, bracelet and stone for the simulator screen (web #365
// follow-up): polish/bracelet lines with tooltip grades and stone engravings.
/** The spec-up sample's own gains, so "적용해 보기" shows the same number as its row. */
export const specUpDelta = (change) =>
  change.kind === "GEM_LEVEL" && change.slot === 1
    ? { 9: 24, 10: 48.07 }[change.level] ?? null
    : change.kind === "EQUIPMENT_QUALITY" && change.index === 0 && change.quality === 100
      ? 90.33
      : null;

/**
 * The api's sentence for a 상급 재련 step cost (api #1081 SpecUpCost ADVANCED_REFINE_EXPECTED, develop), with its last
 * clause as asked of 백엔드 (11-22: the screen's A13 rule bans the word the api's version uses); the web's test reads its
 * fixed start only.
 */
export const ADVANCED_REFINE_BASIS =
  "10단계 구간마다 일반·무료·선조 턴의 기대 횟수에 턴마다 재료 1개 즉시 구매 최저가와 골드를 곱해 더한 상급 재련 기대 비용이에요(턴 종류마다 숨결·책 사용을 골라 기대 비용이 가장 작은 조합, 시세가 없는 숨결·책은 쓰지 않음). 지금 단계의 상급 경험치·선조 구슬은 0으로 가정했어요. 실링, 장비 성장(경험치) 비용과 10·20·30단계를 넘는 담금질 재료(귀속)는 넣지 않았어요. 일부 값(10~40단계 1회 재료, 나베르 뒤 선조 확률)은 아직 한 곳에서만 확인한 값이에요.";

/** The synthetic glove: an armour quality change the backend scores as ±0. */
export const armourQuality = (search, change) =>
  change.kind === "EQUIPMENT_QUALITY" && search.loadout.equipment[change.index]?.type === "장갑";
