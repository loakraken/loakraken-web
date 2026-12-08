/**
 * How tall each combat-tab panel drawn late on phones will be (#2435, #2439), worked out from this character's own
 * data, so the page has its real length before those panels are drawn. A restored scroll (reload, back/forward) is an
 * offset: with the right lengths above it, it lands on the same panel the reader left. A wrong length moves them to
 * other content; scroll anchoring only keeps the screen still while they scroll.
 *
 * Border-box heights in px, taken from the panels' parts as drawn (e2e on the mock characters; the parts' CSS in
 * detail.module.css and the panels' own modules). The layout changes at a few widths up to 699 (DEFER_STEPS); each
 * panel gives its height for every step. Parts that grow with the screen (card art, the views heatmap) are CSS
 * lengths in vw. Text that would wrap to fewer lines on a wider phone keeps its most lines instead (a min-height in
 * lines on the note or head itself, #2466): where it wraps depends on the system's text drawing, so a step at a
 * measured wrap width would hold on one system only. The lines kept are counted in two ranges: below 360 (small
 * phones, 320 up) and from 360 to 699, so a 360 phone does not keep the lines a 320 one needs.
 */

/**
 * Widths (px) from which a panel's layout changes on phones (detail.module.css gives each its own height): 353, where
 * the four rank boxes are wide enough for their scope in two lines (rank.module.css: 127 px container); 360, the
 * small-phone range's end (rank.module.css max-width 359, the lines kept below 360); 384 / 468 / 552 / 636 where 4..7
 * gems fit a row; 430 and 636, where the ark grid's efficiency line keeps two rows, then one (ARK_READY_HEADS); 481,
 * where the card record's element slots go three a row and the rank boxes leave their narrow type (both max-width
 * 480); 521, where the card record's count joins its title line (max-width 520); 592, where the short skill cards go
 * two a row (260 px tracks on phones).
 */
export const DEFER_STEPS = [353, 360, 384, 430, 468, 481, 521, 552, 592, 636] as const;
/** Below 360: small phones, where text keeps the lines it takes at 320. */
const small = (width: number) => width < 360;
export type DeferStep = (typeof DEFER_STEPS)[number];

/** A panel's height on phones: below the first step (px, or a CSS length), and from each step where it changes. */
export type DeferHeight = {
  readonly at: string;
  /** From that width up to the next step listed (or 699): a step left out keeps the height before it. */
  readonly steps?: Readonly<Partial<Record<DeferStep, string>>>;
};

const px = (value: number) => `${Math.round(value * 10) / 10}px`;
const fixed = (value: number): DeferHeight => ({ at: px(value) });
const sum = (parts: readonly number[]) => parts.reduce((total, part) => total + part, 0);
/** Rows of `size` with `gap` between them. */
const rows = (count: number, size: number, gap: number) => (count > 0 ? count * size + (count - 1) * gap : 0);

/** The height at each width a phone can have: below the first step, and the steps where it differs from the one before. */
const byWidth = (make: (width: number) => string): DeferHeight => {
  const at = make(0);
  const steps: Partial<Record<DeferStep, string>> = {};
  let before = at;
  for (const step of DEFER_STEPS) {
    const value = make(step);
    if (value !== before) steps[step] = value;
    before = value;
  }
  return Object.keys(steps).length ? { at, steps } : { at };
};

/**
 * The custom properties detail.module.css reads for a panel's height: --defer-h, and --defer-h<step> for every step
 * from the first one that differs (each step's media rule falls back to --defer-h, so a step left out of `steps` is
 * given the height before it here).
 */
export function deferVars(height: DeferHeight): Record<string, string> {
  const vars: Record<string, string> = { "--defer-h": height.at };
  let before = height.at;
  for (const step of DEFER_STEPS) {
    before = height.steps?.[step] ?? before;
    if (before !== height.at) vars[`--defer-h${step}`] = before;
  }
  return vars;
}

