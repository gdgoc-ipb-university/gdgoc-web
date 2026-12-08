// Seeds the local anonymous backend with production-like counts (#787). Run from the worktree root.
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
const require = createRequire(process.cwd() + "/package.json");
const { ConvexHttpClient } = require("convex/browser");
const { makeFunctionReference } = require("convex/server");
const config = require(process.cwd() + "/.convex/local/default/config.json");
const out = process.argv[2];

const client = new ConvexHttpClient(`http://127.0.0.1:${config.ports.cloud}`);
client.setAdminAuth(config.adminKey);
const run = (name, args) => client.mutation(makeFunctionReference(`devOnly:${name}`), args);
const time = async (label, work) => { const start = performance.now(); const result = await work(); console.log(label, Math.round(performance.now() - start), "ms"); return result; };

const ACCOUNTS = 6298, MEMBERS = 2000, TEAMS = 417;
const ids = [];
await time("users", async () => { for (let from = 0; from < ACCOUNTS; from += 200) ids.push(...await run("users", { from, count: Math.min(200, ACCOUNTS - from) })); });
const [ownerSession, memberSession] = await run("sessions", { userIds: [ids[0], ids[1]] });
await time("profiles", async () => { for (let from = 0; from <= MEMBERS; from += 500) await run("profiles", { from, ownerIds: ids.slice(from, Math.min(from + 500, MEMBERS + 1)) }); });

// League participants: accounts after the members, 1 to 3 per team (members join too: every 7th team has one).
let next = MEMBERS + 1;
const teams = [];
for (let n = 0; n < TEAMS; n++) {
  const size = 1 + (n % 3 === 0 ? 2 : n % 3 === 1 ? 1 : 2);
  const owners = [];
  for (let j = 0; j < size; j++) owners.push(n % 7 === 0 && j === size - 1 ? ids[1 + n] : ids[next++]);
  teams.push(owners);
}
await time("league", async () => { for (let from = 0; from < TEAMS; from += 40) await run("league", { from, teams: teams.slice(from, from + 40) }); });
await time("gogo", () => run("gogo", { linked: ids.slice(1, 901), allowedBy: ids[0] }));
await time("member", () => run("member", { ownerId: ids[1], staffId: ids[0] }));
const cohortId = await time("cohort", () => run("cohort", { enrolled: Array.from({ length: 300 }, (_, i) => ({ email: `seed${300 + i}@example.com`, ownerId: ids[300 + i] })), staffId: ids[0] }));
console.log("participants used", next - MEMBERS - 1);
writeFileSync(out, JSON.stringify({ owner: { userId: ids[0], sessionId: ownerSession }, member: { userId: ids[1], sessionId: memberSession }, cohortId }, null, 2));
