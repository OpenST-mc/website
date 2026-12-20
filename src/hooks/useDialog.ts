import { useLayoutEffect, useRef, type RefObject } from "react";

const focusableSelector =
  "a[href], button:not([disabled]), input:not([disabled]), " +
  "select:not([disabled]), textarea:not([disabled]), " +
  '[tabindex]:not([tabindex="-1"])';

interface DialogLayer {
  returnFocus: HTMLElement | null;
}

const dialogLayers: DialogLayer[] = [];

/**
 * Focus the first control or container on opening. Trap Tab, dismiss
 * on Escape and restore prior focus when closing or unmounting.
 */
export function useDialog<T extends HTMLElement>(
  active: boolean,
  onClose: () => void,
  covered = false,
): RefObject<T | null> {
  const ref = useRef<T>(null);
  const dialogState = useRef({ onClose, covered });
  useLayoutEffect(() => {
    dialogState.current = { onClose, covered };
  }, [onClose, covered]);

  // Install keyboard handling before the open dialog is painted.
  useLayoutEffect(() => {
    if (!active) return;
    const container = ref.current;
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const layer: DialogLayer = { returnFocus: previouslyFocused };
    const dialog = container instanceof HTMLDialogElement ? container : null;
    if (dialog && !dialog.open) {
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
    }
    dialogLayers.push(layer);

    const focusables = (): HTMLElement[] => {
      if (!container) return [];
      return Array.from(container.querySelectorAll<HTMLElement>(focusableSelector)).filter(
        (el) => el.tabIndex >= 0 && el.getAttribute("aria-hidden") !== "true",
      );
    };

    const firstFocusable = focusables()[0];
    (firstFocusable ?? container)?.focus();

    const onKeyDown = (event: KeyboardEvent): void => {
      if (dialogState.current.covered || dialogLayers.at(-1) !== layer) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        dialogState.current.onClose();
        return;
      }
      if (event.key !== "Tab" || !container) return;
      const list = focusables();
      if (list.length === 0) {
        event.preventDefault();
        container.focus();
        return;
      }
      const first = list[0]!;
      const last = list[list.length - 1]!;
      const current = document.activeElement;
      if (!container.contains(current)) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && (current === first || current === container)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && current === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      const index = dialogLayers.indexOf(layer);
      const above = dialogLayers[index + 1];
      // Hand off the return target before removing a covered layer.
      if (above && container?.contains(above.returnFocus)) above.returnFocus = layer.returnFocus;
      dialogLayers.splice(index, 1);
      if (dialog?.open) {
        if (typeof dialog.close === "function") dialog.close();
        else dialog.removeAttribute("open");
      }
      if (!above && layer.returnFocus?.isConnected) layer.returnFocus.focus();
    };
  }, [active]);

  return ref;
}
