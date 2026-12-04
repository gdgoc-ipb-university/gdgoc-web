import { describe, expect, it } from "vitest";
import { countdownLabel, deviceLabel, endOfDay, wibLabel, windowLabels } from "./league-time";

describe("league deadlines", () => {
  const due = endOfDay("2026-12-09");

  it("read in WIB as PRD section 10 writes them, ending a day at 23.59", () => {
    expect(due).toBe(Date.parse("2026-12-09T23:59:59.999+07:00"));
    expect(wibLabel(due)).toBe("Rabu, 9 Desember 2026, 23.59 WIB");
    expect(wibLabel(Date.parse("2027-01-06T20:00:00+07:00"))).toBe("Rabu, 6 Januari 2027, 20.00 WIB");
    expect(windowLabels({ opensAt: "2026-12-07", closesAt: "2027-01-06" })).toEqual({ opens: "Senin, 7 Desember 2026, 00.00 WIB", closes: "Rabu, 6 Januari 2027, 23.59 WIB" });
  });

  it("add the device's time when it is not on WIB, with the day when it differs", () => {
    expect(deviceLabel(due, "Asia/Jakarta")).toBeNull();
    expect(deviceLabel(due, "Asia/Pontianak")).toBeNull();
    expect(deviceLabel(due, "Asia/Makassar")).toBe("Kamis, 10 Desember, 00.59 di perangkatmu");
    expect(deviceLabel(due, "UTC")).toBe("16.59 di perangkatmu");
  });

  it("count down in days and hours, then hours and minutes, then minutes", () => {
    const now = Date.parse("2026-12-07T09:30:00+07:00");
    expect(countdownLabel(due, now)).toBe("2 hari 14 jam lagi");
    expect(countdownLabel(now + 2 * 86400000, now)).toBe("2 hari lagi");
    expect(countdownLabel(now + 3 * 3600000 + 12 * 60000, now)).toBe("3 jam 12 menit lagi");
    expect(countdownLabel(now + 12 * 60000 + 30000, now)).toBe("12 menit lagi");
    expect(countdownLabel(now + 30000, now)).toBe("kurang dari 1 menit lagi");
    expect(countdownLabel(now, now)).toBeNull();
  });
});
