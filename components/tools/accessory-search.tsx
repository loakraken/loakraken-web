"use client";

import { HubTabs } from "@/components/site/hub-tabs";
import { AccessoryViews } from "@/components/market/accessory-views";
// T4 악세 경매 검색기 (checklist N13, backend #431). Conditions go to the
// backend, which reads the official auction house; the list shows each
// listing as the official answer has it. The official count is not shown as
// a total (the main-stat filter runs after it), a partial page range says so,
// and nothing names a source (사용자 결정 10-12).
import { useEffect, useId, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Diamonds } from "@/components/ui/icons/diamonds";
import { SiteHeader } from "@/components/site/site-header";
import { Select } from "@/components/ui/select";
import { SegmentedControl, SegmentedItem } from "@/components/ui/segmented-control";
import { failureOf, rateLimitCopy, secondsUntil, retryLabel, RATE_LIMITED } from "@/lib/api/rate-limit";
import { AccessorySearchError, postAccessorySearch } from "@/lib/accessory-search/client";
import {
  ENLIGHTENMENT_MAX,
  GRADES,
  LEVELS,
  OPTIONS_BY,
  POLISH_OPTIONS,
  ROLES,
  SLOTS,
  coverageText,
  levelLabel,
  polishValue,
  type Grade,
  type Level,
  type PolishOption,
  type Role,
  type SearchItem,
  type SearchRequest,
  type Slot,
} from "@/lib/accessory-search/model";
import { koreanGold } from "@/lib/spec-up/model";
import {
  ACCESSORY_ANY,
  ACCESSORY_ENLIGHTENMENT_CODEC,
  ACCESSORY_GRADE_CODEC,
  ACCESSORY_OFF,
  ACCESSORY_POLISH_CODEC,
  ACCESSORY_QUALITY_CODEC,
  ACCESSORY_QUALITY_STEPS,
  ACCESSORY_RANGE_CODEC,
  ACCESSORY_RANGE_STEPS,
  ACCESSORY_ROLE_CODEC,
  ACCESSORY_SLOT_CODEC,
  type PolishPicks,
} from "@/lib/tools/accessory-url";
import { useUrlState } from "@/lib/tools/url-state";
import type { WebRemovable } from "@/lib/removed-kinds";
import { AccessoryCard } from "./accessory-detail";
import { DetailPanel, RowExpander } from "@/components/market/listing-detail";
import quote from "./material-quote.module.css";
import styles from "./accessory-search.module.css";
import { lazyDateFormat } from "@/lib/time/lazy-format";

const ANY = ACCESSORY_ANY;
const OFF = ACCESSORY_OFF;
const RANGE_STEPS = ACCESSORY_RANGE_STEPS;
const QUALITY_STEPS = ACCESSORY_QUALITY_STEPS;
/** Nothing removed (WEB_REMOVED_KINDS empty or unset). */
const NO_REMOVED: readonly WebRemovable[] = [];

const kst = lazyDateFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** Seconds until retryAt for the shared 429 notice or a busy 503, ticking. */
function useWait(error: unknown) {
  const failure = failureOf(error);
  const waits = failure?.code === RATE_LIMITED || failure?.code === "MARKET_SEARCH_BUSY";
  const retryAt = waits ? failure?.retryAt : undefined;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!retryAt) return;
    const tick = () => {
      const current = Date.now();
      setNow(current);
      if (current >= retryAt) clearInterval(timer);
    };
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [retryAt]);
  return { code: failure?.code ?? null, seconds: secondsUntil(retryAt, now) };
}

