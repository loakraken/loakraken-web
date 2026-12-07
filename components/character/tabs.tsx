"use client";

import {
  Component,
  createContext,
  lazy,
  memo,
  Suspense,
  type ComponentType,
  type ErrorInfo,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { ArrowRight, Bookmark, BookmarkBold, ChevronDown, InfoCircle, RefreshArrow, Share } from "@/components/ui/icons";
import { InlineOrb } from "@/components/landing/orb";
import { Reveal } from "@/components/landing/motion";
import { SimRemovedKinds } from "@/components/tools/sim-removed";
import {
  ARK_TREES,
  COMBAT_STATS,
  GRADE_LABEL,
  SLOT_LABEL,
  averageQuality,
  gemBaseAttack,
  gemKind,
  isCooldownGem,
  engravingBookString,
  sortEngravings,
  groupEquipment,
  isGrade,
  parsePassiveNode,
  qualityTier,
  refreshWindow,
  relativeAgo,
  remainingLabel,
  gemCounts,
  skillGems,
  otherSkillGems,
  skillSummary,
  statNumber,
  stoneBonus,
  positionOf,
  splitEffect,
  type Equipment,
  type Skill,
} from "@/lib/character/detail";
import { accessoryLineCounts, gridOptionCounts } from "@/lib/character/role-lines";
import { useFavorite } from "./favorite";
import {
  characterNameError,
  coverageLabel,
  gemOptionLevel,
  gradeKey,
  normalizeCharacterName,
  type Character,
  type CharacterEnvelope,
} from "@/lib/character/model";
import {
  CharacterQueryError,
  fetchHistory,
  fetchRankHistory,
  fetchRosterPower,
  fetchSiblings,
  fetchTitles,
} from "@/lib/character/client";
import {
  METRICS,
  historySummary,
  shortDate,
  stepSeries,
} from "@/lib/character/history";
import { MINUTE, useClock } from "@/components/home/clock";
import { failureCopy } from "@/lib/character/model";
import {
  BOSS_LEVEL_NOTE,
  CHARACTER_UNREADABLE_TEXT,
  SUPPORT_SCORE_NOTE,
  arkEfficiencyMeaning,
  arkGridRealView,
  braceletRealView,
  type ArkGridRealView,
} from "@/lib/character/efficiency-real";
import { GAME_UPDATE_COPY } from "@/lib/api/game-update";
import { DeferredPanels, Panel } from "./panel";
import {
  arkGridHeight,
  arkPassiveHeight,
  cardsHeight,
  engravingsHeight,
  gemsHeight,
  skillsHeight,
  statsHeight,
  type ArkHead,
} from "@/lib/character/defer-estimates";
import { ViewsPanel } from "./views-panel";
import { WeeklyGoldPanel } from "./weekly-gold-panel";
import { useTabPill } from "./tab-pill";
import {
  CoreCard,
  DetailTooltip,
  EngravingCard,
  GemCard,
  GridGemCard,
  ItemTooltip,
  PassiveNodeCard,
  RuneCard,
  SkillDetailCard,
  TripodCard,
  tripodPlace,
} from "./item-tooltip";
import { awakeningLabel } from "@/lib/character/skill-type";
import { skillBreakLine } from "@/lib/character/skill-line";
import { sourcePlainText } from "@/lib/character/source-text";
import { useItemTooltips } from "./use-item-tooltips";
import { useArmoryPage } from "./use-armory-page";
import { tripodLevel, type ArmoryPage } from "@/lib/character/armory-page";
import {
  equipmentExtra,
  gemLines,
  gridGemLines,
  gridLines,
  runeLines,
  skillLines,
  staggerOf,
  type SkillLines,
} from "@/lib/character/item-tooltips";
import { ReceiptEnabled, ReceiptPanel } from "./receipt-panel";
import { PillTab, PillTabs, PillTabsPanel } from "@/components/ui/pill-tabs";
import { SegmentedControl, SegmentedItem } from "@/components/ui/segmented-control";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  classMix,
  roleMix,
  ROLE_EMPTY,
  levelBands,
  maskName,
  ROSTER_SORTS,
  powerByName,
  ROSTER_TOTAL_MIN,
  rosterStats,
  rosterSummary,
  sixBasis,
  sortSiblings,
  type PowerRecord,
  type RosterSort,
} from "@/lib/character/roster-list";
import { useStagger } from "./entrance";
import { fetchTitleEquip } from "@/lib/stats/client";
import { equipShare, titleEquipQuery, type EquippedTitle } from "@/lib/stats/title-equip";
import { titlePercent, titleRecordRows, titleRecordSummary } from "@/lib/character/title-record";
import { RosterPower, rosterPowerKey, useRosterPowerRefreshing } from "./roster-power";
import { StatSheet } from "./stat-sheet";
import { AnalysisMenu } from "./analysis-menu";
import { RankPanel } from "./rank-panel";
import { byObservedOrder, groupByDay } from "@/lib/character/titles";
import { CardCollection, useCardRecord } from "./card-collection-panel";
import { CardArt, GameIcon, useImageState } from "./imagery";
import {
  Empty,
  Evidence,
  SourceText,
  kstTime,
  level,
  number,
  numeric,
  text,
} from "./parts";
import styles from "./detail.module.css";
import { useTallest } from "@/components/ui/use-tallest";
import { OverflowRow } from "@/components/ui/overflow-row";
import expand from "@/components/site/expand.module.css";
import { isRateLimitCode, rateLimitCopy, retryLabel } from "@/lib/api/rate-limit";
import { RateLimitNote } from "@/components/site/rate-limit-note";
import { useRateLimit } from "@/lib/api/use-rate-limit";
import { useCrossfade } from "@/lib/motion";
import { EngravingIcon } from "@/components/ui/engraving-icon";
import { belowRange, rangeDetail, rangePercent, RANGE_BASIS, type AccessoryStats } from "@/lib/character/accessory-range";
import { FpEnd } from "@/components/ui/fp-end";
import { Button } from "@/components/ui/button";
import { isChunkError } from "@/lib/character/tab-errors";
import { NO_SPEC_UP_PARTS, type SpecUpParts as SpecUpPartsFlags } from "@/lib/spec-up/parts";
import { HistoryChart } from "./history-chart";
import {
  RANK_HISTORY_METRICS,
  RANK_SCOPES,
  isRankHistoryMetric,
  rankSeries,
  rankSummary,
  rankText,
  type RankHistoryMetric,
} from "@/lib/character/rank-history";

/* Tabs off the first screen ------------------------------------------------- */
// The 시뮬레이터 · 스펙업 · 길드 · 내실 · 아바타 tabs' code comes when first used, not with the 전투 tab (the 통계 tab's chart
// stays: its panel would grow when the code came). A tab opened by its address (?tab=…) is still drawn on the server.
// Hovering, focusing or touching a tab fetches its code ahead, and once the first screen has settled an idle moment
// fetches them all (not on Save-Data or 2G), so a click rarely waits; while it does, the panel keeps its full height
// (.tabPanel) and shows the orb. Code that fails to come (offline, or an old page after a deploy whose chunk names are
// gone) is fetched once more on its own; if that fails too, only that tab says so, with a retry and a reload, and the
// rest of the page keeps working.
// The tab the address opened is drawn with the page, with no Suspense of its own (eager below): the server sends any
// finished Suspense part over 500 bytes that comes after the first 12.8 KB of HTML as a separate piece, and the browser
// shows such a piece only with a short hold (300 ms after the first one), and the tab hydrated after the rest of the page.
// Drawn with the page, the tab hydrates about 54 ms sooner and TBT is about 34 ms less (A/B at 360, PM 총괄 12-07); LCP
// stayed the same when the main thread was idle (the hold shows only when it is busy).
const loadSimulator = () => import("./simulator-tab");
const loadSpecUp = () => import("./spec-up-tab");
const loadGuild = () => import("./guild-tab");
const loadInner = () => import("./inner");
const TAB_CODE: Partial<Record<string, () => Promise<unknown>>> = {
  simulator: loadSimulator,
  specup: loadSpecUp,
  guild: loadGuild,
  collectibles: loadInner,
  avatars: loadInner,
};
const fetchTabCode = (id: string) => void TAB_CODE[id]?.().catch(() => undefined);
/** The tab's code on its way: the orb, a status line for screen readers, and the panel marked busy. */
function TabCodeLoading() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const panel = ref.current?.closest(`.${styles.tabPanel}`);
    panel?.setAttribute("aria-busy", "true");
    return () => panel?.removeAttribute("aria-busy");
  }, []);
  return (
    <div ref={ref} className={styles.tabCodeLoading} role="status">
      <InlineOrb />
      <span className={styles.srOnly}>탭을 불러오고 있어요.</span>
    </div>
  );
}

/**
 * The tab's code did not come, even fetched again: this tab only, with a fresh try and a reload (after a deploy).
 * Focus is never pulled here (the alert reads the line out; a late failure must not pull a keyboard user back), except
 * after '다시 불러오기' failed again while the focus was on it: the button went with the failed try and the focus fell
 * to the page, so it comes back to the new button, unless the user has moved on meanwhile.
 */
function TabCodeFailed({ onRetry, refocus }: { onRetry: (focusInside: boolean) => void; refocus: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const retry = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const now = document.activeElement;
    if (refocus && (!now || now === document.body || root.current?.contains(now))) retry.current?.focus();
  }, [refocus]);
  return (
    <div ref={root} className={styles.tabCodeFailed} role="alert">
      <p>이 탭을 불러오지 못했어요. 연결을 확인하거나 새로고침해 주세요.</p>
      <div className={styles.tabCodeActions}>
        <Button ref={retry} size="sm" onClick={() => onRetry(Boolean(root.current?.contains(document.activeElement)))}>
          다시 불러오기
        </Button>
        <Button size="sm" variant="outline" onClick={() => window.location.reload()}>
          새로고침
        </Button>
      </div>
    </div>
  );
}

/** The tab's code came but drawing it failed (a bug, not the connection): its own line, and a reload. */
function TabRenderFailed() {
  return (
    <div className={styles.tabCodeFailed} role="alert">
      <p>이 탭을 보여 주지 못했어요. 새로고침해 주세요.</p>
      <div className={styles.tabCodeActions}>
        <Button size="sm" variant="outline" onClick={() => window.location.reload()}>
          새로고침
        </Button>
      </div>
    </div>
  );
}


/**
 * Catches a tab that failed. Code that did not come: the first failure tries again at once (`onRetry`), a later one
 * asks. Anything else is a bug in the tab: its own line, and it is logged (the error and where it happened).
 */
class TabCodeBoundary extends Component<
  { attempt: number; refocus: boolean; onRetry: (focusInside: boolean) => void; children: ReactNode },
  { failed: boolean; chunk: boolean }
> {
  state = { failed: false, chunk: true };
  static getDerivedStateFromError(error: unknown) {
    return { failed: true, chunk: isChunkError(error) };
  }
  componentDidCatch(error: unknown, info: ErrorInfo) {
    if (!isChunkError(error)) {
      console.error("[캐릭터 탭] 탭을 그리지 못했어요", error, info.componentStack);
      return;
    }
    if (this.props.attempt === 0) this.props.onRetry(false);
  }
  render() {
    if (!this.state.failed) return this.props.children;
    if (!this.state.chunk) return <TabRenderFailed />;
    return this.props.attempt === 0 ? (
      <TabCodeLoading />
    ) : (
      <TabCodeFailed onRetry={this.props.onRetry} refocus={this.props.refocus} />
    );
  }
}

const noSubscribe = () => () => {};

/**
 * A tab body loaded on first use. The first try is next/dynamic; a rejected import stays cached there, so every later
 * try is a new lazy component with a new import (the chunk is asked for again).
 * `eager`: the same code through next/dynamic without a loading state, so no Suspense of its own, for the tab drawn with
 * the page (the server HTML and its hydration). Its chunk is still named in the server HTML (preloaded), and hydration
 * of the part around it waits for that chunk while the server's HTML stays on screen. Only the error boundary is around
 * it: a chunk that does not come goes the usual way (one more try, then the tab's own line), never the page's error.
 * A chunk that fails during hydration makes React draw the nearest Suspense boundary above it again on the client (the
 * whole character view, or the whole root when the page has none above it), not only the tab; it still ends in the
 * tab's own line.
 */
function lazyTab<P extends object>(load: () => Promise<ComponentType<P>>, eager: ComponentType<P>) {
  const First = dynamic(load, { loading: TabCodeLoading });
  // Once a later try has the code, the tab opened again starts from it (not from next/dynamic's cached failure).
  let loaded: ComponentType<P> | null = null;
  const fresh = () =>
    lazy(() =>
      load().then((component) => {
        loaded = component;
        return { default: component };
      }),
    );
  function LazyTab(props: P) {
    // Server and hydration render: false; a client-side mount (a tab opened later, or a page reached on the client): true.
    const clientMount = useSyncExternalStore(noSubscribe, () => true, () => false);
    const [withPage] = useState(!clientMount);
    const [tried, setTried] = useState<{ attempt: number; refocus: boolean; Body: ComponentType<P> }>(() => ({
      attempt: 0,
      refocus: false,
      Body: loaded ?? First,
    }));
    const retry = (focusInside: boolean) =>
      setTried((now) => ({ attempt: now.attempt + 1, refocus: focusInside, Body: fresh() }));
    const { attempt, refocus, Body } = tried;
    const Eager = eager;
    if (withPage && attempt === 0)
      return (
        <TabCodeBoundary key={attempt} attempt={attempt} refocus={refocus} onRetry={retry}>
          <Eager {...props} />
        </TabCodeBoundary>
      );
    return (
      <TabCodeBoundary key={attempt} attempt={attempt} refocus={refocus} onRetry={retry}>
        <Suspense fallback={<TabCodeLoading />}>
          <Body {...props} />
        </Suspense>
      </TabCodeBoundary>
    );
  }
  return LazyTab;
}
// The eager forms import inline so next/dynamic knows each chunk and names it in the server HTML.
const SimulatorTab = lazyTab(
  () => loadSimulator().then((m) => m.SimulatorTab),
  dynamic(() => import("./simulator-tab").then((m) => m.SimulatorTab)),
);
const SpecUpTab = lazyTab(
  () => loadSpecUp().then((m) => m.SpecUpTab),
  dynamic(() => import("./spec-up-tab").then((m) => m.SpecUpTab)),
);
const GuildTab = lazyTab(
  () => loadGuild().then((m) => m.GuildTab),
  dynamic(() => import("./guild-tab").then((m) => m.GuildTab)),
);
const CollectiblesTab = lazyTab(
  () => loadInner().then((m) => m.CollectiblesTab),
  dynamic(() => import("./inner").then((m) => m.CollectiblesTab)),
);
const AvatarsTab = lazyTab(
  () => loadInner().then((m) => m.AvatarsTab),
  dynamic(() => import("./inner").then((m) => m.AvatarsTab)),
);

/** After the first screen settles, an idle moment fetches every off-screen tab's code (not on Save-Data or 2G). */
function useIdleTabCode() {
  useEffect(() => {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (connection?.saveData || /2g/.test(connection?.effectiveType ?? "")) return;
    const all = () => Object.keys(TAB_CODE).forEach(fetchTabCode);
    // Well after the first screen (5 s past the load event), then in an idle moment (Safari has none: right then), so
    // evaluating the fetched code never lands among the first screen's own work.
    let timer = 0;
    let idle = 0;
    const later = () => {
      timer = window.setTimeout(() => {
        if ("requestIdleCallback" in window) idle = window.requestIdleCallback(all, { timeout: 4000 });
        else all();
      }, 5000);
    };
    if (document.readyState === "complete") later();
    else window.addEventListener("load", later, { once: true });
    return () => {
      window.removeEventListener("load", later);
      window.clearTimeout(timer);
      if (idle) window.cancelIdleCallback(idle);
    };
  }, []);
}

export const TABS = [
  { id: "combat", label: "전투" },
  { id: "simulator", label: "시뮬레이터" },
  { id: "specup", label: "스펙업" },
  { id: "skills", label: "스킬" },
  { id: "arkpassive", label: "아크 패시브" },
  { id: "collectibles", label: "내실" },
  { id: "avatars", label: "아바타" },
  { id: "stats", label: "통계" },
  { id: "siblings", label: "원정대" },
  { id: "guild", label: "길드" },
  { id: "evidence", label: "세팅 점검" },
] as const;
export type TabId = (typeof TABS)[number]["id"];

/** SETTING_CHECK_TAB (server flag): off hides the tab and its ?tab= link. */
export const SettingCheckEnabled = createContext(true);
/** COMBAT_POWER_SIM (server flag): off hides the 시뮬레이터 tab the same way. */
export const SimulatorEnabled = createContext(true);
/** KARMA_SIM (server flag): the simulator's 깨달음 카르마 레벨 field, and spec-up karma steps opening in it. */
export const KarmaSimEnabled = createContext(false);
/** ARMOR_CP_SIM (server flag): armour 재련 · 상급 재련 in the simulator, and spec-up armour steps opening in it. */
export const ArmorSimEnabled = createContext(false);
/** SPEC_UP_AVATAR_GRADE (server flag, fail-closed): 아바타 등급 rows in the 스펙업 list (api #1313). */
export const SpecUpAvatarEnabled = createContext(false);
/**
 * SPEC_UP_AVATAR_COST · SPEC_UP_AVATAR_SCORE · SPEC_UP_SUPPORT_CORE_COST (server flags, fail-closed): the 스펙업 list's
 * reading of api #1315 · #1319 · #1321, each its own switch; all off reads those rows as before the pairs.
 */
