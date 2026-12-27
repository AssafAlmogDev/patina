import * as THREE from 'three';
import { decodeImage, toCanvas, crop, type Bitmap } from './png';
import { readBytes, readJson, fileUrl, exists } from './store';
import { texId, texPath, type Element, type Resolved, type ItemPart, resolveModel } from './resolve';

// ---- Textures: unsaved editor canvases win over files, so 3D views update while you paint ----
export const live = new Map<string, HTMLCanvasElement>();
const subs = new Set<(path: string) => void>();
export const onTexture = (f: (p: string) => void) => { subs.add(f); return () => { subs.delete(f); }; };
export function publishTexture(path: string, c: HTMLCanvasElement | null) { if (c) live.set(path, c); else live.delete(path); subs.forEach((f) => f(path)); }

const cache = new Map<string, Promise<HTMLCanvasElement | null>>();
/** First frame of a texture as a canvas. */
export function texCanvas(path: string): Promise<HTMLCanvasElement | null> {
  const l = live.get(path); if (l) return Promise.resolve(l);
  if (!exists(path)) return Promise.resolve(null);
  const k = fileUrl(path); let p = cache.get(k);
  if (!p) {
    p = (async () => {
      const b = await readBytes(path); if (!b) return null;
      let bmp: Bitmap = await decodeImage(b);
      const a = exists(`${path}.mcmeta`) ? (await readJson(`${path}.mcmeta`))?.animation : null;
      if (a) { const w = a.width || (a.height ? bmp.w : Math.min(bmp.w, bmp.h)), h = a.height || (a.width ? bmp.h : Math.min(bmp.w, bmp.h)); const first = a.frames?.[0], i = typeof first === 'object' ? first.index : first || 0; bmp = crop(bmp, 0, i * h, w, h); }
      return toCanvas(bmp);
    })();
    cache.set(k, p); p.catch(() => cache.delete(k)); if (cache.size > 3000) cache.delete(cache.keys().next().value!);
  }
  return p;
}
let missing: HTMLCanvasElement;
export function missingCanvas() { if (!missing) { missing = document.createElement('canvas'); missing.width = missing.height = 16; const g = missing.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, 16, 16); g.fillStyle = '#f0f'; g.fillRect(0, 0, 8, 8); g.fillRect(8, 8, 8, 8); } return missing; }
export function makeTexture(c: HTMLCanvasElement) { const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; return t; }

// ---- Geometry ----
export const FACES = ['north', 'east', 'south', 'west', 'up', 'down'] as const;
export function autoUv(f: string, a: number[], b: number[]): number[] {
  const [x1, y1, z1] = a, [x2, y2, z2] = b;
  switch (f) { case 'down': return [x1, 16 - z2, x2, 16 - z1]; case 'up': return [x1, z1, x2, z2]; case 'north': return [16 - x2, 16 - y2, 16 - x1, 16 - y1]; case 'south': return [x1, 16 - y2, x2, 16 - y1]; case 'west': return [z1, 16 - y2, z2, 16 - y1]; default: return [16 - z2, 16 - y2, 16 - z1, 16 - y1]; }
}
/** Corners in Minecraft's order: top-left, bottom-left, bottom-right, top-right as seen from outside. */
export function faceQuad(f: string, [x1, y1, z1]: number[], [x2, y2, z2]: number[]): number[][] {
  switch (f) {
    case 'north': return [[x2, y2, z1], [x2, y1, z1], [x1, y1, z1], [x1, y2, z1]];
    case 'south': return [[x1, y2, z2], [x1, y1, z2], [x2, y1, z2], [x2, y2, z2]];
    case 'west': return [[x1, y2, z1], [x1, y1, z1], [x1, y1, z2], [x1, y2, z2]];
    case 'east': return [[x2, y2, z2], [x2, y1, z2], [x2, y1, z1], [x2, y2, z1]];
    case 'up': return [[x1, y2, z1], [x1, y2, z2], [x2, y2, z2], [x2, y2, z1]];
    default: return [[x1, y1, z2], [x1, y1, z1], [x2, y1, z1], [x2, y1, z2]];
  }
}
const SHADE: Record<string, number> = { up: 1, down: 0.5, north: 0.8, south: 0.8, east: 0.62, west: 0.62 };
const D = Math.PI / 180;
export function rotationMatrix(r: any): THREE.Matrix4 | null {
  if (!r) return null;
  const o = r.origin || [8, 8, 8], e = new THREE.Euler();
  if (r.axis) { const v = { x: 0, y: 0, z: 0, [r.axis]: (r.angle || 0) * D }; e.set(v.x, v.y, v.z, 'ZYX'); } else e.set((r.x || 0) * D, (r.y || 0) * D, (r.z || 0) * D, 'ZYX');
  const m = new THREE.Matrix4().makeRotationFromEuler(e);
  if (r.rescale) {
    const s = [0, 1, 2].map((i) => { const v = new THREE.Vector3().setComponent(i, 1).transformDirection(m); return 1 / Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)); });
    m.scale(new THREE.Vector3(s[0], s[1], s[2]));
  }
  return new THREE.Matrix4().makeTranslation(o[0], o[1], o[2]).multiply(m).multiply(new THREE.Matrix4().makeTranslation(-o[0], -o[1], -o[2]));
}
export interface FaceInfo { el: number; face: string }
export interface Built { group: THREE.Group; textures: Map<string, THREE.Texture>; dispose(): void }

