"use client";

import { createContext } from "react";
import type { SimRemovable } from "@/lib/combat-power/removed-kinds";

/** WEB_REMOVED_KINDS on this deployment (server flag, 2부 day): the simulator kinds hidden. Empty: none. */
export const SimRemovedKinds = createContext<readonly SimRemovable[]>([]);
