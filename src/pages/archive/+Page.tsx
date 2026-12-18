import { useEffect, useMemo, useState } from "react";
import { useData } from "vike-react/useData";

import catalogUrl from "../../../archive/data/database.json?url&no-inline";
import dictionaryUrl from "../../../assets/s2t/STCharacters.txt?url&no-inline";
import { ArchiveCard } from "../../components/ArchiveCard";
import { DetailModal } from "../../components/DetailModal";
import { ErrorBoundary } from "../../components/ErrorBoundary";
import { ImageZoom } from "../../components/ImageZoom";
import { MaterialIcon } from "../../components/MaterialIcon";
import { NavBar } from "../../components/NavBar";
import { SideBar } from "../../components/SideBar";
import { StatusPanel } from "../../components/StatusPanel";
import { useSession } from "../../hooks/useSession";
import { signIn, signOut } from "../../lib/auth";
import { CATEGORIES } from "../../lib/config";
import { fetchJson, httpFetch } from "../../lib/http";
import {
  calculateDynamicTags,
  createSearchIndex,
  getFilteredList,
  getSafePath,
  getArchiveFileUrl,
  type SelectedTags,
} from "../../lib/logic";
import {
  parseDatabase,
  parseFavoriteIds,
  parseS2T,
  parseSubIdFromSearch,
  toJsonLd,
} from "../../lib/schema";
import type { ArchiveCardItem, ArchiveData, ArchiveDict, ArchiveItem } from "../../lib/types";
import { PAGE_SIZE } from "./constants";

import "../../../css/ArchiveInput.css";
import "./archive.css";

const FAVS_KEY = "openst_favs";
type PendingData<T> = T | null | "error";
type DetailTarget = { subId: string; fromLink: boolean };

function isFavorite(keys: Set<string>, item: ArchiveCardItem) {
  return keys.has(item.sub_id) || keys.has(item.id);
}

function loadFavorites(): string[] {
  try {
    return parseFavoriteIds(JSON.parse(localStorage.getItem(FAVS_KEY) || "[]"));
  } catch {
    return [];
  }
}

function emptySelection(): SelectedTags {
  const sel: SelectedTags = {};
  CATEGORIES.forEach((cat) => {
    sel[cat] = [];
  });
  return sel;
}

