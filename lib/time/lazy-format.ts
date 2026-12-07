// An Intl formatter built on its first use, not when its module loads. Building one at import time ran inside the
// page's chunk evaluation, before anything needed it (profile 12-07: ~17-36 ms of blocking time at x4 CPU for the
// first time-zone formatter on the character page; 12-08: 28-40 ms on market and tools pages, none used at load).
// The format and its output are the same; only when it is built moves.

export type LazyDateFormat = {
  format: (value?: Date | number) => string;
  formatToParts: (value?: Date | number) => Intl.DateTimeFormatPart[];
};

/** The same formatter as `new Intl.DateTimeFormat(locale, options)`, built once, on the first call. */
export function lazyDateFormat(locale: string, options: Intl.DateTimeFormatOptions): LazyDateFormat {
  let made: Intl.DateTimeFormat | undefined;
  const get = () => (made ??= new Intl.DateTimeFormat(locale, options));
  return {
    format: (value) => get().format(value),
    formatToParts: (value) => get().formatToParts(value),
  };
}

export type LazyNumberFormat = { format: (value: number) => string };

/** The same formatter as `new Intl.NumberFormat(locale, options)`, built once, on the first call. */
export function lazyNumberFormat(locale: string, options?: Intl.NumberFormatOptions): LazyNumberFormat {
  let made: Intl.NumberFormat | undefined;
  const get = () => (made ??= new Intl.NumberFormat(locale, options));
  return { format: (value) => get().format(value) };
}
