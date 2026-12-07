"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { ARK_TREES, engravingBookString, sortEngravings, groupEquipment, parsePassiveNode, skillGems, otherSkillGems, skillSummary, stoneBonus, type Skill } from "@/lib/character/detail";
import { gradeKey, type Character } from "@/lib/character/model";
import { Panel } from "./panel";
import { arkPassiveHeight, engravingsHeight, skillsHeight } from "@/lib/character/defer-estimates";
import { DetailTooltip, EngravingCard, GemCard, PassiveNodeCard, RuneCard, SkillDetailCard, TripodCard, tripodPlace } from "./item-tooltip";
import { awakeningLabel } from "@/lib/character/skill-type";
import { skillBreakLine } from "@/lib/character/skill-line";
import { sourcePlainText } from "@/lib/character/source-text";
import { useItemTooltips } from "./use-item-tooltips";
import { tripodLevel, type ArmoryPage } from "@/lib/character/armory-page";
import { gemLines, runeLines, skillLines, staggerOf, type SkillLines } from "@/lib/character/item-tooltips";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useStagger } from "./entrance";
import { GameIcon, useImageState } from "./imagery";
import { Empty, level, number, text } from "./parts";
import styles from "./detail.module.css";
import { useTallest } from "@/components/ui/use-tallest";
import { EngravingIcon } from "@/components/ui/engraving-icon";
import { FpEnd } from "@/components/ui/fp-end";
import { seconds } from "./tab-format";

/**
 * The trees the data has: a point or a node. The screen follows the data, so on 2부 day (진화 · 도약 removed from the
 * official armory) only 깨달음 is drawn. With nothing known about any tree, all three are drawn as before ('—').
 */
export function passiveByTree(data: Character) {
  const effects = data.loadout.arkPassive?.effects ?? [];
  const all = ARK_TREES.map((tree) => ({
    tree,
    point: data.loadout.arkPassive?.points.find((point) => point.name === tree),
    nodes: effects
      .map((effect) => ({
        effect,
        parsed: parsePassiveNode(effect.description),
      }))
      .filter(({ parsed }) => parsed.tree === tree),
  }));
  const known = all.filter((item) => item.point || item.nodes.length);
  return known.length ? known : all;
}

/** The grids' track count when fewer than three trees are drawn (none with all three: the 1부 HTML as before). */
export const treeCount = (trees: readonly unknown[]) => (trees.length < ARK_TREES.length ? trees.length : undefined);

export function ArkPassiveSummary({
  data,
  detailed = false,
  pointsOnly = false,
}: {
  data: Character;
  detailed?: boolean;
  /** The ark passive tab lists the nodes itself: points only (no repeat). */
  pointsOnly?: boolean;
}) {
  if (!data.loadout.arkPassive)
    return (
      <Panel title="아크 패시브" defer={arkPassiveHeight({ present: false, nodes: [] })}>
        <Empty state={data.coverage.arkPassive.state} />
      </Panel>
    );
  const trees = passiveByTree(data);
  return (
    <Panel
      title="아크 패시브"
      defer={arkPassiveHeight({ present: true, nodes: pointsOnly ? [] : trees.map(({ nodes }) => nodes.length) })}
      meta={
        detailed ? undefined : (
          <Link href="?tab=arkpassive" replace className="hit-44">
            자세히
          </Link>
        )
      }
    >
      <dl className={styles.points} data-trees={treeCount(trees)}>
        {trees.map(({ tree, point }) => (
          <div key={tree} data-tree={tree}>
            <dt>{tree}</dt>
            <dd>{point?.value ?? "—"}</dd>
            {/* The note in a <dd> of its own (a11y audit P3-4: a <dl> group holds only <dt> and <dd>). */}
            {detailed && point?.description && (
              <dd className={styles.pointNote}>
                <small>{point.description}</small>
              </dd>
            )}
          </div>
        ))}
      </dl>
      {!pointsOnly && trees.map(({ tree, nodes }) =>
        nodes.length ? (
          <div key={tree} className={styles.tree}>
            <h3>{tree}</h3>
            <ul>
              {nodes.map(({ effect, parsed }, i) => (
                <li key={i}>
                  <DetailTooltip
                    name={parsed.node ?? tree}
                    card={
                      <PassiveNodeCard
                        name={parsed.node ?? tree}
                        tree={tree}
                        level={parsed.level}
                        icon={effect.icon}
                        text={sourcePlainText(effect.effect ?? effect.description) || null}
                      />
                    }
                  >
                    <GameIcon src={effect.icon} size={28} />
                  </DetailTooltip>
                  <span className={styles.nodeName}>{parsed.node}</span>
                  <small>T{parsed.tier}</small>
                  <b>Lv.{parsed.level}</b>
                </li>
              ))}
            </ul>
          </div>
        ) : null,
      )}
    </Panel>
  );
}

