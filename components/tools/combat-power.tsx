"use client";

import { HubTabs } from "@/components/site/hub-tabs";

import {
  useCallback,
  useContext,
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type ReactNode,
} from "react";
import Link from "next/link";
import { keepPreviousData, useIsFetching, useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "@/components/ui/icons/arrow-left";
import { FlashCircle } from "@/components/ui/icons/flash-circle";
import { RotateLeft } from "@/components/ui/icons/rotate-left";
import { UndoArrow } from "@/components/ui/icons/undo-arrow";
import { Select as ChoiceSelect } from "@/components/ui/select";
import {
  characterNameError,
  normalizeCharacterName,
  type Character,
} from "@/lib/character/model";
import { CharacterQueryError, fetchCharacter } from "@/lib/character/client";
import {
  CombatPowerQueryError,
  fetchOptionsWithin,
  isTransient,
  postSimulation,
} from "@/lib/combat-power/client";
import {
  GEM_MAX,
  GEM_MIN,
  GEM_OPTIONS,
  GEM_SERIES,
  currentGems,
  gemEditError,
  gemKey,
  gemText,
  sameGem,
  withGemType,
  WIDEST_GEM_TEXT,
  type CurrentGem,
  type GemEdit,
} from "@/lib/combat-power/ark-gems";
import { BOSS_LEVEL_NOTE, SUPPORT_SCORE_NOTE, arkGridRealView } from "@/lib/character/efficiency-real";
import { positionOf } from "@/lib/character/detail";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ArkGemRanking } from "./ark-gem-ranking";
import { GemProcessingRanking, GemRankingEnabled } from "./gem-processing-ranking";
import { SimRemovedKinds } from "./sim-removed";
import { engravingCardTitle, gearCardWords, openNote } from "@/lib/combat-power/open-note";
import { REMOVED_TREE, type SimRemovable, withoutRemovedParts } from "@/lib/combat-power/removed-kinds";

/** No kind removed (WEB_REMOVED_KINDS empty or unset). */
const NO_REMOVED: readonly SimRemovable[] = [];
import { gemName, type GemSwap } from "@/lib/combat-power/gem-ranking";
import {
  ARM_GUARD_GRADES,
  AVATAR_ALL,
  AVATAR_LOCKED_NOTE,
  avatarGradeName,
  avatarGradeOf,
  avatarPartName,
  currentAvatar,
  setAvatarGrade,
  type CurrentAvatar,
  ARM_GUARD_MAX,
  notComputedHere,
  bandLabel,
  ROLE_REASONS,
  roleLine,
  roleReasonOf,
  GEAR_TYPES,
  NO_ADVANCED_REFINE,
  hasNoAdvancedRefine,
  GRADES,
  GRADE_LABEL,
  kindName,
  braceletName,
  gradeWithValue,
  arkPassiveMax,
  arkPassiveNote,
  isArkPassiveOpen,
  isCoreOpen,
  isAdvancedRefineOpen,
  isOpen,
  isRefineOpen,
  isUpgradeGear,
  KARMA_MAX,
  KARMA_TREE,
  karmaLevelOf,
  polishValue,
  polishOptionText,
  polishSwapOf,
  polishSwapValue,
  polishPreset,
  polishPresetOf,
  wornPolish,
  POLISH_NONE,
  refineBulk,
  refineBulkParts,
  refineEdit,
  type Grade,
  NO_EDITS,
  combatPowerFailureCopy,
  droppedChanges,
  droppedNotice,
  gemLevel,
  hasComputed,
  pinDelta,
  toChanges,
  type Current,
  type Edits,
  type Options,
  type PolishPreset,
  type PolishValues,
  type Simulation,
  gemLabels,
} from "@/lib/combat-power/model";
import {
  historyReducer,
  isEmpty,
  applySaved,
  parseSaved,
  savedKey,
  serializeSaved,
  startHistory,
} from "@/lib/combat-power/history";
import { editsFor, gearTypeOf, type SpecUpChange } from "@/lib/spec-up/model";
import { retryLabel } from "@/lib/api/rate-limit";
import { GAME_UPDATE_COPY, isGameUpdate } from "@/lib/api/game-update";
import { useRateLimit } from "@/lib/api/use-rate-limit";
import { SiteHeader } from "@/components/site/site-header";
import quote from "./material-quote.module.css";
import styles from "./combat-power.module.css";
import { FpEnd } from "@/components/ui/fp-end";

