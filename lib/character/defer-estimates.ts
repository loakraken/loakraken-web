/**
 * How tall each combat-tab panel drawn late on phones will be (#2435, #2439), worked out from this character's own
 * data, so the page has its real length before those panels are drawn. A restored scroll (reload, back/forward) is an
 * offset: with the right lengths above it, it lands on the same panel the reader left. A wrong length moves them to
 * other content; scroll anchoring only keeps the screen still while they scroll.
 *
 * Border-box heights in px at the one-column phone layout (360 px wide), taken from the panels' parts as drawn
 * (e2e on the mock characters; the parts' CSS in detail.module.css). Parts that grow with the screen (card art, the
 * views heatmap) are CSS lengths in vw; the gem rows come for each column count a phone can fit. Text that wraps at
 * another width (a long panel meta at 320) is not followed: what is left is a few lines, which anchoring absorbs.
 */

/** A panel's height on phones: at the narrow layout (px, or a CSS length), and on wider phones. */
export type DeferHeight = {
  readonly at: string;
  /**
   * From 384 / 468 / 552 / 636 px wide, where 4..7 gems fit a row (detail.module.css picks the one for the screen);
   * the skills panel uses the same steps for its title line and its two cards a row.
   */
  readonly columns?: Readonly<Record<4 | 5 | 6 | 7, string>>;
};

const px = (value: number) => `${Math.round(value * 10) / 10}px`;
const fixed = (value: number): DeferHeight => ({ at: px(value) });
const sum = (parts: readonly number[]) => parts.reduce((total, part) => total + part, 0);
/** Rows of `size` with `gap` between them. */
const rows = (count: number, size: number, gap: number) => (count > 0 ? count * size + (count - 1) * gap : 0);

/** Panel padding (22 top and bottom), title row, the 16 under it. */
const HEAD = 44 + 22.9 + 16;
/** A title row that wraps under a long meta (스킬: SP, 부위 파괴, 카운터, 자세히). */
const HEAD_TWO_LINES = 44 + 46 + 16;
/** <Empty>: its 22 above (over the title's 16), two lines on narrow phones and one from 384, 12 under. */
const EMPTY = (wide: boolean) => 22 - 16 + (wide ? 20 : 40) + 12;
/** A height whose text takes one line less from 384 px wide (detail.module.css: the 4-column step and up). */
const wrapping = (make: (wide: boolean) => string): DeferHeight => {
  const wide = make(true);
  return { at: make(false), columns: { 4: wide, 5: wide, 6: wide, 7: wide } };
};
/** A muted line and a retry button under it (views, card record failures; the rank panel has its own, RANK_RETRY). */
const RETRY = 6 + 32;
/** One line of muted 13px text (a failure line; a rate-limit wait sentence keeps two on phones, .waitLines). */
const MUTED_LINE = 18.6;

/* 보석 -------------------------------------------------------------------- */

const GEM = 66.6;
const GEM_GAP = 12;
/** A group: its small title, 8 under it, the rows; 16 between groups. */
const gemGroup = (count: number, columns: number) => 17.2 + 8 + rows(Math.ceil(count / columns), GEM, GEM_GAP);

/** `groups`: the gems in each group drawn (피해 증가, 재사용 대기시간 감소), empty groups left out. */
export function gemsHeight(groups: readonly number[]): DeferHeight {
  const drawn = groups.filter((count) => count > 0);
  if (!drawn.length) return wrapping((wide) => px(HEAD + EMPTY(wide)));
  const at = (columns: number) => px(HEAD + sum(drawn.map((count) => gemGroup(count, columns))) + 16 * (drawn.length - 1));
  return { at: at(3), columns: { 4: at(4), 5: at(5), 6: at(6), 7: at(7) } };
}

/* 아크 그리드 ---------------------------------------------------------------- */

/**
 * The efficiency line on top (ArkRealHead): none when hidden, one line in the other states, the figure with its
 * parts (wrapping to three lines) when ready, and the per-series line under it.
 */
export type ArkHead = "hidden" | "line" | "ready" | "ready-series";
const ARK_HEAD: Record<ArkHead, number> = { hidden: 0, line: 18.6 + 6, ready: 76.3 + 6, "ready-series": 76.3 + 6 + 17.2 };

export function arkGridHeight(grid: {
  present: boolean;
  head: ArkHead;
  effects: number;
  slots: number;
  /** A core with options or named gems: the 'every core' toggle under the list. */
  detail: boolean;
}): DeferHeight {
  // The head's 6 under it and the empty line's 22 above it are one margin (as the title's 16 is, with no head).
  const head = ARK_HEAD[grid.head];
  if (!grid.present) return wrapping((wide) => px(HEAD + (head ? head - 6 + 16 : 0) + EMPTY(wide)));
  return wrapping((wide) =>
    px(
      HEAD +
        head +
        (grid.effects ? rows(grid.effects, 20.2, 6) + 14 : 0) +
        (grid.slots ? grid.slots * 59 : EMPTY(wide)) +
        (grid.detail && grid.slots ? 8 + 44 : 0),
    ),
  );
}

