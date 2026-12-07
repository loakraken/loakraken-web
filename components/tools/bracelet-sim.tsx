"use client";

// T4 팔찌 효과 시뮬레이터 (PM 총괄 11-30): the player enters the fixed lines of the bracelet they own, then grants and
// converts with the official probability table (lib/tools/bracelet-sim.ts, checked by 계산 검증 11-30). Everything runs
// in the browser: no request, no stored state. Our own readings (not published) are labelled as such under the result.
import { useEffect, useId, useRef, useState, type MouseEvent } from "react";
import { oneOfCodec, textCodec, useUrlState } from "@/lib/tools/url-state";
import Link from "next/link";
import { HubTabs } from "@/components/site/hub-tabs";
import { SiteHeader } from "@/components/site/site-header";
import { ArrowLeft } from "@/components/ui/icons/arrow-left";
import { MagicStar } from "@/components/ui/icons/magic-star";
import { SegmentedControl, SegmentedItem } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { BRACELET_T4 } from "@/lib/tools/bracelet-t4";
import {
  DEFAULT_SETTINGS,
  KIND_LABEL,
  TICKETS,
  choose,
  convert,
  fixedChoices,
  grant,
  randomFixed,
  start,
  toggleLock,
  type Grade,
  type Line,
  type Rng,
  type Settings,
  type State,
} from "@/lib/tools/bracelet-sim";
import quote from "./material-quote.module.css";
import styles from "./bracelet-sim.module.css";

const GRADES: { id: Grade; label: string }[] = [
  { id: "relic", label: "유물" },
  { id: "ancient", label: "고대" },
];
const NONE = "";
const keyOf = (line: Line) => `${line.kind}:${line.name}`;
const won = (n: number) => n.toLocaleString("ko-KR");
const lineText = (line: Line) => (line.range ? `${line.name} ${won(line.range[0])}~${won(line.range[1])}` : line.name);

/** A positive whole number within [min, max], or null. */
function parseCount(text: string, min: number, max: number) {
  const digits = text.replace(/[,\s]/g, "");
  if (!/^\d+$/.test(digits)) return null;
  const n = Number(digits);
  return n >= min && n <= max ? n : null;
}

/** The browser's own random numbers for a real run (codex #2081 P3); the seeded generator is for tests only. Never
 * called during render, so server and browser draw nothing. */
const browserRng: Rng = () => Math.random();

/** The most granted rows a run can show (고대 grants 3): their room is held from the first paint. */
const MAX_GRANTED = 3;
/** The effect text that takes the most room on a line: the reserved row is sized by it (CJK counted full, the rest
 * about half). */
const widest = (texts: readonly string[]) =>
  texts.reduce((best, t) => {
    const w = (s: string) => [...s].reduce((sum, ch) => sum + (/[ㄱ-힝]/.test(ch) ? 1 : 0.55), 0);
    return w(t) > w(best) ? t : best;
  }, "");

function LineRow({ line, tag, locked, changed, onLock, lockDisabled, reserve }: {
  line: Line;
  /** 고정 · 부여 · 잠김 · 새 효과 · 그대로: the state in words, never in colour alone. */
  tag: string;
  locked?: boolean;
  changed?: boolean;
  onLock?: () => void;
  lockDisabled?: boolean;
  /** Hold this text's room in the effect cell (a hidden copy in the same cell): a row whose effect changes keeps its
   * height, so the rows under it never move (codex #2081 P2, rows reflowed after a convert at 320). */
  reserve?: string;
}) {
  return (
    <li className={styles.line} data-kind={line.kind} data-locked={locked || undefined} data-changed={changed || undefined}>
      <span className={styles.tag}>{tag}</span>
      <span className={styles.kind}>{KIND_LABEL[line.kind]}</span>
      {reserve ? (
        <span className={`${styles.effect} ${styles.held}`}>
          <span data-effect="">{lineText(line)}</span>
          <span className={styles.heldCopy} aria-hidden="true">
            {reserve}
          </span>
        </span>
      ) : (
        <span className={styles.effect} data-effect="">
          {lineText(line)}
        </span>
      )}
      {onLock && (
        <button
          type="button"
          className={`${quote.outlinePill} ${styles.lock}`}
          // One name, and the visible word in it (WCAG 2.5.3); aria-pressed, the fill and the row's 잠김 tag say it is on.
          aria-pressed={!!locked}
          aria-label={`${lineText(line)} 잠금`}
          disabled={lockDisabled}
          onClick={onLock}
        >
          잠금
        </button>
      )}
    </li>
  );
}

