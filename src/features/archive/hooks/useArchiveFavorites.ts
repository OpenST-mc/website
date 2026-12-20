import { useMemo, useState, useSyncExternalStore } from "react";

import { parseFavoriteIds } from "../../../lib/contracts/schema";
import type { ArchiveCardItem, ArchiveItem } from "../../../lib/contracts/types";

const favsKey = "openst_favs";
const changedEvent = "openst-favorites-changed";
const emptyFavorites: string[] = [];
const serverSnapshot = () => emptyFavorites;

function createFavoritesStore() {
  let serialized: string | null | undefined;
  let snapshot: string[] = [];
  const getSnapshot = () => {
    let raw: string | null;
    try {
      raw = window.localStorage.getItem(favsKey);
    } catch {
      return snapshot;
    }
    if (raw !== serialized) {
      serialized = raw;
      try {
        snapshot = parseFavoriteIds(JSON.parse(raw || "[]"));
      } catch {
        snapshot = [];
      }
    }
    return snapshot;
  };
  const subscribe = (listener: () => void) => {
    window.addEventListener("storage", listener);
    window.addEventListener(changedEvent, listener);
    return () => {
      window.removeEventListener("storage", listener);
      window.removeEventListener(changedEvent, listener);
    };
  };
  const save = (next: string[]) => {
    const raw = JSON.stringify(next);
    try {
      window.localStorage.setItem(favsKey, raw);
      serialized = raw;
    } catch {
      // Keep local toggles usable when storage is unavailable.
    }
    snapshot = next;
    window.dispatchEvent(new Event(changedEvent));
  };
  return { getSnapshot, subscribe, save };
}

/** Subscribe to persisted favorites without impure React updaters. */
export function useArchiveFavorites(items: ArchiveItem[] | null) {
  const [store] = useState(createFavoritesStore);
  const favorites = useSyncExternalStore(store.subscribe, store.getSnapshot, serverSnapshot);
  const favoriteKeys = useMemo(() => {
    const keys = new Map<string, string>();
    for (const item of items ?? []) keys.set(item.id, keys.has(item.id) ? item.id : item.sub_id);
    for (const item of items ?? []) keys.set(item.sub_id, item.sub_id);
    return keys;
  }, [items]);
  const favoriteIds = useMemo(
    () => new Set(favorites.map((key) => favoriteKeys.get(key) ?? key)),
    [favorites, favoriteKeys],
  );
  const toggleFavorite = (item: ArchiveCardItem) => {
    const keys = new Set(store.getSnapshot().map((key) => favoriteKeys.get(key) ?? key));
    if (keys.has(item.sub_id) || keys.has(item.id)) {
      keys.delete(item.sub_id);
      keys.delete(item.id);
    } else keys.add(item.sub_id);
    store.save(Array.from(keys));
  };
  return { favorites, favoriteIds, toggleFavorite };
}
