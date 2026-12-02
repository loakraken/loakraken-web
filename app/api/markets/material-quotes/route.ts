import { quoteMaterials, toResponse } from "@/lib/market/server";
import { readBoundedJson, tooLarge } from "@/lib/api/body-cap";
import { isSameSite } from "@/lib/api/same-site";

export async function POST(request: Request) {
  // Only this site's own pages: a form or script on another site must not spend the visitor's limit.
  if (!isSameSite(request))
    return toResponse({ ok: false, error: { code: "INVALID_REQUEST", status: 403 } });
  if (!request.headers.get("content-type")?.includes("application/json"))
    return toResponse({
      ok: false,
      error: { code: "UNSUPPORTED_MEDIA_TYPE", status: 415 },
    });
  // Capped like the api (64 KB, 보안 12-02): refused before reading on its Content-Length, else counted.
  const read = await readBoundedJson(request);
  if (!read.ok)
    return read.status === 413
      ? tooLarge()
      : toResponse({ ok: false, error: { code: "INVALID_REQUEST", status: 400 } });
  const body = read.body;
  return toResponse(await quoteMaterials(body, request.signal));
}
