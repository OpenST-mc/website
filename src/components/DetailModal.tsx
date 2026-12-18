import DOMPurify from "dompurify";
import { marked } from "marked";
import { useEffect, useId, useMemo, useState, type MouseEvent } from "react";

import { useDialog } from "../hooks/useDialog";
import { fetchJson, HttpError } from "../lib/http";
import { notify } from "../lib/notify";
import { parseDownloadStats } from "../lib/schema";
import type { ArchiveItem } from "../lib/types";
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
  // 预览失败按图片源分键：换图后旧失败标记自动失效，无需在 effect 中清状态。
  const [previewFailure, setPreviewFailure] = useState<{ src: string; failed: boolean }>(() => ({
    src: previewSrc,
    failed: false,
  }));
  const previewFailed = previewFailure.src === previewSrc ? previewFailure.failed : false;
  const titleId = useId();
  const dialogRef = useDialog<HTMLDivElement>(true, onClose, zoomOpen);

  const renderedDescription = useMemo(() => {
    if (!item.description)
      return '<p class="italic opacity-50 text-gray-600">作者没留下任何简介，一定是大佬吧！</p>';
    try {
      return DOMPurify.sanitize(
        marked.parse(item.description, { async: false, breaks: true, gfm: true }),
      );
    } catch {
      return "";
    }
  }, [item.description]);

  const id = item.sub_id || item.id;
  const downloadHref = id ? `/api/download?id=${encodeURIComponent(id)}` : "#";
  // 下载数按条目 id 分键：切条目时旧计数自动失效，迟到响应也不会串到新条目。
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
        if (count !== null) setDownloadState({ id, count });
      })
      .catch((error: unknown) => {
        // 统计失败不影响下载：取消静默，其余仅告警。
        if (error instanceof HttpError && error.code === "aborted") return;
        console.warn("[stats] 下载计数获取失败", error);
      });
    return () => controller.abort();
  }, [id]);

  const handleMdClick = (e: MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.tagName === "IMG") onImageZoom((target as HTMLImageElement).src, "Preview");
  };

  const copyPermalink = () => {
    if (!item.sub_id) return;
    navigator.clipboard
      .writeText(`https://openstmc.com/api/share?${item.sub_id}`)
      .then(() => notify("success", "直链已复制到剪贴板"))
      .catch(() => notify("error", "复制失败，请检查浏览器剪贴板权限"));
  };

  return (
    <div className="detail-modal-container fixed inset-0 z-[100] flex items-center justify-center p-0 md:p-6">
      <div
        className="absolute inset-0 bg-black/95 backdrop-blur-md"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="relative z-10 flex h-full w-full max-w-6xl flex-col overflow-hidden border border-white/5 bg-[#1a1a1a] shadow-2xl md:h-auto md:max-h-[90vh] md:flex-row md:rounded-[2rem]"
      >
        {isAdmin ? (
          <div className="absolute top-6 left-6 z-30 flex gap-2">
            <button
              type="button"
              onClick={onEdit}
              className="bg-brand/20 hover:bg-brand text-brand border-brand/20 flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-bold backdrop-blur-md transition-all hover:text-black"
            >
              编辑稿件
            </button>
          </div>
        ) : null}

        <button
          type="button"
          onClick={onClose}
          aria-label="关闭"
          className="hover:bg-brand group absolute top-6 right-6 z-30 flex h-10 w-10 items-center justify-center rounded-full bg-black/50 text-white transition-all"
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
          <div className="flex h-auto w-full items-center justify-center border-b border-white/5 bg-black/20 p-4 md:sticky md:top-0 md:h-[90vh] md:w-3/5 md:border-r md:border-b-0 md:p-10">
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

          <div className="flex w-full flex-col gap-8 bg-[#1a1a1a] p-8 text-gray-400 md:h-[90vh] md:w-2/5 md:overflow-y-auto md:p-10">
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
                  className="group hover:bg-brand/10 hover:border-brand/30 flex cursor-pointer items-center gap-2 self-start rounded-xl border border-white/5 bg-white/5 px-3 py-1.5 transition-all active:scale-95"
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
                  className="hover:border-brand/30 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-[12px] font-bold text-gray-300 transition-colors"
                >
                  {t}
                </span>
              ))}
            </div>

            <div className="flex-1">
              <h4 className="text-brand mb-3 text-[10px] font-bold tracking-widest uppercase opacity-80">
                Description
              </h4>
              <div className="markdown-body text-sm leading-relaxed" onClick={handleMdClick}>
                <div dangerouslySetInnerHTML={{ __html: renderedDescription }} />
              </div>
            </div>

            <div className="mt-auto flex flex-col gap-4 pt-6 pb-10">
              {item.filename && item.filename.endsWith(".litematic") ? (
                <button
                  type="button"
                  onClick={on3DPreview}
                  className="group relative flex items-center justify-center gap-3 overflow-hidden rounded-2xl border border-[#F59E0B]/30 bg-[#F59E0B]/10 py-3 text-center text-sm font-bold text-[#F59E0B] transition-all hover:bg-[#F59E0B]/20 active:scale-[0.97]"
                >
                  投影预览
                </button>
              ) : null}

              <div className="flex items-center justify-between rounded-2xl border border-white/5 bg-white/5 px-4 py-3 transition-colors hover:border-white/10">
                <div className="flex items-center gap-3 text-left">
                  <div className="bg-brand/10 text-brand flex h-8 w-8 items-center justify-center rounded-full">
                    <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M13 10V3L4 14H11V21L20 10H13Z" />
                    </svg>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-xs font-bold text-gray-200">GitHub 下载加速</span>
                    <span className="text-[10px] font-medium text-gray-500">
                      如果下载速度慢请开启
                    </span>
                  </div>
                </div>
                <label className="relative inline-flex cursor-pointer items-center">
                  <input
                    type="checkbox"
                    checked={useProxy}
                    onChange={(e) => onToggleProxy(e.target.checked)}
                    className="peer sr-only"
                  />
                  <div className="peer peer-checked:bg-brand h-6 w-11 rounded-full bg-white/10 after:absolute after:top-[2px] after:left-[2px] after:h-5 after:w-5 after:rounded-full after:bg-gray-400 after:transition-all after:content-[''] peer-checked:after:translate-x-full peer-checked:after:border-white peer-checked:after:bg-black" />
                </label>
              </div>

              <div className="flex flex-col gap-2">
                <a
                  href={downloadHref}
                  className="bg-brand shadow-brand/20 flex items-center justify-center gap-3 rounded-2xl py-4 text-center text-lg font-bold text-black shadow-xl transition-all hover:brightness-110 active:scale-[0.97]"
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
    </div>
  );
}
