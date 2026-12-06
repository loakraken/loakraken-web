// Weekly raid homework and gold — pure model, stored in the browser.
// Pick a roster, three gold raids per character, gate and
// "더보기" checks, gold characters n/6, weekly reset on Wednesday 06:00 KST.
// Gold values come from the raid reward data; unknown values stay unknown.
import {
  RAID_DATA,
  modeTotals,
  type Difficulty,
  type Mode,
  type Raid,
} from "./raid-rewards";

export const STORAGE_KEY = "loakraken-homework";
export const GOLD_RAIDS_PER_CHARACTER = RAID_DATA.rules.endContentGoldClearsPerCharacter;
export const GOLD_CHARACTERS = RAID_DATA.rules.goldCharactersPerRoster;
const KST = 9 * 3600_000;
const WEEK = 7 * 86400_000;

/** Start (UTC ms) of the homework week containing `now`: Wednesday 06:00 KST. */
export function weekStart(now: number): number {
  const kst = new Date(now + KST);
  // Days since Wednesday (Wed=3) in KST, then step back past 06:00.
  const day = (kst.getUTCDay() + 7 - 3) % 7;
  let start =
    Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate() - day, 6) - KST;
  if (start > now) start -= WEEK;
  return start;
}
export const nextReset = (now: number) => weekStart(now) + WEEK;

export type RaidPlan = {
  raidId: string;
  difficulty: Difficulty;
  /** Per gate: cleared this week. */
  cleared: boolean[];
  /** Per gate: bonus reward bought. */
  more: boolean[];
};
export type Character = {
  name: string;
  server: string;
  className: string;
  itemLevel: number;
  /** Designated to receive gold (at most GOLD_CHARACTERS). */
  gold: boolean;
  raids: RaidPlan[];
};
/** 카드 보기 (one card per character) or 표 보기 (one row per character). */
export type HomeworkView = "cards" | "table";
/** The roster memo's length limit (one short note). */
export const MEMO_MAX = 200;
export type HomeworkState = {
  version: 1;
  /** weekStart() of the week the progress belongs to. */
  week: number;
  /** In the order the screen shows them (the user can move them). */
  characters: Character[];
  /** The chosen view; absent (saved before N31) reads as cards. */
  view?: HomeworkView;
  /** One short free-text note for the roster; absent = none. */
  memo?: string;
  /** 대표 캐릭터 (N28): one character's name; absent = none. */
  main?: string;
};

export const emptyState = (now: number): HomeworkState => ({
  version: 1,
  week: weekStart(now),
  characters: [],
});

const raidById = (id: string) => RAID_DATA.raids.find((r) => r.id === id);
export const modeOf = (plan: Pick<RaidPlan, "raidId" | "difficulty">) =>
  raidById(plan.raidId)?.modes.find((m) => m.difficulty === plan.difficulty);

/** Raid modes a character can enter and that pay character gold. */
export function eligibleModes(itemLevel: number): { raid: Raid; mode: Mode }[] {
  return RAID_DATA.raids
    .filter((raid) => !raid.rosterWeekly)
    .flatMap((raid) =>
      raid.modes
        .filter((mode) => mode.difficulty !== "SINGLE" && mode.minItemLevel <= itemLevel)
        .map((mode) => ({ raid, mode })),
    );
}

/**
 * Modes a gold character could enter whose clear gold is not settled
 * (no official value and no two sites agreeing). They stay out of the totals
 * and the screen names them (PM 총괄 2026-10-10 03:05).
 */
export function unsettledModes(characters: Pick<Character, "itemLevel" | "gold" | "raids">[]) {
  const found = new Map<string, { raid: Raid; mode: Mode }>();
  for (const character of characters.filter((c) => c.gold)) {
    const chosen = character.raids.map((plan) => modeOf(plan)).filter((m): m is Mode => !!m);
    const floor = Math.min(...chosen.map((m) => m.minItemLevel), character.itemLevel);
    const taken = new Set(character.raids.map((plan) => plan.raidId));
    // Only what could replace a chosen raid: not the same raid, and at least
    // as high as the lowest raid picked (lower content pays less).
    for (const { raid, mode } of eligibleModes(character.itemLevel))
      if (mode.status === "UNVERIFIED" && !taken.has(raid.id) && mode.minItemLevel >= floor)
        found.set(`${raid.id}/${mode.difficulty}`, { raid, mode });
  }
  return [...found.values()];
}

