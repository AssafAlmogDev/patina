import { useEffect, useRef, useState } from 'react';
import { Palette, Keyboard, Check } from 'lucide-react';
import { ACCENTS, setPref, usePrefs, party } from '../core/prefs';
import { setTheme, useStore } from '../core/store';
import { Btn, IB, Seg, Toggle } from './kit';

/** Everything about how Patina looks and feels, one click away. */
export function Design({ keys }: { keys: () => void }) {
  const [open, setOpen] = useState(false), p = usePrefs(), theme = useStore((s) => s.theme), ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!open) return; const d = (e: PointerEvent) => { if (!ref.current?.contains(e.target as any)) setOpen(false); }, k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); }; addEventListener('pointerdown', d); addEventListener('keydown', k); return () => { removeEventListener('pointerdown', d); removeEventListener('keydown', k); }; }, [open]);
  return <div ref={ref} style={{ position: 'relative' }}><IB icon={Palette} title="Look and feel" on={open} onClick={() => setOpen(!open)} />{open && <div className="pop" role="dialog" aria-label="Look and feel">
    <div className="col"><h3>Colour</h3><div className="accs">{ACCENTS.map(([id, n, c]) => <button key={id} title={n} aria-label={n} aria-pressed={p.accent === id} style={{ background: c }} onClick={() => setPref({ accent: id })}>{p.accent === id && <Check size={17} strokeWidth={3} />}</button>)}</div></div>
    <div className="row"><h3 className="grow">Theme</h3><Seg value={theme} onChange={setTheme} options={[['dark', 'Dark'], ['light', 'Light']]} /></div>
    <div className="row"><h3 className="grow">Size</h3><Seg value={p.scale} onChange={(scale) => setPref({ scale })} options={[[0.9, 'Small'], [1, 'Normal'], [1.15, 'Large'], [1.3, 'Huge']]} /></div>
    <div className="row"><h3 className="grow">Right click paints with</h3><Seg value={p.right} onChange={(right) => setPref({ right })} options={[['erase', 'Eraser'], ['second', '2nd colour']]} /></div>
    <Toggle checked={p.slots} onChange={(slots) => setPref({ slots })}>Show item slots on menu textures</Toggle><Toggle checked={p.slotItems} onChange={(slotItems) => setPref({ slotItems })}>Fill the slots with sample items</Toggle>
    <Toggle checked={p.party} onChange={(v) => { setPref({ party: v }); if (v) party(); }}>Celebrate with pixel confetti</Toggle>
    <Btn icon={Keyboard} onClick={() => { setOpen(false); keys(); }}>All shortcuts</Btn></div>}</div>;
}
