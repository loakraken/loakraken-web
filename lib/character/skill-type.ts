// The official SkillType code on each skill (backend #773). Its contract names two values, and the official tooltip
// agrees on every real capture (#1107, 12-09: each 100 skill's title line reads 각성기, each 101 reads 초각성기):
// 100 각성기, 101 초각성기. Every other value is a normal skill here, also 1: the contract leaves it unnamed, and its
// title lines are the class's own skill groups ([일반 스킬], [우산 스킬], …), never a name of its own (#1107). A missing
// field (a server before #773) or null (an old cache) is a normal skill too.
export function awakeningLabel(skillType: number | null | undefined): "각성기" | "초각성기" | null {
  if (skillType === 100) return "각성기";
  if (skillType === 101) return "초각성기";
  return null;
}

// 각성기 and 초각성기: the source lists both of each pair, all Lv.1 with no
// tripods or rune, and nothing marks the equipped one (real raw 11-01). These
// stay out of the default skill list; a visitor's own pick could bring one
// back later.
export function isAwakeningPair(skillType: number | null | undefined): boolean {
  return skillType === 100 || skillType === 101;
}
