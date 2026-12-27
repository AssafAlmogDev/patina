import { useStore } from '../core/store';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { buildCubes, rotationMatrix, onTexture, type Built } from '../core/three';
import { syncTextures } from './Viewer';
import { useModels, live, commit, select, setFace, updEls, setRotation, type El, type Model } from './store';
import { texPath, type Element } from '../core/resolve';
import { openDoc, getDoc, setLive as docLive, commit as docCommit, withCel, cel, composite } from '../texture/docs';
import { usePaint, setPaint, brushPts, linePts, plot, paintFn, region, remember, over, type RGBA } from '../texture/ops';
import { exists, oops, toast } from '../core/store';
import { usePrefs } from '../core/prefs';
import { entityElements } from './entities';
import { place } from './place';

export type Mode = 'move' | 'resize' | 'rotate' | 'paint';
const D = 180 / Math.PI, css = (v: string) => getComputedStyle(document.documentElement).getPropertyValue(v).trim(), AX = ['#e0655a', '#62b862', '#5a8de0'], r4 = (n: number) => Math.round(n * 1e4) / 1e4;
export const bounds = (els: Element[], sel: number[]) => { const l = sel.map((i) => els[i]).filter(Boolean); return { lo: [0, 1, 2].map((k) => Math.min(...l.map((e) => Math.min(e.from[k], e.to[k])))), hi: [0, 1, 2].map((k) => Math.max(...l.map((e) => Math.max(e.from[k], e.to[k])))) }; };
/** Moves cubes together and keeps them inside Minecraft's −16 to 32 limit. */
export function shift(m: Model, sel: number[], d: number[]): Model { const { lo, hi } = bounds(m.elements || [], sel), k = d.map((x, i) => Math.max(Math.min(0, -16 - lo[i]), Math.min(Math.max(0, 32 - hi[i]), x))); return updEls(m, sel, (e) => ({ ...e, from: e.from.map((x, i) => r4(x + k[i])), to: e.to.map((x, i) => r4(x + k[i])), ...(e.rotation ? { rotation: { ...e.rotation, origin: (e.rotation.origin || [8, 8, 8]).map((x: number, i: number) => r4(x + k[i])) } } : {}) })); }
/** Stretches cubes so their shared box becomes lo..hi. */
export function fitBox(m: Model, sel: number[], lo: number[], hi: number[]): Model { const b = bounds(m.elements || [], sel), f = (v: number, i: number) => { const s = b.hi[i] - b.lo[i]; return r4(Math.max(-16, Math.min(32, s < 1e-4 ? lo[i] + (v - b.lo[i]) : lo[i] + ((v - b.lo[i]) * (hi[i] - lo[i])) / s))); }; return updEls(m, sel, (e) => ({ ...e, from: e.from.map(f), to: e.to.map(f), ...(e.rotation ? { rotation: { ...e.rotation, origin: (e.rotation.origin || [8, 8, 8]).map(f) } } : {}) })); }
const centre = (e: Element) => e.from.map((x, i) => (x + e.to[i]) / 2), turn = (e?: Element) => { const r = e?.rotation, q = new THREE.Euler(0, 0, 0, 'ZYX'); if (r) r.axis ? q.set(...(['x', 'y', 'z'].map((a) => a === r.axis ? (r.angle || 0) / D : 0) as [number, number, number]), 'ZYX') : q.set((r.x || 0) / D, (r.y || 0) / D, (r.z || 0) / D, 'ZYX'); return new THREE.Quaternion().setFromEuler(q); };
/** Turns cubes around one shared point. */
export function spin(m: Model, sel: number[], q: THREE.Quaternion, pivot: THREE.Vector3, free: boolean): Model {
  return updEls(m, sel, (e) => { const o = new THREE.Vector3(...((e.rotation?.origin || (sel.length > 1 ? pivot.toArray() : centre(e))) as [number, number, number])), n = o.clone().sub(pivot).applyQuaternion(q).add(pivot), s = n.clone().sub(o).toArray(), a = new THREE.Euler().setFromQuaternion(q.clone().multiply(turn(e)), 'ZYX'), t = (x: number) => Math.round(x * D * 100) / 100; return setRotation({ ...e, from: e.from.map((x, i) => r4(x + s[i])), to: e.to.map((x, i) => r4(x + s[i])), rotation: { ...(e.rotation || {}), origin: n.toArray().map(r4) } }, { x: t(a.x), y: t(a.y), z: t(a.z) }, free); });
}

