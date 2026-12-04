"use client";

import { useMemo } from "react";
import { qrMatrix, qrPath } from "@/lib/qr";

/** A QR code as SVG, drawn here and never by an outside service: the member card's link (#146), or a QRIS payment (#461). */
export function QrCode({ value, label, className }: { value: string; label: string; className?: string }) {
  const matrix = useMemo(() => qrMatrix(value), [value]);
  return <svg className={className} viewBox={`0 0 ${matrix.length} ${matrix.length}`} role="img" aria-label={label} shapeRendering="crispEdges">
    <rect width={matrix.length} height={matrix.length} fill="#fff" /><path d={qrPath(matrix)} fill="#000" />
  </svg>;
}
