import { isSameSite } from "@/lib/api/same-site";
import { bodyRefused, readBoundedJson } from "@/lib/api/body-cap";
import { normalizeUserKey } from "@/lib/byok/key";
import { byokEnabled, clearUserKey, storeUserKey, userKeyStatus } from "@/lib/byok/server";

// The user's own official API key (BYOK, api #804; off unless BYOK_ENABLED).
// GET answers only whether a key is set and its last four characters; POST
// seals it into an HttpOnly cookie; DELETE forgets it. The key never comes
// back to the browser and is never logged (보안 R1, R2).
const NO_STORE = { "Cache-Control": "no-store" };
const fail = (code: string, status: number) =>
  Response.json({ ok: false, error: { code, status } }, { status, headers: NO_STORE });
const off = () => fail("NOT_FOUND", 404);

export async function GET() {
  if (!byokEnabled()) return off();
  return Response.json({ ok: true, data: await userKeyStatus() }, { headers: NO_STORE });
}

export async function POST(request: Request) {
  if (!byokEnabled()) return off();
  if (!isSameSite(request)) return fail("INVALID_REQUEST", 403);
  // A key is short: a body over 4 KB is not one — read no further than that (보안 12-02), as before answered 'malformed'.
  const read = await readBoundedJson(request, 4096);
  if (!read.ok)
    return read.status === 499
      ? bodyRefused(499)
      : read.status === 413
        ? fail("USER_KEY_MALFORMED", 400)
        : fail("INVALID_REQUEST", 400);
  const body = read.body;
  const { key, remember } = (body ?? {}) as { key?: unknown; remember?: unknown };
  const normalized = normalizeUserKey(key);
  if (!normalized) return fail("USER_KEY_MALFORMED", 400);
  const status = await storeUserKey(normalized, remember === true);
  return status ? Response.json({ ok: true, data: status }, { headers: NO_STORE }) : off();
}

export async function DELETE(request: Request) {
  if (!byokEnabled()) return off();
  if (!isSameSite(request)) return fail("INVALID_REQUEST", 403);
  await clearUserKey();
  return Response.json({ ok: true, data: { set: false, hint: null, expiresAt: null } }, { headers: NO_STORE });
}
