import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();
crons.hourly("remove unclaimed assignment uploads and profile photos", { minuteUTC: 17 }, internal.assignments.scheduledCleanupUploads);
crons.daily("rebuild the Challenge board", { hourUTC: 20, minuteUTC: 0 }, internal.flags.scheduledRebuildBoard, {}); // 03:00 WIB, #624: renames, and a lost rebuild
crons.daily("remove Bogor Run run records after 30 days", { hourUTC: 20, minuteUTC: 41 }, internal.bogorRun.scheduledPruneRuns); // 03:41 WIB
crons.daily("purge Gogo tombstones after 30 days and audit rows after a year", { hourUTC: 20, minuteUTC: 53 }, internal.gogo.scheduledPurge); // 03:53 WIB
crons.daily("embed Gogo facts still without a vector, and drop stray vectors", { hourUTC: 21, minuteUTC: 1 }, internal.gogoMemory.scheduledDaily); // 04:01 WIB
crons.daily("sync every linked member's Discord roles", { hourUTC: 21, minuteUTC: 7 }, internal.discordRoles.scheduledReconcile, {}); // 04:07 WIB
crons.daily("recount the staff overview's member counts", { hourUTC: 21, minuteUTC: 13 }, internal.memberCounts.scheduledRebuild); // 04:13 WIB, #471
crons.interval("read pending Tech League payments at Ngonlenin", { minutes: 1 }, internal.ngonlenin.scheduledPoll); // #461, until each expires and once after
export default crons;
