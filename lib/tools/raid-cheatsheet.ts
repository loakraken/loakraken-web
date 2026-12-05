// Raid cheat sheet ("컨닝페이퍼"): per gate, the main boss patterns with a
// short description and counterplay. Static data in data/raid-cheatsheet.json.
// Raid ids and difficulties point into raid-rewards.json, so names and gate
// counts come from one place. Text is our own summary of the cited sources;
// sources are kept for review only and never shown on screen.
import raw from "./data/raid-cheatsheet.json";
import { RAID_DATA, type Difficulty, type RaidData } from "./raid-rewards";
import { sourceUrlOk, type SourceUrl } from "./source-url";

/** OFFICIAL: lostark.game.onstove.com. COMMUNITY: the game's main community
 * board, enough on its own (데이터 출처 규칙 10-12). REFERENCE: a reference tool
 * checked page by page. OTHER: anything else; a pattern backed only by OTHER
 * sources needs two of them. */
export type SourceKind = "OFFICIAL" | "COMMUNITY" | "REFERENCE" | "OTHER";
export type CheatSource = SourceUrl & { title: string; checkedAt: string; kind: SourceKind };

/** HP bar counts: `from` is where the pattern starts (higher), `to` where it
 * ends; equal for a one-time trigger. null when no source gives it. */
export type HpBarRange = { from: number | null; to: number | null };

export type Pattern = {
  id: string;
  /** Where in the fight it comes: "1페이즈", "235줄", "정산 게이지", "통상"… */
  phase: string;
  name: string;
  description: string;
  counterplay: string;
  /** One short counter line for the 한 장 보기 (PM 총괄 12-05); left out, the sheet shows the whole counterplay. */
  counterShort?: string;
  hpBars: HpBarRange | null;
  /** Why `hpBars` is null (kept for review; the screen says "줄 구간 정보 없음").
   * Required exactly when `hpBars` is null: no guessed bars (PM 총괄 10-12). */
  hpBarsReason: string | null;
  sources: string[];
};
export type CheatGate = {
  gate: number;
  boss: string;
  /** Total HP bars of the boss, null when unknown. */
  hpBars: number | null;
  patterns: Pattern[];
  /** Why `patterns` is empty; required exactly when it is. */
  missingReason: string | null;
};
export type CheatDifficulty = { difficulty: Difficulty; gates: CheatGate[] };
export type CheatRaid = { raidId: string; difficulties: CheatDifficulty[] };
export type CheatSheetData = {
  version: string;
  checkedAt: string;
  sources: Record<string, CheatSource>;
  raids: CheatRaid[];
};

export const CHEATSHEET_DATA = raw as CheatSheetData;

export const DESCRIPTION_MAX = 80;
export const COUNTERPLAY_MAX = 100;
export const COUNTER_SHORT_MAX = 30;

// Screen text names no source and adds no vague hedges (PM 총괄 데이터 규칙).
// Source and site names come from the shared list in the tests
// (scripts/blocked-terms.mjs), so no name lives in this public repository.
// \s keeps the hedge itself out of this file (회귀 검사 B2 reads source text).
const FORBIDDEN_TEXT = /공지|출처|다를\s수\s있/;

