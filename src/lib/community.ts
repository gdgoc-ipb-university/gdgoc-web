/**
 * Whether onboarding's community screen offers the WhatsApp group. It is paused for now: while false, only the Discord
 * card shows there. The invite stays in `communityLinks`, and setting this to true shows the card again.
 */
export const whatsappGroupOpen = false;

export const communityLinks = {
  whatsapp: "https://chat.whatsapp.com/Co6tQWXfVLdHtq7MGaw1en",
  membership: "https://gdg.community.dev/gdg-on-campus-ipb-university-bogor-indonesia/",
  instagram: "https://www.instagram.com/gdgoc.ipb/",
  /** The server's permanent invite: it never expires and opens the general channel. Member roles come from connecting Discord on Profil. */
  discord: "https://discord.gg/afBAmDXHd3",
} as const;
