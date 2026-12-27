import { useMemo, useState, type ReactNode } from 'react';
import { Plus, SearchX } from 'lucide-react';
import { useStore, filesIn, statusOf, nice, run } from '../core/store';
import { AssetCard, VGrid, Tex, SearchBox, Seg, Btn, Empty, openMenu, useDrop } from '../ui/kit';
import { assetMenu, openAsset, replaceImage } from '../core/actions';
import { CATEGORIES } from '../../shared/pack.js';

const BLURB: Record<string, string> = { entity: 'Skins for mobs, chests, boats and more. Open one and paint straight on the 3D mob.', gui: 'Menus, buttons, hotbar and inventory screens.', painting: 'Every painting, at its real proportions.', environment: 'Sun, moon, clouds, rain and the colour maps that tint grass and leaves.', effect: 'Status effect icons, overlays and other small images.' };
const group = (f: string) => { const p = f.split('/'); return p.slice(4, -1).join('/') || p[3]; };
function Dropable({ path, children }: { path: string; children: ReactNode }) { const r = useDrop((f) => { const i = f.find((x) => x.type.startsWith('image/')); if (i) run(() => replaceImage(path, i)); }); return <div ref={r} style={{ display: 'grid' }}>{children}</div>; }
export function Gallery({ cat, title, onNew }: { cat: string | string[]; title?: string; onNew?: () => void }) {
  const rev = useStore((s) => s.rev), cats = Array.isArray(cat) ? cat : [cat], [q, setQ] = useState(''), [st, setSt] = useState('all'), [c, setC] = useState('all'), [g, setG] = useState('');
  const all = useMemo(() => (c === 'all' ? cats : [c]).flatMap(filesIn).filter((f) => f.endsWith('.png')), [rev, c, cat]);
  const groups = useMemo(() => c === 'all' && cats.length > 1 ? [] : [...new Set(all.map(group))].sort(), [all]);
  const n = useMemo(() => { const n = { all: all.length, modified: 0, new: 0 } as any; for (const f of all) n[statusOf(f)] = (n[statusOf(f)] || 0) + 1; return n; }, [all]);
  const items = useMemo(() => { const w = q.toLowerCase().split(/[\s_]+/).filter(Boolean); return all.filter((f) => (st === 'all' || statusOf(f) === st) && (!g || group(f) === g) && w.every((x) => f.toLowerCase().includes(x))); }, [all, q, st, g]);
  const names = new Map(CATEGORIES), wide = cats[0] === 'painting' || cats[0] === 'gui';
  return <><div style={{ padding: '20px 28px 12px' }}><div className="head" style={{ marginBottom: 12 }}><div className="grow"><h1>{title || names.get(cats[0])}</h1>{!title && BLURB[cats[0]] && <p>{BLURB[cats[0]]}</p>}</div><Btn pri icon={Plus} onClick={onNew || (() => run(async () => (await import('../texture/TexturePage')).newTexture(cats[0] === 'effect' || cats[0] === 'environment' ? undefined : cats[0])))}>New texture</Btn></div>
    <div className="row wrap"><SearchBox value={q} onChange={setQ} placeholder="Search textures" style={{ width: 260 }} /><Seg value={st} onChange={setSt} options={[['all', <>All <span className="n">{n.all}</span></>], ['modified', <>Modified <span className="n">{n.modified}</span></>], ['new', <>New <span className="n">{n.new}</span></>]]} />{cats.length > 1 && <select className="in" style={{ width: 190 }} aria-label="Category" value={c} onChange={(e) => { setC(e.target.value); setG(''); }}><option value="all">Every category</option>{cats.map((x) => <option key={x} value={x}>{x === 'fonts' ? 'Font images' : names.get(x)}</option>)}</select>}{groups.length > 1 && <select className="in" style={{ width: 210 }} aria-label="Folder" value={g} onChange={(e) => setG(e.target.value)}><option value="">All groups</option>{groups.map((x) => <option key={x} value={x}>{x.replace(/[/_]/g, ' ')}</option>)}</select>}</div></div>
    <VGrid items={items} size={wide ? 132 : 104} id={(f) => f} empty={<Empty icon={SearchX} title={st === 'all' ? 'No textures found' : `Nothing ${st} here yet`}>{st === 'all' ? 'Try a shorter search.' : 'Textures you change or add show up here.'}</Empty>} render={(f) => <Dropable path={f}><AssetCard path={f} name={nice(f)} onOpen={() => openAsset(f)} onMenu={(e) => openMenu(e, assetMenu(f))}><Tex path={f} /></AssetCard></Dropable>} /></>;
}
