import DOMPurify from "dompurify";
import { marked } from "marked";
import { useMemo, useRef, useState, type ChangeEvent } from "react";

import { MaterialIcon } from "../../components/MaterialIcon";
import { notify } from "../../lib/notify";
import { DEFAULT_DESC, buildInfoJson, flattenTagConfig, sanitizeZipName } from "../../lib/packer";
import { IMAGE_EXTENSIONS, validateUploadFile } from "../../lib/upload";

import "../../../css/ArchiveInput.css";
import "./admin_tools.css";

const PACKER_ARCHIVE_EXTENSIONS = [".litematic"];

// 管理员打包工具：生成投稿压缩包（zip 与 info.json 语义对齐旧实现）。
export default function Page() {
  const [previewFile, setPreviewFile] = useState<File | null>(null);
  const [litematicFile, setLitematicFile] = useState<File | null>(null);
  const [name, setName] = useState("");
  const [author, setAuthor] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [desc, setDesc] = useState(DEFAULT_DESC);
  const [isProcessing, setIsProcessing] = useState(false);
  const previewInputRef = useRef<HTMLInputElement>(null);
  const litematicInputRef = useRef<HTMLInputElement>(null);

  const flatConfig = useMemo(() => flattenTagConfig(), []);
  const previewHtml = useMemo(() => {
    if (!desc) return "";
    try {
      return DOMPurify.sanitize(marked.parse(desc, { async: false }));
    } catch {
      return "";
    }
  }, [desc]);
  const isReady = Boolean(name && previewFile && litematicFile);

  const toggleTag = (tag: string) =>
    setTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));

  const handlePreviewFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    if (file) {
      const invalid = validateUploadFile(file, { extensions: IMAGE_EXTENSIONS, label: "预览图" });
      if (invalid) {
        notify("error", invalid);
        e.target.value = "";
        setPreviewFile(null);
        return;
      }
    }
    setPreviewFile(file);
  };

  const handleArchiveFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    if (file) {
      const invalid = validateUploadFile(file, {
        extensions: PACKER_ARCHIVE_EXTENSIONS,
        label: "存档文件",
      });
      if (invalid) {
        notify("error", invalid);
        e.target.value = "";
        setLitematicFile(null);
        return;
      }
    }
    setLitematicFile(file);
  };

  const resetEverything = () => {
    setName("");
    setAuthor("");
    setTags([]);
    setDesc(DEFAULT_DESC);
    setPreviewFile(null);
    setLitematicFile(null);
    if (previewInputRef.current) previewInputRef.current.value = "";
    if (litematicInputRef.current) litematicInputRef.current.value = "";
  };

  const generateZip = async () => {
    if (isProcessing || !previewFile || !litematicFile || !name) return;
    setIsProcessing(true);
    try {
      const { default: JSZip } = await import("jszip");
      const zip = new JSZip();
      const now = new Date();
      const infoJson = buildInfoJson(
        {
          name,
          author,
          tags,
          desc,
          previewFileName: previewFile.name,
          litematicFileName: litematicFile.name,
        },
        now,
      );
      const folder = zip.folder(name);
      if (!folder) throw new Error("zip folder failed");
      folder.file("info.json", JSON.stringify(infoJson, null, 4));
      folder.file(infoJson.preview, previewFile);
      folder.file(litematicFile.name, litematicFile);

      const blob = await zip.generateAsync({ type: "blob" });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${sanitizeZipName(name)}.zip`;
      a.click();

      window.setTimeout(() => {
        window.URL.revokeObjectURL(url);
        resetEverything();
        setIsProcessing(false);
      }, 500);
    } catch (e) {
      notify("error", "打包失败: " + (e as Error).message);
      setIsProcessing(false);
    }
  };

  return (
    <div className="admin-tools-page bg-[#0f172a] p-4 text-slate-200 md:p-8">
      <div
        id="app"
        className={`mx-auto max-w-6xl transition-all ${isProcessing ? "pointer-events-none opacity-50" : ""}`}
      >
        <header className="mb-8 flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-black tracking-tighter text-[#40B5AD] italic">
              ADMIN PACKER PRO
            </h1>
            <p className="text-[10px] font-bold tracking-widest text-slate-500 uppercase">
              Responsive Factory Mode
            </p>
          </div>
          {isProcessing ? (
            <div className="flex items-center gap-2 rounded-full border border-[#40B5AD]/20 bg-[#40B5AD]/10 px-4 py-2 text-[#40B5AD]">
              <MaterialIcon name="settings" className="animate-spin" />
              <span className="text-xs font-bold uppercase">Packing &amp; Downloading...</span>
            </div>
          ) : null}
        </header>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:gap-12">
          <div className="order-1 space-y-6">
            <div className="grid grid-cols-2 gap-4">
              <label className="cursor-pointer rounded-2xl border-2 border-dashed border-slate-700 p-4 text-center transition-all peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-[#40B5AD] hover:border-[#40B5AD]/50 hover:bg-[#40B5AD]/5">
                <MaterialIcon name="image" />
                <p
                  className={`truncate px-2 text-[10px] font-bold uppercase ${previewFile ? "text-[#40B5AD]" : "text-slate-500"}`}
                >
                  {previewFile ? previewFile.name : "Image"}
                </p>
                <input
                  type="file"
                  ref={previewInputRef}
                  onChange={handlePreviewFile}
                  className="peer sr-only"
                  accept="image/*"
                />
              </label>
              <label className="cursor-pointer rounded-2xl border-2 border-dashed border-slate-700 p-4 text-center transition-all peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-[#40B5AD] hover:border-[#40B5AD]/50 hover:bg-[#40B5AD]/5">
                <MaterialIcon name="inventory" />
                <p
                  className={`truncate px-2 text-[10px] font-bold uppercase ${litematicFile ? "text-[#40B5AD]" : "text-slate-500"}`}
                >
                  {litematicFile ? litematicFile.name : "Schem"}
                </p>
                <input
                  type="file"
                  ref={litematicInputRef}
                  onChange={handleArchiveFile}
                  className="peer sr-only"
                  accept=".litematic"
                />
              </label>
            </div>

            <div className="flex flex-col gap-4 sm:flex-row">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="作品名称"
                className="flex-1 rounded-xl border border-white/10 bg-black/40 p-3 text-sm text-white outline-none focus:border-[#40B5AD]"
              />
              <input
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="作者"
                className="rounded-xl border border-white/10 bg-black/40 p-3 text-sm text-white outline-none focus:border-[#40B5AD] sm:w-1/3"
              />
            </div>

            <div className="space-y-2">
              <textarea
                value={desc}
                onChange={(e) => setDesc(e.target.value)}
                placeholder="Markdown 简介..."
                className="h-48 w-full resize-none rounded-xl border border-white/10 bg-black/40 p-4 font-mono text-sm text-white outline-none focus:border-[#40B5AD] lg:h-64"
              />
            </div>

            <div className="space-y-4 rounded-2xl border border-white/5 bg-black/20 p-4">
              {Object.entries(flatConfig).map(([cat, catTags]) => (
                <div key={cat} className="space-y-2">
                  <p className="text-[9px] font-bold tracking-widest text-[#40B5AD]/50 uppercase">
                    {cat}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {catTags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleTag(tag)}
                        className={`rounded-lg border px-2.5 py-1 text-[10px] font-bold tracking-tight uppercase transition-all ${
                          tags.includes(tag)
                            ? "border-[#40B5AD] bg-[#40B5AD] text-slate-900"
                            : "border-white/10 bg-white/5 text-slate-500"
                        }`}
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={generateZip}
              disabled={!isReady || isProcessing}
              className="w-full rounded-2xl bg-[#40B5AD] py-5 text-sm font-black tracking-widest text-slate-900 uppercase shadow-xl shadow-[#40B5AD]/10 transition-all hover:brightness-110 active:scale-95 disabled:opacity-10"
            >
              {isProcessing ? "Working..." : "Pack & Download"}
            </button>
          </div>

          <div className="order-2 flex flex-col lg:border-l lg:border-white/5 lg:pl-12">
            <p className="mb-4 flex items-center gap-2 text-[10px] font-bold tracking-widest text-[#40B5AD] uppercase">
              <span className="h-2 w-2 rounded-full bg-[#40B5AD]" />
              Live Preview
            </p>
            <div className="markdown-body max-h-[400px] min-h-[200px] overflow-y-auto rounded-3xl border border-white/5 bg-white/[0.02] p-6 lg:max-h-full lg:flex-grow">
              {desc ? (
                <div dangerouslySetInnerHTML={{ __html: previewHtml }} />
              ) : (
                <div className="text-xs text-slate-600 italic">No description to preview...</div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
