/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as access from "../access.js";
import type * as accessLog from "../accessLog.js";
import type * as appreciations from "../appreciations.js";
import type * as assignments from "../assignments.js";
import type * as auth from "../auth.js";
import type * as bogorRun from "../bogorRun.js";
import type * as bogorRunToken from "../bogorRunToken.js";
import type * as botApi from "../botApi.js";
import type * as cards from "../cards.js";
import type * as cohorts from "../cohorts.js";
import type * as cronTasks from "../cronTasks.js";
import type * as crons from "../crons.js";
import type * as cutover from "../cutover.js";
import type * as cutoverBuild from "../cutoverBuild.js";
import type * as cutoverChecks from "../cutoverChecks.js";
import type * as dashboard from "../dashboard.js";
import type * as discord from "../discord.js";
import type * as discordApi from "../discordApi.js";
import type * as discordAuth from "../discordAuth.js";
import type * as discordLinks from "../discordLinks.js";
import type * as discordRoles from "../discordRoles.js";
import type * as flags from "../flags.js";
import type * as functions from "../functions.js";
import type * as gatherings from "../gatherings.js";
import type * as gogo from "../gogo.js";
import type * as gogoMemory from "../gogoMemory.js";
import type * as gogoPush from "../gogoPush.js";
import type * as gogoStore from "../gogoStore.js";
import type * as gogoSync from "../gogoSync.js";
import type * as http from "../http.js";
import type * as incidents from "../incidents.js";
import type * as league from "../league.js";
import type * as leagueDocuments from "../leagueDocuments.js";
import type * as leaguePaymentLog from "../leaguePaymentLog.js";
import type * as leaguePayments from "../leaguePayments.js";
import type * as leagueStaff from "../leagueStaff.js";
import type * as leagueSubmissions from "../leagueSubmissions.js";
import type * as leagueUploads from "../leagueUploads.js";
import type * as leagueWithdrawals from "../leagueWithdrawals.js";
import type * as memberCounts from "../memberCounts.js";
import type * as memberOprec from "../memberOprec.js";
import type * as memberOptions from "../memberOptions.js";
import type * as members from "../members.js";
import type * as ngonlenin from "../ngonlenin.js";
import type * as photos from "../photos.js";
import type * as roles from "../roles.js";
import type * as techSupport from "../techSupport.js";
import type * as viewAs from "../viewAs.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  access: typeof access;
  accessLog: typeof accessLog;
  appreciations: typeof appreciations;
  assignments: typeof assignments;
  auth: typeof auth;
  bogorRun: typeof bogorRun;
  bogorRunToken: typeof bogorRunToken;
  botApi: typeof botApi;
  cards: typeof cards;
  cohorts: typeof cohorts;
  cronTasks: typeof cronTasks;
  crons: typeof crons;
  cutover: typeof cutover;
  cutoverBuild: typeof cutoverBuild;
  cutoverChecks: typeof cutoverChecks;
  dashboard: typeof dashboard;
  discord: typeof discord;
  discordApi: typeof discordApi;
  discordAuth: typeof discordAuth;
  discordLinks: typeof discordLinks;
  discordRoles: typeof discordRoles;
  flags: typeof flags;
  functions: typeof functions;
  gatherings: typeof gatherings;
  gogo: typeof gogo;
  gogoMemory: typeof gogoMemory;
  gogoPush: typeof gogoPush;
  gogoStore: typeof gogoStore;
  gogoSync: typeof gogoSync;
  http: typeof http;
  incidents: typeof incidents;
  league: typeof league;
  leagueDocuments: typeof leagueDocuments;
  leaguePaymentLog: typeof leaguePaymentLog;
  leaguePayments: typeof leaguePayments;
  leagueStaff: typeof leagueStaff;
  leagueSubmissions: typeof leagueSubmissions;
  leagueUploads: typeof leagueUploads;
  leagueWithdrawals: typeof leagueWithdrawals;
  memberCounts: typeof memberCounts;
  memberOprec: typeof memberOprec;
  memberOptions: typeof memberOptions;
  members: typeof members;
  ngonlenin: typeof ngonlenin;
  photos: typeof photos;
  roles: typeof roles;
  techSupport: typeof techSupport;
  viewAs: typeof viewAs;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  betterAuth: import("@convex-dev/better-auth/_generated/component.js").ComponentApi<"betterAuth">;
};
