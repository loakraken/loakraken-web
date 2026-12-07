"use client";

import { useContext, useId, useState, type CSSProperties, type ReactNode } from "react";
import { ChevronDown } from "@/components/ui/icons/chevron-down";
import { SimRemovedKinds } from "@/components/tools/sim-removed";
import { COMBAT_STATS, GRADE_LABEL, SLOT_LABEL, averageQuality, gemBaseAttack, gemKind, isCooldownGem, groupEquipment, isGrade, qualityTier, gemCounts, statNumber, positionOf, splitEffect, type Equipment } from "@/lib/character/detail";
import { accessoryLineCounts, gridOptionCounts } from "@/lib/character/role-lines";
import { gemOptionLevel, type Character } from "@/lib/character/model";
import { BOSS_LEVEL_NOTE, CHARACTER_UNREADABLE_TEXT, SUPPORT_SCORE_NOTE, arkEfficiencyMeaning, arkGridRealView, braceletRealView, type ArkGridRealView } from "@/lib/character/efficiency-real";
import { GAME_UPDATE_COPY } from "@/lib/api/game-update";
import { DeferredPanels, Panel } from "./panel";
import { arkGridHeight, cardsHeight, gemsHeight, statsHeight, type ArkHead } from "@/lib/character/defer-estimates";
import { ViewsPanel } from "./views-panel";
import { CoreCard, DetailTooltip, GemCard, GridGemCard, ItemTooltip } from "./item-tooltip";
import { useItemTooltips } from "./use-item-tooltips";
import { equipmentExtra, gemLines, gridGemLines, gridLines } from "@/lib/character/item-tooltips";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useStagger } from "./entrance";
import { StatSheet } from "./stat-sheet";
import { RankPanel } from "./rank-panel";
import { CardCollection, useCardRecord } from "./card-collection-panel";
import { CardArt, GameIcon } from "./imagery";
import { Empty, SourceText, number, numeric, text } from "./parts";
import styles from "./detail.module.css";
import expand from "@/components/site/expand.module.css";
import { belowRange, rangeDetail, rangePercent, RANGE_BASIS, type AccessoryStats } from "@/lib/character/accessory-range";
import { FpEnd } from "@/components/ui/fp-end";
import { CharacterEfficiencyEnabled } from "./tabs";
import { ArkPassiveSummary, EngravingsPanel, SkillOverview } from "./combat-parts";

/* Panels -------------------------------------------------------------------- */

/** WEB_REMOVED_KINDS EQUIPMENT_QUALITY (2부 day, as the simulator and multi-search): no quality on this screen. */
const useQualityRemoved = () => useContext(SimRemovedKinds).includes("EQUIPMENT_QUALITY");

function Quality({ value }: { value: number | null | undefined }) {
  const removed = useQualityRemoved();
  if (value == null || removed) return null;
  return (
    <span
      className={styles.quality}
      data-tier={qualityTier(value)}
      aria-label={`품질 ${value}`}
    >
      {value}
    </span>
  );
}

/**
 * Where the accessory's 힘·민첩·지능 sits in its slot and polish stage range
 * (official item dictionary): "범위 31.02%", as the market search shows it.
 * The value and the range are in the item tooltip and read out here. Nothing
 * when unknown or out of range.
 */
function StatRange({ stats }: { stats: AccessoryStats | null | undefined }) {
  const pct = rangePercent(stats);
  if (!pct) return null;
  return (
    <span
      className={styles.levelBadge}
      data-stat-range=""
      // Below the 연마 3단계 range: a quieter badge (the sign says it too).
      data-below={belowRange(stats) || undefined}
      title={RANGE_BASIS}
    >
      범위 {pct}
      {/* A name on a plain span is not read out (generic role): the detail as hidden text. */}
      <span className={styles.srOnly}> · 힘·민첩·지능 {rangeDetail(stats)}</span>
    </span>
  );
}

function GradeLine({
  grade,
  counts,
  wide,
  children,
}: {
  grade: unknown;
  /** Whether the line counts for this character's role (null: not decided, left as is). */
  counts?: boolean | null;
  /** Across every column of a multi-column list (a sentence effect). */
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <li
      className={styles.gradeLine}
      data-grade={isGrade(grade) ? grade : undefined}
      data-other-role={counts === false || undefined}
      data-wide={wide || undefined}
    >
      <span>{isGrade(grade) ? GRADE_LABEL[grade] : "·"}</span>
      {children}
      {counts === false && <OtherRole />}
    </li>
  );
}

/**
 * Said with a grey line (#1108): grey alone would carry the meaning by colour
 * only (WCAG 1.4.1), so a screen reader hears it too. One wording everywhere.
 */
const OTHER_ROLE = " (이 역할에는 해당 없음)";
function OtherRole() {
  return <span className={styles.srOnly}>{OTHER_ROLE}</span>;
}

function refineOf(item: Equipment) {
  return (
    item.detail?.refineLevel ??
    (/^\+(\d+)/.exec(item.name ?? "")?.[1]
      ? Number(/^\+(\d+)/.exec(item.name ?? "")![1])
      : null)
  );
}

