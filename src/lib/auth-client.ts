import { createAuthClient } from "better-auth/react";

/**
 * The session is fetched when a page loads, not again every time the tab comes back into view (#269): each fetch is a
 * request to the API, and a phone switches apps all day. Signing out in another tab still reaches this one, which
 * Better Auth broadcasts.
 */
export const authClient = createAuthClient({ sessionOptions: { refetchOnWindowFocus: false } });
