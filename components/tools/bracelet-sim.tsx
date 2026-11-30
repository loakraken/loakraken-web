"use client";

// T4 팔찌 효과 시뮬레이터 (PM 총괄 11-30): the player enters the fixed lines of the bracelet they own, then grants and
// converts with the official probability table (lib/tools/bracelet-sim.ts, checked by 계산 검증 11-30). Everything runs
// in the browser: no request, no stored state. Our own readings (not published) are labelled as such under the result.
import { useId, useRef, useState } from "react";
import Link from "next/link";
import { HubTabs } from "@/components/site/hub-tabs";
import { SiteHeader } from "@/components/site/site-header";
import { ArrowLeft, MagicStar } from "@/components/ui/icons";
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
  seeded,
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

/** A fresh seed per run (never during render, so server and browser draw nothing). */
const freshRng = (): Rng => seeded((Math.random() * 2 ** 32) >>> 0);

function LineRow({ line, tag, locked, onLock, lockDisabled }: {
  line: Line;
  tag: string;
  locked?: boolean;
  onLock?: () => void;
  lockDisabled?: boolean;
}) {
  return (
    <li className={styles.line} data-kind={line.kind} data-locked={locked || undefined}>
      <span className={styles.tag}>{tag}</span>
      <span className={styles.kind}>{KIND_LABEL[line.kind]}</span>
      <span className={styles.effect}>{lineText(line)}</span>
      {onLock && (
        <button
          type="button"
          className={styles.lock}
          aria-pressed={!!locked}
          aria-label={`${lineText(line)} ${locked ? "잠금 풀기" : "잠그기"}`}
          disabled={lockDisabled}
          onClick={onLock}
        >
          {locked ? "잠김" : "잠금"}
        </button>
      )}
    </li>
  );
}

