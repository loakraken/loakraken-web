import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { dehydrate, HydrationBoundary, QueryClient } from "@tanstack/react-query";
import { ClassBuildsView } from "@/components/stats/class-builds-view";
import { webRemovedKinds } from "@/lib/tools/flags";
import {
  classBuildCellsKey,
  classBuildsKey,
  classBuildTopKey,
  classStatsDescription,
  dropGoneStats,
  parseClassBuildsQuery,
  parseSkillParam,
} from "@/lib/stats/class-builds";
import { getClassBuildCells, getClassBuilds, getClassBuildTop } from "@/lib/stats/server";
import { parseCompareCharacter } from "@/lib/stats/build-compare";
import { pageMetadata } from "@/lib/seo/page-metadata";

type Props = {
  params: Promise<{ className: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const className = decodeURIComponent((await params).className);
  return pageMetadata({
    title: `${className} 직업 통계`,
    description: classStatsDescription(className, webRemovedKinds()),
    path: `/stats/classes/${encodeURIComponent(className)}`,
  });
}

export default async function ClassBuildsPage({ params, searchParams }: Props) {
  const className = decodeURIComponent((await params).className);
  const raw = await searchParams;
  const search = new URLSearchParams();
  // A key may come more than once (two engraving or bracelet fixes, as the page writes them): keep every value.
  for (const [key, value] of Object.entries(raw)) for (const one of [value ?? []].flat()) search.append(key, one);
  const removed = webRemovedKinds();
  const parsed = parseClassBuildsQuery(className, search, removed);
  if (!parsed) notFound();
  let query = parsed;
  // 대세 빌드 비교 (M26): the character to compare, when the address names one.
  const compare = parseCompareCharacter(search.get("character"));
  const cellsQuery = compare ? { className: query.className, characterName: compare, activeDays: query.activeDays } : null;
  // The sections (and the character's cells) come in the first HTML (no
  // shift when they land); a slow backend gives up after 1s and the client
  // fetches as before.
  const [firstResult, cells, firstTop] = await Promise.all([
    getClassBuilds(query, AbortSignal.timeout(1_000)),
    cellsQuery ? getClassBuildCells(cellsQuery, AbortSignal.timeout(1_000)) : null,
    getClassBuildTop(query, AbortSignal.timeout(1_000)),
  ]);
  // 2부: an old link's fix on a stat the answer no longer lists (제압 …) is taken out here and asked again, so the
  // first HTML already counts without it and says so (not empty sections that fill in after hydration, A7).
  let [result, top] = [firstResult, firstTop];
  const dropped = result.ok ? dropGoneStats(query.fix, result.envelope.data?.combatStats) : { fix: query.fix, gone: [] };
  if (dropped.gone.length) {
    query = { ...query, fix: dropped.fix };
    [result, top] = await Promise.all([
      getClassBuilds(query, AbortSignal.timeout(1_000)),
      getClassBuildTop(query, AbortSignal.timeout(1_000)),
    ]);
  }
  // eslint-disable-next-line react-hooks/purity
  const fetchedAt = Date.now();
  const client = new QueryClient();
  if (result.ok) client.setQueryData(classBuildsKey(query), result.envelope, { updatedAt: fetchedAt });
  if (top.ok) client.setQueryData(classBuildTopKey(query), top.envelope, { updatedAt: fetchedAt });
  if (cellsQuery && cells?.ok) client.setQueryData(classBuildCellsKey(cellsQuery), cells.envelope, { updatedAt: fetchedAt });
  // Not recorded: said in the first HTML too (an error is not carried by the
  // query cache, and "loading" then the two-line notice moved the cards, A6).
  const compareMissing = !!cells && !cells.ok && cells.error.code === "CHARACTER_NOT_CACHED";
  return (
    <HydrationBoundary state={dehydrate(client)}>
      <ClassBuildsView
        initial={query}
        initialSkill={parseSkillParam(search.get("skill"))}
        compare={compare}
        compareMissing={compareMissing}
        removed={removed}
        initialGone={dropped.gone}
      />
    </HydrationBoundary>
  );
}
