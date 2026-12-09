"use client";

import { createContext, useContext } from "react";
import type { FunctionReturnType } from "convex/server";
import type { api } from "../../../convex/_generated/api";
import type { Permission } from "@/lib/permissions";

export type DashboardViewer = NonNullable<FunctionReturnType<typeof api.dashboard.viewer>>;
export const ViewerContext = createContext<DashboardViewer | null>(null);

export function useDashboardViewer() {
  const viewer = useContext(ViewerContext);
  if (!viewer) throw new Error("useDashboardViewer must be used inside DashboardShell.");
  return viewer;
}

/** Whether the viewer holds a permission (#700). The server checks the same key; this decides what the dashboard offers. */
export function can(viewer: Pick<DashboardViewer, "permissions">, permission: Permission) { return viewer.permissions.includes(permission); }

/** "Pemilik" for owners; otherwise the member's roles, two at most and then "+N", or "Member" without one. */
export function accessLabel(viewer: Pick<DashboardViewer, "role" | "roles">) {
  if (viewer.role === "owner") return "Pemilik";
  if (!viewer.roles.length) return "Member";
  return viewer.roles.length > 2 ? `${viewer.roles.slice(0, 2).join(", ")} +${viewer.roles.length - 2}` : viewer.roles.join(", ");
}
