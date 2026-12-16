import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api } from "./api";
import { request } from "./eden";

const send = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example.test/");
  vi.stubGlobal("fetch", send);
});
afterEach(() => { send.mockReset(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("posts the typed function body with cookies and restores document fields inside a result", async () => {
  send.mockResolvedValue(Response.json({ assignment: { id: "a", creationTime: 2, dueAt: null }, submission: null,
    files: [{ id: "b", name: "2026-12-01" }] }));
  const data = await request(api.assignments.get, { id: "slug" });
  expect(send).toHaveBeenCalledWith("https://api.example.test/assignments/get", expect.objectContaining({
    method: "POST", credentials: "include", body: JSON.stringify({ id: "slug" }),
  }));
  expect(data?.assignment).toMatchObject({ _id: "a", _creationTime: 2 });
  expect(data?.assignment.dueAt).toBeUndefined();
  expect(data?.submission).toBeNull();
  expect(data?.files[0]).toMatchObject({ _id: "b", name: "2026-12-01" });
});

it("keeps null, ordinary ids, and field errors distinct from transport failures", async () => {
  const data = { code: "INVALID", message: "Periksa nama.", fields: { name: "Nama" } };
  send.mockResolvedValueOnce(Response.json(null)).mockResolvedValueOnce(Response.json({ id: "member" }))
    .mockResolvedValueOnce(Response.json(data, { status: 400 })).mockRejectedValueOnce(new Error("offline"));
  expect(await request(api.auth.viewer, {})).toBeNull();
  expect((await request(api.auth.viewer, {}))?.id).toBe("member");
  await expect(request(api.auth.viewer, {})).rejects.toMatchObject({ data, status: 400 });
  await expect(request(api.auth.viewer, {})).rejects.toThrow("offline");
});

it("keeps the status of a plain-text gateway error for the upload retry decision", async () => {
  send.mockResolvedValueOnce(new Response("Gateway unavailable", { status: 503 }));
  await expect(request(api.auth.viewer, {})).rejects.toMatchObject({ status: 503 });
});

it.each([undefined, "file:///tmp/", "https://api.example.test/other"])('refuses an invalid API origin %s', async (url) => {
  vi.stubEnv("NEXT_PUBLIC_API_URL", url);
  await expect(request(api.auth.viewer, {})).rejects.toThrow("NEXT_PUBLIC_API_URL");
  expect(send).not.toHaveBeenCalled();
});
