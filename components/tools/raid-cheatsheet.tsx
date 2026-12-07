"use client";

import { HubTabs } from "@/components/site/hub-tabs";
// 레이드 컨닝페이퍼 (checklist N20): per gate, the main boss patterns with
// what happens and how to answer it. Static data (lib/tools/raid-cheatsheet.ts);
// sources stay in the data file and are never shown (사용자 결정 10-12).
import Link from "next/link";
import { ArrowLeft } from "@/components/ui/icons/arrow-left";
import { BookSquare } from "@/components/ui/icons/book-square";
import { SiteHeader } from "@/components/site/site-header";
import { Select } from "@/components/ui/select";
import { SegmentedControl, SegmentedItem } from "@/components/ui/segmented-control";
import { FpEnd } from "@/components/ui/fp-end";
import {
  CHEATSHEET_DATA,
  gateSheet,
  shortCounter,
  type CheatGate,
  type HpBarRange,
  type Pattern,
} from "@/lib/tools/raid-cheatsheet";
import { DIFFICULTY_LABEL, RAID_DATA, type Difficulty } from "@/lib/tools/raid-rewards";
import {
  CHEATSHEET_DIFFICULTY_CODEC,
  CHEATSHEET_GATE_CODEC,
  CHEATSHEET_RAID_CODEC,
  CHEATSHEET_VIEW_CODEC,
} from "@/lib/tools/raid-url";
import { useUrlState } from "@/lib/tools/url-state";
import quote from "./material-quote.module.css";
import styles from "./raid-cheatsheet.module.css";

const raidName = (id: string) => RAID_DATA.raids.find((raid) => raid.id === id)?.name ?? id;

/** "235줄", "1000~700줄", "240줄부터", "300줄까지" (start not given); null when no source gives the bars. */
export function barsText(bars: HpBarRange | null): string | null {
  if (!bars) return null;
  if (bars.from === null) return bars.to === null ? null : `${bars.to}줄까지`;
  if (bars.to === null) return `${bars.from}줄부터`;
  if (bars.from === bars.to) return `${bars.from}줄`;
  return `${bars.from}~${bars.to}줄`;
}

export function RaidCheatSheet() {
  const raids = CHEATSHEET_DATA.raids;
  // The pick is kept in the address (M51, PM 총괄 11-21): reload and a shared link come back to the same gate. The
  // difficulty "" is the raid's first, so a raid change drops it (and the gate) from the address.
  const [raidId, setRaidId] = useUrlState("raid", raids[0].raidId, CHEATSHEET_RAID_CODEC);
  const raid = raids.find((r) => r.raidId === raidId) ?? raids[0];
  const [difficultyKey, setDifficultyKey] = useUrlState<Difficulty | "">("difficulty", "", CHEATSHEET_DIFFICULTY_CODEC);
  const difficulty = raid.difficulties.find((d) => d.difficulty === difficultyKey) ?? raid.difficulties[0];
  const [gateNo, setGateNo] = useUrlState("gate", 1, CHEATSHEET_GATE_CODEC);
  const gate = difficulty.gates.find((g) => g.gate === gateNo) ?? difficulty.gates[0];
  // 목록 or 한 장 보기 (PM 총괄 12-05), in the address too: the first HTML is already the view asked for, and a shared
  // link opens it. An unknown value is 목록, which stays out of the address.
  const [view, setView] = useUrlState<"list" | "sheet">("view", "list", CHEATSHEET_VIEW_CODEC);

  return (
    <div className={`${quote.page} ${styles.printPage}`}>
      <a className={quote.skip} href="#cheatsheet-main">
        본문으로 건너뛰기
      </a>
      <SiteHeader />
      <main id="cheatsheet-main">
        <section className={`${quote.hero} ${styles.noPrint}`} aria-labelledby="cheatsheet-heading">
          <p className={quote.heroKicker}>레이드 공략</p>
          <h1 id="cheatsheet-heading">레이드 컨닝페이퍼</h1>
          <p className={quote.heroCopy}>관문마다 주요 패턴과 대응을 한 장으로.</p>
          <span className={quote.heroIcon} aria-hidden="true">
            <BookSquare size={18} />
          </span>
          <Link href="/" className={quote.back}>
            <ArrowLeft size={14} aria-hidden="true" /> 홈으로
          </Link>
          <HubTabs hub="raid" />
        </section>

        <div className={quote.band}>
          <div className={styles.workspace}>
            <section className={`${quote.card} ${styles.noPrint}`} aria-labelledby="cheatsheet-pick">
              <h2 id="cheatsheet-pick">레이드와 관문</h2>
              <div className={styles.fields}>
                <div className={quote.field}>
                  <span id="cheatsheet-raid">레이드</span>
                  <Select
                    aria-labelledby="cheatsheet-raid"
                    value={raid.raidId}
                    items={raids.map((r) => ({ value: r.raidId, label: raidName(r.raidId) }))}
                    onValueChange={(next) => {
                      const nextRaid = raids.find((r) => r.raidId === next) ?? raids[0];
                      setRaidId(nextRaid.raidId);
                      setDifficultyKey("");
                      setGateNo(1);
                    }}
                  />
                </div>
                <div className={quote.field}>
                  <span id="cheatsheet-difficulty">난이도</span>
                  <Select
                    aria-labelledby="cheatsheet-difficulty"
                    value={difficulty.difficulty}
                    items={raid.difficulties.map((d) => ({ value: d.difficulty, label: DIFFICULTY_LABEL[d.difficulty] }))}
                    onValueChange={(next) => {
                      // The raid's first is the default: kept out of the address.
                      setDifficultyKey(next === raid.difficulties[0].difficulty ? "" : (next as Difficulty));
                      setGateNo(1);
                    }}
                  />
                </div>
              </div>
              {/* Two gates fit one row at every width, so the row is fixed
                  horizontal and never re-measured after the font (A6). */}
              <SegmentedControl
                className={styles.gates}
                aria-label="관문"
                orientation="horizontal"
                value={gate.gate}
                onValueChange={(value) => setGateNo(value as number)}
              >
                {difficulty.gates.map((g) => (
                  <SegmentedItem key={g.gate} value={g.gate}>
                    {g.gate}관문
                  </SegmentedItem>
                ))}
              </SegmentedControl>
              <p className={quote.caption}>
                패턴 이름은 많이 쓰는 별칭이에요. 줄 수는 보스 HP 줄 기준이에요.
              </p>
            </section>

            <section className={quote.card} aria-labelledby="cheatsheet-gate">
              <h2 id="cheatsheet-gate">
                {gate.gate}관문 · {gate.boss}
              </h2>
              <p className={styles.meta}>
                {raidName(raid.raidId)} {DIFFICULTY_LABEL[difficulty.difficulty]} · 패턴 {gate.patterns.length}개
                {view === "sheet" && gate.hpBars !== null && ` · 총 ${gate.hpBars}줄`}
              </p>
              {/* Drawn once whole (data-fp-whole): the row wraps at 320, so a later font must not re-lay it (A7). */}
              <div className={`${styles.viewBar} ${styles.noPrint}`} data-fp-whole="">
                <div className={styles.chips} role="group" aria-label="보기">
                  <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")}>
                    목록
                  </button>
                  <button type="button" aria-pressed={view === "sheet"} onClick={() => setView("sheet")}>
                    한 장 보기
                  </button>
                </div>
                <button type="button" className={`${quote.outlinePill} hit-44`} onClick={() => window.print()}>
                  인쇄하기
                </button>
                <FpEnd />
              </div>
              {gate.patterns.length === 0 ? (
                <p className={styles.empty}>{gate.missingReason}</p>
              ) : view === "sheet" ? (
                <GateSheet gate={gate} />
              ) : (
                <ol className={styles.list}>
                  {gate.patterns.map((pattern) => {
                    const bars = barsText(pattern.hpBars);
                    return (
                      <li key={pattern.id} className={styles.item}>
                        <div className={styles.itemHead}>
                          <span className={styles.phase}>{pattern.phase}</span>
                          <h3>{pattern.name}</h3>
                          <span className={styles.bars} data-missing={bars ? undefined : ""}>
                            {bars ?? "줄 구간 정보 없음"}
                          </span>
                        </div>
                        <dl className={styles.body}>
                          <div>
                            <dt>동작</dt>
                            <dd>{pattern.description}</dd>
                          </div>
                          <div>
                            <dt>대응</dt>
                            <dd>{pattern.counterplay}</dd>
                          </div>
                        </dl>
                      </li>
                    );
                  })}
                </ol>
              )}
              <p className={quote.caption}>기준 시점 {CHEATSHEET_DATA.checkedAt}</p>
            </section>
          </div>
        </div>
      </main>
      <footer className={quote.footer}>LOAKraken · 레이드 컨닝페이퍼</footer>
    </div>
  );
}

