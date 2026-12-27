// Exact PNG reading and writing. The browser canvas premultiplies alpha, which quietly changes
// colours of see-through pixels, so textures go through this codec instead.
import { unzlibSync, zlibSync } from 'fflate';

export interface Bitmap { w: number; h: number; data: Uint8ClampedArray }
export const blank = (w: number, h: number): Bitmap => ({ w, h, data: new Uint8ClampedArray(w * h * 4) });

const T = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b: Uint8Array) => { let c = 0xffffffff; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

export function encodePng({ w, h, data }: Bitmap): Uint8Array {
  const raw = new Uint8Array((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) raw.set(data.subarray(y * w * 4, (y + 1) * w * 4), y * (w * 4 + 1) + 1);
  const chunk = (type: string, body: Uint8Array) => {
    const o = new Uint8Array(12 + body.length), v = new DataView(o.buffer);
    v.setUint32(0, body.length); for (let i = 0; i < 4; i++) o[4 + i] = type.charCodeAt(i);
    o.set(body, 8); v.setUint32(8 + body.length, crc(o.subarray(4, 8 + body.length))); return o;
  };
  const head = new Uint8Array(13), hv = new DataView(head.buffer);
  hv.setUint32(0, w); hv.setUint32(4, h); head[8] = 8; head[9] = 6;
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlibSync(raw, { level: 8 })), chunk('IEND', new Uint8Array())];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let p = 0; for (const x of parts) { out.set(x, p); p += x.length; }
  return out;
}

function decodeExact(b: Uint8Array): Bitmap | null {
  if (b[0] !== 137 || b[1] !== 80) return null;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let p = 8, w = 0, h = 0, depth = 0, ct = 0, lace = 0; let pal: Uint8Array | null = null, trns: Uint8Array | null = null; const idat: Uint8Array[] = [];
  while (p + 8 <= b.length) {
    const len = v.getUint32(p), type = String.fromCharCode(...b.subarray(p + 4, p + 8)), d = b.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = v.getUint32(p + 8); h = v.getUint32(p + 12); depth = d[8]; ct = d[9]; lace = d[12]; }
    else if (type === 'PLTE') pal = d; else if (type === 'tRNS') trns = d; else if (type === 'IDAT') idat.push(d); else if (type === 'IEND') break;
    p += 12 + len;
  }
  if (lace || !w || !h) return null;
  const all = new Uint8Array(idat.reduce((n, x) => n + x.length, 0)); let q = 0; for (const x of idat) { all.set(x, q); q += x.length; }
  const raw = unzlibSync(all), ch = [1, 0, 3, 1, 2, 0, 4][ct], bpp = Math.max(1, (ch * depth) >> 3), row = Math.ceil((w * ch * depth) / 8);
  const px = new Uint8Array(row * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)], o = y * row;
    for (let x = 0; x < row; x++) {
      const a = x >= bpp ? px[o + x - bpp] : 0, u = y ? px[o + x - row] : 0, c = x >= bpp && y ? px[o + x - row - bpp] : 0;
      let add = 0;
      if (f === 1) add = a; else if (f === 2) add = u; else if (f === 3) add = (a + u) >> 1;
      else if (f === 4) { const t = a + u - c, pa = Math.abs(t - a), pb = Math.abs(t - u), pc = Math.abs(t - c); add = pa <= pb && pa <= pc ? a : pb <= pc ? u : c; }
      px[o + x] = raw[y * (row + 1) + 1 + x] + add;
    }
  }
  const out = new Uint8ClampedArray(w * h * 4), max = (1 << Math.min(depth, 8)) - 1;
  const at = (y: number, i: number) => depth === 8 ? px[y * row + i] : depth === 16 ? px[y * row + i * 2] : (px[y * row + ((i * depth) >> 3)] >> (8 - depth - ((i * depth) & 7))) & max;
  const t16 = (i: number) => trns ? (trns[i * 2] << 8 | trns[i * 2 + 1]) >> (depth === 16 ? 8 : 0) : -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4;
    if (ct === 3) { const i = at(y, x); out[o] = pal![i * 3]; out[o + 1] = pal![i * 3 + 1]; out[o + 2] = pal![i * 3 + 2]; out[o + 3] = trns && i < trns.length ? trns[i] : 255; }
    else if (ct === 0 || ct === 4) { const g = at(y, x * ch), s = depth < 8 ? (g * 255) / max : g; out[o] = out[o + 1] = out[o + 2] = s; out[o + 3] = ct === 4 ? at(y, x * 2 + 1) : g === t16(0) ? 0 : 255; }
    else { for (let k = 0; k < 3; k++) out[o + k] = at(y, x * ch + k); out[o + 3] = ct === 6 ? at(y, x * 4 + 3) : trns && out[o] === t16(0) && out[o + 1] === t16(1) && out[o + 2] === t16(2) ? 0 : 255; }
  }
  return { w, h, data: out };
}

export async function decodeImage(src: Uint8Array | Blob): Promise<Bitmap> {
  const bytes = src instanceof Blob ? new Uint8Array(await src.arrayBuffer()) : src;
  try { const r = decodeExact(bytes); if (r) return r; } catch { /* fall through to the browser decoder */ }
  let bmp: ImageBitmap;
  try { bmp = await createImageBitmap(new Blob([bytes as any])); } catch { throw new Error('This image could not be read. Use PNG, JPG, WebP, GIF or BMP.'); }
  const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d')!; g.drawImage(bmp, 0, 0);
  return { w: bmp.width, h: bmp.height, data: g.getImageData(0, 0, bmp.width, bmp.height).data };
}

export function toCanvas(b: Bitmap, into?: HTMLCanvasElement): HTMLCanvasElement {
  const c = into || document.createElement('canvas');
  if (c.width !== b.w || c.height !== b.h) { c.width = b.w; c.height = b.h; }
  c.getContext('2d')!.putImageData(new ImageData(b.data as any, b.w, b.h), 0, 0);
  return c;
}
export function crop(b: Bitmap, x: number, y: number, w: number, h: number): Bitmap {
  const o = blank(w, h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const sx = x + i, sy = y + j; if (sx < 0 || sy < 0 || sx >= b.w || sy >= b.h) continue;
    const s = (sy * b.w + sx) * 4, d = (j * w + i) * 4; for (let k = 0; k < 4; k++) o.data[d + k] = b.data[s + k];
  }
  return o;
}
export function scaleNearest(b: Bitmap, w: number, h: number): Bitmap {
  const o = blank(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = (Math.floor(((y + 0.5) * b.h) / h) * b.w + Math.floor(((x + 0.5) * b.w) / w)) * 4, d = (y * w + x) * 4;
    for (let k = 0; k < 4; k++) o.data[d + k] = b.data[s + k];
  }
  return o;
}
