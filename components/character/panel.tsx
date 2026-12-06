"use client";

import { createContext, useContext, type CSSProperties, type ReactNode } from "react";
import styles from "./detail.module.css";
import { FpEnd } from "@/components/ui/fp-end";

/**
 * Panels a tab draws under the first screen on phones, by title, each with the height it usually takes (px). On
 * phones their layout and paint wait until they come near the viewport (detail.module.css .panel[data-defer]); the
 * height only sizes the page until the panel is first drawn, then its real height is kept (#2435).
 */
export const DeferredPanels = createContext<Readonly<Record<string, number>> | null>(null);

/** Flat titled panel used by every character tab. */
export function Panel({
  title,
  meta,
  children,
  id,
  wide,
  action,
  dense,
}: {
  title: string;
  meta?: ReactNode;
  children: ReactNode;
  id?: string;
  wide?: boolean;
  /** A control at the head's end, after the meta (e.g. fold the panel). */
  action?: ReactNode;
  /**
   * Less room over a list on phones (the roster's server lists). Said on the panel itself, not read
   * from its list with :has(): the list arrives after the head, and the head moved up 8 px then.
   */
  dense?: boolean;
}) {
  const deferHeight = useContext(DeferredPanels)?.[title];
  return (
    <section
      id={id}
      className={styles.panel}
      data-wide={wide || undefined}
      data-dense={dense || undefined}
      data-defer={deferHeight ? "" : undefined}
      style={deferHeight ? ({ "--defer-h": `${deferHeight}px` } as CSSProperties) : undefined}
      aria-label={title}
    >
      {/* Drawn once whole (A7 character sweep 2): the meta beside the title made the head taller when it came. */}
      <header className={styles.panelHead} data-fp-whole="">
        <h2>{title}</h2>
        {meta && <span className={styles.panelMeta}>{meta}</span>}
        {action}
        <FpEnd />
      </header>
      {children}
    </section>
  );
}
