import { action as convexAction, mutation as convexMutation, query, type ActionCtx, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { RegisteredQuery } from "convex/server";
import { internal } from "./_generated/api";
import { readOnly, viewOf } from "./access";
import { ConvexError, v, type ObjectType, type PropertyValidators } from "convex/values";
import { build } from "./cutoverBuild";
import { signedUrlSeconds } from "../src/lib/league-submission";
import { presign, type BucketConfig } from "../src/lib/s3-sign";

/**
 * Before #787 these Convex queries took exactly {}. Validate both wire contracts, never a partial page.
 * Both paths go through the same authorized load. Only the page signature belongs in the generated API:
 * new callers (including the Elysia adapter) must supply all the filters and receive a page, not a union.
 */
export function pagedQuery<Fields extends PropertyValidators, Data, Page extends { rows: unknown[] }>(definition: {
  args: Fields;
  load: (ctx: QueryCtx) => Promise<Data>;
  legacy: (ctx: QueryCtx, data: Data) => Promise<unknown>;
  page: (ctx: QueryCtx, data: Data, args: ObjectType<Fields>) => Promise<Page>;
}): RegisteredQuery<"public", ObjectType<Fields>, Promise<Page>> {
  // Convex 1.46 rejects a top-level union. The object validator checks types and rejects extra keys;
  // a nonempty object must also contain every key, before even the first read.
  const fields = Object.keys(definition.args);
  function complete(args: Partial<ObjectType<Fields>>): args is ObjectType<Fields> {
    return fields.every((key) => Object.hasOwn(args, key));
  }
  return query({
    args: v.object(definition.args).partial(),
    handler: async (ctx, args) => {
      if (complete(args)) return definition.page(ctx, await definition.load(ctx), args);
      if (Object.keys(args).length) throw new ConvexError({ code: "VALIDATION", message: "Filter halaman tidak lengkap. Muat ulang halaman." });
      return definition.legacy(ctx, await definition.load(ctx));
    },
  });
}

function uploadsPaused() {
  return new ConvexError({ code: "CUTOVER", message: "Unggahan dijeda. Muat ulang halaman nanti." });
}

export function requireUploadsOpen() {
  if (build && build.mode !== "live" && build.mode !== "holding") throw uploadsPaused();
}

// A denied grant rolls back the pending row and its quota charge in the same claim transaction.
export async function grantUpload<T extends { key: string }>(ctx: MutationCtx, claim: T): Promise<T & { grantedAt?: number }> {
  requireUploadsOpen();
  if (build?.mode !== "holding") return claim;
  const grantedAt = await ctx.runMutation(internal.cutover.grant, { cycle: build.cycle, kind: "r2" });
  if (signedUrlSeconds !== 300 || !Number.isSafeInteger(grantedAt) || grantedAt > Date.now() + 180_000) throw uploadsPaused();
  return { ...claim, grantedAt };
}

export function signUpload(config: BucketConfig, key: string, file: { type: string; size: number }, grantedAt: number | undefined): Promise<string> {
  // A delayed action must not extend a reservation made before hold.
  if (build?.mode === "holding" && !Number.isSafeInteger(grantedAt)) throw uploadsPaused();
  return presign(config, { method: "PUT", key, expiresIn: signedUrlSeconds, now: grantedAt ?? Date.now(), headers: { "content-type": file.type, "content-length": String(file.size) } });
}

// The builders every public write is made with (#803, ADR 0024). While the caller's session views the site as someone,
// they refuse before the handler runs, so nothing is sent, decided, paid, uploaded or edited in another account's name.
// A test fails on a public mutation or action built from Convex's own builders; `endViewMutation` and `fileOpenAction`
// are the two exceptions.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Definition = any;

/** A definition's handler, with `check` run first; the object and function forms Convex accepts alike. */
function guarded<Ctx>(definition: Definition, check: (ctx: Ctx) => Promise<void>) {
  const { handler, ...rest } = typeof definition === "function" ? { handler: definition } : definition;
  return { ...rest, handler: async (ctx: Ctx, args: unknown) => { await check(ctx); return handler(ctx, args); } };
}

/** A public mutation, refused while the session views as someone: one indexed read. */
export const mutation = ((definition: Definition) => convexMutation(guarded(definition, async (ctx: MutationCtx) => {
  if (await viewOf(ctx)) throw readOnly();
}))) as typeof convexMutation;

/** A public action, refused while the session views as someone: one internal query. */
export const action = ((definition: Definition) => convexAction(guarded(definition, async (ctx: ActionCtx) => {
  if (await ctx.runQuery(internal.viewAs.running, {})) throw readOnly();
}))) as typeof convexAction;

/** Convex's own mutation builder, for ending a view (`viewAs.stop`) and nothing else. */
export const endViewMutation = convexMutation;

/**
 * Convex's own action builder, for opening a file during a view (#810) and nothing else: the downloads in `fileOpens`
 * (`src/lib/view-as.ts`). Their `access` mutation checks the file as the account the view shows and logs every open
 * during a view under the staff account.
 */
export const fileOpenAction = convexAction;
