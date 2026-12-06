// Site-wide menu: every feature LOAKraken absorbs from the other Lost Ark
// sites, grouped the way those sites group them. Items without `href` are
// planned and render as "준비 중" (not links).
export type NavLink = {
  label: string;
  description: string;
  href?: string;
  /** Shown only when this runtime flag is on (lib/tools/flags.ts, /api/flags). */
  flag?: NavFlag;
  /** A fuller description, used while that flag is on (a hub that holds a flagged tab names it only then). */
  flagged?: { flag: NavFlag; description: string };
};
export type NavFlag = "critSpeed" | "combatPower" | "accessorySearch" | "priceAlerts" | "hellReward" | "braceletSim";
export type NavFlags = Partial<Record<NavFlag, boolean>> & {
  /** WEB_PAUSED_TOOLS (2부 day): tool pages the site menu leaves out (lib/paused-tools); the hub tab rows keep them. */
  paused?: string[];
};
/** The entry's description under these flags: its fuller one while that flag is on. */
export const describedLink = <L extends NavLink>(link: L, flags: NavFlags): L =>
  link.flagged && flags[link.flagged.flag] === true ? { ...link, description: link.flagged.description } : link;
export type NavSection = {
  id: string;
  label: string;
  /** Pathname prefixes that mark this section as the current one. */
  match?: string[];
  /**
   * The section's own overview page: a link under the panel title on
   * desktop and the first entry of the section in the mobile sheet, so the
   * group columns hold only the tools themselves.
   */
  all?: { label: string; description: string; href: string };
  /** Mobile sheet shows the group titles too (a long section split into groups). */
  sheetGroups?: boolean;
  /**
   * A section with one page only: the bar shows it as a plain link (no
   * panel), the mobile sheet as its one entry (user 11-08, 소개).
   */
  link?: NavLink & { href: string };
  /** A group whose title links to its hub page (the hub's first tab). */
  groups: { title: string; href?: string; links: NavLink[] }[];
  /**
   * Pages reached by a hub's tabs: not rows in the menu (user 11-01, one
   * entry per hub), but still found by the header search.
   */
  search?: NavLink[];
};

