import type { ReactNode } from "react";
import { InlineOrb } from "@/components/landing/orb";
import styles from "./orb-line.module.css";

/**
 * A loading line led by the orb, final however the first HTML is cut (#2546). The server HTML comes in a stream that
 * can stop anywhere; one that stopped right after the orb's drawing drew the orb alone, and the line moved when its
 * text came.
 * - Stacked (default): a status paragraph, the orb over one line of text. It holds both lines from its start tag.
 * - `inline`: the orb beside the text, for a row that already announces itself (the market chart's busy box). The text
 *   comes first in the HTML and the orb is drawn in the room kept before it.
 */
export function OrbLine({ children, className, inline }: { children: ReactNode; className?: string; inline?: boolean }) {
  if (inline)
    return (
      <span className={styles.inline}>
        {children}
        <span className={styles.orbAt}>
          <InlineOrb />
        </span>
      </span>
    );
  return (
    <p className={className ? `${styles.stacked} ${className}` : styles.stacked} role="status">
      {/* No space between: the orb is a block, and one more text node would put a marker between the two in the HTML. */}
      <InlineOrb />
      {children}
    </p>
  );
}
