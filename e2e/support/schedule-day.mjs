// One /schedule shape on every run (PM 총괄 11-29, after #2041): the mock's chaos gates (13 places in one card) are on
// even dates and its field boss (one name) on odd ones, and the upcoming cards are the rounds after the page's now.
// So the page is pinned to 10:00 KST on the next even date, and its own schedule request asks for that date. That date
// is always ahead of the server's answer, so the client counts the server's copy as old and asks again on mount; the
// cards come from that answer. Not today: the server renders the real date and hour, which the browser cannot move.
// Returns the pinned date and a promise of that date's answer: cut only once it is in (before it, the cards may still
// be the server's), and cut every node, not only those the server HTML holds (that copy follows the real clock).
export async function pinScheduleDay(page) {
  const day = 86_400_000;
  let at = Date.now() + 9 * 3_600_000 + day;
  while (new Date(at).getUTCDate() % 2) at += day;
  const date = new Date(at).toISOString().slice(0, 10);
  await page.clock.setFixedTime(Date.parse(`${date}T10:00:00+09:00`));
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
