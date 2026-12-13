"use client";

import * as convex from "convex/react";
import type { FunctionArgs, FunctionReference, FunctionReturnType, OptionalRestArgs } from "convex/server";
import { elysia } from "./config";
import * as http from "./query";

type Write<F extends FunctionReference<"mutation" | "action">> = (...args: OptionalRestArgs<F>) => Promise<FunctionReturnType<F>>;
type Reader = { query<Q extends FunctionReference<"query">>(ref: Q, args: FunctionArgs<Q>): Promise<FunctionReturnType<Q>> };
type Adapter = {
  useQuery<Q extends FunctionReference<"query">>(ref: Q, ...args: convex.OptionalRestArgsOrSkip<Q>): FunctionReturnType<Q> | undefined;
  usePaginatedQuery: typeof convex.usePaginatedQuery;
  useMutation<M extends FunctionReference<"mutation">>(ref: M): Write<M>;
  useAction<A extends FunctionReference<"action">>(ref: A): Write<A>;
  useConvexAuth(): { isLoading: boolean; isAuthenticated: boolean };
  useConvex(): Reader;
};

// A constant for the lifetime of the build. Keep the same signatures (including optional args and skip).
const adapter: Adapter = elysia ? http : convex;
export function useQuery<Q extends FunctionReference<"query">>(ref: Q, ...args: convex.OptionalRestArgsOrSkip<Q>) {
  return adapter.useQuery(ref, ...args);
}
export function usePaginatedQuery<Q extends convex.PaginatedQueryReference>(ref: Q, args: convex.PaginatedQueryArgs<Q> | "skip", options: { initialNumItems: number }) {
  return adapter.usePaginatedQuery(ref, args, options);
}
export function useMutation<M extends FunctionReference<"mutation">>(ref: M) { return adapter.useMutation(ref); }
export function useAction<A extends FunctionReference<"action">>(ref: A) { return adapter.useAction(ref); }
export function useBackendAuth() { return adapter.useConvexAuth(); }
export function useBackend() { return adapter.useConvex(); }
