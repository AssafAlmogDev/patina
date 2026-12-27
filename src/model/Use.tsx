import { Sword, Grid3x3, Package, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Modal, Icon3D, Toggle, Btn } from '../ui/kit';
import { pick, type Picked } from '../ui/pick';
import { useAs } from './add';
import { modelId } from './io';
import { go, nice, oops, useStore } from '../core/store';

/** Puts a finished model in the game: instead of an item, instead of a block, or as something new. */
export function UseModel({ path, close }: { path: string; close: () => void }) {
  const caps = useStore((s) => s.caps), [t, setT] = useState<Picked | null>(null), [both, setBoth] = useState(true), [busy, setBusy] = useState(false);
  const choose = async (kind: 'item' | 'block') => { const p = await pick({ title: kind === 'item' ? 'Which item should look like this?' : 'Which block should look like this?', kinds: [kind] }); if (p) setT(p); };
  const Row = ({ I, a, b, f, off }: any) => <button className="li big" disabled={off} style={off ? { opacity: 0.5 } : undefined} onClick={f}><span className="badge"><I size={20} /></span><span className="grow"><strong>{a}</strong><br /><span className="dim small">{b}</span></span><ChevronRight size={16} className="faint" /></button>;
  return <Modal title="Use this model in the game" width={540} onClose={close} footer={t ? <><Btn onClick={() => setT(null)}>Back</Btn><Btn pri disabled={busy} onClick={() => { setBusy(true); useAs(path, t, both).then(close, (e) => { oops(e); setBusy(false); }); }}>Replace {nice(t.id).toLowerCase()}</Btn></> : undefined}>
    {t ? <><div className="row" style={{ justifyContent: 'center', gap: 18, padding: 8 }}><div className="slot" style={{ width: 110 }}><Icon3D k={`${t.kind}:${t.id}:was`} parts={async () => t.kind === 'item' ? (await import('../core/resolve')).itemModel(t.id) : (await import('../core/resolve')).blockIcon(t.path)} /></div><ChevronRight size={26} style={{ color: 'var(--acc)' }} /><div className="slot" style={{ width: 110 }}><Icon3D k={`use:${path}`} parts={async () => [{ model: modelId(path) }]} /></div></div><p className="dim" style={{ textAlign: 'center' }}>Every {nice(t.id).toLowerCase()} in the game will look like {nice(path)}. You can undo this.</p>{t.kind === 'block' && <Toggle checked={both} onChange={setBoth}>Change how it looks in the inventory too</Toggle>}</>
      : <div className="col" style={{ gap: 6 }}><Row I={Sword} a="Make a custom item" b={caps.customItems === 'none' ? 'Needs Minecraft 1.9 or newer' : 'The normal item stays as it is. Yours appears with a command, by text, number or switch.'} off={caps.customItems === 'none'} f={() => { close(); go('custom', `new:${modelId(path)}`); }} /><Row I={Package} a="Replace an item" b="Pick any item from the list. It looks like this everywhere." f={() => choose('item')} /><Row I={Grid3x3} a="Replace a block" b="Pick any block from the list. Placed blocks look like this." f={() => choose('block')} /></div>}</Modal>;
}
