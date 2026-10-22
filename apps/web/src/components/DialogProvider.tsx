'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';

export interface ConfirmOptions {
  title?: string;
  message?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Red confirm button, for deleting or cancelling things. */
  danger?: boolean;
}
export interface PromptOptions extends ConfirmOptions {
  inputLabel?: string;
  placeholder?: string;
  defaultValue?: string;
  /** Block the confirm button until something is typed. */
  required?: boolean;
  /** Use a taller multi-line box (for reasons and notes). Default true. */
  multiline?: boolean;
  type?: 'text' | 'number';
  minLength?: number;
  /** Show a short list of options to pick from instead of a text box (the picked value is returned). */
  choices?: Array<{ value: string; label: string; hint?: string }>;
}
type ToastKind = 'success' | 'error' | 'info';

interface Dialogs {
  confirm: (o: ConfirmOptions | string) => Promise<boolean>;
  /** Resolves with the text, or null if the person cancelled. */
  prompt: (o: PromptOptions | string) => Promise<string | null>;
  /** A message that needs reading, with one button. */
  alert: (o: ConfirmOptions | string) => Promise<void>;
  /** A short message that fades by itself (saved, failed, etc.). */
  notify: (message: string, kind?: ToastKind) => void;
}

const Ctx = createContext<Dialogs | null>(null);

type Active =
  | { kind: 'confirm'; o: ConfirmOptions; resolve: (v: boolean) => void }
  | { kind: 'alert'; o: ConfirmOptions; resolve: () => void }
  | { kind: 'prompt'; o: PromptOptions; resolve: (v: string | null) => void };

const norm = <T extends ConfirmOptions>(o: T | string): T => (typeof o === 'string' ? ({ message: o } as T) : o);

