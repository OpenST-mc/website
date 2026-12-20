import { StatusPanel } from "../../../components/feedback/StatusPanel";
import { MaterialIcon } from "../../../components/icons/MaterialIcon";
import { getSafePath } from "../../../lib/archive/logic";
import type { ArchiveCardItem } from "../../../lib/contracts/types";
import { ArchiveCard } from "./ArchiveCard";
interface PaginationProps {
  resultCount: number;
  totalPages: number;
  currentPage: number;
  setPage: (page: number | string) => void;
}
interface ResultsProps {
  pagedList: ArchiveCardItem[];
  isLoading: boolean;
  hasLoadError: boolean;
  needsCatalog: boolean;
  detailPending: boolean;
  resultCount: number;
  sourceCount: number;
  isAdmin: boolean;
  favoriteIds: Set<string>;
  openDetail: (item: ArchiveCardItem) => void;
  openEdit: (item: ArchiveCardItem) => void;
  toggleFavorite: (item: ArchiveCardItem) => void;
  retryLoad: () => void;
  pagination: PaginationProps;
}

function isFavorite(keys: Set<string>, item: ArchiveCardItem) {
  return keys.has(item.sub_id) || keys.has(item.id);
}
function ArchivePagination({ resultCount, totalPages, currentPage, setPage }: PaginationProps) {
  return (
    <div className="mt-16 mb-32 flex flex-col items-center gap-8">
      <div className="flex items-center gap-4">
        <div className="h-px w-12 bg-gradient-to-r from-transparent to-white/10" />
        <div className="flex flex-col items-center gap-1">
          <span className="text-[10px] font-bold tracking-[0.3em] text-gray-500 uppercase">
            Discovery
          </span>
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl leading-none font-black tracking-tighter text-white">
              {resultCount}
            </span>
            <span className="text-brand text-[10px] font-bold tracking-wider uppercase">
              Archives Found
            </span>
          </div>
        </div>
        <div className="h-px w-12 bg-gradient-to-l from-transparent to-white/10" />
      </div>

      {totalPages > 1 ? (
        <div className="flex flex-col items-center gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setPage(currentPage - 1)}
              disabled={currentPage === 1}
              aria-label="上一页"
              className={
                "flex h-10 w-10 items-center justify-center rounded-xl border bg-white/5 " +
                "hover:bg-brand border-white/10 text-gray-400 hover:text-black " +
                "transition-all duration-300 disabled:opacity-0"
              }
            >
              ‹
            </button>

            <div className="flex items-center gap-3 rounded-2xl border border-white/5 bg-black/40 px-4 py-2">
              <input
                key={currentPage}
                type="number"
                defaultValue={currentPage}
                aria-label="跳转页码"
                onKeyDown={(e) => {
                  if (e.key === "Enter") setPage((e.target as HTMLInputElement).value);
                }}
                onBlur={(e) => setPage(e.target.value)}
                className={
                  "text-brand w-8 bg-transparent text-center text-lg font-black outline-none " +
                  "[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none " +
                  "[&::-webkit-inner-spin-button]:appearance-none"
                }
              />
              <span className="text-xl font-light text-white/10">/</span>
              <span className="text-sm font-bold tracking-tighter text-gray-500">{totalPages}</span>
            </div>

            <button
              type="button"
              onClick={() => setPage(currentPage + 1)}
              disabled={currentPage === totalPages}
              aria-label="下一页"
              className={
                "flex h-10 w-10 items-center justify-center rounded-xl border bg-white/5 " +
                "hover:bg-brand border-white/10 text-gray-400 hover:text-black " +
                "transition-all duration-300 disabled:opacity-0"
              }
            >
              ›
            </button>
          </div>
          <span className="ml-1 text-[9px] font-bold tracking-[0.4em] text-gray-700 uppercase">
            Navigate System
          </span>
        </div>
      ) : null}
    </div>
  );
}
/** Render archive cards, loading and retry states, and navigation. */
export function ArchiveResults({
  pagedList,
  isLoading,
  hasLoadError,
  needsCatalog,
  detailPending,
  resultCount,
  sourceCount,
  isAdmin,
  favoriteIds,
  openDetail,
  openEdit,
  toggleFavorite,
  retryLoad,
  pagination,
}: ResultsProps) {
  return (
    <main className="bg-dark flex-1 overflow-y-auto p-6 pb-[20vh]" id="main-content">
      <div className="grid grid-cols-1 content-start gap-6 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        <a
          href="/upload"
          className={
            "flex h-full min-h-[320px] flex-col items-center justify-center p-6 " +
            "bg-panel/30 rounded-[20px] border-2 border-dashed border-white/10 " +
            "hover:border-brand/50 hover:bg-brand/5 group transition-all lg:col-span-2 " +
            "xl:col-span-1"
          }
        >
          <div className="flex flex-col items-center gap-4 lg:flex-row xl:flex-col">
            <div
              className={
                "bg-brand/10 flex h-16 w-16 items-center justify-center rounded-2xl " +
                "text-3xl transition-all group-hover:scale-110 group-hover:rotate-12 " +
                "duration-300"
              }
            >
              <MaterialIcon name="rocketLaunch" />
            </div>
            <div className="text-center lg:text-left xl:text-center">
              <h3 className="text-lg font-bold tracking-tight text-white">贡献你的机器</h3>
              <p className="mt-2 text-xs leading-relaxed text-gray-500">
                欢迎分享你的作品
                <br />
                点击前往投递系统
              </p>
            </div>
          </div>
        </a>

        {(!isLoading && (!hasLoadError || !needsCatalog) ? pagedList : []).map((item, index) => (
          <ArchiveCard
            key={item.sub_id}
            item={{
              ...item,
              preview: getSafePath(item.preview),
              thumb: getSafePath(item.thumb),
            }}
            priority={index === 0}
            isAdmin={isAdmin}
            isFav={isFavorite(favoriteIds, item)}
            onOpen={() => openDetail(item)}
            onEdit={() => openEdit(item)}
            onToggleFav={() => toggleFavorite(item)}
          />
        ))}
      </div>

      {hasLoadError ? (
        <StatusPanel
          variant="error"
          title="稿件数据暂不可用"
          description="加载失败，请稍后重试"
          onRetry={retryLoad}
        />
      ) : isLoading || detailPending ? (
        <StatusPanel variant="loading" title="正在加载稿件..." />
      ) : resultCount > 0 ? (
        <ArchivePagination {...pagination} />
      ) : sourceCount === 0 ? (
        <StatusPanel
          variant="error"
          title="稿件数据暂不可用"
          description="数据库为空或加载失败，请稍后重试"
          onRetry={retryLoad}
        />
      ) : (
        <StatusPanel
          variant="empty"
          title="没有找到符合条件的机器..."
          description="尝试清除筛选或更换搜索关键词"
        />
      )}
    </main>
  );
}
