import fs from "node:fs";
import path from "node:path";

import { CATEGORIES } from "../../lib/config";
import { calculateDynamicTags } from "../../lib/logic";
import { parseDatabase } from "../../lib/schema";
import type { ArchiveData } from "../../lib/types";
import { PAGE_SIZE } from "./constants";

// Prerender card fields, the count and sidebar tags.
export function data(): ArchiveData {
  const dbRaw: unknown = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), "archive/data/database.json"), "utf-8"),
  );
  const items = parseDatabase(dbRaw);
  const firstPage = items
    .slice(0, PAGE_SIZE)
    .map(({ id, name, author, tags, preview, thumb, responsive, sub_id: subId }) => ({
      id,
      name,
      author,
      tags,
      preview,
      thumb,
      responsive,
      sub_id: subId,
    }));
  const groups = calculateDynamicTags(items, CATEGORIES, {});
  const tagGroups = Object.fromEntries(
    Object.entries(groups).map(([category, tags]) => [category, [...tags]]),
  );
  return { firstPage, total: items.length, tagGroups };
}
