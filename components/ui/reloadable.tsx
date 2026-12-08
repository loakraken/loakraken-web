"use client";
import { useState, type ComponentType } from "react";

/**
 * A component whose code is loaded on first use (by next/dynamic or React.lazy, made by `create`) that does not keep a
 * failed load. next/dynamic and React.lazy each make one lazy component, and a load that failed stays failed in it: a
 * later try draws the same error and never asks for the code again (#2536). Here a failed load marks that component
 * spent, and the next mount (an error boundary's retry gives its part a new key) makes a new one, which asks again. A
 * mount after a load that worked, or one still loading, keeps the same component.
 *
 * `create` is handed the loader to use. It calls next/dynamic itself because next/dynamic's options have to be written
 * where it is called (an object literal).
 */
export function reloadable<T, P extends object>(
  load: () => Promise<T>,
  create: (load: () => Promise<T>) => ComponentType<P>,
): ComponentType<P> {
  let spent = false;
  const watched = () =>
    load().catch((error: unknown) => {
      spent = true;
      throw error;
    });
  let current = create(watched);
  // Once per mount: a spent component is replaced before this mount draws it.
  const take = () => {
    if (spent) {
      spent = false;
      current = create(watched);
    }
    return current;
  };
  function Reloadable(props: P) {
    const [Body] = useState(take);
    return <Body {...props} />;
  }
  return Reloadable;
}
