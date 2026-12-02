// 회귀(보안 10-24 RESOURCE-EXHAUSTION, 값 12-02): 웹의 POST 본문은 api와 같은 64KB까지. 넘으면 413 REQUEST_TOO_LARGE(크기 ·
// 내용은 답에 없음), api는 불리지 않는다. 딱 64KB는 이 문턱을 넘는다(그 뒤 판단은 api).
import { test, expect } from "../support/fixtures.mjs";

const MOCK = `http://127.0.0.1:${process.env.E2E_MOCK_PORT ?? 3201}`;
const CAP = 65_536;
const sameSite = { "content-type": "application/json", "sec-fetch-site": "same-origin" };
const calls = async (request) => (await (await request.get(`${MOCK}/__counts`)).json()).combatPower ?? 0;
/** A JSON body of exactly n bytes. */
const bodyOf = (n) => JSON.stringify("x".repeat(n - 2));

test("시뮬레이터 요청 본문이 64KB를 넘으면 413, api는 불리지 않고, 딱 64KB는 문턱을 넘는다 @regression", async ({ request }) => {
  const before = await calls(request);
  const over = await request.post("/api/combat-power/simulate", { headers: sameSite, data: bodyOf(CAP + 4096) });
  expect(over.status()).toBe(413);
  const answer = await over.json();
  expect(answer).toEqual({ ok: false, error: { code: "REQUEST_TOO_LARGE", status: 413 } });
  expect(await calls(request), "api 호출").toBe(before);

  // Exactly the cap: past this gate (whatever the api then says about a body that is not a simulation).
  const atCap = await request.post("/api/combat-power/simulate", { headers: sameSite, data: bodyOf(CAP) });
  expect(atCap.status()).not.toBe(413);
});
