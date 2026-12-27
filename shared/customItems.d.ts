import type { Caps } from './pack.js';
export interface CustomItem { id: string; item: string; name: string; model: string | null; cmd: number | null; text: string; flag?: number | null; color?: string; raw?: any }
export function modelData(c: CustomItem): string[];
export function itemNode(c: CustomItem): any;
export const DURABILITY: Record<string, number>;
export function giveCommands(c: CustomItem, caps: Caps): string[];
export function splitItemDef(d: any): { base: any; found: any[] };
export function buildItemDef(d: any, items: CustomItem[]): any;
export function splitOverrides(m: any, item: string, mode: string): { base: any; found: any[] };
export function buildOverrides(m: any, items: CustomItem[], item: string, mode: string): any;