const planFor = (raid: Raid, mode: Mode): RaidPlan => ({
  raidId: raid.id,
  difficulty: mode.difficulty,
  cleared: mode.gates.map(() => false),
  more: mode.gates.map(() => false),
});

/**
 * Default three raids: the best-paying known mode of each raid the character
 * can enter, highest total gold first. Raids whose gold is not published yet
 * are left out (the user can still add them).
 */
export function autoRaids(itemLevel: number, count = GOLD_RAIDS_PER_CHARACTER): RaidPlan[] {
  const best = new Map<string, { raid: Raid; mode: Mode; gold: number }>();
  for (const { raid, mode } of eligibleModes(itemLevel)) {
    const totals = modeTotals(mode);
    if (!totals) continue;
    const current = best.get(raid.id);
    if (!current || totals.gold > current.gold) best.set(raid.id, { raid, mode, gold: totals.gold });
  }
  // Equal gold: the higher entry level, then the newer raid (later in the
  // table) (세르카 노말 over 종막 노말, 계산 검증 #277).
  const order = (id: string) => RAID_DATA.raids.findIndex((r) => r.id === id);
  return [...best.values()]
    .sort(
      (a, b) =>
        b.gold - a.gold ||
        b.mode.minItemLevel - a.mode.minItemLevel ||
        order(b.raid.id) - order(a.raid.id),
    )
    .slice(0, count)
    .map(({ raid, mode }) => planFor(raid, mode));
}

export function addCharacters(
  state: HomeworkState,
  picked: Omit<Character, "gold" | "raids">[],
): HomeworkState {
  const known = new Set(state.characters.map((c) => c.name));
  let goldLeft = GOLD_CHARACTERS - state.characters.filter((c) => c.gold).length;
  const added = [...picked]
    .filter((c) => !known.has(c.name))
    .sort((a, b) => b.itemLevel - a.itemLevel)
    .map((c) => {
      const gold = goldLeft > 0;
      if (gold) goldLeft -= 1;
      return { ...c, gold, raids: autoRaids(c.itemLevel) };
    });
  return { ...state, characters: [...state.characters, ...added] };
}

/** Clears weekly progress when a new week started; keeps the setup. */
export function rollWeek(state: HomeworkState, now: number): HomeworkState {
  const week = weekStart(now);
  if (state.week === week) return state;
  return {
    ...state,
    week,
    characters: state.characters.map((c) => ({
      ...c,
      raids: c.raids.map((r) => ({
        ...r,
        cleared: r.cleared.map(() => false),
        more: r.more.map(() => false),
      })),
    })),
  };
}

export type GoldSummary = {
  /** Gold from cleared gates minus every bonus reward bought (net). */
  earned: number;
  earnedBound: number;
  /** Everything planned, minus the bonus rewards already bought. */
  possible: number;
  possibleBound: number;
  /** Gold spent on bonus rewards ("더보기"), also by non-gold characters. */
  moreSpent: number;
  /** Planned gold that cannot be counted (unpublished values). */
  unknownGates: number;
};

const zero = (): GoldSummary => ({
  earned: 0,
  earnedBound: 0,
  possible: 0,
  possibleBound: 0,
  moreSpent: 0,
  unknownGates: 0,
});

/**
 * Gold one character adds to the roster this week. A bonus reward is paid
 * from bound gold first (official notice 13148, 2025-06-25: where both can be
 * used, bound gold is spent first), so per gate bound = max(0, bound − cost)
 * and the rest of the cost comes out of tradable gold. Raids past the weekly
 * gold limit, and characters not designated for gold, earn nothing but still
 * pay for the bonus rewards they buy.
 */
export function characterGold(character: Character): GoldSummary {
  const out = zero();
  character.raids.forEach((plan, index) => {
    const mode = modeOf(plan);
    if (!mode) return;
    const paysGold = character.gold && index < GOLD_RAIDS_PER_CHARACTER;
    mode.gates.forEach((gate, i) => {
      // A bonus reward can only be bought on a cleared gate: the planned total
      // takes every ticked bonus, the earned total and the spending only
      // count the cleared ones.
      const cost = plan.more[i] ? (gate.moreCost ?? 0) : 0;
      const paid = plan.cleared[i] ? cost : 0;
      out.moreSpent += paid;
      if (!paysGold) {
        out.possible -= cost;
        out.earned -= paid;
        return;
      }
      if (gate.gold === null || gate.boundGold === null) {
        out.unknownGates += 1;
        return;
      }
      const net = gate.gold - cost;
      const bound = Math.max(0, gate.boundGold - cost);
      out.possible += net;
      out.possibleBound += bound;
      if (plan.cleared[i]) {
        out.earned += net;
        out.earnedBound += bound;
      }
    });
  });
  return out;
}

