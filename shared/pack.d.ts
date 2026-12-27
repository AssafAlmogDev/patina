export type Fmt = [number, number];
export interface Caps { flat: boolean; blockDir: string; itemDir: string; customItems: 'items'|'overrides'|'damage'|'none'; components: boolean; itemStrings: boolean; fontProviders: boolean; postEffects: 'inline'|'program'|'legacy'|'none'; postUniforms: 'blocks'|'list'; postDir: string; equipment: boolean; atlases: boolean; freeRotation: boolean; minMax: boolean; postCommand: boolean; shadeOverride: boolean }
export const FORMATS: Record<string, Fmt>;
export const CATEGORIES: [string, string][];
export function capabilities(format: Fmt | number, version?: string): Caps;
export function packMcmeta(o: any): any;
export function readMcmeta(j: any): any;
export function categoryOf(path: string): string;
export function slug(s: string): string;
export function fullId(id: string, ns?: string): string;
export function idToPath(id: string, dir: string, ext: string): string;
export function isMerged(path: string): boolean;
export function parseLang(t: string): Record<string, string>;
export function writeLang(o: Record<string, string>): string;
export function mergeFile(p: string, a: string, b: string): string;
export function diffFile(p: string, a: string, b: string): string | null;
