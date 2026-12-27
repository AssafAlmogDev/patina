import { useEffect, useRef, useState } from 'react';
import { Mic, Square, RefreshCw } from 'lucide-react';
import { Modal, Btn, Field, Toggle, IB } from '../ui/kit';
import { usePrefs, setPref } from '../core/prefs';
import { oops } from '../core/store';
import { audio, autoTrim, decode, peak, type Clip } from './audio';

/** Choose a microphone, see that it hears you, then record. */
export function Recorder({ onDone, onClose }: { onDone: (c: Clip) => void; onClose: () => void }) {
  const { mic, clean } = usePrefs(), [list, setList] = useState<MediaDeviceInfo[]>([]), [err, setErr] = useState(''), [on, setOn] = useState(false), [quiet, setQuiet] = useState(false), [heard, setHeard] = useState(false), [secs, setSecs] = useState(0), [used, setUsed] = useState(''), [again, setAgain] = useState(0);
  const cv = useRef<HTMLCanvasElement>(null), stream = useRef<MediaStream | null>(null), rec = useRef<MediaRecorder | null>(null), keep = useRef(true), live = useRef(true);
  useEffect(() => {
    let off = false, raf = 0, src: MediaStreamAudioSourceNode | null = null; setErr(''); setQuiet(false); setHeard(false); live.current = true;
    (async () => {
      const opt = { echoCancellation: false, noiseSuppression: clean, autoGainControl: clean }; let s: MediaStream;
      try { s = await navigator.mediaDevices.getUserMedia({ audio: { ...opt, ...(mic ? { deviceId: { exact: mic } } : {}) } }); }
      catch (e: any) { if (off) return; if (mic && /NotFound|Overconstrained/.test(e.name)) { setPref({ mic: '' }); return; } setErr(e.name === 'NotFoundError' ? 'No microphone was found. Plug one in, then try again.' : e.name === 'NotReadableError' ? 'Another program is using this microphone. Close it, or choose a different one.' : 'Windows is blocking the microphone. Open Settings, Privacy, Microphone, and turn on “Allow desktop apps to access your microphone”.'); return; }
      if (off) { s.getTracks().forEach((t) => t.stop()); return; }
      stream.current = s; const t = s.getAudioTracks()[0]; setUsed(t.getSettings().deviceId || ''); setList((await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput'));
      const a = audio(), an = a.createAnalyser(), buf = new Float32Array(an.fftSize), hist: number[] = []; src = a.createMediaStreamSource(s); src.connect(an); let loud = 0; const t0 = performance.now();
      const draw = () => { raf = requestAnimationFrame(draw); an.getFloatTimeDomainData(buf); let m = 0; for (const x of buf) m = Math.max(m, Math.abs(x)); loud = Math.max(loud, m); if (loud > 0.02) { setHeard(true); setQuiet(false); } else if (performance.now() - t0 > 3500) setQuiet(true); hist.push(m); const c = cv.current; if (!c) return; const w = (c.width = c.clientWidth), h = (c.height = c.clientHeight), g = c.getContext('2d')!, st = getComputedStyle(document.documentElement); if (hist.length > w / 6) hist.splice(0, hist.length - Math.floor(w / 6)); g.fillStyle = st.getPropertyValue(rec.current ? '--bad' : '--new'); hist.forEach((v, i) => { const q = Math.max(1, Math.round(Math.min(1, Math.sqrt(v)) * (h / 8))) * 4; g.fillRect(i * 6, Math.round(h / 2 - q), 4, q * 2); }); }; draw();
    })().catch(oops);
    return () => { off = true; cancelAnimationFrame(raf); src?.disconnect(); stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; };
  }, [mic, clean, again]);
  useEffect(() => () => { keep.current = false; if (rec.current?.state === 'recording') rec.current.stop(); }, []);
  useEffect(() => { if (!on) return; const t0 = Date.now(), i = setInterval(() => setSecs((Date.now() - t0) / 1000), 100); return () => clearInterval(i); }, [on]);
  const start = () => { const parts: Blob[] = [], r = new MediaRecorder(stream.current!); keep.current = true; r.ondataavailable = (e) => parts.push(e.data); r.onstop = async () => { rec.current = null; setOn(false); if (!keep.current) return; try { const c = await decode(await new Blob(parts).arrayBuffer()); if (peak(c) < 0.004) { setErr('That recording is silent. Pick another microphone above and check that the bars move when you talk.'); return; } onDone(autoTrim(c)); onClose(); } catch (e) { oops(e); } }; r.start(); rec.current = r; setSecs(0); setErr(''); setOn(true); };
  return <Modal title="Record a sound" onClose={onClose} width={520} footer={<><span className="grow dim num">{on ? `${secs.toFixed(1)} s` : ''}</span>{!on && <Btn onClick={onClose}>Cancel</Btn>}<Btn pri big icon={on ? Square : Mic} disabled={!used && !stream.current} onClick={() => on ? rec.current?.stop() : start()}>{on ? 'Stop and use it' : 'Start recording'}</Btn></>}>
    <Field label="Microphone"><div className="row"><select className="in" disabled={on} value={mic || used} onChange={(e) => setPref({ mic: e.target.value })}>{!list.length && <option value="">Looking for microphones…</option>}{list.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Microphone ${i + 1}`}</option>)}</select><IB icon={RefreshCw} title="Look again" disabled={on} onClick={() => setAgain((x) => x + 1)} /></div></Field>
    <div style={{ position: 'relative' }}><canvas ref={cv} aria-hidden style={{ width: '100%', height: 96, background: 'var(--slot)', borderRadius: 6, display: 'block' }} /></div>
    {err ? <div className="note warn" role="alert">{err}</div> : quiet ? <div className="note warn" role="status">We can’t hear anything. Choose another microphone above, or check that this one isn’t muted.</div> : <span className="small dim" role="status">{on ? 'Recording. Silence at the start and end is trimmed for you.' : heard ? 'We can hear you. Ready when you are.' : 'Say something. The bars should move.'}</span>}
    <Toggle checked={clean} onChange={(v) => { if (!on) setPref({ clean: v }); }}><span className="small">Clean up background noise and even out the volume</span></Toggle></Modal>;
}
