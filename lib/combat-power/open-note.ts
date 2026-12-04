import type { SimRemovable } from "./removed-kinds";

/** The open ark passive trees in words: "아크 패시브 진화와 도약", the one left on 2부 day, or none. */
function arkTrees(gone: (kind: SimRemovable) => boolean) {
  const trees = [...(gone("EVOLUTION") ? [] : ["진화"]), ...(gone("LEAP") ? [] : ["도약"])];
  return trees.length ? [`아크 패시브 ${trees.join("와 ")}`] : [];
}

/**
 * What can be changed now, and what opens later, under the editors. A kind WEB_REMOVED_KINDS removes (2부 day) is
 * not named; with none removed the sentence is the one it always was.
 */
export function openNote(armor: boolean, gone: (kind: SimRemovable) => boolean) {
  const named = (word: string, kind?: SimRemovable) => (kind && gone(kind) ? [] : [word]);
  const open = [
    "보석",
    ...named("품질", "EQUIPMENT_QUALITY"),
    ...named("각인", "ENGRAVING_LEVEL"),
    ...named("스톤", "ABILITY_STONE"),
    ...named("연마", "POLISH"),
    ...named("팔찌", "BRACELET_EFFECT"),
    ...named("팔 보호구", "ARM_GUARD"),
    ...(armor
      ? [...named("재련", "EQUIPMENT_REFINE"), ...named("상급 재련(업화 무기·방어구)", "EQUIPMENT_ADVANCED_REFINE")]
      : [...named("무기 재련", "EQUIPMENT_REFINE"), ...named("업화 무기 상급 재련", "EQUIPMENT_ADVANCED_REFINE")]),
    "아크 그리드 코어",
    ...arkTrees(gone),
  ];
  const later = armor
    ? ["아크 패시브 깨달음", "혼돈의 별 무기 코어"]
    : [...named("방어구 재련", "EQUIPMENT_REFINE"), ...named("상급 재련", "EQUIPMENT_ADVANCED_REFINE"), "아크 패시브 깨달음", "혼돈의 별 무기 코어"];
  const list = open.join("·");
  return `지금은 ${list}${objectParticle(list)} 바꿀 수 있어요. ${later.join("·")}는 계산식을 확인하는 대로 열어요.`;
}

/**
 * The gear card's heading and empty line, naming only what is left of 재련 · 품질 (2부 day); 상급 재련 alone when both
 * go. `shown` false: 재련, 품질 and 상급 재련 all removed, so there is no card. Nothing removed: today's words.
 */
export function gearCardWords(gone: (kind: SimRemovable) => boolean) {
  const refine = !gone("EQUIPMENT_REFINE");
  const quality = !gone("EQUIPMENT_QUALITY");
  const shown = refine || quality || !gone("EQUIPMENT_ADVANCED_REFINE");
  if (refine && quality) return { heading: "장비 재련·품질", empty: "재련 단계나 품질을 읽은 장비가 없어요.", shown };
  if (refine) return { heading: "장비 재련", empty: "재련 단계를 읽은 장비가 없어요.", shown };
  if (quality) return { heading: "장비 품질", empty: "품질을 읽은 장비가 없어요.", shown };
  return { heading: "장비 상급 재련", empty: "상급 재련 단계를 읽은 장비가 없어요.", shown };
}

/** The 각인·스톤 card's title: the part left when ENGRAVING_LEVEL or ABILITY_STONE is removed (2부 day). */
export function engravingCardTitle(gone: (kind: SimRemovable) => boolean) {
  if (gone("ENGRAVING_LEVEL")) return "어빌리티 스톤";
  return gone("ABILITY_STONE") ? "각인" : "각인·스톤";
}

/** 을 after a closed last syllable (도약을), 를 after an open one (진화를, 코어를): the list's end moves on 2부 day. */
function objectParticle(text: string) {
  const code = text.charCodeAt(text.length - 1) - 0xac00;
  return code >= 0 && code < 11172 && code % 28 === 0 ? "를" : "을";
}
