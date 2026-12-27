import { Pencil, Eraser, PaintBucket, Pipette, Slash, Square, Circle, Blend, SunMoon, Grip, BoxSelect, Wand, Move } from 'lucide-react';
import { usePaint, setPaint, type Tool } from './ops';
import { IB, Slider, Toggle, Modal, Seg } from '../ui/kit';
import { usePrefs, setPref } from '../core/prefs';

export const TOOLS: [Tool, any, string, string][] = [['pencil', Pencil, 'Pencil', 'b'], ['eraser', Eraser, 'Eraser', 'e'], ['fill', PaintBucket, 'Fill', 'g'], ['picker', Pipette, 'Colour picker', 'i'], ['shade', SunMoon, 'Lighten / darken', 'u'], ['dither', Grip, 'Dither brush', 'd'], ['line', Slash, 'Line', 'l'], ['rect', Square, 'Rectangle', 'r'], ['ellipse', Circle, 'Ellipse', 'o'], ['gradient', Blend, 'Gradient', 'h'], ['select', BoxSelect, 'Select', 'm'], ['wand', Wand, 'Magic wand', 'w'], ['move', Move, 'Move', 'v']];
/** Tools that make sense directly on a 3D shape. */
export const TOOLS3D = ['pencil', 'eraser', 'fill', 'picker', 'shade', 'dither'];
export function ToolColumn({ only }: { only?: string[] }) { const t = usePaint((p) => p.tool); return <div className="tools" role="toolbar" aria-label="Tools">{TOOLS.filter((x) => !only || only.includes(x[0])).map(([k, I, n, key]) => <IB key={k} icon={I} title={`${n} (${key.toUpperCase()})${k === 'picker' ? ', or hold Alt and click' : k === 'eraser' && usePrefs.getState().right === 'erase' ? ', or right click' : ''}`} on={t === k} onClick={() => setPaint({ tool: k })} />)}</div>; }
export function BrushBar({ hint }: { hint?: string }) {
  const p = usePaint(), sized = ['pencil', 'eraser', 'shade', 'dither', 'line', 'rect', 'ellipse'].includes(p.tool), str = ['pencil', 'eraser', 'shade', 'dither', 'fill', 'line', 'rect', 'ellipse', 'gradient'].includes(p.tool);
  return <>{sized && <Slider label="Size" min={1} max={16} step={1} value={p.size} onChange={(v) => setPaint({ size: Math.max(1, Math.min(64, Math.round(v))) })} />}{str && <Slider label="Strength" hard min={0.05} max={1} step={0.05} value={p.strength} onChange={(v) => setPaint({ strength: v })} />}
    {sized && p.size > 2 && <Toggle checked={p.round} onChange={(round) => setPaint({ round })}><span className="small">Round</span></Toggle>}{(p.tool === 'rect' || p.tool === 'ellipse') && <Toggle checked={p.filled} onChange={(filled) => setPaint({ filled })}><span className="small">Filled</span></Toggle>}{p.tool === 'shade' && <Toggle checked={p.darken} onChange={(darken) => setPaint({ darken })}><span className="small">Darken</span></Toggle>}{(p.tool === 'fill' || p.tool === 'wand') && <><Slider label="Tolerance" hard min={0} max={255} step={1} value={p.tolerance} onChange={(tolerance) => setPaint({ tolerance })} /><Toggle checked={p.contiguous} onChange={(contiguous) => setPaint({ contiguous })}><span className="small">Connected only</span></Toggle></>}
    {p.tool === 'move' && <span className="small dim">{hint || 'Drag to move the layer. Arrow keys nudge.'}</span>}{(p.tool === 'select' || p.tool === 'wand') && <span className="small dim">Shift adds to the selection.</span>}</>;
}
/** Single-letter painting keys shared by the flat and 3D editors. Returns true when it used the key. */
export function paintKey(key: string, only?: string[]) {
  if (key === 'x') setPaint((s) => ({ a: s.b, b: s.a })); else if (key === '[') setPaint((s) => ({ size: Math.max(1, s.size - 1) })); else if (key === ']') setPaint((s) => ({ size: Math.min(32, s.size + 1) }));
  else { const t = TOOLS.find((t) => t[3] === key && (!only || only.includes(t[0]))); if (!t) return false; setPaint({ tool: t[0] }); } return true;
}
const K = ({ k }: { k: string }) => <span className="row" style={{ gap: 3 }}>{k.split(' ').map((x, i) => x === '+' || x === 'or' ? <span key={i} className="faint small">{x}</span> : <kbd key={i}>{x}</kbd>)}</span>;
const KEYS: [string, [string, string][]][] = [
  ['Painting, flat and 3D', [['Alt + click', 'Pick the colour under the pointer'], ['Right click', ''], ['B', 'Pencil'], ['E', 'Eraser'], ['G', 'Fill'], ['I', 'Colour picker'], ['U', 'Lighten or darken'], ['X', 'Swap the two colours'], ['[ or ]', 'Smaller or bigger brush']]],
  ['Flat canvas', [['L R O', 'Line, rectangle, ellipse'], ['H', 'Gradient'], ['M W V', 'Select, magic wand, move'], ['Space + drag', 'Move the view'], ['Ctrl + scroll', 'Zoom'], ['0', 'Fit to window'], ['Ctrl + V', 'Paste an image as a layer'], ['P', 'Play the animation']]],
  ['3D models', [['A', 'Add something'], ['Shift + A', 'Add a cube'], ['V S R', 'Move, resize, rotate'], ['Ctrl + C', 'Copy, also to another model'], ['Ctrl + X', 'Cut'], ['Ctrl + V', 'Paste'], ['Ctrl + D', 'Duplicate'], ['Alt + drag', 'Drag out a copy'], ['Arrows', 'Nudge the selection'], ['PgUp or PgDn', 'Nudge up or down'], ['Shift + drag', 'Select with a box'], ['Ctrl + click', 'Select several'], ['Ctrl + A', 'Select everything'], ['Ctrl + G', 'Group'], ['M', 'Mirror'], ['F', 'Zoom to the selection'], ['1 2 3', 'Look from the front, side or top'], ['Del', 'Delete']]],
  ['Everywhere', [['Ctrl + Z', 'Undo'], ['Ctrl + Y', 'Redo'], ['Ctrl + K', 'Find anything'], ['?', 'This list']]]];
export function Shortcuts({ close }: { close: () => void }) {
  const right = usePrefs((s) => s.right);
  return <Modal title="Shortcuts" width={760} onClose={close}><div style={{ columns: '320px 2', columnGap: 28 }}>{KEYS.map(([t, l]) => <section key={t} style={{ breakInside: 'avoid', marginBottom: 18 }}><h3 style={{ marginBottom: 6 }}>{t}</h3>{l.map(([k, d]) => <div key={k} className="row small" style={{ minHeight: 27, justifyContent: 'space-between' }}><span className="dim">{k === 'Right click' ? <Seg value={right} onChange={(v) => setPref({ right: v })} options={[['erase', 'Eraser'], ['second', 'Second colour']]} /> : d}</span><K k={k} /></div>)}</section>)}</div></Modal>;
}
