export function cropFace(f: string, face: any, from: number[], to: number[], lo: number[], hi: number[]): any;
export function cutOverlaps<T extends { from: number[]; to: number[]; faces: any }>(elements: T[], solid: (e: T) => boolean, only?: number[]): { elements: T[]; map: number[][]; cut: number; skipped: number; removed: number };
