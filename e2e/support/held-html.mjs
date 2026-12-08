// A proxy in front of the app that holds a page's HTML at a chosen point, so the browser draws a frame mid-parse
// (#2499: on a loaded CI machine the server's stream can pause anywhere, and a frame was drawn with the rank panel's
// box open but nothing in it yet). Every other request passes through as is.
import http from "node:http";

// React's streamed part: content that came after the first HTML waits in a hidden box until its script moves it in.
const STREAMED = '<div hidden id="S:';

/**
 * Starts the proxy. `holdAfter` is the text after whose first match (up to the end of that tag) the page's HTML is
 * held until release() (or `ms` at most, so a test that never releases cannot hang the page); `heldPaths` picks the
 * documents that are held. Returns its origin, nextHold() (resolves when the next document is held, with `streamed`:
 * the held point is inside a streamed part, hidden until it is all there), release() and close().
 */
export async function heldHtmlProxy(target, { holdAfter, ms, heldPaths }) {
  const upstream = new URL(target);
  // Holds in progress (each ends on release() or after `ms`) and tests waiting for the next hold.
  const holding = [];
  const waiting = [];
  const release = () => {
    for (const end of holding.splice(0)) end();
  };
  const server = http.createServer((req, res) => {
    const headers = { ...req.headers, host: upstream.host, "accept-encoding": "identity" };
    const out = http.request({ hostname: upstream.hostname, port: upstream.port, path: req.url, method: req.method, headers }, (answer) => {
      const held = heldPaths(req.url) && String(answer.headers["content-type"] ?? "").includes("text/html");
      const passed = { ...answer.headers };
      if (held) delete passed["content-length"];
      res.writeHead(answer.statusCode ?? 502, passed);
      if (!held) return answer.pipe(res);
      let seen = Buffer.alloc(0);
      let done = false;
      // The hold is still open (the rest not written yet), and whether the answer already ended meanwhile.
      let open = false;
      let ended = false;
      // A broken upstream answer breaks the page's too, at once (not at the test's timeout).
      answer.on("aborted", () => res.destroy());
      answer.on("error", () => res.destroy());
      answer.on("data", (chunk) => {
        if (done) return void res.write(chunk);
        seen = Buffer.concat([seen, chunk]);
        const at = seen.indexOf(holdAfter);
        const end = at < 0 ? -1 : seen.indexOf(">", at);
        if (end < 0) return;
        done = true;
        res.write(seen.subarray(0, end + 1));
        const rest = seen.subarray(end + 1);
        answer.pause();
        open = true;
        new Promise((over) => {
          holding.push(over);
          setTimeout(over, ms);
        }).then(() => {
          open = false;
          res.write(rest);
          // The marker was in the last chunk: the answer ended during the hold, so the page ends here.
          if (ended) res.end();
          else answer.resume();
        });
        const streamed = seen.subarray(0, at).includes(STREAMED);
        for (const tell of waiting.splice(0)) tell({ streamed });
      });
      answer.on("end", () => {
        if (!done) res.write(seen);
        // During the hold (the marker came in the last chunk) the release ends the page, after the rest.
        if (open) ended = true;
        else res.end();
      });
    });
    out.on("error", () => res.destroy());
    req.pipe(out);
  });
  await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
  const { port } = server.address();
  return {
    origin: `http://127.0.0.1:${port}`,
    nextHold: () => new Promise((told) => waiting.push(told)),
    release,
    // The browser keeps its connections open: drop them, or close() waits on them.
    close: () => new Promise((closed) => { release(); server.close(closed); server.closeAllConnections(); }),
  };
}
