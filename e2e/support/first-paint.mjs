// First-paint helpers shared by the specs: the first HTML can arrive cut anywhere (a split stream),
// and every box on the first screen must already have its final size and place from its start tag.
import { test } from "@playwright/test";

/**
 * Cut after every start tag and every text node inside `root` (first screen, nodes the server HTML holds),
 * append the rest back in page order, and report what moved. `rootSelector` is "selector|text it contains"
 * (or null for the page); `countIn` limits what counts to the root's parts matching that selector.
 * `skipped` lists the first-screen nodes left out as not in the server HTML (drawn by the client alone), so a
 * spec can say which those are and fail when another one is left out (#1566).
 */
export const cutEverywhere = (page, rootSelector, countIn = null, { serverHtml = true } = {}) =>
  page.evaluate(async ([rootSelector, countIn, serverHtml]) => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const box = (r) => `${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)}`;
    const label = (n) => {
      if (!n) return "::pseudo";
      if (n.nodeType === 3) return `#text '${n.textContent.trim().slice(0, 12)}'`;
      if (n.nodeType !== 1) return n.nodeName;
      // An icon button has no text: its aria-label (or title) names it, so a CI hit says which one (11-30: two
      // "button ''" at 320 /tools/combat-power that a local run never drew).
      const named = (n.textContent || "").trim() || n.getAttribute("aria-label") || n.getAttribute("title") || "";
      return `${n.tagName.toLowerCase()} '${named.slice(0, 14)}'`;
    };
    // The cuts run on a copy of the page, never on the nodes React holds: React may commit during the probe
    // (a late hydration, a query answer, a clock tick), and on moved nodes that broke ('removeChild … not a
    // child', React #418 hydration mismatch — CI flakes of the market and loading sweeps). First wait until
    // React has claimed <body> (its first hydration pass is done), then put a deep copy of <body> in its place;
    // React's later updates land on the untouched original, which comes back when the probe ends.
    const claimed = () => Object.keys(document.body).some((key) => key.startsWith("__reactFiber$"));
    // At most 5 s, well under the 8 s the loading-screen mock ('로딩긴') answers in: a page that never hydrates
    // fails as "page not hydrated" while the screen it was meant to cut is still there (codex #1622 P3).
    for (let tries = 0; !claimed() && tries < 100; tries++) await new Promise((resolve) => setTimeout(resolve, 50));
    if (!claimed()) return { probed: 0, value: 0, moved: ["page not hydrated"] };
    const live = document.body;
    const copy = live.cloneNode(true);
    document.documentElement.replaceChild(copy, live);
    try {
      // Each picture decodes or gives up after 2 s: a lazy picture below the screen never decodes and must
      // not hold the probe (codex #1622 P2).
      const settle = (img) =>
        Promise.race([img.decode().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 2000))]);
      await Promise.all([...copy.querySelectorAll("img")].map(settle));
      await frame();
      return await probe();
    } finally {
      document.documentElement.replaceChild(live, document.body);
    }

    async function probe() {
    const root = rootSelector
      ? [...document.querySelectorAll(rootSelector.split("|")[0])].find((el) => el.textContent.includes(rootSelector.split("|")[1]))
      : document.body;
    if (!root) return { probed: 0, value: 0, moved: ["root not found"] };
    // Counting only parts that are not there would pass on nothing: say so instead.
    if (countIn && !root.querySelector(countIn)) return { probed: 0, value: 0, moved: [`countIn not found: ${countIn}`] };
    // A list below the first screen (phones) is brought into view: only what is on screen can move.
    if (root !== document.body) {
      root.scrollIntoView({ block: "start" });
      await frame();
    }
    // Only what the first HTML holds can arrive in parts: a node drawn by the client alone (the hero's Ctrl K,
    // put in after the page wakes) comes whole, after the rest. So the cut points are the server HTML's nodes.
    const sign = (n) =>
      n.nodeType === 3
        ? `#text|${n.parentElement?.tagName}|${n.parentElement?.getAttribute("class") ?? ""}|${n.textContent.trim()}`
        : `${n.tagName}|${n.getAttribute("class") ?? ""}|${(n.textContent || "").trim().slice(0, 60)}`;
    // serverHtml false: every node counts (a screen that is gone by the time its address answers again,
    // such as a loading screen, cannot be compared with a second fetch of the page).
    const server = new DOMParser().parseFromString(serverHtml ? await (await fetch(location.href)).text() : "", "text/html");
    const known = new Set();
    // An element is known by its tag, class and text. Its text also holds what the client adds or changes inside it
    // (the search form around the client's Ctrl K; the schedule card's round texts, which follow the clock), so an
    // element whose start tag and whose ancestors (tag, class, id up to the body) are found once in the server HTML
    // and once in the page is the same element whatever its text: its start tag is a cut point too (#1566). Tag and
    // class alone were not enough (#2374 review): /market's loading list and the rows' list share them and their
    // place; their attributes differ (the loading list is aria-busy, the settled rows' list is not). The start tag
    // leaves out style and data-* attributes: those are the state a client sets after waking (the hero search's
    // border sets data-active, data-paused and its style), not what the element is.
    const own = (el) => `${el.tagName}|${el.getAttribute("class") ?? ""}|${el.id}`;
    const shape = (el) => {
      const kept = [...el.attributes].filter((a) => a.name !== "style" && !a.name.startsWith("data-"));
      const tag = [el.tagName, ...kept.map((a) => `${a.name}=${a.value}`).sort()].join(" ");
      const chain = [];
      for (let up = el.parentElement; up && up !== el.ownerDocument.body; up = up.parentElement) chain.push(own(up));
      return `${tag} < ${chain.join(" < ")}`;
    };
    const count = (doc) => {
      const seen = new Map();
      for (const el of doc.body.querySelectorAll("*")) seen.set(shape(el), (seen.get(shape(el)) ?? 0) + 1);
      return seen;
    };
    const serverShapes = count(server);
    const liveShapes = count(document);
    const inServer = (n) =>
      known.has(sign(n)) || (n.nodeType === 1 && serverShapes.get(shape(n)) === 1 && liveShapes.get(shape(n)) === 1);
    const serverWalker = server.createTreeWalker(server.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    for (let n = serverWalker.nextNode(); n; n = serverWalker.nextNode()) known.add(sign(n));
    const nodes = [];
    const skipped = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.nodeType === 3 && !n.textContent.trim()) continue;
      const el = n.nodeType === 1 ? n : n.parentElement;
      if (!el || el.closest("svg,script,style,canvas")) continue;
      const r = el.getBoundingClientRect();
      if (r.top > innerHeight || r.bottom < 0 || r.width === 0) continue;
      if (serverHtml && !inServer(n)) {
        skipped.push(label(n));
        continue;
      }
      nodes.push(n);
    }
    // Blocks drawn in another order than the HTML's (#1772; crit-speed 11-19, 0.503 at 360): when a flex or grid
    // parent reorders its children, an earlier child can be on screen while a later one, drawn above it, has not
    // arrived yet; then it pushes the earlier one down. The cut that shows it ends an earlier child, and that
    // child may sit below the finished screen, so the on-screen rule above never picks it: add those cuts here.
    // Reordered (PM-프론트 #1794 P3): a child's CSS order; flex row-/column-reverse or wrap-reverse; a grid child
    // placed on an explicit row (grid-row, grid-area) or a dense grid, where a later child can take an earlier cell.
    // PM-프론트 #1819 P3s: an end-only row (grid-row: span 1 / 3) places a child too; a line or area name that only
    // begins with "span" is a placement, the span keyword is a word of its own; a column-flow grid puts a later child
    // in the next column, where it can grow a row the earlier one shares.
    const placed = (line) => line !== "auto" && !/^span(\s|$)/.test(line);
    const reorders = (parent, kids) => {
      const style = getComputedStyle(parent);
      // Bare text is an item with no style of its own (no order, no placement): only elements can reorder.
      kids = kids.filter((kid) => kid.nodeType === 1);
      if (kids.some((kid) => getComputedStyle(kid).order !== "0")) return true;
      if (/flex/.test(style.display)) return /reverse/.test(style.flexDirection) || style.flexWrap === "wrap-reverse";
      return (
        style.gridAutoFlow.includes("dense") ||
        style.gridAutoFlow.includes("column") ||
        kids.some((kid) => {
          const own = getComputedStyle(kid);
          return placed(own.gridRowStart) || placed(own.gridRowEnd);
        })
      );
    };
    // A display: contents child has no box: its children are the parent's items (PM-프론트 #1819 P3).
    // Bare text among them is an anonymous item too, inside a wrapper or not (PM-프론트 #1831 P3): the child nodes, not
    // only the elements.
    const items = (parent) =>
      [...parent.childNodes].flatMap((kid) => {
        if (kid.nodeType === 3) return kid.textContent.trim() ? [kid] : [];
        if (kid.nodeType !== 1) return [];
        return getComputedStyle(kid).display === "contents" ? items(kid) : [kid];
      });
    const cuttable = (n) => {
      if (n.nodeType === 3 && !n.textContent.trim()) return false;
      if (serverHtml && !inServer(n)) return false;
      const el = n.nodeType === 1 ? n : n.parentElement;
      return !!el && !el.closest("svg,script,style,canvas");
    };
    const lastCuttable = (el) => {
      let last = cuttable(el) ? el : null;
      const inner = document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
      for (let n = inner.nextNode(); n; n = inner.nextNode()) if (cuttable(n)) last = n;
      return last;
    };
    const chosen = new Set(nodes);
    const onScreen = nodes.length;
    for (const parent of [root, ...root.querySelectorAll("*")]) {
      const kids = items(parent);
      if (kids.length < 2 || !/flex|grid/.test(getComputedStyle(parent).display)) continue;
      if (!reorders(parent, kids)) continue;
      for (const kid of kids.slice(0, -1)) {
        const n = lastCuttable(kid);
        if (n && !chosen.has(n)) {
          chosen.add(n);
          nodes.push(n);
        }
      }
    }
    // How many cuts the reorder rule added and how long the cuts took: a slow-down shows in the log (#1794 P3).
    const added = nodes.length - onScreen;
    const started = performance.now();
    let value = 0;
    const moved = [];
    for (const n of nodes) {
      if (!n.isConnected) continue;
      const kids = n.nodeType === 1 ? [...n.childNodes] : [];
      const after = [];
      for (let node = n; node && node !== document.body; node = node.parentNode) {
        const siblings = [];
        for (let next = node.nextSibling; next; next = next.nextSibling) siblings.push(next);
        after.push([node.parentNode, siblings]);
      }
      for (const kid of kids) kid.remove();
      for (const [, siblings] of after) for (const s of siblings) s.remove();
      await frame();
      const entries = [];
      const observer = new PerformanceObserver((list) => entries.push(...list.getEntries()));
      observer.observe({ type: "layout-shift" });
      if (n.nodeType === 1) n.append(...kids);
      await frame();
      for (const [parent, siblings] of after) parent.append(...siblings);
      await frame();
      await frame();
      entries.push(...observer.takeRecords());
      observer.disconnect();
      // With a root other than the page, only what moved inside it counts: a clock elsewhere on the page
      // ('마지막 갱신 10초 전' ticking to 11초) is not a cut's doing.
      const inRoot = (source) => {
        // countIn: only what moved inside these parts of the root counts (a hero's head, not the list it holds).
        if (countIn) {
          const el = source.node && (source.node.nodeType === 1 ? source.node : source.node.parentElement);
          return !!el && root.contains(el) && !!el.closest(countIn);
        }
        if (root === document.body) return true;
        if (source.node) return root.contains(source.node);
        const r = root.getBoundingClientRect();
        const c = source.currentRect;
        return c.x >= r.left - 8 && c.right <= r.right + 8 && c.y >= r.top - 8 && c.bottom <= r.bottom + 8;
      };
      const v = entries.filter((entry) => entry.sources.some(inRoot)).reduce((sum, entry) => sum + entry.value, 0);
      if (v > 0) {
        value += v;
        moved.push(
          `${label(n)} 뒤 → ` +
            [...new Set(entries.flatMap((e) => e.sources.map((s) => `${label(s.node)} ${box(s.previousRect)}→${box(s.currentRect)}`)))].slice(0, 3).join(" | "),
        );
      }
    }
    return { probed: nodes.length, added, ms: Math.round(performance.now() - started), value: +value.toFixed(7), moved, skipped };
    }
  }, [rootSelector, countIn, serverHtml]).then((cut) => {
    // A probe that added cuts for a reordered block: its count and time on the test itself (an annotation, in the
    // report) and one line in the output named by the test, since parallel workers interleave the lines.
    if (cut.added > 0) {
      const what = `${rootSelector ?? "page"}: ${cut.probed} cuts (+${cut.added} reordered) in ${cut.ms} ms`;
      let title = "";
      try {
        const info = test.info();
        info.annotations.push({ type: "cut-everywhere", description: what });
        title = `${info.titlePath.slice(1).join(" › ")} · `;
      } catch {
        // Called outside a test: the line alone.
      }
      console.log(`cutEverywhere ${title}${what}`);
    }
    return cut;
  });
