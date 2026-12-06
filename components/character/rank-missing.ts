"use client";

import { createContext } from "react";

/**
 * The server already asked for the rank while drawing the page, and the answer was "not in the rank collection yet"
 * (404 STATS_CHARACTER_NOT_OBSERVED). The rank panel then starts with that line instead of the ranked boxes' room
 * (~818 px that dropped to ~100 px under the reader when the same 404 came back). The browser still asks once, as
 * before: the same 404 changes nothing, and a rank that came in since is still shown. False when the server had no
 * answer (it gave up after 1 s).
 */
export const RankMissing = createContext(false);
