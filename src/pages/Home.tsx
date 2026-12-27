import { useEffect, useMemo, useState } from 'react';
import { Plus, FolderInput, Trash2, Copy, Sun, Moon, FolderOpen, MoreHorizontal } from 'lucide-react';
import { api } from '../core/api';
import { useStore, setTheme, oops, run, pickFiles, toast } from '../core/store';
import { Btn, IB, Modal, Field, Bar, Empty, confirm, openMenu, Toggle, useDrop } from '../ui/kit';
import { Logo } from '../App';

/** Makes sure a Minecraft version is available locally, reporting progress. */
export async function prepare(v: string, on: (p: number, m: string) => void) {
  for (;;) { const j = await api('POST', `versions/${v}/prepare`); on(j.progress, j.message); if (j.state === 'done') return; if (j.state === 'error') throw new Error(j.message); await new Promise((r) => setTimeout(r, 200)); }
}
export function VersionPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [l, setL] = useState<any[]>([]), [snap, setSnap] = useState(false);
  useEffect(() => { api('GET', 'versions').then((x) => { setL(x); if (!value) onChange(x.find((v: any) => v.type === 'release')?.id); }).catch(oops); }, []);
  const show = l.filter((v) => snap || v.type === 'release' || v.id === value);
  return <><Field label="Minecraft version" hint={l.length ? (l.find((v) => v.id === value)?.ready ? 'Already on this computer.' : 'The original assets will be downloaded from Mojang once.') : 'Loading versions…'}><select className="in" value={value} onChange={(e) => onChange(e.target.value)}>{show.map((v) => <option key={v.id} value={v.id}>{v.id}{v.type !== 'release' ? ' (snapshot)' : ''}{v.ready ? '' : ' – download'}</option>)}</select></Field><Toggle checked={snap} onChange={setSnap}><span className="small dim">Show snapshots</span></Toggle></>;
}
function NewProject({ file, close }: { file?: File; close: () => void }) {
  const [name, setName] = useState(file ? file.name.replace(/\.zip$/i, '') : 'My pack'), [desc, setDesc] = useState(''), [v, setV] = useState(''), [busy, setBusy] = useState<{ p: number; m: string } | null>(null), [info, setInfo] = useState<any>(null);
  useEffect(() => { if (file) api('POST', 'inspect', file).then((r) => { setInfo(r); if (r.suggested) setV(r.suggested); if (typeof r.description === 'string') setDesc(r.description); }).catch((e) => { oops(e); close(); }); }, []);
  const create = async () => {
    setBusy({ p: 0, m: 'Starting' });
    try {
      await prepare(v, (p, m) => setBusy({ p, m }));
      const { id } = await api('POST', 'projects', { name, version: v, description: desc });
      if (file) { setBusy({ p: 1, m: 'Importing your pack' }); const r = await api('POST', `p/${id}/import`, file); toast(`Imported ${r.added.toLocaleString()} files${r.skipped.length ? `, skipped ${r.skipped.length}` : ''}`, 'ok'); }
      location.hash = `#/${id}/overview`; close();
    } catch (e) { oops(e); setBusy(null); }
  };
  return <Modal title={file ? 'Import resource pack' : 'New project'} onClose={() => !busy && close()} footer={<><Btn disabled={!!busy} onClick={close}>Cancel</Btn><Btn pri disabled={!!busy || !v || !name.trim() || (file && !info)} onClick={create}>{file ? 'Import pack' : 'Create project'}</Btn></>}>
    {busy ? <div className="col" style={{ padding: '18px 0' }}><span>{busy.m}</span><Bar v={busy.p} /></div> : <>
      {info && <div className="note">{info.count.toLocaleString()} files found{info.format ? `, pack format ${info.format[0]}` : ''}. {info.suggested ? `Made for around Minecraft ${info.suggested}.` : 'Choose the version it was made for.'}</div>}
      <Field label="Pack name"><input className="in" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && v && create()} /></Field>
      <Field label="Description" hint="Shown under the name in Minecraft’s resource pack list."><input className="in" value={desc} onChange={(e) => setDesc(e.target.value)} /></Field><VersionPicker value={v} onChange={setV} /></>}</Modal>;
}
export function Home({ open }: { open?: string }) {
  const [l, setL] = useState<any[] | null>(null), [dlg, setDlg] = useState<{ file?: File } | null>(null), [load, setLoad] = useState<{ name: string; p: number; m: string } | null>(null); const theme = useStore((s) => s.theme);
  const refresh = () => api('GET', 'projects').then(setL).catch((e) => { setL([]); oops(e); }); useEffect(() => { refresh(); }, []);
  const drop = useDrop((f) => { const z = f.find((x) => /\.zip$/i.test(x.name)); z ? setDlg({ file: z }) : toast('Drop a resource pack ZIP here to open it.', 'info'); });
  const start = async (p: any) => { try { setLoad({ name: p.name, p: 0, m: 'Opening' }); await prepare(p.version, (n, m) => setLoad({ name: p.name, p: n, m })); location.hash = `#/${p.id}/overview`; setLoad(null); } catch (e) { oops(e); setLoad(null); } };
  useEffect(() => { const p = open && l?.find((x) => x.id === open); if (p) start(p); }, [open, l]);
  const ago = useMemo(() => { const f = new Intl.RelativeTimeFormat('en', { numeric: 'auto' }); return (t: number) => { const m = (t - Date.now()) / 6e4; return m > -60 ? f.format(Math.round(m), 'minute') : m > -1440 ? f.format(Math.round(m / 60), 'hour') : f.format(Math.round(m / 1440), 'day'); }; }, []);
  return <div ref={drop} style={{ height: '100%', overflow: 'auto' }}><div style={{ maxWidth: 1040, margin: '0 auto', padding: '34px 28px' }}>
    <header className="row" style={{ marginBottom: 40 }}><Logo s={30} /><span style={{ font: '500 27px/1 var(--pix)' }}>Patina</span><span className="end" /><IB icon={theme === 'dark' ? Sun : Moon} title="Switch theme" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} /></header>
    <div className="head"><div className="grow"><h1>Your resource packs</h1></div><Btn icon={FolderInput} onClick={async () => { const [f] = await pickFiles('.zip'); if (f) setDlg({ file: f }); }}>Import pack</Btn><Btn pri icon={Plus} onClick={() => setDlg({})}>New project</Btn></div>
    {l && !l.length && <div className="box" style={{ height: 320 }}><Empty icon={FolderOpen} title="Start your first pack" actions={<Btn pri big icon={Plus} onClick={() => setDlg({})}>New project</Btn>}>Pick a Minecraft version and every original texture, sound and model is ready to edit. You can also drop an existing pack ZIP here.</Empty></div>}
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(290px,1fr))', gap: 10 }}>{l?.map((p) => { const menu = (e: any) => openMenu(e, [{ label: 'Open', icon: FolderOpen, run: () => start(p) }, { label: 'Duplicate', icon: Copy, run: () => run(async () => { await api('POST', `p/${p.id}/duplicate`); refresh(); }) }, null, { label: 'Delete project', icon: Trash2, bad: true, run: () => run(async () => { if (await confirm(`Delete “${p.name}”?`, 'The project and all of its edits will be permanently deleted. Packs you already exported to Minecraft are not touched.', 'Delete project')) { await api('DELETE', `p/${p.id}`); refresh(); } }) }]);
      return <div key={p.id} className="card" style={{ flexDirection: 'row', alignItems: 'center', gap: 13, background: 'var(--panel)', borderColor: 'var(--line)' }} role="button" tabIndex={0} onClick={() => start(p)} onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && start(p)} onContextMenu={menu}><div className="slot" style={{ width: 64, flex: 'none' }}>{p.hasIcon ? <img src={`/api/p/${p.id}/file/pack.png?v=${p.modified}`} alt="" style={{ width: '100%', height: '100%' }} /> : <Logo s={34} />}</div><div className="grow"><h2 className="trunc">{p.name}</h2><div className="dim small">Minecraft {p.version}</div><div className="faint small">Edited {ago(p.modified)}</div></div><IB icon={MoreHorizontal} title="Project options" onClick={menu} /></div>; })}</div>
  </div>{dlg && <NewProject {...dlg} close={() => setDlg(null)} />}{load && <Modal title={load.name} onClose={() => {}}><span>{load.m}</span><Bar v={load.p} /></Modal>}</div>;
}
