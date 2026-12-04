// 2부 page switches off (REFINING_TOOL=off, ACCESSORY_BOARD=off, GEM_BOARD=off on this server; notice 13608, PM 총괄
// 12-01, GEM_BOARD 12-04 with the api's auction stop #1311): the page
// keeps its title, says in one line why it is not shown, shows none of the tool, and is not indexed or in the sitemap.
// Off means no backend call at all (web #2113 P1): the pages' own web routes answer 404 without asking the api, also for
// a tab opened before the switch.
import { test, expect } from "@playwright/test";

const PAUSED = "2부 업데이트로 바뀐 기능이라 지금은 보여 드리지 않아요.";
const MOCK = `http://127.0.0.1:${process.env.E2E_MOCK_PORT ?? 3201}`;
const BACKEND_PATHS = [
  "/api/v1/markets/auctions/accessories",
  "/api/v1/markets/auctions/accessories/listings",
  "/api/v1/markets/auctions/accessories/history",
  "/api/v1/markets/auctions/gems",
  "/api/v1/markets/auctions/gems/listings",
  "/api/v1/markets/auctions/gems/history",
  "/api/v1/markets/auctions/gems/skills",
  "/api/v1/refining/plans",
  "/api/v1/refining/advanced-plans",
  "/api/v1/refining/special-stone-values",
];
const asked = async (request) => {
  const byPath = (await (await request.get(`${MOCK}/__counts`)).json()).byPath ?? {};
  return Object.fromEntries(BACKEND_PATHS.map((path) => [path, byPath[path] ?? 0]));
};

for (const [path, title] of [
  ["/tools/refining", "재련 기대 비용"],
  ["/market/accessories", "장신구 시세"],
  ["/market/gems", "보석 시세"],
])
  test(`${path}: 스위치를 끄면 제목과 안내 한 줄만, 검색에 안 잡힘`, async ({ page, request }) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    const main = page.getByRole("main");
    await expect(main.locator("p")).toHaveText([PAUSED]);
    await expect(main.locator("input, select, button, table, ul")).toHaveCount(0);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    const sitemap = await (await request.get("/sitemap.xml")).text();
    expect(sitemap).not.toContain(`${path}<`);
  });

// At 320 the paused page takes the legal pages' narrow step (16px sides, a 26px title), and nothing runs off the side.
test("320: 멈춘 화면은 약관 화면과 같은 좁은 화면 여백 · 제목 크기, 가로 넘침 없음", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  const look = () =>
    page.getByRole("main").evaluate((main) => {
      const h1 = main.querySelector("h1");
      const box = main.querySelector("h1").parentElement;
      const style = getComputedStyle(box);
      return {
        sides: `${style.paddingLeft} ${style.paddingRight}`,
        title: getComputedStyle(h1).fontSize,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
  await page.goto("/privacy");
  const legal = await look();
  for (const path of ["/tools/refining", "/market/accessories", "/market/gems"]) {
    await page.goto(path);
    await expect(page.getByRole("main").locator("p")).toHaveText([PAUSED]);
    expect(await look(), path).toEqual({ ...legal, overflow: 0 });
  }
  expect(legal).toMatchObject({ sides: "16px 16px", title: "26px" });
});

test("스위치를 끄면 세 화면의 웹 경로 10개가 모두 404이고 백엔드에는 한 번도 묻지 않는다 @regression", async ({ page, request }) => {
  const before = await asked(request);
  // What an open tab from before the switch would still ask. The switch is checked first, before any input check.
  const calls = [
    request.get("/api/markets/auctions/accessories"),
    request.get("/api/markets/auctions/accessories/listings"),
    request.get("/api/markets/auctions/accessories/history"),
    // GEM_BOARD=off (PM 총괄 12-04): the gem board's four routes, also before any input check.
    request.get("/api/markets/auctions/gems"),
    request.get("/api/markets/auctions/gems/listings"),
    request.get("/api/markets/auctions/gems/history"),
    request.get("/api/markets/auctions/gems/skills"),
    ...["plans", "advanced-plans", "special-stone-values"].map((route) => request.post(`/api/refining/${route}`, { data: {} })),
  ];
  const answers = await Promise.all(calls);
  for (const [i, answer] of answers.entries()) {
    expect(answer.status(), `route ${i}`).toBe(404);
    expect((await answer.json()).error.code, `route ${i}`).toBe("NOT_FOUND");
  }
  // The pages themselves ask nothing either.
  await page.goto("/tools/refining");
  await page.goto("/market/accessories");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("장신구 시세");
  await page.goto("/market/gems");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("보석 시세");
  expect(await asked(request)).toEqual(before);
});
