import { eden, unwrap } from "./eden";
import { useWrite } from "./query";

/** A flag task's tutorial as its reader gets it (#970): the plain text and the rich-text JSON. */
export type FlagTutorial = { text: string; doc: string | null };

// On gdgoc-api only, like Gogo's DMs, so this calls Eden directly. Opening it records the member's open.
export function useOpenTutorial(assignmentId: string) {
  return useWrite("assignments:openTutorial", async () => unwrap(await eden().assignments.openTutorial.post({ assignmentId })));
}
