/**
 * Role helpers for test fixtures. The two dots in the name keep them out of the deployed functions.
 *
 * `giveRole` and `takeRole` give and take a system role through `roles.assign` and `roles.unassign`, as staff do from
 * a member's page. `withSeededRoles` is for fixtures while the old grants live beside roles (#698–#702) and goes with
 * them in #702.
 */
import type { TestConvex, TestConvexForDataModel } from "convex-test";
import type { DataModelFromSchemaDefinition } from "convex/server";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import type schema from "./schema";
import type { systemRoles } from "../src/lib/permissions";

const calls = new Set(["query", "mutation", "action"]);

/**
 * A convex-test instance that runs `access:seedRoles` before every function call, as if the migration had just run
 * over whatever the fixture wrote, so a profile written with `role: "admin"` or a grant holds its system role.
 */
export function withSeededRoles<T extends object>(t: T): T {
  const seed = (target: object) => (target as { mutation: (ref: unknown, args: object) => Promise<unknown> }).mutation(internal.access.seedRoles, {});
  const wrap = <U extends object>(target: U, root: object): U => new Proxy(target, {
    get(object, key, receiver) {
      const value = Reflect.get(object, key, receiver);
      if (typeof value !== "function") return value;
      if (key === "withIdentity") return (...args: unknown[]) => wrap(value.apply(object, args), root);
      if (typeof key === "string" && calls.has(key)) return async (...args: unknown[]) => { await seed(root); return value.apply(object, args); };
      return value.bind(object);
    },
  });
  return wrap(t, t);
}

type Test = Pick<TestConvex<typeof schema>, "mutation" | "run">;
/** Whoever gives or takes the role: an owner, or anyone holding `roles.manage` and every key of the role. */
type Caller = Pick<TestConvexForDataModel<DataModelFromSchemaDefinition<typeof schema>>, "mutation">;
/** A system role given by hand. The tag roles follow the community tag and are never given. */
export type GivenRole = Exclude<(typeof systemRoles)[number], { tagDivision: string }>["system"];

/** A system role's ID, seeding the system roles first, as `access:seedRoles` does on a deployment. */
export async function systemRoleId(t: Test, system: (typeof systemRoles)[number]["system"]): Promise<Id<"roles">> {
  await t.mutation(internal.access.seedRoles, {});
  return (await t.run((ctx) => ctx.db.query("roles").withIndex("by_system", (q) => q.eq("system", system)).unique()))!._id;
}

export async function giveRole(t: Test, by: Caller, ownerId: string, system: GivenRole) {
  await by.mutation(api.roles.assign, { roleId: await systemRoleId(t, system), ownerId });
}

export async function takeRole(t: Test, by: Caller, ownerId: string, system: GivenRole) {
  await by.mutation(api.roles.unassign, { roleId: await systemRoleId(t, system), ownerId });
}
