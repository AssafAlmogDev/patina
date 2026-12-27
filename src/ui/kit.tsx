import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type CSSProperties, type MouseEvent as RME } from 'react';
import { create } from 'zustand';
import { X, Search, ImageOff } from 'lucide-react';
import { fileUrl, useStore, statusOf, exists, dismiss, type Status } from '../core/store';
import { modelThumb, onTexture, live, type ThumbPart } from '../core/three';

export const cx = (...a: any[]) => a.filter(Boolean).join(' ');
export const IB = ({ icon: I, title, on, sm, size, ...p }: any) => <button type="button" className={cx('ib', on && 'on', sm && 'sm')} title={title} aria-label={title} aria-pressed={on === undefined ? undefined : !!on} {...p}><I size={size || (sm ? 14 : 17)} /></button>;
export const Btn = ({ icon: I, pri, bad, ghost, big, sm, children, className, ...p }: any) => <button type="button" className={cx('btn', pri && 'pri', bad && 'bad', ghost && 'ghost', big && 'big', sm && 'sm', className)} {...p}>{I && <I size={sm ? 14 : 16} />}{children}</button>;
export const Field = ({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) => <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
export const Toggle = ({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children?: ReactNode }) => <label className="tog"><input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />{children}</label>;
export const Seg = ({ value, onChange, options }: { value: any; onChange: (v: any) => void; options: [any, ReactNode][] }) => <div className="seg" role="group">{options.map(([v, l]) => <button type="button" key={String(v)} className={cx(v === value && 'on')} aria-pressed={v === value} onClick={() => onChange(v)}>{l}</button>)}</div>;

/** Number box that lets people type freely and commits on blur or Enter. */
export function Num({ value, onChange, min = -Infinity, max = Infinity, step = 1, className = 'in', ...p }: any) {
  const [t, setT] = useState<string | null>(null);
  const show = t ?? String(Math.round((value ?? 0) * 10000) / 10000);
  const commit = (s: string) => { setT(null); const n = parseFloat(s.replace(',', '.')); if (Number.isFinite(n) && n !== value) onChange(Math.min(max, Math.max(min, n))); };
  return <input {...p} className={className} inputMode="decimal" value={show} onChange={(e) => setT(e.target.value)} onFocus={(e) => e.target.select()} onBlur={() => t !== null && commit(t)}
    onKeyDown={(e) => { if (e.key === 'Enter') { commit((e.target as any).value); } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); const d = (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1); setT(null); onChange(Math.min(max, Math.max(min, Math.round(((value ?? 0) + d) * 1e4) / 1e4))); } }} />;
}
export function Slider({ label, value, onChange, min = 0, max = 1, step = 0.01, onDone, hard }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; onDone?: () => void; hard?: boolean }) {
  const p = ((Math.min(max, Math.max(min, value)) - min) / (max - min)) * 100;
  return <div className="sl"><span>{label}</span><input type="range" aria-label={label} min={min} max={max} step={step} value={value} style={{ '--p': `${p}%` } as CSSProperties} onChange={(e) => onChange(+e.target.value)} onPointerUp={onDone} onKeyUp={onDone} /><Num aria-label={`${label} value`} value={value} step={step} min={hard ? min : -Infinity} max={hard ? max : Infinity} onChange={(v: number) => { onChange(v); onDone?.(); }} /></div>;
}
export const SearchBox = ({ value, onChange, placeholder = 'Search', style }: { value: string; onChange: (v: string) => void; placeholder?: string; style?: CSSProperties }) => <div className="srch" style={style}><Search size={15} /><input className="in" type="search" aria-label={placeholder} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} /></div>;
export const Empty = ({ icon: I, title, children, actions }: { icon?: any; title: string; children?: ReactNode; actions?: ReactNode }) => <div className="empty">{I && <I size={30} strokeWidth={1.5} />}<h2>{title}</h2>{children && <p>{children}</p>}{actions && <div className="row wrap" style={{ justifyContent: 'center' }}>{actions}</div>}</div>;
export const StatusTag = ({ s }: { s: Status }) => s === 'original' ? <span className="tag">Original</span> : <span className={`tag ${s}`}>{s === 'new' ? 'New' : 'Modified'}</span>;
export const Bar = ({ v }: { v: number }) => <div className="bar" role="progressbar" aria-valuenow={Math.round(v * 100)}><i style={{ width: `${v * 100}%` }} /></div>;

