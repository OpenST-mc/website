import { useEffect, useId, useState } from "react";

import { MarkdownDescription } from "../../../components/markdown/MarkdownDescription";
import { useDialog } from "../../../hooks/useDialog";
import { parseDownloadStats } from "../../../lib/contracts/schema";
import type { ArchiveItem } from "../../../lib/contracts/types";
import { notify } from "../../../lib/feedback/notify";
import { fetchJson, HttpError } from "../../../lib/http/http";
import { ArchivePicture } from "./ArchivePicture";

interface DetailModalProps {
  item: ArchiveItem;
  isAdmin: boolean;
  zoomOpen?: boolean;
  useProxy: boolean;
  onToggleProxy: (v: boolean) => void;
  onClose: () => void;
  onEdit: () => void;
  on3DPreview: () => void;
  onImageZoom: (url: string, name: string) => void;
}

/** Show submission details, downloads and preview actions. */
export function DetailModal({
  item,
  isAdmin,
  zoomOpen,
  useProxy,
  onToggleProxy,
  onClose,
  onEdit,
  on3DPreview,
  onImageZoom,
}: DetailModalProps) {
  const previewSrc = item.display || item.preview;
  // Key image failures by source so changing images clears stale
  // failures without an effect.
  const [previewFailure, setPreviewFailure] = useState<{ src: string; failed: boolean }>(() => ({
    src: previewSrc,
    failed: false,
  }));
  const previewFailed = previewFailure.src === previewSrc ? previewFailure.failed : false;
  const titleId = useId();
  const proxyId = useId();
  const dialogRef = useDialog<HTMLDialogElement>(true, onClose, zoomOpen);

  const id = item.sub_id || item.id;
  const downloadHref = id ? `/api/download?id=${encodeURIComponent(id)}` : "#";
  // Key download counts by item ID to isolate late responses and item
  // changes.
  const [downloadState, setDownloadState] = useState<{
    id: string | undefined;
    count: number | null;
  }>(() => ({
    id,
    count: null,
  }));
  const downloadCount = downloadState.id === id ? downloadState.count : null;

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    fetchJson<unknown>(`/api/stats?id=${encodeURIComponent(id)}`, {
      signal: controller.signal,
      timeoutMs: 8000,
      retries: 1,
    })
      .then(({ data }) => {
        const count = parseDownloadStats(data);
        if (!controller.signal.aborted && count !== null) setDownloadState({ id, count });
      })
      .catch((error: unknown) => {
        // Failed statistics must not block downloads; ignore
        // cancellation.
        if (error instanceof HttpError && error.code === "aborted") return;
        console.warn("[stats] 下载计数获取失败", error);
      });
    return () => controller.abort();
  }, [id]);

  const copyPermalink = () => {
    if (!item.sub_id) return;
    navigator.clipboard
      .writeText(`https://openstmc.com/api/share?${item.sub_id}`)
      .then(() => notify("success", "直链已复制到剪贴板"))
      .catch(() => notify("error", "复制失败，请检查浏览器剪贴板权限"));
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className={
        "fixed inset-0 z-[100] m-0 h-full max-h-none w-full max-w-none border-0 bg-black/95 backdrop-blur-md " +
        "detail-modal-container items-center justify-center p-0 open:flex md:p-6"
      }
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label="收起稿件详情"
        onClick={onClose}
        className="absolute inset-0"
      />
      <div
        className={
          "w-full max-w-6xl overflow-hidden bg-[#1a1a1a] shadow-2xl md:rounded-[2rem] " +
          "relative z-10 flex h-full flex-col md:h-auto md:max-h-[90vh] md:flex-row " +
          "border border-white/5"
        }
      >
        {isAdmin ? (
          <div className="absolute top-6 left-6 z-30 flex gap-2">
            <button
              type="button"
              onClick={onEdit}
              className={
                "bg-brand/20 hover:bg-brand text-brand px-4 py-2 hover:text-black " +
                "border-brand/20 rounded-full border text-xs font-bold transition-all " +
                "flex items-center gap-2 backdrop-blur-md"
              }
            >
              编辑稿件
            </button>
          </div>
        ) : null}

        <button
          type="button"
          onClick={onClose}
          aria-label="关闭"
          className={
            "hover:bg-brand absolute top-6 right-6 z-30 w-10 bg-black/50 text-white " +
            "group flex h-10 items-center justify-center rounded-full transition-all"
          }
        >
          <svg
            className="h-6 w-6 transition-transform group-hover:rotate-90"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path d="M6 18L18 6M6 6l12 12" strokeWidth="2.5" />
          </svg>
        </button>

        <div className="flex w-full flex-col overflow-y-auto md:flex-row md:overflow-visible">
          <div
            className={
              "flex w-full items-center justify-center border-b bg-black/20 md:w-3/5 " +
              "border-white/5 p-4 md:sticky md:top-0 md:border-r md:border-b-0 md:p-10 " +
              "h-auto md:h-[90vh]"
            }
          >
            {previewSrc && !previewFailed ? (
              <ArchivePicture
                kind="detail"
                responsive={item.responsive}
                src={previewSrc}
                alt={item.name}
                role="button"
                tabIndex={0}
                aria-label={`放大预览图：${item.name}`}
                onClick={() => onImageZoom(item.original || item.preview || previewSrc, item.name)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    e.currentTarget.click();
                  }
                }}
                onError={() => setPreviewFailure({ src: previewSrc, failed: true })}
                className="h-auto w-full cursor-zoom-in rounded-xl object-contain shadow-2xl md:max-h-full"
              />
            ) : (
              <div className="text-sm text-gray-400 italic">预览图暂不可用</div>
            )}
          </div>

          <div
            className={
              "flex w-full flex-col gap-8 bg-[#1a1a1a] p-8 md:w-2/5 md:p-10 " +
              "text-gray-400 md:h-[90vh] md:overflow-y-auto"
            }
          >
            <div>
              <div className="text-brand mb-2 text-xs font-bold tracking-[0.2em] uppercase">
                Archive Detail
              </div>
              <h2 id={titleId} className="text-3xl leading-tight font-bold text-white">
                {item.name}
              </h2>

              <div className="mt-4 flex flex-col gap-3">
                <p className="text-lg text-gray-200">by {item.author}</p>

                <button
                  type="button"
                  onClick={copyPermalink}
                  title="点击复制直链"
                  className={
                    "group hover:bg-brand/10 flex items-center gap-2 self-start bg-white/5 " +
                    "hover:border-brand/30 rounded-xl border border-white/5 px-3 py-1.5 " +
                    "cursor-pointer transition-all active:scale-95"
                  }
                >
                  <span className="font-mono text-[10px] tracking-tighter text-gray-500 uppercase">
                    ID:
                  </span>
                  <span className="group-hover:text-brand font-mono text-xs text-gray-400 transition-colors">
                    {item.sub_id}
                  </span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5">
              {item.tags.map((t) => (
                <span
                  key={t}
                  className={
                    "rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-[12px] " +
                    "hover:border-brand/30 font-bold text-gray-300 transition-colors"
                  }
                >
                  {t}
                </span>
              ))}
            </div>

            <div className="flex-1">
              <h4 className="text-brand mb-3 text-[10px] font-bold tracking-widest uppercase opacity-80">
                Description
              </h4>
              <MarkdownDescription markdown={item.description} onImageZoom={onImageZoom} />
            </div>

            <div className="mt-auto flex flex-col gap-4 pt-6 pb-10">
              {item.filename && item.filename.endsWith(".litematic") ? (
                <button
                  type="button"
                  onClick={on3DPreview}
                  className={
                    "group relative overflow-hidden bg-[#F59E0B]/10 hover:bg-[#F59E0B]/20 " +
                    "rounded-2xl border border-[#F59E0B]/30 py-3 text-center text-[#F59E0B] " +
                    "flex items-center justify-center gap-3 text-sm font-bold transition-all " +
                    "active:scale-[0.97]"
                  }
                >
                  投影预览
                </button>
              ) : null}

              <label
                htmlFor={proxyId}
                className={
                  "flex items-center justify-between rounded-2xl border bg-white/5 px-4 py-3 " +
                  "cursor-pointer border-white/5 transition-colors hover:border-white/10"
                }
              >
                <span className="flex items-center gap-3 text-left">
                  <span className="bg-brand/10 text-brand flex h-8 w-8 items-center justify-center rounded-full">
                    <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M13 10V3L4 14H11V21L20 10H13Z" />
                    </svg>
                  </span>
                  <span className="flex flex-col">
                    <span id={`${proxyId}-label`} className="text-xs font-bold text-gray-200">
                      GitHub 下载加速
                    </span>
                    <span className="text-[10px] font-medium text-gray-500">
                      如果下载速度慢请开启
                    </span>
                  </span>
                </span>
                <span className="relative inline-flex cursor-pointer items-center">
                  <input
                    id={proxyId}
                    aria-labelledby={`${proxyId}-label`}
                    type="checkbox"
                    checked={useProxy}
                    onChange={(e) => onToggleProxy(e.target.checked)}
                    className="peer sr-only"
                  />
                  <span
                    className={
                      "peer h-6 w-11 rounded-full bg-white/10 peer-checked:after:translate-x-full " +
                      "after:absolute after:content-[''] peer-checked:after:border-white " +
                      "after:top-[2px] after:left-[2px] after:rounded-full after:bg-gray-400 " +
                      "peer-checked:bg-brand after:h-5 after:w-5 after:transition-all " +
                      "peer-checked:after:bg-black"
                    }
                  />
                </span>
              </label>

              <div className="flex flex-col gap-2">
                <a
                  href={downloadHref}
                  className={
                    "bg-brand rounded-2xl py-4 text-center text-black hover:brightness-110 " +
                    "flex items-center justify-center gap-3 text-lg font-bold transition-all " +
                    "shadow-brand/20 shadow-xl active:scale-[0.97]"
                  }
                >
                  下载文件
                </a>
                {downloadCount !== null ? (
                  <span className="text-center font-mono text-[10px] text-gray-500">
                    已下载 {downloadCount} 次
                  </span>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      </div>
    </dialog>
  );
}
