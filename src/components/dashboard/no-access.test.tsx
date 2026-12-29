import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ViewerContext, type DashboardViewer } from "./viewer";
import { AccessLogPage } from "./access-log";
import { DashboardAppreciationReview } from "./appreciation";
import { EditAssignmentPage, NewAssignmentPage } from "./assignments";
import { CardPrintPage } from "./card-print";
import { GatheringDetail, GatheringsPage } from "./gatherings";
import { GogoFrame } from "./gogo/frame";
import { LeagueReviewList } from "./league-review/list";
import { LeagueReviewTeam } from "./league-review/team";
import { MemberDetail } from "./member-detail";
import { MembersPage } from "./members";
import { ProgramRoster, ProgramsPage } from "./program";
import { NewRolePage, RolePage, RolesPage } from "./roles";
import { TechLeagueTeams } from "./tech-league";
import { TechSupportQueue } from "./tech-support-queue";
import { permissionCatalog, type Permission } from "@/lib/permissions";

// Every staff page for a member who holds no key (#700): the page names the permission it needs, and asks the server nothing.
const asked: unknown[] = [];
vi.mock("@/lib/backend/hooks", () => ({
  useQuery: (_fn: unknown, args: unknown) => { if (args !== "skip") asked.push(args); return undefined; },
  usePaginatedQuery: (_fn: unknown, args: unknown) => { if (args !== "skip") asked.push(args); return { results: [], status: "LoadingFirstPage", loadMore: () => {} }; },
  useMutation: () => vi.fn(), useAction: () => vi.fn(),
  useBackend: () => ({ query: vi.fn(async (...args: unknown[]) => { asked.push(args); return null; }) }),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(),
}));

const member: DashboardViewer = {
  id: "me" as DashboardViewer["id"], name: "Saya", email: "me@example.com", role: "member", active: true, onboarded: true, permissions: [], roles: [],
  memberType: "member", division: null, tagConfirmed: false, campus: "", studyProgram: "", instagram: "", doorHelper: false, photo: null, photoUploaded: false,
};
afterEach(() => { cleanup(); asked.length = 0; });

const pages: [string, ReactNode, Permission][] = [
  ["Anggota", <MembersPage key="page" />, "members.view"],
  ["a member's page", <MemberDetail key="page" ownerId="u1" />, "members.view"],
  ["Riwayat akses", <AccessLogPage key="page" />, "accessLog.view"],
  ["Cetak kartu", <CardPrintPage key="page" />, "cards.manage"],
  ["Program", <ProgramsPage key="page" />, "programs.view"],
  ["a program's roster", <ProgramRoster key="page" slug="catalyst-2026" />, "programs.view"],
  ["Tugas baru", <NewAssignmentPage key="page" />, "assignments.manage"],
  ["Ubah tugas", <EditAssignmentPage key="page" id="a1" />, "assignments.manage"],
  ["Kehadiran", <GatheringsPage key="page" />, "gatherings.manage"],
  ["a gathering", <GatheringDetail key="page" id="g1" />, "gatherings.manage"],
  ["Tinjau apresiasi", <DashboardAppreciationReview key="page" />, "appreciations.review"],
  ["Antrean Tech Support", <TechSupportQueue key="page" />, "techSupport.handle"],
  ["Tech League", <TechLeagueTeams key="page" />, "league.view"],
  ["Dokumen Tech League", <LeagueReviewList key="page" />, "league.documents.review"],
  ["a team's documents", <LeagueReviewTeam key="page" code="K7M2Q9XA" />, "league.documents.review"],
  ["Gogo", <GogoFrame key="page"><p>Ingatan</p></GogoFrame>, "gogo.manage"],
  ["Peran", <RolesPage key="page" />, "roles.manage"],
  ["Buat peran", <NewRolePage key="page" />, "roles.manage"],
  ["a role", <RolePage key="page" id="r1" />, "roles.manage"],
];

describe("staff pages without their permission (#700)", () => {
  it.each(pages)("%s names its permission and asks the server nothing", (_name, page, permission) => {
    render(<ViewerContext.Provider value={member}>{page}</ViewerContext.Provider>);
    expect(screen.getByRole("heading", { name: "Belum ada akses ke halaman ini." })).toBeTruthy();
    expect(screen.getByText(new RegExp(`“${permissionCatalog[permission].label}”`))).toBeTruthy();
    expect(asked).toEqual([]);
  });
});