/** Panel padding (22 top and bottom), title row, the 16 under it. */
const HEAD = 44 + 22.9 + 16;
/**
 * A title row whose meta wraps under the title, its second line kept (detail.module.css .panelHead[data-meta-line]):
 * the skills title (SP, 부위 파괴, 카운터, 자세히) below 384, the ark grid's (질서, 혼돈, 의지력) below 360.
 */
const HEAD_TWO_LINES = 44 + 46 + 16;
/** <Empty>: its 22 above (over the title's 16), two lines held on phones (character.module.css), 12 under. */
const EMPTY = 22 - 16 + 40 + 12;
/** A muted line and a retry button under it (views, card record failures; the rank panel has its own, RANK_RETRY). */
const RETRY = 6 + 32;
/** One line of muted 13px text (a failure line; a rate-limit wait sentence keeps two on phones, .waitLines). */
const MUTED_LINE = 18.6;

/* 보석 -------------------------------------------------------------------- */

const GEM = 66.6;
const GEM_GAP = 12;
/** A group: its small title, 8 under it, the rows; 16 between groups. */
const gemGroup = (count: number, columns: number) => 17.2 + 8 + rows(Math.ceil(count / columns), GEM, GEM_GAP);

/** Gems a row at a width (.gemGrid: 72 px tracks, 12 px gaps, 60 px around the content). */
const gemColumns = (width: number) => (width >= 636 ? 7 : width >= 552 ? 6 : width >= 468 ? 5 : width >= 384 ? 4 : 3);

/** `groups`: the gems in each group drawn (피해 증가, 재사용 대기시간 감소), empty groups left out. */
export function gemsHeight(groups: readonly number[]): DeferHeight {
  const drawn = groups.filter((count) => count > 0);
  if (!drawn.length) return fixed(HEAD + EMPTY);
  return byWidth((width) =>
    px(HEAD + sum(drawn.map((count) => gemGroup(count, gemColumns(width)))) + 16 * (drawn.length - 1)),
  );
}

/* 아크 그리드 ---------------------------------------------------------------- */

/**
 * The efficiency line on top (ArkRealHead): none when hidden, one line in the other states, the figure with its
 * parts when ready, and the per-series line under it.
 */
export type ArkHead = "hidden" | "line" | "ready" | "ready-series";
/**
 * The ready head's rows, held on phones (detail.module.css .braceletEffHead[data-ready], #2470): three below 430, two
 * from 430 to 635, one from 636. Sized for its longest text (+88.88%, 젬 옵션 +88.88% · 코어 포인트 +8.88%, Lv 888.88:
 * a total up to 83.33%), which needs two rows from 412 and one from 614 (Windows, the site font); the 18 / 22 px over
 * that leave room for another system's text drawing. Shorter text keeps the rows (a blank row is no shift).
 */
export const ARK_READY_HEADS = { three: 76.3, two: 55.2, one: 32.6 } as const;
const arkReadyHead = (width: number) =>
  width >= 636 ? ARK_READY_HEADS.one : width >= 430 ? ARK_READY_HEADS.two : ARK_READY_HEADS.three;
const arkHead = (head: ArkHead, width: number) =>
  head === "hidden" ? 0 : head === "line" ? 18.6 + 6 : arkReadyHead(width) + 6 + (head === "ready-series" ? 17.2 : 0);

