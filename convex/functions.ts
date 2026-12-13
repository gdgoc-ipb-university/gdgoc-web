import { action as convexAction, mutation as convexMutation, type ActionCtx, type MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { readOnly, viewOf } from "./access";
import { ConvexError } from "convex/values";
import { build } from "./cutoverBuild";

export function requireUploadsOpen() {
  if (build && build.mode !== "live") throw new ConvexError({ code: "CUTOVER", message: "Unggahan dijeda. Muat ulang halaman nanti." });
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