/** The official engraving markers' sprite, the same file as .engraveMark in detail.module.css. */
const ENGRAVE_SPRITE = "https://cdn-lostark.game.onstove.com/2018/obt/assets/images/pc/profile/img_engrave_icon.png";

export function EngravingsPanel({ data }: { data: Character }) {
  const stagger = useStagger();
  // When the markers cannot load, their words show instead (PM-프론트 #1244 P3):
  // otherwise a sighted reader saw only "×4" with no "유물".
  const marks = useImageState(ENGRAVE_SPRITE) !== "failed";
  const effects = sortEngravings(data.loadout.engravings?.arkPassiveEffects ?? []);
  const book = engravingBookString(effects);
  const bonus = stoneBonus(groupEquipment(data.loadout.equipment).stone);
  return (
    <Panel
      title="각인"
      defer={engravingsHeight({ head: !!(book || data.loadout.arkPassive?.enabled), count: effects.length, bonus: !!bonus })}
    >
      {/* The book code on the left, the ark passive state on the right (user 11-01). */}
      {(book || data.loadout.arkPassive?.enabled) && (
        <p className={styles.engravingHead}>
          {book && (
            <b>
              <span className={styles.srOnly}>각인 조합 </span>
              {book}
            </b>
          )}
          {data.loadout.arkPassive?.enabled && <span>아크 패시브 활성화</span>}
        </p>
      )}
      {effects.length ? (
        <ul className={styles.engravings}>
          {effects.map((effect, i) => (
            <li key={i} {...stagger(i)}>
              <div className={styles.engravingName}>
                {/* The engraving's own icon (user 11-08, the user's game files;
                    a fixed box even without one) in a ring of its grade's
                    colour, in place of the separate mark (user 11-08). The
                    grade itself is read out on the right ('유물 ×4'), so the
                    colour is never the only cue. */}
                <EngravingIcon name={effect.name} size={28} grade={gradeKey(effect.grade)} className={styles.engravingIcon} />
                {effect.description ? (
                  <DetailTooltip name={effect.name ?? "각인"} card={<EngravingCard description={effect.description} />} hit="44">
                    <strong>{text(effect.name)}</strong>
                  </DetailTooltip>
                ) : (
                  <strong>{text(effect.name)}</strong>
                )}
              </div>
              {/* The official armory's markers (user 11-01): red for the relic
                  book count, blue for the stone level; the words stay for
                  screen readers. Another grade keeps its name as text. */}
              {/* Drawn once whole (A7 character sweep 2): right-aligned, so each part that came later ('유물',
                  '×4') pushed the ones drawn to the left. */}
              <span className={styles.engravingCount} data-fp-whole="">
                <span>
                  {effect.grade === "유물" && marks ? (
                    <>
                      <i className={styles.engraveMark} data-kind="relic" aria-hidden="true" />
                      <span className={styles.srOnly}>유물 </span>
                    </>
                  ) : (
                    `${text(effect.grade)} `
                  )}
                  ×{number(effect.level)}
                </span>
                {effect.abilityStoneLevel != null && effect.abilityStoneLevel > 0 && (
                  <span>
                    {marks ? (
                      <>
                        <i className={styles.engraveMark} data-kind="stone" aria-hidden="true" />
                        <span className={styles.srOnly}>스톤 </span>
                      </>
                    ) : (
                      "스톤 "
                    )}
                    Lv.{effect.abilityStoneLevel}
                  </span>
                )}
                <FpEnd />
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <Empty
          state={
            data.coverage.engravings.collections.arkPassiveEffects ??
            data.coverage.engravings.state
          }
        />
      )}
      {bonus && (
        <p className={styles.stoneBonus}>
          세공 레벨 보너스 활성화 <b>({bonus})</b>
        </p>
      )}
    </Panel>
  );
}

const ATTACK_LABEL: Record<string, string> = { BACK_ATTACK: "백 어택", HEAD_ATTACK: "헤드 어택" };

type SkillGem = ReturnType<typeof skillGems>[number];

/**
 * 보석 반영 쿨타임 (backend #378, checklist K20): the official cooldown and
 * the equipped gems' reduction only, nothing else (engravings, swiftness are
 * not in it), so the basis sentence rides along as the term's tooltip.
 */
function SkillCooldown({ cooldown }: { cooldown: NonNullable<Skill["cooldown"]> }) {
  const reduced = cooldown.gemCooldownReductionPct > 0;
  return (
    <p className={styles.skillCooldown}>
      <Tooltip>
        <TooltipTrigger className={styles.braceletEffTerm} aria-label={`쿨타임: ${cooldown.basis}`}>
          쿨타임
        </TooltipTrigger>
        <TooltipContent>{cooldown.basis}</TooltipContent>
      </Tooltip>
      {reduced ? (
        <>
          {/* Read as '24초에서 19.2초로' (a11y audit P3-8): the arrow is unseen by screen readers, words stand in. */}
          <span className={styles.skillCooldownFrom}>
            {seconds(cooldown.cooldownSec)}
            <span className="sr-only">{"에서 "}</span>
          </span>
          <span aria-hidden="true">→</span>
          <b>
            {seconds(cooldown.cooldownWithGemsSec)}
            <span className="sr-only">{"로 "}</span>
          </b>
          <small>보석 {cooldown.gemCooldownReductionPct.toLocaleString("ko-KR", { maximumFractionDigits: 2 })}% 감소</small>
        </>
      ) : (
        <b>{seconds(cooldown.cooldownSec)}</b>
      )}
    </p>
  );
}

function SkillCard({
  skill,
  compact,
  rune,
  gems = [],
  className,
  gemLinesOf,
  lines,
  levelOf,
}: {
  skill: Skill;
  compact?: boolean;
  rune?: string[];
  /** Gems on this skill (full view): chips that open the gem card. */
  gems?: SkillGem[];
  className?: string;
  gemLinesOf?: (slot: number | null) => string[];
  /** Official tooltip lines (backend #300): the card's lines and the stagger chip. */
  lines?: SkillLines;
  /** Tripod level from the official armory page (backend flag on), else null. */
  levelOf?: (tier: number | null, slot: number | null) => number | null;
}) {
  const stagger = staggerOf(lines?.infoLines);
  const breakLine = skillBreakLine(skill);
  // The cooldown line already says "보석 n% 감소": the cooldown gem's own
  // effect row would say it again (PM-프론트 #650 P2), so it stays in the gem
  // chip's card only. Damage rows and rows without the line stay.
  const cooled = !compact && skill.cooldown != null && skill.cooldown.gemCooldownReductionPct > 0;
  const gemEffects = cooled ? skill.gemEffects.filter((effect) => effect.kind !== "COOLDOWN") : skill.gemEffects;
  // Full view: chips (type, attack direction, counter,
  // part break, gems); compact keeps the one-line summary. The stagger chip
  // comes from the official tooltip lines, which can land after the card is
  // painted: it goes last so its arrival moves no other chip (A6).
  const chips = compact
    ? []
    : [
        skill.type,
        awakeningLabel(skill.skillType),
        skill.attackType ? ATTACK_LABEL[skill.attackType] : null,
        skill.counter ? "카운터" : null,
        skill.partBreakLevel != null ? `파괴 ${skill.partBreakLevel}` : null,
        stagger ? `무력 ${stagger}` : null,
      ].filter((chip): chip is string => chip != null);
  return (
    <li className={styles.skill}>
      <div className={styles.skillHead}>
        <DetailTooltip name={skill.name ?? "스킬"} card={<SkillDetailCard skill={skill} lines={lines} />}>
          {/* The icon is the trigger's only content: a skill without one keeps the empty tile (no 0×0 stop). */}
          <GameIcon src={skill.icon} size={36} keep />
        </DetailTooltip>
        <div className={styles.itemText}>
          <strong>{text(skill.name)}</strong>
          <small>
            {level(skill.level)}
            {skill.rune && ` · ${text(skill.rune.name)}`}
            {/* 부위 파괴 · 카운터: on the same line on wide screens, a line of its own on phones (#2466). */}
            {compact && breakLine && (
              <span className={styles.skillBreak}>
                <span className={styles.skillBreakDot}> · </span>
                {breakLine}
              </span>
            )}
          </small>
        </div>
        {gems.length > 0 && (
          <span className={styles.skillGems} aria-label="보석">
            {gems.map(({ gem, effect, label, cooldown }) => (
              <span key={`gem-${gem.slot}`} data-gem={cooldown ? "cooldown" : "damage"}>
                <DetailTooltip
                  name={gem.name ?? "보석"}
                  card={
                    <GemCard gem={gem} skill={effect} className={className ?? ""} lines={gemLinesOf?.(gem.slot) ?? []} />
                  }
                >
                  <span>{label}</span>
                </DetailTooltip>
              </span>
            ))}
          </span>
        )}
        {skill.rune && (
          <DetailTooltip name={skill.rune.name ?? "스킬 룬"} card={<RuneCard rune={skill.rune} lines={rune} />}>
            <GameIcon src={skill.rune.icon} grade={skill.rune.grade} size={24} />
          </DetailTooltip>
        )}
      </div>
      {!compact && skill.cooldown && <SkillCooldown cooldown={skill.cooldown} />}
      {chips.length > 0 && (
        <ul className={styles.skillChips} aria-label="스킬 정보">
          {chips.map((chip) => (
            <li key={chip}>{chip}</li>
          ))}
        </ul>
      )}
      {skill.tripods.length > 0 && (
        <ul className={styles.tripods}>
          {skill.tripods.map((tripod, i) => {
            const tripodLv = compact ? null : levelOf?.(tripod.tier, tripod.slot) ?? null;
            const icon = (
              <span className={styles.tripodIcon}>
                <GameIcon src={tripod.icon} size={20} />
                {tripodLv != null && <b aria-hidden="true">{tripodLv}</b>}
              </span>
            );
            if (compact) return <li key={i}>{icon}</li>;
            const place = tripodPlace(tripod);
            const name = tripod.name ?? "트라이포드";
            // Which of the tier's 1·2·3 was picked: the number itself (user
            // 11-01; it was three dots); the card says it in words with the effect.
            // The button's label replaces its text for screen readers, so the
            // level and the place go into it too.
            const label = [name + (tripodLv != null ? ` 레벨 ${tripodLv}` : ""), place].filter(Boolean).join(", ");
            return (
              <li key={i}>
                <DetailTooltip name={name} label={label} card={<TripodCard tripod={tripod} />} hit="tight">
                  <span className={styles.tripodRow}>
                    {icon}
                    <span>
                      {text(tripod.name)}
                      {tripodLv != null && <span className={styles.srOnly}> 레벨 {tripodLv}</span>}
                    </span>
                    {tripod.slot != null && tripod.slot >= 1 && tripod.slot <= 3 && (
                      <span className={styles.tripodSlot} aria-hidden="true">
                        {tripod.slot}
                      </span>
                    )}
                  </span>
                </DetailTooltip>
              </li>
            );
          })}
        </ul>
      )}
      {!compact && gemEffects.length > 0 && (
        <ul className={styles.gemEffects}>
          {gemEffects.map((effect, i) => (
            <li key={i} data-kind={effect.kind ?? undefined}>
              {effect.text}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

const GEM_FILTERS = [
  { id: "all", label: "전체" },
  { id: "both", label: "둘 다" },
  { id: "damage", label: "겁화만" },
  { id: "cooldown", label: "작열만" },
  { id: "none", label: "미장착" },
] as const;
type GemFilter = (typeof GEM_FILTERS)[number]["id"];

export function SkillOverview({
  data,
  full = false,
  armory,
}: {
  data: Character;
  full?: boolean;
  /** Official armory page details (skill tab, backend flag on). */
  armory?: ArmoryPage;
}) {
  const [showAll, setShowAll] = useState(false);
  const [gemFilter, setGemFilter] = useState<GemFilter>("all");
  // The skill rows keep their tallest height: a narrower gem filter does not
  // pull up what is under them (stacked, the side panels too) (A7).
  const [listRef, listHeight] = useTallest();
  const listId = useId();
  const otherId = useId();
  const skills = data.loadout.skills;
  const extra = useItemTooltips(data.characterName);
  if (skills === undefined)
    return (
      <Panel title="스킬" wide defer={skillsHeight(undefined)}>
        <p className={styles.muted}>
          스킬 정보는 최신 조회 서버에서 제공돼요. 다시 갱신하면 표시될 수
          있어요.
        </p>
      </Panel>
    );
  const summary = skillSummary(skills);
  // Full view: highest skill level first, as the reference lists them.
  const shown = full && showAll ? skills : summary.active;
  const sorted = full ? [...shown].sort((a, b) => (b.level ?? 0) - (a.level ?? 0)) : shown;
  const gemsOf = (skill: Skill) => skillGems(data.loadout.gems, skill.name);
  // Gems on skills no row shows (identity and the like), listed under the
  // skills whatever the filter (L34). Against every skill, not only the
  // ones in use, so a gem on an unused listed skill stays on its row.
  const others = full ? otherSkillGems(data.loadout.gems, skills.map((skill) => skill.name)) : [];
  // One group per skill, so the groups never overlap (PM #507 P1): both kinds,
  // damage only, cooldown only, none. The 요약 panel counts every equipped gem instead.
  const groupOf = (skill: Skill): GemFilter => {
    const chips = gemsOf(skill);
    const damage = chips.some((gem) => !gem.cooldown);
    const cooldown = chips.some((gem) => gem.cooldown);
    return damage && cooldown ? "both" : damage ? "damage" : cooldown ? "cooldown" : "none";
  };
  const groupCount = (id: GemFilter) => (id === "all" ? sorted.length : sorted.filter((skill) => groupOf(skill) === id).length);
  const list = !full || gemFilter === "all" ? sorted : sorted.filter((skill) => groupOf(skill) === gemFilter);
  return (
    <Panel
      title="스킬"
      wide
      defer={skillsHeight(list.map((skill) => ({ tripods: skill.tripods.length > 0, breakLine: skillBreakLine(skill) != null })))}
      metaLine="narrow"
      meta={
        <>
          {data.skillPoints &&
            `SP ${data.skillPoints.used}/${data.skillPoints.total}`}
          {summary.partBreakLevel != null &&
            ` · 부위 파괴 Lv.${summary.partBreakLevel} ×${summary.partBreakCount}`}
          {` · 카운터 ${summary.counterCount}개`}
          {!full && (
            <>
              {" · "}
              <Link href="?tab=skills" replace className="hit-44">
                자세히
              </Link>
            </>
          )}
        </>
      }
    >
      {full && (
        <div className={styles.gemFilterRow}>
          <div className={styles.filterRow} role="group" aria-label="보석으로 거르기">
            {GEM_FILTERS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={gemFilter === item.id}
                onClick={() => setGemFilter(item.id)}
              >
                {item.label} {groupCount(item.id)}
              </button>
            ))}
          </div>
        </div>
      )}
      <div ref={listRef} className={styles.heldList} style={listHeight ? { minHeight: listHeight } : undefined}>
        {list.length ? (
          <ul id={listId} className={styles.skillGrid} data-compact={!full || undefined}>
            {list.map((skill, i) => (
              <SkillCard
                key={`${skill.name}-${i}`}
                skill={skill}
                compact={!full}
                rune={runeLines(extra, skill.name)}
                gems={full ? gemsOf(skill) : undefined}
                className={data.className}
                gemLinesOf={(slot) => gemLines(extra, slot)}
                lines={skillLines(extra, skill.name)}
                levelOf={armory ? (tier, slot) => tripodLevel(armory, skill.name, tier, slot) : undefined}
              />
            ))}
          </ul>
        ) : (
          <Empty state={data.coverage.skills} />
        )}
      </div>
      {others.length > 0 && (
        <div className={styles.otherGems}>
          <h3 id={otherId}>그 외 장착 보석</h3>
          <ul aria-labelledby={otherId}>
            {others.map(({ gem, effect, label, cooldown }) => (
              <li key={`other-${gem.slot}`}>
                <span className={styles.skillGems}>
                  <span data-gem={cooldown ? "cooldown" : "damage"}>
                    <DetailTooltip
                      name={gem.name ?? "보석"}
                      card={
                        <GemCard gem={gem} skill={effect} className={data.className ?? ""} lines={gemLines(extra, gem.slot)} />
                      }
                    >
                      <span>{label}</span>
                    </DetailTooltip>
                  </span>
                </span>
                <span>{text(effect.name)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {full && skills.length > summary.active.length && (
        <button
          type="button"
          className={styles.textButton}
          aria-expanded={showAll}
          aria-controls={listId}
          onClick={() => setShowAll((value) => !value)}
        >
          {showAll
            ? "사용 중인 스킬만 보기"
            : `전체 ${skills.length}개 스킬 보기`}
        </button>
      )}
    </Panel>
  );
}
