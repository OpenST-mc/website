import { useDialog } from "../hooks/useDialog";

interface ImageZoomProps {
  url: string;
  name: string;
  onClose: () => void;
}

export function ImageZoom({ url, name, onClose }: ImageZoomProps) {
  const dialogRef = useDialog<HTMLDivElement>(true, onClose);

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={`图片预览：${name}`}
      tabIndex={-1}
      className="fixed inset-0 z-[200] flex cursor-zoom-out flex-col items-center justify-center bg-black/90 backdrop-blur-xl"
      onClick={onClose}
    >
      <button
        type="button"
        aria-label="关闭"
        className="hover:text-brand absolute top-6 right-6 p-2 text-white/50 transition-colors"
      >
        <svg className="h-8 w-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path d="M6 18L18 6M6 6l12 12" strokeWidth="2.5" />
        </svg>
      </button>
      <div
        className="relative flex max-h-[85vh] max-w-[95vw] flex-col items-center select-none"
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src={url}
          alt={name}
          className="max-h-[80vh] max-w-full rounded-lg border border-white/5 object-contain shadow-2xl"
        />
        <div className="bg-brand/10 border-brand/20 mt-6 rounded-full border px-4 py-1.5 backdrop-blur-md">
          <span className="text-brand font-mono text-xs">{name}</span>
        </div>
      </div>
    </div>
  );
}
