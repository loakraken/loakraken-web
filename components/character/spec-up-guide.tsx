"use client";
// 스펙업 tab body (backend #318, PM-프론트 10-11 16:37 ⑤): what to upgrade
// next, ranked by combat power per 10,000 gold (or by the gain alone). Every
// number comes from the backend; candidates it could not compute fold into one
// line per reason, and "적용해 보기" opens the simulator tab with the change.
import {
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useOptimistic,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChangeMark, useChangedCells, type Pulse } from "@/components/ui/changed-cells";
import { GAME_UPDATE_COPY } from "@/lib/api/game-update";
import { failureOf, rateLimitCopy, retryLabel } from "@/lib/api/rate-limit";
import { useRateLimit } from "@/lib/api/use-rate-limit";
import type { Character } from "@/lib/character/model";
import { NO_EDITS, isCoreOpen } from "@/lib/combat-power/model";
import { LIST_BUSY, SpecUpQueryError, fetchSpecUp, listBusyRetry, seatRetryDelay } from "@/lib/spec-up/client";
import {
  SORTS,
  editsFor,
  gearTypeOf,
  keepOrder,
  candidateKindLabel,
  noCombatPower,
  KRAKEN_NOTE_ALL,
  guardedGuide,
  krakenUnavailableCopy,
  krakenUnavailableNote,
  isFreeCost,
  FREE_CHANGE_LEAD,
  listChangeCopy,
  listChangeNames,
  sortCaption,
  splitKrakenCandidates,
  withAvatarRows,
  costPriceNote,
  avatarBuyLine,
  avatarScoreNote,
  buildDrop,
  costWords,
  costRoom,
  gemTarget,
  koreanGold,
  DEFAULT_SORT,
  specUpQuery,
  groupStages,
  hasRankKey,
  splitCandidates,
  armorHeldNotice,
  tryParam,
  withoutRemovedRows,
  type Candidate,
  type Sort,
} from "@/lib/spec-up/model";
import { MINUTE, useClock } from "@/components/home/clock";
import { pathSortsFor, type PathSort } from "@/lib/spec-up/path";
import { oneOfCodec, useUrlState } from "@/lib/tools/url-state";
import {
  FREE_CURRENCIES,
  freeCodec,
  freeEcho,
  freeParam,
  parseFree,
  saveFree,
  savedFreeSnapshot,
  subscribeSavedFree,
  type FreeCurrency,
} from "@/lib/spec-up/free-currencies";
import { SpecUpGoal } from "./spec-up-goal";
import { SpecUpPathList } from "./spec-up-path";
import { TabLink } from "./tab-link";
import { ArmorSimEnabled, SimulatorEnabled, SpecUpAvatarEnabled, SpecUpParts, SpecUpPathEnabled } from "./tabs";
import { SimRemovedKinds } from "@/components/tools/sim-removed";
import { SpecUpRowDetail } from "./spec-up-detail";
import { EXPIRED_LINE, EXPIRED_LINE_SHORT, SpecUpExpired } from "./spec-up-expired";
import { Warning } from "@/components/ui/icons/warning";
import { kstTime } from "./parts";
import styles from "./detail.module.css";
import { pheonText, rateTwo, ratePercent, signedTwo } from "@/lib/spec-up/format";

/** Under a row whose 크라켄 점수 drops (PM 총괄 12-01: plain words, no build names). */
const KRAKEN_DROP_NOTE = "이 단계에서 크라켄 점수가 보는 빌드가 바뀌어 점수가 낮아져요.";

function failureCopy(code: string) {
  switch (code) {
    case "SPEC_UP_DISABLED":
      return { title: "스펙업 가이드는 아직 열리지 않았어요", text: "준비가 끝나면 이 탭에서 바로 보여 드려요." };
    case "CHARACTER_NOT_CACHED":
      // The page shows the character; its backend copy ran out (user 11-08, see notCachedText).
      return { title: "캐릭터 정보를 다시 받아 주세요", text: "받은 지 오래되었어요. 위의 갱신 버튼으로 다시 받은 뒤 열어 주세요." };
    case "CLIENT_RATE_LIMITED":
      return rateLimitCopy({ code });
    // api #1146: every list build taken, even after one more try (Retry-After).
    case LIST_BUSY:
      return { title: "후보 계산이 몰려 있어요", text: "잠시 뒤 다시 불러와 주세요." };
    default:
      return { title: "스펙업 가이드를 불러오지 못했어요", text: "잠시 뒤 다시 시도해 주세요." };
  }
}

/** "—" for a per-gold figure; a cost of 0 says why it was not worked out (read out only). */
function NoFigure({ candidate }: { candidate: Candidate }) {
  if (!isFreeCost(candidate.cost)) return <>—</>;
  return (
    <>
      <span aria-hidden="true">—</span>
      <span className={styles.sr}>비용이 없어 계산하지 않아요</span>
    </>
  );
}