export function arkGridHeight(grid: {
  present: boolean;
  head: ArkHead;
  effects: number;
  slots: number;
  /** A core with options or named gems: the 'every core' toggle under the list. */
  detail: boolean;
}): DeferHeight {
  // The head's 6 under it and the empty line's 22 above it are one margin (as the title's 16 is, with no head).
  if (!grid.present)
    return byWidth((width) => {
      const head = arkHead(grid.head, width);
      return px(HEAD + (head ? head - 6 + 16 : 0) + EMPTY);
    });
  // A grid has its points and willpower beside the title: under it below 360, where that line is kept.
  return byWidth((width) =>
    px(
      (small(width) ? HEAD_TWO_LINES : HEAD) +
        arkHead(grid.head, width) +
        (grid.effects ? rows(grid.effects, 20.2, 6) + 14 : 0) +
        (grid.slots ? grid.slots * 59 : EMPTY) +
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

/**
 * The record's head (card-collection.module.css .head): the count on a line of its own up to 520 px wide, beside the
 * title from 521.
 */
const recordHead = (width: number) => (width >= 521 ? 32 : 55.2);
/** The six element slots (.elements): two a row up to 480 px wide, three from 481. */
const recordSlots = (width: number) => (width >= 481 ? 216 : 327);
/** A note of the record (12 px): two lines kept from 360, three below (card-collection.module.css). */
const recordNote = (width: number) => (small(width) ? 51.5 : 34.3);
/** The refill line: its button and its note (11 px, line-height 1.5) under it, two lines kept from 360, three below. */
const recordRefill = (width: number) => (small(width) ? 67 + 16.5 : 67);
/**
 * Its head, the refill line, the six element slots and the note; a fold each for the album and the sets. 530.5 drawn
 * from 360 to 480 px.
 */
const recordBase = (width: number) =>
  530.5 - (55.2 - recordHead(width)) - (327 - recordSlots(width)) + (recordRefill(width) - 67) + (recordNote(width) - 34.3);
/**
 * The record's top when it has no records to show: its border line and the 14 under it, the head and its 10, the
 * refill line and its 12 (card-collection.module.css .collection, .head, .refill).
 */
const recordTop = (width: number) => 1 + 14 + recordHead(width) + 10 + recordRefill(width) + 12;
const RECORD_FOLD = 12 + 45;

function recordHeight(record: CardRecord, width: number) {
  switch (record.state) {
    case "paused":
      return 20 + 10 + recordNote(width);
    case "failed":
      return recordTop(width) + MUTED_LINE + RETRY;
    case "limited":
      // The rate-limit wait sentence keeps two lines on phones (card-collection.module.css .waitLines).
      return recordTop(width) + 2 * MUTED_LINE + RETRY;
    case "pending":
      // The placeholder keeps the slots' and both folds' boxes.
      return recordBase(width) + 2 * RECORD_FOLD;
    case "data":
      return (
        recordBase(width) +
        // The note on a roster with nothing recorded yet.
        (record.observed === 0 ? 10 + recordNote(width) : 0) +
        (record.cards > 0 ? RECORD_FOLD : 0) +
        (record.sets > 0 ? RECORD_FOLD : 0)
      );
  }
}

/** A row of card art (3 a row on phones): the art grows with the screen. */
const CARD_ROW = (count: number) => `${count} * (18.8px + 48.75vw) + ${(count - 1) * 10}px`;

export function cardsHeight(cards: { count: number; effects: boolean; record: CardRecord }): DeferHeight {
  const cardRows = Math.ceil(cards.count / 3);
  return byWidth((width) => {
    // No cards: the empty line's 12 under it and the record's 16 above it are one margin.
    const rest = HEAD + (cardRows ? (cards.effects ? 8 + 44 : 0) : EMPTY - 12) + 16 + recordHeight(cards.record, width);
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

/**
 * A row of boxes (scope 2 lines, rank, total, share, the next-tier 2 lines), 6 between rows (rank.module.css): from
 * 481 the full type (10 px padding, 17 px rank); up to 480 the narrow one (8 px, 15 px); below 360 the next-tier line
 * keeps three lines (+16); and four boxes below 353, under 127 px of text room each, keep three scope lines too.
 */
const rankRow = (width: number, shown: number) =>
  width >= 481 ? 150.6 : width >= 360 ? 143.8 : shown === 4 && width < 353 ? 175.5 : 159.8;
/** The metric title, then its boxes and its waiting line (6 apart, the line's own 6 above it; two lines kept). */
const rankMetric = ({ shown, waiting }: RankMetricShape, width: number) => {
  const columns = shown === 1 ? 1 : shown === 3 ? 3 : 2;
  const boxes = shown ? 6 + rows(Math.ceil(shown / columns), rankRow(width, shown), 6) : 0;
  return 17.2 + boxes + (waiting ? 6 + 6 + 34.3 : 0);
};
/** The conditions note, 10 above it: its line and the basis button's line under it, kept on phones. */
const RANK_NOTE = 10 + 44.5;
/** The tier legend, 2 above it: two lines kept on phones. */
const RANK_LEGEND = 2 + 33;
/** RankPanel's retry button (a 13px text button, no padding) and the 6 above it: not the 32px RETRY of other panels. */
const RANK_RETRY = 6 + 18.5;
/** Two metrics, every scope boxed: the placeholder's shape. */
const RANK_FULL: RankShown = { metrics: [{ shown: 4, waiting: false }, { shown: 4, waiting: false }], legend: true };

export function rankHeight(shown: RankShown): DeferHeight {
  if (typeof shown === "object" || shown === "pending") {
    const { metrics, legend } = typeof shown === "object" ? shown : (RANK_FULL as Exclude<RankShown, string>);
    return byWidth((width) =>
      px(
        HEAD +
          sum(metrics.map((metric) => rankMetric(metric, width))) +
          12 * (metrics.length - 1) +
          RANK_NOTE +
          (legend ? RANK_LEGEND : 0),
      ),
    );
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
  return fixed(
    HEAD +
      (engravings.head ? 21.4 + 4 : 0) +
      (engravings.count ? engravings.count * 45 - 1 : EMPTY) +
      (engravings.bonus ? 12 + 10 + 1 + 17.2 : 0),
  );
}

/** `nodes`: for each tree listed under the points, its node count (no tree, no list). */
export function arkPassiveHeight(passive: { present: boolean; nodes: readonly number[] }): DeferHeight {
  if (!passive.present) return fixed(HEAD + EMPTY);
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
 * `skills`: the cards drawn, each with its tripod row or not and its 부위 파괴 · 카운터 line or not (skillBreakLine);
 * undefined: not in this answer. From 592 px the cards go two a row (.skillGrid[data-compact] on phones: 260 px tracks,
 * no card narrower than at 320, so its lines fit one each).
 */
export function skillsHeight(skills: readonly { tripods: boolean; breakLine: boolean }[] | undefined): DeferHeight {
  if (skills === undefined) return fixed(HEAD + 40);
  if (!skills.length) return byWidth((width) => px(skillsHead(width) + EMPTY));
  const card = (skill: { tripods: boolean; breakLine: boolean }) => (skill.tripods ? 75.2 : 65.2) + (skill.breakLine ? 17.1 : 0);
  return byWidth((width) => {
    const perRow = width >= 592 ? 2 : 1;
    const rowsOf = Array.from({ length: Math.ceil(skills.length / perRow) }, (_, i) =>
      Math.max(...skills.slice(i * perRow, i * perRow + perRow).map(card)),
    );
    return px(skillsHead(width) + sum(rowsOf) + 12 * (rowsOf.length - 1));
  });
}

/**
 * The skills title row (detail.module.css .panelHead[data-meta-line="narrow"]). Its meta (SP 480/480 · 부위 파괴 Lv.2
 * ×3 · 카운터 4개 · 자세히; tabular figures, so any such counts are this long) needs 302.7 px beside the title with the
 * site font and 295.5 with the fallback, which fits from a 363 px wide screen. Below 384 it may wrap, so the second line
 * is kept; from 384 it fits with 21 px to spare and the row is one line (#2466 ruling: no blank line at 390-430).
 */
const skillsHead = (width: number) => (width < 384 ? HEAD_TWO_LINES : HEAD);
