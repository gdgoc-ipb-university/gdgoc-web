import * as THREE from "three";
import { cardSize, clipLength, createCard, createClip, createStrap } from "./model";
import { createSwing } from "./swing";

export type CardSide = "front" | "back";
export interface CardSceneOptions {
  /** The element whose box the resting card fills. The canvas covers the host. */
  spot: HTMLElement;
  /** The family of the strap's lettering. */
  font: string;
  animated: boolean;
  /** The first frame with both faces is on screen, also after a restored context. */
  onReady: () => void;
  /** The scene cannot be drawn. A lost context may come back with another `onReady`. */
  onFailure: () => void;
  /** The card was tapped. */
  onTap: () => void;
}
export interface CardScene {
  setAnimated(animated: boolean): void;
  setSide(side: CardSide): void;
  setFaces(faces: { front: HTMLCanvasElement; back: HTMLCanvasElement }): void;
  dispose(): void;
}

/** How far the camera stands: far enough that the card keeps its proportions, near enough that a turn has depth. */
const distance = 30;
const backdropZ = -3.4;

/**
 * The member card hanging from its lanyard (#980). Frames are drawn only while something moves and the stage is on
 * screen. The stage's colour and grid are CSS under the transparent canvas; the scene adds the card, strap, clip and
 * their shadow.
 */
