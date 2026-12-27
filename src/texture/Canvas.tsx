import { useEffect, useRef, useState } from 'react';
import { Maximize, ZoomIn, ZoomOut, FlipHorizontal2, FlipVertical2, Repeat, Grid3x3 } from 'lucide-react';
import { getDoc, setLive, commit, withCel, cel, composite, setSel, useDocs, type Doc, type Px, type DocState } from './docs';
import { usePaint, setPaint, linePts, brushPts, rectPts, ellipsePts, plot, paintFn, region, moved, remember, over, type RGBA } from './ops';
import { toCanvas } from '../core/png';
import { IB } from '../ui/kit';
import { toast } from '../core/store';
import { usePrefs } from '../core/prefs';

export const viewApi: { fit?: () => void; zoom?: (f: number) => void } = {};
export function Canvas({ path, over: overlay }: { path: string; over?: (g: CanvasRenderingContext2D, z: number, w: number, h: number) => void }) {
  const box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), v = useRef({ z: 0, x: 0, y: 0 }), hover = useRef<[number, number] | null>(null), space = useRef(false), drag = useRef<any>(null), dirty = useRef(true), tmp = useRef(document.createElement('canvas')), auto = useRef(true);
  const [hud, setHud] = useState(''), [zoom, setZoom] = useState(0);
  const st = useDocs((s) => s.docs[path]), paint = usePaint(), ov = useRef(overlay); ov.current = overlay; dirty.current = true;

  const fit = () => { const d = getDoc(path), el = box.current; if (!d || !el || !el.clientWidth) return; const k = usePaint.getState().tile ? 3 : 1, z = Math.max(0.25, Math.min((el.clientWidth - 48) / (d.doc.w * k), (el.clientHeight - 48) / (d.doc.h * k))); v.current.z = z >= 1 ? Math.floor(z) : z; v.current.x = (el.clientWidth - d.doc.w * v.current.z) / 2; v.current.y = (el.clientHeight - d.doc.h * v.current.z) / 2; dirty.current = true; auto.current = true; setZoom(v.current.z); };
  const zoomAt = (f: number, cx?: number, cy?: number) => { const c = v.current, el = box.current!; cx ??= el.clientWidth / 2; cy ??= el.clientHeight / 2; let z = Math.min(128, Math.max(0.125, c.z * f)); if (z > 2) z = f > 1 ? Math.ceil(z) : Math.floor(z); c.x = cx - ((cx - c.x) * z) / c.z; c.y = cy - ((cy - c.y) * z) / c.z; c.z = z; dirty.current = true; auto.current = false; setZoom(z); };
  viewApi.fit = fit; viewApi.zoom = zoomAt;
  useEffect(() => { fit(); }, [path, st?.doc.w, st?.doc.h, paint.tile]);

  const draw = () => {
    const el = box.current, c = cv.current, d = getDoc(path); if (!el || !c || !d) return;
    const dpr = devicePixelRatio || 1, W = el.clientWidth, H = el.clientHeight; if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    const g = c.getContext('2d')!, p = usePaint.getState(), { z, x, y } = v.current, { w, h } = d.doc, css = getComputedStyle(document.documentElement);
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); g.imageSmoothingEnabled = false;
    const rep = p.tile ? [-1, 0, 1] : [0];
    toCanvas({ w, h, data: composite(d.doc, d.frame) }, tmp.current);
    // transparency board: 2 squares per texture pixel when zoomed in
    const c1 = css.getPropertyValue('--chk1'), c2 = css.getPropertyValue('--chk2'), pat = document.createElement('canvas'); const s = Math.max(4, Math.min(12, z >= 8 ? z / 2 : 8)); pat.width = pat.height = Math.round(s) * 2; const pg = pat.getContext('2d')!; pg.fillStyle = c2; pg.fillRect(0, 0, 99, 99); pg.fillStyle = c1; pg.fillRect(0, 0, pat.width / 2, pat.width / 2); pg.fillRect(pat.width / 2, pat.width / 2, pat.width / 2, pat.width / 2);
    g.save(); g.translate(x, y); g.fillStyle = g.createPattern(pat, 'repeat')!; g.fillRect(rep[0] * w * z, rep[0] * h * z, rep.length * w * z, rep.length * h * z);
    if (p.onion && d.doc.animated && d.doc.times.length > 1) { g.globalAlpha = 0.28; const o = document.createElement('canvas'); toCanvas({ w, h, data: composite(d.doc, (d.frame - 1 + d.doc.times.length) % d.doc.times.length) }, o); g.drawImage(o, 0, 0, w * z, h * z); g.globalAlpha = 1; }
    for (const j of rep) for (const i of rep) { g.globalAlpha = i || j ? 0.55 : 1; g.drawImage(tmp.current, i * w * z, j * h * z, w * z, h * z); } g.globalAlpha = 1;
    if (p.grid && z >= 6) { g.beginPath(); for (let i = 0; i <= w; i++) { g.moveTo(i * z + 0.5, 0); g.lineTo(i * z + 0.5, h * z); } for (let i = 0; i <= h; i++) { g.moveTo(0, i * z + 0.5); g.lineTo(w * z, i * z + 0.5); } g.strokeStyle = 'rgba(128,128,128,.38)'; g.lineWidth = 1; g.stroke();
      if (w > 16 || h > 16) { g.beginPath(); for (let i = 0; i <= w; i += 16) { g.moveTo(i * z + 0.5, 0); g.lineTo(i * z + 0.5, h * z); } for (let i = 0; i <= h; i += 16) { g.moveTo(0, i * z + 0.5); g.lineTo(w * z, i * z + 0.5); } g.strokeStyle = 'rgba(128,128,128,.75)'; g.stroke(); } }
    ov.current?.(g, z, w, h);
    g.strokeStyle = css.getPropertyValue('--line2'); g.lineWidth = 1; g.strokeRect(-0.5, -0.5, w * z + 1, h * z + 1);
    if (p.mirrorX || p.mirrorY) { g.strokeStyle = css.getPropertyValue('--new'); g.setLineDash([5, 4]); g.beginPath(); if (p.mirrorX) { g.moveTo((w * z) / 2, -14); g.lineTo((w * z) / 2, h * z + 14); } if (p.mirrorY) { g.moveTo(-14, (h * z) / 2); g.lineTo(w * z + 14, (h * z) / 2); } g.stroke(); g.setLineDash([]); }
    if (d.sel) { const e = d.sel, on = (i: number, j: number) => i >= 0 && j >= 0 && i < w && j < h && e[j * w + i]; g.beginPath(); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (on(i, j)) { if (!on(i - 1, j)) { g.moveTo(i * z, j * z); g.lineTo(i * z, j * z + z); } if (!on(i + 1, j)) { g.moveTo(i * z + z, j * z); g.lineTo(i * z + z, j * z + z); } if (!on(i, j - 1)) { g.moveTo(i * z, j * z); g.lineTo(i * z + z, j * z); } if (!on(i, j + 1)) { g.moveTo(i * z, j * z + z); g.lineTo(i * z + z, j * z + z); } } g.lineWidth = 1.5; g.strokeStyle = '#000'; g.stroke(); g.strokeStyle = '#fff'; g.setLineDash([4, 4]); g.lineDashOffset = -(performance.now() / 60) % 8; g.stroke(); g.setLineDash([]); }
    const hv = hover.current; if (hv && !drag.current?.pan) { const n = ['pencil', 'eraser', 'shade', 'dither', 'line', 'rect', 'ellipse'].includes(p.tool) ? p.size : 1, o = Math.floor((n - 1) / 2), q = [(hv[0] - o) * z, (hv[1] - o) * z, n * z, n * z]; g.lineWidth = 1; g.strokeStyle = '#000'; g.strokeRect(q[0] - 0.5, q[1] - 0.5, q[2] + 1, q[3] + 1); g.strokeStyle = '#fff'; g.strokeRect(q[0] + 0.5, q[1] + 0.5, q[2] - 1, q[3] - 1); }
    g.restore();
  };
  useEffect(() => { let id = 0, last = 0; const loop = (t: number) => { id = requestAnimationFrame(loop); if (dirty.current || (getDoc(path)?.sel && t - last > 90)) { dirty.current = false; last = t; draw(); } }; id = requestAnimationFrame(loop); const ro = new ResizeObserver(() => { if (!v.current.z || auto.current) fit(); dirty.current = true; }); ro.observe(box.current!); return () => { cancelAnimationFrame(id); ro.disconnect(); }; }, [path]);

  useEffect(() => {
    const el = box.current!;
    const wheel = (e: WheelEvent) => { e.preventDefault(); if (e.ctrlKey || e.metaKey) { const q = loc(e); zoomAt(e.deltaY < 0 ? 1.2 : 1 / 1.2, q[0], q[1]); } else { v.current.x -= e.shiftKey ? e.deltaY : e.deltaX; if (!e.shiftKey) v.current.y -= e.deltaY; auto.current = false; dirty.current = true; } };
    const kd = (e: KeyboardEvent) => { if (e.code === 'Space' && !/INPUT|TEXTAREA|SELECT|BUTTON/.test((e.target as any).tagName)) { space.current = true; e.preventDefault(); } }, ku = (e: KeyboardEvent) => { if (e.code === 'Space') space.current = false; };
    el.addEventListener('wheel', wheel, { passive: false }); addEventListener('keydown', kd); addEventListener('keyup', ku); return () => { el.removeEventListener('wheel', wheel); removeEventListener('keydown', kd); removeEventListener('keyup', ku); };
  }, []);

  const loc = (e: { clientX: number; clientY: number }) => { const el = box.current!, r = el.getBoundingClientRect(), k = r.width / (el.offsetWidth || 1) || 1; return [(e.clientX - r.left) / k, (e.clientY - r.top) / k]; };
  const at = (e: { clientX: number; clientY: number }): [number, number] => { const { x, y, z } = v.current, q = loc(e); let a = Math.floor((q[0] - x) / z), b = Math.floor((q[1] - y) / z); const d = getDoc(path); if (usePaint.getState().tile && d) { a = ((a % d.doc.w) + d.doc.w) % d.doc.w; b = ((b % d.doc.h) + d.doc.h) % d.doc.h; } return [a, b]; };
  const pick = (d: DocState, x: number, y: number, second: boolean) => { if (x < 0 || y < 0 || x >= d.doc.w || y >= d.doc.h) return; const c = composite(d.doc, d.frame), o = (y * d.doc.w + x) * 4; if (c[o + 3]) setPaint({ [second ? 'b' : 'a']: [c[o], c[o + 1], c[o + 2], c[o + 3]] } as any); };

  const down = (e: React.PointerEvent) => {
    const d = getDoc(path); if (!d) return; box.current!.setPointerCapture(e.pointerId); (document.activeElement as any)?.blur?.();
    if (e.button === 1 || (e.button === 0 && space.current)) { e.preventDefault(); auto.current = false; const q = loc(e); drag.current = { pan: true, x: q[0] - v.current.x, y: q[1] - v.current.y }; return; }
    if (e.button !== 0 && e.button !== 2) return;
    const p = usePaint.getState(), [x, y] = at(e), erase = e.button === 2 && !e.altKey && p.tool !== 'picker' && usePrefs.getState().right === 'erase', second = e.button === 2 && !erase, col = second ? p.b : p.a, tool = erase ? 'eraser' : p.tool, { w, h } = d.doc, inside = x >= 0 && y >= 0 && x < w && y < h;
    if (e.altKey || tool === 'picker') { pick(d, x, y, second); drag.current = { pick: true, second }; return; }
    if (tool === 'select') { drag.current = { select: true, x, y, add: e.shiftKey ? d.sel : null }; if (!e.shiftKey) setSel(path, null); return; }
    if (tool === 'wand') { if (!inside) { setSel(path, null); return; } const m = region(composite(d.doc, d.frame), w, h, x, y, p.tolerance, p.contiguous); if (e.shiftKey && d.sel) d.sel.forEach((s, i) => { if (s) m[i] = 1; }); setSel(path, m); return; }
    const layer = d.doc.layers.find((l) => l.id === d.layer)!;
    if (layer.locked || !layer.visible) { toast(layer.locked ? 'This layer is locked. Unlock it to paint.' : 'This layer is hidden. Show it to paint.'); return; }
    const src = cel(d), base = d.doc;
    if (tool === 'move') { drag.current = { move: true, x, y, src, base, sel: d.sel }; return; }
    if (tool === 'fill') { if (!inside || (d.sel && !d.sel[y * w + x])) return; const m = region(src, w, h, x, y, p.tolerance, p.contiguous), px = src.slice(); for (let i = 0; i < m.length; i++) if (m[i] && (!d.sel || d.sel[i])) { const o = i * 4; px.set(p.strength >= 1 || !col[3] ? col : over([src[o], src[o + 1], src[o + 2], src[o + 3]], col, p.strength), o); } remember(col); commit(path, withCel(d, px)); return; }
    drag.current = { paint: true, x0: x, y0: y, lx: x, ly: y, src, base, px: src.slice(), done: new Set<number>(), tool, col, fn: paintFn(tool === 'shade' ? 'shade' : tool, col, p.strength, second !== p.darken) };
    if (!['eraser', 'shade'].includes(tool)) remember(col); stroke(x, y, e.shiftKey);
  };
  const stroke = (x: number, y: number, shift: boolean) => {
    const g = drag.current, d = getDoc(path), p = usePaint.getState(); if (!d) return; const { w, h } = d.doc; let px: Px;
    if (['line', 'rect', 'ellipse', 'gradient'].includes(g.tool)) {
      if (shift) { const dx = x - g.x0, dy = y - g.y0; if (g.tool === 'line') { if (Math.abs(dx) > 2 * Math.abs(dy)) y = g.y0; else if (Math.abs(dy) > 2 * Math.abs(dx)) x = g.x0; else { const m = Math.max(Math.abs(dx), Math.abs(dy)); x = g.x0 + Math.sign(dx) * m; y = g.y0 + Math.sign(dy) * m; } } else { const m = Math.max(Math.abs(dx), Math.abs(dy)); x = g.x0 + (Math.sign(dx) || 1) * m; y = g.y0 + (Math.sign(dy) || 1) * m; } }
      px = g.src.slice();
      if (g.tool === 'gradient') { const dx = x - g.x0, dy = y - g.y0, L = dx * dx + dy * dy || 1, a = p.a, b = p.b; const all: [number, number][] = rectPts(0, 0, w - 1, h - 1, true); plot(px, g.src, w, h, all, d.sel, (c, i, j) => { const t = Math.max(0, Math.min(1, ((i - g.x0) * dx + (j - g.y0) * dy) / L)); return over(c, a.map((n, k) => n + (b[k] - n) * t) as RGBA, p.strength); }); }
      else { const o = g.tool === 'line' ? [...linePts(g.x0, g.y0, x, y)] : g.tool === 'rect' ? rectPts(g.x0, g.y0, x, y, p.filled) : ellipsePts(g.x0, g.y0, x, y, p.filled); const pts = p.size > 1 && !(p.filled && g.tool !== 'line') ? o.flatMap(([a, b]) => brushPts(a, b, p.size, p.round)) : o; plot(px, g.src, w, h, pts, d.sel, g.fn, p.mirrorX, p.mirrorY); }
      setHud(g.tool === 'gradient' ? '' : `${Math.abs(x - g.x0) + 1} × ${Math.abs(y - g.y0) + 1}`);
    } else { px = g.px; const wrap = p.tile && (Math.abs(x - g.lx) > w / 2 || Math.abs(y - g.ly) > h / 2); for (const [a, b] of wrap ? [[x, y]] : linePts(g.lx, g.ly, x, y)) plot(px, g.src, w, h, brushPts(a, b, p.size, p.round), d.sel, g.fn, p.mirrorX, p.mirrorY); g.lx = x; g.ly = y; px = px.slice(); }
    g.out = px; setLive(path, withCel(d, px, g.base));
  };
  const move = (e: React.PointerEvent) => {
    const g = drag.current, d = getDoc(path); if (!d) return; const [x, y] = at(e); hover.current = [x, y]; dirty.current = true;
    if (!g) { setHud(x >= 0 && y >= 0 && x < d.doc.w && y < d.doc.h ? `${x}, ${y}` : ''); return; }
    if (g.pan) { const q = loc(e); v.current.x = q[0] - g.x; v.current.y = q[1] - g.y; return; }
    if (g.pick) pick(d, x, y, g.second);
    if (g.select) { const { w, h } = d.doc, m = g.add ? g.add.slice() : new Uint8Array(w * h); for (const [a, b] of rectPts(g.x, g.y, x, y, true)) if (a >= 0 && b >= 0 && a < w && b < h) m[b * w + a] = 1; setSel(path, m); setHud(`${Math.abs(x - g.x) + 1} × ${Math.abs(y - g.y) + 1}`); }
    if (g.move && (x !== g.lx || y !== g.ly)) { g.lx = x; g.ly = y; const r = moved(g.src, d.doc.w, d.doc.h, x - g.x, y - g.y, g.sel); g.out = r.px; g.nsel = r.sel; setLive(path, withCel(d, r.px, g.base)); setSel(path, r.sel); setHud(`${x - g.x}, ${y - g.y}`); }
    if (g.paint && (x !== g.mx || y !== g.my)) { g.mx = x; g.my = y; stroke(x, y, e.shiftKey); }
  };
  const up = () => { const g = drag.current, d = getDoc(path); drag.current = null; dirty.current = true; if (!g || !d || !g.out) return; const doc: Doc = withCel(d, g.out, g.base); commit(path, doc, g.base); };
  const cur = paint.tool === 'move' ? 'move' : 'crosshair';
  return <div className="stage" ref={box} style={{ cursor: cur }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => { hover.current = null; dirty.current = true; setHud(''); }} onContextMenu={(e) => e.preventDefault()} onMouseDown={(e) => e.button === 1 && e.preventDefault()}>
    <canvas ref={cv} aria-label="Texture canvas" /><div className="hud"><IB sm icon={ZoomOut} title="Zoom out (-)" onPointerDown={(e: any) => e.stopPropagation()} onClick={() => zoomAt(1 / 1.4)} /><span style={{ minWidth: 42, textAlign: 'center' }}>{Math.round(zoom * 100)}%</span><IB sm icon={ZoomIn} title="Zoom in (+)" onPointerDown={(e: any) => e.stopPropagation()} onClick={() => zoomAt(1.4)} /><IB sm icon={Maximize} title="Fit to window (0)" onPointerDown={(e: any) => e.stopPropagation()} onClick={fit} /><i className="vr" />{([[Grid3x3, 'Pixel grid', 'grid'], [Repeat, 'Show as repeating tiles', 'tile'], [FlipHorizontal2, 'Mirror painting left and right', 'mirrorX'], [FlipVertical2, 'Mirror painting top and bottom', 'mirrorY']] as const).map(([I, t, k]) => <IB key={k} sm icon={I} title={t} on={paint[k]} onPointerDown={(e: any) => e.stopPropagation()} onClick={() => setPaint({ [k]: !paint[k] })} />)}<i className="vr" /><span>{st?.doc.w} × {st?.doc.h}</span>{hud && <span style={{ color: 'var(--text)' }}>{hud}</span>}</div></div>;
}
