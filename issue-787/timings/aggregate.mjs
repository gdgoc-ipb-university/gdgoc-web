// Joins time.mjs results with `convex logs --success --jsonl` lines: server time, documents and bytes read, per target.
import { readFileSync, writeFileSync } from "node:fs";
const [resultsFile, logFile, out] = process.argv.slice(2);
const { phase, results } = JSON.parse(readFileSync(resultsFile, "utf8"));
const logs = readFileSync(logFile, "utf8").split("\n").filter((line) => line.startsWith("{")).map((line) => JSON.parse(line))
  .filter((entry) => entry.kind === "Completion" && entry.udfType === "Query" && entry.componentPath === null && entry.caller === "HttpApi");
const median = (values) => { const sorted = [...values].sort((a, b) => a - b); return sorted[sorted.length >> 1]; };
const rows = results.map((result) => {
  const runs = logs.filter((entry) => entry.identifier === result.name && entry.executionTimestamp >= result.from && entry.executionTimestamp <= result.to).slice(1);
  return {
    ...result, runs: runs.length,
    serverMs: runs.length ? Math.round(median(runs.map((entry) => entry.executionTime)) * 1000) : null,
    serverMaxMs: runs.length ? Math.round(Math.max(...runs.map((entry) => entry.executionTime)) * 1000) : null,
    docs: runs.length ? median(runs.map((entry) => entry.usageStats.databaseReadDocuments)) : null,
    readKB: runs.length ? Math.round(median(runs.map((entry) => entry.usageStats.databaseReadBytes)) / 1024) : null,
    returnKB: runs.length ? Math.round(median(runs.map((entry) => entry.returnBytes)) / 102.4) / 10 : null,
    cached: runs.filter((entry) => entry.cachedResult).length,
  };
});
for (const row of rows) console.log(`${row.label.padEnd(34)} server ${String(row.serverMs).padStart(4)} ms (max ${row.serverMaxMs}) wall ${String(row.wallMedian).padStart(4)} ms  docs ${String(row.docs).padStart(5)}  read ${String(row.readKB).padStart(5)} KB  return ${String(row.returnKB).padStart(6)} KB  runs ${row.runs} cached ${row.cached} ${row.error ?? ""}`);
writeFileSync(out, JSON.stringify({ phase, rows }, null, 2));
