"use client";

// The market's one category row (user 11-12): the exchange categories with 보석 and 장신구 in it,
// instead of separate top tabs. Order (user 12-05): 재련 재료, 보석, 장신구, then the other exchange
// categories, so the two auction boards are in view on phones without a swipe. The exchange categories switch in place on /market; 보석 and
// 장신구 are pages of their own (own URL, title and canonical), so picking one goes there, and
// on those pages an exchange category goes back to /market with it chosen.
//
// Every item is a link to where it leads (codex #1597 P2-3): open in a new tab, copy the link
// and a press before the page has woken all work. On /market a plain press on an exchange
// category switches in place instead (the board's own URL sync). The row is the same fixed
// list on the server and in the browser (P2-2). It scrolls as every such row does (OverflowRow,
// user 11-16): the chosen item in view from the first HTML (P2-1), ‹ › on a mouse, drag.
import { type CSSProperties, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AddSquare } from "@/components/ui/icons/add-square";
import { BookSquare } from "@/components/ui/icons/book-square";
import { Box } from "@/components/ui/icons/box";
import { Coffee } from "@/components/ui/icons/coffee";
import { Diamonds } from "@/components/ui/icons/diamonds";
import { Flash } from "@/components/ui/icons/flash";
import { Heart } from "@/components/ui/icons/heart";
import { HierarchySquare } from "@/components/ui/icons/hierarchy-square";
import { MagicStar } from "@/components/ui/icons/magic-star";
import { Tree } from "@/components/ui/icons/tree";
import { OverflowRow } from "@/components/ui/overflow-row";
import { cn } from "cn";
import { TAB_FALLBACK, isTabId, type TabId } from "@/lib/market/board";
import { fetchMarketTabs } from "@/lib/market/client";

// One Iconsax mark per category (decorative; the label names the tab).
const TAB_ICON: Record<string, ReactNode> = {
  REFINING: <MagicStar />,
  REFINING_EXTRA: <AddSquare />,
  ARK_GRID: <HierarchySquare />,
  WEAPON_EVOLUTION: <Flash />,
  ENGRAVING_BOOK: <BookSquare />,
  LIFE: <Tree />,
  BATTLE_ITEM: <Box />,
  FOOD: <Coffee />,
  AVATAR: <Diamonds />,
};

/** The auction-house boards, right after 재련 재료 in the row. */
export const AUCTION_CATEGORIES = [
  { value: "GEM", label: "보석", href: "/market/gems", icon: <Diamonds /> },
  { value: "ACCESSORY", label: "장신구", href: "/market/accessories", icon: <Heart /> },
] as const;
export type AuctionCategory = (typeof AUCTION_CATEGORIES)[number]["value"];

// The chosen item is the scroller's first scroll target (Chrome 133+), so it is in view from the first
// paint even before any script; 28px clear of the row's end fade. Other browsers: OverflowRow's inline script.
const INITIAL: CSSProperties = { scrollInitialTarget: "nearest", scrollMarginInline: 28 } as CSSProperties;

const item = cn(
  "relative inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 whitespace-nowrap select-none no-underline",
  // 44px to tap on phones, inside the list's 4px padding (A36); at least 40px wide, so an item drawn
  // before its label arrived keeps its tap area where it ends up (pill-tabs-late-part).
  "hit-44 min-w-10",
  "text-(length:--text-body) leading-none font-medium text-muted-foreground",
  "transition-[color,scale] duration-(--duration-fast) ease-(--ease-out)",
  "pointer-fine:not-aria-[current=page]:hover:text-foreground active:scale-[0.96]",
  // The chosen item: the face on a 1px --input ring (3:1 edge, WCAG 1.4.11), as the pill tabs draw it.
  "aria-[current=page]:bg-background aria-[current=page]:text-foreground aria-[current=page]:shadow-[0_0_0_1px_var(--input)]",
  "dark:aria-[current=page]:bg-secondary",
  "outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--ring)",
  "[&_svg]:size-4 [&_svg]:shrink-0",
);