/** Builds one mesh per texture. mesh.userData.faces maps triangle pairs back to element faces. */
export async function buildCubes(elements: Element[], textures: Record<string, string>, tints?: number[] | number, hidden?: (i: number) => boolean): Promise<Built> {
  const by = new Map<string, { pos: number[]; uv: number[]; col: number[]; idx: number[]; faces: FaceInfo[] }>();
  elements.forEach((e, ei) => {
    if (hidden?.(ei)) return;
    const m = e.matrix ? new THREE.Matrix4().fromArray(e.matrix) : rotationMatrix(e.rotation), v = new THREE.Vector3();
    for (const f of FACES) {
      const face = e.faces?.[f]; if (!face) continue;
      const key = texId(textures, face.texture) || '?';
      let b = by.get(key); if (!b) by.set(key, (b = { pos: [], uv: [], col: [], idx: [], faces: [] }));
      const q = faceQuad(f, e.from, e.to), uv = face.uv || autoUv(f, e.from, e.to), r = ((face.rotation || 0) / 90) % 4, n = b.pos.length / 3;
      const tint = face.tintindex != null && face.tintindex >= 0 ? (Array.isArray(tints) ? tints[face.tintindex] ?? 0xffffff : tints ?? 0xffffff) : 0xffffff;
      const s = e.shade === false ? 1 : SHADE[e.shade_direction_override || f], c = new THREE.Color(tint).multiplyScalar(1); c.convertLinearToSRGB(); c.multiplyScalar(s); c.convertSRGBToLinear();
      q.forEach((p, i) => { v.set(p[0], p[1], p[2]); if (m) v.applyMatrix4(m); b!.pos.push(v.x, v.y, v.z); const k = (i + r) % 4; b!.uv.push((k === 0 || k === 1 ? uv[0] : uv[2]) / 16, (k === 0 || k === 3 ? uv[1] : uv[3]) / 16); b!.col.push(c.r, c.g, c.b); });
      b.idx.push(n, n + 1, n + 2, n, n + 2, n + 3); b.faces.push({ el: ei, face: f });
    }
  });
  const group = new THREE.Group(), tx = new Map<string, THREE.Texture>();
  for (const [id, b] of by) {
    const c = (id !== '?' && await texCanvas(texPath(id)).catch(() => null)) || missingCanvas(), t = makeTexture(c); tx.set(id, t);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3)); g.setIndex(b.idx);
    const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: t, vertexColors: true, transparent: true, alphaTest: 0.05, side: THREE.DoubleSide }));
    mesh.userData = { faces: b.faces, tex: id }; group.add(mesh);
  }
  return { group, textures: tx, dispose() { group.traverse((o: any) => { o.geometry?.dispose(); o.material?.dispose(); }); tx.forEach((t) => t.dispose()); } };
}

/** Flat item: opaque pixels become a 1-unit thick slab, like the game does. */
export async function flatElements(r: Resolved): Promise<Element[]> {
  const out: Element[] = [];
  for (let l = 0; l < 5; l++) {
    const id = texId(r.textures, `#layer${l}`); if (!id) break;
    const c = await texCanvas(texPath(id)); if (!c) continue;
    const { width: w, height: h } = c, d = c.getContext('2d')!.getImageData(0, 0, w, h).data, s = 16 / Math.max(w, h);
    const on = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] > 0, t = `#layer${l}`, z = [7.5, 8.5];
    out.push({ from: [0, 0, z[0]], to: [16, 16, z[1]], shade: false, faces: { south: { uv: [0, 0, 16, 16], texture: t, tintindex: l }, north: { uv: [16, 0, 0, 16], texture: t, tintindex: l } } });
    const e = (f: string, x: number, y: number, n: number) => {
      const v = f === 'up' || f === 'down', a = v ? [x * s, 16 - (y + 1) * s, z[0]] : [x * s, 16 - (y + n) * s, z[0]], b = v ? [(x + n) * s, 16 - y * s, z[1]] : [(x + 1) * s, 16 - y * s, z[1]];
      out.push({ from: a, to: b, faces: { [f]: { uv: v ? [x * s, y * s + s * 0.3, (x + n) * s, y * s + s * 0.7] : [x * s + s * 0.3, y * s, x * s + s * 0.7, (y + n) * s], texture: t, tintindex: l } } });
    };
    for (const [f, dy] of [['up', -1], ['down', 1]] as const) for (let y = 0; y < h; y++) for (let x = 0, n = 0; x <= w; x++) { if (x < w && on(x, y) && !on(x, y + dy)) n++; else if (n) { e(f, x - n, y, n); n = 0; } }
    for (const [f, dx] of [['west', -1], ['east', 1]] as const) for (let x = 0; x < w; x++) for (let y = 0, n = 0; y <= h; y++) { if (y < h && on(x, y) && !on(x + dx, y)) n++; else if (n) { e(f, x, y - n, n); n = 0; } }
  }
  return out;
}
export const modelElements = async (r: Resolved) => r.kind === 'flat' ? flatElements(r) : r.elements;

