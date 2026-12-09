"use client";

import { AppreciationWorkspace } from "../appreciation/hub";
import { AppreciationReview } from "../appreciation/admin";
import { can, useDashboardViewer } from "./viewer";
import { NoAccess } from "./no-access";

export function DashboardAppreciation() {
  const viewer = useDashboardViewer();
  return <AppreciationWorkspace key={viewer.id} viewer={{ id: viewer.id, name: viewer.name, email: viewer.email, isAdmin: can(viewer, "appreciations.review"), memberType: viewer.memberType }} />;
}

export function DashboardAppreciationReview() {
  const viewer = useDashboardViewer();
  if (!can(viewer, "appreciations.review")) return <NoAccess permission="appreciations.review" />;
  return <AppreciationReview />;
}
