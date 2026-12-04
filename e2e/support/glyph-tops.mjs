// Where a moved text node's glyphs sat against its element's top, before → now (#2063, Wave C #36). Pure: no DOM, so a
// unit test pins every case with fake rects (tests/glyph-tops.test.ts). shifts.mjs injects this same function into the
// page (addInitScript content) and passes what it read there. Diagnostics only: it never changes a shift's value.

/**
 * Both tops of a pair come from the same moment (codex #2063 P2: a moved parent must never read as a font change):
 * - "own": the element itself is a source in this entry → its own previous and current rects.
 * - "ancestor": not a source, but an ancestor is (Wave C #36, codex #2063 P3) → the element moved with it, so its top
 *   then is its top now less the ancestor's vertical move.
 * - "still": neither, and the entry is under Chrome's 5-source cap → it did not move, its top now is its top then.
 * - "capped": neither, at the cap (a mover may have been cut) → 'before' is unknown (null).
 * `now` is the text's top against the element's top now (from the element's own current rect when it is a source).
 *
 * @param {{
 *   textPrev: { y: number } | null | undefined,
 *   textNow: { y: number } | null | undefined,
 *   own: { prev: { y: number }, now: { y: number } } | null | undefined,
 *   ancestor: { prev: { y: number }, now: { y: number } } | null | undefined,
 *   elementTopNow: number,
 *   textTopNow: number,
 *   sourceCount: number,
 * }} input
 * @returns {{ before: number | null, now: number, how: "own" | "ancestor" | "still" | "capped" }}
 */
export function glyphTops({ textPrev, textNow, own, ancestor, elementTopNow, textTopNow, sourceCount }) {
  if (own && textPrev && textNow) return { before: textPrev.y - own.prev.y, now: textNow.y - own.now.y, how: "own" };
  const now = textTopNow - elementTopNow;
  if (!textPrev) return { before: null, now, how: "capped" };
  if (ancestor) return { before: textPrev.y - (elementTopNow - (ancestor.now.y - ancestor.prev.y)), now, how: "ancestor" };
  if (sourceCount < 5) return { before: textPrev.y - elementTopNow, now, how: "still" };
  return { before: null, now, how: "capped" };
}