export default function Page() {
  const { firstPage, total, tagGroups } = useData<ArchiveData>();
  const { user, isAdmin } = useSession();

  const [catalog, setCatalog] = useState<PendingData<ArchiveItem[]>>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [dictionary, setDictionary] = useState<PendingData<ArchiveDict>>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedTags, setSelectedTags] = useState<SelectedTags>(emptySelection);
  const [detailTarget, setDetailTarget] = useState<DetailTarget | null>(null);
  const [useProxy, setUseProxy] = useState(true);
  const [zoomImage, setZoomImage] = useState<{ url: string; name: string } | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [showOnlyFavs, setShowOnlyFavs] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const items = catalog === "error" ? null : catalog;
  const favoriteKeys = useMemo(() => {
    const keys = new Map<string, string>();
    // A name unique on the first page may repeat on later pages.
    for (const item of items ?? []) {
      keys.set(item.id, keys.has(item.id) ? item.id : item.sub_id);
    }
    for (const item of items ?? []) keys.set(item.sub_id, item.sub_id);
    return keys;
  }, [items]);
  const favoriteIds = useMemo(
    () => new Set(favorites.map((key) => favoriteKeys.get(key) ?? key)),
    [favorites, favoriteKeys],
  );
  const index = useMemo(
    () =>
      items && dictionary && dictionary !== "error"
        ? createSearchIndex(items, dictionary)
        : undefined,
    [items, dictionary],
  );

  const query = searchQuery.trim().toLowerCase();
  const needsDictionary = Boolean(query && !query.startsWith("#") && !query.includes("sub-"));
  const needsCatalog =
    Boolean(query || showOnlyFavs || Object.values(selectedTags).some((tags) => tags?.length)) ||
    currentPage > 1;
  const isLoading = (needsCatalog && catalog === null) || (needsDictionary && dictionary === null);
  const hasLoadError = catalog === "error" || (needsDictionary && dictionary === "error");

  const fullFilteredList = useMemo(() => {
    let list = getFilteredList(items, searchQuery, selectedTags, index);
    if (showOnlyFavs) list = list.filter((item) => isFavorite(favoriteIds, item));
    return list;
  }, [items, searchQuery, selectedTags, index, showOnlyFavs, favoriteIds]);

  const resultCount = items ? fullFilteredList.length : total;
  const totalPages = Math.max(1, Math.ceil(resultCount / PAGE_SIZE));
  const pagedList = items
    ? fullFilteredList.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
    : firstPage;
  const dynamicTagGroups = useMemo(
    () =>
      items
        ? calculateDynamicTags(items, CATEGORIES, selectedTags)
        : Object.fromEntries(
            Object.entries(tagGroups).map(([category, tags]) => [category, new Set(tags)]),
          ),
    [items, selectedTags, tagGroups],
  );
  const detailItem = detailTarget
    ? items?.find((item) => item.sub_id === detailTarget.subId)
    : undefined;

  useEffect(() => setCurrentPage(1), [selectedTags, searchQuery, showOnlyFavs]);

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal, timeoutMs: 15_000 };

    // Deep links only wait for the catalog.
    void fetchJson(catalogUrl, options)
      .then(({ data, response }) => {
        if (!controller.signal.aborted) setCatalog(response.ok ? parseDatabase(data) : "error");
      })
      .catch(() => {
        if (!controller.signal.aborted) setCatalog("error");
      });

    void httpFetch(dictionaryUrl, options)
      .then(async (response) => {
        const result = response.ok ? parseS2T(await response.text()) : "error";
        if (!controller.signal.aborted) setDictionary(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setDictionary("error");
      });

    return () => controller.abort();
  }, [loadAttempt]);

  const retryLoad = () => {
    setCatalog(null);
    setDictionary(null);
    setLoadAttempt((attempt) => attempt + 1);
  };

  useEffect(() => {
    setFavorites(loadFavorites());
  }, []);

  // 深链 `?sub-*` 与浏览器前进/后退（仅接受规范 sub-id）。
  useEffect(() => {
    const applyFromUrl = () => {
      const subId = parseSubIdFromSearch(window.location.search);
      setDetailTarget(subId ? { subId, fromLink: true } : null);
    };
    applyFromUrl();
    window.addEventListener("popstate", applyFromUrl);
    return () => window.removeEventListener("popstate", applyFromUrl);
  }, []);

  useEffect(() => {
    const suffix = detailTarget?.fromLink ? "OpenST 档案馆" : "OpenST Archive";
    document.title = detailItem?.name ? `${detailItem.name} - ${suffix}` : "OpenST Archive";
  }, [detailItem, detailTarget]);

  useEffect(() => {
    console.log(
      "%c如果你并非网页开发人员，请勿在控制台内输入任何人传给你的脚本！\n%c在控制台输入脚本可能会让攻击者盗取你的 GitHub 访问令牌（Token），从而控制你的仓库或篡改数据。",
      "color: #333; font-size: 16px; font-weight: bold;",
      "color: red; font-size: 14px;",
    );
  }, []);

  const toggleTag = (cat: string, tag: string) => {
    setSelectedTags((prev) => {
      const list = prev[cat] ?? [];
      return {
        ...prev,
        [cat]: list.includes(tag) ? list.filter((t) => t !== tag) : [...list, tag],
      };
    });
  };

  const resetFilters = () => {
    setSearchQuery("");
    setSelectedTags(emptySelection());
    setShowOnlyFavs(false);
    setCurrentPage(1);
    setSidebarOpen(false);
    if (window.location.search) window.history.replaceState(null, "", window.location.pathname);
  };

  const setPage = (p: number | string) => {
    const pageIdx = parseInt(String(p), 10);
    if (!Number.isNaN(pageIdx) && pageIdx >= 1 && pageIdx <= totalPages) {
      setCurrentPage(pageIdx);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const openDetail = (item: ArchiveCardItem) => {
    setDetailTarget({ subId: item.sub_id, fromLink: false });
    if (item.sub_id) {
      window.history.pushState(
        { subId: item.sub_id },
        "",
        `${window.location.pathname}?${item.sub_id}`,
      );
    }
  };

  const closeDetail = () => {
    setDetailTarget(null);
    window.history.pushState({}, "", window.location.pathname);
  };

  const openEdit = (item: ArchiveCardItem) => {
    if (!item?.id) return;
    window.location.href = `/admin_tools/admin_edit?id=${encodeURIComponent(item.sub_id)}`;
  };

  const open3DPreview = (item: ArchiveItem) => {
    const fileUrl = getArchiveFileUrl(item.preview, item.filename);
    // 预览页仅接受以 http 开头的哈希；直链走同源静态 /content/**（免跳转/免 CORS）。
    if (fileUrl)
      window.open(
        `/Extra-Function/litematic-preview#${window.location.origin}${fileUrl}`,
        "_blank",
      );
  };

  const handleImageZoom = (url: string, name: string) => {
    setZoomImage({ url, name });
    document.body.style.overflow = "hidden";
  };

  const closeZoom = () => {
    setZoomImage(null);
    document.body.style.overflow = "";
  };

  const toggleFavorite = (item: ArchiveCardItem) => {
    setFavorites((prev) => {
      const keys = new Set(prev.map((key) => favoriteKeys.get(key) ?? key));
      if (isFavorite(keys, item)) {
        keys.delete(item.sub_id);
        keys.delete(item.id);
      } else keys.add(item.sub_id);
      const next = [...keys];
      try {
        localStorage.setItem(FAVS_KEY, JSON.stringify(next));
      } catch {
        /* localStorage 不可用时忽略 */
      }
      return next;
    });
  };

  return (
    <div className="bg-dark archive-page flex h-[100dvh] h-screen flex-col overflow-hidden font-sans text-white">
      <div style={{ display: "none" }} aria-hidden="true">
        <h1>OpenST 档案馆 - Minecraft 存储科技投影下载</h1>
        <p>汇集 1.16/1.21+ 版本最前沿的存储技术，包括全物品仓库、编码单片、自动打包机等。</p>
        <nav>
          <span>分类：非编码存储, 潜影盒处理, 编码科技, 生产合成</span>
        </nav>
      </div>

      <NavBar
        user={user}
        isAdmin={isAdmin}
        onLogin={() => void signIn("github", "/archive")}
        onLogout={() => void signOut("/archive")}
        onOpenMenu={() => setSidebarOpen(true)}
      />

      <div className="relative flex flex-1 overflow-hidden">
        <SideBar
          categories={CATEGORIES}
          groups={dynamicTagGroups}
          selected={selectedTags}
          search={searchQuery}
          onSearchChange={setSearchQuery}
          onToggleTag={toggleTag}
          showOnlyFavs={showOnlyFavs}
          onToggleShowOnlyFavs={() => setShowOnlyFavs((v) => !v)}
          favoritesCount={favorites.length}
          onReset={resetFilters}
          isOpen={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
        />

        <main className="bg-dark flex-1 overflow-y-auto p-6 pb-[20vh]" id="main-content">
          <div className="grid grid-cols-1 content-start gap-6 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            <a
              href="/upload"
              className="bg-panel/30 hover:border-brand/50 hover:bg-brand/5 group flex h-full min-h-[320px] flex-col items-center justify-center rounded-[20px] border-2 border-dashed border-white/10 p-6 transition-all lg:col-span-2 xl:col-span-1"
            >
              <div className="flex flex-col items-center gap-4 lg:flex-row xl:flex-col">
                <div className="bg-brand/10 flex h-16 w-16 items-center justify-center rounded-2xl text-3xl transition-all duration-300 group-hover:scale-110 group-hover:rotate-12">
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

            {(!isLoading && (!hasLoadError || !needsCatalog) ? pagedList : []).map(
              (item, index) => (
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
              ),
            )}
          </div>

          {hasLoadError ? (
            <StatusPanel
              variant="error"
              title="稿件数据暂不可用"
              description="加载失败，请稍后重试"
              onRetry={retryLoad}
            />
          ) : isLoading || (detailTarget && catalog === null) ? (
            <StatusPanel variant="loading" title="正在加载稿件..." />
          ) : resultCount > 0 ? (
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
                      className="hover:bg-brand flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-gray-400 transition-all duration-300 hover:text-black disabled:opacity-0"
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
                        className="text-brand w-8 [appearance:textfield] bg-transparent text-center text-lg font-black outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                      />
                      <span className="text-xl font-light text-white/10">/</span>
                      <span className="text-sm font-bold tracking-tighter text-gray-500">
                        {totalPages}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => setPage(currentPage + 1)}
                      disabled={currentPage === totalPages}
                      aria-label="下一页"
                      className="hover:bg-brand flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-gray-400 transition-all duration-300 hover:text-black disabled:opacity-0"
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
          ) : (items?.length ?? total) === 0 ? (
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
            onToggleProxy={setUseProxy}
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
            "@context": "https://schema.org",
            "@type": "WebSite",
            name: "OpenST Archive",
            url: "https://openstmc.com",
            potentialAction: {
              "@type": "SearchAction",
              target: "https://openstmc.com/archive?search={search_term_string}",
              "query-input": "required name=search_term_string",
            },
          }),
        }}
      />
    </div>
  );
}
