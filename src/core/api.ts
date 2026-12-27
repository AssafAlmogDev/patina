export class ApiError extends Error { constructor(m: string, public code?: string) { super(m); } }
export async function api<T = any>(method: string, url: string, body?: any): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api/${url}`, { method, headers: { 'x-patina': '1' }, body: body === undefined ? undefined : body instanceof Blob || body instanceof ArrayBuffer ? body : JSON.stringify(body) });
  } catch { throw new ApiError('Patina\'s background service is not responding. Restart the app.'); }
  const j = await r.json().catch(() => ({ error: `Unexpected answer (${r.status}).` }));
  if (!r.ok) throw new ApiError(j.error || 'Something went wrong.', j.code);
  return j;
}
export const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
export const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
