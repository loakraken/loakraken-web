/**
 * Clicks that land before the page wakes (web #109 follow-up, #2571). Until
 * React has drawn the page over the server HTML, a button has no handler and a
 * tap on it does nothing — on a slow phone that window is a second or more
 * after the page is painted, and longer when a part the page needs to wake
 * (a tab's own code) comes late. This inline script remembers the buttons
 * tapped in that window; once the page is awake `replayEarlyClicks()` clicks
 * them again, in order. Only plain buttons (type="button"): links and forms
 * already work without script. A button whose press costs something (official
 * API calls) opts out with `data-no-replay`: a late, unseen press should not
 * spend that.
 *
 * When to stop: at React's commit of the page (`markCommitted`, a layout
 * effect of the root), not when React attaches to the document. React makes
 * its root at once but cannot draw the page while a part is missing, and a tap
 * in that time is dropped (React no longer replays one), which lost the first
 * press of a slow page (#2571). From the commit on, every drawn button is
 * React's. One listener, and nothing per button until a press.
 *
 * One press counts once: a press can itself make React finish the page right
 * then (the part had come, React had not drawn yet), and React then runs its
 * handler. That press is the event being handled during the commit
 * (`window.event`), so it is taken out of the queue there.
 */
export const earlyClickScript = `(function(){
var q=[];window.__lkEarlyClicks=q;
function on(e){
if(window.__lkCommitted){document.removeEventListener("click",on,true);return;}
var b=e.target&&e.target.closest&&e.target.closest('button[type="button"]:not([data-no-replay])');
if(b&&!b.disabled&&b.getAttribute("aria-disabled")!=="true"&&q.length<5)q.push({button:b,event:e});
}
document.addEventListener("click",on,true);
})();`;

export type EarlyClick = { button: HTMLElement; event: Event };

export type EarlyClickWindow = {
  __lkEarlyClicks?: EarlyClick[];
  __lkCommitted?: boolean;
  __lkHydrated?: boolean;
  event?: Event;
};

const ownWindow = () => window as unknown as EarlyClickWindow;

/** The queue without the press React is handling right now (it runs that one itself). */
function withoutCurrent(w: EarlyClickWindow) {
  const now = w.event;
  if (now && w.__lkEarlyClicks) w.__lkEarlyClicks = w.__lkEarlyClicks.filter((click) => click.event !== now);
}

/** Call once at the page's commit (root layout effect): the recorder stops here. */
export function markCommitted(w: EarlyClickWindow = ownWindow()) {
  w.__lkCommitted = true;
  withoutCurrent(w);
}

/**
 * Call once after the page woke (root effect): the remembered presses, in order. They are pressed once this round of
 * effects is over, not inside it: effects run from the leaves up, so this one runs before the router's own (above it),
 * which is where Next starts taking in an address a button writes (replaceState). Pressed here, a tab that keeps its
 * pick in the address changed the address but not the page (#2571).
 */
export function replayEarlyClicks(w: EarlyClickWindow = ownWindow()) {
  w.__lkCommitted = true;
  w.__lkHydrated = true;
  withoutCurrent(w);
  const queue = w.__lkEarlyClicks ?? [];
  w.__lkEarlyClicks = undefined;
  if (queue.length)
    queueMicrotask(() => {
      for (const { button } of queue) if (button.isConnected) button.click();
    });
}