function failureCopy(code: string | null, limit?: "client", noPolish = false) {
  switch (code) {
    case RATE_LIMITED:
      return rateLimitCopy({ limit });
    case "MARKET_SEARCH_BUSY":
      return { title: "검색이 몰리고 있어요", text: "잠시 뒤 다시 검색해 주세요." };
    case "NOT_FOUND":
      return { title: "장신구 매물 검색은 아직 열리지 않았어요", text: "준비가 끝나면 이 화면에서 바로 검색할 수 있어요." };
    case "INVALID_AUCTION_FILTER":
    case "INVALID_REQUEST":
      return { title: "이 조건으로는 검색할 수 없어요", text: noPolish ? "범위를 넘는 값이 있는지 확인해 주세요." : "부위에 붙지 않는 연마 효과나 범위를 넘는 값이 있는지 확인해 주세요." };
    default:
      return { title: "검색하지 못했어요", text: "잠시 뒤 다시 시도해 주세요." };
  }
}

export function AccessorySearchTool({
  removed = NO_REMOVED,
}: {
  /** WEB_REMOVED_KINDS (2부 day): POLISH drops the 연마 효과 filters, the request's polish lines and the listings' 연마 lines. */
  removed?: readonly WebRemovable[];
} = {}) {
  // The conditions are kept in the address (M51 follow-up, PM 총괄 11-22): reload, back and a shared link come back
  // to them. Not the search: it reads the auction, so the user presses 검색 (lib/tools/accessory-url.ts).
  const [slot, setSlot] = useUrlState<Slot>("slot", "NECKLACE", ACCESSORY_SLOT_CODEC);
  const [grade, setGrade] = useUrlState<Grade>("grade", "ANCIENT", ACCESSORY_GRADE_CODEC);
  const [role, setRole] = useUrlState<Role>("role", "DEALER", ACCESSORY_ROLE_CODEC);
  const [polish, setPolish] = useUrlState<PolishPicks>("polish", {}, ACCESSORY_POLISH_CODEC);
  const [enlightenment, setEnlightenment] = useUrlState<string>("enl", ANY, ACCESSORY_ENLIGHTENMENT_CODEC);
  const [range, setRange] = useUrlState<string>("range", ANY, ACCESSORY_RANGE_CODEC);
  const [quality, setQuality] = useUrlState<string>("quality", ANY, ACCESSORY_QUALITY_CODEC);
  const [request, setRequest] = useState<SearchRequest | null>(null);

  const noPolish = removed.includes("POLISH");
  // 2부 day (EQUIPMENT_QUALITY, PM 총괄 12-02): the update removes 품질, so no 품질 최소 and an old link's ?quality= goes.
  const noQuality = removed.includes("EQUIPMENT_QUALITY");
  if (noQuality && quality !== ANY) setQuality(ANY);
  const options = OPTIONS_BY[role][slot];
  const enlightenmentMax = ENLIGHTENMENT_MAX[grade][slot];
  // The address holds what this slot, role and grade take (codex #1925 P3): a polish effect the slot does not carry
  // for the role is dropped (every one on 2부 day: an old link's ?polish= goes), and 깨달음 최소 comes down to the top.
  // Adjusting state while rendering (guarded, so it settles in one pass); useUrlState then writes the address.
  if (Object.keys(polish).some((option) => noPolish || !options.includes(option as PolishOption)))
    setPolish(noPolish ? {} : Object.fromEntries(Object.entries(polish).filter(([option]) => options.includes(option as PolishOption))));
  if (enlightenment !== ANY && Number(enlightenment) > enlightenmentMax) setEnlightenment(String(enlightenmentMax));

  const search = useInfiniteQuery({
    queryKey: ["accessory-search", request],
    queryFn: ({ pageParam, signal }) => postAccessorySearch({ ...request!, page: pageParam }, signal),
    initialPageParam: 1,
    getNextPageParam: (last) => last.data.nextPage ?? undefined,
    enabled: request !== null,
    staleTime: 120_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const wait = useWait(search.error);
  const pages = search.data?.pages ?? [];
  const items = pages.flatMap((page) => page.data.items);
  const last = pages.at(-1)?.data;
  const pagesRead = pages.reduce((sum, page) => sum + page.data.scannedPages, 0);
  const failure = search.error instanceof AccessorySearchError ? search.error.info.code : search.error ? "ERROR" : null;
  const limitKind = search.error instanceof AccessorySearchError ? search.error.info.limit : undefined;
  const busy = search.isFetching || wait.seconds > 0;

  const submit = () => {
    if (busy) return;
    const lines = (noPolish ? [] : options).flatMap((option) => {
      const value = polish[option] ?? OFF;
      if (value === OFF) return [];
      return [{ option, level: value === ANY ? null : value }];
    });
    setRequest({
      slot,
      grade,
      polish: lines,
      enlightenmentMin: enlightenment === ANY ? null : Math.min(Number(enlightenment), enlightenmentMax),
      mainStatRangeMinPct: range === ANY ? null : Number(range),
      minQuality: noQuality || quality === ANY ? null : Number(quality),
      sort: "BUY_PRICE",
      page: 1,
    });
  };

  return (
    <div className={quote.page}>
      <a className={quote.skip} href="#accessory-main">
        본문으로 건너뛰기
      </a>
      <SiteHeader />
      <main id="accessory-main">
        <section className={quote.hero} aria-labelledby="accessory-heading">
          <p className={quote.heroKicker}>경매장</p>
          <h1 id="accessory-heading">장신구 매물 검색</h1>
          <p className={quote.heroCopy}>{`${noPolish ? "" : "연마 효과·"}깨달음·힘민지 범위로 T4 장신구 매물을 찾아요.`}</p>
          <span className={quote.heroIcon} aria-hidden="true">
            {/* The 장신구 tab's mark, as on its 시세 view (one screen, user 11-02). */}
            <Diamonds size={18} />
          </span>
          <HubTabs hub="market" />
          <AccessoryViews search />
        </section>

        <div className={quote.band}>
          <div className={styles.workspace}>
            <section className={quote.card} aria-labelledby="accessory-conditions">
              <h2 id="accessory-conditions">검색 조건</h2>
              <form
                className={styles.form}
                onSubmit={(event) => {
                  event.preventDefault();
                  submit();
                }}
              >
                <Segment label="부위" value={slot} items={SLOTS} onChange={(v) => setSlot(v as Slot)} />
                <Segment label="등급" value={grade} items={GRADES} onChange={(v) => setGrade(v as Grade)} />
                <Segment label="역할" value={role} items={ROLES} onChange={(v) => setRole(v as Role)} />

                {!noPolish && (
                <fieldset className={styles.polish}>
                  <legend>연마 효과</legend>
                  {/* One row per effect the slot carries for this role (at most two). */}
                  <div className={styles.polishRows}>
                    {options.map((option) => (
                      <Field key={option} label={POLISH_OPTIONS[option].name}>
                        {(id) => (
                          <Select
                            aria-labelledby={id}
                            value={polish[option] ?? OFF}
                            items={[
                              { value: OFF, label: "상관없음" },
                              { value: ANY, label: "붙어 있기만" },
                              ...LEVELS.map((level) => ({ value: level.id, label: `${level.label} 이상` })),
                            ]}
                            onValueChange={(next) =>
                              setPolish((prev) => ({ ...prev, [option]: next as Level | typeof ANY | typeof OFF }))
                            }
                          />
                        )}
                      </Field>
                    ))}
                  </div>
                </fieldset>
                )}

                <div className={styles.numbers} data-no-quality={noQuality || undefined}>
                  <Field label="깨달음 최소">
                    {(id) => (
                      // Keyed by its top step: when the grade or slot shortens the list (13 → 10), the select carried
                      // its old pick across and answered the change with its first item (상관없음), undoing the clamp
                      // above. A new list draws a new select with the clamped value.
                      <Select
                        key={enlightenmentMax}
                        aria-labelledby={id}
                        value={enlightenment === ANY ? ANY : String(Math.min(Number(enlightenment), enlightenmentMax))}
                        items={[
                          { value: ANY, label: "상관없음" },
                          ...Array.from({ length: enlightenmentMax }, (_, i) => ({ value: String(i + 1), label: `${i + 1} 이상` })),
                        ]}
                        onValueChange={setEnlightenment}
                      />
                    )}
                  </Field>
                  <Field label="힘민지 범위 최소">
                    {(id) => (
                      <Select
                        aria-labelledby={id}
                        value={range}
                        items={[{ value: ANY, label: "상관없음" }, ...RANGE_STEPS.map((v) => ({ value: String(v), label: `${v}% 이상` }))]}
                        onValueChange={setRange}
                      />
                    )}
                  </Field>
                  {!noQuality && (
                  <Field label="품질 최소">
                    {(id) => (
                      <Select
                        aria-labelledby={id}
                        value={quality}
                        items={[{ value: ANY, label: "상관없음" }, ...QUALITY_STEPS.map((v) => ({ value: String(v), label: `${v} 이상` }))]}
                        onValueChange={setQuality}
                      />
                    )}
                  </Field>
                  )}
                </div>
                <button type="submit" className={styles.submit} aria-disabled={busy || undefined}>
                  {search.isFetching && !search.isFetchingNextPage ? "검색하는 중…" : "검색"}
                </button>
              </form>
              <p className={quote.caption}>{`즉시 구매가가 낮은 순서로 보여 드려요. 힘민지 범위는 ${noPolish ? "부위별" : "부위와 연마 단계별"} 최솟값~최댓값 중 위치예요.`}</p>
            </section>

            <section className={quote.card} aria-labelledby="accessory-results">
              <h2 id="accessory-results">매물</h2>
              {/* Held lines: the status and coverage never move the list (A7). */}
              <p className={styles.meta} aria-live="polite">
                {last ? `${kst.format(new Date(last.observedAt))} 조회` : ""}
                {last && coverageText(last, pagesRead) ? ` · ${coverageText(last, pagesRead)}` : ""}
              </p>
              <div aria-busy={search.isFetching || undefined} data-stale={(search.isFetching && !search.isFetchingNextPage) || undefined} className={styles.results}>
                {failure && !search.isFetchingNextPage ? (
                  <div className={styles.failure} role="alert">
                    <strong>{failureCopy(failure, limitKind, noPolish).title}</strong>
                    <p>{failureCopy(failure, limitKind, noPolish).text}</p>
                    {failure !== "NOT_FOUND" && (
                      <button type="button" aria-disabled={busy || undefined} onClick={() => !busy && void search.refetch()}>
                        {retryLabel(wait.seconds, "다시 검색")}
                      </button>
                    )}
                  </div>
                ) : request === null ? (
                  <p className={styles.muted}>조건을 고르고 검색을 눌러 주세요.</p>
                ) : !search.data ? (
                  <p className={styles.muted} role="status">
                    매물을 찾고 있어요
                  </p>
                ) : items.length === 0 ? (
                  <p className={styles.muted}>
                    {last?.complete ? "조건에 맞는 매물이 없어요." : `찾은 페이지(${pagesRead}쪽) 안에는 조건에 맞는 매물이 없어요.`}
                  </p>
                ) : (
                  <ol className={styles.list}>
                    {items.map((item, i) => (
                      <Listing
                        key={`${item.name}-${i}`}
                        item={item}
                        slotLabel={SLOTS.find((s) => s.id === request?.slot)?.label ?? ""}
                        noPolish={noPolish}
                        noQuality={noQuality}
                      />
                    ))}
                  </ol>
                )}
              </div>
              {search.hasNextPage && !failure && (
                <button
                  type="button"
                  className={styles.more}
                  aria-disabled={search.isFetchingNextPage || undefined}
                  onClick={() => !search.isFetchingNextPage && void search.fetchNextPage()}
                >
                  {search.isFetchingNextPage ? "더 찾는 중…" : "더 보기"}
                </button>
              )}
            </section>
          </div>
        </div>
      </main>
      <footer className={quote.footer}>LOAKraken · T4 장신구 매물 검색</footer>
    </div>
  );
}

function Field({ label, children }: { label: string; children: (id: string) => React.ReactNode }) {
  const id = useId();
  return (
    <div className={quote.field}>
      <span id={id}>{label}</span>
      {children(id)}
    </div>
  );
}

function Segment({
  label,
  value,
  items,
  onChange,
}: {
  label: string;
  value: string;
  items: readonly { id: string; label: string }[];
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className={styles.segment}>
      <span id={id}>{label}</span>
      {/* Two or three short labels fit one row at every width: fixed, no measuring (A6). */}
      <SegmentedControl aria-labelledby={id} orientation="horizontal" value={value} onValueChange={(v) => onChange(v as string)}>
        {items.map((item) => (
          <SegmentedItem key={item.id} value={item.id} className="px-3">
            {item.label}
          </SegmentedItem>
        ))}
      </SegmentedControl>
    </div>
  );
}

function Listing({
  item,
  slotLabel,
  noPolish,
  noQuality,
}: {
  item: SearchItem;
  slotLabel: string;
  noPolish: boolean;
  noQuality: boolean;
}) {
  // The listing's card opens below its row from the arrow on its name (user
  // 10-24, the ark grid's expand pattern); several rows may be open.
  const [open, setOpen] = useState(false);
  const detailId = useId();
  return (
    <li className={styles.item}>
      <div className={styles.itemHead}>
        <strong>
          <RowExpander label={item.name} open={open} controls={detailId} onToggle={() => setOpen((v) => !v)} />
        </strong>
        <span className={styles.price}>
          {item.buyPrice == null ? <span className={styles.muted}>입찰만 가능</span> : `${koreanGold(item.buyPrice)}G`}
        </span>
      </div>
      {!noPolish && (
      <ul className={styles.polishLines} aria-label="연마 효과">
        {item.polish.map((line, i) => (
          <li key={`${line.name}-${i}`} data-core={line.option ? "" : undefined}>
            {line.shortName ?? line.name} {polishValue(line)}
            {levelLabel(line.level) && <b> {levelLabel(line.level)}</b>}
          </li>
        ))}
      </ul>
      )}
      <dl className={styles.facts} data-no-quality={noQuality || undefined}>
        {!noQuality && (
          <div>
            <dt>품질</dt>
            <dd>{item.quality ?? "—"}</dd>
          </div>
        )}
        <div>
          <dt>깨달음</dt>
          <dd>{item.enlightenment ?? "—"}</dd>
        </div>
        <div>
          <dt>힘민지 범위</dt>
          <dd>{item.mainStatRangePct == null ? "—" : `${item.mainStatRangePct.toFixed(2)}%`}</dd>
        </div>
        <div>
          <dt>입찰 시작가</dt>
          <dd>{item.bidStartPrice == null ? "—" : `${koreanGold(item.bidStartPrice)}G`}</dd>
        </div>
        <div>
          <dt>거래</dt>
          <dd>{item.tradeAllowCount == null ? "—" : item.tradeAllowCount === 0 ? "거래 불가" : `${item.tradeAllowCount}회 가능`}</dd>
        </div>
        <div>
          <dt>종료</dt>
          <dd>{item.endDate ? kst.format(new Date(item.endDate)) : "—"}</dd>
        </div>
      </dl>
      {open && (
        <DetailPanel id={detailId}>
          <AccessoryCard
            item={noPolish || noQuality ? { ...item, polish: noPolish ? [] : item.polish, quality: noQuality ? null : item.quality } : item}
            slotLabel={slotLabel}
            polishValue={polishValue}
          />
        </DetailPanel>
      )}
    </li>
  );
}
