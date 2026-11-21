import { clusterGrid, cornerCluster, markPixels, type PixelColor } from "@/lib/pixel-clusters";

const colors: PixelColor[] = ["blue", "red", "yellow", "green"];
const pixels = markPixels();

/**
 * The four corner clusters (#313): decoration, one SVG per corner, drawn from the corner inward. With `enter` they
 * slide in from outside their corners the first time they are seen (#317).
 */
export function PixelClusters({ enter = false }: { enter?: boolean }) {
  return (
    <div className="pixel-clusters" aria-hidden="true" data-enter={enter ? "" : undefined}>
      {[0, 1, 2, 3].map((corner) => {
        const cells = cornerCluster(corner);
        const x = (cell: { x: number }) => (corner % 2 ? clusterGrid.columns - 1 - cell.x : cell.x);
        const y = (cell: { y: number }) => (corner > 1 ? clusterGrid.rows - 1 - cell.y : cell.y);
        return (
          <svg key={corner} className="pixel-cluster" data-corner={corner} viewBox={`0 0 ${clusterGrid.columns} ${clusterGrid.rows}`} shapeRendering="crispEdges">
            {colors.map((color) => (
              <path key={color} fill={`var(--${color})`} d={cells.filter((cell) => cell.color === color).map((cell) => `M${x(cell)} ${y(cell)}h1v1h-1z`).join("")} />
            ))}
          </svg>
        );
      })}
    </div>
  );
}

/** The `< >` mark as single pixels, so each can travel from its corner. Sized by its font size: one pixel is 1em. */
export function PixelMark() {
  return (
    <span className="pixel-mark" aria-hidden="true">
      {pixels.map((pixel) => (
        <i
          key={`${pixel.x}-${pixel.y}`}
          data-color={pixel.color}
          data-corner={pixel.corner}
          style={{ "--x": pixel.x, "--y": pixel.y, "--i": pixel.from.x, "--j": pixel.from.y, "--d": pixel.delay.toFixed(2) } as React.CSSProperties}
        />
      ))}
    </span>
  );
}
