// One friendly picker for textures, items, blocks and models. Always shows pictures, never a list of file names.
import { useEffect, useMemo, useState } from 'react';
import { create } from 'zustand';
import { SearchX, Upload } from 'lucide-react';
import { Modal, SearchBox, Seg, VGrid, Empty, Tex, Icon3D, Btn } from './kit';
import { useStore, filesIn, allFiles, statusOf, nice, pickFiles } from '../core/store';
import { blockIcon, blockTint, itemModel } from '../core/resolve';
import { itemIds } from '../core/items';

export type Kind = 'texture' | 'item' | 'block' | 'model';
export interface Picked { kind: Kind | 'file'; id: string; path: string; file?: File }
interface Req { title: string; kinds: Kind[]; upload?: boolean; group?: string; skip?: (p: string) => boolean; done: (p: Picked | null) => void }
const useReq = create<{ r: Req | null }>(() => ({ r: null }));
export const pick = (o: Omit<Req, 'done'>) => new Promise<Picked | null>((done) => useReq.setState({ r: { ...o, done } }));
const NAME: Record<Kind, string> = { texture: 'Textures', item: 'Items', block: 'Blocks', model: '3D models' };
const GROUPS: [string, string, RegExp][] = [['all', 'All', /./], ['item', 'Items', /\/textures\/items?\//], ['block', 'Blocks', /\/textures\/blocks?\//], ['entity', 'Mobs', /\/textures\/entity\//], ['gui', 'Interface', /\/textures\/gui\//]];
export function Picks() { const r = useReq((s) => s.r); return r ? <View key={r.title + r.kinds.join()} r={r} /> : null; }
function View({ r }: { r: Req }) {
  const [k, setK] = useState<Kind>(r.kinds[0]), [q, setQ] = useState(''), [g, setG] = useState(r.group || 'all'), [mine, setMine] = useState(false), [items, setItems] = useState<string[]>([]), caps = useStore((s) => s.caps); useEffect(() => { itemIds().then(setItems); }, []);
  const end = (p: Picked | null) => { useReq.setState({ r: null }); r.done(p); };
  const list = useMemo((): Picked[] => (k === 'item' ? items.map((id) => ({ kind: k, id, path: caps.customItems === 'items' ? `assets/minecraft/items/${id}.json` : `assets/minecraft/models/item/${id}.json` })) : k === 'block' ? filesIn('blockstates').filter((f) => f.endsWith('.json')).map((path) => ({ kind: k, id: path.split('/').pop()!.slice(0, -5), path })) : k === 'model' ? filesIn('models').map((path) => ({ kind: k, id: path.replace(/^assets\/([^/]+)\/models\/(.+)\.json$/, '$1:$2'), path })) : allFiles().filter((f) => f.endsWith('.png') && GROUPS.find((x) => x[0] === g)![2].test(f)).map((path) => ({ kind: k, id: path.replace(/^assets\/([^/]+)\/textures\/(.+)\.png$/, '$1:$2'), path }))).filter((x) => !r.skip?.(x.path)), [k, items, g]);
  const w = q.toLowerCase().split(/[\s_]+/).filter(Boolean), show = list.filter((x) => (!mine || statusOf(x.path) !== 'original') && w.every((y) => (k === 'texture' ? x.path : x.id).toLowerCase().includes(y))).sort((a, b) => w.length ? a.id.split('/').pop()!.length - b.id.split('/').pop()!.length : 0);
  return <Modal title={r.title} width={820} onClose={() => end(null)}><div className="row wrap"><SearchBox value={q} onChange={setQ} placeholder={`Search ${NAME[k].toLowerCase()}`} style={{ flex: 1, minWidth: 200 }} />{r.kinds.length > 1 && <Seg value={k} onChange={setK} options={r.kinds.map((x) => [x, NAME[x]])} />}{r.upload && <Btn icon={Upload} onClick={async () => { const [file] = await pickFiles('image/*'); if (file) end({ kind: 'file', id: file.name.replace(/\.[^.]+$/, ''), path: '', file }); }}>From computer</Btn>}</div>
    <div className="row wrap">{k === 'texture' && <Seg value={g} onChange={setG} options={GROUPS.map(([a, b]) => [a, b])} />}<Seg value={mine} onChange={setMine} options={[[false, 'Everything'], [true, 'Yours']]} /><span className="faint small end num">{show.length.toLocaleString()}</span></div>
    <div style={{ height: '54vh', display: 'flex', margin: '0 -18px -18px' }}><VGrid items={show} size={84} extra={40} id={(x) => x.path} empty={<Empty icon={SearchX} title={mine ? 'Nothing of yours here yet' : 'Nothing found'}>{mine ? 'Things you change or add show up here.' : 'Try a shorter search.'}</Empty>} render={(x) => <button className="card" title={x.id} onClick={() => end(x)}><div className={`slot st-${statusOf(x.path)}`}>{k === 'texture' ? <Tex path={x.path} /> : k === 'item' ? <Icon3D k={`i:${x.id}`} parts={() => itemModel(x.id)} /> : k === 'block' ? <Icon3D k={`b:${x.path}`} tint={blockTint(x.path)} parts={() => blockIcon(x.path)} /> : <Icon3D k={x.path} parts={async () => [{ model: x.id }]} />}</div><div className="nm">{nice(x.path)}</div></button>} /></div></Modal>;
}
