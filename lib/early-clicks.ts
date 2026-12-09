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
 * Until React's commit of the page (`markCommitted`, a layout effect of the
 * root) every press is remembered, not only until React attaches to the
 * document: React makes its root at once but cannot draw the page while a part
 * is missing, and a tap in that time is dropped (React no longer replays one),
 * which lost the first press of a slow page (#2571).
 *
 * A part that streamed in after the first HTML (a slow character's content,
 * after its loading screen) wakes on its own, after the page, and later still
 * when a part it needs (a tab's own code) comes late (#2576). Such a part is
 * marked `data-lk-late` and holds a `WokeReplay`: until that part commits
 * (`markLateWoken`), presses inside it are remembered too, and once it woke
 * (`replayLateClicks`) they are pressed again. The page's own replay leaves
 * them to it. One listener, and nothing per button until a press.
 *
 * One press counts once: a press can itself make React finish the page or the
 * late part right then (its code had come, React had not drawn it yet), and
 * React then runs its handler. That press is the event being handled during
 * that commit (`window.event`), so it is taken out of the queue there.
 *
 * A press is pressed again as a plain click, and a term's tooltip opens on a touch tap only (a mouse opens it by
 * coming onto it), so a term tapped before the page woke stayed closed (#2588). The recorder also notes whether the
 * press was a touch (the press's own pointerdown, on that button), and while such a press is pressed again
 * `isTouchReplay` says so to the button's handler.
 */
export const earlyClickScript = `(function(){
var w=window,pd=null;w.__lkEarlyClicks=[];
document.addEventListener("pointerdown",function(e){pd=e},true);
document.addEventListener("click",function(e){
var p=pd;pd=null;
var b=e.target&&e.target.closest&&e.target.closest('button[type="button"]:not([data-no-replay])');
if(!b||b.disabled||b.getAttribute("aria-disabled")==="true")return;
if(w.__lkCommitted&&(w.__lkLateWoken||!b.closest("[data-lk-late]")))return;
var q=w.__lkEarlyClicks||(w.__lkEarlyClicks=[]);
if(q.length<5)q.push({button:b,event:e,touch:!!(p&&p.pointerType==="touch"&&b.contains(p.target))});
},true);
})();`;

export type EarlyClick = { button: HTMLElement; event: Event; touch?: boolean };

/** The button being pressed again for a remembered touch press, while that press runs (inside its click()). */
let touchAgain: Element | null = null;

/** This click is a touch press made before the page woke, pressed again now (#2588): a tap toggle counts it as a tap. */
export const isTouchReplay = (button: Element) => touchAgain === button;

export type EarlyClickWindow = {
  __lkEarlyClicks?: EarlyClick[];
  __lkCommitted?: boolean;
  __lkHydrated?: boolean;
  __lkLateWoken?: boolean;
  event?: Event;
};

const ownWindow = () => window as unknown as EarlyClickWindow;

/** Inside a part that wakes later and has not woken yet. */
const waiting = (w: EarlyClickWindow, button: HTMLElement) => !w.__lkLateWoken && !!button.closest("[data-lk-late]");

/** The queue without the press React is handling right now (it runs that one itself). */
function withoutCurrent(w: EarlyClickWindow) {
  const now = w.event;
  if (now && w.__lkEarlyClicks) w.__lkEarlyClicks = w.__lkEarlyClicks.filter((click) => click.event !== now);
}

/**
 * The remembered presses that can be pressed now, in order; a press inside a part still asleep stays for that part's
 * replay, and a button that left the page is dropped. They are pressed once this round of effects is over, not inside
 * it: effects run from the leaves up, so a replay runs before the router's own (above it), which is where Next starts
 * taking in an address a button writes (replaceState). Pressed inside it, a tab that keeps its pick in the address
 * changed the address but not the page (#2571).
 */
function replayReady(w: EarlyClickWindow) {
  withoutCurrent(w);
  const queue = (w.__lkEarlyClicks ?? []).filter(({ button }) => button.isConnected);
  const now = queue.filter(({ button }) => !waiting(w, button));
  w.__lkEarlyClicks = queue.filter(({ button }) => waiting(w, button));
  if (now.length)
    queueMicrotask(() => {
      for (const { button, touch } of now) {
        if (!button.isConnected) continue;
        touchAgain = touch ? button : null;
        try {
          button.click();
        } finally {
          touchAgain = null;
        }
      }
    });
}

/** Call once at the page's commit (root layout effect): from here only presses inside a part still asleep are remembered. */
export function markCommitted(w: EarlyClickWindow = ownWindow()) {
  w.__lkCommitted = true;
  withoutCurrent(w);
}

/** Call once after the page woke (root effect): the remembered presses, except those inside a part still asleep. */
export function replayEarlyClicks(w: EarlyClickWindow = ownWindow()) {
  w.__lkCommitted = true;
  w.__lkHydrated = true;
  replayReady(w);
}

/** Call at the commit of the late part (its layout effect): presses there are React's own from now on. */
export function markLateWoken(w: EarlyClickWindow = ownWindow()) {
  w.__lkLateWoken = true;
  withoutCurrent(w);
}

/** Call once after the late part woke (its effect): the presses remembered inside it. */
export function replayLateClicks(w: EarlyClickWindow = ownWindow()) {
  w.__lkLateWoken = true;
  replayReady(w);
}
