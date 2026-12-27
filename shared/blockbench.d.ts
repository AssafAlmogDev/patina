export interface BBTexture { name: string; source: string | null; ratio: number; frametime: number; interpolate: boolean }
export interface BBModel { elements: any[]; textures: BBTexture[]; display: Record<string, any>; resolution: { width: number; height: number }; size: number; notes: { rounded: number; shapes: number; animations: number; scaled: number; moved: boolean }; more: Record<string, any> }
export function isGeometry(j: any): boolean;
export function isBlockbench(j: any): boolean;
export function fromGeometry(j: any): any;
export function readBlockbench(j: any, opt?: { free?: boolean }): BBModel;
export function euler(x?: number, y?: number, z?: number): number[];
export function angles(m: number[]): number[];
export function turnFaces(faces: Record<string, any>, q: number[]): Record<string, any>;
export function boxUv(from: number[], to: number[], at?: number[], mirror?: boolean): Record<string, { uv: number[] }>;
