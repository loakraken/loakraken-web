"use client";

import { memo, useCallback, useEffect, useId, useRef, useState, type ComponentProps, type FormEvent, type ReactNode } from "react";
import { useRemaining } from "@/components/home/clock";
import { useMutation } from "@tanstack/react-query";
import { Add } from "@/components/ui/icons/add";
import { ArrowDown } from "@/components/ui/icons/arrow-down";
import { ArrowLeft } from "@/components/ui/icons/arrow-left";
import { CloseCircle } from "@/components/ui/icons/close-circle";
import { TaskSquare } from "@/components/ui/icons/task-square";
import { Select } from "@/components/ui/select";
import Link from "next/link";
import { SiteHeader } from "@/components/site/site-header";
import dynamic from "next/dynamic";
import { PartBoundary } from "@/components/ui/part-boundary";
import { PartFailed } from "@/components/ui/part-failed";
import { reloadable } from "@/components/ui/reloadable";
import { CharacterQueryError, fetchSiblings } from "@/lib/character/client";
import { onHomeworkSaved } from "@/lib/tools/homework-store";
import { claimScroll, doneScroll, heldScroll, releaseScroll, saveScroll } from "@/lib/tools/homework-scroll";
import { rateLimitCopy, retryLabel } from "@/lib/api/rate-limit";
import { useRateLimit } from "@/lib/api/use-rate-limit";
import { Chip } from "@/components/ui/chip";
import {
  MEMO_MAX,
  characterCheckState,
  moveCharacter,
  moveRaid,
  orderByNames,
  raidProgress,
  removeCharacter,
  toggleMain,
  tableRaids,
  nextCleared,
  raidCheckState,
  setCharacterCleared,
  setRaidCleared,
  GOLD_CHARACTERS,
  GOLD_RAIDS_PER_CHARACTER,
  STORAGE_KEY,
  serializeState,
  addCharacters,
  characterGold,
  eligibleModes,
  modeOf,
  nextReset,
  parseState,
  rollWeek,
  rosterSummary,
  unsettledModes,
  type Character,
  type HomeworkState,
  type HomeworkView,
  type RaidPlan,
} from "@/lib/tools/homework";
import { DIFFICULTY_LABEL, RAID_DATA, formatGold } from "@/lib/tools/raid-rewards";
import quote from "./material-quote.module.css";
import styles from "./homework.module.css";
import { MoreDetail } from "@/components/ui/more-detail";

type Sibling = { characterName: string; serverName: string; className: string; itemLevel: number };

const raidName = (id: string) => RAID_DATA.raids.find((r) => r.id === id)?.shortName ?? id;

function load(now: number): HomeworkState {
  try {
    return parseState(window.localStorage.getItem(STORAGE_KEY), now);
  } catch {
    return parseState(null, now);
  }
}

/**
 * Weekly reset countdown in the site-wide format (web #372, 사용자 19:32):
 * "H시간 M분" above an hour, a ticking "M분 SS초" under it.
 */
function ResetLeft({ now }: { now: number }) {
  const left = useRemaining(nextReset(now), now);
  return <>{left === undefined ? null : (left ?? "곧 초기화")}</>;
}

