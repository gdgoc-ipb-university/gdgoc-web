import type { FunctionArgs, FunctionReference, FunctionReturnType } from "convex/server";
import type { api as generated } from "../../../convex/_generated/api";

declare const types: unique symbol;

/** A gdgoc-api function by its name, such as "league:mine", typed with what its route takes and answers. */
export type Endpoint<Args = never, Answer = unknown> = string & { readonly [types]?: { args(args: Args): void; answer: Answer } };

// The types still come from convex/; the next step of #850 reads them from gdgoc-api's `App`.
type EndpointOf<F> = F extends FunctionReference<"query" | "mutation" | "action"> ? Endpoint<FunctionArgs<F>, FunctionReturnType<F>> : never;
type Api = { [M in keyof typeof generated]: { [F in keyof (typeof generated)[M]]: EndpointOf<(typeof generated)[M][F]> } };

export type Args<E> = E extends Endpoint<infer A, unknown> ? A : never;
export type Answer<E> = E extends Endpoint<never, infer R> ? R : never;

/** `api.league.mine` is the name "league:mine"; its type carries the arguments and the answer. */
export const api = new Proxy({}, {
  get: (_, module) => new Proxy({}, { get: (_, name) => `${String(module)}:${String(name)}` }),
}) as Api;
