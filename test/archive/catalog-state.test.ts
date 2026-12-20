import { expect, it } from "vite-plus/test";

import { getCatalogReadiness } from "../../src/features/archive/hooks/useArchiveCatalog";

it("keeps SSG cards readable while optional data is still loading", () => {
  expect(getCatalogReadiness(null, null, { search: "", hasFilters: false, page: 1 })).toEqual({
    needsCatalog: false,
    isLoading: false,
    hasLoadError: false,
  });
});

it("requires the dictionary only for ordinary text search", () => {
  expect(
    getCatalogReadiness([], "error", { search: "合成", hasFilters: false, page: 1 }).hasLoadError,
  ).toBe(true);
  for (const search of ["#合成", "sub-1", ""]) {
    expect(
      getCatalogReadiness([], "error", { search, hasFilters: false, page: 1 }).hasLoadError,
    ).toBe(false);
  }
});

it("waits for the catalog for filtered and later pages", () => {
  expect(getCatalogReadiness(null, null, { search: "", hasFilters: true, page: 1 }).isLoading).toBe(
    true,
  );
  expect(
    getCatalogReadiness(null, null, { search: "", hasFilters: false, page: 2 }).isLoading,
  ).toBe(true);
});
