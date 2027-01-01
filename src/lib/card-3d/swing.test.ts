import { describe, expect, it } from "vitest";
import { createSwing, type Swing } from "./swing";

const strap = 4, clip = 1.9;
function run(swing: Swing, seconds: number, each?: () => void) {
  for (let t = 0; t < seconds; t += 1 / 60) { swing.advance(1 / 60); each?.(); }
}
const chain = (swing: Swing) => [...swing.rope, swing.bar].reduce((sum, point, i, all) => i ? sum + Math.hypot(point.x - all[i - 1].x, point.y - all[i - 1].y, point.z - all[i - 1].z) : 0, 0);

describe("the card on its strap", () => {
  it("drops in, sways, and comes to rest hanging under its anchor within a few seconds", () => {
    const swing = createSwing({ strap, clip });
    swing.drop(14);
    let widest = 0;
    run(swing, 1.5, () => { widest = Math.max(widest, Math.abs(swing.mass.x)); });
    expect(swing.awake).toBe(true);
    expect(widest).toBeGreaterThan(0.5);
    run(swing, 8);
    expect(swing.awake).toBe(false);
    expect(Math.abs(swing.mass.x)).toBeLessThan(0.05);
    expect(Math.abs(swing.bar.y)).toBeLessThan(0.1);
    // Taut, so the clip hangs straight under the strap.
    for (const point of swing.rope) expect(Math.abs(point.x - swing.bar.x)).toBeLessThan(0.03);
  });

  it("turns the back exactly straight on once settled, and the front again with a full turn", () => {
    const swing = createSwing({ strap, clip });
    swing.face("back", false);
    run(swing, 6);
    expect(swing.awake).toBe(false);
    expect([swing.yaw, swing.pitch, swing.roll]).toEqual([Math.PI, 0, 0]);
    swing.face("front", true);
    expect(swing.awake).toBe(false);
    expect(Math.abs(swing.yaw - 2 * Math.PI)).toBeLessThan(0.3);
  });

  it("keeps the strap whole and every point finite through a violent drag and flick", () => {
    const swing = createSwing({ strap, clip });
    const follow = swing.grab(1, -6);
    let longest = 0;
    for (let i = 0; i < 40; i++) { follow((i % 2 ? 1 : -1) * 30, 12); run(swing, 0.05, () => { longest = Math.max(longest, chain(swing)); }); }
    swing.release();
    run(swing, 2, () => { longest = Math.max(longest, chain(swing)); });
    expect(longest).toBeLessThan((strap + clip) * 1.25);
    expect(Number.isFinite(swing.mass.x + swing.mass.y + swing.mass.z + swing.yaw)).toBe(true);
    run(swing, 15);
    expect(swing.awake).toBe(false);
  });
});
