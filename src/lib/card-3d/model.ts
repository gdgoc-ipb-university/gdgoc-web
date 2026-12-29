import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { cr80 } from "gdgoc-api/packages/shared/src/lib/member-card";
import type { Point } from "./swing";

/** World units per trim pixel, and where things sit from the origin: the top edge of the punch slot, where the clip's bar holds the card. */
export const unit = 0.01;
/** The slot of `.cr80-slot` in member-card.css, in trim pixels. */
const slot = { top: 47, width: 154, height: 35 };
export const cardSize = { width: cr80.width * unit, height: cr80.height * unit, middle: (slot.top - cr80.height / 2) * unit };
/** From the bar up to where the strap ends, inside the crimp. */
export const clipLength = 1.84;
const thickness = 0.22, rim = 0.045, strapWidth = 1.9, strapThickness = 0.13;
const ink = "#172d43", google = ["#4285f4", "#ea4335", "#fbbc05", "#34a853"];

/** The card's outline with the slot cut out, `grow` larger on every edge (so the slot is that much smaller). */
function outline(grow: number) {
  const box = (path: THREE.Path, x: number, y: number, w: number, h: number, r: number) => {
    path.moveTo(x + r, y).lineTo(x + w - r, y).absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
    path.lineTo(x + w, y + h - r).absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
    path.lineTo(x + r, y + h).absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
    path.lineTo(x, y + r).absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
    return path;
  };
  const { width, height, middle } = cardSize, round = width * 0.0588;
  const shape = box(new THREE.Shape(), -width / 2 - grow, middle - height / 2 - grow, width + grow * 2, height + grow * 2, round + grow) as THREE.Shape;
  const w = slot.width * unit - grow * 2, h = slot.height * unit - grow * 2;
  shape.holes.push(box(new THREE.Path(), -w / 2, -slot.height * unit + grow, w, h, h / 2 - 0.001));
  return shape;
}

/** The card: an ink-rimmed body with a light edge, and the two printed faces a hair above it. */
export function createCard() {
  const body = new THREE.ExtrudeGeometry(outline(rim), { depth: thickness, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -thickness / 2);
  const front = new THREE.ShapeGeometry(outline(0), 10), position = front.getAttribute("position"), uv = front.getAttribute("uv");
  for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / cardSize.width + 0.5, (position.getY(i) - cardSize.middle) / cardSize.height + 0.5);
  const back = front.clone().rotateY(Math.PI).translate(0, 0, -thickness / 2 - 0.006);
  front.translate(0, 0, thickness / 2 + 0.006);
  // Unlit, so the print keeps the exact colours of the flat card; the scene dims a face only as it turns away.
  const faces = [front, back].map((geometry) => new THREE.Mesh(geometry, new THREE.MeshBasicMaterial()));
  const root = new THREE.Group();
  const solid = new THREE.Mesh(body, [new THREE.MeshBasicMaterial({ color: ink }), new THREE.MeshLambertMaterial({ color: "#eef0e8" })]);
  solid.castShadow = true;
  root.add(solid, ...faces);
  return { root, front: faces[0], back: faces[1] };
}

type Block = [x: number, y: number, z: number, width: number, height: number, depth: number, color: string];
const light = "#f4f7fa", steel = "#b9c6d3", shade = "#7f90a4";

/** Blocks as one geometry with a colour per block. */
function build(blocks: Block[]) {
  const parts = blocks.map(([x, y, z, w, h, d, color]) => {
    const box = new THREE.BoxGeometry(w, h, d).translate(x, y, z), { r, g, b } = new THREE.Color(color);
    return box.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: box.getAttribute("position").count }, () => [r, g, b]).flat(), 3));
  });
  const merged = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  return merged;
}
/** Blocks with an ink contour, which is the same blocks a little larger and seen from inside, and details without one. */
function outlined(blocks: Block[], details: Block[]) {
  const mesh = new THREE.Mesh(build([...blocks, ...details]), new THREE.MeshLambertMaterial({ vertexColors: true }));
  const line = 0.045;
  mesh.add(new THREE.Mesh(build(blocks.map(([x, y, z, w, h, d, color]) => [x, y, z, w + line * 2, h + line * 2, d + line * 2, color])), new THREE.MeshBasicMaterial({ color: ink, side: THREE.BackSide })));
  mesh.castShadow = true;
  return mesh;
}

