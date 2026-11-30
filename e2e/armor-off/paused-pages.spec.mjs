// 2부 page switches off (REFINING_TOOL=off, ACCESSORY_BOARD=off on this server; notice 13608, PM 총괄 12-01): the page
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

test("스위치를 끄면 두 도구의 웹 경로 6개가 모두 404이고 백엔드에는 한 번도 묻지 않는다 @regression", async ({ page, request }) => {
  const before = await asked(request);
  // What an open tab from before the switch would still ask. The switch is checked first, before any input check.
  const calls = [
    request.get("/api/markets/auctions/accessories"),
    request.get("/api/markets/auctions/accessories/listings"),
    request.get("/api/markets/auctions/accessories/history"),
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
  expect(await asked(request)).toEqual(before);
});
