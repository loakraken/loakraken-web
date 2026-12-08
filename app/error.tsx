"use client";

import { useEffect } from "react";
import { SiteHeader } from "@/components/site/site-header";
import { Button } from "@/components/ui/button";
import { isChunkError } from "@/lib/character/tab-errors";

/**
 * A page that failed (web #2540), in place of Next's own English screen, which took the header too. The header stays.
 * Its code did not come (offline, a chunk gone after a deploy): [새로고침] only, since a stale chunk heals only with a
 * fresh page. Anything else: [다시 시도] (the page asked for and drawn again) and [새로고침]. Parts that load on first
 * use keep their own failures (PartBoundary); this is for what is left.
 */
export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  const chunk = isChunkError(error);
  useEffect(() => {
    if (!chunk) console.error("[페이지] 그리지 못했어요", error);
  }, [error, chunk]);
  return (
    <>
      <SiteHeader />
      <main id="main" className="grid min-h-[60vh] content-center justify-items-center gap-5 px-6 py-16 text-center">
        <div role="alert" className="grid gap-2">
          <h1 className="text-(length:--text-heading-sm) font-semibold">
            {chunk ? "페이지를 불러오지 못했어요." : "페이지를 보여 주지 못했어요."}
          </h1>
          <p className="text-muted-foreground">
            {chunk ? "연결을 확인하고 새로고침해 주세요." : "다시 시도하거나 새로고침해 주세요."}
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          {!chunk && <Button onClick={() => retry()}>다시 시도</Button>}
          <Button variant={chunk ? "primary" : "outline"} onClick={() => window.location.reload()}>
            새로고침
          </Button>
        </div>
      </main>
    </>
  );
}
