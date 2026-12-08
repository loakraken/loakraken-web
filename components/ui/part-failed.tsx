"use client";
import { useEffect, useRef } from "react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Announce } from "./announce";
import type { PartFailure } from "./part-boundary";

/**
 * A part's own line when it failed (web #2540), as the character tabs have it: its code did not come → what failed, and
 * [다시 불러오기] (asks for the code again) with [새로고침] (a chunk gone after a deploy heals only that way); drawing
 * it failed (a bug) → [새로고침] only. Read out (Announce: status in a card, alert where the whole tool was). Focus is
 * never pulled here, except after [다시 불러오기] failed again while the focus was on it: the button went with the try
 * and the focus fell to the page, so it comes back to the new button, unless the user has moved on meanwhile.
 * `what`: the part as the line names it, with its particle (도구를, 체크리스트를). `reload`: false leaves out [새로고침] (a
 * small part inside a page that works).
 */
export function PartFailed({
  failure,
  what,
  reload = true,
  inline = false,
  className,
}: {
  failure: PartFailure;
  what: string;
  reload?: boolean;
  /** One row, from the start (a small part inside a card, read out as status); default: centred, the buttons under the
   *  line (in place of a whole tool, read out as alert). */
  inline?: boolean;
  className?: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const retry = useRef<HTMLButtonElement>(null);
  const { chunk, refocus } = failure;
  useEffect(() => {
    const now = document.activeElement;
    if (refocus && (!now || now === document.body || root.current?.contains(now))) retry.current?.focus();
  }, [refocus]);
  return (
    <div
      ref={root}
      data-slot="part-failed"
      className={cn(
        "text-muted-foreground",
        inline ? "flex flex-wrap items-center gap-x-3 gap-y-2" : "grid justify-items-center gap-3 text-center",
        className
      )}
    >
      <Announce role={inline ? "status" : "alert"}>
        {chunk ? `${what} 불러오지 못했어요.` : `${what} 보여 주지 못했어요. 새로고침해 주세요.`}
      </Announce>
      <div className={cn("flex flex-wrap gap-2", !inline && "justify-center")}>
        {chunk && (
          <Button
            ref={retry}
            size="sm"
            className="hit-44"
            onClick={() => failure.retry(Boolean(root.current?.contains(document.activeElement)))}
          >
            다시 불러오기
          </Button>
        )}
        {(reload || !chunk) && (
          <Button size="sm" variant="outline" className="hit-44" onClick={() => window.location.reload()}>
            새로고침
          </Button>
        )}
      </div>
    </div>
  );
}
