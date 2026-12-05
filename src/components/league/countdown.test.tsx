import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LeagueCountdown } from "./countdown";

const opensAt = Date.parse("2026-12-07T00:00:00+07:00");
const closesAt = Date.parse("2027-01-04T23:59:59.999+07:00");
const at = (time: string) => { vi.useFakeTimers(); vi.setSystemTime(new Date(time)); };
const units = () => [...document.querySelectorAll(".league-countdown-unit")].map((unit) => unit.textContent);

afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("the hero's countdown (#543)", () => {
  it("counts to the opening before registration opens, for the eye only", () => {
    at("2026-12-05T21:00:00+07:00");
    const { container } = render(<LeagueCountdown opensAt={opensAt} closesAt={closesAt} />);
    expect(screen.getByText("Pendaftaran dibuka dalam")).toBeTruthy();
    expect(units()).toEqual(["01hari", "03jam", "00menit", "00detik"]);
    expect(container.firstElementChild?.getAttribute("aria-hidden")).toBe("true");
  });

  it("counts to the closing while registration is open, and ticks each second", () => {
    at("2026-12-08T10:00:00+07:00");
    render(<LeagueCountdown opensAt={opensAt} closesAt={closesAt} />);
    expect(screen.getByText("Pendaftaran ditutup dalam")).toBeTruthy();
    expect(units()).toEqual(["27hari", "13jam", "59menit", "59detik"]);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(units()).toEqual(["27hari", "13jam", "59menit", "58detik"]);
  });

  it("says registration has closed after the closing", () => {
    at("2027-01-05T00:00:01+07:00");
    render(<LeagueCountdown opensAt={opensAt} closesAt={closesAt} />);
    expect(screen.getByText("Pendaftaran sudah ditutup")).toBeTruthy();
    expect(units()).toEqual([]);
  });
});
