import { act, cleanup, renderHook } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { useArchiveFavorites } from "../../src/features/archive/hooks/useArchiveFavorites";
import type { ArchiveItem } from "../../src/lib/contracts/types";

const items: ArchiveItem[] = [
  {
    id: "shared",
    sub_id: "sub-1",
    name: "",
    author: "",
    tags: [],
    description: "",
    category: "",
    preview: "",
    filename: "",
  },
  {
    id: "shared",
    sub_id: "sub-2",
    name: "",
    author: "",
    tags: [],
    description: "",
    category: "",
    preview: "",
    filename: "",
  },
  {
    id: "unique",
    sub_id: "sub-3",
    name: "",
    author: "",
    tags: [],
    description: "",
    category: "",
    preview: "",
    filename: "",
  },
];

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("preserves ambiguous and missing legacy names and canonicalizes unique names", () => {
  localStorage.setItem("openst_favs", JSON.stringify(["shared", "unique", "missing"]));
  const { result } = renderHook(() => useArchiveFavorites(items));
  expect(Array.from(result.current.favoriteIds)).toEqual(["shared", "sub-3", "missing"]);
});

it("persists each favorite toggle once under Strict Mode", () => {
  const { result } = renderHook(() => useArchiveFavorites(items), { wrapper: StrictMode });
  const save = vi.spyOn(Storage.prototype, "setItem");
  act(() => result.current.toggleFavorite(items[2]!));
  expect(save).toHaveBeenCalledTimes(1);
  expect(result.current.favoriteIds.has("sub-3")).toBe(true);
  act(() => result.current.toggleFavorite(items[2]!));
  expect(result.current.favoriteIds.has("sub-3")).toBe(false);
});

it("keeps in-memory favorites usable when storage writes fail", () => {
  const { result } = renderHook(() => useArchiveFavorites(items));
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("denied");
  });
  act(() => result.current.toggleFavorite(items[2]!));
  expect(result.current.favoriteIds.has("sub-3")).toBe(true);
});
