// Every screen is listed here. To add an editor, write a component and add one line.
import { lazy, type ComponentType } from 'react';
import { LayoutDashboard, Paintbrush, Box, Sword, AudioLines, Sparkles, Type, Languages, Grid3x3, Package, Cat, AppWindow, Wind, Shield, Frame, CloudSun, FlaskConical, ScrollText, FileJson, Settings, PackageCheck } from 'lucide-react';

export interface Page { id: string; title: string; icon: any; group: string; view: ComponentType<{ arg?: string }>; cats?: string[]; full?: boolean; keep?: boolean }
const L = (f: () => Promise<any>, n: string) => lazy(() => f().then((m) => ({ default: m[n] })));
const gal = (cat: string) => lazy(() => import('./Gallery').then((m) => ({ default: () => <m.Gallery key={cat} cat={cat} /> })));

export const PAGES: Page[] = [
  { id: 'overview', title: 'Overview', icon: LayoutDashboard, group: '', view: L(() => import('./Overview'), 'Overview') },
  { id: 'textures', title: 'Texture editor', icon: Paintbrush, group: 'Create', view: L(() => import('../texture/TexturePage'), 'TexturePage') },
  { id: 'models', title: '3D models', icon: Box, group: 'Create', view: L(() => import('../model/ModelPage'), 'ModelPage') },
  { id: 'custom', title: 'Custom items', icon: Sword, group: 'Create', view: L(() => import('./CustomItems'), 'CustomItems') },
  { id: 'sounds', title: 'Sounds', icon: AudioLines, group: 'Create', view: L(() => import('./Sounds'), 'Sounds'), cats: ['sounds'] },
  { id: 'effects', title: 'Screen effects', icon: Sparkles, group: 'Create', view: L(() => import('./Effects'), 'Effects'), cats: ['shaders'] },
  { id: 'fonts', title: 'Fonts', icon: Type, group: 'Create', view: L(() => import('./Fonts'), 'Fonts'), cats: ['fonts'] },
  { id: 'languages', title: 'Languages', icon: Languages, group: 'Create', view: L(() => import('./Lang'), 'LangPage'), cats: ['lang'] },
  { id: 'blocks', title: 'Blocks', icon: Grid3x3, group: 'Browse', view: L(() => import('./Objects'), 'Blocks'), cats: ['block', 'blockstates'] },
  { id: 'items', title: 'Items', icon: Package, group: 'Browse', view: L(() => import('./Objects'), 'Items'), cats: ['item', 'itemdefs'] },
  { id: 'entities', title: 'Entities', icon: Cat, group: 'Browse', view: gal('entity'), cats: ['entity'] },
  { id: 'gui', title: 'Interface', icon: AppWindow, group: 'Browse', view: gal('gui'), cats: ['gui'] },
  { id: 'particles', title: 'Particles', icon: Wind, group: 'Browse', view: L(() => import('./Particles'), 'Particles'), cats: ['particle'] },
  { id: 'armor', title: 'Armor & equipment', icon: Shield, group: 'Browse', view: L(() => import('./Armor'), 'Armor'), cats: ['armor'] },
  { id: 'paintings', title: 'Paintings', icon: Frame, group: 'Browse', view: gal('painting'), cats: ['painting'] },
  { id: 'environment', title: 'Environment', icon: CloudSun, group: 'Browse', view: gal('environment'), cats: ['environment'] },
  { id: 'misc', title: 'Effects & misc', icon: FlaskConical, group: 'Browse', view: gal('effect'), cats: ['effect', 'texother'] },
  { id: 'texts', title: 'Splashes & texts', icon: ScrollText, group: 'Browse', view: L(() => import('./Texts'), 'Texts'), cats: ['texts'] },
  { id: 'files', title: 'All files', icon: FileJson, group: 'Browse', view: L(() => import('./Files'), 'Files') },
  { id: 'settings', title: 'Pack settings', icon: Settings, group: 'Finish', view: L(() => import('./PackSettings'), 'PackSettings') },
  { id: 'export', title: 'Export', icon: PackageCheck, group: 'Finish', view: L(() => import('./Export'), 'Export') },
];
