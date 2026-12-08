import type { Metadata } from "next";
import { headers } from "next/headers";
import { CSPProvider } from "@base-ui/react/csp-provider";
import { NonceProvider } from "@/components/site/nonce";
import { Geist_Mono } from "next/font/google";
import localFont from "next/font/local";

import "./globals.css";
import Providers from "./providers";
import { SITE_NAME, siteUrl } from "@/lib/site";
import { siteVerification } from "@/lib/site-verification";
import { themeInitScript } from "@/components/ui/theme-toggle";
import { ThemeKeeper } from "@/components/ui/theme-keeper";
import { earlyClickScript } from "@/lib/early-clicks";
import { homeDeferScript } from "@/lib/home/defer-script";
import { SiteLegal } from "@/components/site/site-legal";
import { PerRoute } from "@/components/site/per-route";
import { NavPending } from "@/components/site/nav-pending";
import { ItemSheetHost } from "@/components/ui/item-sheet-host";

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Pretendard Variable subset (KS X 1001 Hangul + ASCII, wght 400–700),
// renamed Kraken Sans per the OFL Reserved Font Name; licence in app/fonts.
// One preloaded file, so text re-lays out at most once (#300). No generated
// Arial fallback: it has no Hangul, so every glyph would go through system
// fallback lookup; the --font-ui stack names the system Hangul faces instead.
// display "optional": if the file is not there within the short block period,
// this visit keeps the system face and the cached file is used from the next
// page on — never a swap mid-read (with "fallback" a late file re-laid out
// text and tables by 26–48px, CLS 0.16 on /privacy; checklist A6).
const kraken = localFont({
  src: "./fonts/kraken-sans.woff2",
  variable: "--font-kraken",
  weight: "400 700",
  display: "optional",
  adjustFontFallback: false,
});

// The Korean name "로아크라켄" once in the home title and description, so a
// search for it finds the site (marketing spec 10-31); page titles keep
// "%s | LOAKraken" only.
const TITLE = "LOAKraken(로아크라켄) — 로스트아크 캐릭터 검색·시세·성장 도구";
const DESCRIPTION =
  "로아크라켄(LOAKraken)에서 로스트아크 캐릭터를 검색해 장비·각인·아크 그리드와 크라켄 점수를 확인하고, 거래소·경매장 시세와 스펙업·재련 계산기를 이용할 수 있습니다.";

// Base URL per request (SITE_URL); pages rendered at build time get the
// production domain. Each page sets its own canonical.
export function generateMetadata(): Metadata {
  return {
    metadataBase: new URL(siteUrl()),
    title: { default: TITLE, template: "%s | LOAKraken" },
    description: DESCRIPTION,
    applicationName: SITE_NAME,
    openGraph: {
      siteName: SITE_NAME,
      locale: "ko_KR",
      type: "website",
      title: TITLE,
      description: DESCRIPTION,
    },
    twitter: { card: "summary", title: TITLE, description: DESCRIPTION },
    // Ownership tags from the server env, production only (none when unset).
    verification: siteVerification(),
  };
}

export default async function RootLayout({ children }: Readonly<{
  children: React.ReactNode;
}>) {
  // This request's CSP nonce (proxy.ts): without it the browser blocks the
  // inline scripts below. Reading it renders every page per request.
  const request = await headers();
  const nonce = request.get("x-nonce") ?? undefined;
  // The page this document was first served for (proxy.ts). The layout is not rendered again on a move inside the site.
  const home = request.get("x-lk-path") === "/";
  return (
    // The pre-paint script sets data-theme before hydration (stored dark choice).
    <html lang="ko" className={`${geistMono.variable} ${kraken.variable}`} suppressHydrationWarning>
      {/* The inline scripts open <body> instead of sitting in <head>: in
          <head> React had to hydrate them among the tags Next streams there
          (metadata, preloads), and when hydration started before a late
          preload landed it lost its place at <meta charset> and rebuilt the
          page (React #418 on /tools after another page, web #599). Here they
          still run before any of the page is parsed or painted. */}
      <body className="antialiased">
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: earlyClickScript }} />
        {/* The home's card deferral, before its cards are parsed (lib/home/defer-script.ts). */}
        {home && <script nonce={nonce} dangerouslySetInnerHTML={{ __html: homeDeferScript }} />}
        {/* Base UI's own inline scripts (the tab indicator placed before
            hydration) take the nonce from here. */}
        <CSPProvider nonce={nonce}>
          <NonceProvider nonce={nonce}>
            <ThemeKeeper />
            <NavPending />
            {/* The page's room, a screen high at least (#2218): an in-app move puts the new path in a frame before
                the page (its code still coming), and with nothing above it the footer stood at the top and the page
                arriving pushed it off (0.205 at 320). Held here, the footer starts below the fold in that frame and
                the page grows into the room. A page shorter than the screen has the footer one scroll away. */}
            <div className="page-room">
              <Providers>{children}</Providers>
            </div>
            {/* The one bottom sheet item cards open in on a touch press (nothing until then). */}
            <ItemSheetHost />
            <PerRoute>
              <SiteLegal />
            </PerRoute>
          </NonceProvider>
        </CSPProvider>
      </body>
    </html>
  );
}
