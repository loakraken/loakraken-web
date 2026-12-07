// A Korea-time clock in the 12-hour form players read ("11월 29일 오전 5:22", "오후 12:05"), built from the 24-hour
// parts. The day period comes from the hour number, never from the engine's locale data: Intl's own 12-hour form
// wrote '오전' on the server (Node) and 'AM' in one WebKit build, so the character page's first client render
// differed from the server's HTML and React redrew it (hydration error #418, iPhone, web #2017 CI).

import { lazyDateFormat } from "./lazy-format";

const parts = lazyDateFormat("en-US", {
  timeZone: "Asia/Seoul",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hourCycle: "h23",
});

/** "11월 29일 오전 5:22" (or "오전 5:22" without the date) in Korea time; digits and words only from our own code. */
export function kstClockText(value: string | number | Date, withDate = true): string {
  const got: Record<string, string> = {};
  for (const part of parts.formatToParts(new Date(value))) got[part.type] = part.value;
  const hour = Number(got.hour) % 24;
  const clock = `${hour < 12 ? "오전" : "오후"} ${hour % 12 === 0 ? 12 : hour % 12}:${got.minute}`;
  return withDate ? `${Number(got.month)}월 ${Number(got.day)}일 ${clock}` : clock;
}
