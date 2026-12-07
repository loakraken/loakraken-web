// One /schedule shape on every run (PM 총괄 11-29, after #2041): the mock's chaos gates (13 places in one card) are on
// even dates and its field boss (one name) on odd ones, and the upcoming cards are the rounds after the page's now.
// So the page is pinned to 10:00 KST on the next even date, and its own schedule request asks for that date. That date
// is always ahead of the server's answer, so the client counts the server's copy as old and asks again on mount; the
// cards come from that answer. Not today: the server renders the real date and hour, which the browser cannot move.
// Returns the pinned date and a promise of that date's answer: cut only once it is in (before it, the cards may still
// be the server's), and cut every node, not only those the server HTML holds (that copy follows the real clock).
export async function pinScheduleDay(page) {
  return pinTo(page, nextDate((d) => d.getUTCDate() % 2 === 0), "10:00");
}

// The whole week's shape fixed, not only the date's parity (PM 총괄 12-01, after schedule-head-first-paint went red on a
// Tuesday): a Thursday, so the day is never the week's last (Wednesday → Tuesday: '내일 일정 보기' always has a
// tomorrow), on a day of the month that is even and not a multiple of 3 (2, 8, 14, 20, 26: the mock's chaos gates, and
// 메데이아's card pack, never its gold-day reward). Any real date and weekday the run happens on gives the same board.
// The page is pinned to `hhmm` KST on that date and its schedule request asks for that date (see pinScheduleDay).
export async function pinScheduleShape(page, hhmm) {
  return pinTo(page, nextDate((d) => d.getUTCDay() === 4 && d.getUTCDate() % 6 === 2), hhmm);
}

// The short board: an odd date (the mock's field boss, one name, instead of the chaos gates' 13 places), pinned to `hhmm`
// KST on it. The a7 sweep went red on such a night, when the official list was short enough for what is under it to
// come into view (#2492).
export async function pinScheduleOddDay(page, hhmm) {
  return pinTo(page, nextDate((d) => d.getUTCDate() % 2 === 1), hhmm);
}

/** The first KST date after today that `fits` (a Date at that KST day's midnight, read with getUTC*). */
function nextDate(fits) {
  const day = 86_400_000;
  let at = Date.now() + 9 * 3_600_000 + day;
  // A Thursday on a 6k+2 day comes within a few months; the bound only guards a wrong `fits`.
  for (let i = 0; i < 400 && !fits(new Date(at)); i++) at += day;
  if (!fits(new Date(at))) throw new Error("no schedule date fits within 400 days");
  return new Date(at).toISOString().slice(0, 10);
}

async function pinTo(page, date, hhmm) {
  await page.clock.setFixedTime(Date.parse(`${date}T${hhmm}:00+09:00`));
  await page.route(
    (url) => url.pathname === "/api/home/schedule" && !url.searchParams.has("date"),
    (route) => {
      const url = route.request().url();
      return route.continue({ url: `${url}${url.includes("?") ? "&" : "?"}date=${date}` });
    },
  );
  const answered = page.waitForResponse((r) => r.url().includes("/api/home/schedule") && r.url().includes(`date=${date}`));
  // Marked as handled: if the navigation throws first, the test fails on that, not on an unobserved rejection of this
  // wait (codex P3 on #2049). Awaiting `answered` still rejects as before.
  answered.catch(() => {});
  return { date, answered };
}
