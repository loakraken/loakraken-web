// T4 팔찌 효과 시뮬레이터 (PM 총괄 11-30), core only: a seeded simulation over the official probability table
// (bracelet-t4.ts, #740: 확률 정보 공개 > 팔찌 T4, last edited 2025-12-30; 계산 검증's 11-30 transcription matches it
// row for row).
// Official rules (계산 검증 11-30 20:55): fixed lines 1 / 2 at 65 / 35; granted lines 유물 1 / 2 at 75 / 25, 고대 2 / 3 at
// 75 / 25; kind 기본 35 · 전투 특성 35 · 특수 30; at most 2 기본 · 2 특성 · 5 특수 across fixed and granted; no duplicates;
// a probability is renormalised over what is excluded (shown p ÷ (100 − shown p of the excluded)); grant-only effects are
// never fixed; fixed lines never change; locks are free; after a convert the player keeps the old or the new lines;
// grants and converts cost 실링 in limited tries; 재변환권: 고대 only, up to 3 more converts, no other cost.
// Our reading, not published (stated as such on screen): the renormalising goes kind first, then effect; 'the same
// effect' is its text without numbers. Not modelled, not published: tries per grade and 실링 per try (inputs, default
// the official example screens' 4 and 60,000), 페온, 승급. A stat line carries its value band's range, not one value in it.
import { BRACELET_T4 } from "./bracelet-t4";

export type Grade = "relic" | "ancient";
export type Kind = "basic" | "combat" | "special";
export type Mode = "fixed" | "grant";
const RULES = BRACELET_T4.rules;
/** 기본 효과 stats as the page names them. */
export const MAIN_STAT = "힘/민/지";
export const VITALITY = "체력";

/** One line on a bracelet. `group`: what 'no duplicates' compares (a stat, or a special effect's text without numbers). */
export type Line = {
  kind: Kind;
  group: string;
  /** "치명", "힘/민/지", or the special effect's text. */
  name: string;
  /** A stat's value band (inclusive), for this grade; null for a special effect (its value is in its text). */
  range: [number, number] | null;
};

export const KIND_LABEL: Record<Kind, string> = { basic: "기본 효과", combat: "전투 특성", special: "특수 효과" };
export const KIND_CAP: Record<Kind, number> = { basic: RULES.maxPerKind.base, combat: RULES.maxPerKind.combatStat, special: RULES.maxPerKind.special };
const KIND_WEIGHT: Record<Kind, number> = { basic: RULES.kindPercent.base, combat: RULES.kindPercent.combatStat, special: RULES.kindPercent.special };

/** 'The same effect': its text with the numbers taken out (계산 검증's reading). */
export const effectGroup = (text: string) => text.replace(/[+-]?\d+(?:[.,]\d+)*%?/g, "#").replace(/\s+/g, " ").trim();

/** Seeded random numbers in [0, 1) (mulberry32): the same seed draws the same bracelet. */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export type Rng = () => number;

/** One of `items` by weight (weights need not sum to 100: what is left is renormalised). */
function pick<T>(items: readonly T[], weight: (item: T) => number, rng: Rng): T {
  const total = items.reduce((s, item) => s + weight(item), 0);
  if (!(total > 0)) throw new Error("nothing to draw");
  let x = rng() * total;
  for (const item of items) {
    x -= weight(item);
    if (x < 0) return item;
  }
  return items[items.length - 1];
}

/** How many lines: the official count table of this grade and mode (fixed or granted). */
export function drawCount(grade: Grade, mode: Mode, rng: Rng): number {
  const table = mode === "fixed" ? RULES.fixedEffectCount : RULES.grantedEffectCount[grade];
  return pick(table, (row) => row.percent, rng).count;
}

type Candidate = { line: Line; p: number };
/** Every line a kind can give, by grade and mode, with its shown probability (built once: grant-only rows left out of fixed). */
const ALL_CANDIDATES: Record<Grade, Record<Mode, Record<Kind, readonly Candidate[]>>> = (() => {
  const stat = (kind: "basic" | "combat", name: string, p: number): Candidate => ({ line: { kind, group: name, name, range: null }, p });
  // The page gives the same stat split for fixed and granted lines.
  const basic = [stat("basic", MAIN_STAT, RULES.baseKindPercent.mainStat), stat("basic", VITALITY, RULES.baseKindPercent.vitality)];
  const combat = RULES.combatStats.map((name) => stat("combat", name, RULES.combatStatEachPercent));
  // A grant-only effect (no fixed chance) is never a fixed line.
  const special = (grade: Grade, mode: Mode): Candidate[] =>
    BRACELET_T4.special[grade]
      .map((row) => ({ row, p: (mode === "fixed" ? row.fixedPercent : row.grantedPercent) ?? 0 }))
      .filter(({ p }) => p > 0)
      .map(({ row, p }) => ({ line: { kind: "special", group: effectGroup(row.text), name: row.text, range: null }, p }));
  const byMode = (grade: Grade) => {
    const of = (mode: Mode) => ({ basic, combat, special: special(grade, mode) });
    return { fixed: of("fixed"), grant: of("grant") };
  };
  return { relic: byMode("relic"), ancient: byMode("ancient") };
})();

/** The lines a kind could still give, by mode, with their shown probability (before renormalising). */
const candidates = (kind: Kind, grade: Grade, mode: Mode, taken: ReadonlySet<string>) =>
  ALL_CANDIDATES[grade][mode][kind].filter((c) => !taken.has(c.line.group));

