// Per-file test time for shard-plan.mjs, from E2E runs' logs (the list reporter's lines). One run is noisy (a file's
// time moves by a minute between runs on the same code), so give several and each file gets its mean over the runs
// that ran it:
//   gh run view <run id> --log > e2e-<run id>.log   (one per run, a minute apart: gh's rate limit)
//   node shard-times-from-log.mjs e2e-<id1>.log <id1> e2e-<id2>.log <id2> ... > shard-times.json
import { readFileSync } from "node:fs";

const unit = { ms: 1, s: 1000, m: 60000 };

/** [ms, tests] per test file in one run's log: the shard jobs' list-reporter lines. */
export function fileTimes(text) {
  const files = {};
  for (const line of text.split("\n")) {
    const m = line.match(/e2e shard \d+\/\d+.*?[✓✘-]\s+\d+\s+\[[^\]]+\]\s+›\s+(\S+?):\d+:\d+ ›.*\((\d+(?:\.\d+)?)(ms|s|m)\)\s*$/);
    if (!m) continue;
    const file = m[1].replaceAll("\\", "/");
    files[file] ??= [0, 0];
    files[file][0] += Math.round(+m[2] * unit[m[3]]);
    files[file][1]++;
  }
  return files;
}

/** Each file's mean [ms, tests] over the runs that ran it. */
export function meanTimes(runs) {
  const sums = {};
  for (const files of runs)
    for (const [file, [ms, tests]] of Object.entries(files)) {
      sums[file] ??= [0, 0, 0];
      sums[file][0] += ms;
      sums[file][1] += tests;
      sums[file][2]++;
    }
  return Object.fromEntries(
    Object.entries(sums).map(([file, [ms, tests, n]]) => [file, [Math.round(ms / n), Math.round(tests / n)]]),
  );
}

if (process.argv[1]?.endsWith("shard-times-from-log.mjs")) {
  const args = process.argv.slice(2);
  const pairs = [];
  for (let i = 0; i + 1 < args.length; i += 2) pairs.push([args[i], args[i + 1]]);
  const files = meanTimes(pairs.map(([log]) => fileTimes(readFileSync(log, "utf8"))));
  const lines = Object.keys(files)
    .sort()
    .map((f) => `    ${JSON.stringify(f)}: [${files[f][0]}, ${files[f][1]}]`);
  const runs = pairs.map(([, run]) => run).join(", ");
  console.log(
    `{\n  "source": "E2E runs ${runs}: per test file, the mean over those runs of [ms summed over the shard projects, number of tests]",\n  "files": {\n${lines.join(",\n")}\n  }\n}`,
  );
}
