import type { SimRemovable } from "./removed-kinds";

/**
 * What can be changed now, and what opens later, under the editors. A kind SIM_REMOVED_KINDS removes (2부 day) is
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
    "아크 패시브 진화와 도약",
  ];
  const later = armor
    ? ["아크 패시브 깨달음", "혼돈의 별 무기 코어"]
    : ["방어구 재련", ...named("상급 재련", "EQUIPMENT_ADVANCED_REFINE"), "아크 패시브 깨달음", "혼돈의 별 무기 코어"];
  return `지금은 ${open.join("·")}을 바꿀 수 있어요. ${later.join("·")}는 계산식을 확인하는 대로 열어요.`;
}
