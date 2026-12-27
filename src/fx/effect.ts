// Reads and writes the three post-effect formats Minecraft has used, through one interface.
//   legacy  (up to 1.21.1) shaders/post + shaders/program
//   program (1.21.2–1.21.4) post_effect + shaders/post/*.json
//   inline  (1.21.5+)       post_effect with shader ids; uniforms as a list, later grouped in blocks
import { readJson as readFileJson, readText as readSaved, useStore, filesIn, exists, type Op } from '../core/store';
import { fullId, idToPath, slug } from '../../shared/pack.js';
import { screenVertex } from '../../shared/changes.js';

/** Unsaved shader code from the code editor, so the preview follows every keystroke. */
export const drafts = new Map<string, string>();
export const readText = (f: string, src?: 'vanilla'): Promise<string | null> => !src && drafts.has(f) ? Promise.resolve(drafts.get(f)!) : readSaved(f, src);
/** Shader setups that exist only for a gallery picture and are never saved. */
export const virtual = new Map<string, any>();
const readJson = (f: string, src?: 'vanilla'): Promise<any> => !src && virtual.has(f) ? Promise.resolve(virtual.get(f)) : readFileJson(f, src);
export type Style = 'legacy' | 'program' | 'inline';
export interface Uni { name: string; type: string; value: number[]; block?: string; def?: boolean }
export interface Prog { vs: string; fs: string; vsPath: string; fsPath: string; samplers: string[]; uniforms: Uni[] }
export const styleOf = (j: any): Style => { const p = j?.passes?.[0]; return p?.fragment_shader ? 'inline' : p?.program ? 'program' : p?.name ? 'legacy' : ({ legacy: 'legacy', program: 'program', inline: 'inline', none: 'legacy' } as const)[useStore.getState().caps.postEffects]; };
const legacyPath = (n: string, ext: string) => { const [ns, p] = fullId(n).split(':'); return `assets/${ns}/shaders/program/${p}${ext}`; };
const shaderPath = (id: string, ext: string) => idToPath(id, 'shaders', ext);
export const shaderName = (p: any) => String(p.fragment_shader || p.program || p.name || '').replace(/^minecraft:/, '').replace(/^.*\//, '');
export const passShader = (p: any): string => p.fragment_shader || p.program || p.name;

const COMP: Record<string, number> = { float: 1, int: 1, vec2: 2, vec3: 3, vec4: 4, ivec2: 2, ivec3: 3, ivec4: 4, matrix4x4: 16, mat4: 16 };
const AUTO = /^(ProjMat|ModelViewMat|OutSize|\w*Size|Time|GameTime|ScreenSize)$/;
/** Parameters declared in GLSL source, ignoring the ones the game fills in itself. */
export function parseUniforms(src: string): Uni[] {
  const out: Uni[] = [], s = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  for (const m of s.matchAll(/layout\s*\(\s*std140[^)]*\)\s*uniform\s+(\w+)\s*\{([^}]*)\}/g)) { if (/^(SamplerInfo|Globals|Projection|DynamicTransforms|Fog)$/.test(m[1])) continue; for (const f of m[2].matchAll(/(float|int|i?vec[234]|mat4)\s+(\w+)\s*;/g)) out.push({ block: m[1], type: f[1], name: f[2], value: Array(COMP[f[1]]).fill(f[1] === 'float' ? 1 : 0) }); }
  for (const f of s.matchAll(/^\s*uniform\s+(float|int|i?vec[234])\s+(\w+)/gm)) if (!AUTO.test(f[2]) || f[2] === 'MosaicSize') out.push({ type: f[1], name: f[2], value: Array(COMP[f[1]]).fill(1) });
  return out;
}
export async function program(p: any, st: Style): Promise<Prog> {
  if (st === 'inline') { const fs = await readText(shaderPath(p.fragment_shader, '.fsh')), vs = await readText(shaderPath(p.vertex_shader, '.vsh')); if (fs === null) throw new Error(`Shader ${p.fragment_shader} is missing.`); if (vs === null) throw new Error(`Shader ${p.vertex_shader} is missing.`); return { vs, fs, vsPath: shaderPath(p.vertex_shader, '.vsh'), fsPath: shaderPath(p.fragment_shader, '.fsh'), samplers: (p.inputs || []).map((i: any) => `${i.sampler_name}Sampler`), uniforms: [...parseUniforms(vs), ...parseUniforms(fs)] }; }
  const id = p.program || p.name, jp = st === 'legacy' ? legacyPath(id, '.json') : shaderPath(id, '.json'), j = await readJson(jp); if (!j) throw new Error(`Shader ${id} is missing.`);
  const at = (n: string, e: string) => st === 'legacy' ? legacyPath(n, e) : shaderPath(n, e), src = async (n: string, e: string) => { const t = await readText(at(n, e)); if (t === null) throw new Error(`Shader file ${n}${e} is missing.`); return t; };
  return { vs: await src(j.vertex, '.vsh'), fs: await src(j.fragment, '.fsh'), vsPath: at(j.vertex, '.vsh'), fsPath: at(j.fragment, '.fsh'), samplers: (j.samplers || []).map((s: any) => s.name), uniforms: (j.uniforms || []).map((u: any) => ({ name: u.name, type: u.count === 1 ? u.type : u.type === 'matrix4x4' ? 'mat4' : `vec${u.count}`, value: u.values, def: true })) };
}
/** Values set on the pass itself. */
export function passUniforms(p: any): Uni[] {
  const u = p.uniforms; if (!u) return [];
  if (Array.isArray(u)) return u.map((x: any) => { const v = [x.values ?? x.value].flat(); return { name: x.name, type: x.type && x.type !== 'matrix4x4' ? x.type : v.length > 1 ? `vec${v.length}` : 'float', value: v }; });
  return Object.entries<any[]>(u).flatMap(([block, l]) => l.map((x) => ({ block, name: x.name || '', type: x.type, value: [x.value].flat() })));
}
export function setUniform(p: any, u: Uni, value: number[], all: Uni[]): any {
  if (p.uniforms && !Array.isArray(p.uniforms) || (!p.uniforms && u.block)) {
    const cur = p.uniforms || {}, list = all.filter((x) => x.block === u.block).map((x) => ({ name: x.name, type: x.type, value: x.value.length === 1 ? x.value[0] : x.value }));
    return { ...p, uniforms: { ...cur, [u.block!]: list.map((x: any) => x.name === u.name ? { ...x, value: value.length === 1 ? value[0] : value } : x) } };
  }
  const l: any[] = p.uniforms || [], typed = p.fragment_shader ? { type: u.type } : {}, i = l.findIndex((x) => x.name === u.name), n = { ...(i >= 0 ? l[i] : { name: u.name, ...typed }), values: value }; return { ...p, uniforms: i >= 0 ? l.map((x, k) => k === i ? n : x) : [...l, n] };
}
export async function allUniforms(p: any, st: Style): Promise<Uni[]> {
  const set = passUniforms(p); let base: Uni[] = []; try { base = (await program(p, st)).uniforms; } catch { return set; }
  // Block members must be listed in the order the shader declares them.
  if (base.some((b) => b.block)) return base.filter((b) => b.block).map((b) => { const s = set.find((x) => x.block === b.block && x.name === b.name); return s && s.value.length === b.value.length ? { ...b, value: s.value } : b; });
  const out = set.map((s) => ({ ...s, type: base.find((b) => b.name === s.name)?.type || s.type })); for (const b of base) if (!AUTO.test(b.name) && b.type !== 'mat4' && !out.some((o) => o.name === b.name)) out.push(b); return out;
}