/** Consistency problems in the data; the test suite expects none. */
export function checkCheatSheet(data: CheatSheetData, rewards: RaidData = RAID_DATA): string[] {
  const problems: string[] = [];
  for (const [id, source] of Object.entries(data.sources)) {
    if (!sourceUrlOk(source)) problems.push(`source ${id}: url must be https (or null with its internal-record note)`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(source.checkedAt)) problems.push(`source ${id}: bad checkedAt`);
  }
  const raidIds = new Set<string>();
  for (const raid of data.raids) {
    if (raidIds.has(raid.raidId)) problems.push(`${raid.raidId}: duplicate raid`);
    raidIds.add(raid.raidId);
    const reward = rewards.raids.find((r) => r.id === raid.raidId);
    if (!reward) {
      problems.push(`${raid.raidId}: not in raid-rewards`);
      continue;
    }
    const seen = new Set<Difficulty>();
    for (const difficulty of raid.difficulties) {
      const where = `${raid.raidId}/${difficulty.difficulty}`;
      if (seen.has(difficulty.difficulty)) problems.push(`${where}: duplicate difficulty`);
      seen.add(difficulty.difficulty);
      const mode = reward.modes.find((m) => m.difficulty === difficulty.difficulty);
      if (!mode) problems.push(`${where}: difficulty not in raid-rewards`);
      else if (difficulty.gates.length !== mode.gates.length)
        problems.push(`${where}: ${difficulty.gates.length} gates, raid-rewards has ${mode.gates.length}`);
      difficulty.gates.forEach((gate, i) => {
        const at = `${where} G${gate.gate}`;
        if (gate.gate !== i + 1) problems.push(`${at}: gate out of order`);
        if (!gate.boss.trim()) problems.push(`${at}: no boss name`);
        if (gate.hpBars !== null && (!Number.isInteger(gate.hpBars) || gate.hpBars <= 0))
          problems.push(`${at}: bad hp bars ${gate.hpBars}`);
        if (gate.patterns.length === 0 && !gate.missingReason?.trim())
          problems.push(`${at}: no patterns and no missingReason`);
        if (gate.patterns.length > 0 && gate.missingReason !== null)
          problems.push(`${at}: missingReason set but patterns present`);
        const patternIds = new Set<string>();
        for (const pattern of gate.patterns) {
          const p = `${at} ${pattern.id}`;
          if (!/^[a-z0-9-]+$/.test(pattern.id)) problems.push(`${p}: id must be kebab-case`);
          if (patternIds.has(pattern.id)) problems.push(`${p}: duplicate pattern id`);
          patternIds.add(pattern.id);
          for (const [field, text, max] of [
            ["phase", pattern.phase, 12],
            ["name", pattern.name, 30],
            ["description", pattern.description, DESCRIPTION_MAX],
            ["counterplay", pattern.counterplay, COUNTERPLAY_MAX],
          ] as const) {
            if (!text.trim()) problems.push(`${p}: empty ${field}`);
            if (text.length > max) problems.push(`${p}: ${field} over ${max} chars`);
            if (FORBIDDEN_TEXT.test(text)) problems.push(`${p}: ${field} names a source or hedges`);
          }
          if (pattern.counterShort !== undefined) {
            const text = pattern.counterShort;
            if (!text.trim()) problems.push(`${p}: empty counterShort (leave it out instead)`);
            if (text.length > COUNTER_SHORT_MAX) problems.push(`${p}: counterShort over ${COUNTER_SHORT_MAX} chars`);
            if (FORBIDDEN_TEXT.test(text)) problems.push(`${p}: counterShort names a source or hedges`);
          }
          const range = pattern.hpBars;
          if (!range && !pattern.hpBarsReason?.trim()) problems.push(`${p}: no hp bars and no hpBarsReason`);
          if (range && pattern.hpBarsReason !== null) problems.push(`${p}: hpBarsReason set but hp bars present`);
          if (range && range.from === null && range.to === null) problems.push(`${p}: empty hp bar range (use null)`);
          if (range) {
            for (const v of [range.from, range.to])
              if (v !== null && (!Number.isInteger(v) || v < 0)) problems.push(`${p}: bad hp bar ${v}`);
            if (range.from !== null && range.to !== null && range.from < range.to)
              problems.push(`${p}: hp bars from below to`);
            if (gate.hpBars !== null && range.from !== null && range.from > gate.hpBars)
              problems.push(`${p}: hp bars above the boss total`);
          }
          if (!pattern.sources.length) problems.push(`${p}: no source`);
          const known = pattern.sources.filter((s) => data.sources[s]);
          if (known.length !== pattern.sources.length) problems.push(`${p}: unknown source`);
          if (known.length && known.every((s) => data.sources[s].kind === "OTHER") && known.length < 2)
            problems.push(`${p}: only one OTHER source`);
        }
      });
    }
  }
  return problems;
}

/**
 * The 한 장 보기's counter line: counterShort, else the whole counterplay. Never a cut: the action can be in a later
 * sentence (code review P2 on #2411, PM 총괄 12-05).
 */
export function shortCounter(pattern: Pick<Pattern, "counterplay" | "counterShort">): string {
  return pattern.counterShort?.trim() || pattern.counterplay.trim();
}

/** Patterns that share one line range (`to` null: from that line on; `from` null: until `to`, start not given). */
export type SheetStop = { from: number | null; to: number | null; patterns: Pattern[] };

/**
 * 한 장 보기 (PM 총괄 12-05): the patterns with a line, grouped by range from the highest line down (in order, not to
 * scale), and the ones without a line kept apart, never placed at a guessed line. A gate with no total still gets its
 * ladder from the highest line its patterns give.
 */
export function gateSheet(gate: CheatGate): { stops: SheetStop[]; unlined: Pattern[] } {
  const stops: SheetStop[] = [];
  const unlined: Pattern[] = [];
  for (const pattern of gate.patterns) {
    const bars = pattern.hpBars;
    if (!bars || (bars.from === null && bars.to === null)) {
      unlined.push(pattern);
      continue;
    }
    const stop = stops.find((s) => s.from === bars.from && s.to === bars.to);
    if (stop) stop.patterns.push(pattern);
    else stops.push({ from: bars.from, to: bars.to, patterns: [pattern] });
  }
  // By the one line each rung names, high to low: its start, or its end when only the end is known ('300줄까지';
  // PM 총괄 12-05). On one line: the '-까지' first (it ends where the others start), then the one-line trigger, then
  // the ranges by where they end (the 700줄 break before the 700~300줄 phase), an open end ('…줄부터') last.
  const line = (stop: SheetStop) => stop.from ?? stop.to ?? 0;
  const untilOnly = (stop: SheetStop) => (stop.from === null ? 0 : 1);
  stops.sort(
    (a, b) => line(b) - line(a) || untilOnly(a) - untilOnly(b) || (b.to ?? -1) - (a.to ?? -1),
  );
  return { stops, unlined };
}

/** Cheat sheet of one raid and difficulty, or null when there is none yet. */
export function cheatSheetFor(raidId: string, difficulty: Difficulty): CheatDifficulty | null {
  const raid = CHEATSHEET_DATA.raids.find((r) => r.raidId === raidId);
  return raid?.difficulties.find((d) => d.difficulty === difficulty) ?? null;
}
