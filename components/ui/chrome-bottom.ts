// --- Staying below the sticky header and tab bar ----------------------------

/** Elements pinned at the top of the page (site header, a page's sticky tab
 * bar) carry data-sticky-chrome; popups never go over them. */
const CHROME = "[data-sticky-chrome]";

/** The bottom of the pinned chrome in the upper half of the viewport, or 0. */
export function chromeBottom() {
  let bottom = 0;
  for (const element of document.querySelectorAll<HTMLElement>(CHROME)) {
    const rect = element.getBoundingClientRect();
    if (rect.height > 0 && rect.bottom > bottom && rect.bottom <= window.innerHeight / 2) bottom = rect.bottom;
  }
  return bottom;
}
