import { getCatalogReadiness, useArchiveCatalog } from './hooks/useArchiveCatalog';
import { useArchiveFavorites } from './hooks/useArchiveFavorites';
import { ArchiveResults } from './components/ArchiveResults';
import { useEffect, useMemo, useState } from 'react';
import { useData } from 'vike-react/useData';
import { categories } from '../../lib/archive/config';
import {
  calculateDynamicTags,
  createSearchIndex,
  getFilteredList,
  getSafePath,
  getArchiveFileUrl,
  type SelectedTags,
} from '../../lib/archive/logic';
import type { ArchiveCardItem, ArchiveData, ArchiveItem } from '../../lib/contracts/types';
import { parseSubIdFromSearch, toJsonLd } from '../../lib/contracts/schema';
import { useSession } from '../auth/hooks/useSession';
import { signIn, signOut } from '../../lib/auth/auth';
import { NavBar } from '../../components/layout/NavBar';
import { SideBar } from './components/SideBar';
import { DetailModal } from './components/DetailModal';
import { ImageZoom } from '../../components/media/ImageZoom';
import { ErrorBoundary } from '../../components/feedback/ErrorBoundary';
import { pageSize } from './constants';
import '../../../css/ArchiveInput.css';
import './archive.css';

type DetailTarget = { subId: string; fromLink: boolean };

const downloadProxyKey = 'openst_download_proxy';

function emptySelection(): SelectedTags {
  const sel: SelectedTags = {};
  categories.forEach((cat) => {
    sel[cat] = [];
  });
  return sel;
}

/**
 * Browse, search and filter the archive with managed detail dialogs.
 */
