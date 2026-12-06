import { cleanup, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { JoinFooterView } from "./join-footer";

vi.mock("./bogor-run", () => ({ BogorRun: ({ invitation, children }: { invitation?: ReactNode; children?: ReactNode }) => <>{invitation}{children}</> }));
vi.mock("./reveal", () => ({ Reveal: ({ children }: { children: ReactNode }) => <div>{children}</div> }));

afterEach(cleanup);

describe("the site footer", () => {
  it("says what Google sign-in is for, linking to the Google data section of /privasi (#435, #458)", () => {
    render(<JoinFooterView oprec={{ open: true, message: null }} />);
    const note = screen.getByText(/Login Google hanya dipakai untuk akun member dan akun peserta Tech League/);
    expect(within(note).getByRole("link", { name: "Data dari akun Google" }).getAttribute("href")).toBe("/privasi#data-google");
  });
});
