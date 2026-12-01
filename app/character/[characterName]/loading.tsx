import Link from "next/link";
import { Suspense } from "react";
import { CharacterLoadingOrb } from "@/components/landing/route-state";
import styles from "@/components/landing/landing.module.css";

// The character page's loading screen, drawn by the server (#2218). As a client component it needed its own code
// first, so an in-app move whose code was not in yet drew nothing for a frame (the router puts the new path in before
// the page): the site footer stood at the top and the page arriving pushed it off (0.205 at 320). Server-drawn, the
// screen (a screen high) is there in that frame and the footer below it; only the orb waits for its code, in its own
// 64px cell.
export default function CharacterLoading() {
  return (
    <main className={styles.routeState} aria-busy="true">
      <span className={styles.orbBox}>
        <Suspense fallback={null}>
          <CharacterLoadingOrb />
        </Suspense>
      </span>
      <p role="status">캐릭터 정보를 조회하고 있어요.</p>
      <noscript>
        <p>캐릭터 조회 화면을 표시하려면 JavaScript를 켜 주세요. 검색으로 돌아가 예시 화면을 볼 수도 있어요.</p>
      </noscript>
      {/* The link is sized from its label at the start tag (data-fp-label): centred, a link drawn before
          its text widened from 42 to 142px when the text came (combat-aside-order:10 @320). */}
      <div className={styles.routeLinks}>
        <Link href="/" data-fp-label="검색으로 돌아가기">
          <span>검색으로 돌아가기</span>
        </Link>
      </div>
    </main>
  );
}
