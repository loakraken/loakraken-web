// 스킬별 치명타 적중률 (PM 총괄 11-30): the rows the crit-speed api already sends (backend #169 · #193), one card a
// skill: the rate it lands at, and how it is made (the character's observed rate, the back attack +10 on a back-attack
// skill, its chosen tripods, its own ark passive nodes; the cap where it bites). A row counted on a condition says the
// condition; a conditional row not added shows its official sentence. Behind CRIT_SPEED_SKILLS: hidden on production until 계산 검증 passes these rows (M40 left them out).
// A row is only required to have its name (the validator is tolerant of older backends), so every number is read
// as it may be missing.
import { useState } from "react";
import { Select } from "@/components/ui/select";
import { percent, type CritSpeed } from "@/lib/crit-speed/model";
import { sortSkills, type SortDir } from "@/lib/crit-speed/sort";
import styles from "./crit-speed.module.css";

type Skill = NonNullable<CritSpeed["skills"]>[number];
/** A tripod or node row: `text` is the official sentence, `condition` (api #1189) the condition it was counted under. */
type Part = { name: string; value: number; text?: string; condition?: string | null };

const ATTACK_LABEL: Record<string, string> = { BACK_ATTACK: "백 어택", HEAD_ATTACK: "헤드 어택" };
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const list = (v: unknown): Part[] => (Array.isArray(v) ? v.filter((p): p is Part => !!p && typeof p.name === "string") : []);
const plus = (v: number) => `+${percent(v)}`;

/** "기본 41.20% · 백 어택 +10.00% · 트라이포드 +12.00%(급소 공략) · 노드 +5.00%(적룡필살)": what was added. */
function partsOf(s: Skill): string {
  const parts: string[] = [];
  if (finite(s.base)) parts.push(`기본 ${percent(s.base)}`);
  if (finite(s.backAttack) && s.backAttack !== 0) parts.push(`백 어택 ${plus(s.backAttack)}`);
  const tripods = list(s.tripods);
  if (finite(s.tripod) && s.tripod !== 0)
    parts.push(`트라이포드 ${plus(s.tripod)}${tripods.length ? `(${tripods.map((t) => t.name).join(", ")})` : ""}`);
  const nodes = list(s.nodes);
  if (finite(s.node) && s.node !== 0) parts.push(`노드 ${plus(s.node)}${nodes.length ? `(${nodes.map((n) => n.name).join(", ")})` : ""}`);
  return parts.join(" · ");
}

/**
 * Whether this api sends the skill's crit damage with its tripods (api #1216, crit-speed-v17): damageTripods is
 * always there from then on ([] when nothing counts). An older api's `damage` lacks the tripod share, so it is not
 * shown as the skill's number.
 */
export const hasSkillDamage = (s: Skill) => Array.isArray((s as { damageTripods?: unknown }).damageTripods);

/**
 * "기본 200% · 트라이포드 +30%(급소 공략) · 노드·코어 +12%(분노의 망치)": what the skill's crit damage adds, every part the
 * api's own (PM 총괄 · 계산 검증 12-01: the api owns the breakdown, the web computes nothing). '기본' is the skill's own
 * damageBase: 200 + observed + the user's own assumed states that are on (class state, class buffs, own-situation
 * toggles such as 단련 or the bracelet's 8초). Category-limited toggles (해방 · 랜스 스킬) sit in the skill's node part, and
 * outside assumptions are in none (crit.damage.skillExcludedNote says so), so the parts sum to the skill's number. An
 * api without damageBase gets no '기본' part rather than the crit total.
 */
function damagePartsOf(s: Skill): string {
  const parts: string[] = [];
  const extra = s as { damageBase?: number | null; damageTripod?: number | null; damageTripods?: unknown; damageNodes?: unknown };
  if (finite(extra.damageBase)) parts.push(`기본 ${percent(extra.damageBase)}`);
  const tripods = list(extra.damageTripods);
  if (finite(extra.damageTripod) && extra.damageTripod !== 0)
    parts.push(`트라이포드 ${plus(extra.damageTripod)}${tripods.length ? `(${tripods.map((t) => t.name).join(", ")})` : ""}`);
  const nodes = list(extra.damageNodes);
  const nodeSum = nodes.reduce((sum, n) => sum + (finite(n.value) ? n.value : 0), 0);
  if (nodeSum !== 0) parts.push(`노드·코어 ${plus(nodeSum)}(${nodes.map((n) => n.name).join(", ")})`);
  return parts.join(" · ");
}