/**
 * The clip in two parts: the crimp on the strap's end, and the swivel hook that turns with the card. The hook is a
 * stepped ring seen edge on: its front arm comes down over the card's top strip, the bar goes through the slot, and the
 * back arm comes up behind.
 */
export function createClip() {
  const hook = outlined([
    // The ring: arms in front and behind, stepped in to the bar below and to the shoulder above.
    [0, 0.42, 0.3, 0.46, 0.84, 0.16, steel], [0, 0.42, -0.3, 0.46, 0.84, 0.16, steel],
    [0, -0.1, 0, 0.46, 0.2, 0.6, steel],
    [0, 0.92, 0, 0.62, 0.2, 0.9, steel],
    // The latch to press, on the side.
    [0.32, 0.56, 0.3, 0.16, 0.24, 0.14, shade],
    // Neck and collar.
    [0, 1.08, 0, 0.28, 0.16, 0.28, shade],
    [0, 1.24, 0, 0.56, 0.18, 0.44, steel],
  ], [1, -1].flatMap((side): Block[] => [
    [-0.15, 0.36, side * 0.385, 0.1, 0.72, 0.02, light], [0.17, 0.36, side * 0.385, 0.08, 0.72, 0.02, shade],
    [-0.2, 0.92, side * 0.455, 0.14, 0.2, 0.02, light], [-0.16, 1.24, side * 0.225, 0.14, 0.18, 0.02, light],
  ]));
  // Origin at the strap's end.
  const crimp = outlined([
    [0, -0.4, 0, 1.1, 0.16, 0.4, shade],
    [0, -0.14, 0, 1.56, 0.38, 0.48, steel],
    [0, 0.12, 0, strapWidth + 0.1, 0.18, 0.6, steel],
  ], [
    [-0.06, -0.05, 0.245, 1.3, 0.06, 0.02, light], [-0.06, 0.16, 0.305, 1.7, 0.05, 0.02, light],
    [-0.56, -0.19, 0.25, 0.12, 0.12, 0.03, ink], [0.56, -0.19, 0.25, 0.12, 0.12, 0.03, ink],
  ]);
  return { hook, crimp };
}

/** Trim of the strap's picture: 64 art pixels across, `strapArt.length` units long. */
const strapArt = { across: 64, length: 7.6 };
/** How much of the strap the crimp hides; the picture starts above it. */
const crimpTop = 0.22;

/** The woven face of the strap, from the checkerboard end at the bottom up: ribs, stitching and the chapter's name. */
function strapTexture(font: string) {
  const px = 6, width = strapArt.across * px, rows = Math.round(strapArt.length / strapWidth * strapArt.across), canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = rows * px;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("canvas");
  const dot = (x: number, y: number, w: number, h: number, color: string) => { g.fillStyle = color; g.fillRect(x * px, canvas.height - (y + h) * px, w * px, h * px); };
  dot(0, 0, 64, rows, ink);
  for (let y = 0; y < rows; y += 2) dot(4, y, 56, 1, "#1f3a55");
  for (const x of [0, 62]) dot(x, 0, 2, rows, "#0e2033");
  // Checkerboard: 7 px squares in the four colours over ink, closed by a double seam.
  const square = 7, checks = 3;
  for (let row = 0; row < checks; row++) for (let column = 0; column < 8; column++) {
    dot(4 + column * square, row * square, square, square, (row + column) % 2 ? ink : google[(column + row) / 2 % 4 | 0]);
  }
  const seam = checks * square;
  dot(4, seam, 56, 1, ink); dot(4, seam + 1, 56, 2, "#faf9f2"); dot(4, seam + 3, 56, 1, ink);
  // Stitching along both edges, a colour after another.
  for (let y = seam + 7, i = 0; y + 5 < rows; y += 9, i++) for (const x of [7, 54]) dot(x, y, 3, 5, google[i % 4]);
  // Small enough that the whole name shows at rest: the stage leaves about 113 art pixels of strap in view.
  g.font = `400 ${13 * px}px ${font}`; g.fillStyle = "#faf9f2"; g.textAlign = "left"; g.textBaseline = "middle"; g.letterSpacing = `${1.3 * px}px`;
  g.save(); g.translate(width / 2 - 1.4 * px, canvas.height - (seam + 7) * px); g.rotate(-Math.PI / 2); g.fillText("GDGOC IPB", 0, 0); g.restore();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace; texture.wrapT = THREE.RepeatWrapping; texture.anisotropy = 8;
  return texture;
}

