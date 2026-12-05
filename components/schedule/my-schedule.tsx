"use client";

// 내 일정 (N29) on /schedule: the user's own entries for the picked day, after the official groups. The frame
// (heading and add button, note, the no-entries line, status line) is in the server HTML; the entries come from
// this browser's storage after the page wakes, at the end of this last section: the add button sits in the
// heading's line so they do not move it. With anything saved, the board's script holds a screen of room before the
// first paint (MY_ROOM_SCRIPT) and the no-entries line waits, so what follows is below the fold; with nothing saved,
// nothing comes after the page wakes.

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import {
  MY_TITLE_MAX,
  draftProblem,
  entriesOn,
  pruneOld,
  readMySchedule,
  removeEntry,
  saveDraft,
  type MyDraft,
  type MyDraftProblem,
  type MyEntry,
} from "@/lib/home/my-schedule";
import { readSaved, saveMySchedule, useSavedMySchedule } from "@/lib/home/my-schedule-store";
import styles from "@/components/home/home.module.css";
import own from "./schedule.module.css";

const PROBLEM: Record<MyDraftProblem, string> = {
  title: "제목을 넣어 주세요.",
  when: "날짜와 시간을 넣어 주세요.",
  full: "내 일정은 50개까지 넣을 수 있어요. 안 쓰는 일정을 지운 뒤 넣어 주세요.",
};
const BLOCKED = "이 브라우저에서는 저장할 수 없어요.";
const UNSUPPORTED = "저장된 내 일정을 읽을 수 없어 그대로 두었어요. 지금은 넣거나 고칠 수 없어요. 페이지를 새로고침해 보세요.";
// The same error again is read out again: the text differs by a no-break space at its end (as #2382).
const AGAIN = "\u00a0";

/** What is saved now: each change starts from it, not from the render's copy (another tab may have saved since). */
const fresh = () => readMySchedule(readSaved());

const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** The form: a new entry (editing null) or a change to one. */
function EntryForm({
  initial,
  editing,
  onSave,
  onCancel,
  onDelete,
}: {
  initial: MyDraft;
  editing: MyEntry | null;
  onSave: (draft: MyDraft) => MyDraftProblem | "blocked" | null;
  onCancel: () => void;
  onDelete: () => boolean;
}) {
  const id = useId();
  const [draft, setDraft] = useState(initial);
  const [problem, setProblem] = useState<MyDraftProblem | "blocked" | null>(null);
  const [again, setAgain] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const title = useRef<HTMLInputElement>(null);
  const date = useRef<HTMLInputElement>(null);
  const confirmYes = useRef<HTMLButtonElement>(null);
  const deleteButton = useRef<HTMLButtonElement>(null);

  useEffect(() => title.current?.focus(), []);
  useEffect(() => {
    if (confirming) confirmYes.current?.focus();
  }, [confirming]);

  const say = (found: MyDraftProblem | "blocked" | null) => {
    if (found && found === problem) setAgain(!again);
    setProblem(found);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found = onSave(draft);
    say(found);
    if (found === "title") title.current?.focus();
    else if (found === "when") date.current?.focus();
  };
  const error = problem ? `${id}-error` : undefined;
  return (
    <form className={own.myForm} onSubmit={submit} noValidate onKeyDown={(event) => event.key === "Escape" && onCancel()}>
      <label>
        <span>제목</span>
        <input
          ref={title}
          type="text"
          name="title"
          value={draft.title}
          maxLength={MY_TITLE_MAX}
          autoComplete="off"
          required
          aria-invalid={problem === "title" || undefined}
          aria-describedby={problem === "title" ? error : undefined}
          onChange={(event) => setDraft({ ...draft, title: event.target.value })}
        />
      </label>
      <div className={own.myWhen}>
        <label>
          <span>날짜</span>
          <input
            ref={date}
            type="date"
            name="date"
            value={draft.date}
            required
            aria-invalid={problem === "when" || undefined}
            aria-describedby={problem === "when" ? error : undefined}
            onChange={(event) => setDraft({ ...draft, date: event.target.value })}
          />
        </label>
        <label>
          <span>시간</span>
          <input
            type="time"
            name="time"
            value={draft.time}
            required
            aria-invalid={problem === "when" || undefined}
            aria-describedby={problem === "when" ? error : undefined}
            onChange={(event) => setDraft({ ...draft, time: event.target.value })}
          />
        </label>
      </div>
      <label className={own.myCheck}>
        <input type="checkbox" name="weekly" checked={draft.weekly} onChange={(event) => setDraft({ ...draft, weekly: event.target.checked })} />
        <span>매주 반복</span>
      </label>
      {problem && (
        <p id={error} className={own.myError} role="alert">
          {(problem === "blocked" ? BLOCKED : PROBLEM[problem]) + (again ? AGAIN : "")}
        </p>
      )}
      {confirming ? (
        <div className={own.myActions} role="group" aria-labelledby={`${id}-confirm`}>
          <p id={`${id}-confirm`}>{editing?.weekly ? "매주 반복 일정이에요. 모든 주에서 지워져요. 삭제할까요?" : "삭제할까요?"}</p>
          <button
            ref={confirmYes}
            type="button"
            className={own.myDanger}
            onClick={() => {
              if (!onDelete()) say("blocked");
            }}
          >
            삭제
          </button>
          <button
            type="button"
            onClick={() => {
              setConfirming(false);
              requestAnimationFrame(() => deleteButton.current?.focus());
            }}
          >
            취소
          </button>
        </div>
      ) : (
        <div className={own.myActions}>
          <button type="submit" className={own.myPrimary}>
            저장
          </button>
          <button type="button" onClick={onCancel}>
            취소
          </button>
          {editing && (
            <button ref={deleteButton} type="button" className={own.myDanger} onClick={() => setConfirming(true)}>
              삭제
            </button>
          )}
        </div>
      )}
    </form>
  );
}

