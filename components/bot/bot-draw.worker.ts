// Draws the mascot canvases off the main thread (bot-mascot.tsx). The page keeps the rig (BotAvatarSim, poses,
// pointer and caret aim) and posts each pose; this worker owns each canvas (transferControlToOffscreen), bakes the
// plastic form (warmBotAvatarPlastic, ~130 ms at 4× CPU for the home bot) and draws the frame (drawBotAvatarFrame),
// with bot-avatars' public exports only.
//
// It draws only where the GL renderer is clearly hardware (#2609, bot-gl.ts): on "start" it looks at the renderer
// first, off the main thread, and says so with "ready"; on software GL the page draws the mascots itself.
//
// One shim: the renderer makes one scratch canvas with document.createElement and no guard (its other scratch
// canvases fall back to OffscreenCanvas themselves). A worker has OffscreenCanvas, which takes width and height the
// same way. The library reads `document` only inside its draw functions, so setting it here, after the imports,
// is in time.
import * as lib from "bot-avatars";
import type { BotAvatarDrawConfig, BotAvatarPose } from "bot-avatars";
import { drawConfig, wearOf } from "./bot-draw-config";
import { glRenderer, hardwareGl } from "./bot-gl";
import type { BotType, BotWear } from "./bot-types";

const scope = self as unknown as { document?: unknown };
if (typeof scope.document === "undefined") scope.document = { createElement: () => new OffscreenCanvas(1, 1) };

type Setup = { t: "setup"; id: number; canvas?: OffscreenCanvas; type: BotType; theme: "light" | "dark"; dpr: number; box: number; px: number };
type Draw = { t: "draw"; id: number; pose: BotAvatarPose; wear: BotWear; probe?: boolean };
type Drop = { t: "drop"; id: number };
type Start = { t: "start"; forced?: boolean };

type View = {
  canvas: OffscreenCanvas;
  ctx: OffscreenCanvasRenderingContext2D | null;
  cfg: BotAvatarDrawConfig | null;
  setup: Setup | null;
  dpr: number;
  box: number;
  px: number;
};
const views = new Map<number, View>();

self.onmessage = (event: MessageEvent<Setup | Draw | Drop | Start>) => {
  const m = event.data;
  if (m.t === "start") {
    // The renderer, from a 1×1 canvas let go at once (nothing drawn); checked on every start (see drawerFor). Only a
    // test's answer (bot-gl.ts GL_CHECK_KEY) stands in for it.
    if (typeof m.forced === "boolean") {
      self.postMessage({ t: "ready", gpu: m.forced, renderer: "test" });
      return;
    }
    const renderer = glRenderer(new OffscreenCanvas(1, 1));
    self.postMessage({ t: "ready", gpu: hardwareGl(renderer), renderer });
    return;
  }
  if (m.t === "drop") {
    views.delete(m.id);
    return;
  }
  if (m.t === "setup") {
    const view = views.get(m.id);
    if (view) view.setup = m;
    else if (m.canvas) views.set(m.id, { canvas: m.canvas, ctx: null, cfg: null, setup: m, dpr: 1, box: 0, px: 0 });
    return;
  }
  const view = views.get(m.id);
  if (!view) return;
  // A new setup is applied with the pose that follows it, in this one task: the canvas is never shown cleared.
  if (view.setup) {
    const { type, theme, dpr, box, px } = view.setup;
    view.setup = null;
    if (view.canvas.width !== px) view.canvas.width = px;
    if (view.canvas.height !== px) view.canvas.height = px;
    view.ctx ??= view.canvas.getContext("2d");
    view.cfg = drawConfig(lib, type, theme, dpr, box);
    Object.assign(view, { dpr, box, px });
  }
  const { ctx, cfg } = view;
  if (!ctx || !cfg) return;
  // As the page did: the wear read each frame (a new hat shows at once).
  cfg.wear = wearOf(m.wear);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, view.px, view.px);
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  lib.drawBotAvatarFrame(ctx as unknown as CanvasRenderingContext2D, view.box, m.pose, cfg);
  // Drawn: the page counts these (and fades the canvas in at the first). Probed (tests only): whether the bot's
  // middle was left empty, as the page-drawn test reads it.
  const blank = m.probe ? ctx.getImageData(Math.floor(view.px / 2), Math.floor(view.px * 0.55), 1, 1).data[3] === 0 : false;
  self.postMessage({ t: "drawn", id: m.id, blank });
};

// The page posts "start" as it makes this worker (held until this code has run) and hands canvases over only after
// "ready" with gpu; until then nothing is drawn, and without it the page draws the mascots itself.
