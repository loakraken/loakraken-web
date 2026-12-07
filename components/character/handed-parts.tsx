"use client";

import { createContext, useContext } from "react";
import type { Take } from "@/lib/character/handed";

export { handedQueryFn, takeFor, type HandedParts } from "@/lib/character/handed";

// The parts the server handed on this load (lib/character/handed.ts), for the panels under CharacterView.
const none: Take = () => undefined;
const Handed = createContext<Take>(none);
export const HandedProvider = Handed.Provider;
export const useHanded = () => useContext(Handed);