/** A line of the sheet: the pattern's name and its one-line counter; `phase` when it says more than the line does. */
function SheetRow({ pattern, phase }: { pattern: Pattern; phase: boolean }) {
  return (
    <li className={styles.row}>
      <span className={styles.rowHead}>
        {phase && <span className={styles.phase}>{pattern.phase}</span>}
        <strong>{pattern.name}</strong>
      </span>
      <span className={styles.counter}>{shortCounter(pattern)}</span>
    </li>
  );
}

/**
 * 한 장 보기 (PM 총괄 12-05): a ladder of the boss's HP lines from the highest down, each pattern at its line (in
 * order, not to scale), then the patterns without a line in their own list, never at a guessed line.
 */
function GateSheet({ gate }: { gate: CheatGate }) {
  const { stops, unlined } = gateSheet(gate);
  return (
    <div className={styles.sheet}>
      {stops.length > 0 ? (
        <>
          {gate.hpBars === null && (
            <p className={styles.note}>총 줄 수 정보가 없어, 패턴이 나오는 가장 높은 줄부터 그렸어요.</p>
          )}
          <ol className={styles.ladder}>
            {stops.map((stop) => (
              <li
                key={`${stop.from}-${stop.to}`}
                className={styles.stop}
                data-range={stop.to !== stop.from ? "" : undefined}
              >
                <span className={styles.line}>{barsText(stop)}</span>
                <span className={styles.mark} aria-hidden="true" />
                <ul className={styles.rows}>
                  {stop.patterns.map((pattern) => (
                    // A phase like '235줄' only repeats the line beside it.
                    <SheetRow key={pattern.id} pattern={pattern} phase={!pattern.phase.includes("줄")} />
                  ))}
                </ul>
              </li>
            ))}
          </ol>
          <p className={styles.note}>줄 간격은 실제 체력 비율과 달라요.</p>
        </>
      ) : (
        <p className={styles.empty}>이 관문은 패턴이 나오는 줄 정보가 아직 없어요.</p>
      )}
      {unlined.length > 0 && (
        <section className={styles.unlined} aria-labelledby="cheatsheet-unlined">
          <h3 id="cheatsheet-unlined">줄 정보 없음</h3>
          <p className={styles.note}>시간이나 게이지로 나오거나, 나오는 줄이 정리되지 않은 패턴이에요.</p>
          <ul className={styles.rows}>
            {unlined.map((pattern) => (
              <SheetRow key={pattern.id} pattern={pattern} phase />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
