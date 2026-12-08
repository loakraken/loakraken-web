"use client";

import { useEffect, type CSSProperties } from "react";
import { isChunkError } from "@/lib/character/tab-errors";

// No site CSS or fonts here (this replaces the root layout): the system's own colours and face, light or dark as the
// device is set.
const page: CSSProperties = {
  margin: 0,
  // With no site CSS the box is content-box: the padding would push the page past the screen and add a scrollbar.
  boxSizing: "border-box",
  minHeight: "100vh",
  display: "grid",
  placeContent: "center",
  justifyItems: "center",
  gap: 20,
  padding: "64px 24px",
  textAlign: "center",
  background: "Canvas",
  color: "CanvasText",
  fontFamily: "system-ui, -apple-system, 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif",
  lineHeight: 1.5,
};
const button: CSSProperties = {
  minHeight: 44,
  padding: "0 22px",
  borderRadius: 999,
  border: "1px solid GrayText",
  background: "ButtonFace",
  color: "ButtonText",
  font: "inherit",
  fontWeight: 600,
  cursor: "pointer",
};

/**
 * The root layout itself failed (web #2540): the same lines as app/error.tsx, in Korean, in place of Next's own English
 * screen. Its code did not come: [새로고침] only; anything else: [다시 시도] and [새로고침].
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const chunk = isChunkError(error);
  useEffect(() => {
    if (!chunk) console.error("[사이트] 그리지 못했어요", error);
  }, [error, chunk]);
  return (
    // color-scheme on the root, so the page's scrollbar follows the device's light or dark setting too.
    <html lang="ko" style={{ colorScheme: "light dark" }}>
      <body style={page}>
        <title>{chunk ? "페이지를 불러오지 못했어요" : "페이지를 보여 주지 못했어요"}</title>
        <div role="alert">
          <h1 style={{ margin: 0, fontSize: 22 }}>{chunk ? "페이지를 불러오지 못했어요." : "페이지를 보여 주지 못했어요."}</h1>
          <p style={{ margin: "8px 0 0", color: "GrayText" }}>
            {chunk ? "연결을 확인하고 새로고침해 주세요." : "다시 시도하거나 새로고침해 주세요."}
          </p>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 8 }}>
          {!chunk && (
            <button type="button" style={button} onClick={() => retry()}>
              다시 시도
            </button>
          )}
          <button type="button" style={button} onClick={() => window.location.reload()}>
            새로고침
          </button>
        </div>
      </body>
    </html>
  );
}
