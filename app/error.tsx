"use client";

import { useEffect } from "react";
import { cn } from "cn";
import { SiteHeader } from "@/components/site/site-header";
import { isChunkError } from "@/lib/character/tab-errors";

// The site's pill buttons (ui/button, md) as plain classes: this file ships with every page, and the Base UI button
// and its variant helper are on no other part of that shared path (#2560). 44px tall; the focus ring is the global
// :focus-visible rule, as for ui/button.
const pill =
  "inline-flex h-11 shrink-0 items-center justify-center rounded-full px-[22px] text-(length:--text-body) font-semibold whitespace-nowrap select-none transition-[background-color,border-color,color,transform,scale] duration-(--duration-fast) ease-(--ease-out) active:scale-(--press-scale)";
const primary = "bg-primary text-primary-foreground pointer-fine:hover:bg-primary-hover";
const outline = "border border-faint text-foreground pointer-fine:hover:bg-hover-surface";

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
          {!chunk && (
            <button type="button" className={cn(pill, primary)} onClick={() => retry()}>
              다시 시도
            </button>
          )}
          <button type="button" className={cn(pill, chunk ? primary : outline)} onClick={() => window.location.reload()}>
            새로고침
          </button>
        </div>
      </main>
    </>
  );
}
