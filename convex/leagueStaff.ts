import { v } from "convex/values";
import { components } from "./_generated/api";
import { query, type QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { can, requirePermission } from "./access";
import { profileName, staffLockOf } from "./league";
import { compareStaffTeams, registrationFilters, standingFilters } from "../src/lib/league-staff";
import { countDocuments, matchesTeamSearch } from "../src/lib/league-review";
import { pageSlice } from "../src/lib/member-table";
import { leagueSeason, leagueTracks, registrationState, teamStanding, trackName, type RegistrationState } from "../src/lib/league-team";

// The Tech League staff page (#684). Every function reads the season in a fixed number of index ranges, whatever the
// number of teams (#471): its teams, members, payments and stored documents, and the withdrawals waiting. Names and
// emails are read only for the rows a page shows, or for every team when staff download the CSV or import.

type Season = Awaited<ReturnType<typeof readSeason>>;

/** Each team of the season with what the staff page filters and counts on, as of `now`. */
async function readSeason(ctx: QueryCtx, now: number) {
  const [teams, members, payments, waiting, ...stored] = await Promise.all([
    ctx.db.query("leagueTeams").withIndex("by_season", (q) => q.eq("season", leagueSeason)).collect(),
    ctx.db.query("leagueTeamMembers").withIndex("by_season", (q) => q.eq("season", leagueSeason)).collect(),
    ctx.db.query("leaguePayments").withIndex("by_season", (q) => q.eq("season", leagueSeason)).collect(),
    ctx.db.query("leagueWithdrawals").withIndex("by_state", (q) => q.eq("season", leagueSeason).eq("state", "waiting")).collect(),
    ...(["waiting", "again", "accepted"] as const).map((review) => ctx.db.query("leagueDocuments").withIndex("by_review", (q) => q.eq("season", leagueSeason).eq("review", review)).collect()),
  ]);
  const documents = countDocuments(members, stored.flat().filter((row) => row.status === "stored" && row.review).map((row) => ({ teamId: row.teamId, ownerId: row.ownerId, review: row.review!, at: row.checkedAt ?? row.createdAt })));
  // A team's paid attempt, the earliest should it ever pay twice, as `paidAttempt` picks it.
  const paidAt = (row: Doc<"leaguePayments">) => row.paidAt ?? row.updatedAt;
  const paid = new Map<string, Doc<"leaguePayments">>();
  for (const row of payments) if (row.status === "paid" && (!paid.has(row.teamId) || paidAt(row) < paidAt(paid.get(row.teamId)!))) paid.set(row.teamId, row);
  const rowsOf = groupBy(members, (row) => row.teamId);
  // The captain's waiting requests to remove a member (#672), the oldest first, as the index keeps them.
  const removalsOf = groupBy(waiting.filter((row) => row.kind === "removal"), (row) => row.teamId);
  return teams.map((team) => {
    const rows = rowsOf.get(team._id) ?? [];
    const counted = documents.get(team._id);
    const lock = staffLockOf(team);
    const payment = paid.get(team._id) ?? null;
    const document = { accepted: counted?.accepted ?? 0, needed: counted?.needed ?? 0 };
    const removals = removalsOf.get(team._id) ?? [];
    return {
      team, rows, lock, payment, standing: teamStanding(team, rows.length), registration: registrationState({ registration: team.registration ?? null, lock, paid: payment }, now),
      documents: document, accepted: !team.withdrawnAt && Boolean(team.registration?.paid || payment) && document.needed > 0 && document.accepted === document.needed,
      removals, removalSince: removals.length ? removals[0].checkedAt ?? removals[0].createdAt : null, name: team.name, trackName: trackName(team.track),
    };
  });
}

function groupBy<T>(rows: T[], key: (row: T) => string) {
  const groups = new Map<string, T[]>();
  for (const row of rows) { const id = key(row); const group = groups.get(id); if (group) group.push(row); else groups.set(id, [row]); }
  return groups;
}

/** Every team member's name this season, from their participant profile, as `profileName` reads one at a time. */
async function seasonNames(ctx: QueryCtx, season: Season) {
  const owners = new Set(season.flatMap((fact) => fact.rows.map((row) => row.ownerId)));
  const names = new Map<string, string>();
  for (const participant of await ctx.db.query("leagueParticipants").collect()) {
    if (participant.season === leagueSeason && owners.has(participant.ownerId)) names.set(participant.ownerId, participant.fullName);
  }
  return names;
}

/**
 * The emails of these accounts by id, in one call to the auth component rather than one per account, which costs
 * about 20 ms each (#684).
 */
async function emailsOf(ctx: QueryCtx, ids: string[]) {
  const wanted = [...new Set(ids)];
  if (!wanted.length) return new Map<string, string>();
  const { page }: { page: { _id: string; email: string }[] } = await ctx.runQuery(components.betterAuth.adapter.findMany, {
    model: "user", where: [{ field: "_id", operator: "in", value: wanted }], select: ["_id", "email"], paginationOpts: { numItems: wanted.length, cursor: null },
  });
  return new Map(page.map((user) => [user._id, user.email]));
}

/**
 * One page of the season's teams for holders of `league.view`, in `track`, of `standing` and in `registration`, whose
 * name, code or a member's name holds `search`, or the captain's email when the search holds "@". `counts` gives each
 * registration state's number of teams after the search, track and standing, and `all` their sum; `season` the whole
 * season by track for the page's header. A team whose captain asked to remove a member comes first (`compareStaffTeams`).
 *
 * Each row: the team, where it stands, its registration and "Daftar"'s lock (#459), its documents in numbers and
 * whether it is "Diterima" (#520), its members by name with whether each is a member, for the link to their page
 * (#458), and the captain as the team's one contact; teammates' emails are not shown. `pendingRemovals` are the
 * captain's requests to remove a member that wait for staff (#672): the request (for `leagueWithdrawals.download` and
 * `leagueWithdrawals.decide`), the member, who asked, the reason, when, and the statement's file.
 */
export const teams = query({
  args: {
    search: v.string(), track: v.string(),
    standing: v.union(...standingFilters.map((value) => v.literal(value))), registration: v.union(...registrationFilters.map((value) => v.literal(value))),
    page: v.number(), pageSize: v.number(),
  },
  handler: async (ctx, { search, track, standing, registration, page, pageSize }) => {
    await requirePermission(ctx, "league.view");
    const term = search.trim().slice(0, 80);
    const season = await readSeason(ctx, Date.now());
    // A member's name only matters to a search, so the participants are read only then, and the captains' emails only
    // for a search that looks like one.
    const names = term ? await seasonNames(ctx, season) : new Map<string, string>();
    const inFilters = season.filter((fact) => (track === "all" || fact.team.track === track) && (standing === "all" || fact.standing === standing));
    const byName = new Set(inFilters.filter((fact) => matchesTeamSearch(term, fact.team, fact.rows.map((row) => names.get(row.ownerId) ?? ""))));
    const byEmail = new Set<Season[number]>();
    if (term.includes("@")) {
      const rest = inFilters.filter((fact) => !byName.has(fact) && fact.team.captainId);
      const emails = await emailsOf(ctx, rest.map((fact) => fact.team.captainId!));
      for (const fact of rest) if (emails.get(fact.team.captainId!)?.toLowerCase().includes(term.toLowerCase())) byEmail.add(fact);
    }
    const found = inFilters.filter((fact) => byName.has(fact) || byEmail.has(fact));
    const counts = Object.fromEntries((["none", "pending", "lapsed", "paid"] as const).map((key) => [key, found.filter((fact) => fact.registration === key).length])) as Record<RegistrationState, number>;
    const shown = (registration === "all" ? found : found.filter((fact) => fact.registration === registration)).sort(compareStaffTeams);
    const slice = pageSlice(shown.length, page, pageSize);
    const facts = shown.slice(slice.start, slice.end);
    const emails = await emailsOf(ctx, facts.flatMap((fact) => fact.team.captainId ?? []));
    return {
      rows: await Promise.all(facts.map((fact) => teamRow(ctx, fact, emails))),
      counts, all: found.length, total: shown.length, page: slice.page, pageSize: slice.pageSize, pageCount: slice.pageCount,
      season: {
        teams: season.length, people: season.reduce((sum, fact) => sum + fact.rows.length, 0),
        tracks: leagueTracks.map(({ key }) => {
          const inTrack = season.filter((fact) => fact.team.track === key);
          return { track: key, name: trackName(key), teams: inTrack.length, paid: inTrack.filter((fact) => fact.registration === "paid").length, forming: inTrack.filter((fact) => fact.standing === "forming").length };
        }),
      },
    };
  },
});

/** A row of the Tim tab, with its names, emails and requests read one by one: a page holds at most 100. */
async function teamRow(ctx: QueryCtx, fact: Season[number], emails: Map<string, string>) {
  const { team } = fact;
  const members = await Promise.all(fact.rows.map(async (row) => ({
    ownerId: row.ownerId, name: await profileName(ctx, row.ownerId), captain: row.ownerId === team.captainId,
    member: Boolean((await ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", row.ownerId)).unique())?.completedAt),
  })));
  const named = async (ownerId: string) => members.find((member) => member.ownerId === ownerId)?.name ?? await profileName(ctx, ownerId);
  return {
    _id: team._id, name: team.name, code: team.code, track: team.track, trackName: fact.trackName, standing: fact.standing, registration: fact.registration,
    lock: fact.lock, documents: fact.documents, accepted: fact.accepted, withdrawnAt: team.withdrawnAt ?? null, submittedAt: team.submittedAt ?? null,
    captain: team.captainId ? { name: await named(team.captainId), email: emails.get(team.captainId) ?? null } : null,
    members,
    pendingRemovals: await Promise.all(fact.removals.map(async (row) => ({
      withdrawalId: row._id, ownerId: row.targetId ?? "", member: row.targetId ? await named(row.targetId) : "Peserta", captain: await named(row.ownerId),
      reason: row.captainReason ?? "", askedAt: row.checkedAt ?? row.createdAt, file: { name: row.name, size: row.size },
    }))),
  };
}

/**
 * The tab counts and what needs a person, for holders of `league.view`: the season's teams, payment attempts and the
 * paid payments to check, as the Pembayaran tab lists them (Ngonlenin's reports that match no attempt or not its total,
 * and teams that paid twice), and the teams that handed in works. `withdrawals` counts every request staff decide on
 * and those still waiting, with the captains' requests to remove a member among them (#672), for holders of
 * `league.withdrawals.review` only; null for others.
 */
export const summary = query({
  args: {},
  handler: async (ctx) => {
    const access = await requirePermission(ctx, "league.view");
    const [teams, payments, ...events] = await Promise.all([
      ctx.db.query("leagueTeams").withIndex("by_season", (q) => q.eq("season", leagueSeason)).collect(),
      ctx.db.query("leaguePayments").withIndex("by_season", (q) => q.eq("season", leagueSeason)).collect(),
      ...(["unmatched", "mismatch"] as const).map((outcome) => ctx.db.query("leaguePaymentEvents").withIndex("by_outcome", (q) => q.eq("outcome", outcome)).collect()),
    ]);
    const paidTimes = groupBy(payments.filter((row) => row.status === "paid"), (row) => row.teamId);
    const twice = [...paidTimes.values()].filter((rows) => rows.length > 1).length;
    const requests = can(access, "league.withdrawals.review")
      ? (await Promise.all((["waiting", "confirmed", "refused"] as const).map((state) => ctx.db.query("leagueWithdrawals").withIndex("by_state", (q) => q.eq("season", leagueSeason).eq("state", state)).collect()))).flat()
      : null;
    const waiting = requests?.filter((row) => row.state === "waiting") ?? [];
    return {
      teams: teams.length,
      payments: { attempts: payments.length, check: events.flat().length + twice },
      works: teams.filter((team) => team.submittedAt).length,
      withdrawals: requests && { all: requests.length, waiting: waiting.length, removals: waiting.filter((row) => row.kind === "removal").length },
    };
  },
});

/**
 * Every team of the season as the CSV and the import read them (#183), for holders of `league.view`: what the Tim tab
 * shows, with every member's name and the captain's email, read in one go when staff download or import.
 */
export const exportTeams = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "league.view");
    const season = await readSeason(ctx, Date.now());
    const [names, emails] = await Promise.all([seasonNames(ctx, season), emailsOf(ctx, season.flatMap((fact) => fact.team.captainId ?? []))]);
    const nameOf = async (ownerId: string) => names.get(ownerId) ?? await profileName(ctx, ownerId);
    return Promise.all(season.map(async (fact) => {
      const { team } = fact;
      return {
        code: team.code, name: team.name, trackName: fact.trackName, standing: fact.standing, createdAt: team.createdAt,
        registration: team.registration ? { paid: team.registration.paid } : null, lock: fact.lock,
        paid: fact.payment ? { amount: fact.payment.amount, paidAt: fact.payment.paidAt ?? fact.payment.updatedAt } : null,
        captain: team.captainId ? { name: await nameOf(team.captainId), email: emails.get(team.captainId) ?? null } : null,
        members: await Promise.all(fact.rows.map(async (row) => ({ name: await nameOf(row.ownerId), captain: row.ownerId === team.captainId }))),
        documents: fact.documents, accepted: fact.accepted, withdrawnAt: team.withdrawnAt ?? null,
      };
    }));
  },
});
