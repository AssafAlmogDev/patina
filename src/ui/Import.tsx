// One place to bring anything into the pack.
import { AudioLines, Boxes, FolderArchive, Image, Type, Upload } from 'lucide-react';
import { Modal } from './kit';
import { pickFiles, run } from '../core/store';
import { importInto } from '../core/importer';

const KINDS: [any, string, string, string][] = [[Boxes, '3D model', 'Blockbench, Bedrock or Minecraft. Pick its pictures too if they are separate.', '.bbmodel,.json,image/*'], [Image, 'Textures', 'Any images, in any size', 'image/*'], [AudioLines, 'Sounds', 'MP3, OGG, WAV and more', 'audio/*,.ogg,.mp3,.wav,.flac,.m4a'], [Type, 'Font', 'TTF or OTF', '.ttf,.otf'], [FolderArchive, 'Resource pack', 'A pack in a ZIP. Yours or one you downloaded.', '.zip']];
export function ImportDialog({ close }: { close: () => void }) {
  const from = (accept: string) => run(async () => { const l = await pickFiles(accept, true); if (l.length) { close(); await importInto(l); } });
  return <Modal title="Import" width={520} onClose={close}><div className="col" style={{ gap: 6 }}>{KINDS.map(([I, a, b, x]) => <button key={a} className="li big" onClick={() => from(x)}><span className="badge"><I size={20} /></span><span className="grow"><strong>{a}</strong><br /><span className="dim small">{b}</span></span><Upload size={16} className="faint" /></button>)}</div><p className="small dim">You can also drop files anywhere in Patina.</p></Modal>;
}
