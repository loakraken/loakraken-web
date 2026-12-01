/**
 * Code that did not come (offline, a chunk gone after a deploy), script or stylesheet, as the bundlers and browsers word
 * it: this build's ChunkLoadError ('Failed to load chunk ….js / ….css'), webpack's 'Loading chunk' and 'Loading CSS
 * chunk' (code CSS_CHUNK_LOAD_FAILED), and a failed dynamic import (Chrome · Firefox · Safari). Anything else that breaks
 * a tab is a bug in it, not the connection.
 */
const CHUNK_ERROR =
  /ChunkLoadError|Loading (CSS )?chunk|Failed to load chunk|CSS_CHUNK_LOAD_FAILED|dynamically imported module|Importing a module script failed/i;

export function isChunkError(error: unknown): boolean {
  if (!(error instanceof Error)) return CHUNK_ERROR.test(String(error));
  const code = (error as Error & { code?: unknown }).code;
  return CHUNK_ERROR.test(`${error.name} ${error.message} ${typeof code === "string" ? code : ""}`);
}
