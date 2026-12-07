import { adminPermissions, permissions, type Permission } from "@/lib/permissions";

/** A test viewer's keys as `dashboard.viewer` returns them: every key for owners, Admin's for admins, then `extra`. */
export function keysFor(role: "owner" | "admin" | "member", extra: Permission[] = []): Permission[] {
  const held = new Set<Permission>([...(role === "owner" ? permissions : role === "admin" ? adminPermissions : []), ...extra]);
  return permissions.filter((key) => held.has(key));
}
