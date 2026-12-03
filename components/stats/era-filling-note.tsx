import styles from "./stats.module.css";

/**
 * 2부 day (api loakraken/loakraken#1325): the api starts a new data era, so rankings and stats start over and fill up
 * as characters are seen again. One line in the page's hero while ERA_FILLING_NOTICE is on (PM 총괄 12-04): the
 * rankings say 순위, /stats says 통계 (it shows distributions and shares, not ranks). It comes with the first HTML (a
 * server switch read per request), so nothing below it moves.
 */
export function EraFillingNote({ what }: { what: "순위" | "통계" }) {
  return (
    <p className={styles.eraNote} role="note">
      {/* One text node (a split one gets <!-- --> markers in the first HTML). */}
      {`2부 개편 뒤 기록을 새로 모으고 있어 ${what}가 채워지는 데 시간이 걸려요.`}
    </p>
  );
}
