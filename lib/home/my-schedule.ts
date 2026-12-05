// 내 일정 (N29): the user's own entries on /schedule, next to the official calendar. Saved in this browser
// only (no server call), as 숙제 체크 is. Dates and times are KST, as the official calendar's are.

/** localStorage key. New with N29: no older key changes. */
export const MY_SCHEDULE_KEY = "loakraken-my-schedule";
export const MY_TITLE_MAX = 40;
export const MY_ENTRIES_MAX = 50;

/**
 * The board's inline script, run where the server HTML is read (before the first paint): with anything saved under
 * the key, the board holds a screen of room (data-mine) for what this browser's storage brings after the page wakes.
 * With nothing saved no room is held, and nothing comes (codex P3-5 on #2385).
 */
export const MY_ROOM_SCRIPT = `try{if(localStorage.getItem(${JSON.stringify(MY_SCHEDULE_KEY)}))document.currentScript.parentElement.setAttribute("data-mine","")}catch(e){}`;

export type MyEntry = {
  id: string;
  title: string;
  /** KST date, YYYY-MM-DD: the day, or the first day of a weekly entry. */
  date: string;
  /** KST time, HH:MM. */
  time: string;
  /** Every week on the same weekday, from `date` on. */
  weekly: boolean;
};
export type MySchedule = { version: 1; entries: MyEntry[] };

export const emptyMySchedule = (): MySchedule => ({ version: 1, entries: [] });

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** A real calendar date (2026-02-30 is not). */
export function isDate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = DATE.exec(value);
  if (!match) return false;
  const [y, m, d] = match.slice(1).map(Number);
  const at = new Date(Date.UTC(y, m - 1, d));
  return at.getUTCFullYear() === y && at.getUTCMonth() === m - 1 && at.getUTCDate() === d;
}

export const isTime = (value: unknown): value is string => typeof value === "string" && TIME.test(value);

/** One saved entry, or null when it is not one (dropped, the rest kept). Fields it does not know are left out. */
function readEntry(value: unknown): MyEntry | null {
  if (!value || typeof value !== "object") return null;
  const entry = value as Record<string, unknown>;
  if (typeof entry.id !== "string" || !entry.id) return null;
  if (typeof entry.title !== "string") return null;
  const title = entry.title.trim().slice(0, MY_TITLE_MAX);
  if (!title || !isDate(entry.date) || !isTime(entry.time)) return null;
  return { id: entry.id, title, date: entry.date, time: entry.time, weekly: entry.weekly === true };
}

/**
 * The saved text, read leniently: nothing saved, text that is not ours or a later version reads as no
 * entries; entries that are not readable are dropped and the others kept (by id once). Every readable entry is
 * kept, past MY_ENTRIES_MAX too (another tab, a later cap), so the next save does not cut any: the cap only stops
 * new ones (draftProblem).
 */
export function parseMySchedule(text: string | null | undefined): MySchedule {
  if (!text) return emptyMySchedule();
  try {
    const value = JSON.parse(text) as { version?: unknown; entries?: unknown };
    if (!value || value.version !== 1 || !Array.isArray(value.entries)) return emptyMySchedule();
    const seen = new Set<string>();
    const entries: MyEntry[] = [];
    for (const item of value.entries) {
      const entry = readEntry(item);
      if (!entry || seen.has(entry.id)) continue;
      seen.add(entry.id);
      entries.push(entry);
    }
    return { version: 1, entries };
  } catch {
    return emptyMySchedule();
  }
}

/**
 * The saved text as this version reads it. `unsupported`: there is text, but not one this version can read (a
 * later version's, or broken): it shows no entries and is never written over, so nothing in it is lost (codex
 * P2-1 on #2385). Nothing saved is not unsupported.
 */
export function readMySchedule(text: string | null | undefined): { schedule: MySchedule; unsupported: boolean } {
  if (!text) return { schedule: emptyMySchedule(), unsupported: false };
  try {
    const value = JSON.parse(text) as { version?: unknown; entries?: unknown } | null;
    if (value && typeof value === "object" && value.version === 1 && Array.isArray(value.entries))
      return { schedule: parseMySchedule(text), unsupported: false };
  } catch {
    // Broken text: unsupported below.
  }
  return { schedule: emptyMySchedule(), unsupported: true };
}

/** The text saved, keys in one order. */
export const serializeMySchedule = (schedule: MySchedule) =>
  JSON.stringify({
    version: 1,
    entries: schedule.entries.map(({ id, title, date, time, weekly }) => ({ id, title, date, time, weekly })),
  });

const dayNumber = (date: string) => Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) / 86_400_000;

/** Whether the entry falls on this KST date: its own day, or for a weekly one any later day on the same weekday. */
export function fallsOn(entry: MyEntry, date: string): boolean {
  if (entry.date === date) return true;
  if (!entry.weekly) return false;
  const days = dayNumber(date) - dayNumber(entry.date);
  return days > 0 && days % 7 === 0;
}

/** The entries on this KST date, by time, then by title. */
export const entriesOn = (schedule: MySchedule, date: string) =>
  schedule.entries
    .filter((entry) => fallsOn(entry, date))
    .sort((a, b) => a.time.localeCompare(b.time) || a.title.localeCompare(b.title, "ko"));

/** What an entry form holds. */
export type MyDraft = { title: string; date: string; time: string; weekly: boolean };

export type MyDraftProblem = "title" | "when" | "full";

/** Why the draft cannot be saved, or null. `editing` is the id being changed (not counted as a new one). */
export function draftProblem(schedule: MySchedule, draft: MyDraft, editing: string | null): MyDraftProblem | null {
  if (!draft.title.trim()) return "title";
  if (!isDate(draft.date) || !isTime(draft.time)) return "when";
  if (!editing && schedule.entries.length >= MY_ENTRIES_MAX) return "full";
  return null;
}

/** Adds the draft as a new entry (with this id), or changes the entry `editing`. The draft must have no problem. */
export function saveDraft(schedule: MySchedule, draft: MyDraft, editing: string | null, id: string): MySchedule {
  const entry: MyEntry = {
    id: editing ?? id,
    title: draft.title.trim().slice(0, MY_TITLE_MAX),
    date: draft.date,
    time: draft.time,
    weekly: draft.weekly,
  };
  if (editing) return { version: 1, entries: schedule.entries.map((item) => (item.id === editing ? entry : item)) };
  return { version: 1, entries: [...schedule.entries, entry] };
}

/** One-off entries this many days past are cleared (/schedule shows this week only: unseen, they filled the cap). */
export const MY_KEEP_DAYS = 7;

/** Without one-off entries more than MY_KEEP_DAYS before `today` (KST date); the same object when none goes. */
export function pruneOld(schedule: MySchedule, today: string): MySchedule {
  const entries = schedule.entries.filter((entry) => entry.weekly || dayNumber(today) - dayNumber(entry.date) <= MY_KEEP_DAYS);
  return entries.length === schedule.entries.length ? schedule : { version: 1, entries };
}

export const removeEntry = (schedule: MySchedule, id: string): MySchedule => ({
  version: 1,
  entries: schedule.entries.filter((entry) => entry.id !== id),
});

/** Which calendar /schedule shows: both (the default), the official one only, or 내 일정 only. */
export type ScheduleShow = "all" | "official" | "mine";
export const readShow = (value: string | string[] | null | undefined): ScheduleShow =>
  value === "official" || value === "mine" ? value : "all";