/** Turns a whole selection around its middle on one axis. */
export function turnBy(m: Model, sel: number[], axis: number, deg: number, free: boolean): Model { const { lo, hi } = bounds(m.elements || [], sel), c = lo.map((v, i) => (v + hi[i]) / 2), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3().setComponent(axis, 1), deg / D); return spin(m, sel, q, new THREE.Vector3(c[0], c[1], c[2]), free); }

export type Ghost = 'none' | 'head' | 'thirdperson_righthand';
/** Items are only coloured when their custom item asks for it; blocks preview with grass green. */
export const itemTint = (path: string) => { const id = path.replace(/^assets\/([^/]+)\/models\/(.+)\.json$/, '$1:$2'), c = useStore.getState().meta?.customItems?.find((x) => x.model === id)?.color; return c ? parseInt(c.slice(1), 16) : 0xffffff; };
export function Viewport({ path, mode, snap = 1, free = true, textures, fallback, tint = path?.includes('/models/item/') ? itemTint(path) : 0x7cbd6b, ghost = 'none', display, onPainted, onMenu, target, dist = 44 }: { path?: string; mode: Mode; snap?: number; free?: boolean; textures: Record<string, string>; fallback?: Element[]; tint?: number; ghost?: Ghost; display?: any; onPainted?: (texture: string) => void; onMenu?: (e: PointerEvent) => void; target?: number[]; dist?: number }) {
  const ref = useRef<HTMLDivElement>(null), S = useRef<any>(null), st = useModels((s) => path ? s.all[path] : undefined), cfg = useRef<any>(null); cfg.current = { mode, snap, free, textures, fallback, onPainted, onMenu };
  const get = () => path ? useModels.getState().all[path] : undefined, P = path!;

  useEffect(() => {
    const el = ref.current!, r = new THREE.WebGLRenderer({ antialias: true, alpha: true }), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(40, 1, 0.5, 900), look = target || [8, 7, 8]; r.setPixelRatio(Math.min(2, devicePixelRatio)); el.appendChild(r.domElement); cam.position.set(look[0] - dist * 0.52, look[1] + dist * 0.42, look[2] - dist * 0.75);
    const orbit = new OrbitControls(cam, r.domElement); orbit.target.set(look[0], look[1], look[2]); orbit.enableDamping = true; orbit.dampingFactor = 0.15; orbit.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN };
    const grid = new THREE.Group(), line = (n: number, a: number) => { const g = new THREE.GridHelper(16, n, css('--line2'), css('--line2')); (g.material as any).transparent = true; (g.material as any).opacity = a; g.position.set(8, -0.01, 8); grid.add(g); }; line(16, 0.55); const big = new THREE.GridHelper(48, 3, css('--line2'), css('--line2')); (big.material as any).transparent = true; (big.material as any).opacity = 0.35; big.position.set(8, -0.02, 8); grid.add(big);
    if (path) { const ax = (c: string, b: number[]) => { const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(...b)]); grid.add(new THREE.Line(g, new THREE.LineBasicMaterial({ color: c }))); }; ax(AX[0], [16, 0, 0]); ax(AX[2], [0, 0, 16]); ax(AX[1], [0, 16, 0]);
      const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d')!; g.font = '500 44px "Pixelify Sans"'; g.textAlign = 'center'; g.fillStyle = css('--dim'); g.fillText('Front', 128, 46); const m = new THREE.Mesh(new THREE.PlaneGeometry(10, 2.5), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, side: THREE.DoubleSide })); m.rotation.x = -Math.PI / 2; m.rotation.z = Math.PI; m.position.set(8, 0, -2); grid.add(m); }
    scene.add(grid);
    const over2 = new THREE.Group(); scene.add(over2); const proxy = new THREE.Object3D(); scene.add(proxy);
    const pixel = new THREE.LineLoop(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(12), 3)), new THREE.LineBasicMaterial({ color: '#ffffff', depthTest: false, transparent: true })); pixel.renderOrder = 9; pixel.visible = false; pixel.frustumCulled = false; scene.add(pixel);
    const tc = new TransformControls(cam, r.domElement); tc.setSize(0.95); scene.add(tc.getHelper());
    tc.addEventListener('dragging-changed', (e: any) => { orbit.enabled = !e.value; const s = S.current, m = get(); if (!m) return; if (e.value) s.start = { m: m.m, sel: m.sel, pos: proxy.position.clone(), q: proxy.quaternion.clone() }; else if (s.start) { const b = s.start; s.start = null; const now = get()!; if (now.m !== b.m) commit(P, now.m, b.m); refresh(); } });
    tc.addEventListener('objectChange', () => { const b = S.current.start; if (!b) return; const c = cfg.current;
      if (c.mode === 'move') live(P, shift(b.m, b.sel, proxy.position.clone().sub(b.pos).toArray().map((x) => Math.round(x / c.snap) * c.snap)));
      if (c.mode === 'rotate') live(P, spin(b.m, b.sel, proxy.quaternion.clone().multiply(b.q.clone().invert()), b.pos, c.free)); });
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(); const aim = (e: { clientX: number; clientY: number }) => { const b = r.domElement.getBoundingClientRect(); ndc.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1); ray.setFromCamera(ndc, cam); };
    const seen = (tex: string, uv: THREE.Vector2) => { const d = S.current.built?.textures.get(tex)?.image as HTMLCanvasElement | undefined; if (!d?.getContext) return true; const x = Math.min(d.width - 1, Math.max(0, Math.floor(uv.x * d.width))), y = Math.min(d.height - 1, Math.max(0, Math.floor(uv.y * d.height))); return d.getContext('2d', { willReadFrequently: true })!.getImageData(x, y, 1, 1).data[3] > 0; };
    /** Prefers what you can see: empty pixels only count when nothing solid is behind them. */
    const hit = (e: { clientX: number; clientY: number }) => { aim(e); const b = S.current.built as Built | null; if (!b) return null; let first: any = null; for (const h of ray.intersectObject(b.group, true)) { const f = (h.object.userData.faces || [])[h.faceIndex! >> 1]; if (!f) continue; const x = { ...h, info: f, tex: h.object.userData.tex as string }; first ||= x; if (x.tex === '?' || !h.uv || seen(x.tex, h.uv)) return x; } return first; };
    let press: any = null;
    const down = (e: PointerEvent) => {
      if ((document.activeElement as any)?.matches?.('input,select,textarea')) (document.activeElement as any).blur(); if ((tc as any).dragging) return; const c = cfg.current, m = get();
      if (e.button === 0 && c.mode === 'resize' && m) { aim(e); const h = ray.intersectObjects(over2.children.filter((x) => x.userData.axis !== undefined))[0]; if (h) { const one = m.sel.length === 1 ? m.m.elements![m.sel[0]] : null, M = one && rotationMatrix(one.rotation), b = bounds(m.m.elements!, m.sel), dir = h.object.userData.axis < 0 ? new THREE.Vector3(...(b.hi.map((v, i) => Math.max(0.5, v - b.lo[i])) as [number, number, number])).normalize() : new THREE.Vector3().setComponent(h.object.userData.axis, 1); if (M) dir.transformDirection(M); press = { resize: h.object.userData, base: m.m, sel: m.sel, box: b, o: h.object.position.clone(), dir, t0: null }; press.t0 = along(press); orbit.enabled = false; r.domElement.setPointerCapture(e.pointerId); return; } }
      if (c.mode === 'paint' && (e.button === 0 || e.button === 2)) { const h = hit(e); if (h && h.tex !== '?') { orbit.enabled = false; r.domElement.setPointerCapture(e.pointerId); press = { paint: true, right: e.button === 2, second: e.shiftKey, alt: e.altKey }; paintAt(h, true); return; } }
      if (e.button === 2 && c.onMenu) { press = { menu: true, x: e.clientX, y: e.clientY }; return; }
      if (e.shiftKey && e.button === 0 && m && c.mode !== 'paint' && !tc.axis) { const b = el.getBoundingClientRect(), d = document.createElement('div'); d.className = 'lasso'; press = { box: d, r: b, x: e.clientX, y: e.clientY, click: true }; orbit.enabled = false; r.domElement.setPointerCapture(e.pointerId); return; }
      if (c.mode === 'move' && e.button === 0 && m && !tc.axis) { const h = hit(e); if (h && m.sel.includes(h.info.el)) { const n = cam.getWorldDirection(new THREE.Vector3()), a = n.toArray().map(Math.abs), k = a.indexOf(Math.max(...a)), pl = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3().setComponent(k, 1), h.point); press = { drag: pl, p: h.point.clone(), base: m.m, sel: m.sel, x: e.clientX, y: e.clientY, click: true, hit: h, copy: e.altKey, from: m.m }; orbit.enabled = false; r.domElement.setPointerCapture(e.pointerId); return; } }
      press = { x: e.clientX, y: e.clientY, click: e.button === 0 };
    };
    const along = (p: any) => { const o = p.o as THREE.Vector3, d = p.dir as THREE.Vector3, w = o.clone().sub(ray.ray.origin), b = d.dot(ray.ray.direction), k = 1 - b * b; return k < 1e-5 ? 0 : (b * w.dot(ray.ray.direction) - w.dot(d)) / k; };
    const paintAt = (h: any, first: boolean) => {
      const p = press, tp = texPath(h.tex), uv = h.uv as THREE.Vector2;
      // A stroke stays on the texture it started on, so it can't spill onto something behind it.
      if (!p.alt && p.on && p.on !== tp) { p.last = null; return; } p.on ||= tp;
      if (!getDoc(tp)) { openDoc(tp).then((d) => { if (d && press === p) paintAt(h, first); }).catch(oops); return; }
      const d = getDoc(tp), { w, h: H } = d.doc, x = Math.min(w - 1, Math.max(0, Math.floor(uv.x * w))), y = Math.min(H - 1, Math.max(0, Math.floor(uv.y * H))), q = usePaint.getState(), erase = p.right && usePrefs.getState().right === 'erase', second = p.second || p.right && !erase, col = second ? q.b : q.a;
      if (p.alt || q.tool === 'picker') { const c = composite(d.doc, d.frame), o = (y * w + x) * 4; if (c[o + 3]) setPaint({ [second ? 'b' : 'a']: [c[o], c[o + 1], c[o + 2], c[o + 3]] } as any); return; }
      const ly = d.doc.layers.find((l) => l.id === d.layer)!; if (ly.locked || !ly.visible) { if (first) toast('The active layer of this texture is locked or hidden.'); return; } p.tex = tp;
      if (q.tool === 'fill' && !erase) { if (!first) return; const src = cel(d), m = region(src, w, H, x, y, q.tolerance, q.contiguous), px = src.slice(); for (let i = 0; i < m.length; i++) if (m[i]) px.set(over([src[i * 4], src[i * 4 + 1], src[i * 4 + 2], src[i * 4 + 3]] as RGBA, col, q.strength), i * 4); remember(col); docCommit(tp, withCel(d, px)); return; }
      const tool = erase ? 'eraser' : (['eraser', 'shade', 'dither'] as string[]).includes(q.tool) ? q.tool : 'pencil'; p.str ||= {}; let s = p.str[tp]; if (!s) { s = p.str[tp] = { base: d.doc, src: cel(d), px: cel(d).slice() }; if (tool === 'pencil') remember(col); }
      const key = `${h.info.el}${h.info.face}`, from = p.last?.key === key && p.last.tp === tp ? p.last : { x, y }; for (const [a, b] of linePts(from.x, from.y, x, y)) plot(s.px, s.src, w, H, brushPts(a, b, q.size, q.round), d.sel, paintFn(tool as any, col, q.strength, q.darken)); p.last = { key, tp, x, y }; s.out = withCel(d, s.px.slice(), s.base); docLive(tp, s.out);
    };
    /** Outlines the exact texture pixel under the pointer. */
    const outline = (h: any) => {
      const img = h && S.current.built?.textures.get(h.tex)?.image; if (!img?.width || !h.uv) { pixel.visible = false; return; }
      const g = (h.object as THREE.Mesh).geometry, pos = g.getAttribute('position'), uv = g.getAttribute('uv'), i0 = Math.floor(h.faceIndex / 2) * 4, A = new THREE.Vector3().fromBufferAttribute(pos, i0), B = new THREE.Vector3().fromBufferAttribute(pos, i0 + 1).sub(A), C = new THREE.Vector3().fromBufferAttribute(pos, i0 + 3).sub(A), ua = [uv.getX(i0), uv.getY(i0)], b = [uv.getX(i0 + 1) - ua[0], uv.getY(i0 + 1) - ua[1]], c = [uv.getX(i0 + 3) - ua[0], uv.getY(i0 + 3) - ua[1]], det = b[0] * c[1] - b[1] * c[0]; if (Math.abs(det) < 1e-9) { pixel.visible = false; return; }
      const x = Math.floor(h.uv.x * img.width) / img.width, y = Math.floor(h.uv.y * img.height) / img.height, o = pixel.geometry.getAttribute('position'); [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([i, j], n) => { const du = x + i / img.width - ua[0], dv = y + j / img.height - ua[1], s = Math.max(0, Math.min(1, (du * c[1] - dv * c[0]) / det)), t = Math.max(0, Math.min(1, (b[0] * dv - b[1] * du) / det)), v = A.clone().addScaledVector(B, s).addScaledVector(C, t); o.setXYZ(n, v.x, v.y, v.z); }); o.needsUpdate = true; pixel.visible = true;
    };
    const mv = (e: PointerEvent) => {
      const c = cfg.current;
      if (!press) { if ((tc as any).dragging || e.buttons) { pixel.visible = false; return; } const h = hit(e); if (c.mode === 'paint') outline(h && h.tex !== '?' ? h : null); else pixel.visible = false; r.domElement.style.cursor = !h ? '' : c.mode === 'paint' ? 'crosshair' : c.mode === 'move' && get()?.sel.includes(h.info.el) ? 'move' : 'pointer'; return; }
      if (press.paint) { const h = hit(e); outline(h); if (h && h.tex !== '?') paintAt(h, false); else press.last = null; return; }
      if (press.box) { if (press.click && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 4) return; press.click = false; const d = press.box as HTMLElement; if (!d.isConnected) el.appendChild(d); Object.assign(d.style, { left: `${((Math.min(e.clientX, press.x) - press.r.left) / press.r.width) * 100}%`, top: `${((Math.min(e.clientY, press.y) - press.r.top) / press.r.height) * 100}%`, width: `${(Math.abs(e.clientX - press.x) / press.r.width) * 100}%`, height: `${(Math.abs(e.clientY - press.y) / press.r.height) * 100}%` }); return; }
      if (press.menu) return;
      if (press.drag) { if (press.click && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 4) return; press.click = false; aim(e);
        // Holding Alt leaves the original where it is and drags a copy.
        if (press.copy) { press.copy = false; const l = press.base.elements || [], add = press.sel.map((i: number) => structuredClone(l[i])); press.base = { ...press.base, elements: [...l, ...add] }; press.sel = add.map((_: any, i: number) => l.length + i); live(P, press.base); select(P, press.sel); } const q = ray.ray.intersectPlane(press.drag, new THREE.Vector3()); if (q) live(P, shift(press.base, press.sel, q.sub(press.p).toArray().map((x) => Math.round(x / c.snap) * c.snap))); return; }
      if (press.resize) { aim(e); const { axis, side } = press.resize, d = along(press) - press.t0, sn = e.shiftKey ? 0.1 : c.snap, rd = (v: number) => Math.max(-16, Math.min(32, Math.round(v / sn) * sn)), lo = [...press.box.lo], hi = [...press.box.hi];
        if (axis < 0) { const L = Math.hypot(...hi.map((v, i) => v - lo[i])), big = Math.max(...hi.map((v, i) => v - lo[i])), k = Math.max(sn, Math.round((big * (1 + d / Math.max(0.5, L))) / sn) * sn) / big; for (let i = 0; i < 3; i++) hi[i] = lo[i] + (hi[i] - lo[i]) * Math.min(k, ...hi.map((v, j) => v - lo[j] > 1e-4 ? (32 - lo[j]) / (v - lo[j]) : 99)); }
        else if (side > 0) hi[axis] = Math.max(lo[axis], rd(hi[axis] + d)); else lo[axis] = Math.min(hi[axis], rd(lo[axis] + d));
        live(P, press.sel.length === 1 && axis >= 0 ? updEls(press.base, press.sel, (x) => ({ ...x, from: lo, to: hi })) : fitBox(press.base, press.sel, lo, hi)); }
    };
    const up = (e: PointerEvent) => {
      const p = press; press = null; if (!p) return; orbit.enabled = true;
      if (p.paint) { for (const [tp, s] of Object.entries<any>(p.str || {})) if (s.out) docCommit(tp, s.out, s.base); if (p.tex) cfg.current.onPainted?.(p.tex); return; }
      const s = get();
      if (p.menu) { if (Math.hypot(e.clientX - p.x, e.clientY - p.y) >= 4 || !s?.m.elements) return; const h = hit(e); if (h && !s.sel.includes(h.info.el)) { const g = s.m.elements[h.info.el].group; select(P, g ? s.m.elements.flatMap((x, k) => x.group === g ? [k] : []) : [h.info.el]); } cfg.current.onMenu?.(e); return; }
      if (p.box) { p.box.remove(); if (!p.click && s?.m.elements) { const [x0, x1] = [e.clientX, p.x].sort((a, b) => a - b), [y0, y1] = [e.clientY, p.y].sort((a, b) => a - b), got = s.m.elements.flatMap((x, i) => { if (x.hidden) return []; const c = centre(x), v = new THREE.Vector3(c[0], c[1], c[2]), M = rotationMatrix(x.rotation); if (M) v.applyMatrix4(M); v.project(cam); const X = p.r.left + ((v.x + 1) / 2) * p.r.width, Y = p.r.top + ((1 - v.y) / 2) * p.r.height; return X >= x0 && X <= x1 && Y >= y0 && Y <= y1 ? [i] : []; }); select(P, [...new Set([...s.sel, ...got])]); return; } }
      if (p.resize || p.drag && !p.click) { if (s && s.m !== p.base) commit(P, s.m, p.from || p.base); return; }
      if (p.click && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 4 && !(tc.axis && !p.hit) && s?.m.elements) { const h = hit(e); if (!h) { select(P, []); return; } setFace(P, h.info.face); const i = h.info.el as number, g = (s.m.elements[i] as El)?.group, all = g ? s.m.elements.flatMap((x, k) => x.group === g ? [k] : []) : [i], whole = all.every((k) => s.sel.includes(k));
        // First click takes the whole piece, a second click goes inside it.
        if (e.ctrlKey || e.shiftKey) select(P, whole ? s.sel.filter((x) => !all.includes(x)) : [...new Set([...s.sel, ...all])]); else select(P, g && whole && s.sel.length === all.length && all.length > 1 ? [i] : all); }
    };
    const leave = () => { pixel.visible = false; };
    r.domElement.addEventListener('pointerdown', down); r.domElement.addEventListener('pointermove', mv); r.domElement.addEventListener('pointerup', up); r.domElement.addEventListener('pointercancel', up); r.domElement.addEventListener('pointerleave', leave); r.domElement.addEventListener('contextmenu', (e) => e.preventDefault());
    /** Buttons beside the view: look from one side, or fill the view with what is selected. */
    const look2 = (ev: any) => { const s = get(), l = s?.m.elements || cfg.current.fallback; if (!l?.length) return; const k = ev.detail as string, one = k === 'focus' && s?.sel.length ? s.sel : l.map((_: any, i: number) => i), b = bounds(l, one), c = b.lo.map((v, i) => (v + b.hi[i]) / 2), size = Math.hypot(...b.hi.map((v, i) => v - b.lo[i])), d = Math.max(14, size * 1.9), dir = k === 'focus' ? cam.position.clone().sub(orbit.target).normalize() : new THREE.Vector3(...(({ front: [0, 0, -1], back: [0, 0, 1], left: [1, 0, 0], right: [-1, 0, 0], top: [0, 1, -0.001] } as any)[k] || [-0.52, 0.42, -0.75])).normalize(); orbit.target.set(c[0], c[1], c[2]); cam.position.copy(orbit.target).addScaledVector(dir, d); }; if (path) addEventListener('patina-view', look2);
    const ro = new ResizeObserver(() => { const w = el.clientWidth || 1, h = el.clientHeight || 1; r.setSize(w, h); cam.aspect = w / h; cam.fov = Math.min(80, 40 * Math.max(1, 1.15 / cam.aspect)); cam.updateProjectionMatrix(); }); ro.observe(el);
    r.setAnimationLoop(() => { orbit.update(); const k = cam.position.distanceTo(orbit.target) / 40; for (const c of over2.children) if (c.userData.axis !== undefined) c.scale.setScalar(k); r.render(scene, cam); });
    const off = onTexture((p) => S.current?.built && syncTextures(S.current.built, p));
    const refresh = () => {
      over2.traverse((o: any) => { o.geometry?.dispose(); o.material?.dispose(); }); over2.clear(); const s = get(), c = cfg.current, els = s?.m.elements, drag = S.current.start;
      // Never let go of the arrows while they are being dragged: that would end the drag.
      if (!drag) tc.detach(); if (!els || !s) return; const sel = s.sel.filter((i) => els[i]); if (!sel.length || c.mode === 'paint') return; const b = bounds(els, sel), one = sel.length === 1 ? els[sel[0]] : null;
      const frame = (lo: number[], hi: number[], M: THREE.Matrix4 | null, col: string) => { const sz = lo.map((v, k) => Math.max(0.02, hi[k] - v) + 0.06), box = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(sz[0], sz[1], sz[2])), new THREE.LineBasicMaterial({ color: col, depthTest: false, transparent: true })); box.position.set((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2); box.renderOrder = 5; if (M) box.applyMatrix4(M); over2.add(box); };
      if (sel.length <= 12) for (const i of sel) frame(els[i].from, els[i].to, rotationMatrix(els[i].rotation), css(one ? '--acc' : '--line2')); if (!one) frame(b.lo, b.hi, null, css('--acc'));
      if (c.mode === 'resize') { const M = one && rotationMatrix(one.rotation), dot = (q: number[], col: string, data: any, z = 0.95) => { const m = new THREE.Mesh(new THREE.BoxGeometry(z, z, z), new THREE.MeshBasicMaterial({ color: col, depthTest: false, transparent: true })); m.renderOrder = 6; m.position.set(q[0], q[1], q[2]); if (M) m.position.applyMatrix4(M); m.userData = data; over2.add(m); }; for (let a = 0; a < 3; a++) for (const side of [-1, 1]) { const q = b.lo.map((v, k) => (v + b.hi[k]) / 2); q[a] = side > 0 ? b.hi[a] + 0.6 : b.lo[a] - 0.6; dot(q, AX[a], { axis: a, side }); } dot(b.hi.map((v) => v + 0.7), css('--acc'), { axis: -1, side: 1 }, 1.25); }
      if (drag) return; const mid = b.lo.map((v, k) => (v + b.hi[k]) / 2);
      if (c.mode === 'move') { proxy.position.set(mid[0], mid[1], mid[2]); const M = one && rotationMatrix(one.rotation); if (M) proxy.position.applyMatrix4(M); proxy.quaternion.identity(); tc.setMode('translate'); tc.setSpace('world'); tc.attach(proxy); }
      if (c.mode === 'rotate') { const o = one?.rotation?.origin || mid; proxy.position.set(o[0], o[1], o[2]); proxy.quaternion.copy(one ? turn(one) : new THREE.Quaternion()); tc.setMode('rotate'); tc.setSpace(c.free && one ? 'local' : 'world'); tc.setRotationSnap((c.free ? 5 : 22.5) / D); tc.attach(proxy); }
    };
    S.current = { scene, built: null, refresh, start: null, seq: 0, man: null };
    return () => { removeEventListener('patina-view', look2); off(); ro.disconnect(); r.setAnimationLoop(null); tc.detach(); tc.dispose(); orbit.dispose(); S.current?.built?.dispose(); S.current?.man?.dispose(); r.dispose(); r.forceContextLoss(); r.domElement.remove(); S.current = null; };
  }, [path]);

  const els = st?.m.elements || fallback, tkey = JSON.stringify(textures);
  useEffect(() => { const s = S.current; if (!s || !els) return; const n = ++s.seq; buildCubes(els, textures, tint, (i) => !!(els[i] as El).hidden).then((b) => { if (S.current !== s || n < (s.shown || 0)) { b.dispose(); return; } s.shown = n; if (s.built) { s.scene.remove(s.built.group); s.built.dispose(); } s.built = b; s.scene.add(b.group); }); }, [els, tkey, path]);
  useEffect(() => { S.current?.refresh(); }, [st?.m.elements, st?.sel, mode, snap, free, path]);
  // A see-through player around the model shows how big it is and where it will sit.
  const gk = JSON.stringify(display || {}); useEffect(() => { const s = S.current; if (!s) return; if (s.man) { s.scene.remove(s.man.group); s.man.dispose(); s.man = null; } if (ghost === 'none') return; let on = true; const skin = ['assets/minecraft/textures/entity/player/wide/steve.png', 'assets/minecraft/textures/entity/steve.png'].find(exists); if (!skin) return; buildCubes(entityElements('entity/player/wide/x', 64, 64, 1, 0)!, { t: skin.replace(/^assets\/minecraft\/textures\/(.+)\.png$/, 'minecraft:$1') }).then((b) => { if (!on || S.current !== s) { b.dispose(); return; } b.group.traverse((o: any) => { if (o.material) { o.material.opacity = 0.55; o.material.depthWrite = false; } }); b.group.matrixAutoUpdate = false; b.group.matrix.copy(place(ghost, display).invert().multiply(new THREE.Matrix4().makeScale(1 / 16, 1 / 16, 1 / 16))); b.group.matrixWorldNeedsUpdate = true; s.man = b; s.scene.add(b.group); }); return () => { on = false; }; }, [ghost, gk, path]);
  return <div className="stage" ref={ref} aria-label="3D view" />;
}
export type { Model };
