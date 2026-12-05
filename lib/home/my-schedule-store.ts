// 내 일정's saved state (localStorage), read with useSyncExternalStore: this tab's saves tell its readers at
// once, the browser's storage event covers other tabs.
import { useSyncExternalStore } from "react";
import { MY_SCHEDULE_KEY, isLaterVersion, serializeMySchedule, type MySchedule } from "./my-schedule";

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

function readSaved(): string | null {
  try {
    return window.localStorage.getItem(MY_SCHEDULE_KEY);
  } catch {
    return null;
  }
}

/** The saved text, or undefined while rendering on the server (before the browser's storage is read). */
export const useSavedMySchedule = () => useSyncExternalStore(subscribe, readSaved, () => undefined);

/** Saves; false when this browser does not let it (private mode, storage full) or a later version's text is there. */
export function saveMySchedule(schedule: MySchedule): boolean {
  try {
    if (isLaterVersion(window.localStorage.getItem(MY_SCHEDULE_KEY))) return false;
    window.localStorage.setItem(MY_SCHEDULE_KEY, serializeMySchedule(schedule));
  } catch {
    return false;
  }
  window.dispatchEvent(new Event(CHANGED));
  return true;
}
