"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useQuery } from "@/lib/backend/hooks";
import { api } from "@/lib/backend/api";
import { elysia } from "@/lib/backend/config";
import type { Permission } from "@/lib/permissions";
import { relativeLabel, useNow } from "../shared";
import { can, useDashboardViewer } from "../viewer";
import { NoAccess } from "../no-access";

/** The Gogo page's tabs, one route each (#405). DM needs a key of its own, and gdgoc-api (#929). */
const gogoTabs: { href: string; label: string; permission?: Permission }[] = [
  { href: "/dashboard/gogo", label: "Ingatan" },
  { href: "/dashboard/gogo/pengajar", label: "Pengajar" },
  { href: "/dashboard/gogo/channel", label: "Channel" },
  { href: "/dashboard/gogo/aktivitas", label: "Aktivitas" },
  ...(elysia ? [{ href: "/dashboard/gogo/dm", label: "DM", permission: "gogo.dms" as const }] : []),
  { href: "/dashboard/gogo/riwayat", label: "Riwayat" },
];

/** When Gogo last called the sync API, or that it never has. */
function SyncStatus() {
  const overview = useQuery(api.gogo.overview, {});
  const now = useNow();
  if (overview === undefined) return <p className="dash-gogo-sync" role="status">Memeriksa sinkronisasi Gogo…</p>;
  if (overview.lastSeenAt === null) {
    return <p className="dash-gogo-sync" data-state="never" role="status"><span className="status-dot" />Gogo belum pernah tersambung ke situs. Perubahan di sini disimpan dan sampai ke Gogo setelah tersambung.</p>;
  }
  return <p className="dash-gogo-sync" data-state="seen" role="status"><span className="status-dot" />Gogo terakhir tersambung {relativeLabel(overview.lastSeenAt, now)}. Perubahan sampai ke Gogo dalam sekitar satu menit.</p>;
}

/** Staff and Moderator Discord (#673): the intro, the sync status and the tabs around each Gogo page. Members' /memori notes are never here. */
export function GogoFrame({ children }: { children: ReactNode }) {
  const viewer = useDashboardViewer();
  const pathname = usePathname();
  if (!can(viewer, "gogo.manage")) return <NoAccess permission="gogo.manage" />;
  return <>
    <div className="dash-intro"><h1>Gogo.</h1>
      <p>Ingatan komunitas yang dipelajari Gogo, siapa yang boleh mengajarinya, di channel mana ia membaca, dan seberapa banyak ia menjawab. Catatan Memori milik member tetap di Gogo dan tidak pernah tampil di sini.</p>
      <SyncStatus /></div>
    <nav className="dash-tabs dash-gogo-tabs" aria-label="Bagian Gogo">
      {gogoTabs.filter(({ permission }) => !permission || can(viewer, permission)).map((tab) => <Link key={tab.href} className="dash-tab" href={tab.href} aria-current={pathname === tab.href ? "page" : undefined}>{tab.label}</Link>)}
    </nav>
    {children}
  </>;
}
