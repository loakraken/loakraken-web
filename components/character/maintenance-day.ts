"use client";

import { useQuery } from "@tanstack/react-query";
import { NEWS_PAGE_LIMIT, fetchNews, homeNewsKey, newsPageKey } from "@/lib/home/client";
import { upcomingMaintenance, type Notice } from "@/lib/home/model";

/**
 * Today's official maintenance notice, read only from what this page already holds (the home or news page's notices,
 * cached when the visitor came from there): never a request of its own (Wave C #20, PM 총괄 12-02). Not cached yet
 * (a direct visit): null, so the failure keeps its plain official-server copy. The same queries as those pages, held
 * off (enabled: false), so a later fetch there uses their own options.
 */
export function useMaintenanceToday(now: number | undefined): Notice | null {
  const home = useQuery({ queryKey: homeNewsKey, queryFn: ({ signal }) => fetchNews(signal), enabled: false });
  const page = useQuery({ queryKey: newsPageKey, queryFn: ({ signal }) => fetchNews(signal, NEWS_PAGE_LIMIT), enabled: false });
  const notices = home.data?.data.notices ?? page.data?.data.notices;
  if (!notices || now === undefined) return null;
  const upcoming = upcomingMaintenance(notices, now);
  return upcoming?.when === "today" ? upcoming.notice : null;
}
