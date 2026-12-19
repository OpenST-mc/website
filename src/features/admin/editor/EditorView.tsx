import { previewAccept } from '../../../lib/files/upload';
import { MarkdownPreview } from '../../../components/markdown/MarkdownPreview';
import { tagConfig } from '../../../lib/archive/config';
import { MaterialIcon } from '../../../components/icons/MaterialIcon';
import type { EditorModel } from './useArchiveEditor';
interface EditorProps {
  editor: EditorModel;
}
/** Present archive identity and revision-aware save controls. */
export function EditorHeader({ editor }: EditorProps) {
  const { form, submitSave, isSaving } = editor;
  return (
    <header className="flex justify-between items-end mb-10 border-b border-white/5 pb-6">
      <div>
        <h1 className="text-3xl font-bold text-[#40B5AD] tracking-tight">OpenST Editor</h1>
        <p className="text-white/30 text-sm mt-2 font-mono">Archive: {form.id}</p>
      </div>
      <div className="flex gap-4">
        <a
          href="/archive"
          className={
            'px-5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 transition-all text-sm ' + 'border border-white/10'
          }
        >
          放弃返回
        </a>
        <button
          type="button"
          onClick={submitSave}
          disabled={isSaving}
          className={
            'px-8 py-2.5 rounded-xl bg-[#40B5AD] text-black font-extrabold ' +
            'hover:scale-105 active:scale-95 transition-all shadow-lg ' +
            'shadow-[#40B5AD]/20 disabled:opacity-50'
          }
        >
          {isSaving ? '同步中...' : '提交修改'}
        </button>
      </div>
    </header>
  );
}
function EditorTags({ editor }: EditorProps) {
  const { selectedTags, toggleTag } = editor;
  return (
    <div className="space-y-3">
      <h2 className="text-xs font-bold text-white/40 ml-1 uppercase tracking-widest">标签分类 (二级/三级均可点选)</h2>
      <div className="bg-white/5 p-6 rounded-3xl border border-white/10 space-y-8">
        {Object.entries(tagConfig).map(([mainCat, subConfig]) => (
          <div key={mainCat} className="border-l-2 border-white/10 pl-4">
            <h3 className="text-sm font-bold text-[#40B5AD] mb-4 flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-[#40B5AD]" />
              {mainCat}
            </h3>

            {Array.isArray(subConfig) ? (
              <div className="flex flex-wrap gap-2">
                {subConfig.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag(tag)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] transition-all border ${
                      selectedTags.has(tag)
                        ? 'bg-[#40B5AD] text-black border-[#40B5AD]'
                        : 'bg-white/5 text-white/40 border-white/10 hover:border-white/30'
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
                          'text-[10px] font-mono uppercase tracking-tighter px-2 py-0.5 border ' +
                          'rounded transition-all ' +
                          (selectedTags.has(subCat)
                            ? 'text-[#40B5AD] border-[#40B5AD] bg-[#40B5AD]/10'
                            : 'text-white/30 border-transparent hover:text-white/60')
                        }
                      >
                        {subCat}
                      </button>
                      {tags.length === 0 ? (
                        <span className="text-[9px] text-white/10 font-mono italic">EMPTY SLOT</span>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap gap-2 ml-2">
                      {tags.map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => toggleTag(tag)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] transition-all border ${
                            selectedTags.has(tag)
                              ? 'bg-[#40B5AD] text-black border-[#40B5AD]'
                              : 'bg-white/5 text-white/40 border-white/10 hover:border-white/30'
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
    <div className="space-y-4 mt-8">
      <h2 className={'text-xs font-bold text-red-500/60 ml-1 uppercase tracking-widest flex ' + 'items-center gap-2'}>
        高级管理 / 危险操作
      </h2>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div
          className={
            'bg-white/5 border border-white/10 p-5 rounded-3xl flex items-center ' +
            'justify-between group relative overflow-hidden'
          }
        >
          <div className="flex items-center gap-3 truncate">
            <div className="p-2.5 rounded-xl bg-[#40B5AD]/10 text-[#40B5AD]">
              <MaterialIcon name="description" />
            </div>
            <div className="flex flex-col truncate">
              <span className="text-xs font-bold text-white truncate">{form.filename}</span>
              <span className="text-[9px] text-white/30 uppercase font-mono">Litematic File</span>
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
              'px-4 py-2 bg-[#40B5AD]/10 text-[#40B5AD] rounded-xl text-[11px] font-bold ' +
              'transition-all border border-[#40B5AD]/20 shrink-0 ' +
              (isUploadingLitematic ? 'opacity-0' : 'cursor-pointer hover:bg-[#40B5AD] hover:text-black')
            }
          >
            替换文件
          </label>
          {isUploadingLitematic ? (
            <div className={'absolute inset-0 bg-black/60 backdrop-blur-sm flex items-center ' + 'justify-center z-10'}>
              <div
                className={'animate-spin rounded-full h-4 w-4 border-2 border-[#40B5AD] ' + 'border-t-transparent mr-2'}
              />
              <span className="text-[10px] font-bold text-[#40B5AD]">同步中...</span>
            </div>
          ) : null}
        </div>

        <button
          type="button"
          onClick={handleDeleteArchive}
          className={
            'bg-red-500/5 border border-red-500/20 hover:bg-red-500 hover:text-white ' +
            'text-red-500 p-5 rounded-3xl transition-all flex items-center ' +
            'justify-between group'
          }
        >
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-red-500/10 group-hover:bg-white/20">
              <MaterialIcon name="delete" />
            </div>
            <span className="text-xs font-black uppercase tracking-widest">彻底删除此稿件</span>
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
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="space-y-2">
          <label htmlFor="editor-name" className="text-xs font-bold text-white/40 ml-1 uppercase tracking-widest">
            作品名称
          </label>
          <input
            id="editor-name"
            value={form.name}
            onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
            className={
              'w-full bg-white/5 border border-white/10 p-4 rounded-2xl ' +
              'focus:border-[#40B5AD] outline-none transition-all text-lg'
            }
          />
        </div>
        <div className="space-y-2">
          <label htmlFor="editor-author" className="text-xs font-bold text-white/40 ml-1 uppercase tracking-widest">
            作者
          </label>
          <input
            id="editor-author"
            value={form.author}
            onChange={(e) => setForm((p) => ({ ...p, author: e.target.value }))}
            className={
              'w-full bg-white/5 border border-white/10 p-4 rounded-2xl ' +
              'focus:border-[#40B5AD] outline-none transition-all text-lg'
            }
          />
        </div>
      </div>

      <EditorTags editor={editor} />

      <div className="space-y-3">
        <label htmlFor="editor-description" className="text-xs font-bold text-white/40 ml-1 uppercase tracking-widest">
          Markdown 内容
        </label>
        <textarea
          id="editor-description"
          value={form.description}
          onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
          className={
            'w-full min-h-[500px] bg-white/5 border border-white/10 p-6 rounded-3xl ' +
            'font-mono text-base outline-none focus:border-[#40B5AD] transition-all ' +
            'resize-none'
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
  const { form, currentPreviewUrl, isUploadingPreview, previewInputRef, handlePreviewChange } = editor;
  return (
    <div className="sticky top-6">
      <div className="bg-white/5 border border-white/10 rounded-3xl overflow-hidden shadow-2xl group">
        <div className="px-6 py-4 bg-white/5 border-b border-white/5 flex justify-between items-center">
          <span className="text-xs font-bold text-white/20 uppercase tracking-[0.2em]">
            Live Preview / 点击图片更换
          </span>
          <div className="flex gap-2">
            <div className="w-3 h-3 rounded-full bg-red-500/20" />
            <div className="w-3 h-3 rounded-full bg-yellow-500/20" />
            <div className="w-3 h-3 rounded-full bg-green-500/20" />
          </div>
        </div>

        <div className="relative aspect-[16/9] bg-black/40 cursor-pointer overflow-hidden">
          <button
            type="button"
            aria-label="更换预览图"
            onClick={() => previewInputRef.current?.click()}
            disabled={isUploadingPreview}
            className="absolute inset-0 w-full h-full cursor-pointer"
          >
            {currentPreviewUrl ? (
              <img
                src={currentPreviewUrl}
                className={`w-full h-full object-cover group-hover:scale-105 transition-transform duration-700 ${
                  isUploadingPreview ? 'opacity-30' : ''
                }`}
                alt={form.name ? `${form.name} 预览图` : '预览图'}
              />
            ) : null}

            {isUploadingPreview ? (
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="animate-spin rounded-full h-8 w-8 border-2 border-[#40B5AD] border-t-transparent" />
              </div>
            ) : null}

            <div
              className={
                'absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 ' +
                'transition-opacity flex flex-col items-center justify-center gap-2'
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

        <div className="p-8 md:p-10 markdown-body min-h-[400px]">
          <h1>{form.name || 'Untitled'}</h1>
          <MarkdownPreview markdown={form.description || '_等待输入内容..._'} breaks />
        </div>
      </div>
    </div>
  );
}
