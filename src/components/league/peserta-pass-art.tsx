import { useId } from "react";

/**
 * The pixel parts of Dashboard Peserta's pass (#512, `docs/DESIGN.md`): the lanyard and its clip, the punched slot,
 * the ticket stub's perforation and the barcode. Each is drawn on its own grid of whole units, one rectangle per run
 * of pixels, and shown at whole multiples with crisp edges, like the league's other pixel art. All are decoration.
 */

type Run = readonly [x: number, y: number, w: number, h: number, fill: string];

const INK = "#172d43";
const METAL = "#a9b4bf";
const METAL_DARK = "#66737f";
const METAL_LIGHT = "#e3e8ed";

/** The lanyard on a 16 × 22 grid: the strap in the four colours, narrowing into a ring and the clip. */
const lanyard: Run[] = [
  // The strap, outlined in ink, then its four colours.
  [1, 0, 14, 9, INK], [2, 0, 3, 9, "#4285f4"], [5, 0, 3, 9, "#ea4335"], [8, 0, 3, 9, "#fbbc05"], [11, 0, 3, 9, "#34a853"],
  // It narrows, two steps, to the ring.
  [2, 9, 12, 1, INK], [3, 9, 2, 1, "#4285f4"], [5, 9, 3, 1, "#ea4335"], [8, 9, 3, 1, "#fbbc05"], [11, 9, 2, 1, "#34a853"],
  [4, 10, 8, 1, INK], [5, 10, 3, 1, "#ea4335"], [8, 10, 3, 1, "#fbbc05"],
  // The ring.
  [6, 11, 4, 3, INK], [7, 12, 2, 1, METAL_LIGHT],
  // The clip: metal with a lit edge and a shaded one, outlined in ink, and its jaw.
  [4, 14, 8, 6, INK], [5, 15, 6, 4, METAL], [5, 15, 6, 1, METAL_LIGHT], [10, 16, 1, 3, METAL_DARK], [7, 17, 2, 1, METAL_DARK],
  [6, 20, 4, 2, INK], [7, 20, 2, 1, METAL_DARK],
];

/** The slot punched in the pass under the clip, on a 22 × 5 grid: a hole of page paper with an ink rim. */
const slot: Run[] = [[1, 0, 20, 5, INK], [0, 1, 22, 3, INK], [2, 1, 18, 3, "#e9eef6"], [1, 2, 20, 1, "#e9eef6"], [2, 1, 18, 1, "#c9d3df"]];

/** The barcode's bars and gaps, in units, from left: bar, gap, bar, gap… */
const bars = [2, 1, 1, 1, 3, 1, 1, 2, 2, 1, 1, 1, 1, 2, 3, 1, 2, 1, 1, 1, 2, 2, 1, 1, 3, 1, 1, 2, 1, 1, 2, 1, 1, 2, 3, 1, 1, 1, 2, 1, 1, 2, 2, 1, 1, 1, 3, 1, 2, 2, 1, 1, 1, 1, 2, 1, 3, 1, 1, 2, 1, 1, 2, 1, 1, 1, 3, 2, 1, 1, 2, 1, 1, 2, 3];
const barcodeWidth = bars.reduce((sum, width) => sum + width, 0);
const barcode: Run[] = bars.flatMap((width, index) => {
  if (index % 2) return [];
  const x = bars.slice(0, index).reduce((sum, value) => sum + value, 0);
  return [[x, 0, width, 14, INK] as Run];
});

function Pixels({ runs, width, height, unit, className }: { runs: Run[]; width: number; height: number; unit: number; className: string }) {
  return <svg className={className} viewBox={`0 0 ${width} ${height}`} width={width * unit} height={height * unit} shapeRendering="crispEdges" aria-hidden="true" focusable="false">
    {runs.map(([x, y, w, h, fill], index) => <rect key={index} x={x} y={y} width={w} height={h} fill={fill} />)}
  </svg>;
}

/** The lanyard and clip, at 3 px per unit. */
export function PassLanyard() {
  return <Pixels className="peserta-lanyard" runs={lanyard} width={16} height={22} unit={3} />;
}

/** The punched slot, at 2 px per unit. */
export function PassSlot() {
  return <Pixels className="peserta-slot" runs={slot} width={22} height={5} unit={2} />;
}

/** The barcode, at 2 px per unit. */
export function PassBarcode() {
  return <Pixels className="peserta-barcode" runs={barcode} width={barcodeWidth} height={14} unit={2} />;
}

/** A notch punched into the stub's edge on a 3 × 6 grid: a stepped half-circle, in the colour of the pass behind it. */
const notch: Run[] = [[0, 0, 1, 1, "currentColor"], [0, 1, 2, 1, "currentColor"], [0, 2, 3, 2, "currentColor"], [0, 4, 2, 1, "currentColor"], [0, 5, 1, 1, "currentColor"]];

/**
 * The stub's tear line: a notch punched into each edge and a row of square holes between them, 4 px each with 4 px
 * between, as wide as the stub. The holes repeat as a pattern, since the stub's width follows the pass's.
 */
export function PassPerforation() {
  // React's ids hold characters a url(#…) reference would need escaped; the letters and digits alone stay unique.
  const id = `perforation-${useId().replace(/[^\w-]/g, "")}`;
  return <span className="peserta-perforation" aria-hidden="true">
    <Pixels className="peserta-notch" runs={notch} width={3} height={6} unit={2} />
    <svg className="peserta-holes" width="100%" height="4" shapeRendering="crispEdges" focusable="false">
      <defs><pattern id={id} width="8" height="4" patternUnits="userSpaceOnUse"><rect x="2" width="4" height="4" fill={INK} /></pattern></defs>
      <rect width="100%" height="4" fill={`url(#${id})`} />
    </svg>
    <Pixels className="peserta-notch peserta-notch-end" runs={notch} width={3} height={6} unit={2} />
  </span>;
}

