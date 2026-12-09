// Local synthetic backend only. This process never accesses Lost Ark.
import { createServer } from "node:http";
import { counts, failures, plannedRows, release, userKeys } from "./mock/state.mjs";
import { alerts } from "./mock/alerts.mjs";
import { marketsAuction } from "./mock/markets.mjs";
import { refining } from "./mock/refining.mjs";
import { combatPower } from "./mock/combat-power.mjs";
import { specUp } from "./mock/spec-up.mjs";
import { characterRoster, characterRank, characterCards, itemTooltips } from "./mock/character.mjs";
import { home } from "./mock/home.mjs";
import { collectibleStanding, rankingsStats, guildsRankings } from "./mock/rankings-stats.mjs";
import { search } from "./mock/character-search.mjs";
import { NEXT } from "./mock/next.mjs";
// The handler's areas live in tests/mock/*.mjs (split 12-01): each exports its segments, tried here in the order
// they always ran, so a request is answered by the same code as before.
const port = Number(process.env.MOCK_PORT || 4180);
createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${port}`);
  // MOCK_MARKET_DELAY_MS: a slow market backend (server prefetch times out, QA #180).
  if (url.pathname.startsWith("/api/v1/markets") && process.env.MOCK_MARKET_DELAY_MS)
    await new Promise((resolve) => setTimeout(resolve, Number(process.env.MOCK_MARKET_DELAY_MS)));
  const send = (body, status = 200, headers = {}) => {
    // A planned size (POST /__rows) cuts the next good answers' list on this path: 0 rows is the still-counting answer.
    const sized = plannedRows.get(url.pathname);
    if (sized && status === 200 && Array.isArray(body?.data?.items)) {
      sized.times -= 1;
      if (sized.times <= 0) plannedRows.delete(url.pathname);
      body.data.items = body.data.items.slice(0, sized.rows);
      if (sized.rows === 0) body.data.sampleStatus = "COLLECTING";
    }
    res.writeHead(status, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      ...headers,
    });
    res.end(JSON.stringify(body));
  };
  if (url.pathname === "/__counts") return send(counts);
  // Every backend path asked, by path (a switched-off tool must ask none: web #2113, off = 0 calls).
  counts.byPath ??= {};
  counts.byPath[url.pathname] = (counts.byPath[url.pathname] ?? 0) + 1;
  if (url.pathname.startsWith("/api/v1/alerts/")) return alerts(req, url, send);
  // Planned failures (QA, PM-프론트 #236 follow-up): the next N backend requests
  // to a path answer with an error, whether the web server (prefetch) or the
  // browser (through the proxy) makes them. Arm:
  //   POST /__fail {"path": "/api/v1/characters/popular", "status": 502, "times": 2}
  // ("code" optional, Retry-After 30 on 429). DELETE /__fail clears them.
  if (url.pathname === "/__fail") {
    if (req.method === "DELETE") {
      failures.clear();
      return send({ ok: true });
    }
    if (req.method !== "POST") return send({ code: "INVALID_REQUEST", message: "POST or DELETE" }, 405);
    let body = "";
    for await (const chunk of req) body += chunk;
    // A bad plan answers 400; it never takes the mock (and every e2e run) down.
    let plan;
    try {
      plan = JSON.parse(body || "{}");
    } catch {
      return send({ code: "INVALID_REQUEST", message: "JSON body" }, 400);
    }
    if (typeof plan.path !== "string" || !plan.path.startsWith("/"))
      return send({ code: "INVALID_REQUEST", message: "path required" }, 400);
    failures.set(plan.path, { status: Number(plan.status) || 502, times: Number(plan.times) || 1, code: plan.code });
    return send({ ok: true, armed: Object.fromEntries(failures) });
  }
  // Planned list sizes (#2593: the home remembers a popular list's shape from its server render): the next N good
  // answers on a path carry at most `rows` rows (0: the still-counting answer). Arm:
  //   POST /__rows {"path": "/api/v1/characters/popular", "rows": 4, "times": 1}
  // DELETE /__rows clears them.
  if (url.pathname === "/__rows") {
    if (req.method === "DELETE") {
      plannedRows.clear();
      return send({ ok: true });
    }
    if (req.method !== "POST") return send({ code: "INVALID_REQUEST", message: "POST or DELETE" }, 405);
    let body = "";
    for await (const chunk of req) body += chunk;
    let plan;
    try {
      plan = JSON.parse(body || "{}");
    } catch {
      return send({ code: "INVALID_REQUEST", message: "JSON body" }, 400);
    }
    const rows = Number(plan.rows);
    if (typeof plan.path !== "string" || !plan.path.startsWith("/") || !Number.isInteger(rows) || rows < 0)
      return send({ code: "INVALID_REQUEST", message: "path and rows required" }, 400);
    plannedRows.set(plan.path, { rows, times: Number(plan.times) || 1 });
    return send({ ok: true });
  }
  // The user's own API key (BYOK, api #804): the web server forwards it as
  // X-LK-User-Key on the two character reads. GET /__userkeys answers, per
  // "search:<name>" or "siblings:<name>", the last four characters of the key
  // the latest request carried (null without one). Synthetic keys only: a
  // middle part "invalid" answers 401 USER_KEY_INVALID, "limited" 429.
  if (url.pathname === "/__userkeys") return send(userKeys);
  // Held late parts (tests/mock/state.mjs held): POST /__release?key=cards:<name> lets them answer.
  if (url.pathname === "/__release") {
    if (req.method !== "POST") return send({ code: "INVALID_REQUEST", message: "POST" }, 405);
    return send({ ok: true, released: release(url.searchParams.get("key") ?? "") });
  }
  if (url.pathname === "/api/v1/characters/search" || url.pathname === "/api/v1/characters/siblings") {
    const key = req.headers["x-lk-user-key"];
    userKeys[`${url.pathname.split("/").pop()}:${url.searchParams.get("characterName")}`] =
      typeof key === "string" ? key.slice(-4) : null;
    const part = typeof key === "string" ? key.split(".")[1] : "";
    if (part === "invalid") return send({ code: "USER_KEY_INVALID", message: "key refused" }, 401);
    if (part === "limited") return send({ code: "USER_KEY_RATE_LIMITED", message: "key limited" }, 429, { "Retry-After": "5" });
  }
  const planned = failures.get(url.pathname);
  if (planned && planned.times > 0) {
    planned.times -= 1;
    if (planned.times === 0) failures.delete(url.pathname);
    const code = planned.code ?? (planned.status === 429 ? "LOST_ARK_RATE_LIMITED" : planned.status === 503 ? "CHARACTER_CACHE_UNAVAILABLE" : "LOST_ARK_API_ERROR");
    return send({ code, message: "planned failure" }, planned.status, planned.status === 429 ? { "Retry-After": "30" } : {});
  }
  if ((await marketsAuction({ req, res, url, send })) !== NEXT) return;
  if ((await refining({ req, res, url, send })) !== NEXT) return;
  if ((await specUp({ req, res, url, send })) !== NEXT) return;
  if ((await combatPower({ req, res, url, send })) !== NEXT) return;
  if ((await characterRoster({ req, res, url, send })) !== NEXT) return;
  if ((await home({ req, res, url, send })) !== NEXT) return;
  if ((await collectibleStanding({ req, res, url, send })) !== NEXT) return;
  if ((await characterRank({ req, res, url, send })) !== NEXT) return;
  if ((await rankingsStats({ req, res, url, send })) !== NEXT) return;
  if ((await characterCards({ req, res, url, send })) !== NEXT) return;
  if ((await guildsRankings({ req, res, url, send })) !== NEXT) return;
  if ((await itemTooltips({ req, res, url, send })) !== NEXT) return;
  return search({ req, res, url, send });
}).listen(port, "127.0.0.1", () =>
  console.log(`Synthetic backend: http://127.0.0.1:${port}`),
);