export const NAV_SECTIONS: NavSection[] = [
  {
    // One page in the menu (user 11-08): 소개 opens the intro directly. The
    // page's other parts are no rows, but the header search still finds them.
    id: "about",
    label: "소개",
    link: { label: "서비스 소개", description: "흩어진 정보를 한 곳에서", href: "/about#intro" },
    groups: [],
    search: [
      { label: "서비스 소개", description: "흩어진 정보를 한 곳에서", href: "/about#intro" },
      { label: "캐릭터 미리보기", description: "예시 데이터로 보는 화면", href: "/about#preview" },
      { label: "근거 보기", description: "결과마다 원본 데이터를 함께", href: "/about#evidence" },
      { label: "로드맵", description: "흡수 중인 기능과 순서", href: "/about#roadmap" },
    ],
  },
  {
    id: "character",
    label: "캐릭터",
    match: ["/character", "/multi-search"],
    groups: [
      {
        title: "조회",
        links: [
          { label: "캐릭터 검색", description: "장비·스킬·아크 패시브·내실", href: "/" },
          { label: "멀티서치", description: "여러 캐릭터를 나란히 비교", href: "/multi-search" },
          { label: "길드", description: "길드원 세팅 한눈에" },
        ],
      },
    ],
  },
  {
    id: "market",
    label: "시세",
    match: ["/market", "/tools/accessory-search"],
    // One hub (user 11-01: the menu listed every tab again); its pages are the
    // tabs of HUBS.market.
    groups: [
      {
        title: "거래소·경매장",
        links: [{ label: "거래소 시세", description: "거래소·보석·장신구 시세와 재료 견적", href: "/market" }],
      },
    ],
    search: [
      { label: "재료 구매 견적", description: "필요한 만큼, 지금 시세로", href: "/market/quote" },
      { label: "시세 알림", description: "정한 가격이 되면 브라우저 알림", href: "/market/alerts", flag: "priceAlerts" },
      { label: "보석 시세", description: "겁화·작열 레벨별 최저가와 매물", href: "/market/gems" },
      { label: "장신구 시세", description: "연마 효과 등급 조합별 최저가와 매물", href: "/market/accessories" },
      { label: "장신구 매물 검색", description: "연마 효과·깨달음·힘민지 범위로 매물 찾기", href: "/market/accessories/search", flag: "accessorySearch" },
    ],
  },
  {
    id: "tools",
    label: "성장 도구",
    // "/tools$": the tool list itself (exact; a bare prefix would also take the
    // tools filed under other menus, such as /tools/accessory-search).
    match: ["/tools$", "/tools/combat-power", "/tools/refining", "/tools/crit-speed", "/tools/bracelet", "/tools/auction", "/tools/loa-shop", "/tools/abidos-craft", "/tools/life-energy", "/tools/shop-exchange", "/tools/raid-rewards", "/tools/more-reward", "/tools/hell-reward", "/tools/contribution", "/tools/raid-cheatsheet"],
    all: { label: "도구 전체 보기", description: "모든 성장 도구를 한눈에", href: "/tools" },
    // The three hubs by the job the user comes with (user 10-25: grow the
    // character, prepare the week's raids, earn or save gold); each tool is a
    // tab inside its hub (user 11-01: no per-tool rows in the menu).
    // Descriptions name only tabs that are never behind a flag.
    groups: [
      {
        title: "도구 묶음",
        links: [
          { label: "캐릭터 성장", description: "재련 기대 비용과 성장 계산", href: "/tools/refining" },
          {
            label: "레이드",
            description: "보상표·더보기 손익·경매 입찰가·기여도·컨닝페이퍼",
            href: "/tools/raid-rewards",
            // QA v0.3.11: the hub's 지옥 · 나락 tab named too, while it is on ('과', PM 총괄: in a '·' list '지옥 · 나락' read as two).
            flagged: { flag: "hellReward", description: "보상표·더보기 손익·지옥과 나락 보상·경매 입찰가·기여도·컨닝페이퍼" },
          },
          { label: "골드 효율", description: "로아샵·아비도스 제작·생명의 기운·상점 교환", href: "/tools/loa-shop" },
        ],
      },
      {
        title: "추천",
        links: [{ label: "젬 가공", description: "화면 인식으로 가공 선택 추천" }],
      },
    ],
    search: [
      // 사용자 지적(PM-프론트 21:27): the simulator must be findable.
      { label: "전투력 시뮬레이터", description: "무엇을 바꾸면 전투력이 얼마나 오르는지", href: "/tools/combat-power", flag: "combatPower" },
      { label: "재련 기대 비용", description: "목표 단계까지 확률과 골드", href: "/tools/refining" },
      { label: "치적·뭉가·음돌", description: "치명·신속 목표까지 필요한 스탯", href: "/tools/crit-speed", flag: "critSpeed" },
      { label: "팔찌 효과 시뮬레이터", description: "T4 팔찌 부여·변환을 공식 확률로", href: "/tools/bracelet", flag: "braceletSim" },
      { label: "레이드 보상표", description: "관문별 골드·더보기 비용", href: "/tools/raid-rewards" },
      { label: "더보기 손익", description: "관문마다 더보기가 남는지 지금 시세로", href: "/tools/more-reward" },
      { label: "지옥 · 나락 보상", description: "열쇠 단계별 고정 보상을 지금 시세로", href: "/tools/hell-reward", flag: "hellReward" },
      { label: "경매 입찰가", description: "파티 인원별 손익 분기와 선점가", href: "/tools/auction" },
      { label: "기여도 계산기", description: "내 피해량이 관문 기준에서 어디쯤인지", href: "/tools/contribution" },
      { label: "레이드 컨닝페이퍼", description: "관문마다 주요 패턴과 대응", href: "/tools/raid-cheatsheet" },
      { label: "로아샵 효율", description: "상점 패키지 구성품을 지금 시세로", href: "/tools/loa-shop" },
      { label: "아비도스 제작 손익", description: "융화 재료 1회 제작 비용과 손익", href: "/tools/abidos-craft" },
      { label: "생명의 기운 효율", description: "생활 스킬마다 생명의 기운으로 버는 골드", href: "/tools/life-energy" },
      { label: "상점 교환 효율", description: "상시 상점에서 재화 1개로 얻는 골드 가치", href: "/tools/shop-exchange" },
    ],
  },
  {
    id: "schedule",
    label: "일정",
    match: ["/schedule", "/news", "/tools/homework"],
    groups: [
      {
        title: "오늘",
        links: [
          { label: "주간 일정", description: "모험 섬·카오스게이트·필드 보스·섬·항해·로웬", href: "/schedule" },
          { label: "공지·이벤트", description: "공지·패치 이력·진행 중인 이벤트", href: "/news" },
        ],
      },
      {
        title: "내 진행",
        links: [{ label: "숙제 체크", description: "원정대 일일·주간 숙제", href: "/tools/homework" }],
      },
    ],
  },
  {
    id: "stats",
    label: "통계",
    // 랭킹 moved here from 캐릭터 (user 11-03); its URL stays /rankings.
    match: ["/stats", "/rankings"],
    groups: [
      {
        title: "분포",
        // ONE entry for /stats (user 11-01, asked twice): its tabs live on the
        // page. 랭킹 below is a page of its own, not one of those tabs.
        links: [{ label: "전체 통계", description: "직업·전투력 분포·최고 전투력·서버를 탭으로", href: "/stats" }],
      },
      {
        title: "순위",
        links: [{ label: "랭킹", description: "전투력·아이템 레벨 순위와 백분위", href: "/rankings" }],
      },
    ],
    search: [
      { label: "직업 통계", description: "직업별 인원과 전투력 분위", href: "/stats" },
      { label: "전투력·레벨 분포", description: "내 값은 상위 몇 %인지", href: "/stats?tab=distribution" },
      { label: "서버 통계", description: "서버별 인원과 중앙값", href: "/stats?tab=servers" },
    ],
  },
];

