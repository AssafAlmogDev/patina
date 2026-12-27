// How Patina itself looks and behaves. Kept on this computer, not in the pack.
import { create } from 'zustand';
export interface Prefs { accent: string; scale: number; right: 'erase' | 'second'; slots: boolean; slotItems: boolean; mic: string; clean: boolean; party: boolean }
const DEF: Prefs = { accent: 'copper', scale: 1, right: 'erase', slots: true, slotItems: true, mic: '', clean: true, party: true };
const saved = (() => { try { return JSON.parse(localStorage.getItem('prefs') || '{}'); } catch { return {}; } })();
export const usePrefs = create<Prefs>(() => ({ ...DEF, ...saved }));
export function setPref(p: Partial<Prefs>) { usePrefs.setState(p); localStorage.setItem('prefs', JSON.stringify(usePrefs.getState())); look(); }
/** Accent colours named after what they look like in game. */
export const ACCENTS: [id: string, name: string, swatch: string][] = [['copper', 'Copper', '#ea9068'], ['grass', 'Grass', '#7cc34f'], ['diamond', 'Diamond', '#4fd3cf'], ['lapis', 'Lapis', '#6f97f2'], ['amethyst', 'Amethyst', '#b48af0'], ['redstone', 'Redstone', '#f0685c'], ['gold', 'Gold', '#e8bf45'], ['cherry', 'Cherry', '#ee93bd']];
export function look() { const p = usePrefs.getState(), d = document.documentElement; d.dataset.accent = p.accent; (document.body.style as any).zoom = p.scale === 1 ? '' : String(p.scale); }
look();

/** A short burst of pixels for the good moments. */
export function party(x = innerWidth / 2, y = innerHeight / 2) {
  if (!usePrefs.getState().party || matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = innerWidth; c.height = innerHeight; c.style.cssText = 'position:fixed;inset:0;z-index:99;pointer-events:none'; document.documentElement.append(c);
  const col = ACCENTS.map((a) => a[2]), P = Array.from({ length: 70 }, () => { const a = Math.random() * 6.283, v = 3 + Math.random() * 8; return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 5, s: 4 + Math.floor(Math.random() * 3) * 2, c: col[Math.floor(Math.random() * col.length)] }; }); let n = 0;
  const f = () => { g.clearRect(0, 0, c.width, c.height); g.globalAlpha = Math.max(0, 1 - n / 70); for (const p of P) { p.x += p.vx; p.y += p.vy; p.vy += 0.35; p.vx *= 0.98; g.fillStyle = p.c; g.fillRect(Math.round(p.x / 2) * 2, Math.round(p.y / 2) * 2, p.s, p.s); } if (++n < 70) requestAnimationFrame(f); else c.remove(); }; f();
}
