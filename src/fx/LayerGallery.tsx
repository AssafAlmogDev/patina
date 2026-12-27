// Pictures of every ready-made layer and template, plus the code that turns a choice into shader passes.
import { useEffect, useState } from 'react';
import { ImagePlus, Code, Sparkles } from 'lucide-react';
import { useStore, readJson, readText, apply, exists, nice, type Op } from '../core/store';
import { Modal, SearchBox, cx } from '../ui/kit';
import { Runner } from './gl';
import { sceneCanvas } from './scene';
import { canAnimate, chain, drafts, makeLook, newPass, passShader, shaderList, virtual, type Picture, type Style } from './effect';
import { GROUPS, LOOKS, TEMPLATES, type Look, type Template } from './looks';
import { pick } from '../ui/pick';
import { slug } from '../../shared/pack.js';

export type Pick1 = [look: string, set?: Record<string, number | number[]>, pic?: Picture];
const st = () => useStore.getState().caps.postEffects as Style, find = (id: string) => LOOKS.find((l) => l.id === id)!;
export const effectOf = (passes: any[]) => chain({ targets: st() === 'legacy' ? ['swap'] : { swap: {} }, passes }, st());
/** Writes the shader files for some layers. A file that is already there and unchanged is used again, unless this effect has it. */
export async function makeLayers(list: Pick1[], inUse: any[] = []): Promise<any[]> {
  const out: any[] = [], ops: Op[] = [], taken = new Set(inUse.map(passShader));
  for (const [id, set, pic] of list) for (let k = 1; ; k++) { const r = await makeLook(find(id), k > 1 ? `${id}_${k}` : id, set, pic), f = r.ops[0] as any; if (taken.has(passShader(r.pass))) continue; if (exists(f.path)) { if (await readText(f.path) !== f.text) continue; } else ops.push(...r.ops); taken.add(passShader(r.pass)); out.push(r.pass); break; }
  if (ops.length) await apply(ops); return out;
}
/** Lets people choose or upload a picture and stores it where Minecraft's effects can find it. */
export async function choosePicture(): Promise<Picture | null> {
  const p = await pick({ title: 'Which picture goes on top?', kinds: ['texture'], upload: true }); if (!p) return null;
  const { meta, caps } = useStore.getState(), old = caps.postEffects === 'legacy', base = slug((p.file?.name || p.path.split('/').pop()!).replace(/\.\w+$/, '')) || 'picture', src = p.file ? await createImageBitmap(p.file) : await texCanvas(p.path); if (!src) throw new Error('That picture could not be read.');
  const strip = !p.file && src.height > src.width && await readJson(`${p.path}.mcmeta`).then((m) => m?.animation).catch(() => null), k = Math.min(1, 2048 / Math.max(src.width, src.height)), w = Math.max(1, Math.round(src.width * k)), h = strip ? w : Math.max(1, Math.round(src.height * k)), c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d')!.drawImage(src, 0, 0, src.width, strip ? src.width : src.height, 0, 0, w, h);
  const dir = `assets/${old ? 'minecraft' : meta!.namespace}/textures/effect/`, pre = old ? `${meta!.namespace}_` : ''; let n = pre + base; for (let i = 2; exists(`${dir}${n}.png`); i++) n = `${pre}${base}_${i}`;
  await apply([{ op: 'put', path: `${dir}${n}.png`, data: c.toDataURL('image/png').split(',')[1] }]); return { id: old ? n : `${meta!.namespace}:${n}`, w, h };
}
import { texCanvas } from '../core/three';
// One shared runner draws all the pictures, then the canvas is copied out.
let shared: Runner | null = null, line: Promise<any> = Promise.resolve(); const shots = new Map<string, Promise<string | null>>();
export const shot = (key: string, make: () => Promise<any>) => { let p = shots.get(key); if (!p) { p = new Promise((ok) => { line = line.then(async () => { try { const j = await make(); shared ||= new Runner(document.createElement('canvas')); shared.setScene(await sceneCanvas()); await shared.run(j, 0.5); const c = document.createElement('canvas'); c.width = 320; c.height = 180; c.getContext('2d')!.drawImage(shared.canvas, 0, 0, 320, 180); ok(c.toDataURL('image/webp', 0.85)); } catch (e) { console.warn(key, e); ok(null); } finally { for (const m of [drafts, virtual]) for (const k of m.keys()) if (k.includes('zz_preview')) m.delete(k); } }); }); shots.set(key, p); } return p; };
export function Shot({ k, make }: { k: string; make: () => Promise<any> }) { const v = useStore((s) => `${s.projectId}${s.meta?.version}`), [u, setU] = useState<string | null | undefined>(); useEffect(() => { let on = true; shot(v + k, make).then((x) => on && setU(x)); return () => { on = false; }; }, [k, v]); return u ? <img src={u} alt="" /> : <Sparkles className="none" />; }
const SHOW: Record<string, any> = { adjust: { Brightness: 1.15, Contrast: 1.35, Saturation: 1.7, Warmth: 0.3 } };
export const preview = async (list: Pick1[]) => { const ps: any[] = []; for (const [i, [id, set]] of list.entries()) { const r = await makeLook(find(id), `zz_preview_${i}`, set); for (const o of r.ops as any[]) o.text !== undefined ? drafts.set(o.path, o.text) : virtual.set(o.path, o.json); ps.push(r.pass); } return effectOf(ps); };
export const TemplateShot = ({ t }: { t: Template }) => <Shot k={`t:${t.id}`} make={() => preview(usable(t))} />;
/** Leaves out moving layers on versions whose effects cannot tell the time. */
export const usable = (t: Template): Pick1[] => t.layers.filter(([id]) => canAnimate() || !find(id).time || id === 'grain');
export const looks = () => LOOKS.filter((l) => !l.time || canAnimate() || l.id === 'grain');
export function Templates({ value, onPick }: { value?: string; onPick: (t: Template) => void }) { return <div className="looks">{TEMPLATES.map((t) => <button type="button" key={t.id} className={cx('look', value === t.id && 'on')} aria-pressed={value === t.id} onClick={() => onPick(t)}><span className="pic"><TemplateShot t={t} /></span><strong>{t.name}</strong><small>{t.note}</small></button>)}</div>; }
/** The gallery shown when adding a layer. */
export function LayerGallery({ close, onLook, onShader, onTemplate }: { close: () => void; onLook: (l: Look) => void; onShader: (s: string) => void; onTemplate: (t: Template) => void }) {
  const [g, setG] = useState('all'), [q, setQ] = useState(''), w = q.toLowerCase(), l = looks().filter((x) => (g === 'all' || x.group === g || q) && `${x.name} ${x.note}`.toLowerCase().includes(w)), sh = g === 'game' || q ? shaderList().filter((s) => nice(s).toLowerCase().includes(w) && !/blit/.test(s) && !s.startsWith(`${useStore.getState().meta!.namespace}`)) : [];
  return <Modal title="Add a layer" width={940} onClose={close}><div className="fxadd"><nav>{[['all', 'Everything'], ...GROUPS, ['templates', 'Templates'], ['game', 'From Minecraft']].map(([k, n]) => <button key={k} className={cx('li', g === k && !q && 'on')} onClick={() => { setG(k); setQ(''); }}>{n}</button>)}</nav><div><SearchBox value={q} onChange={setQ} placeholder="Search layers" />{g === 'templates' && !q ? <Templates onPick={onTemplate} /> : <div className="looks">{l.map((x) => <button key={x.id} className="look" onClick={() => onLook(x)}><span className="pic">{x.picture ? <ImagePlus size={30} /> : x.plain ? <Code size={30} /> : <Shot k={`l:${x.id}`} make={() => preview([[x.id, SHOW[x.id]]])} />}</span><strong>{x.name}</strong><small>{x.note}</small></button>)}{sh.map((s) => <button key={s} className="look" onClick={() => onShader(s)}><span className="pic"><Shot k={`s:${s}`} make={async () => effectOf([await newPass(s, st())])} /></span><strong>{nice(s)}</strong><small>Minecraft’s own shader</small></button>)}{!l.length && !sh.length && <p className="dim">No layer matches “{q}”.</p>}</div>}</div></div></Modal>;
}
