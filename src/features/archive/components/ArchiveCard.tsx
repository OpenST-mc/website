import { useCallback, useState } from "react";

import type { ArchiveCardItem } from "../../../lib/contracts/types";
import { ArchivePicture } from "./ArchivePicture";

interface ArchiveCardProps {
  item: Omit<ArchiveCardItem, "sub_id">;
  priority?: boolean;
  isAdmin: boolean;
  isFav: boolean;
  onOpen: () => void;
  onEdit: () => void;
  onToggleFav: () => void;
}

/**
 * Present one submission with favorite and administrator controls.
 */
export function ArchiveCard({
  item,
  priority,
  isAdmin,
  isFav,
  onOpen,
  onEdit,
  onToggleFav,
}: ArchiveCardProps) {
  const [failedSources, setFailedSources] = useState<string[]>([]);
  const responsive =
    item.responsive && !failedSources.includes(item.responsive) ? item.responsive : undefined;
  const src = item.thumb && !failedSources.includes(item.thumb) ? item.thumb : item.preview;
  const source = responsive || src;
  const markFailed = useCallback(() => {
    if (source) setFailedSources((prev) => (prev.includes(source) ? prev : [...prev, source]));
  }, [source]);

  // An eager image can fail before React attaches its error handler.
  const checkImage = useCallback(
    (image: HTMLImageElement | null) => {
      if (image?.complete && !image.naturalWidth) markFailed();
    },
    [markFailed],
  );

  return (
    <div
      className={
        "group bg-panel overflow-hidden rounded-[20px] border border-white/5 " +
        "hover:border-brand/40 transition duration-300 active:scale-[0.98] " +
        "relative flex h-full flex-col shadow-lg"
      }
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleFav();
        }}
        aria-label={isFav ? "取消收藏" : "收藏"}
        className={
          "absolute top-4 left-4 z-10 rounded-xl bg-black/20 p-2.5 backdrop-blur-md " +
          "border border-white/5 transition hover:scale-110 active:scale-90 " +
          (isFav ? "bg-brand/10 border-brand/20 opacity-100" : "opacity-0 group-hover:opacity-100")
        }
      >
        <svg
          className={
            "h-4 w-4 transition-colors " +
            (isFav ? "text-brand fill-current" : "text-white/40 group-hover:text-white/80")
          }
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path
            d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {isAdmin ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onEdit();
          }}
          aria-label="编辑稿件"
          className={
            "bg-brand absolute top-4 right-4 z-10 rounded-xl p-2.5 text-black shadow-xl " +
            "opacity-0 transition group-hover:opacity-100 hover:scale-110 " +
            "active:scale-95"
          }
        >
          <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"
              strokeWidth="2.5"
            />
          </svg>
        </button>
      ) : null}

      <button
        type="button"
        onClick={onOpen}
        aria-label={`查看 ${item.name}`}
        className="relative aspect-[16/9] w-full cursor-pointer overflow-hidden bg-black/20"
      >
        {!src || failedSources.includes(src) ? (
          <div className="flex h-full w-full items-center justify-center text-xs text-gray-400">
            预览图加载失败
          </div>
        ) : (
          <ArchivePicture
            kind="card"
            responsive={responsive}
            ref={checkImage}
            src={src}
            alt={item.name}
            loading={priority ? "eager" : "lazy"}
            fetchPriority={priority ? "high" : undefined}
            decoding="async"
            onError={markFailed}
            className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
          />
        )}
        <div
          className={
            "absolute inset-0 bg-gradient-to-t from-black/60 via-transparent " +
            "to-transparent opacity-0 transition-opacity group-hover:opacity-100"
          }
        />
      </button>

      <div className="flex flex-1 flex-col p-5">
        <button type="button" onClick={onOpen} className="mb-3 w-full text-left">
          <h3
            className={
              "line-clamp-2 h-[2.8rem] text-base font-bold text-gray-100 " +
              "group-hover:text-brand transition-colors"
            }
          >
            {item.name}
          </h3>
          <p className="mt-1 truncate text-xs text-gray-500">by {item.author}</p>
        </button>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {item.tags.map((tag, index) => (
            <span
              key={`${tag}-${index}`}
              className={
                "rounded-md border border-transparent px-2 py-0.5 text-[11px] font-bold " +
                "max-w-[90px] truncate " +
                (index === 0 ? "bg-brand/10 text-brand" : "bg-white/5 text-gray-400")
              }
            >
              {tag}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
