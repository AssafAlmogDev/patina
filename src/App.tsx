import { Component, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { PanelLeft, Search, Sun, Moon, Loader, Check, Upload, Home as HomeIcon, TriangleAlert, PackageCheck } from 'lucide-react';
import { useStore, go, setTheme, allFiles, nice, toast, run, reload } from './core/store';
import { PAGES } from './pages/registry';
import { Overlays, IB, Btn, cx, Tex, StatusTag, Empty } from './ui/kit';
import { Home } from './pages/Home';
import { openAsset } from './core/actions';
import { categoryOf, CATEGORIES } from '../shared/pack.js';
import { importInto } from './core/importer';
import { ImportDialog } from './ui/Import';
import { Picks } from './ui/pick';
import { Places } from './texture/Place';
import { Design } from './ui/Design';
import { Shortcuts } from './texture/Tools';

export const Logo = ({ s = 22 }) => <svg width={s} height={s} viewBox="0 0 8 8" shapeRendering="crispEdges" aria-hidden><path fill="var(--acc)" d="M1 0h6v1h1v6H7v1H1V7H0V1h1z" /><path fill="var(--new)" d="M2 2h3v1H4v1H2zM5 5h1v1H5zM3 6h1v1H3zM6 1h1v1H6z" /></svg>;

class Guard extends Component<{ children: ReactNode; k: string }, { err: any }> {
  state = { err: null as any };
  static getDerivedStateFromError(err: any) { return { err }; }
  componentDidUpdate(p: any) { if (p.k !== this.props.k && this.state.err) this.setState({ err: null }); }
  render() { return this.state.err ? <Empty icon={TriangleAlert} title="This editor ran into a problem" actions={<Btn pri onClick={() => this.setState({ err: null })}>Try again</Btn>}>{String(this.state.err.message || this.state.err)}. Your saved work is safe.</Empty> : this.props.children; }
}

function Palette({ close }: { close: () => void }) {
  const [q, setQ] = useState(''), [i, setI] = useState(0), list = useRef<HTMLDivElement>(null);
  const names = useMemo(() => new Map(CATEGORIES), []);
  const hits = useMemo(() => {
    const w = q.toLowerCase().trim().split(/[\s_]+/).filter(Boolean);
    const pages = PAGES.filter((p) => w.every((x) => p.title.toLowerCase().includes(x))).map((p) => ({ k: p.id, page: p as any, path: '' }));
    if (!w.length) return pages;
    const s: [number, string][] = [];
    for (const f of allFiles()) { if (f.endsWith('.mcmeta')) continue; const l = f.toLowerCase(); if (!w.every((x) => l.includes(x))) continue; const b = l.slice(l.lastIndexOf('/') + 1).replace(/\.[^.]+$/, ''); s.push([(b === w.join('_') ? 0 : b.startsWith(w[0]) ? 1 : w.every((x) => b.includes(x)) ? 2 : 3) * 1000 + (f.endsWith('.png') ? 0 : 200) + b.length, f]); }
    return [...pages, ...s.sort((a, b) => a[0] - b[0]).slice(0, 60).map(([, f]) => ({ k: f, path: f, page: null as any }))];
  }, [q]);
  useEffect(() => setI(0), [q]); useEffect(() => { list.current?.children[i]?.scrollIntoView({ block: 'nearest' }); }, [i]);
  const pick = (h: any) => { close(); if (!h) return; h.page ? go(h.page.id) : openAsset(h.path); };
  return <div className="scrim" style={{ placeItems: 'start center', paddingTop: '11vh' }} onPointerDown={(e) => e.target === e.currentTarget && close()}>
    <div className="modal" role="dialog" aria-label="Search" style={{ '--w': '620px' } as any} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') close(); if (e.key === 'ArrowDown') { e.preventDefault(); setI(Math.min(hits.length - 1, i + 1)); } if (e.key === 'ArrowUp') { e.preventDefault(); setI(Math.max(0, i - 1)); } if (e.key === 'Enter') pick(hits[i]); }}>
      <div className="srch" style={{ padding: 10 }}><Search size={16} style={{ left: 20 }} /><input autoFocus className="in" style={{ height: 40, fontSize: 15, paddingLeft: 36 }} aria-label="Search everything" placeholder="Find any texture, model, sound or page" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <div ref={list} style={{ overflow: 'auto', padding: '0 8px 8px' }}>{hits.map((h, n) => <button key={h.k} className={cx('li', n === i && 'on')} onPointerMove={() => setI(n)} onClick={() => pick(h)}>
        <span style={{ width: 24, height: 24, display: 'grid', placeItems: 'center', flex: 'none' }}>{h.page ? <h.page.icon size={17} /> : h.path.endsWith('.png') ? <Tex path={h.path} style={{ width: 24, height: 24, objectFit: 'contain' }} /> : (() => { const P = PAGES.find((p) => p.cats?.includes(categoryOf(h.path)))?.icon || Search; return <P size={16} className="faint" />; })()}</span>
        <span className="grow trunc">{h.page ? h.page.title : nice(h.path)}</span><span className="faint small trunc" style={{ maxWidth: 260 }}>{h.page ? 'Page' : `${names.get(categoryOf(h.path))}, ${h.path.split('/').slice(3, -1).join(' / ') || h.path.split('/')[2]}`}</span></button>)}
        {!hits.length && <p className="dim" style={{ padding: 16, textAlign: 'center' }}>Nothing matches “{q}”.</p>}</div></div></div>;
}

export function App() {
  const { meta, route, theme, projectId, saving, overlay } = useStore();
  const [min, setMin] = useState(() => localStorage.getItem('side') === '1'), [pal, setPal] = useState(false), [keys, setKeys] = useState(false), [imp, setImp] = useState(false), [drag, setDrag] = useState(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (useStore.getState().meta) setPal((p) => !p); } };
    let n = 0; const has = (e: DragEvent) => e.dataTransfer?.types.includes('Files');
    const en = (e: DragEvent) => { if (has(e) && useStore.getState().meta) { n++; setDrag(true); } }, lv = (e: DragEvent) => { if (has(e) && --n <= 0) { n = 0; setDrag(false); } }, ov = (e: DragEvent) => { if (has(e)) e.preventDefault(); };
    const dr = (e: DragEvent) => { n = 0; setDrag(false); if (e.dataTransfer?.files.length) { e.preventDefault(); setImp(false); if (useStore.getState().meta) run(() => importInto([...e.dataTransfer!.files])); } };
    const dd = () => { n = 0; setDrag(false); };
    addEventListener('keydown', k, true); addEventListener('dragenter', en); addEventListener('dragleave', lv); addEventListener('dragover', ov); addEventListener('drop', dr); addEventListener('patina-dropped', dd);
    return () => { removeEventListener('keydown', k, true); removeEventListener('dragenter', en); removeEventListener('dragleave', lv); removeEventListener('dragover', ov); removeEventListener('drop', dr); removeEventListener('patina-dropped', dd); };
  }, []);
  useEffect(() => { document.title = meta ? `${meta.name} – Patina` : 'Patina'; }, [meta?.name]);
  const page = PAGES.find((p) => p.id === route.page) || PAGES[0];
  if (!meta || route.page === 'home') return <><Home open={route.arg} /><Overlays /></>;
  const changed = [...overlay.keys()].filter((f) => !f.endsWith('.mcmeta')).length;
  const groups = [...new Set(PAGES.map((p) => p.group))];
  return <div className="app">
    <aside className={cx('side', min && 'min')}><button className="brand" title="All projects" onClick={() => go('home')}><Logo />{!min && <span>Patina</span>}</button>
      <nav aria-label="Editors">{groups.map((g) => <div key={g}>{g && <div className="grp">{g}</div>}{PAGES.filter((p) => p.group === g).map((p) => <button key={p.id} className={cx('ni', p === page && 'on')} aria-current={p === page ? 'page' : undefined} title={p.title} onClick={() => go(p.id)}><p.icon size={17} /><span>{p.title}</span>{p.id === 'export' && changed > 0 && !min && <span className="ct">{changed}</span>}</button>)}</div>)}</nav></aside>
    <div className="main"><header className="top"><IB icon={PanelLeft} title="Collapse sidebar" onClick={() => { setMin(!min); localStorage.setItem('side', min ? '0' : '1'); }} />
      <button className="btn ghost" title="All projects" onClick={() => go('home')}><HomeIcon size={15} /><span className="trunc" style={{ maxWidth: 200 }}>{meta.name}</span></button><button className="tag" style={{ border: 0, cursor: 'pointer' }} title="Change Minecraft version" onClick={() => go('settings')}>{meta.version}</button>
      <div className="grow" style={{ display: 'grid', placeItems: 'center' }}><button className="palbtn" onClick={() => setPal(true)}><Search size={15} /><span className="grow trunc" style={{ textAlign: 'left' }}>Search everything</span><kbd>Ctrl K</kbd></button></div>
      <span className="row small faint" aria-live="polite">{saving ? <><Loader size={13} />Saving</> : <><Check size={13} />Saved</>}</span>
      <IB icon={theme === 'dark' ? Sun : Moon} title={theme === 'dark' ? 'Light theme' : 'Dark theme'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} /><Design keys={() => setKeys(true)} /><Btn icon={Upload} title="Add models, textures, sounds or a whole pack" onClick={() => setImp(true)}>Import</Btn><Btn icon={PackageCheck} onClick={() => go('export')}>Export</Btn></header>
      <main className="view" key={page.id}><Guard k={page.id + projectId}><Suspense fallback={<Empty icon={Loader} title="Opening" />}><page.view arg={route.arg} key={projectId!} /></Suspense></Guard></main></div>
    {pal && <Palette close={() => setPal(false)} />}{drag && <div className="drop">Drop to add to your pack</div>}{imp && <ImportDialog close={() => setImp(false)} />}{keys && <Shortcuts close={() => setKeys(false)} />}<Picks /><Places /><Overlays /></div>;
}
export { toast, reload };
