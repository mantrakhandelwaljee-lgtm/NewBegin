import { useEffect, useRef } from 'react';
import { X, LoaderCircle, AlertCircle, ArrowRight } from 'lucide-react';
export function Button({ children, variant = 'primary', busy = false, className = '', ...props }) {
  return (
    <button
      {...props}
      disabled={props.disabled || busy}
      className={`button ${variant} ${className}`}
    >
      {busy ? <LoaderCircle size={18} className="spin" aria-hidden="true" /> : null}
      {children}
    </button>
  );
}
export function Field({ label, children, hint, className = '' }) {
  return (
    <label className={`field ${className}`}>
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
export function Notice({ children, kind = 'error' }) {
  return (
    <div className={`notice ${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      <AlertCircle size={18} aria-hidden="true" />
      <span>{children}</span>
    </div>
  );
}
export function Empty({ title, children, action, icon: Icon = ArrowRight }) {
  return (
    <div className="empty">
      <Icon size={28} strokeWidth={1.5} />
      <h3>{title}</h3>
      <p>{children}</p>
      {action}
    </div>
  );
}
export function Avatar({ member, size = 'normal' }) {
  const index = [...(member?.id || '')].reduce((s, c) => s + c.charCodeAt(0), 0) % 5;
  return (
    <span className={`avatar avatar-${index} ${size}`} aria-hidden="true">
      {(member?.name || '?')
        .split(' ')
        .map((n) => n[0])
        .slice(0, 2)
        .join('')
        .toUpperCase()}
    </span>
  );
}
export function Modal({ title, children, onClose, wide = false }) {
  const ref = useRef(null),
    close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const dialog = ref.current,
      previous = document.activeElement,
      savedScroll = window.scrollY,
      oldOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.showModal();
    const handler = (e) => {
      e.preventDefault();
      close.current();
    };
    dialog.addEventListener('cancel', handler);
    return () => {
      dialog.removeEventListener('cancel', handler);
      dialog.close();
      document.body.style.overflow = oldOverflow;
      window.scrollTo(0, savedScroll);
      previous?.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog ref={ref} className={`dialog ${wide ? 'wide' : ''}`} aria-label={title}>
      <div className="dialog-top">
        <h2>{title}</h2>
        <button className="icon-button" aria-label="Close dialog" onClick={onClose}>
          <X size={22} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
