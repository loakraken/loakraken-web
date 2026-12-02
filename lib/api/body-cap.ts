import { toResponse } from "./respond";

// The web's POST bodies are capped like the api's own (http.max-request-body, api #671, 보안 12-02): 64 KB. A bigger
// web cap would only pass bodies the api refuses; the edge's 256 KB on /api/* is the outer layer. A page never sends
// near this (a simulation of ~64 changes is a few KB).
export const MAX_BODY_BYTES = 65_536;

/** 413 with the same code as the api, so one mapping covers both; no size or content in the answer. */
export const tooLarge = () => {
  const response = toResponse({ ok: false, error: { code: "REQUEST_TOO_LARGE", status: 413 } });
  response.headers.set("Connection", "close");
  return response;
};

/** 499: the client went away while its body was read — nothing to answer, nothing to log as a failure. */
export type BoundedBody = { ok: true; body: unknown } | { ok: false; status: 400 | 413 | 499 };

/** The answer for a body that was refused: 413 as above, a quiet close for an aborted client, else 400. */
export function bodyRefused(status: 400 | 413 | 499) {
  if (status === 413) return tooLarge();
  if (status === 499) return new Response(null, { status: 499, headers: { Connection: "close" } });
  return toResponse({ ok: false, error: { code: "INVALID_REQUEST", status: 400 } });
}

/**
 * The request's JSON, read no further than `max` bytes: a Content-Length over it is refused before the body is
 * touched, and a body without one (or with a wrong one) is counted as it is read and cancelled at max + 1. Parsed from
 * those bytes only — never request.json() or text(), which read it all first.
 */
export async function readBoundedJson(request: Request, max = MAX_BODY_BYTES): Promise<BoundedBody> {
  const declared = request.headers.get("content-length");
  if (declared !== null && Number(declared) > max) return { ok: false, status: 413 };
  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  if (reader)
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > max) {
          await reader.cancel().catch(() => {});
          return { ok: false, status: 413 };
        }
        chunks.push(value);
      }
    } catch {
      // The client aborted (or the connection broke) mid-body: a quiet close, not a thrown 500 (PM-프론트 P3 on #2241).
      return { ok: false, status: 499 };
    }
  const bytes = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.byteLength;
  }
  try {
    return { ok: true, body: JSON.parse(new TextDecoder().decode(bytes)) };
  } catch {
    return { ok: false, status: 400 };
  }
}
