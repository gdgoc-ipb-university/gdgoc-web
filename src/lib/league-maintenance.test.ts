import { describe, expect, it } from "vitest";
import { maintenanceFrom, maintenanceMessage, pausedAt, pausedLabel } from "./league-maintenance";

const until = Date.parse("2026-12-08T03:00:00+07:00");

describe("the league maintenance switch", () => {
  it("pauses nothing while LEAGUE_MAINTENANCE is unset, empty or unknown", () => {
    expect(maintenanceFrom({})).toBeNull();
    expect(maintenanceFrom({ LEAGUE_MAINTENANCE: " " })).toBeNull();
    expect(maintenanceFrom({ LEAGUE_MAINTENANCE: "karya" })).toBeNull();
  });

  it("reads the parts, all of them, and the end", () => {
    expect(maintenanceFrom({ LEAGUE_MAINTENANCE: "payment" })).toEqual({ parts: ["payment"], until: null });
    expect(maintenanceFrom({ LEAGUE_MAINTENANCE: " Payment , registration" })).toEqual({ parts: ["registration", "payment"], until: null });
    expect(maintenanceFrom({ LEAGUE_MAINTENANCE: "all", LEAGUE_MAINTENANCE_UNTIL: "2026-12-08T03:00:00+07:00" })).toEqual({ parts: ["registration", "payment"], until });
    expect(maintenanceFrom({ LEAGUE_MAINTENANCE: "all", LEAGUE_MAINTENANCE_UNTIL: "besok" })).toEqual({ parts: ["registration", "payment"], until: null });
  });

  it("ends by itself at the end", () => {
    const maintenance = { parts: ["registration" as const], until };
    expect(pausedAt(maintenance, until - 1)).toEqual(["registration"]);
    expect(pausedAt(maintenance, until)).toEqual([]);
    expect(pausedAt({ parts: ["payment"], until: null }, until + 86400000)).toEqual(["payment"]);
    expect(pausedAt(null, until)).toEqual([]);
  });

  it("says what is paused and when it comes back", () => {
    expect(pausedLabel(["registration", "payment"])).toBe("pendaftaran tim dan pembayaran");
    expect(maintenanceMessage(["payment"], until)).toBe("Pembayaran Tech League sedang dalam pemeliharaan sampai Selasa, 8 Desember 2026, 03.00 WIB. Coba lagi setelah itu.");
    expect(maintenanceMessage(["registration"], null)).toBe("Pendaftaran tim Tech League sedang dalam pemeliharaan. Coba lagi nanti.");
  });
});
