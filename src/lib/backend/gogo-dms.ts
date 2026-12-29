import { useCallback, useMemo } from "react";
import { DM_SEARCH_MIN } from "gdgoc-api/packages/shared/gogo-dm";
import { useInfiniteQuery, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { eden, unwrap } from "./eden";
import { useWrite } from "./query";

// Gogo's DMs (#929, ADR 0028). They poll with a version instead of using useQuery, so they call Eden directly. The page
// polls while its tab is visible and at once when it is shown again. A poll sends the version it has, and gets null when
// nothing changed.

export const DM_LIST_MS = 30_000;
export const DM_THREAD_MS = 10_000;

// `throwOnError` off: a poll that fails keeps what is shown, and the page says so.
const polling = (ms: number) => ({ refetchInterval: ms, refetchIntervalInBackground: false, refetchOnWindowFocus: "always", throwOnError: false }) as const;

const readPage = async (page: number, pageSize: number, since: number | undefined, signal: AbortSignal) =>
  unwrap(await eden().gogo.dms.post({ page, pageSize, since }, { fetch: { signal } }));
const openThread = async (id: string) => unwrap(await eden().gogo.openDm.post({ id }));
const readThread = async (args: { id: string; since?: number; before?: string }, signal?: AbortSignal) =>
  unwrap(await eden().gogo.dmThread.post(args, { fetch: { signal } }));
const readAudit = async (cursor: string | null, signal: AbortSignal) =>
  unwrap(await eden().gogo.dmAudit.post({ paginationOpts: { cursor, numItems: 25 } }, { fetch: { signal } }));

type DmAnswer = Awaited<ReturnType<typeof readPage>>;
export type DmList = NonNullable<DmAnswer["list"]>;
export type DmPage = Omit<DmAnswer, "list"> & { list: DmList };
export type DmThread = Awaited<ReturnType<typeof openThread>>;
export type DmMessage = DmThread["messages"][number];
export type DmAuditEntry = Awaited<ReturnType<typeof readAudit>>["page"][number];

/** A page of conversations, the latest message first. */
export function useDms(page: number, pageSize: number) {
  const key = ["gogo:dms", page, pageSize];
  return useQuery({
    queryKey: key, ...polling(DM_LIST_MS),
    queryFn: async ({ client, signal }): Promise<DmPage> => {
      const { list, ...rest } = await readPage(page, pageSize, client.getQueryData<DmPage>(key)?.version, signal);
      // No list is only ever the answer to a version, which came from here. Read again: a mark may have changed meanwhile.
      return { ...rest, list: list ?? client.getQueryData<DmPage>(key)!.list };
    },
  });
}

const inOrder = (a: DmMessage, b: DmMessage) => a.sentAt - b.sentAt || (a.id < b.id ? -1 : 1);

/**
 * What is shown with a poll's changes: new messages, and edited, deleted or settled ones in place. A change to one on an
 * older page, such as a reply whose original was edited, waits for that page: here it would stand alone above a gap.
 */
export function mergeThread(known: DmThread, next: DmThread): DmThread {
  if (!next.changesOnly) return next;
  const byId = new Map(known.messages.map((message) => [message.id, message])), first = known.messages[0];
  for (const message of next.messages) if (byId.has(message.id) || !known.before || !first || inOrder(message, first) > 0) byId.set(message.id, message);
  const messages = [...byId.values()].sort(inOrder);
  return { ...next, messages, before: known.before };
}

const readFiles = async (id: string, messageId: string, signal: AbortSignal) =>
  unwrap(await eden().gogo.dmAttachments.post({ id, messageId }, { fetch: { signal } }));
type DmFound = Awaited<ReturnType<typeof readFiles>>[number];
export type DmFile = Extract<DmFound, { kind: "file" }>;
export type DmSticker = Extract<DmFound, { kind: "sticker" }>;

/** Discord's addresses work for about a day; this long an answer is used without asking again. */
export const DM_FILES_MS = 3_600_000;

/**
 * A message's files and stickers from Discord (#938, #944), asked for once `wanted` and kept in memory only. "static" while fresh, as a
 * reply or another write makes every query here read again, which these don't need.
 */
export function useDmFiles(id: string, { id: messageId, editedAt, attachments }: DmMessage, wanted: boolean) {
  return useQuery({
    // An edit can take a file away.
    queryKey: ["gogo:dmFiles", id, messageId, editedAt], enabled: wanted && attachments.length > 0,
    queryFn: ({ signal }) => readFiles(id, messageId, signal),
    staleTime: ({ state }) => Date.now() - state.dataUpdatedAt < DM_FILES_MS ? "static" : 0, gcTime: DM_FILES_MS, throwOnError: false,
  });
}

const threadKey = (id: string) => ["gogo:dmThread", id];
const cached = (client: QueryClient, id: string) => client.getQueryData<DmThread>(threadKey(id));

/** Takes the unread mark off a conversation in the lists on screen, which only change with the server's version. */
function markRead(client: QueryClient, id: string) {
  client.setQueriesData<DmPage>({ queryKey: ["gogo:dms"] }, (page) => page && { ...page, list: { ...page.list, rows: page.list.rows.map((row) => row.id === id ? { ...row, unread: false } : row) } });
}

/** Opens a conversation, which the server records, then polls for what changed. */
export function useDmThread(id: string) {
  const client = useQueryClient();
  const open = async () => {
    const opened = await openThread(id);
    markRead(client, id);
    return opened;
  };
  const query = useQuery({
    queryKey: threadKey(id), ...polling(DM_THREAD_MS),
    queryFn: async ({ signal }) => {
      const since = cached(client, id)?.version;
      if (since === undefined) return open();
      let next: DmThread | null;
      try { next = await readThread({ id, since }, signal); } catch (error) {
        // After midnight the day's open isn't on record yet.
        const data = error && typeof error === "object" && "data" in error ? error.data as { code?: unknown } | undefined : undefined;
        if (data?.code !== "DM_NOT_OPENED") throw error;
        return open();
      }
      // Read again: older messages may have been loaded meanwhile.
      const known = cached(client, id);
      if (!known) return next ?? open();
      if (!next) return known;
      // A poll only runs while the page is on screen, so what it brings has been seen. If this call is lost, the
      // conversation only stays marked as unread.
      const newest = next.messages.findLast(({ author }) => author === "person");
      if (newest) eden().gogo.readDm.post({ id, readAt: newest.sentAt }).then(() => markRead(client, id), () => {});
      return mergeThread(known, next);
    },
  });
  const loadOlder = useCallback(async () => {
    const before = cached(client, id)?.before;
    if (!before) return;
    const older = await readThread({ id, before });
    client.setQueryData<DmThread>(threadKey(id), (known) => known && older && known.before === before
      ? { ...known, messages: [...older.messages, ...known.messages], before: older.before } : known);
  }, [client, id]);
  return { ...query, loadOlder };
}

export function useDmWrites(id: string) {
  const reply = useWrite("gogo:replyDm", async (args: { clientId: string; text: string }) => unwrap(await eden().gogo.replyDm.post({ id, ...args })));
  const handBack = useWrite("gogo:handBackDm", async () => unwrap(await eden().gogo.handBackDm.post({ id })));
  const remove = useWrite("gogo:removeDm", async () => unwrap(await eden().gogo.removeDm.post({ id })));
  return useMemo(() => ({ reply, handBack, remove }), [reply, handBack, remove]);
}

const readRecipients = async (search: string, signal: AbortSignal) => unwrap(await eden().gogo.dmRecipients.post({ search }, { fetch: { signal } }));

/** Members to start a chat with (#947), a few at most, once enough is typed. */
export function useDmRecipients(search: string) {
  return useQuery({
    queryKey: ["gogo:dmRecipients", search], enabled: search.length >= DM_SEARCH_MIN, gcTime: 60_000, throwOnError: false,
    queryFn: ({ signal }) => readRecipients(search, signal),
  });
}

/** Who a Discord id or an exact username is in the server now, and the conversation with them if there is one. */
export const findDmRecipient = async (who: { discordId: string } | { username: string }) => unwrap(await eden().gogo.dmRecipient.post(who));
export type DmRecipient = Awaited<ReturnType<typeof findDmRecipient>>;

export function useStartDm() {
  return useWrite("gogo:startDm", async (args: { discordId: string; clientId: string; text: string }) => unwrap(await eden().gogo.startDm.post(args)));
}

/** Who opened, answered or held conversations, newest first. */
export function useDmAudit() {
  const list = useInfiniteQuery({
    queryKey: ["gogo:dmAudit"], initialPageParam: null as string | null, throwOnError: false,
    queryFn: ({ pageParam, signal }) => readAudit(pageParam, signal),
    getNextPageParam: (page) => page.isDone ? undefined : page.continueCursor,
  });
  return { ...list, entries: list.data?.pages.flatMap(({ page }) => page) };
}
