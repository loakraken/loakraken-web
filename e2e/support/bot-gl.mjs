// The mascot's GL verdict (components/bot/bot-gl.ts, #2609): the worker draws only on a clearly hardware GL renderer,
// and the page keeps a software verdict per browser in localStorage. The worker checks the renderer on every start,
// and CI draws with software GL, so a spec that needs one path sets the check's answer (and the stored verdict).

export const GL_STORAGE_KEY = "loakraken-bot-gl";
/** components/bot/bot-gl.ts GL_VERSION: a stored verdict of another version is not read. */
export const GL_VERSION = 1;
/** components/bot/bot-gl.ts GL_CHECK_KEY: the check's answer, for tests only. */
export const GL_CHECK_KEY = "__loakrakenGlCheck";

/** Before the page loads: the worker's check answers `gpu` (it does not look at the renderer). */
export const setCheck = (page, gpu) => page.addInitScript(([key, gpu]) => { window[key] = gpu; }, [GL_CHECK_KEY, gpu]);

/** Before the page loads: a verdict stored by an earlier visit (true is checked again; false means no worker). */
export const storeGl = (page, gpu) =>
  page.addInitScript(([key, v, gpu]) => {
    localStorage.setItem(key, JSON.stringify({ v, ua: navigator.userAgent, gpu }));
  }, [GL_STORAGE_KEY, GL_VERSION, gpu]);

/** Before the page loads: one path on any machine (true: the worker where the browser can; false: the page). */
export const forceGl = async (page, gpu) => {
  await storeGl(page, gpu);
  await setCheck(page, gpu);
};

/** The verdict the page stored for this browser: true, false, or null when none (no check finished). */
export const readGl = (page) =>
  page.evaluate(([key, v]) => {
    try {
      const value = JSON.parse(localStorage.getItem(key) ?? "null");
      return value && value.v === v && value.ua === navigator.userAgent && typeof value.gpu === "boolean" ? value.gpu : null;
    } catch {
      return null;
    }
  }, [GL_STORAGE_KEY, GL_VERSION]);
