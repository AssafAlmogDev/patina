// Loads Minecraft font definitions and draws text with them, following the game's own rules:
// the first provider that has a character wins, and bitmap widths come from the last used column.
import opentype from 'opentype.js';
import { exists, readBytes, readJson, useStore, apply, filesIn, type Op } from '../core/store';
import { texCanvas } from '../core/three';
import { fullId, idToPath } from '../../shared/pack.js';
import { parseCodes } from '../ui/mctext';

export interface Src { prov: any; font: string; ours: boolean; key: string }
export interface Glyph { ch: string; src: Src; adv: number; cell?: { path: string; x: number; y: number; w: number; h: number; ink: number }; path?: Path2D }
export const fontPath = (id: string) => idToPath(id, 'font', '.json'), fontId = (p: string) => p.replace(/^assets\/([^/]+)\/font\/(.+)\.json$/, '$1:$2');
export const sheetPath = (file: string) => idToPath(file, 'textures', '');
export const fontList = () => filesIn('fonts').filter((f) => /^assets\/[^/]+\/font\/(?!include\/).+\.json$/.test(f)).map(fontId);
const LEGACY = 'ÀÁÂÈÊËÍÓÔÕÚßãõğİıŒœŞşŴŵžȇ\0\0\0\0\0\0\0 !"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~\0ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜø£Ø×ƒáíóúñÑªº¿®¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αβΓπΣσμτΦΘΩδ∞∅∈∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■\0';

/** Our own part of a font file; the game stacks it on top of the original. */
export const ownFont = async (id: string): Promise<any | null> => useStore.getState().overlay.has(fontPath(id)) ? readJson(fontPath(id)) : null;
export async function loadSources(id: string, seen = new Set<string>()): Promise<Src[]> {
  if (!useStore.getState().caps.fontProviders) { const l = [...LEGACY]; return [{ font: 'minecraft:default', ours: false, key: 'ascii', prov: { type: 'bitmap', file: 'minecraft:font/ascii.png', ascent: 7, height: 8, chars: Array.from({ length: 16 }, (_, i) => l.slice(i * 16, i * 16 + 16).join('')) } }]; }
  id = fullId(id); if (seen.has(id)) return []; seen.add(id);
  const own = await ownFont(id), van = await readJson(fontPath(id), 'vanilla'), out: Src[] = [], list: [any, boolean, number][] = [...(own?.providers || []).map((p: any, i: number) => [p, true, i]), ...(van?.providers || []).map((p: any, i: number) => [p, false, i])];
  for (const [p, ours, i] of list) { if (p.filter?.uniform === true || p.filter?.jp === true) continue; if (p.type?.replace('minecraft:', '') === 'reference') out.push(...await loadSources(p.id, seen)); else out.push({ prov: { ...p, type: String(p.type).replace('minecraft:', '') }, font: id, ours, key: `${id}|${ours ? 'o' : 'v'}|${i}` }); }
  return out;
}
const ttf = new Map<string, Promise<any>>();
const parseTtf = (path: string) => { const k = path + useStore.getState().overlay.get(path)?.t; let p = ttf.get(k); if (!p) ttf.set(k, (p = readBytes(path).then((b) => b && opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)))); return p; };
export async function sourceGlyphs(s: Src): Promise<Glyph[]> {
  const p = s.prov, out: Glyph[] = [];
  if (p.type === 'space') for (const [ch, adv] of Object.entries<number>(p.advances || {})) out.push({ ch, src: s, adv });
  else if (p.type === 'bitmap') {
    const path = sheetPath(p.file), c = await texCanvas(path); if (!c) return []; const rows = p.chars.map((r: string) => [...r]), w = Math.floor(c.width / rows[0].length), h = Math.floor(c.height / rows.length), px = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height).data, H = p.height ?? 8, k = H / h;
    rows.forEach((r: string[], y: number) => r.forEach((ch, x) => { if (ch === '\0') return; let ink = 0; for (let i = w - 1; i >= 0 && !ink; i--) for (let j = 0; j < h; j++) if (px[((y * h + j) * c.width + x * w + i) * 4 + 3]) { ink = i + 1; break; } out.push({ ch, src: s, adv: !useStore.getState().caps.fontProviders && ch === ' ' ? 4 : Math.floor(0.5 + ink * k) + 1, cell: { path, x: x * w, y: y * h, w, h, ink } }); }));
  } else if (p.type === 'ttf') {
    const f = await parseTtf(idToPath(p.file, 'font', '')); if (!f) return []; const size = p.size ?? 11, skip = new Set([...[p.skip || ''].flat().join('')]), [sx, sy] = p.shift || [0, 0];
    for (let i = 0; i < f.glyphs.length; i++) { const g = f.glyphs.get(i); for (const u of g.unicodes || []) { const ch = String.fromCodePoint(u); if (skip.has(ch)) continue; out.push({ ch, src: s, adv: (g.advanceWidth / f.unitsPerEm) * size, get path() { const q = new Path2D(g.getPath(sx, 7 + sy, size).toPathData(3)); Object.defineProperty(this, 'path', { value: q }); return q; } } as Glyph); } }
  }
  return out;
}
export async function loadFont(id: string) { const sources = await loadSources(id), lists = await Promise.all(sources.map((s) => sourceGlyphs(s).catch(() => []))), map = new Map<string, Glyph>(); for (const l of lists) for (const g of l) if (!map.has(g.ch)) map.set(g.ch, g); return { sources, lists, map }; }
export type Font = Awaited<ReturnType<typeof loadFont>>;