/* 카드 -------------------------------------------------------------------- */

/** What the 원정대 카드 기록 under the cards shows (card-collection-panel.tsx). */
export type CardRecord =
  | { state: "paused" }
  | { state: "pending" }
  | { state: "failed" }
  | { state: "limited" }
  | { state: "data"; observed: number; cards: number; sets: number };

/** Its head, the refill line, the six element slots and the note; a fold each for the album and the sets. */
const RECORD_BASE = 530.5;
/**
 * The record's top when it has no records to show: its border line and the 14 under it, the head (two lines on
 * phones) and its 10, the refill line and its 12 (card-collection.module.css .collection, .head, .refill).
 */
const RECORD_TOP = 1 + 14 + 55.2 + 10 + 67 + 12;
const RECORD_FOLD = 12 + 45;

/** `wide`: from 384 px, where the note on a roster with nothing recorded yet takes one line. */
function recordHeight(record: CardRecord, wide: boolean) {
  switch (record.state) {
    case "paused":
      return 20 + 10 + 34.3;
    case "failed":
      return RECORD_TOP + MUTED_LINE + RETRY;
    case "limited":
      // The rate-limit wait sentence keeps two lines on phones (card-collection.module.css .waitLines).
      return RECORD_TOP + 2 * MUTED_LINE + RETRY;
    case "pending":
      // The placeholder keeps the slots' and both folds' boxes.
      return RECORD_BASE + 2 * RECORD_FOLD;
    case "data":
      return (
        RECORD_BASE +
        (record.observed === 0 ? 10 + (wide ? 17.1 : 34.3) : 0) +
        (record.cards > 0 ? RECORD_FOLD : 0) +
        (record.sets > 0 ? RECORD_FOLD : 0)
      );
  }
}

/** A row of card art (3 a row on phones): the art grows with the screen. */
const CARD_ROW = (count: number) => `${count} * (18.8px + 48.75vw) + ${(count - 1) * 10}px`;

export function cardsHeight(cards: { count: number; effects: boolean; record: CardRecord }): DeferHeight {
  const cardRows = Math.ceil(cards.count / 3);
  return wrapping((wide) => {
    // No cards: the empty line's 12 under it and the record's 16 above it are one margin.
    const rest = HEAD + (cardRows ? (cards.effects ? 8 + 44 : 0) : EMPTY(wide) - 12) + 16 + recordHeight(cards.record, wide);
    return cardRows ? `calc(${px(rest)} + ${CARD_ROW(cardRows)})` : px(rest);
  });
}

/* 순위 -------------------------------------------------------------------- */

/**
 * One metric's boxes as RankPanel draws them: `shown` scopes get a box (1 a row alone, 2 and 4 two a row, 3 three);
 * scopes still short of the sample minimum share one waiting line under them (two lines of 12px text on phones).
 */
export type RankMetricShape = { readonly shown: number; readonly waiting: boolean };

/**
 * RankPanel's states: the ranked one with each metric's boxes and whether the tier legend is under them. "limited" is
 * the rate-limit wait (#2451): its sentence takes two lines on phones up to ~400px and one wider, so the panel keeps
 * two lines for it on every phone (rank.module.css .waitLines) and the height does not hang on where it wraps.
 */
export type RankShown =
  | "pending"
  | "excluded"
  | "not-observed"
  | "failed"
  | "limited"
  | { readonly metrics: readonly RankMetricShape[]; readonly legend: boolean };

/** A row of boxes (scope 2 lines, rank, total, share, the next-tier 2 lines; 10px padding), 6 between rows. */
const RANK_ROW = 143.8;
/** The metric title, then its boxes and its waiting line (6 apart, the line's own 6 above it). */
const rankMetric = ({ shown, waiting }: RankMetricShape) => {
  const columns = shown === 1 ? 1 : shown === 3 ? 3 : 2;
  const boxes = shown ? 6 + rows(Math.ceil(shown / columns), RANK_ROW, 6) : 0;
  return 17.2 + boxes + (waiting ? 6 + 6 + 34.3 : 0);
};
/** The conditions note (its basis button on a line of its own), 10 above it. */
const RANK_NOTE = 10 + 44.5;
/** The tier legend, 2 above it. */
const RANK_LEGEND = 2 + 33;
/** RankPanel's retry button (a 13px text button, no padding) and the 6 above it: not the 32px RETRY of other panels. */
const RANK_RETRY = 6 + 18.5;
/** Two metrics, every scope boxed: the placeholder's shape. */
const RANK_FULL: RankShown = { metrics: [{ shown: 4, waiting: false }, { shown: 4, waiting: false }], legend: true };

