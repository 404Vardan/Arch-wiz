import { useEffect, useRef } from 'react';

let locks = 0;

/** Stops the page behind an overlay from scrolling. Safe to nest. */
export function useScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    if (++locks === 1) document.documentElement.style.overflow = 'hidden';
    return () => {
      if (--locks === 0) document.documentElement.style.overflow = '';
    };
  }, [active]);
}

/** Closes on Escape, and returns focus to the element that opened the dialog. */
export function useDialog(isOpen: boolean, onClose: () => void) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!isOpen) return;
    const opener = document.activeElement as HTMLElement | null;
    document.querySelector<HTMLElement>('[role="dialog"] [data-autofocus]')?.focus({ preventScroll: true });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      opener?.focus?.({ preventScroll: true });
    };
  }, [isOpen]);
}
