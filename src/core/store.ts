import { create } from 'zustand';
import { api, b64 } from './api';
import { capabilities, categoryOf, type Caps } from '../../shared/pack.js';
import type { CustomItem } from '../../shared/customItems.js';

export interface Meta { name: string; version: string; format: [number, number]; description: any; namespace: string; created: number; modified: number; customItems: CustomItem[]; askInstall?: boolean; extraMeta: any; compat: { from?: string | null; to?: string | null }; migration?: { path: string; suggestions: string[]; note?: string }[] }
export type Status = 'original' | 'modified' | 'new';
export type Op =
  | { op: 'put'; path: string; data?: string; text?: string; json?: any }
  | { op: 'delete'; path: string } | { op: 'move' | 'copy'; from: string; to: string; overwrite?: boolean } | { op: 'studio'; path: string; data: any };
export interface Route { page: string; arg?: string }
export interface Toast { id: number; text: string; kind: 'info' | 'ok' | 'error'; action?: { label: string; run: () => void } }

interface State {
  projectId: string | null; meta: Meta | null; caps: Caps;
  vanilla: Map<string, number>; overlay: Map<string, { size: number; t: number }>; rev: number;
  route: Route; theme: string; toasts: Toast[]; saving: number;
}
export const useStore = create<State>(() => ({
  projectId: null, meta: null, caps: capabilities(104), vanilla: new Map(), overlay: new Map(), rev: 0,
  route: { page: 'home' }, theme: document.documentElement.dataset.theme || 'dark', toasts: [], saving: 0,
}));
const set = useStore.setState, get = useStore.getState;

let tid = 0;
export function toast(text: string, kind: Toast['kind'] = 'info', action?: Toast['action']) {
  const id = ++tid;
  set((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, kind, action }] }));
  setTimeout(() => dismiss(id), kind === 'error' ? 9000 : action ? 8000 : 3600);
}
export const dismiss = (id: number) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
export const oops = (e: any) => { console.error(e); toast(e?.message || String(e), 'error'); };
/** Runs an async action and reports failure to the user. */
export const run = (fn: () => any) => { try { Promise.resolve(fn()).catch(oops); } catch (e) { oops(e); } };

export function setTheme(t: string) { document.documentElement.dataset.theme = t; localStorage.setItem('theme', t); set({ theme: t }); }

