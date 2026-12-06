import {
  isArkGemSimEnabled,
  isGemRankingEnabled,
  isArmorCpSimEnabled,
  isArmoryPageEnabled,
  isCharacterEfficiencyEnabled,
  isCharacterIndexingEnabled,
  isCombatPowerEnabled,
  isCritSpeedEnabled,
  isKarmaSimEnabled,
  isReceiptEnabled,
  isSettingCheckEnabled,
  isSpecUpEnabled,
  isSpecUpPathEnabled,
  isSpecUpAvatarGradeEnabled,
  specUpParts,
  isGuildTabEnabled,
  isRankHistoryEnabled,
  isTitleStatsEnabled,
  isToolPaused,
  simRemovedKinds,
} from "@/lib/tools/flags";
import type { Metadata } from "next";
import {
  dehydrate,
  HydrationBoundary,
  QueryClient,
} from "@tanstack/react-query";
import { CharacterView } from "@/components/character/character-view";
import { normalizeCharacterName } from "@/lib/character/model";
import { headers } from "next/headers";
import { getCardCollection, getCharacter, getPublicSummary, getRank, getSiblings } from "@/lib/character/server";
import { indexableSummary, isSearchBot, summaryLine } from "@/lib/character/public-summary";
import { BotSummary } from "@/components/character/bot-summary";
import { byokEnabled } from "@/lib/byok/server";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { Suspense } from "react";
import { CharacterLoading } from "@/components/landing/route-state";
import { CHARACTER_SHELL_BUDGET_MS, within } from "@/lib/character/shell-budget";

export const dynamic = "force-dynamic";
const decodeName = (raw: string) => {
  try {
    return normalizeCharacterName(decodeURIComponent(raw));
  } catch {
    return normalizeCharacterName(raw);
  }
};

// One canonical URL however the name was encoded in the request (ops O-6).
export async function generateMetadata({
  params,
}: {
  params: Promise<{ characterName: string }>;
}): Promise<Metadata> {
  const name = decodeName((await params).characterName);
  // Indexed only with CHARACTER_INDEXING on and a summary the backend marks
  // indexable (cache only, no official call); otherwise noindex as before.
  const enabled = isCharacterIndexingEnabled();
  const summary = indexableSummary(enabled, enabled && name ? await getPublicSummary(name) : null);
  // Robots as before; a noindex page gets no canonical and no og:url (pageMetadata), so it never looks indexable.
  return pageMetadata({
    title: name ? `${name} · 캐릭터 정보` : "캐릭터 정보",
    ...(summary && { description: `${summary.characterName} · ${summaryLine(summary)}` }),
    path: `/character/${encodeURIComponent(name)}`,
    robots: summary ? { index: true, follow: true } : { index: false, follow: false },
  });
}

export default async function CharacterPage({
  params,
  searchParams,
}: {
  params: Promise<{ characterName: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const name = decodeName((await params).characterName);
  // A search bot gets the cache page only (never an official call), and only
  // while indexing is on; a person always gets the live page.
  if (isCharacterIndexingEnabled() && isSearchBot((await headers()).get("user-agent")))
    return <BotSummary name={name} summary={indexableSummary(true, await getPublicSummary(name))} />;
  const { tab } = await searchParams;
  const cardsPaused = isToolPaused("card-collection");
  // One set of backend requests per load, whichever way the page goes (#2437): a quick answer goes out in the first
  // HTML; a slow one (a first read through the official server) gets the loading screen while the same requests run.
  const loading = load(name, tab, cardsPaused);
  const quick = await within(loading, CHARACTER_SHELL_BUDGET_MS);
  if (quick) return <Character name={name} loaded={quick.value} />;
  return (
    <Suspense fallback={<CharacterLoading />}>
      <LateCharacter name={name} loading={loading} />
    </Suspense>
  );
}

type Loaded = Awaited<ReturnType<typeof load>>;

function load(name: string, tab: string | string[] | undefined, cardsPaused: boolean) {
  return Promise.all([
    getCharacter(name),
    // The rank panel sits in the first screen on wide layouts; painting it
    // after a client fetch made it the late LCP element (web #246). A slow
    // rank gives up after 1s and the panel fetches it as before.
    getRank(name, AbortSignal.timeout(1_000)),
    // Opened on the 원정대 tab: the roster list comes in the first HTML, so it
    // does not push the titles and receipt panels down when it arrives (CLS).
    tab === "siblings" ? getSiblings(name, AbortSignal.timeout(1_000)) : null,
    // The combat tab's 원정대 카드 기록 (in the cards panel): drawn after a
    // client fetch it grew by ~360px and, on one-column screens, moved every
    // panel under it (#1043). In the first HTML it is there from the start;
    // a slow answer gives up after 1s and the panel fetches as before.
    // Not while WEB_PAUSED_TOOLS lists card-collection (2부 day): the panel says why, with no call.
    (!tab || tab === "combat") && !cardsPaused ? getCardCollection(name, AbortSignal.timeout(1_000)) : null,
  ]);
}

/** The page once the character is in: past the loading screen (a slow answer). */
async function LateCharacter({ name, loading }: { name: string; loading: Promise<Loaded> }) {
  return <Character name={name} loaded={await loading} />;
}

function Character({ name, loaded: [result, rank, siblings, cards] }: { name: string; loaded: Loaded }) {
  const cardsPaused = isToolPaused("card-collection");
  // Request-time snapshot in a dynamic Server Component, shared with hydration.
  // eslint-disable-next-line react-hooks/purity
  const renderedAt = Date.now();
  const client = new QueryClient();
  if (result.ok)
    client.setQueryData(["character", name], result.envelope, {
      updatedAt: renderedAt,
    });
  if (result.ok && rank.ok)
    client.setQueryData(["character-rank", name], rank.envelope, { updatedAt: renderedAt });
  if (result.ok && cards?.ok)
    client.setQueryData(["card-collection", name], cards.envelope, { updatedAt: renderedAt });
  // The tab keys the roster by the character's own name from the response.
  if (result.ok && siblings?.ok)
    client.setQueryData(["siblings", result.envelope.data.characterName], siblings.envelope, {
      updatedAt: renderedAt,
    });
  return (
    <HydrationBoundary state={dehydrate(client)}>
      <CharacterView
        key={name}
        name={name}
        initialError={result.ok ? undefined : result.error}
        renderedAt={renderedAt}
        receipt={isReceiptEnabled()}
        cardsPaused={cardsPaused}
        rankMissing={result.ok && !rank.ok && rank.error.code === "STATS_CHARACTER_NOT_OBSERVED"}
        settingCheck={isSettingCheckEnabled()}
        armoryPage={isArmoryPageEnabled()}
        simulator={isCombatPowerEnabled()}
        karmaSim={isKarmaSimEnabled()}
        armorSim={isArmorCpSimEnabled()}
        gemSim={isArkGemSimEnabled()}
        gemRanking={isGemRankingEnabled()}
        specUp={isSpecUpEnabled()}
        specUpPath={isSpecUpPathEnabled()}
        specUpAvatar={isSpecUpAvatarGradeEnabled()}
        specUpParts={specUpParts()}
        titleStats={isTitleStatsEnabled()}
        critSpeed={isCritSpeedEnabled()}
        guildTab={isGuildTabEnabled()}
        rankHistory={isRankHistoryEnabled()}
        characterEfficiency={isCharacterEfficiencyEnabled()}
        byok={byokEnabled()}
        simRemovedKinds={simRemovedKinds()}
      />
    </HydrationBoundary>
  );
}
