/**
 * The 스펙업 screens' numbers with two decimals (ko-KR) and two sign rules (PM 총괄 12-01, #2182 P3):
 * - a change (ΔCP, Δ점수): '+' when it goes up, '−' (U+2212, the minus the cost cell uses) when it goes down;
 * - a rate (per gold, %): unsigned when positive, as it always was, and '−' only when negative.
 * The sign follows the value as shown, so one that rounds to 0 has none. Never '+-' or an ASCII '-'.
 */
export const two = (value: number) =>
  value.toLocaleString("ko-KR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// `|| 0` turns −0 (a small negative rounded away) into 0: toLocaleString would print it '-0.00'.
const shown = (value: number, digits: number) => Math.round(value * 10 ** digits) / 10 ** digits || 0;

/** A change: '+120.50', '−449.83', '0.00'. */
export const signedTwo = (value: number) => {
  const v = shown(value, 2);
  return v > 0 ? `+${two(v)}` : v < 0 ? `−${two(-v)}` : two(0);
};

/** A rate (per gold): '8.85', '−0.42', '0.00'. */
export const rateTwo = (value: number) => {
  const v = shown(value, 2);
  return v < 0 ? `−${two(-v)}` : two(v);
};

/** A percent (of combat power), three decimals: '1.147%', '−0.050%', '0.000%'. */
export const ratePercent = (value: number) => {
  const v = shown(value, 3);
  return v < 0 ? `−${(-v).toFixed(3)}%` : `${v.toFixed(3)}%`;
};