export function rosterSummary(state: HomeworkState) {
  const total = zero();
  let raids = 0;
  let raidsDone = 0;
  let gates = 0;
  let gatesDone = 0;
  for (const c of state.characters) {
    const g = characterGold(c);
    for (const key of Object.keys(total) as (keyof GoldSummary)[]) total[key] += g[key];
    for (const plan of c.raids) {
      raids += 1;
      gates += plan.cleared.length;
      const done = plan.cleared.filter(Boolean).length;
      gatesDone += done;
      if (done === plan.cleared.length && done > 0) raidsDone += 1;
    }
  }
  return {
    ...total,
    goldCharacters: state.characters.filter((c) => c.gold).length,
    raids,
    raidsDone,
    gates,
    gatesDone,
  };
}

/**
 * The text to store: keys in the order parseState gives back, whatever order
 * the screen set them in. A tab that reads a save and saves it back then
 * writes the same text, which raises no new storage event, so two open tabs
 * do not echo each other (a memo typed before 표 보기 would otherwise come
 * back reordered and could drop a keystroke). Old saves keep their text.
 */
export function serializeState(state: HomeworkState): string {
  const { version, week, characters, view, memo, main } = state;
  return JSON.stringify({
    version,
    week,
    characters,
    ...(view !== undefined && { view }),
    ...(memo !== undefined && { memo }),
    ...(main !== undefined && { main }),
  });
}

/** Parses stored JSON defensively; anything unexpected starts fresh. */
export function parseState(text: string | null, now: number): HomeworkState {
  if (!text) return emptyState(now);
  try {
    const value = JSON.parse(text) as HomeworkState;
    if (value?.version !== 1 || !Array.isArray(value.characters) || typeof value.week !== "number")
      return emptyState(now);
    const characters = value.characters
      .filter((c) => c && typeof c.name === "string" && typeof c.itemLevel === "number")
      .map((c) => ({
        ...c,
        gold: !!c.gold,
        raids: (Array.isArray(c.raids) ? c.raids : []).filter((r) => {
          const mode = modeOf(r);
          return mode && Array.isArray(r.cleared) && r.cleared.length === mode.gates.length;
        }),
      }));
    // N31 fields, additive: kept only when present and well-formed, so text
    // saved before them parses to exactly what it did (no new keys).
    const extra: Pick<HomeworkState, "view" | "memo" | "main"> = {};
    if (value.view === "cards" || value.view === "table") extra.view = value.view;
    if (typeof value.memo === "string") extra.memo = value.memo.slice(0, MEMO_MAX);
    // N28: kept only while that character is still in the roster.
    if (typeof value.main === "string" && characters.some((c) => c.name === value.main)) extra.main = value.main;
    return rollWeek({ version: 1, week: value.week, characters, ...extra }, now);
  } catch {
    return emptyState(now);
  }
}



/* Order and bulk checks (사용자 요청 2026-10-11 14:44) ---------------------- */

/**
 * Moves a raid within the character's list. The list order is what is stored
 * (raids[] in the same homework storage, no new field), and it is also what
 * decides gold: the first GOLD_RAIDS_PER_CHARACTER raids pay. Out-of-range
 * moves return the character unchanged.
 */
export function moveRaid(character: Character, from: number, to: number): Character {
  const count = character.raids.length;
  if (from === to || from < 0 || to < 0 || from >= count || to >= count) return character;
  const raids = [...character.raids];
  const [moved] = raids.splice(from, 1);
  raids.splice(to, 0, moved);
  return { ...character, raids };
}

/**
 * Moves a whole character in the roster (N31). The array order is what is
 * stored, like raids[]: no new field. Gold is per character (the switch), so
 * the order changes only what the screen shows first. Out of range: unchanged.
 */
export function moveCharacter(state: HomeworkState, from: number, to: number): HomeworkState {
  const count = state.characters.length;
  if (from === to || from < 0 || to < 0 || from >= count || to >= count) return state;
  const characters = [...state.characters];
  const [moved] = characters.splice(from, 1);
  characters.splice(to, 0, moved);
  return { ...state, characters };
}