export function MarketCategoryRow({
  value,
  onExchange,
}: {
  /** The chosen category: an exchange tab id, or GEM / ACCESSORY on those pages. */
  value: TabId | AuctionCategory;
  /** On /market: switch the exchange category in place. Elsewhere its link opens /market with it. */
  onExchange?: (tab: TabId) => void;
}) {
  // Only to leave out a category an api does not open (an answer without it). The names and order
  // are the fixed list, so the row is final from the first HTML and never changes after it.
  const tabs = useQuery({
    queryKey: ["market", "tabs"],
    queryFn: ({ signal }) => fetchMarketTabs(signal),
    staleTime: 10 * 60_000,
  });
  const live = tabs.data?.data.tabs.filter((t) => isTabId(t.tab)).map((t) => t.tab);

  // A new tab or window (modifier, middle button) is the browser's own; only a plain press is ours.
  const plain = (event: MouseEvent<HTMLAnchorElement>) =>
    !event.defaultPrevented && event.button === 0 && !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);
  const inPlace = (tab: TabId) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (!onExchange || !plain(event)) return;
    event.preventDefault();
    onExchange(tab);
  };

  const exchange = TAB_FALLBACK.map((t) => ({
    key: t.tab,
    label: t.label,
    icon: TAB_ICON[t.tab],
    href: `/market?tab=${t.tab}`,
    open: !live || live.includes(t.tab),
    onClick: inPlace(t.tab),
    prefetch: false,
  }));
  const auction = AUCTION_CATEGORIES.map((c) => ({
    key: c.value,
    label: c.label,
    icon: c.icon,
    href: c.href,
    open: true,
    onClick: undefined,
    prefetch: undefined,
  }));
  // 재련 재료 (REFINING, the /market default: readBoardQuery in lib/market/board.ts), then 보석 · 장신구, then the
  // rest: one fixed order on the server and in the browser, and the keyboard goes in the order drawn.
  const entries = [
    ...exchange.filter((e) => e.key === "REFINING"),
    ...auction,
    ...exchange.filter((e) => e.key !== "REFINING"),
  ];

  return (
    <OverflowRow
      as="nav"
      aria-label="시세 분류"
      data-slot="category-row"
      className="w-max max-w-full min-w-0 rounded-full bg-muted"
      reveal="[aria-current=page]"
      revealKey={value}
    >
      <div
        className={cn(
          "max-w-full overflow-x-auto overscroll-x-contain scroll-fade-x [--scroll-fade-size:28px]",
          "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
          // The chosen item, and a link reached by keyboard, rest clear of the end fade (OverflowRow);
          // on a mouse also clear of the ‹ › buttons (4px + 28px).
          "scroll-px-7 pointer-fine:scroll-px-9",
        )}
      >
        <ul className="m-0 flex w-max list-none gap-1 p-1">
          {entries.map((e) => {
            const current = e.key === value;
            const body = (
              <>
                {/* Below 360px the marks go (#2355): at 320 the row's first screen then holds 재련 재료 · 보석 ·
                    장신구 clear of the end fade. The label names the tab either way, and the tap area stays 44px. */}
                {e.icon && (
                  <span aria-hidden="true" className="inline-grid max-[360px]:hidden">
                    {e.icon}
                  </span>
                )}
                {e.label}
              </>
            );
            return (
              <li key={e.key} className="flex">
                {e.open ? (
                  <Link
                    href={e.href}
                    prefetch={e.prefetch}
                    className={item}
                    aria-current={current ? "page" : undefined}
                    style={current ? INITIAL : undefined}
                    // The page it is already on: a plain press does nothing (no reload).
                    onClick={current ? (event) => plain(event) && event.preventDefault() : e.onClick}
                  >
                    {body}
                  </Link>
                ) : (
                  // An api that does not open this category: kept in its place (the row never moves).
                  <span className={cn(item, "cursor-not-allowed opacity-40")} data-unavailable="" role="link" aria-disabled="true">
                    {body}
                    <span className="sr-only"> (지금 볼 수 없음)</span>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </OverflowRow>
  );
}
