import { useLayoutEffect } from 'react';
import { useDialog } from '../../hooks/useDialog';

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
    document.body.style.overflow = 'hidden';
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
        'fixed inset-0 z-[200] m-0 h-full w-full max-h-none max-w-none border-0 p-0 ' +
        'open:flex flex-col items-center justify-center bg-black/90 backdrop-blur-xl text-white'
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
        className="absolute top-6 right-6 text-white/50 hover:text-brand transition-colors p-2"
      >
        <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path d="M6 18L18 6M6 6l12 12" strokeWidth="2.5" />
        </svg>
      </button>
      <div className="relative max-w-[95vw] max-h-[85vh] flex flex-col items-center select-none">
        <img
          src={url}
          alt={name}
          className="max-w-full max-h-[80vh] object-contain rounded-lg shadow-2xl border border-white/5"
        />
        <div className="mt-6 px-4 py-1.5 bg-brand/10 border border-brand/20 rounded-full backdrop-blur-md">
          <span className="text-brand font-mono text-xs">{name}</span>
        </div>
      </div>
    </dialog>
  );
}
