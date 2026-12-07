/**
 * For test fixtures while the old grants live beside roles (#698–#702): a convex-test instance that runs
 * `access:seedRoles` before every function call, as if the migration had just run over whatever the fixture wrote, so a
 * profile written with `role: "admin"` or a grant holds its system role. Goes with the old grants in #702. The two dots
 * in the name keep it out of the deployed functions.
 */
import { internal } from "./_generated/api";

const calls = new Set(["query", "mutation", "action"]);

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
