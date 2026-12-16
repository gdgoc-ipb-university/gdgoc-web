import { afterEach, expect, it, vi } from "vitest";
import { uploadStep } from "./league-upload";
import { putFile } from "./upload";

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

function transfer(status: number, controller: AbortController) {
  let sent = 0;
  vi.stubGlobal("XMLHttpRequest", class {
    status = 200;
    upload = {};
    open() {}
    setRequestHeader() {}
    onload!: () => void;
    onerror!: () => void;
    onloadend!: () => void;
    send() {
      this.status = sent++ ? 200 : status;
      if (this.status) this.onload(); else this.onerror();
      this.onloadend();
    }
  });
  const waiting = vi.fn();
  const { signal } = controller;
  const result = uploadStep(() => putFile("/put", new Blob(["%PDF"]), "application/pdf", vi.fn(), signal), signal, waiting);
  return { result, waiting, calls: () => sent };
}

it.each([400, 403, 429])("does not resend a rejected bucket PUT (%i)", async (status) => {
  const { result, calls, waiting } = transfer(status, new AbortController());
  await expect(result).rejects.toMatchObject({ status });
  expect(waiting).not.toHaveBeenCalled();
  expect(calls()).toBe(1);
});

it.each([[0, 0, 750], [500, 0.5, 1000], [503, 0.9, 1200]])("retries a failed bucket PUT (%i) after a jittered delay", async (status, random, delay) => {
  vi.useFakeTimers();
  vi.spyOn(Math, "random").mockReturnValue(random);
  const { result, calls } = transfer(status, new AbortController());
  await vi.advanceTimersByTimeAsync(delay - 1);
  expect(calls()).toBe(1);
  await vi.advanceTimersByTimeAsync(1);
  await result;
  expect(calls()).toBe(2);
});

it("does not send another file when the captain leaves during backoff", async () => {
  vi.useFakeTimers();
  const controller = new AbortController();
  const { result, calls } = transfer(502, controller);
  await vi.advanceTimersByTimeAsync(500);
  controller.abort();
  await expect(result).rejects.toMatchObject({ name: "AbortError" });
  await vi.advanceTimersByTimeAsync(1000);
  expect(calls()).toBe(1);
});
