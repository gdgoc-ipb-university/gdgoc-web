/**
 * The Tech League logo (#512, `docs/DESIGN.md`): the lettermark and the lockup with its wordmark, as the chapter drew
 * them in Figma. `design/league-logo.mjs` writes this file and the two SVGs in `public/league/logo/` from the Figma
 * exports; change the logo there, never here. Sizes are the view boxes, cut to the drawn bounds.
 */
export const leagueLogo = {
  mark: { src: "/league/logo/mark.svg", width: 1059, height: 998, source: "Tech League lettermark 2350:89889" },
  lockup: { src: "/league/logo/lockup.svg", width: 4073, height: 852, source: "Tech League lockup 2460:109574" },
} as const;

export type MarkShape = { tag: "path" | "rect"; fill: string; d?: string; x?: string; y?: string; width?: string; height?: string; transform?: string };

/** The lettermark's shapes in drawing order, exactly as in `mark.svg`: the letter's faces, then the loose blocks. */
export const markShapes: readonly MarkShape[] = [
  { tag: "path", d: "M766.362 316.233H1008.2L1058.5 216L982.501 229L1020.5 164H439.907L352.016 316.233H568.742L223.727 913.818H663.185L754.079 756.384H512.24L766.362 316.233Z", fill: "#EA4335" },
  { tag: "path", d: "M439.907 64H1020.5V164H439.907V64Z", fill: "#E12818" },
  { tag: "path", d: "M1020.5 64L982.501 129V229L1020.5 164V64Z", fill: "#FBBC05" },
  { tag: "path", d: "M982.501 129H1058.5V216.5L982.501 229V129Z", fill: "#E12818" },
  { tag: "path", d: "M439.907 64L352.016 216.233V316.233L439.907 164V64Z", fill: "#F38852" },
  { tag: "path", d: "M1058.5 129L1008.2 216.233V316.233L1058.5 216.233V129Z", fill: "#F38852" },
  { tag: "path", d: "M766.362 216.232H1008.2V316.232H766.362V216.232Z", fill: "#E12818" },
  { tag: "path", d: "M352.016 216.232H568.742V316.232H352.016V216.232Z", fill: "#E12818" },
  { tag: "path", d: "M512.24 656.384L766.362 216.232V316.232L512.24 756.384V656.384Z", fill: "#F38852" },
  { tag: "path", d: "M568.742 216.232L223.727 813.817V913.817L568.742 316.232V216.232Z", fill: "#F38852" },
  { tag: "path", d: "M754.079 656.385H512.24V756.385H754.079V656.385Z", fill: "#E12818" },
  { tag: "path", d: "M663.185 813.818L754.079 656.385V756.385L663.185 913.818V813.818Z", fill: "#F38852" },
  { tag: "path", d: "M223.727 813.817H663.185V913.817H223.727V813.817Z", fill: "#E12818" },
  { tag: "path", d: "M1058.5 215.5L439.896 173.183L352.004 325.415H568.731L223.715 923H663.173L754.067 765.567H512.229L766.35 325.415H1008.19L1058.5 215.5Z", fill: "#FFD21F" },
  { tag: "rect", x: "426.988", y: "325", width: "75", height: "75", fill: "#4285F4" },
  { tag: "rect", x: "201.988", y: "250", width: "75", height: "75", fill: "#4285F4" },
  { tag: "rect", x: "501.988", y: "325", width: "75", height: "75", fill: "#4285F4" },
  { tag: "path", d: "M982.987 129L439.895 64V173.182H1055L982.987 129Z", fill: "#F9C700" },
  { tag: "path", d: "M439.895 64L352.003 216.233V325.415L439.895 173.182V64Z", fill: "#F6FF46" },
  { tag: "path", d: "M1008.19 216.233L1058.5 129V172.616V216.233L1008.19 325.415V216.233Z", fill: "#FBBC05" },
  { tag: "path", d: "M352.003 216.232H568.73V325.415H352.003V216.232Z", fill: "#4285F4" },
  { tag: "path", d: "M766.329 216.232H1008.17V325.415H766.329V216.232Z", fill: "#4285F4" },
  { tag: "path", d: "M512.228 656.384L766.349 216.232V325.415L512.228 765.566V656.384Z", fill: "#FBBC05" },
  { tag: "path", d: "M568.731 216.232L223.715 813.817V922.999L568.731 325.415V216.232Z", fill: "#F6FF46" },
  { tag: "path", d: "M754.066 656.384H512.228V765.566H754.066V656.384Z", fill: "#F9C700" },
  { tag: "path", d: "M831.002 813.433L921.896 656V765.182L831.002 922.615V813.433Z", fill: "#FBBC05" },
  { tag: "path", d: "M224.001 814H831.001V923H224.001V814Z", fill: "#34A853" },
  { tag: "path", d: "M766.586 216.27H1008.57L1058.88 129.016H982.838L1020.85 64H439.901L351.988 216.27H568.846L223.747 814H830.895L921.917 656.528H512.403L766.586 216.27Z", fill: "#EA4335" },
  { tag: "rect", width: "75", height: "75", transform: "matrix(1 0 -0.5 0.866025 365.5 65)", fill: "#EA4335" },
  { tag: "rect", width: "75", height: "75", transform: "matrix(1 0 -0.5 0.866025 336.5 129)", fill: "#EA4335" },
  { tag: "rect", width: "75", height: "75", transform: "matrix(1 0 -0.5 0.866025 261.5 129)", fill: "#EA4335" },
  { tag: "rect", width: "75", height: "75", transform: "matrix(1 0 -0.5 0.866025 389.5 400)", fill: "#EA4335" },
  { tag: "rect", width: "75", height: "75", transform: "matrix(1 0 -0.5 0.866025 282.5 463)", fill: "#EA4335" },
  { tag: "rect", width: "75", height: "75", transform: "matrix(1 0 -0.5 0.866025 320.5 527)", fill: "#EA4335" },
  { tag: "rect", width: "75", height: "75", transform: "matrix(1 0 -0.5 0.866025 352.5 463)", fill: "#EA4335" },
  { tag: "rect", width: "75", height: "75", transform: "matrix(1 0 -0.5 0.866025 283.5 591)", fill: "#EA4335" },
  { tag: "rect", width: "75", height: "75", transform: "matrix(1 0 -0.5 0.866025 171.5 527)", fill: "#EA4335" },
  { tag: "rect", width: "75", height: "75", transform: "matrix(1 0 -0.5 0.866025 169.5 657)", fill: "#EA4335" },
  { tag: "rect", width: "75", height: "75", transform: "matrix(1 0 -0.5 0.866025 207.5 721)", fill: "#EA4335" },
  { tag: "rect", width: "75", height: "75", transform: "matrix(1 0 -0.5 0.866025 132.5 721)", fill: "#EA4335" },
  { tag: "rect", width: "75", height: "75", transform: "matrix(1 0 -0.5 0.866025 474.5 0)", fill: "#EA4335" },
  { tag: "rect", width: "75", height: "75", transform: "matrix(1 0 -0.5 0.866025 327.5 1)", fill: "#EA4335" },
  { tag: "rect", x: "277", y: "325", width: "75", height: "75", fill: "#4285F4" },
  { tag: "rect", x: "277", y: "325", width: "75", height: "75", fill: "#4285F4" },
  { tag: "rect", x: "149", y: "848", width: "75", height: "75", fill: "#34A853" },
  { tag: "rect", x: "75", y: "848", width: "75", height: "75", fill: "#34A853" },
  { tag: "rect", y: "775", width: "75", height: "75", fill: "#34A853" },
  { tag: "rect", x: "75", y: "923", width: "75", height: "75", fill: "#34A853" },
  { tag: "rect", y: "923", width: "75", height: "75", fill: "#34A853" },
];