const sameLine = (a: Line, b: Line) => a.name === b.name && a.range?.[0] === b.range?.[0] && a.range?.[1] === b.range?.[1];

const DEFAULT_FIXED = "combat:치명";

export function BraceletSimTool() {
  const id = useId();
  // The bracelet and the settings live in the address (#889): back, reload and a shared link keep them. The run
  // itself (random draws) does not.
  const [grade, setGrade] = useUrlState("grade", "ancient" as Grade, oneOfCodec(["relic", "ancient"] as const));
  const choices = fixedChoices(grade);
  const byKey = new Map(choices.map((line) => [keyOf(line), line]));
  // The widest effect a granted row of this grade can show (special effects; stat lines are short).
  const tallest = widest(BRACELET_T4.special[grade].map((row) => row.text));
  const [first, setFirst] = useUrlState("f1", DEFAULT_FIXED, textCodec(160));
  const [second, setSecond] = useUrlState("f2", NONE, textCodec(160));
  // A key this grade does not have (a hand-edited or old link) shows the default.
  const fixedKeys: [string, string] = [
    byKey.has(first) ? first : DEFAULT_FIXED,
    byKey.has(second) && byKey.get(second)!.group !== byKey.get(byKey.has(first) ? first : DEFAULT_FIXED)!.group ? second : NONE,
  ];
  const [triesText, setTriesText] = useUrlState("tries", String(DEFAULT_SETTINGS.tries), textCodec(2));
  const [sillingText, setSillingText] = useUrlState("silling", String(DEFAULT_SETTINGS.silling), textCodec(10));
  // A run keeps the settings it started with: the setup is closed while it runs, but back · forward can still change
  // the address (click-path audit 11-30), and a run must never charge the new 실링 or show the other grade's tickets.
  const [run, setRun] = useState<{ state: State; settings: Settings; setup: string } | null>(null);
  const state = run?.state ?? null;
  const [said, setSaid] = useState("");
  const rng = useRef<Rng | null>(null);
  // Each step swaps the buttons (부여 → 변환 → the choice → 변환): the pressed one is gone, so focus goes to the next
  // step's button instead of falling back to the page (design review 11-30).
  const actionRef = useRef<HTMLButtonElement>(null);
  const choiceRef = useRef<HTMLButtonElement>(null);
  const focusNext = useRef<"action" | "choice" | null>(null);
  // The convert result opens in a modal dialog (codex #2081 P2): it lays nothing out on the page, so no step moves the
  // controls. Opened and closed from the state, before focus moves (declared first, so it runs first).
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pendingOpen = !!run?.state.pending;
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (pendingOpen && !dialog.open) dialog.showModal();
    if (!pendingOpen && dialog.open) dialog.close();
  }, [pendingOpen]);
  useEffect(() => {
    const target = focusNext.current === "choice" ? choiceRef.current : focusNext.current === "action" ? actionRef.current : null;
    focusNext.current = null;
    target?.focus();
  }, [run]);

  const tries = parseCount(triesText, 1, 20);
  const silling = parseCount(sillingText, 0, 10_000_000);
  const settings: Settings | null = tries != null && silling != null ? { tries, silling } : null;
  const setup = [grade, ...fixedKeys, triesText, sillingText].join("|");
  // The address now names another bracelet (back · forward during a run): that run is over.
  if (run && run.setup !== setup) setRun(null);
  const started = state != null;
  const fixed = fixedKeys.filter((key) => key !== NONE).map((key) => byKey.get(key)!).filter(Boolean);

  const options = (other: string, optional: boolean) => [
    ...(optional ? [{ value: NONE, label: "없음" }] : []),
    ...choices
      // The same effect twice is never a bracelet: the other row's effect group is left out.
      .filter((line) => other === NONE || !byKey.get(other) || byKey.get(other)!.group !== line.group)
      .map((line) => ({ value: keyOf(line), label: `${KIND_LABEL[line.kind]} · ${line.name}` })),
  ];

  const changeGrade = (next: Grade) => {
    setGrade(next);
    // A special effect of the other grade is not on this grade's list (its numbers differ): that row starts over.
    const nextKeys = new Set(fixedChoices(next).map(keyOf));
    setFirst(nextKeys.has(fixedKeys[0]) ? fixedKeys[0] : DEFAULT_FIXED);
    setSecond(nextKeys.has(fixedKeys[1]) ? fixedKeys[1] : NONE);
  };

  const rollFixed = () => {
    const lines = randomFixed(grade, browserRng);
    setFirst(keyOf(lines[0]));
    setSecond(lines[1] ? keyOf(lines[1]) : NONE);
  };

  // The next button takes the place of the one just pressed (부여 → 변환): the second click of a double-click
  // (detail 2) must not spend a try. Keyboard presses have detail 0.
  const single = (event: MouseEvent) => event.detail <= 1;
  // Converts made so far (the 실링 ones after the grant, then the tickets): every announcement says which one, so
  // the same choice twice in a row is still read out.
  const convertsOf = (s: State, tries: number) => tries - 1 - s.triesLeft + s.ticketsSpent;

  const doGrant = (event: MouseEvent) => {
    if (!single(event) || !settings || !fixed.length) return;
    rng.current = browserRng;
    const next = grant(start(grade, fixed, settings), rng.current, settings);
    focusNext.current = "action";
    setRun({ state: next, settings, setup });
    setSaid(`효과 ${next.granted.length}줄을 부여했어요. ${next.granted.map(lineText).join(", ")}`);
  };
  const doConvert = (event: MouseEvent) => {
    if (!single(event) || !run || !rng.current) return;
    const next = convert(run.state, rng.current, run.settings);
    focusNext.current = "choice";
    setRun({ ...run, state: next });
    setSaid(
      `${convertsOf(next, run.settings.tries)}번째 변환 결과: ${next.pending!.map(lineText).join(", ")}. 새 효과로 바꿀지, 기존 효과를 유지할지 골라 주세요.`,
    );
  };
  const chooseNow = (take: boolean) => {
    if (!run?.state.pending) return;
    const n = convertsOf(run.state, run.settings.tries);
    focusNext.current = "action";
    setRun({ ...run, state: choose(run.state, take) });
    setSaid(`${n}번째 변환: ${take ? "새 효과로 바꿨어요." : "기존 효과를 유지했어요."}`);
  };
  const doChoose = (event: MouseEvent, take: boolean) => {
    if (single(event)) chooseNow(take);
  };
  const reset = () => {
    focusNext.current = "action";
    setRun(null);
    rng.current = null;
    setSaid("처음부터 다시 시작해요.");
  };

  const allLocked = !!state && state.locked.length >= state.granted.length;
  const outOfTries = !!state && state.triesLeft < 1 && state.ticketsLeft < 1;
  const nextByTicket = !!state && state.triesLeft < 1 && state.ticketsLeft > 0;

  return (
    <div className={quote.page}>
      <a className={quote.skip} href="#bracelet-main">
        본문으로 건너뛰기
      </a>
      <SiteHeader />
      <main id="bracelet-main">
        <section className={quote.hero} aria-labelledby="bracelet-heading">
          <p className={quote.heroKicker}>캐릭터 성장</p>
          <h1 id="bracelet-heading">팔찌 효과 시뮬레이터</h1>
          <p className={quote.heroCopy}>T4 팔찌 효과 부여와 변환을 공식 확률표대로 돌려 봐요.</p>
          <span className={quote.heroIcon} aria-hidden="true">
            <MagicStar size={18} />
          </span>
          <Link href="/" className={quote.back}>
            <ArrowLeft size={14} aria-hidden="true" /> 홈으로
          </Link>
          <HubTabs hub="growth" />
        </section>

        <div className={quote.band}>
          <div className={quote.workspace}>
            <section className={quote.card} aria-labelledby={`${id}-setup`}>
              <h2 id={`${id}-setup`}>내 팔찌</h2>
              <fieldset className={styles.setup} disabled={started}>
                <legend className="sr-only">팔찌 등급과 고정 효과, 시도 조건</legend>
                <div className={quote.field}>
                  <span id={`${id}-grade`}>등급</span>
                  <SegmentedControl
                    className={styles.segment}
                    aria-labelledby={`${id}-grade`}
                    value={grade}
                    disabled={started}
                    onValueChange={(value) => changeGrade(value as Grade)}
                  >
                    {GRADES.map((g) => (
                      <SegmentedItem key={g.id} value={g.id}>
                        {g.label}
                      </SegmentedItem>
                    ))}
                  </SegmentedControl>
                </div>
                {([0, 1] as const).map((i) => (
                  <div key={i} className={`${quote.field} ${styles.fixedField}`}>
                    <span id={`${id}-fixed-${i}`}>고정 효과 {i + 1}</span>
                    <Select
                      aria-labelledby={`${id}-fixed-${i}`}
                      size="lg"
                      disabled={started}
                      value={fixedKeys[i]}
                      items={options(fixedKeys[1 - i], i === 1)}
                      onValueChange={(value) => (i === 0 ? setFirst(value) : setSecond(value))}
                    />
                  </div>
                ))}
                <button type="button" className={`${quote.outlinePill} ${styles.secondary}`} onClick={rollFixed} disabled={started}>
                  고정 효과 무작위로 정하기
                </button>
                <div className={styles.pair}>
                  <div className={quote.field}>
                    <label htmlFor={`${id}-tries`}>
                      <span>시도 횟수</span>
                    </label>
                    <input
                      id={`${id}-tries`}
                      name="tries"
                      value={triesText}
                      onChange={(event) => setTriesText(event.target.value)}
                      inputMode="numeric"
                      autoComplete="off"
                      maxLength={2}
                      aria-invalid={tries == null}
                      aria-describedby={`${id}-settings-note`}
                    />
                  </div>
                  <div className={quote.field}>
                    <label htmlFor={`${id}-silling`}>
                      <span>1회 실링</span>
                    </label>
                    <input
                      id={`${id}-silling`}
                      name="silling"
                      value={sillingText}
                      onChange={(event) => setSillingText(event.target.value)}
                      inputMode="numeric"
                      autoComplete="off"
                      maxLength={10}
                      aria-invalid={silling == null}
                      aria-describedby={`${id}-settings-note`}
                    />
                  </div>
                </div>
                {/* Always one line: an error never pushes the cards below. */}
                <p
                  id={`${id}-settings-note`}
                  className={styles.settingsNote}
                  data-error={!settings || undefined}
                  // Live for a typing error only: once a run starts, the step's own status line is the one announcement
                  // (codex #2081 P3: two live regions read each step).
                  aria-live={started ? "off" : "polite"}
                >
                  {started
                    ? "돌리는 동안에는 바꿀 수 없어요. 처음부터 다시를 누르면 바꿀 수 있어요."
                    : settings
                      ? "기본값은 공식 예시 화면 값(4회, 60,000 실링)이에요. 공개되지 않은 값이라 직접 바꿀 수 있어요."
                      : "시도 횟수는 1~20, 실링은 0 이상의 정수로 넣어 주세요."}
                </p>
              </fieldset>
            </section>

            <section className={quote.card} aria-labelledby={`${id}-run`}>
              <h2 id={`${id}-run`}>부여와 변환</h2>
              <dl className={styles.status}>
                <div>
                  <dt>남은 시도</dt>
                  <dd>{state ? state.triesLeft : (tries ?? "-")}</dd>
                </div>
                <div>
                  <dt>재변환권</dt>
                  <dd>{(state?.grade ?? grade) === "ancient" ? `${state ? state.ticketsLeft : TICKETS.ancient}장` : "없음"}</dd>
                </div>
                <div>
                  <dt>쓴 실링</dt>
                  <dd>{won(state?.sillingSpent ?? 0)}</dd>
                </div>
              </dl>

              <ul className={styles.lines} aria-label="고정 효과">
                {(state?.fixed ?? fixed).map((line, i) => (
                  <LineRow key={`f${i}`} line={line} tag="고정" />
                ))}
              </ul>
              {/* Zero shift across a run (codex #2081 P2): the granted rows' room is held from the first paint at the
                  tallest state, three rows of the widest effect text of this grade (a hidden copy in the same grid cell).
                  The rows drawn never need more, so grant, lock, convert and choose move nothing on the page. */}
              <div className={styles.slots}>
                <div className={styles.slotsReal}>
                  {state ? (
                    <ul className={styles.lines} aria-label="부여 효과">
                      {state.granted.map((line, i) => (
                        <LineRow
                          key={`g${i}`}
                          line={line}
                          tag={state.locked.includes(i) ? "잠김" : "부여"}
                          locked={state.locked.includes(i)}
                          reserve={tallest}
                          lockDisabled={!!state.pending || outOfTries}
                          onLock={() => setRun({ ...run!, state: toggleLock(state, i) })}
                        />
                      ))}
                    </ul>
                  ) : (
                    <p className={styles.empty}>효과 부여를 누르면 부여된 효과가 여기에 나와요.</p>
                  )}
                </div>
                <ul className={`${styles.lines} ${styles.sizer}`} aria-hidden="true" inert>
                  {Array.from({ length: MAX_GRANTED }, (_, i) => (
                    <LineRow
                      key={i}
                      line={{ kind: "special", group: "", name: tallest, range: null }}
                      tag="부여"
                      reserve={tallest}
                      onLock={() => {}}
                    />
                  ))}
                </ul>
              </div>

              <div className={styles.actions}>
                {!state ? (
                    <button
                      ref={actionRef}
                      type="button"
                      className={`${quote.primaryPill} ${styles.primary}`}
                      onClick={doGrant}
                      disabled={!settings || !fixed.length}
                    >
                      효과 부여
                    </button>
                  ) : outOfTries ? (
                    // Nothing left to convert: the one thing to do next is the main button.
                    <button ref={actionRef} type="button" className={`${quote.primaryPill} ${styles.primary}`} onClick={reset}>
                      처음부터 다시
                    </button>
                  ) : (
                    <>
                      <button
                        ref={actionRef}
                        type="button"
                        className={`${quote.primaryPill} ${styles.primary}`}
                        onClick={doConvert}
                        disabled={allLocked}
                      >
                        {nextByTicket ? "재변환권으로 변환" : "변환"}
                      </button>
                      <button type="button" className={`${quote.outlinePill} ${styles.secondary}`} onClick={reset}>
                        처음부터 다시
                      </button>
                    </>
                  )}
              </div>
              <p className={styles.hint}>
                {!state
                  ? settings
                    ? "처음 부여도 시도 1회와 실링을 써요."
                    : "시도 횟수와 실링을 고치면 효과를 부여할 수 있어요."
                  : state.pending
                    ? `${outOfTries ? "마지막 변환이에요. " : ""}새 효과로 바꿀지, 기존 효과를 유지할지 골라 주세요.`
                    : outOfTries
                      ? // 유물 has no 재변환권 (계산 검증 11-30 P3): the end line names only what this grade had.
                        `${state.grade === "ancient" ? "시도와 재변환권을" : "시도를"} 모두 썼어요. 처음부터 다시 돌려 볼 수 있어요.`
                      : allLocked
                        ? "모든 줄을 잠그면 변환할 줄이 없어요."
                        : nextByTicket
                          ? "시도를 다 써서 다음 변환은 재변환권을 써요(실링 없음)."
                          : "잠근 줄은 변환해도 그대로예요. 잠금은 비용이 없어요."}
              </p>
              <p className="sr-only" role="status" aria-live="polite">
                {said}
              </p>

              {/* The convert result: a modal on top of the page (it takes no room in it). Esc keeps the old lines, the
                  safe answer; the choice is otherwise the player's, two equal buttons. */}
              <dialog
                ref={dialogRef}
                className={styles.dialog}
                aria-labelledby={`${id}-pending`}
                onCancel={(event) => {
                  event.preventDefault();
                  chooseNow(false);
                }}
              >
                {state?.pending && (
                  <>
                    <h2 id={`${id}-pending`} className={styles.dialogTitle}>
                      변환 결과
                    </h2>
                    <ul className={styles.lines} aria-label="변환 결과 효과">
                      {state.pending.map((line, i) => {
                        const kept = state.locked.includes(i);
                        // A redraw can give the same effect and band again: it says so, so the two lists need no line-by-line reading.
                        const same = !kept && sameLine(line, state.granted[i]);
                        return (
                          <LineRow key={`p${i}`} line={line} tag={kept ? "잠김" : same ? "그대로" : "새 효과"} changed={!kept && !same} />
                        );
                      })}
                    </ul>
                    <h3 className={styles.listTitle}>지금 효과</h3>
                    <ul className={styles.lines} aria-label="지금 효과">
                      {state.granted.map((line, i) => (
                        <LineRow key={`n${i}`} line={line} tag={state.locked.includes(i) ? "잠김" : "부여"} />
                      ))}
                    </ul>
                    <p className={styles.hint}>
                      {outOfTries ? "마지막 변환이에요. " : ""}새 효과로 바꿀지, 기존 효과를 유지할지 골라 주세요.
                      {/* Esc closes the dialog and keeps the old lines (onCancel): said where the choice is (codex #2081 P3). */}
                      {" "}창을 닫으면(Esc) 기존 효과를 유지해요.
                    </p>
                    {/* Two equal choices: neither is pushed as the default. */}
                    <div className={styles.dialogActions}>
                      <button
                        ref={choiceRef}
                        type="button"
                        className={`${quote.outlinePill} ${styles.secondary}`}
                        onClick={(event) => doChoose(event, true)}
                      >
                        새 효과로 바꾸기
                      </button>
                      <button
                        type="button"
                        className={`${quote.outlinePill} ${styles.secondary}`}
                        onClick={(event) => doChoose(event, false)}
                      >
                        기존 효과 유지
                      </button>
                    </div>
                  </>
                )}
              </dialog>
            </section>

            <section className={quote.card} aria-labelledby={`${id}-rules`}>
              <h2 id={`${id}-rules`}>확률과 규칙</h2>
              <ul className={styles.notes}>
                <li>
                  확률은 로스트아크 확률 정보 공개의 팔찌 T4 표({BRACELET_T4.source.date} 기준)를 그대로 써요. 고정 효과는 1줄 65%·2줄 35%,
                  부여 효과는 유물 1줄 75%·2줄 25%, 고대 2줄 75%·3줄 25%예요.
                </li>
                <li>
                  효과 종류는 기본 효과 35%·전투 특성 35%·특수 효과 30%이고, 한 팔찌에 기본 효과 2줄·전투 특성 2줄·특수 효과 5줄까지예요. 같은
                  효과는 두 번 나오지 않고, 빠진 효과의 확률은 나머지에 나눠요.
                </li>
                <li>부여로만 나오는 효과는 고정 효과가 되지 않아요. 고정 효과는 바뀌지 않고, 변환한 뒤에는 기존 효과와 새 효과 중에 골라요.</li>
                <li>재변환권은 고대 팔찌만, 시도를 다 쓴 뒤 3번 더 변환할 수 있어요(실링 없음).</li>
                <li>스탯 줄은 한 값이 아니라 공식 표의 수치 구간으로 보여 드려요.</li>
              </ul>
              <h3 className={styles.readingsTitle}>공식 설명이 없어 이렇게 셈해요</h3>
              <ul className={styles.notes}>
                <li>처음 부여도 시도 횟수 중 1회로 세요.</li>
                <li>변환할 때 잠그지 않은 줄은 그 줄의 지금 효과도 다시 나올 수 있어요(지금 효과를 빼지 않아요).</li>
                <li>종류를 먼저 뽑고 그 안에서 효과를 뽑아요. 줄 수가 찬 종류와 이미 있는 효과는 빼고 나머지로 나눠요.</li>
                <li>수치만 다른 효과는 같은 효과로 봐요.</li>
                <li>시도 횟수와 1회 실링은 공개되지 않아 공식 예시 화면 값을 기본으로 둬요. 페온과 승급은 넣지 않았어요.</li>
              </ul>
            </section>
          </div>
        </div>
      </main>
      <footer className={quote.footer}>LOAKraken · 팔찌 효과 시뮬레이터</footer>
    </div>
  );
}
