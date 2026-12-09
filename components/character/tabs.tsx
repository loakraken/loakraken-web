"use client";

import { Component, createContext, lazy, memo, Suspense, type ComponentType, type ErrorInfo, useCallback, useContext, useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { Bookmark } from "@/components/ui/icons/bookmark";
import { BookmarkBold } from "@/components/ui/icons/bookmark-bold";
import { RefreshArrow } from "@/components/ui/icons/refresh-arrow";
import { Share } from "@/components/ui/icons/share";
import { InlineOrb } from "@/components/landing/orb";
import { Reveal } from "@/components/landing/motion";
import { refreshWindow, relativeAgo, remainingLabel } from "@/lib/character/detail";
import { useFavorite } from "./favorite";
import { type Character, type CharacterEnvelope } from "@/lib/character/model";
import { useTabPill } from "./tab-pill";
import { AnalysisMenu } from "./analysis-menu";
import { TabLink } from "./tab-link";
import { kstTime } from "./parts";
import { pendingMove } from "@/components/site/nav-pending";
import { tabOfAddress } from "@/lib/character/tab-address";
import styles from "./detail.module.css";
import { OverflowRow } from "@/components/ui/overflow-row";
import { FpEnd } from "@/components/ui/fp-end";
import { Button } from "@/components/ui/button";
import { isChunkError } from "@/lib/character/tab-errors";
import { NO_SPEC_UP_PARTS, type SpecUpParts as SpecUpPartsFlags } from "@/lib/spec-up/parts";

/* Tab bodies ---------------------------------------------------------------- */
// Every tab's body is its own chunk: the page carries only the tab it shows (전투 by default), and each other tab's code
// comes when first used. A tab opened by its address (?tab=…), 전투 included, is still drawn on the server.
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
const loadCombat = () => import("./combat-tab");
const loadSkills = () => import("./skills-tab");
const loadArkPassive = () => import("./ark-passive-tab");
const loadStats = () => import("./stats-tab");
const loadSiblings = () => import("./siblings-tab");
const loadEvidence = () => import("./evidence-tab");
const TAB_CODE: Partial<Record<string, () => Promise<unknown>>> = {
  combat: loadCombat,
  skills: loadSkills,
  arkpassive: loadArkPassive,
  stats: loadStats,
  siblings: loadSiblings,
  evidence: loadEvidence,
  simulator: loadSimulator,
  specup: loadSpecUp,
  guild: loadGuild,
  collectibles: loadInner,
  avatars: loadInner,
};
const fetchTabCode = (id: string) => void TAB_CODE[id]?.().catch(() => undefined);
// A page reached on the client asks for its tab's code through the lazy path, once it has mounted. This file runs when the
// character page's code arrives during the move (search, a name link), so the tab it opens starts here, before that page
// renders. Starting it earlier, from the root layout (nav-pending.tsx), made the build list every tab in every route's
// loadable manifest with chunk files it never wrote, and the server drawn tab then preloaded a missing file (404).
if (typeof window !== "undefined") {
  const target = pendingMove();
  if (target) fetchTabCode(tabOfAddress(target));
}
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
 * of the part around it waits for that chunk while the server's HTML stays on screen.
 * The tab's own chunk failing during hydration never reaches the boundary around `eager`: React draws the nearest
 * Suspense boundary above it again on the client (the whole character view, or the whole root when the page has none
 * above it), the tab then mounts as a client mount and takes the lazy path below, whose boundary ends it in the tab's own
 * line (#2533).
 * The boundary around `eager` is for what fails inside the tab once the page has woken, while the tab drawn with the
 * page is still up: a chunk of the tab's own loaded later (the 스펙업 guide, the simulator: next/dynamic without server
 * rendering) or an error in the tab's body. It keeps that to the tab (one more try, then its line); without it the error
 * would take the whole character view down (#2535).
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
    const retry = useCallback(
      (focusInside: boolean) => setTried((now) => ({ attempt: now.attempt + 1, refocus: focusInside, Body: fresh() })),
      [],
    );
    // The same element while the props and the try are the same. Right after hydration React renders this again on its
    // own (clientMount above: the server value differs), and a new <Eager {...props} /> then ran the whole tab again in
    // the task that ends hydration (study step 3: ~75 ms at CPU x4 in a profiling build). The same element is skipped.
    return useMemo(() => {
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
    }, [props, tried, withPage, retry]);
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
const CombatTab = lazyTab(
  () => loadCombat().then((m) => m.CombatTab),
  dynamic(() => import("./combat-tab").then((m) => m.CombatTab)),
);
const SkillsTab = lazyTab(
  () => loadSkills().then((m) => m.SkillsTab),
  dynamic(() => import("./skills-tab").then((m) => m.SkillsTab)),
);
const ArkPassiveTab = lazyTab(
  () => loadArkPassive().then((m) => m.ArkPassiveTab),
  dynamic(() => import("./ark-passive-tab").then((m) => m.ArkPassiveTab)),
);
const StatsTab = lazyTab(
  () => loadStats().then((m) => m.StatsTab),
  dynamic(() => import("./stats-tab").then((m) => m.StatsTab)),
);
const SiblingsTab = lazyTab(
  () => loadSiblings().then((m) => m.SiblingsTab),
  dynamic(() => import("./siblings-tab").then((m) => m.SiblingsTab)),
);
const EvidenceTab = lazyTab(
  () => loadEvidence().then((m) => m.EvidenceTab),
  dynamic(() => import("./evidence-tab").then((m) => m.EvidenceTab)),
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
              <TabLink
                key={item.id}
                tab={item.id}
                aria-current={tab === item.id ? "page" : undefined}
                onPointerEnter={() => fetchTabCode(item.id)}
                onFocus={() => fetchTabCode(item.id)}
              >
                <TabLabel id={item.id} label={item.label} />
              </TabLink>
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
  // A page reached on the client (search, a name link) draws its banner first and the tab one commit later. With the tab's
  // code already here (started as this file runs, above), drawing the tab in the page's own commit held the banner and
  // the 전투력 back by the tab's render (~230 ms at CPU x4, flow A/B 12-10). Mounted by hydration, or on a tab
  // change (this view stays mounted), the tab is drawn at once.
  const clientMount = useSyncExternalStore(noSubscribe, () => true, () => false);
  const ready = useDeferredValue(true, clientMount ? false : undefined);
  return (
    <Reveal key={tab} className={styles.tabPanel}>
      <h2 id={TAB_HEADING} className={styles.srOnly} tabIndex={-1}>
        {TABS.find((item) => item.id === tab)?.label} 탭
      </h2>
      <div data-drawn={drawn || undefined}>
        {!ready ? (
          <TabCodeLoading />
        ) : tab === "simulator" ? (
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
