// What you can do with any asset, shared by cards, menus and search.
import { Pencil, Copy, Download, Undo2, Trash2, Image, Link, FilePlus, Code } from 'lucide-react';
import { apply, exists, statusOf, go, run, toast, readBytes, download, copyText, pickFiles, putBytes, useStore, nice, type Op, type Route } from './store';
import { api } from './api';
import { ask, confirm, type MenuItem } from '../ui/kit';
import { decodeImage, encodePng } from './png';
import { placeImage } from '../texture/Place';
import { categoryOf, slug } from '../../shared/pack.js';

export function openAsset(path: string) {
  const c = categoryOf(path);
  if (path.endsWith('.png')) go('textures', path);
  else if (c === 'models') go('models', path);
  else if (c === 'sounds') go('sounds', path);
  else if (c === 'fonts') go('fonts', path);
  else if (c === 'lang') go('languages', path);
  else if (c === 'shaders') go('effects', path);
  else if (c === 'blockstates') go('blocks', path);
  else if (c === 'itemdefs') go('items', path);
  else go('files', path);
}
/** Editors register here so an asset can be put away cleanly: `flush` saves pending edits, `revert` forgets the open copy, `back` says where the editor was opened from. */
export const dropHooks: { revert: Set<(p: string) => void>; flush: () => Promise<any>; back: (p: string) => Route | undefined } = { revert: new Set(), flush: async () => {}, back: () => undefined };
const forget = (path: string) => dropHooks.revert.forEach((f) => f(path));
/** Everything needed to bring an asset back exactly as it was, layers included. */
async function snapshot(path: string): Promise<Op[]> {
  const { overlay, projectId } = useStore.getState(), ops: Op[] = [];
  for (const f of [path, `${path}.mcmeta`]) if (overlay.has(f)) ops.push(putBytes(f, (await readBytes(f))!));
  const layers = await api('GET', `p/${projectId}/studio/${path.split('/').map(encodeURIComponent).join('/')}`).catch(() => null); if (layers) ops.push({ op: 'studio', path, data: layers });
  return ops;
}
/** Leaves the editor of something that is about to be deleted: back to where it was opened from, or to that page's list. */
function leave(path: string) {
  const { route } = useStore.getState(); if (route.arg !== path && route.arg !== `${path}.mcmeta`) return false;
  const b = dropHooks.back(path); if (b && b.arg !== path && (!b.arg?.startsWith('assets/') || exists(b.arg))) go(b.page, b.arg); else go(route.page);
  return true;
}
export async function revert(path: string) {
  await dropHooks.flush(); const st = statusOf(path); if (st === 'original') return;
  const del = st === 'new';
  if (!await confirm(del ? `Delete ${nice(path)}?` : `Restore the original ${nice(path)}?`, del ? 'This removes it from your project.' : 'Your changes to this asset will be removed.', del ? 'Delete' : 'Restore original')) return;
  const id = useStore.getState().projectId, saved = await snapshot(path), left = del && leave(path);
  await apply([{ op: 'delete', path }]); forget(path);
  toast(del ? `${nice(path)} deleted` : 'Original restored', 'ok', { label: 'Undo', run: () => run(async () => { if (useStore.getState().projectId !== id) throw new Error('Open that project again to undo this.'); await apply(saved); forget(path); toast(`${nice(path)} is back`, 'ok'); if (left) openAsset(path); }) });
}
/** Turns a friendly name into a file path next to `like`, in the project's own namespace. */
export const ownPath = (kind: string, name: string, ext: string) => `assets/${useStore.getState().meta!.namespace}/${kind}/${slug(name)}${ext}`;
export const freePath = (p: string) => { if (!exists(p)) return p; const m = /^(.*?)(_\d+)?(\.[^/]+)$/.exec(p)!; for (let i = 2; ; i++) { const q = `${m[1]}_${i}${m[3]}`; if (!exists(q)) return q; } };

export async function duplicate(path: string): Promise<string | null> {
  const ext = path.slice(path.lastIndexOf('.')), dir = path.replace(/^assets\/[^/]+\//, '').replace(/\/[^/]+$/, '');
  const v = await ask({ title: 'Duplicate as new asset', ok: 'Duplicate', body: 'The copy goes into your own namespace, so it never replaces a Minecraft file.', fields: [{ key: 'name', label: 'Name', value: `${nice(path)} copy` }], check: (v) => !slug(v.name) ? 'Enter a name with letters or numbers.' : exists(ownPath(dir, v.name, ext)) ? 'You already have an asset with that name.' : null });
  if (!v) return null; const to = ownPath(dir, v.name, ext); await apply([{ op: 'copy', from: path, to }]); toast('Duplicated', 'ok', { label: 'Open', run: () => openAsset(to) }); return to;
}
export async function replaceImage(path: string, f?: File) {
  f ||= (await pickFiles('image/*'))[0]; if (!f) return;
  const b = await decodeImage(f), now = exists(path) ? await decodeImage((await readBytes(path))!) : b, moving = exists(`${path}.mcmeta`); let use = b;
  // A picture with the right proportions goes straight in; anything else can be cropped and sized first.
  if (!moving && (b.w !== now.w || b.h !== now.h)) { const r = await placeImage({ src: b, w: now.w, h: now.h, replace: true, name: f.name.replace(/\.[^.]+$/, '') }); if (!r) return; use = r.full; }
  await dropHooks.flush(); await apply([putBytes(path, encodePng(use)), { op: 'studio', path, data: null }]); forget(path); toast(`${nice(path)} replaced`, 'ok');
}
export function assetMenu(path: string, extra: MenuItem[] = []): MenuItem[] {
  const st = statusOf(path), png = path.endsWith('.png');
  const m = /^assets\/([^/]+)\/[^/]+\/(.+)\.[^.]+$/.exec(path);
  return [{ label: png ? 'Edit' : 'Open', icon: Pencil, run: () => openAsset(path) }, ...extra,
    { label: 'Duplicate as new…', icon: Copy, run: () => run(() => duplicate(path)) },
    png && { label: 'Replace with image…', icon: Image, run: () => run(() => replaceImage(path)) },
    { label: 'Save a copy…', icon: Download, run: () => run(async () => download(path.split('/').pop()!, (await readBytes(path))! as any)) },
    /\.(json|lang|txt)$/.test(path) && { label: 'Edit as code', icon: Code, run: () => go('files', path) },
    exists(`${path}.mcmeta`) && { label: 'Edit extra settings as code', icon: Code, run: () => go('files', `${path}.mcmeta`) },
    m && { label: 'Copy identifier', icon: Link, run: () => copyText(`${m[1]}:${m[2]}`) },
    st !== 'original' && null,
    st === 'modified' && { label: 'Reset to original', icon: Undo2, bad: true, run: () => run(() => revert(path)) },
    st === 'new' && { label: 'Delete', icon: Trash2, bad: true, run: () => run(() => revert(path)) }];
}
export { FilePlus };