function CostCell({ candidate, pulse, now }: { candidate: Candidate; pulse?: Pulse; now: number | null }) {
  const cost = candidate.cost;
  // Gem costs carry their price time (api #759): a second line on every gem
  // row, fresh or not, so a refresh that turns one stale keeps the row's height.
  const note = now == null ? null : costPriceNote(cost, now);
  // A core gem swap's 페온, not in its gold (api #1261): a line under the amount, drawn with the row.
  const pheon = pheonText(cost?.pheonCount);
  // An avatar bought at the cheapest 거래소 listing (api #1315): a line under the gold, drawn with the row.
  const parts = useContext(SpecUpParts);
  const buy = avatarBuyLine(candidate, parts);
  if (!cost)
    return (
      <td data-cell="cost" data-label="기대 비용">
        —
      </td>
    );
  if (isFreeCost(cost))
    return (
      // No phone label: the text already says 비용 ('기대 비용 추가 비용 없음', QA v0.3.15 RC P3-2).
      <td data-cell="cost" className={styles.specUpMuted}>
        추가 비용 없음
      </td>
    );
  if (cost.status === "OK" && cost.amount != null)
    return (
      <td
        data-cell="cost"
        data-label="기대 비용"
        data-figure=""
        // Holds the width of a longer cost of this size (see costRoom): the
        // minute's refresh does not widen the column or the phone card (A7).
        data-room={cost.unit === "GOLD" ? costRoom(cost.amount) : undefined}
        data-stale={note?.stale || undefined}
        title={`${cost.amount.toLocaleString("ko-KR")}${cost.unit === "GOLD" ? "G" : ` ${cost.unit}`}${buy ? ` · ${buy}` : ""}${pheon ? ` · ${pheon}` : ""}${note ? ` · ${note.text}` : ""}`}
      >
        {/* Right-aligned text rewritten in place starts elsewhere and counts as
            moving (A7): a new amount draws new text. */}
        <ChangeMark key={cost.amount} pulse={pulse}>
          {cost.unit === "GOLD" ? `${koreanGold(cost.amount)}G` : `${cost.amount.toLocaleString("ko-KR")} ${cost.unit}`}
        </ChangeMark>
        {buy && <small className={styles.specUpCostTime}>{buy}</small>}
        {pheon && <small className={styles.specUpCostTime}>{pheon}</small>}
        {note && <small className={styles.specUpCostTime}>{note.text}</small>}
      </td>
    );
  const words = costWords({ kind: candidate.kind, cost }, parts);
  return (
    // The phone label only where the text does not already say 비용 ('기대 비용 비용 미확인', QA v0.3.15 RC P3-2).
    <td
      data-cell="cost"
      data-label={/비용/.test(words) ? undefined : "기대 비용"}
      className={styles.specUpMuted}
      title={cost.basis}
    >
      {words}
    </td>
  );
}

/**
 * A supporter's list (api #722): ranked by the supporter score per 100,000
 * gold, the only order there is for them (no combat-power model), so the bar
 * shows that one basis, the score columns say 서포터 점수, and there is no
 * simulator link (the simulator is combat power). The tab shows this only for
 * a scored answer.
 */
const SUPPORTER_SORTS = [{ id: "KRAKEN", label: "서포터 점수 기준" }] as const;

/**
 * 추천 순서 is the first chip of the list (사용자 결정 layout A, 11-02) and the
 * dealer's first view; the other chips are the candidate list's sorts.
 */
type View = "PATH" | Sort;
const PATH_CHIP = { id: "PATH", label: "추천 순서" } as const;
const VIEWS = [PATH_CHIP.id, ...SORTS.map((s) => s.id)] as const;
const viewCodec = oneOfCodec<View>(VIEWS);

