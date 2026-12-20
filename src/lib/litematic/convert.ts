// Litematic version conversion migrated from the legacy converter,
// preserving its conversion behavior.
// Keep conversion independent of the DOM; pages own forms and
// downloads.
import { gzip, inflate } from "pako";

import type { NbtList, NbtRoot, NbtTag } from "./nbt";
import { writeNbtRoot } from "./nbt";

/** Last data version requiring the legacy conversion warning. */
export const legacyWarningMaxVersion = 3105;
/** First data version using the newer litematic tag layout. */
export const newFormatMinVersion = 3953;

/** Decompress litematic bytes before parsing their NBT payload. */
export function inflateNbt(compressed: Uint8Array): Uint8Array {
  return inflate(compressed);
}

/** Compress converted NBT into a buffer usable for file downloads. */
export function gzipNbt(root: NbtRoot): Uint8Array<ArrayBuffer> {
  // Narrow pako's dedicated ArrayBuffer output for use as a BlobPart.
  return gzip(writeNbtRoot(root)) as Uint8Array<ArrayBuffer>;
}

/** Identify source versions requiring a compatibility warning. */
export function requiresLegacyWarning(targetVersion: number): boolean {
  return targetVersion <= legacyWarningMaxVersion;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isTagWithItems(child: unknown): boolean {
  if (!isRecord(child)) return false;
  const value = child["value"];
  return isRecord(value) && Boolean(value["Items"]);
}

/** Adapt item count tags for the requested Minecraft data version. */
export function renameCountTags(obj: unknown): void {
  if (!isRecord(obj)) return;

  for (const key in obj) {
    const child = obj[key];
    if (key === "Count" && child !== undefined) {
      obj["count"] = { type: "int", value: (child as NbtTag).value };
      delete obj["Count"];
    } else if (key === "BlockEntityTag" && isTagWithItems(child)) {
      const value = (child as NbtTag).value as Record<string, unknown>;
      renameCountTags(value["Items"]);
    } else {
      renameCountTags(child);
    }
  }
}

const signTextKeys = ["Text1", "Text2", "Text3", "Text4"] as const;

/** Adapt sign text tags for the requested Minecraft data version. */
export function convertSignTags(obj: unknown): void {
  if (!isRecord(obj)) return;

  for (const key in obj) {
    if ((signTextKeys as readonly string[]).includes(key)) {
      const messages = signTextKeys.map((textKey) =>
        obj[textKey] ? (obj[textKey] as NbtTag).value : '{"text":""}',
      );
      const glowing = obj["GlowingText"] ? (obj["GlowingText"] as NbtTag).value : 0;
      const color = obj["Color"] ? (obj["Color"] as NbtTag).value : "black";

      obj["front_text"] = {
        type: "compound",
        value: {
          has_glowing_text: { type: "byte", value: glowing },
          color: { type: "string", value: color },
          messages: {
            type: "list",
            value: { type: "string", value: messages } satisfies NbtList,
          },
        },
      };

      obj["back_text"] = {
        type: "compound",
        value: {
          has_glowing_text: { type: "byte", value: 0 },
          color: { type: "string", value: "black" },
          messages: {
            type: "list",
            value: {
              type: "string",
              value: ['{"text":""}', '{"text":""}', '{"text":""}', '{"text":""}'],
            } satisfies NbtList,
          },
        },
      };

      delete obj["Text1"];
      delete obj["Text2"];
      delete obj["Text3"];
      delete obj["Text4"];
      delete obj["GlowingText"];
      delete obj["Color"];
    } else {
      convertSignTags(obj[key]);
    }
  }
}

// The legacy converter traversed redstone direction tags without
// changing their values; preserve that no-op conversion behavior.
/** Preserve legacy redstone traversal without changing values. */
export function convertRedstoneWireTags(obj: unknown): void {
  if (!isRecord(obj)) return;

  for (const key in obj) {
    convertRedstoneWireTags(obj[key]);
  }
}

/**
 * Convert supported NBT tags while preserving the litematic model.
 */
export function convertLitematic(root: NbtRoot, targetVersion: number): void {
  const data = root.value;
  const dataVersionTag = data["MinecraftDataVersion"];
  const versionTag = data["Version"];
  if (!dataVersionTag || !versionTag) {
    throw new Error("Missing MinecraftDataVersion/Version tag");
  }

  dataVersionTag.value = targetVersion;

  if (targetVersion >= newFormatMinVersion) {
    versionTag.value = 7;

    renameCountTags(data);
    convertSignTags(data);
    convertRedstoneWireTags(data);
  } else {
    versionTag.value =
      targetVersion >= 3218 && targetVersion < 3463 ? 6 : targetVersion <= 2586 ? 5 : 6;
  }
}
