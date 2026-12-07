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
import { before, CHARACTER_SHELL_BUDGET_MS, deadline } from "@/lib/character/shell-budget";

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
  // One set of backend requests per load, whichever way the page goes (#2437): a quick character goes out in the first
  // HTML; a slow one (a first read through the official server) gets the loading screen while the same requests run.
  // The character and the rank decide which (PM 총괄 12-07, web #2455 review): the rank sizes the first screen on wide
  // layouts (see arrived), so the page goes out at once only when both came within the wait. The roster and card
  // record never hold it back: they go in when they came by then, otherwise their panels ask for them.
  const wait = deadline(CHARACTER_SHELL_BUDGET_MS);
  const character = getCharacter(name);
  const parts = load(name, tab, cardsPaused);
  const quick = await before(Promise.all([character, parts[0]]), wait.done);
  // Both ways give the page one shape (the boundary, then the character): a tab switch is a server render too, and
  // it can go the other way than the render before it (web #2498). Shapes that differ made React build the whole
  // character view anew on that switch: the tabs already shown were forgotten (a chart drew again) and its state reset.
  if (quick) {
    const ready = await arrived(parts, wait.done);
    wait.cancel();
    return (
      <Suspense fallback={<CharacterLoading />}>
        <Character name={name} result={quick.value[0]} parts={ready} asked={parts} />
      </Suspense>
    );
  }
  return (
    <Suspense fallback={<CharacterLoading />}>
      <LateCharacter name={name} character={character} parts={parts} />
    </Suspense>
  );
}

type Result<F extends (...args: never[]) => Promise<unknown>> = Awaited<ReturnType<F>>;
type Parts = readonly [Promise<Result<typeof getRank>>, Promise<Result<typeof getSiblings>> | null, Promise<Result<typeof getCardCollection>> | null];
type Arrived = readonly [Result<typeof getRank> | null, Result<typeof getSiblings> | null, Result<typeof getCardCollection> | null];

/**
 * The rank always (its own 1s cap; PM 총괄 12-07, web #2455 review): on wide screens its panel tops the summary
 * column, and only its answer says how tall the panel is (the ranked boxes or the one-line not-observed note), so a
 * page without it could shift by ~700px. On the quick path it is already in; past the loading screen the content
 * waits for it as develop did. The roster and card record go in if they came by the time the page goes out (the
 * later of `done` and the rank); one that did not is handed to its panel (see handed).
 */
async function arrived(parts: Parts, done: Promise<unknown>): Promise<Arrived> {
  const [rank, siblings, cards] = parts;
  const out = Promise.all([done, rank]);
  const one = async <T,>(part: Promise<T> | null) => (part ? ((await before(part, out))?.value ?? null) : null);
  return Promise.all([rank, one(siblings), one(cards)]);
}

/** What each part answered, once it has: read by the slow path the moment the character and the rank are in. */
const answered = new WeakMap<Promise<unknown>, { value: unknown }>();

/** Marks a part handled from the start: on the slow path nothing awaits it until the character is in, and a part
 *  that rejects before then (a request-context read that rethrows) must not be an unhandled rejection. Whoever
 *  awaits it later still sees the rejection. Its answer is noted as it comes (answered). */
const started = <P extends Promise<unknown> | null>(part: P): P => {
  part?.then((value) => answered.set(part, { value }), () => {});
  return part;
};

/** The part's answer if it has already come, else null (it is handed to its panel). */
const answeredNow = <T,>(part: Promise<T> | null): T | null => (part ? ((answered.get(part)?.value as T | undefined) ?? null) : null);

function load(name: string, tab: string | string[] | undefined, cardsPaused: boolean): Parts {
  const parts = [
    // The rank panel sits in the first screen on wide layouts; painting it
    // after a client fetch made it the late LCP element (web #246). A rank
    // past the 150ms wait sends the page through the loading screen, whose
    // content waits for it up to this cap (arrived); past it the panel asks.
    getRank(name, AbortSignal.timeout(1_000)),
    // Opened on the 원정대 tab: the roster list comes in the first HTML, so it
    // does not push the titles and receipt panels down when it arrives (CLS).
    tab === "siblings" ? getSiblings(name, AbortSignal.timeout(1_000)) : null,
    // The combat tab's 원정대 카드 기록 (in the cards panel): drawn after a
    // client fetch it grew by ~360px and, on one-column screens, moved every
    // panel under it (#1043). In the first HTML it is there from the start;
    // one not in by the time the page goes out is fetched by the panel.
    // Not while WEB_PAUSED_TOOLS lists card-collection (2부 day): the panel says why, with no call.
    (!tab || tab === "combat") && !cardsPaused ? getCardCollection(name, AbortSignal.timeout(1_000)) : null,
  ] as const;
  return [started(parts[0]), started(parts[1]), started(parts[2])] as const;
}

type CharacterResult = Awaited<ReturnType<typeof getCharacter>>;

/** The page once the character is in: past the loading screen (a slow answer), with the rank (its own 1s cap) and the
 *  roster and card record that had answered by the moment both were in; the rest are handed to their panels. */
async function LateCharacter({ name, character, parts }: { name: string; character: Promise<CharacterResult>; parts: Parts }) {
  const [result, rank] = await Promise.all([character, parts[0]]);
  return <Character name={name} result={result} parts={[rank, answeredNow(parts[1]), answeredNow(parts[2])]} asked={parts} />;
}

/**
 * A part asked for but not in the first HTML goes down the same response once it answers (a promise prop), and its
 * panel takes it instead of asking the backend again (handed-parts.tsx): one request per part per load (web #2455
 * review). It settles to null when the server's request failed or passed its 1s cap; the panel then asks on its own.
 */
function handed<E>(part: Promise<{ ok: true; envelope: E } | { ok: false }> | null, got: unknown): Promise<E | null> | undefined {
  if (!part || got) return undefined;
  return part.then((answer) => (answer.ok ? answer.envelope : null), () => null);
}

function Character({
  name,
  result,
  parts: [rank, siblings, cards],
  asked,
}: {
  name: string;
  result: CharacterResult;
  parts: Arrived;
  asked: Parts;
}) {
  const cardsPaused = isToolPaused("card-collection");
  // Request-time snapshot in a dynamic Server Component, shared with hydration.
  // eslint-disable-next-line react-hooks/purity
  const renderedAt = Date.now();
  const client = new QueryClient();
  if (result.ok)
    client.setQueryData(["character", name], result.envelope, {
      updatedAt: renderedAt,
    });
  if (result.ok && rank?.ok)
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
        rankMissing={result.ok && rank?.ok === false && rank.error.code === "STATS_CHARACTER_NOT_OBSERVED"}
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
        handed={result.ok ? { siblings: handed(asked[1], siblings), cards: handed(asked[2], cards) } : undefined}
      />
    </HydrationBoundary>
  );
}
