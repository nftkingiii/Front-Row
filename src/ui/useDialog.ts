import { useEffect, useRef, useState } from 'react';

let open = 0;
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex="0"]';

/** Makes a full-screen dialog behave: the page behind stays still, Tab stays inside, and focus goes back where it came from. */
export function useDialog<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [opener] = useState(() => document.activeElement as HTMLElement | null);
  useEffect(() => {
    const el = ref.current;
    open += 1;
    document.documentElement.classList.add('dialog-open');
    if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !el) return;
      const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (!items.length) return e.preventDefault();
      const first = items[0], last = items[items.length - 1], at = document.activeElement;
      if (e.shiftKey && (at === first || at === el)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus(); }
    };
    el?.addEventListener('keydown', onKey);
    return () => {
      el?.removeEventListener('keydown', onKey);
      open -= 1;
      if (!open) document.documentElement.classList.remove('dialog-open');
      if (!opener?.isConnected) return;
      opener.focus({ preventScroll: true });
      // the button that opened this may be switched off by now, so stay inside the dialog it belongs to
      if (document.activeElement !== opener) opener.closest<HTMLElement>('[role="dialog"]')?.focus({ preventScroll: true });
    };
  }, [opener]);
  return ref;
}