export default function Page() {
  const { firstPage, total, tagGroups } = useData<ArchiveData>();
  const { user, isAdmin } = useSession();

  const { catalog, dictionary, retryLoad } = useArchiveCatalog();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTags, setSelectedTags] = useState<SelectedTags>(emptySelection);
  const [detailTarget, setDetailTarget] = useState<DetailTarget | null>(null);
  const [useProxy, setUseProxy] = useState(() => {
    if (typeof window === 'undefined') return true;
    try {
      return window.localStorage.getItem(downloadProxyKey) !== 'false';
    } catch {
      return true;
    }
  });
  const [zoomImage, setZoomImage] = useState<{ url: string; name: string } | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [showOnlyFavs, setShowOnlyFavs] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const items = catalog === 'error' ? null : catalog;
  const { favorites, favoriteIds, toggleFavorite } = useArchiveFavorites(items);
  const index = useMemo(
    () => (items && dictionary && dictionary !== 'error' ? createSearchIndex(items, dictionary) : undefined),
    [items, dictionary],
  );

  const { needsCatalog, isLoading, hasLoadError } = getCatalogReadiness(catalog, dictionary, {
    search: searchQuery,
    hasFilters: showOnlyFavs || Object.values(selectedTags).some((tags) => Boolean(tags?.length)),
    page: currentPage,
  });

  const fullFilteredList = useMemo(() => {
    let list = getFilteredList(items, searchQuery, selectedTags, index);
    if (showOnlyFavs) list = list.filter((item) => favoriteIds.has(item.sub_id) || favoriteIds.has(item.id));
    return list;
  }, [items, searchQuery, selectedTags, index, showOnlyFavs, favoriteIds]);

  const resultCount = items ? fullFilteredList.length : total;
  const totalPages = Math.max(1, Math.ceil(resultCount / pageSize));
  const pagedList = items ? fullFilteredList.slice((currentPage - 1) * pageSize, currentPage * pageSize) : firstPage;
  const dynamicTagGroups = useMemo(
    () =>
      items
        ? calculateDynamicTags(items, categories, selectedTags)
        : Object.fromEntries(Object.entries(tagGroups).map(([category, tags]) => [category, new Set(tags)])),
    [items, selectedTags, tagGroups],
  );
  const detailItem = detailTarget ? items?.find((item) => item.sub_id === detailTarget.subId) : undefined;

  // Handle stable sub-ID deep links and browser history navigation.
  useEffect(() => {
    const applyFromUrl = () => {
      const subId = parseSubIdFromSearch(window.location.search);
      setZoomImage(null);
      setDetailTarget(subId ? { subId, fromLink: true } : null);
    };
    applyFromUrl();
    window.addEventListener('popstate', applyFromUrl);
    return () => window.removeEventListener('popstate', applyFromUrl);
  }, []);

  useEffect(() => {
    const suffix = detailTarget?.fromLink ? 'OpenST 档案馆' : 'OpenST Archive';
    document.title = detailItem?.name ? `${detailItem.name} - ${suffix}` : 'OpenST Archive';
  }, [detailItem, detailTarget]);

  useEffect(() => {
    console.log(
      '%c如果你并非网页开发人员，请勿在控制台内输入任何人传给你的脚本！\n%c在控制台输入脚本可能会让攻击者盗取你的 GitHub 访问令牌（Token），从而控制你的仓库或篡改数据。',
      'color: #333; font-size: 16px; font-weight: bold;',
      'color: red; font-size: 14px;',
    );
  }, []);

  const toggleTag = (cat: string, tag: string) => {
    setCurrentPage(1);
    setSelectedTags((prev) => {
      const list = prev[cat] ?? [];
      return { ...prev, [cat]: list.includes(tag) ? list.filter((t) => t !== tag) : [...list, tag] };
    });
  };

  const resetFilters = () => {
    setSearchQuery('');
    setSelectedTags(emptySelection());
    setShowOnlyFavs(false);
    setCurrentPage(1);
    setSidebarOpen(false);
    if (window.location.search) window.history.replaceState(null, '', window.location.pathname);
  };

  const setPage = (p: number | string) => {
    const pageIdx = parseInt(String(p), 10);
    if (!Number.isNaN(pageIdx) && pageIdx >= 1 && pageIdx <= totalPages) {
      setCurrentPage(pageIdx);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const toggleDownloadProxy = (enabled: boolean) => {
    setUseProxy(enabled);
    try {
      window.localStorage.setItem(downloadProxyKey, String(enabled));
    } catch {
      // Keep the choice for this visit when storage is unavailable.
    }
  };

  const openDetail = (item: ArchiveCardItem) => {
    setDetailTarget({ subId: item.sub_id, fromLink: false });
    if (item.sub_id) {
      window.history.pushState({ subId: item.sub_id }, '', `${window.location.pathname}?${item.sub_id}`);
    }
  };

  const closeDetail = () => {
    setZoomImage(null);
    setDetailTarget(null);
    window.history.pushState({}, '', window.location.pathname);
  };

  const openEdit = (item: ArchiveCardItem) => {
    if (!item?.id) return;
    window.location.href = `/admin_tools/admin_edit?id=${encodeURIComponent(item.sub_id)}`;
  };

  const open3DPreview = (item: ArchiveItem) => {
    const fileUrl = getArchiveFileUrl(item.preview, item.filename);
    // Use same-origin static content links; the preview hash requires
    // HTTP.
    if (fileUrl) window.open(`/Extra-Function/litematic-preview#${window.location.origin}${fileUrl}`, '_blank');
  };

  const handleImageZoom = (url: string, name: string) => {
    setZoomImage({ url, name });
  };

  const closeZoom = () => {
    setZoomImage(null);
  };

  return (
    <div className="bg-dark text-white overflow-hidden font-sans flex flex-col h-screen h-[100dvh] archive-page">
      <div style={{ display: 'none' }} aria-hidden="true">
        <h1>OpenST 档案馆 - Minecraft 存储科技投影下载</h1>
        <p>汇集 1.16/1.21+ 版本最前沿的存储技术，包括全物品仓库、编码单片、自动打包机等。</p>
        <nav>
          <span>分类：非编码存储, 潜影盒处理, 编码科技, 生产合成</span>
        </nav>
      </div>

      <NavBar
        user={user}
        isAdmin={isAdmin}
        onLogin={() => void signIn('github', '/archive')}
        onLogout={() => void signOut('/archive')}
        onOpenMenu={() => setSidebarOpen(true)}
      />

      <div className="flex flex-1 overflow-hidden relative">
        <SideBar
          categories={categories}
          groups={dynamicTagGroups}
          selected={selectedTags}
          search={searchQuery}
          onSearchChange={(query) => {
            setSearchQuery(query);
            setCurrentPage(1);
          }}
          onToggleTag={toggleTag}
          showOnlyFavs={showOnlyFavs}
          onToggleShowOnlyFavs={() => {
            setShowOnlyFavs((v) => !v);
            setCurrentPage(1);
          }}
          favoritesCount={favorites.length}
          onReset={resetFilters}
          isOpen={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
        />

        <ArchiveResults
          pagedList={pagedList}
          isLoading={isLoading}
          hasLoadError={hasLoadError}
          needsCatalog={needsCatalog}
          detailPending={Boolean(detailTarget && catalog === null)}
          resultCount={resultCount}
          sourceCount={items?.length ?? total}
          isAdmin={isAdmin}
          favoriteIds={favoriteIds}
          openDetail={openDetail}
          openEdit={openEdit}
          toggleFavorite={toggleFavorite}
          retryLoad={retryLoad}
          pagination={{ resultCount, totalPages, currentPage, setPage }}
        />
      </div>

      {detailItem ? (
        <ErrorBoundary>
          <DetailModal
            item={{
              ...detailItem,
              preview: getSafePath(detailItem.preview),
              display: getSafePath(detailItem.display),
              original: getSafePath(detailItem.original),
            }}
            isAdmin={isAdmin}
            zoomOpen={Boolean(zoomImage)}
            useProxy={useProxy}
            onToggleProxy={toggleDownloadProxy}
            onClose={closeDetail}
            onEdit={() => openEdit(detailItem)}
            on3DPreview={() => open3DPreview(detailItem)}
            onImageZoom={handleImageZoom}
          />
        </ErrorBoundary>
      ) : null}

      {zoomImage ? (
        <ErrorBoundary>
          <ImageZoom url={zoomImage.url} name={zoomImage.name} onClose={closeZoom} />
        </ErrorBoundary>
      ) : null}

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: toJsonLd({
            '@context': 'https://schema.org',
            '@type': 'WebSite',
            name: 'OpenST Archive',
            url: 'https://openstmc.com',
            potentialAction: {
              '@type': 'SearchAction',
              target: 'https://openstmc.com/archive?search={search_term_string}',
              'query-input': 'required name=search_term_string',
            },
          }),
        }}
      />
    </div>
  );
}
