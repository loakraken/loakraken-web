// The site font's line metrics, read from its own font file, and the fallback overrides that follow from them (#2545).
// A canvas measures a face's ascent and descent in whole pixels, so 95.215% / 24.121% came out as 95 / 24 and the
// fallback faces drew a 1px different glyph box at some sizes (10px, 30px, ...). The file holds the exact values.
// Pure: no browser. Used by scripts/font-metrics.mjs and tests/fallback-font-metrics.test.ts.
import { brotliDecompressSync } from "node:zlib";

// WOFF2 known table tags, by index (the format's own list).
const TAGS = [
  "cmap", "head", "hhea", "hmtx", "maxp", "name", "OS/2", "post", "cvt ", "fpgm", "glyf", "loca", "prep", "CFF ",
  "VORG", "EBDT", "EBLC", "gasp", "hdmx", "kern", "LTSH", "PCLT", "VDMX", "vhea", "vmtx", "BASE", "GDEF", "GPOS",
  "GSUB", "EBSC", "JSTF", "MATH", "CBDT", "CBLC", "COLR", "CPAL", "SVG ", "sbix", "acnt", "avar", "bdat", "bloc",
  "bsln", "cvar", "fdsc", "feat", "fmtx", "fvar", "gvar", "hsty", "just", "lcar", "mort", "morx", "opbd", "prop",
  "trak", "Zapf", "Silf", "Glat", "Gloc", "Feat", "Sill",
];

/** The head, hhea and OS/2 tables of a WOFF2 file (those three are never transformed). */
function woff2Tables(buf) {
  if (buf.toString("latin1", 0, 4) !== "wOF2") throw new Error("not a WOFF2 file");
  const numTables = buf.readUInt16BE(12);
  let p = 48;
  const base128 = () => {
    let v = 0;
    for (let i = 0; i < 5; i++) {
      const b = buf[p++];
      v = v * 128 + (b & 0x7f);
      if (!(b & 0x80)) return v;
    }
    throw new Error("bad UIntBase128");
  };
  const dir = [];
  for (let i = 0; i < numTables; i++) {
    const flags = buf[p++];
    let tag = TAGS[flags & 0x3f];
    if ((flags & 0x3f) === 63) {
      tag = buf.toString("latin1", p, p + 4);
      p += 4;
    }
    const version = flags >> 6;
    const length = base128();
    const transformed = tag === "glyf" || tag === "loca" ? version === 0 : version !== 0;
    dir.push({ tag, length: transformed ? base128() : length });
  }
  const data = brotliDecompressSync(buf.subarray(p, p + buf.readUInt32BE(20)));
  const tables = {};
  let offset = 0;
  for (const { tag, length } of dir) {
    tables[tag] = data.subarray(offset, offset + length);
    offset += length;
  }
  return tables;
}

/**
 * The line metrics browsers use for this font: OS/2 typo values when USE_TYPO_METRICS is set, else hhea (the site
 * font has the same 1950 / 494 / 0 in hhea, OS/2 typo and win, so every platform reads the same). Percentages of
 * the font size.
 */
export function siteFontLineMetrics(woff2) {
  const t = woff2Tables(woff2);
  const upm = t.head.readUInt16BE(18);
  const os2 = t["OS/2"];
  const typo = os2 && os2.readUInt16BE(0) >= 4 && os2.readUInt16BE(62) & 0x80;
  const ascender = typo ? os2.readInt16BE(68) : t.hhea.readInt16BE(4);
  const descender = typo ? -os2.readInt16BE(70) : -t.hhea.readInt16BE(6);
  const lineGap = typo ? os2.readInt16BE(72) : t.hhea.readInt16BE(8);
  // Each set as the file holds it: Windows Chromium reads win when USE_TYPO_METRICS is off, others read hhea.
  const sets = {
    hhea: { ascender: t.hhea.readInt16BE(4), descender: -t.hhea.readInt16BE(6), lineGap: t.hhea.readInt16BE(8) },
    typo: os2 && { ascender: os2.readInt16BE(68), descender: -os2.readInt16BE(70), lineGap: os2.readInt16BE(72) },
    win: os2 && { ascender: os2.readUInt16BE(74), descender: os2.readUInt16BE(76), lineGap: 0 },
  };
  return { upm, ascender, descender, lineGap, ascent: (ascender / upm) * 100, descent: (descender / upm) * 100, sets };
}

/** An override (%) a fallback face needs for a site-font metric (%), given the face's size-adjust (%), which scales
 * it too. Four decimals (two let the product drift past a rounding edge at some sizes), no trailing zeros. */
export const overrideFor = (sizeAdjust, metric) => String(+(metric / (sizeAdjust / 100)).toFixed(4));

/** The matched fallback @font-face rules in a stylesheet ("Kraken Fallback Win" / "Linux"), with their numbers. */
export function fallbackFaces(css) {
  const num = (block, prop) => {
    const m = block.match(new RegExp(`${prop}:\\s*([\\d.]+)%`));
    return m ? m[1] : null;
  };
  return [...css.matchAll(/@font-face\s*{([^}]*"Kraken Fallback (?:Win|Linux)"[^}]*)}/g)].map(([, block]) => ({
    family: block.match(/font-family:\s*"([^"]+)"/)[1],
    src: block.match(/src:\s*([^;]+);/)[1].trim(),
    weight: block.match(/font-weight:\s*(\d+)/)?.[1] ?? null,
    sizeAdjust: num(block, "size-adjust"),
    ascentOverride: num(block, "ascent-override"),
    descentOverride: num(block, "descent-override"),
    lineGapOverride: num(block, "line-gap-override"),
  }));
}
