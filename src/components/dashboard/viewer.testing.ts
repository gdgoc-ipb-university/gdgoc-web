import { adminPermissions, permissions, type Permission } from "gdgoc-api/packages/shared/src/lib/permissions";

/** Who a test views the dashboard as: an owner, a member holding the Admin role, or a member with no role. */
export type TestViewer = "owner" | "admin" | "member";

/** `dashboard.viewer`'s role for a test viewer: holding Admin makes no one an owner (#702). */
export const roleFor = (viewer: TestViewer) => viewer === "owner" ? "owner" as const : "member" as const;

/** A test viewer's keys as `dashboard.viewer` returns them: every key for owners, Admin's for admins, then `extra`. */
export function keysFor(role: TestViewer, extra: Permission[] = []): Permission[] {
  const held = new Set<Permission>([...(role === "owner" ? permissions : role === "admin" ? adminPermissions : []), ...extra]);
  return permissions.filter((key) => held.has(key));
}