// ---- Dialogs ----
export function Modal({ title, onClose, children, footer, width }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; width?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const old = document.activeElement as HTMLElement; const f = ref.current?.querySelector<HTMLElement>('.bd input:not([type=range]):not([type=checkbox]),.bd select,.bd textarea,footer .pri') || ref.current; f?.focus(); return () => old?.focus?.(); }, []);
  const down = useRef(false);
  return <div className="scrim" onPointerDown={(e) => { down.current = e.target === e.currentTarget; }} onClick={(e) => { if (down.current && e.target === e.currentTarget) onClose(); }}
    onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') onClose(); if (e.key === 'Tab') { const l = [...ref.current!.querySelectorAll<HTMLElement>('button,input,select,textarea,a[href]')].filter((x) => !(x as any).disabled); const a = l[0], z = l[l.length - 1]; if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } } }}>
    <div className="modal" role="dialog" aria-modal="true" aria-label={title} ref={ref} tabIndex={-1} style={{ '--w': `${width || 480}px` } as CSSProperties}><header><h2>{title}</h2><IB icon={X} title="Close" onClick={onClose} /></header><div className="bd">{children}</div>{footer && <footer>{footer}</footer>}</div></div>;
}
export interface AskField { key: string; label: string; value?: any; type?: 'text' | 'number' | 'select' | 'toggle' | 'area'; options?: [any, string][]; hint?: string; min?: number; max?: number; list?: string[]; when?: (v: any) => boolean }
interface Ask { title: string; body?: ReactNode; fields?: AskField[]; ok?: string; cancel?: string; danger?: boolean; check?: (v: any) => string | null; done: (v: any) => void }
const useAsk = create<{ list: Ask[] }>(() => ({ list: [] }));
export const ask = (a: Omit<Ask, 'done'>) => new Promise<any>((ok) => useAsk.setState((s) => ({ list: [...s.list, { ...a, done: ok }] })));
export const confirm = (title: string, body: ReactNode, ok = 'Delete', danger = true) => ask({ title, body, ok, danger }).then((v) => !!v);
function AskView({ a }: { a: Ask }) {
  const [v, setV] = useState<any>(() => Object.fromEntries((a.fields || []).map((f) => [f.key, f.value ?? (f.type === 'toggle' ? false : f.type === 'select' ? f.options?.[0]?.[0] : '')])));
  const [err, setErr] = useState<string | null>(null);
  const close = (r: any) => { useAsk.setState((s) => ({ list: s.list.filter((x) => x !== a) })); a.done(r); };
  const ok = () => { const e = a.check?.(v); if (e) setErr(e); else close(a.fields ? v : true); };
  return <Modal title={a.title} onClose={() => close(null)} footer={<><Btn onClick={() => close(null)}>{a.cancel || 'Cancel'}</Btn><Btn pri={!a.danger} bad={a.danger} onClick={ok}>{a.ok || 'OK'}</Btn></>}>
    <form className="col" style={{ gap: 14 }} onSubmit={(e) => { e.preventDefault(); ok(); }}>
      {a.body && <div className="dim">{a.body}</div>}
      {a.fields?.filter((f) => !f.when || f.when(v)).map((f) => { const set = (x: any) => { setErr(null); setV({ ...v, [f.key]: x }); };
        return f.type === 'toggle' ? <Toggle key={f.key} checked={!!v[f.key]} onChange={set}>{f.label}</Toggle> : <Field key={f.key} label={f.label} hint={f.hint}>
          {f.type === 'select' ? <select className="in" value={v[f.key]} onChange={(e) => set(e.target.value)}>{f.options!.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            : f.type === 'number' ? <Num value={v[f.key]} min={f.min} max={f.max} onChange={set} />
              : f.type === 'area' ? <textarea className="in" rows={6} value={v[f.key]} onChange={(e) => set(e.target.value)} />
                : <><input className="in" value={v[f.key]} list={f.list && `l-${f.key}`} onChange={(e) => set(e.target.value)} />{f.list && <datalist id={`l-${f.key}`}>{f.list.slice(0, 3000).map((x) => <option key={x} value={x} />)}</datalist>}</>}</Field>; })}
      {err && <div className="note warn" role="alert">{err}</div>}<button type="submit" hidden />
    </form></Modal>;
}

// ---- Context menus ----
export type MenuItem = { label: string; icon?: any; run: () => void; bad?: boolean; off?: boolean } | null | false | undefined;
const useMenu = create<{ m: { x: number; y: number; items: MenuItem[] } | null }>(() => ({ m: null }));
export function openMenu(e: RME | { clientX: number; clientY: number; preventDefault?: any; stopPropagation?: any; currentTarget?: any }, items: MenuItem[]) {
  e.preventDefault?.(); e.stopPropagation?.();
  const kb = e.clientX === 0 && e.clientY === 0 && e.currentTarget?.getBoundingClientRect?.();
  const z = +((document.body.style as any).zoom || 1); useMenu.setState({ m: { x: (kb ? kb.left : e.clientX) / z, y: (kb ? kb.bottom : e.clientY) / z, items } });
}
function MenuView() {
  const m = useMenu((s) => s.m), ref = useRef<HTMLDivElement>(null); const [pos, setPos] = useState({ left: 0, top: 0 });
  useLayoutEffect(() => { if (!m || !ref.current) return; const r = ref.current.getBoundingClientRect(); setPos({ left: Math.max(6, Math.min(m.x, innerWidth - ref.current.offsetWidth - 8)), top: Math.max(6, Math.min(m.y, innerHeight - ref.current.offsetHeight - 8)) }); void r; ref.current.querySelector<HTMLElement>('button:not(:disabled)')?.focus(); }, [m]);
  useEffect(() => { if (!m) return; const c = () => useMenu.setState({ m: null }); const d = (e: any) => { if (!ref.current?.contains(e.target)) c(); }; addEventListener('pointerdown', d, true); addEventListener('blur', c); addEventListener('resize', c); return () => { removeEventListener('pointerdown', d, true); removeEventListener('blur', c); removeEventListener('resize', c); }; }, [m]);
  if (!m) return null;
  return <div className="menu" role="menu" ref={ref} style={pos} onContextMenu={(e) => e.preventDefault()} onKeyDown={(e) => { e.stopPropagation(); const l = [...ref.current!.querySelectorAll<HTMLElement>('button:not(:disabled)')], i = l.indexOf(document.activeElement as any); if (e.key === 'Escape') useMenu.setState({ m: null }); if (e.key === 'ArrowDown') { e.preventDefault(); l[(i + 1) % l.length]?.focus(); } if (e.key === 'ArrowUp') { e.preventDefault(); l[(i - 1 + l.length) % l.length]?.focus(); } }}>
    {m.items.map((it, i) => it === null ? <hr key={i} /> : it && <button role="menuitem" key={i} className={cx(it.bad && 'bad')} disabled={it.off} onClick={() => { useMenu.setState({ m: null }); it.run(); }}>{it.icon ? <it.icon size={15} /> : <span style={{ width: 15 }} />}{it.label}</button>)}</div>;
}
export function Overlays() {
  const l = useAsk((s) => s.list), t = useStore((s) => s.toasts);
  return <>{l.map((a, i) => <AskView key={i} a={a} />)}<MenuView /><div className="toasts" aria-live="polite">{t.map((x) => <div key={x.id} className={`toast ${x.kind}`}><span>{x.text}</span>{x.action && <Btn sm onClick={() => { x.action!.run(); dismiss(x.id); }}>{x.action.label}</Btn>}<IB sm icon={X} title="Dismiss" onClick={() => dismiss(x.id)} /></div>)}</div></>;
}

// ---- Pictures ----
/** Texture picture. Animated strips show their first frame. Unsaved edits show immediately. */
export function Tex({ path, className, style }: { path: string; className?: string; style?: CSSProperties }) {
  useStore((s) => s.rev); const [, tick] = useState(0); const [bad, setBad] = useState(false);
  useEffect(() => { setBad(false); return onTexture((p) => p === path && tick((x) => x + 1)); }, [path]);
  const l = live.get(path);
  const src = useMemo(() => (l ? l.toDataURL() : fileUrl(path)), [l, path, l ? Math.random() : fileUrl(path)]);
  if (bad || (!l && !exists(path))) return <ImageOff size={18} className="none" />;
  return <img className={cx('pixel', !l && exists(`${path}.mcmeta`) && /\/(blocks?|items?|particle)\//.test(path) && 'strip', className)} style={style} src={src} alt="" loading="lazy" draggable={false} onError={() => setBad(true)} />;
}
export function Icon3D({ k, parts, tint, fallback }: { k: string; parts: () => Promise<ThumbPart[]>; tint?: number; fallback?: ReactNode }) {
  const rev = useStore((s) => `${s.projectId}${s.meta?.version}${s.rev}`); const [src, setSrc] = useState<string | null>(null), [done, setDone] = useState(false); const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => { let on = true; const io = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { io.disconnect(); modelThumb(`${rev}|${k}`, parts, tint).then((u) => { if (on) { setSrc(u); setDone(true); } }); } }, { rootMargin: '200px' }); if (ref.current) io.observe(ref.current); return () => { on = false; io.disconnect(); }; }, [k, rev]);
  return <>{src ? <img src={src} alt="" draggable={false} /> : done ? fallback || <ImageOff size={18} className="none" /> : <span ref={ref} style={{ width: 8, height: 8 }} />}</>;
}