// ---- Navigation (kept in the address so back/forward work) ----
export function go(page: string, arg?: string) {
  const id = get().projectId;
  location.hash = page === 'home' ? '#/' : `#/${id}/${page}${arg ? `/${encodeURIComponent(arg)}` : ''}`;
}
export async function readHash() {
  const [id, page, arg] = location.hash.replace(/^#\/?/, '').split('/');
  if (!id) { set({ projectId: null, meta: null, route: { page: 'home' } }); return; }
  if (id !== get().projectId) {
    try { await openProject(id); } catch (e: any) {
      if (e.code === 'NOT_READY') { set({ projectId: null, meta: null, route: { page: 'home', arg: id } }); return; }
      oops(e); location.hash = '#/'; return;
    }
  }
  set({ route: { page: page || 'overview', arg: arg ? decodeURIComponent(arg) : undefined } });
}

export const closers = new Set<() => void>();
export async function openProject(id: string) {
  const p = await api('GET', `p/${id}`);
  const ix = await api('GET', `p/${id}/index`);
  for (const c of closers) c();
  jsonCache.clear();
  set({ projectId: id, meta: p.meta, caps: capabilities(p.meta.format, p.meta.version), vanilla: new Map(ix.vanilla), overlay: toOverlay(ix.overlay), rev: get().rev + 1 });
}
export async function reload() { const id = get().projectId; if (id) await openProject(id); }
const toOverlay = (l: [string, number, number][]) => new Map(l.map(([f, size, t]) => [f, { size, t }]));
export const setOverlay = (l: any) => set((s) => ({ overlay: toOverlay(l), rev: s.rev + 1 }));

export async function apply(ops: Op[]) {
  const id = get().projectId!;
  set((s) => ({ saving: s.saving + 1 }));
  try { const o = await api('POST', `p/${id}/apply`, { ops }); if (get().projectId === id) setOverlay(o); } finally { set((s) => ({ saving: s.saving - 1 })); }
}
export const putBytes = (path: string, u: Uint8Array): Op => ({ op: 'put', path, data: b64(u) });
export async function setItems(items: CustomItem[]) {
  const r = await api('PUT', `p/${get().projectId}/items`, { items });
  set((s) => ({ meta: { ...s.meta!, customItems: r.items } })); setOverlay(r.overlay);
}
export async function patchMeta(p: Partial<Meta> & Record<string, any>) { const m = await api('PATCH', `p/${get().projectId}`, p); set({ meta: m }); }

// ---- Reading ----
export const exists = (f: string) => get().overlay.has(f) || get().vanilla.has(f);
export const statusOf = (f: string): Status => { const s = get(); return s.overlay.has(f) ? (s.vanilla.has(f) ? 'modified' : 'new') : 'original'; };
export function fileUrl(f: string, src?: 'vanilla') {
  const s = get(), o = s.overlay.get(f), v = src ? s.meta?.version : o ? o.t : s.meta?.version;
  return `/api/p/${s.projectId}/file/${f.split('/').map(encodeURIComponent).join('/')}?v=${v}${src ? '&src=vanilla' : ''}`;
}
export async function readBytes(f: string, src?: 'vanilla'): Promise<Uint8Array | null> {
  if (src ? !get().vanilla.has(f) : !exists(f)) return null;
  const r = await fetch(fileUrl(f, src)); if (!r.ok) throw new Error(`Could not read ${f.split('/').pop()}.`);
  return new Uint8Array(await r.arrayBuffer());
}
export const readText = async (f: string, src?: 'vanilla') => { const b = await readBytes(f, src); return b && new TextDecoder().decode(b).replace(/^\uFEFF/, ''); };
const jsonCache = new Map<string, Promise<any>>();
export function readJson<T = any>(f: string, src?: 'vanilla'): Promise<T | null> {
  if (src ? !get().vanilla.has(f) : !exists(f)) return Promise.resolve(null);
  const k = fileUrl(f, src); let p = jsonCache.get(k);
  if (!p) { p = readText(f, src).then((t) => { try { return JSON.parse(t!); } catch { return null; } }); jsonCache.set(k, p); p.catch(() => jsonCache.delete(k)); if (jsonCache.size > 8000) jsonCache.delete(jsonCache.keys().next().value!); }
  return p;
}

let listKey = -1, cats = new Map<string, string[]>(), all: string[] = [];
function rebuild() {
  const s = get(); if (listKey === s.rev) return; listKey = s.rev;
  all = [...new Set([...s.overlay.keys(), ...s.vanilla.keys()])].sort(); cats = new Map();
  for (const f of all) { const c = categoryOf(f); let l = cats.get(c); if (!l) cats.set(c, (l = [])); l.push(f); }
}
export const allFiles = () => { rebuild(); return all; };
export const filesIn = (c: string) => { rebuild(); return cats.get(c) || []; };

export const nice = (f: string) => { const n = f.split('/').pop()!.replace(/\.(png|json|ogg|fsh|vsh|txt|lang|png\.mcmeta)$/, '').replace(/_/g, ' '); return n.charAt(0).toUpperCase() + n.slice(1); };
export const bytes = (n: number) => n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB` : `${(n / 1048576).toFixed(1)} MB`;
export function download(name: string, data: BlobPart, type = 'application/octet-stream') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
export function pickFiles(accept: string, multiple = false): Promise<File[]> {
  return new Promise((ok) => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.multiple = multiple; i.onchange = () => ok([...(i.files || [])]); i.oncancel = () => ok([]); i.click(); });
}
export const copyText = (t: string) => run(async () => { await navigator.clipboard.writeText(t); toast('Copied', 'ok'); });
