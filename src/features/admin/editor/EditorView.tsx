import { MaterialIcon } from "../../../components/icons/MaterialIcon";
import { MarkdownPreview } from "../../../components/markdown/MarkdownPreview";
import { tagConfig } from "../../../lib/archive/config";
import { previewAccept } from "../../../lib/files/upload";
import type { EditorModel } from "./useArchiveEditor";
interface EditorProps {
  editor: EditorModel;
}
/** Present archive identity and revision-aware save controls. */
export function EditorHeader({ editor }: EditorProps) {
  const { form, submitSave, isSaving } = editor;
  return (
    <header className="mb-10 flex items-end justify-between border-b border-white/5 pb-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-[#40B5AD]">OpenST Editor</h1>
        <p className="mt-2 font-mono text-sm text-white/30">Archive: {form.id}</p>
      </div>
      <div className="flex gap-4">
        <a
          href="/archive"
          className={
            "rounded-xl bg-white/5 px-5 py-2.5 text-sm transition-all hover:bg-white/10 " +
            "border border-white/10"
          }
        >
          放弃返回
        </a>
        <button
          type="button"
          onClick={submitSave}
          disabled={isSaving}
          className={
            "rounded-xl bg-[#40B5AD] px-8 py-2.5 font-extrabold text-black " +
            "shadow-lg transition-all hover:scale-105 active:scale-95 " +
            "shadow-[#40B5AD]/20 disabled:opacity-50"
          }
        >
          {isSaving ? "同步中..." : "提交修改"}
        </button>
      </div>
    </header>
  );
}
function EditorTags({ editor }: EditorProps) {
  const { selectedTags, toggleTag } = editor;
  return (
    <div className="space-y-3">
      <h2 className="ml-1 text-xs font-bold tracking-widest text-white/40 uppercase">
        标签分类 (二级/三级均可点选)
      </h2>
      <div className="space-y-8 rounded-3xl border border-white/10 bg-white/5 p-6">
        {Object.entries(tagConfig).map(([mainCat, subConfig]) => (
          <div key={mainCat} className="border-l-2 border-white/10 pl-4">
            <h3 className="mb-4 flex items-center gap-2 text-sm font-bold text-[#40B5AD]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#40B5AD]" />
              {mainCat}
            </h3>

            {Array.isArray(subConfig) ? (
              <div className="flex flex-wrap gap-2">
                {subConfig.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag(tag)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] transition-all ${
                      selectedTags.has(tag)
                        ? "border-[#40B5AD] bg-[#40B5AD] text-black"
                        : "border-white/10 bg-white/5 text-white/40 hover:border-white/30"
                    }`}
                  >
                    {tag}
                  </button>
                ))}
              </div>
            ) : (
              <div className="space-y-5">
                {Object.entries(subConfig).map(([subCat, tags]) => (
                  <div key={subCat}>
                    <div className="mb-2 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleTag(subCat)}
                        className={
                          "border px-2 py-0.5 font-mono text-[10px] tracking-tighter uppercase " +
                          "rounded transition-all " +
                          (selectedTags.has(subCat)
                            ? "border-[#40B5AD] bg-[#40B5AD]/10 text-[#40B5AD]"
                            : "border-transparent text-white/30 hover:text-white/60")
                        }
                      >
                        {subCat}
                      </button>
                      {tags.length === 0 ? (
                        <span className="font-mono text-[9px] text-white/10 italic">
                          EMPTY SLOT
                        </span>
                      ) : null}
                    </div>
                    <div className="ml-2 flex flex-wrap gap-2">
                      {tags.map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => toggleTag(tag)}
                          className={`rounded-lg border px-2.5 py-1 text-[11px] transition-all ${
                            selectedTags.has(tag)
                              ? "border-[#40B5AD] bg-[#40B5AD] text-black"
                              : "border-white/10 bg-white/5 text-white/40 hover:border-white/30"
                          }`}
                        >
                          {tag}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
function EditorActions({ editor }: EditorProps) {
  const { form, isUploadingLitematic, handleFileChange, handleDeleteArchive } = editor;
  return (
    <div className="mt-8 space-y-4">
      <h2
        className={
          "ml-1 flex text-xs font-bold tracking-widest text-red-500/60 uppercase " +
          "items-center gap-2"
        }
      >
        高级管理 / 危险操作
      </h2>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div
          className={
            "flex items-center rounded-3xl border border-white/10 bg-white/5 p-5 " +
            "group relative justify-between overflow-hidden"
          }
        >
          <div className="flex items-center gap-3 truncate">
            <div className="rounded-xl bg-[#40B5AD]/10 p-2.5 text-[#40B5AD]">
              <MaterialIcon name="description" />
            </div>
            <div className="flex flex-col truncate">
              <span className="truncate text-xs font-bold text-white">{form.filename}</span>
              <span className="font-mono text-[9px] text-white/30 uppercase">Litematic File</span>
            </div>
          </div>
          <input
            type="file"
            id="file-replace"
            className="hidden"
            accept=".litematic,.zip,.rar"
            onChange={handleFileChange}
          />
          <label
            htmlFor="file-replace"
            className={
              "rounded-xl bg-[#40B5AD]/10 px-4 py-2 text-[11px] font-bold text-[#40B5AD] " +
              "shrink-0 border border-[#40B5AD]/20 transition-all " +
              (isUploadingLitematic
                ? "opacity-0"
                : "cursor-pointer hover:bg-[#40B5AD] hover:text-black")
            }
          >
            替换文件
          </label>
          {isUploadingLitematic ? (
            <div
              className={
                "absolute inset-0 flex items-center bg-black/60 backdrop-blur-sm " +
                "z-10 justify-center"
              }
            >
              <div
                className={
                  "h-4 w-4 animate-spin rounded-full border-2 border-[#40B5AD] " +
                  "mr-2 border-t-transparent"
                }
              />
              <span className="text-[10px] font-bold text-[#40B5AD]">同步中...</span>
            </div>
          ) : null}
        </div>

        <button
          type="button"
          onClick={handleDeleteArchive}
          className={
            "border border-red-500/20 bg-red-500/5 hover:bg-red-500 hover:text-white " +
            "flex items-center rounded-3xl p-5 text-red-500 transition-all " +
            "group justify-between"
          }
        >
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-red-500/10 p-2.5 group-hover:bg-white/20">
              <MaterialIcon name="delete" />
            </div>
            <span className="text-xs font-black tracking-widest uppercase">彻底删除此稿件</span>
          </div>
        </button>
      </div>
    </div>
  );
}
/** Edit manual archive metadata with persistent labels. */
export function EditorFields({ editor }: EditorProps) {
  const { form, setForm } = editor;
  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="space-y-2">
          <label
            htmlFor="editor-name"
            className="ml-1 text-xs font-bold tracking-widest text-white/40 uppercase"
          >
            作品名称
          </label>
          <input
            id="editor-name"
            value={form.name}
            onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
            className={
              "w-full rounded-2xl border border-white/10 bg-white/5 p-4 " +
              "text-lg transition-all outline-none focus:border-[#40B5AD]"
            }
          />
        </div>
        <div className="space-y-2">
          <label
            htmlFor="editor-author"
            className="ml-1 text-xs font-bold tracking-widest text-white/40 uppercase"
          >
            作者
          </label>
          <input
            id="editor-author"
            value={form.author}
            onChange={(e) => setForm((p) => ({ ...p, author: e.target.value }))}
            className={
              "w-full rounded-2xl border border-white/10 bg-white/5 p-4 " +
              "text-lg transition-all outline-none focus:border-[#40B5AD]"
            }
          />
        </div>
      </div>

      <EditorTags editor={editor} />

      <div className="space-y-3">
        <label
          htmlFor="editor-description"
          className="ml-1 text-xs font-bold tracking-widest text-white/40 uppercase"
        >
          Markdown 内容
        </label>
        <textarea
          id="editor-description"
          value={form.description}
          onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
          className={
            "min-h-[500px] w-full rounded-3xl border border-white/10 bg-white/5 p-6 " +
            "font-mono text-base transition-all outline-none focus:border-[#40B5AD] " +
            "resize-none"
          }
          placeholder="输入内容..."
        />
      </div>

      <EditorActions editor={editor} />
    </div>
  );
}
/** Preview the selected source and expose keyboard file selection. */
export function EditorPreview({ editor }: EditorProps) {
  const { form, currentPreviewUrl, isUploadingPreview, previewInputRef, handlePreviewChange } =
    editor;
  return (
    <div className="sticky top-6">
      <div className="group overflow-hidden rounded-3xl border border-white/10 bg-white/5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/5 bg-white/5 px-6 py-4">
          <span className="text-xs font-bold tracking-[0.2em] text-white/20 uppercase">
            Live Preview / 点击图片更换
          </span>
          <div className="flex gap-2">
            <div className="h-3 w-3 rounded-full bg-red-500/20" />
            <div className="h-3 w-3 rounded-full bg-yellow-500/20" />
            <div className="h-3 w-3 rounded-full bg-green-500/20" />
          </div>
        </div>

        <div className="relative aspect-[16/9] cursor-pointer overflow-hidden bg-black/40">
          <button
            type="button"
            aria-label="更换预览图"
            onClick={() => previewInputRef.current?.click()}
            disabled={isUploadingPreview}
            className="absolute inset-0 h-full w-full cursor-pointer"
          >
            {currentPreviewUrl ? (
              <img
                src={currentPreviewUrl}
                className={`h-full w-full object-cover transition-transform duration-700 group-hover:scale-105 ${
                  isUploadingPreview ? "opacity-30" : ""
                }`}
                alt={form.name ? `${form.name} 预览图` : "预览图"}
              />
            ) : null}

            {isUploadingPreview ? (
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#40B5AD] border-t-transparent" />
              </div>
            ) : null}

            <div
              className={
                "absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 " +
                "flex flex-col items-center justify-center gap-2 transition-opacity"
              }
            >
              <span className="text-xs font-bold text-white">更换预览图</span>
            </div>
          </button>
          <input
            type="file"
            ref={previewInputRef}
            className="hidden"
            accept={previewAccept}
            onChange={handlePreviewChange}
          />
        </div>

        <div className="markdown-body min-h-[400px] p-8 md:p-10">
          <h1>{form.name || "Untitled"}</h1>
          <MarkdownPreview markdown={form.description || "_等待输入内容..._"} breaks />
        </div>
      </div>
    </div>
  );
}
