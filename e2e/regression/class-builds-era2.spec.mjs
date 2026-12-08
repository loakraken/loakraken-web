// 회귀(2부 대비, 직업 빌드): api가 응답에 그 응답의 전투 특성 목록(combatStats, 2부는 치명·특화·신속)을 주면, 옛 링크의
// 없어진 특성 고정(제압 등)은 주소와 요청에서 빼고 다시 세며, 고정 막대가 한 줄로 그 까닭을 말한다(빈 0명으로 두지 않음).
// 동률 안내는 그 목록의 특성만 말한다. 목록이 없는 지금(1부) 응답은 그대로다. 목: 이부블레이드 = 2부 데이터의 블레이드.
import { test, expect, gotoReady, expectNoHorizontalOverflow } from "../support/fixtures.mjs";

const ERA2 = `/stats/classes/${encodeURIComponent("이부블레이드")}`;
const BLADE = `/stats/classes/${encodeURIComponent("블레이드")}`;
const section = (page, title) => page.getByRole("region", { name: title, exact: true });
const bar = (page) => page.getByRole("group", { name: "고정한 세팅" });
const asked = (page) => {
  const urls = [];
  page.on("request", (r) => /\/api\/stats\/classes\/[^/]+\/builds\?/.test(r.url()) && urls.push(new URL(r.url())));
  return urls;
};

for (const width of [360, 1280])
  test(`${width}: 2부 응답이면 없어진 특성 고정은 빼고 다시 세며 그 까닭을 말한다 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const urls = asked(page);
    const link = `${ERA2}?fixEngraving=${encodeURIComponent("원한")}&fixTopStat=${encodeURIComponent("제압")}`;
    // The first HTML already counts without it and says so: no 제압 chip with empty sections that fill in later (A7).
    const html = await (await page.request.get(link)).text();
    expect(html).toContain("게임 업데이트로 없어진 제압 고정은 뺐어요");
    expect(html).toContain("원한 고정 풀기");
    expect(html).not.toContain("주력 제압 고정 풀기");
    // Counted, not the empty sample: the sections' tie note is there, the no-sample line is not.
    expect(html).toContain("치명→특화→신속 순으로 골랐어요");
    expect(html).not.toContain("아직 이 직업의 표본이 없어요");
    await gotoReady(page, link);
    await expect(page).not.toHaveURL(/fixTopStat=/);
    await expect(page).toHaveURL(/fixEngraving=/);
    await expect(bar(page)).toContainText("게임 업데이트로 없어진 제압 고정은 뺐어요");
    // Read out too: it comes after the answer, and the bar is not a live region.
    await expect(page.getByRole("status").filter({ hasText: "게임 업데이트로 없어진 제압 고정은 뺐어요" })).toHaveCount(1);
    await expect(bar(page).getByRole("button", { name: "원한 고정 풀기" })).toBeVisible();
    // The browser never asks with it (the server did the asking again).
    expect(urls.filter((url) => url.searchParams.has("fixTopStat"))).toEqual([]);
    const tops = section(page, "주력 전투 특성");
    await expect(tops).toContainText("치명→특화→신속 순으로 골랐어요");
    await expect(tops).not.toContainText("제압");
    await expectNoHorizontalOverflow(page);

    // Changing the fixes takes the line away.
    await bar(page).getByRole("button", { name: "모두 풀기" }).click();
    await expect(bar(page)).toContainText("세팅을 누르면");
    await expect(bar(page)).not.toContainText("게임 업데이트로");
  });

test("2부 응답에서 없어진 특성만 고정했으면 고정 없이 다시 세고 막대가 까닭을 말한다 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 900 });
  await gotoReady(page, `${ERA2}?fixBracelet=${encodeURIComponent("숙련")}&fixBracelet=${encodeURIComponent("특화")}`);
  await expect(page).not.toHaveURL(/fixBracelet=%EC%88%99%EB%A0%A8/);
  await expect(page).toHaveURL(/fixBracelet=%ED%8A%B9%ED%99%94/);
  await expect(bar(page)).toContainText("게임 업데이트로 없어진 숙련 고정은 뺐어요");
  await gotoReady(page, `${ERA2}?fixTopStat=${encodeURIComponent("인내")}`);
  await expect(page).not.toHaveURL(/fix[A-Z]/);
  await expect(bar(page)).toContainText("게임 업데이트로 없어진 인내 고정은 뺐어요");
  await expect(section(page, "주력 전투 특성")).toBeVisible();
});

test("목록이 없는 지금(1부) 응답은 그대로: 제압 고정은 남고 동률 안내는 여섯 특성 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await gotoReady(page, `${BLADE}?fixTopStat=${encodeURIComponent("제압")}`);
  await expect(bar(page).getByRole("button", { name: "주력 제압 고정 풀기" })).toBeVisible();
  await expect(page).toHaveURL(/fixTopStat=/);
  await expect(bar(page)).not.toContainText("게임 업데이트로");
  await expect(section(page, "주력 전투 특성")).toContainText("치명→특화→신속→제압→인내→숙련 순으로 골랐어요");
});

// The page wrote two fixes of one kind as one key twice, and the first HTML read only keys that came once: a shared link
// lost both, while the address still named them.
test("링크의 같은 종류 고정 둘(각인 둘·팔찌 둘)은 첫 화면부터 모두 남는다 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const kept = ["원한 고정 풀기", "아드레날린 고정 풀기", "팔찌 특화 고정 풀기"];
  await gotoReady(page, `${BLADE}?fixEngraving=${encodeURIComponent("원한")}&fixEngraving=${encodeURIComponent("아드레날린")}&fixBracelet=${encodeURIComponent("특화")}`);
  for (const name of kept) await expect(bar(page).getByRole("button", { name })).toBeVisible();
  await gotoReady(page, `${BLADE}?fixBracelet=${encodeURIComponent("치명")}&fixBracelet=${encodeURIComponent("특화")}`);
  for (const name of ["팔찌 치명 고정 풀기", "팔찌 특화 고정 풀기"]) await expect(bar(page).getByRole("button", { name })).toBeVisible();
});
