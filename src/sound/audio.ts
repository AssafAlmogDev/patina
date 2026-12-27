// Audio clips are plain sample arrays that are never changed in place, so undo stays simple.
import { createOggEncoder } from 'wasm-media-encoders';
export interface Clip { rate: number; ch: Float32Array[] }
export const RATE = 44100;
export const len = (c: Clip) => c.ch[0].length;
export const secs = (c: Clip) => len(c) / c.rate;
let ctx: AudioContext | null = null; export const audio = () => { ctx ||= new AudioContext(); if (ctx.state === 'suspended') ctx.resume(); return ctx; };
export async function decode(b: ArrayBuffer | Uint8Array): Promise<Clip> {
  const buf = b instanceof Uint8Array ? b.slice().buffer : b; let a: AudioBuffer;
  try { a = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(buf as ArrayBuffer); } catch { throw new Error('This audio could not be read. Try OGG, WAV, MP3, FLAC or M4A.'); }
  return { rate: RATE, ch: Array.from({ length: Math.min(2, a.numberOfChannels) }, (_, i) => a.getChannelData(i).slice()) };
}
export function toBuffer(c: Clip): AudioBuffer { const b = new AudioBuffer({ length: Math.max(1, len(c)), numberOfChannels: c.ch.length, sampleRate: c.rate }); c.ch.forEach((x, i) => b.copyToChannel(x as any, i)); return b; }
export async function encodeOgg(c: Clip): Promise<Uint8Array> {
  const e = await createOggEncoder(); e.configure({ sampleRate: c.rate, channels: c.ch.length as 1 | 2, vbrQuality: 5 }); const out: Uint8Array[] = [], n = len(c), S = 65536;
  for (let i = 0; i < n; i += S) { const r = e.encode(c.ch.map((x) => x.subarray(i, i + S)) as any); if (r.length) out.push(r.slice()); } out.push(e.finalize().slice());
  const all = new Uint8Array(out.reduce((a, x) => a + x.length, 0)); let p = 0; for (const x of out) { all.set(x, p); p += x.length; } return all;
}
export interface Playing { stop: () => void; time: () => number }
export function play(c: Clip, o: { from?: number; to?: number; volume?: number; rate?: number; loop?: boolean; onEnd?: () => void } = {}): Playing {
  const a = audio(), s = a.createBufferSource(), g = a.createGain(); s.buffer = toBuffer(c); g.gain.value = o.volume ?? 1; s.playbackRate.value = o.rate ?? 1; s.connect(g).connect(a.destination); const from = o.from || 0, to = o.to ?? secs(c), t0 = a.currentTime; if (o.loop) { s.loop = true; s.loopStart = from; s.loopEnd = to; s.start(0, from); } else s.start(0, from, Math.max(0.005, to - from)); let on = true; s.onended = () => { if (on) { on = false; o.onEnd?.(); } };
  return { stop: () => { on = false; try { s.stop(); } catch { /* already ended */ } }, time: () => { const t = (a.currentTime - t0) * (o.rate ?? 1); return o.loop ? from + (t % Math.max(0.001, to - from)) : Math.min(to, from + t); } };
}
// ---- Editing ----
const map = (c: Clip, f: (x: Float32Array, i: number) => Float32Array): Clip => ({ rate: c.rate, ch: c.ch.map(f) });
export const slice = (c: Clip, a: number, b: number) => map(c, (x) => x.slice(a, b));
export const channels = (c: Clip, n: number): Clip => n === c.ch.length ? c : n === 1 ? { rate: c.rate, ch: [c.ch[0].map((v, i) => (v + c.ch[1][i]) / 2)] } : { rate: c.rate, ch: [c.ch[0], c.ch[0]] };
export function join(...cs: Clip[]): Clip { const n = Math.max(...cs.map((c) => c.ch.length)), q = cs.map((c) => channels(c, n)), L = q.reduce((a, c) => a + len(c), 0); return { rate: RATE, ch: Array.from({ length: n }, (_, k) => { const o = new Float32Array(L); let p = 0; for (const c of q) { o.set(c.ch[k], p); p += len(c); } return o; }) }; }
export const replace = (c: Clip, a: number, b: number, m: Clip) => join(slice(c, 0, a), m, slice(c, b, len(c)));
export const region = (c: Clip, a: number, b: number, f: (v: number, t: number, i: number, x: Float32Array) => number) => map(c, (x) => { const o = x.slice(); for (let i = a; i < b; i++) o[i] = f(x[i], (i - a) / Math.max(1, b - a - 1), i, x); return o; });
export const silence = (s: number, n = 1): Clip => ({ rate: RATE, ch: Array.from({ length: n }, () => new Float32Array(Math.round(s * RATE))) });
export function mix(c: Clip, m: Clip, at: number, vol = 1): Clip { const n = Math.max(c.ch.length, m.ch.length), a = channels(c, n), b = channels(m, n), L = Math.max(len(a), at + len(b)); return { rate: RATE, ch: a.ch.map((x, k) => { const o = new Float32Array(L); o.set(x); b.ch[k].forEach((v, i) => { o[at + i] = Math.max(-1, Math.min(1, o[at + i] + v * vol)); }); return o; }) }; }
export function peak(c: Clip, a = 0, b = len(c)) { let p = 0; for (const x of c.ch) for (let i = a; i < b; i++) p = Math.max(p, Math.abs(x[i])); return p; }
export function autoTrim(c: Clip): Clip { const t = Math.max(0.004, peak(c) * 0.02); let a = 0, b = len(c); while (a < b && c.ch.every((x) => Math.abs(x[a]) < t)) a++; while (b > a && c.ch.every((x) => Math.abs(x[b - 1]) < t)) b--; return b > a ? slice(c, Math.max(0, a - 220), Math.min(len(c), b + 1800)) : c; }
export function speed(c: Clip, k: number): Clip { const n = Math.max(1, Math.round(len(c) / k)); return map(c, (x) => { const o = new Float32Array(n); for (let i = 0; i < n; i++) { const p = i * k, j = Math.floor(p), f = p - j; o[i] = (x[j] || 0) * (1 - f) + (x[j + 1] || 0) * f; } return o; }); }
/** Changes length without changing pitch: overlaps small grains, aligning each to the best match. */
export function stretch(c: Clip, k: number): Clip {
  const W = 1764, H = W >> 1, R = 400, n = len(c), out = Math.max(1, Math.round(n * k)), ref = c.ch[0], os = c.ch.map(() => new Float32Array(out + W * 2)), win = Float32Array.from({ length: W }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / W)); let prev = 0;
  for (let o = 0; o < out; o += H) { const want = Math.round(o / k); let best = want; if (o) { let bs = -Infinity; for (let d = -R; d <= R; d += 8) { const p = want + d; if (p < 0) continue; let s = 0; for (let i = 0; i < H; i += 8) s += (ref[p + i] || 0) * (ref[prev + H + i] || 0); if (s > bs) { bs = s; best = p; } } } c.ch.forEach((x, q) => { for (let i = 0; i < W; i++) os[q][o + i] += (x[best + i] || 0) * (o === 0 && i < H ? 1 : win[i]); }); prev = best; }
  return { rate: c.rate, ch: os.map((x) => x.slice(0, out)) };
}
export const pitch = (c: Clip, semis: number) => { const k = 2 ** (semis / 12); return speed(stretch(c, k), k); };
async function render(c: Clip, tail: number, f: (x: OfflineAudioContext, s: AudioNode, out: AudioNode) => void): Promise<Clip> { const o = new OfflineAudioContext(c.ch.length, Math.max(1, len(c) + Math.round(tail * RATE)), RATE), s = o.createBufferSource(); s.buffer = toBuffer(c); f(o, s, o.destination); s.start(); const b = await o.startRendering(); const r = { rate: RATE, ch: Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i).slice()) }, p = peak(r); return p > 1 ? map(r, (x) => x.map((v) => v / p)) : r; }
export interface Fx { id: string; name: string; params: [key: string, label: string, min: number, max: number, def: number, step?: number][]; run: (c: Clip, p: any) => Clip | Promise<Clip> }
export const FX: Fx[] = [
  { id: 'pitch', name: 'Pitch', params: [['n', 'Semitones', -24, 24, 4, 0.5]], run: (c, p) => pitch(c, p.n) },
  { id: 'speed', name: 'Speed', params: [['k', 'Speed', 0.25, 4, 1.25, 0.05]], run: (c, p) => speed(c, p.k) },
  { id: 'stretch', name: 'Length', params: [['k', 'Length', 0.25, 4, 1.5, 0.05]], run: (c, p) => stretch(c, p.k) },
  { id: 'echo', name: 'Echo', params: [['t', 'Delay (s)', 0.03, 1, 0.22], ['f', 'Repeats', 0, 0.9, 0.45], ['m', 'Amount', 0, 1, 0.5]], run: (c, p) => render(c, Math.min(8, p.t * (1 + Math.log(0.01) / Math.log(Math.max(0.02, p.f)))), (x, s, o) => { const d = x.createDelay(2), f = x.createGain(), m = x.createGain(); d.delayTime.value = p.t; f.gain.value = p.f; m.gain.value = p.m; s.connect(o); s.connect(d); d.connect(f).connect(d); d.connect(m).connect(o); }) },
  { id: 'reverb', name: 'Cave reverb', params: [['s', 'Size (s)', 0.2, 6, 1.8, 0.1], ['m', 'Amount', 0, 1, 0.45]], run: (c, p) => render(c, p.s, (x, s, o) => { const v = x.createConvolver(), n = Math.round(p.s * RATE), b = x.createBuffer(2, n, RATE); for (let k = 0; k < 2; k++) { const d = b.getChannelData(k); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3; } v.buffer = b; const w = x.createGain(), y = x.createGain(); w.gain.value = p.m; y.gain.value = 1 - p.m * 0.6; s.connect(y).connect(o); s.connect(v).connect(w).connect(o); }) },
  { id: 'low', name: 'Muffle', params: [['f', 'Cutoff (Hz)', 100, 8000, 900, 10]], run: (c, p) => render(c, 0, (x, s, o) => { const f = x.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = p.f; s.connect(f).connect(o); }) },
  { id: 'high', name: 'Thin out', params: [['f', 'Cutoff (Hz)', 100, 8000, 900, 10]], run: (c, p) => render(c, 0, (x, s, o) => { const f = x.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = p.f; s.connect(f).connect(o); }) },
  { id: 'eq', name: 'Bass and treble', params: [['b', 'Bass (dB)', -20, 20, 6, 0.5], ['t', 'Treble (dB)', -20, 20, 0, 0.5]], run: (c, p) => render(c, 0, (x, s, o) => { const a = x.createBiquadFilter(), b = x.createBiquadFilter(); a.type = 'lowshelf'; a.frequency.value = 220; a.gain.value = p.b; b.type = 'highshelf'; b.frequency.value = 3500; b.gain.value = p.t; s.connect(a).connect(b).connect(o); }) },
  { id: 'dist', name: 'Distortion', params: [['k', 'Drive', 1, 50, 10, 0.5]], run: (c, p) => map(c, (x) => x.map((v) => Math.tanh(v * p.k) / Math.tanh(p.k) * 0.9)) },
  { id: 'bit', name: '8-bit', params: [['b', 'Bits', 2, 12, 5, 1], ['d', 'Roughness', 1, 32, 6, 1]], run: (c, p) => map(c, (x) => { const q = 2 ** (p.b - 1); return x.map((_, i) => Math.round(x[Math.floor(i / p.d) * p.d] * q) / q); }) },
  { id: 'robot', name: 'Robot', params: [['f', 'Tone (Hz)', 10, 400, 60, 1], ['m', 'Amount', 0, 1, 0.9]], run: (c, p) => map(c, (x) => x.map((v, i) => v * (1 - p.m) + v * Math.sin((2 * Math.PI * p.f * i) / RATE) * p.m * 1.4)) },
  { id: 'trem', name: 'Wobble', params: [['f', 'Rate (Hz)', 0.5, 30, 7, 0.5], ['m', 'Depth', 0, 1, 0.6]], run: (c, p) => map(c, (x) => x.map((v, i) => v * (1 - p.m * (0.5 - 0.5 * Math.cos((2 * Math.PI * p.f * i) / RATE))))) },
];
