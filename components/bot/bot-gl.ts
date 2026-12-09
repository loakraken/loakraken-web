// Whether the mascot may be drawn in the worker (#2609). A worker drawing a canvas, with Chrome drawing without a GPU
// (software GL: on CI, Linux with no GPU), could leave the page's frame update waiting for good: the whole page
// stopped. So the worker draws only where the browser's GL renderer is clearly a hardware one; anything else (no
// context, a lost one, an empty or hidden renderer name, a software renderer, a name not known as hardware) leaves
// the drawing to the page. Used by the worker (the check, off the main thread) and by the page (the stored verdict).

/** Renderer names of software GL. */
export const SOFTWARE_GL = /swiftshader|llvmpipe|lavapipe|softpipe|software|basic render|\bwarp\b|mesa offscreen/i;
/** Renderer names known as hardware (the vendor or the GPU line); a name not here counts as software. */
export const HARDWARE_GL = /nvidia|geforce|quadro|radeon|\bamd\b|intel|apple|adreno|mali|powervr|qualcomm|videocore|vivante|tegra|immortalis|xclipse/i;

/** Hardware GL by its renderer name: only a known hardware name, and no software name in it. */
export function hardwareGl(renderer: string | null | undefined): boolean {
  const name = (renderer ?? "").trim();
  return name !== "" && !SOFTWARE_GL.test(name) && HARDWARE_GL.test(name);
}

type GlCanvas = { getContext(kind: "webgl"): unknown };
type Gl = {
  isContextLost(): boolean;
  getExtension(name: string): unknown;
  getParameter(name: number): unknown;
};

/**
 * The GL renderer name seen through a fresh canvas ("" when there is no context, it is lost, or the name is hidden).
 * The context is let go at once (WEBGL_lose_context): nothing is drawn with it.
 */
export function glRenderer(canvas: GlCanvas): string {
  let gl: Gl | null = null;
  try {
    gl = canvas.getContext("webgl") as Gl | null;
    if (!gl || gl.isContextLost()) return "";
    const info = gl.getExtension("WEBGL_debug_renderer_info") as { UNMASKED_RENDERER_WEBGL: number } | null;
    if (!info) return "";
    const name = gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
    return typeof name === "string" ? name : "";
  } catch {
    return "";
  } finally {
    try {
      (gl?.getExtension("WEBGL_lose_context") as { loseContext(): void } | null)?.loseContext();
    } catch {
      // already gone
    }
  }
}

/** The page's stored verdict, per browser (a new user agent checks again). */
export const GL_STORAGE_KEY = "loakraken-bot-gl";
/** Tests only: a boolean on window under this name (set by a Playwright init script, e2e/support/bot-gl.mjs) is the
 *  check's answer, so a spec can take either path on any machine (CI draws with software GL). Unset in the app: the
 *  worker really checks. */
export const GL_CHECK_KEY = "__loakrakenGlCheck";
/** The rule's version: raised when the name lists above change, so every browser checks again. */
export const GL_VERSION = 1;
type Stored = { v: number; ua: string; gpu: boolean };

/** The stored verdict for this user agent and rule version, or null when there is none (or it is unreadable). */
export function storedGl(storage: Pick<Storage, "getItem"> | null, ua: string): boolean | null {
  try {
    const raw = storage?.getItem(GL_STORAGE_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<Stored>;
    return value.v === GL_VERSION && value.ua === ua && typeof value.gpu === "boolean" ? value.gpu : null;
  } catch {
    return null;
  }
}

export function storeGl(storage: Pick<Storage, "setItem"> | null, ua: string, gpu: boolean) {
  try {
    storage?.setItem(GL_STORAGE_KEY, JSON.stringify({ v: GL_VERSION, ua, gpu } satisfies Stored));
  } catch {
    // private mode or full: checked again next time
  }
}