/** Site-wide replacement for the browser's plain confirm, prompt and alert boxes. Mounted once in the root layout. */
export function DialogProvider({ children }: { children: React.ReactNode }) {
  const [queue, setQueue] = useState<Active[]>([]);
  const [toasts, setToasts] = useState<Array<{ id: number; message: string; kind: ToastKind }>>([]);
  const toastId = useRef(0);

  const push = useCallback((a: Active) => setQueue((q) => [...q, a]), []);
  const shift = useCallback(() => setQueue((q) => q.slice(1)), []);

  const api = useMemo<Dialogs>(
    () => ({
      confirm: (o) => new Promise<boolean>((resolve) => push({ kind: 'confirm', o: norm(o), resolve })),
      prompt: (o) => new Promise<string | null>((resolve) => push({ kind: 'prompt', o: norm(o), resolve })),
      alert: (o) => new Promise<void>((resolve) => push({ kind: 'alert', o: norm(o), resolve })),
      notify: (message, kind = 'info') => {
        const id = ++toastId.current;
        setToasts((t) => [...t.slice(-3), { id, message, kind }]);
        setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 7000 : 4500);
      }
    }),
    [push]
  );

  const current = queue[0];

  return (
    <Ctx.Provider value={api}>
      {children}
      {current && <DialogView key={queue.length + (current.kind || '')} active={current} done={shift} />}
      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.kind}`} role={t.kind === 'error' ? 'alert' : 'status'}>
            {t.kind === 'success' ? <CheckCircle2 size={18} /> : t.kind === 'error' ? <XCircle size={18} /> : <Info size={18} />}
            <span>{t.message}</span>
            <button type="button" aria-label="Dismiss" onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))}><X size={14} /></button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

function DialogView({ active, done }: { active: Active; done: () => void }) {
  const o = active.o as PromptOptions;
  const isPrompt = active.kind === 'prompt';
  const [value, setValue] = useState(isPrompt ? o.defaultValue || '' : '');
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement & HTMLInputElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const previous = useRef<Element | null>(null);

  const multiline = o.multiline !== false;
  const trimmed = value.trim();
  const valid = !isPrompt || (o.choices ? !!value : (!o.required || trimmed.length > 0) && (!o.minLength || trimmed.length >= o.minLength));

  const finish = useCallback(
    (ok: boolean) => {
      if (active.kind === 'confirm') active.resolve(ok);
      else if (active.kind === 'alert') active.resolve();
      else active.resolve(ok ? value : null);
      done();
    },
    [active, value, done]
  );

  // Focus the box on open, give focus back on close, keep Tab inside, and close on Escape.
  useEffect(() => {
    previous.current = document.activeElement;
    const t = setTimeout(() => (isPrompt ? inputRef.current : confirmRef.current)?.focus(), 30);
    document.body.style.overflow = 'hidden';
    return () => {
      clearTimeout(t);
      document.body.style.overflow = '';
      (previous.current as HTMLElement | null)?.focus?.();
    };
  }, [isPrompt]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); finish(false); return; }
    if (e.key === 'Tab' && boxRef.current) {
      const f = Array.from(boxRef.current.querySelectorAll<HTMLElement>('button, input, textarea')).filter((x) => !x.hasAttribute('disabled'));
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
    if (e.key === 'Enter' && isPrompt && !multiline && valid) { e.preventDefault(); finish(true); }
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && valid) { e.preventDefault(); finish(true); }
  };

  const title = o.title || (active.kind === 'prompt' ? 'Please confirm' : active.kind === 'alert' ? 'Notice' : 'Are you sure?');
  const Icon = o.danger ? AlertTriangle : Info;

  return (
    <div className="dlg-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget && active.kind !== 'prompt') finish(false); }} onKeyDown={onKey}>
      <div className="dlg" role={active.kind === 'alert' ? 'alertdialog' : 'dialog'} aria-modal="true" aria-labelledby="dlg-title" aria-describedby={o.message ? 'dlg-msg' : undefined} ref={boxRef}>
        <div className="dlg-head">
          <span className={`dlg-icon${o.danger ? ' is-danger' : ''}`}><Icon size={20} /></span>
          <h2 id="dlg-title">{title}</h2>
          <button type="button" className="dlg-x" aria-label="Close" onClick={() => finish(false)}><X size={18} /></button>
        </div>
        {o.message && <div id="dlg-msg" className="dlg-msg">{o.message}</div>}
        {isPrompt && o.choices && (
          <div className="dlg-field" role="radiogroup" aria-label={o.inputLabel || title}>
            {o.inputLabel && <span>{o.inputLabel}</span>}
            {o.choices.map((c) => (
              <label key={c.value} className={`dlg-choice${value === c.value ? ' is-picked' : ''}`}>
                <input type="radio" name="dlg-choice" checked={value === c.value} onChange={() => setValue(c.value)} />
                <b>{c.label}</b>
                {c.hint && <small>{c.hint}</small>}
              </label>
            ))}
          </div>
        )}
        {isPrompt && !o.choices && (
          <label className="dlg-field">
            {o.inputLabel && <span>{o.inputLabel}{o.required ? ' *' : ''}</span>}
            {multiline ? (
              <textarea ref={inputRef as any} rows={4} value={value} placeholder={o.placeholder} onChange={(e) => setValue(e.target.value)} />
            ) : (
              <input ref={inputRef as any} type={o.type || 'text'} value={value} placeholder={o.placeholder} onChange={(e) => setValue(e.target.value)} />
            )}
            {o.minLength && trimmed.length < o.minLength && <em>At least {o.minLength} characters.</em>}
          </label>
        )}
        <div className="dlg-actions">
          {active.kind !== 'alert' && (
            <button type="button" className="dlg-btn dlg-cancel" onClick={() => finish(false)}>{o.cancelLabel || 'Cancel'}</button>
          )}
          <button type="button" ref={confirmRef} className={`dlg-btn ${o.danger ? 'dlg-danger' : 'dlg-ok'}`} disabled={!valid} onClick={() => finish(true)}>
            {o.confirmLabel || (active.kind === 'alert' ? 'OK' : active.kind === 'prompt' ? 'Save' : 'Confirm')}
          </button>
        </div>
      </div>
    </div>
  );
}

export function useDialogs(): Dialogs {
  const c = useContext(Ctx);
  if (!c) {
    // Outside the provider (should not happen): fall back to the browser's own boxes so nothing breaks.
    return {
      confirm: async (o) => window.confirm(String(typeof o === 'string' ? o : o.message || '')),
      prompt: async (o) => window.prompt(String(typeof o === 'string' ? o : o.message || ''), typeof o === 'string' ? '' : o.defaultValue || ''),
      alert: async (o) => window.alert(String(typeof o === 'string' ? o : o.message || '')),
      notify: (m) => window.alert(m)
    };
  }
  return c;
}
