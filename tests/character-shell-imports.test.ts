import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// The character page shell (character-view, the tab bar's analysis menu) is evaluated on every tab. It reads server
// flags as contexts; importing them from the panels that use them would load those panels' code (receipt, card
// records, the gem ranking tool, the item-tooltip drawer) on tabs that never draw them.
const source = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const imports = (path: string) => [...source(path).matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]);

test("the character page shell takes its flag contexts from the small flag modules", () => {
  const view = imports("components/character/character-view.tsx");
  for (const heavy of ["./receipt-panel", "./card-collection-panel", "./analysis-menu", "@/components/tools/gem-processing-ranking"])
    assert.ok(!view.includes(heavy), `character-view imports ${heavy}`);
  assert.ok(view.includes("./flags"));
  assert.ok(view.includes("@/components/tools/gem-ranking-flag"));
});

test("the analysis menu does not load the item-tooltip drawer for chromeBottom", () => {
  const menu = imports("components/character/analysis-menu.tsx");
  assert.ok(!menu.includes("@/components/ui/item-tooltip"), "analysis-menu imports ui/item-tooltip");
  assert.ok(menu.includes("@/components/ui/chrome-bottom"));
});

test("each flag context is defined once and re-exported where it used to live", () => {
  const cases: [string, string, string][] = [
    ["components/character/receipt-panel.tsx", "ReceiptEnabled", "./flags"],
    ["components/character/card-collection-panel.tsx", "CardsPaused", "./flags"],
    ["components/character/analysis-menu.tsx", "CritSpeedEnabled", "./flags"],
    ["components/tools/gem-processing-ranking.tsx", "GemRankingEnabled", "./gem-ranking-flag"],
  ];
  for (const [path, name, from] of cases) {
    const text = source(path);
    assert.ok(!text.includes(`const ${name} = createContext`), `${path} defines its own ${name}`);
    const imported = [...text.matchAll(/import \{([^}]*)\} from "([^"]+)"/g)].some((m) => m[2] === from && m[1].split(",").map((s) => s.trim()).includes(name));
    assert.ok(imported, `${path} imports ${name} from ${from}`);
    assert.ok(text.includes(`export { ${name} };`), `${path} re-exports ${name}`);
  }
});
