import { DEFAULT_PAGE_SIZE, pageSizes } from "./member-table";

// A staff list's state in its URL, as the members table keeps it (`member-table.ts`): `?q=` for the search, one key
// per filter, `page` and `size`. Back and forward then move between pages and filters, a reload keeps them, and a link
// shares them. Values outside a filter's choices, and defaults, are left out of the URL.

/** Each filter's choices, the first being its default. */
export type ListSpec<F extends Record<string, string>> = { [K in keyof F]: readonly F[K][] };
export type ListParams<F extends Record<string, string>> = { search: string; filters: F; page: number; pageSize: number };

const defaultsOf = <F extends Record<string, string>>(spec: ListSpec<F>) =>
  Object.fromEntries(Object.entries(spec).map(([key, values]) => [key, (values as readonly string[])[0]])) as F;

export function readListParams<F extends Record<string, string>>(params: Pick<URLSearchParams, "get">, spec: ListSpec<F>): ListParams<F> {
  const page = Number(params.get("page")), size = Number(params.get("size"));
  const filters = defaultsOf(spec);
  for (const [key, values] of Object.entries(spec) as [keyof F & string, readonly string[]][]) {
    const value = params.get(key);
    if (value !== null && values.includes(value)) filters[key] = value as F[typeof key];
  }
  return {
    search: (params.get("q") ?? "").slice(0, 80),
    filters,
    page: Number.isInteger(page) && page > 1 ? page : 1,
    pageSize: (pageSizes as readonly number[]).includes(size) ? size : DEFAULT_PAGE_SIZE,
  };
}

/** The query string for a list state, defaults left out, so the plain list keeps a plain URL. */
export function listParamsString<F extends Record<string, string>>(state: ListParams<F>, spec: ListSpec<F>) {
  const params = new URLSearchParams();
  if (state.search.trim()) params.set("q", state.search.trim());
  const defaults = defaultsOf(spec);
  for (const key of Object.keys(spec) as (keyof F & string)[]) if (state.filters[key] !== defaults[key]) params.set(key, state.filters[key]);
  if (state.page > 1) params.set("page", String(state.page));
  if (state.pageSize !== DEFAULT_PAGE_SIZE) params.set("size", String(state.pageSize));
  const query = params.toString();
  return query ? `?${query}` : "";
}

/** How many filters differ from their defaults, for "Hapus filter". */
export function changedFilters<F extends Record<string, string>>(filters: F, spec: ListSpec<F>) {
  const defaults = defaultsOf(spec);
  return (Object.keys(spec) as (keyof F)[]).filter((key) => filters[key] !== defaults[key]).length;
}