export function rankHeight(shown: RankShown): DeferHeight {
  if (typeof shown === "object" || shown === "pending") {
    const { metrics, legend } = typeof shown === "object" ? shown : (RANK_FULL as Exclude<RankShown, string>);
    return fixed(HEAD + sum(metrics.map(rankMetric)) + 12 * (metrics.length - 1) + RANK_NOTE + (legend ? RANK_LEGEND : 0));
  }
  switch (shown) {
    case "excluded":
      // Two metric titles with a '-' each, the conditions note.
      return fixed(HEAD + 2 * (17.2 + 6 + 18.6) + 12 + 10 + 44.5);
    case "not-observed":
      return fixed(HEAD + MUTED_LINE);
    case "failed":
      return fixed(HEAD + MUTED_LINE + RANK_RETRY);
    case "limited":
      return fixed(HEAD + 2 * MUTED_LINE + RANK_RETRY);
  }
}

/* 특성 · 각인 · 아크 패시브 ---------------------------------------------------------- */

/** `cells`: the figures in the two-column grid; `detail`: the 자세히 button under it. */
export function statsHeight(stats: { cells: number; detail: boolean }): DeferHeight {
  if (!stats.cells) return fixed(HEAD + 20);
  return fixed(HEAD + rows(Math.ceil(stats.cells / 2), 17.2 + 25.7, 14) + (stats.detail ? 14 + 20 : 0));
}

/**
 * `head`: the book code / ark passive line; one row (44, a 1px rule between) for each engraving; `bonus`: the stone
 * bonus line under them (12 + 10 above a rule, one small line).
 */
export function engravingsHeight(engravings: { head: boolean; count: number; bonus: boolean }): DeferHeight {
  return wrapping((wide) =>
    px(
      HEAD +
        (engravings.head ? 21.4 + 4 : 0) +
        (engravings.count ? engravings.count * 45 - 1 : EMPTY(wide)) +
        (engravings.bonus ? 12 + 10 + 1 + 17.2 : 0),
    ),
  );
}

/** `nodes`: for each tree listed under the points, its node count (no tree, no list). */
export function arkPassiveHeight(passive: { present: boolean; nodes: readonly number[] }): DeferHeight {
  if (!passive.present) return wrapping((wide) => px(HEAD + EMPTY(wide)));
  const lists = passive.nodes.filter((count) => count > 0);
  // The points' 8 under them and a tree title's 14 above it are one margin.
  return fixed(HEAD + 62.9 + (lists.length ? sum(lists.map((count) => 14 + 20 + 6 + rows(count, 28, 4))) : 8));
}

/* 조회수 · 스킬 --------------------------------------------------------------- */

/**
 * "limited": the rate-limit wait. Its sentence keeps two lines on phones wherever it wraps (views.module.css
 * .waitLines), so the height does not hang on the width.
 */
export type ViewsShown = "pending" | "data" | "failed" | "limited";

export function viewsHeight(shown: ViewsShown): DeferHeight {
  if (shown === "pending") return fixed(HEAD + MUTED_LINE);
  if (shown === "failed") return fixed(HEAD + MUTED_LINE + RETRY);
  if (shown === "limited") return fixed(HEAD + 2 * MUTED_LINE + RETRY);
  // The heatmap's cells are square: the plot grows with the screen.
  return { at: "calc(199.5px + 41.1vw)" };
}

/**
 * `skills`: the cards drawn (each with its tripod row or not); undefined: not in this answer. The title's meta wraps
 * under it on narrow phones and fits beside it from 384; from 552 the cards go two a row (.skillGrid: 220px tracks).
 */
export function skillsHeight(skills: readonly { tripods: boolean }[] | undefined): DeferHeight {
  if (skills === undefined) return fixed(HEAD + 40);
  const card = (skill: { tripods: boolean }) => (skill.tripods ? 75.2 : 65.2);
  const list = (head: number, perRow: number) => {
    if (!skills.length) return px(head + EMPTY(head === HEAD));
    const rowsOf = Array.from({ length: Math.ceil(skills.length / perRow) }, (_, i) =>
      Math.max(...skills.slice(i * perRow, i * perRow + perRow).map(card)),
    );
    return px(head + sum(rowsOf) + 12 * (rowsOf.length - 1));
  };
  const wide = list(HEAD, 1);
  return { at: list(HEAD_TWO_LINES, 1), columns: { 4: wide, 5: wide, 6: list(HEAD, 2), 7: list(HEAD, 2) } };
}
