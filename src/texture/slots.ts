// Finds where items sit on an interface screen by looking for Minecraft's own slot frames, so it works in every version.
import { exists, readBytes, useStore } from '../core/store';
import { decodeImage } from '../core/png';
import { texCanvas } from '../core/three';

export interface Slot { x: number; y: number; n: number; kind: 'menu' | 'bag' | 'bar' }
export const hasSlots = (p: string) => /\/textures\/gui\/(container\/(?!.*(sprites|villager2_|toast))[^.]*|sprites\/hud\/hotbar|widgets)\.png$/.test(p);
export async function findSlots(path: string): Promise<{ w: number; h: number; slots: Slot[] } | null> {
  const bytes = await readBytes(path, 'vanilla'); if (!bytes) return null; const b = await decodeImage(bytes), out: Slot[] = [];
  if (/hotbar|widgets/.test(path)) { for (let i = 0; i < 9; i++) out.push({ x: 3 + i * 20, y: 3, n: 16, kind: 'bar' }); return { w: b.w, h: b.h, slots: out }; }
  const px = (x: number, y: number) => { if (x < 0 || y < 0 || x >= b.w || y >= b.h) return -1; const i = (y * b.w + x) * 4; return b.data[i + 3] ? (b.data[i] << 16) | (b.data[i + 1] << 8) | b.data[i + 2] : -1; }, DARK = 0x373737, LIGHT = 0xffffff;
  for (let y = 1; y < b.h; y++) for (let x = 1; x < b.w; x++) {
    if (px(x - 1, y - 1) !== DARK || px(x, y - 1) !== DARK || px(x - 1, y) !== DARK || px(x, y) === DARK) continue;
    let n = 0; while (px(x + n, y - 1) === DARK) n++; let m = 0; while (px(x - 1, y + m) === DARK) m++; if (n !== m || n < 16 || n > 26) continue;
    let ok = true; for (let i = 1; i < n && ok; i++) ok = px(x + n, y + i) === LIGHT && px(x + i, y + n) === LIGHT; if (ok) out.push({ x, y, n, kind: 'menu' });
  }
  const extra: Record<string, number[][]> = { brewing_stand: [[56, 51], [79, 58], [102, 51], [79, 17], [17, 17]], crafter: [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => [26 + c * 18, 17 + r * 18])).concat([[134, 35]]), horse: [[8, 18], [8, 36]], nautilus: [[8, 18], [8, 36]] };
  for (const [x, y] of extra[path.split('/').pop()!.slice(0, -4)] || []) if (!out.some((s) => Math.abs(s.x - x) < 6 && Math.abs(s.y - y) < 6)) out.push({ x, y, n: 16, kind: 'menu' });
  // The player's own rows are the last four full rows of nine: three for the bag, then the hotbar.
  const rows = new Map<number, Slot[]>(); for (const s of out) rows.set(s.y, [...(rows.get(s.y) || []), s]); const nine = [...rows].filter(([, l]) => l.length >= 9).sort((a, b) => a[0] - b[0]); if (nine.length >= 4 && !/tab_item/.test(path)) nine.slice(-4).forEach(([, l], i) => { for (const s of l.slice(0, 9)) s.kind = i === 3 ? 'bar' : 'bag'; }); else if (nine.length && /tab_/.test(path)) for (const s of nine[nine.length - 1][1]) s.kind = 'bar';
  return out.length ? { w: b.w, h: b.h, slots: out } : null;
}
const SAMPLE = ['iron_sword', 'bread', 'apple', 'diamond', 'ender_pearl', 'emerald', 'iron_pickaxe', 'golden_apple', 'bucket', 'stick', 'redstone', 'gold_ingot', 'book', 'arrow', 'egg', 'bone', 'coal', 'feather'];
/** A few real item pictures, including your own versions of them. */
export async function sampleItems(): Promise<HTMLCanvasElement[]> { const d = useStore.getState().caps.itemDir; return (await Promise.all(SAMPLE.map((n) => { const p = `assets/minecraft/textures/${d}/${n}.png`; return exists(p) ? texCanvas(p) : null; }))).filter(Boolean) as HTMLCanvasElement[]; }
export const SLOT_COLORS = { menu: '#ff9f5a', bag: '#5fd0b4', bar: '#f2cd4e' };
export const SLOT_NAMES = { menu: 'This menu', bag: 'Inventory', bar: 'Hotbar' };
