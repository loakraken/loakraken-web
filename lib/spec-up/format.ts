/**
 * The 스펙업 screens' number with two decimals (ko-KR) and one shared sign rule for every change (PM 총괄 · PM-프론트
 * #2182 P3): '+' when it goes up, '−' (U+2212, the minus the cost cell uses) when it goes down, no sign at 0. A
 * negative value never reads '+-449.83' or with an ASCII '-'.
 */
export const two = (value: number) =>
  value.toLocaleString("ko-KR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** The sign follows the value as shown: one that rounds to 0 reads '0.00', never '+0.00' or '−0.00'. */
export const signedTwo = (value: number) => {
  const shown = Math.round(value * 100) / 100;
  return shown > 0 ? `+${two(shown)}` : shown < 0 ? `−${two(-shown)}` : two(0);
};

/** A percent change with three decimals, the same sign rule as signedTwo. */
export const signedPercent = (value: number) => {
  const shown = Math.round(value * 1000) / 1000;
  return shown > 0 ? `+${shown.toFixed(3)}%` : shown < 0 ? `−${(-shown).toFixed(3)}%` : `${(0).toFixed(3)}%`;
};
