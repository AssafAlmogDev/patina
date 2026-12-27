import { useEffect, useRef, type CSSProperties } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { onTexture, texCanvas, type Built } from '../core/three';
import { texPath } from '../core/resolve';

export function syncTextures(b: Built, path: string) {
  let hit = false;
  for (const [id, t] of b.textures) if (id !== '?' && texPath(id) === path) { hit = true; texCanvas(path).then((c) => { if (!c) return; if (t.image !== c || (t as any)._w !== c.width || (t as any)._h !== c.height) { t.dispose(); t.image = c; (t as any)._w = c.width; (t as any)._h = c.height; } t.needsUpdate = true; }); }
  return hit;
}
/** Small orbiting 3D preview that follows live texture edits. */
export function Viewer({ build, deps, style, spin, dist = 50, target = [8, 8, 8] }: { build: () => Promise<Built | null>; deps: any[]; style?: CSSProperties; spin?: boolean; dist?: number; target?: number[] }) {
  const ref = useRef<HTMLDivElement>(null), st = useRef<any>(null);
  useEffect(() => {
    const el = ref.current!, r = new THREE.WebGLRenderer({ antialias: true, alpha: true }), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(32, 1, 1, 600); r.setPixelRatio(Math.min(2, devicePixelRatio)); el.appendChild(r.domElement);
    cam.position.set(target[0] - dist * 0.55, target[1] + dist * 0.45, target[2] - dist * 0.75); const o = new OrbitControls(cam, r.domElement); o.target.set(target[0], target[1], target[2]); o.enableDamping = true; o.autoRotate = !!spin && !matchMedia('(prefers-reduced-motion: reduce)').matches; o.autoRotateSpeed = 1.6; o.addEventListener('start', () => { o.autoRotate = false; });
    const s = (st.current = { scene, built: null as Built | null }); const ro = new ResizeObserver(() => { const w = el.clientWidth || 1, h = el.clientHeight || 1; r.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); }); ro.observe(el);
    r.setAnimationLoop(() => { o.update(); r.render(scene, cam); });
    const off = onTexture((p) => s.built && syncTextures(s.built, p));
    return () => { off(); ro.disconnect(); r.setAnimationLoop(null); o.dispose(); s.built?.dispose(); r.dispose(); r.forceContextLoss(); r.domElement.remove(); st.current = null; };
  }, []);
  useEffect(() => { let on = true; build().then((b) => { const s = st.current; if (!on || !s) { b?.dispose(); return; } if (s.built) { s.scene.remove(s.built.group); s.built.dispose(); } s.built = b; if (b) s.scene.add(b.group); }).catch(console.warn); return () => { on = false; }; }, deps);
  return <div ref={ref} style={{ position: 'relative', overflow: 'hidden', minHeight: 0, ...style }} />;
}