/** Brings the settings stored in the effect in line with what the shader code now declares. */
export async function syncPass(p: any, st: Style): Promise<any> { if (st !== 'inline') return p; let u: Uni[]; try { u = await allUniforms(p, st); } catch { return p; } if (!u.length || !u.some((x) => x.block)) return p; const n: any = {}; for (const x of u) (n[x.block!] ||= []).push({ name: x.name, type: x.type, value: x.value.length === 1 ? x.value[0] : x.value }); return JSON.stringify(n) === JSON.stringify(p.uniforms) ? p : { ...p, uniforms: n }; }

// ---- Routing between passes ----
export const io = (p: any, st: Style) => st === 'legacy' ? { inp: p.intarget, out: p.outtarget } : { inp: p.inputs?.[0]?.target, out: p.output };
export const setIo = (p: any, st: Style, inp: string, out: string) => st === 'legacy' ? { ...p, intarget: inp, outtarget: out } : { ...p, inputs: [{ ...(p.inputs?.[0] || { sampler_name: 'In' }), target: inp }, ...(p.inputs || []).slice(1)], output: out };
const MAIN = 'minecraft:main'; export const isBlit = (p: any) => shaderName(p) === 'blit';
export const isSimple = (j: any) => { const st = styleOf(j); return j.passes.every((p: any, i: number) => (st === 'legacy' ? !(p.auxtargets || []).some((a: any) => targets(j).includes(a.id) || a.id.endsWith(':depth')) : p.inputs?.length >= 1 && p.inputs[0].target && p.inputs.slice(1).every((a: any) => a.location)) && (i === 0 || io(p, st).inp === io(j.passes[i - 1], st).out)); };
export const targets = (j: any): string[] => [MAIN, ...(Array.isArray(j.targets) ? j.targets.map((t: any) => t.name || t) : Object.keys(j.targets || {}))];
/** Connects a straight chain of passes so each reads what the previous one drew, ending on screen. */
export function chain(j: any, st: Style): any {
  const ps = j.passes.filter((p: any, i: number) => !(isBlit(p) && i === j.passes.length - 1)), blit = (): any => st === 'legacy' ? { name: 'blit' } : st === 'program' ? { program: 'minecraft:post/blit', inputs: [{ sampler_name: 'In' }] } : { ...vertex(), fragment_shader: 'minecraft:post/blit', inputs: [{ sampler_name: 'In' }], ...(exists('assets/minecraft/shaders/post/blit.fsh') ? blitU() : {}) };
  if (ps.length % 2) ps.push(blit()); const passes = ps.map((p: any, i: number) => setIo(p, st, i % 2 ? 'swap' : MAIN, i % 2 ? MAIN : 'swap'));
  const has = targets(j).includes('swap'); return { ...j, targets: has ? j.targets : st === 'legacy' ? [...(j.targets || []), 'swap'] : { ...(j.targets || {}), swap: {} }, passes };
}
let vx = 'minecraft:core/screenquad', bu: any = null; const vertex = () => ({ vertex_shader: vx }), blitU = () => bu ? { uniforms: bu } : {};
/** Learns this version's conventions from its own "invert" effect. */
export async function learn() { const { caps } = useStore.getState(); bu = null; if (caps.postEffects === 'inline') { const j = await readJson('assets/minecraft/post_effect/invert.json', 'vanilla'); vx = j?.passes?.[0]?.vertex_shader || screenVertex(useStore.getState().meta!.format[0]); bu = j?.passes?.find((p: any) => /blit$/.test(p.fragment_shader))?.uniforms || null; } }

