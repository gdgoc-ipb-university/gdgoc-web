import type { Id } from "../../../convex/_generated/dataModel";
import { putFile, sendFile } from "../upload";
import { api } from "./api";
import { elysia } from "./config";
import { eden, unwrap } from "./eden";
import { useAction, useMutation } from "./hooks";
import { useWrite } from "./query";

type Upload = { onProgress: (fraction: number) => void; signal: AbortSignal };
type Photo = Upload & { file: Blob };
type Attachment = Upload & { assignmentId: Id<"assignments">; file: File };

function useConvexPhoto() {
  const uploadUrl = useMutation(api.photos.uploadUrl);
  const attach = useAction(api.photos.set);
  return async ({ file, onProgress, signal }: Photo) => {
    const storageId = await sendFile(await uploadUrl({}), file, onProgress, signal);
    return attach({ storageId });
  };
}
function useApiPhoto() {
  return useWrite("photos:set", async ({ file, onProgress, signal }: Photo) => {
    const photos = eden().photos;
    const { key, url } = unwrap(await photos.uploadUrl.post({ type: file.type, size: file.size }));
    await putFile(url, file, file.type, onProgress, signal);
    return unwrap(await photos.set.post({ key }));
  });
}
export const usePhoto = elysia ? useApiPhoto : useConvexPhoto;

function useConvexAttachment() {
  const generate = useMutation(api.assignments.generateUploadUrl);
  const attach = useMutation(api.assignments.attachFile);
  return async ({ assignmentId, file, onProgress, signal }: Attachment) => {
    const storageId = await sendFile(await generate({ assignmentId }), file, onProgress, signal);
    return attach({ assignmentId, storageId, name: file.name });
  };
}
function useApiAttachment() {
  return useWrite("assignments:attachFile", async ({ assignmentId, file, onProgress, signal }: Attachment) => {
    const assignments = eden().assignments;
    const contentType = file.type || "application/octet-stream";
    const { storageId, url } = unwrap(await assignments.generateUploadUrl.post({ assignmentId, contentType, size: file.size }));
    await putFile(url, file, contentType, onProgress, signal, true);
    const result = unwrap(await assignments.attachFile.post({ assignmentId, storageId, name: file.name }));
    return "error" in result ? result : { fileId: result.fileId as Id<"submissionFiles"> };
  });
}
export const useAttachment = elysia ? useApiAttachment : useConvexAttachment;
