// 스킬별 치명타 적중률 (PM 총괄 11-30): the rows the crit-speed api already sends (backend #169 · #193), one card a
// skill: the rate it lands at, and how it is made (the character's observed rate, the back attack +10 on a back-attack
// skill, its chosen tripods, its own ark passive nodes; the cap where it bites). A row counted on a condition says the
// condition; a conditional row not added shows its official sentence. Behind CRIT_SPEED_SKILLS: hidden on production until 계산 검증 passes these rows (M40 left them out).
// A row is only required to have its name (the validator is tolerant of older backends), so every number is read
// as it may be missing.
import { percent, type CritSpeed } from "@/lib/crit-speed/model";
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

export function SkillCrits({ skills }: { skills: readonly Skill[] }) {
  if (!skills.length) return <p className={styles.skillNote}>레벨 2 이상인 스킬이 없어 스킬별로 보여 드릴 게 없어요.</p>;
  return (
    <ul className={styles.skillList} aria-label="스킬별 치명타 적중률">
      {skills.map((s) => {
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
        return (
          <li key={s.name}>
            <p className={styles.skillHead}>
              <strong>{s.name}</strong>
              {attack && <small className={styles.kind}>{attack}</small>}
              <b>{finite(s.effective) ? percent(s.effective) : "—"}</b>
            </p>
            <p className={styles.skillParts}>
              {partsOf(s) || "더한 항목이 없어요."}
              {capped && ` · 합계 ${percent(s.total as number)}에서 상한 ${percent(s.effective as number)}`}
            </p>
            {finite(damage) && (
              <p className={styles.skillDamage}>
                치명타 피해 <span className={styles.skillDamageValue}>{percent(damage)}</span>
                <span className={styles.skillParts}>{damagePartsOf(s)}</span>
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
          </li>
        );
      })}
    </ul>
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
