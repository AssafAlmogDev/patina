// Handles any file dropped onto the app: packs, images, sounds, models and fonts.
import { api } from './api';
import { apply, go, reload, toast, useStore, putBytes, type Op } from './store';
import { ask } from '../ui/kit';
import { decodeImage, encodePng } from './png';
import { freePath, ownPath } from './actions';
import { flushAll } from '../texture/docs';

export async function importZip(f: Blob) {
  await flushAll();
  const id = useStore.getState().projectId; const r = await api('POST', `p/${id}/import`, f);
  await reload();
  toast(`${r.added.toLocaleString()} changed or new files added${r.unchanged ? `, ${r.unchanged.toLocaleString()} untouched originals left out` : ''}${r.skipped.length ? `, ${r.skipped.length} skipped` : ''}`, 'ok');
  if (r.skipped.length) console.warn('Skipped files', r.skipped);
}
export async function importInto(files: File[]) {
  const { caps } = useStore.getState();
  const zips = files.filter((f) => /\.(zip|mcpack)$/i.test(f.name)), imgs = files.filter((f) => f.type.startsWith('image/')), snd = files.filter((f) => f.type.startsWith('audio/') || /\.(ogg|mp3|wav|flac|m4a)$/i.test(f.name)), mdl = files.filter((f) => /\.(json|bbmodel)$/i.test(f.name)), fnt = files.filter((f) => /\.(ttf|otf)$/i.test(f.name));
  for (const z of zips) await importZip(z);
  // Models take the pictures that belong to them; the rest are added as textures.
  for (const m of mdl) { const { importModel } = await import('../model/io'), used = await importModel(m, imgs); for (const u of used) if (imgs.includes(u)) imgs.splice(imgs.indexOf(u), 1); }
  if (imgs.length) {
    const v = await ask({ title: `Add ${imgs.length === 1 ? 'image' : `${imgs.length} images`}`, ok: 'Add', fields: [{ key: 'dir', label: 'Use as', type: 'select', options: [[caps.itemDir, 'Item texture'], [caps.blockDir, 'Block texture'], ['entity', 'Entity texture'], ['gui', 'Interface texture'], ['particle', 'Particle'], ['painting', 'Painting'], ['font', 'Font image']] }], body: 'To replace a Minecraft texture instead, drop the image onto that texture’s card.' });
    if (v) { const ops: Op[] = []; let last = ''; const used = new Set<string>(); for (const f of imgs) { let p = freePath(ownPath(`textures/${v.dir}`, f.name.replace(/\.[^.]+$/, ''), '.png')); while (used.has(p)) p = p.replace(/\.png$/, '_b.png'); used.add(p); ops.push(putBytes(p, encodePng(await decodeImage(f)))); last = p; } await apply(ops); go('textures', last); }
  }
  if (snd.length) { const { importSounds } = await import('../pages/Sounds'); await importSounds(snd); }
  if (fnt.length) { const { importFonts } = await import('../pages/Fonts'); await importFonts(fnt); }
  if (!zips.length && !imgs.length && !snd.length && !mdl.length && !fnt.length) toast('Patina can’t use that kind of file. Try a resource pack ZIP, image, sound, model or font.', 'error');
}
