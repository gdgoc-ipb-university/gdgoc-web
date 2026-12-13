type LiveTopic = { topic: string; query: string; paymentCodeLive?: boolean };

function isRow(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

// The API sends id; the web adapter exposes the same value as _id.
function rowId(row: unknown) {
  if (!isRow(row)) return;
  const id = row._id ?? row.id;
  return typeof id === "string" ? id : undefined;
}

/** Only reads named by /live producers. The four league `current` results omit the team ID; use league.mine's. */
export function liveTopics(name: string, args: unknown, data: unknown, userId: string | undefined, teamId?: string): LiveTopic[] {
  if (!userId || args === "skip") return [];
  switch (name) {
    case "viewAs:current":
      // Only ending a view publishes a notice, always for the real session owner.
      return data ? [{ topic: `member:${userId}`, query: "viewAs.current" }] : [];
    case "assignments:get": {
      // The URL (args.id) may be a slug, including an old one.
      const assignment = isRow(data) && data.assignment;
      const id = isRow(assignment) && assignment.kind === "flag" && rowId(assignment);
      return id ? [{ topic: `challenge:${id}`, query: "assignments.get" }] : [];
    }
    case "flags:solves": {
      // The staff solve list changes on the same attempts as the task detail.
      const id = isRow(args) && args.id;
      return typeof id === "string" && id ? [{ topic: `challenge:${id}`, query: "assignments.get" }] : [];
    }
    case "flags:board":
      return [{ topic: "board:challenge", query: "flags.board" }];
    case "bogorRun:board":
    case "bogorRun:leaderboard":
      return [{ topic: "board:run", query: name.replace(":", ".") }];
    case "league:mine": {
      const id = isRow(data) && rowId(data.team);
      return id ? [{ topic: `team:${id}`, query: "league.mine" }] : [];
    }
    case "leaguePayments:current": {
      if (!teamId) return [];
      const status = isRow(data) && data.status;
      return [{ topic: `team:${teamId}`, query: "leaguePayments.current", paymentCodeLive: status === "claimed" || status === "pending" }];
    }
    case "leagueDocuments:current":
    case "leagueSubmissions:current":
    case "leagueWithdrawals:current":
      return teamId ? [{ topic: `team:${teamId}`, query: name.replace(":", ".") }] : [];
    case "techSupport:queue":
      return [{ topic: "staff:support", query: "techSupport.queue" }];
    case "leagueDocuments:reviewTeams":
    case "leagueDocuments:reviewTeam":
      return [{ topic: "staff:documents", query: name.replace(":", ".") }];
    case "leagueWithdrawals:staffList":
      return [{ topic: "staff:withdrawals", query: "leagueWithdrawals.staffList" }];
    case "leagueStaff:teams":
    case "leagueStaff:summary": {
      const query = name.replace(":", ".");
      return [{ topic: "staff:documents", query }, { topic: "staff:withdrawals", query }];
    }
    default:
      return [];
  }
}
