import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { catalyst } from "gdgoc-api/packages/shared/src/lib/catalyst";
import { dayLabel, rangeLabel } from "gdgoc-api/packages/shared/src/lib/schedule";
import JoinPage from "./bergabung/page";
import ProgramPage from "./program/page";
import CatalystPage from "./program/catalyst/page";

vi.mock("@/components/header", () => ({ Header: () => null }));
vi.mock("@/components/join-footer", () => ({ JoinFooter: () => null }));

/**
 * The public pages while `catalyst.scheduleOnHold` is true (#210): no Catalyst date anywhere, and the schedule is said
 * to follow on Instagram. When the dates are confirmed and the switch is turned off, these give way to the dated pages.
 */

/** An ISO date, or a day and month as `dayLabel` and `rangeLabel` write them ("2 November", "2–22 November"). */
const anyDate = /\d{4}-\d{2}-\d{2}|\d{1,2}(–\d{1,2})? (Januari|Februari|Maret|April|Mei|Juni|Juli|Agustus|September|Oktober|November|Desember)/;

/** Every Catalyst date as a page would write it: ISO, as a day, and each timeline step as a range. */
const catalystDates = [...new Set(catalyst.timeline.flatMap((step) => {
  const end = "end" in step ? step.end : undefined;
  const days = end ? [step.start, end] : [step.start];
  return [...days, ...days.map(dayLabel), rangeLabel(step.start, end)];
}))];

afterEach(cleanup);

describe("/program/catalyst while the schedule is on hold", () => {
  it("offers no sign-up, no Jadwal section and no date, its structured data included", () => {
    const { container } = render(<CatalystPage />);
    expect(within(screen.getByRole("status")).queryByRole("link", { name: /Daftar/ })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Jadwal" })).toBeNull();
    expect(container.innerHTML).not.toMatch(anyDate);
  });
});

describe.each([
  { path: "/bergabung", Page: JoinPage, heading: "Belajar terstruktur: GDGoC Catalyst" },
  { path: "/program", Page: ProgramPage, heading: "GDGoC Catalyst" },
])("$path while the Catalyst schedule is on hold", ({ Page, heading }) => {
  it("says the Catalyst schedule follows on Instagram, and gives no Catalyst date", async () => {
    const { container } = render(await Page());
    const card = screen.getByRole("heading", { name: heading }).closest("li")!;
    expect(card.querySelector(".program-schedule")?.textContent).toBe(catalyst.scheduleToFollow);
    expect(card.textContent).not.toMatch(anyDate);
    for (const date of catalystDates) expect(container.innerHTML).not.toContain(date);
  });
});
