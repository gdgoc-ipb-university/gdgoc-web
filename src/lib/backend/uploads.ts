import type { Id } from "../../../convex/_generated/dataModel";
import { putFile } from "../upload";
import { eden, unwrap } from "./eden";
import { useWrite } from "./query";

type Upload = { onProgress: (fraction: number) => void; signal: AbortSignal };
type Photo = Upload & { file: Blob };
type Attachment = Upload & { assignmentId: Id<"assignments">; file: File };

export function usePhoto() {
  return useWrite("photos:set", async ({ file, onProgress, signal }: Photo) => {
    const photos = eden().photos;
    const { key, url } = unwrap(await photos.uploadUrl.post({ type: file.type, size: file.size }));
    await putFile(url, file, file.type, onProgress, signal);
    return unwrap(await photos.set.post({ key }));
  });
}

export function useAttachment() {
  return useWrite("assignments:attachFile", async ({ assignmentId, file, onProgress, signal }: Attachment) => {
    const assignments = eden().assignments;
    const contentType = file.type || "application/octet-stream";
    const { storageId, url } = unwrap(await assignments.generateUploadUrl.post({ assignmentId, contentType, size: file.size }));
    await putFile(url, file, contentType, onProgress, signal, true);
    const result = unwrap(await assignments.attachFile.post({ assignmentId, storageId, name: file.name }));
    return "error" in result ? result : { fileId: result.fileId as Id<"submissionFiles"> };
  });
}
