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
    "각인",
    ...named("스톤", "ABILITY_STONE"),
    ...named("연마", "POLISH"),
    ...named("팔찌", "BRACELET_EFFECT"),
    "팔 보호구",
    ...(armor
      ? ["재련", ...named("상급 재련(업화 무기·방어구)", "EQUIPMENT_ADVANCED_REFINE")]
      : ["무기 재련", ...named("업화 무기 상급 재련", "EQUIPMENT_ADVANCED_REFINE")]),
    "아크 그리드 코어",
    ...arkTrees(gone),
  ];
  const later = armor
    ? ["아크 패시브 깨달음", "혼돈의 별 무기 코어"]
    : ["방어구 재련", ...named("상급 재련", "EQUIPMENT_ADVANCED_REFINE"), "아크 패시브 깨달음", "혼돈의 별 무기 코어"];
  const list = open.join("·");
  return `지금은 ${list}${objectParticle(list)} 바꿀 수 있어요. ${later.join("·")}는 계산식을 확인하는 대로 열어요.`;
}

/** 을 after a closed last syllable (도약을), 를 after an open one (진화를, 코어를): the list's end moves on 2부 day. */
function objectParticle(text: string) {
  const code = text.charCodeAt(text.length - 1) - 0xac00;
  return code >= 0 && code < 11172 && code % 28 === 0 ? "를" : "을";
}
