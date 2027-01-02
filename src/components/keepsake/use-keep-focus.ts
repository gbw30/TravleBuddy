import { useEffect, useLayoutEffect, useRef } from "react";

/**
 * A button that is off while its own request runs loses the keyboard's focus,
 * and the next Tab starts at the top of the page. This gives the focus back to
 * it afterwards, unless it has gone somewhere else meanwhile.
 */
export function useKeepFocus(busy: boolean) {
  const lost = useRef<HTMLElement | null>(null);
  useEffect(() => {
    // The browser takes the focus as soon as the button goes off, so a look
    // at the focused element afterwards comes too late.
    const left = ({ target }: FocusEvent) => {
      if (
        target instanceof HTMLElement &&
        target.matches(":disabled, [inert] *")
      ) {
        lost.current = target;
      }
    };
    const entered = () => {
      lost.current = null;
    };
    document.addEventListener("focusout", left);
    document.addEventListener("focusin", entered);
    return () => {
      document.removeEventListener("focusout", left);
      document.removeEventListener("focusin", entered);
    };
  }, []);
  useLayoutEffect(() => {
    if (busy) return;
    if (document.activeElement === document.body && lost.current?.isConnected) {
      lost.current.focus({ preventScroll: true });
    }
  }, [busy]);
}