/**
 * A site menu entry's address under WEB_PAUSED_TOOLS (2부 day, PM 총괄 12-04): a paused tool's page is left out (null),
 * and a hub's entry (its first tab's address) opens the hub's first tab still running instead, or is left out when none
 * is. The menu is closed while the flags load (nav-flags.ts), so nothing moves; the hub tab rows keep paused tabs.
 */
export function menuHref(href: string, flags: NavFlags): string | null {
  const paused = flags.paused ?? [];
  if (!paused.includes(href)) return href;
  const hub = Object.values(HUBS).find((h) => h.tabs[0]?.href === href);
  const next = hub?.tabs.find((tab) => !paused.includes(tab.href) && (!tab.flag || flags[tab.flag] === true));
  return next?.href ?? null;
}

export function sectionOf(pathname: string) {
  return (
    NAV_SECTIONS.find((section) =>
      section.match?.some((prefix) =>
        prefix.endsWith("$") ? pathname === prefix.slice(0, -1) : pathname.startsWith(prefix),
      ),
    )?.id ?? null
  );
}

/**
 * Pages that do one kind of job, shown as one page with tabs (사용자 승인
 * 10-26, 메뉴 합치기): each tab is a page of its own (own URL, title and
 * canonical), linked from a tab row under the page title. Flagged tabs come
 * last, so the ones on screen never move when they appear.
 */
/** `also`: other pages of the same tab (a view inside it), marked as this tab. */
export type HubTab = { label: string; href: string; flag?: NavFlag; also?: string[] };
export type HubId = "market" | "raid" | "gold" | "growth";
export const HUBS: Record<HubId, { label: string; tabs: HubTab[] }> = {
  market: {
    label: "시세",
    tabs: [
      // Exchange categories, 보석 and 장신구 share one category row under it (user 11-12), so one
      // tab covers all three pages (and the accessory search, a view of 장신구).
      {
        label: "품목 시세",
        href: "/market",
        also: ["/market/gems", "/market/accessories", "/market/accessories/search"],
      },
      { label: "재료 견적", href: "/market/quote" },
      { label: "시세 알림", href: "/market/alerts", flag: "priceAlerts" },
    ],
  },
  raid: {
    label: "레이드",
    tabs: [
      { label: "보상표", href: "/tools/raid-rewards" },
      { label: "더보기 손익", href: "/tools/more-reward" },
      { label: "경매 입찰가", href: "/tools/auction" },
      { label: "기여도", href: "/tools/contribution" },
      { label: "컨닝페이퍼", href: "/tools/raid-cheatsheet" },
      // Flagged: last, so the tabs on screen never move when it joins.
      { label: "지옥 · 나락", href: "/tools/hell-reward", flag: "hellReward" },
    ],
  },
  gold: {
    label: "골드 효율",
    tabs: [
      { label: "로아샵", href: "/tools/loa-shop" },
      { label: "아비도스 제작", href: "/tools/abidos-craft" },
      { label: "생명의 기운", href: "/tools/life-energy" },
      { label: "상점 교환", href: "/tools/shop-exchange" },
    ],
  },
  growth: {
    label: "캐릭터 성장",
    tabs: [
      { label: "재련", href: "/tools/refining" },
      { label: "전투력 시뮬레이터", href: "/tools/combat-power", flag: "combatPower" },
      { label: "치적·뭉가·음돌", href: "/tools/crit-speed", flag: "critSpeed" },
      // Flagged: last, so the tabs on screen never move when it joins.
      { label: "팔찌 효과", href: "/tools/bracelet", flag: "braceletSim" },
    ],
  },
};