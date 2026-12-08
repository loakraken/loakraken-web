// Before the home's cards are parsed: a reload, a back/forward load or an address with # puts the page back at a place
// further down while it is still coming in, and a card still at its placeholder height would then move what is on
// screen. Those loads draw every card at once, as before (home.module.css, data-home-defer).
// Rendered by the root layout on a first document load of the home only (app/layout.tsx, #2493): there it runs before
// any of the page is parsed, and a move inside the site to the home never renders it (the layout stays), so React never
// meets a script tag it would not run (the warning dev mode showed on such a move).
export const homeDeferScript = `(function(){try{var n=performance.getEntriesByType("navigation")[0];if(location.hash||(n&&(n.type==="reload"||n.type==="back_forward")))document.documentElement.setAttribute("data-home-defer","off")}catch(e){}})();`;
