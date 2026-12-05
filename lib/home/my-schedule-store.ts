// 내 일정's saved state (localStorage), read with useSyncExternalStore: this tab's saves tell its readers at
// once, the browser's storage event covers other tabs.
import { useSyncExternalStore } from "react";
import { MY_SCHEDULE_KEY, readMySchedule, serializeMySchedule, type MySchedule } from "./my-schedule";

const CHANGED = "loakraken-my-schedule-changed";

function subscribe(onChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === MY_SCHEDULE_KEY) onChange();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(CHANGED, onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(CHANGED, onChange);
  };
}

/** The saved text now (a handler reads it again, so a save in another tab since the render is kept). */
export function readSaved(): string | null {
  try {
    return window.localStorage.getItem(MY_SCHEDULE_KEY);
  } catch {
    return null;
  }
}

/** The saved text, or undefined while rendering on the server (before the browser's storage is read). */
export const useSavedMySchedule = () => useSyncExternalStore(subscribe, readSaved, () => undefined);

/**
 * Saves; false when this browser does not let it (private mode, storage full) or the text there is one this version
 * cannot read (kept as it is). No entries left: the key goes, so the page holds no room for them on the next load.
 */
export function saveMySchedule(schedule: MySchedule): boolean {
  try {
    if (readMySchedule(window.localStorage.getItem(MY_SCHEDULE_KEY)).unsupported) return false;
    if (schedule.entries.length) window.localStorage.setItem(MY_SCHEDULE_KEY, serializeMySchedule(schedule));
    else window.localStorage.removeItem(MY_SCHEDULE_KEY);
  } catch {
    return false;
  }
  window.dispatchEvent(new Event(CHANGED));
  return true;
}
