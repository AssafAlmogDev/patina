// Opens one text file of the pack in the code editor, with saving, importing and downloading.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Download, Upload, WandSparkles } from 'lucide-react';
import { useStore, readText, apply, run, toast, oops, pickFiles, download, statusOf } from '../core/store';
import { Btn, IB, confirm } from '../ui/kit';
import { Code, langOf } from './Code';

/** Unsaved typing survives visiting other pages and closing the app. */
const drafts = { id: (k: string) => `patina.draft:${k}`, get(k: string) { return localStorage.getItem(this.id(k)); }, set(k: string, x: string) { try { localStorage.setItem(this.id(k), x); } catch { /* Too big for the browser store; the text on screen is still there. */ } }, delete(k: string) { localStorage.removeItem(this.id(k)); } };
/** Holds a file's text, saves it, and never lets a background refresh overwrite unsaved typing. `start` stands in for a file that is not in the pack yet. */
export function useText(path: string | null, start?: string) {
  const rev = useStore((s) => s.rev), [t, setT] = useState<string | null>(null), [dirty, setD] = useState(false), d = useRef(false), cur = useRef<string | null>(null), key = useRef<string | null>(null);
  useEffect(() => { const k = path && useStore.getState().projectId + path, x = k ? drafts.get(k) : null; key.current = k; d.current = x !== null; cur.current = x; setD(x !== null); setT(x); }, [path]);
  useEffect(() => { let on = true; if (path && !d.current) (start !== undefined ? Promise.resolve(start) : readText(path)).then((x) => { if (on && !d.current) { cur.current = x ?? ''; setT(x ?? ''); } }).catch(oops); return () => { on = false; }; }, [path, rev, start]);
  const set = (x: string) => { if (x === cur.current) return; cur.current = x; setT(x); d.current = true; setD(true); if (key.current) drafts.set(key.current, x); };
  const save = async () => { if (!path || cur.current === null) return; const x = cur.current; if (/\.(json|mcmeta)$/.test(path)) try { JSON.parse(x); } catch (e: any) { throw new Error(`Fix the marked line before saving. ${e.message}`); } await apply([{ op: 'put', path, text: x }]); if (cur.current === x) { d.current = false; setD(false); drafts.delete(key.current!); } toast('Saved', 'ok'); };
  const discard = async () => { if (!path) return; if (key.current) drafts.delete(key.current); d.current = false; const x = start ?? await readText(path) ?? ''; cur.current = x; setT(x); setD(false); };
  return { text: t, set, dirty, save, discard };
}
export async function importText(path: string, set: (t: string) => void) { const ext = path.slice(path.lastIndexOf('.')), [f] = await pickFiles(`${ext},.txt,.json`); if (!f) return; if (statusOf(path) !== 'original' && !await confirm('Replace the current text?', `Everything in this editor is replaced with ${f.name}. Nothing is stored until you save.`, 'Replace', false)) return; set((await f.text()).replace(/^\uFEFF/, '')); }
export function TextTools({ path, f, extra }: { path: string; f: ReturnType<typeof useText>; extra?: ReactNode }) {
  const js = langOf(path) === 'json';
  return <>{extra}{js && <IB icon={WandSparkles} title="Tidy up formatting" onClick={() => run(() => f.set(JSON.stringify(JSON.parse(f.text!), null, 2)))} />}<IB icon={Upload} title="Import from a file" onClick={() => run(() => importText(path, f.set))} /><IB icon={Download} title="Save a copy" onClick={() => download(path.split('/').pop()!, f.text || '')} />{f.dirty && <Btn sm ghost onClick={() => run(async () => { if (await confirm('Discard your changes?', 'The text goes back to the last saved version.', 'Discard')) await f.discard(); })}>Discard</Btn>}<Btn sm pri disabled={!f.dirty} onClick={() => run(f.save)}>Save</Btn></>;
}
export const TextCode = ({ path, f }: { path: string; f: ReturnType<typeof useText> }) => f.text === null ? null : <Code key={path} path={path} lang={langOf(path)} value={f.text} onChange={f.set} onSave={() => run(f.save)} />;
