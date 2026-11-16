import { describe, expect, it } from "vitest";
import { osdMode, tapeCounter, windSpeed } from "./osd";

describe("on-screen display mode", () => {
  it("plays at reading speed and winds when the page scrolls fast, either way", () => {
    expect(osdMode({ animated: true, atEnd: false, speed: 0 })).toBe("play");
    expect(osdMode({ animated: true, atEnd: false, speed: windSpeed - 0.1 })).toBe("play");
    expect(osdMode({ animated: true, atEnd: false, speed: windSpeed })).toBe("ff");
    expect(osdMode({ animated: true, atEnd: false, speed: -windSpeed * 2 })).toBe("rew");
  });

  it("stops at the end of the page, whatever the speed", () => {
    expect(osdMode({ animated: true, atEnd: true, speed: 9 })).toBe("stop");
  });

  it("is paused while the site's motion is off", () => {
    expect(osdMode({ animated: false, atEnd: false, speed: 9 })).toBe("pause");
    expect(osdMode({ animated: false, atEnd: true, speed: 0 })).toBe("pause");
  });
});

describe("tape counter", () => {
  it("counts hours, minutes, seconds and frames from the scroll position", () => {
    expect(tapeCounter(0)).toBe("SP 0:00:00:00");
    expect(tapeCounter(96)).toBe("SP 0:00:01:00");
    expect(tapeCounter(96 * 11 + 57.6)).toBe("SP 0:00:11:18");
    expect(tapeCounter(96 * 75)).toBe("SP 0:01:15:00");
    expect(tapeCounter(-40)).toBe("SP 0:00:00:00");
  });
});
