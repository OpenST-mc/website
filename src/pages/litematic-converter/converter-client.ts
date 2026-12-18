import { mountNotices } from "../../lib/dom-notices";
import { notify } from "../../lib/notify";

function bigIntReplacer(_key: string, value: unknown): unknown {
  return typeof value === "bigint" ? value.toString() : value;
}

const form = document.querySelector<HTMLFormElement>("#uploadForm")!;
const fileInput = form.querySelector<HTMLInputElement>("#file")!;
const version = form.querySelector<HTMLSelectElement>("#targetVersion")!;

mountNotices();
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const file = fileInput.files?.[0];
  const targetVersion = Number.parseInt(version.value, 10);
  if (!file || Number.isNaN(targetVersion)) return;

  try {
    const [
      { convertLitematic, gzipNbt, inflateNbt, requiresLegacyWarning },
      { parseNbtRoot },
      buffer,
    ] = await Promise.all([
      import("../../lib/litematic/convert"),
      import("../../lib/litematic/nbt"),
      file.arrayBuffer(),
    ]);
    const root = parseNbtRoot(inflateNbt(new Uint8Array(buffer)));
    console.log("Original NBT data:", JSON.stringify(root.value, bigIntReplacer, 2));

    if (
      requiresLegacyWarning(targetVersion) &&
      !confirm(
        "Warning: Converting to versions 1.19 or lower may result in corrupted files or unconverted NBT tags. Do you wish to continue?",
      )
    ) {
      notify("info", "已取消转换");
      return;
    }

    convertLitematic(root, targetVersion);
    console.log("Modified NBT data:", JSON.stringify(root.value, bigIntReplacer, 2));

    const blob = new Blob([gzipNbt(root)], { type: "application/octet-stream" });
    console.log("Final output blob:", blob);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = file.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 0);
  } catch (error) {
    console.error("Error processing the file:", error);
    notify("error", "文件处理失败，请检查控制台日志");
  }
});