export function displayMatrix(d: any, leftHand = false) {
  const r = d?.rotation || [0, 0, 0], t = d?.translation || [0, 0, 0], s = d?.scale || [1, 1, 1], k = leftHand ? -1 : 1;
  return new THREE.Matrix4().makeTranslation((k * t[0]) / 16, t[1] / 16, t[2] / 16)
    .multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(r[0] * D, k * r[1] * D, k * r[2] * D, 'XYZ')))
    .multiply(new THREE.Matrix4().makeScale(s[0], s[1], s[2])).multiply(new THREE.Matrix4().makeScale(1 / 16, 1 / 16, 1 / 16)).multiply(new THREE.Matrix4().makeTranslation(-8, -8, -8));
}

// ---- Thumbnails: one shared renderer, drawn one after another ----
let rnd: THREE.WebGLRenderer | null = null;
const SIZE = 96;
function renderer() { if (!rnd) { rnd = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }); rnd.setSize(SIZE, SIZE, false); } return rnd; }
const thumbs = new Map<string, Promise<string | null>>();
let queue: Promise<any> = Promise.resolve(), n = 0;
const DEFAULT_GUI = { rotation: [30, 225, 0], translation: [0, 0, 0], scale: [0.625, 0.625, 0.625] };

export interface ThumbPart extends ItemPart { x?: number; y?: number }
export function modelThumb(key: string, parts: () => Promise<ThumbPart[]>, tint?: number): Promise<string | null> {
  let p = thumbs.get(key);
  if (!p) { p = new Promise((ok) => { queue = queue.then(async () => { if (++n % 6 === 0) await new Promise((r) => setTimeout(r)); try { ok(await draw(await parts(), tint)); } catch (e) { console.warn(e); ok(null); } }); }); thumbs.set(key, p); if (thumbs.size > 6000) thumbs.delete(thumbs.keys().next().value!); }
  return p;
}
async function draw(parts: ThumbPart[], tint?: number): Promise<string | null> {
  const scene = new THREE.Scene(), done: Built[] = [];
  for (const part of parts) {
    const r = await resolveModel(part.model); if (r.missing) continue;
    let els = await modelElements(r);
    if (r.kind === 'flat') {
      // Icons for flat items are simply their layers, pixel-perfect.
      const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!; g.imageSmoothingEnabled = false; let any = false;
      for (let l = 0; l < 5; l++) {
        const id = texId(r.textures, `#layer${l}`); if (!id) break; const t = await texCanvas(texPath(id)); if (!t) continue; any = true;
        const col = part.tints?.[l] ?? 0xffffff;
        if (col !== 0xffffff) { const o = document.createElement('canvas'); o.width = t.width; o.height = t.height; const q = o.getContext('2d')!; q.drawImage(t, 0, 0); q.globalCompositeOperation = 'multiply'; q.fillStyle = `#${col.toString(16).padStart(6, '0')}`; q.fillRect(0, 0, o.width, o.height); q.globalCompositeOperation = 'destination-in'; q.drawImage(t, 0, 0); g.drawImage(o, 0, 0, 64, 64); } else g.drawImage(t, 0, 0, 64, 64);
      }
      return any ? c.toDataURL() : null;
    }
    if (!els.length) { const id = texId(r.textures, '#particle') || Object.values(r.textures).map((t) => texId(r.textures, t)).find(Boolean); if (id) { const t = await texCanvas(texPath(id)); if (t) return t.toDataURL(); } continue; }
    const b = await buildCubes(els, r.textures, tint ?? part.tints); done.push(b);
    const o = new THREE.Group(); o.matrixAutoUpdate = false; o.matrix.copy(displayMatrix(r.display.gui || DEFAULT_GUI));
    if (part.x || part.y) { const c = new THREE.Matrix4().makeTranslation(8, 8, 8).multiply(new THREE.Matrix4().makeRotationY(-(part.y || 0) * D)).multiply(new THREE.Matrix4().makeRotationX(-(part.x || 0) * D)).multiply(new THREE.Matrix4().makeTranslation(-8, -8, -8)); b.group.applyMatrix4(c); }
    o.add(b.group); scene.add(o);
  }
  if (!done.length) return null;
  const cam = new THREE.OrthographicCamera(-0.52, 0.52, 0.52, -0.52, -10, 10), R = renderer();
  R.render(scene, cam); const url = R.domElement.toDataURL(); done.forEach((b) => b.dispose()); return url;
}