export const SpecUpParts = createContext<SpecUpPartsFlags>(NO_SPEC_UP_PARTS);
/** ARK_GEM_SIM (server flag): 아크 그리드 젬 바꾸기 and 바꿔 본 젬 순위 in the simulator (api #1079). */
export const GemSimEnabled = createContext(false);
/** TITLE_STATS (server flag): the equip share beside each roster title. */
export const TitleStatsEnabled = createContext(true);
/** RANK_HISTORY on this deployment (server flag, fail-closed): the 통계 tab's 순위 기록 (api #1307). */
export const RankHistoryEnabled = createContext(false);
/** SPEC_UP_GUIDE (server flag): off hides the 스펙업 tab the same way. */
export const SpecUpEnabled = createContext(true);
/** The 추천 순서 section under the spec-up list (SPEC_UP_PATH). */
export const SpecUpPathEnabled = createContext(true);
/** GUILD_TAB (server flag, apart from the guild ranking since api #582): off hides the guild tab. */
export const GuildTabEnabled = createContext(true);
/**
 * CHARACTER_EFFICIENCY (server flag): off leaves out the 아크 그리드 효율 and
 * 팔찌 효율 rows whole (no line, no 줄별 보기, no shares, no empty room).
 */
export const CharacterEfficiencyEnabled = createContext(true);
const visibleTabs = (settingCheck: boolean, simulator = true, specUp = true, guild = true) =>
  TABS.filter(
    (tab) =>
      (tab.id !== "evidence" || settingCheck) &&
      (tab.id !== "simulator" || simulator) &&
      (tab.id !== "specup" || specUp) &&
      (tab.id !== "guild" || guild),
  );

/** The visually hidden heading each tab panel starts with (focus target). */
const TAB_HEADING = "character-tab-heading";

/**
 * Going to another tab (the tab bar or a "자세히" link) starts at the top of
 * the page, with focus on the new tab's heading (user 10-11, PM 총괄 21:46).
 * The page itself stays on screen, so Next keeps the position by default;
 * this does it explicitly. The first render keeps the browser's position,
 * and filters inside a tab keep theirs because they leave ?tab= alone.
 */
export function useTabTop(tab: TabId) {
  const last = useRef(tab);
  useEffect(() => {
    if (last.current === tab) return;
    last.current = tab;
    window.scrollTo({ top: 0, behavior: "instant" });
    document.getElementById(TAB_HEADING)?.focus({ preventScroll: true });
  }, [tab]);
}

/** The tab in ?tab=, or 전투 for an unknown one or a hidden one. */
export const tabOf = (value: string | null, settingCheck = true, simulator = true, specUp = true, guild = true): TabId =>
  visibleTabs(settingCheck, simulator, specUp, guild).some((tab) => tab.id === value) ? (value as TabId) : "combat";

/** "베타" next to a tab still growing its rules (shown wherever the tab is). */
function TabLabel({ id, label }: { id: TabId; label: string }) {
  return id === "evidence" ? (
    <>
      {label} <span className={styles.betaChip}>베타</span>
    </>
  ) : (
    label
  );
}


/* Tab bar ------------------------------------------------------------------- */

export function TabBar({
  name,
  tab,
  data,
  now,
  fetching,
  rateLimitSeconds,
  onRefresh,
}: {
  name: string;
  tab: TabId;
  data: Character;
  now: number;
  fetching: boolean;
  rateLimitSeconds: number;
  onRefresh: () => void;
}) {
  const [favorite, toggleFavorite] = useFavorite(name, data.imageUrl);
  const [shareStatus, setShareStatus] = useState("");
  const { nav: pillNav, layer: pillLayer, onKeyDown: pillKey, onPointerDown: pillPointer } = useTabPill(tab);
  useIdleTabCode();
  // The guild tab only for a character in a guild.
  const tabs = visibleTabs(
    useContext(SettingCheckEnabled),
    useContext(SimulatorEnabled),
    useContext(SpecUpEnabled),
    useContext(GuildTabEnabled) && Boolean(data.guildName),
  );
  const window_ = refreshWindow(data, now);
  const cooling = window_.remainingMs > 0;
  const disabled = fetching || cooling || rateLimitSeconds > 0;
  const label = fetching
    ? "갱신 중"
    : rateLimitSeconds > 0
      ? remainingLabel(rateLimitSeconds * 1000)
      : cooling
        ? remainingLabel(window_.remainingMs)
        : "갱신";
  const tooltipId = "refresh-tooltip";

  async function share() {
    const url = window.location.href;
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches)
        await navigator.share({ title: `${name} | LOAKraken`, url });
      else {
        await navigator.clipboard.writeText(url);
        setShareStatus("링크를 복사했어요.");
      }
    } catch {
      setShareStatus("링크를 복사하지 못했어요. 주소창에서 복사해 주세요.");
    }
    setTimeout(() => setShareStatus(""), 2500);
  }

  return (
    <div className={styles.tabBar} data-sticky-chrome>
      {/* Drawn once whole (A7 character sweep): the tabs and the tools share one row, so the row took its
          height from whichever came last (29 → 51 px at 320) and each tab's tap area moved with it. */}
      <div className={styles.tabInner} data-fp-whole="">
        {/* ‹ › on a mouse, drag, a keyboard focus clear of the fades (OverflowRow); the current tab is
            revealed by the pill (tab-pill.ts). */}
        <OverflowRow className={styles.tabsRow}>
          <nav
            ref={pillNav}
            // Fades at an end where tabs are hidden (A35).
            className={`${styles.tabs} scroll-fade-x`}
            aria-label="캐릭터 정보 탭"
            onKeyDown={pillKey}
            onPointerDown={pillPointer}
          >
            {tabs.map((item) => (
              <Link
                key={item.id}
                href={item.id === "combat" ? "?" : `?tab=${item.id}`}
                replace
                aria-current={tab === item.id ? "page" : undefined}
                onPointerEnter={() => fetchTabCode(item.id)}
                onFocus={() => fetchTabCode(item.id)}
              >
                <TabLabel id={item.id} label={item.label} />
              </Link>
            ))}
            {/* The selected style, clipped to the current tab (tab-pill.ts). */}
            <span ref={pillLayer} className={styles.pillLayer} aria-hidden="true">
              {tabs.map((item) => (
                <span key={item.id} data-current={tab === item.id || undefined}>
                  <TabLabel id={item.id} label={item.label} />
                </span>
              ))}
            </span>
          </nav>
        </OverflowRow>
        <div className={styles.tabActions}>
          <AnalysisMenu
            name={name}
            server={data.serverName}
            className={data.className}
            classEngraving={data.loadout.arkPassive?.title}
            specUp={useContext(SpecUpEnabled)}
            simulator={useContext(SimulatorEnabled)}
            onShare={share}
          />
          {/* On a narrow screen these two are in the menu above (A35). */}
          <button
            type="button"
            className={`${styles.iconAction} ${styles.wideOnly}`}
            onClick={share}
            aria-label="공유하기"
          >
            <Share size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`${styles.iconAction} ${styles.wideOnly}`}
            onClick={toggleFavorite}
            aria-pressed={favorite}
            aria-label={favorite ? "즐겨찾기 해제" : "즐겨찾기"}
          >
            {favorite ? (
              <BookmarkBold size={16} aria-hidden="true" />
            ) : (
              <Bookmark size={16} aria-hidden="true" />
            )}
          </button>
          <span className={styles.refreshWrap}>
            <button
              type="button"
              className={`${styles.refresh} hit-44`}
              // Spends official API calls: never pressed again after hydration.
              data-no-replay
              onClick={onRefresh}
              disabled={disabled}
              aria-describedby={tooltipId}
              // While a countdown shows, the name says what it is for; the
              // label itself is only the time left (one fixed width, A7).
              aria-label={
                fetching
                  ? undefined
                  : rateLimitSeconds > 0
                    ? `${remainingLabel(rateLimitSeconds * 1000)} 뒤 갱신`
                    : cooling
                      ? `${remainingLabel(window_.remainingMs)} 뒤 갱신`
                      : undefined
              }
            >
              {fetching ? (
                <InlineOrb />
              ) : (
                <RefreshArrow size={14} aria-hidden="true" />
              )}
              {/* One width for "갱신" and every countdown ("3분 30초", "3분 9초",
                  "30초" when too many requests): the ticking label never moves
                  the buttons beside it (A6·A7). */}
              {/* Drawn anew when the text changes: centred text rewritten in place
                  starts elsewhere ("17초" → "7초") and counts as moving. */}
              <span key={label} className={styles.refreshLabel}>
                {label}
              </span>
            </button>
            <span role="tooltip" id={tooltipId} className={styles.tooltip}>
              {relativeAgo(window_.ageMs)} 갱신 · {kstTime(window_.fetchedAt)}
              <br />
              {rateLimitSeconds > 0
                ? `요청이 많아 ${remainingLabel(rateLimitSeconds * 1000)} 뒤 다시 갱신할 수 있어요`
                : cooling
                  ? `${remainingLabel(window_.remainingMs)} 후 다시 갱신할 수 있어요${window_.estimated ? " (예상)" : ""}`
                  : "지금 다시 갱신할 수 있어요"}
            </span>
          </span>
        </div>
        <FpEnd />
      </div>
      <span className={styles.srOnly} role="status">
        {shareStatus}
      </span>
      {shareStatus && <p className={styles.toast}>{shareStatus}</p>}
    </div>
  );
}

/* Panels -------------------------------------------------------------------- */

/** WEB_REMOVED_KINDS EQUIPMENT_QUALITY (2부 day, as the simulator and multi-search): no quality on this screen. */
const useQualityRemoved = () => useContext(SimRemovedKinds).includes("EQUIPMENT_QUALITY");

function Quality({ value }: { value: number | null | undefined }) {
  const removed = useQualityRemoved();
  if (value == null || removed) return null;
  return (
    <span
      className={styles.quality}
      data-tier={qualityTier(value)}
      aria-label={`품질 ${value}`}
    >
      {value}
    </span>
  );
}

/**
 * Where the accessory's 힘·민첩·지능 sits in its slot and polish stage range
 * (official item dictionary): "범위 31.02%", as the market search shows it.
 * The value and the range are in the item tooltip and read out here. Nothing
 * when unknown or out of range.
 */
function StatRange({ stats }: { stats: AccessoryStats | null | undefined }) {
  const pct = rangePercent(stats);
  if (!pct) return null;
  return (
    <span
      className={styles.levelBadge}
      data-stat-range=""
      // Below the 연마 3단계 range: a quieter badge (the sign says it too).
      data-below={belowRange(stats) || undefined}
      title={RANGE_BASIS}
    >
      범위 {pct}
      {/* A name on a plain span is not read out (generic role): the detail as hidden text. */}
      <span className={styles.srOnly}> · 힘·민첩·지능 {rangeDetail(stats)}</span>
    </span>
  );
}

function GradeLine({
  grade,
  counts,
  wide,
  children,
}: {
  grade: unknown;
  /** Whether the line counts for this character's role (null: not decided, left as is). */
  counts?: boolean | null;
  /** Across every column of a multi-column list (a sentence effect). */
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <li
      className={styles.gradeLine}
      data-grade={isGrade(grade) ? grade : undefined}
      data-other-role={counts === false || undefined}
      data-wide={wide || undefined}
    >
      <span>{isGrade(grade) ? GRADE_LABEL[grade] : "·"}</span>
      {children}
      {counts === false && <OtherRole />}
    </li>
  );
}

/**
 * Said with a grey line (#1108): grey alone would carry the meaning by colour
 * only (WCAG 1.4.1), so a screen reader hears it too. One wording everywhere.
 */
const OTHER_ROLE = " (이 역할에는 해당 없음)";
function OtherRole() {
  return <span className={styles.srOnly}>{OTHER_ROLE}</span>;
}

function refineOf(item: Equipment) {
  return (
    item.detail?.refineLevel ??
    (/^\+(\d+)/.exec(item.name ?? "")?.[1]
      ? Number(/^\+(\d+)/.exec(item.name ?? "")![1])
      : null)
  );
}

