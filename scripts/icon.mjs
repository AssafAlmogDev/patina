// Draws the Patina icon (8 × 8 pixels, scaled up) as PNG and ICO.
import zlib from 'node:zlib';
const ART = ['.cccccc.', 'cccccctc', 'cctttccc', 'ccttcccc', 'cccccccc', 'ccccctcc', 'ccctcccc', '.cccccc.'], COLORS = { c: [234, 144, 104, 255], t: [95, 194, 169, 255], '.': [0, 0, 0, 0] };
const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length); b.write(type, 4, 'latin1'); data.copy(b, 8); b.writeUInt32BE(zlib.crc32(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
export function png(n) {
  const raw = Buffer.alloc((n * 4 + 1) * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) raw.set(COLORS[ART[Math.floor((y * 8) / n)][Math.floor((x * 8) / n)]], y * (n * 4 + 1) + 1 + x * 4);
  const h = Buffer.alloc(13); h.writeUInt32BE(n); h.writeUInt32BE(n, 4); h.set([8, 6], 8);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', h), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
export function ico(sizes = [16, 24, 32, 48, 64, 128, 256]) {
  const l = sizes.map(png), head = Buffer.alloc(6 + 16 * l.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(l.length, 4); let at = head.length;
  l.forEach((p, i) => { const o = 6 + i * 16; head[o] = head[o + 1] = sizes[i] % 256; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(p.length, o + 8); head.writeUInt32LE(at, o + 12); at += p.length; });
  return Buffer.concat([head, ...l]);
}
