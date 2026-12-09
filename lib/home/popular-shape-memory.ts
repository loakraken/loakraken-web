import type { BackendResult } from "@/lib/api/backend";
import { POPULAR_GUILD_PERIODS, type PopularGuildsPeriod } from "@/lib/stats/popular-guilds";
import { shapeOf, type PopularShape } from "./popular-shape";

/**
 * The last shape of each popular list the home's server render had in time (#2593). A later render that misses the
 * list (its ask ran out of time or failed) sends the card out holding that shape instead of a full list's grey rows,
 * so a shorter list or the still-counting line then leaves no empty room and nothing under the card moves.
 *
 * One entry per list the home asks for: the popular characters (24 hours) and the popular guilds per period. The key
 * set is fixed here, so the memory never grows past it whatever the address asks, and an entry holds a count and a
 * status only. A failed answer leaves the entry as it was. Per server process: a new one knows none, and the cards hold
 * a full list as before. Server only (the home page); kept free of "server-only" so the unit tests can load it.
 */
export type ShapeKey = "popular" | `popular-guilds:${PopularGuildsPeriod}`;
const KEYS: ReadonlySet<string> = new Set(["popular", ...POPULAR_GUILD_PERIODS.map((p) => `popular-guilds:${p.id}`)]);
const memory = new Map<ShapeKey, PopularShape>();

type ListAnswer = BackendResult<{ data: { sampleStatus?: string | null; items: readonly unknown[] } }>;

/**
 * Takes one list's answer from the server render: keeps its shape when it came, and gives what the card should hold
 * while the browser asks again when it did not (null: the list is in hand, or no shape is known yet).
 */
export function shapeToHold(key: ShapeKey, answer: ListAnswer): PopularShape | null {
  if (!KEYS.has(key)) return null;
  // Only a whole answer is a shape: the fetch already turns one that is not the contract's into a failure, and a list
  // that is not a list is never kept here either (the card then shows the answer as it is; the memory stays).
  if (answer.ok && Array.isArray(answer.envelope?.data?.items)) {
    memory.set(key, shapeOf(answer.envelope.data));
    return null;
  }
  return answer.ok ? null : (memory.get(key) ?? null);
}

/** For the unit tests only: forgets every shape (a new server process). */
export function forgetShapes() {
  memory.clear();
}
