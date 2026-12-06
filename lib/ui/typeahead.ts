// Picking an item of a closed list by typing (#1577), by the rules Base UI's useTypeahead follows on a
// closed Select trigger, so the light select (components/ui/select.tsx) and the full one pick alike:
// - keys within 750ms make one word, searched (by label start, case ignored) from the item after the one
//   chosen when the word began, round to the start;
// - the same first letter again starts over from the last match (cycling 1단계 → 10단계), unless some
//   label starts with a doubled letter ('11'), where it makes the word '11';
// - a word that matches nothing is dropped, so the next letter starts afresh;
// - disabled items and items without a text label are skipped.

/** A word being typed. `at` is when its last letter came (0: none). */
export type Typing = { text: string; at: number; from: number; match: number };

export const NOT_TYPING: Typing = { text: "", at: 0, from: -1, match: -1 };

/** The pause that ends a word. */
export const TYPE_RESET_MS = 750;

/**
 * One key of a word. `names` are the items' labels in lower case ("" for none), `chosen` the chosen
 * item's index (-1: none). Returns the new state and the index to choose (-1: no match).
 */
export function typeKey(
  state: Typing,
  key: string,
  now: number,
  names: readonly string[],
  disabled: readonly boolean[],
  chosen: number,
): { state: Typing; index: number } {
  const letter = key.toLowerCase()
  let { text, from } = state
  const { match } = state
  if (now - state.at >= TYPE_RESET_MS) text = ""
  if (!text) from = chosen
  const available = (i: number) => !disabled[i] && names[i] !== ""
  const doubled = names.some((name, i) => available(i) && name[0] === name[1])
  if (!doubled && text === letter) {
    text = ""
    from = match
  }
  text += letter
  for (let step = 0; step < names.length; step += 1) {
    const i = (((from + 1 + step) % names.length) + names.length) % names.length
    if (!available(i) || !names[i].startsWith(text)) continue
    return { state: { text, at: now, from, match: i }, index: i }
  }
  return { state: { text: "", at: now, from, match }, index: -1 }
}
