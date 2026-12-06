// Home 'LOAKraken 업데이트' card (absorption row N47): the latest LOAKraken 개발자 노트 entries — our own patch
// notes, the same files /news lists — newest first by date (a pinned note is not put on top here: this is a history),
// each marked NEW when it is from the last 7 days. Pure: the page passes the list and its render time and the server
// decides NEW, so the first HTML and the page agree and nothing is added after hydration.
import { byNewest, type DevNoteMeta } from "@/lib/dev-notes/model";
import { kstDate } from "./model";

export const UPDATE_COUNT = 5;
const DAY = 86_400_000;
const NEW_DAYS = 7;

export type HomeUpdate = {
  slug: string;
  title: string;
  date: string;
  fresh: boolean;
};

/** The newest `count` notes by date (version, then name, as /news orders the same day), without bodies; `fresh` = NEW at `now`. */
export const latestUpdates = (
  notes: readonly DevNoteMeta[],
  now: number,
  count = UPDATE_COUNT,
): HomeUpdate[] =>
  notes
    .map((note) => ({ ...note, pinned: false }))
    .sort(byNewest)
    .slice(0, count)
    .map(({ slug, title, date }) => ({
      slug,
      title,
      date,
      fresh: isNewUpdate(date, now),
    }));

/** From the last 7 days in Korea: today and the 6 days before it. A date after today is not new (not out yet). */
export function isNewUpdate(date: string, now: number): boolean {
  const days =
    (Date.parse(`${kstDate(now)}T00:00:00Z`) -
      Date.parse(`${date}T00:00:00Z`)) /
    DAY;
  return Number.isFinite(days) && days >= 0 && days < NEW_DAYS;
}

/** "12.04" from "2026-12-04": the year is left out (the newest few notes). */
export const updateDay = (date: string) => date.slice(5).replace("-", ".");