/**
 * The skill's gem-adjusted cooldown (K20, api: skills[].cooldownWithGemsSec, the same code as the character answer's
 * SkillCooldownResponse): as sent, null when the api has none for it. The column is drawn only when some row has a value:
 * the api always sends the key (null when absent, #1277), and an older api sends none (PM 총괄 12-02).
 */
const cooldownOf = (s: Skill) => {
  const v = (s as { cooldownWithGemsSec?: number | null }).cooldownWithGemsSec;
  return finite(v) ? v : null;
};
const seconds = (v: number) => `${v.toLocaleString("ko-KR", { maximumFractionDigits: 2 })}초`;

type SortKey = "cooldown" | "rate" | "damage";
type Sort = { key: SortKey; dir: SortDir } | null;
/** The first press of each number column: the useful end first (a short cooldown, a high rate or damage). */
const FIRST_DIR: Record<SortKey, SortDir> = { cooldown: "asc", rate: "desc", damage: "desc" };
const SORT_NAME: Record<SortKey, string> = { cooldown: "보석 반영 쿨타임", rate: "치명타 적중률", damage: "치명타 피해" };
const SORT_OPTIONS: { value: string; label: string; sort: Sort }[] = [
  { value: "default", label: "기본 순서(이름순)", sort: null },
  { value: "cooldown-asc", label: "쿨타임 짧은 순", sort: { key: "cooldown", dir: "asc" } },
  { value: "cooldown-desc", label: "쿨타임 긴 순", sort: { key: "cooldown", dir: "desc" } },
  { value: "rate-desc", label: "치명타 적중률 높은 순", sort: { key: "rate", dir: "desc" } },
  { value: "rate-asc", label: "치명타 적중률 낮은 순", sort: { key: "rate", dir: "asc" } },
  { value: "damage-desc", label: "치명타 피해 높은 순", sort: { key: "damage", dir: "desc" } },
  { value: "damage-asc", label: "치명타 피해 낮은 순", sort: { key: "damage", dir: "asc" } },
];

/**
 * 스킬별 치명타 적중률 as a report (K20, PM 총괄 12-02): one row a skill — 보석 반영 쿨타임, 치명타 적중률, 치명타 피해 and what
 * the api counted in them (its own breakdown, conditions included) — sortable by each number column. The rate adds no
 * assumption (the api's rule), and the user's own-state toggles are inside the damage's '기본' (damageBase), so the
 * breakdown is all that applies to the row; a toggle list per row would claim more. A table at desktop (header buttons
 * with aria-sort), a card a skill below 640px with one sort select. Fixed column widths and tabular numbers: sorting
 * only reorders the rows.
 */
