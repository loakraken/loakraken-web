// Synthetic backend for e2e: home (split from tests/mock-backend.mjs, web mock split 12-01).
import { NEXT } from "./next.mjs";

/** Segment 'home' of the mock's handler (moved as is from tests/mock-backend.mjs). */
export async function home({ url, send }) {
  if (url.pathname === "/api/v1/home/schedule") {
    // Week Wednesday → Tuesday around the requested KST date, times today+.
    const kst = (t) => new Date(t + 9 * 3_600_000).toISOString().slice(0, 10);
    const date = url.searchParams.get("date") || kst(Date.now());
    const base = Date.parse(`${date}T00:00:00+09:00`);
    const wd = new Date(`${date}T00:00:00Z`).getUTCDay();
    const from = kst(base - ((wd + 4) % 7) * 86_400_000);
    const to = kst(Date.parse(`${from}T00:00:00+09:00`) + 6 * 86_400_000);
    const at = (h, m = 0) => new Date(base + (h * 60 + m) * 60_000).toISOString().replace(".000Z", "+00:00");
    const times = (...hours) => hours.map((h) => at(h));
    // Real calendar minutes (backend 2026-10-09): chaos gates at :50, others mixed.
    const timesAt = (minute, ...hours) => hours.map((h) => at(h, minute));
    // nextAt = the next day's first round, at any real hour (#1816). The web reads nextAt only once a section has no
    // round left today ('오늘 일정 종료 · 내일 09:00'); a spec that pins the page past the day's last round must get
    // tomorrow's time, as the backend would answer at that hour, not the next round after the mock's own clock (which
    // the page has already passed). A section with rounds still ahead uses its startTimes, not nextAt.
    const next = (list) => (list.length ? new Date(Date.parse(list[0]) + 86_400_000).toISOString().replace(".000Z", "+00:00") : null);
    const cdn = "https://cdn-lostark.game.onstove.com/efui_iconatlas";
    // Rewards (backend #118): ItemLevel groups in official order; timed = tied to that day's rounds.
    const rw = (name, grade, timed = false) => ({ name, icon: null, grade, timed });
    const timed = (name, icon, minItemLevel, list, rewardGroups = []) => ({ name, icon, minItemLevel, startTimes: list, rewardGroups, nextAt: next(list) });
    const island = (...first) => [{ minItemLevel: null, rewards: [...first, rw("실링", "일반"), rw("섬의 마음", "전설"), rw("모험의 서 페이지", "영웅"), rw("대양의 주화 상자", "희귀")] }];
    const islandTimes = times(9, 11, 13, 19, 21, 23);
    const day = Number(date.slice(8, 10));
    const goldToday = day % 3 === 0;
    const days = Array.from({ length: 7 }, (_, i) => kst(Date.parse(`${from}T00:00:00+09:00`) + i * 86_400_000));
    return send({
      code: "HOME_SCHEDULE_SUCCESS",
      message: "성공",
      data: {
        ruleVersion: "home-schedule-v1", date, timezone: "Asia/Seoul", fetchedAt: new Date().toISOString(), coveredFrom: from, coveredTo: to,
        // api #645: the week's marks, by the same rule as the day lists below (chaos gates on even dates, field bosses on
        // odd), so the strip needs no per-day request.
        weekKinds: days.map((d) => ({ date: d, chaosGate: Number(d.slice(8, 10)) % 2 === 0, fieldBoss: Number(d.slice(8, 10)) % 2 === 1 })),
        adventureIslands: [
          { ...timed("메데이아", `${cdn}/island_icon/island_icon_147.png`, 250, islandTimes, island(goldToday ? rw("골드", "일반", true) : rw("전설 ~ 고급 카드 팩 III", "전설", true))), rewardKinds: goldToday ? ["GOLD"] : ["CARD_PACK"] },
          { ...timed("라일라이 아일랜드", `${cdn}/island_icon/island_icon_43.png`, 635, islandTimes, island(rw("해적 주화", "일반", true))), rewardKinds: ["PIRATE_COIN"] },
          { ...timed("볼라르 섬", `${cdn}/island_icon/island_icon_53.png`, 1100, islandTimes), rewardKinds: ["SILLING"] },
        ],
        // Like the official week: every entry of the category is listed every day, with no rounds
        // (startTimes []) on the days it is not open — field bosses on odd dates, chaos gates on even.
        fieldBosses: [timed("세베크 아툰", null, 1460, day % 2 ? times(11, 13, 15, 17, 19, 21, 23) : [], [{ minItemLevel: null, rewards: [rw("영웅 카드 팩", "영웅"), rw("실링", "일반")] }])],
        // The official calendar lists one chaos gate per place (13, same rounds and rewards).
        chaosGates: ["일렁이는 악마군단", ...Array.from({ length: 12 }, (_, i) => `합성 지역 ${i + 2}`)].map((place) => timed(place, null, 1580, day % 2 ? [] : timesAt(50, 10, 12, 14, 16, 18, 20, 22, 23), [
          // The real calendar (11-02): ten level groups in the official (rising) order,
          // each with 골드 and 귀속 골드 (grade 일반, no amount) among its rewards.
          ...[1580, 1610, 1630, 1640, 1680, 1700, 1720, 1730, 1750, 1770].map((minItemLevel, i) => ({
            minItemLevel,
            rewards: [
              rw(["운명의 파편 주머니(소)", "운명의 파편 주머니(중)", "운명의 파편 주머니(대)"][Math.min(2, Math.floor(i / 4))], ["희귀", "영웅", "전설"][Math.min(2, Math.floor(i / 4))]),
              rw(`${Math.min(10, i + 1)}레벨 겁화의 보석`, "희귀"),
              rw("골드", "일반"),
              rw("귀속 골드", "일반"),
              rw("카드 경험치 카드", "일반"),
            ],
          })),
        ])),
        others: [
          { category: "항해", ...timed("항해 협동 : 베른", null, 1, timesAt(30, 20, 22)) },
          // A long route name as the official schedule writes it (QA live 11-28: cut at 320).
          { category: "로웬", ...timed("[습격]프라이겔리-[점령]-[습격]리베르탄", "https://cdn-lostark.game.onstove.com/efui_iconatlas/use/use_12_105.png", 1, timesAt(20, 21)) },
        ],
        goldIslandDays: days.filter((d) => Number(d.slice(8, 10)) % 3 === 0).map((d) => ({ date: d, islands: ["메데이아"] })),
        weekly: days.map((d) => ({ date: d, islands: [{ name: "메데이아", rewardKinds: Number(d.slice(8, 10)) % 3 === 0 ? ["GOLD"] : ["CARD_PACK"] }] })),
      },
    });
  }
  if (url.pathname === "/api/v1/home/news") {
    const kstDay = (offset) => {
      const t = Date.now() + offset * 86_400_000;
      return new Date(t + 9 * 3_600_000).toISOString().slice(0, 10);
    };
    const iso = (offset) => new Date(Date.now() + offset * 86_400_000).toISOString();
    const [m, d] = kstDay(0).slice(5).split("-").map(Number);
    const [m2, d2] = kstDay(1).slice(5).split("-").map(Number);
    return send({
      code: "HOME_NEWS_SUCCESS",
      message: "성공",
      data: {
        fetchedAt: new Date().toISOString(),
        notices: [
          { title: `${m}월 ${d}일 임시 점검 안내`, category: "MAINTENANCE", publishedAt: iso(-0.1), url: "https://lostark.game.onstove.com/News/Notice/Views/1", maintenanceDate: kstDay(0), maintenanceDateText: `${m}월 ${d}일` },
          { title: "클라이언트 패치 안내", category: "NOTICE", publishedAt: iso(-0.4), url: "https://lostark.game.onstove.com/News/Notice/Views/2", maintenanceDate: null, maintenanceDateText: null },
          { title: "업데이트 내역 안내", category: "NOTICE", publishedAt: iso(-1), url: "https://lostark.game.onstove.com/News/Notice/Views/3", maintenanceDate: null, maintenanceDateText: null },
          { title: "알려진 이슈를 안내해 드립니다.", category: "NOTICE", publishedAt: iso(-1.2), url: null, maintenanceDate: null, maintenanceDateText: null },
          { title: "신규 패키지 판매 안내", category: "SHOP", publishedAt: iso(-2), url: null, maintenanceDate: null, maintenanceDateText: null },
          // 보상 notices carry a maintenance date too (the api reads any '점검' title): one today beside the real one,
          // one tomorrow alone — a failure message never takes them as a maintenance under way (PM 총괄 12-02).
          { title: `${m}월 ${d}일 임시 점검 보상 안내`, category: "NOTICE", publishedAt: iso(-2.2), url: "https://lostark.game.onstove.com/News/Notice/Views/8", maintenanceDate: kstDay(0), maintenanceDateText: `${m}월 ${d}일` },
          { title: `${m2}월 ${d2}일 점검 연장 보상 안내`, category: "NOTICE", publishedAt: iso(-2.4), url: "https://lostark.game.onstove.com/News/Notice/Views/9", maintenanceDate: kstDay(1), maintenanceDateText: `${m2}월 ${d2}일` },
        ],
        events: [
          { title: "핫타임 이벤트", thumbnail: null, startAt: iso(-5), endAt: iso(2), rewardAt: null, url: null },
          { title: "황금 반월떡 찾기", thumbnail: null, startAt: iso(-15), endAt: iso(13), rewardAt: iso(20), url: null },
          { title: "8주년 기념 PC방 PARTY TIME", thumbnail: "https://cdn-lostark.game.onstove.com/efui_iconatlas/use/use_12_105.png", startAt: iso(-36), endAt: iso(34), rewardAt: null, url: null },
        ],
      },
    });
  }
  // Patch history (backend #126, patch-notice-v1): 45 stored notices, newest
  // first, filtered by category and paged like the backend.
  if (url.pathname === "/api/v1/home/patch-notes") {
    const kinds = ["UPDATE", "BALANCE", "CLIENT_PATCH", "MAINTENANCE_COMPLETE"];
    const titles = { UPDATE: "업데이트 내역 안내", BALANCE: "밸런스 패치 안내", CLIENT_PATCH: "클라이언트 패치 안내", MAINTENANCE_COMPLETE: "로스트아크 정기 점검 완료 안내" };
    const category = url.searchParams.get("category");
    const page = Number(url.searchParams.get("page") ?? 1);
    const size = Number(url.searchParams.get("size") ?? 20);
    if (category && !kinds.includes(category)) return send({ code: "INVALID_REQUEST", message: "invalid" }, 400);
    if (!(page >= 1 && page <= 100 && size >= 1 && size <= 50)) return send({ code: "INVALID_REQUEST", message: "invalid" }, 400);
    const all = Array.from({ length: 45 }, (_, i) => {
      const kind = kinds[i % 4];
      const at = new Date(Date.now() - (i * 2 + 0.3) * 86_400_000);
      const [, mm, dd] = new Date(at.getTime() + 9 * 3_600_000).toISOString().slice(0, 10).split("-").map(Number);
      return { noticeId: 13600 - i, title: `${mm}월 ${dd}일 ${titles[kind]}`, category: kind, publishedAt: at.toISOString(), url: `https://lostark.game.onstove.com/News/Notice/Views/${13600 - i}` };
    }).filter((item) => !category || item.category === category);
    return send({
      code: "HOME_PATCH_NOTES_SUCCESS",
      message: "성공",
      data: {
        ruleVersion: "patch-notice-v1",
        category,
        page,
        size,
        total: all.length,
        oldestPublishedAt: all.at(-1)?.publishedAt ?? null,
        firstObservedAt: new Date(Date.now() - 3 * 86_400_000).toISOString(),
        sourceFetchedAt: new Date().toISOString(),
        items: all.slice((page - 1) * size, page * size),
      },
    });
  }
  return NEXT;
}