/** Card grid that only renders what is on screen, so thousands of assets stay smooth. */
export function VGrid<T>({ items, size = 108, extra = 44, render, id, empty, header }: { items: T[]; size?: number; extra?: number; render: (t: T, i: number) => ReactNode; id: (t: T) => string; empty?: ReactNode; header?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null), inner = useRef<HTMLDivElement>(null); const [box, setBox] = useState({ w: 0, h: 0, top: 0, off: 0 });
  useLayoutEffect(() => { const el = ref.current!; const m = () => setBox({ w: inner.current?.clientWidth || 0, h: el.clientHeight, top: el.scrollTop, off: inner.current?.offsetTop || 0 }); m(); const ro = new ResizeObserver(m); ro.observe(el); if (inner.current) ro.observe(inner.current); el.addEventListener('scroll', m, { passive: true }); return () => { ro.disconnect(); el.removeEventListener('scroll', m); }; }, [items.length > 0]);
  const gap = 6, cols = Math.max(1, Math.floor((box.w + gap) / (size + gap))), cw = (box.w - gap * (cols - 1)) / cols, rh = cw + extra + gap, rows = Math.ceil(items.length / cols);
  const a = Math.max(0, Math.floor((box.top - box.off) / rh) - 2), b = Math.min(rows, Math.ceil((box.top - box.off + box.h) / rh) + 2);
  return <div className="gridwrap" ref={ref}>{header}{!items.length ? empty : <div ref={inner} style={{ height: rows * rh, position: 'relative' }}>{box.w > 0 && items.slice(a * cols, b * cols).map((t, k) => { const i = a * cols + k; return <div key={id(t)} style={{ position: 'absolute', left: (i % cols) * (cw + gap), top: Math.floor(i / cols) * rh, width: cw, height: rh - gap, display: 'grid' }}>{render(t, i)}</div>; })}</div>}</div>;
}
/** Long list with equal row heights that only renders visible rows. */
export function VList<T>({ items, h, render, id, empty }: { items: T[]; h: number; render: (t: T, i: number) => ReactNode; id: (t: T) => string; empty?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null); const [b, setB] = useState({ t: 0, h: 600 });
  useLayoutEffect(() => { const el = ref.current!, m = () => setB({ t: el.scrollTop, h: el.clientHeight }); m(); const ro = new ResizeObserver(m); ro.observe(el); el.addEventListener('scroll', m, { passive: true }); return () => { ro.disconnect(); el.removeEventListener('scroll', m); }; }, []);
  const a = Math.max(0, Math.floor(b.t / h) - 6), z = Math.min(items.length, Math.ceil((b.t + b.h) / h) + 6);
  return <div ref={ref} style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '0 20px 20px' }}>{items.length ? <div style={{ height: items.length * h, position: 'relative' }}>{items.slice(a, z).map((t, k) => <div key={id(t)} style={{ position: 'absolute', left: 0, right: 0, top: (a + k) * h, height: h }}>{render(t, a + k)}</div>)}</div> : empty}</div>;
}
export const AssetCard = ({ path, name, children, onOpen, onMenu, on }: { path: string; name: string; children: ReactNode; onOpen: () => void; onMenu?: (e: any) => void; on?: boolean }) => {
  useStore((s) => s.rev);
  return <button type="button" className={cx('card', on && 'on')} title={name} onClick={onOpen} onContextMenu={onMenu} draggable={path.endsWith('.png')} onDragStart={(e) => e.dataTransfer.setData('text/patina-path', path)}><div className={cx('slot', `st-${statusOf(path)}`)}>{children}</div><div className="nm">{name}</div></button>;
};
/** Accepts files dropped anywhere on the wrapped area. */
export function useDrop(onFiles: (f: File[], e: DragEvent) => void, onPath?: (p: string, e: DragEvent) => void) {
  const ref = useRef<any>(null), cb = useRef(onFiles), cp = useRef(onPath); cb.current = onFiles; cp.current = onPath;
  useEffect(() => { const el: HTMLElement = ref.current; if (!el) return; const o = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files') || cp.current && e.dataTransfer?.types.includes('text/patina-path')) { e.preventDefault(); e.stopPropagation(); } }; const d = (e: DragEvent) => { const p = e.dataTransfer?.getData('text/patina-path'); if (p && cp.current) { e.preventDefault(); e.stopPropagation(); cp.current(p, e); } else if (e.dataTransfer?.files.length) { e.preventDefault(); e.stopPropagation(); dispatchEvent(new Event('patina-dropped')); cb.current([...e.dataTransfer.files], e); } }; el.addEventListener('dragover', o); el.addEventListener('drop', d); return () => { el.removeEventListener('dragover', o); el.removeEventListener('drop', d); }; });
  return ref;
}
export const Color = ({ value, onChange, title }: { value: string; onChange: (v: string) => void; title?: string }) => <input type="color" aria-label={title || 'Colour'} title={title} value={value} onChange={(e) => onChange(e.target.value)} style={{ width: 32, height: 26, padding: 2, border: '1px solid var(--line)', borderRadius: 4, background: 'var(--bg)', cursor: 'pointer' }} />;
