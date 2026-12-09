// The mascot's GL verdict (components/bot/bot-gl.ts, #2609): the worker draws only on a clearly hardware GL renderer,
// and the page keeps the verdict per browser in localStorage. Tests that need one path set the verdict before load.

export const GL_STORAGE_KEY = "loakraken-bot-gl";

/** Before the page loads: the verdict as if already checked (true: worker path where the browser can; false: page). */
export const forceGl = (page, gpu) =>
  page.addInitScript(([key, gpu]) => {
    localStorage.setItem(key, JSON.stringify({ ua: navigator.userAgent, gpu }));
  }, [GL_STORAGE_KEY, gpu]);

/** The verdict the page stored for this browser: true, false, or null when none (no check finished). */
export const readGl = (page) =>
  page.evaluate((key) => {
    try {
      const value = JSON.parse(localStorage.getItem(key) ?? "null");
      return value && value.ua === navigator.userAgent && typeof value.gpu === "boolean" ? value.gpu : null;
    } catch {
      return null;
    }
  }, GL_STORAGE_KEY);