const power = (value: number) =>
  value.toLocaleString("ko-KR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const signed = (value: number) =>
  `${value > 0 ? "+" : value < 0 ? "−" : "±"}${power(Math.abs(value))}`;

/** Delays edits so dragging through levels sends one request (PM-프론트 18:49). */
function useDebounced<T>(value: T, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

/** Backend echoes polish/bracelet grades as LOW·MID·HIGH; show 하·중·상. */
const gradeText = (text: string | null | undefined) =>
  text?.replace(/\b(LOW|MID|HIGH)\b/g, (grade) => GRADE_LABEL[grade] ?? grade);

/** Gem level 0 removes the gem (backend #250). */
const gemOption = (level: number) => (level === 0 ? "빼기" : String(level));
/** The longest of some labels (by characters): the ranking's held row sizes by it (#2125 P3). */
const longest = (labels: readonly string[]) => labels.reduce((a, b) => (b.length > a.length ? b : a), "");

/** How a change's from/to reads: gem 0 is "빼기", grade codes are 하·중·상. */
const changeText = (kind: string, text: string | null | undefined) =>
  (kind === "GEM_LEVEL" || kind === "GEM_LEVEL_ALL") && text === "0" ? "빼기" : gradeText(text);

const range = (from: number, to: number) =>
  Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);

/** The choices plus the current value when it lies outside them (a weapon at +8 under refineMin 10),
 * so the select never shows empty and picking it back is "no change". */
const withCurrent = (values: number[], current: number) =>
  values.includes(current) ? values : [...values, current].sort((x, y) => x - y);

/** The parts of the character the first cut can change. */
function currentOf(
  data: Character,
  karmaSim = false,
  armorSim = false,
  gemSim = false,
  options: Pick<Options, "avatarParts" | "avatarTargetGrades"> | null = null,
  removed: readonly SimRemovable[] = NO_REMOVED,
) {
  // 2부 day (WEB_REMOVED_KINDS): a removed kind reads as not there, so its editors draw nothing and no change of it
  // is made. Empty: every line below is as it was.
  const gone = (kind: SimRemovable) => removed.includes(kind);
  const worn = (data.loadout.gems?.items ?? []).flatMap((gem) =>
    gem.slot != null && gem.level != null
      ? [{ slot: gem.slot, level: gem.level, name: gem.name ?? `보석 ${gem.slot + 1}` }]
      : [],
  );
  const labels = gemLabels(worn, data.loadout.gems?.effects?.skills);
  const gems = worn.map((gem) => ({ ...gem, label: labels.get(gem.slot) ?? gem.name }));
  const quality = (item: (typeof data.loadout.equipment)[number]) => (gone("EQUIPMENT_QUALITY") ? null : (item.detail?.quality ?? null));
  const gear = data.loadout.equipment.flatMap((item, index) =>
    (GEAR_TYPES as readonly string[]).includes(item.type ?? "") &&
    (item.detail?.refineLevel != null || quality(item) != null)
      ? [
          {
            index,
            type: item.type ?? "",
            name: item.name ?? item.type ?? "",
            refine: item.detail?.refineLevel ?? null,
            quality: quality(item),
            // No advanced step on 전율 gear: nothing to show or edit. A weapon's opens only when it is 업화; any
            // other weapon (에스더, special, 결단) has no model, so its field is hidden (PM 총괄 11-21).
            advanced:
              gone("EQUIPMENT_ADVANCED_REFINE") || hasNoAdvancedRefine(item.name) || (item.type === "무기" && !isUpgradeGear(item.name))
                ? null
                : (item.detail?.advancedRefineLevel ?? null),
            noAdvanced: !gone("EQUIPMENT_ADVANCED_REFINE") && hasNoAdvancedRefine(item.name),
            upgrade: isUpgradeGear(item.name),
          },
        ]
      : [],
  );
  const isGrade = (value: string | null | undefined): value is Grade =>
    (GRADES as readonly string[]).includes(value ?? "");
  const polish = data.loadout.equipment.flatMap((item, index) =>
    (gone("POLISH") ? [] : (item.detail?.polishEffects ?? [])).map((effect, line) => ({
      index,
      line,
      item: item.name ?? item.type ?? "",
      part: item.type ?? null,
      option: effect.name,
      value: effect.value,
      grade: isGrade(effect.grade) ? effect.grade : null,
    })),
  );
  const braceletItem = data.loadout.equipment.find((item) => item.type === "팔찌");
  // Range-type lines (combat stats) have no grade and are not changeable yet.
  const bracelet = (gone("BRACELET_EFFECT") ? [] : (braceletItem?.detail?.braceletEffects ?? [])).flatMap((effect, line) =>
    isGrade(effect.grade)
      ? [{ line, text: effect.text, name: braceletName(effect.text), grade: effect.grade }]
      : [],
  );
  const engravings = (data.loadout.engravings?.arkPassiveEffects ?? []).flatMap((item) =>
    item.name && item.level != null ? [{ name: item.name, level: item.level }] : [],
  );
  const stones = gone("ABILITY_STONE") ? [] : data.loadout.equipment.flatMap((item) => item.detail?.stoneEngravings ?? []);
  // EVOLUTION / LEAP (WEB_REMOVED_KINDS, 2부 day): that tree's points are not drawn; 깨달음's always are.
  const arkPassive = (data.loadout.arkPassive?.points ?? []).flatMap((item) =>
    item.name && item.value != null && !(REMOVED_TREE[item.name] && gone(REMOVED_TREE[item.name]))
      ? [{ tree: item.name, points: item.value }]
      : [],
  );
  const cores = (data.loadout.arkGrid?.slots ?? []).flatMap((slot) =>
    slot.index != null && slot.grade && slot.point != null
      ? [{ slotIndex: slot.index, name: slot.name ?? `코어 ${slot.index + 1}`, grade: slot.grade, point: slot.point }]
      : [],
  );
  const guardItem = data.loadout.equipment.find((item) => item.type === "완갑");
  const armGuard =
    guardItem && guardItem.detail?.refineLevel != null && guardItem.grade
      ? { level: guardItem.detail.refineLevel, grade: guardItem.grade, name: guardItem.name ?? "팔 보호구" }
      : null;
  // 깨달음 카르마 레벨 (api #1004): only where the screen edits it, and only once it was read.
  // KARMA_LEVEL (WEB_REMOVED_KINDS) removes this level only; the 깨달음 tree's points stay.
  const karma = karmaSim && !gone("KARMA_LEVEL") ? karmaLevelOf(data.loadout.arkPassive?.points) : null;
  // 아크 그리드 젬 (ARK_GEM_SIM, api #1079): the gems a swap starts from, in the cores that are open.
  const arkGems = gemSim ? currentGems(data.loadout.arkGrid?.slots ?? [], isCoreOpen) : [];
  // 아바타 등급 (api #1169): only while the options offer parts and grades (empty lists while its switch is off).
  const avatar = currentAvatar(data.avatarGrades, options);
  // Armour 재련 · 상급 재련 (ARMOR_CP_SIM): the rows open and their edits go out.
  // EQUIPMENT_REFINE / ARM_GUARD / ENGRAVING_LEVEL (2부 extension): those parts read as not there; none listed: as is.
  return withoutRemovedParts(
    { gems, gear, polish, bracelet, engravings, stones, arkPassive, karma, cores, arkGems, armGuard, armor: armorSim, avatar },
    removed,
  );
}

function Choice({
  label,
  caption,
  value,
  original,
  values,
  onChange,
}: {
  label: string;
  caption?: string;
  value: string;
  original: string | null;
  values: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <label className={styles.select} data-changed={(original != null && value !== original) || undefined}>
      {caption && <span className={styles.caption} aria-hidden="true">{caption}</span>}
      <span className={styles.sr}>{label}</span>
      <ChoiceSelect
        value={value}
        onValueChange={onChange}
        items={[...(original == null ? [{ value: "", label: "—" }] : []), ...values]}
      />
    </label>
  );
}

function Card({
  id,
  title,
  locked,
  children,
}: {
  id: string;
  title: string;
  /** 1차판 밖: current values only, with the reason once under the title. */
  locked?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={styles.card} aria-labelledby={id}>
      <header className={styles.cardHead}>
        <h2 id={id}>{title}</h2>
        {locked && <span className={styles.lockedBadge}>준비 중</span>}
      </header>
      {locked && <p className={styles.none}>{LOCKED_NOTE}</p>}
      <ul className={styles.rows}>{children}</ul>
    </section>
  );
}

const LOCKED_NOTE = "계산식을 확인하고 있어 아직 바꿀 수 없어요. 확인되는 대로 열어요.";

/**
 * 재련 한꺼번에 (PM 총괄 12-01, reference spec L52): pick parts (the gear rows whose 재련 is open, named as those rows;
 * armour picked first), one stage, then apply: each picked part gets the ordinary 재련 edit, as one 이전 step. Shown
 * only with two or more open parts (the armour gate shut: the weapon alone, no bulk). No 품질 or 상급 재련 here.
 */
function RefineBulk({
  parts,
  values,
  setEdits,
}: {
  parts: Current["gear"];
  values: number[];
  setEdits: (update: (prev: Edits) => Edits) => void;
}) {
  const lead = useId();
  const [picked, setPicked] = useState<number[]>(() => parts.filter((item) => item.type !== "무기").map((item) => item.index));
  // The highest stage worn among the parts, inside the options' range: the usual aim is to bring the rest up to it.
  const [stage, setStage] = useState<number>(() => {
    const top = Math.max(...parts.map((item) => item.refine ?? values[0]));
    return Math.min(values[values.length - 1], Math.max(values[0], top));
  });
  const toggle = (index: number) =>
    setPicked((prev) => (prev.includes(index) ? prev.filter((at) => at !== index) : [...prev, index]));
  return (
    <div className={styles.refineBulk} role="group" aria-labelledby={lead}>
      <span id={lead} className={styles.refineBulkLead}>
        재련 한꺼번에
      </span>
      <div className={styles.presets}>
        {parts.map((item) => (
          <button
            key={item.index}
            type="button"
            className={`${styles.preset} hit-44`}
            aria-pressed={picked.includes(item.index)}
            onClick={() => toggle(item.index)}
          >
            {item.type}
          </button>
        ))}
      </div>
      <span className={styles.bulk}>
        <ChoiceSelect
          value={String(stage)}
          onValueChange={(value) => setStage(Number(value))}
          aria-label="고른 부위의 재련 단계"
          items={values.map((value) => ({ value: String(value), label: `+${value}` }))}
        />
      </span>
      <button
        type="button"
        className={`${styles.preset} hit-44`}
        disabled={picked.length === 0}
        onClick={() => setEdits((prev) => refineBulk(prev, parts, picked, stage))}
      >
        고른 부위에 적용
      </button>
    </div>
  );
}

/** 연마 한꺼번에: the grades the options offer, then no scoring option. */
const POLISH_PRESETS: readonly { value: PolishPreset; label: string }[] = [
  { value: "HIGH", label: "모두 상" },
  { value: "MID", label: "모두 중" },
  { value: "LOW", label: "모두 하" },
  { value: POLISH_NONE, label: "모두 없음" },
];

/** A control the 1차판 keeps closed: the current value and "준비 중". */
function Locked({ caption, value }: { caption: string; value: ReactNode }) {
  return (
    <span className={styles.locked} title={LOCKED_NOTE}>
      {caption} {value} · 준비 중
    </span>
  );
}

function Select({
  label,
  caption,
  value,
  original,
  values,
  format = String,
  onChange,
}: {
  label: string;
  /** Short visible name when the row does not say what the number is. */
  caption?: string;
  value: number;
  original: number;
  values: number[];
  /** Option text; the number itself by default. */
  format?: (value: number) => string;
  onChange: (value: number) => void;
}) {
  return (
    <label className={styles.select} data-changed={value !== original || undefined}>
      {caption && <span className={styles.caption} aria-hidden="true">{caption}</span>}
      <span className={styles.sr}>{label}</span>
      <ChoiceSelect
        value={value}
        onValueChange={onChange}
        items={values.map((level) => ({ value: level, label: format(level) }))}
      />
    </label>
  );
}

/**
 * One gem worn and the gem to try in its place (api #1079): type (that core's three), 의지력 효율, point and two
 * options of the type with their levels. Folded to one line (the gem as it reads now) until opened; a type change
 * keeps the options the new type rolls (withGemType). A swap the api would refuse says why and is not sent.
 */
function GemRow({
  gem,
  swap,
  onChange,
  onReset,
}: {
  gem: CurrentGem;
  swap: GemEdit;
  onChange: (next: GemEdit) => void;
  onReset: () => void;
}) {
  const name = `${gem.core.replace(/^.*:\s*/, "")} 젬 ${gem.index + 1}`;
  const changed = !sameGem(swap, gem.edit);
  const error = gemEditError(swap, gem.series);
  const pool = GEM_OPTIONS[swap.gemType] ?? [];
  const levels = range(GEM_MIN, GEM_MAX);
  const effect = (i: 0 | 1, next: Partial<GemEdit["effects"][number]>) => {
    const effects = [...swap.effects] as GemEdit["effects"];
    effects[i] = { ...effects[i], ...next };
    onChange({ ...swap, effects });
  };
  // The editor (seven selects) only while the row is open (#1947): a closed <details> still renders its children, so
  // every gem's editor re-rendered on each edit and mounted on load (24 gems at CPU 4×: type change max INP
  // 176 → 136ms, load long tasks 315 → 273ms).
  const [open, setOpen] = useState(false);
  const summary = useRef<HTMLElement>(null);
  return (
    <li className={styles.gemRow}>
      <details className={styles.gemDetails} onToggle={(event) => setOpen(event.currentTarget.open)}>
        <summary
          ref={summary}
          className={`${styles.gemSummary} hit-44`}
          data-changed={changed || undefined}
          // The editor in the press's own event (#1967): the toggle event comes a task later, so the first open frame
          // showed the row without its fields. Mouse, Enter and Space all click a summary; toggle still syncs after.
          onClick={(event) => setOpen(!(event.currentTarget.parentElement as HTMLDetailsElement).open)}
        >
          <span className={styles.rowName}>{name}</span>
          <span className={styles.gemText}>
            {gemText(swap)}
            {!gem.active && " · 꺼진 젬"}
          </span>
        </summary>
        {open && (
          <div className={styles.gemEditor}>
            <Choice
              label={`${name} 종류`}
              caption="종류"
              value={swap.gemType}
              original={gem.edit.gemType}
              values={GEM_SERIES[gem.series].map((type) => ({ value: type, label: type }))}
              onChange={(type) => onChange(withGemType(swap, type))}
            />
            <Select
              label={`${name} 의지력 효율`}
              caption="의지력 효율"
              value={swap.willEfficiency}
              original={gem.edit.willEfficiency}
              values={levels}
              onChange={(willEfficiency) => onChange({ ...swap, willEfficiency })}
            />
            <Select
              label={`${name} 포인트`}
              caption="포인트"
              value={swap.point}
              original={gem.edit.point}
              values={levels}
              onChange={(point) => onChange({ ...swap, point })}
            />
            {([0, 1] as const).map((i) => (
              <span key={i} className={styles.gemOption}>
                <Choice
                  label={`${name} 옵션 ${i + 1}`}
                  caption={`옵션 ${i + 1}`}
                  value={swap.effects[i].name}
                  original={gem.edit.effects[i].name}
                  // The other line's option is not offered: one gem rolls two different options.
                  values={pool
                    .filter((option) => option === swap.effects[i].name || option !== swap.effects[1 - i].name)
                    .map((option) => ({ value: option, label: option }))}
                  onChange={(option) => effect(i, { name: option })}
                />
                <Select
                  label={`${name} 옵션 ${i + 1} 레벨`}
                  caption="레벨"
                  value={swap.effects[i].level}
                  original={gem.edit.effects[i].level}
                  values={levels}
                  onChange={(level) => effect(i, { level })}
                />
              </span>
            ))}
            {/* Its room is held while the editor is open: at 320 it wrapped onto a line of its own on the first edit and
                pushed every gem below down 40px (12-01 walk). Unchanged, it is unseen and so out of the tab order and
                the accessibility tree; pressed, it hides, so focus goes to the gem's own line, which now reads the worn
                gem. */}
            <button
              type="button"
              className={`${styles.gemReset} hit-44`}
              data-idle={!changed || undefined}
              disabled={!changed}
              onClick={() => {
                onReset();
                summary.current?.focus();
              }}
            >
              지금 젬으로 되돌리기
            </button>
            {/* Always there, its text changing: a status region mounted with its text may go unread (#1928 P3). */}
            <p className={styles.gemError} role="status">
              {error ?? ""}
            </p>
          </div>
        )}
      </details>
    </li>
  );
}

/**
 * 아바타 등급 (api #1169): each part's grade worn and the grade to try, from the options' parts and target grades.
 * 모두 sets every part (the request's ALL); a one-piece avatar is one row, as TOP changes 상의 and 하의 together. A
 * grade worn that is not a target (희귀, 읽지 못함, one the api adds later) stays pickable as 지금, so picking it back
 * is no change.
 */
function AvatarCard({
  avatar,
  edits,
  setEdits,
}: {
  avatar: CurrentAvatar;
  edits: Edits;
  setEdits: (update: (prev: Edits) => Edits) => void;
}) {
  const targets = avatar.grades.map((grade) => ({ value: grade, label: avatarGradeName(grade) }));
  return (
    <section className={styles.card} aria-labelledby="cp-avatar">
      <header className={styles.cardHead}>
        <h2 id="cp-avatar">아바타 등급</h2>
        {!avatar.locked && avatar.parts.includes(AVATAR_ALL) && (
          <label className={`${styles.bulk} ${styles.avatarBulk}`}>
            <span>모두</span>
            <ChoiceSelect
              value={edits.avatar[AVATAR_ALL] ?? ""}
              onValueChange={(grade) =>
                setEdits((prev) => ({ ...prev, avatar: grade ? { [AVATAR_ALL]: grade } : ({} as Edits["avatar"]) }))
              }
              aria-label="아바타 모두 같은 등급으로"
              items={[{ value: "", label: "그대로" }, ...targets]}
            />
          </label>
        )}
      </header>
      {/* A part the api could not read: it takes no avatar edit for this character, so the grades are text only and
          the reason is said once (PM-프론트 #2037 P2). The rows keep their height (min 44px). */}
      {avatar.locked && <p className={styles.none}>{AVATAR_LOCKED_NOTE}</p>}
      <ul className={`${styles.rows} ${styles.avatarRows}`}>
        {avatar.rows.map((row) => {
          const name = row.onePiece ? "상의·하의(한벌)" : avatarPartName(row.part);
          const worn = avatarGradeName(row.grade);
          return (
            <li key={row.part}>
              <span className={styles.rowName}>{name}</span>
              <span className={styles.rowFrom}>{row.overlay ? `${worn} · 덧입기만` : worn}</span>
              {!avatar.locked && (
                <Choice
                  label={`${name} 아바타 등급`}
                  value={avatarGradeOf(edits, row)}
                  original={row.grade}
                  values={avatar.grades.includes(row.grade) ? targets : [{ value: row.grade, label: `${worn}(지금)` }, ...targets]}
                  onChange={(grade) => setEdits((prev) => setAvatarGrade(prev, avatar.rows, row.part, grade))}
                />
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Editors({
  options,
  current,
  edits,
  setEdits,
  gemRanking,
}: {
  options: Options;
  current: ReturnType<typeof currentOf>;
  edits: Edits;
  setEdits: (update: (prev: Edits) => Edits) => void;
  /** 바꿔 본 젬 순위, right under the gems it ranks. */
  gemRanking?: ReactNode;
}) {
  const gemValues = options.gemLevels;
  const refineValues = range(options.refineMin, options.refineMax);
  const qualityValues = range(0, options.qualityMax);
  const braceletFamilies = (options.braceletOptions ?? []).map((option) => ({ value: option.name, label: option.name }));
  const gradeValues = options.polishGrades.map((grade) => ({
    value: grade,
    label: GRADE_LABEL[grade] ?? grade,
  }));
  // 2부 day (WEB_REMOVED_KINDS): a removed kind's card or field is not drawn, and the words naming it go.
  const removed = useContext(SimRemovedKinds);
  const gone = (kind: SimRemovable) => removed.includes(kind);
  const gearWords = gearCardWords(gone);
  return (
    // Drawn once whole (data-fp-whole): the first HTML can arrive in parts, and a row's select half-in sat beside its
    // name, then wrapped under it (CI 11-30, 320); the 보석 heading dropped when its 모두 select came. Its end mark also
    // lets the column below it (one-column screens) wait, so the cards arriving never push it down.
    <div className={styles.editors} data-fp-whole="">
      <section className={styles.card} aria-labelledby="cp-gems">
        <header className={styles.cardHead}>
          <h2 id="cp-gems">보석</h2>
          {current.gems.length > 0 && (
            <label className={styles.bulk}>
              <span>모두</span>
              <ChoiceSelect
                value={edits.gemAll == null ? "" : String(edits.gemAll)}
                onValueChange={(v) =>
                  setEdits((prev) => ({
                    ...prev,
                    gemAll: v ? Number(v) : null,
                    gems: {},
                  }))
                }
                aria-label="보석 모두 같은 레벨로"
                items={[
                  { value: "", label: "그대로" },
                  ...gemValues.map((level) => ({ value: String(level), label: level === 0 ? "모두 빼기" : `${level}레벨` })),
                ]}
              />
            </label>
          )}
        </header>
        {current.gems.length === 0 ? (
          <p className={styles.none}>장착한 보석이 없어요.</p>
        ) : (
          <ul className={styles.rows}>
            {current.gems.map((gem) => (
              <li key={gem.slot}>
                <span className={styles.rowName}>{gem.label}</span>
                <span className={styles.rowFrom}>Lv.{gem.level}</span>
                <Select
                  label={`${gem.label} 레벨`}
                  value={gemLevel(edits, gem)}
                  original={gem.level}
                  values={gemValues}
                  format={gemOption}
                  onChange={(level) =>
                    setEdits((prev) => ({ ...prev, gems: { ...prev.gems, [gem.slot]: level } }))
                  }
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      {gearWords.shown && (
        <section className={styles.card} aria-labelledby="cp-gear">
          <header className={styles.cardHead}>
            <h2 id="cp-gear">{gearWords.heading}</h2>
          </header>
          {refineBulkParts(current).length >= 2 && (
            <RefineBulk parts={refineBulkParts(current)} values={refineValues} setEdits={setEdits} />
          )}
          {/* 계산 검증 10-12 00:46: armour quality only raises 생명 활성력. */}
          {current.gear.some((item) => item.type !== "무기" && item.quality != null) && (
            <p className={styles.none}>
              방어구 품질은 생명 활성력(체력)만 올려 딜러 전투력은 그대로예요. 전투력에는 무기 품질이 들어가요.
            </p>
          )}
          {current.gear.length === 0 ? (
            <p className={styles.none}>{gearWords.empty}</p>
          ) : (
            <ul className={styles.rows}>
              {current.gear.map((item) => (
                <li key={item.index}>
                  <span className={styles.rowName}>{item.name}</span>
                  {item.refine != null && !isRefineOpen(item.type, current.armor) ? (
                    <Locked caption="재련" value={`+${item.refine}`} />
                  ) : item.refine != null ? (
                    <Select
                      label={`${item.type} 재련 단계`}
                      caption="재련"
                      value={
                        refineEdit(edits.refine[item.index], item, { min: options.refineMin, max: options.refineMax }, current.armor) ??
                        item.refine
                      }
                      original={item.refine}
                      values={withCurrent(refineValues, item.refine)}
                      onChange={(refine) =>
                        setEdits((prev) => ({ ...prev, refine: { ...prev.refine, [item.index]: refine } }))
                      }
                    />
                  ) : gone("EQUIPMENT_REFINE") ? null : (
                    <span className={styles.rowFrom}>재련 —</span>
                  )}
                  {item.noAdvanced && (
                    <span className={styles.rowFrom} title={NO_ADVANCED_REFINE}>
                      상급 재련 없음
                    </span>
                  )}
                  {item.advanced != null && !isAdvancedRefineOpen(item.type, current.armor, item.upgrade) && (
                    <Locked caption="상급" value={item.advanced} />
                  )}
                  {item.advanced != null && isAdvancedRefineOpen(item.type, current.armor, item.upgrade) && (
                    <Select
                      label={`${item.type} 상급 재련 단계`}
                      caption="상급"
                      value={edits.advanced[item.index] ?? item.advanced}
                      original={item.advanced}
                      values={range(0, options.advancedRefineMax)}
                      onChange={(level) =>
                        setEdits((prev) => ({ ...prev, advanced: { ...prev.advanced, [item.index]: level } }))
                      }
                    />
                  )}
                  {item.quality != null ? (
                    <Select
                      label={`${item.type} 품질`}
                      caption="품질"
                      value={edits.quality[item.index] ?? item.quality}
                      original={item.quality}
                      values={qualityValues}
                      onChange={(quality) =>
                        setEdits((prev) => ({ ...prev, quality: { ...prev.quality, [item.index]: quality } }))
                      }
                    />
                  ) : gone("EQUIPMENT_QUALITY") ? null : (
                    <span className={styles.rowFrom}>품질 —</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {current.armGuard && (
        <Card id="cp-arm-guard" title="팔 보호구" locked={!isOpen("ARM_GUARD")}>
          <li>
            <span className={styles.rowName}>{current.armGuard.name}</span>
            {!isOpen("ARM_GUARD") ? (
              <Locked caption="단계" value={`+${current.armGuard.level} · ${current.armGuard.grade}`} />
            ) : (
              <>
                <Select
                  label="팔 보호구 단계"
                  caption="단계"
                  value={edits.armGuard.level ?? current.armGuard.level}
                  original={current.armGuard.level}
                  values={range(0, ARM_GUARD_MAX)}
                  onChange={(level) => setEdits((prev) => ({ ...prev, armGuard: { ...prev.armGuard, level } }))}
                />
                <Choice
                  label="팔 보호구 등급"
                  caption="등급"
                  value={edits.armGuard.grade ?? current.armGuard.grade}
                  original={current.armGuard.grade}
                  values={ARM_GUARD_GRADES.map((grade) => ({ value: grade, label: grade }))}
                  onChange={(grade) => setEdits((prev) => ({ ...prev, armGuard: { ...prev.armGuard, grade } }))}
                />
              </>
            )}
          </li>
        </Card>
      )}

      {/* 아바타 등급 (api #1169): drawn only while the options offer parts and grades, so with its switch off there
          is no card and no room kept for one. */}
      {current.avatar && <AvatarCard avatar={current.avatar} edits={edits} setEdits={setEdits} />}

      {current.polish.length > 0 && (
        <Card id="cp-polish" title="연마" locked={!isOpen("POLISH")}>
          {/* 연마 한꺼번에 (PM 총괄 11-21, X1): every line at one grade on its own option, or every line with no
              scoring option. One press is one 이전; a button is pressed while every line is at it. */}
          {isOpen("POLISH") && (
            <li className={styles.presetRow}>
              <div className={styles.presets} role="group" aria-label="연마 모든 줄 한꺼번에">
                {POLISH_PRESETS.filter((preset) => preset.value === POLISH_NONE || options.polishGrades.includes(preset.value)).map(
                  (preset) => (
                    <button
                      key={preset.value}
                      type="button"
                      className={`${styles.preset} hit-44`}
                      aria-pressed={polishPresetOf(edits, current.polish) === preset.value}
                      onClick={() => setEdits((prev) => polishPreset(prev, current.polish, preset.value))}
                    >
                      {preset.label}
                    </button>
                  ),
                )}
              </div>
            </li>
          )}
          {current.polish.map((line) => {
            const key = `${line.index}:${line.line}`;
            // A spec-up 연마 step (api #951) puts another accessory in: the line names its new option, the one worn
            // now under it, and a line with no scoring option has no grade to pick (never the raw "NONE").
            const swap = polishSwapOf(edits, line);
            if (swap != null)
              return (
                <li key={key}>
                  <span className={styles.rowName}>
                    {polishOptionText(swap)}
                    <small className={styles.rowSub}>
                      {`${line.item} · 지금 ${line.option} ${line.value} `}
                      {/* Back to the worn line, this line only (review P3 #1700); 이전 undoes it. */}
                      <button
                        type="button"
                        className={styles.link}
                        aria-label={`${line.item} 연마 ${line.line + 1} 지금 줄로 되돌리기`}
                        onClick={() => setEdits((prev) => wornPolish(prev, key))}
                      >
                        되돌리기
                      </button>
                    </small>
                  </span>
                  {swap === POLISH_NONE ? (
                    <span className={styles.locked}>등급 없음</span>
                  ) : (
                    <Choice
                      label={`${line.item} ${polishOptionText(swap)} 등급`}
                      value={edits.polish[key] ?? line.grade ?? ""}
                      // Not the line worn: every grade is a change, and there is no empty pick.
                      original=""
                      values={options.polishGrades.map((grade) => ({
                        value: grade,
                        label: gradeWithValue(grade, polishSwapValue(options.polishValues, swap, grade, line.part)),
                      }))}
                      onChange={(grade) =>
                        setEdits((prev) => ({ ...prev, polish: { ...prev.polish, [key]: grade as Grade } }))
                      }
                    />
                  )}
                </li>
              );
            return (
              <li key={key}>
                <span className={styles.rowName}>
                  {line.option}
                  <small className={styles.rowSub}>
                    {line.item} · {line.value}
                  </small>
                </span>
                {!isOpen("POLISH") ? (
                  <Locked caption="등급" value={line.grade ? gradeWithValue(line.grade, line.value) : "—"} />
                ) : (
                  <Choice
                    label={`${line.item} ${line.option} 등급`}
                    value={edits.polish[key] ?? line.grade ?? ""}
                    original={line.grade}
                    values={options.polishGrades.map((grade) => ({
                      value: grade,
                      label: gradeWithValue(
                        grade,
                        polishValue(options.polishValues, line.option, { value: line.value, grade: line.grade }, grade),
                      ),
                    }))}
                    onChange={(grade) =>
                      setEdits((prev) => ({ ...prev, polish: { ...prev.polish, [key]: grade as Grade } }))
                    }
                  />
                )}
              </li>
            );
          })}
        </Card>
      )}

      {current.bracelet.length > 0 && (
        <Card id="cp-bracelet" title="팔찌" locked={!isOpen("BRACELET_EFFECT")}>
          {current.bracelet.map((line) => (
            <li key={line.line}>
              <span className={styles.rowName}>{line.text}</span>
              {!isOpen("BRACELET_EFFECT") ? (
                <Locked caption="등급" value={line.grade ? (GRADE_LABEL[line.grade] ?? line.grade) : "—"} />
              ) : (
                <>
                  {/* The family comes from the backend's list (#332); a line
                      whose text is not a listed family keeps its own name. */}
                  <Choice
                    label={`팔찌 ${line.line + 1}번째 효과 계열`}
                    caption="계열"
                    value={edits.braceletName[line.line] ?? line.name}
                    original={line.name}
                    values={[
                      ...(braceletFamilies.some((f) => f.value === line.name) ? [] : [{ value: line.name, label: line.name }]),
                      ...braceletFamilies,
                      { value: "없음", label: "빼기" },
                    ]}
                    onChange={(name) =>
                      setEdits((prev) => ({ ...prev, braceletName: { ...prev.braceletName, [line.line]: name } }))
                    }
                  />
                  <Choice
                    label={`팔찌 ${line.name} 등급`}
                    caption="등급"
                    value={edits.bracelet[line.line] ?? line.grade ?? ""}
                    original={line.grade}
                    values={gradeValues}
                    onChange={(grade) =>
                      setEdits((prev) => ({ ...prev, bracelet: { ...prev.bracelet, [line.line]: grade as Grade } }))
                    }
                  />
                </>
              )}
            </li>
          ))}
        </Card>
      )}

      {(current.engravings.length > 0 || current.stones.length > 0) && (
        <Card id="cp-engravings" title={engravingCardTitle(gone)}>
          {current.engravings.map((item) => (
            <li key={`e-${item.name}`}>
              <span className={styles.rowName}>{item.name}</span>
              <span className={styles.rowFrom}>Lv.{item.level}</span>
              <Select
                label={`${item.name} 각인 레벨`}
                value={edits.engraving[item.name] ?? item.level}
                original={item.level}
                values={options.engravingLevels}
                onChange={(level) =>
                  setEdits((prev) => ({ ...prev, engraving: { ...prev.engraving, [item.name]: level } }))
                }
              />
            </li>
          ))}
          {current.stones.map((item) => (
            <li key={`s-${item.name}`}>
              <span className={styles.rowName}>
                {item.name}
                <small className={styles.rowSub}>어빌리티 스톤</small>
              </span>
              <span className={styles.rowFrom}>Lv.{item.level}</span>
              <Select
                label={`스톤 ${item.name} 레벨`}
                value={edits.stone[item.name] ?? item.level}
                original={item.level}
                values={options.stoneLevels}
                onChange={(level) =>
                  setEdits((prev) => ({ ...prev, stone: { ...prev.stone, [item.name]: level } }))
                }
              />
            </li>
          ))}
        </Card>
      )}

      {current.arkPassive.length > 0 && (
        <Card
          id="cp-ark-passive"
          title="아크 패시브"
          locked={!current.arkPassive.some((item) => isArkPassiveOpen(item.tree)) && current.karma == null}
        >
          {current.arkPassive.map((item) => (
            <li key={item.tree}>
              <span className={styles.rowName}>{item.tree}</span>
              {!isArkPassiveOpen(item.tree) ? (
                <Locked caption="포인트" value={`${item.points}P`} />
              ) : (
                <span className={styles.rowFrom}>{item.points}P</span>
              )}
              {isArkPassiveOpen(item.tree) && (
                <PointField
                  name={`ark-passive-${item.tree}`}
                  label={`아크 패시브 ${item.tree} 포인트`}
                  value={edits.arkPassive[item.tree] ?? item.points}
                  original={item.points}
                  max={arkPassiveMax(item.tree)}
                  // The in-game maximum, said beside the field (review P3 #1706); none for the api range.
                  hint={arkPassiveNote(item.tree)}
                  onChange={(points) =>
                    setEdits((prev) => ({ ...prev, arkPassive: { ...prev.arkPassive, [item.tree]: points } }))
                  }
                />
              )}
            </li>
          ))}
          {/* 깨달음 카르마 레벨 (api #1004, KARMA_SIM): its own row, apart from the tree's points. */}
          {current.karma != null && (
            <li key="karma">
              <span className={styles.rowName}>
                깨달음 카르마
                <small className={styles.rowSub}>레벨</small>
              </span>
              <span className={styles.rowFrom}>Lv.{current.karma}</span>
              <Select
                label="깨달음 카르마 레벨"
                value={edits.karma[KARMA_TREE] ?? current.karma}
                original={current.karma}
                values={range(0, KARMA_MAX)}
                onChange={(level) => setEdits((prev) => ({ ...prev, karma: { ...prev.karma, [KARMA_TREE]: level } }))}
              />
            </li>
          )}
        </Card>
      )}

      {current.cores.length > 0 && (
        <Card id="cp-cores" title="아크 그리드 코어" locked={!current.cores.some((item) => isCoreOpen(item.name))}>
          {current.cores.map((item) => {
            const edit = edits.core[item.slotIndex] ?? { grade: item.grade, point: item.point };
            const set = (next: Partial<typeof edit>) =>
              setEdits((prev) => ({ ...prev, core: { ...prev.core, [item.slotIndex]: { ...edit, ...next } } }));
            return (
              <li key={item.slotIndex}>
                <span className={styles.rowName}>{item.name}</span>
                {!isCoreOpen(item.name) ? (
                  <Locked caption={item.grade} value={`${item.point}P`} />
                ) : (
                  <>
                    <Choice
                      label={`${item.name} 등급`}
                      caption="등급"
                      value={edit.grade}
                      original={item.grade}
                      values={options.coreGrades.map((grade) => ({ value: grade, label: grade }))}
                      onChange={(grade) => set({ grade })}
                    />
                    <Select
                      label={`${item.name} 포인트`}
                      caption="포인트"
                      value={edit.point}
                      original={item.point}
                      values={range(0, options.corePointMax)}
                      onChange={(point) => set({ point })}
                    />
                  </>
                )}
              </li>
            );
          })}
        </Card>
      )}

      {/* 아크 그리드 젬 (ARK_GEM_SIM, api #1079): each gem worn in an open core can be swapped for another. */}
      {current.arkGems.length > 0 && (
        <Card id="cp-ark-gems" title="아크 그리드 젬">
          {current.arkGems.map((gem) => {
            const key = gemKey(gem);
            return (
              <GemRow
                key={key}
                gem={gem}
                swap={edits.arkGem[key] ?? gem.edit}
                onChange={(next) => setEdits((prev) => ({ ...prev, arkGem: { ...prev.arkGem, [key]: next } }))}
                onReset={() =>
                  setEdits((prev) => {
                    const rest = { ...prev.arkGem };
                    delete rest[key];
                    return { ...prev, arkGem: rest };
                  })
                }
              />
            );
          })}
        </Card>
      )}
      {gemRanking}
      <p className={styles.later}>{openNote(current.armor, gone)}</p>
      {/* The side waits for this (combat-power.module.css, one-column screens); never drawn. */}
      <template data-cp-editors-end="" />
      <FpEnd />
    </div>
  );
}

/** Ark passive points: typed, applied only when a whole number in range. */
function PointField({
  name,
  label,
  value,
  original,
  max,
  hint,
  onChange,
}: {
  /** The field's form name (one per tree); with autoComplete off, autofill and password managers stay out. */
  name: string;
  label: string;
  value: number;
  original: number;
  max: number;
  /** A short visible note on the range ("최대 70"), read with the field. */
  hint?: string;
  onChange: (value: number) => void;
}) {
  // Typed text while focused; otherwise the applied value (so a reset shows).
  const [draft, setDraft] = useState<string | null>(null);
  // The last keystroke went over the maximum and was held to it (QA P2-1 v0.3.13).
  const [clamped, setClamped] = useState(false);
  const noteId = useId();
  // Gone once the value moves off the maximum (another key, 이전, 초기화).
  const note = clamped && value === max ?`최대 ${max}까지 넣을 수 있어 ${max}에 맞췄어요` : hint;
  return (
    <>
      <label className={styles.select} data-changed={value !== original || undefined}>
        <span className={styles.sr}>{label}</span>
        <input
          className={styles.number}
          name={name}
          autoComplete="off"
          inputMode="numeric"
          aria-describedby={note ? noteId : undefined}
          value={draft ?? String(value)}
          onChange={(event) => {
            const next = event.target.value.replace(/[^\d]/g, "").slice(0, 3);
            if (next === "") {
              setDraft(next);
              return;
            }
            // Typed key by key, "71" passes through 7 first: over the maximum it is held
            // to the maximum, never left at the digits applied before (QA P2-1 v0.3.13).
            const over = Number(next) > max;
            setClamped(over);
            setDraft(over ? String(max) : next);
            // Only a new value is a step (PM-프론트 P3 on #1736): another digit at 70 held to 70 adds no history step,
            // so 이전 never undoes nothing.
            const applied = Math.min(Number(next), max);
            if (applied !== value) onChange(applied);
          }}
          onBlur={() => setDraft(null)}
        />
      </label>
      {/* Outside the label, so the field's name stays the label alone; read as its description,
          and said aloud when it changes to the clamp note. */}
      {note && (
        <span id={noteId} className={`${styles.caption} ${styles.note}`} aria-live="polite">
          {note}
        </span>
      )}
    </>
  );
}

function ResultBand({
  base,
  itemLevel,
  ark,
  data,
  changed,
  stale,
  pin,
  canPin,
  onPin,
  onUnpin,
  offline = false,
  rereading = false,
  role = null,
  readAt = null,
}: {
  /** The character's role reason from its last own answer (kept offline and while read again), or null. */
  role?: string | null;
  /** When the character on screen was read: the date of '공식 전투력 · … 기준'. */
  readAt?: string | null;
  /** No connection while these edits wait for their answer: '—' and the reason, never the last edits' numbers. */
  offline?: boolean;
  /** The character was read again and this data's answer is not in yet: '—', never the old data's numbers (#2306). */
  rereading?: boolean;
  /** 이 상태 고정 (N36): null when nothing is pinned; delta null shows '—' (an answer left a change out, or is not in). */
  pin: { delta: number | null } | null;
  canPin: boolean;
  onPin: () => void;
  onUnpin: () => void;
  base: number | null;
  itemLevel: number | null;
  /**
   * Today's 아크 그리드 효율 and its 보스 피해 환산 Lv (X2), when worked out and shown on this deployment;
   * "held" when the 2부 guard held it (the line says so instead of a value).
   */
  ark: { total: string; bossLevel: string | null; supporter: boolean } | "held" | null;
  data: Simulation | null;
  changed: number;
  stale: boolean;
}) {
  const computed = data && hasComputed(data);
  const before = data?.before ?? base;
  // No answer for these edits on this data yet: '—' in place of numbers.
  const waiting = (offline || rereading) && changed > 0;
  // Changes without a number, split as the 바꾼 것 rows say them (v0.3.15 RC P1-1): not computed for this character
  // (the armour CP gate) is counted as 계산하지 않음, never as 'coming soon'.
  const open = data?.contributions.filter((item) => !(item.status === "OK" && item.delta != null)) ?? [];
  const held = open.filter(notComputedHere).length;
  // The 2부 guard holds every change (web #1977): the band says it is the game update, not a formula being checked.
  const guarded = !!data && data.contributions.length > 0 && data.contributions.every((item) => isGameUpdate(item.reasonCode));
  const counts = (pending: number) =>
    `${pending > 0 ? ` · 계산 준비 중 ${pending}개` : ""}${held > 0 ? ` · 계산하지 않음 ${held}개` : ""}`;
  // A supporter, or a role not read (backend #332): nothing of ours is worked out, so the value is today's official one
  // with its date, the changes are '—' (never '+0.00', which reads as 'no change') and nothing can be pinned; the line
  // under it says why, by reason (PM 총괄 12-08). The same for after = before with delta 0.00 or after / delta null,
  // and offline or while the character is read again: the role is the character's (the caller keeps it).
  const blocked = !!role && changed > 0;
  const at = data?.fetchedAt ?? readAt;
  return (
    <section className={styles.band} aria-labelledby="cp-result" data-stale={stale || undefined}>
      <p id="cp-result" className={styles.bandLabel}>
        {/* Today's value under the guard is not an estimate (2부-day guard walk, PM 총괄 12-04). */}
        {bandLabel(changed, guarded, blocked && at ? savedTime(at) : null)}
      </p>
      <p className={styles.bandValue}>
        {blocked && base != null
          ? power(base)
          : before == null || waiting
            ? "—"
            : power(computed && data.after != null ? data.after : before)}
      </p>
      {/* Its own line, held from the start: beside the value it wrapped under
          it on the first change and pushed everything below 24px (A7). */}
      <p className={styles.bandDelta}>
        {(waiting || blocked) && (
          <>
            <span className={styles.bandDeltaLabel}>지금 캐릭터보다 </span>—
          </>
        )}
        {!blocked && computed && data.delta != null && (
          <>
            {/* Named once a pin can be beside it (N36): which start each line is from. */}
            <span className={styles.bandDeltaLabel}>지금 캐릭터보다 </span>
            <span className={data.delta >= 0 ? styles.gain : styles.loss}>
              {/* The arrow in its own fixed slot and the number with its % as one text: a longer answer never
                  starts any text elsewhere (two text nodes moved the %'s start, a 0.0002 entry at 320). */}
              <span className={styles.bandArrow} aria-hidden="true">
                {data.delta > 0 ? "▲ " : data.delta < 0 ? "▼ " : ""}
              </span>
              {`${signed(data.delta)}${
                data.deltaPercent != null
                  ? ` (${data.deltaPercent < 0 ? "−" : "+"}${Math.abs(data.deltaPercent).toFixed(3)}%)`
                  : ""
              }`}
            </span>
          </>
        )}
      </p>
      {/* 고정한 상태보다 (N36): drawn on the pin's own tap and held while pinned; no % (a ratio would be worked out here). */}
      {pin && (
        <p className={styles.bandDelta}>
          <span className={styles.bandDeltaLabel}>고정한 상태보다 </span>
          {pin.delta == null || blocked ? (
            "—"
          ) : (
            <span className={pin.delta > 0 ? styles.gain : pin.delta < 0 ? styles.loss : undefined}>
              <span className={styles.bandArrow} aria-hidden="true">
                {pin.delta > 0 ? "▲ " : pin.delta < 0 ? "▼ " : ""}
              </span>
              {pin.delta === 0 ? power(0) : signed(pin.delta)}
            </span>
          )}
        </p>
      )}
      <button
        type="button"
        className={`${styles.pinButton} hit-44`}
        aria-disabled={(!pin && (!canPin || blocked)) || undefined}
        onClick={() => (pin ? onUnpin() : canPin && !blocked && onPin())}
      >
        {pin ? "고정 풀기" : "이 상태 고정"}
      </button>
      <p className={styles.bandNote}>
        {/* The role's reason is read out when it comes (as the note above the band was, role=status): its own live
            region, there (empty) from the start so the first reason is announced; the other notes stay quiet. First,
            offline or read again too: nothing of ours would be worked out for this character anyway. */}
        <span role="status">{changed > 0 && blocked && role ? roleLine(role) : null}</span>
        {changed === 0
          ? "아래에서 값을 바꾸면 바로 다시 계산해요."
          : blocked
            ? null
          : offline
            ? "인터넷 연결이 없어 바꾼 값을 아직 계산하지 못했어요. 연결되면 다시 계산해요."
          : rereading
            ? "다시 받은 캐릭터 정보로 계산하고 있어요."
          : guarded
            ? GAME_UPDATE_COPY.simulator(changed)
          : computed && data.delta === 0 && !data.partial
            ? "바꾼 항목은 전투력에 영향이 없어요. 이유는 아래 ‘바꾼 것’에 있어요."
            : computed
            ? `바꾼 ${changed}개 중 계산된 항목만 반영했어요${data.partial || held > 0 ? counts(Math.max(0, data.unsupportedCount - held)) : ""}.`
            : held === 0
              ? `바꾼 ${changed}개 항목은 계산식을 확인하고 있어 아직 반영하지 않았어요.`
              : `바꾼 ${changed}개 항목은 반영하지 않았어요${counts(open.length - held)}. 이유는 아래 ‘바꾼 것’에 있어요.`}
      </p>
      {/* Item level moves with refining; the simulation does not return one, so
          this is today's value, no made-up change (PM-프론트 16:37 ②), and says
          so now that the weapon's refine can change (PM 총괄 11-12). One fixed
          text: nothing in the band changes length when a step is picked (A7). */}
      {itemLevel != null && (
        <p className={styles.bandSub}>
          지금 아이템 레벨 <b>{itemLevel.toLocaleString("ko-KR", { maximumFractionDigits: 2 })}</b>
        </p>
      )}
      {/* X2: today's value too (a gem swap's own share is in 바꿔 본 젬 순위); drawn with the band, so it never moves it. */}
      {ark === "held" && (
        <p className={styles.bandSub}>
          지금 아크 그리드 효율 <span className={styles.pending}>{GAME_UPDATE_COPY.efficiency}</span>
        </p>
      )}
      {ark && ark !== "held" && (
        <p className={styles.bandSub}>
          지금 아크 그리드 효율 <b>{ark.total}</b>
          {(ark.bossLevel || ark.supporter) && " · "}
          {ark.bossLevel ? (
            <>
              {/* What the level is on its term, reachable by keyboard and touch (a title attribute is not). */}
              <Tooltip>
                <TooltipTrigger className={styles.bandTerm} aria-label={`보스 피해 환산: ${BOSS_LEVEL_NOTE}`}>
                  보스 피해 환산
                </TooltipTrigger>
                <TooltipContent>{BOSS_LEVEL_NOTE}</TooltipContent>
              </Tooltip>{" "}
              <b>Lv {ark.bossLevel}</b>
            </>
          ) : (
            ark.supporter && SUPPORT_SCORE_NOTE
          )}
        </p>
      )}
    </section>
  );
}

/** POLISH from/to read "옵션 +1.60%" → "옵션 HIGH": show the grade with its value. */
function polishText(text: string | null, from: string | null, values: PolishValues | undefined) {
  const match = text?.match(/^(.*) (LOW|MID|HIGH)$/);
  if (!match) return gradeText(text);
  // A 연마 step's option keeps the request's " %" mark ("추가 피해 % HIGH", api #951): shown without it.
  const [, option, grade] = match;
  // from is "옵션 +1.60%": the accessory's current value decides if the table fits.
  const current = from?.startsWith(`${option} `) ? from.slice(option.length + 1) : null;
  const value = current ? polishValue(values, option, { value: current, grade: null }, grade) : null;
  return `${polishOptionText(option)} ${gradeWithValue(grade, value)}`;
}

function ChangeList({ data, values }: { data: Simulation; values?: PolishValues }) {
  if (data.contributions.length === 0) return null;
  // Rows held back by the role are said once, in the result band (roleLine).
  const role = (item: Simulation["contributions"][number]) => !!item.reasonCode && ROLE_REASONS.has(item.reasonCode);
  return (
    <section className={styles.changes} aria-labelledby="cp-changes">
      <h2 id="cp-changes">바꾼 것</h2>
      <ul>
        {data.contributions.map((item, i) => (
          <li key={`${item.kind}-${item.target}-${i}`}>
            {/* Always a Korean name (PM 총괄 11-28, api #1129: a guarded row has only its kind): an unknown kind is
                '기타 항목', never the bare code. */}
            <span className={styles.kind}>{kindName(item.kind)}</span>
            <span className={styles.target}>
              {/* A row the 2부 guard holds names only its request kind as the target (api #1129: the raw is not read),
                  which the kind label before it already says: never the bare code (web #1979). */}
              {item.target !== item.kind && item.target}
              {(item.from != null || item.to != null) && (
                <small>
                  {changeText(item.kind, item.from) ?? "—"} →{" "}
                  {(item.kind === "POLISH" ? polishText(item.to, item.from, values) : changeText(item.kind, item.to)) ?? "—"}
                </small>
              )}
            </span>
            {item.status === "OK" && item.delta != null ? (
              <b className={item.delta >= 0 ? styles.gain : styles.loss}>{signed(item.delta)}</b>
            ) : (
              // Outside the armour CP gate the api does not compute armour for this character (not 'coming soon'):
              // its sentence follows right under (PM 총괄 11-21).
              <span className={styles.pending}>{notComputedHere(item) ? "계산하지 않음" : "계산 준비 중"}</span>
            )}
            {/* 사용자 지적 10-12 (L23): a change that moved nothing, or was
                not computed, says why right under it — the backend's
                sentence as it is. A bare ±0.00 read as broken. */}
            {(item.status !== "OK" || item.delta === 0) && item.basis && !role(item) && (
              <small className={styles.why}>{item.basis}</small>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The simulator itself — result, changes and editors for one character. The
 * tool page puts its own search above it; the character page shows it as the
 * 시뮬레이터 tab (PM-프론트 16:37 ①), where the character is already loaded.
 */
export function CombatPowerSimulator({
  name,
  initial,
  start,
  head,
  karma = false,
  armor = false,
  gem = false,
  efficiency = false,
}: {
  name: string;
  initial?: Character;
  /** KARMA_SIM on this deployment (server flag): the 깨달음 카르마 레벨 field. */
  karma?: boolean;
  /** ARMOR_CP_SIM on this deployment (server flag): armour 재련 · 상급 재련. */
  armor?: boolean;
  /** ARK_GEM_SIM on this deployment (server flag): 아크 그리드 젬 바꾸기 and 바꿔 본 젬 순위 (api #1079). */
  gem?: boolean;
  /** CHARACTER_EFFICIENCY on this deployment (server flag): today's 아크 그리드 효율 and 보스 피해 환산 Lv (X2). */
  efficiency?: boolean;
  /** Changes to begin with (스펙업 "적용해 보기" or a 목표 path), as one step 이전 can undo. */
  start?: SpecUpChange[];
  /** Shown at the top of the sticky column (the character tab's lead line). */
  head?: ReactNode;
}) {
  const embedded = !!initial;
  // 이전·다음·초기화 (PM-프론트 16:37 ②): every edit is a step.
  const [history, dispatch] = useReducer(historyReducer, undefined, () => {
    const empty = startHistory();
    // In order: a later step on the same slot (8→9→10) leaves the last level.
    // The character tab passes the character, so a weapon refine step comes in (#1567).
    const gearType = gearTypeOf(initial);
    const first = (start ?? []).reduce<Edits | null>(
      (edits, change) => editsFor(change, edits ?? NO_EDITS, gearType, armor) ?? edits,
      null,
    );
    return first ? historyReducer(empty, { type: "load", edits: first }) : empty;
  });
  const edits = history.present;
  const [notice, setNotice] = useState("");
  // The same words again (two saves in one minute) toggle a no-break space, so the status line reads them again.
  const say = (text: string) => setNotice((prev) => (prev === text ? `${text}${AGAIN}` : text));
  // While the pin's reason shows, the user's own 저장 / 불러오기 notice holds the slot only until the next edit (or 5 s,
  // below), so the pin line's '—' gets its reason back (PM-프론트 P2 on #2393). Read from the edit handlers, so a ref.
  const pinGoneNow = useRef(false);
  const setEdits = useCallback((update: (prev: Edits) => Edits) => {
    dispatch({ type: "set", next: update });
    if (pinGoneNow.current) setNotice("");
  }, []);
  const edit = (action: { type: "undo" } | { type: "redo" } | { type: "reset" }) => {
    dispatch(action);
    if (pinGoneNow.current) setNotice("");
  };
  const saved = useSavedEdits(name);
  // GEM_RANKING (web #1969): provided by the tool page and the character page.
  const rankingOn = useContext(GemRankingEnabled);

  const character = useQuery({
    queryKey: ["character", name],
    queryFn: ({ signal }) => fetchCharacter(name, signal),
    // On the character page the page owns this query (and its refresh
    // cooldown); the tab only reads it.
    enabled: !!name && !embedded,
    retry: false,
    refetchOnWindowFocus: false,
  });
  // Nothing is asked until the options are here (the refine range, below), so a lost options call must not leave the
  // simulator waiting for good (armor-cp-gate CI, 12-02): each try ends by 15 s, a no-answer / 5xx is asked twice
  // more, and a failure that stays shows the failure line, whose button asks again.
  const options = useQuery({
    queryKey: ["combat-power-options"],
    queryFn: ({ signal }) => fetchOptionsWithin(signal, OPTIONS_TIMEOUT_MS),
    staleTime: Infinity,
    retry: (count, error) => count < 2 && isTransient(error),
    retryDelay: (attempt) => 1_000 * (attempt + 1),
  });
  const data = character.data?.data ?? initial ?? null;
  const optionData = options.data?.data ?? null;
  // The editors are drawn from the options at low priority (perf pass 12-02): the options answer used to draw every
  // editor — dozens of selects — in one task (~130 ms of Base UI work at 4× CPU), holding any tap made as it landed.
  // A deferred value lets React draw them in slices between inputs; the loading line stays until they are ready.
  const shownOptions = useDeferredValue(options.data);
  // WEB_REMOVED_KINDS (2부 day): provided by the tool page and the character page; empty by default.
  const removed = useContext(SimRemovedKinds);
  const current = useMemo(
    () => (data ? currentOf(data, karma, armor, gem, optionData, removed) : null),
    [data, karma, armor, gem, optionData, removed],
  );
  const refineMin = options.data?.data.refineMin;
  const refineMax = options.data?.data.refineMax;
  // No changes until the options are here (codex #1572 P3): they carry the refine range, and a refine
  // edit counts only once it is known, so a path asked earlier would go out without its refine step and
  // then again with it. The editors wait for the options too, so nothing on screen waits longer.
  const changes = useMemo(
    () =>
      current && refineMin != null && refineMax != null
        ? toChanges(edits, current as Current, { min: refineMin, max: refineMax })
        : [],
    [edits, current, refineMin, refineMax],
  );
  // Debounced with the character data they were worked out on: after a re-read the last changes belong to the old
  // data, so the new data's own changes go out at once instead (the old set asked on the new key answered 409 for
  // ~290 ms when its target was gone, 계산 검증 on #2306). Typing on the same data waits as before.
  const at = data?.fetchedAt ?? null;
  const worked = useMemo(() => ({ at, changes }), [at, changes]);
  const pending = useDebounced(worked);
  const debounced = pending.at === at ? pending.changes : changes;
  // A re-read that leaves edits out (their target gone, or the character now has that value) says how many in the
  // notice slot until the next edit, never silently (PM 총괄 12-04 on #2306).
  const [seen, setSeen] = useState(worked);
  const [dropped, setDropped] = useState<{ edits: typeof edits; count: number } | null>(null);
  if (seen !== worked) {
    if (seen.at !== at && seen.at !== null) {
      const count = droppedChanges(seen.changes, changes);
      setDropped(count > 0 ? { edits, count } : null);
    }
    setSeen(worked);
  }
  const droppedLine = dropped && dropped.edits === edits ? droppedNotice(dropped.count) : null;
  // Every edit dropped: the line sits in the room the old rows keep (else blank), not also in the notice slot.
  const allDropped = !!droppedLine && changes.length === 0;
  // 바꿔 본 젬 순위 (ARK_GEM_SIM): every gem swap that differs from the gem worn and the api takes, each computed on
  // its own; debounced as the simulator's own changes are.
  const swaps = useMemo<GemSwap[]>(
    () =>
      (current?.arkGems ?? []).flatMap((gem) => {
        const swap = edits.arkGem[gemKey(gem)];
        return swap && !sameGem(swap, gem.edit) && !gemEditError(swap, gem.series) ? [{ key: gemKey(gem), gem, swap }] : [];
      }),
    [current, edits.arkGem],
  );
  const gemSwaps = useDebounced(swaps);
  // 아크 그리드 효율 and its 보스 피해 환산 Lv (X2), as the character page shows them (CHARACTER_EFFICIENCY on).
  // Worked out once per character answer, not on every render (each edit re-renders this view).
  const ark = useMemo(() => {
    const arkView = arkGridRealView(
      efficiency ? data?.arkGridEfficiency?.real : null,
      !!data?.loadout.arkGrid && data.loadout.arkGrid.slots.length > 0,
      // The Lv is the dealer scale: only a known dealer gets it (a supporter's percent is on their supporter score,
      // 계산 검증 11-30 18:43; an unknown role gets none, codex P3 on #2069).
      !data || positionOf(data) !== "DEALER",
    );
    return arkView.state === "ready"
      ? { total: arkView.total, bossLevel: arkView.bossLevel, supporter: !!data && positionOf(data) === "SUPPORT" }
      : arkView.state === "held"
        ? ("held" as const)
        : null;
  }, [efficiency, data]);
  // Same changes → same key → no new request (PM-프론트 18:49).
  const simulation = useQuery({
    queryKey: ["combat-power", name, data?.fetchedAt, debounced],
    queryFn: ({ signal }) => postSimulation({ characterName: name, changes: debounced }, signal),
    enabled: !!data && debounced.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  // The last answer kept while a new key loads, but worked out on other character data (a re-read brought new data):
  // never shown, not even dimmed — '—' until this data's own answer (계산 검증 on #2306: 7,216.25 for 57 ms).
  const foreign = simulation.isPlaceholderData && !!data && simulation.data?.data.fetchedAt !== data.fetchedAt;
  const result = changes.length > 0 && !foreign ? (simulation.data?.data ?? null) : null;
  const lineInRoom = allDropped && foreign && !!simulation.data;
  // 이 상태 고정 (N36): the edit set at the press, kept for this character only (another character drops it; a reload
  // drops it with the edits). Its value is the api's own, asked as the simulator asks it — the same key, so the
  // answer on screen when pinned is the one the pin reads.
  const [pin, setPin] = useState<{ name: string; changes: typeof changes } | null>(null);
  if (pin && pin.name !== name) setPin(null);
  // Keyed on the character data the latest answer was worked out on: when the backend has read a newer cache (새로
  // 갱신됐어요), the pinned edits are asked again on it, and the line waits ('—') until both answers are on the same data.
  const version = result?.fetchedAt ?? data?.fetchedAt;
  const pinned = useQuery({
    queryKey: ["combat-power", name, version, pin?.changes],
    queryFn: ({ signal }) => postSimulation({ characterName: name, changes: pin!.changes }, signal),
    enabled: !!data && !!pin && pin.changes.length > 0,
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  // The pinned edits ask a target the character no longer has (409): the pin line keeps '—' and the notice slot says
  // why and what to do, never a bare '—' (PM-프론트 on #2306). Words only: the pin's key and numbers are as before.
  const pinGone =
    !!pin && pinned.error instanceof CombatPowerQueryError && pinned.error.info.code === "CHANGE_TARGET_NOT_FOUND";
  // When the reason first shows, an older 저장 / 불러오기 notice gives way to it; a 저장 or 불러오기 pressed after that shows
  // its own notice in its place, so the press is never silent (PM-프론트 nit on #2318), and hands the slot back to the
  // reason after 5 s or at the next edit (PM-프론트 P2 on #2393).
  const [lastPinGone, setLastPinGone] = useState(pinGone);
  if (pinGone !== lastPinGone) {
    setLastPinGone(pinGone);
    if (pinGone) setNotice("");
  }
  useEffect(() => {
    pinGoneNow.current = pinGone;
    if (!pinGone || !notice) return;
    const timer = setTimeout(() => setNotice(""), 5_000);
    return () => clearTimeout(timer);
  }, [pinGone, notice]);
  // Offline (PM 총괄 P3 on #2227): the fetch for these edits is paused and keepPreviousData still holds the last edits'
  // answer — never shown as these edits' numbers (the band says why). Online, a fetch in flight keeps the dimmed last
  // answer as before.
  const offline = simulation.isPlaceholderData && simulation.fetchStatus === "paused";
  // The role reason (서포터, 역할 판정 불가) is the character's, not the edits': kept from this character's last own answer
  // while offline or while the character is read again, so the band keeps '공식 전투력' and its reason line (code review
  // P2 on #2510). A newer own answer replaces it, and another character drops it.
  const own = simulation.data && !simulation.isPlaceholderData ? simulation.data.data : null;
  const [roleOf, setRoleOf] = useState<{ name: string; reason: string | null } | null>(null);
  if (own && (roleOf?.name !== name || roleOf.reason !== roleReasonOf(own))) setRoleOf({ name, reason: roleReasonOf(own) });
  const roleReason = roleOf?.name === name ? roleOf.reason : null;
  // The answer is these edits' own (not a placeholder), and nothing newer is on its way: the pin line may use it.
  const settled = changes === debounced && !simulation.isFetching && !simulation.isPlaceholderData;
  // The character being read again (갱신, 다시 불러오기): the pinned answer may be on the old data — '—' until the new
  // data and its pinned answer are both in (계산 검증 on 1bd3804a: a stale ▲ +111.50 for ~60 ms with no edits).
  const rereading = useIsFetching({ queryKey: ["character", name] }) > 0;
  const pinLine = pin
    ? // The pinned answer as cached (no placeholder: its data is only ever this key's); a background refetch of the same
      // edits keeps the line, a new key (갱신) waits for its own answer.
      rereading
      ? null
      : pinDelta(settled ? result : null, changes.length > 0, pinned.data?.data ?? null, data?.fetchedAt ?? null)
    : undefined;
  // The backend read a newer cache than the screen: reload the character first.
  // Only this key's own answer can say so (a kept placeholder is from another key).
  const outdated = !!result && !!data && !simulation.isPlaceholderData && result.fetchedAt !== data.fetchedAt;

  const failure =
    character.error instanceof CharacterQueryError
      ? character.error.info
      : simulation.error instanceof CombatPowerQueryError
        ? simulation.error.info
        : options.error instanceof CombatPowerQueryError
          ? options.error.info
          : character.error || simulation.error || options.error
            ? { code: "LOST_ARK_API_ERROR", status: 502 }
            : null;
  // An options 429 waits out its time too (the button counts down), like the character's and the answer's.
  const limit = useRateLimit(character.error ?? simulation.error ?? options.error);
  const waiting = limit.seconds > 0;

  function reload() {
    dispatch({ type: "reset" });
    void character.refetch();
  }

  // The failure line's button asks again for what failed: the character (a fresh start, as before), else the options
  // or the answer, keeping the edits (a 적용해 보기 change stays). Before, it only re-read the character, which on the
  // character tab never brought failed options back.
  function retry() {
    // Options first: when the character failed too, one click brings both back (PM-프론트 P3 on #2270).
    if (options.error) void options.refetch();
    if (character.error) return reload();
    // The backend's copy of the character ran out (404 CHARACTER_NOT_CACHED): asking the answer again only repeats the
    // 404, so the click reads the character again (a user action, never automatic), edits kept (PM 총괄 12-04). New
    // data brings a new fetchedAt and so new keys that ask on their own; the same data asks the failed keys again.
    if (simulation.error instanceof CombatPowerQueryError && simulation.error.info.code === "CHARACTER_NOT_CACHED") {
      const before = data?.fetchedAt;
      void character.refetch().then((read) => {
        if (read.isError || read.data?.data.fetchedAt !== before) return;
        void simulation.refetch();
        if (pinned.isError) void pinned.refetch();
      });
      return;
    }
    if (simulation.error) void simulation.refetch();
  }
  const retrying = character.isFetching || options.isFetching || simulation.isFetching;

  function save() {
    const at = new Date();
    try {
      if (!current) return;
      localStorage.setItem(savedKey(name), serializeSaved(edits, at, current));
      window.dispatchEvent(new Event(SAVED_EVENT));
      say(`입력을 저장했어요(${savedTime(at.toISOString())}).`);
    } catch {
      say("이 브라우저에서는 저장할 수 없어요.");
    }
  }

  function load() {
    if (!saved || !current) return;
    // Only what still points at the same gear (PM 총괄 10-12 01:54).
    const applied = applySaved(saved, current);
    if ("legacy" in applied) {
      say(LEGACY_NOTICE);
      return;
    }
    dispatch({ type: "load", edits: applied.edits });
    say(loadNotice(savedTime(saved.savedAt), applied.skipped));
  }

  return (
    <div aria-live="polite">
      {failure ? (
        <div className={quote.notice}>
          <div role="alert">
            <strong>{combatPowerFailureCopy(failure).title}</strong>
            <p>{combatPowerFailureCopy(failure).text}</p>
          </div>
          <button
            type="button"
            className={quote.outlinePill}
            aria-disabled={retrying || waiting || undefined}
            onClick={() => !retrying && !waiting && retry()}
          >
            {retryLabel(limit.seconds, "다시 불러오기")}
          </button>
        </div>
      ) : data && current && shownOptions ? (
        <div className={styles.columns}>
          {/* Desktop: result on the left, sticky at the top. Phones: inputs
              first and the result pinned to the bottom, so nothing above
              the inputs grows when an answer arrives. */}
          {/* 사용자 지적 10-12: on wide screens the whole column — lead,
              result, buttons and 바꾼 것 — follows the scroll, not the
              result alone; a column taller than the screen scrolls inside
              itself with the result held at its top. */}
          <div className={styles.rail}>
          {head && <div className={styles.railHead}>{head}</div>}
          <ResultBand
            base={data.combatPower}
            itemLevel={data.itemLevel ?? null}
            ark={ark}
            data={offline ? null : result}
            role={roleReason}
            readAt={data.fetchedAt}
            offline={offline}
            rereading={foreign}
            changed={changes.length}
            stale={simulation.isFetching || changes !== debounced}
            pin={pin ? { delta: pinLine ?? null } : null}
            canPin={changes.length > 0 && settled}
            onPin={() => setPin({ name, changes })}
            onUnpin={() => setPin(null)}
          />
          <div className={styles.side}>
            {/* Drawn once whole (data-fp-whole): a button half-in sat on the first line, then wrapped when whole (1280). */}
            <div className={styles.toolbar} role="toolbar" aria-label="입력 기록" data-fp-whole="">
              <button
                type="button"
                className={quote.outlinePill}
                aria-disabled={history.past.length === 0 || undefined}
                onClick={() => edit({ type: "undo" })}
              >
                <UndoArrow size={14} aria-hidden="true" /> 이전
              </button>
              <button
                type="button"
                className={quote.outlinePill}
                aria-disabled={history.future.length === 0 || undefined}
                onClick={() => edit({ type: "redo" })}
              >
                <UndoArrow size={14} aria-hidden="true" className={styles.redoIcon} /> 다음
              </button>
              <button
                type="button"
                className={quote.outlinePill}
                aria-disabled={isEmpty(edits) || undefined}
                onClick={() => edit({ type: "reset" })}
              >
                <RotateLeft size={14} aria-hidden="true" /> 초기화
              </button>
              <button
                type="button"
                className={quote.outlinePill}
                aria-disabled={isEmpty(edits) || undefined}
                onClick={() => !isEmpty(edits) && save()}
              >
                입력 저장
              </button>
              {saved && (
                <button type="button" className={quote.outlinePill} onClick={load}>
                  저장한 입력 불러오기
                </button>
              )}
              <FpEnd />
            </div>
            {/* The slot is as tall as the longest notice at this width (hidden copies under it), so no notice,
                one line or three, moves what is below. */}
            <div className={styles.noteSlot}>
              <p className={styles.toolbarNote} role="status">
                {(lineInRoom ? null : droppedLine) ?? (notice || (pinGone ? PIN_GONE_NOTICE : ""))}
              </p>
              {NOTICE_SIZERS.map((text) => (
                <span key={text} className={styles.noteSizer} aria-hidden="true">
                  {text}
                </span>
              ))}
            </div>
            {outdated && (
              <p className={styles.outdated} role="status">
                캐릭터 정보가 새로 갱신됐어요.{" "}
                <button type="button" className={styles.link} onClick={reload}>
                  다시 불러오기
                </button>
              </p>
            )}
            {result ? (
              <ChangeList data={result} values={shownOptions.data.polishValues} />
            ) : (
              // The old data's rows keep their room while this data's answer loads, unseen and out of reach (#2306).
              foreign &&
              simulation.data && (
                <div className={styles.heldRoom}>
                  <div className={styles.heldList} aria-hidden="true" inert>
                    <ChangeList data={simulation.data.data} values={shownOptions.data.polishValues} />
                  </div>
                  {lineInRoom && (
                    <p className={styles.heldLine} role="status">
                      {droppedLine}
                    </p>
                  )}
                </div>
              )
            )}
          </div>
          </div>
          <Editors
            options={shownOptions.data}
            current={current}
            edits={edits}
            setEdits={setEdits}
            gemRanking={
              <>
                <ArkGemRanking
                  name={name}
                  fetchedAt={data.fetchedAt}
                  swaps={gemSwaps}
                  // Shown with the gem card (F-C2); held at the tallest a first row can be (#2125 P3).
                  floor={
                    current.arkGems.length
                      ? { label: longest(current.arkGems.map(gemName)), to: WIDEST_GEM_TEXT }
                      : undefined
                  }
                />
                {/* M49 phase 2 (GEM_RANKING, web #1969): the api's 젬 가공 순위, under the user's own swaps. */}
                {rankingOn && current.arkGems.length > 0 && (
                <GemProcessingRanking
                  name={name}
                  fetchedAt={data.fetchedAt}
                  reread={() => character.refetch().then((read) => (read.isError ? null : (read.data?.data.fetchedAt ?? null)))}
                />
              )}
              </>
            }
          />
        </div>
      ) : name ? (
        <p className={styles.empty} data-loading="" role="status">
          {embedded ? "시뮬레이터를 준비하고 있어요…" : "캐릭터 정보를 읽고 있어요…"}
        </p>
      ) : (
        <p className={styles.empty}>
          캐릭터를 불러오면 보석·재련·품질을 바꿨을 때 전투력이 얼마나 오르는지 보여 드려요.
        </p>
      )}
    </div>
  );
}

/* Saved inputs: per browser, per character (L6). Read through the store
   so a save in another tab shows the load button here too. */
const SAVED_EVENT = "loakraken:combat-power:saved";
/** One options try ends by then (it is small and cached by the api); a stalled call is retried, not waited on. */
const OPTIONS_TIMEOUT_MS = 15_000;

const subscribeSaved = (callback: () => void) => {
  window.addEventListener(SAVED_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(SAVED_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
};
function useSavedEdits(name: string) {
  const text = useSyncExternalStore(
    subscribeSaved,
    () => {
      try {
        return name ? localStorage.getItem(savedKey(name)) : null;
      } catch {
        return null;
      }
    },
    () => null,
  );
  return useMemo(() => parseSaved(text), [text]);
}
const savedTime = (iso: string) =>
  new Date(iso).toLocaleString("ko-KR", {
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "Asia/Seoul",
  });
const LEGACY_NOTICE = "예전 방식으로 저장한 입력이라 장비를 확인할 수 없어 불러오지 않았어요. 다시 저장해 주세요.";
const loadNotice = (time: string, skipped: number) =>
  `${time}에 저장한 입력을 불러왔어요.` + (skipped > 0 ? ` 장비가 바뀌어 ${skipped}개는 불러오지 않았어요.` : "");
/** Toggled onto a notice said again, so role=status reads it again (as on #2385). */
const AGAIN = "\u00a0";
/** The longest notices: the widest date and time and a three-digit skip count. A literal date, never formatted, so
 *  the server's and the browser's text cannot differ (a different space would fail hydration). */
const PIN_GONE_NOTICE =
  "고정한 상태의 바꾼 항목이 지금 캐릭터 정보에 없어 비교할 수 없어요. ‘고정 풀기’를 누른 뒤 다시 고정해 주세요.";
const NOTICE_SIZERS = [LEGACY_NOTICE, loadNotice("12월 28일 23:58", 999), droppedNotice(999), PIN_GONE_NOTICE];

function CombatPowerContent({
  initialName,
  karma = false,
  armor = false,
  gem = false,
  efficiency = false,
}: {
  initialName: string;
  karma?: boolean;
  armor?: boolean;
  gem?: boolean;
  efficiency?: boolean;
}) {
  const [input, setInput] = useState(initialName);
  const [touched, setTouched] = useState(false);
  const [name, setName] = useState(
    initialName && !characterNameError(initialName) ? normalizeCharacterName(initialName) : "",
  );

  // The same query the simulator reads (one request): the search button
  // waits on it and on its rate limit.
  const character = useQuery({
    queryKey: ["character", name],
    queryFn: ({ signal }) => fetchCharacter(name, signal),
    enabled: !!name,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const error = characterNameError(input);
  const limit = useRateLimit(character.error);
  const waiting = limit.seconds > 0;
  const busy = character.isFetching && !character.data;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || waiting) return;
    setTouched(true);
    if (error) return;
    const target = normalizeCharacterName(input);
    // The address only (no server round trip): the page reads the character on the server for a name in the
    // address (#1949), so router.replace would ask the backend again beside this query's own request.
    window.history.replaceState(null, "", `?${new URLSearchParams({ character: target })}`);
    setName(target);
  }

  return (
    <div className={quote.page}>
      <a className={quote.skip} href="#cp-main">
        본문으로 건너뛰기
      </a>
      <SiteHeader />
      <main id="cp-main">
        <section className={quote.hero} aria-labelledby="cp-page-heading">
          <p className={quote.heroKicker}>전투 계산</p>
          <h1 id="cp-page-heading">전투력 시뮬레이터</h1>
          <p className={quote.heroCopy}>바꾸면 얼마나 오르는지, 항목별로.</p>
          <span className={quote.heroIcon} aria-hidden="true">
            <FlashCircle size={18} />
          </span>
          <Link href="/tools" className={quote.back}>
            <ArrowLeft size={14} aria-hidden="true" /> 도구 전체
          </Link>
          <HubTabs hub="growth" />
        </section>

        <div className={quote.band}>
          <div className={styles.workspace}>
            <form className={styles.search} onSubmit={submit} noValidate>
              <label className={quote.field} data-grow="">
                <span>캐릭터 이름</span>
                <input
                  name="character"
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  placeholder="시뮬레이션할 캐릭터"
                  autoComplete="off"
                  enterKeyHint="search"
                  aria-invalid={touched && !!error}
                />
              </label>
              <button
                type="submit"
                className={quote.secondaryPill}
                // Drawn once whole (data-fp-whole, A7 rest sweep): the button ends the row, so its label arriving grew it leftwards.
                data-fp-whole=""
                aria-disabled={busy || waiting || undefined}
                aria-busy={busy || undefined}
              >
                {retryLabel(limit.seconds, "불러오기")}
                <FpEnd />
              </button>
              {touched && error && <p className={quote.inputError}>{error}</p>}
            </form>

            {/* A new character starts from its own values (keyed). */}
            <CombatPowerSimulator key={name} name={name} karma={karma} armor={armor} gem={gem} efficiency={efficiency} />
          </div>
        </div>
      </main>
      <footer className={quote.footer}>
        LOAKraken · 공식 전투정보실 원문 기반 계산
      </footer>
    </div>
  );
}

export function CombatPowerTool({
  initialName,
  karma = false,
  armor = false,
  gem = false,
  efficiency = false,
  gemRanking = false,
  removedKinds = NO_REMOVED,
}: {
  initialName: string;
  karma?: boolean;
  armor?: boolean;
  /** ARK_GEM_SIM on this deployment (server flag): 아크 그리드 젬 바꾸기 (api #1079). */
  gem?: boolean;
  /** CHARACTER_EFFICIENCY on this deployment (server flag): today's 아크 그리드 효율 and 보스 피해 환산 Lv (X2). */
  efficiency?: boolean;
  /** GEM_RANKING on this deployment (server flag): 젬 가공 순위 (M49 phase 2, web #1969). */
  gemRanking?: boolean;
  /** WEB_REMOVED_KINDS on this deployment (server flag, 2부 day): the kinds hidden. */
  removedKinds?: readonly SimRemovable[];
}) {
  return (
    <GemRankingEnabled.Provider value={gemRanking}>
      <SimRemovedKinds.Provider value={removedKinds}>
        <CombatPowerContent initialName={initialName} karma={karma} armor={armor} gem={gem} efficiency={efficiency} />
      </SimRemovedKinds.Provider>
    </GemRankingEnabled.Provider>
  );
}
