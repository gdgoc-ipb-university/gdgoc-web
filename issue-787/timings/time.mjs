// Times the list queries on the local backend (#787): node time.mjs <worktree> <ids.json> <main|branch> <out.json>
// Each run first writes the caller's profile, which every one of these queries reads, so no run is served from the cache.
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
const [root, idsFile, phase, out] = process.argv.slice(2);
const require = createRequire(root + "/package.json");
const { ConvexHttpClient } = require("convex/browser");
const { makeFunctionReference } = require("convex/server");
const config = require(root + "/.convex/local/default/config.json");
const ids = JSON.parse(readFileSync(idsFile, "utf8"));
const url = `http://127.0.0.1:${config.ports.cloud}`;

const admin = new ConvexHttpClient(url); admin.setAdminAuth(config.adminKey);
const as = (who) => {
  const client = new ConvexHttpClient(url);
  client.setAdminAuth(config.adminKey, { subject: ids[who].userId, issuer: "https://seed.local", tokenIdentifier: `seed|${who}`, sessionId: ids[who].sessionId, email: who === "owner" ? "owner@example.com" : "seed1@example.com" });
  return client;
};
const clients = { owner: as("owner"), member: as("member") };
const touch = () => admin.mutation(makeFunctionReference("devOnly:touch"), { ownerIds: [ids.owner.userId, ids.member.userId] });
const now = Math.floor(Date.now() / 60000) * 60000;
const page = { page: 1, pageSize: 25 };

const targets = phase === "main" ? [
  ["Karya", "owner", "leagueSubmissions:staffSubmissions", {}],
  ["Pengunduran diri", "owner", "leagueWithdrawals:staffList", {}],
  ["Pembayaran", "owner", "leaguePayments:staffPayments", {}],
  ["Gogo Channel", "owner", "gogo:channels", {}],
  ["Gogo Pengajar", "owner", "gogo:teachers", {}],
  ["Tugas (member)", "member", "assignments:list", {}],
  ["Riwayat kehadiran", "member", "gatherings:mine", {}],
  ["Tech Support requests", "member", "techSupport:mine", {}],
  ["Program teams", "owner", "cohorts:roster", { slug: "program-seed" }],
] : [
  ["Karya", "owner", "leagueSubmissions:staffSubmissions", { search: "", track: "all", ...page }],
  ["Karya, last page", "owner", "leagueSubmissions:staffSubmissions", { search: "", track: "all", page: 17, pageSize: 25 }],
  ["Karya, search", "owner", "leagueSubmissions:staffSubmissions", { search: "liga 04", track: "all", ...page }],
  ["Pengunduran diri", "owner", "leagueWithdrawals:staffList", { search: "", state: "all", ...page }],
  ["Pengunduran diri, search", "owner", "leagueWithdrawals:staffList", { search: "peserta", state: "all", ...page }],
  ["Pembayaran", "owner", "leaguePayments:staffPayments", { search: "", status: "all", ...page }],
  ["Pembayaran, search", "owner", "leaguePayments:staffPayments", { search: "TL00", status: "all", ...page }],
  ["Pembayaran CSV (on demand)", "owner", "leaguePayments:exportAttempts", {}],
  ["Gogo Channel", "owner", "gogo:channels", { search: "", show: "all", keep: [], now, ...page }],
  ["Gogo Pengajar", "owner", "gogo:teachers", { search: "", ...page }],
  ["Gogo Pengajar, search", "owner", "gogo:teachers", { search: "Anggota 0008", ...page }],
  ["Tugas (member), Sedang dibuka", "member", "assignments:mine", { status: "published", ...page }],
  ["Tugas (member), Sudah ditutup", "member", "assignments:mine", { status: "closed", ...page }],
  ["Riwayat kehadiran", "member", "gatherings:mine", page],
  ["Tech Support requests", "member", "techSupport:mine", page],
  ["Program teams: roster", "owner", "cohorts:roster", { slug: "program-seed" }],
  ["Program teams: teamList", "owner", "cohorts:teamList", { cohortId: ids.cohortId, ...page }],
];

const RUNS = 7;
const results = [];
for (const [label, who, name, args] of targets) {
  const ref = makeFunctionReference(name);
  const wall = [], from = Date.now() / 1000;
  let bytes = 0, error = null;
  for (let run = 0; run <= RUNS; run++) {
    await touch();
    const start = performance.now();
    try { bytes = JSON.stringify(await clients[who].query(ref, args)).length; }
    catch (e) { error = String(e.message).split("\n")[0].slice(0, 200); }
    if (run > 0) wall.push(performance.now() - start); // the first run warms the isolate
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  wall.sort((a, b) => a - b);
  results.push({ label, name, args, from, to: Date.now() / 1000, wallMedian: Math.round(wall[RUNS >> 1]), wallMax: Math.round(wall[RUNS - 1]), bytes, error });
  console.log(label.padEnd(34), String(Math.round(wall[RUNS >> 1])).padStart(5), "ms", String(bytes).padStart(8), "B", error ?? "");
}
writeFileSync(out, JSON.stringify({ phase, at: new Date().toISOString(), results }, null, 2));
