// The plastic draw config for a body, from bot-avatars' public exports: shared by the page (bot-mascot, the picker's
// thumbnails) and the worker that draws the mascot off the main thread (bot-draw.worker.ts). No React, no DOM beyond
// Path2D, which a worker has too.
import type { BotAvatarDrawConfig } from "bot-avatars";
import type { BotType, BotWear } from "./bot-types";

export type Lib = typeof import("bot-avatars");

/** Plastic for every bot (user, 11-01): the plush pile is baked on idle time
 *  and swapped in after a smooth stand-in, which read as a glitch. */
const DEPTH = 0.65;

/**
 * The draw config the stock component builds for a type in plastic, from
 * public exports. Its form is baked here, synchronously, under the key the
 * renderer reads, so the first frame of a type is already the finished one:
 * no stand-in, no swap, nothing blank between two bots.
 */
export function drawConfig(lib: Lib, type: BotType, theme: "light" | "dark", dpr: number, size: number, wear?: BotWear): BotAvatarDrawConfig {
  const preset = lib.botAvatarPresets[type];
  const brightness = preset.brightness ?? 1;
  const saturation = preset.saturation ?? 1.5;
  const color = brightness === 1 && saturation === 1
    ? preset.color
    : lib.shade(preset.color, (Math.min(2, Math.max(0, brightness)) - 1) * 0.35, (Math.min(1.5, Math.max(0, saturation)) - 1) * 0.5);
  const parts = lib.botAvatarParts[type];
  const path = new Path2D(lib.botAvatarShapes[type]);
  lib.warmBotAvatarPlastic(type, path, size * dpr, DEPTH);
  return {
    path,
    face: preset.face,
    faceX: preset.faceX,
    faceY: preset.faceY,
    faceScale: preset.faceScale,
    color,
    ink: lib.autoInk(color),
    shading: "plastic",
    // The library's own plastic light (its defaults outside fabric).
    shadow: 0.35,
    highlight: 1.3,
    light: 300,
    rim: 0.5,
    spread: 1.55,
    depth: DEPTH,
    roundness: 1,
    typeKey: type,
    ...(wear ? { wear: wearOf(wear) } : {}),
    parts: parts ? parts.split(/(?=M)/).filter((d) => d.trim()).map((d) => new Path2D(d)) : undefined,
    theme,
    dpr,
  };
}

/** The library's wear for our choice; the accessory colour is its default. */
export const wearOf = (wear: BotWear) => ({ ...wear, headphones: false, bowTie: false, color: "#27272b" });
