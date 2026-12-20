import { useEffect, useState } from "react";

import catalogUrl from "../../../../archive/data/database.json?url&no-inline";
import dictionaryUrl from "../../../../assets/s2t/STCharacters.txt?url&no-inline";
import { parseDatabase, parseS2T } from "../../../lib/contracts/schema";
import type { ArchiveDict, ArchiveItem } from "../../../lib/contracts/types";
import { fetchJson, httpFetch } from "../../../lib/http/http";

type PendingData<T> = T | null | "error";

interface CatalogRequirements {
  search: string;
  hasFilters: boolean;
  page: number;
}

/** Match loading state to the active view's data requirements. */
export function getCatalogReadiness(
  catalog: PendingData<ArchiveItem[]>,
  dictionary: PendingData<ArchiveDict>,
  { search, hasFilters, page }: CatalogRequirements,
) {
  const query = search.trim().toLowerCase();
  const needsDictionary = Boolean(query && !query.startsWith("#") && !query.includes("sub-"));
  const needsCatalog = Boolean(query || hasFilters || page > 1);
  return {
    needsCatalog,
    isLoading: (needsCatalog && catalog === null) || (needsDictionary && dictionary === null),
    hasLoadError: catalog === "error" || (needsDictionary && dictionary === "error"),
  };
}

/** Load the catalog and reject superseded requests. */
export function useArchiveCatalog() {
  const [catalog, setCatalog] = useState<PendingData<ArchiveItem[]>>(null);
  const [dictionary, setDictionary] = useState<PendingData<ArchiveDict>>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const options = { signal: controller.signal, timeoutMs: 15_000 };
    void fetchJson(catalogUrl, options)
      .then(({ data, response }) => {
        if (active) setCatalog(response.ok ? parseDatabase(data) : "error");
      })
      .catch(() => {
        if (active) setCatalog("error");
      });
    void httpFetch(dictionaryUrl, options)
      .then((response) => {
        if (!response.ok) throw new Error(`Dictionary HTTP ${response.status}`);
        return response.text();
      })
      .then((text) => {
        if (active) setDictionary(parseS2T(text));
      })
      .catch(() => {
        if (active) setDictionary("error");
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [attempt]);
  const retryLoad = () => {
    setCatalog(null);
    setDictionary(null);
    setAttempt((value) => value + 1);
  };
  return { catalog, dictionary, retryLoad };
}
