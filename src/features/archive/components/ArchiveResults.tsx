import { useRef } from 'react';
import type { ArchiveCardItem } from '../../../lib/contracts/types';
import { getSafePath } from '../../../lib/archive/content-url.js';
import { ArchiveCard } from './ArchiveCard';
import { MaterialIcon } from '../../../components/icons/MaterialIcon';
import { StatusPanel } from '../../../components/feedback/StatusPanel';
interface PaginationProps {
  resultCount: number;
  totalPages: number;
  currentPage: number;
  setPage: (page: number) => void;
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
function ArchivePagination({
  resultCount,
  totalPages,
  currentPage,
  setPage,
}: Omit<PaginationProps, 'setPage'> & { setPage: (page: number | string) => void }) {
  return (
    <div className="mt-16 mb-32 flex flex-col items-center gap-8">
      <div className="flex items-center gap-4">
        <div className="h-px w-12 bg-gradient-to-r from-transparent to-white/10" />
        <div className="flex flex-col items-center gap-1">
          <span className="text-[10px] text-gray-500 font-bold uppercase tracking-[0.3em]">Discovery</span>
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-white leading-none tracking-tighter">{resultCount}</span>
            <span className="text-[10px] text-brand font-bold uppercase tracking-wider">Archives Found</span>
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
                'w-10 h-10 flex items-center justify-center rounded-xl bg-white/5 border ' +
                'border-white/10 text-gray-400 hover:bg-brand hover:text-black ' +
                'disabled:opacity-0 transition-all duration-300'
              }
            >
              ‹
            </button>

            <div className="flex items-center gap-3 px-4 py-2 bg-black/40 border border-white/5 rounded-2xl">
              <input
                key={currentPage}
                type="number"
                defaultValue={currentPage}
                aria-label="跳转页码"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') setPage((e.target as HTMLInputElement).value);
                }}
                onBlur={(e) => setPage(e.target.value)}
                className={
                  'w-8 bg-transparent text-center text-lg font-black text-brand outline-none ' +
                  '[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none ' +
                  '[&::-webkit-inner-spin-button]:appearance-none'
                }
              />
              <span className="text-white/10 font-light text-xl">/</span>
              <span className="text-gray-500 text-sm font-bold tracking-tighter">{totalPages}</span>
            </div>

            <button
              type="button"
              onClick={() => setPage(currentPage + 1)}
              disabled={currentPage === totalPages}
              aria-label="下一页"
              className={
                'w-10 h-10 flex items-center justify-center rounded-xl bg-white/5 border ' +
                'border-white/10 text-gray-400 hover:bg-brand hover:text-black ' +
                'disabled:opacity-0 transition-all duration-300'
              }
            >
              ›
            </button>
          </div>
          <span className="text-[9px] text-gray-700 font-bold uppercase tracking-[0.4em] ml-1">Navigate System</span>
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
  const mainRef = useRef<HTMLElement>(null);
  const changePage = (page: number | string) => {
    const pageNumber = parseInt(String(page), 10);
    if (pageNumber >= 1 && pageNumber <= pagination.totalPages && pageNumber !== pagination.currentPage) {
      pagination.setPage(pageNumber);
      mainRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <main ref={mainRef} className="flex-1 p-6 pb-[20vh] overflow-y-auto bg-dark" id="main-content">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 content-start">
        <a
          href="/upload"
          className={
            'flex flex-col h-full min-h-[320px] items-center justify-center p-6 ' +
            'rounded-[20px] bg-panel/30 border-2 border-dashed border-white/10 ' +
            'hover:border-brand/50 hover:bg-brand/5 transition-all group lg:col-span-2 ' +
            'xl:col-span-1'
          }
        >
          <div className="flex flex-col lg:flex-row xl:flex-col items-center gap-4">
            <div
              className={
                'w-16 h-16 rounded-2xl bg-brand/10 flex items-center justify-center ' +
                'text-3xl group-hover:scale-110 group-hover:rotate-12 transition-all ' +
                'duration-300'
              }
            >
              <MaterialIcon name="rocketLaunch" />
            </div>
            <div className="text-center lg:text-left xl:text-center">
              <h3 className="text-lg font-bold text-white tracking-tight">贡献你的机器</h3>
              <p className="text-xs text-gray-500 mt-2 leading-relaxed">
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
        <StatusPanel variant="error" title="稿件数据暂不可用" description="加载失败，请稍后重试" onRetry={retryLoad} />
      ) : isLoading || detailPending ? (
        <StatusPanel variant="loading" title="正在加载稿件..." />
      ) : resultCount > 0 ? (
        <ArchivePagination {...pagination} setPage={changePage} />
      ) : sourceCount === 0 ? (
        <StatusPanel
          variant="error"
          title="稿件数据暂不可用"
          description="数据库为空或加载失败，请稍后重试"
          onRetry={retryLoad}
        />
      ) : (
        <StatusPanel variant="empty" title="没有找到符合条件的机器..." description="尝试清除筛选或更换搜索关键词" />
      )}
    </main>
  );
}