const samples = 32;
/** The strap as a band with real thickness: four sides along the curve through the simulated points. */
export function createStrap(font: string) {
  const geometry = new THREE.BufferGeometry(), count = (samples + 1) * 8;
  const positions = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const normals = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const uvs = new THREE.BufferAttribute(new Float32Array(count * 2), 2).setUsage(THREE.DynamicDrawUsage);
  const index: number[] = [];
  for (let i = 0; i < samples; i++) for (let side = 0; side < 4; side++) {
    const a = i * 8 + side * 2, b = a + 1, c = a + 8, d = a + 9;
    index.push(a, c, b, b, c, d);
  }
  geometry.setIndex(index).setAttribute("position", positions).setAttribute("normal", normals).setAttribute("uv", uvs);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ map: strapTexture(font) }));
  mesh.castShadow = true; mesh.frustumCulled = false;
  const curve = new THREE.CatmullRomCurve3([], false, "centripetal"), at = new THREE.Vector3(), along = new THREE.Vector3(), across = new THREE.Vector3(), out = new THREE.Vector3(), point = new THREE.Vector3();
  const w = strapWidth / 2, d = strapThickness / 2;
  // Corners in order front, right, back, left; each side has its own two, for a hard edge.
  const corners = [[-w, d], [w, d], [w, d], [w, -d], [w, -d], [-w, -d], [-w, -d], [-w, d]];
  return {
    mesh,
    /** Lays the band through the points from the anchor to the clip. */
    follow(rope: readonly Point[]) {
      if (!curve.points.length) curve.points = rope.map(() => new THREE.Vector3());
      rope.forEach((p, i) => curve.points[i].set(p.x, p.y, p.z));
      let run = 0;
      for (let i = samples; i >= 0; i--) {
        const t = i / samples;
        point.copy(at); curve.getPoint(t, at);
        if (i < samples) run += point.distanceTo(at);
        curve.getTangent(t, along).negate();
        across.set(0, 0, 1).cross(along).negate().normalize(); // Points right while the strap hangs.
        out.crossVectors(across, along).normalize();
        corners.forEach(([x, z], corner) => {
          const n = i * 8 + corner, side = corner >> 1;
          positions.setXYZ(n, at.x + across.x * x + out.x * z, at.y + across.y * x + out.y * z, at.z + across.z * x + out.z * z);
          const normal = side % 2 ? across : out, sign = side === 0 || side === 1 ? 1 : -1;
          normals.setXYZ(n, normal.x * sign, normal.y * sign, normal.z * sign);
          // The narrow sides show the plain webbing at the edge of the picture.
          uvs.setXY(n, side % 2 ? 0.02 : x / strapWidth + 0.5, (run - crimpTop) / strapArt.length);
        });
      }
      positions.needsUpdate = normals.needsUpdate = uvs.needsUpdate = true;
    },
  };
}
