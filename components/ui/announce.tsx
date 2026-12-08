"use client";
import { useEffect, useState } from "react";
import { cn } from "cn";

/**
 * A line read out as it appears (web #2540). A live region drawn with its words already in it is not read out by every
 * screen reader, so the region comes first and the words a frame later, over a hidden copy that holds their size from
 * the start: nothing moves when they come. `role`: status for a small part of a page that works (it does not cut in),
 * alert in place of the page's own content.
 */
export function Announce({ role, className, children }: { role: "status" | "alert"; className?: string; children: string }) {
  const [said, setSaid] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setSaid(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <p className={cn("grid", className)}>
      <span aria-hidden="true" className="invisible [grid-area:1/1]">
        {children}
      </span>
      <span role={role} className="[grid-area:1/1]">
        {said ? children : ""}
      </span>
    </p>
  );
}
