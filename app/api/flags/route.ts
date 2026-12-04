import { NextResponse } from "next/server";
import type { NavFlags } from "@/components/site/nav-data";
import { isAccessorySearchEnabled, isBraceletSimEnabled, isCombatPowerEnabled, isCritSpeedEnabled, isHellRewardEnabled, isPriceAlertsEnabled, pausedTools } from "@/lib/tools/flags";
import { pausedPaths } from "@/lib/paused-tools";

// Per request: the flags come from this deployment's environment.
export const dynamic = "force-dynamic";

/** Runtime flags for the site menu (web #237). */
export function GET() {
  const flags: NavFlags = {
    critSpeed: isCritSpeedEnabled(),
    combatPower: isCombatPowerEnabled(),
    accessorySearch: isAccessorySearchEnabled(),
    priceAlerts: isPriceAlertsEnabled(),
    hellReward: isHellRewardEnabled(),
    braceletSim: isBraceletSimEnabled(),
    // WEB_PAUSED_TOOLS (2부 day): the pages the site menu leaves out (the hub tab rows keep them, PM 총괄 12-04).
    paused: pausedPaths(pausedTools()),
  };
  return NextResponse.json(flags, { headers: { "Cache-Control": "private, max-age=300" } });
}
