import { useLayoutEffect } from "react";

import { useDialog } from "../../hooks/useDialog";

interface ImageZoomProps {
  url: string;
  name: string;
  onClose: () => void;
}

/** Show an enlarged image with keyboard and focus management. */
export function ImageZoom({ url, name, onClose }: ImageZoomProps) {
  const dialogRef = useDialog<HTMLDialogElement>(true, onClose);
  useLayoutEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-label={`图片预览：${name}`}
      tabIndex={-1}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className={
        "fixed inset-0 z-[200] m-0 h-full max-h-none w-full max-w-none border-0 p-0 " +
        "flex-col items-center justify-center bg-black/90 text-white backdrop-blur-xl open:flex"
      }
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label="收起图片预览"
        onClick={onClose}
        className="absolute inset-0 cursor-zoom-out"
      />
      <button
        type="button"
        onClick={onClose}
        aria-label="关闭"
        className="hover:text-brand absolute top-6 right-6 p-2 text-white/50 transition-colors"
      >
        <svg className="h-8 w-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path d="M6 18L18 6M6 6l12 12" strokeWidth="2.5" />
        </svg>
      </button>
      <div className="relative flex max-h-[85vh] max-w-[95vw] flex-col items-center select-none">
        <img
          src={url}
          alt={name}
          className="max-h-[80vh] max-w-full rounded-lg border border-white/5 object-contain shadow-2xl"
        />
        <div className="bg-brand/10 border-brand/20 mt-6 rounded-full border px-4 py-1.5 backdrop-blur-md">
          <span className="text-brand font-mono text-xs">{name}</span>
        </div>
      </div>
    </dialog>
  );
}
