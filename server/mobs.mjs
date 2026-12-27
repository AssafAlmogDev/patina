// Reads the shape of every mob, boat, chest and so on from the Minecraft jar on this computer.
// Shapes are not asset files: the game builds them in code. From 26.1 that code keeps its real names,
// so this runs just the shape-building parts in a tiny, sealed interpreter (no files, no network, no Java).

const T8 = new TextDecoder();
class Reader {
  constructor(b) { this.b = b; this.p = 0; }
  u1() { return this.b[this.p++]; }
  u2() { const v = this.b.readUInt16BE(this.p); this.p += 2; return v; }
  u4() { const v = this.b.readUInt32BE(this.p); this.p += 4; return v; }
  skip(n) { this.p += n; }
}
function parseClass(buf) {
  const r = new Reader(buf); if (r.u4() !== 0xcafebabe) throw new Error('Not a class'); r.skip(4);
  const n = r.u2(), cp = [null];
  for (let i = 1; i < n; i++) {
    const t = r.u1();
    if (t === 1) { const l = r.u2(); cp[i] = T8.decode(buf.subarray(r.p, r.p + l)); r.skip(l); }
    else if (t === 3) { cp[i] = { v: buf.readInt32BE(r.p) }; r.skip(4); }
    else if (t === 4) { cp[i] = { v: buf.readFloatBE(r.p) }; r.skip(4); }
    else if (t === 5) { cp[i++] = { v: Number(buf.readBigInt64BE(r.p)) }; r.skip(8); }
    else if (t === 6) { cp[i++] = { v: buf.readDoubleBE(r.p) }; r.skip(8); }
    else if (t === 7 || t === 8 || t === 16 || t === 19 || t === 20) cp[i] = { t, a: r.u2() };
    else if (t === 15) cp[i] = { t, kind: r.u1(), a: r.u2() };
    else if (t >= 9 && t <= 18) cp[i] = { t, a: r.u2(), b: r.u2() };
    else throw new Error(`Unknown constant ${t}`);
  }
  const cls = (i) => i ? cp[cp[i].a] : null, nt = (i) => ({ name: cp[cp[i].a], desc: cp[cp[i].b] }), ref = (i) => ({ cls: cls(cp[i].a), ...nt(cp[i].b) });
  r.skip(2); const name = cls(r.u2()), sup = cls(r.u2()), itf = Array.from({ length: r.u2() }, () => cls(r.u2())), out = { name, sup, itf, cp, cls, nt, ref, methods: new Map(), statics: {}, boot: [], fields: [], ready: false };
  const attrs = (f) => { for (let k = r.u2(); k > 0; k--) { const an = cp[r.u2()], len = r.u4(), end = r.p + len; f(an); r.p = end; } };
  for (let k = r.u2(); k > 0; k--) { const acc = r.u2(), fn = cp[r.u2()], fd = cp[r.u2()]; let cv; attrs((a) => { if (a === 'ConstantValue') { const c = cp[r.u2()]; cv = c.t === 8 ? cp[c.a] : c.v; } }); out.fields.push({ name: fn, desc: fd, st: !!(acc & 8), cv }); }
  for (let k = r.u2(); k > 0; k--) { const acc = r.u2(), mn = cp[r.u2()], md = cp[r.u2()], m = { cls: out, name: mn, desc: md, st: !!(acc & 8), code: null, locals: 0 }; attrs((a) => { if (a === 'Code') { r.u2(); m.locals = r.u2(); const l = r.u4(); m.code = buf.subarray(r.p, r.p + l); } }); out.methods.set(mn + md, m); }
  attrs((a) => { if (a === 'BootstrapMethods') for (let k = r.u2(); k > 0; k--) { const h = r.u2(); out.boot.push({ h, args: Array.from({ length: r.u2() }, () => r.u2()) }); } });
  return out;
}
const args = (d) => { const o = []; for (const m of d.slice(1, d.indexOf(')')).matchAll(/\[*(?:L[^;]+;|[BCDFIJSZ])/g)) o.push(m[0]); return o; };

/** Constructors of the library objects above: copies, or x, y, z. */
function fill(o, a) { if (o instanceof Map && a[0] instanceof Map) for (const [k, v] of a[0]) o.set(k, v); else if (o instanceof Set && a[0]?.[Symbol.iterator]) for (const x of a[0]) o.add(x); else if (Array.isArray(o) && a[0]?.[Symbol.iterator]) o.push(...a[0]); else if (o?.f) ['x', 'y', 'z', 'w'].forEach((k, i) => { o.f[k] = a[i] ?? 0; }); }
/** Anything the interpreter does not know. Using it is harmless and gives more of the same. */
const VOID = { unknown: true };
class Vm {
  constructor(read) { this.read = read; this.classes = new Map(); this.steps = 0; }
  load(n) {
    let c = this.classes.get(n); if (c !== undefined) return c;
    // Only shape code runs for real. Everything else stays outside.
    const ok = /^net\/minecraft\/client\/(model|renderer\/(entity|blockentity))\//.test(n), b = ok && this.read(`${n}.class`); c = b ? parseClass(b) : null; this.classes.set(n, c); return c;
  }
  init(c) {
    if (c.ready) return; c.ready = true; if (c.sup) { const s = this.load(c.sup); if (s) this.init(s); }
    for (const f of c.fields) if (f.st) c.statics[f.name] = f.cv ?? (/^[BCDFIJSZ]$/.test(f.desc) ? 0 : null);
    const m = c.methods.get('<clinit>()V'); if (m) try { this.run(m, []); } catch (e) { if (e.budget) throw e; }
  }
  find(n, key) { for (let c = this.load(n); c; c = c.sup ? this.load(c.sup) : null) { const m = c.methods.get(key); if (m) return m; for (const i of c.itf) { const q = this.find(i, key); if (q) return q; } } return null; }
  call(f, a) { if (f?.lambda) return f.lambda(a); if (f && typeof f === 'object' && f.cls) { const c = this.load(f.cls); for (const m of c?.methods.values() || []) if (m.name === 'apply' && !m.st && m.code) return this.run(m, [f, ...a]); } return VOID; }
  invoke(kind, r, a) {
    const key = r.name + r.desc;
    if (kind === 'static') { const c = this.load(r.cls); if (c) { this.init(c); const m = this.find(r.cls, key); if (m?.code) return this.run(m, a); } return this.lib(r, null, a); }
    const o = a[0]; if (o === VOID || o == null) return r.name === '<init>' ? undefined : VOID;
    if (o.lambda) return o.lambda(a.slice(1));
    if (o.cls) { const m = kind === 'special' ? this.find(r.cls, key) : this.find(o.cls, key); if (m?.code) return this.run(m, a); if (r.name === '<init>') return; return VOID; }
    return this.lib(r, o, a.slice(1));
  }
  /** The few pieces of the Java library that shape code uses. */
  lib(r, o, a) {
    const n = r.name, c = r.cls, call = (f, ...x) => this.call(f, x), list = (x) => x instanceof Map ? [...x.entries()].map(([k, v]) => ({ k, v })) : x instanceof Set ? [...x] : Array.isArray(x) ? x : x?.seq || [];
    if (o === null) {
      if (c === 'java/lang/Math' || c === 'net/minecraft/util/Mth') { const f = { sin: Math.sin, cos: Math.cos, abs: Math.abs, max: Math.max, min: Math.min, sqrt: Math.sqrt, floor: Math.floor, ceil: Math.ceil, toRadians: (x) => x * Math.PI / 180, cosf: Math.cos, square: (x) => x * x }[n]; if (f) return f(...a.map(Number)); }
      if (n === 'valueOf' || n === 'requireNonNull') return a[0];
      if (c === 'net/minecraft/resources/Identifier' || c === 'net/minecraft/resources/ResourceLocation') return a.length > 1 ? `${a[0]}:${a[1]}` : a[0]?.includes?.(':') ? a[0] : `minecraft:${a[0]}`;
      if (/^(newHashMap|newLinkedHashMap|newTreeMap|newEnumMap)$/.test(n)) return new Map(); if (/^(newHashSet|newLinkedHashSet)$/.test(n)) return new Set(); if (/^(newArrayList|newLinkedList)$/.test(n)) return Array.isArray(a[0]) ? [...a[0]] : [];
      if (n === 'builder') return { builder: /Map/.test(c) ? new Map() : [] };
      if (n === 'allOf' || n === 'noneOf') return new Set(); if (n === 'of' || n === 'copyOf' || n === 'asList' || n === 'unmodifiableList') { const l = a.length === 1 && Array.isArray(a[0]) ? a[0] : a[0] instanceof Set || a[0] instanceof Map ? a[0] : a; if (/Set$/.test(c)) return new Set(list(l)); if (/Map$/.test(c)) { if (l instanceof Map) return new Map(l); const m = new Map(); for (let i = 0; i + 1 < a.length; i += 2) m.set(a[i], a[i + 1]); return m; } if (/Stream$/.test(c)) return { seq: [...list(l)] }; return [...list(l)]; }
      if (c === 'java/util/stream/IntStream' && /^range/.test(n)) return { seq: Array.from({ length: a[1] - a[0] + (n === 'range' ? 0 : 1) }, (_, i) => a[0] + i) }; if (c === 'java/util/stream/Collectors') return { collect: n, a };
      if (n === 'identity') return { lambda: (x) => x[0] };
      return VOID;
    }
    if (typeof o === 'number') return o; if (typeof o === 'string') { if (n === 'withPrefix') return o.replace(':', `:${a[0]}`); if (n === 'equals') return +(o === a[0]); if (n === 'concat') return o + a[0]; if (n === 'getPath') return o.replace(/^.*:/, ''); return typeof o[n] === 'function' ? o[n](...a) : o; }
    if (o.builder) { if (n === 'put') { o.builder.set(keyOf(a[0]), a[1]); return o; } if (n === 'add') { o.builder.push(a[0]); return o; } if (n === 'putAll') { for (const [k, v] of a[0] instanceof Map ? a[0] : []) o.builder.set(k, v); return o; } return o.builder; }
    if ('k' in o && 'v' in o) return n === 'getKey' ? o.k : o.v;
    if (o.it) { if (n === 'hasNext') return +(o.i < o.it.length); if (n === 'next') return o.it[o.i++]; return VOID; }
    if (o.seq) { const s = o.seq; switch (n) { case 'map': case 'mapToObj': return { seq: s.map((x) => call(a[0], x)) }; case 'filter': return { seq: s.filter((x) => call(a[0], x)) }; case 'flatMap': return { seq: s.flatMap((x) => list(call(a[0], x))) }; case 'forEach': s.forEach((x) => call(a[0], x)); return; case 'toList': return s; case 'collect': { const k = a[0]; if (/Map/.test(k?.collect)) return new Map(s.map((x) => [call(k.a[0], x), call(k.a[1], x)])); return /Set/.test(k?.collect) ? new Set(s) : s; } default: return o; } }
    if (o instanceof Map) switch (n) { case 'put': { const was = o.get(keyOf(a[0])) ?? null; o.set(keyOf(a[0]), a[1]); return was; } case 'get': return o.get(keyOf(a[0])) ?? null; case 'getOrDefault': return o.get(keyOf(a[0])) ?? a[1]; case 'containsKey': return +o.has(keyOf(a[0])); case 'remove': { const v = o.get(keyOf(a[0])) ?? null; o.delete(keyOf(a[0])); return v; } case 'entrySet': return list(o); case 'keySet': return new Set(o.keys()); case 'values': return [...o.values()]; case 'size': return o.size; case 'isEmpty': return +!o.size; case 'forEach': for (const [k, v] of [...o]) call(a[0], k, v); return; case 'putAll': for (const [k, v] of a[0]) o.set(k, v); return; case 'clear': o.clear(); return; case 'replaceAll': for (const [k, v] of [...o]) o.set(k, call(a[0], k, v)); return; case 'computeIfAbsent': { const k = keyOf(a[0]); if (!o.has(k)) o.set(k, call(a[1], a[0])); return o.get(k); } default: return VOID; }
    if (Array.isArray(o) || o instanceof Set) { const s = list(o); switch (n) { case 'add': if (o instanceof Set) { const h = o.has(a[0]); o.add(a[0]); return +!h; } if (a.length > 1) o.splice(a[0], 0, a[1]); else o.push(a[0]); return 1; case 'addAll': list(a[0]).forEach((x) => o instanceof Set ? o.add(x) : o.push(x)); return 1; case 'get': case 'getFirst': return s[a[0] || 0] ?? null; case 'getLast': return s[s.length - 1]; case 'set': { const w = o[a[0]]; o[a[0]] = a[1]; return w; } case 'size': return s.length; case 'isEmpty': return +!s.length; case 'contains': return +s.includes(a[0]); case 'iterator': return { it: s, i: 0 }; case 'stream': return { seq: [...s] }; case 'forEach': s.forEach((x) => call(a[0], x)); return; case 'toArray': case 'clone': return [...s]; case 'removeIf': if (Array.isArray(o)) { for (let i = o.length; i--;) if (call(a[0], o[i])) o.splice(i, 1); } return 1; default: return VOID; } }
    return VOID;
  }
  run(m, a) {
    if (++this.depth > 200) throw Object.assign(new Error('Too deep'), { budget: 1 });
    const c = m.cls, code = m.code, L = [], S = []; let p = 0, li = 0; const ds = args(m.desc); if (!m.st) L[li++] = a[0]; ds.forEach((d, i) => { L[li] = a[i + (m.st ? 0 : 1)]; li += d === 'J' || d === 'D' ? 2 : 1; });
    const u1 = () => code[p++], u2 = () => { const v = code.readUInt16BE(p); p += 2; return v; }, s2 = () => { const v = code.readInt16BE(p); p += 2; return v; }, F = Math.fround, pop = () => S.pop(), jump = (at, on) => { const d = s2(); if (on) p = at + d; };
    const ldc = (i) => { const k = c.cp[i]; if (k.t === 8) return c.cp[k.a]; if (k.t === 7) return { type: c.cp[k.a] }; return 'v' in k ? k.v : VOID; };
    const vals = (n) => S.splice(S.length - n, n);
    try { for (;;) {
      if (++this.steps > 4e6) throw Object.assign(new Error('This version builds its shapes differently.'), { budget: 1 });
      const at = p, op = u1();
      if (op === 0) continue; if (op === 1) { S.push(null); continue; } if (op <= 8) { S.push(op - 3); continue; } if (op <= 10) { S.push(op - 9); continue; } if (op <= 13) { S.push(op - 11); continue; } if (op <= 15) { S.push(op - 14); continue; }
      if (op === 16) { S.push(code.readInt8(p++)); continue; } if (op === 17) { S.push(s2()); continue; } if (op === 18) { S.push(ldc(u1())); continue; } if (op <= 20) { S.push(ldc(u2())); continue; }
      if (op <= 25) { S.push(L[u1()]); continue; } if (op <= 45) { S.push(L[(op - 26) % 4]); continue; } if (op <= 53) { const i = pop(), r = pop(); S.push(r === VOID ? VOID : r[i] ?? 0); continue; }
      if (op <= 58) { L[u1()] = pop(); continue; } if (op <= 78) { L[(op - 59) % 4] = pop(); continue; } if (op <= 86) { const v = pop(), i = pop(), r = pop(); if (r !== VOID) r[i] = v; continue; }
      switch (op) {
        case 87: pop(); break; case 88: pop(); pop(); break; case 89: S.push(S[S.length - 1]); break; case 90: { const x = pop(), y = pop(); S.push(x, y, x); break; } case 91: { const x = pop(), y = pop(), z = pop(); S.push(x, z, y, x); break; } case 92: S.push(...S.slice(-2)); break; case 95: { const x = pop(), y = pop(); S.push(x, y); break; }
        case 96: { const b = pop(); S.push((pop() + b) | 0); break; } case 98: { const b = pop(); S.push(F(pop() + b)); break; } case 97: case 99: { const b = pop(); S.push(pop() + b); break; }
        case 100: { const b = pop(); S.push((pop() - b) | 0); break; } case 102: { const b = pop(); S.push(F(pop() - b)); break; } case 101: case 103: { const b = pop(); S.push(pop() - b); break; }
        case 104: { const b = pop(); S.push(Math.imul(pop(), b)); break; } case 106: { const b = pop(); S.push(F(pop() * b)); break; } case 105: case 107: { const b = pop(); S.push(pop() * b); break; }
        case 108: { const b = pop(); S.push((pop() / b) | 0); break; } case 110: { const b = pop(); S.push(F(pop() / b)); break; } case 109: case 111: { const b = pop(); S.push(pop() / b); break; }
        case 112: case 113: case 114: case 115: { const b = pop(); S.push(pop() % b); break; } case 116: case 117: case 118: case 119: S.push(-pop()); break;
        case 120: { const b = pop(); S.push(pop() << b); break; } case 122: { const b = pop(); S.push(pop() >> b); break; } case 126: { const b = pop(); S.push(pop() & b); break; } case 128: { const b = pop(); S.push(pop() | b); break; } case 130: { const b = pop(); S.push(pop() ^ b); break; }
        case 132: { const i = u1(); L[i] += code.readInt8(p++); break; } case 134: case 137: case 144: S.push(F(pop())); break; case 133: case 135: case 138: case 140: case 141: break; case 136: case 139: case 142: S.push(Math.trunc(pop()) | 0); break;
        case 148: case 149: case 150: case 151: case 152: { const b = pop(), q = pop(); S.push(q > b ? 1 : q === b ? 0 : -1); break; }
        case 153: jump(at, !pop() ); break; case 154: { const v = pop(); jump(at, v !== VOID && !!v); break; } case 155: jump(at, pop() < 0); break; case 156: jump(at, pop() >= 0); break; case 157: jump(at, pop() > 0); break; case 158: jump(at, pop() <= 0); break;
        case 159: case 165: { const b = pop(); jump(at, pop() === b); break; } case 160: case 166: { const b = pop(); jump(at, pop() !== b); break; } case 161: { const b = pop(); jump(at, pop() < b); break; } case 162: { const b = pop(); jump(at, !(pop() < b)); break; } case 163: { const b = pop(); jump(at, pop() > b); break; } case 164: { const b = pop(); jump(at, !(pop() > b)); break; }
        case 167: jump(at, true); break; case 172: case 173: case 174: case 175: case 176: return pop(); case 177: return undefined;
        case 170: { p += (4 - (p % 4)) % 4; const d = code.readInt32BE(p), lo = code.readInt32BE(p + 4), hi = code.readInt32BE(p + 8), v = pop(); p = at + (v >= lo && v <= hi ? code.readInt32BE(p + 12 + (v - lo) * 4) : d); break; }
        case 171: { p += (4 - (p % 4)) % 4; let d = code.readInt32BE(p); const n = code.readInt32BE(p + 4), v = pop(); for (let i = 0; i < n; i++) if (code.readInt32BE(p + 8 + i * 8) === v) d = code.readInt32BE(p + 12 + i * 8); p = at + d; break; }
        case 178: { const r = c.ref(u2()); let k = this.load(r.cls), v = VOID; if (k) this.init(k); for (; k; k = k.sup ? this.load(k.sup) : null) if (r.name in k.statics) { v = k.statics[r.name]; break; } if (r.cls === 'net/minecraft/util/Mth' && r.name === 'DEG_TO_RAD') v = Math.PI / 180; S.push(v); break; }
        case 179: { const r = c.ref(u2()), k = this.load(r.cls), v = pop(); if (k) k.statics[r.name] = v; break; }
        case 180: { const r = c.ref(u2()), o = pop(); S.push(o && o.f && r.name in o.f ? o.f[r.name] : /^[BCDFIJSZ]$/.test(r.desc) ? 0 : o?.f ? null : VOID); break; } case 181: { const r = c.ref(u2()), v = pop(), o = pop(); if (o?.f) o.f[r.name] = v; break; }
        case 182: case 183: case 184: case 185: { const r = c.ref(u2()); if (op === 185) p += 2; const n = args(r.desc).length + (op === 184 ? 0 : 1), av = vals(n); if (op === 183 && r.name === '<init>' && !av[0]?.cls) { fill(av[0], av.slice(1)); break; }
          const v = this.invoke(op === 184 ? 'static' : op === 183 ? 'special' : 'virtual', r, av); if (!r.desc.endsWith(')V')) S.push(v === undefined ? VOID : v === true ? 1 : v === false ? 0 : v); break; }
        case 186: { const k = c.cp[u2()], b = c.boot[k.a], t = c.nt(k.b), n = args(t.desc).length, cap = vals(n), h = c.cp[b.h], who = c.ref(h.a); p += 2; if (who.cls === 'java/lang/invoke/LambdaMetafactory') { const ih = c.cp[b.args[1]], ir = c.ref(ih.a); S.push({ lambda: (x) => { if (ih.kind === 8) { const o = { cls: ir.cls, f: {} }; this.invoke('special', ir, [o, ...cap, ...x]); return o; } const all = [...cap, ...x], want = args(ir.desc).length + (ih.kind === 6 ? 0 : 1); return this.invoke(ih.kind === 6 ? 'static' : ih.kind === 7 ? 'special' : 'virtual', ir, all.slice(0, want)); } }); } else if (who.name === 'makeConcatWithConstants') { let i = 0; S.push(String(ldc(b.args[0])).replace(/\u0001/g, () => cap[i++])); } else S.push(VOID); break; }
        case 187: { const n = c.cls(u2()); S.push(this.load(n) ? { cls: n, f: {} } : /Map$/.test(n) ? new Map() : /Set$/.test(n) ? new Set() : /List$/.test(n) ? [] : /^org\/joml\/Vector/.test(n) ? { f: {} } : VOID); break; }
        case 188: u1(); S.push(new Array(Math.max(0, pop())).fill(0)); break; case 189: u2(); S.push(new Array(Math.max(0, pop())).fill(null)); break; case 190: { const o = pop(); S.push(o?.length ?? 0); break; } case 191: throw new Error('Shape code gave up'); case 192: u2(); break; case 193: { const n = c.cls(u2()), o = pop(); S.push(+(o?.cls === n)); break; } case 194: case 195: pop(); break;
        case 196: { const w = u1(), i = u2(); if (w === 132) L[i] += s2(); else if (w <= 25) S.push(L[i]); else L[i] = pop(); break; } case 197: { u2(); const n = u1(), d = vals(n), mk = (k) => Array.from({ length: d[k] }, () => k + 1 < n ? mk(k + 1) : 0); S.push(mk(0)); break; } case 198: jump(at, pop() == null); break; case 199: jump(at, pop() != null); break; case 200: p = at + code.readInt32BE(p); break;
        default: throw new Error(`Unknown instruction ${op}`);
      }
    } } finally { this.depth--; }
  }
  depth = 0;
}
/** Layer locations are compared by what they say, like Java records. */
const keyOf = (k) => k?.cls?.endsWith('ModelLayerLocation') ? Object.values(k.f).map(String).join('#') : k;

const G = 'net/minecraft/client/model/geom/';
/** { layer name: { w, h, boxes: [{ part, at, size, uv, grow, mirror, chain: [[x,y,z, rx,ry,rz, sx,sy,sz], …] }] } } */
export function readShapes(read) {
  const vm = new Vm(read), c = vm.load(`${G}LayerDefinitions`); if (!c) return null; vm.init(c);
  const m = [...c.methods.values()].find((x) => x.name === 'createRoots'); if (!m) return null;
  const roots = vm.run(m, []), out = {}, num = (x) => Math.round((+x || 0) * 1e5) / 1e5; if (!(roots instanceof Map)) return null;
  for (const [k, l] of roots) try {
    if (typeof k !== 'string' || !l?.f) continue; const mat = l.f.material.f, boxes = [];
    const walk = (p, chain, name) => { const o = p.f.partPose.f, own = [o.x, o.y, o.z, o.xRot, o.yRot, o.zRot, o.xScale ?? 1, o.yScale ?? 1, o.zScale ?? 1].map(num), next = own.slice(0, 6).some(Boolean) || own.slice(6).some((v) => v !== 1) ? [...chain, own] : chain;
      for (const b of p.f.cubes || []) { const f = b.f, xyz = (v) => [v.f.x, v.f.y, v.f.z].map(num), g = f.grow.f; boxes.push({ part: name, at: xyz(f.origin), size: xyz(f.dimensions), uv: [num(f.texCoord.f.u), num(f.texCoord.f.v)], grow: [g.growX, g.growY, g.growZ].map(num), mirror: !!f.mirror, chain: next }); }
      for (const [n, q] of p.f.children) walk(q, next, n); };
    walk(l.f.mesh.f.root, [], 'root'); if (boxes.length) out[k.replace(/^minecraft:/, '').replace(/#main$/, '')] = { w: mat.xTexSize, h: mat.yTexSize, boxes };
  } catch { /* skip shapes this reader cannot follow */ }
  return Object.keys(out).length > 20 ? out : null;
}
