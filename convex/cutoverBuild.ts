// Ordinary deploys never enter maintenance or qualify as a reviewed artifact.
// Only the offline builder replaces this file in its private source tree.
export type Build = {
  mode: "live" | "holding" | "preparing" | "frozen";
  target: "staging" | "production";
  revision: string;
  cycle: string;
};
export const build: Build | null = null;
