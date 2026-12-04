"use client";

import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { IconClose } from "./icons";

type Props = {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  /** "dialog" is centred; "drawer" is a full-height panel from the left, for the ☰ menu. */
  variant?: "dialog" | "drawer";
  children: ReactNode;
};

const SHAPE = {
  dialog: "m-auto w-[min(32rem,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)] rounded-2xl",
  drawer: "m-0 h-dvh max-h-none w-[min(20rem,85vw)] rounded-r-2xl",
};

/**
 * A modal dialog (native <dialog>: focus stays inside, Esc and a click outside close it). Settings and
 * occasional tools open here so the dashboard itself stays one screen (RULES.md, rule 1).
 */
export function Modal({ open, onClose, title, variant = "dialog", children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open]);

  // When the page is hidden by a navigation, close it, so it isn't open when the page comes back.
  useLayoutEffect(() => {
    const d = ref.current;
    return () => {
      if (d?.open) d.close();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      // A click on the backdrop lands on the <dialog> itself; clicks inside land on its content.
      onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
      className={`border border-line bg-white p-0 text-ink shadow-float backdrop:bg-ink/40 ${SHAPE[variant]}`}
    >
      <div className={`flex flex-col ${variant === "drawer" ? "h-full" : "max-h-[calc(100dvh-2rem)]"}`}>
        <div className="flex shrink-0 items-center gap-2 border-b border-line py-1 pr-1 pl-4">
          <h2 id={titleId} className="min-w-0 flex-1 truncate text-base font-bold">{title}</h2>
          <button
            type="button"
            className="btn btn-icon text-mute hover:bg-cloud hover:text-ink"
            aria-label="Close"
            onClick={() => ref.current?.close()}
          >
            <IconClose />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
      </div>
    </dialog>
  );
}
