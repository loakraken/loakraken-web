"use client";
import { Component, Suspense, lazy, type ComponentType, type ErrorInfo, type ReactNode } from "react";
import { isChunkError } from "@/lib/character/tab-errors";
import { reloadable } from "./reloadable";

/**
 * A part loaded on first use (React.lazy, nothing drawn while it comes) that asks for its code again after a failed
 * load (reloadable). Its Suspense is inside: the part's mount is kept while the code is on its way, so a failed load
 * reaches the part's boundary. With the Suspense outside, React drops that mount while waiting, and each new try made a
 * new lazy component that asked again, a load after a load, never failing to the boundary (#2540).
 */
export function lazyPart<P extends object>(load: () => Promise<{ default: ComponentType<P> }>): ComponentType<P> {
  return reloadable(load, (load) => {
    const Lazy = lazy(load);
    function LazyPart(props: P) {
      return (
        <Suspense fallback={null}>
          <Lazy {...props} />
        </Suspense>
      );
    }
    return LazyPart;
  });
}

/** A part that failed, as its fallback sees it. */
export type PartFailure = {
  /**
   * Draws the part again: a part made with reloadable() asks for its code again. `focusInside`: the focus was on the
   * fallback (its retry button), so a fallback drawn again after another failure takes it back.
   */
  retry: (focusInside?: boolean) => void;
  /** Its code did not come (offline, a chunk gone after a deploy); false: drawing it failed (a bug), where a retry would
   *  only fail again. */
  chunk: boolean;
  /** The last retry was pressed from the fallback, and the part failed again. */
  refocus: boolean;
};

type PartBoundaryProps = {
  /** The part's name, for the log of a failure that is not the connection. */
  part: string;
  /** In the part's place once it failed (default: nothing). */
  fallback?: (failure: PartFailure) => ReactNode;
  /** Told once the part failed (a part that hides itself on failure hands the retry to its own next use). */
  onFail?: (chunk: boolean) => void;
  children: ReactNode;
};

/**
 * Keeps a part of a page whose code loads on first use to itself when it fails (web #2540): the part's own fallback in
 * its place, never the page's error screen, which took the whole page (header included) for a list under a search
 * field. A failure that is not the connection is a bug in the part: logged, with where it happened.
 */
export class PartBoundary extends Component<PartBoundaryProps, { failed: boolean; chunk: boolean; refocus: boolean }> {
  state = { failed: false, chunk: true, refocus: false };
  static getDerivedStateFromError(error: unknown) {
    return { failed: true, chunk: isChunkError(error) };
  }
  componentDidCatch(error: unknown, info: ErrorInfo) {
    const chunk = isChunkError(error);
    if (!chunk) console.error(`[${this.props.part}] 그리지 못했어요`, error, info.componentStack);
    this.props.onFail?.(chunk);
  }
  retry = (focusInside = false) => this.setState({ failed: false, chunk: true, refocus: focusInside });
  render() {
    const { failed, chunk, refocus } = this.state;
    if (!failed) return this.props.children;
    return this.props.fallback?.({ retry: this.retry, chunk, refocus }) ?? null;
  }
}
