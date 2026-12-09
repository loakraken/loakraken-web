"use client";

import {
  memo,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "@/components/ui/icons/arrow-left";
import { ArrowRight } from "@/components/ui/icons/arrow-right";
import { RefreshArrow } from "@/components/ui/icons/refresh-arrow";
import { SearchNormal } from "@/components/ui/icons/search-normal";
import { LandingMotion } from "@/components/landing/motion";
import { InlineOrb } from "@/components/landing/orb";
import { TooltipProvider } from "@/components/ui/tooltip";
import { CharacterQueryError, fetchCharacter, fetchRank } from "@/lib/character/client";
import { positionOf } from "@/lib/character/detail";
import {
  characterNameError,
  failureCopy,
  MAINTENANCE_DAY_COPY,
  normalizeCharacterName,
  type Character,
  type QueryFailure,
} from "@/lib/character/model";
import { SiteHeader } from "@/components/site/site-header";
import { recordRecent } from "@/lib/character/recent";
import { refreshFavoriteImage } from "@/lib/character/favorites";
import { CharacterBanner } from "./imagery";
import { BannerRank } from "./banner-rank";
import { BannerFavorite } from "./favorite";
import { KrakenScoreStrip } from "./kraken-score-metric";
import { useMaintenanceToday } from "./maintenance-day";
import { Entrance } from "./entrance";
import { kstTime, level, number, text } from "./parts";
import { CardsPaused, CritSpeedEnabled, ReceiptEnabled } from "./flags";
import { GemRankingEnabled } from "@/components/tools/gem-ranking-flag";
import { SimRemovedKinds } from "@/components/tools/sim-removed";
import type { SimRemovable } from "@/lib/combat-power/removed-kinds";
import { NO_SPEC_UP_PARTS, type SpecUpParts as SpecUpPartsFlags } from "@/lib/spec-up/parts";

/** No simulator kind removed (WEB_REMOVED_KINDS empty or unset). */
const NO_REMOVED: readonly SimRemovable[] = [];
import { ArmorSimEnabled, GemSimEnabled, CharacterEfficiencyEnabled, GuildTabEnabled, KarmaSimEnabled, RankHistoryEnabled, SettingCheckEnabled, SimulatorEnabled, SpecUpAvatarEnabled, SpecUpEnabled, SpecUpParts, SpecUpPathEnabled, TabBar, TabPanel, TitleStatsEnabled, tabOf, useTabTop, type TabId } from "./tabs";
import { ArmoryPageEnabled } from "./use-armory-page";
import { RankMissing } from "./rank-missing";
import { HandedProvider, takeFor, type HandedParts } from "./handed-parts";
import styles from "./character.module.css";
import { RATE_LIMITED } from "@/lib/api/rate-limit";
import { RateLimitNote } from "@/components/site/rate-limit-note";
import { BotNote } from "@/components/bot/bot-note";
import { WokeReplay } from "@/components/woke-replay";
import { startNavPending } from "@/components/site/nav-pending";
import { PartBoundary, lazyPart } from "@/components/ui/part-boundary";

// The header search's result panel under this box (#1113), loaded on the
// first focus so the page's first JS does not grow. When its code does not
// come, the field stays a plain search and the next focus asks again (#2540).
const SearchDropdown = lazyPart(() => import("@/components/ui/search-dropdown"));

function SearchBox({ name }: { name: string }) {
  const router = useRouter();
  const [value, setValue] = useState(name);
  const [error, setError] = useState("");
  const [moving, setMoving] = useState(false);
  const [notice, setNotice] = useState("");
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [activeId, setActiveId] = useState<string | undefined>();
  const keys = useRef<((event: KeyboardEvent<HTMLInputElement>) => void) | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const panelId = useId();
  const bindKeys = useCallback((handler: typeof keys.current) => {
    keys.current = handler;
  }, []);
  function submit(event: FormEvent) {
    event.preventDefault();
    const issue = characterNameError(value);
    setError(issue);
    setNotice("");
    if (issue) return;
    const normalized = normalizeCharacterName(value);
    if (normalized === name) {
      setNotice(
        "지금 보고 있는 캐릭터예요. 최신 정보는 '갱신'으로 확인해 주세요.",
      );
      return;
    }
    setMoving(true);
    startNavPending(`/character/${encodeURIComponent(normalized)}`);
    router.push(`/character/${encodeURIComponent(normalized)}`);
  }
  return (
    <div
      ref={wrap}
      className={styles.searchWrap}
      // Leaving the box and its panel (tabs included) closes the panel (#1119 c).
      onBlur={(event) => {
        if (!wrap.current?.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <form
        onSubmit={submit}
        noValidate
        className={styles.search}
        aria-busy={moving}
      >
        <SearchNormal size={17} aria-hidden="true" />
        <label className={styles.srOnly} htmlFor="detail-search">
          다른 캐릭터 이름
        </label>
        <input
          ref={input}
          id="detail-search"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setError("");
            setNotice("");
            setOpen(true);
          }}
          onFocus={() => {
            setLoaded(true);
            setOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape" && open) {
              event.preventDefault();
              setOpen(false);
              return;
            }
            if (open) keys.current?.(event);
          }}
          maxLength={65}
          placeholder="캐릭터 검색"
          disabled={moving}
          enterKeyHint="search"
          role="combobox"
          autoComplete="off"
          // No list while its code is away (it did not come: no panel to point at).
          aria-expanded={open && loaded}
          aria-controls={panelId}
          aria-autocomplete="list"
          aria-activedescendant={open ? activeId : undefined}
          aria-invalid={!!error}
          aria-describedby={[error && "detail-search-error", open && loaded && `${panelId}-hint`].filter(Boolean).join(" ") || undefined}
        />
        <button type="submit" disabled={moving} aria-label="캐릭터 검색">
          {moving ? <InlineOrb /> : <ArrowRight size={18} />}
        </button>
      </form>
      {loaded && (
        <PartBoundary
          part="캐릭터 화면 검색 목록"
          // The list goes quietly: the field still searches (submit), and the next focus asks for the code again.
          onFail={() => {
            setLoaded(false);
            setActiveId(undefined);
          }}
        >
          <SearchDropdown
            open={open && !moving}
            text={value === name ? "" : value}
            rawText={value}
            panelId={panelId}
            onLeave={() => {
              setOpen(false);
              setMoving(true);
            }}
            onEscape={() => {
              setOpen(false);
              input.current?.focus();
            }}
            bindKeys={bindKeys}
            onActiveId={setActiveId}
          />
        </PartBoundary>
      )}
      {error && (
        <p className={styles.inputError} id="detail-search-error" role="alert">
          {error}
        </p>
      )}
      <p className={styles.inputNotice} role="status">
        {notice}
      </p>
    </div>
  );
}

/** Banner and facts: re-rendered only when the character data changes (not on clock ticks). */
const Banner = memo(function Banner({ data }: { data: Character }) {
  const position = positionOf(data);
  return (
    <CharacterBanner
      url={data.imageUrl}
      name={data.characterName}
      identity={
        <>
          <p className={styles.bannerKicker}>
            {data.serverName} · {data.className}
          </p>
          <div className={styles.bannerNameRow}>
            <h1 className={styles.bannerName}>{data.characterName}</h1>
            <BannerFavorite name={data.characterName} image={data.imageUrl} />
          </div>
          {data.title && (
            <p className={styles.bannerTitle}>{data.title}</p>
          )}
          <dl className={styles.bannerMetrics}>
            <div>
              <dt>아이템</dt>
              <dd>{number(data.itemLevel)}</dd>
            </div>
            <div>
              <dt>전투력</dt>
              <dd data-position={position ?? undefined}>
                {/* Final value at once, no count-up (user, 23:17: the number "moved"). */}
                {number(data.combatPower)}
              </dd>
            </div>
            <div>
              <dt>전투</dt>
              <dd>{level(data.characterLevel)}</dd>
            </div>
            <div>
              <dt>원정대</dt>
              <dd>{level(data.expeditionLevel)}</dd>
            </div>
          </dl>
          <BannerRank name={data.characterName} />
        </>
      }
      facts={
        <dl className={styles.bannerFacts}>
          {position && (
            <>
              <dt>포지션</dt>
              <dd data-position={position}>
                {position === "SUPPORT" ? "서포터" : "딜러"}
                {data.analysis.positionEvidence && (
                  <small className={styles.evidenceNote}>
                    {data.analysis.positionEvidence}
                  </small>
                )}
              </dd>
            </>
          )}
          <dt>길드</dt>
          <dd>
            {text(data.guildName)}
            {data.guildName && data.guildMemberGrade && (
              <small className={styles.evidenceNote}>
                {data.guildMemberGrade}
              </small>
            )}
          </dd>
          {data.townName && (
            <>
              <dt>영지</dt>
              <dd>
                {data.townName}
                {data.townLevel != null && (
                  <small className={styles.evidenceNote}>
                    Lv.{data.townLevel}
                  </small>
                )}
              </dd>
            </>
          )}
          {data.honorPoint != null && (
            <>
              <dt>명예</dt>
              <dd>{number(data.honorPoint)}</dd>
            </>
          )}
          <dt>칭호</dt>
          <dd>{text(data.title)}</dd>
          <dt>마지막 갱신</dt>
          <dd>
            <time dateTime={data.fetchedAt}>
              {kstTime(data.fetchedAt)}
            </time>
          </dd>
        </dl>
      }
    />
  );
});

function CharacterContent({
  name,
  initialError,
  renderedAt,
  byok = false,
  late = false,
}: {
  name: string;
  initialError?: QueryFailure;
  renderedAt: number;
  byok?: boolean;
  /** This view streamed in after the first HTML (the loading-screen path): it wakes on its own, after the page (#2576). */
  late?: boolean;
}) {
  const tab = tabOf(
    useSearchParams().get("tab"),
    useContext(SettingCheckEnabled),
    useContext(SimulatorEnabled),
    useContext(SpecUpEnabled),
    useContext(GuildTabEnabled),
  );
  useTabTop(tab);
  // Tabs already shown on this character's visit: their charts come back
  // drawn, not drawn again (motion rule 10-31, as on /stats). Marked when
  // left, so the first draw is never cut short.
  const [shown, setShown] = useState<{ name: string; tab: TabId; left: ReadonlySet<TabId> }>(() => ({
    name,
    tab,
    left: new Set(),
  }));
  if (shown.name !== name) setShown({ name, tab, left: new Set() });
  else if (shown.tab !== tab) setShown({ name, tab, left: new Set(shown.left).add(shown.tab) });
  const [now, setNow] = useState(renderedAt);
  const [refreshed, setRefreshed] = useState(false);
  const query = useQuery({
    queryKey: ["character", name],
    queryFn: ({ signal }) => fetchCharacter(name, signal),
    enabled: false,
    retry: false,
    staleTime: 60_000,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const client = useQueryClient();
  const envelope = query.data;
  const data = envelope?.data;
  const error =
    query.error instanceof CharacterQueryError
      ? query.error.info
      : !refreshed
        ? initialError
        : undefined;
  // The official API's error on a maintenance day the official notices name (only when this page already holds
  // them): its own copy and the notice (Wave C #20). Else the plain official-server copy.
  const maintenanceNotice = useMaintenanceToday(now);
  const maintenance = error?.code === "LOST_ARK_API_ERROR" ? maintenanceNotice : null;
  const copy = maintenance ? MAINTENANCE_DAY_COPY : error ? failureCopy(error) : null;
  const noticeLink = maintenance?.url && (
    <a href={maintenance.url} target="_blank" rel="noreferrer" className={`${styles.ownKey} hit-44`}>
      점검 공지 보기<span className="sr-only"> (새 창)</span>
    </a>
  );
  const limited = error?.code === RATE_LIMITED;
  // The site-wide share ran out (not this visitor's own): the user's own key
  // can still answer (BYOK, PM 총괄 placement).
  const ownKey = byok && limited && error?.limit !== "client" && (
    <Link href="/settings/api-key" className={`${styles.ownKey} hit-44`}>
      내 API 키로 조회하기
    </Link>
  );
  const rateLimitSeconds = error?.retryAt
    ? Math.max(0, Math.ceil((error.retryAt - now) / 1000))
    : 0;
  const invalidName = !!characterNameError(name);
  // Tick every second while any countdown is visible (refresh cooldown or 429).
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  async function refresh() {
    if (query.isFetching || rateLimitSeconds > 0 || invalidName) return;
    // 갱신 brings the rank too (PM 총괄 12-08, #2501): a tab switch no longer draws the page again on the server, so
    // this press is the page's way to a newer rank. Only on a drawn character (its banner and panel show the rank),
    // beside the character ask, never waited on: a new answer replaces the shown one; a failed one leaves it, with no
    // error text (it never touches the query's own state).
    // Under the character's own spelling, as the banner and the panel read it (the address may differ in case or form).
    if (data)
      void fetchRank(data.characterName, AbortSignal.timeout(10_000)).then(
        (rank) => client.setQueryData(["character-rank", data.characterName], rank),
        () => undefined,
      );
    await query.refetch();
    setRefreshed(true);
    setNow(Date.now());
  }
  // Remember successful searches for the home page's recent list (browser only).
  const seen = data
    ? {
        name: data.characterName,
        server: data.serverName,
        className: data.className,
        itemLevel: data.itemLevel,
        combatPower: data.combatPower,
        image: data.imageUrl,
      }
    : null;
  useEffect(() => {
    if (!seen) return;
    recordRecent(seen);
    // A favourite's dropdown row takes the image seen here too.
    refreshFavoriteImage(seen.name, seen.image);
    // Record once per character and refresh, not on every re-render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seen?.name, seen?.itemLevel, seen?.combatPower, seen?.image]);

  // `data-lk-late` (#2576): presses inside this late part are pressed again once WokeReplay commits. Keep this part
  // free of a Suspense or dynamic({ loading }) that is drawn at server time: a button inside it would wake after
  // WokeReplay, and a replayed press would land on a button that is still asleep. The one `__lkLateWoken` flag also
  // assumes one late part per page; with a second one, mark each part on its own (for example data-lk-woke).
  return (
    <div className={styles.page} data-lk-late={late ? "" : undefined}>
      {late && <WokeReplay />}
      <a className={styles.skip} href="#character-main">
        본문으로 건너뛰기
      </a>
      <SiteHeader>
        <SearchBox name={name} />
      </SiteHeader>
      <main id="character-main">
        {data && envelope ? (
          <>
            <Banner data={data} />
            <KrakenScoreStrip score={data.krakenScore} />
            <TabBar
              name={name}
              tab={tab}
              data={data}
              now={now}
              fetching={query.isFetching}
              rateLimitSeconds={rateLimitSeconds}
              onRefresh={refresh}
            />
            <div aria-live="polite" className={styles.queryStatus}>
              {query.isFetching
                ? "캐릭터 정보를 갱신하고 있어요. 기존 정보는 그대로 유지돼요."
                : refreshed && !error
                  ? "갱신이 완료됐어요."
                  : ""}
            </div>
            {copy && (
              <div className={styles.bandNotice}>
                <div role="alert">
                  <strong>{copy.title}</strong>
                  <p>{copy.text} 마지막으로 조회한 정보를 표시하고 있어요.</p>
                </div>
                {limited && <RateLimitNote seconds={rateLimitSeconds} buttonCounts />}
                {ownKey}
                {noticeLink}
              </div>
            )}
            <Entrance tab={tab}>
              <TabPanel tab={tab} data={data} envelope={envelope} drawn={shown.left.has(tab)} />
            </Entrance>
          </>
        ) : (
          <div className={styles.main}>
            <Link href="/" className={styles.back}>
              <ArrowLeft size={14} /> 캐릭터 검색으로
            </Link>
            <div className={styles.hero} data-empty="">
              <div className={styles.identity}>
                <p className={styles.eyebrow}>캐릭터 정보</p>
                <h1>{name || "캐릭터 조회"}</h1>
                <p>현재 상태부터, 다음 선택까지.</p>
              </div>
              {!invalidName && (
                <button
                  type="button"
                  className={styles.refresh}
                  onClick={refresh}
                  disabled={query.isFetching || rateLimitSeconds > 0}
                >
                  {query.isFetching ? <InlineOrb /> : <RefreshArrow size={15} />}
                  {query.isFetching
                    ? "조회 중"
                    : rateLimitSeconds > 0
                      ? `${rateLimitSeconds}초 뒤 다시 조회`
                      : "다시 시도"}
                </button>
              )}
            </div>
            <div aria-live="polite" className={styles.queryStatus}>
              {query.isFetching ? "캐릭터 정보를 조회하고 있어요." : ""}
            </div>
            {copy && (
              <div className={styles.error}>
                <BotNote mood={error?.code === "CHARACTER_NOT_FOUND" || error?.code === "INVALID_REQUEST" ? "puzzled" : "asleep"}>
                  <div role="alert">
                    <h2>{copy.title}</h2>
                    <p>{copy.text}</p>
                  </div>
                </BotNote>
                {limited && <RateLimitNote seconds={rateLimitSeconds} buttonCounts />}
                {ownKey}
                {noticeLink}
              </div>
            )}
            <div className={styles.noData}>
              <p>조회가 완료되면 장비와 세팅, 근거 데이터를 함께 볼 수 있어요.</p>
              <Link href="/about#preview">
                예시 화면 살펴보기 <ArrowRight size={15} />
              </Link>
            </div>
          </div>
        )}
      </main>
      <footer className={styles.footer}>
        공식 전투정보실 데이터 기반
      </footer>
    </div>
  );
}

export function CharacterView({
  receipt = true,
  cardsPaused = false,
  rankMissing = false,
  settingCheck = true,
  simulator = true,
  karmaSim = false,
  armorSim = false,
  gemSim = false,
  gemRanking = false,
  specUp = true,
  specUpPath = true,
  specUpAvatar = false,
  specUpParts = NO_SPEC_UP_PARTS,
  armoryPage = true,
  titleStats = true,
  critSpeed = true,
  guildTab = true,
  rankHistory = false,
  characterEfficiency = true,
  simRemovedKinds = NO_REMOVED,
  handed,
  ...props
}: {
  name: string;
  initialError?: QueryFailure;
  renderedAt: number;
  /** RECEIPT_TOOL on this deployment (server flag). */
  receipt?: boolean;
  /** WEB_PAUSED_TOOLS lists card-collection (server flag, 2부 day): 원정대 카드 기록 says why instead. */
  cardsPaused?: boolean;
  /** The server's own rank answer was 404 STATS_CHARACTER_NOT_OBSERVED (rank-missing.ts). */
  rankMissing?: boolean;
  /** SETTING_CHECK_TAB on this deployment (server flag). */
  settingCheck?: boolean;
  /** COMBAT_POWER_SIM on this deployment (server flag). */
  simulator?: boolean;
  /** KARMA_SIM on this deployment (server flag): the simulator's 깨달음 카르마 레벨 field and karma steps. */
  karmaSim?: boolean;
  /** ARMOR_CP_SIM on this deployment (server flag): armour 재련 · 상급 재련 in the simulator and spec-up hand-offs. */
  armorSim?: boolean;
  /** ARK_GEM_SIM on this deployment (server flag): 아크 그리드 젬 바꾸기 in the simulator (api #1079). */
  gemSim?: boolean;
  /** GEM_RANKING on this deployment (server flag): 젬 가공 순위 in the simulator (M49 phase 2, web #1969). */
  gemRanking?: boolean;
  /** SPEC_UP_GUIDE on this deployment (server flag). */
  specUp?: boolean;
  /** SPEC_UP_PATH on this deployment (server flag): the 추천 순서 section. */
  specUpPath?: boolean;
  /** SPEC_UP_AVATAR_GRADE on this deployment (server flag, fail-closed): 아바타 등급 rows in the 스펙업 list. */
  specUpAvatar?: boolean;
  /** SPEC_UP_AVATAR_COST · SPEC_UP_AVATAR_SCORE · SPEC_UP_SUPPORT_CORE_COST (server flags, fail-closed): api #1315 · #1319 · #1321 in the 스펙업 list. */
  specUpParts?: SpecUpPartsFlags;
  /** ARMORY_PAGE on this deployment (server flag). */
  armoryPage?: boolean;
  /** TITLE_STATS on this deployment (server flag): roster title shares. */
  titleStats?: boolean;
  /** CRIT_SPEED_TOOL on this deployment (server flag): the 분석 menu link. */
  critSpeed?: boolean;
  /** GUILD_TAB on this deployment (server flag): the guild tab. */
  guildTab?: boolean;
  /** RANK_HISTORY on this deployment (server flag, fail-closed): the 통계 tab's 순위 기록 (api #1307). */
  rankHistory?: boolean;
  /** CHARACTER_EFFICIENCY on this deployment (server flag): 아크 그리드·팔찌 효율 rows. */
  characterEfficiency?: boolean;
  /** BYOK on this deployment (server flag): the shared-quota notice links to /settings/api-key. */
  byok?: boolean;
  /** WEB_REMOVED_KINDS on this deployment (server flag, 2부 day): the simulator kinds hidden in its tab. */
  simRemovedKinds?: readonly SimRemovable[];
  /** Parts the server asked for that were not in when the page went out; their answers follow (handed-parts.tsx). */
  handed?: HandedParts;
  /** Streamed in after the first HTML, after the loading screen (#2576): see CharacterContent. */
  late?: boolean;
}) {
  // Kept per load: a refresh or same-name navigation (same key) brings new parts and gets a new take (takeFor).
  const [held, setHeld] = useState(() => takeFor(undefined, handed));
  const current = takeFor(held, handed);
  if (current !== held) setHeld(current);
  const take = current.take;
  return (
    <ReceiptEnabled.Provider value={receipt}>
      <SettingCheckEnabled.Provider value={settingCheck}>
        <SimulatorEnabled.Provider value={simulator}>
          <KarmaSimEnabled.Provider value={karmaSim}>
          <ArmorSimEnabled.Provider value={armorSim}>
          <GemSimEnabled.Provider value={gemSim}>
          <GemRankingEnabled.Provider value={gemRanking}>
          <SimRemovedKinds.Provider value={simRemovedKinds}>
          <SpecUpEnabled.Provider value={specUp}>
          <SpecUpPathEnabled.Provider value={specUpPath}>
          <SpecUpAvatarEnabled.Provider value={specUpAvatar}>
          <SpecUpParts.Provider value={specUpParts}>
            <ArmoryPageEnabled.Provider value={armoryPage}>
              <TitleStatsEnabled.Provider value={titleStats}>
                <CritSpeedEnabled.Provider value={critSpeed}>
                  <GuildTabEnabled.Provider value={guildTab}>
                    <RankHistoryEnabled.Provider value={rankHistory}>
                    <CharacterEfficiencyEnabled.Provider value={characterEfficiency}>
                      <CardsPaused.Provider value={cardsPaused}>
                      <RankMissing.Provider value={rankMissing}>
                      <HandedProvider value={take}>
                        <LandingMotion>
                          {/* One tooltip group for the page (banner, tabs, rank cells), as the root's was. */}
                          <TooltipProvider>
                            <CharacterContent {...props} />
                          </TooltipProvider>
                        </LandingMotion>
                      </HandedProvider>
                      </RankMissing.Provider>
                      </CardsPaused.Provider>
                    </CharacterEfficiencyEnabled.Provider>
                    </RankHistoryEnabled.Provider>
                  </GuildTabEnabled.Provider>
                </CritSpeedEnabled.Provider>
              </TitleStatsEnabled.Provider>
            </ArmoryPageEnabled.Provider>
          </SpecUpParts.Provider>
          </SpecUpAvatarEnabled.Provider>
          </SpecUpPathEnabled.Provider>
          </SpecUpEnabled.Provider>
          </SimRemovedKinds.Provider>
          </GemRankingEnabled.Provider>
          </GemSimEnabled.Provider>
          </ArmorSimEnabled.Provider>
          </KarmaSimEnabled.Provider>
        </SimulatorEnabled.Provider>
      </SettingCheckEnabled.Provider>
    </ReceiptEnabled.Provider>
  );
}