/** Every effect a fixed line of this grade can be, in table order (for entering the bracelet you own). */
export const fixedChoices = (grade: Grade): Line[] =>
  (["basic", "combat", "special"] as Kind[]).flatMap((kind) => ALL_CANDIDATES[grade].fixed[kind].map((c) => ({ ...c.line })));

/** A stat's value band for this grade (bands by their official probability). */
function drawBand(kind: Kind, name: string, grade: Grade, rng: Rng): [number, number] {
  const bands = kind === "combat" ? BRACELET_T4.combatStat : name === VITALITY ? BRACELET_T4.vitality : BRACELET_T4.mainStat;
  return pick(bands, (b) => b.percent, rng)[grade];
}

/**
 * One more line beside `existing`: the kind first (35 / 35 / 30, renormalised over the kinds still under their cap and
 * with something left), then the effect (its shown probability, renormalised over what is excluded), then a stat's band.
 */
export function drawLine(grade: Grade, mode: Mode, existing: readonly Line[], rng: Rng): Line {
  const taken = new Set(existing.map((l) => l.group));
  const used = (kind: Kind) => existing.filter((l) => l.kind === kind).length;
  const open = (Object.keys(KIND_WEIGHT) as Kind[])
    .filter((k) => used(k) < KIND_CAP[k])
    .map((k) => ({ kind: k, left: candidates(k, grade, mode, taken) }))
    .filter((o) => o.left.length > 0);
  const { left } = pick(open, (o) => KIND_WEIGHT[o.kind], rng);
  const chosen = pick(left, (c) => c.p, rng).line;
  // A fresh object each time: the candidate lists are shared.
  return { ...chosen, range: chosen.kind === "special" ? null : drawBand(chosen.kind, chosen.name, grade, rng) };
}

/** Lines drawn one after another, each beside the ones before (and `existing`). */
function drawLines(grade: Grade, mode: Mode, count: number, existing: readonly Line[], rng: Rng): Line[] {
  const out: Line[] = [];
  for (let i = 0; i < count; i++) out.push(drawLine(grade, mode, [...existing, ...out], rng));
  return out;
}

/** A bracelet's fixed lines as they drop (for sampling; on screen the player enters the bracelet they own). */
export const randomFixed = (grade: Grade, rng: Rng) => drawLines(grade, "fixed", drawCount(grade, "fixed", rng), [], rng);

export type Settings = {
  /** Grants and converts allowed (not published: the official example screens show 4). */
  tries: number;
  /** 실링 per grant or convert (not published: the official example shows 60,000). */
  silling: number;
};
export const DEFAULT_SETTINGS: Settings = { tries: 4, silling: 60_000 };
/** 재변환권: 고대 only, up to 3 more converts, no 실링. */
export const TICKETS: Record<Grade, number> = { relic: 0, ancient: 3 };

export type State = {
  grade: Grade;
  fixed: Line[];
  granted: Line[];
  /** Indexes into `granted` kept through a convert (free). */
  locked: number[];
  triesLeft: number;
  ticketsLeft: number;
  sillingSpent: number;
  ticketsSpent: number;
  /** A convert's new lines waiting for the player's keep-old / take-new choice. */
  pending: Line[] | null;
};

export const start = (grade: Grade, fixed: Line[], settings: Settings = DEFAULT_SETTINGS): State => ({
  grade, fixed, granted: [], locked: [], triesLeft: settings.tries, ticketsLeft: TICKETS[grade], sillingSpent: 0, ticketsSpent: 0, pending: null,
});

/** The first grant: the count by grade, each line beside the fixed ones. One try, its 실링. */
export function grant(state: State, rng: Rng, settings: Settings = DEFAULT_SETTINGS): State {
  if (state.granted.length) throw new Error("already granted");
  if (state.triesLeft < 1) throw new Error("no tries left");
  const granted = drawLines(state.grade, "grant", drawCount(state.grade, "grant", rng), state.fixed, rng);
  return { ...state, granted, triesLeft: state.triesLeft - 1, sillingSpent: state.sillingSpent + settings.silling };
}

/**
 * A convert: every unlocked granted line drawn again, beside the fixed and the locked ones; the result waits as
 * `pending` for the keep / take choice. A try with its 실링, or (고대, tries used up) a 재변환권 with no 실링.
 */
export function convert(state: State, rng: Rng, settings: Settings = DEFAULT_SETTINGS): State {
  if (!state.granted.length) throw new Error("grant first");
  if (state.pending) throw new Error("choose first");
  const useTicket = state.triesLeft < 1;
  if (useTicket && state.ticketsLeft < 1) throw new Error("no tries or tickets left");
  const kept = state.granted.filter((_, i) => state.locked.includes(i));
  const fresh = drawLines(state.grade, "grant", state.granted.length - kept.length, [...state.fixed, ...kept], rng);
  let k = 0;
  const pending = state.granted.map((line, i) => (state.locked.includes(i) ? line : fresh[k++]));
  return useTicket
    ? { ...state, pending, ticketsLeft: state.ticketsLeft - 1, ticketsSpent: state.ticketsSpent + 1 }
    : { ...state, pending, triesLeft: state.triesLeft - 1, sillingSpent: state.sillingSpent + settings.silling };
}

/** The player's choice after a convert: take the new lines or keep the old ones. */
export const choose = (state: State, take: boolean): State =>
  state.pending ? { ...state, granted: take ? state.pending : state.granted, pending: null } : state;

/** A granted line locked or freed (free of charge). */
export const toggleLock = (state: State, index: number): State =>
  index < 0 || index >= state.granted.length
    ? state
    : { ...state, locked: state.locked.includes(index) ? state.locked.filter((i) => i !== index) : [...state.locked, index].sort((a, b) => a - b) };
