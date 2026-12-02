import Link from "next/link";
import type { ReactNode } from "react";
import { CommandSearch } from "@/components/ui/command-search";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { DiscordLink } from "./discord-link";
import { KrakenMark } from "./kraken-mark";
import { SiteMenu, SiteNav } from "./site-nav";
import styles from "./site-header.module.css";

/**
 * One header for every page: brand, the site-wide menu, then a page slot on
 * the right (search, motion toggle, call to action). `fixed` keeps the home
 * hero layout, every other page uses a sticky bar. The Discord link and the
 * theme toggle sit at the far right (the system theme is the default, user decision 10-18).
 */
export function SiteHeader({
  children,
  fixed = false,
  className,
}: {
  children?: ReactNode;
  fixed?: boolean;
  className?: string;
}) {
  return (
    <header
      data-sticky-chrome
      className={[styles.header, className].filter(Boolean).join(" ")}
      data-fixed={fixed || undefined}
    >
      <Link href="/" className={`${styles.brand} hit-44`} aria-label="LOAKraken 홈" data-fp-label="LOAKraken">
        {/* The name before the mark in the page (CSS draws the mark on its
            left): the mark's long path split the first part of the page, and
            the name arriving after it widened the link (and its 44px target). */}
        <span>LOAKraken</span>
        <KrakenMark />
      </Link>
      <nav className={styles.nav} aria-label="주요 메뉴" data-site-nav="tabs">
        <SiteNav />
      </nav>
      {children && <div className={styles.slot}>{children}</div>}
      <DiscordLink />
      {/* Character search from any page (button, Ctrl K / ⌘K); the command
          bar loads on first open. */}
      <CommandSearch className={styles.search} />
      <ThemeToggle className={styles.theme} />
      {/* The phone menu last in the page, as it is drawn (900px and under; #1358). The tabs' nav above is hidden
          there, this one above 900px: one 주요 메뉴 at a time. */}
      <nav className={styles.menu} aria-label="주요 메뉴" data-site-nav="menu">
        <SiteMenu />
      </nav>
    </header>
  );
}
