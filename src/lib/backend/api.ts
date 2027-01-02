import type { eden } from "./eden";

type Client = ReturnType<typeof eden>;
type Route = { post(...args: never[]): Promise<unknown> };
declare const types: unique symbol;

/** A gdgoc-api function by its name, such as "league:mine", typed with what its route takes and answers. */
export type Endpoint<Args = never, Answer = unknown> = string & { readonly [types]?: { args(args: Args): void; answer: Answer } };

/** Pages still read a row's `id` as `_id`; the end of #850's stack removes this. */
type WithId<T> = T extends readonly (infer Row)[] ? WithId<Row>[] : T extends object ? { [K in keyof T]: WithId<T[K]> } & (T extends { id: string } ? { _id: string } : unknown) : T;

type EndpointOf<R> = R extends { post(body: infer Body, ...rest: never[]): Promise<infer Reply> }
  ? Endpoint<Exclude<Body, undefined>, Extract<Reply, { error: null }> extends { data: infer Data } ? WithId<Data> : never> : never;

/** Every function gdgoc-api serves as `POST /<module>/<name>`, read from its exported `App`, so nothing is listed here. */
type Api = { [M in keyof Client]: { [F in keyof Client[M] as Client[M][F] extends Route ? F : never]: EndpointOf<Client[M][F]> } };

export type Args<E> = E extends Endpoint<infer A, unknown> ? A : never;
export type Answer<E> = E extends Endpoint<never, infer R> ? R : never;

/** `api.league.mine` is the name "league:mine"; its type carries the arguments and the answer. */
export const api = new Proxy({}, {
  get: (_, module) => new Proxy({}, { get: (_, name) => `${String(module)}:${String(name)}` }),
}) as Api;
