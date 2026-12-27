import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, X, Plus, Paintbrush, Wind } from 'lucide-react';
import { useStore, filesIn, go, nice, readJson, apply, run, statusOf } from '../core/store';
import { AssetCard, Btn, Empty, IB, SearchBox, Seg, StatusTag, Tex, VGrid, openMenu } from '../ui/kit';
import { assetMenu } from '../core/actions';
import { idToPath } from '../../shared/pack.js';
import { Gallery } from './Gallery';
import { pick } from '../ui/pick';
import { paintFrom } from '../texture/scene';

const tp = (t: string) => idToPath(t, 'textures/particle', '.png');
/** Plays a particle's frames the way the game does over its life. */
function Play({ f, size }: { f: string[]; size?: number }) { const [i, setI] = useState(0); useEffect(() => { if (f.length < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) return; const t = setInterval(() => setI((x) => x + 1), Math.max(70, 900 / f.length)); return () => clearInterval(t); }, [f.length]); const p = f[i % f.length]; return p ? <Tex path={tp(p)} key={size} style={size ? { width: size, height: size, objectFit: 'contain' } : undefined} /> : <Wind className="none" size={20} />; }
function Anim({ path }: { path: string }) { const rev = useStore((s) => s.rev), [f, setF] = useState<string[]>([]); useEffect(() => { readJson(path).then((j) => setF(j?.textures || [])); }, [path, rev]); return <Play f={f} />; }
export function Particles({ arg }: { arg?: string }) {
  const rev = useStore((s) => s.rev), all = useMemo(() => filesIn('particle').filter((f) => f.includes('/particles/') && f.endsWith('.json')), [rev]), [tab, setTab] = useState('p'), [q, setQ] = useState(''), sel = arg && all.includes(arg) ? arg : null, [fr, setFr] = useState<string[]>([]);
  useEffect(() => { if (sel) readJson(sel).then((j) => setFr(j?.textures || [])); }, [sel, rev]);
  const tabs = all.length > 0 && <Seg value={tab} onChange={setTab} options={[['p', 'Particles'], ['t', 'Textures']]} />; if (!all.length || (tab === 't' && !sel)) return <><div style={{ padding: tabs ? '12px 28px 0' : 0 }}>{tabs}</div><Gallery cat="particle" /></>;
  const save = (l: string[]) => { setFr(l); run(async () => apply([{ op: 'put', path: sel!, json: { ...await readJson(sel!), textures: l } }])); }, move = (i: number, d: number) => { const l = [...fr], [x] = l.splice(i, 1); l.splice(i + d, 0, x); save(l); };
  const w = q.toLowerCase().split(/[\s_]+/).filter(Boolean), show = all.filter((f) => w.every((x) => f.includes(x)));
  return <div className="ed" style={{ gridTemplateColumns: sel ? 'minmax(0,1fr) 340px' : '1fr' }}><div style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}><div style={{ padding: '20px 28px 12px' }}><div className="head" style={{ marginBottom: 12 }}><div className="grow"><h1>Particles</h1><p>Choose which images each particle shows, and in what order.</p></div></div><div className="row wrap"><SearchBox value={q} onChange={setQ} placeholder="Search particles" style={{ width: 260 }} />{!sel && tabs}</div></div>
    <VGrid items={show} size={104} id={(f) => f} empty={<Empty icon={Wind} title="No particles found" />} render={(f) => <AssetCard on={f === sel} path={f} name={nice(f)} onOpen={() => go('particles', f)} onMenu={(e) => openMenu(e, assetMenu(f).filter((m) => m && m.label !== 'Duplicate as new…'))}><Anim path={f} /></AssetCard>} /></div>
    {sel && <aside className="pane r"><section className="sec"><header><h3>{nice(sel)}</h3><StatusTag s={statusOf(sel)} /><IB sm icon={X} title="Close" onClick={() => go('particles')} /></header><div className="slot" style={{ aspectRatio: '16/10' }}><Play f={fr} size={112} /></div></section>
      <section className="sec"><header><h3>Images in order</h3></header>{fr.map((t, i) => <div key={i} className="li" style={{ cursor: 'default' }}><Tex path={tp(t)} style={{ width: 28, height: 28, objectFit: 'contain' }} /><span className="grow trunc small">{nice(t)}</span><IB sm icon={ArrowLeft} title="Earlier" disabled={!i} onClick={() => move(i, -1)} /><IB sm icon={ArrowRight} title="Later" disabled={i === fr.length - 1} onClick={() => move(i, 1)} /><IB sm icon={Paintbrush} title="Paint" onClick={() => paintFrom(tp(t), { back: { page: 'particles', arg: sel, label: nice(sel) } })} /><IB sm icon={X} title="Remove" onClick={() => save(fr.filter((_, k) => k !== i))} /></div>)}{!fr.length && <p className="small dim">Minecraft draws this particle from a block or item, or it has no image.</p>}
        <Btn icon={Plus} onClick={() => run(async () => { const v = await pick({ title: 'Which image should it show?', kinds: ['texture'], skip: (f) => !f.includes('/textures/particle/') }); if (v) save([...fr, v.path.replace(/^assets\/([^/]+)\/textures\/particle\/(.+)\.png$/, '$1:$2')]); })}>Add image</Btn></section></aside>}</div>;
}