export const effectFiles = () => filesIn('shaders').filter((f) => /^assets\/[^/]+\/(post_effect|shaders\/post)\/[^/]+\.json$/.test(f) && (useStore.getState().caps.postDir === 'post_effect' ? f.includes('/post_effect/') : true));
/** Every shader that can be used as a pass. */
export function shaderList(): string[] { const st = useStore.getState().caps.postEffects, f = filesIn('shaders'); if (st === 'legacy') return f.filter((x) => /\/shaders\/program\/[^/]+\.json$/.test(x)).map((x) => x.split('/').pop()!.slice(0, -5)); const e = st === 'program' ? '.json' : '.fsh'; return f.filter((x) => x.includes('/shaders/post/') && x.endsWith(e)).map((x) => x.replace(/^assets\/([^/]+)\/shaders\/(.+)\.[a-z]+$/, '$1:$2')); }
export async function newPass(shader: string, st: Style): Promise<any> {
  const p: any = st === 'legacy' ? { name: shader } : st === 'program' ? { program: shader, inputs: [{ sampler_name: 'In' }] } : { ...vertex(), fragment_shader: shader, inputs: [{ sampler_name: 'In' }] };
  if (st === 'inline') { for (const f of effectFiles()) { const q = (await readJson(f, 'vanilla'))?.passes?.find((q: any) => q.fragment_shader === shader); if (q) return { ...q, inputs: [q.inputs[0]] }; } const u = (await program(p, st)).uniforms; if (u.some((x) => x.block)) { p.uniforms = {}; for (const x of u) (p.uniforms[x.block!] ||= []).push({ name: x.name, type: x.type, value: x.value.length === 1 ? x.value[0] : x.value }); } else if (u.length) p.uniforms = u.map((x) => ({ name: x.name, type: x.type, values: x.value })); }
  return p;
}