export default function SpecUpGuide({
  data,
  supporter = false,
  firstFree: tabFree,
}: {
  data: Character;
  supporter?: boolean;
  /** The 재화 가치 the tab asked its first list with, kept since the tab opened (the key that list is under). */
  firstFree?: readonly FreeCurrency[];
}) {
  const name = data.characterName;
  const sortsId = useId();
  // For gem price times ("21:05 시세" / a date when not today).
  const now = useClock(MINUTE);
  const pathEnabled = useContext(SpecUpPathEnabled);
  const queryClient = useQueryClient();
  // 재화 가치 (api #1162): materials the player already has, counted as 0 gold. In the address (replaceState: no
  // remount, A7); a link's unknown group is dropped, none chosen = no param (the answer as without the feature).
  const [free, setFree] = useUrlState<FreeCurrency[]>("free", [], freeCodec);
  // The pressed chips show at once; the list follows when drawn (as the sort chips, #1852).
  const [freeShown, pressFree] = useOptimistic(free);
  // 저장한 선택 (row 8, presets): one chip set kept in this browser. Both buttons are always drawn, so reading storage
  // only turns them on or off (nothing appears or moves).
  const saved = useSyncExternalStore(subscribeSavedFree, savedFreeSnapshot, () => null);
  const savedNow = saved != null && saved === (freeParam(freeShown) ?? "");
  // What a press did, read out once. Each message is a new node (`n`), so the same words said again are read again
  // (codex P3 on #2053: a second save within the 3 s was silent).
  const [presetTold, setPresetTold] = useState<{ text: string; n: number }>({ text: "", n: 0 });
  const tellPreset = (text: string) => setPresetTold((told) => ({ text, n: told.n + 1 }));
  useEffect(() => {
    if (!presetTold.text) return;
    const timer = window.setTimeout(() => setPresetTold((told) => ({ ...told, text: "" })), 3_000);
    return () => window.clearTimeout(timer);
  }, [presetTold]);
  const presetWhyId = useId();
  // The tab's first answer (a supporter's is the scored list) is here before the guide mounts.
  // It says whether 추천 순서 by score runs for this character (supportOrderAvailable, api #971):
  // the web never asks the path with sort=KRAKEN to find out (백엔드 11-15).
  // Read with the choice the tab opened with, as the tab keeps it (#2033): what runs does not depend on the choice,
  // and a choice not asked for yet has no answer, which read as 'not available' until it came (the supporter's
  // 추천 순서 and a KRAKEN rule went away and back). The tab's own kept value, not the address again: the address
  // can change before the guide mounts (the 스펙업 tab link clicked while the first list loads drops `free`).
  const [ownFirst] = useState(free);
  const firstFree = tabFree ?? ownFirst;
  const first = queryClient.getQueryData<{
    data: { krakenRuleVersion?: unknown; krakenSortUnavailableReason?: unknown; supportOrderAvailable?: boolean };
  }>(specUpQuery(name, data.fetchedAt, supporter ? "KRAKEN" : DEFAULT_SORT, supporter ? false : null, firstFree))?.data;
  const supportOrder = first?.supportOrderAvailable === true;
  // A supporter's 추천 순서 is the score one, so it exists only where that runs (PM 총괄 11-15:
  // their default once it is on).
  const pathOpen = pathEnabled && (!supporter || supportOrder);
  const pathSorts = pathSortsFor(supportOrder, supporter);
  // The chip lives in the address (replaceState: no remount, A7). Without 추천 순서 a
  // supporter has the one 서포터 점수 list; without SPEC_UP_PATH nobody has 추천 순서.
  const firstView: View = pathOpen ? "PATH" : supporter ? "KRAKEN" : DEFAULT_SORT;
  const [chosen, setView] = useUrlState<View>("sort", firstView, viewCodec);
  const view: View = supporter
    ? chosen === "PATH" && pathOpen
      ? "PATH"
      : "KRAKEN"
    : chosen === "PATH" && !pathOpen
      ? DEFAULT_SORT
      : chosen;
  const pathShown = view === "PATH";
  // A press draws the new list in a transition (#1852): the list for a sort already asked for is
  // there at once, and drawing its ~50 rows inside the click kept the first paint 112~248ms away
  // at 320 · CPU 4×. The pressed chip and the bar (cooldown toggle, why 크라켄 is off, 추천 순서's
  // 기준) follow the press in the same paint (chip/chipSort); the list follows when drawn.
  const [switching, startSwitch] = useTransition();
  const [chip, pressChip] = useOptimistic(view);
  // The candidate list behind 추천 순서 stays the first list (the tab asked for it).
  const sort: Sort = view === "PATH" ? (supporter ? "KRAKEN" : DEFAULT_SORT) : view;
  const [pickedPathSort, setPathSort] = useState<PathSort>(supporter ? "KRAKEN" : "EFFICIENCY");
  // Only a rule on screen is asked for: KRAKEN never goes out where the api did not offer it.
  const pathSort: PathSort = pathSorts.some((s) => s.id === pickedPathSort)
    ? pickedPathSort
    : (pathSorts[0]?.id ?? "EFFICIENCY");
  // '적용해 보기' opens the simulator tab, which exists only with COMBAT_POWER_SIM on (#1260).
  const simulator = useContext(SimulatorEnabled);
  const armor = useContext(ArmorSimEnabled);
  // Refine opens for the weapon only (api #884): the button needs the slot of a refine step (#1567).
  const gearType = useMemo(() => gearTypeOf(data), [data]);
  // 크라켄 점수 정렬 (api #573) leaves 작열 (cooldown) gems out by default; the user can add them.
  const [cooldown, setCooldown] = useState(false);
  // Each press flips the latest value (updater forms): two presses before the first list is drawn leave it
  // as it was, not on twice (codex P2 on #1857).
  const [cooldownShown, flipCooldownShown] = useOptimistic(cooldown, (on: boolean) => !on);
  // The first list (the tab's first answer) tells whether the backend knows
  // 크라켄 점수 (api #573 fields present). If not, 크라켄 점수 정렬 is not
  // sent — an older backend refuses the value — and the list stays as it is.
  // A supporter's first answer was already a scored 크라켄 list (the tab checked).
  const krakenKnown = supporter
    ? true
    : first
      ? first.krakenRuleVersion !== undefined || first.krakenSortUnavailableReason !== undefined
      : null;
  const requestSort: Sort = sort === "KRAKEN" && krakenKnown === false ? "EFFICIENCY" : sort;
  const includeCooldownGems = requestSort === "KRAKEN" ? cooldown : null;
  // The list is asked with the choice only while it is on screen (#2033): under 추천 순서 a press asks the path,
  // not this hidden list (each costs a list seat); it follows once the list is shown again.
  const [listAsked, setListAsked] = useState(free);
  if (!pathShown && listAsked !== free) setListAsked(free);
  const listAskFree = pathShown ? listAsked : free;
  const query = useQuery({
    queryKey: specUpQuery(name, data.fetchedAt, requestSort, includeCooldownGems, listAskFree),
    queryFn: ({ signal }) => fetchSpecUp(name, requestSort, signal, includeCooldownGems, listAskFree),
    staleTime: 60_000,
    // A new sort keeps the old list on screen until the new one arrives.
    placeholderData: keepPreviousData,
    // The tab asked for this list a moment ago; "다시 불러오기" refetches.
    refetchOnMount: false,
    retryOnMount: false,
    // List builds all taken (SPEC_UP_LIST_BUSY): once more after its Retry-After, then the failure below.
    retry: listBusyRetry,
    retryDelay: seatRetryDelay,
    refetchOnWindowFocus: false,
    // Costs follow the cached prices: every minute while the tab is visible
    // (user 10-16), after a rate limit's retryAt, and not again after another
    // failure (e.g. the character snapshot left the cache) — the list shown stays.
    refetchInterval: (q) => {
      const retryAt = failureOf(q.state.error)?.retryAt;
      if (retryAt) return Math.max(60_000, retryAt - Date.now());
      return q.state.error ? false : 60_000;
    },
  });
  // The retry button counts down a busy answer's Retry-After too (api #1146), like the rate limit's.
  const limit = useRateLimit(query.error, [LIST_BUSY]);
  // Old once any spec-up request found the backend's copy gone; a new fetchedAt
  // (갱신) clears it, since it is kept for the snapshot it was found on.
  // The list's own minute refresh finds it too (the list shown stays, see refetchInterval).
  const listGone = query.error instanceof SpecUpQueryError && query.error.info.code === "CHARACTER_NOT_CACHED";
  const [expiredAt, setExpiredAt] = useState<string | null>(null);
  const expired = expiredAt === data.fetchedAt || listGone;
  const markExpired = useCallback(() => setExpiredAt(data.fetchedAt), [data.fetchedAt]);
  const expiry = useMemo(() => ({ expired, markExpired }), [expired, markExpired]);
  // Found by the quiet minute refresh, nothing else reads it out: one polite
  // sentence (codex P3 on #1396). The text stays the same, so no repeat; a card,
  // 추천 순서 or 경로 찾기 that found it has its own alert.
  const announce = listGone && expiredAt !== data.fetchedAt;
  // 2부 day (WEB_REMOVED_KINDS, read on the server so the first paint already has it): a removed kind's rows are not
  // drawn, so no 적용해 보기 opens a change the proxy refuses (PM-프론트 #2321). Nothing listed: the answer as it came.
  const removed = useContext(SimRemovedKinds);
  const answer = query.data?.data;
  const guide = useMemo(() => withoutRemovedRows(answer, removed), [answer, removed]);
  // A failed refresh keeps the list it had; the failure shows only without one.
  const failure = guide
    ? null
    : query.error instanceof SpecUpQueryError
      ? query.error.info.code
      : query.error
        ? "ERROR"
        : null;
  // Rows keep their place across refreshes of the same sort (see keepOrder).
  const [order, setOrder] = useState<{ sort: string; ids: string[] } | null>(null);
  // Bumped by '새 순서로 보기': the rows are drawn anew in the new order rather
  // than the old ones sliding into place, which counts as moving (A7, #857).
  const [generation, setGeneration] = useState(0);
  // "새 순서로 정렬했어요" for a moment in the same fixed line, and focus kept
  // there, since the pressed button goes away.
  const [sorted, setSorted] = useState(false);
  const statusRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!sorted) return;
    // Without scrolling: on a phone the line may sit above the screen.
    statusRef.current?.focus({ preventScroll: true });
    const timer = window.setTimeout(() => setSorted(false), 3_000);
    return () => window.clearTimeout(timer);
  }, [sorted, generation]);
  // Another list came (sort or cooldown choice, #921): one sentence on the status
  // line for a moment, focus left on the pressed button. Not on the first list.
  const [told, setTold] = useState<string | null>(null);
  const [toldKey, setToldKey] = useState<string | null>(null);
  // The chosen 재화 가치 names, read out in place of '고른 재료를' (#2033); the line itself stays short.
  const [toldNames, setToldNames] = useState<string | null>(null);
  useEffect(() => {
    if (!told) return;
    const timer = window.setTimeout(() => setTold(null), 3_000);
    return () => window.clearTimeout(timer);
  }, [told]);
  // One list = its sort and, for 크라켄 점수 정렬, whether 작열 gems are in (#908):
  // a different cooldown choice is a different list, not a reordered refresh.
  // The 재화 가치 the list was counted with: its own echo (api #1162), read as an open list (an unknown group is
  // ignored). A different choice is a different list too.
  const echo = guide?.freeCurrencies;
  const listFree = useMemo(() => freeEcho(echo), [echo]);
  const listKey = guide
    ? `${guide.sort}:${guide.sort === "KRAKEN" ? String(guide.cooldownGemsIncluded) : ""}:${freeParam(listFree) ?? ""}`
    : null;
  const krakenShown = guide?.sort === "KRAKEN";
  if (guide && listKey && !query.isPlaceholderData && toldKey !== listKey) {
    setToldKey(listKey);
    if (toldKey !== null) {
      setTold(listChangeCopy(toldKey, guide.sort, guide.cooldownGemsIncluded, listFree));
      setToldNames(listChangeNames(toldKey, guide.sort, guide.cooldownGemsIncluded, listFree));
    }
  }
  // Known before the press: the efficiency list already says why (the reason
  // does not depend on the sort), so the bar changes in the same frame (the pressed chip's sort).
  // Under 추천 순서 the bar's slot is its 기준 group's: no list sort there, so no cooldown toggle and no
  // why-off note (a supporter's path is scored too, and the toggle drew over its 점수 효율, W-SO walk 12-01;
  // the path request does not carry the cooldown choice).
  const chipSort: Sort | null = chip === "PATH" ? null : chip;
  const offReason =
    chipSort === "KRAKEN" ? (krakenKnown === false ? "DISABLED" : (guide?.krakenSortUnavailableReason ?? null)) : null;
  const notice = krakenUnavailableCopy(offReason);
  const note = krakenUnavailableNote(offReason);
  // 아바타 등급 rows only with SPEC_UP_AVATAR_GRADE (api #1313, fail-closed): off, as if the api had sent none.
  // Filtered once: the order kept, the 'new order' check and '새 순서로 보기' all read this list, never the api's whole one
  // (PM-프론트 #2314 P2: with the switch off the check compared the two and the line stuck). `guide` already has the
  // removed kinds' rows left out (WEB_REMOVED_KINDS, above), so this one list carries both filters (PM-프론트 #2321).
  const avatarRows = useContext(SpecUpAvatarEnabled);
  // The three later pairs (api #1315 · #1319 · #1321), each its own switch (SpecUpParts).
  const parts = useContext(SpecUpParts);
  const answered = useMemo(() => (guide ? withAvatarRows(guide.candidates, avatarRows) : []), [guide, avatarRows]);
  const answeredIds = useMemo(() => answered.map((c) => c.id), [answered]);
  const candidates = useMemo(
    () => (guide ? keepOrder(answered, order?.sort === listKey ? order.ids : null) : []),
    [guide, answered, order, listKey],
  );
  const shownIds = candidates.map((c) => c.id).join("|");
  if (guide && listKey && !query.isPlaceholderData && (order?.sort !== listKey || order.ids.join("|") !== shownIds))
    setOrder({ sort: listKey, ids: candidates.map((c) => c.id) });
  // One array per answer (the change marks compare row lists by identity).
  // 크라켄 점수 정렬 ranks every candidate with a score change, in the answer's
  // order (an UNSUPPORTED engraving line can still raise the score); only when
  // the answer itself is KRAKEN — a fallback to EFFICIENCY keeps that order.
  const { ok, folded } = useMemo(
    () => (guide ? (krakenShown ? splitKrakenCandidates(candidates) : splitCandidates(candidates)) : { ok: [], folded: [] }),
    [guide, candidates, krakenShown],
  );
  const heldNotice = armorHeldNotice(folded);
  // Under 크라켄 점수 the api ranks rows with and without combat power together (ranked = a 10만G당 점수, F1 12-02); how
  // many shown have none, counted by the same test the 전투력 cell uses for its dash (noCombatPower). Not for a
  // supporter, whose rows all have none (the role note says why). The cut note speaks of the top ranked rows ('위에서
  // N개 … 그중'), so it counts those only: the tail after them is not in that N (F1 walk 12-02: 16 of the top 50, not
  // the 31 shown in all).
  const noCp = krakenShown ? ok.filter(noCombatPower).length : 0;
  const noCpNote = noCp > 0 && noCp < ok.length;
  const rankedOk = krakenShown ? ok.filter((c) => c.krakenScorePer100kGold != null) : [];
  const noCpRanked = rankedOk.filter(noCombatPower).length;
  const noCpRankedNote = noCpRanked > 0 && noCpRanked < rankedOk.length;
  // Cut by the limit: the answer's own numbers, nothing counted here. total is the ranked rows before the limit cut
  // (contract), limit the cut applied, so ranked rows shown = limit when cut. Rows the api adds after the ranked ones
  // (OK rows with no sort key, e.g. a core row whose cost is unknown, F1 12-02) are in neither, and an older api counts
  // them in both: the same answer either way (a web count of the rows read '41개 중 위에서 36개' or hid a real cut).
  const cut = guide != null && guide.total > guide.limit;
  // One row per target, its other stages behind '자세히' (사용자 제보 #26).
  const groups = useMemo(() => groupStages(ok), [ok]);
  const [openGroups, setOpenGroups] = useState<ReadonlySet<string>>(() => new Set());
  // The backend's own order differs from the rows on screen (prices moved).
  const reordered =
    !!guide && answeredIds.join("|") !== shownIds && order?.sort === listKey;
  const changed = useChangedCells(ok, (c) => c.id, {
    cost: (c) => c.cost?.amount,
    eff: (c) => (krakenShown ? c.krakenScorePer100kGold : c.combatPowerPer10kGold),
  });
  // Tint only: the cells carry no arrow of their own room (no width change).
  const changedPulse = changed.pulse;
  const pulseOf = useCallback(
    (id: string, key: string) => {
      const pulse = changedPulse(id, key);
      return pulse && { ...pulse, dir: 0 as const };
    },
    [changedPulse],
  );
  // Each cost basis once, under the table (the same code is the same sentence).
  // In code order, so a new sort does not reorder these lines (A7).
  const bases = [...new Map(ok.flatMap((c) => (c.cost ? [[c.cost.code, c.cost.basis] as const] : []))).entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, basis]) => basis);

  // The rows, drawn again only when what they show changes (#1852): a press redraws the guide at once
  // (the pressed chip), and while a new sort's answer is coming the list on screen is the same answer, so
  // its ~50 rows (each with its detail popover and query) are not drawn again before the first paint.
  const cooldownIncluded = guide?.cooldownGemsIncluded ?? null;
  const rows = useMemo(() => {
    // 순위 = the place among the rows the api ranked under the answer's sort (hasRankKey, the api's own rule: every row
    // under 전투력 증가, a 1만G당 figure under 효율, a 10만G당 점수 under 크라켄; F1 · #2231 P1, 12-02). The rows the api adds
    // after them (no key: cost unknown, or no gain) get no number; a position number there would read as a rank. The
    // cells beside say why, so the rank cell claims no reason.
    let ranked = 0;
    const ranks = groups.map((group) => (hasRankKey(guide?.sort, group.head) ? ++ranked : null));
    return groups.flatMap((group, i) => {
        // One row per target (#26): its other stages open under it.
        const open = openGroups.has(group.head.id);
        // Closed stages stay in the table, collapsed: the columns keep
        // the same widths whichever stage heads a group (a new sort
        // moved the header by a few px otherwise, A7).
        return [group.head, ...group.more].map((c, j) => {
        const sub = j > 0;
        const collapsed = sub && !open;
        // An avatar row whose score was left empty (api #1319, its switch): seen under the target, read with the score.
        const scoreNote = avatarScoreNote(c, parts);
        // The simulator is combat power: no link for a supporter, nor where it is off.
        // Not for a 연마 row: it changes several lines and `change` is only one (the path opens the whole step).
        const tryable =
          simulator &&
          !supporter &&
          c.kind !== "POLISH" &&
          // A core the simulator keeps locked (the weapon core) opens nothing there: no button for its row.
          (c.kind !== "ARK_GRID_CORE" || isCoreOpen(c.target)) &&
          editsFor(c.change, NO_EDITS, gearType, armor) != null &&
          c.change;
        return (
          // Keyed by the order of the list on screen: a new sort
          // or '새 순서로 보기' draws new rows instead of sliding
          // the old ones (A7).
          <tr
            key={`${listKey}:${generation}:${c.id}`}
            data-sub={sub || undefined}
            data-collapsed={collapsed || undefined}
          >
            <td data-cell="rank">
              {sub ? (
                <span className={styles.sr}>같은 대상</span>
              ) : ranks[i] != null ? (
                ranks[i]
              ) : (
                <>
                  <span aria-hidden="true">—</span>
                  <span className={styles.sr}>순위 없음</span>
                </>
              )}
            </td>
            <td data-cell="kind">{candidateKindLabel(c)}</td>
            <th scope="row" data-cell="target">
              {/* The target opens the row's detail (시세·재련 재료·전후 능력치, #887). */}
              <SpecUpRowDetail
                characterName={name}
                fetchedAt={data.fetchedAt}
                candidate={c}
                cooldownGemsIncluded={cooldownIncluded}
                free={listFree}
              />
              {/* Which gem swap a core row's cost and Δ assume (api #1267 coreGemSwap.label, the api's own sentence):
                  part of what the row is, so it stays in the row header. Drawn with the row, so nothing moves. */}
              {c.coreGemSwap?.label?.trim() && <small className={styles.specUpRowNote}>{c.coreGemSwap.label.trim()}</small>}
              {/* A score that drops: the score engine judged another build after this step (PM 총괄 12-01, no build
                  names). From the api's own Δ alone; drawn with the row, so nothing moves. Seen here, under the target;
                  read once with the score instead (inside the row header it would be read again on every cell). */}
              {krakenShown && buildDrop(c, parts) && (
                <small className={styles.specUpRowNote} aria-hidden="true">
                  {KRAKEN_DROP_NOTE}
                </small>
              )}
              {/* An avatar row whose score was left empty (api #1319): the same place and reading as the drop line. */}
              {krakenShown && scoreNote && (
                <small className={styles.specUpRowNote} aria-hidden="true">
                  {scoreNote}
                </small>
              )}
              {!sub && group.more.length > 0 && (
                <button
                  type="button"
                  className={`${styles.specUpMore} hit-44`}
                  aria-expanded={open}
                  onClick={() =>
                    setOpenGroups((prev) => {
                      const next = new Set(prev);
                      if (next.has(group.head.id)) next.delete(group.head.id);
                      else next.add(group.head.id);
                      return next;
                    })
                  }
                >
                  {open ? "다른 단계 접기" : `자세히 · 다른 단계 ${group.more.length}개`}
                </button>
              )}
            </th>
            <td data-cell="change">
              {c.from ?? "—"} → {c.to ?? "—"}
            </td>
            {krakenShown ? (
              <td
                data-cell="gain"
                data-label={supporter ? "서포터 점수" : "크라켄 점수"}
                className={styles.specUpGain}
                data-figure=""
              >
                {c.deltaKrakenScore == null ? "—" : signedTwo(c.deltaKrakenScore)}
                {buildDrop(c, parts) && <span className={styles.sr}> {KRAKEN_DROP_NOTE}</span>}
                {scoreNote && <span className={styles.sr}> {scoreNote}</span>}
              </td>
            ) : (
              <td data-cell="gain" data-label="전투력" className={styles.specUpGain} data-figure="">
                {noCombatPower(c) ? "—" : signedTwo(c.deltaCombatPower ?? 0)}
                {c.deltaPercent != null && <small> ({ratePercent(c.deltaPercent)})</small>}
              </td>
            )}
            <CostCell candidate={c} pulse={pulseOf(c.id, "cost")} now={now} />
            {krakenShown ? (
              <td data-cell="eff" data-label="10만G당" data-figure="">
                <ChangeMark key={c.krakenScorePer100kGold ?? "none"} pulse={pulseOf(c.id, "eff")}>
                  {c.krakenScorePer100kGold == null ? <NoFigure candidate={c} /> : rateTwo(c.krakenScorePer100kGold)}
                </ChangeMark>
              </td>
            ) : (
              <td data-cell="eff" data-label="1만G당" data-figure="">
                <ChangeMark key={c.combatPowerPer10kGold ?? "none"} pulse={pulseOf(c.id, "eff")}>
                  {c.combatPowerPer10kGold == null ? <NoFigure candidate={c} /> : rateTwo(c.combatPowerPer10kGold)}
                </ChangeMark>
              </td>
            )}
            <td data-cell="try">
              {tryable && (
                // In place, like the tab links (web #2551): not a server render, so the character view stays.
                <TabLink
                  tab="simulator"
                  params={{ try: tryParam(tryable) }}
                  className="hit-44"
                  aria-label={`${gemTarget(c.target, c.gemType)} ${c.to ?? ""} 시뮬레이터에서 적용해 보기`}
                >
                  적용해 보기
                </TabLink>
              )}
            </td>
          </tr>
        );
        });
      });
  }, [groups, openGroups, simulator, supporter, gearType, armor, listKey, generation, name, data.fetchedAt, cooldownIncluded, listFree, krakenShown, guide?.sort, pulseOf, now, parts]);

  return (
    <SpecUpExpired.Provider value={expiry}>
    <div className={styles.specUp} data-expired={expired || undefined}>
      {/* The lead sentence is the tab's (SpecUpTab, specUpLead): in the server HTML (#1858). */}
      {/* 사용자 결정(PM 총괄 19:48): 해설은 아직 없다는 한 줄. */}
      <p className={styles.specUpNote}>세팅 해설 기능은 준비 중이에요.</p>
      {/* PM 총괄 10-25: why a supporter's list has no combat-power column. */}
      {supporter && <p className={styles.specUpNote}>서포터는 전투력을 계산하지 않아 서포터 점수로만 보여 드려요.</p>}

      <div className={styles.specUpBar}>
        <div role="group" aria-label="정렬" className={styles.specUpSorts}>
          {(supporter
            ? pathOpen
              ? [PATH_CHIP, ...SUPPORTER_SORTS]
              : SUPPORTER_SORTS
            : pathOpen
              ? [PATH_CHIP, ...SORTS]
              : SORTS
          ).map((item) => {
            // The short chip keeps its visible name; the full wording is its description.
            const describe = "describe" in item ? item.describe : null;
            // Beside the button, not in it: inside, it would join the button's name.
            return (
              <Fragment key={item.id}>
                <button
                  type="button"
                  aria-pressed={chip === item.id}
                  aria-describedby={describe ? `${sortsId}-${item.id}` : undefined}
                  onClick={() =>
                    startSwitch(() => {
                      pressChip(item.id);
                      setView(item.id);
                    })
                  }
                >
                  {item.label}
                </button>
                {describe && (
                  <span id={`${sortsId}-${item.id}`} className={styles.sr} hidden>
                    {describe}
                  </span>
                )}
              </Fragment>
            );
          })}
        </div>
        {/* One slot held in the bar for every chip (A7: nothing below moves on a
            press or a late answer): 추천 순서's 효율/전투력 우선, the cooldown
            toggle, or why 크라켄 점수 정렬 is off. Its room is the widest of them. */}
        <span className={styles.specUpKrakenSlot}>
          {pathOpen && (
            <span
              role="group"
              aria-label="추천 순서 고르는 기준"
              className={styles.specUpPathSorts}
              data-off={chip !== "PATH" || undefined}
            >
              {pathSorts.map((item) => (
                // The short name stays the button's; the rule is its description (as the chips above),
                // beside it, not in it. A KRAKEN answer also says it in its own note (spec-up-path).
                <Fragment key={item.id}>
                  <button
                    type="button"
                    className="hit-44"
                    aria-pressed={pathSort === item.id}
                    aria-describedby={item.describe ? `${sortsId}-path-${item.id}` : undefined}
                    tabIndex={chip === "PATH" ? undefined : -1}
                    onClick={() => setPathSort(item.id)}
                  >
                    {item.label}
                  </button>
                  {item.describe && (
                    <span id={`${sortsId}-path-${item.id}`} className={styles.sr} hidden>
                      {item.describe}
                    </span>
                  )}
                </Fragment>
              ))}
            </span>
          )}
          <button
            type="button"
            className={styles.specUpCooldown}
            aria-pressed={cooldownShown}
            data-off={chipSort !== "KRAKEN" || !!note || undefined}
            onClick={() =>
              startSwitch(() => {
                flipCooldownShown(null);
                setCooldown((on) => !on);
              })
            }
          >
            작열 보석 포함
          </button>
          <span className={styles.specUpKrakenRoom} aria-hidden="true">
            {KRAKEN_NOTE_ALL.map((text) => (
              <span key={text}>{text}</span>
            ))}
          </span>
          <span className={styles.specUpKrakenNote} role="status">
            {note && (
              <>
                <span aria-hidden="true">{note}</span>
                <span className={styles.sr}>{notice}</span>
              </>
            )}
          </span>
        </span>
      </div>
      {/* 재화 가치 (api #1162): eight fixed chips, so the row is the same from its first paint and a press changes no
          width (only the pressed colours). Several can be on; none = every material at its price. */}
      <div role="group" aria-label="0골드로 셀 재료" className={styles.specUpFree}>
        <span className={styles.specUpFreeLabel} aria-hidden="true">
          가진 재료는 0골드로
        </span>
        {FREE_CURRENCIES.map((item) => (
          <button
            key={item.id}
            type="button"
            className="hit-44"
            aria-pressed={freeShown.includes(item.id)}
            onClick={() =>
              startSwitch(() => {
                const next = freeShown.includes(item.id)
                  ? freeShown.filter((id) => id !== item.id)
                  : [...freeShown, item.id];
                pressFree(next);
                setFree(next);
              })
            }
          >
            {item.label}
          </button>
        ))}
      </div>
      {/* 저장한 선택: save this choice, or put the saved one back. Its own row under the chips (the chips stay the eight
          toggles), both always drawn with the guide; each is off (aria-disabled, still focusable, with the reason as its
          description) when it would do nothing: the choice on screen is already the saved one, or nothing is saved.
          Being off is also what a sighted user sees after saving. */}
      <div role="group" aria-label="저장한 선택" className={styles.specUpPreset}>
        <button
          type="button"
          className="hit-44"
          aria-disabled={savedNow || undefined}
          aria-describedby={savedNow ? `${presetWhyId}-same` : undefined}
          onClick={() => {
            if (savedNow) return;
            tellPreset(
              saveFree(freeShown)
                ? "지금 고른 재료를 이 브라우저에 저장했어요."
                : "이 브라우저에서는 저장하지 못했어요. 저장이 막혀 있거나 공간이 없어요.",
            );
          }}
        >
          이 선택 저장
        </button>
        <button
          type="button"
          className="hit-44"
          aria-disabled={saved == null || savedNow || undefined}
          aria-describedby={saved == null ? `${presetWhyId}-none` : savedNow ? `${presetWhyId}-same` : undefined}
          onClick={() => {
            if (saved == null || savedNow) return;
            const next = parseFree(saved);
            // The list's status line says what it was counted again with (by name); 추천 순서 shows no such line, so
            // there the load is said here (codex P2 on #2053).
            if (pathShown) tellPreset("저장한 선택을 불러왔어요.");
            startSwitch(() => {
              pressFree(next);
              setFree(next);
            });
          }}
        >
          저장한 선택 불러오기
        </button>
        {/* The reasons are read only as the off buttons' descriptions: hidden, so a screen reader does not also read
            them as page text in the group (aria-describedby still reads a hidden element; codex P3 on #2053). */}
        <span id={`${presetWhyId}-same`} hidden>
          지금 고른 재료가 저장한 선택과 같아요.
        </span>
        <span id={`${presetWhyId}-none`} hidden>
          저장한 선택이 아직 없어요.
        </span>
      </div>
      <span className={styles.sr} role="status">
        {presetTold.text && <span key={presetTold.n}>{presetTold.text}</span>}
      </span>
      {/* The goal path, under the chips and above the lists (PM 총괄 11-03, B): the
          lists come later and nothing but the footer sits under them, so a
          short or long answer moves nothing (no blank floor). A combat-power
          path: not for a supporter. */}
      {!supporter && <SpecUpGoal data={data} free={free} />}
      {/* Its own line, held before the answer arrives (CLS 0). */}
      <span className={styles.sr} role="status">
        {announce ? EXPIRED_LINE : ""}
      </span>
      {/* Not a live region: the price time changes with each refresh. A failed
          request's own alert, or the status above, reads the old-data sentence out. */}
      <p className={styles.specUpPrices}>
        {expired ? (
          // The site's stale tone (DataRefreshState's 오래된 값), so it is not missed (PM 총괄 P3).
          <span className={styles.specUpExpired}>
            <Warning size={13} aria-hidden="true" />
            <span data-width="wide">{EXPIRED_LINE}</span>
            <span data-width="narrow">{EXPIRED_LINE_SHORT}</span>
          </span>
        ) : !pathShown && guide?.pricesAt ? `시세 ${kstTime(guide.pricesAt)} 기준` : ""}
      </p>

      {pathShown ? (
        <SpecUpPathList data={data} sort={pathSort} free={free} />
      ) : (
      <div
        // Not a live region (#921): a new list would be read out whole. The
        // status line below tells what happened in one sentence.
        // Busy while a list is coming for the first time or for a new sort,
        // not on the quiet minute refresh.
        // Also while a press is being drawn: the chip already shows the new choice (codex P3 on #1857).
        aria-busy={switching || (query.isFetching && (!guide || query.isPlaceholderData)) || undefined}
        className={styles.specUpList}
        data-stale={query.isPlaceholderData || expired || undefined}
      >
        <p className={styles.specUpPrices} role="status" ref={statusRef} tabIndex={-1}>
          {query.isPlaceholderData ? (
            "새 순서로 다시 불러오고 있어요…"
          ) : reordered && guide ? (
            // The rows stayed put on the refresh; the new order is one press away
            // (PM 총괄 판정 b). Pressed, the rows take the new order at once.
            // Short, so it stays one line at 360 in the line's fixed height (A37):
            // the rows are the order from before the prices moved.
            <>
              시세 갱신 전 순서예요 ·{" "}
              <button
                type="button"
                className={`${styles.specUpReorder} hit-44`}
                onClick={() => {
                  if (listKey) setOrder({ sort: listKey, ids: answeredIds });
                  setGeneration((g) => g + 1);
                  setSorted(true);
                }}
              >
                새 순서로 보기
              </button>
            </>
          ) : sorted ? (
            "새 순서로 정렬했어요"
          ) : told && toldNames && told.startsWith(FREE_CHANGE_LEAD) ? (
            // One fixed 12px line: names do not fit it at 320, so they are only read out (two choices then sound
            // different and each is told, #2033); what shows stays the short line.
            <>
              <span aria-hidden="true">{FREE_CHANGE_LEAD}</span>
              <span className={styles.sr}>{toldNames}</span>
              {told.slice(FREE_CHANGE_LEAD.length)}
            </>
          ) : (
            (told ?? "")
          )}
        </p>
        {failure ? (
          <div className={styles.specUpFailure} role="alert">
            <strong>{failureCopy(failure).title}</strong>
            <p>{failureCopy(failure).text}</p>
            {failure !== "SPEC_UP_DISABLED" && (
              <button
                type="button"
                aria-disabled={query.isFetching || limit.seconds > 0 || undefined}
                onClick={() => !query.isFetching && limit.seconds === 0 && void query.refetch()}
              >
                {retryLabel(limit.seconds, "다시 불러오기")}
              </button>
            )}
          </div>
        ) : !guide ? (
          <p className={styles.specUpLoading} role="status">
            {/* The one retry after a busy answer (api #1146): said in the same line, so nothing moves. */}
            {query.failureReason instanceof SpecUpQueryError && query.failureReason.info.code === LIST_BUSY
              ? "계산이 몰려 잠시 뒤 다시 계산해요"
              : "후보를 계산하고 있어요"}
          </p>
        ) : (
          // Keyed by the list (sort and cooldown choice): another list is drawn
          // anew, so the lines under the table are not slid down as it grows (A7).
          // The minute refresh keeps the key, and its change marks (#857).
          <Fragment key={listKey}>
            {/* Drawn with the list, in the same render (CLS 0): armour rows the api held fold under the list. */}
            {heldNotice && <p className={styles.muted}>{heldNotice}</p>}
            {ok.length === 0 ? (
              // The 2부 guard holds every candidate (web #1977): say why, not that none qualifies.
              <p className={styles.muted}>{guardedGuide(guide) ? GAME_UPDATE_COPY.specUp : "지금 계산할 수 있는 후보가 없어요."}</p>
            ) : (
              <div className={styles.tableWrap}>
                <table className={`${styles.table} ${styles.specUpTable}`}>
                  <caption className={styles.sr}>
                    스펙업 후보, {supporter ? "서포터 점수 순" : sortCaption(guide.sort)}{reordered ? "(시세 갱신 전 순서)" : ""}
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">순위</th>
                      <th scope="col">종류</th>
                      <th scope="col">대상</th>
                      <th scope="col">전 → 후</th>
                      <th scope="col">{supporter ? "서포터 점수" : krakenShown ? "크라켄 점수" : "전투력 증가"}</th>
                      <th scope="col">기대 비용</th>
                      <th scope="col">{krakenShown ? "10만G당 점수" : "1만G당 전투력"}</th>
                      <th scope="col">
                        <span className={styles.sr}>시뮬레이터</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows}
                  </tbody>
                </table>
              </div>
            )}
            {cut && (
              <p className={styles.muted}>
                계산된 후보 {guide.total}개 중 위에서 {guide.limit}개를 보여 드려요.
                {noCpRankedNote && ` 그중 ${noCpRanked}개는 전투력을 아직 계산하지 않았어요.`}
              </p>
            )}
            {!cut && noCpNote && (
              <p className={styles.muted}>
                보여 드린 {ok.length}개 중 {noCp}개는 전투력을 아직 계산하지 않았어요.
              </p>
            )}
            {bases.length > 0 && (
              <ul className={styles.specUpBases} aria-label="비용 기준">
                {bases.map((basis) => (
                  <li key={basis}>{basis}</li>
                ))}
              </ul>
            )}
            {folded.length > 0 && (
              <section className={styles.specUpFolded} aria-labelledby="spec-up-folded">
                <h3 id="spec-up-folded">아직 계산하지 않은 후보</h3>
                <ul>
                  {folded.map((group) => (
                    <li key={group.code}>
                      <details>
                        <summary>
                          <b>{group.kinds.join("·")}</b> {group.candidates.length}개 — {group.reason}
                        </summary>
                        <ul>
                          {group.candidates.map((c) => (
                            <li key={c.id}>
                              {gemTarget(c.target, c.gemType)}
                              {(c.from || c.to) && ` (${c.from ?? "—"} → ${c.to ?? "—"})`}
                            </li>
                          ))}
                        </ul>
                      </details>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </Fragment>
        )}
      </div>
      )}
    </div>
    </SpecUpExpired.Provider>
  );
}
