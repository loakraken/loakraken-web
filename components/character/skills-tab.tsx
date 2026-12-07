"use client";

import { useState } from "react";
import { COMBAT_STATS, gemCounts, skillSummary, statNumber } from "@/lib/character/detail";
import { type Character } from "@/lib/character/model";
import { Panel } from "./panel";
import { useItemTooltips } from "./use-item-tooltips";
import { useArmoryPage } from "./use-armory-page";
import { skillLines, staggerOf } from "@/lib/character/item-tooltips";
import { GameIcon } from "./imagery";
import { number, text } from "./parts";
import styles from "./detail.module.css";
import { FpEnd } from "@/components/ui/fp-end";
import { SkillOverview } from "./combat-parts";

export function SkillsTab({ data }: { data: Character }) {
  const skills = data.loadout.skills ?? [];
  const summary = skillSummary(skills);
  const extra = useItemTooltips(data.characterName);
  const armory = useArmoryPage(data.characterName);
  const counters = summary.active.filter((skill) => skill.counter === true);
  // Read from the item tooltips, which arrive after the page wakes: until then (or if they fail) the count is not
  // known, not 0 (v0.3.18 pre-QA walk: '무력화 0개' was shown, then the real count).
  // An older tooltip cache has the skills with their info lines empty (contract: '이전 캐시면 빈 목록'): counting those as
  // no 무력화 read low, so the count is not known then either (#2111 P3). A skill missing from the cache altogether (an
  // older cache without it) is not known either, never 'no 무력화' (#2131 review P3).
  const infos = extra ? summary.active.map((skill) => skillLines(extra, skill.name)?.infoLines) : null;
  const staggers =
    infos && !infos.some((lines) => lines == null || lines.length === 0) ? infos.filter((lines) => staggerOf(lines)).length : null;
  // Every equipped gem, the same numbers as the 전투 tab's 보석 line (the
  // backend's analysis, else counted here) — gems on skills outside the list
  // included.
  const gemTotals = gemCounts(data.loadout.gems);
  const gemsHere = (data.loadout.gems?.items ?? []).length > 0;
  const damageGems = data.analysis.gems?.damageEffectCount ?? gemTotals.damage;
  const cooldownGems = data.analysis.gems?.cooldownEffectCount ?? gemTotals.cooldown;
  const points = data.skillPoints;
  const left = points?.used != null && points.total != null ? points.total - points.used : null;
  // The two highest combat stats ("특화 1816 · 치명 576"), the engravings by
  // first letter, and the class engraving (ark passive title).
  const topStats = COMBAT_STATS.map((type) => ({ type, value: statNumber(data.stats, type) }))
    .filter((stat): stat is { type: string; value: number } => stat.value != null)
    .sort((a, b) => b.value - a.value)
    .slice(0, 2);
  const engravings = data.loadout.engravings?.arkPassiveEffects ?? [];
  const short = engravings.map((engraving) => (engraving.name ?? "").slice(0, 1)).join("");
  const classEngraving = data.loadout.arkPassive?.title;
  const ratio = points?.used != null && points.total ? Math.min(1, points.used / points.total) : 0;
  // Two pieces on the ring: used (blue) and left (amber), with small gaps.
  // The left piece never shrinks below 4% so 478/483 still shows it (user 10-11).
  const gap = 0.02;
  const leftShare = ratio >= 1 ? 0 : Math.max(1 - ratio, 0.04);
  const usedShare = ratio <= 0 ? 0 : leftShare ? 1 - leftShare - gap * 2 : 1;
  return (
    <div className={styles.layout}>
      <div className={styles.skillHeadRow}>
        <Panel title="정보" meta={armory?.skillCode ? <SkillCodeCopy code={armory.skillCode} /> : undefined}>
          <dl className={styles.skillInfo}>
            {topStats.length > 0 && (
              <div>
                <dt>특성</dt>
                <dd>{topStats.map((stat) => `${stat.type} ${number(stat.value)}`).join(" · ")}</dd>
              </div>
            )}
            {short && (
              <div>
                <dt>각인</dt>
                <dd title={engravings.map((engraving) => engraving.name).join(", ")}>
                  {short}
                  <span className={styles.srOnly}> ({engravings.map((engraving) => engraving.name).join(", ")})</span>
                </dd>
              </div>
            )}
            {classEngraving && (
              <div>
                <dt>직업 각인</dt>
                <dd>{classEngraving}</dd>
              </div>
            )}
          </dl>
        </Panel>
        <Panel title="스킬 포인트">
          {points?.used != null && points.total != null ? (
            <div className={styles.spRing}>
              <svg viewBox="0 0 64 64" role="img" aria-label={`스킬 포인트 ${points.used} / ${points.total}`}>
                {usedShare > 0 && (
                  <circle
                    cx="32"
                    cy="32"
                    r="27"
                    className={styles.spFill}
                    pathLength={1}
                    strokeDasharray={`${usedShare} 1`}
                  />
                )}
                {leftShare > 0 && (
                  <circle
                    cx="32"
                    cy="32"
                    r="27"
                    className={styles.spLeft}
                    pathLength={1}
                    strokeDasharray={`${leftShare} 1`}
                    strokeDashoffset={-(usedShare + (usedShare > 0 ? gap : 0))}
                  />
                )}
              </svg>
              {/* Drawn once whole: centred by the ring, so each line that came later moved the ones drawn. */}
              <p data-fp-whole="">
                <b>{number(points.used)}</b> / {number(points.total)}
                <small>남은 포인트 {number(left)}</small>
                <FpEnd />
              </p>
            </div>
          ) : (
            <p className={styles.muted}>스킬 포인트 정보가 없어요.</p>
          )}
        </Panel>
        <Panel title="요약">
          <dl className={styles.skillCounts}>
            {/* The three counts in one left-aligned column of held slots: '—' becoming '12개' moves neither the box nor
                its text, and the three line up. */}
            <div>
              <dt>카운터</dt>
              <dd className={styles.countSlot}>{`${counters.length}개`}</dd>
            </div>
            <div>
              <dt>무력화</dt>
              <dd className={styles.countSlot}>
                {staggers == null ? (
                  <>
                    <span aria-hidden="true">—</span>
                    <span className="sr-only">알 수 없음</span>
                  </>
                ) : (
                  `${staggers}개`
                )}
              </dd>
            </div>
            <div>
              <dt>부위 파괴</dt>
              <dd className={styles.countSlot}>{`${summary.partBreakCount}개`}</dd>
            </div>
            <div>
              <dt>보석</dt>
              <dd>
                {gemsHere
                  ? `겁화 ${damageGems} · 작열 ${cooldownGems} · 미장착 ${gemTotals.empty}`
                  : `미장착 ${gemTotals.empty}`}
              </dd>
            </div>
          </dl>
        </Panel>
      </div>
      <div className={styles.columns}>
        <SkillOverview data={data} full armory={armory} />
        <aside className={styles.stack} aria-label="스킬 요약">
          <Panel title="카운터 스킬" meta={`${counters.length}개`}>
            {counters.length ? (
              <ul className={styles.counterList}>
                {counters.map((skill, i) => (
                  <li key={`${skill.name}-${i}`}>
                    <GameIcon src={skill.icon} size={24} />
                    <span>{text(skill.name)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={styles.muted}>사용 중인 카운터 스킬이 없어요.</p>
            )}
          </Panel>
          <Panel title="스킬 효과">
            <dl className={styles.statGrid}>
              <div>
                <dt>부위 파괴</dt>
                <dd>
                  {summary.partBreakLevel != null
                    ? `합계 Lv.${summary.partBreakLevel} × ${summary.partBreakCount}`
                    : "-"}
                </dd>
              </div>
            </dl>
          </Panel>
        </aside>
      </div>
    </div>
  );
}

/**
 * Copies the skill code (official armory page, backend flag on) for pasting
 * in the game's skill code window; says so for a moment, also to screen readers.
 */
function SkillCodeCopy({ code }: { code: string }) {
  const [status, setStatus] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setStatus("스킬 코드를 복사했어요.");
    } catch {
      setStatus("복사하지 못했어요. 다시 눌러 주세요.");
    }
    window.setTimeout(() => setStatus(""), 2_000);
  }
  return (
    <div className={styles.skillCode}>
      <button type="button" className={styles.textButton} onClick={copy}>
        스킬 코드 복사
      </button>
      <span role="status" className={styles.muted}>
        {status}
      </span>
    </div>
  );
}
