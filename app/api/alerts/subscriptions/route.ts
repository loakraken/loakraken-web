import { toResponse } from "@/lib/api/respond";
import { parseSubscribeBody } from "@/lib/alerts/model";
import { requestSubscribe } from "@/lib/alerts/model.backend";
import { guard, invalid, jsonBody, origin } from "@/lib/alerts/server";

// POST only, from this site's own page: the browser's push subscription in,
// the subscription id and its manage token out (shown once).
export async function POST(request: Request) {
  const blocked = guard(request, true);
  if (blocked) return blocked;
  const read = await jsonBody(request);
  if ("refused" in read) return read.refused;
  const body = parseSubscribeBody(read.body);
  if (!body) return invalid();
  return toResponse(await requestSubscribe(body, origin(), { signal: request.signal }));
}
