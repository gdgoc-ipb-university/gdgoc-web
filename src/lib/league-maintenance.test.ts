import { describe, expect, it } from "vitest";
import { maintenanceFrom, maintenanceMessage, maintenanceWording, pausedAt, pausedLabel, upcomingAt, upcomingMessage } from "gdgoc-api/packages/shared/src/lib/league-maintenance";

const until = Date.parse("2026-12-08T03:00:00+07:00");

describe("the league maintenance switch", () => {
  it("pauses nothing while LEAGUE_MAINTENANCE is unset, empty or unknown", () => {
    expect(maintenanceFrom({})).toBeNull();
    expect(maintenanceFrom({ LEAGUE_MAINTENANCE: " " })).toBeNull();
    expect(maintenanceFrom({ LEAGUE_MAINTENANCE: "karya" })).toBeNull();
  });

  it("reads the parts, all of them, and the end", () => {
    const now = { from: null, kind: "pemeliharaan" };
    expect(maintenanceFrom({ LEAGUE_MAINTENANCE: "payment" })).toEqual({ parts: ["payment"], until: null, ...now });
    expect(maintenanceFrom({ LEAGUE_MAINTENANCE: " Payment , registration" })).toEqual({ parts: ["registration", "payment"], until: null, ...now });
    expect(maintenanceFrom({ LEAGUE_MAINTENANCE: "all", LEAGUE_MAINTENANCE_UNTIL: "2026-12-08T03:00:00+07:00" })).toEqual({ parts: ["registration", "payment"], until, ...now });
    expect(maintenanceFrom({ LEAGUE_MAINTENANCE: "all", LEAGUE_MAINTENANCE_UNTIL: "besok" })).toEqual({ parts: ["registration", "payment"], until: null, ...now });
  });

  it("reads the start and the wording, and falls back to now and pemeliharaan (#826)", () => {
    const from = Date.parse("2026-12-08T01:00:00+07:00");
    expect(maintenanceFrom({ LEAGUE_MAINTENANCE: "payment", LEAGUE_MAINTENANCE_FROM: "2026-12-08T01:00:00+07:00", LEAGUE_MAINTENANCE_KIND: " Jeda " })).toEqual({ parts: ["payment"], from, until: null, kind: "jeda" });
    expect(maintenanceFrom({ LEAGUE_MAINTENANCE: "payment", LEAGUE_MAINTENANCE_FROM: "jam 1", LEAGUE_MAINTENANCE_KIND: "libur" })).toEqual({ parts: ["payment"], from: null, until: null, kind: "pemeliharaan" });
    // Without parts nothing is paused, whatever the rest says.
    expect(maintenanceFrom({ LEAGUE_MAINTENANCE_FROM: "2026-12-08T01:00:00+07:00" })).toBeNull();
  });

  it("starts by itself at the start, and announces it before (#826)", () => {
    const from = Date.parse("2026-12-08T01:00:00+07:00");
    const maintenance = { parts: ["payment" as const], from, until, kind: "pemeliharaan" as const };
    expect([pausedAt(maintenance, from - 1), upcomingAt(maintenance, from - 1)]).toEqual([[], ["payment"]]);
    expect([pausedAt(maintenance, from), upcomingAt(maintenance, from)]).toEqual([["payment"], []]);
    expect([pausedAt(maintenance, until - 1), pausedAt(maintenance, until)]).toEqual([["payment"], []]);
    // No start, or an end before it, announces nothing.
    expect(upcomingAt({ ...maintenance, from: null }, from - 1)).toEqual([]);
    expect(upcomingAt({ ...maintenance, until: from }, from - 1)).toEqual([]);
    expect(upcomingMessage(maintenance)).toBe("Pembayaran akan dijeda untuk pemeliharaan mulai Selasa, 8 Desember 2026, pukul 01.00 WIB sampai pukul 03.00 WIB.");
    expect(upcomingMessage({ ...maintenance, until: null, kind: "jeda" })).toBe("Pembayaran akan dijeda mulai Selasa, 8 Desember 2026, pukul 01.00 WIB.");
    expect(upcomingMessage({ ...maintenance, until: until + 86400000, kind: "jeda" })).toBe("Pembayaran akan dijeda mulai Selasa, 8 Desember 2026, pukul 01.00 WIB sampai Rabu, 9 Desember 2026, pukul 03.00 WIB.");
  });

  it("ends by itself at the end", () => {
    const maintenance = { parts: ["registration" as const], from: null, until, kind: "pemeliharaan" as const };
    expect(pausedAt(maintenance, until - 1)).toEqual(["registration"]);
    expect(pausedAt(maintenance, until)).toEqual([]);
    expect(pausedAt({ parts: ["payment"], from: null, until: null, kind: "pemeliharaan" }, until + 86400000)).toEqual(["payment"]);
    expect(pausedAt(null, until)).toEqual([]);
  });

  it("says what is paused and when it comes back", () => {
    expect(pausedLabel(["registration", "payment"])).toBe("pendaftaran tim dan pembayaran");
    expect(maintenanceMessage(["payment"], until)).toBe("Pembayaran Tech League sedang dalam pemeliharaan sampai Selasa, 8 Desember 2026, 03.00 WIB. Coba lagi setelah itu.");
    expect(maintenanceMessage(["registration"], null)).toBe("Pendaftaran tim Tech League sedang dalam pemeliharaan. Coba lagi nanti.");
    // A planned break (#826).
    expect(maintenanceMessage(["payment"], until, "jeda")).toBe("Pembayaran Tech League sedang dijeda sampai Selasa, 8 Desember 2026, 03.00 WIB. Coba lagi setelah itu.");
    expect(maintenanceWording(["payment"], "jeda")).toEqual({ title: "Jeda terjadwal", body: "Pembayaran Tech League dijeda sesuai jadwal panitia. Bagian lain tetap bisa dibuka seperti biasa." });
    expect(maintenanceWording(["registration", "payment"]).title).toBe("Sedang pemeliharaan");
  });
});
