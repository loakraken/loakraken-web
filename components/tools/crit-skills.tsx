// 스킬별 치명타 적중률 (PM 총괄 11-30): the rows the crit-speed api already sends (backend #169 · #193), one card a
// skill: the rate it lands at, and how it is made (the character's observed rate, the back attack +10 on a back-attack
// skill, its chosen tripods, its own ark passive nodes; the cap where it bites). Conditional tripods are named, not
// added. Behind CRIT_SPEED_SKILLS: hidden on production until 계산 검증 passes these rows (M40 left them out).
// A row is only required to have its name (the validator is tolerant of older backends), so every number is read
// as it may be missing.
import { percent, type CritSpeed } from "@/lib/crit-speed/model";
import styles from "./crit-speed.module.css";

type Skill = NonNullable<CritSpeed["skills"]>[number];
type Part = { name: string; value: number };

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

export function SkillCrits({ skills }: { skills: readonly Skill[] }) {
  if (!skills.length) return <p className={styles.skillNote}>레벨 2 이상인 스킬이 없어 스킬별로 보여 드릴 게 없어요.</p>;
  return (
    <ul className={styles.skillList} aria-label="스킬별 치명타 적중률">
      {skills.map((s) => {
        const conditional = list(s.conditional);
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
            {conditional.length > 0 && (
              <p className={styles.skillNote}>조건이 붙어 넣지 않은 트라이포드: {conditional.map((c) => c.name).join(", ")}</p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
