"use client";

// Server flags the character page hands down as contexts. They live here, not in the panels that read them, so the
// page shell can provide them without loading those panels' code on every tab.
import { createContext } from "react";

/**
 * Whether this deployment shows the receipt (RECEIPT_TOOL, decided by the
 * server page): when off the panel is never drawn, so the roster tab does not
 * show a loading box that then disappears.
 */
export const ReceiptEnabled = createContext(true);

/** WEB_PAUSED_TOOLS lists card-collection on this deployment (server flag, 2부 day; character page → CharacterView). */
export const CardsPaused = createContext(false);

/** CRIT_SPEED_TOOL (server flag): off leaves the calculator out of the menu. */
export const CritSpeedEnabled = createContext(true);
