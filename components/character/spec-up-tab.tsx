"use client";
// 스펙업 tab (PM-프론트 10-11 16:37 ⑤): loaded when the tab opens, like the
// simulator, so the other tabs do not carry it.
import { useContext, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import type { Character } from "@/lib/character/model";
import { positionOf } from "@/lib/character/detail";
import { fetchSpecUp, listBusyRetry, seatRetryDelay } from "@/lib/spec-up/client";
import { DEFAULT_SORT, specUpLead, specUpQuery } from "@/lib/spec-up/model";
import { parseFree } from "@/lib/spec-up/free-currencies";
import { reloadable } from "@/components/ui/reloadable";
import { Panel } from "./panel";
import { SpecUpPathEnabled } from "./tabs";
import styles from "./detail.module.css";

const loadGuide = () => import("./spec-up-guide");

// The guide's code is its own chunk, loaded once the page is up. Its failure reaches the tab's line, and a retry there
// asks for that code again (reloadable, #2536).
const Guide = reloadable(loadGuide, (load) =>
  dynamic(load, {
    ssr: false,
    loading: () => (
      <p className={styles.specUpLoading} role="status">
        스펙업 가이드를 준비하고 있어요…
      </p>
    ),
  }),
);


export function SpecUpTab({ data }: { data: Character }) {
  // The list and the guide's code are fetched side by side, and the guide
  // mounts only once the list is here, so it is laid out once, complete. A
  // list arriving after the guide was laid out during the tab panel's
  // entrance motion and counted as a layout shift.
  // A supporter has no combat-power model: their list is ranked by the
  // supporter score per 100,000 gold (api #722, 크라켄 점수 정렬 for a
  // supporter), so that list is the one asked for. An answer that is not
  // scored (an older backend, or no score for this character) keeps the one
  // plain line instead of a list of "not calculated" rows.
  // The same position the header shows (the api's, else read from the build).
  const supporter = positionOf(data) === "SUPPORT";
  const firstSort = supporter ? "KRAKEN" : DEFAULT_SORT;
  // The guide's own first query for this list (KRAKEN carries the cooldown-gem
  // choice, off at first), so the two share one cache entry and one request.
  const cooldown = supporter ? false : null;
  // 재화 가치 (api #1162): the chips the address holds when the tab opens (the guide's own field, same key), known
  // groups only. Kept from then on (#2033): this answer only says what runs for the character (supportOrderAvailable,
  // the supporter score), which no choice changes, so a press never asks this list again (it costs a list seat) and
  // the lead and the guide never wait for it.
  const params = useSearchParams();
  const [free] = useState(() => parseFree(params.get("free")));
  // Asks for the guide's code beside the list. A failure here is left to the guide's own load, which asks again and
  // brings it to the tab's line (not an unhandled rejection, #2536).
  useEffect(() => {
    loadGuide().catch(() => {});
  }, []);
  const list = useQuery({
    queryKey: specUpQuery(data.characterName, data.fetchedAt, firstSort, cooldown, free),
    queryFn: ({ signal }) => fetchSpecUp(data.characterName, firstSort, signal, cooldown, free),
    staleTime: 60_000,
    // The guide's rule for the same list (it starts this fetch first): a busy answer (SPEC_UP_LIST_BUSY, api #1146)
    // once more after its Retry-After; anything else as before.
    retry: listBusyRetry,
    retryDelay: seatRetryDelay,
    refetchOnWindowFocus: false,
  });
  // Once shown the guide stays: a retry clears the error while it runs, and
  // unmounting then would start the request again in a loop.
  const [shown, setShown] = useState(false);
  if (!shown && (list.data || list.error)) setShown(true);
  const answer = list.data?.data;
  const supporterScored = !!answer && answer.sort === "KRAKEN" && !answer.krakenSortUnavailableReason;
  // The lead sentence, drawn here so it is in the server HTML with the panel (#1858: it was the tab's LCP and
  // came only after the guide's code and the first answer, ~5s on a slow phone). A dealer's is known now; a
  // supporter's once their first answer (or its error) is in, as the guide was (the guide's pathOpen).
  const pathEnabled = useContext(SpecUpPathEnabled);
  const pathOpen = pathEnabled && (!supporter || answer?.supportOrderAvailable === true);
  // A supporter's sentence waits for their first answer on purpose (it depends on supportOrderAvailable), so it is
  // not in the server HTML. An unknown role (positionOf null) is asked and shown the dealer list (supporter false),
  // so the dealer sentence describes what is on screen (PM-프론트 11-21, #1862).
  const lead = !supporter || shown ? specUpLead({ supporter, pathOpen, pathEnabled }) : null;
  if (supporter && answer && !supporterScored)
    return (
      <Panel title="스펙업 가이드" wide>
        <p className={styles.specUpSupporter}>
          <strong>서포터 스펙업은 준비 중이에요.</strong> 서포터 점수 계산이 들어오면 후보를 보여 드릴게요.
        </p>
      </Panel>
    );
  return (
    <Panel title="스펙업 가이드" wide>
      <div className={styles.specUpBody}>
        {lead && <p className={styles.simulatorLead}>{lead}</p>}
        {shown ? (
          <Guide data={data} supporter={supporter} firstFree={free} />
        ) : (
          <p className={styles.specUpLoading} role="status">
            스펙업 가이드를 준비하고 있어요…
          </p>
        )}
      </div>
    </Panel>
  );
}
