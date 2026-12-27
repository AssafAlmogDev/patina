// Minimal random-access ZIP reader plus a streaming-friendly ZIP writer.
// Reading straight from the jar avoids unpacking 12,000 small files to disk.
import fs from 'node:fs';
import zlib from 'node:zlib';

const MAX_ENTRY = 512 * 1024 * 1024;

function parseDirectory(readAt, size) {
  const tailLen = Math.min(size, 65557);
  const tail = readAt(size - tailLen, tailLen);
  let e = -1;
  for (let i = tail.length - 22; i >= 0; i--) if (tail.readUInt32LE(i) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('This file is not a valid ZIP archive.');
  const count = tail.readUInt16LE(e + 10);
  const cdSize = tail.readUInt32LE(e + 12);
  const cdOff = tail.readUInt32LE(e + 16);
  if (cdOff + cdSize > size) throw new Error('This ZIP archive is damaged.');
  const cd = readAt(cdOff, cdSize);
  const entries = new Map();
  let p = 0;
  for (let i = 0; i < count && p + 46 <= cd.length; i++) {
    if (cd.readUInt32LE(p) !== 0x02014b50) break;
    const method = cd.readUInt16LE(p + 10);
    const csize = cd.readUInt32LE(p + 20);
    const usize = cd.readUInt32LE(p + 24);
    const nl = cd.readUInt16LE(p + 28), xl = cd.readUInt16LE(p + 30), cl = cd.readUInt16LE(p + 32);
    const off = cd.readUInt32LE(p + 42);
    const name = cd.toString('utf8', p + 46, p + 46 + nl).replace(/\\/g, '/');
    if (!name.endsWith('/')) entries.set(name, { name, method, csize, size: usize, off });
    p += 46 + nl + xl + cl;
  }
  return entries;
}

export class ZipReader {
  static fromFile(file) {
    const fd = fs.openSync(file, 'r');
    const size = fs.fstatSync(fd).size;
    const readAt = (pos, len) => { const b = Buffer.alloc(len); fs.readSync(fd, b, 0, len, pos); return b; };
    return new ZipReader(readAt, size, () => fs.closeSync(fd));
  }
  static fromBuffer(buf) {
    return new ZipReader((pos, len) => buf.subarray(pos, pos + len), buf.length, () => {});
  }
  constructor(readAt, size, close) {
    this.readAt = readAt;
    this.close = close;
    this.entries = parseDirectory(readAt, size);
  }
  has(name) { return this.entries.has(name); }
  /** Raw compressed bytes; lets the exporter copy entries without recompressing. */
  raw(name) {
    const e = this.entries.get(name);
    if (!e) return null;
    const h = this.readAt(e.off, 30);
    const start = e.off + 30 + h.readUInt16LE(26) + h.readUInt16LE(28);
    return { method: e.method, size: e.size, data: this.readAt(start, e.csize) };
  }
  read(name) {
    const r = this.raw(name);
    if (!r) return null;
    if (r.size > MAX_ENTRY) throw new Error(`${name} is too large to read.`);
    if (r.method === 0) return Buffer.from(r.data);
    if (r.method === 8) return zlib.inflateRawSync(r.data, { maxOutputLength: MAX_ENTRY });
    throw new Error(`${name} uses an unsupported compression method.`);
  }
}

const STORE_EXT = /\.(ogg|png|zip|jar|mp3)$/i;

/** Writes a ZIP to a stream, one entry at a time. */
export class ZipWriter {
  constructor(stream) { this.s = stream; this.off = 0; this.dir = []; this.bytes = 0; }
  async write(buf) {
    this.off += buf.length;
    if (!this.s.write(buf)) await new Promise((ok, bad) => {
      const done = () => { this.s.off('drain', done); this.s.off('close', fail); ok(); };
      const fail = () => { this.s.off('drain', done); bad(new Error('Export was cancelled.')); };
      this.s.once('drain', done); this.s.once('close', fail);
    });
  }
  async add(name, data) {
    const crc = zlib.crc32(data);
    let method = 0, body = data;
    if (!STORE_EXT.test(name) && data.length > 60) {
      const d = zlib.deflateRawSync(data, { level: 7 });
      if (d.length < data.length) { method = 8; body = d; }
    }
    const n = Buffer.from(name, 'utf8');
    const d = new Date();
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x800, 6); h.writeUInt16LE(method, 8);
    h.writeUInt16LE(time, 10); h.writeUInt16LE(date, 12); h.writeUInt32LE(crc, 14);
    h.writeUInt32LE(body.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    this.dir.push({ n, method, time, date, crc, c: body.length, u: data.length, off: this.off });
    await this.write(h); await this.write(n); await this.write(body);
  }
  async finish() {
    if (this.dir.length > 65535) throw new Error('Too many files for one ZIP (limit is 65,535).');
    const start = this.off;
    for (const e of this.dir) {
      const c = Buffer.alloc(46);
      c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x800, 8);
      c.writeUInt16LE(e.method, 10); c.writeUInt16LE(e.time, 12); c.writeUInt16LE(e.date, 14); c.writeUInt32LE(e.crc, 16);
      c.writeUInt32LE(e.c, 20); c.writeUInt32LE(e.u, 24); c.writeUInt16LE(e.n.length, 28); c.writeUInt32LE(e.off, 42);
      await this.write(Buffer.concat([c, e.n]));
    }
    const size = this.off - start;
    const z = Buffer.alloc(22);
    z.writeUInt32LE(0x06054b50, 0); z.writeUInt16LE(this.dir.length, 8); z.writeUInt16LE(this.dir.length, 10);
    z.writeUInt32LE(size, 12); z.writeUInt32LE(start, 16);
    await this.write(z);
  }
}