export async function drawText(cv: HTMLCanvasElement, f: Font, text: string, scale: number, shadow: boolean) {
  const lines = text.split('\n').map(parseCodes), g = cv.getContext('2d')!, meas = (c: string) => f.map.get(c)?.adv ?? 6; let W = 1; for (const l of lines) W = Math.max(W, l.reduce((a, r) => a + [...r.text].reduce((q, c) => q + meas(c) + (r.bold ? 1 : 0), 0), 0));
  const tall = Math.max(10, ...[...text].map((c) => { const q = f.map.get(c)?.src.prov; return q?.type === 'bitmap' ? (q.height ?? 8) + 2 : 10; })), up = Math.max(0, ...[...text].map((c) => { const q = f.map.get(c)?.src.prov; return q?.type === 'bitmap' ? q.ascent - 7 : 0; }));
  cv.width = Math.ceil((W + 4) * scale); cv.height = Math.ceil((lines.length * tall + up + 4) * scale); g.imageSmoothingEnabled = false; const sheets = new Map<string, HTMLCanvasElement | null>(); for (const c of new Set(text)) { const q = f.map.get(c)?.cell?.path; if (q && !sheets.has(q)) sheets.set(q, await texCanvas(q)); }
  const tmp = document.createElement('canvas'), tg = tmp.getContext('2d', { willReadFrequently: true })!;
  lines.forEach((l, li) => { let x = 2; const y = 2 + up + li * tall; for (const r of l) for (let ch of r.text) {
    if (r.magic) { const w = meas(ch), same = [...f.map.values()].filter((q) => q.adv === w && q.cell && q.src === f.map.get(ch)?.src); if (same.length) ch = same[(x * 7 + li) % same.length].ch; }
    const q = f.map.get(ch), col = r.color || '#ffffff', adv = q?.adv ?? 6, one = (dx: number, dy: number, c: string) => { g.save(); g.scale(scale, scale); g.translate(x + dx, y + dy); if (r.italic) g.transform(1, 0, -0.25, 1, 1.5, 0);
      if (q?.cell) { const { w, h } = q.cell, H = q.src.prov.height ?? 8, k = H / h; tmp.width = w; tmp.height = h; tg.drawImage(sheets.get(q.cell.path)!, q.cell.x, q.cell.y, w, h, 0, 0, w, h); if (c !== '#ffffff') { const d = tg.getImageData(0, 0, w, h), n = parseInt(c.slice(1), 16), m = [n >> 16, (n >> 8) & 255, n & 255]; for (let i = 0; i < d.data.length; i += 4) for (let b = 0; b < 3; b++) d.data[i + b] = (d.data[i + b] * m[b]) / 255; tg.putImageData(d, 0, 0); } g.drawImage(tmp, 0, 7 - q.src.prov.ascent, w * k, H); } else if (q?.path) { g.fillStyle = c; g.fill(q.path); } else if (!q && ch.trim()) { g.fillStyle = c; g.font = '8px sans-serif'; g.fillText(ch, 0, 7); } g.restore(); };
    const dark = '#' + [1, 3, 5].map((i) => Math.floor(parseInt(col.slice(i, i + 2), 16) / 4).toString(16).padStart(2, '0')).join(''); if (shadow) { one(1, 1, dark); if (r.bold) one(2, 1, dark); } one(0, 0, col); if (r.bold) one(1, 0, col); const full = adv + (r.bold ? 1 : 0); g.fillStyle = col; if (r.under) g.fillRect((x - 1) * scale, (y + 8) * scale, (full + 1) * scale, scale); if (r.strike) g.fillRect((x - 1) * scale, (y + 3.5) * scale, (full + 1) * scale, scale); x += full; } });
}

// ---- Changes ----
const write = (id: string, j: any): Op => j.providers.length || !useStore.getState().vanilla.has(fontPath(id)) ? { op: 'put', path: fontPath(id), json: j } : { op: 'delete', path: fontPath(id) };
export async function addProvider(id: string, p: any, more: Op[] = []) { const j = await ownFont(id) || { providers: [] }; await apply([...more, write(id, { ...j, providers: [p, ...j.providers] })]); }
/** Changes a source. Originals are kept: the changed copy is placed on top, which the game prefers. */
export async function changeProvider(s: Src, p: any | null) { const j = await ownFont(s.font) || { providers: [] }, l = [...j.providers]; if (s.ours) { const i = +s.key.split('|')[2]; p ? l.splice(i, 1, p) : l.splice(i, 1); } else if (p) l.unshift(p); await apply([write(s.font, { ...j, providers: l })]); }
export async function setAdvance(id: string, ch: string, adv: number | null) { const j = await ownFont(id) || { providers: [] }, l = [...j.providers], i = l.findIndex((p: any) => /space$/.test(p.type)), a = { ...(i >= 0 ? l[i].advances : {}) }; if (adv === null) delete a[ch]; else a[ch] = adv; const n = { type: 'space', advances: a }; if (i >= 0) Object.keys(a).length ? l.splice(i, 1, n) : l.splice(i, 1); else l.unshift(n); await apply([write(id, { ...j, providers: l })]); }
export function nextChar(f: Font) { for (let c = 0xe000; c < 0xf8ff; c++) if (!f.map.has(String.fromCharCode(c))) return String.fromCharCode(c); return '\uf8ff'; }
export { exists };
