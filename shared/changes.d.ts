export const RENAMES: [number, string, string][];
export function renamed(path: string, from: number, to: number): string | null;
export function lockedKey(key: string, format: number): boolean;
export function screenVertex(format: number): string;
export function convertEffect(j: any, to: number): any | null;
export function convertShader(src: string, name: string, from: number, to: number): { text: string; ok: boolean };
export function convertModel(j: any, to: number): any | null;