function EquipmentPanel({ data }: { data: Character }) {
  const stagger = useStagger();
  const groups = groupEquipment(data.loadout.equipment);
  // The remaining official tooltip lines, loaded once the page is idle.
  const extra = useItemTooltips(data.characterName);
  const extraOf = (item: Equipment) =>
    equipmentExtra(extra, data.loadout.equipment.indexOf(item), item.type);
  // Accessory lines that do not count for this role go grey (user 10-26).
  const role = positionOf(data);
  // 2부 day: no average quality above the columns either (the badges are gone too).
  const qualityGroups = useQualityRemoved() ? undefined : data.analysis.equipment?.qualityGroups;
  const armorQ = averageQuality(qualityGroups, "WEAPON_ARMOR");
  const accQ = averageQuality(qualityGroups, "ACCESSORY");
  if (!data.loadout.equipment.length)
    return (
      <Panel title="장비">
        <Empty state={data.coverage.equipment} />
      </Panel>
    );
  return (
    <Panel title="장비">
      <div className={styles.equipGrid}>
        <div>
          {armorQ != null && (
            <p className={styles.columnHead}>
              품질 <b>{armorQ}</b>
            </p>
          )}
          <ul className={styles.itemList}>
            {groups.armor.map((item, i) => {
              const refine = refineOf(item);
              return (
                <li key={i} {...stagger(i, styles.item)}>
                  <ItemTooltip item={item} slot={SLOT_LABEL[item.type ?? ""] ?? undefined} extra={extraOf(item)}>
                    <GameIcon src={item.icon} grade={item.grade} />
                  </ItemTooltip>
                  {/* Drawn once whole (A7 character sweep): centred by the icon, so the first line moved up
                      when the second came (20 → 42 px). */}
                  <div className={styles.itemText} data-fp-whole="">
                    <strong>
                      {SLOT_LABEL[item.type ?? ""] ?? text(item.type)}
                      {refine != null && <em> +{refine}</em>}
                      {item.detail?.tier != null && (
                        <span className={styles.tierText}>
                          {" "}
                          T{item.detail.tier}
                        </span>
                      )}
                    </strong>
                    <span className={styles.badges}>
                      <Quality value={item.detail?.quality} />
                      {item.detail?.itemLevel != null && (
                        <span
                          className={styles.levelBadge}
                          aria-label={`아이템 레벨 ${item.detail.itemLevel}`}
                        >
                          {item.detail.itemLevel}
                        </span>
                      )}
                    </span>
                    <FpEnd />
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
        <div>
          {accQ != null && (
            <p className={styles.columnHead}>
              품질 <b>{accQ}</b>
            </p>
          )}
          <ul className={styles.itemList}>
            {groups.accessories.map((item, i) => (
              // Drawn once whole: the icon is centred in the row, so it dropped when the polish lines came.
              <li key={i} {...stagger(i, styles.item)} data-fp-whole="">
                <ItemTooltip item={item} extra={extraOf(item)}>
                  <GameIcon src={item.icon} grade={item.grade} />
                </ItemTooltip>
                <div className={styles.itemText} data-fp-whole="">
                  <strong>
                    {text(item.type)}
                    {item.detail?.tier != null && (
                      <span className={styles.tierText}>
                        {" "}
                        T{item.detail.tier}
                      </span>
                    )}
                  </strong>
                  {/* No ark passive point badge here (user 10-26): it reads as an
                      accessory effect; the point stays in the item tooltip. */}
                  <span className={styles.badges}>
                    <Quality value={item.detail?.quality} />
                    <StatRange stats={item.detail?.accessoryStats} />
                  </span>
                  <FpEnd />
                </div>
                {item.detail?.polishEffects.length ? (
                  <ul className={styles.gradeList}>
                    {item.detail.polishEffects.map((effect, j) => (
                      <GradeLine key={j} grade={effect.grade} counts={accessoryLineCounts(effect.name, effect.value, role)}>
                        {effect.name} {effect.value}
                      </GradeLine>
                    ))}
                  </ul>
                ) : null}
                <FpEnd />
              </li>
            ))}
            {/* Under the accessories (user 10-31 layout): the stone, then the orb;
                the bracelet takes the row below. 나침반·부적 are 내실 special
                equipment, not here (user 11-01). */}
            {groups.stone && (
              <li {...stagger(groups.accessories.length, styles.item)}>
                <ItemTooltip item={groups.stone} slot="어빌리티 스톤" extra={extraOf(groups.stone)}>
                  <GameIcon src={groups.stone.icon} grade={groups.stone.grade} />
                </ItemTooltip>
                <div className={styles.itemText}>
                  <strong>어빌리티 스톤</strong>
                  <small>{text(groups.stone.name)}</small>
                </div>
                {/* On the right like the accessory effect lines (user 11-01). */}
                {groups.stone.detail?.stoneEngravings.length ? (
                  <ul className={styles.gradeList}>
                    {groups.stone.detail.stoneEngravings.map((engraving, i) => (
                      <li key={i}>
                        {engraving.name} <b>Lv.{engraving.level}</b>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            )}
            {groups.orb && (
              <li {...stagger(groups.accessories.length + 1, styles.item)}>
                <ItemTooltip item={groups.orb} slot={groups.orb.type ?? undefined} extra={extraOf(groups.orb)}>
                  <GameIcon src={groups.orb.icon} grade={groups.orb.grade} />
                </ItemTooltip>
                <div className={styles.itemText}>
                  <strong>{text(groups.orb.type)}</strong>
                  <small>{text(groups.orb.name)}</small>
                </div>
                {/* The orb's 달성 최대 낙원력 on its right (backend #776); none, nothing. */}
                {groups.orb.detail?.paradisePower != null && (
                  <span className={styles.paradise}>
                    <small>달성 최대 낙원력</small>
                    <b>{groups.orb.detail.paradisePower.toLocaleString("ko-KR")}</b>
                  </span>
                )}
              </li>
            )}
          </ul>
        </div>
      </div>
      {/* The bracelet alone, across the whole width under both columns. */}
      {groups.bracelet && (
        <div className={styles.equipFoot}>
          {/* Drawn once whole: the bracelet's head is centred in a row its effect lines make taller. */}
          <div className={styles.footItem} data-wide="" data-fp-whole="">
            <BraceletBody
              icon={
                <ItemTooltip item={groups.bracelet} slot="팔찌" extra={extraOf(groups.bracelet)}>
                  <GameIcon
                    src={groups.bracelet.icon}
                    grade={groups.bracelet.grade}
                    size={40}
                  />
                </ItemTooltip>
              }
              tier={groups.bracelet.detail?.tier ?? null}
              name={text(groups.bracelet.name)}
              effects={groups.bracelet.detail?.braceletEffects ?? []}
              efficiency={data.braceletEfficiency}
            />
            <FpEnd />
          </div>
        </div>
      )}
      {/* No bracelet worn: the same row, '팔찌 없음' with no % (PM 총괄 · 계산 검증 12-02), not a missing row.
          Only when the efficiency is shown here (off: nothing, as before). */}
      {!groups.bracelet && <NoBraceletRow efficiency={data.braceletEfficiency} />}
    </Panel>
  );
}

/** The bracelet row for a character wearing none: an empty slot, '팔찌', and '팔찌 없음'. */
function NoBraceletRow({ efficiency }: { efficiency: Character["braceletEfficiency"] }) {
  const enabled = useContext(CharacterEfficiencyEnabled);
  // Every state with a line of its own: none, and the guard / unreadable / pending lines a bracelet would show.
  const state = braceletRealView(enabled ? efficiency?.real : null, false).state;
  if (state === "hidden" || state === "grades") return null;
  return (
    <div className={styles.equipFoot}>
      <div className={styles.footItem} data-wide="">
        <BraceletBody icon={<GameIcon src={null} size={40} keep inactive />} tier={null} name="" effects={[]} efficiency={efficiency} worn={false} />
      </div>
    </div>
  );
}

/**
 * The bracelet's effects with 팔찌 효율 (backend #571, user decision: the
 * comparison sites' damage share, not the combat-power contribution shown
 * before): how much this bracelet adds to damage. A dealer gets the value and,
 * when sent, the '악마 피해' setting (off by default) for the value with it; a
 * supporter sees the grades only; not worked out reads '준비 중', held by the
 * 2부 guard '업데이트로 계산 안 함'. The term carries its definition (A22).
 */
function BraceletBody({
  icon,
  tier,
  name,
  effects,
  efficiency: given,
  worn = true,
}: {
  icon: ReactNode;
  tier: number | null;
  name: string;
  effects: { text: string; grade: unknown }[];
  efficiency: Character["braceletEfficiency"];
  /** false: no bracelet worn (the row says '팔찌 없음'). */
  worn?: boolean;
}) {
  // Off on this deployment: as if there were no efficiency (nothing drawn).
  const real = braceletRealView(useContext(CharacterEfficiencyEnabled) ? given?.real : null, worn);
  const [devil, setDevil] = useState(false);
  // One compact row (user 11-01): the item on the left, the effect lines in two
  // columns with each value at its line's end, 팔찌 효율 in its own cell on the right.
  return (
    <div className={styles.braceletRow}>
      <div className={styles.braceletId}>
        {icon}
        <span>
          <strong>팔찌</strong>
          {tier != null && <span className={styles.tierText}>T{tier}</span>}
        </span>
      </div>
      {effects.length ? (
        <ul className={styles.braceletLines}>
          {effects.map((effect, i) => {
            const split = splitEffect(effect.text);
            return (
              <GradeLine key={i} grade={effect.grade} wide={!split}>
                {split ? (
                  <>
                    <span className={styles.braceletLineName}>{split.name}</span>
                    <span className={styles.braceletLineValue}>{split.value}</span>
                  </>
                ) : (
                  <span className={styles.preLine}>{effect.text}</span>
                )}
              </GradeLine>
            );
          })}
        </ul>
      ) : (
        <small className={styles.braceletLines}>{name}</small>
      )}
      {(real.state === "ready" || real.state === "none" || real.state === "pending" || real.state === "unavailable" || real.state === "held" || real.state === "unreadable") && (
        <p className={styles.braceletEffCell}>
          <Tooltip>
            <TooltipTrigger className={styles.braceletEffTerm} aria-label="팔찌 효율: 이 팔찌가 딜을 몇 % 올려 주는지예요.">
              팔찌 효율
            </TooltipTrigger>
            <TooltipContent>이 팔찌가 딜을 몇 % 올려 주는지예요.</TooltipContent>
          </Tooltip>
          {real.state === "ready" ? (
            <b>{devil && real.devil ? real.devil : real.percent}</b>
          ) : real.state === "none" ? (
            // A supporter's line has no % (the supporter rule, PM 총괄 12-02).
            <span className={styles.braceletEffReason}>팔찌 없음</span>
          ) : real.state === "unavailable" ? (
            // Read but not worked out (an option the engine does not know):
            // why, in a fixed sentence — not '준비 중', which reads as 'soon'.
            <span className={styles.braceletEffReason}>읽지 못한 팔찌 옵션이 있어 계산하지 않았어요</span>
          ) : real.state === "unreadable" ? (
            // Some of the character's data could not be read (api #1183; maybe another part than the bracelet): one fixed
            // line naming no part, never the api's sentence (PM 총괄 11-30); not '준비 중'.
            <span className={styles.braceletEffReason}>{CHARACTER_UNREADABLE_TEXT}</span>
          ) : real.state === "held" ? (
            // The 2부 guard held it: not worked out on purpose, so not '준비 중' (web #1997's word).
            <span className={styles.braceletEffReason}>{GAME_UPDATE_COPY.efficiency}</span>
          ) : (
            // A bracelet is there (this row only shows with one), its value not
            // worked out: never a number (PM 총괄 14:04 — the comparison site
            // shows a meaningless constant here); '준비 중' as everywhere else.
            <span className={styles.braceletEffReason}>준비 중</span>
          )}
          {real.state === "ready" && real.devil && (
            <button
              type="button"
              className={styles.textButton}
              aria-pressed={devil}
              onClick={() => setDevil(!devil)}
            >
              악마 피해
            </button>
          )}
        </p>
      )}
    </div>
  );
}

/**
 * 아크 그리드 효율 (backend #570, user decision: the comparison sites' damage
 * share, not the combat-power contribution shown before): how much the ark
 * grid gems add — their options and the core points above 17 — with 질서·혼돈
 * apart and each option line behind "줄별 보기". No grid: 0% (its gems add
 * nothing, PM-프론트 P3); a grid not worked out: '준비 중', held by the 2부
 * guard: '업데이트로 계산 안 함'. The term carries its definition (A22).
 */
function ArkRealHead({ view, supporter = false }: { view: ArkGridRealView; supporter?: boolean }) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  if (view.state === "hidden") return null;
  // A supporter's percent is on their supporter score, not damage (계산 검증 11-30 18:43; codex P2 on #2069).
  const meaning = arkEfficiencyMeaning(supporter);
  return (
    <>
      <p className={styles.braceletEffHead} data-ready={view.state === "ready" || undefined}>
        <Tooltip>
          <TooltipTrigger className={styles.braceletEffTerm} aria-label={`아크 그리드 효율: ${meaning}`}>
            아크 그리드 효율
          </TooltipTrigger>
          <TooltipContent>{meaning}</TooltipContent>
        </Tooltip>
        {view.state === "ready" ? (
          <>
            <b>{view.total}</b>
            {view.parts && <small className={styles.arkEffCores}>{view.parts}</small>}
            {/* 보스 피해 환산 Lv (X2): our own reading of the same total (× 12), with what it is on its term. A
                supporter's percent is on their supporter score, so no Lv: said in plain words (계산 검증 11-30). */}
            {view.bossLevel ? (
              <span className={styles.arkBossLevel}>
                <Tooltip>
                  <TooltipTrigger className={styles.braceletEffTerm} aria-label={`보스 피해 환산: ${BOSS_LEVEL_NOTE}`}>
                    보스 피해 환산
                  </TooltipTrigger>
                  <TooltipContent>{BOSS_LEVEL_NOTE}</TooltipContent>
                </Tooltip>
                <b>Lv {view.bossLevel}</b>
              </span>
            ) : (
              // Only a known supporter is told why; a character of unknown role simply has no Lv (codex P3 on #2069).
              supporter && <small className={styles.arkEffCores}>{SUPPORT_SCORE_NOTE}</small>
            )}
          </>
        ) : view.state === "none" ? (
          <span className={styles.braceletEffReason}>0% · 아크 그리드 없음</span>
        ) : view.state === "held" ? (
          <span className={styles.braceletEffReason}>{GAME_UPDATE_COPY.efficiency}</span>
        ) : view.state === "unreadable" ? (
          // Some of the character's data could not be read (QA v0.3.17 P2-2; maybe another part than the grid): why, not '준비 중'.
          <span className={styles.braceletEffReason}>{CHARACTER_UNREADABLE_TEXT}</span>
        ) : (
          <span className={styles.braceletEffReason}>준비 중</span>
        )}
        {view.state === "ready" && view.lines.length > 0 && (
          <button
            type="button"
            className={styles.textButton}
            aria-expanded={open}
            aria-controls={listId}
            aria-label={open ? "아크 그리드 젬 옵션 줄별 접기" : "아크 그리드 젬 옵션 줄별 보기"}
            onClick={() => setOpen(!open)}
          >
            {open ? "줄별 접기" : "줄별 보기"}
          </button>
        )}
      </p>
      {view.state === "ready" && view.series.length > 0 && (
        <p className={styles.arkRealSeries}>
          {view.series.map((s) => (
            <span key={s.label}>
              {s.label} <b>{s.percent}</b>
            </span>
          ))}
        </p>
      )}
      {view.state === "ready" && open && (
        <div id={listId}>
          {/* Row 6 (계산 검증 11-30): each line is that option alone, its percent and that × 12 as its own 보스 피해
              환산 Lv; the core points are a line of their own. The api multiplies the options, so the lines are not
              parts of the total above, and nothing here says they are. */}
          <ul className={styles.arkRealLines}>
            {view.lines.map((line) => (
              <li key={line.name}>
                <span>
                  {line.name}
                  {line.level != null && <small> Lv.{line.level}</small>}
                </span>
                {line.outside ? (
                  <span>
                    <span aria-hidden="true">—</span>
                    <span className={styles.sr}>이 캐릭터의 효율에는 들어가지 않아요</span>
                  </span>
                ) : line.percent ? (
                  <span>
                    <b>{line.percent}</b>
                    {line.bossLevel && <small> · 환산 Lv {line.bossLevel}</small>}
                  </span>
                ) : (
                  <small>계산하지 않는 줄이에요.</small>
                )}
              </li>
            ))}
            {view.points && (
              <li>
                <span>코어 포인트</span>
                <span>
                  <b>{view.points.percent}</b>
                  {view.points.bossLevel && <small> · 환산 Lv {view.points.bossLevel}</small>}
                </span>
              </li>
            )}
          </ul>
          <p className={styles.arkRealNote}>
            {view.bossLevel ? "줄마다 그 옵션 하나만의 효율과 보스 피해 환산 Lv이에요." : "줄마다 그 옵션 하나만의 효율이에요."}
            {view.lines.some((l) => l.outside) && " ‘—’는 이 캐릭터의 효율에 들어가지 않는 옵션이에요."}
          </p>
        </div>
      )}
    </>
  );
}

/**
 * A group of share bars (원정대 구성): label, a bar as wide as the share, and
 * "n명 · x%". Shares add up to 100.0 exactly (roster-list.shares). The bar is
 * drawn once at its width, no animation.
 */
/**
 * Share bars. `empty`: the line shown instead when there are no rows. `reserve`: the height of that many rows is kept
 * whatever is shown (a hidden sizer in the same grid cell), so the rows or the line arriving later move nothing below.
 */
function ShareBars({
  title,
  rows,
  empty,
  reserve,
}: {
  title: string;
  rows: { label: string; count: number; percent: number }[];
  empty?: string;
  reserve?: number;
}) {
  const shown =
    rows.length || empty == null ? (
      <ul>
        {rows.map((row) => (
          <li key={row.label}>
            <span>{row.label}</span>
            <span className={styles.shareTrack} aria-hidden="true">
              <span style={{ width: `${row.percent}%` }} />
            </span>
            <span className={styles.shareValue}>
              {row.count}명 · {row.percent.toFixed(1)}%
            </span>
          </li>
        ))}
      </ul>
    ) : (
      <p className={styles.muted}>{empty}</p>
    );
  return (
    <section className={styles.shareBars} aria-label={title}>
      <h3>{title}</h3>
      {reserve ? (
        <div className={styles.shareSlot}>
          {shown}
          <ul className={styles.shareSizer} aria-hidden="true">
            {Array.from({ length: reserve }, (_, i) => (
              <li key={i}>
                <span>확인 전</span>
                <span className={styles.shareTrack} />
                <span className={styles.shareValue}>000명 · 100.0%</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        shown
      )}
    </section>
  );
}

const GEM_GROUPS = [
  { id: "damage", label: "피해 증가" },
  { id: "cooldown", label: "재사용 대기시간 감소" },
] as const;

function GemsPanel({ data }: { data: Character }) {
  const stagger = useStagger();
  const gems = data.loadout.gems?.items ?? [];
  const skills = data.loadout.gems?.effects?.skills ?? [];
  const extra = useItemTooltips(data.characterName);
  const summary = data.analysis.gems;
  const baseAttack = gemBaseAttack(data.loadout.gems?.effects?.description);
  const emptySlots = gemCounts(data.loadout.gems).empty;
  // Players read gems as "10겁 8작"; the official name stays in the card.
  const placed = gems.map((gem, index) => {
    const skill = skills.find((effect) => effect.gemSlot === gem.slot);
    const kind = gemKind(gem.name, skill?.description);
    return { gem, skill, kind, index, group: kind && isCooldownGem(kind) ? "cooldown" : "damage" };
  });
  return (
    <Panel
      title="보석"
      defer={gemsHeight(GEM_GROUPS.map((group) => placed.filter((item) => item.group === group.id).length))}
      meta={
        summary && gems.length
          ? [
              `평균 ${number(summary.averageLevel)}`,
              `겁 ${summary.damageEffectCount}`,
              `작 ${summary.cooldownEffectCount}`,
              // Empty slots only when there are some (players read '미장착 1').
              emptySlots > 0 && `미장착 ${emptySlots}`,
              baseAttack != null && `기본 공격력 +${baseAttack}%`,
            ]
              .filter(Boolean)
              .join(" · ")
          : undefined
      }
    >
      {gems.length ? (
        // Two groups (#1100): damage on top, cooldown below. 광휘 goes by its
        // effect, as on the spec-up list (gemKind); an unread kind stays on top.
        GEM_GROUPS.map((group) => {
          const items = placed.filter((item) => item.group === group.id);
          if (!items.length) return null;
          return (
            <section key={group.id} className={styles.gemGroup} aria-label={group.label}>
              <h3>
                {group.label} <span>{items.length}</span>
              </h3>
              <ul className={styles.gemGrid}>
                {items.map(({ gem, skill, kind, index }) => (
                  <li key={index} {...stagger(index)}>
                    <DetailTooltip
                      name={gem.name ?? "보석"}
                      card={
                        <GemCard
                          gem={gem}
                          skill={skill}
                          className={data.className}
                          lines={gemLines(extra, gem.slot)}
                        />
                      }
                    >
                      <GameIcon src={gem.icon} grade={gem.grade} size={44} />
                    </DetailTooltip>
                    <span data-gem={kind ? group.id : undefined}>
                      {gem.level != null && gem.level > 0 ? gem.level : "?"}
                      {kind ?? ""}
                    </span>
                    <small className={styles.srOnly}>{text(gem.name)}</small>
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      ) : (
        <Empty
          state={
            data.coverage.gems.collections.items ?? data.coverage.gems.state
          }
        />
      )}
    </Panel>
  );
}

/** How the efficiency line on top of the ark grid is drawn (ArkRealHead), for the panel's height on phones. */
const arkHead = (view: ArkGridRealView): ArkHead =>
  view.state === "hidden" ? "hidden" : view.state !== "ready" ? "line" : view.series.length ? "ready-series" : "ready";

function ArkGridPanel({ data }: { data: Character }) {
  const grid = data.loadout.arkGrid;
  const summary = data.analysis.arkGrid;
  // Gem options of the other role's family go grey (#1108); no role, none do.
  const role = positionOf(data);
  const [expanded, setExpanded] = useState(false);
  const extra = useItemTooltips(data.characterName);
  // Off on this deployment: as if there were no efficiency (nothing drawn).
  const real = arkGridRealView(
    useContext(CharacterEfficiencyEnabled) ? data.arkGridEfficiency?.real : null,
    !!grid && grid.slots.length > 0,
    // The Lv is the dealer scale: only a known dealer gets it (a supporter, or an unknown role, does not).
    role !== "DEALER",
  );
  if (!grid)
    return (
      <Panel
        title="아크 그리드"
        defer={arkGridHeight({ present: false, head: arkHead(real), effects: 0, slots: 0, detail: false })}
      >
        <ArkRealHead view={real} supporter={role === "SUPPORT"} />
        <Empty state={data.coverage.arkGrid.state} />
      </Panel>
    );
  const hasDetail = grid.slots.some(
    (slot) => slot.options.length > 0 || slot.gems.some((gem) => gem.name),
  );
  return (
    <Panel
      title="아크 그리드"
      defer={arkGridHeight({
        present: true,
        head: arkHead(real),
        effects: grid.effects.length,
        slots: grid.slots.length,
        detail: hasDetail,
      })}
      metaLine="small"
      meta={
        <span className={styles.gridMeta}>
          {summary?.orderPoints != null && <span>질서 <b>{summary.orderPoints}</b>P</span>}
          {summary?.chaosPoints != null && <span>혼돈 <b>{summary.chaosPoints}</b>P</span>}
          {grid.willpower && (
            <span>
              의지력 <b>{grid.willpower.used}</b>/{grid.willpower.supply}
            </span>
          )}
        </span>
      }
    >
      <ArkRealHead view={real} supporter={role === "SUPPORT"} />
      {grid.effects.length > 0 && (
        <ul className={styles.effectGrid}>
          {grid.effects.map((effect, i) => {
            // The same role rule as the gem options (#1108, user 11-08): an
            // effect the role does not use (낙인력 for a dealer) goes grey.
            const off = gridOptionCounts(effect.name ?? "", role) === false;
            return (
              <li key={i} data-other-role={off || undefined}>
                <span>
                  {text(effect.name)}
                  {off && <OtherRole />}
                </span>
                <span>
                  <small>Lv.{number(effect.level)}</small>
                  {effect.percent != null && (
                    <b>+{effect.percent.toLocaleString("ko-KR", { maximumFractionDigits: 2 })}%</b>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {grid.slots.length ? (
        <ul className={styles.coreList}>
          {grid.slots.map((slot, i) => {
            const lines = gridLines(extra, i);
            const detail = slot.options.length > 0 || slot.gems.some((gem) => gem.name);
            return (
              <li
                key={i}
                className={styles.coreItem}
                data-chevron={detail || undefined}
                style={{ "--core-gems": slot.gems.length } as CSSProperties}
              >
                {/* No buttons inside <summary> (an interactive element there breaks its
                    keyboard and screen reader use, DevTools issue user 11-01): the core and
                    gem cards sit over the summary row, before the details in the DOM so the
                    keyboard reaches them before the row's toggle and its opened content. */}
                <span className={styles.coreIcon}>
                  <DetailTooltip name={slot.name ?? "아크 그리드 코어"} card={<CoreCard slot={slot} lines={lines} />}>
                    <GameIcon src={slot.icon} grade={slot.grade} size={40} />
                  </DetailTooltip>
                </span>
                {slot.gems.length > 0 && (
                  <span className={styles.coreGems}>
                    {slot.gems.map((gem, j) => (
                      <DetailTooltip
                        key={j}
                        name={gem.name ?? "아크 그리드 젬"}
                        card={<GridGemCard gem={gem} lines={gridGemLines(lines, j)} />}
                        hit="tight"
                      >
                        <GameIcon src={gem.icon} grade={gem.grade} size={24} inactive={gem.active === false} />
                      </DetailTooltip>
                    ))}
                  </span>
                )}
                <details open={expanded || undefined} className={`${styles.core} ${expand.expand}`}>
                  {/* Empty boxes keep the cards' room in the row. */}
                  <summary>
                    <span className={styles.coreIconRoom} aria-hidden="true" />
                    <div className={styles.itemText}>
                      <small>
                        {slot.coreType ?? text(slot.name).split(" : ")[0]}
                      </small>
                      <strong data-grade={slot.grade ?? undefined}>
                        {text(slot.name).replace(/^.*?:\s*/, "")}
                      </strong>
                    </div>
                    <span className={styles.coreFacts}>
                      <b>{number(slot.point)}P</b>
                      {slot.optionCount > 0 && (
                        <small>
                          옵션 {slot.activeOptionCount}/{slot.optionCount}
                        </small>
                      )}
                    </span>
                    {slot.gems.length > 0 && <span className={styles.coreGemsRoom} aria-hidden="true" />}
                    {/* Each core opens on its own; the arrow turns over (user 10-12). */}
                    {detail && <ChevronDown size={16} className={styles.coreChevron} aria-hidden="true" />}
                  </summary>
                  {detail && (
                    <div className={styles.coreDetail}>
                      {slot.options.length > 0 && (
                        <ul className={styles.coreOptions}>
                          {slot.options.map((option) => (
                            <li key={option.threshold} data-active={option.active || undefined}>
                              <b>{option.threshold}P</b>
                              <SourceText value={option.text} />
                            </li>
                          ))}
                        </ul>
                      )}
                      {slot.gems.some((gem) => gem.name) && (
                        <ul className={styles.gemRows}>
                          {slot.gems.map((gem, j) => (
                            <li key={j} data-inactive={gem.active === false || undefined}>
                              <DetailTooltip
                                name={gem.name ?? "아크 그리드 젬"}
                                card={<GridGemCard gem={gem} lines={gridGemLines(lines, j)} />}
                                hit="row"
                              >
                                <GameIcon src={gem.icon} grade={gem.grade} size={28} />
                              </DetailTooltip>
                              <span>
                                <strong>{text(gem.name)}</strong>
                                <small>
                                  {/* One piece per fact; a gem option that does not count
                                      for this character's role goes grey (#1108). */}
                                  {[
                                    gem.corePoint != null ? { text: `포인트 ${gem.corePoint}`, counts: null } : null,
                                    gem.requiredWillpower != null
                                      ? { text: `의지력 ${gem.requiredWillpower}`, counts: null }
                                      : null,
                                    ...gem.options.map((o) => ({
                                      text: `${o.name}${gemOptionLevel(o.level)}`,
                                      counts: gridOptionCounts(o.name ?? "", role),
                                    })),
                                  ]
                                    .filter((piece) => piece != null)
                                    .map((piece, k) => (
                                      <span key={k} data-other-role={piece.counts === false || undefined}>
                                        {k > 0 && " · "}
                                        {piece.text}
                                        {piece.counts === false && <OtherRole />}
                                      </span>
                                    ))}
                                </small>
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                      {slot.supplyWillpower != null && (
                        <p className={styles.coreNote}>
                          의지력 {number(slot.usedWillpower)}/{slot.supplyWillpower}
                          {slot.conditions.length > 0 && ` · ${slot.conditions.join(" · ")}`}
                        </p>
                      )}
                    </div>
                  )}
                </details>
              </li>
            );
          })}
        </ul>
      ) : (
        <Empty state={data.coverage.arkGrid.collections.slots} />
      )}
      {/* Every core at once, under the list (user 10-11); the head button
          went away because it did the same (user 10-12). */}
      {hasDetail && grid.slots.length > 0 && (
        <button
          type="button"
          className={styles.gridToggle}
          aria-expanded={expanded}
          aria-label={expanded ? "아크 그리드 코어 전체 접기" : "아크 그리드 코어 전체 펼치기"}
          onClick={() => setExpanded(!expanded)}
        >
          <ChevronDown size={18} aria-hidden="true" />
          <span aria-hidden="true">{expanded ? "접기" : "펼치기"}</span>
        </button>
      )}
    </Panel>
  );
}

function CardsPanel({ data }: { data: Character }) {
  const stagger = useStagger();
  const [folded, setFolded] = useState(true);
  const setsId = useId();
  const cards = data.loadout.cards;
  const summary = data.analysis.cards;
  const record = useCardRecord(data.characterName);
  return (
    <Panel
      title="카드"
      defer={cardsHeight({ count: cards?.items.length ?? 0, effects: (cards?.effects.length ?? 0) > 0, record })}
      meta={summary ? `각성 합 ${summary.knownAwakeningTotal}` : undefined}
    >
      {cards?.items.length ? (
        <>
          <ul className={styles.cardGrid}>
            {cards.items.map((card, i) => (
              <li key={i} {...stagger(i)}>
                <CardArt
                  src={card.icon}
                  name={text(card.name)}
                  grade={card.grade}
                  awakeCount={card.awakeCount}
                  awakeTotal={card.awakeTotal}
                />
              </li>
            ))}
          </ul>
          {/* The pictures always show; the set effects under them fold,
              with the ark grid's toggle (user 10-28). Folded by default
              (user 10-31), from the first paint, so nothing moves. */}
          {cards.effects.length > 0 && (
            <>
              <ul id={setsId} className={styles.setList} hidden={folded}>
                {cards.effects
                  .flatMap((set) => set.items)
                  .map((effect, i) => (
                    <li key={i}>
                      <strong>{text(effect.name)}</strong>
                      <span>
                        <SourceText value={effect.description} />
                      </span>
                    </li>
                  ))}
              </ul>
              <button
                type="button"
                className={styles.gridToggle}
                aria-expanded={!folded}
                aria-controls={setsId}
                aria-label={folded ? "카드 세트 효과 펼치기" : "카드 세트 효과 접기"}
                onClick={() => setFolded((value) => !value)}
              >
                <ChevronDown size={18} aria-hidden="true" />
                <span aria-hidden="true">{folded ? "펼치기" : "접기"}</span>
              </button>
            </>
          )}
        </>
      ) : (
        <Empty
          state={
            data.coverage.cards.collections.items ?? data.coverage.cards.state
          }
        />
      )}
      <CardCollection name={data.characterName} />
    </Panel>
  );
}

/**
 * The trees the data has: a point or a node. The screen follows the data, so on 2부 day (진화 · 도약 removed from the
 * official armory) only 깨달음 is drawn. With nothing known about any tree, all three are drawn as before ('—').
 */
function passiveByTree(data: Character) {
  const effects = data.loadout.arkPassive?.effects ?? [];
  const all = ARK_TREES.map((tree) => ({
    tree,
    point: data.loadout.arkPassive?.points.find((point) => point.name === tree),
    nodes: effects
      .map((effect) => ({
        effect,
        parsed: parsePassiveNode(effect.description),
      }))
      .filter(({ parsed }) => parsed.tree === tree),
  }));
  const known = all.filter((item) => item.point || item.nodes.length);
  return known.length ? known : all;
}

/** The grids' track count when fewer than three trees are drawn (none with all three: the 1부 HTML as before). */
const treeCount = (trees: readonly unknown[]) => (trees.length < ARK_TREES.length ? trees.length : undefined);

function ArkPassiveSummary({
  data,
  detailed = false,
  pointsOnly = false,
}: {
  data: Character;
  detailed?: boolean;
  /** The ark passive tab lists the nodes itself: points only (no repeat). */
  pointsOnly?: boolean;
}) {
  if (!data.loadout.arkPassive)
    return (
      <Panel title="아크 패시브" defer={arkPassiveHeight({ present: false, nodes: [] })}>
        <Empty state={data.coverage.arkPassive.state} />
      </Panel>
    );
  const trees = passiveByTree(data);
  return (
    <Panel
      title="아크 패시브"
      defer={arkPassiveHeight({ present: true, nodes: pointsOnly ? [] : trees.map(({ nodes }) => nodes.length) })}
      meta={
        detailed ? undefined : (
          <Link href="?tab=arkpassive" replace className="hit-44">
            자세히
          </Link>
        )
      }
    >
      <dl className={styles.points} data-trees={treeCount(trees)}>
        {trees.map(({ tree, point }) => (
          <div key={tree} data-tree={tree}>
            <dt>{tree}</dt>
            <dd>{point?.value ?? "—"}</dd>
            {/* The note in a <dd> of its own (a11y audit P3-4: a <dl> group holds only <dt> and <dd>). */}
            {detailed && point?.description && (
              <dd className={styles.pointNote}>
                <small>{point.description}</small>
              </dd>
            )}
          </div>
        ))}
      </dl>
      {!pointsOnly && trees.map(({ tree, nodes }) =>
        nodes.length ? (
          <div key={tree} className={styles.tree}>
            <h3>{tree}</h3>
            <ul>
              {nodes.map(({ effect, parsed }, i) => (
                <li key={i}>
                  <DetailTooltip
                    name={parsed.node ?? tree}
                    card={
                      <PassiveNodeCard
                        name={parsed.node ?? tree}
                        tree={tree}
                        level={parsed.level}
                        icon={effect.icon}
                        text={sourcePlainText(effect.effect ?? effect.description) || null}
                      />
                    }
                  >
                    <GameIcon src={effect.icon} size={28} />
                  </DetailTooltip>
                  <span className={styles.nodeName}>{parsed.node}</span>
                  <small>T{parsed.tier}</small>
                  <b>Lv.{parsed.level}</b>
                </li>
              ))}
            </ul>
          </div>
        ) : null,
      )}
    </Panel>
  );
}

function StatsPanel({ data }: { data: Character }) {
  const combat = COMBAT_STATS.map(
    (type) => [type, statNumber(data.stats, type)] as const,
  ).filter(([, value]) => value != null && value > 0);
  const total = COMBAT_STATS.reduce(
    (sum, type) => sum + (statNumber(data.stats, type) ?? 0),
    0,
  );
  const attack = data.stats.find((stat) => stat.type === "공격력");
  const health = data.stats.find((stat) => stat.type === "최대 생명력");
  if (!data.stats.length)
    return (
      <Panel title="특성" defer={statsHeight({ cells: 0, detail: false })}>
        <p className={styles.muted}>능력치가 제공되지 않았어요.</p>
      </Panel>
    );
  return (
    <Panel
      title="특성"
      defer={statsHeight({
        // The two highest combat stats, 특성합, 공격력 and 최대 생명력 when known.
        cells: Math.min(combat.length, 2) + 1 + (attack ? 1 : 0) + (health ? 1 : 0),
        detail: data.stats.some((stat) => stat.tooltip.length),
      })}
    >
      <dl className={styles.statGrid}>
        {combat
          .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
          .slice(0, 2)
          .map(([type, value]) => (
            <div key={type}>
              <dt>{type}</dt>
              <dd>{number(value)}</dd>
            </div>
          ))}
        <div>
          <dt>특성합</dt>
          <dd>{number(total)}</dd>
        </div>
        {attack && (
          <div>
            <dt>공격력</dt>
            <dd>{numeric(attack.value)}</dd>
          </div>
        )}
        {health && (
          <div>
            <dt>최대 생명력</dt>
            <dd>{numeric(health.value)}</dd>
          </div>
        )}
      </dl>
      {/* 특성 자세히 (§14.1 ④): the cards with the official lines, in a sheet. */}
      {data.stats.some((stat) => stat.tooltip.length) && (
        <div className={styles.statDetail}>
          <StatSheet stats={data.stats} total={total} />
        </div>
      )}
    </Panel>
  );
}

/** The official engraving markers' sprite, the same file as .engraveMark in detail.module.css. */
const ENGRAVE_SPRITE = "https://cdn-lostark.game.onstove.com/2018/obt/assets/images/pc/profile/img_engrave_icon.png";

function EngravingsPanel({ data }: { data: Character }) {
  const stagger = useStagger();
  // When the markers cannot load, their words show instead (PM-프론트 #1244 P3):
  // otherwise a sighted reader saw only "×4" with no "유물".
  const marks = useImageState(ENGRAVE_SPRITE) !== "failed";
  const effects = sortEngravings(data.loadout.engravings?.arkPassiveEffects ?? []);
  const book = engravingBookString(effects);
  const bonus = stoneBonus(groupEquipment(data.loadout.equipment).stone);
  return (
    <Panel
      title="각인"
      defer={engravingsHeight({ head: !!(book || data.loadout.arkPassive?.enabled), count: effects.length, bonus: !!bonus })}
    >
      {/* The book code on the left, the ark passive state on the right (user 11-01). */}
      {(book || data.loadout.arkPassive?.enabled) && (
        <p className={styles.engravingHead}>
          {book && (
            <b>
              <span className={styles.srOnly}>각인 조합 </span>
              {book}
            </b>
          )}
          {data.loadout.arkPassive?.enabled && <span>아크 패시브 활성화</span>}
        </p>
      )}
      {effects.length ? (
        <ul className={styles.engravings}>
          {effects.map((effect, i) => (
            <li key={i} {...stagger(i)}>
              <div className={styles.engravingName}>
                {/* The engraving's own icon (user 11-08, the user's game files;
                    a fixed box even without one) in a ring of its grade's
                    colour, in place of the separate mark (user 11-08). The
                    grade itself is read out on the right ('유물 ×4'), so the
                    colour is never the only cue. */}
                <EngravingIcon name={effect.name} size={28} grade={gradeKey(effect.grade)} className={styles.engravingIcon} />
                {effect.description ? (
                  <DetailTooltip name={effect.name ?? "각인"} card={<EngravingCard description={effect.description} />} hit="44">
                    <strong>{text(effect.name)}</strong>
                  </DetailTooltip>
                ) : (
                  <strong>{text(effect.name)}</strong>
                )}
              </div>
              {/* The official armory's markers (user 11-01): red for the relic
                  book count, blue for the stone level; the words stay for
                  screen readers. Another grade keeps its name as text. */}
              {/* Drawn once whole (A7 character sweep 2): right-aligned, so each part that came later ('유물',
                  '×4') pushed the ones drawn to the left. */}
              <span className={styles.engravingCount} data-fp-whole="">
                <span>
                  {effect.grade === "유물" && marks ? (
                    <>
                      <i className={styles.engraveMark} data-kind="relic" aria-hidden="true" />
                      <span className={styles.srOnly}>유물 </span>
                    </>
                  ) : (
                    `${text(effect.grade)} `
                  )}
                  ×{number(effect.level)}
                </span>
                {effect.abilityStoneLevel != null && effect.abilityStoneLevel > 0 && (
                  <span>
                    {marks ? (
                      <>
                        <i className={styles.engraveMark} data-kind="stone" aria-hidden="true" />
                        <span className={styles.srOnly}>스톤 </span>
                      </>
                    ) : (
                      "스톤 "
                    )}
                    Lv.{effect.abilityStoneLevel}
                  </span>
                )}
                <FpEnd />
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <Empty
          state={
            data.coverage.engravings.collections.arkPassiveEffects ??
            data.coverage.engravings.state
          }
        />
      )}
      {bonus && (
        <p className={styles.stoneBonus}>
          세공 레벨 보너스 활성화 <b>({bonus})</b>
        </p>
      )}
    </Panel>
  );
}

const ATTACK_LABEL: Record<string, string> = { BACK_ATTACK: "백 어택", HEAD_ATTACK: "헤드 어택" };

type SkillGem = ReturnType<typeof skillGems>[number];

const seconds = (value: number) => `${value.toLocaleString("ko-KR", { maximumFractionDigits: 2 })}초`;

/**
 * 보석 반영 쿨타임 (backend #378, checklist K20): the official cooldown and
 * the equipped gems' reduction only, nothing else (engravings, swiftness are
 * not in it), so the basis sentence rides along as the term's tooltip.
 */
function SkillCooldown({ cooldown }: { cooldown: NonNullable<Skill["cooldown"]> }) {
  const reduced = cooldown.gemCooldownReductionPct > 0;
  return (
    <p className={styles.skillCooldown}>
      <Tooltip>
        <TooltipTrigger className={styles.braceletEffTerm} aria-label={`쿨타임: ${cooldown.basis}`}>
          쿨타임
        </TooltipTrigger>
        <TooltipContent>{cooldown.basis}</TooltipContent>
      </Tooltip>
      {reduced ? (
        <>
          {/* Read as '24초에서 19.2초로' (a11y audit P3-8): the arrow is unseen by screen readers, words stand in. */}
          <span className={styles.skillCooldownFrom}>
            {seconds(cooldown.cooldownSec)}
            <span className="sr-only">{"에서 "}</span>
          </span>
          <span aria-hidden="true">→</span>
          <b>
            {seconds(cooldown.cooldownWithGemsSec)}
            <span className="sr-only">{"로 "}</span>
          </b>
          <small>보석 {cooldown.gemCooldownReductionPct.toLocaleString("ko-KR", { maximumFractionDigits: 2 })}% 감소</small>
        </>
      ) : (
        <b>{seconds(cooldown.cooldownSec)}</b>
      )}
    </p>
  );
}

function SkillCard({
  skill,
  compact,
  rune,
  gems = [],
  className,
  gemLinesOf,
  lines,
  levelOf,
}: {
  skill: Skill;
  compact?: boolean;
  rune?: string[];
  /** Gems on this skill (full view): chips that open the gem card. */
  gems?: SkillGem[];
  className?: string;
  gemLinesOf?: (slot: number | null) => string[];
  /** Official tooltip lines (backend #300): the card's lines and the stagger chip. */
  lines?: SkillLines;
  /** Tripod level from the official armory page (backend flag on), else null. */
  levelOf?: (tier: number | null, slot: number | null) => number | null;
}) {
  const stagger = staggerOf(lines?.infoLines);
  const breakLine = skillBreakLine(skill);
  // The cooldown line already says "보석 n% 감소": the cooldown gem's own
  // effect row would say it again (PM-프론트 #650 P2), so it stays in the gem
  // chip's card only. Damage rows and rows without the line stay.
  const cooled = !compact && skill.cooldown != null && skill.cooldown.gemCooldownReductionPct > 0;
  const gemEffects = cooled ? skill.gemEffects.filter((effect) => effect.kind !== "COOLDOWN") : skill.gemEffects;
  // Full view: chips (type, attack direction, counter,
  // part break, gems); compact keeps the one-line summary. The stagger chip
  // comes from the official tooltip lines, which can land after the card is
  // painted: it goes last so its arrival moves no other chip (A6).
  const chips = compact
    ? []
    : [
        skill.type,
        awakeningLabel(skill.skillType),
        skill.attackType ? ATTACK_LABEL[skill.attackType] : null,
        skill.counter ? "카운터" : null,
        skill.partBreakLevel != null ? `파괴 ${skill.partBreakLevel}` : null,
        stagger ? `무력 ${stagger}` : null,
      ].filter((chip): chip is string => chip != null);
  return (
    <li className={styles.skill}>
      <div className={styles.skillHead}>
        <DetailTooltip name={skill.name ?? "스킬"} card={<SkillDetailCard skill={skill} lines={lines} />}>
          {/* The icon is the trigger's only content: a skill without one keeps the empty tile (no 0×0 stop). */}
          <GameIcon src={skill.icon} size={36} keep />
        </DetailTooltip>
        <div className={styles.itemText}>
          <strong>{text(skill.name)}</strong>
          <small>
            {level(skill.level)}
            {skill.rune && ` · ${text(skill.rune.name)}`}
            {/* 부위 파괴 · 카운터: on the same line on wide screens, a line of its own on phones (#2466). */}
            {compact && breakLine && (
              <span className={styles.skillBreak}>
                <span className={styles.skillBreakDot}> · </span>
                {breakLine}
              </span>
            )}
          </small>
        </div>
        {gems.length > 0 && (
          <span className={styles.skillGems} aria-label="보석">
            {gems.map(({ gem, effect, label, cooldown }) => (
              <span key={`gem-${gem.slot}`} data-gem={cooldown ? "cooldown" : "damage"}>
                <DetailTooltip
                  name={gem.name ?? "보석"}
                  card={
                    <GemCard gem={gem} skill={effect} className={className ?? ""} lines={gemLinesOf?.(gem.slot) ?? []} />
                  }
                >
                  <span>{label}</span>
                </DetailTooltip>
              </span>
            ))}
          </span>
        )}
        {skill.rune && (
          <DetailTooltip name={skill.rune.name ?? "스킬 룬"} card={<RuneCard rune={skill.rune} lines={rune} />}>
            <GameIcon src={skill.rune.icon} grade={skill.rune.grade} size={24} />
          </DetailTooltip>
        )}
      </div>
      {!compact && skill.cooldown && <SkillCooldown cooldown={skill.cooldown} />}
      {chips.length > 0 && (
        <ul className={styles.skillChips} aria-label="스킬 정보">
          {chips.map((chip) => (
            <li key={chip}>{chip}</li>
          ))}
        </ul>
      )}
      {skill.tripods.length > 0 && (
        <ul className={styles.tripods}>
          {skill.tripods.map((tripod, i) => {
            const tripodLv = compact ? null : levelOf?.(tripod.tier, tripod.slot) ?? null;
            const icon = (
              <span className={styles.tripodIcon}>
                <GameIcon src={tripod.icon} size={20} />
                {tripodLv != null && <b aria-hidden="true">{tripodLv}</b>}
              </span>
            );
            if (compact) return <li key={i}>{icon}</li>;
            const place = tripodPlace(tripod);
            const name = tripod.name ?? "트라이포드";
            // Which of the tier's 1·2·3 was picked: the number itself (user
            // 11-01; it was three dots); the card says it in words with the effect.
            // The button's label replaces its text for screen readers, so the
            // level and the place go into it too.
            const label = [name + (tripodLv != null ? ` 레벨 ${tripodLv}` : ""), place].filter(Boolean).join(", ");
            return (
              <li key={i}>
                <DetailTooltip name={name} label={label} card={<TripodCard tripod={tripod} />} hit="tight">
                  <span className={styles.tripodRow}>
                    {icon}
                    <span>
                      {text(tripod.name)}
                      {tripodLv != null && <span className={styles.srOnly}> 레벨 {tripodLv}</span>}
                    </span>
                    {tripod.slot != null && tripod.slot >= 1 && tripod.slot <= 3 && (
                      <span className={styles.tripodSlot} aria-hidden="true">
                        {tripod.slot}
                      </span>
                    )}
                  </span>
                </DetailTooltip>
              </li>
            );
          })}
        </ul>
      )}
      {!compact && gemEffects.length > 0 && (
        <ul className={styles.gemEffects}>
          {gemEffects.map((effect, i) => (
            <li key={i} data-kind={effect.kind ?? undefined}>
              {effect.text}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

const GEM_FILTERS = [
  { id: "all", label: "전체" },
  { id: "both", label: "둘 다" },
  { id: "damage", label: "겁화만" },
  { id: "cooldown", label: "작열만" },
  { id: "none", label: "미장착" },
] as const;
type GemFilter = (typeof GEM_FILTERS)[number]["id"];

function SkillOverview({
  data,
  full = false,
  armory,
}: {
  data: Character;
  full?: boolean;
  /** Official armory page details (skill tab, backend flag on). */
  armory?: ArmoryPage;
}) {
  const [showAll, setShowAll] = useState(false);
  const [gemFilter, setGemFilter] = useState<GemFilter>("all");
  // The skill rows keep their tallest height: a narrower gem filter does not
  // pull up what is under them (stacked, the side panels too) (A7).
  const [listRef, listHeight] = useTallest();
  const listId = useId();
  const otherId = useId();
  const skills = data.loadout.skills;
  const extra = useItemTooltips(data.characterName);
  if (skills === undefined)
    return (
      <Panel title="스킬" wide defer={skillsHeight(undefined)}>
        <p className={styles.muted}>
          스킬 정보는 최신 조회 서버에서 제공돼요. 다시 갱신하면 표시될 수
          있어요.
        </p>
      </Panel>
    );
  const summary = skillSummary(skills);
  // Full view: highest skill level first, as the reference lists them.
  const shown = full && showAll ? skills : summary.active;
  const sorted = full ? [...shown].sort((a, b) => (b.level ?? 0) - (a.level ?? 0)) : shown;
  const gemsOf = (skill: Skill) => skillGems(data.loadout.gems, skill.name);
  // Gems on skills no row shows (identity and the like), listed under the
  // skills whatever the filter (L34). Against every skill, not only the
  // ones in use, so a gem on an unused listed skill stays on its row.
  const others = full ? otherSkillGems(data.loadout.gems, skills.map((skill) => skill.name)) : [];
  // One group per skill, so the groups never overlap (PM #507 P1): both kinds,
  // damage only, cooldown only, none. The 요약 panel counts every equipped gem instead.
  const groupOf = (skill: Skill): GemFilter => {
    const chips = gemsOf(skill);
    const damage = chips.some((gem) => !gem.cooldown);
    const cooldown = chips.some((gem) => gem.cooldown);
    return damage && cooldown ? "both" : damage ? "damage" : cooldown ? "cooldown" : "none";
  };
  const groupCount = (id: GemFilter) => (id === "all" ? sorted.length : sorted.filter((skill) => groupOf(skill) === id).length);
  const list = !full || gemFilter === "all" ? sorted : sorted.filter((skill) => groupOf(skill) === gemFilter);
  return (
    <Panel
      title="스킬"
      wide
      defer={skillsHeight(list.map((skill) => ({ tripods: skill.tripods.length > 0, breakLine: skillBreakLine(skill) != null })))}
      metaLine="phones"
      meta={
        <>
          {data.skillPoints &&
            `SP ${data.skillPoints.used}/${data.skillPoints.total}`}
          {summary.partBreakLevel != null &&
            ` · 부위 파괴 Lv.${summary.partBreakLevel} ×${summary.partBreakCount}`}
          {` · 카운터 ${summary.counterCount}개`}
          {!full && (
            <>
              {" · "}
              <Link href="?tab=skills" replace className="hit-44">
                자세히
              </Link>
            </>
          )}
        </>
      }
    >
      {full && (
        <div className={styles.gemFilterRow}>
          <div className={styles.filterRow} role="group" aria-label="보석으로 거르기">
            {GEM_FILTERS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={gemFilter === item.id}
                onClick={() => setGemFilter(item.id)}
              >
                {item.label} {groupCount(item.id)}
              </button>
            ))}
          </div>
        </div>
      )}
      <div ref={listRef} className={styles.heldList} style={listHeight ? { minHeight: listHeight } : undefined}>
        {list.length ? (
          <ul id={listId} className={styles.skillGrid} data-compact={!full || undefined}>
            {list.map((skill, i) => (
              <SkillCard
                key={`${skill.name}-${i}`}
                skill={skill}
                compact={!full}
                rune={runeLines(extra, skill.name)}
                gems={full ? gemsOf(skill) : undefined}
                className={data.className}
                gemLinesOf={(slot) => gemLines(extra, slot)}
                lines={skillLines(extra, skill.name)}
                levelOf={armory ? (tier, slot) => tripodLevel(armory, skill.name, tier, slot) : undefined}
              />
            ))}
          </ul>
        ) : (
          <Empty state={data.coverage.skills} />
        )}
      </div>
      {others.length > 0 && (
        <div className={styles.otherGems}>
          <h3 id={otherId}>그 외 장착 보석</h3>
          <ul aria-labelledby={otherId}>
            {others.map(({ gem, effect, label, cooldown }) => (
              <li key={`other-${gem.slot}`}>
                <span className={styles.skillGems}>
                  <span data-gem={cooldown ? "cooldown" : "damage"}>
                    <DetailTooltip
                      name={gem.name ?? "보석"}
                      card={
                        <GemCard gem={gem} skill={effect} className={data.className ?? ""} lines={gemLines(extra, gem.slot)} />
                      }
                    >
                      <span>{label}</span>
                    </DetailTooltip>
                  </span>
                </span>
                <span>{text(effect.name)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {full && skills.length > summary.active.length && (
        <button
          type="button"
          className={styles.textButton}
          aria-expanded={showAll}
          aria-controls={listId}
          onClick={() => setShowAll((value) => !value)}
        >
          {showAll
            ? "사용 중인 스킬만 보기"
            : `전체 ${skills.length}개 스킬 보기`}
        </button>
      )}
    </Panel>
  );
}

/* Tabs ---------------------------------------------------------------------- */

/**
 * The 전투 tab draws its panels under the first screen late on phones (one column): every panel but 장비, which
 * reaches into the first screen. Laying them all out at once was most of the long task that painted the page
 * (#2435). Each gives its height from this character's data (lib/character/defer-estimates, #2439).
 */
export function CombatTab({ data }: { data: Character }) {
  return (
    <DeferredPanels.Provider value>
      <div className={styles.layout}>
        <div className={styles.columns}>
          <div className={styles.stack}>
            <EquipmentPanel data={data} />
            <GemsPanel data={data} />
            <ArkGridPanel data={data} />
            <CardsPanel data={data} />
          </div>
          {/* 순위 → 특성 → 각인 → 아크 패시브 → 조회수 (v0.3.2): the rank stays
              on top where it has always been (user 10-25), then the official
              order. The rank block holds its height while it loads, so nothing
              under it moves. */}
          <aside className={styles.stack} aria-label="요약">
            <RankPanel name={data.characterName} />
            <StatsPanel data={data} />
            <EngravingsPanel data={data} />
            <ArkPassiveSummary data={data} />
            <ViewsPanel name={data.characterName} />
          </aside>
        </div>
        <SkillOverview data={data} />
      </div>
    </DeferredPanels.Provider>
  );
}

export function SkillsTab({ data }: { data: Character }) {
  const skills = data.loadout.skills ?? [];
  const summary = skillSummary(skills);
  const extra = useItemTooltips(data.characterName);
  const armory = useArmoryPage(data.characterName);
  const counters = summary.active.filter((skill) => skill.counter === true);
  // Read from the item tooltips, which arrive after the page wakes: until then (or if they fail) the count is not
  // known, not 0 (v0.3.18 pre-QA walk: '무력화 0개' was shown, then the real count).
  // An older tooltip cache has the skills with their info lines empty (contract: '이전 캐시면 빈 목록'): counting those as
  // no 무력화 read low, so the count is not known then either (#2111 P3). A skill missing from the cache altogether (an
  // older cache without it) is not known either, never 'no 무력화' (#2131 review P3).
  const infos = extra ? summary.active.map((skill) => skillLines(extra, skill.name)?.infoLines) : null;
  const staggers =
    infos && !infos.some((lines) => lines == null || lines.length === 0) ? infos.filter((lines) => staggerOf(lines)).length : null;
  // Every equipped gem, the same numbers as the 전투 tab's 보석 line (the
  // backend's analysis, else counted here) — gems on skills outside the list
  // included.
  const gemTotals = gemCounts(data.loadout.gems);
  const gemsHere = (data.loadout.gems?.items ?? []).length > 0;
  const damageGems = data.analysis.gems?.damageEffectCount ?? gemTotals.damage;
  const cooldownGems = data.analysis.gems?.cooldownEffectCount ?? gemTotals.cooldown;
  const points = data.skillPoints;
  const left = points?.used != null && points.total != null ? points.total - points.used : null;
  // The two highest combat stats ("특화 1816 · 치명 576"), the engravings by
  // first letter, and the class engraving (ark passive title).
  const topStats = COMBAT_STATS.map((type) => ({ type, value: statNumber(data.stats, type) }))
    .filter((stat): stat is { type: string; value: number } => stat.value != null)
    .sort((a, b) => b.value - a.value)
    .slice(0, 2);
  const engravings = data.loadout.engravings?.arkPassiveEffects ?? [];
  const short = engravings.map((engraving) => (engraving.name ?? "").slice(0, 1)).join("");
  const classEngraving = data.loadout.arkPassive?.title;
  const ratio = points?.used != null && points.total ? Math.min(1, points.used / points.total) : 0;
  // Two pieces on the ring: used (blue) and left (amber), with small gaps.
  // The left piece never shrinks below 4% so 478/483 still shows it (user 10-11).
  const gap = 0.02;
  const leftShare = ratio >= 1 ? 0 : Math.max(1 - ratio, 0.04);
  const usedShare = ratio <= 0 ? 0 : leftShare ? 1 - leftShare - gap * 2 : 1;
  return (
    <div className={styles.layout}>
      <div className={styles.skillHeadRow}>
        <Panel title="정보" meta={armory?.skillCode ? <SkillCodeCopy code={armory.skillCode} /> : undefined}>
          <dl className={styles.skillInfo}>
            {topStats.length > 0 && (
              <div>
                <dt>특성</dt>
                <dd>{topStats.map((stat) => `${stat.type} ${number(stat.value)}`).join(" · ")}</dd>
              </div>
            )}
            {short && (
              <div>
                <dt>각인</dt>
                <dd title={engravings.map((engraving) => engraving.name).join(", ")}>
                  {short}
                  <span className={styles.srOnly}> ({engravings.map((engraving) => engraving.name).join(", ")})</span>
                </dd>
              </div>
            )}
            {classEngraving && (
              <div>
                <dt>직업 각인</dt>
                <dd>{classEngraving}</dd>
              </div>
            )}
          </dl>
        </Panel>
        <Panel title="스킬 포인트">
          {points?.used != null && points.total != null ? (
            <div className={styles.spRing}>
              <svg viewBox="0 0 64 64" role="img" aria-label={`스킬 포인트 ${points.used} / ${points.total}`}>
                {usedShare > 0 && (
                  <circle
                    cx="32"
                    cy="32"
                    r="27"
                    className={styles.spFill}
                    pathLength={1}
                    strokeDasharray={`${usedShare} 1`}
                  />
                )}
                {leftShare > 0 && (
                  <circle
                    cx="32"
                    cy="32"
                    r="27"
                    className={styles.spLeft}
                    pathLength={1}
                    strokeDasharray={`${leftShare} 1`}
                    strokeDashoffset={-(usedShare + (usedShare > 0 ? gap : 0))}
                  />
                )}
              </svg>
              {/* Drawn once whole: centred by the ring, so each line that came later moved the ones drawn. */}
              <p data-fp-whole="">
                <b>{number(points.used)}</b> / {number(points.total)}
                <small>남은 포인트 {number(left)}</small>
                <FpEnd />
              </p>
            </div>
          ) : (
            <p className={styles.muted}>스킬 포인트 정보가 없어요.</p>
          )}
        </Panel>
        <Panel title="요약">
          <dl className={styles.skillCounts}>
            {/* The three counts in one left-aligned column of held slots: '—' becoming '12개' moves neither the box nor
                its text, and the three line up. */}
            <div>
              <dt>카운터</dt>
              <dd className={styles.countSlot}>{`${counters.length}개`}</dd>
            </div>
            <div>
              <dt>무력화</dt>
              <dd className={styles.countSlot}>
                {staggers == null ? (
                  <>
                    <span aria-hidden="true">—</span>
                    <span className="sr-only">알 수 없음</span>
                  </>
                ) : (
                  `${staggers}개`
                )}
              </dd>
            </div>
            <div>
              <dt>부위 파괴</dt>
              <dd className={styles.countSlot}>{`${summary.partBreakCount}개`}</dd>
            </div>
            <div>
              <dt>보석</dt>
              <dd>
                {gemsHere
                  ? `겁화 ${damageGems} · 작열 ${cooldownGems} · 미장착 ${gemTotals.empty}`
                  : `미장착 ${gemTotals.empty}`}
              </dd>
            </div>
          </dl>
        </Panel>
      </div>
      <div className={styles.columns}>
        <SkillOverview data={data} full armory={armory} />
        <aside className={styles.stack} aria-label="스킬 요약">
          <Panel title="카운터 스킬" meta={`${counters.length}개`}>
            {counters.length ? (
              <ul className={styles.counterList}>
                {counters.map((skill, i) => (
                  <li key={`${skill.name}-${i}`}>
                    <GameIcon src={skill.icon} size={24} />
                    <span>{text(skill.name)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={styles.muted}>사용 중인 카운터 스킬이 없어요.</p>
            )}
          </Panel>
          <Panel title="스킬 효과">
            <dl className={styles.statGrid}>
              <div>
                <dt>부위 파괴</dt>
                <dd>
                  {summary.partBreakLevel != null
                    ? `합계 Lv.${summary.partBreakLevel} × ${summary.partBreakCount}`
                    : "-"}
                </dd>
              </div>
            </dl>
          </Panel>
        </aside>
      </div>
    </div>
  );
}

/**
 * Copies the skill code (official armory page, backend flag on) for pasting
 * in the game's skill code window; says so for a moment, also to screen readers.
 */
function SkillCodeCopy({ code }: { code: string }) {
  const [status, setStatus] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setStatus("스킬 코드를 복사했어요.");
    } catch {
      setStatus("복사하지 못했어요. 다시 눌러 주세요.");
    }
    window.setTimeout(() => setStatus(""), 2_000);
  }
  return (
    <div className={styles.skillCode}>
      <button type="button" className={styles.textButton} onClick={copy}>
        스킬 코드 복사
      </button>
      <span role="status" className={styles.muted}>
        {status}
      </span>
    </div>
  );
}

/**
 * Ark passive as the reference lays it out: one tree at a time picked by its
 * points (진화 140 · 깨달음 101 · 도약 70), its rank and level total and the
 * active nodes row by tier; then every tree's active effects side by side.
 * Inactive nodes (the full grid) need each class's whole tree from the
 * backend and come later.
 */
export function ArkPassiveTab({ data }: { data: Character }) {
  const trees = passiveByTree(data);
  const [picked, setPicked] = useState<string | null>(null);
  const tree = picked ?? trees.find((item) => item.nodes.length)?.tree ?? trees[0].tree;
  const current = trees.find((item) => item.tree === tree) ?? trees[0];
  const tiers = [...new Set(current.nodes.map(({ parsed }) => parsed.tier ?? 0))].sort((a, b) => a - b);
  const card = (tree: string, { effect, parsed }: (typeof current.nodes)[number]) => (
    <PassiveNodeCard
      name={parsed.node ?? tree}
      tree={tree}
      level={parsed.level}
      icon={effect.icon}
      text={sourcePlainText(effect.effect ?? effect.description) || null}
    />
  );
  return (
    <div className={styles.layout}>
      <div className={styles.columns}>
        <div className={styles.stack}>
          <PillTabs
            aria-label="아크 패시브 트리"
            listClassName={styles.rosterViews}
            value={tree}
            onValueChange={(next) => setPicked(next as string)}
            panels={
              <PillTabsPanel value={tree}>
                <Panel
                  // Drawn anew per tree: the head text changes in place otherwise
                  // and counts as moving (A7).
                  key={tree}
                  title={`${tree} 노드`}
                  meta={[current.point?.description, `활성 ${current.nodes.length}개`].filter(Boolean).join(" · ")}
                >
                  {current.nodes.length ? (
                    tiers.map((tier) => (
                      <section key={tier} className={styles.passiveTier} aria-label={`${tier}티어`}>
                        <h3>{tier ? `${tier}티어` : "기타"}</h3>
                        <ul className={styles.passiveDetail}>
                          {current.nodes
                            .filter(({ parsed }) => (parsed.tier ?? 0) === tier)
                            .map((node, i) => (
                              <li key={i}>
                                <DetailTooltip name={node.parsed.node ?? tree} card={card(tree, node)}>
                                  <GameIcon src={node.effect.icon} size={36} />
                                </DetailTooltip>
                                <div className={styles.itemText}>
                                  <strong>
                                    {node.parsed.node} <small>Lv.{node.parsed.level}</small>
                                  </strong>
                                  <p>
                                    <SourceText value={node.effect.effect ?? node.effect.description} />
                                  </p>
                                </div>
                              </li>
                            ))}
                        </ul>
                      </section>
                    ))
                  ) : (
                    <p className={styles.muted}>이 트리에서 확인된 노드가 없어요.</p>
                  )}
                </Panel>
              </PillTabsPanel>
            }
          >
            {trees.map((item) => (
              <PillTab key={item.tree} value={item.tree}>
                {item.tree} {number(item.point?.value)}
              </PillTab>
            ))}
          </PillTabs>
          <Panel title="활성 효과" wide>
            <div className={styles.passiveColumns} data-trees={treeCount(trees)}>
              {trees.map((item) => (
                <section key={item.tree} aria-label={`${item.tree} 활성 효과`}>
                  <h3>{item.tree}</h3>
                  <p className={styles.passiveColumnMeta}>
                    {[item.point?.value != null ? `${number(item.point.value)}P` : null, item.point?.description]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {item.nodes.length ? (
                    <ul className={styles.passiveSummaryList}>
                      {item.nodes.map((node, i) => (
                        <li key={i}>
                          <DetailTooltip name={node.parsed.node ?? item.tree} card={card(item.tree, node)} hit="44">
                            <GameIcon src={node.effect.icon} size={24} />
                          </DetailTooltip>
                          <span>{node.parsed.node}</span>
                          {node.parsed.tier != null && <b>T{node.parsed.tier}</b>}
                          <small>Lv.{node.parsed.level}</small>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className={styles.muted}>활성 노드가 없어요.</p>
                  )}
                </section>
              ))}
            </div>
          </Panel>
        </div>
        <aside className={styles.stack}>
          <ArkPassiveSummary data={data} detailed pointsOnly />
          <EngravingsPanel data={data} />
        </aside>
      </div>
    </div>
  );
}

type Sibling = NonNullable<Character["siblings"]>[number];

/**
 * The roster's characters by server (checklist L17·L18): sort (item level,
 * character level, name), a compact view, hiding names for screenshots, and
 * the six-man average with the 1,680+ count. Server panels keep the item
 * level order so switching the sort only reorders inside each server.
 */
function SiblingList({
  siblings,
  current,
  caption,
}: {
  siblings: Sibling[];
  current: string;
  /** When the roster was read, right under the lists. */
  caption?: ReactNode;
}) {
  // Combat power records (L19), records only: no official call until the
  // button. Sorted by combat power by default; until they arrive (or if they
  // fail) that is the item level order, and rows keep their place (key by
  // position), so the answer only changes the text in them (A6).
  const power = useQuery({
    queryKey: rosterPowerKey(current),
    queryFn: ({ signal }) => fetchRosterPower(current, signal),
    retry: 1,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const records = useMemo(
    () => (power.data ? powerByName(power.data.data) : new Map<string, PowerRecord>()),
    [power.data],
  );
  const refreshing = useRosterPowerRefreshing(current);
  const now = useClock(MINUTE);
  const [sort, setSort] = useState<RosterSort>("combatPower");
  const [compact, setCompact] = useState(false);
  const [masked, setMasked] = useState(false);
  const ids = { compact: useId(), masked: useId() };
  const sorted = sortSiblings(siblings, sort, records);
  const servers = [...new Set(sortSiblings(siblings, "itemLevel").map((sibling) => sibling.serverName))];
  const summary = rosterSummary(siblings);
  const stats = rosterStats(siblings);
  const bands = levelBands(siblings);
  const mix = classMix(siblings);
  const roles = roleMix(siblings);
  const shown = (name: string) => (masked ? maskName(name) : name);
  return (
    <>
      <div className={styles.rosterTools}>
        {/* Up to 400px the pills fill the row with one-word names (four sorts
            in the system font are wider than a 360 screen); the full name
            stays the accessible name. Wider, the full names decide in CSS when
            the row stacks against the toolbar's width, as the old measurement
            did (labels); up to 400px it stays one row of short names. */}
        <SegmentedControl
          aria-label="원정대 정렬"
          value={sort}
          onValueChange={(value) => setSort(value as RosterSort)}
          labels={ROSTER_SORTS.map((item) => item.label)}
          // The toolbar (a full-width flex row) is the container, so the switches
          // keep sharing the row with the sort (a frame would take the whole line).
          frame={false}
          className="max-[400px]:w-full! max-[400px]:grid-flow-col! max-[400px]:auto-cols-fr! max-[400px]:rounded-full! max-[400px]:gap-1!"
        >
          {ROSTER_SORTS.map((item) => (
            <SegmentedItem key={item.id} value={item.id} aria-label={item.label} className="max-[400px]:px-2">
              <span className="max-[400px]:hidden">{item.label}</span>
              <span className="hidden max-[400px]:inline">{item.short}</span>
            </SegmentedItem>
          ))}
        </SegmentedControl>
        <span className={styles.rosterSwitch}>
          <Switch id={ids.compact} checked={compact} onCheckedChange={setCompact} />
          <label htmlFor={ids.compact}>축약</label>
        </span>
        <span className={styles.rosterSwitch}>
          <Switch id={ids.masked} checked={masked} onCheckedChange={setMasked} />
          <label htmlFor={ids.masked}>닉네임 가리기</label>
        </span>
      </div>
      {/* The characters first (v0.3.2 feedback): the summaries, combat power,
          make-up and weekly gold follow under the lists. */}
      {servers.map((server) => (
        <Panel
          key={server}
          title={server}
          meta={`${sorted.filter((s) => s.serverName === server).length}명`}
          wide
          dense
        >
          <ul
            // Drawn anew when records arrive (or a read ends): rows rewritten
            // in place count as moving when their text starts elsewhere,
            // new rows do not (A6·A7).
            key={power.dataUpdatedAt}
            className={styles.siblingGrid}
            data-compact={compact || undefined}
            data-stale={refreshing || undefined}
            aria-busy={refreshing || undefined}
          >
            {sorted
              .filter((sibling) => sibling.serverName === server)
              .map((sibling, i) => {
                const isCurrent = sibling.characterName === current;
                const linkable =
                  !isCurrent && !characterNameError(sibling.characterName);
                const body = (
                  <>
                    <strong>{shown(sibling.characterName)}</strong>
                    <small>
                      {sibling.className} · Lv.{number(sibling.characterLevel)}
                    </small>
                    <b>{number(sibling.itemLevel)}</b>
                    <PowerLine
                      record={records.get(sibling.characterName)}
                      ready={power.isSuccess}
                      now={now}
                    />
                  </>
                );
                return (
                  // Drawn once whole (A7 character sweep 2): the level sits at the row's end, so the arrow that
                  // came after it pushed it left (16 px at 768).
                  <li
                    key={`${sibling.characterName}-${i}`}
                    data-current={isCurrent || undefined}
                    data-fp-whole=""
                  >
                    {linkable ? (
                      <Link
                        prefetch={false}
                        href={`/character/${encodeURIComponent(normalizeCharacterName(sibling.characterName))}`}
                      >
                        {body}
                        <ArrowRight size={16} aria-hidden="true" />
                      </Link>
                    ) : (
                      <div>{body}</div>
                    )}
                    <FpEnd />
                  </li>
                );
              })}
          </ul>
        </Panel>
      ))}
      {caption}
      {summary.sixAverage != null && (
        <p className={styles.rosterSummary}>
          식스맨 평균 <b>{number(summary.sixAverage)}</b>
          {/* The ranking's rule (api #530); the server named when the roster spans several. */}
          <small>{` (${servers.length > 1 ? `${summary.sixServer} ` : ""}${sixBasis(summary.sixCount, "평균")})`}</small>
          {" · "}
          {number(ROSTER_TOTAL_MIN)} 이상 <b>{summary.highCount}명</b>
          {summary.highCount > 0 && (
            <small>
              {" "}
              (합 {number(summary.highSum)})
            </small>
          )}
        </p>
      )}
      <RosterPower name={current} siblings={siblings} records={records} query={power} />
      {stats.average != null && (
        <>
          <dl className={styles.rosterStats} aria-label="원정대 아이템 레벨">
            <div>
              <dt>캐릭터</dt>
              <dd>{`${number(stats.count)}개`}</dd>
            </div>
            <div>
              <dt>평균</dt>
              <dd>{number(stats.average)}</dd>
            </div>
            <div>
              <dt>중앙값</dt>
              <dd>{number(stats.median)}</dd>
            </div>
            <div>
              <dt>최고</dt>
              <dd>{number(stats.max)}</dd>
            </div>
            <div>
              <dt>최저</dt>
              <dd>{number(stats.min)}</dd>
            </div>
          </dl>
          <Panel title="구성" wide>
            <div className={styles.rosterMix}>
              <ShareBars title="아이템 레벨 구간" rows={bands} />
              <ShareBars title={`직업 ${mix.length}개`} rows={mix} />
              {/* 역할 (api #1201): 딜러 · 서포터 · 확인 전; nobody observed yet says so instead of a 100% 확인 전 bar. */}
              {/* Always three rows tall (web #2093 P3): a refetch that turns the line into bars, or 1 bar into 3, moves nothing below. */}
              <ShareBars title="역할" rows={roles} empty={ROLE_EMPTY} reserve={3} />
            </div>
          </Panel>
        </>
      )}
      <WeeklyGoldPanel siblings={siblings} current={current} shown={shown} />
    </>
  );
}

/**
 * A roster row's combat power: the recorded value and how long ago it was
 * seen, or '전투력 기록 없음'. Blank (same height) while loading or when the
 * records could not be read.
 */
function PowerLine({
  record,
  ready,
  now,
}: {
  record: PowerRecord | undefined;
  ready: boolean;
  now: number | null;
}) {
  const seen = record?.observedAt ? Date.parse(record.observedAt) : NaN;
  // A record from before the 2부 rework (api #1325, PM 총괄 12-04): no value, and the 불러오기 above brings the new one.
  // PM 총괄's line, split over the row's two fixed lines so it never wraps a row taller than the others.
  if (ready && record?.previousEra)
    return (
      <>
        <span className={styles.siblingPower}>
          {/* A bare dash reads as nothing: '없음' for screen readers (as the rankings' '순위 없음'). */}
          전투력 <span aria-hidden="true">—</span>
          <span className={styles.srOnly}>없음</span> · 개편 전 정보예요.
        </span>
        <span className={styles.siblingBest}>불러오기를 누르면 새로 받아요.</span>
      </>
    );
  return (
    <>
      <span className={styles.siblingPower}>
        {!ready
          ? "\u00a0"
          : record?.combatPower == null
            ? "전투력 기록 없음"
            : `전투력 ${number(record.combatPower)}${now != null && Number.isFinite(seen) ? ` · ${relativeAgo(Math.max(0, now - seen))} 확인` : ""}`}
      </span>
      {/* The highest combat power seen (L19, the ranking's value). Its own
          line is always there, so a value arriving never moves the row; no
          record (a stopped character too, B5) reads the same either way. */}
      <span className={styles.siblingBest}>
        {!ready ? "\u00a0" : record?.bestCombatPower == null ? "최고 전투력 기록 없음" : `최고 전투력 ${number(record.bestCombatPower)}`}
      </span>
    </>
  );
}

/** A query problem's title and sentence (the same words wherever the problem is said). */
function queryProblemCopy(error: unknown, subject: string): { title: string; text: string } {
  const info =
    error instanceof CharacterQueryError
      ? error.info
      : { code: "LOST_ARK_API_ERROR", status: 502 };
  return info.code === "CHARACTER_HISTORY_DISABLED"
    ? {
        title: "기록 기능이 꺼져 있어요",
        text: "서비스에서 기록 저장을 사용하지 않고 있어요.",
      }
    : info.code === "CHARACTER_HISTORY_UNAVAILABLE"
      ? {
          title: "기록을 잠시 불러올 수 없어요",
          text: "저장소에 문제가 생겼어요. 잠시 후 다시 시도해 주세요.",
        }
      : isRateLimitCode(info.code)
        ? rateLimitCopy(info)
        : info.code === "LOST_ARK_NOT_CONFIGURED" ||
            info.code === "FRONTEND_API_NOT_CONFIGURED"
          ? failureCopy(info)
          : {
              title: `${subject} 불러오지 못했어요`,
              text: "캐릭터 정보는 그대로예요. 잠시 후 다시 시도해 주세요.",
            };
}

/**
 * Codes where pressing again cannot help (#2229 review P3): the service has the feature off, or the connection is not
 * set up yet. Their sentence says so, and a '다시 시도' button would promise otherwise.
 */
const NO_RETRY = new Set(["CHARACTER_HISTORY_DISABLED", "LOST_ARK_NOT_CONFIGURED", "FRONTEND_API_NOT_CONFIGURED"]);
const retryHelps = (error: unknown) => !(error instanceof CharacterQueryError && NO_RETRY.has(error.info.code));

function QueryProblem({
  error,
  onRetry,
  subject,
}: {
  error: unknown;
  onRetry: () => void;
  subject: string;
}) {
  const limit = useRateLimit(error);
  const copy = queryProblemCopy(error, subject);

  return (
    <div className={styles.problem}>
      <div role="alert">
        <strong>{copy.title}</strong>
        <p>{copy.text}</p>
      </div>
      {limit.limited && <RateLimitNote seconds={limit.seconds} buttonCounts />}
      {retryHelps(error) && (
        <button
          type="button"
          className={styles.textButton}
          onClick={onRetry}
          disabled={limit.seconds > 0}
        >
          {retryLabel(limit.seconds)}
        </button>
      )}
    </div>
  );
}

/**
 * A query's loading, problem and empty lines in one box held at the problem's height (#2243 review, the #2229
 * pattern): the usual failure's shape (its title, sentence and '다시 시도') sits under them, invisible and out of
 * reach, so a problem arriving after the loading line moves nothing below it.
 */
function ProblemRoom({ subject, children }: { subject: string; children: ReactNode }) {
  const copy = queryProblemCopy(undefined, subject);
  return (
    <div className={styles.problemRoom}>
      {children}
      <div className={styles.problem} aria-hidden="true" inert>
        <div>
          <strong>{copy.title}</strong>
          <p>{copy.text}</p>
        </div>
        <button type="button" className={styles.textButton} tabIndex={-1}>
          {retryLabel(0)}
        </button>
      </div>
    </div>
  );
}

/**
 * Roster titles (backend #123): what LOAKraken has seen equipped across the
 * same-server roster, in first-seen order. Never called acquisition order or
 * date; only equipped titles are recorded (PM wording).
 */
function RosterTitlesPanel({ name }: { name: string }) {
  const noteId = useId();
  const query = useQuery({
    queryKey: ["roster-titles", name],
    queryFn: ({ signal }) => fetchTitles(name, signal),
    staleTime: 5 * 60_000,
  });
  // How many seen rosters had each title worn (api #314, L13·K11), same
  // conditions as the 통계 '칭호' tab's defaults. The list waits for it so a
  // share never lands into a line already drawn (A6); without it, no share.
  const sharesOn = useContext(TitleStatsEnabled);
  const shares = useQuery({
    queryKey: ["title-equip", titleEquipQuery({})],
    queryFn: ({ signal }) => fetchTitleEquip(titleEquipQuery({}), signal),
    enabled: sharesOn,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const shareOf = new Map((shares.data?.data.titles ?? []).map((title) => [title.title, title]));
  const fade = useCrossfade(query.isPending || (sharesOn && shares.isPending));
  const result = query.data?.data;
  const titles = result ? byObservedOrder(result.titles) : [];
  const groups = groupByDay(titles);
  return (
    <Panel
      title="원정대 칭호"
      wide
      meta={result ? `${titles.length}개 · 원정대 ${result.rosterCharacters}명 중 ${result.observedCharacters}명 기록` : undefined}
    >
      <p className={styles.titleNote} id={noteId}>
        <span>
          LOAKraken에서 처음 확인한 순서<span className={styles.srOnly}>.</span>
        </span>
        <span className={styles.titleInfo}>
          <InfoCircle size={13} aria-hidden="true" />
          장착한 칭호만 기록해요. 날짜는 획득일이 아니라 LOAKraken이 처음 확인한 날이에요
        </span>
      </p>
      {query.isPending || (sharesOn && shares.isPending) ? (
        <ProblemRoom subject="칭호 기록을">
          <p className={styles.muted} role="status">
            <InlineOrb /> 칭호 기록을 불러오고 있어요.
          </p>
        </ProblemRoom>
      ) : query.isError ? (
        <ProblemRoom subject="칭호 기록을">
          <QueryProblem error={query.error} onRetry={() => query.refetch()} subject="칭호 기록을" />
        </ProblemRoom>
      ) : titles.length === 0 ? (
        <ProblemRoom subject="칭호 기록을">
          <p className={styles.muted}>
            아직 확인한 칭호가 없어요. 원정대 캐릭터를 조회하면 그때 장착한 칭호가 기록돼요.
          </p>
        </ProblemRoom>
      ) : (
        // The list too sits in the problem's room: a list shorter than the loading room keeps it (PM-프론트 #2249 gate).
        <ProblemRoom subject="칭호 기록을">
        <ol ref={fade} className={styles.titleList} aria-describedby={noteId}>
          {groups.map((group, i) =>
            group.titles.length === 1 ? (
              <li key={group.day + group.titles[0].title}>
                <b>{i + 1}</b>
                <strong>{group.titles[0].title}</strong>
                <small>
                  처음 확인 {group.day} · {group.titles[0].recordedBy}
                  <TitleShare title={shareOf.get(group.titles[0].title)} />
                </small>
              </li>
            ) : (
              // Same day: these came in together, so no order inside (backend #176).
              <li key={group.day} className={styles.titleDay}>
                <b>{i + 1}</b>
                <span className={styles.titleDayHead}>
                  같은 날 확인 {group.titles.length}개 · {group.day}
                </span>
                <ul>
                  {group.titles.map((title) => (
                    <li key={title.title}>
                      <strong>{title.title}</strong>
                      <small>
                        {title.recordedBy}
                        <TitleShare title={shareOf.get(title.title)} />
                      </small>
                    </li>
                  ))}
                </ul>
              </li>
            ),
          )}
        </ol>
        </ProblemRoom>
      )}
    </Panel>
  );
}

/** " · 장착 원정대 32.26%": the share of seen rosters wearing it, when known. */
function TitleShare({ title }: { title: EquippedTitle | undefined }) {
  if (!title || title.equippedPercent == null) return null;
  return <> · 장착 원정대 {equipShare(title)}</>;
}

const ROSTER_VIEWS = [
  { id: "characters", label: "캐릭터" },
  { id: "titles", label: "칭호" },
  { id: "cards", label: "카드 기록" },
  { id: "receipt", label: "영수증" },
] as const;
type RosterView = (typeof ROSTER_VIEWS)[number]["id"];

/**
 * The roster tab picks one view at a time with the same pill tabs as the
 * stats screen (user 10-11: "원정대" means the character list first, so the
 * titles, card record and receipt are one choice away). The choice lives in
 * ?view= so it can be shared and survives going back; characters is the
 * default (no parameter), and the receipt follows its release flag.
 */
export function SiblingsTab({ data }: { data: Character }) {
  const receipt = useContext(ReceiptEnabled);
  const views = ROSTER_VIEWS.filter((item) => item.id !== "receipt" || receipt);
  const asked = useSearchParams().get("view");
  const view: RosterView = views.find((item) => item.id === asked)?.id ?? "characters";
  const router = useRouter();
  // Every view keeps the tallest one's room, so a shorter view (or its
  // loading line) does not pull the footer up (A7).
  const [viewRef, viewHeight] = useTallest();
  const choose = (next: RosterView) => {
    const params = new URLSearchParams(window.location.search);
    if (next === "characters") params.delete("view");
    else params.set("view", next);
    router.replace(`?${params}`, { scroll: false });
  };
  return (
    <div className={styles.layout}>
      <PillTabs
        aria-label="원정대 보기"
        listClassName={styles.rosterViews}
        value={view}
        onValueChange={(next) => choose(next as RosterView)}
        panels={
          <PillTabsPanel value={view} className={styles.rosterPanel}>
            <div ref={viewRef} style={viewHeight ? { minHeight: viewHeight } : undefined}>
              {view === "characters" ? (
                <RosterCharacters data={data} />
              ) : view === "titles" ? (
                <RosterTitlesPanel name={data.characterName} />
              ) : view === "cards" ? (
                <Panel title="카드 기록" wide>
                  <CardCollection name={data.characterName} />
                </Panel>
              ) : (
                <ReceiptPanel name={data.characterName} />
              )}
            </div>
          </PillTabsPanel>
        }
      >
        {views.map((item) => (
          <PillTab key={item.id} value={item.id}>
            {item.label}
          </PillTab>
        ))}
      </PillTabs>
    </div>
  );
}

function RosterCharacters({ data }: { data: Character }) {
  const embedded = data.siblings;
  const query = useQuery({
    queryKey: ["siblings", data.characterName],
    queryFn: ({ signal }) => fetchSiblings(data.characterName, signal),
    enabled: embedded == null,
    retry: false,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  if (embedded != null)
    return embedded.length ? (
      <SiblingList siblings={embedded} current={data.characterName} />
    ) : (
      <Panel title="원정대" wide>
        <Empty state={data.coverage.siblings} />
      </Panel>
    );
  const result = query.data?.data;
  return (
    <>
      {query.isPending ? (
        <Panel title="원정대" wide>
          <ProblemRoom subject="원정대를">
            <p className={styles.muted} role="status">
              <InlineOrb /> 원정대를 불러오고 있어요.
            </p>
          </ProblemRoom>
        </Panel>
      ) : query.isError ? (
        <Panel title="원정대" wide>
          <ProblemRoom subject="원정대를">
            <QueryProblem error={query.error} onRetry={() => query.refetch()} subject="원정대를" />
          </ProblemRoom>
        </Panel>
      ) : result && result.siblings.length ? (
        <>
          <SiblingList
            siblings={result.siblings}
            current={data.characterName}
            // Under the lists, not over them: the first card sits higher at
            // 360 (v0.3.2), the time still right by the characters it is of.
            caption={
              <p className={styles.caption}>
                원정대 갱신 {kstTime(result.fetchedAt)}
                {result.refreshAvailableAt &&
                  ` · ${kstTime(result.refreshAvailableAt)} 이후 다시 갱신`}
              </p>
            }
          />
        </>
      ) : (
        <Panel title="원정대" wide>
          <ProblemRoom subject="원정대를">
            <p className={styles.muted}>원정대 캐릭터가 없어요.</p>
          </ProblemRoom>
        </Panel>
      )}
    </>
  );
}

/**
 * 현재 · 최고 · 변화 over a history chart (character screen checklist, 통계 탭
 * 3칸). Always three cells, also while loading (blank) and with one record
 * ("—" for the change), so the chart under them never moves. `text` writes a value (a rank: '123위'); `delta` is
 * the change in the reader's sense, positive = up (for a rank, the number got smaller).
 */
function HistoryCells({
  summary,
  text = number,
}: {
  summary?: { current: number; best: number; delta: number | null } | null;
  text?: (value: number) => string;
}) {
  const delta = summary?.delta;
  return (
    <dl className={styles.historyCells}>
      <div>
        <dt>현재</dt>
        <dd>{summary ? text(summary.current) : "\u00a0"}</dd>
      </div>
      <div>
        <dt>최고</dt>
        <dd>{summary ? text(summary.best) : "\u00a0"}</dd>
      </div>
      <div>
        <dt>변화</dt>
        <dd data-direction={delta == null || delta === 0 ? undefined : delta > 0 ? "up" : "down"}>
          {!summary ? "\u00a0" : delta == null ? "—" : delta === 0 ? "0" : `${delta > 0 ? "▲" : "▼"}${number(Math.abs(delta))}`}
        </dd>
      </div>
    </dl>
  );
}

/**
 * The three chart panels and the table panel with nothing drawn yet, holding the charts' height, so the records
 * arriving (or not) move nothing below (user 10-11: text jumping on first load). `line(i)` is what the i-th chart's
 * held box says: the loading line in the first, or that there is no record yet in each (PM 총괄 12-02: no box left
 * blank at rest). The table's toggle stays in place, disabled.
 */
function HeldHistoryPanels({ line }: { line: (index: number) => ReactNode }) {
  // The first box's line is also why the table's button cannot be pressed (#2229 review).
  const reason = useId();
  return (
    <>
      <div className={styles.chartGrid}>
        {METRICS.map(({ key, label }, i) => (
          <Panel key={key} title={label}>
            <HistoryCells />
            <div className={styles.chartHold} id={i === 0 ? reason : undefined}>
              {line(i)}
            </div>
          </Panel>
        ))}
      </div>
      <Panel
        title="기록 표"
        wide
        meta={
          <button type="button" className={styles.textButton} disabled aria-describedby={reason}>
            기록 보기
          </button>
        }
      >
        <RecordLine />
      </Panel>
    </>
  );
}

/**
 * 기록 표's line: 첫 기록 and 최근 확인 each on its own line at every width, and the held room the same two lines, so
 * the answer moves nothing whatever the width. As one line it fit at 1280 but wrapped to two at 320 over a one-line
 * hold, and everything below moved 20px when the records came in (out of view, so CLS never saw it; #2310 probe).
 */
function RecordLine({ first, last }: { first?: string; last?: string }) {
  const held = first == null;
  return (
    <p className={`${styles.muted} ${styles.recordLine}`} aria-hidden={held || undefined}>
      <span>{held ? " " : `첫 기록 ${first}`}</span>
      <span>{held ? " " : `최근 확인 ${last}`}</span>
    </p>
  );
}

export function StatsTab({ data }: { data: Character }) {
  const query = useQuery({
    queryKey: ["history", data.characterName, data.serverName],
    queryFn: ({ signal }) =>
      fetchHistory(data.characterName, data.serverName, signal),
    retry: false,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const fade = useCrossfade(query.isPending);
  const points = query.data?.data.points ?? [];
  const [table, setTable] = useState(false);
  const rankHistoryOn = useContext(RankHistoryEnabled);
  // Minute clock (null until hydrated) for "~ 오늘 · N일".
  const now = useClock(MINUTE);
  const first = points[0];
  const single = points.length === 1;
  return (
    <div className={styles.layout}>
      <p className={styles.caption}>
        LOAKraken에서 이 캐릭터를 조회한 시점부터 기록돼요. 값이 바뀐
        시점만 점으로 남고, 마지막 값은 최근 확인 시각까지 이어서 그려요.
      </p>
      {query.isPending ? (
        <HeldHistoryPanels
          line={(i) =>
            i === 0 && (
              <p className={styles.muted} role="status">
                <InlineOrb /> 기록을 불러오고 있어요.
              </p>
            )
          }
        />
      ) : query.isError ? (
        // A problem (history off: 503 CHARACTER_HISTORY_DISABLED / UNAVAILABLE, or a failure): the loading state's
        // panels, the problem in the first box, so nothing below moves on every visit where history is off (#2229
        // review). The other boxes say the same title (its existing words), once for screen readers.
        <HeldHistoryPanels
          line={(i) =>
            i === 0 ? (
              <QueryProblem error={query.error} onRetry={() => query.refetch()} subject="기록을" />
            ) : (
              <p className={styles.muted} aria-hidden="true">
                {queryProblemCopy(query.error, "기록을").title}
              </p>
            )
          }
        />
      ) : !points.length ? (
        // No record yet: the loading state's panels, its line replaced, so nothing below moves (PM 총괄 12-02: it
        // collapsed to one panel and the title records jumped up).
        <HeldHistoryPanels
          line={(i) =>
            // The first line keeps the loading line's status role: the same live region, so its new text is read out.
            i === 0 ? (
              <p className={styles.muted} role="status">
                아직 기록이 없어요. 조회가 쌓이면 변화 그래프가 표시돼요.
              </p>
            ) : (
              <p className={styles.muted}>아직 기록이 없어요.</p>
            )
          }
        />
      ) : (
        <>
          <div ref={fade} className={styles.chartGrid}>
            {METRICS.map(({ key, label }, i) => {
              const steps = stepSeries(points, key);
              const summary = historySummary(steps, now ?? steps.at(-1)?.t ?? 0);
              return (
                <Panel
                  key={key}
                  title={label}
                  meta={summary ? `${shortDate(summary.since)} ~ 오늘 · ${number(summary.days)}일` : undefined}
                >
                  <HistoryCells summary={summary} />
                  {steps.length && single ? (
                    // One record: a flat line says nothing a chart could, and a new record comes only when a value
                    // changes (not on every lookup), so say when change starts to show (PM 총괄 12-02). In the chart's
                    // own held box (the loading state's), so nothing moves when the records land.
                    // Read once: the same sentence in each panel, the copies hidden from screen readers (#2229 review).
                    <div className={styles.chartHold} aria-hidden={i > 0 || undefined}>
                      <p className={styles.muted}>기록이 하나뿐이라 변화는 값이 바뀐 뒤부터 보여요.</p>
                    </div>
                  ) : steps.length ? (
                    <HistoryChart label={label} steps={steps} />
                  ) : (
                    <p className={styles.muted}>이 값은 기록되지 않았어요.</p>
                  )}
                </Panel>
              );
            })}
          </div>
          <Panel
            title="기록 표"
            wide
            meta={
              <button
                type="button"
                className={styles.textButton}
                onClick={() => setTable((v) => !v)}
                aria-expanded={table}
              >
                {table ? "접기" : `${points.length}개 기록 보기`}
              </button>
            }
          >
            {first && <RecordLine first={kstTime(first.observedAt)} last={kstTime(points.at(-1)!.lastConfirmedAt)} />}
            {table && (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th scope="col">기록 시점</th>
                      <th scope="col">아이템 레벨</th>
                      <th scope="col">전투력</th>
                      <th scope="col">원정대</th>
                      <th scope="col">최근 확인</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...points].reverse().map((point) => (
                      <tr key={point.observedAt}>
                        <td>{kstTime(point.observedAt)}</td>
                        <td>{number(point.itemLevel)}</td>
                        <td>{number(point.combatPower)}</td>
                        <td>{number(point.expeditionLevel)}</td>
                        <td>{kstTime(point.lastConfirmedAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </>
      )}
      {rankHistoryOn && <RankHistorySection data={data} />}
      {/* Last on the tab: its loading never moves the charts above (A7). */}
      <TitleRecordPanel name={data.characterName} />
    </div>
  );
}

/**
 * 순위 기록 (api #1307, PM 총괄 12-03): the daily rank in all, server and class (the /rankings default, server-only
 * and single-class views), up to 35 days, by 전투력 or 아이템 레벨 as on /rankings. Three panels as the history
 * charts, each holding the chart's room in every state (loading, a problem, no record, one day), so 칭호 기록 below
 * never moves. The api answers new, excluded and unknown characters alike (200, no points): one neutral line, never
 * 'not found'. A metric switch keeps the shown ranks until the new ones land (no empty boxes in between).
 */
function RankHistorySection({ data }: { data: Character }) {
  const [metric, setMetric] = useState<RankHistoryMetric>("COMBAT_POWER");
  const query = useQuery({
    queryKey: ["rank-history", data.characterName, data.serverName, metric],
    queryFn: ({ signal }) => fetchRankHistory(data.characterName, data.serverName, metric, signal),
    retry: false,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    placeholderData: keepPreviousData,
  });
  const points = query.data?.data.points ?? [];
  const single = points.length === 1;
  const held = (line: (index: number) => ReactNode) =>
    RANK_SCOPES.map(({ key, label }, i) => (
      <Panel key={key} title={label}>
        <HistoryCells />
        <div className={styles.chartHold}>{line(i)}</div>
      </Panel>
    ));
  return (
    <div className={styles.rankHistory}>
      <div className={styles.rankHistoryBar}>
        <p className={styles.caption}>
          매일 집계하는 랭킹에서 이 캐릭터의 순위를 최근 35일까지 보여 드려요. 숫자가 작을수록 높은 순위예요.
        </p>
        <SegmentedControl
          aria-label="순위 기준"
          value={metric}
          onValueChange={(value) => isRankHistoryMetric(value) && setMetric(value)}
          orientation="horizontal"
          frame={false}
        >
          {RANK_HISTORY_METRICS.map((item) => (
            <SegmentedItem key={item.id} value={item.id}>
              {item.label}
            </SegmentedItem>
          ))}
        </SegmentedControl>
      </div>
      <div className={styles.chartGrid} aria-busy={query.isFetching || undefined}>
        {query.isPending
          ? held((i) =>
              i === 0 && (
                <p className={styles.muted} role="status">
                  <InlineOrb /> 순위 기록을 불러오고 있어요.
                </p>
              ),
            )
          : query.isError
            ? held((i) =>
                i === 0 ? (
                  <QueryProblem error={query.error} onRetry={() => query.refetch()} subject="순위 기록을" />
                ) : (
                  <p className={styles.muted} aria-hidden="true">
                    {queryProblemCopy(query.error, "순위 기록을").title}
                  </p>
                ),
              )
            : !points.length
              ? held((i) =>
                  i === 0 ? (
                    <p className={styles.muted} role="status">
                      아직 순위 기록이 없어요. 랭킹에 집계되면 다음 날부터 쌓여요.
                    </p>
                  ) : (
                    <p className={styles.muted} aria-hidden="true">
                      아직 순위 기록이 없어요.
                    </p>
                  ),
                )
              : RANK_SCOPES.map(({ key, label }, i) => {
                  const steps = rankSeries(points, key);
                  const summary = rankSummary(steps);
                  return (
                    <Panel key={key} title={label}>
                      <HistoryCells summary={summary} text={rankText} />
                      {steps.length && !single ? (
                        <HistoryChart label={label} steps={steps} rank />
                      ) : (
                        // One day: a lone dot says nothing a chart could. Read once (the copies hidden).
                        <div className={styles.chartHold} aria-hidden={i > 0 || undefined}>
                          <p className={styles.muted}>기록이 하루뿐이라 변화는 다음 집계부터 보여요.</p>
                        </div>
                      )}
                    </Panel>
                  );
                })}
      </div>
    </div>
  );
}

/**
 * 칭호 기록 (user 10-31, api #697): this roster's titles, rarest first by our
 * equip-record rate, with the date we first saw each. The rate is a lower
 * bound (the official profile shows only the worn title), so it is called
 * 장착 기록 비율 and the note says so; a title whose sample is not ready reads
 * "표본 N명 — 모으는 중" and sits last. No 획득 조건: the official data has none.
 */
function TitleRecordPanel({ name }: { name: string }) {
  const noteId = useId();
  const titles = useQuery({
    queryKey: ["roster-titles", name],
    queryFn: ({ signal }) => fetchTitles(name, signal),
    staleTime: 5 * 60_000,
  });
  const ratesOn = useContext(TitleStatsEnabled);
  const rates = useQuery({
    queryKey: ["title-equip", titleEquipQuery({})],
    queryFn: ({ signal }) => fetchTitleEquip(titleEquipQuery({}), signal),
    enabled: ratesOn,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const waiting = titles.isPending || (ratesOn && rates.isPending);
  const fade = useCrossfade(waiting);
  const rows = titleRecordRows(titles.data?.data.titles ?? [], rates.data?.data.titles ?? []);
  const summary = titleRecordSummary(rows);
  const population = rates.data?.data.meta?.population;
  // A failed rate read is not "collecting": the cells say "-" and a line says why.
  const ratesFailed = ratesOn && rates.isError;
  return (
    <Panel title="칭호 기록" wide meta={titles.data ? `${summary.count}개` : undefined}>
      <p className={`${styles.titleNote} ${styles.titleRecordNote}`} id={noteId}>
        <span className={styles.titleInfo}>
          <InfoCircle size={13} aria-hidden="true" />
          공식 정보는 장착 중인 칭호만 보여 줘서, 장착 기록 비율은 실제 보유율보다 낮을 수 있어요
          {population != null && ` · 표본 원정대 ${population.toLocaleString("ko-KR")}개`}
        </span>
      </p>
      {waiting ? (
        <ProblemRoom subject="칭호 기록을">
          <p className={styles.muted} role="status">
            <InlineOrb /> 칭호 기록을 불러오고 있어요.
          </p>
        </ProblemRoom>
      ) : titles.isError ? (
        <ProblemRoom subject="칭호 기록을">
          <QueryProblem error={titles.error} onRetry={() => titles.refetch()} subject="칭호 기록을" />
        </ProblemRoom>
      ) : rows.length === 0 ? (
        <ProblemRoom subject="칭호 기록을">
          <p className={styles.muted}>
            아직 확인한 칭호가 없어요. 원정대 캐릭터를 조회하면 그때 장착한 칭호가 기록돼요.
          </p>
        </ProblemRoom>
      ) : (
        // The list too sits in the problem's room: a list shorter than the loading room keeps it (PM-프론트 #2249 gate).
        <ProblemRoom subject="칭호 기록을">
        <div ref={fade}>
          {ratesFailed && <p className={styles.muted}>장착 기록 비율을 불러오지 못했어요. 칭호와 첫 기록만 보여요.</p>}
          <dl className={styles.titleSummary}>
            <div>
              <dt>칭호 수</dt>
              <dd>{`${summary.count}개`}</dd>
            </div>
            <div>
              <dt>가장 희귀</dt>
              <dd>
                {summary.rarest ? (
                  <>
                    {summary.rarest.title} <b>{titlePercent(summary.rarest.percent!)}</b>
                  </>
                ) : ratesFailed ? (
                  "-"
                ) : (
                  "모으는 중"
                )}
              </dd>
            </div>
            <div>
              <dt>첫 기록</dt>
              <dd>{summary.first ?? "-"}</dd>
            </div>
          </dl>
          <div className={styles.tableWrap}>
            <table className={`${styles.table} ${styles.titleTable}`} aria-label="칭호 기록 표" aria-describedby={noteId}>
              <thead>
                <tr>
                  <th scope="col">칭호</th>
                  <th scope="col">장착 기록 비율</th>
                  <th scope="col">첫 기록</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.title}>
                    <th scope="row">{row.title}</th>
                    <td data-collecting={row.percent == null || undefined}>
                      {row.percent != null
                        ? titlePercent(row.percent)
                        : ratesFailed
                          ? "-"
                          : row.sample != null
                            ? `표본 ${row.sample}명 — 모으는 중`
                            : "모으는 중"}
                    </td>
                    <td>{row.firstObservedDate}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        </ProblemRoom>
      )}
    </Panel>
  );
}

const collectionLabels: Record<string, string> = {
  items: "항목",
  effects: "효과",
  slots: "슬롯",
  arkPassiveEffects: "패시브 각인",
  points: "포인트",
};

/** Source sections in players' words; a key this build does not know is left out (open strings). */
const sectionLabels: Record<string, string> = {
  equipment: "장비",
  engravings: "각인",
  gems: "보석",
  cards: "카드",
  arkPassive: "아크 패시브",
  arkGrid: "아크 그리드",
  siblings: "원정대",
  skills: "스킬",
  avatars: "아바타",
  collectibles: "내실",
};

export function EvidenceTab({
  data,
  envelope,
}: {
  data: Character;
  envelope: CharacterEnvelope;
}) {
  const findings = data.analysis.diagnostics.findings;
  // Only the sections with a name (P1: raw keys showed on screen).
  const sections = Object.entries(data.coverage)
    .filter(([key]) => Object.hasOwn(sectionLabels, key))
    .map(([key, value]) => ({ key, label: sectionLabels[key], value }));
  return (
    <div className={styles.layout}>
      {/* The rule version is for the record, not the reader (P1). */}
      <Panel title="세팅 점검 결과" wide>
        <p className={styles.muted}>
          점검 규칙을 늘려 가는 중인 베타 기능이에요. 정보 부족은 세팅 오류를
          뜻하지 않고, 확인 항목도 의도한 세팅일 수 있어요.
        </p>
        <p className={styles.muted}>세팅 해설 기능은 준비 중이에요.</p>
        {findings.length === 0 ? (
          <p className={styles.muted}>
            현재 규칙에서 발견된 확인 항목이 없어요. 모든 세팅이 완성됐다는 뜻은
            아니에요.
          </p>
        ) : (
          <ul className={styles.findings}>
            {findings.map((finding, i) => (
              <li key={`${finding.code}-${i}`} data-category={finding.category}>
                <span className={styles.findingCategory}>
                  {finding.category === "DATA_GAP"
                    ? "정보 부족"
                    : finding.category === "SETTING_CHECK"
                      ? "세팅 확인"
                      : "참고"}
                </span>
                <p>{finding.message}</p>
                {finding.observedCount !== null && (
                  <small>확인 {number(finding.observedCount)}개</small>
                )}
                <Evidence envelope={envelope} path={finding.evidencePath} />
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title="원천 제공 상태" wide>
        <ul className={styles.coverageList}>
          {sections.map(({ key, label, value }) => {
            const state =
              typeof value === "string" || value === null ? value : value.state;
            return (
              <li key={key}>
                <strong>{label}</strong>
                <span data-state={state ?? undefined}>
                  {state ? coverageLabel(state) : "조회 안 함"}
                </span>
                {value && typeof value === "object" && (
                  <small>
                    {Object.entries(value.collections)
                      .filter(([name]) => Object.hasOwn(collectionLabels, name))
                      .map(
                        ([name, item]) =>
                          `${collectionLabels[name]} ${item ? coverageLabel(item) : "-"}`,
                      )
                      .join(" · ")}
                  </small>
                )}
              </li>
            );
          })}
        </ul>
        {/* What the two "not shown" states mean (P1). */}
        <p className={styles.muted}>
          데이터 미제공은 전투정보실이 그 정보를 주지 않은 것이고, 조회 안 함은 이번 조회에서 따로 불러오지 않은
          항목이에요.
        </p>
      </Panel>
    </div>
  );
}

function TabPanelView({
  tab,
  data,
  envelope,
  drawn = false,
}: {
  tab: TabId;
  data: Character;
  envelope: CharacterEnvelope;
  /** Shown before on this visit: its charts stand drawn (globals.css [data-drawn]). */
  drawn?: boolean;
}) {
  return (
    <Reveal key={tab} className={styles.tabPanel}>
      <h2 id={TAB_HEADING} className={styles.srOnly} tabIndex={-1}>
        {TABS.find((item) => item.id === tab)?.label} 탭
      </h2>
      <div data-drawn={drawn || undefined}>
        {tab === "simulator" ? (
          <SimulatorTab data={data} />
        ) : tab === "specup" ? (
          <SpecUpTab data={data} />
        ) : tab === "skills" ? (
          <SkillsTab data={data} />
        ) : tab === "arkpassive" ? (
          <ArkPassiveTab data={data} />
        ) : tab === "collectibles" ? (
          <CollectiblesTab data={data} />
        ) : tab === "avatars" ? (
          <AvatarsTab data={data} />
        ) : tab === "stats" ? (
          <StatsTab data={data} />
        ) : tab === "siblings" ? (
          <SiblingsTab data={data} />
        ) : tab === "guild" ? (
          <GuildTab data={data} />
        ) : tab === "evidence" ? (
          <EvidenceTab data={data} envelope={envelope} />
        ) : (
          <CombatTab data={data} />
        )}
      </div>
    </Reveal>
  );
}

/**
 * The tab's content, re-rendered only when the tab or the character data
 * changes. The page above it ticks every second (refresh countdown) and
 * updates once after hydration (motion context); without this every tick
 * re-rendered every panel — hundreds of ms on a slow phone.
 */
export const TabPanel = memo(TabPanelView);
