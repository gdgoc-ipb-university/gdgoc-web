import { ConvexReactClient } from "convex/react";
import { getFunctionName, type FunctionReference } from "convex/server";
import { ConvexError } from "convex/values";
import { fileOpens } from "@/lib/view-as";

/**
 * The Convex client of every signed-in page. While `readOnly` is on, mutations and actions are refused here with the
 * server's message, except ending the view and opening a file (#810), so even a control the page doesn't mark never
 * sends a write.
 */
export class ViewAwareClient extends ConvexReactClient {
  readOnly: string | null = null;

  constructor(...params: ConstructorParameters<typeof ConvexReactClient>) {
    super(...params);
    const mutation = this.mutation.bind(this) as (...all: unknown[]) => Promise<unknown>;
    const action = this.action.bind(this) as (...all: unknown[]) => Promise<unknown>;
    this.mutation = ((reference: FunctionReference<"mutation">, ...rest: unknown[]) =>
      this.readOnly && getFunctionName(reference) !== "viewAs:stop" ? Promise.reject(this.refusal()) : mutation(reference, ...rest)) as typeof this.mutation;
    const opens: readonly string[] = fileOpens;
    this.action = ((reference: FunctionReference<"action">, ...rest: unknown[]) =>
      this.readOnly && !opens.includes(getFunctionName(reference)) ? Promise.reject(this.refusal()) : action(reference, ...rest)) as typeof this.action;
  }

  /** Set by the view layer: the refusal while the session views as someone, or null. */
  setReadOnly = (tip: string | null) => { this.readOnly = tip; };

  private refusal() { return new ConvexError({ code: "VIEW_AS_READ_ONLY", message: this.readOnly ?? "" }); }
}
