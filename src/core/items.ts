import { allFiles, filesIn, readJson, useStore } from './store';
import { DURABILITY } from '../../shared/customItems.js';
/** Every base item in this version, in the form Minecraft names them. */
export async function itemIds(): Promise<string[]> {
  const { caps } = useStore.getState();
  if (caps.customItems === 'items') return allFiles().filter((f) => /^assets\/minecraft\/items\/.+\.json$/.test(f)).map((f) => f.slice(23, -5));
  const models = filesIn('models').filter((f) => /^assets\/minecraft\/models\/item\/[^/]+\.json$/.test(f)).map((f) => f.slice(29, -5));
  if (caps.customItems === 'damage') return models.filter((m) => m in DURABILITY);
  const lang = await readJson('assets/minecraft/lang/en_us.json', 'vanilla') || {}; return models.filter((m) => `item.minecraft.${m}` in lang || `block.minecraft.${m}` in lang);
}
