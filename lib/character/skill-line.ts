/**
 * The 부위 파괴 and 카운터 part of a short skill card's grey line (combat tab). On phones it goes on a line of its own
 * under the level and rune (detail.module.css .skillBreak), so the card's line count comes from the data and not from
 * where the text wraps; the late-drawn skills panel's height (defer-estimates skillsHeight) reads the same answer.
 * Null when the skill has neither.
 */
export function skillBreakLine(skill: { partBreakLevel?: number | null; counter?: boolean | null }): string | null {
  const parts = [skill.partBreakLevel != null ? `부위 파괴 Lv.${skill.partBreakLevel}` : null, skill.counter ? "카운터" : null];
  const shown = parts.filter((part): part is string => part != null);
  return shown.length ? shown.join(" · ") : null;
}