/**
 * The roster in the order a reorder list handed out (names), or null when that
 * list no longer matches the roster (a character added or removed meanwhile,
 * a name twice): then nothing is saved and nothing is announced.
 */
export function orderByNames(characters: Character[], names: string[]): Character[] | null {
  if (names.length !== characters.length || new Set(names).size !== names.length) return null;
  const ordered = names.map((name) => characters.find((c) => c.name === name));
  return ordered.every((c): c is Character => !!c) ? ordered : null;
}

/**
 * 표 보기 columns: every raid some character plans, once, in the raid data's
 * own order (never a fixed list), so a raid added to the data shows up here.
 */
export function tableRaids(characters: Pick<Character, "raids">[]): Raid[] {
  const planned = new Set(characters.flatMap((c) => c.raids.map((plan) => plan.raidId)));
  return RAID_DATA.raids.filter((raid) => planned.has(raid.id));
}

/* N28: 대표 캐릭터, 레이드별 완료 / 대상 ---------------------------------- */

/**
 * Makes `name` the roster's 대표 캐릭터, or clears it when it already is (one
 * at a time). A name not in the roster changes nothing.
 */
export function toggleMain(state: HomeworkState, name: string): HomeworkState {
  if (!state.characters.some((c) => c.name === name)) return state;
  return state.main === name ? withoutMain(state) : { ...state, main: name };
}

/** The state with no 대표 (the key gone, so the saved text has none either). */
function withoutMain(state: HomeworkState): HomeworkState {
  const next = { ...state };
  delete next.main;
  return next;
}

/** Removes a character; the 대표 goes with it. */
export function removeCharacter(state: HomeworkState, index: number): HomeworkState {
  const gone = state.characters[index];
  if (!gone) return state;
  const characters = state.characters.filter((_, j) => j !== index);
  const next = { ...state, characters };
  return state.main === gone.name ? withoutMain(next) : next;
}

export type RaidProgress = {
  raid: Raid;
  difficulty: Difficulty;
  /** Characters whose plan for this raid and difficulty has every gate checked. */
  done: number;
  /** Characters planning this raid at this difficulty. */
  planned: number;
};

/**
 * 레이드별 완료 / 대상: one row per raid and difficulty some character plans,
 * in the raid data's order (raids, then each raid's modes), from the same
 * check state the cards and the table use.
 */
export function raidProgress(characters: Pick<Character, "raids">[]): RaidProgress[] {
  const rows: RaidProgress[] = [];
  for (const raid of RAID_DATA.raids) {
    for (const mode of raid.modes) {
      let done = 0;
      let planned = 0;
      for (const c of characters) {
        const plan = c.raids.find((p) => p.raidId === raid.id && p.difficulty === mode.difficulty);
        if (!plan) continue;
        planned += 1;
        if (raidCheckState(plan) === "all") done += 1;
      }
      if (planned > 0) rows.push({ raid, difficulty: mode.difficulty, done, planned });
    }
  }
  return rows;
}

/** "all" · "none" · "some" over cleared gates, for a tri-state check box. */
export type CheckState = "all" | "none" | "some";

const checkStateOf = (flags: boolean[]): CheckState =>
  flags.length > 0 && flags.every(Boolean) ? "all" : flags.some(Boolean) ? "some" : "none";

export const raidCheckState = (plan: RaidPlan): CheckState => checkStateOf(plan.cleared);

export const characterCheckState = (character: Character): CheckState =>
  checkStateOf(character.raids.flatMap((plan) => plan.cleared));

/**
 * Ticks or clears every gate of a raid. Bonus rewards (more[]) stay as chosen:
 * they are a purchase decision, not progress, and only count on cleared gates.
 */
export const setRaidCleared = (plan: RaidPlan, cleared: boolean): RaidPlan => ({
  ...plan,
  cleared: plan.cleared.map(() => cleared),
});

/** The same for every raid of a character (전체 체크). */
export const setCharacterCleared = (character: Character, cleared: boolean): Character => ({
  ...character,
  raids: character.raids.map((plan) => setRaidCleared(plan, cleared)),
});

/** A tri-state box toggles to "all" unless it already is all (then none). */
export const nextCleared = (state: CheckState) => state !== "all";
