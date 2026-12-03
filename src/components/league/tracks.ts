import type { PixelIconName } from "@/components/pixel-icons";
import type { techLeague } from "@/lib/tech-league";

/** Each track's icon and its colour, fixed across seasons (PRD section 9): blue, yellow under dark ink, and green. */
export const trackLooks: Record<(typeof techLeague.categories)[number], { icon: PixelIconName; color: "blue" | "yellow" | "green" }> = {
  "Software Development": { icon: "code", color: "blue" },
  "UI/UX Design": { icon: "brush", color: "yellow" },
  "Business Plan": { icon: "notebook", color: "green" },
};
