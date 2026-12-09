/**
 * How a popular list's card (인기 검색 캐릭터, 인기 길드) looked the last time the home's server render had the list
 * (#2593): how many rows it drew, or its still-counting line. Counts and status only, nothing of the rows themselves.
 * A card that waits for its list holds this shape (popular-skeleton.tsx), so the list comes into the room held for it.
 */
export type PopularShape = { status: "LIST"; rows: number } | { status: "COLLECTING" };

/** A full list: the backend gives at most 10 rows for both cards, and a shape holds no more. */
export const POPULAR_ROWS = 10;

/** An answer's shape as the cards draw it: the still-counting line for COLLECTING or no rows (popular-card.tsx). */
export function shapeOf(data: { sampleStatus?: string | null; items: readonly unknown[] }): PopularShape {
  if (data.sampleStatus === "COLLECTING" || data.items.length === 0) return { status: "COLLECTING" };
  return { status: "LIST", rows: Math.min(data.items.length, POPULAR_ROWS) };
}
