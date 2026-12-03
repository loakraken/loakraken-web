import type { Metadata } from "next";
import { SITE_NAME } from "@/lib/site";

type Robots = { index: boolean; follow?: boolean };

/**
 * One page's metadata (Wave C #10, SEO baseline P1-1): its title and description, its canonical address, and the
 * same title and description in openGraph and twitter. The root layout's openGraph/twitter carry the home's text,
 * which every page used to share when a link was posted; each page now sends its own.
 *
 * - `title`: the page's short title; the browser tab gets the layout's '%s | LOAKraken', and so do the share cards.
 * - `path`: the route's own path only (never a query string): the canonical and og:url.
 * - `robots` with index false: a page kept out of search keeps its robots rule and gets NO canonical and NO og:url,
 *   so nothing makes it look like an address to index (PM 총괄 12-02).
 * - `absolute`: the title is used as it is, without the layout's ' | LOAKraken' (a title that already names the site or
 *   says what it is, Wave C #11), in the tab and the share cards alike.
 * - `description` left out: the layout's (the site's) stays, and Next fills the share cards' description from it
 *   (the e2e checks og/twitter description = the meta description on every route).
 */
export function pageMetadata({
  title,
  description,
  path,
  robots,
  images,
  absolute = false,
}: {
  title: string;
  absolute?: boolean;
  description?: string;
  path?: string;
  robots?: Robots;
  images?: NonNullable<Metadata["openGraph"]>["images"];
}): Metadata {
  if (path !== undefined && !/^\/[^?#]*$/.test(path)) throw new Error(`pageMetadata: a path only, no query or hash: ${path}`);
  const indexable = robots?.index !== false;
  const shared = absolute ? title : `${title} | ${SITE_NAME}`;
  const url = indexable && path ? path : undefined;
  return {
    title: absolute ? { absolute: title } : title,
    ...(description !== undefined && { description }),
    ...(url && { alternates: { canonical: url } }),
    ...(robots && { robots }),
    openGraph: {
      siteName: SITE_NAME,
      locale: "ko_KR",
      type: "website",
      title: shared,
      ...(description !== undefined && { description }),
      ...(url && { url }),
      ...(images !== undefined && { images }),
    },
    twitter: { card: "summary", title: shared, ...(description !== undefined && { description }) },
  };
}
