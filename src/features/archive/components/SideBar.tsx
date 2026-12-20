import { useId, useState } from "react";

import { useDialog } from "../../../hooks/useDialog";
import { tagConfig } from "../../../lib/archive/config";
import type { SelectedTags } from "../../../lib/archive/logic";

interface SideBarProps {
  categories: string[];
  groups: Record<string, Set<string>>;
  selected: SelectedTags;
  search: string;
  onSearchChange: (v: string) => void;
  onToggleTag: (cat: string, tag: string) => void;
  showOnlyFavs: boolean;
  onToggleShowOnlyFavs: () => void;
  favoritesCount: number;
  onReset: () => void;
  isOpen: boolean;
  onClose: () => void;
}

/** Expose search, favorites and hierarchical tag filters. */
export function SideBar({
  categories,
  groups,
  selected,
  search,
  onSearchChange,
  onToggleTag,
  showOnlyFavs,
  onToggleShowOnlyFavs,
  favoritesCount,
  onReset,
  isOpen,
  onClose,
}: SideBarProps) {
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const drawerRef = useDialog<HTMLElement>(isOpen, onClose);
  const searchId = useId();

  const handleSubCatClick = (cat: string, subCat: string, hasSubTags: boolean) => {
    if (hasSubTags) setExpandedGroups((prev) => ({ ...prev, [subCat]: !prev[subCat] }));
    onToggleTag(cat, subCat);
  };

  const hasAnyFilter =
    Boolean(search) || Object.values(selected).some((v) => v && v.length > 0) || showOnlyFavs;

  return (
    <div className="flex shrink-0 text-[16px]">
      {isOpen ? (
        <div
          onClick={onClose}
          className="fixed inset-0 z-30 bg-black/60 backdrop-blur-sm md:hidden"
          aria-hidden="true"
        />
      ) : null}
      <aside
        ref={drawerRef}
        {...(isOpen
          ? { role: "dialog", "aria-modal": true, "aria-label": "筛选菜单", tabIndex: -1 }
          : {})}
        className={
          "" +
          (isOpen ? "translate-x-0" : "-translate-x-full") +
          " fixed inset-y-0 left-0 z-50 flex w-72 flex-col border-r bg-[#191919] p-5 " +
          "border-white/5 transition-transform duration-300 md:relative " +
          "h-full shrink-0 shadow-2xl md:translate-x-0 md:shadow-none"
        }
      >
        <div className="mb-6 flex shrink-0 flex-col gap-3">
          <label htmlFor={searchId} className="text-xs font-bold text-gray-400">
            搜索存档
          </label>
          <div className="relative">
            <input
              id={searchId}
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              type="text"
              placeholder="搜索存档/作者/简介/标签..."
              className={
                "w-full rounded-lg border border-white/5 bg-black/40 px-4 py-2.5 text-base " +
                "focus:border-brand pr-10 text-white transition outline-none"
              }
            />
            {search ? (
              <button
                type="button"
                aria-label="清空搜索"
                onClick={() => onSearchChange("")}
                className="absolute top-1/2 right-3 -translate-y-1/2 text-gray-500 hover:text-white"
              >
                ✕
              </button>
            ) : null}
          </div>

          <div className="flex flex-col gap-2">
            <span className="mb-1 text-[11px] font-bold tracking-[0.2em] text-gray-600 uppercase">
              我的收藏
            </span>
            <div className="flex flex-col text-[14px]">
              <button
                type="button"
                onClick={onToggleShowOnlyFavs}
                className={`group flex items-center gap-3 rounded-md px-3 py-2 text-left transition-all ${
                  showOnlyFavs
                    ? "text-brand bg-brand/5 font-bold"
                    : "text-white/60 hover:bg-white/5 hover:text-white"
                }`}
              >
                <svg
                  className={
                    "h-3.5 w-3.5 " +
                    (showOnlyFavs
                      ? "text-brand fill-current"
                      : "text-white/20 group-hover:text-white/40")
                  }
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                >
                  <path
                    d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span>我的收藏 ({favoritesCount})</span>
              </button>
            </div>
          </div>

          {hasAnyFilter ? (
            <button
              type="button"
              onClick={() => {
                onReset();
                setExpandedGroups({});
              }}
              className={
                "bg-brand/10 border-brand/20 text-brand w-full rounded-lg border py-2 " +
                "hover:bg-brand text-[13px] font-bold transition-all hover:text-white"
              }
            >
              清除所有筛选
            </button>
          ) : null}
        </div>

        <div className="flex flex-1 flex-col gap-8 overflow-y-auto pr-2">
          {categories.map((cat) => {
            const catConfig = tagConfig[cat];
            const flat = Array.isArray(catConfig);
            return (
              <div key={cat} className="flex flex-col gap-2">
                <span className="mb-1 text-[11px] font-bold tracking-[0.2em] text-gray-600 uppercase">
                  {cat}
                </span>
                <div className="flex flex-col text-[14px]">
                  {flat
                    ? Array.from(groups[cat] ?? []).map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => onToggleTag(cat, tag)}
                          className={`flex items-center gap-3 rounded-md px-3 py-2 text-left transition-all ${
                            selected[cat]?.includes(tag)
                              ? "text-brand bg-brand/5 font-bold"
                              : "text-white/60 hover:bg-white/5 hover:text-white"
                          }`}
                        >
                          <span
                            className={
                              "h-1.5 w-1.5 rounded-full " +
                              (selected[cat]?.includes(tag) ? "bg-brand" : "bg-white/10")
                            }
                          />
                          {tag}
                        </button>
                      ))
                    : catConfig
                      ? Object.entries(catConfig).map(([subCat, subTags]) => {
                          const hasSubTags = Array.isArray(subTags) && subTags.length > 0;
                          return (
                            <div key={subCat} className="mb-1">
                              <button
                                type="button"
                                onClick={() => handleSubCatClick(cat, subCat, hasSubTags)}
                                className={
                                  "group flex w-full items-center justify-between px-3 py-2 text-left " +
                                  "rounded-md transition hover:bg-white/5 " +
                                  (selected[cat]?.includes(subCat)
                                    ? "bg-brand/10 border-brand text-brand border-l-2"
                                    : "text-white/80")
                                }
                              >
                                <div className="flex items-center gap-3">
                                  {!hasSubTags ? (
                                    <span
                                      className={
                                        "h-1.5 w-1.5 rounded-full " +
                                        (selected[cat]?.includes(subCat)
                                          ? "bg-brand"
                                          : "bg-white/10")
                                      }
                                    />
                                  ) : null}
                                  <span className="font-medium">{subCat}</span>
                                </div>
                                {hasSubTags ? (
                                  <span
                                    className={
                                      "text-[10px] opacity-40 transition-transform duration-300 " +
                                      (expandedGroups[subCat] ? "rotate-180" : "")
                                    }
                                  >
                                    ▼
                                  </span>
                                ) : null}
                              </button>

                              {hasSubTags && expandedGroups[subCat] ? (
                                <div className="mt-1 mb-2 ml-4 flex flex-col gap-1 border-l border-white/5">
                                  {subTags
                                    .filter((tag) => groups[cat]?.has(tag))
                                    .map((tag) => (
                                      <button
                                        key={tag}
                                        type="button"
                                        onClick={() => onToggleTag(cat, tag)}
                                        className={`rounded px-4 py-1.5 text-left text-[13px] transition-all ${
                                          selected[cat]?.includes(tag)
                                            ? "text-brand bg-brand/5 font-bold"
                                            : "text-white/50 hover:text-white"
                                        }`}
                                      >
                                        {tag}
                                      </button>
                                    ))}
                                </div>
                              ) : null}
                            </div>
                          );
                        })
                      : null}
                </div>
              </div>
            );
          })}
        </div>
      </aside>
    </div>
  );
}
