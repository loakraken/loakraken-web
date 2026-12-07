// An Intl.DateTimeFormat built on its first use, not when its module loads. Building one at import time ran inside
// the character page's chunk evaluation, before anything needed it (profile 12-07: ~17-36 ms of blocking time at
// x4 CPU for the first time-zone formatter). The format and its output are the same; only when it is built moves.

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