import { LAYER, LAYER_CODE, HELPERS, type Look } from './looks';
const glType = (v: number | number[]) => Array.isArray(v) ? `vec${v.length}` : 'float';
export const canAnimate = () => { const { caps } = useStore.getState(); return caps.postEffects === 'legacy' || caps.postUniforms === 'blocks'; };
export interface Picture { id: string; w: number; h: number }
/** Creates the shader files for a look and returns the pass that uses them. */
export async function makeLook(look: Look, name: string, set: Record<string, number | number[]> = {}, pic?: Picture): Promise<{ ops: Op[]; pass: any }> {
  const l = { ...look, params: [...look.params, ...(look.plain ? [] : LAYER)].map(([n, v]): [string, number | number[]] => [n, set[n] ?? v]) }, moves = !!l.time && canAnimate();
  const { caps, meta } = useStore.getState(), st = caps.postEffects as Style, ns = meta!.namespace, id = slug(name), block = `${l.id[0].toUpperCase()}${l.id.slice(1)}Config`;
  const note = `// ${l.name}. Made with Patina.\n`, defs = (s: string, z: string) => `#define PIX(p) texture(${s}, p)\n#define SIZE ${z}\n${/\bUNIT\b/.test(l.body) ? '#define UNIT (SIZE.y / 480.0) // one pixel on a small screen, so it looks the same at any size\n' : ''}`, mainFn = (time: string, loop: string) => `${/\bTIME\b/.test(l.body) ? `#define TIME (${moves ? time : '0.0'}) // seconds\n` : ''}${/\bLOOP\(/.test(l.body) ? `#define LOOP(speed) (${moves ? loop : '0.0'})\n` : ''}${HELPERS.filter(([k]) => new RegExp(`\\b${k}\\(`).test(l.body)).map(([, f]) => `\n${f}\n`).join('')}${l.plain ? '' : LAYER_CODE}\nvoid main() {\n    vec2 uv = texCoord;\n    ${l.body}\n    fragColor = vec4(${l.plain ? 'c' : 'layer(PIX(uv).rgb, clamp(c, 0.0, 1.0), uv)'}, 1.0);\n}\n`;
  const over = pic ? 'uniform sampler2D OverlaySampler;\n' : '', extra = pic ? [{ sampler_name: 'Overlay', location: pic.id, width: pic.w, height: pic.h, bilinear: false }] : [];
  const plain = l.params.map(([n, v]) => `uniform ${glType(v)} ${n};\n`).join('');
  if (caps.postUniforms === 'blocks') {
    const v = await readText('assets/minecraft/shaders/post/invert.fsh', 'vanilla') || '#version 330\n', ver = v.split('\n').filter((x) => /^#(version|extension)/.test(x)).join('\n') || '#version 330', loc = v.includes('layout(location'), inc = /#include\s*</.test(await readText('assets/minecraft/shaders/post/box_blur.fsh', 'vanilla') || '') ? '#include' : '#moj_import';
    const fs = `${ver}\n${note}${moves ? `\n${inc} <minecraft:globals.glsl>\n` : ''}\nuniform sampler2D InSampler;\n${over}\nlayout(std140) uniform SamplerInfo {\n    vec2 OutSize;\n    vec2 InSize;\n};\n\nlayout(std140) uniform ${block} {\n${l.params.map(([n, x]) => `    ${glType(x)} ${n};\n`).join('')}};\n\n${loc ? 'layout(location = 0) ' : ''}in vec2 texCoord;\n\n${loc ? 'layout(location = 0) ' : ''}out vec4 fragColor;\n\n${defs('InSampler', 'InSize')}${mainFn('GameTime * 1200.0', 'GameTime * 1200.0 * (speed)')}`;
    return { ops: [{ op: 'put', path: `assets/${ns}/shaders/post/${id}.fsh`, text: fs }], pass: { ...vertex(), fragment_shader: `${ns}:post/${id}`, inputs: [{ sampler_name: 'In', target: MAIN }, ...extra], output: 'swap', uniforms: { [block]: l.params.map(([n, x]) => ({ name: n, type: glType(x), value: x })) } } };
  }
  const head = (s: string) => `#version 150\n${note}\nuniform sampler2D ${s};\n${over}uniform vec2 InSize;\n${moves ? 'uniform float Time;\n' : ''}${plain}\nin vec2 texCoord;\nout vec4 fragColor;\n\n${defs(s, 'InSize')}`, us = l.params.map(([n, x]) => ({ name: n, values: [x].flat() }));
  if (st === 'inline') return { ops: [{ op: 'put', path: `assets/${ns}/shaders/post/${id}.fsh`, text: head('InSampler') + mainFn('Time', 'Time * 6.2831853 * max(1.0, floor((speed) + 0.5))') }], pass: { ...vertex(), fragment_shader: `${ns}:post/${id}`, inputs: [{ sampler_name: 'In', target: MAIN }, ...extra], output: 'swap', uniforms: l.params.map(([n, x]) => ({ name: n, type: glType(x), values: [x].flat() })) } };
  const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], sampler = st === 'legacy' ? 'DiffuseSampler' : 'InSampler', prog = (vertexId: string, frag: string) => ({ ...(st === 'legacy' ? { blend: { func: 'add', srcrgb: 'one', dstrgb: 'zero' } } : {}), vertex: vertexId, fragment: frag, ...(st === 'legacy' ? { attributes: ['Position'] } : {}), samplers: [{ name: sampler }, ...(pic ? [{ name: 'OverlaySampler' }] : [])], uniforms: [{ name: 'ProjMat', type: 'matrix4x4', count: 16, values: I }, { name: 'InSize', type: 'float', count: 2, values: [1, 1] }, { name: 'OutSize', type: 'float', count: 2, values: [1, 1] }, ...(moves ? [{ name: 'Time', type: 'float', count: 1, values: [0] }] : []), ...l.params.map(([n, x]) => ({ name: n, type: 'float', count: [x].flat().length, values: [x].flat() }))] });
  if (st === 'program') return { ops: [{ op: 'put', path: `assets/${ns}/shaders/post/${id}.fsh`, text: head(sampler) + mainFn('Time', 'Time * 6.2831853 * max(1.0, floor((speed) + 0.5))') }, { op: 'put', path: `assets/${ns}/shaders/post/${id}.json`, json: prog('minecraft:post/blit', `${ns}:post/${id}`) }], pass: { program: `${ns}:post/${id}`, inputs: [{ sampler_name: 'In', target: MAIN }, ...extra], output: 'swap', uniforms: us } };
  // Old versions only look for shader programs in Minecraft's own folder.
  const n = `${ns}_${id}`; return { ops: [{ op: 'put', path: `assets/minecraft/shaders/program/${n}.fsh`, text: head(sampler) + mainFn('Time', 'Time * 6.2831853 * max(1.0, floor((speed) + 0.5))') }, { op: 'put', path: `assets/minecraft/shaders/program/${n}.json`, json: prog('sobel', n) }], pass: { name: n, intarget: MAIN, outtarget: 'swap', ...(pic ? { auxtargets: [{ name: 'OverlaySampler', id: pic.id, width: pic.w, height: pic.h, bilinear: false }] } : {}), uniforms: us } };
}
