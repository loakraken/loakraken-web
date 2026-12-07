// A proxy in front of the app that holds a page's HTML at a chosen point for a while, so the browser draws a frame
// mid-parse (#2499: on a loaded CI machine the server's stream can pause anywhere, and a frame was drawn with the
// rank panel's box open but nothing in it yet). Every other request passes through as is.
import http from "node:http";

/**
 * Starts the proxy. `holdAfter` is the text after whose first match (up to the end of that tag) the page's HTML is
 * held `ms` milliseconds; `heldPaths` picks the documents that are held. Returns its origin and a close().
 */
export async function heldHtmlProxy(target, { holdAfter, ms, heldPaths }) {
  const upstream = new URL(target);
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
        setTimeout(() => {
          res.write(rest);
          answer.resume();
        }, ms);
      });
      answer.on("end", () => {
        if (!done) res.write(seen);
        // Past the hold: the rest went out before 'end' could fire (the stream was paused until then).
        res.end();
      });
    });
    out.on("error", () => res.destroy());
    req.pipe(out);
  });
  await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
  const { port } = server.address();
  return {
    origin: `http://127.0.0.1:${port}`,
    // The browser keeps its connections open: drop them, or close() waits on them.
    close: () => new Promise((closed) => { server.close(closed); server.closeAllConnections(); }),
  };
}
