// Runs Minecraft's own post-processing shaders in WebGL so previews show the real result.
import { program, passUniforms, readText, styleOf, targets, type Prog, type Style } from './effect';
import { useStore, readText as vanillaText } from '../core/store';
import { texCanvas } from '../core/three';
import { fullId, idToPath } from '../../shared/pack.js';

/** A shader mistake with the place it happened, for the code editor. */
export class ShaderError extends Error { constructor(m: string, public file: string, public lines: { line: number; message: string }[]) { super(m); } }
async function include(src: string, depth = 0): Promise<string> {
  const re = /^[ \t]*#(?:moj_import|include)\s*[<"]([^>"]+)[>"].*$/gm; let out = '', p = 0;
  for (const m of src.matchAll(re)) { out += src.slice(p, m.index); p = m.index! + m[0].length; const t = depth < 8 ? await readText(idToPath(fullId(m[1]), 'shaders/include', '')) : null; if (t === null) throw Object.assign(new Error(`${m[1]} does not exist.`), { at: src.slice(0, m.index).split('\n').length }); const next = src.slice(0, p).split('\n').length + 1; out += `#line 1 ${depth + 1}\n${await include(t.replace(/^[ \t]*#version.*$/m, ''), depth + 1)}\n#line ${next} ${depth}`; }
  return out + src.slice(p);
}
/** Desktop GLSL to WebGL 2. Varyings with a fixed location are matched by number, as the game does. Line numbers are kept. */
export async function translate(src: string, frag: boolean): Promise<string> {
  let s = (await include(src)).replace(/^[ \t]*#(version|extension).*$/gm, '').replace(/gl_VertexIndex/g, 'gl_VertexID'), defs = '';
  if (!/^[ \t]*#version[ \t]+(1[3-9]|[2-9])\d/m.test(src)) { // The dialect used before 1.17: other keywords, and whole numbers count as decimals.
    s = s.replace(/\battribute\b/g, 'in').replace(/\bvarying\b/g, frag ? 'in' : 'out').replace(/\btexture2D(Lod)?\b/g, 'texture$1').replace(/\bgl_FragColor\b/g, 'fragOut_').replace(/\bsample\b/g, 'sample_').replace(/^([ \t]*uniform\s+\w+\s+\w+)\s*=[^;]*;/gm, '$1;');
    s = s.split('\n').map((l) => /^\s*#|\bu?int\b|\b[iu]vec\d/.test(l) ? l : l.replace(/(?<![\w.[]|[\d.]e[-+])(\d+)(?![\w.\]])/g, '$1.0')).join('\n'); if (frag) defs += 'out vec4 fragOut_;\n';
  }
  s = s.replace(new RegExp(`layout\\s*\\(\\s*location\\s*=\\s*(\\d+)\\s*\\)\\s*(flat\\s+)?${frag ? 'in' : 'out'}\\s+(\\w+)\\s+(\\w+)\\s*;`, 'g'), (_, n, f, t, name) => { defs += `#define ${name} v_loc${n}\n`; return `${f || ''}${frag ? 'in' : 'out'} ${t} v_loc${n};`; });
  return `#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\n${defs}#line 1 0\n${s}`;
}
/** Older versions draw each pass from the top down, and their own shaders flip it back. */
const blits = new Map<string, Promise<boolean>>();
const topDown = () => { const v = useStore.getState().meta!.version; if (!blits.has(v)) blits.set(v, vanillaText('assets/minecraft/shaders/program/blit.vsh', 'vanilla').then((t) => /1\.0\s*-\s*texCoord\.y/.test(t || '')).catch(() => false)); return blits.get(v)!; };
interface Target { fb: WebGLFramebuffer; tex: WebGLTexture; w: number; h: number }
interface Compiled { prog: WebGLProgram; info: Prog; unis: { name: string; loc: WebGLUniformLocation; type: number }[]; blocks: { name: string; buf: WebGLBuffer; data: ArrayBuffer; f: { name: string; off: number; type: number }[] }[] }
export class Runner {
  gl: WebGL2RenderingContext; cache = new Map<string, Compiled>(); t = new Map<string, Target>(); white!: WebGLTexture; scene!: WebGLTexture; quad: WebGLBuffer; aux = new Map<string, WebGLTexture>(); W = 854; H = 480; animated = false;
  constructor(public canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false }); if (!gl) throw new Error('This computer does not support the graphics needed for previews.'); this.gl = gl;
    this.quad = gl.createBuffer()!; this.white = this.tex(1, 1, new Uint8Array([255, 255, 255, 255])); this.scene = this.tex(1, 1, new Uint8Array([90, 120, 160, 255]));
  }
  tex(w: number, h: number, data: ArrayBufferView | null) { const g = this.gl, t = g.createTexture()!; g.bindTexture(g.TEXTURE_2D, t); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, w, h, 0, g.RGBA, g.UNSIGNED_BYTE, data); for (const k of [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T]) g.texParameteri(g.TEXTURE_2D, k, g.CLAMP_TO_EDGE); return t; }
  setScene(c: HTMLCanvasElement | ImageBitmap) { const g = this.gl; this.W = this.canvas.width = c.width; this.H = this.canvas.height = c.height; g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, true); g.bindTexture(g.TEXTURE_2D, this.scene); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, c as any); g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false); for (const t of this.t.values()) { g.deleteFramebuffer(t.fb); g.deleteTexture(t.tex); } this.t.clear(); }
  target(n: string, w: number, h: number): Target { let t = this.t.get(n); const g = this.gl; if (t && t.w === w && t.h === h) return t; const tex = this.tex(w, h, null), fb = g.createFramebuffer()!; g.bindFramebuffer(g.FRAMEBUFFER, fb); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, tex, 0); t = { fb, tex, w, h }; this.t.set(n, t); return t; }
  async compile(pass: any, st: Style): Promise<Compiled> {
    const info = await program(pass, st), key = info.vs + '\0' + info.fs, hit = this.cache.get(key); if (hit) return { ...hit, info }; const g = this.gl, tr = (t: string, f: boolean) => translate(t, f).catch((e) => { throw new ShaderError(e.message, f ? info.fsPath : info.vsPath, [{ line: e.at || 1, message: e.message }]); }), vs = await tr(info.vs, false), fs = await tr(info.fs, true);
    const sh = (type: number, src: string, file: string) => { const s = g.createShader(type)!; g.shaderSource(s, src); g.compileShader(s); if (!g.getShaderParameter(s, g.COMPILE_STATUS)) { const all = [...(g.getShaderInfoLog(s) || '').matchAll(/ERROR: (\d+):(\d+): (.*)/g)].map((m) => ({ src: +m[1], line: +m[2], message: m[3].replace(/v_loc\d+/g, 'input') })), own = all.filter((x) => !x.src); throw new ShaderError(own[0] ? `line ${own[0].line}, ${own[0].message}` : all[0]?.message || 'The shader could not be read.', file, own.length ? own : [{ line: 1, message: `In an included file: ${all[0]?.message}` }]); } return s; };
    const prog = g.createProgram()!; g.attachShader(prog, sh(g.VERTEX_SHADER, vs, info.vsPath)); g.attachShader(prog, sh(g.FRAGMENT_SHADER, fs, info.fsPath)); g.linkProgram(prog); if (!g.getProgramParameter(prog, g.LINK_STATUS)) throw new Error(`Shaders do not fit together: ${g.getProgramInfoLog(prog)}`);
    const unis: Compiled['unis'] = [], blocks: Compiled['blocks'] = [], n = g.getProgramParameter(prog, g.ACTIVE_UNIFORMS), infos = Array.from({ length: n }, (_, i) => g.getActiveUniform(prog, i)!);
    infos.forEach((u) => { const loc = g.getUniformLocation(prog, u.name); if (loc) unis.push({ name: u.name, loc, type: u.type }); });
    for (let b = 0; b < g.getProgramParameter(prog, g.ACTIVE_UNIFORM_BLOCKS); b++) { const idx = [...g.getActiveUniformBlockParameter(prog, b, g.UNIFORM_BLOCK_ACTIVE_UNIFORM_INDICES)] as number[], off = g.getActiveUniforms(prog, idx, g.UNIFORM_OFFSET) as number[]; g.uniformBlockBinding(prog, b, b); blocks.push({ name: g.getActiveUniformBlockName(prog, b)!, buf: g.createBuffer()!, data: new ArrayBuffer(g.getActiveUniformBlockParameter(prog, b, g.UNIFORM_BLOCK_DATA_SIZE)), f: idx.map((i, k) => ({ name: infos[i].name.replace(/^.*\./, ''), off: off[k], type: infos[i].type })) }); }
    const c = { prog, info, unis, blocks }; this.cache.set(key, c); return c;
  }
  async run(effect: any, time: number) {
    const g = this.gl, st = styleOf(effect), list = Array.isArray(effect.targets) ? Object.fromEntries(effect.targets.map((t: any) => typeof t === 'string' ? [t, {}] : [t.name, t])) : effect.targets || {}; this.animated = false;
    const ready: Compiled[] = []; for (const p of effect.passes) ready.push(await this.compile(p, st));
    const main = this.target('minecraft:main', this.W, this.H), known = new Set(targets(effect)); g.disable(g.BLEND); g.disable(g.DEPTH_TEST);
    const size = (n: string): [number, number] => [list[n]?.width || this.W, list[n]?.height || this.H], get = (n: string) => n === 'minecraft:main' ? main : this.target(n, ...size(n));
    for (const p of effect.passes) { get(p.output || p.outtarget); for (const n of st === 'legacy' ? [p.intarget, ...(p.auxtargets || []).map((x: any) => x.id)] : (p.inputs || []).map((x: any) => x.target)) if (n && known.has(n.replace(/:depth$/, ''))) get(n.replace(/:depth$/, '')); } // Creating a layer later would disturb the ones in use.
    for (const [n] of this.t) if (n !== 'minecraft:main' && st !== 'legacy' && !list[n]?.persistent) { g.bindFramebuffer(g.FRAMEBUFFER, this.t.get(n)!.fb); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT); }
    { g.bindFramebuffer(g.READ_FRAMEBUFFER, this.sceneFb()); g.bindFramebuffer(g.DRAW_FRAMEBUFFER, main.fb); g.blitFramebuffer(0, 0, this.W, this.H, 0, 0, this.W, this.H, g.COLOR_BUFFER_BIT, g.NEAREST); }
    for (let i = 0; i < effect.passes.length; i++) {
      const p = effect.passes[i], c = ready[i], inputs: { s: string; name: string; t: string | null; loc?: string; bil?: boolean; depth?: boolean }[] = st === 'legacy' ? [{ s: 'DiffuseSampler', name: 'In', t: p.intarget, bil: p.use_linear_filter }, ...(p.auxtargets || []).map((a: any, k: number) => ({ s: a.name, name: `Aux${k}`, t: known.has(a.id) ? a.id : null, loc: known.has(a.id) || a.id.endsWith(':depth') ? undefined : a.id, bil: a.bilinear, depth: a.id.endsWith(':depth') }))] : (p.inputs || []).map((a: any) => ({ s: `${a.sampler_name}Sampler`, name: a.sampler_name, t: a.target || null, loc: a.location, bil: a.bilinear, depth: a.use_depth_buffer }));
      const outN = p.output || p.outtarget, out = get(outN), vals: Record<string, number[]> = { OutSize: [out.w, out.h], ScreenSize: [this.W, this.H], Time: [time % 1], GameTime: [(time / 1200) % 1], MenuBlurRadius: [5], GlintAlpha: [1], CameraOffset: [0, 0, 0], CameraBlockPos: [0, 0, 0], UseRgss: [0] };
      const up = (await topDown()) ? -1 : 1; vals.ProjMat = [2 / out.w, 0, 0, 0, 0, (2 * up) / out.h, 0, 0, 0, 0, -2 / 999.9, 0, -1, -up, -1.0002, 1]; for (const u of c.info.uniforms) if (u.def && !(u.name in vals)) vals[u.name] = u.value;
      // Load extra images first: creating one changes what is bound to the current slot.
      const extra = new Map<string, WebGLTexture>(); for (const n of inputs) if (n.loc) extra.set(n.loc, await this.auxTex(st === 'legacy' ? `minecraft:effect/${n.loc}` : n.loc));
      g.bindFramebuffer(g.FRAMEBUFFER, out.fb); g.viewport(0, 0, out.w, out.h); g.useProgram(c.prog); let unit = 0;
      for (const n of inputs) { const src = n.t && !n.depth ? get(n.t) : null; let tex = src?.tex || this.white; const w = src?.w || this.W, h = src?.h || this.H; if (n.loc) tex = extra.get(n.loc)!; vals[`${n.name}Size`] = [w, h]; if (st === 'legacy' && n.name === 'In') vals.InSize = [w, h]; if (n.name.startsWith('Aux')) vals[`AuxSize${n.name.slice(3)}`] = [w, h]; g.activeTexture(g.TEXTURE0 + unit); g.bindTexture(g.TEXTURE_2D, src && src === out ? this.copy(src) : tex); const f = n.bil ? g.LINEAR : g.NEAREST; g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, f); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, f); const u = c.unis.find((x) => x.name === n.s); if (u) g.uniform1i(u.loc, unit); unit++; }
      for (const u of passUniforms(p)) vals[u.name] = u.value.map(Number); g.useProgram(c.prog); g.bindFramebuffer(g.FRAMEBUFFER, out.fb);
      for (const u of c.unis) { if (u.type === g.SAMPLER_2D) continue; if (/^(Time|GameTime)$/.test(u.name)) this.animated = true; const v = vals[u.name]; if (!v) continue; const pad = (n: number) => Array.from({ length: n }, (_, k) => v[k] ?? 0); if (u.type === g.FLOAT) g.uniform1f(u.loc, v[0]); else if (u.type === g.FLOAT_VEC2) g.uniform2fv(u.loc, pad(2)); else if (u.type === g.FLOAT_VEC3) g.uniform3fv(u.loc, pad(3)); else if (u.type === g.FLOAT_VEC4) g.uniform4fv(u.loc, pad(4)); else if (u.type === g.FLOAT_MAT4) g.uniformMatrix4fv(u.loc, false, pad(16)); else if (u.type === g.INT) g.uniform1i(u.loc, v[0]); }
      c.blocks.forEach((b, k) => { const dv = new DataView(b.data); for (const f of b.f) { if (b.name === 'Globals' && /GameTime/.test(f.name) && /GameTime/.test(c.info.fs + c.info.vs)) this.animated = true; const v = vals[f.name]; if (v) v.forEach((x, q) => { const o = f.off + q * 4; if (o + 4 <= b.data.byteLength) (f.type === g.INT || f.type === g.INT_VEC2 || f.type === g.INT_VEC3 || f.type === g.INT_VEC4) ? dv.setInt32(o, x, true) : dv.setFloat32(o, x, true); }); } g.bindBuffer(g.UNIFORM_BUFFER, b.buf); g.bufferData(g.UNIFORM_BUFFER, b.data, g.DYNAMIC_DRAW); g.bindBufferBase(g.UNIFORM_BUFFER, k, b.buf); });
      const a = g.getAttribLocation(c.prog, 'Position'); if (a >= 0) { const [x, y] = /ProjMat/.test(c.info.vs) ? [out.w, out.h] : [1, 1]; g.bindBuffer(g.ARRAY_BUFFER, this.quad); g.bufferData(g.ARRAY_BUFFER, new Float32Array([0, 0, 0, 1, x, 0, 0, 1, 0, y, 0, 1, x, y, 0, 1]), g.DYNAMIC_DRAW); g.enableVertexAttribArray(a); g.vertexAttribPointer(a, 4, g.FLOAT, false, 0, 0); g.drawArrays(g.TRIANGLE_STRIP, 0, 4); g.disableVertexAttribArray(a); } else g.drawArrays(g.TRIANGLES, 0, 3);
    }
    g.bindFramebuffer(g.READ_FRAMEBUFFER, main.fb); g.bindFramebuffer(g.DRAW_FRAMEBUFFER, null); g.blitFramebuffer(0, 0, this.W, this.H, 0, 0, this.W, this.H, g.COLOR_BUFFER_BIT, g.NEAREST); const err = g.getError(); if (err) console.warn('GL error', err);
  }
  private sfb: WebGLFramebuffer | null = null; sceneFb() { const g = this.gl; if (!this.sfb) { this.sfb = g.createFramebuffer(); g.bindFramebuffer(g.FRAMEBUFFER, this.sfb); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, this.scene, 0); } return this.sfb; }
  copy(s: Target) { const g = this.gl, c = this.target('\0copy', s.w, s.h); g.bindFramebuffer(g.READ_FRAMEBUFFER, s.fb); g.bindFramebuffer(g.DRAW_FRAMEBUFFER, c.fb); g.blitFramebuffer(0, 0, s.w, s.h, 0, 0, s.w, s.h, g.COLOR_BUFFER_BIT, g.NEAREST); g.bindTexture(g.TEXTURE_2D, c.tex); return c.tex; }
  async auxTex(id: string) { let t = this.aux.get(id); if (!t) { const c = await texCanvas(idToPath(id, 'textures', '.png')) || await texCanvas(idToPath(id, 'textures/effect', '.png')); t = c ? this.tex(1, 1, new Uint8Array(4)) : this.white; if (c) { const g = this.gl; g.bindTexture(g.TEXTURE_2D, t); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, c); for (const k of [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T]) g.texParameteri(g.TEXTURE_2D, k, g.REPEAT); } this.aux.set(id, t); } return t; }
  dispose() { this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }
}