export function mountCard(host: HTMLElement, options: CardSceneOptions): CardScene {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  const canvas = renderer.domElement;
  canvas.setAttribute("aria-hidden", "true");

  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 8, 60);
  camera.position.set(0, cardSize.middle, distance);
  // Together they light a surface that faces the viewer at its own colour.
  const key = new THREE.DirectionalLight("#ffffff", 1.9), fill = new THREE.AmbientLight("#ffffff", 1.5);
  key.position.set(-4, 7, 20); key.target.position.set(0, cardSize.middle, backdropZ);
  key.castShadow = true;
  key.shadow.mapSize.set(768, 768); key.shadow.radius = 9; key.shadow.blurSamples = 16; key.shadow.intensity = 0.95;
  Object.assign(key.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 4, far: 40 });
  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(80, 60), new THREE.ShadowMaterial({ color: "#0b2452", opacity: 0.42 }));
  backdrop.position.set(0, cardSize.middle, backdropZ); backdrop.receiveShadow = true;
  const card = createCard(), { hook, crimp } = createClip(), strap = createStrap(options.font);
  scene.add(key, key.target, fill, backdrop, strap.mesh, crimp, hook, card.root);
  host.append(canvas);

  const swing = createSwing({ strap: 4, clip: clipLength });
  let animated = options.animated, side: CardSide = "front";
  let faces = false, ready = false, dropped = false, visible = false, lost = false, disposed = false;
  let raf = 0, last = 0, frames = 0, topEdge = 6;

  const up = new THREE.Vector3(0, 1, 0), axis = new THREE.Vector3(), hang = new THREE.Quaternion(), turn = new THREE.Quaternion(), euler = new THREE.Euler();
  const toward = new THREE.Vector3(), facing = new THREE.Vector3();
  function pose() {
    const { bar, mass, rope } = swing, end = rope[rope.length - 1], before = rope[rope.length - 2];
    strap.follow(rope);
    hang.setFromUnitVectors(up, axis.set(bar.x - mass.x, bar.y - mass.y, bar.z - mass.z).normalize());
    card.root.position.set(bar.x, bar.y, bar.z);
    card.root.quaternion.copy(hang).multiply(turn.setFromEuler(euler.set(swing.pitch, 0, 0)));
    card.root.quaternion.multiply(turn.setFromEuler(euler.set(0, swing.yaw, swing.roll)));
    hook.position.copy(card.root.position);
    hook.quaternion.setFromUnitVectors(up, axis.set(end.x - bar.x, end.y - bar.y, end.z - bar.z).normalize()).multiply(turn.setFromEuler(euler.set(0, swing.yaw, 0)));
    crimp.position.set(end.x, end.y, end.z);
    crimp.quaternion.setFromUnitVectors(up, axis.set(before.x - end.x, before.y - end.y, before.z - end.z).normalize());
    // A face keeps its printed colours while it can be read, and dims as it turns edge on.
    toward.copy(camera.position).sub(card.root.position).normalize();
    facing.set(0, 0, 1).applyQuaternion(card.root.quaternion);
    const seen = THREE.MathUtils.lerp(0.6, 1, THREE.MathUtils.smoothstep(Math.abs(facing.dot(toward)), 0.1, 0.9));
    for (const face of [card.front, card.back]) face.material.color.setScalar(seen);
  }

  function paint(now: number) {
    raf = 0;
    if (disposed || lost || !faces || document.hidden || (ready && !visible)) return;
    if (animated && ready) swing.advance(last ? Math.min((now - last) / 1000, 0.05) : 1 / 60);
    last = now;
    pose();
    try { renderer.render(scene, camera); } catch { options.onFailure(); return; }
    canvas.dataset.frame = String(++frames);
    canvas.dataset.state = swing.awake ? "moving" : "still";
    if (!ready) { ready = true; options.onReady(); }
    if (animated && swing.awake) invalidate(); else last = 0;
  }
  function invalidate() {
    if (!raf && !disposed && !lost) raf = requestAnimationFrame(paint);
  }
  function start() {
    last = 0;
    // Once, the first time the card can be seen moving.
    if (animated && visible && faces && !dropped && !document.hidden) { dropped = true; swing.drop(topEdge - cardSize.middle + cardSize.height / 2); }
    invalidate();
  }

  let box = "";
  function resize() {
    const area = host.getBoundingClientRect(), spot = options.spot.getBoundingClientRect();
    if (!area.width || !area.height || !spot.height) return;
    const next = [area.width, area.height, spot.left - area.left, spot.top - area.top, spot.height, window.devicePixelRatio].map(Math.round).join();
    if (next === box) return;
    box = next;
    const scale = cardSize.height / spot.height;
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(area.height * scale / 2 / distance));
    camera.aspect = area.width / area.height;
    // Shifts the picture, not the camera, so the card is seen from straight ahead wherever it hangs.
    camera.setViewOffset(area.width, area.height, area.left + area.width / 2 - spot.left - spot.width / 2, area.top + area.height / 2 - spot.top - spot.height / 2, area.width, area.height);
    topEdge = cardSize.middle + (spot.top + spot.height / 2 - area.top) * scale;
    swing.setStrap(Math.max(1, topEdge + 1.6 - clipLength));
    renderer.setPixelRatio(Math.min(Math.max(window.devicePixelRatio, 1.5), 2, Math.sqrt((area.width < 760 ? 1_600_000 : 3_200_000) / (area.width * area.height))));
    renderer.setSize(area.width, area.height, false);
    // A new size clears the canvas: draw in the same frame, so it never blinks.
    cancelAnimationFrame(raf);
    if (ready) paint(performance.now()); else { raf = 0; invalidate(); }
  }

  // Pointer: over the stage it tilts the card, held on the card it drags it, and a short press is a tap.
  const ray = new THREE.Raycaster(), cursor = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1)), hit = new THREE.Vector3();
  let press: { id: number; x: number; y: number; at: number; move: ((x: number, y: number) => void) | null } | null = null;
  function aim(event: PointerEvent) {
    const area = host.getBoundingClientRect();
    cursor.set((event.clientX - area.left) / area.width * 2 - 1, 1 - (event.clientY - area.top) / area.height * 2);
    ray.setFromCamera(cursor, camera);
    return ray.ray.intersectPlane(plane, hit);
  }
  const onCard = () => ray.intersectObjects([card.front, card.back], false).length > 0;
  function down(event: PointerEvent) {
    if (event.button || press || !ready) return;
    aim(event);
    if (onCard()) press = { id: event.pointerId, x: event.clientX, y: event.clientY, at: performance.now(), move: null };
  }
  function move(event: PointerEvent) {
    const point = aim(event);
    if (press?.id === event.pointerId) {
      if (!animated || !point) return;
      if (!press.move) {
        if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < 7) return;
        press.move = swing.grab(point.x, point.y);
        canvas.setPointerCapture(event.pointerId);
        host.dataset.held = "true";
      }
      press.move(point.x, point.y);
      start();
    } else if (event.pointerType === "mouse") {
      host.dataset.over = String(onCard());
      if (!animated) return;
      swing.tilt(cursor.x, -cursor.y);
      if (swing.awake) invalidate();
    }
  }
  function release(event: PointerEvent) {
    if (press?.id !== event.pointerId) return;
    const tapped = event.type === "pointerup" && !press.move && performance.now() - press.at < 600;
    swing.release(); press = null;
    delete host.dataset.held;
    if (tapped) options.onTap();
  }
  function leave() { delete host.dataset.over; if (animated && !press) { swing.tilt(0, 0); if (swing.awake) invalidate(); } }
  function lose(event: Event) { event.preventDefault(); lost = true; cancelAnimationFrame(raf); raf = 0; options.onFailure(); }
  function restore() { lost = false; ready = false; swing.rest(); invalidate(); }

  const seen = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; start(); }, { threshold: 0.01 });
  const sizes = new ResizeObserver(resize);
  const listeners = new AbortController(), { signal } = listeners;
  for (const [type, listener] of [["pointerdown", down], ["pointermove", move], ["pointerup", release], ["pointercancel", release], ["pointerleave", leave]] as const) canvas.addEventListener(type, listener, { signal });
  canvas.addEventListener("webglcontextlost", lose, { signal });
  canvas.addEventListener("webglcontextrestored", restore, { signal });
  document.addEventListener("visibilitychange", start, { signal });
  seen.observe(host); sizes.observe(host); sizes.observe(options.spot);
  resize();

  return {
    setAnimated(value) { if (value === animated) return; animated = value; dropped = true; if (!value) swing.rest(); start(); },
    setSide(value) { if (value === side) return; side = value; swing.face(value, !animated); start(); },
    setFaces(next) {
      for (const which of ["front", "back"] as const) {
        const texture = new THREE.CanvasTexture(next[which]), { material } = card[which];
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        material.map?.dispose(); material.map = texture; material.needsUpdate = true;
      }
      faces = true;
      start();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      seen.disconnect(); sizes.disconnect(); listeners.abort();
      scene.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        object.geometry.dispose();
        for (const material of [object.material].flat()) { if ("map" in material) (material.map as THREE.Texture | null)?.dispose(); material.dispose(); }
      });
      key.dispose(); renderer.dispose();
      canvas.remove();
      delete host.dataset.held; delete host.dataset.over;
    },
  };
}