export function SkillCrits({ skills }: { skills: readonly Skill[] }) {
  const [sort, setSort] = useState<Sort>(null);
  if (!skills.length) return <p className={styles.skillNote}>레벨 2 이상인 스킬이 없어 스킬별로 보여 드릴 게 없어요.</p>;
  // A column only for what this api sends: the cooldown when some row has one (K20) and the crit damage (api #1216).
  const hasCooldown = skills.some((s) => cooldownOf(s) != null);
  const hasDamage = skills.some(hasSkillDamage);
  const valueOf = (key: SortKey) => (s: Skill) =>
    key === "cooldown"
      ? cooldownOf(s)
      : key === "rate"
        ? finite(s.effective) ? s.effective : null
        : hasSkillDamage(s) && finite((s as { damage?: number }).damage) ? (s as { damage: number }).damage : null;
  const active = sort && ((sort.key === "cooldown" && hasCooldown) || (sort.key === "damage" && hasDamage) || sort.key === "rate") ? sort : null;
  const rows = active ? sortSkills(skills, valueOf(active.key), active.dir) : skills;
  const press = (key: SortKey) =>
    setSort((now) =>
      !now || now.key !== key ? { key, dir: FIRST_DIR[key] } : now.dir === FIRST_DIR[key] ? { key, dir: now.dir === "asc" ? "desc" : "asc" } : null,
    );
  const ariaSort = (key: SortKey) => (active?.key === key ? (active.dir === "asc" ? "ascending" : "descending") : undefined);
  // Explicit table roles: below 640px the cells are re-laid out (display block/contents), which drops the table
  // semantics in WebKit; the roles keep each card's numbers tied to their column for screen readers.
  const header = (key: SortKey) => (
    <th scope="col" role="columnheader" data-col={key} aria-sort={ariaSort(key)}>
      <button type="button" className={styles.skillSortButton} onClick={() => press(key)}>
        {SORT_NAME[key]}
        <span aria-hidden="true" className={styles.skillSortMark}>
          {active?.key === key ? (active.dir === "asc" ? "▲" : "▼") : ""}
        </span>
      </button>
    </th>
  );
  const options = SORT_OPTIONS.filter(
    (o) => !o.sort || (o.sort.key === "cooldown" ? hasCooldown : o.sort.key === "damage" ? hasDamage : true),
  );
  const selected = active ? `${active.key}-${active.dir}` : "default";
  return (
    <div className={styles.skillReport} data-cooldown={hasCooldown || undefined} data-damage={hasDamage || undefined}>
      {/* Below 640px the header row is not shown: one select sorts the cards (the same state). */}
      <div className={styles.skillSortSelect}>
        <span aria-hidden="true">정렬</span>
        <Select
          aria-label="정렬"
          value={selected}
          items={options.map((o) => ({ value: o.value, label: o.label }))}
          onValueChange={(next) => setSort(options.find((o) => o.value === next)?.sort ?? null)}
        />
      </div>
      <table role="table" className={styles.skillTable} aria-label="스킬별 치명타 적중률">
        <colgroup>
          <col className={styles.skillColName} />
          {hasCooldown && <col className={styles.skillColNumber} />}
          <col className={styles.skillColNumber} />
          {hasDamage && <col className={styles.skillColNumber} />}
          <col />
        </colgroup>
        <thead role="rowgroup">
          <tr role="row">
            <th scope="col" role="columnheader">스킬</th>
            {hasCooldown && header("cooldown")}
            {header("rate")}
            {hasDamage && header("damage")}
            <th scope="col" role="columnheader">더한 항목</th>
          </tr>
        </thead>
        <tbody role="rowgroup">
      {rows.map((s) => {
        const conditional = list(s.conditional);
        // Counted on a condition the player meets by how the skill is used (api #1189: '퍼펙트 존 성공 시', '차지 완료
        // 가정', "'운명: 연파' 효과 중"): added, and it says so, so it never reads as unconditional (codex 11-30).
        const countedIf = [...list(s.tripods), ...list(s.nodes)].filter((p) => typeof p.condition === "string" && p.condition.trim());
        // The skill's crit damage (api #1216): its rows counted on a condition and the ones left out join the same list,
        // each saying it is crit damage (their official sentences do too).
        const damage = hasSkillDamage(s) ? (s as { damage?: number }).damage : undefined;
        const damageExtra = s as { damageTripods?: unknown; damageConditional?: unknown };
        const damageIf = hasSkillDamage(s)
          ? list(damageExtra.damageTripods).filter((p) => typeof p.condition === "string" && p.condition.trim())
          : [];
        const damageOut = hasSkillDamage(s) ? list(damageExtra.damageConditional) : [];
        const capped = finite(s.total) && finite(s.effective) && s.total > s.effective;
        const attack = s.attackType ? ATTACK_LABEL[s.attackType] : undefined;
        const cooldown = cooldownOf(s);
        return (
          <tr key={s.name} role="row">
            <th scope="row" role="rowheader" data-cell="name">
              <strong>{s.name}</strong>
              {attack && <small className={styles.kind}>{attack}</small>}
            </th>
            {hasCooldown && (
              <td role="cell" data-cell="cooldown" data-label="보석 반영 쿨타임">
                {cooldown == null ? "—" : seconds(cooldown)}
              </td>
            )}
            <td role="cell" data-cell="rate" data-label="치명타 적중률">
              <b>{finite(s.effective) ? percent(s.effective) : "—"}</b>
            </td>
            {hasDamage && (
              <td role="cell" data-cell="damage" data-label="치명타 피해">
                <b>{finite(damage) ? percent(damage) : "—"}</b>
              </td>
            )}
            <td role="cell" data-cell="parts" data-label="더한 항목">
            <p className={styles.skillParts}>
              {partsOf(s) || "더한 항목이 없어요."}
              {capped && ` · 합계 ${percent(s.total as number)}에서 상한 ${percent(s.effective as number)}`}
            </p>
            {finite(damage) && (
              <p className={styles.skillParts}>
                치명타 피해 {damagePartsOf(s)}
              </p>
            )}
            {(countedIf.length > 0 || conditional.length > 0 || damageIf.length > 0 || damageOut.length > 0) && (
              // One line a row, each in its own words (PM 총괄 11-30): the counted one with its condition, the one left
              // out with its official sentence (its name when an older api sends none). Wraps, never cut.
              <ul className={styles.skillConds} aria-label={`${s.name} 조건`}>
                {countedIf.map((p, i) => (
                  // Index too: a tripod and a node can share a name.
                  <li key={`c-${i}-${p.name}`}>
                    {/* 넣음 / 넣지 않음: one yes/no pair (PM 총괄 11-30). */}
                    <span className={styles.condTag}>넣음</span> {p.name}: {p.condition!.trim()}
                  </li>
                ))}
                {conditional.map((p, i) => (
                  <li key={`n-${i}-${p.name}`}>
                    <span className={styles.condTag}>넣지 않음</span> {p.text?.trim() ? p.text.trim() : p.name}
                  </li>
                ))}
                {damageIf.map((p, i) => (
                  <li key={`dc-${i}-${p.name}`}>
                    <span className={styles.condTag}>넣음</span> {p.name} 치명타 피해 {plus(p.value)}: {p.condition!.trim()}
                  </li>
                ))}
                {damageOut.map((p, i) => (
                  // PM 총괄 12-01: a conditional crit damage row (세렌디피티 '20% 확률로 504%' among them) is shown with
                  // its condition, never counted.
                  <li key={`dn-${i}-${p.name}`}>
                    <span className={styles.condTag}>넣지 않음</span>{" "}
                    {p.text?.trim() ? p.text.trim() : `${p.name} 치명타 피해 ${plus(p.value)}`}
                    {p.condition?.trim() ? ` (${p.condition.trim()})` : ""}
                  </li>
                ))}
              </ul>
            )}
            </td>
          </tr>
        );
      })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Crit damage the api could not place on any skill (api #1216 crit.damage.skillUnconfirmed: a group such as 포격 스킬
 * whose members no official source lists): said once under the cards, with why, never added to a skill.
 */
export function UnplacedSkillDamage({ rows, excludedNote }: { rows: unknown; excludedNote?: unknown }) {
  const items = list(rows);
  // The assumed crit-damage toggles that are on but in no skill's number (계산 검증 12-01, as the rate side), said once in
  // the api's own sentence (crit.damage.skillExcludedNote).
  const note = typeof excludedNote === "string" && excludedNote.trim() ? excludedNote.trim() : null;
  if (!items.length && !note) return null;
  return (
    <>
      {note && <p className={styles.skillNote}>{note}</p>}
      {items.length > 0 && <UnplacedRows items={items} />}
    </>
  );
}

function UnplacedRows({ items }: { items: Part[] }) {
  return (
    <ul className={styles.skillConds} aria-label="어느 스킬에 해당하는지 확인하지 못한 치명타 피해">
      {items.map((p, i) => (
        <li key={`u-${i}-${p.name}`}>
          <span className={styles.condTag}>넣지 않음</span> {p.name} 치명타 피해 {plus(p.value)}:{" "}
          {p.condition?.trim() ? p.condition.trim() : "이 스킬이 해당하는지 공식 자료로 확인하지 못했어요."}
        </li>
      ))}
    </ul>
  );
}
