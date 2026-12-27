// The code editor used for shaders, JSON, language files and plain texts.
import { useEffect, useRef, type CSSProperties } from 'react';
import { basicSetup } from 'codemirror';
import { Annotation, EditorState, Compartment } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { indentWithTab } from '@codemirror/commands';
import { HighlightStyle, StreamLanguage, syntaxHighlighting, indentUnit } from '@codemirror/language';
import { json, jsonParseLinter } from '@codemirror/lang-json';
import { shader } from '@codemirror/legacy-modes/mode/clike';
import { autocompletion, type CompletionSource } from '@codemirror/autocomplete';
import { forceLinting, linter, lintGutter, type Diagnostic } from '@codemirror/lint';
import { tags as t } from '@lezer/highlight';
import { glslSource, jsonSource, langSource, codeSource } from './complete';

export type Lang = 'json' | 'glsl' | 'lang' | 'text';
export const langOf = (p: string): Lang => /\.(json|mcmeta)$/.test(p) ? 'json' : /\.(fsh|vsh|glsl)$/.test(p) ? 'glsl' : p.endsWith('.lang') ? 'lang' : 'text';
export interface Problem { line: number; message: string; warn?: boolean }
const hl = HighlightStyle.define([{ tag: [t.keyword, t.modifier, t.controlKeyword], color: 'var(--c-key)' }, { tag: [t.typeName, t.standard(t.name), t.propertyName], color: 'var(--c-type)' }, { tag: [t.string, t.special(t.string)], color: 'var(--c-str)' }, { tag: [t.number, t.bool, t.null, t.atom], color: 'var(--c-num)' }, { tag: t.comment, color: 'var(--faint)', fontStyle: 'italic' }, { tag: [t.meta, t.processingInstruction], color: 'var(--c-meta)' }]);
const theme = EditorView.theme({
  '&': { height: '100%', background: 'var(--bg)', color: 'var(--text)', fontSize: '13px' }, '&.cm-focused': { outline: 'none' }, '.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: '1.6' }, '.cm-gutters': { background: 'var(--bg)', color: 'var(--faint)', border: 'none' }, '.cm-activeLine,.cm-activeLineGutter': { background: 'color-mix(in srgb,var(--hover) 55%,transparent)' }, '.cm-cursor': { borderLeftColor: 'var(--acc)' }, '&.cm-focused>.cm-scroller>.cm-selectionLayer .cm-selectionBackground,.cm-selectionBackground': { background: 'color-mix(in srgb,var(--acc) 32%,transparent)' }, '.cm-content ::selection': { background: 'transparent', color: 'inherit' },
  '.cm-tooltip': { background: 'var(--raised)', border: '1px solid var(--line2)', borderRadius: '6px', color: 'var(--text)', overflow: 'hidden' }, '.cm-tooltip.cm-tooltip-autocomplete>ul': { fontFamily: 'var(--mono)', maxHeight: '260px' }, '.cm-tooltip-autocomplete>ul>li[aria-selected]': { background: 'var(--acc-bg)', color: 'var(--text)' }, '.cm-completionInfo': { padding: '8px 10px', maxWidth: '320px', fontFamily: 'var(--sans)' }, '.cm-panels': { background: 'var(--panel)', color: 'var(--text)', borderColor: 'var(--line)' }, '.cm-panel input,.cm-panel button': { background: 'var(--raised)', color: 'var(--text)', border: '1px solid var(--line)', borderRadius: '4px' }, '.cm-matchingBracket': { background: 'var(--acc-bg)!important', outline: '1px solid var(--acc)' }, '.cm-selectionMatch,.cm-searchMatch': { background: 'var(--acc-bg)' }, '.cm-foldPlaceholder': { background: 'var(--raised)', border: 'none', color: 'var(--dim)' }, '.cm-diagnostic-error': { borderLeftColor: 'var(--bad)' },
});
const codes = StreamLanguage.define({ token(s) { if (s.match(/^§[0-9a-fk-orA-FK-OR]/)) return 'keyword'; if (s.match(/^%(\d+\$)?[sd]/)) return 'number'; if (s.sol() && s.match(/^#.*/)) return 'comment'; s.next(); s.eatWhile(/[^§%#]/); return null; } });
const props = StreamLanguage.define({ token(s) { if (s.sol() && s.match(/^#.*/)) return 'comment'; if (s.sol() && s.match(/^[^=]+(?==)/)) return 'propertyName'; if (s.match(/^§[0-9a-fk-or]/i)) return 'keyword'; if (s.match(/^%(\d+\$)?[sd]/)) return 'number'; s.next(); return null; } });

/** Marks text that came from the app, so only real typing counts as a change. */
const external = Annotation.define<boolean>();
export function Code({ value, onChange, lang, path = '', onSave, problems, style, label = 'Code editor' }: { value: string; onChange: (v: string) => void; lang: Lang; path?: string; onSave?: () => void; problems?: Problem[]; style?: CSSProperties; label?: string }) {
  const el = useRef<HTMLDivElement>(null), view = useRef<EditorView | null>(null), cb = useRef({ onChange, onSave }), pr = useRef(problems); cb.current = { onChange, onSave }; pr.current = problems;
  useEffect(() => {
    const src: CompletionSource[] = lang === 'json' ? [jsonSource(path), codeSource] : lang === 'glsl' ? [glslSource] : lang === 'lang' ? [langSource, codeSource] : [codeSource], jl = jsonParseLinter();
    const lint = linter((v): Diagnostic[] => { const out = lang === 'json' && v.state.doc.length ? jl(v) : []; for (const p of pr.current || []) { const l = v.state.doc.line(Math.max(1, Math.min(v.state.doc.lines, p.line))); out.push({ from: l.from + (l.text.length - l.text.trimStart().length), to: l.to, severity: p.warn ? 'warning' : 'error', message: p.message }); } return out; }, { delay: 250 });
    const v = (view.current = new EditorView({ parent: el.current!, state: EditorState.create({ doc: value, extensions: [basicSetup, theme, syntaxHighlighting(hl), indentUnit.of(lang === 'glsl' ? '    ' : '  '), new Compartment().of(lang === 'json' ? json() : lang === 'glsl' ? StreamLanguage.define(shader) : lang === 'lang' ? props : codes), autocompletion({ override: src, icons: false, activateOnTyping: true }), lint, lintGutter(), lang === 'text' ? EditorView.lineWrapping : [], EditorView.contentAttributes.of({ 'aria-label': label }), keymap.of([indentWithTab, { key: 'Mod-s', preventDefault: true, run: () => { cb.current.onSave?.(); return true; } }]), EditorView.updateListener.of((u) => { if (u.docChanged && !u.transactions.some((t) => t.annotation(external))) cb.current.onChange(u.state.doc.toString()); })] }) }));
    return () => { v.destroy(); view.current = null; };
  }, [lang, path]);
  useEffect(() => { const v = view.current; if (v && v.state.doc.toString() !== value.replace(/\r\n?/g, '\n')) v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value }, annotations: external.of(true) }); }, [value]);
  useEffect(() => { if (view.current) forceLinting(view.current); }, [problems]);
  return <div ref={el} style={{ flex: 1, minHeight: 0, minWidth: 0, overflow: 'hidden', ...style }} onKeyDown={(e) => { if (e.key !== 'Escape') e.stopPropagation(); }} />;
}
