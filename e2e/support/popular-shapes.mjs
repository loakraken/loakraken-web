// The home's server remembers each popular list's last shape (lib/home/popular-shape-memory.ts, #2593): process-wide in
// the web server, shared by every spec. home-late-lists teaches it short shapes and sets it back after each test, but a
// run cut short (a crashed worker, a reset that failed) could leave a 4 or a 0 there. So every spec that counts on a
// full list's grey rows starts by letting the server render the home once with the mock's own lists (10 rows each): the
// memory then holds a full list again, whatever ran before. Planned failures and sizes are cleared first.
// The two names are the mock's 10th rows (tests/mock/character.mjs): both lists came in that first HTML.
const TENTH = ["인기M", "인기길드10"];

export async function rememberFullLists(playwright, baseURL, mock) {
  const api = await playwright.request.newContext({ baseURL });
  try {
    await api.delete(`${mock}/__fail`);
    await api.delete(`${mock}/__rows`);
    let missing = TENTH;
    for (let i = 0; i < 3 && missing.length; i++) {
      const html = await (await api.get("/")).text();
      missing = TENTH.filter((name) => !html.includes(name));
    }
    if (missing.length) throw new Error(`홈 첫 HTML에 인기 목록 10줄이 없음: ${missing.join(", ")}`);
  } finally {
    await api.dispose();
  }
}
