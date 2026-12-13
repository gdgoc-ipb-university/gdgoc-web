import { afterEach, describe, expect, it, vi } from "vitest";
import { ConvexReactClient } from "convex/react";
import { api } from "@/lib/backend/api";
import { ViewAwareClient } from "@/lib/backend/view-as-client";

/** The browser's own refusal during a view (#804): nothing but ending the view leaves the page. */
const tip = "Hanya baca: kamu sedang melihat sebagai Rania Putri.";

function client() {
  const sent = { mutation: vi.spyOn(ConvexReactClient.prototype, "mutation").mockResolvedValue(null), action: vi.spyOn(ConvexReactClient.prototype, "action").mockResolvedValue(null) };
  return { convex: new ViewAwareClient("https://example.convex.cloud"), sent };
}
afterEach(() => vi.restoreAllMocks());

describe("the Convex client during a view (#804)", () => {
  it("sends writes as usual without one", async () => {
    const { convex, sent } = client();
    await convex.mutation(api.cards.ensure, {});
    await convex.action(api.leagueDocuments.download, { documentId: "1leagueDocuments" as never });
    expect(sent.mutation).toHaveBeenCalledTimes(1);
    expect(sent.action).toHaveBeenCalledTimes(1);
  });

  it("refuses every mutation and action with the view's message, and sends nothing", async () => {
    const { convex, sent } = client();
    convex.setReadOnly(tip);
    await expect(convex.mutation(api.cards.ensure, {})).rejects.toMatchObject({ data: { code: "VIEW_AS_READ_ONLY", message: tip } });
    await expect(convex.action(api.leagueDocuments.request, {} as never)).rejects.toMatchObject({ data: { message: tip } });
    expect(sent.mutation).not.toHaveBeenCalled();
    expect(sent.action).not.toHaveBeenCalled();
  });

  it("still opens the files the viewed account can open (#810), and nothing else", async () => {
    const { convex, sent } = client();
    convex.setReadOnly(tip);
    await convex.action(api.leagueDocuments.download, { documentId: "1leagueDocuments" as never });
    await convex.action(api.leagueUploads.download, { uploadId: "1leagueUploads" as never });
    await convex.action(api.leagueWithdrawals.download, { withdrawalId: "1leagueWithdrawals" as never });
    expect(sent.action.mock.calls.map(([reference]) => reference)).toEqual([api.leagueDocuments.download, api.leagueUploads.download, api.leagueWithdrawals.download]);
    await expect(convex.action(api.leagueUploads.request, {} as never)).rejects.toMatchObject({ data: { code: "VIEW_AS_READ_ONLY" } });
  });

  it("still sends Selesai, and writes again once the view ends", async () => {
    const { convex, sent } = client();
    convex.setReadOnly(tip);
    await convex.mutation(api.viewAs.stop, {});
    expect(sent.mutation).toHaveBeenCalledWith(api.viewAs.stop, {});
    convex.setReadOnly(null);
    await convex.mutation(api.cards.ensure, {});
    expect(sent.mutation).toHaveBeenCalledTimes(2);
  });
});