function EquipmentPanel({ data }: { data: Character }) {
  const stagger = useStagger();
  const groups = groupEquipment(data.loadout.equipment);
  // The remaining official tooltip lines, loaded once the page is idle.
  const extra = useItemTooltips(data.characterName);
  const extraOf = (item: Equipment) =>
    equipmentExtra(extra, data.loadout.equipment.indexOf(item), item.type);
  // Accessory lines that do not count for this role go grey (user 10-26).
  const role = positionOf(data);
  // 2부 day: no average quality above the columns either (the badges are gone too).
  const qualityGroups = useQualityRemoved() ? undefined : data.analysis.equipment?.qualityGroups;
  const armorQ = averageQuality(qualityGroups, "WEAPON_ARMOR");
  const accQ = averageQuality(qualityGroups, "ACCESSORY");
  if (!data.loadout.equipment.length)
    return (
      <Panel title="장비">
        <Empty state={data.coverage.equipment} />
      </Panel>
    );
  return (
    <Panel title="장비">
      <div className={styles.equipGrid}>
        <div>
          {armorQ != null && (
            <p className={styles.columnHead}>
              품질 <b>{armorQ}</b>
            </p>
          )}
          <ul className={styles.itemList}>
            {groups.armor.map((item, i) => {
              const refine = refineOf(item);
              return (
                <li key={i} {...stagger(i, styles.item)}>
                  <ItemTooltip item={item} slot={SLOT_LABEL[item.type ?? ""] ?? undefined} extra={extraOf(item)}>
                    <GameIcon src={item.icon} grade={item.grade} />
                  </ItemTooltip>
                  {/* Drawn once whole (A7 character sweep): centred by the icon, so the first line moved up
                      when the second came (20 → 42 px). */}
                  <div className={styles.itemText} data-fp-whole="">
                    <strong>
                      {SLOT_LABEL[item.type ?? ""] ?? text(item.type)}
                      {refine != null && <em> +{refine}</em>}
                      {item.detail?.tier != null && (
                        <span className={styles.tierText}>
                          {" "}
                          T{item.detail.tier}
                        </span>
                      )}
                    </strong>
                    <span className={styles.badges}>
                      <Quality value={item.detail?.quality} />
                      {item.detail?.itemLevel != null && (
                        <span
                          className={styles.levelBadge}
                          aria-label={`아이템 레벨 ${item.detail.itemLevel}`}
                        >
                          {item.detail.itemLevel}
                        </span>
                      )}
                    </span>
                    <FpEnd />
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
        <div>
          {accQ != null && (
            <p className={styles.columnHead}>
              품질 <b>{accQ}</b>
            </p>
          )}
          <ul className={styles.itemList}>
            {groups.accessories.map((item, i) => (
              // Drawn once whole: the icon is centred in the row, so it dropped when the polish lines came.
              <li key={i} {...stagger(i, styles.item)} data-fp-whole="">
                <ItemTooltip item={item} extra={extraOf(item)}>
                  <GameIcon src={item.icon} grade={item.grade} />
                </ItemTooltip>
                <div className={styles.itemText} data-fp-whole="">
                  <strong>
                    {text(item.type)}
                    {item.detail?.tier != null && (
                      <span className={styles.tierText}>
                        {" "}
                        T{item.detail.tier}
                      </span>
                    )}
                  </strong>
                  {/* No ark passive point badge here (user 10-26): it reads as an
                      accessory effect; the point stays in the item tooltip. */}
                  <span className={styles.badges}>
                    <Quality value={item.detail?.quality} />
                    <StatRange stats={item.detail?.accessoryStats} />
                  </span>
                  <FpEnd />
                </div>
                {item.detail?.polishEffects.length ? (
                  <ul className={styles.gradeList}>
                    {item.detail.polishEffects.map((effect, j) => (
                      <GradeLine key={j} grade={effect.grade} counts={accessoryLineCounts(effect.name, effect.value, role)}>
                        {effect.name} {effect.value}
                      </GradeLine>
                    ))}
                  </ul>
                ) : null}
                <FpEnd />
              </li>
            ))}
            {/* Under the accessories (user 10-31 layout): the stone, then the orb;
                the bracelet takes the row below. 나침반·부적 are 내실 special
                equipment, not here (user 11-01). */}
            {groups.stone && (
              <li {...stagger(groups.accessories.length, styles.item)}>
                <ItemTooltip item={groups.stone} slot="어빌리티 스톤" extra={extraOf(groups.stone)}>
                  <GameIcon src={groups.stone.icon} grade={groups.stone.grade} />
                </ItemTooltip>
                <div className={styles.itemText}>
                  <strong>어빌리티 스톤</strong>
                  <small>{text(groups.stone.name)}</small>
                </div>
                {/* On the right like the accessory effect lines (user 11-01). */}
                {groups.stone.detail?.stoneEngravings.length ? (
                  <ul className={styles.gradeList}>
                    {groups.stone.detail.stoneEngravings.map((engraving, i) => (
                      <li key={i}>
                        {engraving.name} <b>Lv.{engraving.level}</b>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            )}
            {groups.orb && (
              <li {...stagger(groups.accessories.length + 1, styles.item)}>
                <ItemTooltip item={groups.orb} slot={groups.orb.type ?? undefined} extra={extraOf(groups.orb)}>
                  <GameIcon src={groups.orb.icon} grade={groups.orb.grade} />
                </ItemTooltip>
                <div className={styles.itemText}>
                  <strong>{text(groups.orb.type)}</strong>
                  <small>{text(groups.orb.name)}</small>
                </div>
                {/* The orb's 달성 최대 낙원력 on its right (backend #776); none, nothing. */}
                {groups.orb.detail?.paradisePower != null && (
                  <span className={styles.paradise}>
                    <small>달성 최대 낙원력</small>
                    <b>{groups.orb.detail.paradisePower.toLocaleString("ko-KR")}</b>
                  </span>
                )}
              </li>
            )}
          </ul>
        </div>
      </div>
      {/* The bracelet alone, across the whole width under both columns. */}
      {groups.bracelet && (
        <div className={styles.equipFoot}>
          {/* Drawn once whole: the bracelet's head is centred in a row its effect lines make taller. */}
          <div className={styles.footItem} data-wide="" data-fp-whole="">
            <BraceletBody
              icon={
                <ItemTooltip item={groups.bracelet} slot="팔찌" extra={extraOf(groups.bracelet)}>
                  <GameIcon
                    src={groups.bracelet.icon}
                    grade={groups.bracelet.grade}
                    size={40}
                  />
                </ItemTooltip>
              }
              tier={groups.bracelet.detail?.tier ?? null}
              name={text(groups.bracelet.name)}
              effects={groups.bracelet.detail?.braceletEffects ?? []}
              efficiency={data.braceletEfficiency}
            />
            <FpEnd />
          </div>
        </div>
      )}
      {/* No bracelet worn: the same row, '팔찌 없음' with no % (PM 총괄 · 계산 검증 12-02), not a missing row.
          Only when the efficiency is shown here (off: nothing, as before). */}
      {!groups.bracelet && <NoBraceletRow efficiency={data.braceletEfficiency} />}
    </Panel>
  );
}

/** The bracelet row for a character wearing none: an empty slot, '팔찌', and '팔찌 없음'. */
function NoBraceletRow({ efficiency }: { efficiency: Character["braceletEfficiency"] }) {
  const enabled = useContext(CharacterEfficiencyEnabled);
  // Every state with a line of its own: none, and the guard / unreadable / pending lines a bracelet would show.
  const state = braceletRealView(enabled ? efficiency?.real : null, false).state;
  if (state === "hidden" || state === "grades") return null;
  return (
    <div className={styles.equipFoot}>
      <div className={styles.footItem} data-wide="">
        <BraceletBody icon={<GameIcon src={null} size={40} keep inactive />} tier={null} name="" effects={[]} efficiency={efficiency} worn={false} />
      </div>
    </div>
  );
}

/**
 * The bracelet's effects with 팔찌 효율 (backend #571, user decision: the
 * comparison sites' damage share, not the combat-power contribution shown
 * before): how much this bracelet adds to damage. A dealer gets the value and,
 * when sent, the '악마 피해' setting (off by default) for the value with it; a
 * supporter sees the grades only; not worked out reads '준비 중', held by the
 * 2부 guard '업데이트로 계산 안 함'. The term carries its definition (A22).
 */
function BraceletBody({
  icon,
  tier,
  name,
  effects,
  efficiency: given,
  worn = true,
}: {
  icon: ReactNode;
  tier: number | null;
  name: string;
  effects: { text: string; grade: unknown }[];
  efficiency: Character["braceletEfficiency"];
  /** false: no bracelet worn (the row says '팔찌 없음'). */
  worn?: boolean;
}) {
  // Off on this deployment: as if there were no efficiency (nothing drawn).
  const real = braceletRealView(useContext(CharacterEfficiencyEnabled) ? given?.real : null, worn);
  const [devil, setDevil] = useState(false);
  // One compact row (user 11-01): the item on the left, the effect lines in two
  // columns with each value at its line's end, 팔찌 효율 in its own cell on the right.
  return (
    <div className={styles.braceletRow}>
      <div className={styles.braceletId}>
        {icon}
        <span>
          <strong>팔찌</strong>
          {tier != null && <span className={styles.tierText}>T{tier}</span>}
        </span>
      </div>
      {effects.length ? (
        <ul className={styles.braceletLines}>
          {effects.map((effect, i) => {
            const split = splitEffect(effect.text);
            return (
              <GradeLine key={i} grade={effect.grade} wide={!split}>
                {split ? (
                  <>
                    <span className={styles.braceletLineName}>{split.name}</span>
                    <span className={styles.braceletLineValue}>{split.value}</span>
                  </>
                ) : (
                  <span className={styles.preLine}>{effect.text}</span>
                )}
              </GradeLine>
            );
          })}
        </ul>
      ) : (
        <small className={styles.braceletLines}>{name}</small>
      )}
      {(real.state === "ready" || real.state === "none" || real.state === "pending" || real.state === "unavailable" || real.state === "held" || real.state === "unreadable") && (
        <p className={styles.braceletEffCell}>
          <Tooltip>
            <TooltipTrigger className={styles.braceletEffTerm} aria-label="팔찌 효율: 이 팔찌가 딜을 몇 % 올려 주는지예요.">
              팔찌 효율
            </TooltipTrigger>
            <TooltipContent>이 팔찌가 딜을 몇 % 올려 주는지예요.</TooltipContent>
          </Tooltip>
          {real.state === "ready" ? (
            <b>{devil && real.devil ? real.devil : real.percent}</b>
          ) : real.state === "none" ? (
            // A supporter's line has no % (the supporter rule, PM 총괄 12-02).
            <span className={styles.braceletEffReason}>팔찌 없음</span>
          ) : real.state === "unavailable" ? (
            // Read but not worked out (an option the engine does not know):
            // why, in a fixed sentence — not '준비 중', which reads as 'soon'.
            <span className={styles.braceletEffReason}>읽지 못한 팔찌 옵션이 있어 계산하지 않았어요</span>
          ) : real.state === "unreadable" ? (
            // Some of the character's data could not be read (api #1183; maybe another part than the bracelet): one fixed
            // line naming no part, never the api's sentence (PM 총괄 11-30); not '준비 중'.
            <span className={styles.braceletEffReason}>{CHARACTER_UNREADABLE_TEXT}</span>
          ) : real.state === "held" ? (
            // The 2부 guard held it: not worked out on purpose, so not '준비 중' (web #1997's word).
            <span className={styles.braceletEffReason}>{GAME_UPDATE_COPY.efficiency}</span>
          ) : (
            // A bracelet is there (this row only shows with one), its value not
            // worked out: never a number (PM 총괄 14:04 — the comparison site
            // shows a meaningless constant here); '준비 중' as everywhere else.
            <span className={styles.braceletEffReason}>준비 중</span>
          )}
          {real.state === "ready" && real.devil && (
            <button
              type="button"
              className={styles.textButton}
              aria-pressed={devil}
              onClick={() => setDevil(!devil)}
            >
              악마 피해
            </button>
          )}
        </p>
      )}
    </div>
  );
}

/**
 * 아크 그리드 효율 (backend #570, user decision: the comparison sites' damage
 * share, not the combat-power contribution shown before): how much the ark
 * grid gems add — their options and the core points above 17 — with 질서·혼돈
 * apart and each option line behind "줄별 보기". No grid: 0% (its gems add
 * nothing, PM-프론트 P3); a grid not worked out: '준비 중', held by the 2부
 * guard: '업데이트로 계산 안 함'. The term carries its definition (A22).
 */
function ArkRealHead({ view, supporter = false }: { view: ArkGridRealView; supporter?: boolean }) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  if (view.state === "hidden") return null;
  // A supporter's percent is on their supporter score, not damage (계산 검증 11-30 18:43; codex P2 on #2069).
  const meaning = arkEfficiencyMeaning(supporter);
  return (
    <>
      <p className={styles.braceletEffHead} data-ready={view.state === "ready" || undefined}>
        <Tooltip>
          <TooltipTrigger className={styles.braceletEffTerm} aria-label={`아크 그리드 효율: ${meaning}`}>
            아크 그리드 효율
          </TooltipTrigger>
          <TooltipContent>{meaning}</TooltipContent>
        </Tooltip>
        {view.state === "ready" ? (
          <>
            <b>{view.total}</b>
            {view.parts && <small className={styles.arkEffCores}>{view.parts}</small>}
            {/* 보스 피해 환산 Lv (X2): our own reading of the same total (× 12), with what it is on its term. A
                supporter's percent is on their supporter score, so no Lv: said in plain words (계산 검증 11-30). */}
            {view.bossLevel ? (
              <span className={styles.arkBossLevel}>
                <Tooltip>
                  <TooltipTrigger className={styles.braceletEffTerm} aria-label={`보스 피해 환산: ${BOSS_LEVEL_NOTE}`}>
                    보스 피해 환산
                  </TooltipTrigger>
                  <TooltipContent>{BOSS_LEVEL_NOTE}</TooltipContent>
                </Tooltip>
                <b>Lv {view.bossLevel}</b>
              </span>
            ) : (
              // Only a known supporter is told why; a character of unknown role simply has no Lv (codex P3 on #2069).
              supporter && <small className={styles.arkEffCores}>{SUPPORT_SCORE_NOTE}</small>
            )}
          </>
        ) : view.state === "none" ? (
          <span className={styles.braceletEffReason}>0% · 아크 그리드 없음</span>
        ) : view.state === "held" ? (
          <span className={styles.braceletEffReason}>{GAME_UPDATE_COPY.efficiency}</span>
        ) : view.state === "unreadable" ? (
          // Some of the character's data could not be read (QA v0.3.17 P2-2; maybe another part than the grid): why, not '준비 중'.
          <span className={styles.braceletEffReason}>{CHARACTER_UNREADABLE_TEXT}</span>
        ) : (
          <span className={styles.braceletEffReason}>준비 중</span>
        )}
        {view.state === "ready" && view.lines.length > 0 && (
          <button
            type="button"
            className={styles.textButton}
            aria-expanded={open}
            aria-controls={listId}
            aria-label={open ? "아크 그리드 젬 옵션 줄별 접기" : "아크 그리드 젬 옵션 줄별 보기"}
            onClick={() => setOpen(!open)}
          >
            {open ? "줄별 접기" : "줄별 보기"}
          </button>
        )}
      </p>
      {view.state === "ready" && view.series.length > 0 && (
        <p className={styles.arkRealSeries}>
          {view.series.map((s) => (
            <span key={s.label}>
              {s.label} <b>{s.percent}</b>
            </span>
          ))}
        </p>
      )}
      {view.state === "ready" && open && (
        <div id={listId}>
          {/* Row 6 (계산 검증 11-30): each line is that option alone, its percent and that × 12 as its own 보스 피해
              환산 Lv; the core points are a line of their own. The api multiplies the options, so the lines are not
              parts of the total above, and nothing here says they are. */}
          <ul className={styles.arkRealLines}>
            {view.lines.map((line) => (
              <li key={line.name}>
                <span>
                  {line.name}
                  {line.level != null && <small> Lv.{line.level}</small>}
                </span>
                {line.outside ? (
                  <span>
                    <span aria-hidden="true">—</span>
                    <span className={styles.sr}>이 캐릭터의 효율에는 들어가지 않아요</span>
                  </span>
                ) : line.percent ? (
                  <span>
                    <b>{line.percent}</b>
                    {line.bossLevel && <small> · 환산 Lv {line.bossLevel}</small>}
                  </span>
                ) : (
                  <small>계산하지 않는 줄이에요.</small>
                )}
              </li>
            ))}
            {view.points && (
              <li>
                <span>코어 포인트</span>
                <span>
                  <b>{view.points.percent}</b>
                  {view.points.bossLevel && <small> · 환산 Lv {view.points.bossLevel}</small>}
                </span>
              </li>
            )}
          </ul>
          <p className={styles.arkRealNote}>
            {view.bossLevel ? "줄마다 그 옵션 하나만의 효율과 보스 피해 환산 Lv이에요." : "줄마다 그 옵션 하나만의 효율이에요."}
            {view.lines.some((l) => l.outside) && " ‘—’는 이 캐릭터의 효율에 들어가지 않는 옵션이에요."}
          </p>
        </div>
      )}
    </>
  );
}

const GEM_GROUPS = [
  { id: "damage", label: "피해 증가" },
  { id: "cooldown", label: "재사용 대기시간 감소" },
] as const;

function GemsPanel({ data }: { data: Character }) {
  const stagger = useStagger();
  const gems = data.loadout.gems?.items ?? [];
  const skills = data.loadout.gems?.effects?.skills ?? [];
  const extra = useItemTooltips(data.characterName);
  const summary = data.analysis.gems;
  const baseAttack = gemBaseAttack(data.loadout.gems?.effects?.description);
  const emptySlots = gemCounts(data.loadout.gems).empty;
  // Players read gems as "10겁 8작"; the official name stays in the card.
  const placed = gems.map((gem, index) => {
    const skill = skills.find((effect) => effect.gemSlot === gem.slot);
    const kind = gemKind(gem.name, skill?.description);
    return { gem, skill, kind, index, group: kind && isCooldownGem(kind) ? "cooldown" : "damage" };
  });
  return (
    <Panel
      title="보석"
      defer={gemsHeight(GEM_GROUPS.map((group) => placed.filter((item) => item.group === group.id).length))}
      meta={
        summary && gems.length
          ? [
              `평균 ${number(summary.averageLevel)}`,
              `겁 ${summary.damageEffectCount}`,
              `작 ${summary.cooldownEffectCount}`,
              // Empty slots only when there are some (players read '미장착 1').
              emptySlots > 0 && `미장착 ${emptySlots}`,
              baseAttack != null && `기본 공격력 +${baseAttack}%`,
            ]
              .filter(Boolean)
              .join(" · ")
          : undefined
      }
    >
      {gems.length ? (
        // Two groups (#1100): damage on top, cooldown below. 광휘 goes by its
        // effect, as on the spec-up list (gemKind); an unread kind stays on top.
        GEM_GROUPS.map((group) => {
          const items = placed.filter((item) => item.group === group.id);
          if (!items.length) return null;
          return (
            <section key={group.id} className={styles.gemGroup} aria-label={group.label}>
              <h3>
                {group.label} <span>{items.length}</span>
              </h3>
              <ul className={styles.gemGrid}>
                {items.map(({ gem, skill, kind, index }) => (
                  <li key={index} {...stagger(index)}>
                    <DetailTooltip
                      name={gem.name ?? "보석"}
                      card={
                        <GemCard
                          gem={gem}
                          skill={skill}
                          className={data.className}
                          lines={gemLines(extra, gem.slot)}
                        />
                      }
                    >
                      <GameIcon src={gem.icon} grade={gem.grade} size={44} />
                    </DetailTooltip>
                    <span data-gem={kind ? group.id : undefined}>
                      {gem.level != null && gem.level > 0 ? gem.level : "?"}
                      {kind ?? ""}
                    </span>
                    <small className={styles.srOnly}>{text(gem.name)}</small>
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      ) : (
        <Empty
          state={
            data.coverage.gems.collections.items ?? data.coverage.gems.state
          }
        />
      )}
    </Panel>
  );
}

/** How the efficiency line on top of the ark grid is drawn (ArkRealHead), for the panel's height on phones. */
const arkHead = (view: ArkGridRealView): ArkHead =>
  view.state === "hidden" ? "hidden" : view.state !== "ready" ? "line" : view.series.length ? "ready-series" : "ready";

function ArkGridPanel({ data }: { data: Character }) {
  const grid = data.loadout.arkGrid;
  const summary = data.analysis.arkGrid;
  // Gem options of the other role's family go grey (#1108); no role, none do.
  const role = positionOf(data);
  const [expanded, setExpanded] = useState(false);
  const extra = useItemTooltips(data.characterName);
  // Off on this deployment: as if there were no efficiency (nothing drawn).
  const real = arkGridRealView(
    useContext(CharacterEfficiencyEnabled) ? data.arkGridEfficiency?.real : null,
    !!grid && grid.slots.length > 0,
    // The Lv is the dealer scale: only a known dealer gets it (a supporter, or an unknown role, does not).
    role !== "DEALER",
  );
  if (!grid)
    return (
      <Panel
        title="아크 그리드"
        defer={arkGridHeight({ present: false, head: arkHead(real), effects: 0, slots: 0, detail: false })}
      >
        <ArkRealHead view={real} supporter={role === "SUPPORT"} />
        <Empty state={data.coverage.arkGrid.state} />
      </Panel>
    );
  const hasDetail = grid.slots.some(
    (slot) => slot.options.length > 0 || slot.gems.some((gem) => gem.name),
  );
  return (
    <Panel
      title="아크 그리드"
      defer={arkGridHeight({
        present: true,
        head: arkHead(real),
        effects: grid.effects.length,
        slots: grid.slots.length,
        detail: hasDetail,
      })}
      metaLine="small"
      meta={
        <span className={styles.gridMeta}>
          {summary?.orderPoints != null && <span>질서 <b>{summary.orderPoints}</b>P</span>}
          {summary?.chaosPoints != null && <span>혼돈 <b>{summary.chaosPoints}</b>P</span>}
          {grid.willpower && (
            <span>
              의지력 <b>{grid.willpower.used}</b>/{grid.willpower.supply}
            </span>
          )}
        </span>
      }
    >
      <ArkRealHead view={real} supporter={role === "SUPPORT"} />
      {grid.effects.length > 0 && (
        <ul className={styles.effectGrid}>
          {grid.effects.map((effect, i) => {
            // The same role rule as the gem options (#1108, user 11-08): an
            // effect the role does not use (낙인력 for a dealer) goes grey.
            const off = gridOptionCounts(effect.name ?? "", role) === false;
            return (
              <li key={i} data-other-role={off || undefined}>
                <span>
                  {text(effect.name)}
                  {off && <OtherRole />}
                </span>
                <span>
                  <small>Lv.{number(effect.level)}</small>
                  {effect.percent != null && (
                    <b>+{effect.percent.toLocaleString("ko-KR", { maximumFractionDigits: 2 })}%</b>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {grid.slots.length ? (
        <ul className={styles.coreList}>
          {grid.slots.map((slot, i) => {
            const lines = gridLines(extra, i);
            const detail = slot.options.length > 0 || slot.gems.some((gem) => gem.name);
            return (
              <li
                key={i}
                className={styles.coreItem}
                data-chevron={detail || undefined}
                style={{ "--core-gems": slot.gems.length } as CSSProperties}
              >
                {/* No buttons inside <summary> (an interactive element there breaks its
                    keyboard and screen reader use, DevTools issue user 11-01): the core and
                    gem cards sit over the summary row, before the details in the DOM so the
                    keyboard reaches them before the row's toggle and its opened content. */}
                <span className={styles.coreIcon}>
                  <DetailTooltip name={slot.name ?? "아크 그리드 코어"} card={<CoreCard slot={slot} lines={lines} />}>
                    <GameIcon src={slot.icon} grade={slot.grade} size={40} />
                  </DetailTooltip>
                </span>
                {slot.gems.length > 0 && (
                  <span className={styles.coreGems}>
                    {slot.gems.map((gem, j) => (
                      <DetailTooltip
                        key={j}
                        name={gem.name ?? "아크 그리드 젬"}
                        card={<GridGemCard gem={gem} lines={gridGemLines(lines, j)} />}
                        hit="tight"
                      >
                        <GameIcon src={gem.icon} grade={gem.grade} size={24} inactive={gem.active === false} />
                      </DetailTooltip>
                    ))}
                  </span>
                )}
                <details open={expanded || undefined} className={`${styles.core} ${expand.expand}`}>
                  {/* Empty boxes keep the cards' room in the row. */}
                  <summary>
                    <span className={styles.coreIconRoom} aria-hidden="true" />
                    <div className={styles.itemText}>
                      <small>
                        {slot.coreType ?? text(slot.name).split(" : ")[0]}
                      </small>
                      <strong data-grade={slot.grade ?? undefined}>
                        {text(slot.name).replace(/^.*?:\s*/, "")}
                      </strong>
                    </div>
                    <span className={styles.coreFacts}>
                      <b>{number(slot.point)}P</b>
                      {slot.optionCount > 0 && (
                        <small>
                          옵션 {slot.activeOptionCount}/{slot.optionCount}
                        </small>
                      )}
                    </span>
                    {slot.gems.length > 0 && <span className={styles.coreGemsRoom} aria-hidden="true" />}
                    {/* Each core opens on its own; the arrow turns over (user 10-12). */}
                    {detail && <ChevronDown size={16} className={styles.coreChevron} aria-hidden="true" />}
                  </summary>
                  {detail && (
                    <div className={styles.coreDetail}>
                      {slot.options.length > 0 && (
                        <ul className={styles.coreOptions}>
                          {slot.options.map((option) => (
                            <li key={option.threshold} data-active={option.active || undefined}>
                              <b>{option.threshold}P</b>
                              <SourceText value={option.text} />
                            </li>
                          ))}
                        </ul>
                      )}
                      {slot.gems.some((gem) => gem.name) && (
                        <ul className={styles.gemRows}>
                          {slot.gems.map((gem, j) => (
                            <li key={j} data-inactive={gem.active === false || undefined}>
                              <DetailTooltip
                                name={gem.name ?? "아크 그리드 젬"}
                                card={<GridGemCard gem={gem} lines={gridGemLines(lines, j)} />}
                                hit="row"
                              >
                                <GameIcon src={gem.icon} grade={gem.grade} size={28} />
                              </DetailTooltip>
                              <span>
                                <strong>{text(gem.name)}</strong>
                                <small>
                                  {/* One piece per fact; a gem option that does not count
                                      for this character's role goes grey (#1108). */}
                                  {[
                                    gem.corePoint != null ? { text: `포인트 ${gem.corePoint}`, counts: null } : null,
                                    gem.requiredWillpower != null
                                      ? { text: `의지력 ${gem.requiredWillpower}`, counts: null }
                                      : null,
                                    ...gem.options.map((o) => ({
                                      text: `${o.name}${gemOptionLevel(o.level)}`,
                                      counts: gridOptionCounts(o.name ?? "", role),
                                    })),
                                  ]
                                    .filter((piece) => piece != null)
                                    .map((piece, k) => (
                                      <span key={k} data-other-role={piece.counts === false || undefined}>
                                        {k > 0 && " · "}
                                        {piece.text}
                                        {piece.counts === false && <OtherRole />}
                                      </span>
                                    ))}
                                </small>
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                      {slot.supplyWillpower != null && (
                        <p className={styles.coreNote}>
                          의지력 {number(slot.usedWillpower)}/{slot.supplyWillpower}
                          {slot.conditions.length > 0 && ` · ${slot.conditions.join(" · ")}`}
                        </p>
                      )}
                    </div>
                  )}
                </details>
              </li>
            );
          })}
        </ul>
      ) : (
        <Empty state={data.coverage.arkGrid.collections.slots} />
      )}
      {/* Every core at once, under the list (user 10-11); the head button
          went away because it did the same (user 10-12). */}
      {hasDetail && grid.slots.length > 0 && (
        <button
          type="button"
          className={styles.gridToggle}
          aria-expanded={expanded}
          aria-label={expanded ? "아크 그리드 코어 전체 접기" : "아크 그리드 코어 전체 펼치기"}
          onClick={() => setExpanded(!expanded)}
        >
          <ChevronDown size={18} aria-hidden="true" />
          <span aria-hidden="true">{expanded ? "접기" : "펼치기"}</span>
        </button>
      )}
    </Panel>
  );
}

function CardsPanel({ data }: { data: Character }) {
  const stagger = useStagger();
  const [folded, setFolded] = useState(true);
  const setsId = useId();
  const cards = data.loadout.cards;
  const summary = data.analysis.cards;
  const record = useCardRecord(data.characterName);
  return (
    <Panel
      title="카드"
      defer={cardsHeight({ count: cards?.items.length ?? 0, effects: (cards?.effects.length ?? 0) > 0, record })}
      meta={summary ? `각성 합 ${summary.knownAwakeningTotal}` : undefined}
    >
      {cards?.items.length ? (
        <>
          <ul className={styles.cardGrid}>
            {cards.items.map((card, i) => (
              <li key={i} {...stagger(i)}>
                <CardArt
                  src={card.icon}
                  name={text(card.name)}
                  grade={card.grade}
                  awakeCount={card.awakeCount}
                  awakeTotal={card.awakeTotal}
                />
              </li>
            ))}
          </ul>
          {/* The pictures always show; the set effects under them fold,
              with the ark grid's toggle (user 10-28). Folded by default
              (user 10-31), from the first paint, so nothing moves. */}
          {cards.effects.length > 0 && (
            <>
              <ul id={setsId} className={styles.setList} hidden={folded}>
                {cards.effects
                  .flatMap((set) => set.items)
                  .map((effect, i) => (
                    <li key={i}>
                      <strong>{text(effect.name)}</strong>
                      <span>
                        <SourceText value={effect.description} />
                      </span>
                    </li>
                  ))}
              </ul>
              <button
                type="button"
                className={styles.gridToggle}
                aria-expanded={!folded}
                aria-controls={setsId}
                aria-label={folded ? "카드 세트 효과 펼치기" : "카드 세트 효과 접기"}
                onClick={() => setFolded((value) => !value)}
              >
                <ChevronDown size={18} aria-hidden="true" />
                <span aria-hidden="true">{folded ? "펼치기" : "접기"}</span>
              </button>
            </>
          )}
        </>
      ) : (
        <Empty
          state={
            data.coverage.cards.collections.items ?? data.coverage.cards.state
          }
        />
      )}
      <CardCollection name={data.characterName} />
    </Panel>
  );
}

function StatsPanel({ data }: { data: Character }) {
  const combat = COMBAT_STATS.map(
    (type) => [type, statNumber(data.stats, type)] as const,
  ).filter(([, value]) => value != null && value > 0);
  const total = COMBAT_STATS.reduce(
    (sum, type) => sum + (statNumber(data.stats, type) ?? 0),
    0,
  );
  const attack = data.stats.find((stat) => stat.type === "공격력");
  const health = data.stats.find((stat) => stat.type === "최대 생명력");
  if (!data.stats.length)
    return (
      <Panel title="특성" defer={statsHeight({ cells: 0, detail: false })}>
        <p className={styles.muted}>능력치가 제공되지 않았어요.</p>
      </Panel>
    );
  return (
    <Panel
      title="특성"
      defer={statsHeight({
        // The two highest combat stats, 특성합, 공격력 and 최대 생명력 when known.
        cells: Math.min(combat.length, 2) + 1 + (attack ? 1 : 0) + (health ? 1 : 0),
        detail: data.stats.some((stat) => stat.tooltip.length),
      })}
    >
      <dl className={styles.statGrid}>
        {combat
          .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
          .slice(0, 2)
          .map(([type, value]) => (
            <div key={type}>
              <dt>{type}</dt>
              <dd>{number(value)}</dd>
            </div>
          ))}
        <div>
          <dt>특성합</dt>
          <dd>{number(total)}</dd>
        </div>
        {attack && (
          <div>
            <dt>공격력</dt>
            <dd>{numeric(attack.value)}</dd>
          </div>
        )}
        {health && (
          <div>
            <dt>최대 생명력</dt>
            <dd>{numeric(health.value)}</dd>
          </div>
        )}
      </dl>
      {/* 특성 자세히 (§14.1 ④): the cards with the official lines, in a sheet. */}
      {data.stats.some((stat) => stat.tooltip.length) && (
        <div className={styles.statDetail}>
          <StatSheet stats={data.stats} total={total} />
        </div>
      )}
    </Panel>
  );
}

/* Tabs ---------------------------------------------------------------------- */

/**
 * The 전투 tab draws its panels under the first screen late on phones (one column): every panel but 장비, which
 * reaches into the first screen. Laying them all out at once was most of the long task that painted the page
 * (#2435). Each gives its height from this character's data (lib/character/defer-estimates, #2439).
 */
export function CombatTab({ data }: { data: Character }) {
  return (
    <DeferredPanels.Provider value>
      <div className={styles.layout}>
        <div className={styles.columns}>
          <div className={styles.stack}>
            <EquipmentPanel data={data} />
            <GemsPanel data={data} />
            <ArkGridPanel data={data} />
            <CardsPanel data={data} />
          </div>
          {/* 순위 → 특성 → 각인 → 아크 패시브 → 조회수 (v0.3.2): the rank stays
              on top where it has always been (user 10-25), then the official
              order. The rank block holds its height while it loads, so nothing
              under it moves. */}
          <aside className={styles.stack} aria-label="요약">
            <RankPanel name={data.characterName} />
            <StatsPanel data={data} />
            <EngravingsPanel data={data} />
            <ArkPassiveSummary data={data} />
            <ViewsPanel name={data.characterName} />
          </aside>
        </div>
        <SkillOverview data={data} />
      </div>
    </DeferredPanels.Provider>
  );
}