function Summary({ state, now }: { state: HomeworkState; now: number }) {
  const s = rosterSummary(state);
  const unsettled = unsettledModes(state.characters);
  // N28: drawn in this same pass, from the same saved state, so nothing
  // arrives after the first paint to grow the summary.
  const lead = state.main ? state.characters.find((c) => c.name === state.main) : undefined;
  const rows = raidProgress(state.characters);
  return (
    <section className={styles.summary} aria-labelledby="hw-summary">
      <h2 id="hw-summary" className={styles.sr}>
        이번 주 요약
      </h2>
      {/* Both lines in one cell: the taller one holds the room (PM 총괄 N28). */}
      <p className={styles.mainLine}>
        <span className={styles.mainSet} data-off={!lead || undefined} aria-hidden={!lead || undefined}>
          {lead && (
            <>
              <span>대표 캐릭터</span> <b>{lead.name}</b> <span>· {lead.itemLevel.toLocaleString("ko-KR")}</span>
            </>
          )}
        </span>
        <span className={styles.mainNone} data-off={lead ? true : undefined} aria-hidden={lead ? true : undefined}>
          대표 캐릭터 없음 · 카드나 표에서 ‘대표’를 눌러 정해요
        </span>
      </p>
      <div className={styles.headline}>
        <p className={styles.label}>이번 주 골드</p>
        <p className={styles.big}>
          {formatGold(s.earned)}
          <small> / {formatGold(s.possible)}</small>
        </p>
        <p className={styles.note}>
          거래 가능 {formatGold(s.earned - s.earnedBound)} · 귀속 {formatGold(s.earnedBound)}
          {s.moreSpent > 0 && ` · 더보기 지출 −${formatGold(s.moreSpent)} 반영`}
          {s.unknownGates > 0 && ` · 골드 미확인 관문 ${s.unknownGates}개는 빠져 있어요`}
        </p>
        {unsettled.length > 0 && (
          <p className={styles.note}>
            합계에서 뺀 항목(클리어 골드 데이터 없음):{" "}
            {unsettled
              .map(({ raid, mode }) => `${raid.shortName} ${DIFFICULTY_LABEL[mode.difficulty]}`)
              .join(", ")}
          </p>
        )}
      </div>
      <dl className={styles.stats}>
        <div>
          <dt>골드 캐릭터</dt>
          <dd>
            {s.goldCharacters}/{GOLD_CHARACTERS}
          </dd>
        </div>
        <div>
          <dt>레이드</dt>
          <dd>
            {s.raidsDone}/{s.raids}
          </dd>
        </div>
        <div>
          <dt>관문</dt>
          <dd>
            {s.gatesDone}/{s.gates}
          </dd>
          {/* Progress at a glance; grows on each check (모션 목록 숙제 진행률). */}
          <span className={styles.progress} aria-hidden="true">
            <i style={{ transform: `scaleX(${s.gates ? s.gatesDone / s.gates : 0})` }} />
          </span>
        </div>
        <div>
          <dt>주간 초기화까지</dt>
          <dd>
            <ResetLeft now={now} />
          </dd>
        </div>
      </dl>
      {rows.length > 0 && (
        <div className={styles.raidRows}>
          <p id="hw-raid-rows" className={styles.label}>
            레이드별 완료 / 대상
          </p>
          <ul aria-labelledby="hw-raid-rows">
            {rows.map(({ raid, difficulty, done, planned }) => {
              const name = `${raid.shortName} ${DIFFICULTY_LABEL[difficulty]}`;
              return (
                <li key={`${raid.id}-${difficulty}`} data-done={done === planned || undefined}>
                  <span aria-hidden="true">{name}</span>
                  {/* As wide as the widest count it can show: checks never reflow the rows. */}
                  <b aria-hidden="true" style={{ minWidth: `${String(planned).length * 2 + 1}ch` }}>
                    {done}/{planned}
                  </b>
                  <span className={styles.sr}>
                    {name}, {planned}명 중 {done}명 완료
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

function AddRoster({ onAdd }: { onAdd: (picked: Sibling[]) => void }) {
  const inputId = useId();
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const siblings = useMutation({
    mutationFn: (target: string) => fetchSiblings(target, new AbortController().signal),
    onSuccess: (envelope) => {
      const list = [...envelope.data.siblings].sort((a, b) => b.itemLevel - a.itemLevel);
      setPicked(new Set(list.slice(0, GOLD_CHARACTERS).map((s) => s.characterName)));
    },
  });
  const list = siblings.data
    ? [...siblings.data.data.siblings].sort((a, b) => b.itemLevel - a.itemLevel)
    : [];
  const failure = siblings.error instanceof CharacterQueryError ? siblings.error.info : null;
  const limit = useRateLimit(siblings.error);

  function submit(event: FormEvent) {
    event.preventDefault();
    const target = name.trim();
    if (!target || siblings.isPending || limit.seconds > 0) return;
    siblings.mutate(target);
  }

  return (
    <section className={styles.card} aria-labelledby="hw-add">
      <h2 id="hw-add" className={styles.cardTitle}>
        원정대 불러오기
      </h2>
      <form className={styles.addForm} onSubmit={submit} noValidate>
        <label htmlFor={inputId} className={styles.sr}>
          캐릭터 이름
        </label>
        <input
          id={inputId}
          className={styles.input}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="원정대 캐릭터 이름 하나"
          autoComplete="off"
          maxLength={16}
        />
        <button
          type="submit"
          className={quote.secondaryPill}
          aria-disabled={siblings.isPending || limit.seconds > 0 || undefined}
          aria-busy={siblings.isPending || undefined}
        >
          {siblings.isPending ? "불러오는 중…" : retryLabel(limit.seconds, "불러오기")}
        </button>
      </form>
      {failure && (
        <p className={styles.error} role="alert">
          {limit.limited
            ? `${rateLimitCopy(failure).title}. ${rateLimitCopy(failure).text}`
            : failure.code === "CHARACTER_NOT_FOUND"
              ? "그 이름의 캐릭터를 찾지 못했어요."
              : "원정대를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요."}
        </p>
      )}
      {list.length > 0 && (
        <fieldset className={styles.pick}>
          <legend>숙제에 넣을 캐릭터</legend>
          <ul>
            {list.map((s) => (
              <li key={s.characterName}>
                <label>
                  <input
                    type="checkbox"
                    checked={picked.has(s.characterName)}
                    onChange={(e) => {
                      const next = new Set(picked);
                      if (e.target.checked) next.add(s.characterName);
                      else next.delete(s.characterName);
                      setPicked(next);
                    }}
                  />
                  <span>
                    <b>{s.characterName}</b> {s.className} · {s.itemLevel.toLocaleString("ko-KR")}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className={quote.primaryPill}
            disabled={!picked.size}
            onClick={() => {
              onAdd(list.filter((s) => picked.has(s.characterName)));
              siblings.reset();
              setName("");
            }}
          >
            <Add size={16} aria-hidden="true" /> {picked.size}명 추가
          </button>
        </fieldset>
      )}
    </section>
  );
}

/**
 * Bencho "Reorder list", loaded when "순서 바꾸기" first opens — it is not
 * needed for the page to work (the arrow buttons do the same moves).
 */
type ArrangeModule = typeof import("./homework-arrange");
type ArrangeProps = NonNullable<ComponentProps<ArrangeModule["default"]>>;
// Typed here: with the loading option, the props were not inferred (object).
const Arrange = reloadable<ArrangeModule, ArrangeProps>(
  () => import("./homework-arrange"),
  (load) =>
    dynamic<ArrangeProps>(load, {
      ssr: false,
      loading: () => <p className={styles.note}>순서 목록을 불러오고 있어요.</p>,
    }),
);

/** Bencho "Checklist", loaded with the first character card (same height held). */
const Checklist = reloadable(
  () => import("./homework-checklist"),
  (load) => dynamic(load, { ssr: false }),
);

/**
 * A part of the tool loaded on first use (the checklist, the order list): when its code does not come, its own line
 * and [다시 불러오기] in its place, in the space held for it, and the rest of the tool works on (#2540). Before, the
 * failure took the whole tool.
 */
function ToolPart({ part, what, children }: { part: string; what: string; children: ReactNode }) {
  return (
    <PartBoundary
      part={part}
      fallback={(failure) => <PartFailed failure={failure} what={what} reload={false} inline className={styles.note} />}
    >
      {children}
    </PartBoundary>
  );
}

function RaidRow({
  plan,
  itemLevel,
  index,
  count,
  onChange,
  onRemove,
  onMove,
}: {
  plan: RaidPlan;
  itemLevel: number;
  /** Position in the character's list (gold goes to the first three). */
  index: number;
  count: number;
  onChange: (plan: RaidPlan) => void;
  onRemove: () => void;
  /** Move to a new position; the parent saves and announces it. */
  onMove: (to: number) => void;
}) {
  const mode = modeOf(plan);
  if (!mode) return null;
  // Some sites pay nothing for a lower difficulty when a higher one is open;
  // the official guide limits gold only by six characters and three clears
  // a week, so the gold stays (PM 총괄 2026-10-10 09:30).
  const guide = RAID_DATA.sources[RAID_DATA.rules.source];
  const higherOpen = RAID_DATA.raids
    .find((r) => r.id === plan.raidId)
    ?.modes.some(
      (m) => m.difficulty !== "SINGLE" && m.minItemLevel > mode.minItemLevel && m.minItemLevel <= itemLevel,
    );
  const title = `${raidName(plan.raidId)} ${DIFFICULTY_LABEL[plan.difficulty]}`;
  const toggle = (key: "cleared" | "more", i: number) =>
    onChange({ ...plan, [key]: plan[key].map((v, j) => (j === i ? !v : v)) });
  // Order moves only by the arrow buttons and the order list: no select
  // button and no keyboard shortcut on the row (user 10-12).
  return (
    <li className={styles.raid}>
      <div className={styles.raidHead}>
        <strong className={styles.raidTitle}>{title}</strong>
        <span className={styles.raidTools}>
          <button
            type="button"
            className={styles.iconButton}
            onClick={() => onMove(index - 1)}
            disabled={index === 0}
            aria-label={`${title} 위로`}
          >
            <ArrowDown size={14} aria-hidden="true" style={{ rotate: "180deg" }} />
          </button>
          <button
            type="button"
            className={styles.iconButton}
            onClick={() => onMove(index + 1)}
            disabled={index === count - 1}
            aria-label={`${title} 아래로`}
          >
            <ArrowDown size={14} aria-hidden="true" />
          </button>
          <button type="button" className={styles.removeButton} onClick={onRemove} aria-label={`${title} 빼기`}>
            <CloseCircle size={18} aria-hidden="true" />
          </button>
        </span>
      </div>
      {higherOpen && (
        <p className={styles.note}>
          상위 난이도에 갈 수 있지만 골드를 그대로 계산해요.{" "}
          <a href={guide?.url ?? undefined} target="_blank" rel="noreferrer">
            공식 게임 가이드 &lsquo;콘텐츠 현황 확인&rsquo;
          </a>
          ({guide?.date} 수정) 기준 골드 제한은 캐릭터 6개·주 3회예요.
        </p>
      )}
      <ul className={styles.gates} role="group" aria-label={title}>
        {mode.gates.map((gate, i) => (
          <li key={gate.gate} data-done={plan.cleared[i] || undefined}>
            <label className={styles.gateCheck}>
              <input type="checkbox" checked={plan.cleared[i]} onChange={() => toggle("cleared", i)} />
              <span>
                {gate.gate}관문
                <small>{gate.gold === null ? "데이터 없음" : formatGold(gate.gold)}</small>
              </span>
            </label>
            {gate.moreCost !== null && (
              <label className={styles.moreCheck}>
                <input type="checkbox" checked={plan.more[i]} onChange={() => toggle("more", i)} />
                <span>더보기 −{formatGold(gate.moreCost)}</span>
              </label>
            )}
          </li>
        ))}
      </ul>
    </li>
  );
}

/** 대표 on a card or a table row: one at a time, pressed = this one (N28). */
function MainToggle({ name, pressed, onMain }: { name: string; pressed: boolean; onMain: (name: string) => void }) {
  return (
    <button
      type="button"
      className={styles.mainToggle}
      aria-pressed={pressed}
      aria-label={`${name} 대표 캐릭터`}
      onClick={() => onMain(name)}
    >
      대표
    </button>
  );
}

function CharacterCard({
  character,
  goldFull,
  isMain,
  onMain,
  onChange,
  onRemove,
}: {
  character: Character;
  goldFull: boolean;
  isMain: boolean;
  onMain: (name: string) => void;
  onChange: (character: Character) => void;
  onRemove: () => void;
}) {
  const selectId = useId();
  const gold = characterGold(character);
  // Announces a move once (PM-프론트 기준 ③); the moved row keeps focus.
  const [moved, setMoved] = useState("");
  const [arranging, setArranging] = useState(false);
  const used = new Set(character.raids.map((r) => r.raidId));
  // One move for the arrow buttons and the order list's rows:
  // saved, then announced once ("…를 N번째로 옮겼어요").
  const move = (from: number, to: number) => {
    if (from < 0 || to < 0 || to >= character.raids.length || from === to) return;
    const plan = character.raids[from];
    onChange(moveRaid(character, from, to));
    setMoved(`${raidName(plan.raidId)} ${DIFFICULTY_LABEL[plan.difficulty]}: ${to + 1}번째로 옮겼어요.`);
  };
  const options = eligibleModes(character.itemLevel).filter(({ raid }) => !used.has(raid.id));
  return (
    <section className={styles.card} aria-label={`${character.name} 숙제`}>
      <div className={styles.charHead}>
        <div className={styles.charTitle}>
          <h3 className={styles.charName} title={character.name}>
            {character.name}
          </h3>
          <p className={styles.note}>
            {character.className} · {character.itemLevel.toLocaleString("ko-KR")}
            {character.server && ` · ${character.server}`}
          </p>
        </div>
        <div className={styles.headActions}>
          <MainToggle name={character.name} pressed={isMain} onMain={onMain} />
          <button
            type="button"
            className={styles.removeButton}
            onClick={onRemove}
            aria-label={`${character.name} 빼기`}
          >
            <CloseCircle size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
      <label className={styles.goldToggle}>
        <input
          type="checkbox"
          role="switch"
          checked={character.gold}
          disabled={!character.gold && goldFull}
          onChange={(e) => onChange({ ...character, gold: e.target.checked })}
        />
        <span>
          골드 받기
          <small>
            {character.gold
              ? `${formatGold(gold.earned)} / ${formatGold(gold.possible)}`
              : goldFull
                ? `원정대 골드 캐릭터 ${GOLD_CHARACTERS}명을 모두 썼어요`
                : "골드 없이 진행"}
          </small>
        </span>
      </label>
      {character.raids.length > 0 && (
        // 전체 체크(사용자 14:44): Bencho "Checklist" — the first row is the
        // whole character, the rest one per raid; some gates done shows as
        // mixed. The wall demo's fall-and-reset and typed tasks are off.
        // Held at the block's own height (6 + 40 per row) until its chunk
        // arrives, so the raids below do not move.
        <div className={styles.checklist} style={{ minHeight: 6 + 40 * (character.raids.length + 1) }}>
          <ToolPart part="숙제 체크리스트" what="체크리스트를">
          <Checklist
            items={[
              {
                key: "all",
                label: "전체 완료",
                done: characterCheckState(character) === "all",
                mixed: characterCheckState(character) === "some",
              },
              ...character.raids.map((plan) => ({
                key: plan.raidId,
                label: `${raidName(plan.raidId)} ${DIFFICULTY_LABEL[plan.difficulty]}`,
                done: raidCheckState(plan) === "all",
                mixed: raidCheckState(plan) === "some",
              })),
            ]}
            onToggle={(i) => {
              if (i === 0) {
                onChange(setCharacterCleared(character, nextCleared(characterCheckState(character))));
                return;
              }
              const plan = character.raids[i - 1];
              onChange({
                ...character,
                raids: character.raids.map((r, j) =>
                  j === i - 1 ? setRaidCleared(plan, nextCleared(raidCheckState(plan))) : r,
                ),
              });
            }}
          />
          </ToolPart>
        </div>
      )}
      {character.raids.length > 1 && (
        <div className={styles.reorder}>
          {/* 사용자 지적 10-11 21:00: one word at a time, 순서 바꾸기 ↔ 완료,
              and the button keeps the wider word's width (both are laid out
              in one grid cell, the other one hidden). */}
          <button
            type="button"
            className={styles.reorderToggle}
            aria-expanded={arranging}
            onClick={() => setArranging((v) => !v)}
          >
            <span className={styles.swap}>
              <span aria-hidden={arranging || undefined} data-off={arranging || undefined}>
                순서 바꾸기
              </span>
              <span aria-hidden={!arranging || undefined} data-off={!arranging || undefined}>
                완료
              </span>
            </span>
          </button>
          {arranging && (
            <>
              <p className={styles.note}>끌거나, 줄에서 ↑↓로 옮겨요.</p>
              {character.gold && (
                <p className={styles.legend}>
                  <span className={styles.legendDot} aria-hidden="true" />
                  주간 골드를 받는 레이드 — 위에서부터 캐릭터당 {GOLD_RAIDS_PER_CHARACTER}개
                </p>
              )}
              {/* Held at the list's own height (rows × 50, the last one 44), as the character order below: the
                  loading note, a failed load's line (#2540) and the list all fit, so the raids below do not move. */}
              <div className={styles.arrange} style={{ minHeight: (character.raids.length - 1) * 50 + 44 }}>
                <ToolPart part="숙제 레이드 순서" what="순서 목록을">
                <Arrange
                  label={`${character.name} 레이드 순서`}
                  describe={(name, position, gold) =>
                    `${name}, ${position}번째${gold ? ", 골드 받음" : ""}`
                  }
                  items={character.raids.map((plan, index) => ({
                    id: plan.raidId,
                    name: `${raidName(plan.raidId)} ${DIFFICULTY_LABEL[plan.difficulty]}`,
                    mark: character.gold && index < GOLD_RAIDS_PER_CHARACTER,
                    tint: "var(--primary)",
                  }))}
                  onMove={(id, delta) => {
                    const from = character.raids.findIndex((r) => r.raidId === id);
                    move(from, from + delta);
                  }}
                  onReorder={(ids) => {
                    const raids = ids
                      .map((id) => character.raids.find((r) => r.raidId === id))
                      .filter((r): r is RaidPlan => !!r);
                    if (raids.length !== character.raids.length) return;
                    onChange({ ...character, raids });
                    setMoved("순서를 바꿨어요.");
                  }}
                />
                </ToolPart>
              </div>
            </>
          )}
        </div>
      )}
      <ul className={styles.raids}>
        {character.raids.map((plan, index) => (
          <RaidRow
            key={plan.raidId}
            plan={plan}
            itemLevel={character.itemLevel}
            index={index}
            count={character.raids.length}
            onMove={(to) => move(index, to)}
            onChange={(next) =>
              onChange({ ...character, raids: character.raids.map((r, j) => (j === index ? next : r)) })
            }
            onRemove={() => onChange({ ...character, raids: character.raids.filter((_, j) => j !== index) })}
          />
        ))}
      </ul>
      {character.raids.length > GOLD_RAIDS_PER_CHARACTER && (
        <p className={styles.note}>
          골드는 위에서부터 {GOLD_RAIDS_PER_CHARACTER}개 레이드만 받아요. 순서는 화살표, 또는 &lsquo;선택&rsquo;을 누른 뒤
          ↑↓로 바꿔요(Esc로 끝).
        </p>
      )}
      <p className={styles.sr} role="status" aria-live="polite">
        {moved}
      </p>
      {options.length > 0 && (
        <div className={styles.addRaid}>
          <label htmlFor={selectId} className={styles.sr}>
            레이드 추가
          </label>
          <Select
            id={selectId}
            className={styles.select}
            value=""
            onValueChange={(picked) => {
              const [raidId, difficulty] = picked.split("|");
              const found = options.find((o) => o.raid.id === raidId && o.mode.difficulty === difficulty);
              if (!found) return;
              const plan: RaidPlan = {
                raidId,
                difficulty: found.mode.difficulty,
                cleared: found.mode.gates.map(() => false),
                more: found.mode.gates.map(() => false),
              };
              onChange({ ...character, raids: [...character.raids, plan] });
            }}
            items={[
              { value: "", label: "레이드 추가…", disabled: true },
              ...options.map(({ raid, mode }) => ({
                value: `${raid.id}|${mode.difficulty}`,
                label: `${raid.shortName} ${DIFFICULTY_LABEL[mode.difficulty]}${mode.status === "UNVERIFIED" ? " (골드 미확인)" : ""}`,
              })),
            ]}
          />
        </div>
      )}
    </section>
  );
}

/* N31: account memo, character order, 표 보기 / 카드 보기 ------------------- */

/** One short note for the roster, kept in this browser with the homework. */
function RosterMemo({ memo, onChange }: { memo: string; onChange: (memo: string) => void }) {
  const id = useId();
  return (
    <section className={styles.card} aria-labelledby={`${id}-title`}>
      <label id={`${id}-title`} htmlFor={id} className={styles.cardTitle}>
        원정대 메모
      </label>
      <textarea
        id={id}
        name="memo"
        autoComplete="off"
        className={styles.memo}
        rows={2}
        maxLength={MEMO_MAX}
        value={memo}
        onChange={(e) => onChange(e.target.value)}
        placeholder="이번 주에 챙길 일을 짧게…"
        aria-describedby={`${id}-count`}
      />
      <p id={`${id}-count`} className={styles.memoCount}>
        {memo.length}/{MEMO_MAX}자 · 이 브라우저에만 저장돼요
      </p>
    </section>
  );
}

/**
 * The view switch and the character order. The order uses the raid order's
 * list (Bencho Arrange, the same keyboard path: ↑↓ on a row) and the same
 * saved store: the characters' array order.
 */
function RosterBar({
  characters,
  view,
  onView,
  onMove,
  onOrder,
}: {
  characters: Character[];
  view: HomeworkView;
  onView: (view: HomeworkView) => void;
  onMove: (from: number, to: number) => void;
  onOrder: (names: string[]) => void;
}) {
  const [arranging, setArranging] = useState(false);
  const [moved, setMoved] = useState("");
  // Bumped when a handed-out order is refused: the list remounts on the saved one.
  const [listKey, setListKey] = useState(0);
  const count = characters.length;
  // Down to one character (a card removed while the list was open): close it,
  // so a character added later does not open the list unasked.
  if (arranging && count < 2) setArranging(false);
  // The same words twice (two drags in a row) change nothing in the status
  // box, so a screen reader would stay silent: a trailing no-break space
  // makes the second one new text.
  const say = (text: string) => setMoved((last) => (last === text ? `${text} ` : text));
  // A dropped order is handed to the page, whose update checks it against the
  // latest saved roster (another tab's save may land first). The note follows
  // what was kept: the next render compares the order handed out with the
  // roster it got, and says '바꿨어요' only when they match; otherwise the list
  // starts again from the saved order (codex #2377 P3).
  const [handed, setHanded] = useState<string | null>(null);
  if (handed !== null) {
    setHanded(null);
    if (handed === characters.map((c) => c.name).join("\n")) say("캐릭터 순서를 바꿨어요.");
    else setListKey((k) => k + 1);
  }
  const move = (from: number, to: number) => {
    if (from < 0 || to < 0 || from >= count || to >= count || from === to) return;
    onMove(from, to);
    say(`${characters[from].name}: ${to + 1}번째로 옮겼어요.`);
  };
  return (
    <div className={styles.bar}>
      <div className={styles.barRow}>
        <div role="group" aria-label="보기 방식" className={styles.views}>
          <Chip pressed={view === "cards"} onClick={() => onView("cards")}>
            카드 보기
          </Chip>
          <Chip pressed={view === "table"} onClick={() => onView("table")}>
            표 보기
          </Chip>
        </div>
        {count > 1 && (
          <button
            type="button"
            className={styles.reorderToggle}
            aria-expanded={arranging}
            onClick={() => setArranging((v) => !v)}
          >
            <span className={styles.swap}>
              <span aria-hidden={arranging || undefined} data-off={arranging || undefined}>
                캐릭터 순서
              </span>
              <span aria-hidden={!arranging || undefined} data-off={!arranging || undefined}>
                완료
              </span>
            </span>
          </button>
        )}
      </div>
      {arranging && count > 1 && (
        <div className={styles.charOrder}>
          <p className={styles.note}>끌거나, 줄에서 ↑↓로 옮겨요.</p>
          <p className={styles.legend}>
            <span className={styles.legendDot} aria-hidden="true" />
            골드 받는 캐릭터
          </p>
          {/* Held at the list's own height (rows × 50, the last one 44) until
              its chunk arrives, so the view below does not move. */}
          <div className={styles.arrange} style={{ minHeight: (count - 1) * 50 + 44 }}>
            <ToolPart key={listKey} part="숙제 캐릭터 순서" what="순서 목록을">
            <Arrange
              label="캐릭터 순서"
              describe={(name, position, gold) => `${name}, ${position}번째${gold ? ", 골드 받음" : ""}`}
              items={characters.map((c) => ({ id: c.name, name: c.name, mark: c.gold, tint: "var(--primary)" }))}
              onMove={(id, delta) => {
                const from = characters.findIndex((c) => c.name === id);
                move(from, from + delta);
              }}
              onReorder={(names) => {
                // Saved only when the list still matches the roster (the
                // page's update decides); announced or redrawn on the next
                // render, by what was kept (see `handed`).
                onOrder(names);
                setHanded(names.join("\n"));
              }}
            />
            </ToolPart>
          </div>
        </div>
      )}
      <p className={styles.sr} role="status" aria-live="polite">
        {moved}
      </p>
    </div>
  );
}

/** One raid of one character in 표 보기: the raid's tri-state check. */
function CellCheck({
  plan,
  label,
  gold,
  onChange,
}: {
  plan: RaidPlan;
  label: string;
  gold: boolean;
  onChange: (plan: RaidPlan) => void;
}) {
  const state = raidCheckState(plan);
  const done = plan.cleared.filter(Boolean).length;
  // Set by a press on the box or its text, read by the focus that press brings (for a touch, after the finger lifts),
  // so that focus never scrolls even when :focus-visible matches it (a browser setting can highlight every focus).
  const pressed = useRef(false);
  return (
    <label
      className={styles.cellCheck}
      data-gold={gold || undefined}
      onPointerDown={() => {
        pressed.current = true;
      }}
      // A press can end without bringing focus: it turns into a scroll (cancel), or the box does not take focus
      // from the click (the box's onClick). Clear the mark there too, or the next keyboard focus would not scroll.
      onPointerCancel={() => {
        pressed.current = false;
      }}
    >
      <input
        type="checkbox"
        checked={state === "all"}
        ref={(el) => {
          if (el) el.indeterminate = state === "some";
        }}
        onChange={() => onChange(setRaidCleared(plan, nextCleared(state)))}
        onClick={() => {
          pressed.current = false;
        }}
        onFocus={(e) => {
          // Tabbing back left can leave the cell under the pinned name
          // column; scroll the box just enough to show it. Keyboard focus
          // only: a tap or click focuses on press, and a scroll then moves
          // the box away before the release, so the tap did nothing.
          const byPress = pressed.current;
          pressed.current = false;
          if (byPress || !e.currentTarget.matches(":focus-visible")) return;
          const cell = e.currentTarget.closest("td");
          const box = cell?.closest("[role=region]");
          const pin = cell?.parentElement?.querySelector("th");
          if (!cell || !box || !pin) return;
          const covered = pin.getBoundingClientRect().right - cell.getBoundingClientRect().left;
          // The covered width has a fraction (it follows the columns' text) and the browser rounds the scroll
          // position to a whole pixel, which could stop up to half a pixel short (#2467): round down instead.
          if (covered > 0) box.scrollLeft = Math.floor(box.scrollLeft - covered);
        }}
        onBlur={() => {
          pressed.current = false;
        }}
        aria-label={`${label}${gold ? ", 골드 받음" : ""}`}
      />
      <span>
        {DIFFICULTY_LABEL[plan.difficulty]}
        <small>
          {done}/{plan.cleared.length}
        </small>
      </span>
    </label>
  );
}

/**
 * 표 보기: one row per character, one column per raid any of them plans
 * (from the raid data, in its order), the same checks and gold as the cards.
 * It scrolls sideways inside its own box, never the page.
 */
function RosterTable({
  characters,
  main,
  onMain,
  onChange,
}: {
  characters: Character[];
  main: string | undefined;
  onMain: (name: string) => void;
  onChange: (index: number, character: Character) => void;
}) {
  const raids = tableRaids(characters);
  const total = rosterSummary({ version: 1, week: 0, characters });
  return (
    <>
      <div className={styles.tableWrap} role="region" aria-label="원정대 숙제 표" tabIndex={0}>
        <table className={styles.table}>
          <caption className={styles.sr}>원정대 숙제 표: 캐릭터마다 한 줄, 레이드마다 한 칸</caption>
          <thead>
            <tr>
              <th scope="col">캐릭터</th>
              {raids.map((raid) => (
                <th scope="col" key={raid.id}>
                  {raid.shortName}
                </th>
              ))}
              <th scope="col">이번 주 골드</th>
            </tr>
          </thead>
          <tbody>
            {characters.map((character, row) => {
              const gold = characterGold(character);
              return (
                <tr key={character.name}>
                  <th scope="row">
                    <div className={styles.rowHead}>
                      <div>
                        <span className={styles.rowName} title={character.name}>
                          {character.name}
                        </span>
                        <small>
                          {character.className} · {character.itemLevel.toLocaleString("ko-KR")}
                        </small>
                      </div>
                      <MainToggle name={character.name} pressed={character.name === main} onMain={onMain} />
                    </div>
                  </th>
                  {raids.map((raid) => {
                    const index = character.raids.findIndex((plan) => plan.raidId === raid.id);
                    const plan = character.raids[index];
                    return (
                      <td key={raid.id}>
                        {plan ? (
                          <CellCheck
                            plan={plan}
                            label={`${character.name} ${raidName(plan.raidId)} ${DIFFICULTY_LABEL[plan.difficulty]}`}
                            gold={character.gold && index < GOLD_RAIDS_PER_CHARACTER}
                            onChange={(next) =>
                              onChange(row, {
                                ...character,
                                raids: character.raids.map((r, j) => (j === index ? next : r)),
                              })
                            }
                          />
                        ) : (
                          <span className={styles.noRaid}>
                            <span aria-hidden="true">·</span>
                            <span className={styles.sr}>안 함</span>
                          </span>
                        )}
                      </td>
                    );
                  })}
                  <td className={styles.goldCell}>
                    {character.gold ? (
                      <>
                        {formatGold(gold.earned)} / {formatGold(gold.possible)}
                        <small>귀속 {formatGold(gold.earnedBound)}</small>
                      </>
                    ) : (
                      <>
                        골드 없이
                        {gold.moreSpent > 0 && <small>더보기 −{formatGold(gold.moreSpent)}</small>}
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">합계</th>
              {raids.length > 0 && <td colSpan={raids.length} />}
              <td className={styles.goldCell}>
                {formatGold(total.earned)} / {formatGold(total.possible)}
                <small>귀속 {formatGold(total.earnedBound)}</small>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className={styles.legend}>
        <span className={styles.legendDot} aria-hidden="true" />
        주간 골드를 받는 레이드 — 캐릭터마다 위에서부터 {GOLD_RAIDS_PER_CHARACTER}개
      </p>
    </>
  );
}

/**
 * The roster in the chosen view, in a box a screen tall at least: whatever
 * follows (the footer) stays below the fold when one view is shorter than the
 * other. Memoized: typing in the memo does not redraw the cards.
 */
const RosterView = memo(function RosterView({
  characters,
  view,
  main,
  onMain,
  onUpdate,
  onRemove,
}: {
  characters: Character[];
  view: HomeworkView;
  main: string | undefined;
  onMain: (name: string) => void;
  onUpdate: (index: number, character: Character) => void;
  onRemove: (index: number) => void;
}) {
  const goldFull = characters.filter((c) => c.gold).length >= GOLD_CHARACTERS;
  return (
    <div className={styles.view}>
      {view === "table" ? (
        <RosterTable characters={characters} main={main} onMain={onMain} onChange={onUpdate} />
      ) : (
        <div className={styles.grid}>
          {characters.map((character, index) => (
            <CharacterCard
              key={character.name}
              character={character}
              goldFull={goldFull}
              isMain={character.name === main}
              onMain={onMain}
              onChange={(next) => onUpdate(index, next)}
              onRemove={() => onRemove(index)}
            />
          ))}
        </div>
      )}
    </div>
  );
});

export default function HomeworkTool() {
  const [now, setNow] = useState(() => Date.now());
  const [state, setState] = useState<HomeworkState>(() => load(Date.now()));

  // Tick once a minute: countdown, and the weekly reset when it passes.
  useEffect(() => {
    const timer = setInterval(() => {
      const t = Date.now();
      setNow(t);
      setState((s) => rollWeek(s, t));
    }, 60_000);
    return () => clearInterval(timer);
  }, []);

  // Saved elsewhere (the character page's 주간 획득 골드 in another tab, #14):
  // take it, so both screens show one saved state. Saving the same text back
  // raises no new event, so two tabs do not echo each other.
  useEffect(() => onHomeworkSaved(() => setState(load(Date.now()))), []);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, serializeState(state));
    } catch {
      // Storage can be unavailable (private mode); the page still works.
    }
  }, [state]);

  // Reloaded while scrolled (#2378): the shell held the browser's restore back and put the page at the
  // top. The roster is drawn there first (the footer stays below the fold as it grows), then the page
  // goes back to the spot a frame later, so nothing on screen moves. Not if the page is no longer at the
  // top (the user scrolled meanwhile) or the spot is gone (the user moved on meanwhile).
  useEffect(() => {
    addEventListener("pagehide", saveScroll);
    const spot = claimScroll();
    let frame = 0;
    if (spot !== undefined) {
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          frame = 0;
          if (heldScroll() === spot && window.scrollY === 0) window.scrollTo({ top: spot, behavior: "instant" });
          doneScroll();
        });
      });
    }
    return () => {
      removeEventListener("pagehide", saveScroll);
      if (frame) {
        // Gone before its frame: the spot is unused (codex #2383 P2), unless a remount takes it again.
        cancelAnimationFrame(frame);
        releaseScroll();
      }
    };
  }, []);

  const view: HomeworkView = state.view ?? "cards";
  // Stable, so the roster view skips a render when only the memo changes.
  const update = useCallback(
    (index: number, next: Character) =>
      setState((s) => ({ ...s, characters: s.characters.map((c, j) => (j === index ? next : c)) })),
    [],
  );
  const remove = useCallback(
    (index: number) => setState((s) => removeCharacter(s, index)),
    [],
  );
  // 대표 (N28): the press goes through the latest saved state; the note is
  // decided on the next render from what was kept, like the order note (#2380).
  const [asked, setAsked] = useState<string | null>(null);
  const [mainNote, setMainNote] = useState("");
  const toggle = useCallback((name: string) => {
    setState((s) => toggleMain(s, name));
    setAsked(name);
  }, []);
  if (asked !== null) {
    setAsked(null);
    if (state.characters.some((c) => c.name === asked)) {
      const text = state.main === asked ? `${asked}: 대표 캐릭터로 정했어요.` : `${asked}: 대표 캐릭터에서 뺐어요.`;
      // The same words twice in a row would be silent: a no-break space makes them new.
      setMainNote((last) => (last === text ? `${text} ` : text));
    }
  }

  return (
    <div className={quote.page}>
      <a className={quote.skip} href="#hw-main">
        본문으로 건너뛰기
      </a>
      <SiteHeader />
      {/* At least a screen tall, like the loading shell: the footer starts below
          the fold either way, so stored rosters arriving do not push it (390 CLS). */}
      <main id="hw-main" className={styles.main}>
        <section className={quote.hero} aria-labelledby="hw-heading">
          <p className={quote.heroKicker}>내 진행</p>
          <h1 id="hw-heading">숙제 체크</h1>
          <p className={quote.heroCopy}>원정대 주간 레이드와 골드, 한 화면에서.</p>
          <span className={quote.heroIcon} aria-hidden="true">
            <TaskSquare size={18} />
          </span>
          <Link href="/" className={quote.back}>
            <ArrowLeft size={14} aria-hidden="true" /> 홈으로
          </Link>
        </section>
        <div className={quote.band}>
          <div className={styles.workspace}>
            <Summary state={state} now={now} />
            <AddRoster onAdd={(picked) =>
              setState((s) =>
                addCharacters(
                  s,
                  picked.map((p) => ({
                    name: p.characterName,
                    server: p.serverName,
                    className: p.className,
                    itemLevel: p.itemLevel,
                  })),
                ),
              )
            } />
            {state.characters.length === 0 ? (
              <p className={styles.empty}>
                캐릭터 이름을 넣으면 원정대를 불러와요. 레벨에 맞는 레이드 3개를 골드가 많은
                순서로 넣어 드려요(자동 구성은 추정 — 공식 규칙이 아닌 기본값이라 바꿔도 돼요).
              </p>
            ) : (
              <RosterMemo memo={state.memo ?? ""} onChange={(memo) => setState((s) => ({ ...s, memo }))} />
            )}
            {/* One line on the page, the calc basis folded (#1112): nothing removed.
                Above the roster (N31): nothing but the footer follows the view
                box, so switching views moves nothing on screen. */}
            <p className={styles.footnote}>
              진행 상황은 이 브라우저에만 저장되고, 매주 수요일 06:00에 체크가 풀려요.
            </p>
            <MoreDetail className={styles.footnote}>
              골드는 레이드 보상표의 공식 값으로 계산하고, 확인되지 않은 레이드는 &lsquo;데이터
              없음&rsquo;으로 둬요. 더보기 비용은 귀속 골드에서 먼저 빠지고, 골드를 받지 않는
              캐릭터의 더보기도 원정대 합계에서 빼요. 무료 더보기를 쓴 관문은 더보기 체크를
              하지 않으면 비용 없이 계산돼요. 자동 구성(레벨 높은 순 6명·레이드별 최대 골드
              난이도)은 추정이에요. <Link href="/tools/raid-rewards">레이드 보상표</Link>
            </MoreDetail>
            {state.characters.length > 0 && (
              <>
                <RosterBar
                  characters={state.characters}
                  view={view}
                  onView={(next) => setState((s) => ({ ...s, view: next }))}
                  onMove={(from, to) => setState((s) => moveCharacter(s, from, to))}
                  onOrder={(names) =>
                    setState((s) => {
                      const characters = orderByNames(s.characters, names);
                      return characters ? { ...s, characters } : s;
                    })
                  }
                />
                <RosterView
                  characters={state.characters}
                  view={view}
                  main={state.main}
                  onMain={toggle}
                  onUpdate={update}
                  onRemove={remove}
                />
              </>
            )}
            <p className={styles.sr} role="status" aria-live="polite">
              {mainNote}
            </p>
          </div>
        </div>
      </main>
      <footer className={quote.footer}>
        LOAKraken · 브라우저 저장
      </footer>
    </div>
  );
}