// One-off entries a week past are cleared once per KST day of this page (PM 총괄 N29), not per mount: 공식 → 전체 mounts
// 내 일정 again, and a past entry the user has just saved must not go then (codex P3-1 on #2385). A new day clears
// again, also when the user comes back by a link without a reload or the page stays open past midnight (codex on #2391).
let prunedFor: string | null = null;

/**
 * 내 일정 for `date` (KST; null before the page knows its day), with today's date for clearing old one-off entries.
 * `alone`: the 내 일정 view.
 */
export function MySchedule({ date, today, alone }: { date: string | null; today: string | null; alone: boolean }) {
  const text = useSavedMySchedule();
  const { schedule, unsupported } = readMySchedule(text);
  const entries = date === null ? [] : entriesOn(schedule, date);
  // null: closed; "new": adding; an id: changing that entry.
  const [open, setOpen] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const add = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const editing = open && open !== "new" ? (schedule.entries.find((entry) => entry.id === open) ?? null) : null;

  // One-off entries a week past are cleared on load, so unseen ones do not fill the 50 (PM 총괄 N29). Once a day (above):
  // not again after each save or remount, which would drop a past entry the user has just saved (click-path audit).
  useEffect(() => {
    if (text === undefined || today === null || prunedFor === today) return;
    prunedFor = today;
    const now = fresh();
    if (now.unsupported) return;
    const kept = pruneOld(now.schedule, today);
    if (kept !== now.schedule) saveMySchedule(kept);
  }, [text, today]);

  /** Focus back where the form was opened from (PM 총괄 N29): the edited row's 수정, else 내 일정 추가. */
  const returnFocus = (to: string | null) =>
    requestAnimationFrame(() => {
      const row = to ? list.current?.querySelector<HTMLButtonElement>(`[data-edit="${CSS.escape(to)}"]`) : null;
      (row ?? add.current)?.focus();
    });
  const close = (to: string | null) => {
    setOpen(null);
    returnFocus(to);
  };

  const save = (draft: MyDraft) => {
    const now = fresh();
    if (now.unsupported) return "blocked" as const;
    const id = editing?.id ?? newId();
    // Changing an entry another tab has deleted since: saved again as it now reads.
    const changing = editing && now.schedule.entries.some((entry) => entry.id === editing.id) ? editing.id : null;
    const problem = draftProblem(now.schedule, draft, changing);
    if (problem) return problem;
    const next = saveDraft(now.schedule, draft, changing, id);
    if (!saveMySchedule(next)) return "blocked" as const;
    setStatus("내 일정을 저장했어요.");
    // The row on the shown day (if the entry is still on it), else the add button.
    close(date !== null && entriesOn(next, date).some((entry) => entry.id === id) ? id : null);
    return null;
  };
  const remove = () => {
    if (!editing) return true;
    const now = fresh();
    if (now.unsupported || !saveMySchedule(removeEntry(now.schedule, editing.id))) return false;
    setStatus("내 일정을 삭제했어요.");
    close(null);
    return true;
  };

  return (
    <section className={`${styles.section} ${own.mine}`} aria-labelledby="my-schedule-heading">
      <header>
        <h3 id="my-schedule-heading">내 일정</h3>
        {entries.length > 0 && <span>{`${entries.length}개`}</span>}
        {!open && !unsupported && (
          <button ref={add} type="button" className={own.myAdd} onClick={() => setOpen("new")}>
            내 일정 추가
          </button>
        )}
      </header>
      <p className={own.myNote}>이 브라우저에만 저장돼요. 다른 기기에서는 보이지 않아요. 지난 일정은 7일 뒤 지워져요.</p>
      {entries.length > 0 && (
        <ul ref={list} className={styles.rows}>
          {entries.map((entry) => (
            <li key={entry.id}>
              <span className={styles.rowName}>
                <strong>{entry.title}</strong>
                {entry.weekly && <small>매주</small>}
              </span>
              <span className={styles.times}>
                <time>{entry.time}</time>
              </span>
              <button
                type="button"
                className={`${styles.textButton} hit-44`}
                data-edit={entry.id}
                aria-label={`${entry.title} 수정`}
                aria-expanded={open === entry.id}
                onClick={() => setOpen(entry.id)}
              >
                수정
              </button>
            </li>
          ))}
        </ul>
      )}
      {unsupported && <p className={styles.muted}>{UNSUPPORTED}</p>}
      {/* In the server HTML too (as nothing saved reads), so with nothing saved it is there from the first paint;
          with something saved it waits (data-pending) in the board's held room. */}
      {!unsupported && !entries.length && (
        <p className={`${styles.muted} ${own.myEmpty}`} data-pending={text === undefined || undefined}>
          {alone && !schedule.entries.length
            ? "아직 내 일정이 없어요. ‘내 일정 추가’를 눌러 넣어 보세요."
            : "이 날은 내 일정이 없어요."}
        </p>
      )}
      {open && !unsupported && (
        <EntryForm
          key={open}
          initial={editing ? { title: editing.title, date: editing.date, time: editing.time, weekly: editing.weekly } : { title: "", date: date ?? "", time: "", weekly: false }}
          editing={editing}
          onSave={save}
          onCancel={() => close(editing?.id ?? null)}
          onDelete={remove}
        />
      )}
      <p className={own.myStatus} role="status">
        {status}
      </p>
    </section>
  );
}
