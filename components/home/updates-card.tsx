// Home 'LOAKraken 업데이트' (absorption row N47): the latest notes of our own patch notes (LOAKraken 개발자 노트), with
// NEW on the ones from the last 7 days. The list and the time come from the server render, so the card is whole in
// the first HTML and nothing in it changes after hydration (no shift).
import Link from "next/link";
import { ChevronRight } from "@/components/ui/icons";
import { isNewUpdate, updateDay, type HomeUpdate } from "@/lib/home/updates";
import styles from "./home.module.css";

export function UpdatesCard({
  updates,
  renderedAt,
}: {
  updates: readonly HomeUpdate[];
  renderedAt?: number;
}) {
  // No notes (a deployment without the files): no card, rather than an empty box.
  if (updates.length === 0) return null;
  return (
    <section className={styles.panel} aria-labelledby="updates-heading">
      <div className={styles.panelHead}>
        <h2 id="updates-heading">LOAKraken 업데이트</h2>
        <Link href="/news?tab=dev" className={styles.more}>
          전체 보기 <ChevronRight size={14} aria-hidden="true" />
        </Link>
      </div>
      <ol className={styles.updates}>
        {updates.map((update) => {
          const fresh =
            renderedAt != null && isNewUpdate(update.date, renderedAt);
          return (
            <li key={update.slug}>
              <Link href={`/news/dev-notes/${update.slug}`}>
                <time dateTime={update.date}>{updateDay(update.date)}</time>
                <span>{update.title}</span>
                {fresh && (
                  <b>
                    NEW<span className={styles.srOnly}> · 최근 7일</span>
                  </b>
                )}
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
