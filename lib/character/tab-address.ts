/** The tab a character page address opens: its ?tab=, or 전투 when it has none (the page's own default). */
export const tabOfAddress = (url: URL) =>
  url.searchParams.get("tab") || "combat";