export function BraceletSimTool() {
  const id = useId();
  const [grade, setGrade] = useState<Grade>("ancient");
  const choices = fixedChoices(grade);
  const [fixedKeys, setFixedKeys] = useState<[string, string]>(["combat:치명", NONE]);
  const [triesText, setTriesText] = useState(String(DEFAULT_SETTINGS.tries));
  const [sillingText, setSillingText] = useState(String(DEFAULT_SETTINGS.silling));
  const [state, setState] = useState<State | null>(null);
  const [said, setSaid] = useState("");
  const rng = useRef<Rng | null>(null);

  const tries = parseCount(triesText, 1, 20);
  const silling = parseCount(sillingText, 0, 10_000_000);
  const settings: Settings | null = tries != null && silling != null ? { tries, silling } : null;
  const started = state != null;
  const byKey = new Map(choices.map((line) => [keyOf(line), line]));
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
    setFixedKeys(([a, b]) => [nextKeys.has(a) ? a : "combat:치명", nextKeys.has(b) ? b : NONE]);
  };

  const rollFixed = () => {
    const lines = randomFixed(grade, freshRng());
    setFixedKeys([keyOf(lines[0]), lines[1] ? keyOf(lines[1]) : NONE]);
  };

  const doGrant = () => {
    if (!settings || !fixed.length) return;
    rng.current = freshRng();
    const next = grant(start(grade, fixed, settings), rng.current, settings);
    setState(next);
    setSaid(`효과 ${next.granted.length}줄을 부여했어요. ${next.granted.map(lineText).join(", ")}`);
  };
  const doConvert = () => {
    if (!state || !settings || !rng.current) return;
    const next = convert(state, rng.current, settings);
    setState(next);
    setSaid(`변환했어요. 새 효과: ${next.pending!.map(lineText).join(", ")}. 새 효과로 바꿀지, 기존 효과를 유지할지 골라 주세요.`);
  };
  const doChoose = (take: boolean) => {
    if (!state) return;
    setState(choose(state, take));
    setSaid(take ? "새 효과로 바꿨어요." : "기존 효과를 유지했어요.");
  };
  const reset = () => {
    setState(null);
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
                      onValueChange={(value) =>
                        setFixedKeys((keys) => (i === 0 ? [value, keys[1]] : [keys[0], value]))
                      }
                    />
                  </div>
                ))}
                <button type="button" className={styles.secondary} onClick={rollFixed} disabled={started}>
                  고정 효과 무작위로 정하기
                </button>
                <div className={styles.pair}>
                  <div className={quote.field}>
                    <label htmlFor={`${id}-tries`}>
                      <span>시도 횟수</span>
                    </label>
                    <input
                      id={`${id}-tries`}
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
                <p id={`${id}-settings-note`} className={styles.settingsNote} data-error={!settings || undefined}>
                  {settings
                    ? "기본값은 공식 예시 화면 값(4회, 60,000 실링)이에요. 공개된 값이 아니라 바꿀 수 있어요."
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
                  <dd>{grade === "ancient" ? `${state ? state.ticketsLeft : TICKETS.ancient}장` : "고대만"}</dd>
                </div>
                <div>
                  <dt>쓴 실링</dt>
                  <dd>{won(state?.sillingSpent ?? 0)}</dd>
                </div>
              </dl>

              <ul className={styles.lines} aria-label="팔찌 효과">
                {(state?.fixed ?? fixed).map((line, i) => (
                  <LineRow key={`f${i}`} line={line} tag="고정" />
                ))}
                {state?.granted.map((line, i) => (
                  <LineRow
                    key={`g${i}`}
                    line={line}
                    tag="부여"
                    locked={state.locked.includes(i)}
                    lockDisabled={!!state.pending || outOfTries}
                    onLock={() => setState(toggleLock(state, i))}
                  />
                ))}
              </ul>
              {!state && <p className={styles.empty}>효과 부여를 누르면 부여된 효과가 여기에 나와요.</p>}

              {state?.pending && (
                <div className={styles.pending} aria-labelledby={`${id}-pending`} role="group">
                  <h3 id={`${id}-pending`}>변환 결과</h3>
                  <ul className={styles.lines}>
                    {state.pending.map((line, i) => (
                      <LineRow key={`p${i}`} line={line} tag={state.locked.includes(i) ? "잠김" : "새 효과"} />
                    ))}
                  </ul>
                  <div className={styles.actions}>
                    <button type="button" className={styles.primary} onClick={() => doChoose(true)}>
                      새 효과로 바꾸기
                    </button>
                    <button type="button" className={styles.secondary} onClick={() => doChoose(false)}>
                      기존 효과 유지
                    </button>
                  </div>
                </div>
              )}

              {!state?.pending && (
                <div className={styles.actions}>
                  {!state ? (
                    <button type="button" className={styles.primary} onClick={doGrant} disabled={!settings || !fixed.length}>
                      효과 부여
                    </button>
                  ) : (
                    <button type="button" className={styles.primary} onClick={doConvert} disabled={outOfTries || allLocked}>
                      {nextByTicket ? "재변환권으로 변환" : "변환"}
                    </button>
                  )}
                  {state && (
                    <button type="button" className={styles.secondary} onClick={reset}>
                      처음부터
                    </button>
                  )}
                </div>
              )}
              <p className={styles.hint}>
                {!state
                  ? "처음 부여도 시도 1회와 실링을 써요."
                  : outOfTries
                    ? "시도와 재변환권을 모두 썼어요. 처음부터 다시 돌려 볼 수 있어요."
                    : allLocked
                      ? "모든 줄을 잠그면 변환할 줄이 없어요."
                      : nextByTicket
                        ? "시도를 다 써서 다음 변환은 재변환권을 써요(실링 없음)."
                        : "잠근 줄은 변환해도 그대로예요. 잠금은 비용이 없어요."}
              </p>
              <p className="sr-only" role="status" aria-live="polite">
                {said}
              </p>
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
