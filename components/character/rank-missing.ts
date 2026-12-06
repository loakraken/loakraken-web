"use client";

import { createContext } from "react";

/**
 * The server already asked for the rank while drawing the page, and the answer was "not in the rank collection yet"
 * (404 STATS_CHARACTER_NOT_OBSERVED). The rank panel then starts with that line instead of the ranked boxes' room
 * (~818 px that dropped to ~100 px under the reader when the same 404 came back), and neither the panel nor the
 * banner asks again: the answer would be the same. False when the server had no answer (it gave up after 1 s).
 */
export const RankMissing = createContext(false);
