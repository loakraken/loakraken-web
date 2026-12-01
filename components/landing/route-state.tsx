"use client";

import { useTheme } from "@/components/ui/theme-toggle";
import { LandingMotion, useLandingMotion } from "./motion";
import { Orb, orbColor } from "./orb";

function LoadingOrb() {
  const { enabled } = useLandingMotion();
  const theme = useTheme();
  // The server's HTML carries the orb's still frame (Orb, until thinking-orbs is in): on a direct load this
  // screen is the fallback of a page still on its way, which React never hydrates, so the still stays for the
  // whole wait. A screen the browser renders itself (in-app navigation) draws the canvas once the library is in.
  return <Orb state="searching" size={64} theme={theme} color={orbColor(theme)} paused={!enabled} aria-label="캐릭터 조회 중" />;
}

/**
 * The character loading screen's orb, its only part that needs this code. The screen around it is drawn by the server
 * (app/character/[characterName]/loading.tsx), so an in-app move whose code is not in yet still draws the screen.
 */
export function CharacterLoadingOrb() {
  return (
    <LandingMotion>
      <LoadingOrb />
    </LandingMotion>
  );
}
